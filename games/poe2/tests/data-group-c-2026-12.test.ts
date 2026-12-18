// What the 2026-12-11 PoE2 update needed beyond copying records (FINDINGS F-56): traps (a new item class
// and trade category), targes and crest shields under the trade site's Shield category, the coin, Russian
// names shared by a renamed record and its successor, ids regrouped as the live trade site lists them,
// option lists (anointments, skill levels, radius keystones) as the trade site has them now. Every test
// fails on the data and code before this change.
import { beforeAll, describe, expect, it } from 'vitest';
import { parseClipboard, type ParsedItem } from '@/parser';
import { ItemCategory } from '@/parser/meta';
import { CATEGORY_TO_TRADE_ID, createTradeRequest } from '../src/lib/ee2/web/price-check/trade/pathofexile-trade';
import { requestFilters } from '../src/app/price-check/filter-view';
import { activePreset, createItemPresets } from '../src/app/price-check/price-check';
import { setHttpFetch } from '../src/app/core/http';
import { loadGameDataInLanguage } from './game-data';

// No requests: the trade site is not needed to read the items.
beforeAll(() => setHttpFetch(() => Promise.reject(new Error('offline test'))));

const parse = (text: string): ParsedItem => parseClipboard(text)._unsafeUnwrap();

/** Trade ids the price check sends for the item, with option values as `id|value`. */
function tradeIds(item: ParsedItem): string[] {
  const preset = activePreset(createItemPresets(item, 'Standard'));
  const query = createTradeRequest(requestFilters(preset.filters), preset.stats, item).query as {
    stats: { filters: { id: string }[] }[];
  };
  return query.stats.flatMap((group) => group.filters.map((f) => f.id));
}

const normal = (itemClass: string, base: string) => `Item Class: ${itemClass}
Rarity: Normal
${base}
--------
Item Level: 80`;

const amulet = (lines: string) => `Item Class: Amulets
Rarity: Rare
Grim Charm
Gold Amulet
--------
Item Level: 80
--------
${lines}`;

describe('group C of the 2026-12-11 update (en)', () => {
  beforeAll(async () => {
    await loadGameDataInLanguage('en');
  });

  it('knows traps and searches them in the trade category weapon.trap', () => {
    const item = parse(normal('Traps', 'Heavy Trap'));
    expect(item.info.refName).toBe('Heavy Trap');
    expect(item.category).toBe(ItemCategory.Trap);
    expect(CATEGORY_TO_TRADE_ID.get(item.category!)).toBe('weapon.trap');
  });

  it('gives new targes and crest shields the Shield category the trade site uses', () => {
    for (const [itemClass, base] of [
      ['Targes', 'Aureate Targe'],
      ['Crest Shields', 'Deified Crest Shield'],
    ]) {
      const item = parse(normal(itemClass, base));
      expect(item.info.refName, base).toBe(base);
      expect(item.category, base).toBe(ItemCategory.Shield);
    }
  });

  it("knows the coin: Prospero's Coin", () => {
    expect(parse(normal('Coin', "Prospero's Coin")).info.refName).toBe("Prospero's Coin");
  });

  it('searches both trade ids of "Has # Charm Slot" (the trade site gives 2582079000 that text)', () => {
    const ids = tradeIds(parse(amulet('{ Prefix Modifier "Charming" (Tier: 1) }\nHas 1 Charm Slot')));
    expect(ids).toEqual(expect.arrayContaining(['explicit.stat_1416292992', 'explicit.stat_2582079000']));
  });

  it('searches both explicit ids of "#% increased Critical Hit Chance"', () => {
    const ids = tradeIds(parse(amulet('{ Suffix Modifier "of Rending" (Tier: 1) }\n30% increased Critical Hit Chance')));
    expect(ids).toEqual(expect.arrayContaining(['explicit.stat_587431675', 'explicit.stat_2375316951']));
  });

  it('reads an anointment the trade site lists now: Allocates Rapier', () => {
    const item = parse(amulet('Allocates Rapier (enchant)\n--------\n{ Suffix Modifier "of Rending" (Tier: 1) }\n30% increased Critical Hit Chance'));
    expect(item.unknownModifiers).toEqual([]);
    expect(tradeIds(item)).toContain('enchant.stat_2954116742|6229');
  });
});

describe('group C of the 2026-12-11 update (ru)', () => {
  beforeAll(async () => {
    await loadGameDataInLanguage('ru');
  });

  const ruNormal = (itemClass: string, base: string) => `Класс предмета: ${itemClass}
Редкость: Обычный
${base}
--------
Уровень предмета: 80`;

  it('takes a Russian name shared with a renamed record as the record the game and trade site have now', () => {
    expect(parse(ruNormal('Двуручные мечи', 'Эспадон')).info.refName).toBe('Arming Longsword');
    expect(parse(ruNormal('Двуручные мечи', 'Фламберг')).info.refName).toBe('Flamberge');
  });

  it('knows the Russian name the trade site gives Nightscale now', () => {
    const item = parse(`Класс предмета: Перчатки
Редкость: Уникальный
Ночная чешуя
Перчатки с перламутром
--------
Уровень предмета: 80`);
    expect(item.info.refName).toBe('Nightscale');
  });

  it('searches both ids of the Life and Mana spell damage stats, which share one Russian text now', () => {
    const item = parse(`Класс предмета: Амулеты
Редкость: Редкий
Зловещий оберег
Золотой амулет
--------
Уровень предмета: 80
--------
{ Префикс "Магический" (Уровень: 1) }
20% увеличение урона от чар неподдерживаемыми умениями за каждые 100 максимума здоровья`);
    expect(item.unknownModifiers).toEqual([]);
    expect(tradeIds(item)).toEqual(expect.arrayContaining(['explicit.stat_1027889455', 'explicit.stat_3843734793']));
  });
});
