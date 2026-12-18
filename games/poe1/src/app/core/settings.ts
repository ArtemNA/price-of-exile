import { signal } from '@angular/core';
import type { MapCheckConfig } from '@/web/map-check/common';
import {
  DEFAULT_CHAT_COMMANDS,
  DEFAULT_GAME_TITLE,
  DEFAULT_HOTKEYS,
  DEFAULT_LANG,
  DEFAULT_UI_LANG,
  DEFAULT_MAP_CHECK,
  DEFAULT_STASH_SEARCH,
  GAME,
  HOTKEY_ACTIONS,
  HotkeyAction,
  Lang,
  UiLang,
  LEGACY_SETTINGS_STORAGE_KEY,
  PRICE_CHECK_DEFAULTS,
  SETTINGS_CHANGED_EVENT,
  SETTINGS_FILE,
  LAST_GAME_STORE_KEY,
  POPUP_WINDOW_LABEL,
  SETTINGS_VERSION,
  THEME_RESET_VERSION,
  MAIN_WINDOW_LABEL,
} from '../constants';
import { type ColumnOffset, validOffset } from '../price-check/column-drag';
import { applyChange, isEmptyFile, joinSettings, type SettingsFile, splitSettings } from '../../../../../shared/settings-file';
import type { Game } from '../../../../../shared/game';

/** Price check options the user can change (APT `PriceCheckWidget`, the subset ported so far). */
export interface PriceCheckSettings {
  searchStatRange: number;
  merchantOnly: boolean;
  collapseListings: 'api' | 'app';
  activateStockFilter: boolean;
  defaultCurrency: string | null;
  smartInitialSearch: boolean;
  builtinBrowser: boolean;
  listingCard: 'eye' | 'keybind' | 'always' | 'off';
}

/** A chat command (APT `Config.commands`): `text` is typed into the chat, `send` presses Enter. */
export interface ChatCommand {
  text: string;
  hotkey: string | null;
  send: boolean;
}

/** A group of stash search presets (APT `StashSearchWidget`). */
export interface StashSearchGroup {
  id: number;
  title: string;
  /** The entries' hotkeys work only while this is on (APT `enableHotkeys`). */
  enableHotkeys: boolean;
  entries: Array<{ id: number; name: string; text: string; hotkey: string | null }>;
}

export interface Settings {
  configVersion: number;
  leagueId?: string;
  language: Lang;
  /** Language of the overlay's own texts (menus, buttons, hints); the game data stays `language`. */
  uiLanguage: UiLang;
  /** Use the international (English) trade site regardless of game language. */
  useIntlSite: boolean;
  /** PoE account name: own listings are marked in results. */
  accountName: string;
  /** Exact title of the game window. */
  gameTitle: string;
  /** A short message in the corner when the overlay starts (APT `showAttachNotification`). */
  startMessage: boolean;
  /** Install a new version when the overlay starts (never in the middle of a session, F-62). */
  autoUpdate: boolean;
  /** The app's look (src/app/themes.ts); '' = the default. */
  theme: string;
  hotkeys: Record<HotkeyAction, string | null>;
  commands: ChatCommand[];
  /** Hotkeys and commands only this game has different from the shared ones (settings-file.ts). */
  hotkeyOverrides?: Partial<Record<HotkeyAction, string | null>>;
  commandsOverride?: ChatCommand[];
  stashSearch: StashSearchGroup[];
  priceCheck: PriceCheckSettings;
  /** Map check profile and marked map mods (APT `ItemCheckWidget.maps`). */
  mapCheck: MapCheckConfig;
  /** Where the user dragged the price check's column (column-drag.ts). */
  columnOffset: ColumnOffset;
  /** Where the user dragged the stash search panel from the game's centre, CSS px. */
  stashOffset: { x: number; y: number };
}

export function defaultSettings(): Settings {
  const {
    searchStatRange,
    merchantOnly,
    collapseListings,
    activateStockFilter,
    defaultCurrency,
    smartInitialSearch,
    builtinBrowser,
    listingCard,
  } = PRICE_CHECK_DEFAULTS;
  return {
    configVersion: SETTINGS_VERSION,
    language: DEFAULT_LANG,
    uiLanguage: DEFAULT_UI_LANG,
    useIntlSite: false,
    accountName: '',
    gameTitle: DEFAULT_GAME_TITLE,
    startMessage: true,
    autoUpdate: true,
    theme: '',
    hotkeys: { ...DEFAULT_HOTKEYS },
    commands: DEFAULT_CHAT_COMMANDS.map((command) => ({ ...command })),
    stashSearch: structuredClone(DEFAULT_STASH_SEARCH),
    priceCheck: {
      searchStatRange,
      merchantOnly,
      collapseListings,
      activateStockFilter,
      defaultCurrency,
      smartInitialSearch,
      builtinBrowser,
      listingCard,
    },
    mapCheck: DEFAULT_MAP_CHECK,
    columnOffset: { x: 0, y: 0 },
    stashOffset: { x: 0, y: 0 },
  };
}

/**
 * Brings stored settings of any older version up to `SETTINGS_VERSION` (APT `upgradeConfig`).
 * Version 0 is the localStorage format of stages 2–10: flat, no version, no hotkeys or price check.
 * Before version 3 the theme resets to the default once: the Game look, whatever was picked (owner, 18.12.2026);
 * everything else carries over.
 * Unknown or missing fields fall back to the defaults, so a damaged file still loads.
 */
