import { ItemRarity, type ParsedItem } from '@/parser';
import { ARMOUR, ItemCategory } from '@/parser/meta';

/** PoEDB pages with the modifiers of an item class (poedb.tw/us/Modifiers, 18.12.2026). */
const CLASS_PAGES: Partial<Record<ItemCategory, string>> = {
  [ItemCategory.Claw]: 'Claws',
  [ItemCategory.Dagger]: 'Daggers',
  [ItemCategory.RuneDagger]: 'Rune_Daggers',
  [ItemCategory.Wand]: 'Wands',
  [ItemCategory.Sceptre]: 'Sceptres',
  [ItemCategory.OneHandedSword]: 'One_Hand_Swords',
  [ItemCategory.OneHandedAxe]: 'One_Hand_Axes',
  [ItemCategory.OneHandedMace]: 'One_Hand_Maces',
  [ItemCategory.Bow]: 'Bows',
  [ItemCategory.Staff]: 'Staves',
  [ItemCategory.Warstaff]: 'Warstaves',
  [ItemCategory.TwoHandedSword]: 'Two_Hand_Swords',
  [ItemCategory.TwoHandedAxe]: 'Two_Hand_Axes',
  [ItemCategory.TwoHandedMace]: 'Two_Hand_Maces',
  [ItemCategory.FishingRod]: 'Fishing_Rods',
  [ItemCategory.Amulet]: 'Amulets',
  [ItemCategory.Ring]: 'Rings',
  [ItemCategory.Belt]: 'Belts',
  [ItemCategory.Quiver]: 'Quivers',
  [ItemCategory.BodyArmour]: 'Body_Armours',
  [ItemCategory.Helmet]: 'Helmets',
  [ItemCategory.Gloves]: 'Gloves',
  [ItemCategory.Boots]: 'Boots',
  [ItemCategory.Shield]: 'Shields',
  [ItemCategory.Flask]: 'Utility_Flasks',
  [ItemCategory.Tincture]: 'Tinctures',
  [ItemCategory.Trinket]: 'Trinkets',
  [ItemCategory.HeistContract]: 'Contracts',
  [ItemCategory.HeistBlueprint]: 'Blueprints',
};

/** Classes whose every base has modifiers of its own, on its own page. */
const OWN_PAGE_CLASSES = new Set<ItemCategory>([ItemCategory.Jewel, ItemCategory.AbyssJewel, ItemCategory.ClusterJewel, ItemCategory.Idol, ItemCategory.Charm]);

/** Bases with other modifiers than their class: on the base's own page. */
const OWN_PAGE_BASES = new Set([
  'Bone Ring', 'Unset Ring', 'Convoking Wand', 'Bone Spirit Shield', 'Runic Crown', 'Runic Gauntlets', 'Runic Sabatons', 'Iron Flask', 'Silver Flask',
  // Heist equipment: the best base of each kind has the kind's modifiers.
  'Burst Band', 'Obsidian Sharpening Stone', 'Precise Arrowhead', 'Foliate Brooch', 'Whisper-woven Cloak', 'Grandmaster Keyring', 'Master Lockpick',
  'Regicide Disguise Kit', 'Silkweave Sole', 'Steel Bracers', 'Thaumaturgical Sensing Charm', 'Thaumaturgical Ward', 'Thaumetic Blowtorch', 'Thaumetic Flashpowder',
]);

/** Thrusting swords: a class of their own in the game, plain one hand swords in the item data (found by their pictures). */
const THRUSTING_SWORDS = new Set([
  'Antique Rapier', 'Apex Rapier', 'Basket Rapier', 'Battered Foil', 'Burnished Foil', 'Courtesan Sword', 'Dragonbone Rapier', 'Dragoon Sword',
  'Elegant Foil', 'Estoc', 'Fancy Foil', 'Harpy Rapier', 'Jagged Foil', 'Jewelled Foil', 'Pecoraro', 'Primeval Rapier', 'Rusted Spike',
  'Serrated Foil', 'Smallsword', 'Spiraled Foil', 'Tempered Foil', 'Thorn Rapier', 'Vaal Rapier', 'Whalebone Rapier', 'Wyrmbone Rapier',
]);

const pageName = (name: string) => name.replaceAll("'", '').replaceAll(' ', '_');

/** The page with the modifiers an item can have; null when PoEDB has none (uniques, currency, maps, hybrid flasks). */
function modifiersPage(item: ParsedItem): string | null {
  const { category, info } = item;
  if (!category || item.rarity === ItemRarity.Unique) return null;
  if (OWN_PAGE_CLASSES.has(category) || OWN_PAGE_BASES.has(info.refName)) return pageName(info.refName);
  if (THRUSTING_SWORDS.has(info.refName)) return 'Thrusting_One_Hand_Swords';
  const page = CLASS_PAGES[category];
  if (!page) return null;
  if (category === ItemCategory.Flask) {
    if (info.refName.endsWith('Hybrid Flask')) return null;
    return /(Life|Mana) Flask$/.exec(info.refName)?.[1].concat('_Flasks') ?? page;
  }
  if (!ARMOUR.has(category)) return page;
  // Armour modifiers depend on the base's defences; a base without any has no such page.
  const defences = [item.armourAR && '_str', item.armourEV && '_dex', item.armourES && '_int'].filter(Boolean).join('');
  return defences ? page + defences : null;
}

/** PoEDB path of the item: the modifiers its kind can have, as in PoE 2 (owner, 18.12.2026), else its own page. */
export function poedbPath(item: ParsedItem): string {
  const page = modifiersPage(item);
  return page ? `${encodeURIComponent(page)}#ModifiersCalc` : encodeURIComponent(pageName(item.info.refName));
}
