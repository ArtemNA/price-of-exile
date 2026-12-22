// Prices from the game's own Currency Exchange. The host fetches GGG's hourly data and makes the prices
// (src-tauri/src/exchange.rs); here they get the items' names and their time to be asked for again.
// poe.ninja's prices take over wherever these are missing, late or old.
import { signal } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { DateTime } from 'luxon';
import { EXCHANGE_ERROR_RETRY_MS, EXCHANGE_IDS_URL, EXCHANGE_MAX_AGE_MS, EXCHANGE_PATIENCE_MS, EXCHANGE_PUBLISH_DELAY_MS, EXCHANGE_RETRY_MS, GAME } from '@game/constants';

export const HOUR_MS = 60 * 60 * 1000;

export interface HostPrices {
  /** In the base currency: exalted in PoE 2, chaos in PoE 1. */
  divine: number;
  chaos: number;
  /** One divine in chaos, by the trades between the two. */
  divineInChaos: number;
  /** Start of the newest hour the prices include (unix time, seconds). */
  newest: number;
  /** By the item's id: its price in the base currency and how many were traded in a day. */
  items: Record<string, [price: number, traded: number]>;
}

/** What an item was swapped for one currency (`exchange::Side`), the newest hour first. */
export interface ExchangeSide {
  paid: 'divine' | 'chaos' | 'exalted';
  hours: Array<[start: number, count: number, paid: number]>;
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

export const exchangeSynced = () => invoke<ExchangeSynced | null>('exchange_synced', { game: GAME });

/**
 * When the prices were fetched, which trades they end with and when newer ones can be there, on the user's own
 * clock: the computer's time zone, written as `locale` does. Null when nothing was fetched for `league` yet.
 */
export function syncedTimes(synced: ExchangeSynced | null, league: string | undefined, locale: string): { at: string; until: string; next: string } | null {
  if (!synced || (league && synced.league !== league)) return null;
  const local = (seconds: number) => DateTime.fromSeconds(seconds).setLocale(locale);
  const time = (seconds: number) => local(seconds).toLocaleString({ hour: '2-digit', minute: '2-digit' });
  return {
    at: local(synced.at).toLocaleString({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
    until: time(synced.until),
    // The hour after `until` has to end and be published (`nextRequestAt`).
    next: time(synced.until + (HOUR_MS + EXCHANGE_PUBLISH_DELAY_MS) / 1000),
  };
}

/** The exchange's prices of one league at a time, as the game wants them (`named`: ids to names, its own units). */
export function createExchange<T extends { until: number }>(named: (found: HostPrices, names: Readonly<Record<string, string>>) => T) {
  const loaded = signal<T | null>(null);
  const state = signal<'none' | 'loading' | 'late' | 'loaded' | 'error'>('none');
  let names: Record<string, string> | undefined;
  let idsByName: Map<string, string[]> | undefined;
  const loadNames = async () => (names ??= (await (await fetch(EXCHANGE_IDS_URL)).json()) as Record<string, string>);
  let league: string | undefined;
  let loading = false;
  /** Not asked for again before this time. */
  let due = 0;

  const exchange = {
    /** Null too when they are too old to show. */
    prices: () => {
      const found = loaded();
      return found && Date.now() - found.until <= EXCHANGE_MAX_AGE_MS ? found : null;
    },
    /** 'late': still loading, but not worth waiting for. */
    state: state.asReadonly(),
    /** The ids of an item by its English name; none: the exchange does not take it. */
    idsOf: async (name: string): Promise<string[]> => {
      if (!idsByName) {
        const byName = new Map<string, string[]>();
        for (const [id, own] of Object.entries(await loadNames())) byName.set(own, [...(byName.get(own) ?? []), id]);
        idsByName = byName;
      }
      return idsByName.get(name) ?? [];
    },
    /** Its trades over the last day, from the hours the host has. */
    trades: async (ids: string[]): Promise<ExchangeSide[]> => (league ? invoke<ExchangeSide[]>('exchange_trades', { game: GAME, league, ids }) : []),
  };

  /** Makes sure the league's prices are loaded and not old. Cheap to call repeatedly. */
  async function request(leagueId: string | undefined): Promise<void> {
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
      const known = await loadNames();
      const found = await invoke<HostPrices>('exchange_prices', { game: GAME, league: leagueId });
      if (leagueId !== league) return;
      loaded.set(named(found, known));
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

  return { exchange, request };
}
