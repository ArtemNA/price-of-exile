// PoE2 trade site of 2026-12-22 (game data of build 27464856): the exchange no longer takes lineage gems
// and legacy runes, new lineage gems have their poe.ninja price, items the exchange lists but we did
// not know, new mod ids, all "Allocates #" options, the drops of Sevira, Sovereign of Silas.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseClipboard, type ParsedItem } from '@/parser';
import { ITEM_BY_REF } from '@/assets/data';
import { apiToSatisfySearch, tradeTag } from '../src/lib/ee2/web/price-check/trade/common';
import { createTradeRequest } from '../src/lib/ee2/web/price-check/trade/pathofexile-trade';
import { itemFilterChips } from '../src/app/price-check/item-filter-chips';
import { requestFilters } from '../src/app/price-check/filter-view';
import { activePreset, createItemPresets } from '../src/app/price-check/price-check';
import { ninjaTypesFor, relatedItems } from '../src/app/core/ninja-prices';
import { setHttpFetch } from '../src/app/core/http';
import { loadGameDataInLanguage } from './game-data';

beforeAll(() => setHttpFetch(() => Promise.reject(new Error('offline test'))));

const parse = (text: string): ParsedItem => parseClipboard(text)._unsafeUnwrap();
const presetOf = (item: ParsedItem) => activePreset(createItemPresets(item, 'Standard'));

const LINEAGE = (name: string) => `Item Class: Support Gems
Rarity: Gem
${name}
--------
Support, Lineage, Spell, Trigger, AoE, Fire, Duration
Category: ${name}
--------
Requires: Level 65
--------
Supported Skills cannot Ignite
--------
Place into a Skill's Support Gem socket in the Skills Panel to apply its effects to that Skill. You cannot have multiple Support Gems of the same Category socketed within one Skill.`;

const amulet = (mods: string) => `Item Class: Amulets
Rarity: Rare
Grim Charm
Gold Amulet
--------
Item Level: 80
--------
${mods}`;

describe('trade site of 2026-12-22 (en)', () => {
  beforeAll(async () => {
    await loadGameDataInLanguage('en');
  });

  it.each(["Solerai's Spite", "Silas' Hunger", "Ixchel's Torment"])('prices %s on poe.ninja and searches its listings, without a level', (name) => {
    const item = parse(LINEAGE(name));
    const preset = presetOf(item);
    expect(ninjaTypesFor({ ns: 'GEM', name })).toEqual(['LineageSupportGems']);
    expect(apiToSatisfySearch(item, preset.stats, preset.filters)).toBe('trade');
    expect(itemFilterChips(preset.filters).map((chip) => chip.key)).not.toContain('gemLevel');
    const body = JSON.stringify(createTradeRequest(requestFilters(preset.filters), preset.stats, item));
    expect(body).toContain(name);
    expect(body).not.toContain('gem_level');
  });

  it('searches legacy runes as listings and keeps live tags on the exchange', () => {
    const rune = parse('Item Class: Augment\nRarity: Currency\nLegacy of Ashrend\n--------\nStack Size: 1/10');
    expect(apiToSatisfySearch(rune, [], presetOf(rune).filters)).toBe('trade');
    const gaze = parse("Item Class: Augment\nRarity: Currency\nAmanamu's Gaze\n--------\nStack Size: 1/10");
    expect(tradeTag(gaze)).toBe('amanamus-gaze');
  });

  it.each([
    ['Starlit Ore', 'starlit-ore'],
    ['Lesser Charging Rune', 'lesser-charging-rune'],
    ['Bloodstone of Sevira', 'bloodstone-of-sevira'],
    ["Zarokh's Reliquary Key: Sandstorm Visage", 'sandstorm-visage'],
    ["Zarokh's Reliquary Key: Blessed Bonds", 'blessed-bonds'],
    ["Zarokh's Reliquary Key: Sekhema's Resolve", 'sekhemas-resolve'],
  ])('knows %s', (name, tag) => {
    expect(ITEM_BY_REF('ITEM', name)?.[0].tradeTag).toBe(tag);
  });

  it('knows the new buckler, mod and "Allocates" options', () => {
    expect(parse('Item Class: Bucklers\nRarity: Normal\nRuneforged Array Buckler').info.refName).toBe('Runeforged Array Buckler');
    const item = parse(amulet('{ Suffix Modifier "of Clotting" (Tier: 1) }\nUnaffected by Bleeding\n--------\nAllocates Grandstanding (enchant)'));
    expect(item.unknownModifiers).toEqual([]);
    expect(item.statsByType.map((stat) => stat.stat.ref)).toEqual(expect.arrayContaining(['Unaffected by Bleeding', 'Allocates #']));
  });

  it("shows the boss's uniques next to Sevira's Signets", () => {
    for (const name of ["Sevira's First Signet", "Sevira's Second Signet", "Sevira's Third Signet"]) {
      const group = relatedItems(`ITEM::${name}`, new Map())!;
      expect(group.items.map((entry) => entry.name)).toEqual(["Belmund's Bane", "Pale Sovereign's Demand", 'Reins of the Lord', 'Sable Edge']);
      expect(group.items.filter((entry) => !entry.icon.startsWith('https://'))).toEqual([]);
    }
  });
});

it('names the new gems and signets of the game exchange', () => {
  const ids = JSON.parse(readFileSync(new URL('../public/data/exchange-ids.json', import.meta.url), 'utf-8')) as Record<string, string>;
  expect(ids['Gems/SupportGemSoleraisSpite']).toBe("Solerai's Spite");
  expect(ids['Currency/Conquerors/KaruiKey']).toBe("Sevira's Third Signet");
  expect(ids['SoulCores/RuneOfTheAncients16']).toBe('Rune of Liberation');
});

it('has a picture for every unique, rune and related item: the only records the app draws', () => {
  const read = (path: string) => readFileSync(new URL(`../public/data/${path}`, import.meta.url), 'utf-8');
  const related = read('item-drop.json');
  const missing = read('en/items.ndjson')
    .split('\n')
    .filter((line) => line.includes('%NOT_FOUND%'))
    .map((line) => JSON.parse(line) as { namespace: string; refName: string; craftable?: { category: string } })
    .filter((item) => item.namespace === 'UNIQUE' || item.craftable?.category === 'SoulCore' || related.includes(`"${item.namespace}::${item.refName}"`))
    .map((item) => item.refName);
  expect([...new Set(missing)]).toEqual(["Demigod's Virtue"]); // a race reward no source has a picture of
});

it('has the same exchange flags in Russian', () => {
  const flagged = (lang: string) =>
    readFileSync(new URL(`../public/data/${lang}/items.ndjson`, import.meta.url), 'utf-8')
      .split('\n')
      .filter((line) => line.includes('"notOnExchange"'))
      .map((line) => (JSON.parse(line) as { refName: string }).refName)
      .sort();
  expect(flagged('ru')).toEqual(flagged('en'));
  expect(flagged('en')).toHaveLength(88); // 97 until the exchange took back 9 records on 2026-12-23
});
