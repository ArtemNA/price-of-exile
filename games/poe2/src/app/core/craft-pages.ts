import { ItemRarity, type ParsedItem } from '@/parser';
import { ItemCategory } from '@/parser/meta';
import type { SourceRule } from '@shared/craft/pool';
import { getPoe2dbPath } from '@/web/item-check/hotkeyable-actions';

export { lacksModDetails } from '../popup-window/item-view';

const pageName = (name: string) => name.replaceAll(' ', '_').replaceAll("'", '');

/** PoE2DB has the shields under the names of their three kinds; EE2 asks for "Shields_str", which is missing. */
function shieldPage(item: ParsedItem): string {
  return item.armourES ? 'Crest_Shields' : item.armourEV ? 'Targes' : 'Tower_Shields';
}

/** PoE2DB pages that may have the modifiers of the item's kind, the closest first (shared/craft/source.ts takes one it has). */
export function craftPageNames(item: ParsedItem): string[] {
  const own = pageName(item.info.refName);
  const kind = /(Life|Mana) Flask$/.exec(item.info.refName);
  if (kind) return [`${kind[1]}_Flasks`];
  if (item.category === ItemCategory.Charm) return ['Charms'];
  if (item.category === ItemCategory.Trap) return ['Traps'];
  if (item.category === ItemCategory.Shield) return [shieldPage(item)];
  const path = getPoe2dbPath(item)?.replace('#ModifiersCalc', '');
  // Tablets: "Delirium Precursor Tablet" was the name of a "Delirium Tablet" before.
  return [own, own.replace('_Precursor', ''), ...(path ? [path] : [])];
}

/** Whether Alt+D shows the craft helper: a normal, magic or rare item of a kind with modifiers. */
export function canCraftHelp(item: ParsedItem): boolean {
  const { rarity, category } = item;
  if (rarity !== ItemRarity.Normal && rarity !== ItemRarity.Magic && rarity !== ItemRarity.Rare) return false;
  return category !== undefined && CRAFT_CATEGORIES.has(category);
}

const CRAFT_CATEGORIES: ReadonlySet<ItemCategory> = new Set([
  ItemCategory.Claw, ItemCategory.Dagger, ItemCategory.Wand, ItemCategory.OneHandedSword, ItemCategory.OneHandedAxe, ItemCategory.OneHandedMace,
  ItemCategory.Sceptre, ItemCategory.Spear, ItemCategory.Flail, ItemCategory.Bow, ItemCategory.Staff, ItemCategory.TwoHandedSword,
  ItemCategory.TwoHandedAxe, ItemCategory.TwoHandedMace, ItemCategory.Warstaff, ItemCategory.Crossbow, ItemCategory.Talisman, ItemCategory.Trap,
  ItemCategory.Amulet, ItemCategory.Ring, ItemCategory.Belt, ItemCategory.BodyArmour, ItemCategory.Helmet, ItemCategory.Gloves, ItemCategory.Boots,
  ItemCategory.Quiver, ItemCategory.Shield, ItemCategory.Focus, ItemCategory.Buckler, ItemCategory.Jewel, ItemCategory.Flask, ItemCategory.Charm,
  ItemCategory.Relic, ItemCategory.Tablet,
]);

const ONE_EACH: ReadonlySet<ItemCategory> = new Set([ItemCategory.Flask, ItemCategory.Charm, ItemCategory.Relic]);
const TWO_EACH: ReadonlySet<ItemCategory> = new Set([ItemCategory.Jewel, ItemCategory.Tablet]);

/** Prefixes (and as many suffixes) the item can have at most, at the best rarity its kind comes in. */
export function affixLimit(item: ParsedItem): number {
  const category = item.category!;
  return ONE_EACH.has(category) ? 1 : TWO_EACH.has(category) ? 2 : 3;
}

/** The rune that lets an item roll the modifiers of a source, by its line on the item in both game languages. */
const RUNES: Readonly<Record<string, RegExp>> = {
  soul: /Can roll Soul modifiers|Позволяет получить свойства Души/,
  chronomancy: /Can roll Chronomancy modifiers|Позволяет получить свойства Хрономантии/,
  destruction: /Can roll Destruction modifiers|Позволяет получать свойства Разрушения/,
  marksman: /Can roll Marksman modifiers|Позволяет получить свойства Меткого стрелка/,
  decay: /Can roll Decay modifiers|Позволяет получить свойства Разложения/,
  berserking: /Can roll Berserking modifiers|Позволяет получить свойства Неистовства/,
};
const rune = (needs: string): SourceRule => ({ needs, note: 'Needs this rune in a socket' });

/** How the sources of PoE2DB's pages put their mods on an item, by the items' own descriptions. */
export const SOURCE_RULES: Readonly<Record<string, SourceRule>> = {
  normal: {},
  essence: { certain: true, magicOnly: true, one: 'crafted', note: 'For a magic item: makes it rare and adds this' },
  perfect_essence: { certain: true, rareOnly: true, removes: 'always', one: 'crafted', note: 'For a rare item: takes a random modifier off and adds this' },
  liquid: { certain: true, rareOnly: true, removes: 'always', one: 'crafted', note: 'For a rare item: takes a random modifier off and adds this' },
  desecrated: { rareOnly: true, removes: 'full', one: 'desecrated', note: 'By an Abyssal bone, on a rare item, one on it; on a full one a random modifier goes' },
  bloodmark: { removes: 'side', one: 'bloodmark', note: 'A Bloodmark takes the place of a suffix; reforging the item turns it into this' },
  breach_minion: { born: true, note: 'On items born from the Genesis Tree' },
  breach_caster: { born: true, note: 'On items born from the Genesis Tree' },
  breach_otherworldly: { rareOnly: true, removes: 'full', one: 'desecrated', note: 'By an Altered Collarbone, on a rare item; takes the same place as any other bone' },
  soul: rune('soul'),
  chronomancy: rune('chronomancy'),
  destruction: rune('destruction'),
  marksman: rune('marksman'),
  decay: rune('decay'),
  berserking: rune('berserking'),
};

/** Of a second crafted modifier on an item. */
export const GAME_ONE_CRAFTED = "One crafted modifier on an item: essences, alloys and liquid emotions share it. Only the rune Astrid's Creativity allows one more.";

/** What the item has that some sources need: the runes in it. */
export function itemHas(item: ParsedItem): readonly string[] {
  return Object.keys(RUNES).filter((id) => RUNES[id].test(item.rawText));
}

/** No craft works on the item any more, besides corruption and a mirror. */
export function isFinished(item: ParsedItem): boolean {
  return Boolean(item.isSanctified || item.isUnmodifiable);
}
