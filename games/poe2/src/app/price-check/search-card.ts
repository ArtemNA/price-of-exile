// The search card (stage 20): one set of filters, the same for every piece of equipment, instead
// of EE2's presets that change with the item level, the quality or the number of mods. EE2's
// filters stay the engine of the request; this file decides which of them a profile turns on.
//
// Every mod of the item is a row with a filter of its own, local weapon and armour mods too (EE2
// drops those into the DPS or defence they feed); a unique keeps its DPS and defences. Three
// profiles, as tabs: Quick (our ranked pick), Exact (every mod at its own value) and Base (this
// base, its item level, any mods). The rarity is the item's own and can be changed.

import { ItemCategory, ItemRarity, type ParsedItem } from '@/parser';
import { ACCESSORY, ARMOUR, WEAPON } from '@/parser/meta';
import type { ParsedStat } from '@/parser/stat-translations';
import { createFilters } from '../../lib/ee2/web/price-check/filters/create-item-filters';
import { initUiModFilters } from '../../lib/ee2/web/price-check/filters/create-stat-filters';
import { PRESET_UNIQUES } from '../../lib/ee2/web/price-check/filters/create-unique-filters';
import { isValuedTablet, picksTabletMod, tabletModOf } from '../tablets/tablet-mods';
import { pickRankedFilters, ranksMods } from '../../lib/ee2/web/price-check/filters/rank-mods';
import { FilterTag, type FilterPreset, type ItemFilters, type StatFilter } from '../../lib/ee2/web/price-check/filters/interfaces';

export type CardProfile = 'quick' | 'exact' | 'base';

export const CARD_PRESET_IDS: Readonly<Record<CardProfile, string>> = {
  quick: 'card.quick',
  exact: 'card.exact',
  base: 'card.base',
};

/** Tab labels (English, translated by `tr`). */
export const CARD_PRESET_LABELS: Readonly<Record<string, string>> = {
  'card.quick': 'Quick',
  'card.exact': 'Exact',
  'card.base': 'Base',
};

export function cardProfile(presetId: string): CardProfile | null {
  const entry = Object.entries(CARD_PRESET_IDS).find(([, id]) => id === presetId);
  return entry ? (entry[0] as CardProfile) : null;
}

const CARD_CATEGORIES = new Set<ItemCategory>([
  ...WEAPON,
  ...ARMOUR,
  ...ACCESSORY,
  ItemCategory.Quiver,
  ItemCategory.Jewel,
  ItemCategory.Flask,
  ItemCategory.Charm,
]);

const CARD_RARITIES = new Set<ItemRarity | undefined>([ItemRarity.Normal, ItemRarity.Magic, ItemRarity.Rare, ItemRarity.Unique]);

/** Equipment and tablets with priced mods get the card; maps, currency, gems, unidentified and veiled items keep EE2's presets. */
export function usesSearchCard(item: ParsedItem): boolean {
  if (isValuedTablet(item)) return true;
  return (
    item.category != null &&
    CARD_CATEGORIES.has(item.category) &&
    item.category !== ItemCategory.FishingRod &&
    CARD_RARITIES.has(item.rarity) &&
    !item.isUnidentified &&
    !item.isVeiled &&
    !PRESET_UNIQUES.has(item.info.refName) &&
    item.info.refName !== 'Split Personality'
  );
}

/** Filters that are the item's own mods, one per stat line (not properties, not pseudo totals). */
const MOD_TAGS = new Set<FilterTag>([
  FilterTag.Explicit,
  FilterTag.Implicit,
  FilterTag.Fractured,
  FilterTag.Desecrated,
  FilterTag.Crafted,
  FilterTag.Enchant,
  FilterTag.Augment,
  FilterTag.Mutated,
  FilterTag.Corrupted,
  FilterTag.Skill,
]);

export function isModRow(filter: StatFilter): boolean {
  return MOD_TAGS.has(filter.tag);
}

/** Explicit-like mods a Quick search may turn on when there is no ranking for the item. */
const QUICK_FALLBACK_TAGS = new Set<FilterTag>([FilterTag.Explicit, FilterTag.Fractured, FilterTag.Desecrated]);

/** A filter whose roll can differ between items (a fixed text like "Slam Skills … Aftershock" cannot). */
function variable(filter: StatFilter): boolean {
  return !filter.hidden && (filter.roll == null || filter.roll.bounds == null || filter.roll.bounds.min !== filter.roll.bounds.max);
}

export interface CardOptions {
  league: string;
  currency: string | undefined;
  listingType: Parameters<typeof createFilters>[1]['listingType'];
  collapseListings: 'app' | 'api';
  activateStockFilter: boolean;
  searchStatRange: number;
  useEn: boolean;
}

export interface CardPresets {
  active: string;
  presets: FilterPreset[];
}

