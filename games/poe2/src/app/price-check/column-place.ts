import { effect, signal } from '@angular/core';
import type { ColumnOffset } from '@shared/price-check/column-drag';
import { PRICE_CHECK_FULL_HEIGHT } from '../constants';
import { settings, updateSettings } from '../core/settings';
import { host, type PopupSide } from '../host';
import { popupCheck } from '../popup-window/reveal';

/** The price check's column, CSS px. */
export const COLUMN_WIDTH = 480;

/** The side of the game the popup is on: a place is kept for each. */
export const popupSide = signal<PopupSide>('center');

/** A check without listings (a question, a message): the window is the column alone, as tall as the game. */
export function fitColumn(): void {
  effect(() => {
    popupCheck();
    void host.fitPopup('price-check', COLUMN_WIDTH, PRICE_CHECK_FULL_HEIGHT);
  });
}

/** Where the user left the column on this side. */
export function columnPlace(_window: { width: number; height: number }): ColumnOffset {
  return settings().columnOffsets[popupSide()] ?? { x: 0, y: 0 };
}

export function saveColumnPlace(offset: ColumnOffset): void {
  const columnOffsets = { ...settings().columnOffsets };
  if (offset.x || offset.y || offset.height) columnOffsets[popupSide()] = offset;
  else delete columnOffsets[popupSide()];
  updateSettings({ columnOffsets });
}
