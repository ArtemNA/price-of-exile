import { beforeAll, describe, expect, it } from 'vitest';
import { parseClipboard, type ParsedItem } from '@/parser';
import {
  canCraftOfExile,
  craftOfExileUrl,
  filterBladeUrl,
  itemLinks,
  poedbUrl,
  stashSearchText,
  weaponDps,
  wikiUrl,
} from '../src/app/core/item-links';
import { poedbPath } from '../src/app/core/poedb-pages';
import type { BaseType } from '@/assets/data';
import { ItemRarity } from '@/parser';
import { ItemCategory } from '@/parser/meta';
import { readFileSync } from 'node:fs';
import { loadGameDataFromDisk } from './game-data';
import * as items from './items';

beforeAll(loadGameDataFromDisk);

function parse(text: string): ParsedItem {
  return parseClipboard(text)._unsafeUnwrap();
}

const ATZIRIS_PROMISE = `Item Class: Flasks
Rarity: Unique
Atziri's Promise
Amethyst Flask
--------
Lasts 5.00 Seconds
Consumes 30 of 60 Charges on use
Currently has 0 Charges
--------
Requirements:
Level: 68
--------
Item Level: 75
--------
Right click to drink. Can only hold charges while in belt. Refills as you kill monsters.
`;

describe('item check', () => {
  it('links to the wiki and PoEDB by the base or unique name', () => {
    const tabula = parse(items.UNIQUE_TABULA);
    expect(wikiUrl(tabula)).toBe('https://www.poewiki.net/wiki/Tabula_Rasa');
    expect(poedbUrl(tabula)).toBe('https://poedb.tw/us/Tabula_Rasa');
    const ring = parse(items.RARE_RING);
    expect(wikiUrl(ring)).toBe('https://www.poewiki.net/wiki/Sapphire_Ring');
    const promise = parse(ATZIRIS_PROMISE);
    expect(wikiUrl(promise)).toBe("https://www.poewiki.net/wiki/Atziri's_Promise");
    expect(poedbUrl(promise)).toBe('https://poedb.tw/us/Atziris_Promise');
  });

  it('opens the modifiers the item can have on PoEDB, in the game language', () => {
    expect(poedbUrl(parse(items.RARE_RING))).toBe('https://poedb.tw/us/Rings#ModifiersCalc');
    expect(poedbUrl(parse(items.RARE_RING), 'ru')).toBe('https://poedb.tw/ru/Rings#ModifiersCalc');
    expect(poedbUrl(parse(items.RARE_BOW))).toBe('https://poedb.tw/us/Bows#ModifiersCalc');
    expect(poedbUrl(parse(items.CURRENCY_CHAOS))).toBe('https://poedb.tw/us/Chaos_Orb');
  });

  const kind = (refName: string, category: ItemCategory, defences: Partial<ParsedItem> = {}) =>
    poedbPath({ rarity: ItemRarity.Rare, category, info: { refName }, ...defences } as ParsedItem);

  it('tells apart the kinds with modifiers of their own', () => {
    expect(kind('Jewelled Foil', ItemCategory.OneHandedSword)).toBe('Thrusting_One_Hand_Swords#ModifiersCalc');
    expect(kind('Corsair Sword', ItemCategory.OneHandedSword)).toBe('One_Hand_Swords#ModifiersCalc');
    expect(kind('Two-Toned Boots', ItemCategory.Boots, { armourAR: 130, armourES: 28 })).toBe('Boots_str_int#ModifiersCalc');
    expect(kind('Divine Life Flask', ItemCategory.Flask)).toBe('Life_Flasks#ModifiersCalc');
    expect(kind('Granite Flask', ItemCategory.Flask)).toBe('Utility_Flasks#ModifiersCalc');
    expect(kind('Sacred Hybrid Flask', ItemCategory.Flask)).toBe('Sacred_Hybrid_Flask');
    expect(kind('Bone Ring', ItemCategory.Ring)).toBe('Bone_Ring#ModifiersCalc');
  });

  it('never opens a modifiers page PoEDB does not have, for any base in the game data', async () => {
    const pages = new Set<string>((await import('./fixtures/poedb-modifier-pages.json')).default);
    const missing: string[] = [];
    let found = 0;
    for (const line of readFileSync(new URL('../public/data/en/items.ndjson', import.meta.url), 'utf8').split('\n').filter(Boolean)) {
      const base = JSON.parse(line) as BaseType;
      const category = base.craftable?.category as ItemCategory | undefined;
      if (base.namespace !== 'ITEM' || !category) continue;
      const path = kind(base.refName, category, { armourAR: base.armour?.ar?.[0], armourEV: base.armour?.ev?.[0], armourES: base.armour?.es?.[0] });
      if (!path.endsWith('#ModifiersCalc')) continue;
      found += 1;
      if (!pages.has(decodeURIComponent(path.split('#')[0]))) missing.push(`${base.refName}: ${path}`);
    }
    expect(missing).toEqual([]);
    expect(found).toBeGreaterThan(900);
  });

  it('offers Craft of Exile only for craftable, uncorrupted items', () => {
    const ring = parse(items.RARE_RING);
    expect(canCraftOfExile(ring)).toBe(true);
    expect(craftOfExileUrl(ring)).toBe(
      `https://craftofexile.com/?game=poe1&eimport=${encodeURIComponent(items.RARE_RING)}`,
    );
    expect(canCraftOfExile(parse(items.UNIDENTIFIED_CORRUPTED))).toBe(false);
    expect(canCraftOfExile(parse(items.CURRENCY_CHAOS))).toBe(false);
  });

  it('links to the same sites as Path of Exile 2, FilterBlade with its PoE 1 filters', () => {
    const ids = (text: string) => itemLinks(parse(text)).map((link) => link.id);
    expect(ids(items.RARE_RING)).toEqual(['wiki', 'poedb', 'craft-of-exile', 'filterblade']);
    expect(ids(items.CURRENCY_CHAOS)).toEqual(['wiki', 'poedb', 'filterblade']);
    expect(filterBladeUrl(parse(items.RARE_RING))).toBe(`https://filterblade.xyz/?game=Poe1&importItem=${encodeURIComponent(items.RARE_RING)}`);
  });

  it('searches the stash for the item name as a phrase', () => {
    expect(stashSearchText(parse(items.UNIQUE_TABULA))).toBe('"Tabula Rasa"');
    expect(stashSearchText(parse(items.RARE_RING))).toBe('"Sapphire Ring"');
  });

  it('computes weapon DPS from the properties', () => {
    // Same 20 % quality numbers as the price check filters (Physical DPS: 193, Total DPS: 306).
    expect(weaponDps(parse(items.RARE_BOW))).toEqual({ phys: 161, elem: 112, total: 273, q20: { phys: 193, total: 306 } });
    const q20Bow = items.RARE_BOW.replace('Physical Damage: 52-139', 'Quality: +20% (augmented)\nPhysical Damage: 52-139');
    expect(weaponDps(parse(q20Bow))?.q20).toBeUndefined();
    expect(weaponDps(parse(items.RARE_RING))).toBeNull();
  });
});
