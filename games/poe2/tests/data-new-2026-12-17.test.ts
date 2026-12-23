// PoE2 game build 27464856 (2026-12-17) and the live trade site of the same day: Crimson Copper, Leather
// and Silver renamed Sanguar Resin, Thread and Oil (same game ids, same bulk trade tags, Russian names
// unchanged), new targes searched as shields, new uniques, new mods, a stat moved to a new id and new
// skill names in "+# to Level of all # Skills". Every test fails on the data before this change.
import { beforeAll, describe, expect, it } from 'vitest';
import { parseClipboard, type ParsedItem } from '@/parser';
import { ItemCategory } from '@/parser/meta';
import { createTradeRequest } from '../src/lib/ee2/web/price-check/trade/pathofexile-trade';
import { createTradeRequest as createBulkRequest } from '../src/lib/ee2/web/price-check/trade/pathofexile-bulk';
import { requestFilters } from '../src/app/price-check/filter-view';
import { activePreset, createItemPresets } from '../src/app/price-check/price-check';
import { setHttpFetch } from '../src/app/core/http';
import { readFileSync } from 'node:fs';
import { loadGameDataInLanguage } from './game-data';

// No requests: the trade site is not needed to read the items.
beforeAll(() => setHttpFetch(() => Promise.reject(new Error('offline test'))));

const parse = (text: string): ParsedItem => parseClipboard(text)._unsafeUnwrap();

function presetOf(item: ParsedItem) {
  return activePreset(createItemPresets(item, 'Standard'));
}

/** Trade ids the price check sends for the item, option values as `id|value`. */
function tradeIds(item: ParsedItem): string[] {
  const preset = presetOf(item);
  const query = createTradeRequest(requestFilters(preset.filters), preset.stats, item).query as {
    stats: { filters: { id: string }[] }[];
  };
  return query.stats.flatMap((group) => group.filters.map((f) => f.id));
}

const currency = (name: string) => `Item Class: Stackable Currency
Rarity: Currency
${name}
--------
Stack Size: 3/20`;

const amulet = (mods: string) => `Item Class: Amulets
Rarity: Rare
Grim Charm
Gold Amulet
--------
Item Level: 80
--------
${mods}`;

describe('build 27464856 of 2026-12-17 (en)', () => {
  beforeAll(async () => {
    await loadGameDataInLanguage('en');
  });

  it.each([
    ['Sanguar Resin', 'sanguar-resin'],
    ['Sanguar Thread', 'sanguar-thread'],
    ['Sanguar Oil', 'sanguar-oil'],
  ])('knows %s and prices it in bulk by the trade tag %s', (name, tag) => {
    const item = parse(currency(name));
    expect(item.info.refName).toBe(name);
    expect(createBulkRequest(presetOf(item).filters, item, ['divine']).query.want).toEqual([tag]);
  });

  it('searches the new targes as shields and knows the new uniques', () => {
    const targe = parse(`Item Class: Shields\nRarity: Normal\nRuneforged Grand Targe\n--------\nItem Level: 80`);
    expect(targe.info.refName).toBe('Runeforged Grand Targe');
    expect(targe.category).toBe(ItemCategory.Shield);
    const unique = parse(`Item Class: Gloves\nRarity: Unique\nKilljoy\nRunemastered Buckled Wraps\n--------\nItem Level: 80`);
    expect(unique.info.refName).toBe('Killjoy');
  });

  it('reads new mods, the moved Recover Life stat and a new skill name', () => {
    const item = parse(
      amulet(
        '{ Suffix Modifier "of Ambush" (Tier: 1) }\nAmbushing Hits inflict Poison\n' +
          '{ Suffix Modifier "of Renewal" (Tier: 1) }\nEvery 4 seconds, Recover 4 Life for every 0.5 Life Recovery per second from Regeneration\n' +
          '{ Prefix Modifier "of Cyclones" (Tier: 1) }\n+2 to Level of all Cyclone Skills',
      ),
    );
    expect(item.unknownModifiers).toEqual([]);
    const ids = tradeIds(item);
    expect(ids).toEqual(expect.arrayContaining(['explicit.stat_2540310085', 'explicit.stat_2262081212', 'explicit.stat_448592698|252']));
    expect(ids).not.toContain('explicit.stat_175767143'); // gone from the trade site
  });
});

// The data indexes point at the first record of a name and the lookup reads only the records right after
// it: a record of the same name further down is never found (Killjoy on Runemastered Buckled Wraps threw
// "Cannot read properties of undefined"). Records added since 2026-12-12 had gone to the end of the file.
describe('item records of one name sit together', () => {
  it.each(['en', 'ru'])('%s', (lang) => {
    const records = readFileSync(`public/data/${lang}/items.ndjson`, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { namespace: string; refName: string; name: string });
    for (const prop of ['refName', 'name'] as const) {
      const seen = new Set<string>();
      const scattered: string[] = [];
      let last = '';
      for (const record of records) {
        const key = `${record.namespace}::${record[prop]}`;
        if (seen.has(key) && key !== last) scattered.push(key);
        seen.add(key);
        last = key;
      }
      expect(scattered, prop).toEqual([]);
    }
  });
});

describe('build 27464856 of 2026-12-17 (ru)', () => {
  beforeAll(async () => {
    await loadGameDataInLanguage('ru');
  });

  it('takes the Russian names (changed on 2026-12-23) as the renamed currencies', () => {
    for (const [name, ref] of [
      ['Сангуарская смола', 'Sanguar Resin'],
      ['Сангуарская нить', 'Sanguar Thread'],
      ['Сангуарское масло', 'Sanguar Oil'],
    ]) {
      const item = parse(`Класс предмета: Валюта\nРедкость: Валюта\n${name}\n--------\nРазмер стопки: 3/20`);
      expect(item.info.refName, name).toBe(ref);
    }
  });
});
