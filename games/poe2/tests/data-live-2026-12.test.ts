// Records copied on 2026-12-12 from the PoE2 data generator run on the 2026-12-11 game (hotfix build)
// and the live trade2 data endpoints of 2026-12-12: new items and stats the trade site knows, new trade
// ids of known stats, stats the game moved to a new id, wordings the trade site confirmed. Every test
// fails on the data before the copy. See docs/FINDINGS.md (F-55).
import { beforeAll, describe, expect, it } from 'vitest';
import { parseClipboard, type ParsedItem } from '@/parser';
import { ItemCategory } from '@/parser/meta';
import { createTradeRequest } from '../src/lib/ee2/web/price-check/trade/pathofexile-trade';
import { createTradeRequest as createBulkRequest } from '../src/lib/ee2/web/price-check/trade/pathofexile-bulk';
import { apiToSatisfySearch } from '../src/lib/ee2/web/price-check/trade/common';
import { requestFilters } from '../src/app/price-check/filter-view';
import { activePreset, createItemPresets } from '../src/app/price-check/price-check';
import { setHttpFetch } from '../src/app/core/http';
import { loadGameDataInLanguage } from './game-data';

// No requests: the trade site is not needed to read the items.
beforeAll(() => setHttpFetch(() => Promise.reject(new Error('offline test'))));

const parse = (text: string): ParsedItem => parseClipboard(text)._unsafeUnwrap();

function search(item: ParsedItem) {
  const preset = activePreset(createItemPresets(item, 'Standard'));
  const query = createTradeRequest(requestFilters(preset.filters), preset.stats, item).query as {
    name?: unknown;
    type?: unknown;
    stats: { filters: { id: string }[] }[];
  };
  const ids = [...preset.stats.flatMap((filter) => filter.tradeId), ...query.stats.flatMap((group) => group.filters.map((f) => f.id))];
  return { preset, query, ids };
}

const sword = (base: string, mods: string, implicit = '') => `Item Class: One Hand Swords
Rarity: Rare
Grim Edge
${base}
--------
Physical Damage: 20-40
Critical Hit Chance: 5.00%
Attacks per Second: 1.60
--------
Requires: Level 60
--------
Item Level: 80
--------
${implicit ? `{ Implicit Modifier }\n${implicit}\n--------\n` : ''}${mods}`;

describe('new data from the live trade site (en)', () => {
  beforeAll(async () => {
    await loadGameDataInLanguage('en');
  });

  it('knows a new base: Gothic Sword', () => {
    const item = parse(sword('Gothic Sword', '{ Suffix Modifier "of Acclaim" (Tier: 1) — Attack, Speed }\n18(17-19)% increased Attack Speed'));
    expect(item.info.refName).toBe('Gothic Sword');
    expect(item.category).toBe(ItemCategory.OneHandedSword);
    expect(item.unknownModifiers).toEqual([]);
  });

  it('knows a new unique: Pledge of Absolution', () => {
    const item = parse(`Item Class: Gloves
Rarity: Unique
Pledge of Absolution
Burnished Gauntlets
--------
Armour: 100
--------
Item Level: 80`);
    expect(item.info.refName).toBe('Pledge of Absolution');
    expect(item.category).toBe(ItemCategory.Gloves);
    expect(search(item).query.name).toBe('Pledge of Absolution');
  });

  it('knows a renamed gem: Projected Mirage (was Mirage Archer)', () => {
    const item = parse(`Rarity: Gem
Projected Mirage
--------
Buff, Persistent, Trigger, Duration, Meta
Level: 14
--------
Sockets: G G G G`);
    expect(item.info.refName).toBe('Projected Mirage');
    expect(item.category).toBe(ItemCategory.Gem);
  });

  // Crimson Copper is Sanguar Resin since game build 27464856 (2026-12-17); the trade tag stayed.
  it('prices a new currency in bulk by its trade tag: Sanguar Resin (Crimson Copper)', () => {
    const item = parse(`Item Class: Stackable Currency
Rarity: Currency
Sanguar Resin
--------
Stack Size: 3/20`);
    expect(item.info.refName).toBe('Sanguar Resin');
    const { preset } = search(item);
    expect(apiToSatisfySearch(item, preset.stats, preset.filters)).toBe('bulk');
    expect(createBulkRequest(preset.filters, item, ['divine']).query.want).toEqual(['sanguar-resin']);
  });

  it.each([
    // a new stat
    ['{ Prefix Modifier "Steady" (Tier: 1) }\n+40 to Stun and Ailment Threshold', 'explicit.stat_183811881'],
    // moved to a new stat id by the game; the old one is gone from trade
    ['{ Suffix Modifier "of Culling" (Tier: 1) }\n30% increased Culling Strike Threshold', 'explicit.stat_2830644599'],
    // a wording the live trade site confirmed for the same id
    ['{ Suffix Modifier "of Necrosis" (Tier: 1) }\nPoison inflicted with this weapon is Necrotic', 'explicit.stat_4021234281'],
  ])('reads %s', (mod, tradeId) => {
    const item = parse(sword('Broadsword', mod));
    expect(item.unknownModifiers).toEqual([]);
    expect(search(item).ids).toContain(tradeId);
  });

  it('does not search the Culling Strike id the trade site dropped', () => {
    const item = parse(sword('Broadsword', '{ Suffix Modifier "of Culling" (Tier: 1) }\n30% increased Culling Strike Threshold'));
    expect(search(item).ids).not.toContain('explicit.stat_3563080185');
  });

  it('searches a new implicit trade id of a known stat: Ballista Totem Limit', () => {
    const item = parse(sword('Broadsword', '{ Suffix Modifier "of Acclaim" (Tier: 1) — Attack, Speed }\n18(17-19)% increased Attack Speed', '+1 to Ballista Totem Limit'));
    expect(item.unknownModifiers).toEqual([]);
    expect(search(item).ids).toContain('implicit.stat_1823942939');
  });
});

describe('new data from the live trade site (ru)', () => {
  beforeAll(async () => {
    await loadGameDataInLanguage('ru');
  });

  const ruSword = (base: string, mod: string) => `Класс предмета: Одноручные мечи
Редкость: Редкий
Зловещий клинок
${base}
--------
Требуется: Уровень 60
--------
Уровень предмета: 80
--------
${mod}`;

  it('knows a new base and currency', () => {
    expect(parse(ruSword('Готический меч', '{ Суффикс "огня" (Уровень: 1) }\nУдары этим оружием пробивают 15% сопротивления огню')).info.refName).toBe('Gothic Sword');
    const copper = parse(`Класс предмета: Валюта
Редкость: Валюта
Сангуарская смола
--------
Размер стопки: 3/20`);
    expect(copper.info.refName).toBe('Sanguar Resin'); // Crimson Copper before 2026-12-17, its Russian name changed on 2026-12-23
  });

  it('reads a wording the live trade site confirmed: Necrotic poison', () => {
    const item = parse(ruSword('Широкий меч', '{ Суффикс "некроза" (Уровень: 1) }\nНакладываемый этим оружием яд становится некротическим'));
    expect(item.unknownModifiers).toEqual([]);
    expect(search(item).ids).toContain('explicit.stat_4021234281');
  });
});
