// Tablets: the mods that move the price most are searched by themselves (src/app/tablets).
import { beforeAll, describe, expect, it } from 'vitest';
import { STATS_ITERATOR } from '@/assets/data';
import { parseClipboard, type ParsedItem } from '@/parser';
import { setHttpFetch } from '../src/app/core/http';
import { requestFilters } from '../src/app/price-check/filter-view';
import { activePreset, createItemPresets } from '../src/app/price-check/price-check';
import { CARD_PRESET_IDS } from '../src/app/price-check/search-card';
import { isValuedTablet, picksTabletMod, tabletModOf, TABLETS, TABLET_UPDATED } from '../src/app/tablets/tablet-mods';
import { createTradeRequest } from '../src/lib/ee2/web/price-check/trade/pathofexile-trade';
import { loadGameDataInLanguage } from './game-data';

beforeAll(() => setHttpFetch(() => Promise.reject(new Error('offline test'))));

const parse = (text: string): ParsedItem => parseClipboard(text)._unsafeUnwrap();

const tablet = (base: string, mods: string, { uses = 10, end = '', rarity = 'Rare\nDread Ledger' } = {}) => `Item Class: Tablet
Rarity: ${rarity}
${base}
--------
Item Level: 81
--------
{ Implicit Modifier }
${base === 'Ritual Tablet' ? 'Adds Ritual Altars to a Map' : 'Empowers the Map Boss of a Map'}
${uses} uses remaining
--------
${mods}
--------
Can be used in a personal Map Device to add modifiers to a Map.${end}`;

const RITUAL = `{ Prefix Modifier "Test" (Tier: 1) }
Monsters have 15(10-15)% increased Effectiveness
{ Prefix Modifier "Test" (Tier: 1) }
27(20-35)% increased Gold found in Map
{ Suffix Modifier "of Test" (Tier: 1) }
Ritual Altars in Map allow rerolling Favours 3 additional times
{ Suffix Modifier "of Test" (Tier: 1) }
Ritual Favours in Map have 58(35-70)% increased chance to be Omens`;

const OVERSEER = `{ Prefix Modifier "Test" (Tier: 1) }
Map is inhabited by 1 additional Rogue Exile
{ Suffix Modifier "of Test" (Tier: 1) }
30(20-30)% increased Quantity of Waystones dropped by Map Bosses
{ Suffix Modifier "of Test" (Tier: 1) }
Map contains 2 additional Azmeri Spirits`;

/** The mods and pseudo lines a search sends. */
function search(item: ParsedItem, id?: string) {
  const presets = createItemPresets(item, 'Standard');
  const preset = id ? presets.presets.find((p) => p.id === id)! : activePreset(presets);
  const query = createTradeRequest(requestFilters(preset.filters), preset.stats, item).query as unknown as {
    type?: string;
    stats: Array<{ filters: Array<{ id: string; disabled?: boolean; value?: { min?: number } }> }>;
  };
  return { preset, query, sent: query.stats.flatMap((group) => group.filters).filter((f) => !f.disabled) };
}
const pickedTexts = (item: ParsedItem) =>
  search(item).preset.stats.flatMap((f) => (f.disabled ? [] : [tabletModOf(item, f)?.text ?? f.statRef]));

describe('tablet mods', () => {
  beforeAll(async () => {
    await loadGameDataInLanguage('en');
  });

  it('has sound data: eight tablets, every stat known to the game data', () => {
    expect(TABLETS.map((t) => t.base.replace(' Tablet', ''))).toEqual(['Abyss', 'Breach', 'Delirium', 'Expedition', 'Irradiated', 'Overseer', 'Ritual', 'Temple']);
    expect(TABLET_UPDATED.getTime()).toBeGreaterThan(Date.UTC(2026, 11, 24));
    const known = new Set<string>();
    for (const stat of STATS_ITERATOR('')) for (const ids of Object.values(stat.trade?.ids ?? {})) for (const id of ids as string[]) known.add(id.replace(/^\w+\./, ''));
    const mods = TABLETS.flatMap((t) => t.mods);
    for (const { mods } of TABLETS) expect(new Set(mods.map((mod) => mod.statId)).size).toBe(mods.length);
    expect(mods.filter((mod) => !known.has(mod.statId))).toEqual([]);
    expect(mods.every((mod) => 'SABCD'.includes(mod.tier) && 'PS'.includes(mod.affix))).toBe(true);
  });

  it('picks S and A always, B only when its tier is no guess', () => {
    const picks = (['S', 'A', 'B', 'C', 'D'] as const).map((tier) => [picksTabletMod({ tier, unsure: false }), picksTabletMod({ tier, unsure: true })]);
    expect(picks).toEqual([[true, true], [true, true], [true, false], [false, false], [false, false]]);
  });

  it('has some mod to pick on every tablet, and few', () => {
    for (const { base, mods } of TABLETS) expect([base, mods.filter(picksTabletMod).length]).toEqual([base, expect.toSatisfy((n: number) => n >= 1 && n <= 10)]);
  });

  it('searches the dear mods of a Ritual Tablet, its base and its uses, not the cheap mods', () => {
    const item = parse(tablet('Ritual Tablet', RITUAL));
    expect(item.unknownModifiers).toEqual([]);
    const { preset, query, sent } = search(item);
    expect(preset.id).toBe(CARD_PRESET_IDS.quick);
    expect(pickedTexts(item).sort()).toEqual([
      '# uses remaining',
      'Ritual Altars in Map allow rerolling Favours 3 additional times',
      'Ritual Favours in Map have 70% increased chance to be Omens',
    ]);
    expect(query.type).toBe('Ritual Tablet');
    expect(sent).toHaveLength(3);
    expect(sent.find((f) => f.id.startsWith('pseudo.') || f.id.startsWith('implicit.'))?.value?.min).toBe(10);
  });

  it('picks a dear mod of low confidence, not a middling one', () => {
    const picked = pickedTexts(parse(tablet('Overseer Tablet', OVERSEER)));
    expect(picked).toContain('Map contains 2 additional Azmeri Spirits');
    expect(picked).toContain('Map is inhabited by 1 additional Rogue Exile');
    expect(picked.join()).not.toContain('Waystones');
  });

  it('opens a corrupted tablet on the same pick and asks for its own uses', () => {
    const item = parse(tablet('Ritual Tablet', RITUAL, { uses: 4, end: '\n--------\nCorrupted' }));
    const { preset, sent } = search(item);
    expect(preset.id).toBe(CARD_PRESET_IDS.quick);
    expect(sent.map((f) => f.value?.min)).toContain(4);
  });

  it('searches every mod, the fixed ones too, with "All mods" and none with "No mods"', () => {
    const item = parse(tablet('Ritual Tablet', RITUAL));
    expect(search(item, CARD_PRESET_IDS.exact).preset.stats.filter((f) => !f.disabled)).toHaveLength(5);
    const none = search(item, CARD_PRESET_IDS.base);
    expect(none.sent).toHaveLength(1);
    expect(none.query.type).toBe('Ritual Tablet');
  });

  it('leaves normal tablets and other items as they were', () => {
    expect(isValuedTablet(parse(tablet('Ritual Tablet', '', { rarity: 'Normal' }).replace(/--------\n\n/, '')))).toBe(false);
  });
});
