import { invoke } from '@tauri-apps/api/core';
import type { Game } from '@shared/game';
import { GAME, type CopyKey, type HotkeyAction, type PopupPosition } from './constants';
import type { ChatCommand, Settings } from './core/settings';
import type { ItemAction } from './core/item-links';

/** A stash search preset with a hotkey, for the host. */
export interface StashHotkey {
  hotkey: string;
  text: string;
}

/**
 * Whether the popup currently holds the keyboard. Tracked here rather than read from
 * `document.hasFocus()`, which WebView2 keeps reporting as true after the window lost focus.
 */
let popupHasKeyboard = false;

export interface Point {
  x: number;
  y: number;
}

export interface Rect extends Point {
  width: number;
  height: number;
}

/** Which popup the host shows: a check of the hovered item or the stash search panel. */
export type CheckTarget = 'price-check' | 'item-check' | 'stash-search';

/** Payload of the `item-text` event, emitted to the popup after a price or item check hotkey. */
export interface ItemTextEvent {
  /** Which hotkey copied the item. */
  target: CheckTarget;
  text: string;
  cursor: Point;
  gameRect: Rect;
  elapsedMs: number;
}

/** Payload of the `item-action` event: a link or stash search hotkey, handled without showing the popup. */
export interface ItemActionEvent {
  action: ItemAction;
  text: string;
}

export interface ForegroundEvent {
  title: string;
  /** The game in front, if any. */
  game: Game | null;
}

export interface Status {
  gameTitle: string;
  gameActive: boolean;
}

/** What the host gets of the settings (`set_host_config`). */
export interface HostConfig {
  gameTitle: string;
  hotkeys: Record<HotkeyAction, string | null>;
  /** Chat commands with text. */
  commands: ChatCommand[];
  /** Stash search presets with a hotkey and text, of the groups whose hotkeys are on. */
  stashPresets: StashHotkey[];
  popupPosition: PopupPosition;
  /** The advanced descriptions key instead of the game config's; null = the game config. */
  copyKey: CopyKey | null;
}

/** The part of the settings the host needs: it keeps no settings of its own. */
export function hostConfig(settings: Settings): HostConfig {
  const { gameTitle, hotkeys, commands, stashSearch, popupPosition, copyKey } = settings;
  const stashPresets = stashSearch
    .filter((group) => group.enableHotkeys)
    .flatMap((group) => group.entries)
    .filter((entry) => entry.hotkey && entry.text.trim())
    .map((entry) => ({ hotkey: entry.hotkey!, text: entry.text }));
  return { gameTitle, hotkeys, commands: commands.filter((command) => command.text.trim()), stashPresets, popupPosition, copyKey };
}

/** Which side of the game the popup is on: next to the stash ('left'), the inventory ('right'), or centred. */
export type PopupSide = 'left' | 'right' | 'center';

/** Where the copy keys came from: the settings, the game config, or the default (config not read). */
export type CopyKeysSource = 'settings' | 'game-config' | 'default';

/** The keys the host presses to copy an item (`get_copy_keys`). */
export interface CopyKeysStatus {
  /** "Ctrl+Alt+C". */
  keys: string;
  source: CopyKeysSource;
  /** The game config file, or why it could not be read. */
  detail: string;
  /** They changed since the last read: send the hotkeys again, so the host refuses the new copy keys. */
  changed: boolean;
}

/** A price beside a row of the Expedition panel: its top and height in screen pixels; or on an item of the Ritual window. */
export interface ReaderLabel {
  y: number;
  height: number;
  /** Left and width of the item in the Ritual window. */
  x?: number;
  width?: number;
  text: string;
  kind: 'price' | 'unknown' | 'pending';
  /** The price as amounts with the currency's icon: the stack's, then each one's (several only). */
  parts?: ReaderPricePart[];
  /** The row as matched ("3x Gemcutter's Prism"), for the host's log. */
  row?: string;
  /** The item may be another one that looks like it: "?" after the price. */
  unsure?: boolean;
  /** The most valuable of the rows on screen (or within a few percent of it). */
  top?: boolean;
}

/** An amount of a currency, shown with the game's icon of it (its trade id when there is none). */
export interface ReaderPricePart {
  amount: string;
  currency: string;
  icon?: string;
  each?: boolean;
}

/** The rune overlay's state, as the host keeps it (`runes.rs`). */
export interface RunesState {
  enabled: boolean;
  moving: boolean;
}

/** The corner message: the start message, or a new version found (being installed or not). */
export type ToastMessage = { kind: 'start' } | { kind: 'update'; version: string; installing: boolean };

/** How long a trade request took (trade-request.ts), for the log. */
export interface TradeTiming {
  kind: string;
  /** HTTP status; null when no answer came. */
  status: number | null;
  error: string | null;
  /** In our queue for the site's limits. */
  queueMs: number;
  /** From sending the request to its whole answer. */
  siteMs: number;
  /** The fullest of the site's limits after it, "12/50". */
  limit: string;
}

