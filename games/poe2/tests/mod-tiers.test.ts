import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { ItemRarity, parseClipboard, type ParsedItem } from '@/parser';
import { NO_TIER_CATEGORIES } from '../src/app/constants';
import { createCardPresets } from '../src/app/price-check/search-card';
import { dataTier, lookupTier, textAffixes, tierTip, type ModTierData } from '../src/app/price-check/mod-tiers';
import { loadGameDataFromDisk } from './game-data';

// Mod tiers from the game files (public/data/mod-tiers.json, ported from the owner's poe2-companion):
// the tier badge's tooltip names the tier above and the item level it needs.

beforeAll(loadGameDataFromDisk);

const data = JSON.parse(readFileSync(new URL('../public/data/mod-tiers.json', import.meta.url), 'utf-8')) as ModTierData;
const FIXTURES = new URL('./fixtures/items/', import.meta.url);
const fixtures = readdirSync(FIXTURES)
  .filter((file) => file.endsWith('.txt'))
  .map((file) => ({ file, text: readFileSync(new URL(file, FIXTURES), 'utf-8') }));
const parse = (text: string): ParsedItem => parseClipboard(text)._unsafeUnwrap();
const OPTIONS = {
  league: 'Standard',
  currency: undefined,
  listingType: 'securable' as const,
  collapseListings: 'api' as const,
  activateStockFilter: false,
  searchStatRange: 10,
  useEn: true,
};

/** The items the tip is shown for: not maps and jewels (NO_TIER_CATEGORIES), not uniques. */
function tippedItems(): Array<{ file: string; text: string; item: ParsedItem }> {
  return fixtures.flatMap(({ file, text }) => {
    const parsed = parseClipboard(text);
    if (parsed.isErr()) return [];
    const item = parsed.value;
    if (item.rarity === ItemRarity.Unique || (item.category && NO_TIER_CATEGORIES.includes(item.category))) return [];
    return [{ file, text, item }];
  });
}

describe('mod tiers against the game text', () => {
  it('the data tier of the "(Tier: N)" prefixes / suffixes the data knows equals N for at least 95 %', () => {
    let found = 0;
    const wrong: string[] = [];
    const unknown: string[] = [];
    for (const { file, text, item } of tippedItems()) {
      for (const affix of textAffixes(text)) {
        const ours = dataTier(data, { name: affix.name, side: affix.side, base: item.info.refName, ranges: affix.ranges });
        if (ours === null) {
          unknown.push(`${file} ${affix.name}`);
          continue;
        }
        found++;
        if (ours !== affix.tier) wrong.push(`${file} ${affix.name}: game T${affix.tier}, ours T${ours}`);
      }
    }
    const ratio = (found - wrong.length) / found;
    console.log(
      `[mod-tiers] ${found - wrong.length} of ${found} tiers match (${(ratio * 100).toFixed(1)} %); differing: ${JSON.stringify(wrong)}; ` +
        `not in the data (no tip): ${unknown.length} ${JSON.stringify(unknown)}`,
    );
    expect(found).toBeGreaterThanOrEqual(30);
    expect(ratio).toBeGreaterThanOrEqual(0.95);
  });

  it('every tiered prefix / suffix the parser reads finds its text block, and the data knows at least 90 % of them', () => {
    let total = 0;
    const noBlock: string[] = [];
    const missing: string[] = [];
    for (const { file, text, item } of tippedItems()) {
      const affixes = textAffixes(text);
      for (const { info } of item.newMods) {
        if (!info.name || !info.tier || (info.generation !== 'prefix' && info.generation !== 'suffix')) continue;
        total++;
        const block = affixes.find((a) => a.name === info.name && a.tier === info.tier && a.side === info.generation);
        if (!block) noBlock.push(`${file} ${info.name}`);
        else if (!lookupTier(data, { ...block, base: item.info.refName, itemLevel: item.itemLevel ?? 100 })) missing.push(`${file} ${info.name}`);
      }
    }
    console.log(`[mod-tiers] parsed affixes found in the data: ${total - missing.length - noBlock.length} of ${total}; not in the data: ${JSON.stringify(missing)}`);
    expect(total).toBeGreaterThanOrEqual(30);
    expect(noBlock).toEqual([]);
    expect((total - missing.length) / total).toBeGreaterThanOrEqual(0.9);
  });
});

describe('hand-checked from mod-tiers.json', () => {
  // Rows 561–570 (family 68, LocalAddedLightningDamageTwoHand1..10) roll on a Temple Maul ("mace"
  // weight 1); the one-handed rows of the same family do not ("two_hand_weapon" weight 0 first).
  // Levels 81, 75, 65, 60, 54, 46, 33…: "Crackling" (level 33, 1–4 / 48–70) is tier 7 of 10, and
  // tier 6 is "Sparking", level 46, 1–4 / 73–81. Item level 32 allows nothing above tier 7.
  const text = fixtures.find((f) => f.file === 'magic-mace.txt')!.text;

  it('Crackling on the magic Temple Maul: tier 7 of 10, next Sparking 1–4 / 73–81 from item level 46', () => {
    const item = parse(text);
    const crackling = { name: 'Crackling', side: 'prefix' as const, tier: 7, base: item.info.refName, itemLevel: 32, ranges: [[1, 4], [46, 66]] as Array<[number, number]> };
    expect(lookupTier(data, crackling)).toEqual({ current: 7, count: 10, bestAtLevel: 7, next: { name: 'Sparking', level: 46, ranges: [[1, 4], [73, 81]] } });
    // Item level 50 allows Sparking (46), not Arcing (54): the best is tier 6.
    expect(lookupTier(data, { ...crackling, itemLevel: 50 })?.bestAtLevel).toBe(6);
  });

  it('the tooltip of its row in the Quick search card', () => {
    const item = parse(text);
    const stats = createCardPresets(item, OPTIONS).presets.flatMap((p) => p.stats);
    const row = stats.find((s) => s.sources.some((source) => source.modifier.info.name === 'Crackling'))!;
    expect(tierTip(row, item, data)).toBe('Top tier at item level 32\nNext tier: Sparking 1–4 / 73–81 · item level 46+ · 10 tiers');
    // A higher item level: Sparking is in reach, so only the next tier is named.
    expect(tierTip(row, { ...item, itemLevel: 50 }, data)).toBe('Next tier: Sparking 1–4 / 73–81 · item level 46+ · 10 tiers');
  });

  it('no tip without the data, for a unique, or for a suffix asked as a prefix', () => {
    const item = parse(text);
    const stats = createCardPresets(item, OPTIONS).presets.flatMap((p) => p.stats);
    const row = stats.find((s) => s.sources.some((source) => source.modifier.info.name === 'Crackling'))!;
    expect(tierTip(row, item, null)).toBeNull();
    expect(tierTip(row, { ...item, rarity: ItemRarity.Unique }, data)).toBeNull();
    expect(tierTip(row, item, data)).not.toBeNull();
    expect(lookupTier(data, { name: 'of the Brute', side: 'prefix', tier: 8, base: 'Temple Maul', itemLevel: 32, ranges: [[5, 8]] })).toBeNull();
  });
});
