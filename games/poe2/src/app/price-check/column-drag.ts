// Where the price check's column was left is kept per side of the game the popup opens on (the owner,
// 2026-12-17: "drag by title, remember").

import { type ColumnOffset, validOffset } from '@shared/price-check/column-drag';
import type { PopupSide } from '../host';

export * from '@shared/price-check/column-drag';

export type ColumnOffsets = Partial<Record<PopupSide, ColumnOffset>>;

const SIDES: readonly PopupSide[] = ['left', 'right', 'center'];

/** Stored offsets as the app can use them: finite numbers per known side, anything else dropped. */
export function upgradeColumnOffsets(stored: unknown): ColumnOffsets {
  const offsets: ColumnOffsets = {};
  for (const side of SIDES) {
    const offset = validOffset((stored as Record<string, unknown> | null | undefined)?.[side]);
    if (offset) offsets[side] = offset;
  }
  return offsets;
}
