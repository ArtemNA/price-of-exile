// The search card: one set of filters for every piece of equipment. APT's filters stay the engine of the
// request and "Quick" (shown as Auto) turns on what APT's "Pseudo" preset does; the card adds
//  - every mod of the item as a filter of its own, turned off, also the ones APT drops into a DPS,
//    a defence or a pseudo total;
//  - "Exact": every mod that can differ between items, at least at the item's own value;
//  - "Base": this base to craft on, with its fractured mods.

import { ItemCategory, ItemRarity, type ParsedItem } from '@/parser';
import { ARMOUR, HEIST_EQUIPMENT, JEWELLERY, WEAPON } from '@/parser/meta';
import { ModifierType } from '@/parser/modifiers';
import type { CreateOptions } from '../../lib/apt/web/price-check/filters/create-item-filters';
import { createFilters } from '../../lib/apt/web/price-check/filters/create-item-filters';
import { calculatedStatToFilter, createExactStatFilters, initUiModFilters } from '../../lib/apt/web/price-check/filters/create-stat-filters';
import { FilterTag, type FilterOrGroup, type FilterPreset, type ItemFilters, type StatFilter } from '../../lib/apt/web/price-check/filters/interfaces';
import { QUALITY_STATS } from '@/parser/calc-q20';

export type CardProfile = 'quick' | 'exact' | 'base';

export const CARD_PRESET_IDS: Readonly<Record<CardProfile, string>> = {
  quick: 'card.quick',
  exact: 'card.exact',
  base: 'card.base',
};

export function cardProfile(presetId: string): CardProfile | null {
  const entry = Object.entries(CARD_PRESET_IDS).find(([, id]) => id === presetId);
  return entry ? (entry[0] as CardProfile) : null;
}

const CARD_CATEGORIES = new Set<ItemCategory>([
  ...WEAPON,
  ...ARMOUR,
  ...JEWELLERY,
  ItemCategory.Quiver,
  ItemCategory.Jewel,
  ItemCategory.AbyssJewel,
  ItemCategory.ClusterJewel,
  ItemCategory.Trinket,
  ItemCategory.Graft,
  ...HEIST_EQUIPMENT,
]);

/** Uniques of these open on APT's "Pseudo" too; magic and rare ones have presets of their own. */
const UNIQUE_CATEGORIES = new Set<ItemCategory>([...CARD_CATEGORIES, ItemCategory.Flask, ItemCategory.Tincture, ItemCategory.SanctumRelic, ItemCategory.Idol]);

/**
 * Equipment APT opens on "Pseudo", and plain white bases. Veiled and unidentified items, flasks, maps, gems
 * and the like keep APT's presets (drawn in the same card); so does Split Personality, priced by its two variants.
 */
export function usesSearchCard(item: ParsedItem): boolean {
  if (item.category == null || item.isUnidentified || item.isVeiled || item.info.refName === 'Split Personality') return false;
  if (item.rarity === ItemRarity.Unique) return UNIQUE_CATEGORIES.has(item.category);
  return (
    CARD_CATEGORIES.has(item.category) &&
    !!item.info.craftable &&
    (item.rarity === ItemRarity.Normal || item.rarity === ItemRarity.Magic || item.rarity === ItemRarity.Rare)
  );
}

// Kinds of filters

/** Filters that stand for something else than one of the item's mod lines. */
const NOT_A_MOD = new Set<FilterTag>([FilterTag.Property, FilterTag.Pseudo, FilterTag.FilterGroup]);

export function isModRow(filter: StatFilter): boolean {
  return !NOT_A_MOD.has(filter.tag);
}

/** A filter whose roll can differ between items; a fixed text of a unique is hidden by APT. */
function variable(filter: StatFilter): boolean {
  return !filter.hidden && (filter.roll?.bounds == null || filter.roll.bounds.min !== filter.roll.bounds.max);
}

const statsOf = (stats: FilterOrGroup[]): StatFilter[] => stats.filter((entry): entry is StatFilter => !entry.group);

// Presets

export type CardOptions = Omit<CreateOptions, 'exact'> & { searchStatRange: number };

export interface CardPresets {
  active: string;
  presets: FilterPreset[];
}

/**
 * The card's searches and the one the item opens on, first match wins:
 *  1. a unique or a corrupted item, which cannot change any more: every mod;
 *  2. a base worth crafting on (normal, fractured, quality over 20): the crafting base;
 *  3. anything else (influenced and synthesised items too): APT's choice.
 */
export function createCardPresets(item: ParsedItem, opts: CardOptions): CardPresets {
  if (item.rarity === ItemRarity.Normal) {
    return { active: CARD_PRESET_IDS.base, presets: [normalBase(item, opts)] };
  }
  const unique = item.rarity === ItemRarity.Unique;
  const presets = [quick(item, opts), exact(item, opts)];
  if (!unique) presets.push(base(item, opts));
  const craftingBase = item.isFractured || (item.quality ?? 0) > 20;
  const active = unique || item.isCorrupted ? 'exact' : craftingBase && !item.isMirrored ? 'base' : 'quick';
  return { active: CARD_PRESET_IDS[active], presets };
}

