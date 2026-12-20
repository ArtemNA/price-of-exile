import { beforeAll, describe, expect, it } from 'vitest';
import { ITEM_BY_REF, ITEM_DROP, ITEMS_ITERATOR, type BaseType } from '@/assets/data';
import { relatedItems } from '../src/app/core/ninja-prices';
import { loadGameDataFromDisk } from './game-data';

beforeAll(loadGameDataFromDisk);

const names = (items: Iterable<BaseType>) => [...new Set([...items].filter((item) => item.namespace === 'ITEM' && item.tradeTag).map((item) => item.refName))].sort();
const groupOf = (id: string) => {
  const group = relatedItems(id, new Map());
  return (group?.related ?? []).map((entry) => entry.name).sort();
};

/** The game and the exchange have them, our item data does not (F-102). */
const NOT_IN_DATA = [
  "ITEM::Zarokh's Reliquary Key: Sandstorm Visage",
  "ITEM::Zarokh's Reliquary Key: Sekhema's Resolve",
  "UNIQUE::Sekhema's Resolve // Ring",
];

describe('groups of related items (item-drop.json)', () => {
  it('name items the data knows', () => {
    const known = (id: string) => {
      const [ns, name] = id.split('::');
      const [ref, base] = name.split(' // ');
      const found = ITEM_BY_REF(ns as BaseType['namespace'], ref);
      return !!found && (ns !== 'UNIQUE' || found.some((unique) => unique.unique!.base === base));
    };
    const ids = new Set(ITEM_DROP.flatMap((entry) => [...entry.query, ...entry.items]));
    expect([...ids].filter((id) => !known(id)).sort()).toEqual(NOT_IN_DATA);
  });

  it('have every item of a kind', () => {
    const tagged = (tag: string) => names(ITEMS_ITERATOR(`"tags": ["${tag}"`));
    const liquids = tagged('mushrune');
    const bones = names(ITEMS_ITERATOR('"tradeTag":')).filter((name) => /^\w+ (Collarbone|Jawbone|Rib|Cranium|Vertebrae)$/.test(name));
    const kinds: Array<[string, string[]]> = [
      ['Necrotic Catalyst', tagged('catalyst')],
      ['Refined Necrotic Catalyst', tagged('jewel_catalyst')],
      ['Liquid Envy', liquids.filter((name) => !name.startsWith('Ancient '))],
      ['Ancient Liquid Envy', liquids.filter((name) => name.startsWith('Ancient '))],
      ['Preserved Rib', bones],
    ];
    expect(kinds.map(([, all]) => all.length)).toEqual([13, 13, 13, 13, 12]);
    for (const [name, all] of kinds) expect(groupOf(`ITEM::${name}`), name).toEqual(all);
  });

  it('have every Legacy that is traded, with its unique', () => {
    const legacies = names(ITEMS_ITERATOR('"refName": "Legacy of ')).filter((name) => name.startsWith('Legacy of '));
    expect(legacies.length).toBeGreaterThan(60);
    const expected = (name: string) => (ITEM_BY_REF('UNIQUE', name.slice('Legacy of '.length)) ? 2 : 1);
    expect(legacies.filter((name) => groupOf(`ITEM::${name}`).length !== expected(name))).toEqual([]);
  });

  it('still show when one of their items is unknown', () => {
    const group = relatedItems('UNIQUE::The Changing Seasons // Seal Relic', new Map())!;
    expect(group.related.map((entry) => entry.name)).toEqual(['The Changing Seasons']);
    expect(group.items.map((entry) => entry.name)).toEqual(['Sandstorm Visage']);
    // Nothing but the item itself is left: no list.
    expect(relatedItems('UNIQUE::The Burden of Leadership // Tapestry Relic', new Map())).toBeNull();
  });
});
