// Prices on the items of the Ritual window (Alt+X). The host tells the items by their pictures
// (`src-tauri/src/ritual`); here each gets its price, and the price reader's window shows it on the item.
import { effect, type Injector, signal, untracked } from '@angular/core';
import type { ReaderLabel } from '@shared/reader/label';
import { markTop, type ValuedLabel } from '@shared/reader/top-price';
import { listen } from '@tauri-apps/api/event';
import { READER_ITEMS_EVENT } from '../constants';
import { type ChaosRates, currencyIcon, currencyName, currencyRates, refreshExchangeRates } from '../core/currency-rates';
import { autoCurrency, displayRounding, type NinjaPrice, type PriceDb } from '../core/ninja-prices';
import { host } from '../host';

/** An item of the Ritual window: its cells in screen pixels, and what it is by its picture. */
export interface RitualItem {
  x: number;
  y: number;
  width: number;
  height: number;
  /**
   * "UNIQUE::Tabula Rasa": every item with this picture; none when not recognized. "BASE::" is what a rare
   * item is made of, "CORPSE::" one of any quality.
   */
  names: string[];
  /** Items with a picture too like it to be sure. */
  others: string[];
  /** How many its cell says there are; 0 when the number could not be read, null when there is none. */
  count: number | null;
}

/** What the prices are looked up in: names to chaos (the exchange's and poe.ninja's), and poe.ninja's lines. */
export interface RitualPriceSources {
  rates: ChaosRates;
  prices: PriceDb;
}

const CORPSE_QUALITIES = ['Imperfect ', '', 'Perfect '];
/** Links cost, and the window's pictures do not tell them: the price without them is meant. */
const LINKED = /\b[56]L\b/;
/** These always have six: poe.ninja lists them no other way. */
const ALWAYS_LINKED = ['Tabula Rasa', 'Skin of the Loyal', 'Skin of the Lords', 'Oni-Goroshi'];

const split = (id: string) => {
  const at = id.indexOf('::');
  return { ns: id.slice(0, at), name: id.slice(at + 2) };
};

interface UniqueLines {
  lines: NinjaPrice[];
  /** poe.ninja has the unique with links only, and it may come without. */
  linked: boolean;
}

/** poe.ninja's lines of each unique: the linked ones only where there are no others. */
function uniqueLines(prices: PriceDb): Map<string, UniqueLines> {
  const out = new Map<string, UniqueLines>();
  for (const [id, price] of prices) {
    if (!id.startsWith('UNIQUE::')) continue;
    const linked = LINKED.test(price.variant ?? '') && !ALWAYS_LINKED.includes(price.name);
    const found = out.get(price.name);
    if (!found || (found.linked && !linked)) out.set(price.name, { lines: [price], linked });
    else if (found.linked === linked) found.lines.push(price);
  }
  return out;
}

/** In chaos; `sure`: false where the item comes in kinds of different prices, and this is the cheapest, or only a linked one is known. */
interface Found {
  from: number;
  to: number;
  sure: boolean;
}

function priceOf(id: string, { rates, prices }: RitualPriceSources, uniques: Map<string, UniqueLines>): Found | null {
  const { ns, name } = split(id);
  if (ns === 'ITEM') {
    const chaos = rates.get(name) ?? prices.get(id)?.chaos;
    return chaos ? { from: chaos, to: chaos, sure: true } : null;
  }
  const values =
    ns === 'UNIQUE'
      ? (uniques.get(name)?.lines ?? []).map((line) => line.chaos)
      : ns === 'CORPSE'
        ? CORPSE_QUALITIES.flatMap((quality) => prices.get(`ITEM::${quality}${name}`)?.chaos ?? [])
        : [];
  if (!values.length) return null;
  const [from, to] = [Math.min(...values), Math.max(...values)];
  // A corpse's quality does not show in its picture: from what the cheapest costs to what the dearest does.
  return ns === 'CORPSE' ? { from, to, sure: true } : { from, to: from, sure: to === from && !uniques.get(name)?.linked };
}

/** Short: one digit is enough below one chaos ("0.3"). */
const amount = (value: number) => (value > 0 && value < 0.95 ? String(Number(value.toPrecision(1))) : displayRounding(value));

/**
 * The item's price, with a "?" where it may be another item's or number's. None at all for what has no
 * price of its own: rare and magic items, and what was not recognized.
 */
export function ritualLabel(item: RitualItem, sources: RitualPriceSources, uniques = uniqueLines(sources.prices)): ValuedLabel | null {
  if ([...item.names, ...item.others].some((id) => id.startsWith('BASE::'))) return null;
  const found = item.names.flatMap((id) => {
    const price = priceOf(id, sources, uniques);
    return price ? [{ id, price }] : [];
  });
  const best = found.sort((a, b) => a.price.from - b.price.from)[0];
  if (!best) return null;
  const { ns, name } = split(best.id);
  const stack = ns === 'ITEM' ? item.count : null;
  const count = stack || 1;
  const divine = sources.rates.get('Divine Orb');
  const [from, to] = [best.price.from * count, best.price.to * count];
  const value = autoCurrency(from === to ? from : [from, to], divine);
  // A range that starts far below one divine: "0–19" says enough.
  const low = value.currency === 'div' && value.min < value.max ? displayRounding(value.min) : amount(value.min);
  const high = amount(value.max);
  const shown = low === high ? high : `${low}–${high}`;
  const unsure = !best.price.sure || stack === 0 || item.others.length > 0 || found.some(({ price }) => price.from !== best.price.from);
  const tag = value.currency === 'div' ? 'divine' : 'chaos';
  const { x, y, width, height } = item;
  return {
    x,
    y,
    width,
    height,
    kind: 'price',
    text: `${shown} ${value.currency === 'div' ? 'div' : 'c'}${unsure ? '?' : ''}`,
    parts: [{ amount: shown, currency: currencyName(tag) ?? tag, icon: currencyIcon(tag) }],
    row: `${stack === 0 ? '?x ' : count > 1 ? `${count}x ` : ''}${name}${item.others.length ? ` (or ${item.others.map((id) => split(id).name).join(', ')})` : ''}`,
    // In one currency throughout: the labels are only compared with each other.
    divines: from,
  };
}

export function ritualLabels(items: RitualItem[], sources: RitualPriceSources): ReaderLabel[] {
  const uniques = uniqueLines(sources.prices);
  return markTop(items.flatMap((item) => ritualLabel(item, sources, uniques) ?? []));
}

/**
 * In the popup page (it has the game data and the prices): the host's items become labels, sent back to show;
 * again as prices come in. Resolves once the page listens.
 */
export function installRitualPrices(injector: Injector, dataReady: () => Promise<void>): Promise<unknown> {
  const items = signal<RitualItem[] | null>(null);
  let reads = 0;
  effect(
    () => {
      const read = items();
      const sources = { rates: currencyRates.rates(), prices: currencyRates.prices() };
      if (read) void host.readerShow(untracked(() => ritualLabels(read, sources)));
    },
    { injector },
  );
  return listen<{ items: RitualItem[] }>(READER_ITEMS_EVENT, async ({ payload }) => {
    const own = ++reads;
    try {
      // The currencies' icons come from the game data.
      await dataReady();
    } catch {
      return;
    }
    if (own !== reads) return;
    refreshExchangeRates();
    items.set(payload.items);
  });
}
