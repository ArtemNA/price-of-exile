import { signal } from '@angular/core';
import type { MapCheckConfig } from '@/web/map-check/common';
import {
  COPY_KEYS,
  CopyKey,
  DEFAULT_CHAT_COMMANDS,
  DEFAULT_GAME_TITLE,
  DEFAULT_HOTKEYS,
  DEFAULT_LANG,
  DEFAULT_UI_LANG,
  DEFAULT_MAP_CHECK,
  DEFAULT_MAP_MARKS,
  DEFAULT_POPUP_POSITION,
  DEFAULT_STASH_SEARCH,
  GAME_LANGS,
  HOTKEY_ACTIONS,
  HotkeyAction,
  Lang,
  LISTING_CARD_MODES,
  LISTING_TYPES,
  ListingCardMode,
  ListingType,
  READER_PRICE_SOURCES,
  ReaderPriceSource,
  UI_LANGS,
  UiLang,
  PopupPosition,
  POE1_MAP_CHECK_MATCHERS,
  POE1_STASH_SEARCH_TEXTS,
  PRICE_CHECK_DEFAULTS,
  SETTINGS_CHANGED_EVENT,
  SETTINGS_FILE,
  GAME,
  LAST_GAME_STORE_KEY,
  POPUP_WINDOW_LABEL,
  SETTINGS_VERSION,
  THEME_RESET_VERSION,
  MAIN_WINDOW_LABEL,
  RUNES_OPACITY_DEFAULT,
  RUNES_OPACITY_MIN,
} from '../constants';

/** The Expedition rune overlay: where the user dragged it and how opaque its background is. */
import { type ColumnOffsets, upgradeColumnOffsets } from '../price-check/column-drag';
import { applyChange, isEmptyFile, joinSettings, type SettingsFile, splitSettings } from '../../../../../src/shared/settings-file';
import type { Game } from '../../../../../src/shared/game';

export interface RunesSettings {
  /** Left and top as a share of the game window (0..1); null = the default place at the right edge. */
  position: [number, number] | null;
  /** Background opacity, RUNES_OPACITY_MIN..1. */
  opacity: number;
}

/** Price check options the user can change (APT `PriceCheckWidget`, the subset ported so far). */
export interface PriceCheckSettings {
  searchStatRange: number;
  /** Listings a search starts with (EE2 `listingType`); the price check can change it per search. */
  listingType: ListingType;
  collapseListings: 'api' | 'app';
  activateStockFilter: boolean;
  defaultCurrency: string | null;
  smartInitialSearch: boolean;
  builtinBrowser: boolean;
  /** The card of a listed item when the pointer is over its row (EE2 `itemHoverTooltip`). */
  listingCard: ListingCardMode;
  /** Where the Expedition price reader takes its prices. */
  readerPrices: ReaderPriceSource;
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
  /** Install a new version when the overlay starts (never in the middle of a session). */
  autoUpdate: boolean;
  popupPosition: PopupPosition;
  /** The app's look: one of the themes built in (src/app/themes.ts); '' = the build's default. */
  theme: string;
  hotkeys: Record<HotkeyAction, string | null>;
  /**
   * The game's "show advanced item descriptions" key, for players whose game config the overlay
   * cannot read; null = read it from the game config.
   */
  copyKey: CopyKey | null;
  commands: ChatCommand[];
  /** Hotkeys and commands only this game has different from the shared ones (settings-file.ts). */
  hotkeyOverrides?: Partial<Record<HotkeyAction, string | null>>;
  commandsOverride?: ChatCommand[];
  stashSearch: StashSearchGroup[];
  priceCheck: PriceCheckSettings;
  /** Map check profile and marked map mods (APT `ItemCheckWidget.maps`). */
  mapCheck: MapCheckConfig;
  runes: RunesSettings;
  /** Where the user dragged the price check's column, per side of the game it opens on (column-drag.ts). */
  columnOffsets: ColumnOffsets;
  /** Where the user dragged the stash search panel from the game's centre, CSS px. */
  stashOffset: { x: number; y: number };
}

export function defaultSettings(): Settings {
  const {
    searchStatRange,
    listingType,
    collapseListings,
    activateStockFilter,
    defaultCurrency,
    smartInitialSearch,
    builtinBrowser,
    listingCard,
    readerPrices,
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
    popupPosition: DEFAULT_POPUP_POSITION,
    theme: '',
    hotkeys: { ...DEFAULT_HOTKEYS },
    copyKey: null,
    commands: DEFAULT_CHAT_COMMANDS.map((command) => ({ ...command })),
    stashSearch: structuredClone(DEFAULT_STASH_SEARCH),
    priceCheck: {
      searchStatRange,
      listingType,
      collapseListings,
      activateStockFilter,
      defaultCurrency,
      smartInitialSearch,
      builtinBrowser,
      listingCard,
      readerPrices,
    },
    mapCheck: DEFAULT_MAP_CHECK,
    runes: { position: null, opacity: RUNES_OPACITY_DEFAULT },
    columnOffsets: {},
    stashOffset: { x: 0, y: 0 },
  };
}

