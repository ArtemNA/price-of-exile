// PoE2 patch of 2026-12-23 (game data of build 27615557): new uniques, runeforged bases, essences, an idol
// and mods, items the trade site's exchange took back, new trade tags and "Allocates #" options.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { ItemCategory, parseClipboard, type ParsedItem } from '@/parser';
import { ITEM_BY_REF, STAT_BY_REF } from '@/assets/data';
import { apiToSatisfySearch } from '../src/lib/ee2/web/price-check/trade/common';
import { createTradeRequest as createBulkRequest } from '../src/lib/ee2/web/price-check/trade/pathofexile-bulk';
import { activePreset, createItemPresets } from '../src/app/price-check/price-check';
import { relatedItems } from '../src/app/core/ninja-prices';
import { setHttpFetch } from '../src/app/core/http';
import { loadGameDataInLanguage } from './game-data';

beforeAll(() => setHttpFetch(() => Promise.reject(new Error('offline test'))));

const parse = (text: string): ParsedItem => parseClipboard(text)._unsafeUnwrap();
const presetOf = (item: ParsedItem) => activePreset(createItemPresets(item, 'Standard'));
const currency = (name: string) => `Item Class: Stackable Currency\nRarity: Currency\n${name}\n--------\nStack Size: 1/10`;
const unique = (cls: string, name: string, base: string, mods = '') =>
  `Item Class: ${cls}\nRarity: Unique\n${name}\n${base}\n--------\nItem Level: 80${mods && `\n--------\n${mods}`}`;

describe('patch of 2026-12-23 (en)', () => {
  beforeAll(async () => {
    await loadGameDataInLanguage('en');
  });

  it.each([
    ['Crossbows', 'Gatecrasher', 'Sturdy Crossbow'],
    ['Crossbows', 'Gatecrasher', 'Runeforged Sturdy Crossbow'],
    ['One Hand Maces', 'Goldshaper', 'Construct Hammer'],
    ['Talismans', "Zalatl's Ire", 'Condemned Talisman'],
    ['Body Armours', 'Pragmatism', 'Runemastered Maji Platemail'],
    ['One Hand Swords', 'Redbeak', 'Runeforged Shortsword'],
  ])('knows the unique of %s: %s on %s, once and with a picture', (cls, name, base) => {
    const item = parse(unique(cls, name, base));
    expect(item.info).toMatchObject({ refName: name, unique: { base } });
    const records = ITEM_BY_REF('UNIQUE', name)!.filter((record) => record.unique!.base === base);
    expect(records.map((record) => record.icon.startsWith('https://'))).toEqual([true]);
  });

  it.each([
    ['Daggers', 'Runeforged Glass Shank', ItemCategory.Dagger],
    ['Crossbows', 'Runeforged Piercing Crossbow', ItemCategory.Crossbow],
    ['Shields', 'Runemastered Deified Crest Shield', ItemCategory.Shield],
    ['Body Armours', 'Runemastered Reckoner Jacket', ItemCategory.BodyArmour],
    ['Amulets', 'Enriched Crimson Amulet', ItemCategory.Amulet],
  ])('knows the base of %s: %s', (cls, name, category) => {
    const item = parse(`Item Class: ${cls}\nRarity: Normal\n${name}\n--------\nItem Level: 80`);
    expect(item.info.refName).toBe(name);
    expect(item.category).toBe(category);
  });

  it.each([
    // new
    ['Essence of the Sanguar', 'essence-of-the-sanguar'],
    ['Bloodbound Essence', 'bloodbound-essence'],
    ['Mark of Silas', 'mark-of-silas'],
    ['Bat Idol', 'bat-idol'],
    // a new tag
    ['Sanguar Oil', 'sanguar-oil'],
    ['Sanguar Resin', 'sanguar-resin'],
    ['Sanguar Thread', 'sanguar-thread'],
    // back on the exchange
    ['Hawk Idol', 'hawk-idol'],
    ['Panther Idol', 'panther-idol'],
    ['Stoat Idol', 'stoat-idol'],
    ["Raven's Reflection", 'ravens-reflection'],
    ['Shattered Triskelion', 'shattered-triskelion'],
    ['The Triskelion Reforged', 'the-triskelion-reforged'],
  ])('asks the exchange for %s by the tag %s', (name, tag) => {
    const item = parse(currency(name));
    const { stats, filters } = presetOf(item);
    expect(item.info.refName).toBe(name);
    expect(apiToSatisfySearch(item, stats, filters)).toBe('bulk');
    expect(createBulkRequest(filters, item, ['divine']).query.want).toEqual([tag]);
  });

  it('knows the new gems', () => {
    for (const name of ['Scattered Fragments', 'Toxic Residue']) expect(ITEM_BY_REF('GEM', name)).toHaveLength(1);
  });

  it('reads the new mods', () => {
    const item = parse(
      unique(
        'One Hand Maces',
        'Goldshaper',
        'Construct Hammer',
        '{ Unique Modifier }\nInflicts Molten Gold on Hit if you have Heavy Stunned a target in the past 10 seconds\n{ Unique Modifier }\nYou are Unaffected by Poison\n{ Unique Modifier }\nYou are Unaffected by Ignite',
      ),
    );
    expect(item.unknownModifiers).toEqual([]);
    expect(item.statsByType).toHaveLength(3);
  });

  it('gives a rune the trade id of its stat', () => {
    expect(STAT_BY_REF('Parried Debuff lasts for an additional # second')?.trade.ids['rune']).toEqual(['rune.stat_1156833964']);
  });

  it('has the defences of Runeforged Exquisite Vest as the game does now', () => {
    expect(ITEM_BY_REF('ITEM', 'Runeforged Exquisite Vest')?.[0].armour).toEqual({ ev: [340, 340] });
  });

  it('shows the new essences and the idol next to their kind', () => {
    const names = (ref: string) => JSON.stringify(relatedItems(ref, new Map()));
    expect(names('ITEM::Essence of the Breach')).toContain('Bloodbound Essence');
    expect(names('ITEM::Essence of the Breach')).toContain('Essence of the Sanguar');
    expect(names('ITEM::Wolf Idol')).toContain('Bat Idol');
    expect(names('ITEM::Legacy of Gatecrasher')).toContain('"Gatecrasher"');
  });
});

