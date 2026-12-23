// What a search asks for so that it finds comparable items only: twice corrupted ones apart, no cannons
// among crossbows, waystones by their number of mods, Mageblood's duplicates, sockets with bound runes.
// EE2 1.0.104 and later, checked on the request the search sends. No live requests.

import { beforeAll, describe, expect, it } from 'vitest';
import { ITEM_BY_REF } from '@/assets/data';
import { parseClipboard, type ParsedItem } from '@/parser';
import { buildEditorItems } from '@/parser/augment-builder';
import { useAugment } from '@/web/price-check/item-editor/augment';
import { getCurrencyDetailsId } from '@/web/price-check/trends/getDetailsId';
import type { FilterPreset } from '../src/lib/ee2/web/price-check/filters/interfaces';
import { createTradeRequest } from '../src/lib/ee2/web/price-check/trade/pathofexile-trade';
import { currencyName } from '../src/app/core/currency-rates';
import { corruptedState, requestFilters, setCorrupted, setExactBase, unrevealedRow } from '../src/app/price-check/filter-view';
import { canReplace } from '../src/app/price-check/item-editor';
import { activePreset, createItemPresets } from '../src/app/price-check/price-check';
import { loadGameDataFromDisk, loadI18nFromDisk } from './game-data';
import * as items from './items';

beforeAll(async () => {
  await loadGameDataFromDisk();
  await loadI18nFromDisk();
});

const parse = (text: string): ParsedItem => parseClipboard(text)._unsafeUnwrap();
const presetsOf = (item: ParsedItem) => createItemPresets(item, 'Standard').presets;
const query = (item: ParsedItem, preset: FilterPreset) => createTradeRequest(requestFilters(preset.filters), preset.stats, item).query;
const misc = (item: ParsedItem, preset: FilterPreset) => query(item, preset).filters.misc_filters?.filters;

describe('twice corrupted', () => {
  const twice = items.RARE_CROSSBOW.replace('\nCorrupted\n', '\nTwice Corrupted\n');

  it('is read apart from corrupted', () => {
    expect(parse(items.RARE_CROSSBOW).isCorrupted).toEqual({});
    expect(parse(twice).isCorrupted).toEqual({ twice: true });
    expect(parse(items.RARE_RING).isCorrupted).toBeUndefined();
  });

  it('is left out of a search for a corrupted item, and not asked of the others', () => {
    const once = parse(items.RARE_CROSSBOW);
    const preset = activePreset(createItemPresets(once, 'Standard'));
    expect(corruptedState(preset.filters)).toBe('only');
    expect(misc(once, preset)).toMatchObject({ corrupted: { option: 'true' }, twice_corrupted: { option: 'false' } });
    for (const state of ['any', 'not'] as const) {
      setCorrupted(preset.filters, state);
      expect(misc(once, preset)).not.toHaveProperty('twice_corrupted');
    }
    const item = parse(twice);
    const own = misc(item, activePreset(createItemPresets(item, 'Standard')));
    expect(own).toMatchObject({ corrupted: { option: 'true' } });
    expect(own).not.toHaveProperty('twice_corrupted');
  });
});

describe('crossbows and the Trarthan Cannon', () => {
  const notCannon = { type: 'not', disabled: false, filters: [{ id: 'implicit.stat_3663551379' }] };

  it('leaves cannons out of every search for any crossbow, not of one for a base', () => {
    const item = parse(items.RARE_CROSSBOW);
    for (const preset of presetsOf(item)) {
      setExactBase(preset.filters, false);
      expect(query(item, preset).stats, preset.id).toContainEqual(notCannon);
      setExactBase(preset.filters, true);
      expect(query(item, preset).stats, preset.id).not.toContainEqual(notCannon);
    }
    const bow = parse(items.RARE_BOW);
    for (const preset of presetsOf(bow)) expect(query(bow, preset).stats.some((group) => group.type === 'not')).toBe(false);
  });

  it('searches a cannon by its own base', () => {
    const item = parse(items.RARE_CROSSBOW.replace('Gemini Crossbow', 'Trarthan Cannon'));
    for (const preset of presetsOf(item)) {
      const sent = query(item, preset);
      expect(sent.type).toBe('Trarthan Cannon');
      expect(sent.filters.type_filters?.filters.category).toBeUndefined();
      expect(sent.stats.some((group) => group.type === 'not')).toBe(false);
    }
  });
});

describe('waystones by their number of mods', () => {
  const count = { id: 'pseudo.pseudo_number_of_affix_mods', value: { min: 8 } };

  it('asks for 8 mods when the waystone has them', () => {
    const item = parse(items.WAYSTONE_8_MODS);
    const preset = activePreset(createItemPresets(item, 'Standard'));
    expect(preset.stats.find((stat) => stat.statRef === '# Modifiers')!.hidden).toBeUndefined();
    expect(query(item, preset).stats[0].filters.filter((filter) => !filter.disabled)).toEqual([expect.objectContaining(count)]);
  });

  it('shows no count for one with fewer', () => {
    const item = parse(items.WAYSTONE_CORRUPTED);
    expect(activePreset(createItemPresets(item, 'Standard')).stats.some((stat) => stat.statRef === '# Modifiers')).toBe(false);
  });
});

