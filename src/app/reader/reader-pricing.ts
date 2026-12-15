import { effect, type Injector, signal, untracked } from '@angular/core';
import { listen } from '@tauri-apps/api/event';
import { GEM_NS_NAMES, ITEM_BY_TRANSLATED, ITEM_NS_NAMES, UNIQUE_NS_NAMES, type BaseType } from '@/assets/data';
import { READER_LINES_EVENT } from '../constants';
import { currencyIcon, currencyName, currencyRates, ninjaLeague, requestNinjaPrices, requestNinjaTypes } from '../core/currency-rates';
import { type CurrencyValue, currencyTag, formatAmount, formatValue, lookupPrice, ninjaTypesFor, type PriceDb, priceOf, queryId } from '../core/ninja-prices';
import { gameDataLanguage } from '../game-data';
import { host, type ReaderLabel, type ReaderPricePart } from '../host';
import { testReport } from '../test-fixtures';
import { matchRows, NameMatcher, type NameEntry, type PricedRow, type ReaderLine } from './reader-rows';

interface LinesEvent {
  lines: ReaderLine[];
  area: { x: number; y: number; width: number; height: number };
  elapsedMs: number;
}

/** Every item name of the game language: currencies and other items, uniques, gems. */
function* gameNames(): Generator<NameEntry> {
  for (const [ns, names] of [['ITEM', ITEM_NS_NAMES], ['UNIQUE', UNIQUE_NS_NAMES], ['GEM', GEM_NS_NAMES]] as const) {
    for (const name of names()) {
      const item = ITEM_BY_TRANSLATED(ns as BaseType['namespace'], name)?.[0];
      if (item) yield { ns, name, refName: item.refName };
    }
  }
}

/**
 * poe.ninja overviews whose items the Expedition panel offers: loaded on a read, so a reward the game
 * data does not have yet (a new rune) is still found by poe.ninja's name.
 */
export const READER_NINJA_TYPES = ['Currency', 'Runes', 'SoulCores', 'Idols', 'Expedition', 'Verisium', 'UncutGems', 'Ritual', 'Fragments', 'Essences', 'Breach', 'Delirium', 'Abyss'];

/** poe.ninja's item names (English), for rows the game data does not know. */
let ninjaMatcher: { db: PriceDb; matcher: NameMatcher } | null = null;

function ninjaMatcherFor(db: PriceDb): NameMatcher {
  if (ninjaMatcher?.db !== db) {
    const entries = [...db.values()].filter((price) => price.ns === 'ITEM').map((price) => ({ ns: 'ITEM', name: price.name, refName: price.name }));
    ninjaMatcher = { db, matcher: new NameMatcher(entries) };
  }
  return ninjaMatcher.matcher;
}

let matcher: { lang: string; matcher: NameMatcher } | null = null;

function matcherFor(lang: string): NameMatcher {
  if (matcher?.lang !== lang) matcher = { lang, matcher: new NameMatcher(gameNames()) };
  return matcher.matcher;
}

/** An amount with the game's icon of its currency. */
function part(value: CurrencyValue): ReaderPricePart {
  const tag = currencyTag(value.currency);
  return { amount: formatAmount(value.min), currency: currencyName(tag) ?? tag, icon: currencyIcon(tag) };
}

const rowName = (row: PricedRow) => `${row.quantity}x ${row.item.name}${row.ninjaOnly ? ' (poe.ninja)' : ''}`;

/** A row's price label: the stack's price, and each one's when there are several. */
export function rowLabel(row: PricedRow): ReaderLabel {
  const { y, height } = row.line;
  const query = { ns: row.item.ns, name: row.item.refName };
  const price = lookupPrice(currencyRates.prices(), query);
  // An item only poe.ninja knows: the overview it was found in.
  const types = row.ninjaOnly && price ? [price.type] : ninjaTypesFor(query);
  const rates = currencyRates.rates();
  if (!price || !types.includes(price.type) || !rates) {
    // No league, or poe.ninja has no rates for it (a league just started): no prices will come, so
    // no "…" that never ends.
    const settled = (type: string) => ['loaded', 'error'].includes(currencyRates.states().get(type) ?? '');
    const loading = !!ninjaLeague() && !currencyRates.error() && (!rates || types.some((type) => !settled(type)));
    return { y, height, text: loading && types.length ? '…' : '?', kind: loading && types.length ? 'pending' : 'unknown', row: rowName(row) };
  }
  const total = priceOf(price.primaryValue * row.quantity, rates, row.item.refName).value;
  const one = priceOf(price.primaryValue, rates, row.item.refName).value;
  const each = row.quantity > 1 ? ` (${formatValue(one)})` : '';
  const parts = [part(total), ...(row.quantity > 1 ? [{ ...part(one), each: true }] : [])];
  return { y, height, text: formatValue(total) + each, kind: 'price', parts, row: rowName(row) };
}

/**
 * In the popup page (it has the game data and the prices): the host's lines become labels, sent back
 * to show; they are sent again as prices still loading come in.
 */
export function installPriceReader(injector: Injector, dataReady: () => Promise<void>): void {
  const lines = signal<ReaderLine[] | null>(null);
  void listen<LinesEvent>(READER_LINES_EVENT, async ({ payload }) => {
    try {
      await dataReady();
    } catch {
      return;
    }
    requestNinjaTypes(READER_NINJA_TYPES);
    lines.set(payload.lines);
  });
  let reported = '';
  effect(
    () => {
      const read = lines();
      if (!read) return;
      // Again when prices or rates come in: a row only poe.ninja names appears once its overview is in.
      const db = currencyRates.prices();
      currencyRates.rates();
      currencyRates.states();
      const shown = untracked(() => {
        const started = performance.now();
        const found = matchRows(read, matcherFor(gameDataLanguage() ?? 'en'), ninjaMatcherFor(db));
        const text = found.map((row) => `${row.quantity}x ${row.item.name}${row.ninjaOnly ? ' (poe.ninja)' : ''}`).join(' | ') || 'none';
        if (text !== reported) testReport(`[test] reader rows (${Math.round(performance.now() - started)} ms): ${(reported = text)}`);
        return found;
      });
      const labels = untracked(() => shown.map(rowLabel));
      testReport(
        `[test] reader prices: league ${ninjaLeague() ?? 'none'}, rates ${currencyRates.rates() ? 'yes' : 'no'}${currencyRates.error() ? ` (${currencyRates.error()})` : ''}, ` +
          `types ${[...currencyRates.states()].map(([type, state]) => `${type}=${state}`).join(' ') || 'none'}: ${labels.map((label) => label.text).join(' | ')}`,
      );
      requestNinjaPrices(shown.map((row) => queryId({ ns: row.item.ns, name: row.item.refName })));
      void host.readerShow(labels);
    },
    { injector },
  );
}
