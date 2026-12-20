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

  it('still show when one of their items is gone from the game', () => {
    // The set names Coin of Restoration, which the game no longer has.
    const group = relatedItems('UNIQUE::Fleshrender // Exquisite Blade', new Map())!;
    expect(group.related.map((entry) => entry.name)).toEqual(['Fleshrender', "Khatal's Weeping", 'The Bane of Hope', "Saresh's Darkness", 'The Desecrated Chalice']);
    expect(group.items).toHaveLength(5);
  });
});
