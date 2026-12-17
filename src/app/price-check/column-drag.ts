// The price check's column can be dragged by its title bar inside the (transparent, game-sized)
// popup window; where it was left is kept per side of the game the popup opens on (the owner,
// 2026-12-17: "drag by title, remember"). The window itself does not move: what stands beside the
// column (its side panel, related items, the listing preview) moves with it.

import type { PopupSide } from '../host';

/** How far the column stands from where the popup puts it, CSS px. */
export interface ColumnOffset {
  x: number;
  y: number;
  /** Where the user set the column's bottom: its height at most, CSS px (none: down to the window's bottom). */
  height?: number;
}

export type ColumnOffsets = Partial<Record<PopupSide, ColumnOffset>>;

const SIDES: readonly PopupSide[] = ['left', 'right', 'center'];

/** Stored offsets as the app can use them: finite numbers per known side, anything else dropped. */
export function upgradeColumnOffsets(stored: unknown): ColumnOffsets {
  const offsets: ColumnOffsets = {};
  if (!stored || typeof stored !== 'object') return offsets;
  for (const side of SIDES) {
    const value = (stored as Record<string, unknown>)[side] as Partial<ColumnOffset> | undefined;
    if (!value || !Number.isFinite(value.x) || !Number.isFinite(value.y)) continue;
    offsets[side] = { x: value.x!, y: value.y! };
    if (Number.isFinite(value.height) && value.height! > 0) offsets[side]!.height = value.height;
  }
  return offsets;
}

/** The column's box where the popup puts it (no offset), and the window's size, CSS px. */
export interface DragBounds {
  left: number;
  top: number;
  width: number;
  /** The part that must stay on screen to drag it back: the title bar. */
  titleHeight: number;
  windowWidth: number;
  windowHeight: number;
}

/**
 * The offset for a drag: the start offset plus how far the pointer went, kept so the whole column
 * stays inside the window across and its title bar stays inside it down (the column may run off the
 * bottom: its listings scroll).
 */
export function dragColumn(start: ColumnOffset, dx: number, dy: number, bounds: DragBounds): ColumnOffset {
  const minX = -bounds.left;
  const maxX = bounds.windowWidth - bounds.left - bounds.width;
  const minY = -bounds.top;
  const maxY = bounds.windowHeight - bounds.top - bounds.titleHeight;
  const clamp = (value: number, min: number, max: number) => Math.round(Math.min(Math.max(value, min), Math.max(min, max))) || 0; // no -0
  return { ...start, x: clamp(start.x + dx, minX, maxX), y: clamp(start.y + dy, minY, maxY) };
}

/** The shortest the user can make the column: the name plate, a few lines and Search stay usable. */
export const MIN_COLUMN_HEIGHT = 320;

/**
 * The column's height for a drag of its bottom edge: the start height plus how far the pointer went, at
 * least MIN_COLUMN_HEIGHT and no lower than the window's bottom (`top`: the column's top in the window).
 */
export function resizeColumn(startHeight: number, dy: number, top: number, windowHeight: number): number {
  const max = Math.max(MIN_COLUMN_HEIGHT, windowHeight - top);
  return Math.round(Math.min(Math.max(startHeight + dy, MIN_COLUMN_HEIGHT), max));
}