export const host = {
  /** Title and state of this page's game. */
  getStatus: () => invoke<Status>('get_status', { game: GAME }),
  /** True for the first settings page of this run: it does the work of the app's start. */
  claimStart: () => invoke<boolean>('claim_start'),
  /** The popup's page listens for checks: the host sends the ones that waited for it. */
  popupReady: () => invoke<void>('popup_ready', { game: GAME }),
  /** The settings window goes to the settings of `game`: its page loads instead of this one. */
  selectSettingsGame: (game: Game) => invoke<void>('select_settings_game', { game }),
  /** Exiled Exchange 2's settings file as text, or null when it is not on this computer. */
  readEe2Config: () => invoke<string | null>('read_ee2_config'),
  /** Game window title, hotkeys and copy key from the settings; returns a message per unusable hotkey. */
  setHostConfig: (config: HostConfig) => invoke<string[]>('set_host_config', { game: GAME, ...config }),
  /** Reads the copy keys again (from the game config unless the settings set them). */
  getCopyKeys: () => invoke<CopyKeysStatus>('get_copy_keys'),
  hidePopup: () => invoke<void>('hide_popup'),
  /** The popup takes the keyboard (for typing into a field); false if Windows refused. */
  popupFocusInput: async () => (popupHasKeyboard = await invoke<boolean>('popup_focus_input')),
  /** Keyboard back to the game; no-op when the popup does not have it. */
  popupReleaseFocus: async () => {
    if (!popupHasKeyboard) return;
    popupHasKeyboard = false;
    await invoke<void>('popup_release_focus');
  },
  /** Hides the popup and types `text` into the game's stash search (Ctrl+F, paste, Enter). */
  stashSearch: (text: string) => invoke<void>('stash_search', { text }),
  /**
   * Resizes the shown popup to its content (logical pixels), keeping its side and anchor; a price
   * check height of PRICE_CHECK_FULL_HEIGHT or more takes the whole game height. Returns the side.
   * `target` is the check that was measured: the host ignores a size for another check than the one
   * it shows (a map check reflowing in a window just widened for a price check).
   */
  fitPopup: (target: CheckTarget, width: number, height: number) =>
    invoke<PopupSide>('fit_popup', { target, width, height }),
  /** Moves the shown popup by (dx, dy) CSS px, kept inside the game; resolves to how far it moved. */
  movePopup: (dx: number, dy: number) => invoke<[number, number]>('move_popup', { dx, dy }),
  /** The corner message (the start message unless given another), for a few seconds. */
  showToast: (message?: ToastMessage) => invoke<void>('show_toast', { message: message ?? null }),
  /** What the toast should show now (its page may load after it was asked). */
  toastMessage: () => invoke<ToastMessage>('toast_message'),
  openSettings: () => invoke<void>('open_settings'),
  /** The trade site of the game language: the built-in browser opens and makes requests there. */
  setTradeHost: (host: string) => invoke<void>('set_trade_host', { game: GAME, host }),
  /** Tray menu labels in the interface language. */
  setTrayLabels: (labels: { settings: string; browser: string; quit: string }) => invoke<void>('set_tray_labels', { labels }),
  /** Never fails: a lost log line must not lose the answer it is about. */
  logTrade: (timing: TradeTiming) => void invoke<void>('log_trade', { timing }).catch(() => undefined),
  /** The bare exe without the installer: no self-update. */
  isPortable: () => invoke<boolean>('is_portable'),
  /** The newer version, if there is one (GitHub, then the mirror). */
  updateCheck: () => invoke<string | null>('update_check'),
  /** Downloads the version found and starts its installer, which closes the app. */
  updateInstall: () => invoke<void>('update_install'),
  /** Shows the built-in browser (pathofexile.com), on `url` if given. */
  browserOpen: (url?: string) => invoke<void>('browser_open', { url: url ?? null }),
  /** The rune overlay: on or off, and move mode. */
  runesState: () => invoke<RunesState>('runes_state'),
  runesSetEnabled: (enabled: boolean) => invoke<void>('runes_set_enabled', { enabled }),
  runesSetMoving: (moving: boolean) => invoke<void>('runes_set_moving', { moving }),
  /** Where the settings keep it, as a share of the game window; null = the default place. */
  runesSetPosition: (position: [number, number] | null) => invoke<void>('runes_set_position', { position }),
  runesResetPosition: () => invoke<void>('runes_reset_position'),
  /** Drags the overlay by CSS pixels; returns its new place as a share of the game window. */
  runesDrag: (dx: number, dy: number) => invoke<[number, number] | null>('runes_drag', { dx, dy }),
  /** The price reader: the game language for the OCR and the panel's place (null: the default). */
  readerSetConfig: (lang: string, region: [number, number, number, number] | null) => invoke<void>('reader_set_config', { lang, region }),
  /** Prices to show beside the panel's rows (from the popup page). */
  readerShow: (labels: ReaderLabel[]) => invoke<void>('reader_show', { labels }),
  readerHide: () => invoke<void>('reader_hide'),
  /** The host took the keyboard back (popup hidden, game clicked). */
  popupLostKeyboard: () => (popupHasKeyboard = false),
};
