import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({ answer: null as null | (() => Promise<unknown>) }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: () => host.answer!() }));

import { requestNinjaTypes, trackCurrencyRates } from '../src/app/core/currency-rates';
import { currentMainRates, requestExchangePrices } from '../src/app/core/exchange-prices';
import { setHttpFetch } from '../src/app/core/http';
import { settings, updateSettings } from '../src/app/core/settings';
import { rowLabel } from '../src/app/reader/reader-pricing';
import { loadGameDataFromDisk } from './game-data';

beforeAll(loadGameDataFromDisk);

// The price reader's prices: the game's exchange first, poe.ninja (annul = 40 ex here) when it cannot.
const NOW = Date.UTC(2026, 11, 18, 14, 30);
const newest = Date.UTC(2026, 11, 18, 13) / 1000;
const ANNUL = 'Currency/CurrencyRemoveMod';
let league = 0;
const answer = (exalted: number, traded: number, hour = newest) => async () => ({ divine: 200, chaos: 10, divineInChaos: 21, newest: hour, items: { [ANNUL]: [exalted, traded] } });
const label = (name = 'Orb of Annulment') =>
  rowLabel({ line: { y: 0, height: 1 }, quantity: 1, read: name, item: { ns: 'ITEM', name, refName: name } } as never).text;

async function start(): Promise<Promise<void>> {
  const id = `League ${++league}`;
  trackCurrencyRates(id);
  requestNinjaTypes(['Currency']);
  const asked = requestExchangePrices(id);
  await vi.advanceTimersByTimeAsync(10);
  return asked;
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  const ids = readFileSync(new URL('../public/data/exchange-ids.json', import.meta.url), 'utf-8');
  vi.stubGlobal('fetch', async () => new Response(ids));
  const item = (id: string, name: string) => ({ id, name, detailsId: id });
  setHttpFetch(async () =>
    Response.json({
      core: { primary: 'divine', rates: { exalted: 200, chaos: 20 } },
      items: [item('annul', 'Orb of Annulment')],
      lines: [{ id: 'annul', primaryValue: 0.2, volumePrimaryValue: 100 }],
    }),
  );
});
afterEach(() => {
  trackCurrencyRates(undefined);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('takes the exchange price', async () => {
  host.answer = answer(70, 5000);
  void start();
  await vi.advanceTimersByTimeAsync(20);
  expect(label()).toBe('70 ex');
});

it('takes poe.ninja alone when that is the setting', async () => {
  host.answer = answer(70, 5000);
  void start();
  await vi.advanceTimersByTimeAsync(20);
  updateSettings({ priceCheck: { ...settings().priceCheck, readerPrices: 'ninja' } });
  expect(label()).toBe('40 ex');
  updateSettings({ priceCheck: { ...settings().priceCheck, readerPrices: 'exchange' } });
});

it('falls back to poe.ninja when the request fails, then uses the exchange once it answers', async () => {
  host.answer = () => Promise.reject(new Error('offline'));
  void start();
  await vi.advanceTimersByTimeAsync(20);
  expect(label()).toBe('40 ex');
  host.answer = answer(70, 5000);
  await requestExchangePrices(`League ${league}`);
  expect(label()).toBe('40 ex'); // not asked again at once
  await vi.advanceTimersByTimeAsync(4 * 60 * 1000);
  await requestExchangePrices(`League ${league}`);
  expect(label()).toBe('70 ex');
});

it('does not wait for a request that hangs', async () => {
  host.answer = () => new Promise(() => {});
  void start();
  await vi.advanceTimersByTimeAsync(20);
  expect(label()).toBe('…');
  await vi.advanceTimersByTimeAsync(6000);
  expect(label()).toBe('40 ex');
});

it('does not show prices hours old', async () => {
  host.answer = answer(70, 5000, newest - 5 * 3600);
  void start();
  await vi.advanceTimersByTimeAsync(20);
  expect(label()).toBe('40 ex');
});

it('leaves only a hardly traded item to poe.ninja, however far apart the two are', async () => {
  for (const [exalted, traded, shown] of [[900, 10, '4.5 div'], [900, 9, '40 ex'], [900, 5000, '4.5 div']] as const) {
    host.answer = answer(exalted, traded);
    void start();
    await vi.advanceTimersByTimeAsync(20);
    expect(label(), `${exalted} ex, ${traded} traded`).toBe(shown);
  }
});

it("shows the title bar's rates from the exchange, or from poe.ninja whenever it cannot", async () => {
  const rates = () => currentMainRates().map((rate) => `1 ${rate.from} = ${Math.round(rate.amount * 10) / 10} ${rate.to}`);
  const ninja = ['1 divine = 200 exalted', '1 divine = 20 chaos', '1 chaos = 10 exalted'];
  host.answer = async () => ({ divine: 250, chaos: 14, divineInChaos: 17.5, newest, items: {} });
  void start();
  await vi.advanceTimersByTimeAsync(20);
  expect(rates()).toEqual(['1 divine = 250 exalted', '1 divine = 17.5 chaos', '1 chaos = 14 exalted']);
  updateSettings({ priceCheck: { ...settings().priceCheck, readerPrices: 'ninja' } });
  expect(rates()).toEqual(ninja);
  updateSettings({ priceCheck: { ...settings().priceCheck, readerPrices: 'exchange' } });
  for (const broken of [() => Promise.reject(new Error('offline')), () => new Promise(() => {}), answer(70, 5000, newest - 5 * 3600)]) {
    host.answer = broken;
    void start();
    await vi.advanceTimersByTimeAsync(20);
    expect(rates()).toEqual(ninja);
  }
});