function cardFilters(item: ParsedItem, opts: CardOptions, exact = false): ItemFilters {
  const filters = createFilters(item, { ...opts, exact });
  setOwnRarity(item, filters);
  // A corrupted item starts on corrupted ones; APT's filter takes both.
  if (item.isCorrupted && filters.corrupted) filters.corrupted.exact = true;
  return filters;
}

/** An item searches its own rarity; APT searches any non-unique one. */
function setOwnRarity(item: ParsedItem, filters: ItemFilters): void {
  if (!filters.rarity) return;
  if (item.rarity === ItemRarity.Normal) filters.rarity = { value: 'normal', disabled: false };
  else if (item.rarity === ItemRarity.Magic) filters.rarity = { value: 'magic', disabled: false };
  else if (item.rarity === ItemRarity.Rare) filters.rarity = { value: 'rare', disabled: false };
}

function cardStats(item: ParsedItem, opts: CardOptions): FilterOrGroup[] {
  const stats = initUiModFilters(item, { searchStatRange: opts.searchStatRange, keepSourceMods: true });
  foldTotalsOfOneMod(statsOf(stats));
  // The mods in the item's own order: APT's come first, the kept ones after them.
  const place = (entry: FilterOrGroup) => (entry.group || !isModRow(entry) ? -1 : item.newMods.findIndex((mod) => mod === entry.sources[0]?.modifier));
  return stats.map((entry) => ({ entry, at: place(entry) })).sort((a, b) => a.at - b.at).map(({ entry }) => entry);
}

/** APT's "Pseudo" choice, with one change: a DPS total is not searched next to the part it is mostly made of. */
function quick(item: ParsedItem, opts: CardOptions): FilterPreset {
  const stats = cardStats(item, opts);
  const on = (id: string) => statsOf(stats).find((filter) => filter.tradeId[0] === id && !filter.disabled);
  const total = on('item.total_dps');
  if (total && (on('item.physical_dps') || on('item.elemental_dps'))) total.disabled = true;
  return { id: CARD_PRESET_IDS.quick, filters: cardFilters(item, opts), stats };
}

/**
 * Every mod that can differ, at least at the item's own value; properties and totals off, and so is a
 * unique's base implicit. What APT turned on among the mods stays on (a fixed mod a Foulborn unique kept).
 */
function exact(item: ParsedItem, opts: CardOptions): FilterPreset {
  const stats = cardStats(item, opts);
  const unique = item.rarity === ItemRarity.Unique;
  for (const filter of statsOf(stats)) {
    if (!isModRow(filter) || (unique && filter.tag === FilterTag.Implicit)) {
      filter.disabled = true;
      continue;
    }
    // An enchant can be changed on most items: APT decides (anointments, cluster jewels).
    if (filter.tag !== FilterTag.Enchant && variable(filter)) filter.disabled = false;
    if (!filter.disabled) atOwnValue(filter);
  }
  return { id: CARD_PRESET_IDS.exact, filters: cardFilters(item, opts), stats };
}

/** APT's data calls a higher mana cost better: harmless over the whole range, but at the own value it would leave out the better rolls. */
const LOWER_IS_BETTER = /^\+# to Total Mana Cost of Skills/;

/** The bound APT set goes to the item's own value; a mod searched from both sides (no better or worse) keeps them. */
function atOwnValue(filter: StatFilter): void {
  const roll = filter.roll;
  if (!roll) return;
  if (LOWER_IS_BETTER.test(filter.statRef)) {
    roll.min = undefined;
    roll.max = roll.value;
    return;
  }
  if (typeof roll.min === 'number' && typeof roll.max !== 'number') roll.min = roll.value;
  else if (typeof roll.max === 'number' && typeof roll.min !== 'number') roll.max = roll.value;
}

/** Mods that make a base worth buying whatever else is on it. */
const BASE_TAGS = new Set<FilterTag>([FilterTag.Fractured, FilterTag.Synthesised]);
const BASE_PROPERTIES = new Set(['item.base_percentile', 'item.memory_strands']);

/**
 * This base to craft on, as APT's "Base item" (item level, influences, links, base percentile): any rarity
 * but unique, its fractured mods searched as fractured and its synthesised implicits on, every other mod off.
 */
