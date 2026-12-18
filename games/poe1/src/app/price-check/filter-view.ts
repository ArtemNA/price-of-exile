// What the price check shows and switches on APT's filter objects (FINDINGS F-54): the base, corrupted and
// rarity choices, the groups of a mercenary warrant, mod texts. The filter objects stay APT's; only the view
// is ours.

import { t, tr } from '../core/i18n';
import { ItemCategory, type ParsedItem } from '@/parser';
import {
  type FilterGroup,
  INTERNAL_TRADE_IDS,
  type ItemFilters,
  type StatFilter,
} from '../../lib/apt/web/price-check/filters/interfaces';

export type CorruptedState = 'any' | 'not' | 'only';

/**
 * APT's corrupted filter has three meanings: `value: false` = not corrupted, `value: true` with
 * `exact` = corrupted only, `value: true` without = any (no filter sent).
 */
export function corruptedState(filters: ItemFilters): CorruptedState | null {
  const corrupted = filters.corrupted;
  if (!corrupted) return null;
  if (!corrupted.value) return 'not';
  return corrupted.exact ? 'only' : 'any';
}

/** The item is Twice Corrupted (3.30): "Corrupted" then also takes twice corrupted ones (APT `FilterName.vue`). */
export function isTwiceCorrupted(filters: ItemFilters): boolean {
  return Boolean(filters.corrupted?.value && filters.corrupted.twice);
}

export function setCorrupted(filters: ItemFilters, state: CorruptedState): void {
  if (!filters.corrupted) return;
  filters.corrupted.value = state !== 'not';
  filters.corrupted.exact = state === 'only';
}

/** The header's base switch: the whole category or this exact base (APT `FilterName.vue`). */
export function baseSwitch(filters: ItemFilters): { category: string; base: string; exact: boolean } | null {
  const relaxed = filters.searchRelaxed;
  if (!relaxed) return null;
  const base = filters.searchExact.baseType ?? filters.searchExact.name ?? tr('This base');
  // The category is game data and stays as the trade site names it.
  return { category: relaxed.category ?? '', base, exact: relaxed.disabled };
}

export function setExactBase(filters: ItemFilters, exact: boolean): void {
  if (filters.searchRelaxed) filters.searchRelaxed.disabled = exact;
}

// Mercenary warrants (APT FilterGroup.vue, FilterModifier.vue "miniFilter", FilterModifierLinks.vue,
// FilterModifierTiers.vue, FilterModifierOptions.vue): a group per skill of the mercenary with its
// supports, and a "None of" group of skills it must not have.

/** The text of a filter: APT's own ids ("6-Link with # Support Gems of Tier 3", "None of") come from i18n. */
export function filterText(filter: StatFilter): string {
  return INTERNAL_TRADE_IDS.includes(filter.tradeId[0]) ? t(filter.tradeId[0], '#', '#') : filter.text;
}

/** Filters shown on one compact line (supports of a mercenary skill, its 6-Link, gems, …). */
export function isMiniFilter(filter: StatFilter, item: ParsedItem): boolean {
  if (filter.hidden) return false;
  const name = item.info.refName;
  return (
    filter.tag === 'mercenary-support' ||
    (filter.tag === 'property' && name === 'Mercenary Warrant') ||
    name === 'Mirrored Tablet' ||
    name === 'Filled Coffin' ||
    name === 'Viscera' ||
    item.category === ItemCategory.Gem
  );
}

/** Choices of a filter with an option: a support Required / N-1 (optional), an empty affix kind. */
export function rollOptions(filter: StatFilter): Array<{ key: string; value: number }> | null {
  if (filter.tag === 'mercenary-support' && filter.option) {
    return [
      { key: 'filters.option_merc_required', value: 1 },
      { key: 'filters.option_merc_optional', value: 0 },
    ];
  }
  if (filter.tradeId[0] === 'item.has_empty_modifier') {
    return [
      { key: 'filters.option_empty_affix', value: 0 },
      { key: 'filters.option_empty_prefix', value: 1 },
      { key: 'filters.option_empty_suffix', value: 2 },
    ];
  }
  return null;
}

/** APT's option click: the chosen one again turns the filter on / off, another one picks it and turns it on. */
export function pickRollOption(filter: StatFilter, value: number): void {
  if (!filter.option) return;
  if (filter.option.value === value) {
    filter.disabled = !filter.disabled;
  } else {
    filter.option.value = value;
    filter.disabled = false;
  }
}

