// The game puts zero-width spaces in some mod texts: a tablet's "of Knowledge" mod copies as
// "Quantity of ​Expedition Logbooks…" (PoE2 0.5, the game's clipboard of 2026-12-14). The stat
// data has no such characters, so the mod was "not recognized" until the parser dropped them.
import { beforeAll, describe, expect, it } from 'vitest';
import { parseClipboard, type ParsedItem } from '@/parser';
import { createTradeRequest } from '../src/lib/ee2/web/price-check/trade/pathofexile-trade';
import { requestFilters } from '../src/app/price-check/filter-view';
import { activePreset, createItemPresets } from '../src/app/price-check/price-check';
import { setHttpFetch } from '../src/app/core/http';
import { loadGameDataInLanguage } from './game-data';

// No requests: the trade site is not needed to read the item.
beforeAll(() => setHttpFetch(() => Promise.reject(new Error('offline test'))));

const tablet = [
  'Item Class: Tablet',
  'Rarity: Rare',
  'Celestial Law',
  'Expedition Tablet',
  '--------',
  'Item Level: 78',
  '--------',
  '{ Implicit Modifier }',
  'Adds a Kalguuran Expedition to a Map',
  '10 uses remaining',
  '--------',
  '{ Prefix Modifier "Azmeri\'s" (Tier: 1) }',
  'Map contains 1 additional Azmeri Spirit',
  '{ Prefix Modifier "Elevated" (Tier: 1) }',
  '13(12-18)% increased Experience gain in Map',
  '{ Suffix Modifier "of Knowledge" (Tier: 1) }',
  '16(15-25)% increased Quantity of ​Expedition Logbooks dropped by Runic Monsters in Map',
  '--------',
  'Can be used in a personal Map Device to add modifiers to a Map.',
  '',
].join('\r\n');

function tradeIds(item: ParsedItem): string[] {
  const preset = activePreset(createItemPresets(item, 'Standard'));
  const query = createTradeRequest(requestFilters(preset.filters), preset.stats, item).query as {
    stats: { filters: { id: string }[] }[];
  };
  return query.stats.flatMap((group) => group.filters.map((f) => f.id));
}

describe('zero-width characters in copied item text', () => {
  beforeAll(async () => {
    await loadGameDataInLanguage('en');
  });

  it('reads the tablet mod with a zero-width space and searches its trade id', () => {
    expect(tablet).toContain('​');
    const item = parseClipboard(tablet)._unsafeUnwrap();
    expect(item.unknownModifiers).toEqual([]);
    expect(item.newMods.flatMap((mod) => mod.stats.map((s) => s.stat.ref))).toContain(
      '#% increased Quantity of Expedition Logbooks dropped by Runic Monsters in Map',
    );
    expect(tradeIds(item)).toContain('explicit.stat_1083387327');
  });
});
