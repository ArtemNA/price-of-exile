import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { namedPrices, nextRequestAt } from '../src/app/core/exchange-prices';

const HOUR = 3600;
const at = (hour: number, minute: number) => (hour * HOUR + minute * 60) * 1000;

describe('Currency Exchange prices', () => {
  it('names the items and counts in divines', () => {
    const found = namedPrices({ divine: 200, chaos: 10, divineInChaos: 21, newest: 0, items: { 'SoulCores/Rune': [50, 7], 'New/Thing': [1, 1] } }, { 'SoulCores/Rune': 'Stone Rune' });
    expect(found.rates).toEqual({ exalted: 200, chaos: 21 });
    expect([...found.prices]).toEqual([['Stone Rune', { primaryValue: 0.25, traded: 7 }]]);
  });

  it('asks again when the next hour is published, whenever the last request was', () => {
    // 13:00-14:00 is in: the next one comes at 15:01, for a request at 14:05 and at 14:59 alike.
    expect(nextRequestAt(13 * HOUR, at(14, 5))).toBe(at(15, 1));
    expect(nextRequestAt(13 * HOUR, at(14, 59))).toBe(at(15, 1));
  });

  it('asks a minute later when the hour was not there yet', () => {
    expect(nextRequestAt(13 * HOUR, at(15, 1))).toBe(at(15, 2));
  });

  it('has the ids of the three main currencies', () => {
    const ids = JSON.parse(readFileSync(new URL('../public/data/exchange-ids.json', import.meta.url), 'utf-8')) as Record<string, string>;
    expect([ids['Currency/CurrencyAddModToRare'], ids['Currency/CurrencyModValues'], ids['Currency/CurrencyRerollRare']]).toEqual(['Exalted Orb', 'Divine Orb', 'Chaos Orb']);
  });
});
