// What the trade site added by 2026-12-27 for the patch of 2026-12-23: the last runeforged bases with their uniques,
// a unique tablet, the mods of the unique tablets and of Sanguar content, the effects of the Bat Idol.
import { beforeAll, describe, expect, it } from 'vitest';
import { ItemCategory, parseClipboard, type ParsedItem } from '@/parser';
import { ITEM_BY_REF, STAT_BY_REF } from '@/assets/data';
import { setHttpFetch } from '../src/app/core/http';
import { requestFilters } from '../src/app/price-check/filter-view';
import { activePreset, createItemPresets } from '../src/app/price-check/price-check';
import { createTradeRequest } from '../src/lib/ee2/web/price-check/trade/pathofexile-trade';
import { loadGameDataInLanguage } from './game-data';

beforeAll(() => setHttpFetch(() => Promise.reject(new Error('offline test'))));

const parse = (text: string): ParsedItem => parseClipboard(text)._unsafeUnwrap();
const unique = (cls: string, name: string, base: string, mods = '') =>
  `Item Class: ${cls}\nRarity: Unique\n${name}\n${base}\n--------\nItem Level: 80${mods && `\n--------\n${mods}`}`;
function searchOf(item: ParsedItem) {
  const preset = activePreset(createItemPresets(item, 'Standard'));
  return createTradeRequest(requestFilters(preset.filters), preset.stats, item).query as { name?: unknown; type?: unknown };
}

const UNIQUES: Array<[cls: string, name: string, base: string]> = [
  ['Helmets', 'Abyssus', 'Runemastered Goliath Greathelm'],
  ['Body Armours', "Daresso's Defiance", 'Runemastered Gladiator Armour'],
  ['Gloves', "Dreamer's Benediction", 'Runemastered Spiral Wraps'],
  ['Helmets', 'Fidelio', 'Runemastered Shaded Mask'],
  ['Boots', "Kaom's Roots", 'Runemastered Monument Greaves'],
  ['Boots', 'Seven-League Step', 'Runemastered Featherweight Boots'],
  ['Body Armours', 'Sorrowshroud', 'Runemastered Ascetic Garb'],
  ['Bucklers', 'Stalwart Ode', 'Runemastered Laminate Buckler'],
  ['Gloves', 'The Celestial Brace', 'Runemastered Destroyer Mitts'],
  ['Body Armours', 'The Fallen Formation', 'Runemastered Lamellar Mail'],
  ['Helmets', 'The Hallowed Monarch', 'Runemastered Lavish Crown'],
  ['Helmets', 'The Honoured Dead', 'Runemastered Closed Helm'],
  ['Body Armours', 'The Leviathan', 'Runemastered Chieftain Cuirass'],
  ['Body Armours', 'The Wanderer', 'Runemastered Leather Vest'],
  ['Boots', 'Torchoak Step', 'Runemastered Reefsteel Greaves'],
  ['Tablet', 'Anoint in Blood', 'Irradiated Tablet'],
];

describe('trade site additions of 2026-12-27 (en)', () => {
  beforeAll(async () => {
    await loadGameDataInLanguage('en');
  });

  it.each(UNIQUES)('%s: %s on %s is searched by its name and base, with a picture', (cls, name, base) => {
    const item = parse(unique(cls, name, base));
    expect(item.info.refName).toBe(name);
    expect(item.info.unique?.base).toBe(base);
    expect(item.info.icon).toMatch(/^https:/);
    expect(searchOf(item)).toMatchObject({ name, type: base });
  });

  it.each([
    ['Amulets', 'Enriched Bloodstone Amulet', ItemCategory.Amulet],
    ['Body Armours', 'Runemastered Ascetic Garb', ItemCategory.BodyArmour],
    ['Bucklers', 'Runemastered Laminate Buckler', ItemCategory.Buckler],
  ])('knows the base of %s: %s', (cls, name, category) => {
    const item = parse(`Item Class: ${cls}\nRarity: Normal\n${name}\n--------\nItem Level: 80`);
    expect([item.info.refName, item.category]).toEqual([name, category]);
  });

  it('reads the mods of the new unique tablet', () => {
    const item = parse(
      unique(
        'Tablet',
        'Anoint in Blood',
        'Irradiated Tablet',
        '{ Unique Modifier }\nCannot be applied to Hunting Grounds — Unscalable Value\n{ Unique Modifier }\nMap contains Xilozoma, the Maw-Beast and many packs of beasts infused with the elements',
      ),
    );
    expect(item.unknownModifiers).toEqual([]);
    expect(item.statsByType).toHaveLength(2);
  });

  it('reads one and several of the Bloodbound exiles by the same stat', () => {
    const stat = STAT_BY_REF('Map contains an additional Bloodbound Rogue Exile');
    expect(stat?.matchers.map((m) => m.string)).toEqual(['Map contains # additional Bloodbound Rogue Exiles', 'Map contains an additional Bloodbound Rogue Exile']);
    expect(stat?.trade.ids['explicit']).toEqual(['explicit.stat_3289741000']);
  });
});

describe.each(['en', 'ru'])('names and effects of 2026-12-27 (%s)', (lang) => {
  beforeAll(async () => {
    await loadGameDataInLanguage(lang);
  });

  it('has every new unique', () => {
    for (const [, name, base] of UNIQUES) expect(ITEM_BY_REF('UNIQUE', name)?.map((r) => r.unique?.base), name).toContain(base);
  });

  it('knows what the Bat Idol does in boots and in a sceptre', () => {
    const effects = ITEM_BY_REF('ITEM', 'Bat Idol')?.[0].augment?.map((a) => [a.categories, a.tradeId]);
    expect(effects).toEqual([
      [['Boots'], ['rune.stat_1931730620']],
      [['Sceptre'], ['rune.stat_3097991065']],
    ]);
  });

  it('searches "Allocates Infinite Incantation" by its passive', () => {
    expect(STAT_BY_REF('Allocates #')!.matchers.some((m) => m.value === 64037)).toBe(true);
  });
});
