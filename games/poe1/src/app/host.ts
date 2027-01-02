import type { ReaderLabel } from '@shared/reader/label';
import { invoke } from '@tauri-apps/api/core';
import type { Game } from '@shared/game';
import { GAME, type HotkeyAction } from './constants';
import type { ChatCommand } from './core/settings';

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
  action: 'wiki' | 'poedb' | 'craft-of-exile' | 'filterblade' | 'stash-search';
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

/** The corner message: the start message, or a new version found (being installed or not). */
export type ToastMessage = { kind: 'start' } | { kind: 'update'; version: string; installing: boolean };

export const host = {
  /** Title and state of this page's game. */
  getStatus: () => invoke<Status>('get_status', { game: GAME }),
  /** True for the first settings page of this run: it does the work of the app's start. */
  claimStart: () => invoke<boolean>('claim_start'),
  /** The popup's page listens for checks: the host sends the ones that waited for it. */
  popupReady: () => invoke<void>('popup_ready', { game: GAME }),
  /** The settings window goes to the settings of `game`: its page loads instead of this one. */
  selectSettingsGame: (game: Game) => invoke<void>('select_settings_game', { game }),
  /** Game window title and hotkeys from the settings; returns a message per unusable hotkey. */
  setHostConfig: (
    gameTitle: string,
    hotkeys: Record<HotkeyAction, string | null>,
    commands: ChatCommand[],
    stashPresets: StashHotkey[],
  ) => invoke<string[]>('set_host_config', { game: GAME, gameTitle, hotkeys, commands, stashPresets }),
  hidePopup: () => invoke<void>('hide_popup'),
  /** Shows the popup for the craft helper the page has again; false when the game is not in front. */
  showCraft: (cursor: Point) => invoke<boolean>('show_craft', { cursor }),
  /** The popup stays: clicks beside it and Esc go to the game. */
  pinPopup: (pinned: boolean) => invoke<void>('pin_popup', { pinned }),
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
  /** Resizes the shown popup to its content (logical pixels), centred on the game. */
  /** `target`: the check the size was measured for; the host ignores it when another one shows. */
  /** `place`: how far from there the user left it, CSS px. */
  fitPopup: (target: CheckTarget, width: number, height: number, place: Point = { x: 0, y: 0 }) =>
    invoke<void>('fit_popup', { target, width, height, ...place }),
  /**
   * Puts the shown popup (x, y) CSS px from where it opens, kept inside the game; resolves to the place it
   * got, or null when `target` is not what the popup shows.
   */
  movePopup: (target: CheckTarget, x: number, y: number) => invoke<Point | null>('move_popup', { target, x, y }),
  /** The start message in the screen corner, for a few seconds. */
  showToast: (message?: ToastMessage) => invoke<void>('show_toast', { message }),
  /** What the toast should show now (the page may load after it was asked). */
  toastMessage: () => invoke<ToastMessage>('toast_message'),
  openSettings: () => invoke<void>('open_settings'),
  /** The trade site of the game language: the built-in browser opens and makes requests there. */
  setTradeHost: (host: string) => invoke<void>('set_trade_host', { game: GAME, host }),
  /** Tray menu labels in the interface language. */
  setTrayLabels: (labels: { settings: string; browser: string; quit: string }) => invoke<void>('set_tray_labels', { labels }),
  /** The bare exe without the installer: no self-update. */
  isPortable: () => invoke<boolean>('is_portable'),
  /** The newer version, if there is one (GitHub, then the mirror). */
  updateCheck: () => invoke<string | null>('update_check'),
  /** Downloads the version found and starts its installer, which closes the app. */
  updateInstall: () => invoke<void>('update_install'),
  /** Shows the built-in browser (pathofexile.com), on `url` if given. */
  browserOpen: (url?: string) => invoke<void>('browser_open', { url: url ?? null }),
  /** The card of a listed item beside the popup, at the row from `rowTop` to `rowBottom` (page px). */
  listingCardShow: (card: unknown, rect: { top: number; bottom: number; left: number; right: number }) =>
    invoke<void>('listing_card_show', { card, rowTop: rect.top, rowBottom: rect.bottom, rowLeft: rect.left, rowRight: rect.right }),
  /** The card page drew the card it was sent (the host logs how long it took). */
  listingCardReady: (generation: number) => invoke<void>('listing_card_ready', { generation }),
  listingCardHide: () => invoke<void>('listing_card_hide'),
  /** Awakened PoE Trade's settings file as text, or null when it is not installed. */
  readAptConfig: () => invoke<string | null>('read_apt_config'),
  /** The labels for the price reader's window: prices on the Ritual window's items. */
  readerShow: (labels: ReaderLabel[]) => invoke<void>('reader_show', { labels }),
  /** The host took the keyboard back (popup hidden, game clicked). */
  popupLostKeyboard: () => (popupHasKeyboard = false),
};
