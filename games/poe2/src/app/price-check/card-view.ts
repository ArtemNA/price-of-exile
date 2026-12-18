// The search card drawn as the game's tooltip (stage 21, the owner's "variant 1"): one line per
// filter, the line itself the switch, a short tier code on the left, the property it is part of on
// the right, its min / max in a rail beside the card. Pseudo totals and hidden filters fold into one
// "Show N more" line. This file only decides what each line shows and where it goes; the theme draws it.

import type { ParsedItem } from '@/parser';
import { FilterTag, type StatFilter } from '../../lib/ee2/web/price-check/filters/interfaces';
import { heldBy } from './search-card';

/** Short names of the properties a mod line can be part of (game abbreviations, not translated). */
export const HOLDER_SHORT: Readonly<Record<string, string>> = {
  'item.total_dps': 'DPS',
  'item.physical_dps': 'pDPS',
  'item.elemental_dps': 'eDPS',
  'item.aps': 'APS',
  'item.crit': 'Crit',
  'item.armour': 'AR',
  'item.evasion_rating': 'EV',
  'item.energy_shield': 'ES',
  'item.block': 'Block',
  'item.spirit': 'Spirit',
};

export type TierKind = 'prefix' | 'suffix' | 'implicit' | 'rune' | 'sum' | 'none';

/** The card's groups, as the game's tooltip parts them: the item's properties, its implicits (runes too), its affixes, then the sums. */
export type CardSection = 'property' | 'implicit' | 'explicit' | 'sum';

export interface CardLine {
  filter: StatFilter;
  section: CardSection;
  /** "P1", "S2", "I", "R", "Σ" or "" (a property, a unique's mod without a tier). */
  tier: string;
  tierKind: TierKind;
  /** The property that also sums this mod ("pDPS"), when it is shown. */
  note: string | null;
}

/** What a filter's tier column says. */
export function tierCode(filter: StatFilter): { tier: string; kind: TierKind } {
  if (filter.tag === FilterTag.Pseudo) return { tier: 'Σ', kind: 'sum' };
  if (filter.tag === FilterTag.Property) return { tier: '', kind: 'none' };
  if (filter.tag === FilterTag.Augment || filter.tag === FilterTag.AddedAugment) return { tier: 'R', kind: 'rune' };
  if (filter.tag === FilterTag.Implicit) return { tier: 'I', kind: 'implicit' };
  const info = filter.sources[0]?.modifier.info;
  if (info?.generation === 'prefix') return { tier: `P${info.tier ?? ''}`, kind: 'prefix' };
  if (info?.generation === 'suffix') return { tier: `S${info.tier ?? ''}`, kind: 'suffix' };
  return { tier: '', kind: 'none' };
}

/**
 * Which filters fold into "Show N more": pseudo totals that are off. Decided
 * once per filter, the first time it is drawn, so a line does not jump into the fold when the user
 * turns it off; a folded one the user turns on leaves the fold for good (it must not search unseen).
 */
const foldedOnce = new WeakMap<StatFilter, boolean>();

/** EE2's hidden reason of a fractured / desecrated / crafted mod's copy for a crafting base search. */
export const CRAFTING_COPY = 'filters.hide_for_crafting';

function folded(filter: StatFilter): boolean {
  let fold = foldedOnce.get(filter);
  if (fold && !filter.disabled) {
    fold = false;
    foldedOnce.set(filter, fold);
  }
  if (fold == null) {
    // Only sums fold: every mod of the item stays a line, as in the game's tooltip, even one EE2 hides
    // (a unique's fixed roll, a crafted mod): a card of a unique was left with a line or two.
    // EE2's copies of fractured, desecrated and crafted mods for a crafting base search fold too: off,
    // they only repeat the mod's own line (the owner saw every fractured mod twice).
    fold = filter.disabled && (filter.tag === FilterTag.Pseudo || filter.hidden === CRAFTING_COPY);
    foldedOnce.set(filter, fold);
  }
  return fold;
}

/** The card's lines: shown ones in EE2's order (properties first), and the folded rest. */
export function cardLines(stats: readonly StatFilter[], _item?: ParsedItem): { shown: CardLine[]; more: CardLine[] } {
  const line = (filter: StatFilter): CardLine => {
    const { tier, kind } = tierCode(filter);
    const holder = heldBy(filter, stats);
    return { filter, section: sectionOf(filter), tier, tierKind: kind, note: holder ? (HOLDER_SHORT[holder.tradeId[0]] ?? null) : null };
  };
  // A crafting copy shown as a line (it was on when the card was drawn: the crafting base search) stands for
  // its mod from then on, turned off or not: the mod's own line, off, is left out (the owner saw it come back).
  const searchedCopies = new Set(stats.filter((s) => s.hidden === CRAFTING_COPY && !folded(s)).map((s) => s.statRef));
  const twin = (filter: StatFilter) => filter.disabled && filter.hidden !== CRAFTING_COPY && filter.tag !== FilterTag.Pseudo && searchedCopies.has(filter.statRef);
  const shown: CardLine[] = [];
  const more: CardLine[] = [];
  for (const filter of stats) {
    if (twin(filter)) continue;
    (folded(filter) ? more : shown).push(line(filter));
  }
  return { shown, more };
}

/** Which group of the card a filter's line goes in. */
export function sectionOf(filter: StatFilter): CardSection {
  switch (filter.tag) {
    case FilterTag.Property:
      return 'property';
    case FilterTag.Pseudo:
      return 'sum';
    case FilterTag.Implicit:
    case FilterTag.Enchant:
    case FilterTag.Augment:
    case FilterTag.AddedAugment:
      return 'implicit';
    default:
      return 'explicit';
  }
}

const SECTION_ORDER: readonly CardSection[] = ['property', 'implicit', 'explicit', 'sum'];

/**
 * The lines parted into the card's groups, each drawn between the game's separators: properties,
 * implicits, affixes, sums; empty groups are left out, the lines keep their order within a group.
 * `withExplicit` keeps the affix group even when it has no line, for the unrevealed and unknown mods.
 */
export function cardSections(lines: readonly CardLine[], withExplicit = false): { kind: CardSection; lines: CardLine[] }[] {
  return SECTION_ORDER.map((kind) => ({ kind, lines: lines.filter((line) => line.section === kind) })).filter(
    (section) => section.lines.length > 0 || (withExplicit && section.kind === 'explicit'),
  );
}export type { StatFilter };
