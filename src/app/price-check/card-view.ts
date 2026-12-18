// The search card drawn as the game's tooltip: one line per filter, the line itself the switch, a short
// tier code on the left, the property it is part of on the right, its min / max in a panel beside the
// card. Totals that are off fold into one "Show N more" line. This file only decides what each line shows
// and where it goes; the theme draws it.

import type { ModifierInfo } from '@/parser/advanced-mod-desc';
import { ModifierType } from '@/parser/modifiers';
import { FilterTag, type FilterOrGroup, type StatFilter } from '../../lib/apt/web/price-check/filters/interfaces';
import { heldBy } from './search-card';

/** Short names of the properties a mod line can be part of (game abbreviations, not translated). */
export const HOLDER_SHORT: Readonly<Record<string, string>> = {
  'item.physical_dps': 'pDPS',
  'item.elemental_dps': 'eDPS',
  'item.aps': 'APS',
  'item.crit': 'Crit',
  'item.armour': 'AR',
  'item.evasion_rating': 'EV',
  'item.energy_shield': 'ES',
  'item.ward': 'Ward',
  'item.block': 'Block',
};

export type TierKind = 'prefix' | 'suffix' | 'implicit' | 'sum' | 'none';

/** The card's groups, as the game's tooltip parts them. */
export type CardSection = 'property' | 'implicit' | 'explicit' | 'sum';

export interface CardLine {
  filter: StatFilter;
  section: CardSection;
  /** "P1", "S2", "I", "Σ" or "" (a property, a unique's mod without a tier). */
  tier: string;
  tierKind: TierKind;
  /** The properties that also sum this mod ("pDPS", "AR EV"), when they are shown. */
  note: string | null;
}

const IMPLICIT_TYPES = new Set<ModifierType>([ModifierType.Implicit, ModifierType.Enchant, ModifierType.Scourge, ModifierType.Imbued, ModifierType.Necropolis]);

/** What a filter's tier column says. */
export function tierCode(filter: StatFilter): { tier: string; kind: TierKind } {
  if (filter.tag === FilterTag.Pseudo) return { tier: 'Σ', kind: 'sum' };
  if (filter.tag === FilterTag.Property) return { tier: '', kind: 'none' };
  // The supports of a mercenary have sources without mod info.
  const info = filter.sources[0]?.modifier.info as ModifierInfo | undefined;
  if (info?.type === ModifierType.Implicit) return { tier: 'I', kind: 'implicit' };
  if (info?.generation === 'prefix') return { tier: `P${info.tier ?? ''}`, kind: 'prefix' };
  if (info?.generation === 'suffix') return { tier: `S${info.tier ?? ''}`, kind: 'suffix' };
  return { tier: '', kind: 'none' };
}

export function sectionOf(filter: StatFilter): CardSection {
  if (filter.tag === FilterTag.Property) return 'property';
  if (filter.tag === FilterTag.Pseudo) return 'sum';
  const type = filter.sources[0]?.modifier.info?.type;
  return type && IMPLICIT_TYPES.has(type) ? 'implicit' : 'explicit';
}

/** APT's hidden reason of a fractured mod's copy for a crafting base search. */
export const CRAFTING_COPY = 'filters.hide_for_crafting';

/**
 * Which filters fold into "Show N more": totals that are off, and the copies of fractured mods. Decided once
 * per filter, the first time it is drawn, so a line does not jump into the fold when the user turns it off; a
 * folded one the user turns on leaves the fold for good (it must not be searched unseen).
 */
const foldedOnce = new WeakMap<StatFilter, boolean>();

function folded(filter: StatFilter, equipment: boolean): boolean {
  let fold = foldedOnce.get(filter);
  if (fold == null || (fold && !filter.disabled)) {
    // Equipment: every mod of the item stays a line, even one APT hides. The other checks (maps, flasks, rooms
    // of a Chronicle) keep APT's own choice of what to hide.
    const extra = equipment ? filter.tag === FilterTag.Pseudo || filter.hidden === CRAFTING_COPY : filter.hidden != null;
    fold = filter.disabled && extra;
    foldedOnce.set(filter, fold);
  }
  return fold;
}

export interface CardLines {
  shown: CardLine[];
  more: CardLine[];
}

/** The card's lines: shown ones and the folded rest. `equipment`: the card's own searches (search-card.ts). */
export function cardLines(stats: readonly FilterOrGroup[], equipment: boolean): CardLines {
  const filters = stats.filter((entry): entry is StatFilter => !entry.group);
  const line = (filter: StatFilter): CardLine => {
    const { tier, kind } = tierCode(filter);
    const holders = heldBy(filter, filters).map((holder) => HOLDER_SHORT[holder.tradeId[0]]);
    return { filter, section: sectionOf(filter), tier, tierKind: kind, note: holders.join(' ') || null };
  };
  // A fractured mod is there twice, as fractured and as a regular mod: the one that was searched when the card
  // was drawn stands for both from then on, turned off or not. A regular twin the user turned on shows.
  const isCopy = (filter: StatFilter) => filter.tag === FilterTag.Fractured;
  const searchedCopies = new Set(filters.filter((f) => isCopy(f) && !folded(f, equipment)).map((f) => f.statRef));
  const isTwin = (f: StatFilter) => f.disabled && !isCopy(f) && f.sources[0]?.modifier.info?.type === ModifierType.Fractured && searchedCopies.has(f.statRef);
  const out: CardLines = { shown: [], more: [] };
  for (const filter of filters) {
    if (isTwin(filter)) continue;
    (folded(filter, equipment) ? out.more : out.shown).push(line(filter));
  }
  return out;
}

const SECTION_ORDER: readonly CardSection[] = ['property', 'implicit', 'explicit', 'sum'];
/** In a group: enchants first, then the mods as the game lists them: prefixes, suffixes, the rest in the item's order. */
const KIND_ORDER: Partial<Record<TierKind, number>> = { prefix: 0, suffix: 1 };

/**
 * The lines parted into the card's groups, each drawn between the game's separators; empty groups are left
 * out. `withExplicit` keeps the affix group even when it has no line, for the mods that were not recognized.
 */
export function cardSections(lines: readonly CardLine[], withExplicit = false): { kind: CardSection; lines: CardLine[] }[] {
  const order = (line: CardLine) =>
    line.section === 'explicit' ? (KIND_ORDER[line.tierKind] ?? 2) : line.section === 'implicit' && line.filter.tag === FilterTag.Enchant ? -1 : 0;
  return SECTION_ORDER.map((kind) => ({
    kind,
    lines: lines.filter((line) => line.section === kind).sort((a, b) => order(a) - order(b)),
  })).filter((section) => section.lines.length > 0 || (withExplicit && section.kind === 'explicit'));
}
