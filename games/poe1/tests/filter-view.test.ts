import { beforeAll, describe, expect, it } from 'vitest';
import { parseClipboard, type ParsedItem } from '@/parser';
import type { FilterGroup, StatFilter } from '../src/lib/apt/web/price-check/filters/interfaces';
import { activePreset, createItemPresets } from '../src/app/price-check/price-check';
import {
  baseSwitch,
  filterText,
  isMiniFilter,
  mercLinks,
  mercTier,
  pickRollOption,
  rollOptions,
  corruptedState,
  ownLine,
  rarityChoice,
  requestFilters,
  setRarityChoice,
  setCorrupted,
  setExactBase,
} from '../src/app/price-check/filter-view';
import { createTradeRequest } from '../src/lib/apt/web/price-check/trade/pathofexile-trade';
import { sectionOf, tierCode } from '../src/app/price-check/card-view';
import { loadGameDataFromDisk } from './game-data';
import * as items from './items';

beforeAll(loadGameDataFromDisk);

const parse = (text: string): ParsedItem => parseClipboard(text)._unsafeUnwrap();
const preset = (text: string, id?: string) => {
  const presets = createItemPresets(parse(text), 'Allflame');
  if (id) presets.active = id;
  return activePreset(presets);
};
describe('corrupted and base switches', () => {
  it('maps the corrupted filter to any / not / only and back', () => {
    const { filters } = preset(items.RARE_RING);
    expect(corruptedState(filters)).toBe('not');
    setCorrupted(filters, 'only');
    expect(filters.corrupted).toMatchObject({ value: true, exact: true });
    expect(corruptedState(filters)).toBe('only');
    setCorrupted(filters, 'any');
    expect(corruptedState(filters)).toBe('any');
    setCorrupted(filters, 'not');
    expect(filters.corrupted).toMatchObject({ value: false, exact: false });
  });

  it('switches between the whole category and the exact base', () => {
    const { filters } = preset(items.RARE_RING);
    expect(baseSwitch(filters)).toMatchObject({ base: 'Sapphire Ring', exact: false });
    expect(baseSwitch(filters)!.category).toBe('Ring');
    setExactBase(filters, true);
    expect(baseSwitch(filters)!.exact).toBe(true);
  });
});

describe('mercenary warrants', () => {
  const groups = () => preset(items.MERCENARY_WARRANT).stats.filter((e) => e.group) as FilterGroup[];

  it('groups each skill with its supports and adds a "None of" group', () => {
    const all = groups();
    expect(all.map((g) => g.group)).toEqual(['mercenary', 'mercenary', 'mercenary', 'mercenary', 'mercenary', 'mercenary', 'not']);
    expect(all[0].meta.mercenary?.icon).toBeTruthy();
    expect(filterText(all[6].meta)).not.toBe(all[6].meta.text); // "None of", from i18n
  });

  it('draws a 6-link with tier 3 supports as APT does', () => {
    const blast = groups()[2];
    const links = mercLinks(blast);
    expect(links.length).toBe(6);
    expect(links[0]).toMatchObject({ skill: true, sixlink: true, checked: false });
    expect(links.filter((l) => l.tier3).length).toBe(3);
    const sixlink = blast.stats.find((s) => s.tradeId[0] === 'item.mercenary_6link')!;
    expect(filterText(sixlink)).not.toBe('6-Link');
    blast.meta.disabled = false;
    sixlink.disabled = false;
    expect(mercLinks(blast)[0].checked).toBe(true);
  });

  it('marks support tiers and offers Required / N-1', () => {
    const supports = groups()[0].stats;
    expect(mercTier(supports[0])).toEqual({ kind: 'tier-1', tier: 3 });
    expect(mercTier(supports[1])).toEqual({ kind: 'not-tier-1', tier: 2 });
    expect(rollOptions(supports[0])!.map((o) => o.value)).toEqual([1, 0]);
    expect(isMiniFilter(supports[0], parse(items.MERCENARY_WARRANT))).toBe(true);
  });

  it('picks an option like APT: another one turns the filter on, the same one toggles it', () => {
    const support = groups()[0].stats[0];
    pickRollOption(support, 0);
    expect(support).toMatchObject({ option: { value: 0 }, disabled: false });
    pickRollOption(support, 0);
    expect(support.disabled).toBe(true);
  });
});

describe('mercenary support families', () => {
  it('have sources without mod info: their lines must not throw', () => {
    const blast = (preset(items.MERCENARY_WARRANT).stats.filter((e) => e.group) as FilterGroup[])[2];
    const not = blast.stats.filter((s) => s.not);
    expect(not.length).toBeGreaterThan(0);
    for (const stat of blast.stats) {
      expect(tierCode(stat)).toEqual({ tier: '', kind: 'none' });
      expect(() => sectionOf(stat)).not.toThrow();
    }
  });
});

describe('the rarity choice', () => {
  const sent = (filters: ReturnType<typeof preset>['filters']) =>
    (createTradeRequest(requestFilters(filters), []).query.filters.type_filters?.filters.rarity?.option ?? null);

  it('sends what was picked, and nothing for any rarity', () => {
    const { filters } = preset(items.RARE_RING);
    expect([rarityChoice(filters), sent(filters)]).toEqual(['rare', 'rare']);
    setRarityChoice(filters, 'nonunique');
    expect(sent(filters)).toBe('nonunique');
    setRarityChoice(filters, 'any');
    expect([rarityChoice(filters), sent(filters)]).toEqual(['any', null]);
    setRarityChoice(filters, 'magic');
    expect(sent(filters)).toBe('magic');
  });

  it('reads a filter APT left off as not unique, and a unique has none', () => {
    const { filters } = preset(items.RARE_RING);
    filters.rarity = { value: 'magic', disabled: true };
    expect(rarityChoice(filters)).toBe('nonunique');
    expect(rarityChoice(preset(items.UNIQUE_TABULA).filters)).toBeNull();
  });
});

describe('ownLine', () => {
  const filters = (text: string) => preset(text).stats as StatFilter[];
  const line = (text: string, ref: string) => ownLine(filters(text).find((s) => s.statRef === ref)!, text);

  it('shows both numbers of a mod as the item has them', () => {
    expect(line(items.RARE_BOW, 'Adds # to # Cold Damage')).toBe('Adds 20 to 38 Cold Damage');
    expect(line(items.RARE_BOW, 'Adds # to # Lightning Damage')).toBe('Adds 5 to 70 Lightning Damage');
  });

  it('leaves other mods, and a line with other numbers, to the filter text', () => {
    expect(line(items.RARE_BOW, '#% increased Attack Speed')).toBeNull();
    const cold = filters(items.RARE_BOW).find((s) => s.statRef === 'Adds # to # Cold Damage')!;
    expect(ownLine(cold, 'Adds 200 to 380 Cold Damage')).toBeNull();
  });
});
