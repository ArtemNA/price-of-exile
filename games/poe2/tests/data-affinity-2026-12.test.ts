// Pale Sovereign's Demand (PoE2, game build 27398086 of 2026-12-14): a unique Diamond granting
// affinities. Each of its three mods is an option stat: the value picks one name of the game's
// affinities table ("Grants {0}" through the lesser/medium/greater_affinity handlers), and the
// trade site lists each choice as `id|value`. The Russian game and trade site keep the English
// names ("Дарует Lesser Menace Affinity"). Every test fails on the data before this change.
import { beforeAll, describe, expect, it } from 'vitest';
import { parseClipboard, type ParsedItem } from '@/parser';
import { createTradeRequest } from '../src/lib/ee2/web/price-check/trade/pathofexile-trade';
import { requestFilters } from '../src/app/price-check/filter-view';
import { activePreset, createItemPresets } from '../src/app/price-check/price-check';
import { setHttpFetch } from '../src/app/core/http';
import { loadGameDataInLanguage } from './game-data';

// No requests: the trade site is not needed to read the item.
beforeAll(() => setHttpFetch(() => Promise.reject(new Error('offline test'))));

const parse = (text: string): ParsedItem => parseClipboard(text)._unsafeUnwrap();

/** Trade ids the price check sends for the item, option values as `id|value`. */
function tradeIds(item: ParsedItem): string[] {
  const preset = activePreset(createItemPresets(item, 'Standard'));
  const query = createTradeRequest(requestFilters(preset.filters), preset.stats, item).query as {
    stats: { filters: { id: string; disabled?: boolean }[] }[];
  };
  return query.stats.flatMap((group) => group.filters.map((f) => f.id));
}

/** Every option of a stat, as the stat data lists it. */
function optionStats(item: ParsedItem): string[] {
  return item.newMods.flatMap((mod) => mod.stats.map((s) => `${s.stat.ref}|${s.stat.matchers.length}`));
}

// The game's copy (Ctrl+Alt+C) of 2026-12-15.
const jewel = `Item Class: Jewels
Rarity: Unique
Pale Sovereign's Demand
Diamond
--------
Limited to: 1
--------
Item Level: 82
--------
{ Unique Modifier }
Grants Lesser Bewitchment Affinity(...) — Unscalable Value
{ Unique Modifier }
Grants Moderate Bond Affinity(...) — Unscalable Value
--------
Her endeavours to halt the Waking Decay demanded blood,
and the nations fell over themselves to answer her call.
Each offering was a new thread to unravel the Flaw of Flesh,
though treading new ground does result in some failures...
--------
Place into an allocated Jewel Socket on the Passive Skill Tree. Right click to remove from the Socket.`;

// Headers from the game's Russian client strings; the lines as the Russian trade site has them.
const ruJewel = `Класс предмета: Самоцветы
Редкость: Уникальный
Pale Sovereign's Demand
Алмаз
--------
Уровень предмета: 82
--------
{ Уникальное свойство }
Дарует Greater Molten Affinity(...) — Неизменяемое значение
{ Уникальное свойство }
Дарует Moderate Liturgy Affinity(...) — Неизменяемое значение
--------
Поместите в выделенное гнездо для самоцвета на дереве пассивных умений.`;

describe('affinities of Pale Sovereign’s Demand (en)', () => {
  beforeAll(async () => {
    await loadGameDataInLanguage('en');
  });

  it('knows the jewel and both mods, and searches the chosen affinities', () => {
    const item = parse(jewel);
    expect(item.info.refName).toBe("Pale Sovereign's Demand");
    expect(item.unknownModifiers).toEqual([]);
    expect(optionStats(item)).toEqual(['Grants Lesser # Affinity|19', 'Grants Moderate # Affinity|59']);
    // Lesser Bewitchment is the 19th lesser affinity, Moderate Bond the 19th moderate one.
    expect(tradeIds(item)).toEqual(expect.arrayContaining(['explicit.stat_1867001943|19', 'explicit.stat_3850797892|19']));
  });

  it('knows the greater affinities too', () => {
    const item = parse(jewel.replace('Grants Moderate Bond Affinity', 'Grants Greater Wasting Affinity'));
    expect(item.unknownModifiers).toEqual([]);
    expect(tradeIds(item)).toContain('explicit.stat_2541588780|18');
  });
});

describe('affinities of Pale Sovereign’s Demand (ru)', () => {
  beforeAll(async () => {
    await loadGameDataInLanguage('ru');
  });

  it('reads the Russian lines with the English names the game keeps', () => {
    const item = parse(ruJewel);
    expect(item.info.refName).toBe("Pale Sovereign's Demand");
    expect(item.unknownModifiers).toEqual([]);
    expect(tradeIds(item)).toEqual(expect.arrayContaining(['explicit.stat_2541588780|1', 'explicit.stat_3850797892|59']));
  });
});
