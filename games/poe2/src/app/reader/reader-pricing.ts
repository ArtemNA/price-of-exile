import { computed, effect, type Injector, signal, untracked } from '@angular/core';
import { listen } from '@tauri-apps/api/event';
import { GEM_NS_NAMES, ITEM_BY_REF, ITEM_BY_TRANSLATED, ITEM_NS_NAMES, UNIQUE_NS_NAMES, type BaseType } from '@/assets/data';
import { EXCHANGE_MIN_TRADED, READER_ITEMS_EVENT, READER_LINES_EVENT } from '../constants';
import { currencyIcon, currencyName, currencyRates, ninjaLeague, requestNinjaPrices, requestNinjaTypes } from '../core/currency-rates';
import { type CurrencyValue, currencyTag, formatAmount, formatValue, lookupPrice, ninjaTypesFor, type NinjaRates, queryId, shortValue } from '../core/ninja-prices';
import { exchange, exchangeChosen, requestExchangePrices } from '../core/exchange-prices';
import { gameDataLanguage } from '../game-data';
import type { ReaderLabel, ReaderPricePart } from '@shared/reader/label';
import { host } from '../host';
import { testReport } from '../test-fixtures';
import { matchRows, missedRows, NameMatcher, type NameEntry, type PricedRow, type ReaderLine, type ReaderRow } from './reader-rows';
import { type RitualItem, ritualLabel, ritualRows } from './ritual-items';
import { markTop, type ValuedLabel } from '@shared/reader/top-price';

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

/** Item names (English) the price sources know, for rows the game data does not. */
const sourceNames = computed(() => [
  ...((exchangeChosen() && exchange.prices()?.prices.keys()) || []),
  ...[...currencyRates.prices().values()].filter((price) => price.ns === 'ITEM').map((price) => price.name),
]);
let sourceMatcher: { names: string[]; matcher: NameMatcher } | null = null;

