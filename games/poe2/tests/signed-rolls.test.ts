// Mods whose stat text has the sign outside the number ("Expeditions have +#% Surpassing chance…"):
// the parser took "+36" whole, looked for "have #%…" and called the mod "not recognized" (owner's
// tablet, 2026-12-18). Every test but the last fails before the fix.
import { beforeAll, describe, expect, it } from 'vitest';
import { STATS_ITERATOR } from '@/assets/data';
import { parseClipboard, type ParsedItem } from '@/parser';
import { createTradeRequest } from '../src/lib/ee2/web/price-check/trade/pathofexile-trade';
import { requestFilters, statLine, statTemplate } from '../src/app/price-check/filter-view';
import { activePreset, createItemPresets } from '../src/app/price-check/price-check';
import { setHttpFetch } from '../src/app/core/http';
import { loadGameDataInLanguage } from './game-data';

// No requests: the trade site is not needed to read the items.
beforeAll(() => setHttpFetch(() => Promise.reject(new Error('offline test'))));

const parse = (text: string): ParsedItem => parseClipboard(text)._unsafeUnwrap();

function presetOf(item: ParsedItem) {
  return activePreset(createItemPresets(item, 'Standard'));
}

/** Stat filters the price check sends once every one is switched on. */
function tradeFilters(item: ParsedItem) {
  const preset = presetOf(item);
  for (const stat of preset.stats) stat.disabled = false;
  const query = createTradeRequest(requestFilters(preset.filters), preset.stats, item).query as {
    stats: { filters: { id: string; value?: { min?: number; max?: number } }[] }[];
  };
  return query.stats.flatMap((group) => group.filters);
}

// The game's copy, as the owner sent it.
const tablet = `Item Class: Tablet
Rarity: Magic
Collector's Expedition Tablet of Remnants
--------
Item Level: 67
--------
{ Implicit Modifier }
Adds a Kalguuran Expedition to a Map
4 uses remaining
--------
{ Prefix Modifier "Collector's" (Tier: 1) }
9(8-12)% increased Rarity of Items found in Map
{ Suffix Modifier "of Remnants" (Tier: 1) }
Expeditions have +36(30-40)% Surpassing chance to contain an additional Verisium Remnant
--------
Can be used in a personal Map Device to add modifiers to a Map.`;

const amulet = (mod: string) => `Item Class: Amulets
Rarity: Rare
Grim Charm
Gold Amulet
--------
Item Level: 80
--------
{ Prefix Modifier "Test" (Tier: 1) }
${mod}`;

describe('rolls with the sign in the stat text (en)', () => {
  beforeAll(async () => {
    await loadGameDataInLanguage('en');
  });

  it('reads the Verisium Remnant mod of the tablet and searches it by its roll', () => {
    const item = parse(tablet);
    expect(item.unknownModifiers).toEqual([]);
    const roll = item.newMods
      .flatMap((mod) => mod.stats)
      .find((s) => s.stat.ref.includes('Verisium Remnant'))?.roll;
    expect(roll).toMatchObject({ value: 36, min: 30, max: 40 });
    const shown = presetOf(item).stats.map((stat) => statLine(statTemplate(stat), stat.roll?.value, item.rawText));
    expect(shown).toContain('Expeditions have +36% Surpassing chance to contain an additional Verisium Remnant');
    const filter = tradeFilters(item).find((f) => f.id === 'explicit.stat_3653794255');
    expect(filter?.value?.min).toBeGreaterThan(0);
    expect(filter?.value?.min).toBeLessThanOrEqual(36);
  });

  it('takes the number after a "-" of the text as positive, as the trade site has it', () => {
    const item = parse(amulet('-0.3 seconds to base Energy Shield Recharge delay'));
    expect(item.unknownModifiers).toEqual([]);
    expect(item.newMods[0].stats[0].roll?.value).toBe(0.3);
  });

  it('keeps the sign of a roll whose text has none', () => {
    const item = parse(amulet('-12(-15--10)% to Fire Resistance'));
    expect(item.newMods[0].stats[0].stat.ref).toBe('#% to Fire Resistance');
    expect(item.newMods[0].stats[0].roll).toMatchObject({ value: -12, min: -15, max: -10 });
  });
});

describe.each(['en', 'ru'] as const)(
  'every stat text with a sign before its number (%s)',
  (lang) => {
    beforeAll(async () => {
      await loadGameDataInLanguage(lang);
    });

    it('is found from a line of the game', () => {
      const missed: string[] = [];
      let checked = 0;
      for (const stat of STATS_ITERATOR('')) {
        const type = ['explicit', 'implicit', 'rune'].find((id) => stat.trade.ids?.[id]);
        if (!type) continue; // pseudo totals are never in an item's text
        for (const { string } of stat.matchers) {
          // "-#}" is a broken Russian line of the game's own.
          if (!/(^|\s)[+-]#(?!\})/.test(string)) continue;
          checked += 1;
          const text = string.replace(/#/g, '2');
          const header =
            lang === 'en'
              ? { explicit: 'Prefix Modifier "T" (Tier: 1)', implicit: 'Implicit Modifier' }
              : { explicit: 'Префикс "T" (Уровень: 1)', implicit: 'Собственное свойство' };
          const line =
            type === 'rune'
              ? `${text} (rune)`
              : `{ ${header[type as 'explicit' | 'implicit']} }\n${text}`;
          const english = `Item Class: Amulets\nRarity: Rare\nGrim Charm\nGold Amulet\n--------\nItem Level: 80\n--------\n${line}`;
          const russian = `Класс предмета: Амулеты\nРедкость: Редкий\nМрачный оберег\nЗолотой амулет\n--------\nУровень предмета: 80\n--------\n${line}`;
          const item = parse(lang === 'en' ? english : russian);
          const refs = item.newMods.flatMap((mod) => mod.stats.map((s) => s.stat.ref));
          if (!refs.includes(stat.ref)) missed.push(string);
        }
      }
      expect(checked).toBeGreaterThan(10);
      expect(missed).toEqual([]);
    });
  },
);
