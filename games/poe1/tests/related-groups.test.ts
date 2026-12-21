import { beforeAll, describe, expect, it } from 'vitest';
import { relatedItems } from '../src/app/core/ninja-prices';
import { loadGameDataFromDisk } from './game-data';

beforeAll(loadGameDataFromDisk);

describe('groups of related items (item-drop.json)', () => {
  it('have every catalyst', () => {
    const names = relatedItems('ITEM::Dextral Catalyst', new Map())?.related.map((entry) => entry.name);
    expect(names).toHaveLength(12);
    expect(names).toContain('Sinistral Catalyst');
    expect(names).toContain('Noxious Catalyst');
  });

  it("take the exchange's prices where it traded enough, else poe.ninja's", () => {
    const db = new Map([['ITEM::Dextral Catalyst', { chaos: 9 }], ['ITEM::Sinistral Catalyst', { chaos: 4 }]]) as never;
    const prices = (rates?: Map<string, number>) =>
      relatedItems('ITEM::Dextral Catalyst', db, rates)!.related.filter((entry) => entry.chaos != null).map((entry) => [entry.name, entry.chaos]);
    expect(prices()).toEqual([['Dextral Catalyst', 9], ['Sinistral Catalyst', 4]]);
    expect(prices(new Map([['Dextral Catalyst', 3], ['Noxious Catalyst', 2]]))).toEqual([['Noxious Catalyst', 2], ['Dextral Catalyst', 3], ['Sinistral Catalyst', 4]]);
  });

  it('still show when one of their items is gone from the game', () => {
    // The set names Coin of Restoration, which the game no longer has.
    const group = relatedItems('UNIQUE::Fleshrender // Exquisite Blade', new Map())!;
    expect(group.related.map((entry) => entry.name)).toEqual(['Fleshrender', "Khatal's Weeping", 'The Bane of Hope', "Saresh's Darkness", 'The Desecrated Chalice']);
    expect(group.items).toHaveLength(5);
  });
});
