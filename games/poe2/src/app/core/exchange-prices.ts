// Prices from the game's own Currency Exchange: the source of the Expedition price reader and of the
// title bar's rates (settings `readerPrices`). The host fetches GGG's hourly data and makes the prices (src-tauri/src/exchange.rs);
// here they get the items' names.
import { computed, signal } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { DateTime } from 'luxon';
import { EXCHANGE_ERROR_RETRY_MS, EXCHANGE_IDS_URL, EXCHANGE_MAX_AGE_MS, EXCHANGE_MIN_TRADED, EXCHANGE_PATIENCE_MS, EXCHANGE_PUBLISH_DELAY_MS, EXCHANGE_RETRY_MS } from '../constants';
import { currencyRates } from './currency-rates';
import { type MainRate, mainRates, type NinjaRates } from './ninja-prices';
import { settings } from './settings';

const HOUR_MS = 60 * 60 * 1000;

interface HostPrices {
  divine: number;
  chaos: number;
  /** One divine in chaos, by the trades between the two. */
  divineInChaos: number;
  /** Start of the newest hour the prices include (unix time, seconds). */
  newest: number;
  items: Record<string, [exalted: number, traded: number]>;
}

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

/**
 * When to ask again: once the hour after `newest` is over and published. Already past: that hour was
 * not there yet, so soon; hours behind (the requests fail, the host has older ones): later.
 */
export function nextRequestAt(newest: number, now: number): number {
  const next = newest * 1000 + 2 * HOUR_MS + EXCHANGE_PUBLISH_DELAY_MS;
  return Math.max(next, now + (now - next > HOUR_MS ? EXCHANGE_ERROR_RETRY_MS : EXCHANGE_RETRY_MS));
}

/** What the host last fetched (`exchange::Synced`); times in unix seconds. */
export interface ExchangeSynced {
  league: string;
  at: number;
  until: number;
}

export const exchangeSynced = () => invoke<ExchangeSynced | null>('exchange_synced');

/**
 * Both times on the user's own clock: the computer's time zone, written as `locale` does. Null when
 * nothing was fetched for `league` yet.
 */
export function syncedTimes(synced: ExchangeSynced | null, league: string | undefined, locale: string): { at: string; until: string } | null {
  if (!synced || (league && synced.league !== league)) return null;
  const local = (seconds: number) => DateTime.fromSeconds(seconds).setLocale(locale);
  return {
    at: local(synced.at).toLocaleString({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
    until: local(synced.until).toLocaleString({ hour: '2-digit', minute: '2-digit' }),
  };
}

const loaded = signal<ExchangePrices | null>(null);
const state = signal<'none' | 'loading' | 'late' | 'loaded' | 'error'>('none');
let names: Record<string, string> | undefined;
let league: string | undefined;
let loading = false;
/** Not asked for again before this time. */
let due = 0;

/** The settings take the exchange's prices, not poe.ninja's. */
export const exchangeChosen = computed(() => settings().priceCheck.readerPrices === 'exchange');

export const exchange = {
  /** Null too when they are too old to show. */
  prices: () => {
    const found = loaded();
    return found && Date.now() - found.until <= EXCHANGE_MAX_AGE_MS ? found : null;
  },
  /** 'late': still loading, but not worth waiting for. */
  state: state.asReadonly(),
};

/** Makes sure the league's prices are loaded and not old. Cheap to call repeatedly. */
export async function requestExchangePrices(leagueId: string | undefined): Promise<void> {
  if (leagueId !== league) {
    league = leagueId;
    loaded.set(null);
    state.set('none');
    loading = false;
    due = 0;
  }
  if (!leagueId || loading || Date.now() < due) return;
  loading = true;
  if (!exchange.prices()) state.set('loading');
  const late = setTimeout(() => leagueId === league && state() === 'loading' && state.set('late'), EXCHANGE_PATIENCE_MS);
  try {
    names ??= (await (await fetch(EXCHANGE_IDS_URL)).json()) as Record<string, string>;
    const found = await invoke<HostPrices>('exchange_prices', { league: leagueId });
    if (leagueId !== league) return;
    loaded.set(namedPrices(found, names));
    due = nextRequestAt(found.newest, Date.now());
    state.set('loaded');
  } catch (e) {
    if (leagueId !== league) return;
    console.warn(`Currency Exchange prices: ${e instanceof Error ? e.message : String(e)}`);
    due = Date.now() + EXCHANGE_ERROR_RETRY_MS;
    state.set('error'); // older prices stay
  } finally {
    clearTimeout(late);
    if (leagueId === league) loading = false;
  }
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