export type MercTierKind = 'tier-1' | 'tier-2' | 'not-tier-1' | 'merc-gilded';

/** The tier mark of a mercenary support: 3 is the best (gold), 4 gilded, 2 / 1 by whether it is the top one. */
export function mercTier(filter: StatFilter): { kind: MercTierKind; tier: number } | null {
  const tier = filter.mercenary?.tier;
  if (!tier) return null;
  const kind: MercTierKind = tier === 4 ? 'merc-gilded' : tier === 3 ? 'tier-1' : filter.mercenary!.maxTier ? 'tier-2' : 'not-tier-1';
  return { kind, tier };
}

export interface MercLink {
  skill: boolean;
  /** The skill with 5 supports: a 6-link. */
  sixlink?: boolean;
  tier3?: boolean;
  gilded?: boolean;
  /** Searched for: the skill (and 6-link) or the support is on. */
  checked: boolean;
}

/** The skill and its supports as linked sockets, as APT draws them on the group's line. */
export function mercLinks(group: FilterGroup): MercLink[] {
  const supports = group.stats.filter((stat) => stat.mercenary);
  const metaOn = !group.meta.disabled;
  const sixlinkOn = group.stats.some(
    (stat) => !stat.disabled && ((stat.not && supports.length === 5) || stat.tradeId[0] === 'item.mercenary_6link'),
  );
  return [
    { skill: true, sixlink: supports.length === 5, checked: metaOn && sixlinkOn },
    ...supports.map((gem) => ({
      skill: false,
      tier3: gem.mercenary!.tier === 3,
      gilded: gem.mercenary!.tier === 4,
      checked: metaOn && !gem.disabled,
    })),
  ];
}

// Rarity

/** The card's rarity choice: any rarity, any but unique, or one rarity. */
export type RarityChoice = 'any' | 'nonunique' | 'normal' | 'magic' | 'rare';

export const RARITY_CHOICES: ReadonlyArray<{ value: RarityChoice; label: string }> = [
  { value: 'any', label: 'Any' },
  { value: 'nonunique', label: 'Not unique' },
  { value: 'normal', label: 'Normal' },
  { value: 'magic', label: 'Magic' },
  { value: 'rare', label: 'Rare' },
];

/** APT's rarity filter turned off still asks for a non-unique item. */
export function rarityChoice(filters: ItemFilters): RarityChoice | null {
  if (!filters.rarity) return null;
  return filters.rarity.disabled ? 'nonunique' : (filters.rarity.value as RarityChoice);
}

export function setRarityChoice(filters: ItemFilters, choice: RarityChoice): void {
  if (filters.rarity) filters.rarity = { value: choice, disabled: false };
}

/** The filters a search sends: APT's, without a rarity when the user wants any. */
export function requestFilters(filters: ItemFilters): ItemFilters {
  return rarityChoice(filters) === 'any' ? { ...filters, rarity: undefined } : filters;
}

// Mod texts

/**
 * A mod with two numbers ("Adds # to # Physical Damage") as the item has it ("Adds 36 to 79 Physical Damage"):
 * its filter holds one roll, their average. The line of the item text must read the same and its numbers must
 * average to one of the filter's mods. Null for other filters, for mods that add up, or when no line fits.
 */
export function ownLine(filter: StatFilter, rawText: string): string | null {
  if (filter.sources.length !== 1 || filter.tag === 'pseudo' || filter.tag === 'property') return null;
  const { translation, roll } = filter.sources[0].stat;
  if ((translation.string.match(/#/g) ?? []).length < 2 || !roll) return null;
  const number = '([+-]?\\d+(?:\\.\\d+)?)(?:\\([^)]*\\))?';
  const pattern = translation.string.split('#').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(number);
  for (const match of rawText.replace(/\r/g, '').matchAll(new RegExp(`^${pattern}(?: \\([a-z]+\\))?\\s*$`, 'gm'))) {
    const numbers = match.slice(1).map(Number);
    if (Math.abs(numbers.reduce((a, b) => a + b, 0) / numbers.length - roll.value) > 1) continue;
    let i = 0;
    return translation.string.replace(/#/g, () => String(numbers[i++]));
  }
  return null;
}
