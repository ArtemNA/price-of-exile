import { readFileSync } from 'node:fs';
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

  it('put the reforging currency of Conquerors of Wraeclast together by what it applies', () => {
    // Weapon or quiver, armour or belt, jewellery (and the jewel's Raw Bloodstone): poe2wiki.net, 2026-12-21.
    const group = (name: string) => relatedItems(`ITEM::${name}`, new Map())?.related.map((entry) => entry.name);
    expect(group('Undying Hide')).toEqual(['Sovereign Iron', 'Undying Hide', 'Eternal Gold']); // Perfect Forgemark
    expect(group('Auric Gold')).toEqual(['Sanguine Iron', 'Incurable Hide', 'Auric Gold']); // Greater Forgemark
    expect(group('Raw Bloodstone')).toEqual(['Crimson Iron', 'Scarlet Hide', 'Vermilion Gold', 'Raw Bloodstone']); // Forgemark
    expect(group('Sanguar Thread')).toEqual(['Sanguar Resin', 'Sanguar Thread', 'Sanguar Oil']); // Upgrading Forgemark
    expect(group('Bloodvial of Sevira')).toEqual(['Bloodvial of Komaki', 'Bloodvial of Eldra', 'Bloodvial of Rithva', 'Bloodvial of Sevira']);
  });

  it("are priced by the game's exchange too: it knows their ids", () => {
    // Traded in Conquerors of Wraeclast (the app's own exchange cache, 2026-12-21); poe2wiki.net gives each item's id.
    const ids = JSON.parse(readFileSync(new URL('../public/data/exchange-ids.json', import.meta.url), 'utf-8')) as Record<string, string>;
    const names = Object.entries(ids).filter(([id]) => id.startsWith('Currency/ConquerorsReforge')).map(([, name]) => name);
    expect(names).toHaveLength(17);
    expect(names.filter((name) => !ITEM_BY_REF('ITEM', name))).toEqual([]);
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