/** The card's tabs: Quick, Exact and Base (a unique has no Base: its name is its base). */
export function createCardPresets(item: ParsedItem, opts: CardOptions): CardPresets {
  const unique = item.rarity === ItemRarity.Unique;
  const profiles: CardProfile[] = unique ? ['quick', 'exact'] : ['quick', 'exact', 'base'];
  const presets = profiles.map((profile) => cardPreset(item, profile, opts));
  // Which search an item opens on, after PoE Overlay II's routing (ideas, not its code): a base that can
  // still be crafted on and is worth it as a base (a normal item, a fractured one, quality over 20, more
  // rune sockets than its base has) opens as a crafting base; a corrupted one, which cannot change any
  // more, with every mod; a unique with every mod; the rest with the card's pick. A tablet too, corrupted or not:
  // its price hangs on a mod or two.
  const sockets = item.augmentSockets;
  const craftingBase =
    !item.isCorrupted &&
    (item.rarity === ItemRarity.Normal || item.isFractured || (item.quality ?? 0) > 20 || (sockets != null && sockets.current > sockets.normal));
  const active = isValuedTablet(item) ? 'quick' : unique || item.isCorrupted ? 'exact' : craftingBase ? 'base' : 'quick';
  return { active: CARD_PRESET_IDS[active], presets };
}

function cardPreset(item: ParsedItem, profile: CardProfile, opts: CardOptions): FilterPreset {
  const filters = createFilters(item, { ...opts, exact: false });
  const stats = initUiModFilters(item, {
    searchStatRange: opts.searchStatRange,
    defaultAllSelected: false,
    keepSourceMods: true,
  }).filter((filter) => filter.tradeId[0] !== 'item.rarity_magic'); // the rarity choice replaces EE2's hidden row
  hideTotalsOfOneMod(stats);
  setOwnRarity(item, filters);
  if (item.isCorrupted && filters.corrupted) filters.corrupted.exact = true;
  // A flask is priced against its own base, as EE2's exact preset did (a life flask is no mana flask).
  if (item.category === ItemCategory.Flask && filters.searchRelaxed) filters.searchRelaxed.disabled = true;
  // A Ritual Tablet is no Abyss Tablet; its item level does not matter.
  if (isValuedTablet(item) && filters.searchRelaxed) filters.searchRelaxed.disabled = true;
  applyProfile(item, profile, filters, stats);
  if (isValuedTablet(item)) usesOfTablet(filters, stats);
  return { id: CARD_PRESET_IDS[profile], filters, stats };
}

/** Hidden reason of a pseudo total that only repeats one mod (no text: the row it repeats is next to it). */
export const HIDE_TOTAL_OF_ONE_MOD = 'card.hide_total_of_one_mod';

/**
 * A pseudo total that sums up a single stat line ("+# total to Strength" from "+12 to Strength") only
 * repeats that mod's row now that the card keeps it: hidden, like EE2's other duplicates.
 */
/** "+# total to Strength" and "# to Strength" read the same; "#% total Elemental Resistance" and "#% to Cold Resistance" do not. */
const sameText = (ref: string) => ref.replace(/^\+/, '').replace(/\btotal /, '').trim();

function hideTotalsOfOneMod(stats: StatFilter[]): void {
  const modLines = new Set<ParsedStat>(stats.filter(isModRow).flatMap((filter) => filter.sources.map((source) => source.stat)));
  for (const filter of stats) {
    if (filter.tag !== FilterTag.Pseudo || filter.hidden || filter.sources.length !== 1) continue;
    const line = filter.sources[0].stat;
    if (!modLines.has(line) || sameText(filter.statRef) !== sameText(line.stat.ref)) continue;
    filter.hidden = HIDE_TOTAL_OF_ONE_MOD;
    filter.disabled = true;
  }
}

// Rarity

export type RarityValue = 'nonunique' | 'normal' | 'magic' | 'rare';

/** The rarity choices of the card, in the order the list shows them. */
export const RARITY_VALUES: readonly RarityValue[] = ['nonunique', 'normal', 'magic', 'rare'];

const OWN_RARITY: Partial<Record<ItemRarity, RarityValue>> = {
  [ItemRarity.Normal]: 'normal',
  [ItemRarity.Magic]: 'magic',
  [ItemRarity.Rare]: 'rare',
};

/** A non-unique item searches its own rarity (EE2 searched any non-unique one). */
function setOwnRarity(item: ParsedItem, filters: ItemFilters): void {
  const own = item.rarity ? OWN_RARITY[item.rarity] : undefined;
  if (own && filters.rarity) filters.rarity.value = own;
}

// Profiles

function applyProfile(item: ParsedItem, profile: CardProfile, filters: ItemFilters, stats: StatFilter[]): void {
  if (profile === 'quick') {
    // Rune sockets are cheap to add: Quick, the broad search, does not ask for more of them.
    if (filters.augmentSockets) filters.augmentSockets.disabled = true;
    return quick(item, stats);
  }
  if (profile === 'exact') return exact(item, stats);
  return base(item, filters, stats);
}

