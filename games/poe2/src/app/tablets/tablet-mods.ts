import { ItemCategory, ItemRarity, type ParsedItem } from '@/parser';
import { FilterTag, type StatFilter } from '../../lib/ee2/web/price-check/filters/interfaces';
import { TABLET_TIERS, TABLET_TIERS_DATE, type Tier } from './tablet-tiers.data';
import { OWN_TIERS } from './tablet-tiers.own';

/** How much one mod alone, at its best roll, adds to the value of a tablet: a rough hint, not a price. */
export interface TabletMod {
  statId: string;
  affix: 'P' | 'S';
  text: string;
  tier: Tier;
  /** Little is known of it: the tier is a guess. */
  unsure: boolean;
}

/** The tiers, best first, with what they mean (English, translated by `tr`). */
export const TIERS: ReadonlyArray<{ tier: Tier; label: string }> = [
  { tier: 'S', label: 'Most valuable' },
  { tier: 'A', label: 'Very valuable' },
  { tier: 'B', label: 'Valuable' },
  { tier: 'C', label: 'Slightly valuable' },
  { tier: 'D', label: 'Hardly any effect' },
];

/** The day of the prices behind the tiers, at noon of the local time. */
export const TABLET_UPDATED = new Date(`${TABLET_TIERS_DATE}T12:00:00`);

export const TABLETS: ReadonlyArray<{ base: string; mods: readonly TabletMod[] }> = Object.entries(TABLET_TIERS).map(([base, rows]) => ({
  base,
  mods: rows.map(([statId, affix, text, tier, unsure]) => {
    const own = OWN_TIERS[base]?.[statId];
    return { statId, affix, text, tier: own ?? tier, unsure: !own && unsure === '?' };
  }),
}));

/** Whether the price check turns the mod on by itself: S and A always, B when its tier is no guess. */
export function picksTabletMod(mod: Pick<TabletMod, 'tier' | 'unsure'>): boolean {
  return mod.tier === 'S' || mod.tier === 'A' || (mod.tier === 'B' && !mod.unsure);
}

/** Magic and rare tablets whose mods are known: they are priced by their mods. */
export function isValuedTablet(item: ParsedItem): boolean {
  return (
    item.category === ItemCategory.Tablet &&
    (item.rarity === ItemRarity.Magic || item.rarity === ItemRarity.Rare) &&
    !item.isUnidentified &&
    tabletOf(item) != null
  );
}

const tabletOf = (item: ParsedItem) => TABLETS.find(({ base }) => base === item.info.refName);

const MOD_TAGS = new Set<FilterTag>([FilterTag.Explicit, FilterTag.Fractured, FilterTag.Desecrated, FilterTag.Crafted]);

/** What is known of the mod a filter searches; undefined for the implicit, the uses and anything that is no tablet's. */
export function tabletModOf(item: ParsedItem, filter: StatFilter): TabletMod | undefined {
  if (!isValuedTablet(item) || !MOD_TAGS.has(filter.tag)) return undefined;
  const ids = filter.tradeId.map((id) => id.replace(/^\w+\./, ''));
  return tabletOf(item)!.mods.find((mod) => ids.includes(mod.statId));
}