/**
 * Brings stored settings of any older version up to `SETTINGS_VERSION` (APT `upgradeConfig`).
 * Versions 1 and 2 are the formats of the first development builds.
 * Version 1 had APT's "instant buyout only" switch (`merchantOnly`) instead of EE2's four listing
 * types: on means instant buyout, off meant online sellers.
 * Version 2 had the PoE1 map marks and stash search presets: version 3 has PoE2 ones (`upgradeMapCheck`,
 * `upgradeStashSearch`). Version 3 had the default map marks of the English game only.
 * Versions 5 and 6 start everyone once on the build's default theme (`THEME_RESET_VERSION`: the Graphite look,
 * then the game look of stage 21).
 * Fields added later (`copyKey`, `theme`) get their defaults without a new version. Unknown or missing
 * fields fall back to the defaults, so a damaged file still loads; so do values the app cannot use
 * (a game language without data, a listing type the trade site does not know, a hotkey that is
 * not text, which would make the host refuse every hotkey).
 */
export function upgradeSettings(raw: unknown): Settings {
  const defaults = defaultSettings();
  if (!raw || typeof raw !== 'object') return defaults;
  const stored = raw as Partial<Settings>;
  const { merchantOnly, ...priceCheck } = (stored.priceCheck ?? {}) as Partial<PriceCheckSettings> & { merchantOnly?: boolean };
  if (!LISTING_TYPES.some((type) => type.value === priceCheck.listingType)) delete priceCheck.listingType;
  if (!LISTING_CARD_MODES.includes(priceCheck.listingCard as ListingCardMode)) delete priceCheck.listingCard;
  if (!READER_PRICE_SOURCES.includes(priceCheck.readerPrices as ReaderPriceSource)) delete priceCheck.readerPrices;
  if (priceCheck.listingType == null && typeof merchantOnly === 'boolean') {
    priceCheck.listingType = merchantOnly ? 'securable' : 'online';
  }
  const version = stored.configVersion ?? 0;
  const poe1 = version < 3;
  const stashSearch = Array.isArray(stored.stashSearch) ? stored.stashSearch : defaults.stashSearch;
  const mapCheck = { ...defaults.mapCheck, ...stored.mapCheck };
  return {
    ...defaults,
    ...stored,
    configVersion: SETTINGS_VERSION,
    language: GAME_LANGS.some((lang) => lang.id === stored.language) ? stored.language! : defaults.language,
    uiLanguage: UI_LANGS.some((lang) => lang.id === stored.uiLanguage) ? stored.uiLanguage! : defaults.uiLanguage,
    hotkeys: upgradeHotkeys(stored.hotkeys, defaults.hotkeys),
    copyKey: COPY_KEYS.includes(stored.copyKey as CopyKey) ? (stored.copyKey as CopyKey) : null,
    // A theme id this build does not have stays (another build may have it); themeById falls back.
    theme: typeof stored.theme === 'string' && version >= THEME_RESET_VERSION ? stored.theme : defaults.theme,
    autoUpdate: typeof stored.autoUpdate === 'boolean' ? stored.autoUpdate : defaults.autoUpdate,
    commands: Array.isArray(stored.commands) ? stored.commands.filter(isChatCommand) : defaults.commands,
    stashSearch: poe1 ? upgradeStashSearch(withValidEntries(stashSearch)) : withValidEntries(stashSearch),
    priceCheck: { ...defaults.priceCheck, ...priceCheck },
    // "opposite-cursor" is gone: every popup opens centred and the column goes where the user drags it.
    popupPosition: DEFAULT_POPUP_POSITION,
    runes: upgradeRunes(stored.runes),
    columnOffsets: upgradeColumnOffsets(stored.columnOffsets),
    stashOffset: upgradeColumnOffsets({ center: stored.stashOffset }).center ?? { x: 0, y: 0 },
    mapCheck: poe1 ? upgradeMapCheck(mapCheck) : version < 4 ? withDefaultMarks(mapCheck, DEFAULT_MAP_MARKS.ru) : mapCheck,
  };
}

/**
 * The host takes the hotkeys only all together (one value it cannot read refuses them all): known
 * actions with a text or null; a missing or unreadable one gets its default.
 */
