// Where and how large a price stands on its item in the Ritual window. The reader's window lies over the item grid.
import type { ReaderLabel } from '@shared/reader/label';
import { READER_ITEM_FONT, READER_ITEM_FONT_MIN, READER_ITEM_HEIGHT, READER_ITEM_ICON, READER_ITEM_ICON_MIN, READER_ITEM_NARROW, READER_ITEM_WIDTH_MIN, RITUAL_COLUMNS } from '../constants';

/** The window as the host places it: screen pixels, and how many of them a CSS pixel is. */
export interface ReaderPlace {
  top: number;
  left: number;
  width: number;
  scale: number;
}

/** `font`, `icon`, `least` (width), `right` (from the window's right edge): pixels, on an item of the Ritual window; else the look's own. */
export type PlacedLabel = ReaderLabel & { font?: number; icon?: number; least?: number; right?: number };

/** For a narrow cell: "0.4" is "<1", and "8.9" whole when a "?" follows. A range (its item is wide) stays. */
function short(amount: string, unsure: boolean): string {
  const value = Number(amount);
  if (Number.isNaN(value)) return amount;
  return value < 1 ? '<1' : unsure ? String(Math.round(value)) : amount;
}

/** In the bottom right corner of its item. By the width the host gives: the window itself may not have it yet. */
export function placeOnItem(label: ReaderLabel & { x: number; width: number }, { top, left, width, scale }: ReaderPlace): PlacedLabel {
  const right = (left + width - label.x - label.width) / scale + 1;
  const cell = width / scale / RITUAL_COLUMNS;
  const height = Math.max(READER_ITEM_FONT_MIN + 3, Math.round(cell * READER_ITEM_HEIGHT));
  const icon = Math.max(READER_ITEM_ICON_MIN, Math.round(cell * READER_ITEM_ICON));
  const unsure = label.text.endsWith('?');
  const parts = label.parts?.map((part) => (cell < READER_ITEM_NARROW ? { ...part, amount: short(part.amount, unsure) } : part));
  // As large as fits across the item beside the icon: a digit takes about 0.62 of its size.
  const letters = (parts?.[0]?.amount.length ?? 1) + (parts && unsure ? 1 : 0);
  const font = Math.max(READER_ITEM_FONT_MIN, Math.min(cell * READER_ITEM_FONT, (label.width / scale - icon * 0.8 - 5) / (letters * 0.62)));
  return { ...label, parts, icon, font, least: cell * READER_ITEM_WIDTH_MIN, right, y: (label.y + label.height - top) / scale - height - 1, height };
}