function sourceMatcherFor(names: string[]): NameMatcher {
  if (sourceMatcher?.names !== names) {
    sourceMatcher = { names, matcher: new NameMatcher([...new Set(names)].map((name) => ({ ns: 'ITEM', name, refName: name }))) };
  }
  return sourceMatcher.matcher;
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

/** For the log. `ninjaOnly`: the game data does not know the item, a price source does. */
const rowName = (row: PricedRow) => `${row.quantity}${row.countUnsure ? '?' : ''}x ${row.item.name}${row.ninjaOnly ? ' (not in the game data)' : ''}`;

function priceLabel(row: PricedRow, divines: number, rates: NinjaRates): ValuedLabel {
  const { y, height } = row.line;
  const total = shortValue(divines * row.quantity, rates, row.item.refName);
  const one = shortValue(divines, rates, row.item.refName);
  const each = row.quantity > 1 ? ` (${formatValue(one)})` : '';
  const parts = [part(total), ...(row.quantity > 1 ? [{ ...part(one), each: true }] : [])];
  return { y, height, text: formatValue(total) + each, kind: 'price', parts, row: rowName(row), divines: divines * row.quantity };
}

function ninjaLabel(row: PricedRow): ValuedLabel {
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
  return priceLabel(row, price.primaryValue, rates);
}

/** A row whose item was not recognized: "?", or "…" while a price source that may name it still loads. */
function missedLabel(row: ReaderRow): ReaderLabel {
  const { y, height } = row.line;
  const loading = (exchangeChosen() && exchange.state() === 'loading') || READER_NINJA_TYPES.some((type) => currencyRates.states().get(type) === 'loading');
  return { y, height, text: loading ? '…' : '?', kind: loading ? 'pending' : 'unknown', row: `not recognized: "${row.line.text}"` };
}

/** A row's price label: the stack's price, and each one's when there are several. */
export function rowLabel(row: PricedRow): ValuedLabel {
  if (!exchangeChosen()) return ninjaLabel(row);
  const { y, height } = row.line;
  // Not poe.ninja's price for a moment and then another one.
  if (exchange.state() === 'loading') return { y, height, text: '…', kind: 'pending', row: rowName(row) };
  const found = exchange.prices();
  const own = row.item.ns === 'UNIQUE' ? undefined : found?.prices.get(row.item.refName);
  if (!found || !own) return ninjaLabel(row);
  const ownLabel = () => priceLabel(row, own.primaryValue, found.rates);
  if (own.traded >= EXCHANGE_MIN_TRADED) return ownLabel();
  const ninja = ninjaLabel(row);
  return ninja.kind === 'unknown' ? ownLabel() : ninja;
}

/**
 * In the popup page (it has the game data and the prices): the host's lines (or items) become labels, sent back
 * to show; they are sent again as prices still loading come in. Resolves once the page listens.
 */
export function installPriceReader(injector: Injector, dataReady: () => Promise<void>): Promise<unknown> {
  const lines = signal<ReaderLine[] | null>(null);
  const items = signal<RitualItem[] | null>(null);
  /** Shows what was read once the page can price it, unless another read came meanwhile. */
  let reads = 0;
  const onRead = async (types: string[], show: () => void) => {
    const own = ++reads;
    try {
      await dataReady();
    } catch {
      return;
    }
    if (own !== reads) return;
    if (exchangeChosen()) void requestExchangePrices(ninjaLeague());
    requestNinjaTypes(types);
    show();
  };
  const listening = Promise.all([
    listen<LinesEvent>(READER_LINES_EVENT, ({ payload }) =>
      onRead(READER_NINJA_TYPES, () => {
        items.set(null);
        lines.set(payload.lines);
      }),
    ),
    listen<{ items: RitualItem[] }>(READER_ITEMS_EVENT, ({ payload }) =>
      onRead(['Ritual'], () => {
        lines.set(null);
        items.set(payload.items);
      }),
    ),
  ]);
  const ritual = computed(() => items()?.map((item) => ({ item, rows: ritualRows(item, (ns, name) => !!ITEM_BY_REF(ns as BaseType['namespace'], name)?.length) })));
  effect(
    () => {
      const read = ritual();
      if (!read) return;
      // Again when prices or rates come in.
      currencyRates.prices();
      currencyRates.rates();
      currencyRates.states();
      if (exchangeChosen()) exchange.state();
      const labels = untracked(() => markTop(read.map(({ item, rows }) => ritualLabel(item, rows, rowLabel))));
      testReport(`[test] reader items: ${labels.map((label) => `${label.row} = ${label.text}`).join(' | ') || 'none'}`);
      requestNinjaPrices(read.flatMap(({ rows }) => rows.map((row) => queryId({ ns: row.item.ns, name: row.item.refName }))));
      void host.readerShow(labels);
    },
    { injector },
  );
  let reported = '';
  effect(
    () => {
      const read = lines();
      if (!read) return;
      // Again when prices or rates come in: a row only poe.ninja names appears once its overview is in.
      const named = sourceNames();
      currencyRates.rates();
      currencyRates.states();
      if (exchangeChosen()) exchange.state();
      const shown = untracked(() => {
        const started = performance.now();
        const found = matchRows(read, matcherFor(gameDataLanguage() ?? 'en'), sourceMatcherFor(named));
        const text = found.map(rowName).join(' | ') || 'none';
        if (text !== reported) testReport(`[test] reader rows (${Math.round(performance.now() - started)} ms): ${(reported = text)}`);
        return found;
      });
      const labels = untracked(() => markTop([...shown.map(rowLabel), ...missedRows(read, shown).map(missedLabel)]));
      testReport(
        `[test] reader prices from ${exchangeChosen() ? `the exchange (${exchange.state()})` : 'poe.ninja'}: league ${ninjaLeague() ?? 'none'}, rates ${currencyRates.rates() ? 'yes' : 'no'}${currencyRates.error() ? ` (${currencyRates.error()})` : ''}, ` +
          `types ${[...currencyRates.states()].map(([type, state]) => `${type}=${state}`).join(' ') || 'none'}: ${labels.map((label) => label.text).join(' | ')}`,
      );
      requestNinjaPrices(shown.map((row) => queryId({ ns: row.item.ns, name: row.item.refName })));
      void host.readerShow(labels);
    },
    { injector },
  );
  return listening;
}
