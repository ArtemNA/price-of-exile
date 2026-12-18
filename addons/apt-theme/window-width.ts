import type { PopupSide } from '../../src/app/host';

/** The price check's column, CSS px. */
export const COLUMN_WIDTH = 480;
/** Room beside the column for the min / max panel, two columns of related items and for dragging it. */
export const BESIDE_WIDTH = 520;

/**
 * The window of the price check: the column and, on the side facing the screen centre (both sides when
 * centred), transparent room. Always the same for a side: a window that changed with the item or with the
 * pointer moved the column for a few frames (FINDINGS F-88).
 */
export function windowWidth(side: PopupSide): number {
  return COLUMN_WIDTH + (side === 'centre' ? 2 : 1) * BESIDE_WIDTH;
}
