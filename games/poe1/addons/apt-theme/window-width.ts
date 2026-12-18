/** The price check's column, CSS px. */
export const COLUMN_WIDTH = 480;
/** Transparent room on each side of the column: for the min / max panel, two columns of related items and for dragging it. */
export const BESIDE_WIDTH = 520;

/**
 * The window of the price check, always the same: a window that changed with the item or with the pointer
 * moved the column for a few frames (FINDINGS F-88).
 */
export const WINDOW_WIDTH = COLUMN_WIDTH + 2 * BESIDE_WIDTH;