function upgradeHotkeys(stored: unknown, defaults: Record<HotkeyAction, string | null>): Record<HotkeyAction, string | null> {
  const hotkeys = { ...defaults };
  if (!stored || typeof stored !== 'object') return hotkeys;
  for (const action of HOTKEY_ACTIONS) {
    const value = (stored as Record<string, unknown>)[action];
    if (typeof value === 'string' || value === null) hotkeys[action] = value;
  }
  return hotkeys;
}

/** Rune overlay settings the app can use; anything else falls back to the defaults. */
function upgradeRunes(stored: unknown): RunesSettings {
  const raw = (stored && typeof stored === 'object' ? stored : {}) as Partial<Record<keyof RunesSettings, unknown>>;
  const share = (value: unknown) => typeof value === 'number' && value >= 0 && value <= 1;
  const position = Array.isArray(raw.position) && raw.position.length === 2 && raw.position.every(share) ? (raw.position as [number, number]) : null;
  const opacity = typeof raw.opacity === 'number' && raw.opacity >= RUNES_OPACITY_MIN && raw.opacity <= 1 ? raw.opacity : RUNES_OPACITY_DEFAULT;
  return { position, opacity };
}

const isHotkey = (value: unknown): value is string | null | undefined => value == null || typeof value === 'string';

function isChatCommand(command: unknown): command is ChatCommand {
  const c = command as Partial<ChatCommand> | null;
  return typeof c?.text === 'string' && typeof c.send === 'boolean' && isHotkey(c.hotkey);
}

/** Stash search groups and presets the settings page and the host can read; damaged ones are dropped. */
function withValidEntries(groups: StashSearchGroup[]): StashSearchGroup[] {
  return groups
    .filter((group) => group && typeof group === 'object' && Array.isArray(group.entries))
    .map((group) => ({
      ...group,
      entries: group.entries.filter((entry) => typeof entry?.text === 'string' && isHotkey(entry.hotkey)),
    }));
}

/**
 * PoE1 map marks of version 2: a mark moves to the PoE2 mod that replaces it or is dropped, and
 * the PoE2 default marks are added where the mod has no entry yet. The user's other marks stay.
 */
function upgradeMapCheck(config: MapCheckConfig): MapCheckConfig {
  const stats = Array.isArray(config.selectedStats) ? config.selectedStats : [];
  const selectedStats = stats.flatMap((entry) => {
    if (!Object.hasOwn(POE1_MAP_CHECK_MATCHERS, entry.matcher)) return [entry];
    const matcher = POE1_MAP_CHECK_MATCHERS[entry.matcher];
    return matcher && !stats.some((other) => other.matcher === matcher) ? [{ ...entry, matcher }] : [];
  });
  return withDefaultMarks({ ...config, selectedStats }, DEFAULT_MAP_CHECK.selectedStats);
}

/** Adds the default `marks` whose mod has no entry yet. */
function withDefaultMarks(config: MapCheckConfig, marks: ReadonlyArray<{ matcher: string; decision: string }>): MapCheckConfig {
  const selectedStats = Array.isArray(config.selectedStats) ? [...config.selectedStats] : [];
  for (const entry of marks) {
    if (!selectedStats.some((other) => other.matcher === entry.matcher)) selectedStats.push({ ...entry });
  }
  return { ...config, selectedStats };
}

/** PoE1 stash search presets of version 2 become the PoE2 ones; edited presets and groups stay. */
function upgradeStashSearch(groups: StashSearchGroup[]): StashSearchGroup[] {
  return groups.map((group) => ({
    ...group,
    entries: (group.entries ?? []).map((entry) =>
      Object.hasOwn(POE1_STASH_SEARCH_TEXTS, entry.text) ? { ...entry, text: POE1_STASH_SEARCH_TEXTS[entry.text] } : entry,
    ),
  }));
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

/**
 * This game's settings in the file. Without a part of its own (PoE 2 opened for the first time) there are only
 * the shared ones, which are current: `upgradeSettings` would take no version for its oldest format.
 */
export function storedSettings(file: SettingsFile): Partial<Settings> | undefined {
  const joined = joinSettings(file, GAME) as Partial<Settings> | undefined;
  return joined && !file[GAME] ? { ...joined, configVersion: SETTINGS_VERSION } : joined;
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
  firstStart = isEmptyFile(file);
  const stored = storedSettings(file);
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

export function updateSettings(patch: Partial<Settings>): void {
  const before = state();
  const after = { ...before, ...patch };
  state.set(after);
  void persist?.(before, after).catch((e) => console.error('Saving settings failed', e));
}
