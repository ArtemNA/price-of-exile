// Prices from the game's own Currency Exchange: the source of the Expedition price reader and of the
// title bar's rates (settings `readerPrices`). Loading and timing: shared/core/exchange.ts.
import { computed } from '@angular/core';
import { createExchange, HOUR_MS, type HostPrices } from '@shared/core/exchange';
import { EXCHANGE_MIN_TRADED } from '../constants';
import { currencyRates, ninjaLeague } from './currency-rates';
import { lookupPrice, type MainRate, mainRates, type NinjaRates } from './ninja-prices';
import { settings } from './settings';

export interface ExchangePrice {
  /** In divines. */
  primaryValue: number;
  /** How many were traded over the last day. */
  traded: number;
}

export interface ExchangePrices {
  /** When the newest hour they include ended, ms. */
  until: number;
  rates: NinjaRates;
  /** One chaos in exalted, by the trades between the two. */
  chaosInExalted: number;
  /** By the item's English name. */
  prices: ReadonlyMap<string, ExchangePrice>;
}

export function namedPrices(found: HostPrices, names: Readonly<Record<string, string>>): ExchangePrices {
  const prices = new Map<string, ExchangePrice>();
  for (const [id, [exalted, traded]] of Object.entries(found.items)) {
    const name = names[id];
    if (name) prices.set(name, { primaryValue: exalted / found.divine, traded });
  }
  return { until: found.newest * 1000 + HOUR_MS, rates: { exalted: found.divine, chaos: found.divineInChaos }, chaosInExalted: found.chaos, prices };
}

export { exchangeSynced, type ExchangeSynced, nextRequestAt, syncedTimes } from '@shared/core/exchange';

/** The settings take the exchange's prices, not poe.ninja's. */
export const exchangeChosen = computed(() => settings().priceCheck.readerPrices === 'exchange');

export const { exchange, request: requestExchangePrices } = createExchange(namedPrices);

/** The exchange's trades for the price check's block of them, whatever the prices are taken from. */
export const exchangeTrades = { ...exchange, request: () => requestExchangePrices(ninjaLeague()) };

/** The exchange's price of an item it traded enough of in a day, in divines (by its English name); else undefined. */
export function exchangeDivines(prices: ReadonlyMap<string, ExchangePrice> | null | undefined, name: string): number | undefined {
  const own = prices?.get(name);
  return own && own.traded >= EXCHANGE_MIN_TRADED ? own.primaryValue : undefined;
}

/** The exchange's prices when the settings take them and they are at hand. */
const chosenPrices = () => (exchangeChosen() ? exchange.prices() : null);

/** The exchange's price of an item by its English name, or undefined: poe.ninja's is taken then. */
export const ownDivines = (name: string): number | undefined => exchangeDivines(chosenPrices()?.prices, name);

/** Divine, exalted and chaos rates for turning one into another: the exchange's when chosen and at hand, else poe.ninja's. */
export const marketRates = (): NinjaRates | null => chosenPrices()?.rates ?? currencyRates.rates();

/**
 * What an item is worth, in divines: the exchange's price when chosen and traded enough, else poe.ninja's.
 * Uniques are not traded there. The "Price on poe.ninja" block keeps poe.ninja's own price.
 */
export function marketDivines(query: { ns: string; name: string; variant?: string }): number | undefined {
  return (query.ns === 'UNIQUE' ? undefined : ownDivines(query.name)) ?? lookupPrice(currencyRates.prices(), query)?.primaryValue;
}

/** The title bar's rates: the exchange's when chosen and at hand, else poe.ninja's. */
export function currentMainRates(): MainRate[] {
  const own = exchangeChosen() ? exchange.prices() : null;
  const rates = own?.rates ?? currencyRates.rates();
  if (!rates) return [];
  const mirror = own?.prices.get('Mirror of Kalandra');
  return mainRates(currencyRates.prices(), rates, {
    'chaos:exalted': own?.chaosInExalted,
    'mirror:divine': mirror && mirror.traded >= EXCHANGE_MIN_TRADED ? mirror.primaryValue : undefined,
  });
}