export function upgradeSettings(raw: unknown): Settings {
  const defaults = defaultSettings();
  if (!raw || typeof raw !== 'object') return defaults;
  const stored = raw as Partial<Settings>;
  const version = typeof stored.configVersion === 'number' ? stored.configVersion : 0;
  return {
    ...defaults,
    ...stored,
    ...(version < THEME_RESET_VERSION ? { theme: defaults.theme } : {}),
    configVersion: SETTINGS_VERSION,
    hotkeys: { ...defaults.hotkeys, ...knownHotkeys(stored.hotkeys) },
    commands: Array.isArray(stored.commands) ? stored.commands : defaults.commands,
    stashSearch: Array.isArray(stored.stashSearch) ? stored.stashSearch : defaults.stashSearch,
    priceCheck: withValidListingCard({ ...defaults.priceCheck, ...stored.priceCheck }, defaults.priceCheck.listingCard),
    mapCheck: { ...defaults.mapCheck, ...stored.mapCheck },
    columnOffset: validOffset(stored.columnOffset) ?? defaults.columnOffset,
    stashOffset: validOffset(stored.stashOffset) ?? defaults.stashOffset,
  };
}

/** The shared hotkeys hold PoE 2's own actions too (the rune overlay, the price reader): not for this page. */
function knownHotkeys(stored: Partial<Record<HotkeyAction, string | null>> | undefined): Partial<Record<HotkeyAction, string | null>> {
  return Object.fromEntries(Object.entries(stored ?? {}).filter(([action]) => (HOTKEY_ACTIONS as readonly string[]).includes(action)));
}

/** An unknown `listingCard` value (an older or edited settings file) falls back to the default. */
function withValidListingCard(priceCheck: PriceCheckSettings, fallback: PriceCheckSettings['listingCard']): PriceCheckSettings {
  const valid = ['eye', 'keybind', 'always', 'off'].includes(priceCheck.listingCard);
  return valid ? priceCheck : { ...priceCheck, listingCard: fallback };
}

const state = signal<Settings>(defaultSettings());

/** Current settings; plain module state so ported APT code can read it outside Angular DI. */
export const settings = state.asReadonly();

interface SettingsChange {
  from: string;
  game: Game;
  common: unknown;
  own: unknown;
}

/** Writes a change of the settings to the file and tells the other windows. */
let persist: ((before: Settings | undefined, after: Settings) => Promise<void>) | null = null;
let firstStart = false;

/** No settings file was there: the app was just installed. */
export function isFirstStart(): boolean {
  return firstStart;
}

/**
 * Loads the settings before the app starts (call once per window). Without Tauri (unit tests)
 * the defaults stay and nothing is saved.
 */
export async function initSettings(): Promise<void> {
  const { load } = await import('@tauri-apps/plugin-store');
  const { emit, listen } = await import('@tauri-apps/api/event');
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  const store = await load(SETTINGS_FILE, { defaults: {}, autoSave: false });
  const readFile = async (): Promise<SettingsFile> => Object.fromEntries(await store.entries<unknown>());

  const file = await readFile();
  if (GAME === 'poe1' && isEmptyFile(file)) file.settings = readLegacy();
  firstStart = isEmptyFile(file);
  const stored = joinSettings(file, GAME) as Partial<Settings> | undefined;
  const settings = upgradeSettings(stored);
  state.set(settings);

  const label = getCurrentWindow().label;
  // One write at a time, each on the file as the previous one left it: the pages of both games write it.
  let queue: Promise<void> = Promise.resolve();
  persist = (before, after) => {
    const write = async () => {
      const { common, own } = splitSettings(await readFile(), GAME, before, after);
      await emit(SETTINGS_CHANGED_EVENT, { from: label, game: GAME, common, own } satisfies SettingsChange);
      await store.set('common', common);
      await store.set(GAME, own);
      await store.save();
    };
    return (queue = queue.catch(() => undefined).then(write));
  };
  // Every window loads the same file; the one that changes a setting tells the others.
  await listen<SettingsChange>(SETTINGS_CHANGED_EVENT, ({ payload }) => {
    if (payload.from !== label) state.set(upgradeSettings(applyChange(state(), GAME, payload)));
  });
  // Only the settings window writes the first file and an upgraded one.
  const outdated = !file.common || !file[GAME] || stored?.configVersion !== SETTINGS_VERSION;
  if (outdated && label === MAIN_WINDOW_LABEL) await persist(undefined, settings);
  // The popup is always on the page of the game played last: the next start opens that one (src-tauri/src/game.rs).
  if (label === POPUP_WINDOW_LABEL && (await store.get(LAST_GAME_STORE_KEY)) !== GAME) {
    await store.set(LAST_GAME_STORE_KEY, GAME);
    await store.save();
  }
}

function readLegacy(): unknown {
  try {
    const raw = globalThis.localStorage?.getItem(LEGACY_SETTINGS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

export function updateSettings(patch: Partial<Settings>): void {
  const before = state();
  const after = { ...before, ...patch };
  state.set(after);
  void persist?.(before, after).catch((e) => console.error('Saving settings failed', e));
}