/**
 * Quick: magic and rare items get the ranked pick (`rank-mods.ts`, again now that the card hid the
 * totals of one mod). Anything it does not rank (a unique, a normal item, a charm or a flask)
 * turns on its variable mods at the usual range and leaves the properties off.
 */
function quick(item: ParsedItem, stats: StatFilter[]): void {
  if (ranksMods(item)) return pickRankedFilters(item, stats);
  if (isValuedTablet(item)) {
    for (const filter of stats) {
      const mod = tabletModOf(item, filter);
      filter.disabled = !(mod && picksTabletMod(mod));
    }
    return;
  }
  const unique = item.rarity === ItemRarity.Unique;
  for (const filter of stats) {
    // A unique's base implicit and runes hardly move its price: only its own mods.
    const on = unique ? isModRow(filter) && filter.tag !== FilterTag.Augment && filter.tag !== FilterTag.Implicit : QUICK_FALLBACK_TAGS.has(filter.tag);
    filter.disabled = !(on && variable(filter));
  }
}

/** A tablet is worth less with fewer uses left: every search asks for at least as many. */
function usesOfTablet(filters: ItemFilters, stats: StatFilter[]): void {
  if (filters.itemLevel) filters.itemLevel.disabled = true;
  const uses = stats.find((filter) => filter.statRef === '# uses remaining');
  if (!uses?.roll) return;
  uses.hidden = undefined;
  uses.disabled = false;
  uses.roll.min = uses.roll.value;
  uses.roll.max = undefined;
}

/**
 * Exact: every variable mod at least at its own value; properties and pseudo totals off, and the
 * runes too: a buyer swaps them, and searching them would leave almost nothing (and a unique's base implicit).
 */
function exact(item: ParsedItem, stats: StatFilter[]): void {
  // A unique's base implicit hardly moves its price, as in Quick.
  const unique = item.rarity === ItemRarity.Unique;
  const tablet = isValuedTablet(item);
  for (const filter of stats) {
    // A tablet's mods without a range ("1 additional random Modifier") are the dear ones, and its implicit is its base.
    const on = tablet
      ? isModRow(filter) && filter.tag !== FilterTag.Implicit && !filter.hidden
      : isModRow(filter) && filter.tag !== FilterTag.Augment && !(unique && filter.tag === FilterTag.Implicit) && variable(filter);
    filter.disabled = !on;
    if (on && filter.roll && !filter.roll.tradeInvert && !filter.roll.isNegated) {
      filter.roll.min = filter.roll.value;
      filter.roll.max = undefined;
    }
  }
}

/** Base: this base and its item level, any mods (a fractured one stays on); a normal item searches normal ones, others any rarity but unique. */
function base(item: ParsedItem, filters: ItemFilters, stats: StatFilter[]): void {
  if (filters.searchRelaxed) filters.searchRelaxed.disabled = true;
  // Rune sockets are added to a base: not part of what it is worth, as in Quick.
  if (filters.augmentSockets) filters.augmentSockets.disabled = true;
  // Item level, as EE2's Base item: not for flasks and charms, whose mods do not depend on it.
  if (filters.itemLevel) filters.itemLevel.disabled = item.category === ItemCategory.Flask || item.category === ItemCategory.Charm;
  if (filters.rarity && item.rarity !== ItemRarity.Normal) filters.rarity.value = 'nonunique';
  // A plain base is no fractured one (EE2's Base item: `fractured: false`).
  if (!item.isFractured) filters.fractured = { value: false };
  // Every fractured mod, EE2's crafting copy included and a fixed one too ("Warcries Empower an additional Attack"):
  // on a crafting base it is the mod being there that counts.
  for (const filter of stats) filter.disabled = filter.tag !== FilterTag.Fractured;
}

/** Whether two tabs would send the same stat filters (on, with the same bounds): Exact's fallback to Quick is then pointless. */
export function sameSearch(a: FilterPreset, b: FilterPreset): boolean {
  const key = (preset: FilterPreset) =>
    preset.stats
      .filter((filter) => !filter.disabled)
      .map((filter) => JSON.stringify([filter.tradeId, filter.roll?.min, filter.roll?.max, filter.option?.value]))
      .sort()
      .join('|');
  return key(a) === key(b);
}

// Rows

/**
 * The property (Physical DPS, Energy Shield…) that also sums up this mod, if any: the mod row says
 * so, and Quick may search the property in its place. Total DPS is a last resort.
 */
export function heldBy(filter: StatFilter, stats: readonly StatFilter[]): StatFilter | null {
  if (!isModRow(filter)) return null;
  // By the stat line, not the modifier: the runes of an item are one modifier, and a hybrid
  // affix's accuracy is not in its physical DPS.
  const lines = new Set<ParsedStat>(filter.sources.map((source) => source.stat));
  const holders = stats.filter(
    (other) => other.tag === FilterTag.Property && !other.hidden && other.sources.some((source) => lines.has(source.stat)),
  );
  return holders.find((holder) => holder.tradeId[0] !== 'item.total_dps') ?? holders[0] ?? null;
}
