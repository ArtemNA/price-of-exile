import { describe, expect, it } from 'vitest';
import type { ExchangeSide } from '../core/exchange';
import { marketPrice, marketRows, marketTabs, openingSide } from '../price-check/market-view';

const H = 3600;
const SIDES: ExchangeSide[] = [
  { paid: 'divine', hours: [[2 * H, 4, 8], [H, 6, 15]] },
  { paid: 'chaos', hours: [[2 * H, 30, 1500]] },
];

describe('the trades of the game’s exchange', () => {
  it('writes a price as the exchange does', () => {
    expect(marketPrice(1990, 273)).toBe('7.29');
    expect(marketPrice(572, 10)).toBe('57.2');
    expect(marketPrice(6009, 10)).toBe('601');
    expect(marketPrice(93, 100)).toBe('0.93');
    expect(marketPrice(10, 210)).toBe('1 / 21');
  });

  it('puts the most used currency first, with the average by what was paid', () => {
    expect(marketTabs(SIDES)).toEqual([
      { paid: 'chaos', count: 30, average: '50' },
      { paid: 'divine', count: 10, average: '2.3' },
    ]);
  });

  it('opens with the currency of the price above, else the most used', () => {
    expect(openingSide(SIDES, 'divine')).toBe('divine');
    expect(openingSide(SIDES, 'exalted')).toBe('chaos');
    expect(openingSide([], 'divine')).toBeUndefined();
  });

  it('lists the newest hours with their share of the busiest', () => {
    const clock = (seconds: number) => `${seconds / H}:00`;
    expect(marketRows(SIDES[0], clock)).toEqual([
      { hours: '2:00–3:00', price: '2', count: 4, share: 67 },
      { hours: '1:00–2:00', price: '2.5', count: 6, share: 100 },
    ]);
    const long: ExchangeSide = { paid: 'chaos', hours: Array.from({ length: 24 }, (_, i) => [i * H, 1, 1]) };
    expect(marketRows(long, clock)).toHaveLength(6);
    expect(marketRows(undefined, clock)).toEqual([]);
  });
});