describe.each([
  ['en', "Allocates Prospero's Pact", 'Allocates Explosives Expert', 'Allocates Harmony of Elements'],
  ['ru', 'Активирует Пакт Просперо', 'Активирует Эксперт по взрывчатке', 'Активирует Гармония стихий'],
])('options and names of 2026-12-23 (%s)', (lang, pact, expert, harmony) => {
  beforeAll(async () => {
    await loadGameDataInLanguage(lang);
  });

  it('searches the passive an amulet allocates by its present id', () => {
    const ids = Object.fromEntries(STAT_BY_REF('Allocates #')!.matchers.map((m) => [m.string, m.value]));
    expect([ids[pact], ids[expert], ids[harmony]]).toEqual([9609, 27417, 16395]);
  });

  it('has every new item in this language too', () => {
    const names = ['Bat Idol', 'Bloodbound Essence', 'Essence of the Sanguar', 'Mark of Silas', 'Runemastered Reckoner Jacket'];
    for (const name of names) expect(ITEM_BY_REF('ITEM', name)?.[0].name, name).toMatch(lang === 'en' ? /^[A-Z]/ : /^[А-Я]/);
  });
});

it('names the new items of the game exchange', () => {
  const ids = JSON.parse(readFileSync(new URL('../public/data/exchange-ids.json', import.meta.url), 'utf-8')) as Record<string, string>;
  expect(ids['Currency/CurrencyConquerorsSanguarEssence']).toBe('Essence of the Sanguar');
  expect(ids['Currency/CurrencyConquerorsBloodboundEssence']).toBe('Bloodbound Essence');
  expect(ids['Currency/ConquerorsBloodmoon']).toBe('Mark of Silas');
  expect(ids['SoulCores/IdolBat']).toBe('Bat Idol');
});
