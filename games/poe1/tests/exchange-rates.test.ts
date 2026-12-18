import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({ answer: null as null | (() => Promise<unknown>), asked: [] as unknown[] }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: (command: string, args: unknown) => (host.asked.push([command, args]), host.answer!()) }));

import { chaosRatesFromExchange, currencyRates, refreshExchangeRates, trackCurrencyRates } from '../src/app/core/currency-rates';
import { setHttpFetch } from '../src/app/core/http';
import { defaultSettings, updateSettings } from '../src/app/core/settings';

// Currency rates: the game's exchange first, poe.ninja (divine 200, mirror 200000 chaos) where it has none.
const NOW = Date.UTC(2026, 11, 18, 14, 30);
const newest = Date.UTC(2026, 11, 18, 13) / 1000;
const ids = JSON.parse(readFileSync(new URL('../public/data/exchange-ids.json', import.meta.url), 'utf8')) as Record<string, string>;
const idOf = (name: string) => Object.keys(ids).find((id) => ids[id] === name)!;
const answer = (items: Record<string, [number, number]>, hour = newest) => async () => ({ divine: 238, chaos: 1, divineInChaos: 238, newest: hour, items });
let league = 0;

async function check(): Promise<void> {
  trackCurrencyRates(`League ${++league}`);
  refreshExchangeRates();
  await vi.advanceTimersByTimeAsync(20);
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  host.asked.length = 0;
  vi.stubGlobal('fetch', async () => Response.json(ids));
  const line = (name: string, chaos: number) => ({ name, chaos });
  setHttpFetch(async () => Response.json({ currencyOverviews: [{ type: 'Currency', lines: [line('Divine Orb', 200), line('Mirror of Kalandra', 200_000)] }], itemOverviews: [] }));
});
afterEach(() => {
  trackCurrencyRates(undefined);
  updateSettings({ priceCheck: defaultSettings().priceCheck });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('currency rates from the Currency Exchange', () => {
  it('knows the currencies by name', () => {
    for (const name of ['Divine Orb', 'Chaos Orb', 'Exalted Orb', 'Mirror of Kalandra', 'Orb of Annulment']) expect(idOf(name), name).toBeDefined();
  });

  it('takes the exchange over poe.ninja, and poe.ninja for what is hardly traded', async () => {
    host.answer = answer({ [idOf('Divine Orb')]: [238, 5000], [idOf('Mirror of Kalandra')]: [320_000, 9] });
    await check();
    expect(host.asked).toEqual([['exchange_prices', { game: 'poe1', league: `League ${league}` }]]);
    expect(currencyRates.divine()).toBe(238);
    expect(currencyRates.mirrorDivine()).toBeCloseTo(200_000 / 238);
  });

  it('takes poe.ninja alone when that is the setting, and asks the exchange nothing', async () => {
    updateSettings({ priceCheck: { ...defaultSettings().priceCheck, currencyPrices: 'ninja' } });
    host.answer = answer({ [idOf('Divine Orb')]: [238, 5000] });
    await check();
    expect(currencyRates.divine()).toBe(200);
    expect(host.asked).toEqual([]);
  });

  it('falls back to poe.ninja when the exchange fails or its prices are old', async () => {
    host.answer = async () => Promise.reject('HTTP 500');
    await check();
    expect(currencyRates.divine()).toBe(200);
    host.answer = answer({ [idOf('Divine Orb')]: [238, 5000] }, newest - 5 * 3600);
    await check();
    expect(currencyRates.divine()).toBe(200);
  });

  it('does not ask again within the hour', async () => {
    host.answer = answer({ [idOf('Divine Orb')]: [238, 5000] });
    await check();
    refreshExchangeRates();
    await vi.advanceTimersByTimeAsync(20);
    expect(host.asked).toHaveLength(1);
  });

  it('leaves out ids without a name', () => {
    expect([...chaosRatesFromExchange({ divine: 1, chaos: 1, divineInChaos: 1, newest: 0, items: { 'No/Such': [5, 100] } }, ids).rates]).toEqual([]);
  });
});
