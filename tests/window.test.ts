import { beforeAll, describe, expect, it } from 'vitest';
import { chaosRatesFromNinja, currencyName, mirrorInDivines } from '../src/app/core/currency-rates';
import { loadGameDataFromDisk } from './game-data';

beforeAll(loadGameDataFromDisk);

// Shape of poe.ninja /poe1/api/economy/current/dense/overviews (Allflame, 26.10.2026).
const NINJA = {
  currencyOverviews: [
    {
      type: 'Currency',
      lines: [
        { name: 'Divine Orb', chaos: 342.6 },
        { name: 'Mirror of Kalandra', chaos: 411120 },
        { name: 'Chromatic Orb', chaos: 3.82 },
        { name: 'Vaal Orb', chaos: 0.2435 },
      ],
    },
  ],
};
const rates = chaosRatesFromNinja(NINJA);

describe('currency rates', () => {
  it('reads chaos values from poe.ninja and knows chaos itself', () => {
    expect(rates.get('Divine Orb')).toBe(342.6);
    expect(rates.get('Chaos Orb')).toBe(1);
  });

  it('gives the mirror in divines for the title bar, nothing without both rates', () => {
    expect(mirrorInDivines(rates)).toBeCloseTo(1200, 6);
    expect(mirrorInDivines(new Map([['Divine Orb', 342.6]]))).toBeUndefined();
    expect(mirrorInDivines(new Map([['Mirror of Kalandra', 411120]]))).toBeUndefined();
  });

  it('maps trade currency ids to item names through game data', () => {
    expect(currencyName('chrome')).toBe('Chromatic Orb');
    expect(currencyName('divine')).toBe('Divine Orb');
    expect(currencyName('no-such-currency')).toBeUndefined();
  });
});
