// Where the user left the price check's column inside its window: dragged by the title bar, its bottom by the
// strip under it. Kept per side of the game the popup opens on (addons/apt-theme/apt-column.ts draws it).

import type { PopupSide } from '../host';

/** How far the column stands from where the popup puts it, CSS px. */
export interface ColumnOffset {
  x: number;
  y: number;
  /** Where the user set the column's bottom: its height at most, CSS px (none: the default share). */
  height?: number;
}

export type ColumnOffsets = Partial<Record<PopupSide, ColumnOffset>>;

const SIDES: readonly PopupSide[] = ['left', 'right', 'centre'];

/** A stored place as the app can use it: finite numbers, or nothing. */
export function validOffset(stored: unknown): ColumnOffset | null {
  const value = stored as Partial<ColumnOffset> | null | undefined;
  if (!value || !Number.isFinite(value.x) || !Number.isFinite(value.y)) return null;
  const height = Number.isFinite(value.height) && value.height! > 0 ? { height: value.height } : {};
  return { x: value.x!, y: value.y!, ...height };
}

export function validOffsets(stored: unknown): ColumnOffsets {
  const offsets: ColumnOffsets = {};
  for (const side of SIDES) {
    const offset = validOffset((stored as ColumnOffsets | null | undefined)?.[side]);
    if (offset) offsets[side] = offset;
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

const clamp = (value: number, min: number, max: number) => Math.round(Math.min(Math.max(value, min), Math.max(min, max))) || 0; // no -0

/**
 * The place for a drag: the start plus how far the pointer went, with the whole column inside the window
 * across and its title bar inside it down (the column may run off the bottom: its listings scroll).
 */
export function dragColumn(start: ColumnOffset, dx: number, dy: number, bounds: DragBounds): ColumnOffset {
  return {
    ...start,
    x: clamp(start.x + dx, -bounds.left, bounds.windowWidth - bounds.left - bounds.width),
    y: clamp(start.y + dy, -bounds.top, bounds.windowHeight - bounds.top - bounds.titleHeight),
  };
}

/** The title bar's height, CSS px: at least this much of the column stays inside the window. */
export const TITLE_HEIGHT = 24;

/** A kept place inside this window, which may be smaller than the one it was left in (another resolution or scale). */
export function keepInside(offset: ColumnOffset, side: PopupSide, width: number, window: { width: number; height: number }): ColumnOffset {
  const room = Math.max(0, window.width - width);
  const left = side === 'left' ? 0 : side === 'right' ? room : room / 2;
  return dragColumn(offset, 0, 0, { left, top: 0, width, titleHeight: TITLE_HEIGHT, windowWidth: window.width, windowHeight: window.height });
}

/** The shortest the user can make the column: the name plate, a few lines and Search stay usable. */
export const MIN_COLUMN_HEIGHT = 320;

/** The height for a drag of the bottom edge: no lower than the window's bottom (`top`: the column's top in it). */
export function resizeColumn(startHeight: number, dy: number, top: number, windowHeight: number): number {
  return clamp(startHeight + dy, MIN_COLUMN_HEIGHT, windowHeight - top);
}

/** How tall the column may be by default, % of the game's height: at full height nobody finds out it can be set. */
export const DEFAULT_COLUMN_SHARE = 80;

/**
 * The column's greatest height (CSS): the user's bottom or the default share, and as much more as a tall card
 * needs to leave the listings their least height (`need`); never past the window's bottom.
 */
export function columnHeight({ y, height }: ColumnOffset, need: number): string {
  const bottom = `calc(100% - ${y}px)`;
  const limit = `min(${height ? `${height}px` : `${DEFAULT_COLUMN_SHARE}%`}, ${bottom})`;
  return need ? `max(${limit}, min(${need}px, ${bottom}))` : limit;
}