function base(item: ParsedItem, opts: CardOptions): FilterPreset {
  const filters = cardFilters(item, opts, true);
  if (filters.rarity) filters.rarity = { value: 'nonunique', disabled: false };
  const rows = cardStats(item, opts);
  const own = createExactStatFilters(item, item.statsByType, opts) as StatFilter[];
  const searched = own.filter(
    (filter) => BASE_TAGS.has(filter.tag) || BASE_PROPERTIES.has(filter.tradeId[0]) || (item.category === ItemCategory.ClusterJewel && filter.tag === FilterTag.Enchant),
  );
  const same = (a: StatFilter, b: StatFilter) => a.tag === b.tag && a.statRef === b.statRef && a.tradeId[0] === b.tradeId[0];
  const others = statsOf(rows).filter((row) => !searched.some((filter) => same(filter, row)));
  for (const row of others) row.disabled = true;
  return { id: CARD_PRESET_IDS.base, filters, stats: [...searched, ...others, ...rows.filter((entry) => entry.group)] };
}

/** A white base: APT's own "Exact" preset, and the implicit it leaves out (on an influenced base) as a line, off. */
function normalBase(item: ParsedItem, opts: CardOptions): FilterPreset {
  const filters = cardFilters(item, opts, true);
  const stats = createExactStatFilters(item, item.statsByType, opts);
  const left = item.statsByType.filter((calc) => !stats.some((filter) => filter.statRef === calc.stat.ref));
  stats.push(...left.map((calc) => ({ ...calculatedStatToFilter(calc, opts.searchStatRange, item), disabled: true })));
  return { id: CARD_PRESET_IDS.base, filters, stats };
}

// Rows that repeat each other

/** Hidden reason of a total that only repeats one mod (no text: the row it repeats is next to it). */
export const HIDE_TOTAL_OF_ONE_MOD = 'card.hide_total_of_one_mod';

/** "+# total to Strength" and "+# to Strength" read the same; "+#% total Elemental Resistance" and "+#% to Cold Resistance" do not. */
const sameText = (ref: string) => ref.replace(/^\+/, '').replace(/\btotal /, '').trim();

/** A total of a single stat line that reads the same as the line and is not searched: folded away. */
function foldTotalsOfOneMod(stats: StatFilter[]): void {
  for (const filter of stats) {
    if (filter.tag !== FilterTag.Pseudo || filter.hidden || !filter.disabled || filter.sources.length !== 1) continue;
    const line = filter.sources[0].stat;
    const repeats = stats.some((row) => isModRow(row) && row.sources.some((source) => source.stat === line));
    if (repeats && sameText(filter.statRef) === sameText(line.stat.ref)) filter.hidden = HIDE_TOTAL_OF_ONE_MOD;
  }
}

/** Whether two searches would send the same stat filters: the fallback from Exact to Quick is then pointless. */
export function sameSearch(a: FilterPreset, b: FilterPreset): boolean {
  const key = (preset: FilterPreset) =>
    statsOf(preset.stats)
      .filter((filter) => !filter.disabled)
      .map((filter) => JSON.stringify([filter.tradeId, filter.roll?.min, filter.roll?.max, filter.option?.value]))
      .sort()
      .join('|');
  return key(a) === key(b);
}

// The property a mod is part of

const ELEMENTAL_ADDS = ['Adds # to # Fire Damage', 'Adds # to # Cold Damage', 'Adds # to # Lightning Damage'];

/** Local stats behind each property, by trade id; APT keeps no sources for a weapon's DPS. */
const HOLDERS: ReadonlyArray<[id: string, refs: () => string[]]> = [
  ['item.physical_dps', () => [...QUALITY_STATS.PHYSICAL_DAMAGE.flat, ...QUALITY_STATS.PHYSICAL_DAMAGE.incr]],
  ['item.elemental_dps', () => ELEMENTAL_ADDS],
  ['item.aps', () => ['#% increased Attack Speed']],
  ['item.crit', () => ['#% increased Critical Strike Chance']],
  ['item.armour', () => [...QUALITY_STATS.ARMOUR.flat, ...QUALITY_STATS.ARMOUR.incr]],
  ['item.evasion_rating', () => [...QUALITY_STATS.EVASION.flat, ...QUALITY_STATS.EVASION.incr]],
  ['item.energy_shield', () => [...QUALITY_STATS.ENERGY_SHIELD.flat, ...QUALITY_STATS.ENERGY_SHIELD.incr]],
  ['item.ward', () => [...QUALITY_STATS.WARD.flat, ...QUALITY_STATS.WARD.incr]],
  ['item.block', () => ['+#% Chance to Block', '#% increased Chance to Block']],
];

/** The properties of the item that also sum up this mod ("increased Armour and Evasion" is in two). */
export function heldBy(filter: StatFilter, stats: readonly FilterOrGroup[]): StatFilter[] {
  if (!isModRow(filter)) return [];
  const ids = HOLDERS.filter(([, refs]) => refs().includes(filter.statRef)).map(([id]) => id);
  return statsOf(stats as FilterOrGroup[]).filter((other) => other.tag === FilterTag.Property && ids.includes(other.tradeId[0]));
}
