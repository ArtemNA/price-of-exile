import type { PricedRow } from './reader-rows';
import type { ValuedLabel } from '@shared/reader/top-price';

/** An item of the Ritual window: its cells in screen pixels, and what it is by its picture. */
export interface RitualItem {
  x: number;
  y: number;
  width: number;
  height: number;
  /** "UNIQUE::Mageblood": every item (or its other spelling) with this picture; none when not recognized. */
  names: string[];
  /** Items with a picture too like it to be sure. */
  others: string[];
}

/** The items it may be, as the reader's rows. `known`: the game data has the item by this name. */
export function ritualRows(item: RitualItem, known: (ns: string, name: string) => boolean): PricedRow[] {
  const { x, y, width, height } = item;
  return item.names.map((id) => {
    const at = id.indexOf('::');
    const [ns, name] = [id.slice(0, at), id.slice(at + 2)];
    return { line: { text: name, x, y, width, height }, quantity: 1, read: name, item: { ns, name, refName: name }, ...(!known(ns, name) && { ninjaOnly: true }) };
  });
}

/**
 * The item's price: of the likeliest item, with a "?" when another looks the same. Of several with one
 * picture it is the one that has a price, the dearest if more do.
 */
export function ritualLabel(item: RitualItem, rows: PricedRow[], price: (row: PricedRow) => ValuedLabel): ValuedLabel {
  const { x, y, width, height } = item;
  const place = { x, y, width, height };
  const labels = rows.map(price);
  const priced = labels.filter((label) => label.divines !== undefined).sort((a, b) => b.divines! - a.divines!);
  const best = priced[0] ?? labels.find((label) => label.kind === 'pending') ?? labels[0];
  if (!best) return { ...place, text: '?', kind: 'unknown', row: 'not recognized' };
  const row = item.others.length ? `${best.row} (or ${item.others.map((id) => id.replace(/^.*::/, '')).join(', ')})` : best.row;
  const unsure = best.kind === 'price' && (item.others.length > 0 || priced.some((label) => label.text !== best.text));
  return { ...best, ...place, row, text: unsure ? `${best.text}?` : best.text };
}
