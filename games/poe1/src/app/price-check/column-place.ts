import { effect } from '@angular/core';
import { type ColumnOffset, keepInside } from '@shared/price-check/column-drag';
import { PRICE_CHECK_FULL_HEIGHT } from '../constants';
import { settings, updateSettings } from '../core/settings';
import { host } from '../host';
import { popupCheck, revealPopup } from '../popup-window/reveal';

/** The price check's column, CSS px. */
export const COLUMN_WIDTH = 480;
/** Transparent room on each side of the column: for the min / max panel, two columns of related items and for dragging it. */
export const BESIDE_WIDTH = 520;

/**
 * The window of the price check, always the same: a window that changed with the item or with the pointer
 * moved the column for a few frames (FINDINGS F-88).
 */
export const WINDOW_WIDTH = COLUMN_WIDTH + 2 * BESIDE_WIDTH;

/** Fits the window to the column and the room beside it, again for each check, and shows the popup once it has its size. */
export function fitColumn(): void {
  effect(() => {
    popupCheck();
    void host.fitPopup('price-check', WINDOW_WIDTH, PRICE_CHECK_FULL_HEIGHT).then(() => revealPopup());
  });
}

/** Where the user left the column. A place kept in a larger game is brought back inside this `window`. */
export function columnPlace(window: { width: number; height: number }): ColumnOffset {
  return keepInside(settings().columnOffset, COLUMN_WIDTH, window);
}

export function saveColumnPlace(columnOffset: ColumnOffset): void {
  updateSettings({ columnOffset });
}