describe('unrevealed mods', () => {
  const sent = (item: ParsedItem, preset: FilterPreset) =>
    query(item, preset).stats[0].filters.find((filter) => filter.id === 'pseudo.pseudo_number_of_unrevealed_mods');

  it('asks for as many as chosen, or for any number of them', () => {
    const item = parse(items.RARE_RING.replace('{ Suffix Modifier', '{ Suffix Modifier }\nDesecrated Suffix\n{ Suffix Modifier'));
    const preset = activePreset(createItemPresets(item, 'Standard'));
    const row = unrevealedRow(item, preset.filters)!;
    expect(row.filter.value).toBe(1);
    row.filter.disabled = false;
    row.filter.value = 3;
    expect(sent(item, preset)?.value).toEqual({ min: 3 });
    expect(unrevealedRow(item, preset.filters)!.text).toBe(row.text); // the line says what the item has
    row.filter.value = 0;
    expect(sent(item, preset)).toBeUndefined();
    expect(misc(item, preset)?.veiled).toEqual({ option: 'true' });
  });
});

describe('Mageblood', () => {
  /** With `known` legacies on, and as many duplicates asked for. */
  function countGroup(known: number, duplicates: number) {
    const item = parse(items.UNIQUE_MAGEBLOOD);
    const preset = activePreset(createItemPresets(item, 'Standard'));
    const legacies = preset.stats.filter((stat) => stat.statRef.startsWith('Legacy of'));
    expect(legacies).toHaveLength(4);
    const dup = preset.stats.find((stat) => stat.tradeId[0] === 'item.duplicates')!;
    dup.disabled = false;
    dup.roll!.min = duplicates;
    const stats = preset.stats.filter((stat) => !legacies.slice(known).includes(stat));
    return createTradeRequest(requestFilters(preset.filters), stats, item).query.stats.find((group) => group.type === 'count');
  }

  it('asks for two different legacies when one is known and two are duplicates', () => {
    const group = countGroup(1, 2)!;
    expect(group.value).toEqual({ min: 2, max: 2 });
    expect(group.filters.length).toBeGreaterThan(4);
    for (const filter of group.filters) expect(filter.value).toEqual({ min: 1, max: 3 });
  });

  it('asks for one doubled legacy when one is a duplicate', () => {
    const group = countGroup(1, 1)!;
    expect(group.value).toEqual({ min: 1 });
    for (const filter of group.filters) expect(filter.value).toEqual({ min: 2 });
  });
});

describe('sockets with bound runes', () => {
  const socketed = (rune: string) => {
    const item = parse(items.RARE_CROSSBOW);
    const augment = buildEditorItems(ITEM_BY_REF('ITEM', rune)!, item.category!)[0];
    useAugment(item, augment, 0);
    return item;
  };

  it('knows which runes are bound and does not offer to replace them', () => {
    expect(canReplace(socketed("Astrid's Creativity"), 0)).toBe(false);
    expect(canReplace(socketed('Greater Iron Rune'), 0)).toBe(true);
  });

  it('counts only the sockets a buyer can use', () => {
    const exact = (item: ParsedItem) => presetsOf(item).find((preset) => preset.id === 'card.exact')!;
    const plain = parse(items.RARE_CROSSBOW);
    expect(exact(plain).filters.augmentSockets).toMatchObject({ value: 2, disabled: false });
    const bound = parse(items.RARE_CROSSBOW);
    bound.augmentSockets!.available = 1;
    expect(query(bound, exact(bound)).filters.equipment_filters?.filters.rune_sockets).toEqual({ min: 1 });
    bound.augmentSockets!.available = 0;
    expect(exact(bound).filters.augmentSockets).toBeUndefined();
  });

  it('reads a bound rune from the copied item', () => {
    const item = parse(items.RARE_CROSSBOW.replace('Gain 30 Mana per enemy killed (rune)', 'Can have 1 additional Crafted Modifier (rune)'));
    expect(item.augmentSockets).toMatchObject({ current: 2, available: 1 });
  });
});

describe('listings priced in greater and perfect orbs', () => {
  it.each([
    ['G. exalted', 'Greater Exalted Orb'],
    ['P. chaos', 'Perfect Chaos Orb'],
    ['exalted', 'Exalted Orb'],
  ])('knows %s as %s', (id, name) => {
    expect(getCurrencyDetailsId(id)).toMatchObject({ ns: 'ITEM', name });
    expect(currencyName(id)).toBe(name);
  });
});
