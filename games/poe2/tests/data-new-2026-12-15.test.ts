// Items and mods of PoE2 game build 27398086 (2026-12-14) that the live trade site lists on 2026-12-15:
// runes, Sevira's signets, lineage support gems (Hyrri's Draw from the game files: the trade site does
// not list it yet), new bases with the trade site's Shield category for crest shields, new uniques,
// new mods and new trade ids of known mods. Every test fails on the data before this change.
import { beforeAll, describe, expect, it } from 'vitest';
import { parseClipboard, type ParsedItem } from '@/parser';
import { ItemCategory } from '@/parser/meta';
import { createTradeRequest } from '../src/lib/ee2/web/price-check/trade/pathofexile-trade';
import { requestFilters } from '../src/app/price-check/filter-view';
import { activePreset, createItemPresets } from '../src/app/price-check/price-check';
import { setHttpFetch } from '../src/app/core/http';
import { loadGameDataInLanguage } from './game-data';

// No requests: the trade site is not needed to read the items.
beforeAll(() => setHttpFetch(() => Promise.reject(new Error('offline test'))));

const parse = (text: string): ParsedItem => parseClipboard(text)._unsafeUnwrap();

/** Trade ids the price check sends for the item. */
function tradeIds(item: ParsedItem): string[] {
  const preset = activePreset(createItemPresets(item, 'Standard'));
  const query = createTradeRequest(requestFilters(preset.filters), preset.stats, item).query as {
    stats: { filters: { id: string }[] }[];
  };
  return query.stats.flatMap((group) => group.filters.map((f) => f.id));
}

const head = (itemClass: string, rarity: string, ...names: string[]) =>
  [`Item Class: ${itemClass}`, `Rarity: ${rarity}`, ...names, '--------', 'Item Level: 80'].join('\n');

const ruHead = (itemClass: string, rarity: string, ...names: string[]) =>
  [`Класс предмета: ${itemClass}`, `Редкость: ${rarity}`, ...names, '--------', 'Уровень предмета: 80'].join('\n');

const amulet = (mods: string) => `${head('Amulets', 'Rare', 'Grim Charm', 'Gold Amulet')}
--------
${mods}`;

describe('items and mods of 2026-12-15 (en)', () => {
  beforeAll(async () => {
    await loadGameDataInLanguage('en');
  });

  it('knows the new runes, signets and lineage gems', () => {
    for (const [itemClass, rarity, name] of [
      ['Augment', 'Currency', 'Ancient Rune of Blades'],
      ['Augment', 'Currency', 'Ancient Rune of Mechanism'],
      ['Pinnacle Keys', 'Normal', "Sevira's First Signet"],
      ['Pinnacle Keys', 'Normal', "Sevira's Third Signet"],
      ['Support Gems', 'Gem', "Ngamahu's Fire"],
      ['Support Gems', 'Gem', "Silas' Hunger"],
      ['Support Gems', 'Gem', "Hyrri's Draw"],
    ]) {
      expect(parse(head(itemClass, rarity, name)).info.refName, name).toBe(name);
    }
  });

  it('gives new crest shields the Shield category the trade site uses', () => {
    const item = parse(head('Shields', 'Normal', 'Runeforged Deified Crest Shield'));
    expect(item.info.refName).toBe('Runeforged Deified Crest Shield');
    expect(item.category).toBe(ItemCategory.Shield);
  });

  it('knows a new base and a new unique on a new base', () => {
    expect(parse(head('Daggers', 'Normal', 'Winged Dagger')).info.refName).toBe('Winged Dagger');
    const unique = parse(head('Two Hand Swords', 'Unique', 'Makoto', 'Cursed Blade'));
    expect(unique.info.refName).toBe('Makoto');
    expect(unique.info.unique?.base).toBe('Cursed Blade');
  });

  it('reads a new mod and a new fractured id of a known one', () => {
    const item = parse(
      amulet(
        '{ Suffix Modifier "of Thirst" (Tier: 1) }\n12% increased Attack Speed while Leeching\n' +
          '{ Fractured Suffix Modifier "of Venom" (Tier: 1) }\n20% chance to Poison on Hit with Attacks\n--------\nFractured Item',
      ),
    );
    expect(item.unknownModifiers).toEqual([]);
    expect(tradeIds(item)).toEqual(expect.arrayContaining(['explicit.stat_2055963604', 'fractured.stat_3954735777']));
  });
});

describe('items and mods of 2026-12-15 (ru)', () => {
  beforeAll(async () => {
    await loadGameDataInLanguage('ru');
  });

  it('knows the Russian names of the new items', () => {
    expect(parse(ruHead('Камни поддержки', 'Камень', 'Огонь Нгамаху')).info.refName).toBe("Ngamahu's Fire");
    expect(parse(ruHead('Камни поддержки', 'Камень', 'Натяг Хайрри')).info.refName).toBe("Hyrri's Draw");
    expect(parse(ruHead('Аугментации', 'Валюта', 'Древняя руна клинков')).info.refName).toBe('Ancient Rune of Blades');
    expect(parse(ruHead('Двуручные мечи', 'Уникальный', 'Макото', 'Проклятый клинок')).info.refName).toBe('Makoto');
  });

  it('reads a new mod in Russian', () => {
    const item = parse(`${ruHead('Амулеты', 'Редкий', 'Мрачный оберег', 'Золотой амулет')}
--------
{ Суффикс "Жажды" (Уровень: 1) }
12% повышение скорости атаки во время похищения`);
    expect(item.unknownModifiers).toEqual([]);
    expect(tradeIds(item)).toContain('explicit.stat_2055963604');
  });
});
