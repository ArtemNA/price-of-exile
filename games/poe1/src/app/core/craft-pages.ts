import { ItemRarity, type ParsedItem } from '@/parser';
import { ItemCategory } from '@/parser/meta';
import type { SourceRule } from '@shared/craft/pool';
import { modifiersPage } from './poedb-pages';

/** The PoEDB page with the modifiers of the item's kind (shared/craft/source.ts takes one it has). */
export function craftPageNames(item: ParsedItem): string[] {
  const page = modifiersPage(item);
  return page ? [page] : [];
}

const NOT_CRAFTED: ReadonlySet<ItemCategory> = new Set([ItemCategory.HeistContract, ItemCategory.HeistBlueprint]);
const ONE_EACH: ReadonlySet<ItemCategory> = new Set([ItemCategory.Flask, ItemCategory.Tincture]);
const TWO_EACH: ReadonlySet<ItemCategory> = new Set([ItemCategory.Jewel, ItemCategory.AbyssJewel, ItemCategory.ClusterJewel, ItemCategory.Idol, ItemCategory.Charm]);

/** Whether Alt+D shows the craft helper: a normal, magic or rare item of a kind with modifiers. */
export function canCraftHelp(item: ParsedItem): boolean {
  const { rarity, category } = item;
  if (rarity !== ItemRarity.Normal && rarity !== ItemRarity.Magic && rarity !== ItemRarity.Rare) return false;
  return category !== undefined && !NOT_CRAFTED.has(category) && craftPageNames(item).length > 0;
}

/** Prefixes (and as many suffixes) the item can have at most, at the best rarity its kind comes in. */
export function affixLimit(item: ParsedItem): number {
  const category = item.category!;
  return ONE_EACH.has(category) ? 1 : TWO_EACH.has(category) ? 2 : 3;
}

const EXALTED = 'Needs this influence: its Exalted Orb adds it, with such a modifier, to a rare item without one';

/** How the sources of PoEDB's pages put their mods on an item. */
export const SOURCE_RULES: Readonly<Record<string, SourceRule>> = {
  normal: {},
  veiled: { rareOnly: true, removes: 'always', note: 'On a rare item: a Veiled Exalted Orb puts a veiled one in place of a random modifier, a Veiled Chaos Orb rolls the item anew' },
  bestiary: { note: 'By a beast recipe' },
  essence: { certain: true, rerolls: true, note: 'Rolls the whole item anew with this on it' },
  delve: { rerolls: true, note: 'By a fossil, which rolls the whole item anew: this one can come' },
  master: { certain: true, one: 'crafted', note: 'Added for a price, one on an item' },
  shaper: { needs: 'Shaper', note: 'Needs an item with this influence' },
  elder: { needs: 'Elder', note: 'Needs an item with this influence' },
  crusader: { needs: 'Crusader', note: EXALTED },
  redeemer: { needs: 'Redeemer', note: EXALTED },
  hunter: { needs: 'Hunter', note: EXALTED },
  warlord: { needs: 'Warlord', note: EXALTED },
  incursion: { born: true },
  sentinel: { born: true, note: 'Only out of a recombinator' },
  infamous: { born: true },
  haunted: { born: true },
  rotmother: { born: true },
  warbands: { born: true },
};

/** Of a second crafted modifier on an item. */
export const GAME_ONE_CRAFTED = 'One bench modifier on an item. More only with "Can have up to 3 Crafted Modifiers" or an enchantment for one more.';

/** The influences of the item, which some sources need. */
export function itemHas(item: ParsedItem): readonly string[] {
  return item.influences;
}

/** Something more than corruption or a mirror that no craft works on: not in this game. */
export function isFinished(_: ParsedItem): boolean {
  return false;
}

/** A magic or rare item copied without advanced descriptions. */
export function lacksModDetails(item: ParsedItem): boolean {
  return (item.rarity === ItemRarity.Magic || item.rarity === ItemRarity.Rare) && !item.isUnidentified && !/^\{ /m.test(item.rawText);
}
