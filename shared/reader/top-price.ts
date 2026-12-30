import type { ReaderLabel } from './label';

/** The most valuable row stands out, and those whose price is within this share of it. */
const READER_TOP_TOLERANCE = 0.05;

/** A label with what its row is worth (the whole stack), to compare the rows. */
export interface ValuedLabel extends ReaderLabel {
  divines?: number;
}

/**
 * Marks the most valuable row, together with those worth nearly the same. None while a price is still
 * loading (the mark would jump from row to row), or when no row is worth more than the others.
 */
export function markTop(labels: ValuedLabel[]): ReaderLabel[] {
  const values = labels.flatMap(({ divines }) => (divines === undefined ? [] : [divines]));
  const from = Math.max(...values) * (1 - READER_TOP_TOLERANCE);
  const some = !labels.some(({ kind }) => kind === 'pending') && values.some((value) => value < from);
  return labels.map(({ divines, ...label }) => (some && divines !== undefined && divines >= from ? { ...label, top: true } : label));
}
