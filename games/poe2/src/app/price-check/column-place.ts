import { effect, signal } from '@angular/core';
import { type ColumnOffset, keepInside } from '@shared/price-check/column-drag';
import { PRICE_CHECK_FULL_HEIGHT } from '../constants';
import { settings, updateSettings } from '../core/settings';
import { host, type PopupSide } from '../host';
import { popupCheck, revealPopup } from '../popup-window/reveal';

/** The price check's column, CSS px. */
export const COLUMN_WIDTH = 480;
/** The most room beside the column on each side (a listed item's card): the column can be dragged this far. */
export const BESIDE_WIDTH = 520;

/** The side of the game the popup is on: a place is kept for each. */
export const popupSide = signal<PopupSide>('center');

/**
 * A check without listings (a question, a message): the window is as tall as the game and has the price check's
 * room beside the column. A window of the column alone cut a column the user had dragged aside (FINDINGS F-101).
 */
export function fitColumn(): void {
  effect(() => {
    popupCheck();
    void host.fitPopup('price-check', COLUMN_WIDTH + 2 * BESIDE_WIDTH, PRICE_CHECK_FULL_HEIGHT).then((side) => {
      popupSide.set(side);
      revealPopup();
    });
  });
}

/**
 * Where the user left the column on this side. The window is not always as wide as the one it was dragged in
 * (another item, a smaller game): a centred column is brought back inside this `window`.
 */
export function columnPlace(window: { width: number; height: number }): ColumnOffset {
  const offset = settings().columnOffsets[popupSide()] ?? { x: 0, y: 0 };
  return popupSide() === 'center' ? keepInside(offset, COLUMN_WIDTH, window) : offset;
}

export function saveColumnPlace(offset: ColumnOffset): void {
  const columnOffsets = { ...settings().columnOffsets };
  if (offset.x || offset.y || offset.height) columnOffsets[popupSide()] = offset;
  else delete columnOffsets[popupSide()];
  updateSettings({ columnOffsets });
}
