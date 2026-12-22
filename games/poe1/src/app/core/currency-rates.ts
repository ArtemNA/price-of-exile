// Currency rates: the divine → chaos rate in the title bar and chaos equivalents of listings priced in
// other currencies. From the game's Currency Exchange where it trades enough of a currency (setting
// `currencyPrices`), else from poe.ninja. poe.ninja's download also feeds its tab (`ninja-prices.ts`).

import { computed, signal } from '@angular/core';
import { ITEMS_ITERATOR } from '@/assets/data';
import { createExchange, HOUR_MS, type HostPrices } from '@shared/core/exchange';
import { EXCHANGE_MIN_TRADED, POE_NINJA_BULK_TYPES, POE_NINJA_OVERVIEWS, POE_NINJA_REFRESH_MS } from '../constants';
import { poeFetch } from './http';
import { settings } from './settings';
import { NinjaOverviews, PriceDb, priceDbFromNinja } from './ninja-prices';

/** Chaos value per currency or stackable item name ("Divine Orb" → 342.6). */
export type ChaosRates = ReadonlyMap<string, number>;

export function chaosRatesFromNinja(data: NinjaOverviews): ChaosRates {
  const rates = new Map<string, number>([['Chaos Orb', 1]]);
  const bulkTypes = new Set(POE_NINJA_BULK_TYPES);
  const overviews = [...data.currencyOverviews, ...(data.itemOverviews ?? []).filter((o) => bulkTypes.has(o.type))];
  for (const overview of overviews) {
    for (const line of overview.lines) {
      if (!rates.has(line.name)) rates.set(line.name, line.chaos);
    }
  }
  return rates;
}

interface ExchangeRates {
  /** When the newest hour they include ended, ms. */
  until: number;
  rates: ChaosRates;
}

/** What the exchange traded enough of, in chaos, by the item's English name. */
export function chaosRatesFromExchange(found: HostPrices, names: Readonly<Record<string, string>>): ExchangeRates {
  const rates = new Map<string, number>();
  for (const [id, [chaos, traded]] of Object.entries(found.items)) {
    const name = names[id];
    if (name && traded >= EXCHANGE_MIN_TRADED) rates.set(name, chaos);
  }
  return { until: found.newest * 1000 + HOUR_MS, rates };
}

/** Mirror of Kalandra in divines, for the title bar; undefined when either rate is missing. */
export function mirrorInDivines(rates: ChaosRates): number | undefined {
  const mirror = rates.get('Mirror of Kalandra');
  const divine = rates.get('Divine Orb');
  return mirror != null && divine ? mirror / divine : undefined;
}

/** Per game language: the names differ, the English `refName` (poe.ninja's) does not. */
const byTradeTag = new Map<string, { name: string; refName: string; icon: string } | null>();

function currencyItem(tradeTag: string): { name: string; refName: string; icon: string } | null {
  const key = `${settings().language}:${tradeTag}`;
  if (!byTradeTag.has(key)) {
    const item = ITEMS_ITERATOR(`"tradeTag":"${tradeTag}"`).next().value;
    byTradeTag.set(key, item?.tradeTag === tradeTag ? { name: item.name, refName: item.refName, icon: item.icon } : null);
  }
  return byTradeTag.get(key) ?? null;
}

/** Trade site currency id ("chrome") → item name ("Chromatic Orb"), from the game data. */
export function currencyName(tradeTag: string): string | undefined {
  return currencyItem(tradeTag)?.name;
}

/** Trade site currency id → the game's icon of it (APT shows currencies by their icons). */
export function currencyIcon(tradeTag: string): string | undefined {
  return currencyItem(tradeTag)?.icon || undefined;
}

// Module state shared by everything in one window (like settings).
const { exchange, request } = createExchange(chaosRatesFromExchange);
const ninjaRates = signal<ChaosRates>(new Map());
/** poe.ninja's rates with the exchange's over them. */
const rates = computed<ChaosRates>(() => {
  const own = settings().priceCheck.currencyPrices === 'exchange' ? exchange.prices() : null;
  return own ? new Map([...ninjaRates(), ...own.rates]) : ninjaRates();
});
const prices = signal<PriceDb>(new Map());
const updatedAt = signal<Date | null>(null);
const error = signal<string | null>(null);
let league: string | undefined;
let timer: ReturnType<typeof setInterval> | undefined;

export const currencyRates = {
  rates,
  /** Every poe.ninja price from the same download (uniques, gems, bases, maps, …). */
  prices: prices.asReadonly(),
  updatedAt: updatedAt.asReadonly(),
  error: error.asReadonly(),
  divine: computed(() => rates().get('Divine Orb')),
  /** poe.ninja's own divine rate, for its "Price on poe.ninja" block. */
  ninjaDivine: computed(() => ninjaRates().get('Divine Orb')),
  mirrorDivine: computed(() => mirrorInDivines(rates())),
};

async function load(leagueId: string): Promise<void> {
  try {
    const response = await poeFetch(
      `https://${POE_NINJA_OVERVIEWS}?league=${encodeURIComponent(leagueId)}&language=en`,
    );
    if (!response.ok) throw new Error(`poe.ninja: HTTP ${response.status}`);
    const data = (await response.json()) as NinjaOverviews;
    if (leagueId !== league) return;
    ninjaRates.set(chaosRatesFromNinja(data));
    prices.set(priceDbFromNinja(data));
    updatedAt.set(new Date());
    error.set(null);
  } catch (e) {
    if (leagueId === league) error.set(e instanceof Error ? e.message : String(e));
  }
}

/** Loads rates for the league and keeps them fresh; call again when the league changes. */
export function trackCurrencyRates(leagueId: string | undefined): void {
  if (leagueId === league) return;
  league = leagueId;
  clearInterval(timer);
  ninjaRates.set(new Map());
  prices.set(new Map());
  updatedAt.set(null);
  if (!leagueId) return;
  void load(leagueId);
  timer = setInterval(() => void load(leagueId), POE_NINJA_REFRESH_MS);
}

/** The exchange's trades for the price check's block of them, whatever the prices are taken from. */
export const exchangeTrades = { ...exchange, request: () => request(league) };

/** Asks for the exchange's newest hours when they are out: call on every check, as nobody looks in between. */
export function refreshExchangeRates(): void {
  if (settings().priceCheck.currencyPrices === 'exchange') void request(league);
}
