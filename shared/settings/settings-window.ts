import { NgComponentOutlet } from '@angular/common';
import { Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { getName, getVersion } from '@tauri-apps/api/app';
import { appLogDir, join } from '@tauri-apps/api/path';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { openUrl, revealItemInDir } from '@tauri-apps/plugin-opener';
import { poeWebApi } from '@/web/Config';
import {
  APP_CONTACT,
  DEFAULT_CURRENCY_OPTIONS,
  GAME,
  GAME_LANGS,
  Lang,
  POE_INTL_WEB_API,
  releaseUrl,
  SEARCH_STAT_RANGE_MAX,
  SETTINGS_SECTION_KEY,
  STASH_SEARCH_MAX_LENGTH,
  UI_LANGS,
  UiLang,
} from '@game/constants';
import { pushHostConfig } from '@game/core/host-config';
import { tr, TrErrorPipe, TrPipe } from '@game/core/i18n';
import { Leagues } from '@game/core/leagues';
import { isFirstStart, type PriceCheckSettings, settings, type StashSearchGroup, updateSettings } from '@game/core/settings';
import { ForegroundEvent, host } from '@game/host';
import { MapModsEditor } from '@game/map-check/map-mods-editor';
import { HOTKEY_ROWS, OWN_SETTINGS, searchExample, settingsFocused, UPSTREAM } from '@game/settings/own';
import { THEMES, themeById } from '@game/themes';
import { updates } from '../core/updates';
import { type Game, GAMES } from '../game';
import { ChatCommands } from './chat-commands';
import { hotkeyConflicts } from './hotkey';
import { HotkeyInput } from './hotkey-input';
import { HotkeyList } from './hotkey-list';
import { OtherGame } from './other-game';

interface LogLine {
  time: string;
  text: string;
}

const MAX_LOG_LINES = 200;

type Section = 'general' | 'overlay' | 'hotkeys' | 'chat' | 'stash-search' | 'price-check' | 'tablets' | 'map-check' | 'log' | 'about';

// Labels and hints are English texts: the template translates them with `tr`.
const ALL_SECTIONS: Array<{ id: Section; label: string }> = [
  { id: 'general', label: 'General' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'hotkeys', label: 'Hotkeys' },
  { id: 'chat', label: 'Chat' },
  { id: 'stash-search', label: 'Stash search' },
  { id: 'price-check', label: 'Price check' },
  { id: 'tablets', label: 'Tablet mods' },
  { id: 'map-check', label: 'Map check' },
  { id: 'log', label: 'Log' },
  { id: 'about', label: 'About' },
];
/** A section that only one game has is left out of the other's window. */
const SECTIONS = ALL_SECTIONS.filter(({ id }) => id !== 'tablets' || OWN_SETTINGS.tablets);

/**
 * The main window: the settings of one game (APT `SettingsWindow.vue`) and the host log; what only that game has
 * comes from its `settings/own.ts`. Pushes the host's part of the settings.
 */
@Component({
  selector: 'app-settings-window',
  imports: [NgComponentOutlet, ChatCommands, HotkeyInput, HotkeyList, MapModsEditor, OtherGame, TrPipe, TrErrorPipe],
  templateUrl: './settings-window.html',
})
export class SettingsWindow {
  protected readonly sections = SECTIONS;
  protected readonly hotkeyRows = HOTKEY_ROWS;
  protected readonly own = OWN_SETTINGS;
  protected readonly upstream = UPSTREAM;
  protected readonly searchExample = searchExample;
  protected readonly currencies = DEFAULT_CURRENCY_OPTIONS;
  protected readonly listingCardModes: Array<{ value: PriceCheckSettings['listingCard']; label: string }> = [
    { value: 'off', label: 'Off' },
    { value: 'eye', label: 'Eye icon' },
    { value: 'keybind', label: 'Shift + hover' },
    { value: 'always', label: 'Hover' },
  ];
  /** What the import from the upstream app found: a summary, and Replace when there is something to take. */
  protected readonly found = signal<{ kind: 'stash' | 'map'; text: string; apply?: () => void } | null>(null);
  protected readonly statRangeMax = SEARCH_STAT_RANGE_MAX;
  protected readonly stashTextMax = STASH_SEARCH_MAX_LENGTH;
  protected readonly uiLangs = UI_LANGS;
  protected readonly gameLangs = GAME_LANGS;
  protected readonly intlSite = POE_INTL_WEB_API;
  /** The trade site the price check uses with these settings. */
  protected readonly tradeSite = computed(() => (settings(), poeWebApi()));
  /** The other game's page opens on the same section (`selectGame`). */
  protected readonly section = signal<Section>(SECTIONS.find(({ id }) => id === sessionStorage.getItem(SETTINGS_SECTION_KEY))?.id ?? 'general');
  protected readonly games = GAMES;
  protected readonly game = GAME;
  protected readonly settings = settings;
  protected readonly leagues = inject(Leagues);
  protected readonly gameActive = signal(false);
  /** The game ran in exclusive fullscreen at the last hotkey: the overlay cannot show over it. */
  protected readonly exclusiveFullscreen = signal(false);
  /** The title the host really looks for; differs from the setting when `POE_GAME_TITLE` is set (dev). */
  protected readonly hostGameTitle = signal<string | null>(null);
  protected readonly log = signal<LogLine[]>([]);
  /** Messages from the host about hotkeys it could not register. */
  protected readonly hotkeyErrors = signal<string[]>([]);
  /** Hotkey owners that share a key: action ids and `chat-<index>` for chat commands. */
  protected readonly conflicts = computed(() =>
    hotkeyConflicts({
      ...settings().hotkeys,
      ...Object.fromEntries(settings().commands.map((command, i) => [`chat-${i}`, command.hotkey])),
      ...Object.fromEntries(
        settings().stashSearch.flatMap((group) =>
          group.enableHotkeys ? group.entries.map((entry) => [`stash-${group.id}-${entry.id}`, entry.hotkey]) : [],
        ),
      ),
    }),
  );

  protected readonly updates = updates;
  protected readonly version = signal('');

  constructor() {
    void host.claimStart().then((first) => {
      // A later page of this run: the user went to this game's settings.
      if (!first) return updates.resume();
      // The window starts hidden (the app lives in the tray): show it once after installing.
      if (isFirstStart()) void getCurrentWindow().show().then(() => getCurrentWindow().setFocus());
      if (settings().startMessage) void host.showToast();
      return updates.checkOnStart();
    });
    void getVersion().then((version) => this.version.set(version));
    void this.loadLeagues();
    host.getStatus().then((status) => this.gameActive.set(status.gameActive));

    // The host keeps no settings of its own: every change of the title or the hotkeys goes there.
    effect(() => {
      pushHostConfig()
        .then((errors) => {
          this.hotkeyErrors.set(errors);
          return host.getStatus();
        })
        .then(
          (status) => this.hostGameTitle.set(status.gameTitle),
          (e) => this.hotkeyErrors.set([String(e)]),
        );
    });

    const unlisteners = [
      listen<ForegroundEvent>('foreground', ({ payload }) => {
        this.gameActive.set(payload.game === GAME);
        this.append(`Foreground: "${payload.title}"${payload.game ? ` → ${payload.game}` : ''}`);
      }),
      listen<string>('log', ({ payload }) => this.append(payload)),
      listen<boolean>('exclusive-fullscreen', ({ payload }) => this.exclusiveFullscreen.set(payload)),
      getCurrentWindow().onFocusChanged(({ payload: focused }) => {
        if (focused) settingsFocused();
      }),
    ];
    inject(DestroyRef).onDestroy(() => unlisteners.forEach((p) => p.then((unlisten) => unlisten())));
  }

  /** The settings of `game`: another page, opened on the section shown now. */
  protected selectGame(game: Game): void {
    if (game === GAME) return;
    sessionStorage.setItem(SETTINGS_SECTION_KEY, this.section());
    void host.selectSettingsGame(game);
  }

  protected setGameTitle(title: string): void {
    const trimmed = title.trim();
    if (trimmed && trimmed !== settings().gameTitle) updateSettings({ gameTitle: trimmed });
  }

  protected setUiLanguage(uiLanguage: UiLang): void {
    updateSettings({ uiLanguage });
  }

  /** The language the game copies items in: its data and its trade site (ru.pathofexile.com). */
  protected setGameLanguage(language: Lang): void {
    updateSettings({ language });
  }

  /** The release page of `version`: what changed in it. */
  protected openRelease(version: string): void {
    void openUrl(releaseUrl(version));
  }

  protected openRepository(): void {
    void openUrl(APP_CONTACT);
  }

  protected setUseIntlSite(useIntlSite: boolean): void {
    updateSettings({ useIntlSite });
  }

  protected setAutoUpdate(autoUpdate: boolean): void {
    updateSettings({ autoUpdate });
  }

  protected setStartMessage(startMessage: boolean): void {
    updateSettings({ startMessage });
  }

  /** The themes built in; the choice shows only when there is more than ours. */
  protected readonly themes = THEMES;
  protected readonly currentTheme = computed(() => themeById(settings().theme).id);

  protected setTheme(theme: string): void {
    updateSettings({ theme });
  }

  protected setAccountName(name: string): void {
    updateSettings({ accountName: name.trim() });
  }

  protected updateGroup(groupId: number, patch: Partial<StashSearchGroup>): void {
    updateSettings({ stashSearch: settings().stashSearch.map((group) => (group.id === groupId ? { ...group, ...patch } : group)) });
  }

  protected updateEntry(groupId: number, entryId: number, patch: Partial<StashSearchGroup['entries'][number]>): void {
    const group = settings().stashSearch.find((g) => g.id === groupId)!;
    this.updateGroup(groupId, { entries: group.entries.map((entry) => (entry.id === entryId ? { ...entry, ...patch } : entry)) });
  }

  protected addEntry(groupId: number): void {
    const group = settings().stashSearch.find((g) => g.id === groupId)!;
    const id = Math.max(0, ...group.entries.map((entry) => entry.id)) + 1;
    this.updateGroup(groupId, { entries: [...group.entries, { id, name: '', text: '', hotkey: null }] });
  }

  protected removeEntry(groupId: number, entryId: number): void {
    const group = settings().stashSearch.find((g) => g.id === groupId)!;
    this.updateGroup(groupId, { entries: group.entries.filter((entry) => entry.id !== entryId) });
  }

  protected addGroup(): void {
    const id = Math.max(0, ...settings().stashSearch.map((group) => group.id)) + 1;
    const group: StashSearchGroup = { id, title: '', enableHotkeys: true, entries: [{ id: 1, name: '', text: '', hotkey: null }] };
    updateSettings({ stashSearch: [...settings().stashSearch, group] });
  }

  protected removeGroup(groupId: number): void {
    updateSettings({ stashSearch: settings().stashSearch.filter((group) => group.id !== groupId) });
  }

  /** Reads the upstream app's settings and shows what would be imported; Replace applies it. */
  protected async importUpstream(kind: 'stash' | 'map'): Promise<void> {
    const config = UPSTREAM.parse(await UPSTREAM.read().catch(() => null));
    if (!config) return this.found.set({ kind, text: UPSTREAM.missing() });
    if (kind === 'stash') {
      const groups = UPSTREAM.stashGroups(config);
      const searches = groups.reduce((n, group) => n + group.entries.length, 0);
      this.found.set(
        groups.length
          ? { kind, text: tr('Found {0} groups with {1} searches. They replace yours.', groups.length, searches), apply: () => updateSettings({ stashSearch: groups }) }
          : { kind, text: UPSTREAM.noStash() },
      );
    } else {
      const maps = UPSTREAM.mapCheck(config);
      this.found.set(
        maps
          ? { kind, text: tr('Found {0} marked map mods (profile {1}). They replace yours.', maps.selectedStats.length, maps.profile), apply: () => updateSettings({ mapCheck: maps }) }
          : { kind, text: UPSTREAM.noMap() },
      );
    }
  }

  protected applyImport(): void {
    this.found()?.apply?.();
    this.found.set(null);
  }

  /** The log file of the host, in the app's log folder (tauri-plugin-log names it after the app). */
  protected async openLogFolder(): Promise<void> {
    await revealItemInDir(await join(await appLogDir(), `${await getName()}.log`));
  }

  protected openBrowser(): void {
    void host.browserOpen();
  }

  protected setPriceCheck(patch: Partial<PriceCheckSettings>): void {
    updateSettings({ priceCheck: { ...settings().priceCheck, ...patch } });
  }

  /** APT accepts 0–50 %; anything else keeps the old value. */
  protected setStatRange(text: string): void {
    const value = Number(text);
    if (Number.isInteger(value) && value >= 0 && value <= SEARCH_STAT_RANGE_MAX) this.setPriceCheck({ searchStatRange: value });
  }

  protected async loadLeagues(): Promise<void> {
    await this.leagues.load();
    const error = this.leagues.error();
    this.append(error ? `Leagues failed: ${error}` : `Leagues: ${this.leagues.list().map((l) => l.id).join(', ')}`);
  }

  private append(text: string): void {
    const time = new Date().toLocaleTimeString();
    this.log.update((lines) => [{ time, text }, ...lines].slice(0, MAX_LOG_LINES));
  }
}
