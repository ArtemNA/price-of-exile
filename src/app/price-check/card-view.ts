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

export interface CardLine {
  filter: StatFilter;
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
 * Which filters fold into "Show N more": pseudo totals and hidden filters that are off. Decided
 * once per filter, the first time it is drawn, so a line does not jump into the fold when the user
 * turns it off; a folded one the user turns on leaves the fold for good (it must not search unseen).
 */
const foldedOnce = new WeakMap<StatFilter, boolean>();

function folded(filter: StatFilter): boolean {
  let fold = foldedOnce.get(filter);
  if (fold && !filter.disabled) {
    fold = false;
    foldedOnce.set(filter, fold);
  }
  if (fold == null) {
    fold = filter.disabled && (filter.hidden != null || filter.tag === FilterTag.Pseudo);
    foldedOnce.set(filter, fold);
  }
  return fold;
}

/** The card's lines: shown ones in EE2's order (properties first), and the folded rest. */
export function cardLines(stats: readonly StatFilter[], _item?: ParsedItem): { shown: CardLine[]; more: CardLine[] } {
  const line = (filter: StatFilter): CardLine => {
    const { tier, kind } = tierCode(filter);
    const holder = heldBy(filter, stats);
    return { filter, tier, tierKind: kind, note: holder ? (HOLDER_SHORT[holder.tradeId[0]] ?? null) : null };
  };
  const shown: CardLine[] = [];
  const more: CardLine[] = [];
  for (const filter of stats) (folded(filter) ? more : shown).push(line(filter));
  return { shown, more };
}
