import { validOffset } from '../price-check/column-drag';

/** How far the popup stands from where the host opens it (the game's centre), CSS px. */
export interface PopupOffset {
  x: number;
  y: number;
}

/** The windows of the item check hotkey. */
export const CHECK_KINDS = ['item', 'map', 'craft'] as const;
export type CheckKind = (typeof CHECK_KINDS)[number];
export type CheckOffsets = Partial<Record<CheckKind, PopupOffset>>;
export type PopupKind = CheckKind | 'stash';

/** The stored places the app can use. */
export function validCheckOffsets(stored: unknown): CheckOffsets {
  const offsets: CheckOffsets = {};
  for (const kind of CHECK_KINDS) {
    const offset = validOffset((stored as CheckOffsets | null | undefined)?.[kind]);
    if (offset) offsets[kind] = { x: offset.x, y: offset.y };
  }
  return offsets;
}
