// [port] Our own pick of the stat filters a price check turns on by itself for magic and rare
// items (not in EE2, which turns on only a few pseudo totals and weapon/armour properties by fixed
// rules and leaves every mod off). Each affix gets a score: how high its tier is, how much its tags
// matter for this kind of item, how well it rolled, plus a few bonuses. A filter is worth the best
// score of the affixes behind it; the best ones are turned on, the other candidates off.
import { ItemCategory, ItemRarity, ParsedItem } from "@/parser";
import { ModifierType } from "@/parser/modifiers";
import type { ParsedModifier } from "@/parser/advanced-mod-desc";
import { FilterTag, StatFilter } from "./interfaces";

type TagWeights = Readonly<Record<string, number>>;

// How much each mod tag (as the game's advanced item text gives them) matters for a kind of item.
const MARTIAL: TagWeights = {
  Damage: 3, Gem: 3, Physical: 2, Elemental: 2, Critical: 2, Speed: 2, Attack: 1, Chaos: 1,
  Life: 0, Mana: -1, Caster: -1, Defences: -2, Minion: -2,
};
const CASTER: TagWeights = {
  Caster: 3, Gem: 3, Damage: 2, Elemental: 2, Critical: 2, Chaos: 2, Speed: 1,
  Life: 0, Mana: 0, Defences: 0, Minion: -1, Attack: -2,
};
const SCEPTRE: TagWeights = {
  Minion: 3, Aura: 3, Gem: 3, Damage: 1, Resistance: 1, Attribute: 1, Mana: 0, Attack: -2,
};
const ARMOUR: TagWeights = {
  Life: 3, Resistance: 3, Defences: 2, Gem: 2, Attribute: 1, Mana: 0, Speed: 0, Damage: -1, Minion: -1,
};
const GLOVES: TagWeights = {
  Life: 3, Resistance: 3, Damage: 2, Attack: 2, Speed: 2, Defences: 2, Critical: 1, Attribute: 1, Mana: 0,
};
const BOOTS: TagWeights = {
  Speed: 3, Life: 3, Resistance: 3, Defences: 2, Attribute: 1, Mana: 0, Damage: -1,
};
const JEWELLERY: TagWeights = {
  // Critical 3: crit chance is a sought amulet mod (the owner's Lapis Amulet, PoE Overlay II picks it too).
  Life: 3, Resistance: 3, Gem: 3, Critical: 3, Attribute: 2, Damage: 2, Speed: 1, Defences: 1, Mana: 0, Minion: -1,
};
const QUIVER: TagWeights = {
  Damage: 3, Attack: 2, Critical: 2, Elemental: 2, Physical: 2, Speed: 2, Life: 1, Resistance: 1, Mana: -1,
};
const JEWEL: TagWeights = {
  Damage: 2, Critical: 2, Speed: 2, Life: 2, Resistance: 1, Attribute: 1, Minion: 1, Defences: 1,
};

const WEIGHTS: Partial<Record<ItemCategory, TagWeights>> = {
  [ItemCategory.OneHandedAxe]: MARTIAL, [ItemCategory.TwoHandedAxe]: MARTIAL,
  [ItemCategory.OneHandedMace]: MARTIAL, [ItemCategory.TwoHandedMace]: MARTIAL,
  [ItemCategory.OneHandedSword]: MARTIAL, [ItemCategory.TwoHandedSword]: MARTIAL,
  [ItemCategory.Claw]: MARTIAL, [ItemCategory.Dagger]: MARTIAL, [ItemCategory.Spear]: MARTIAL,
  [ItemCategory.Flail]: MARTIAL, [ItemCategory.Bow]: MARTIAL, [ItemCategory.Crossbow]: MARTIAL,
  [ItemCategory.Warstaff]: MARTIAL, [ItemCategory.Talisman]: MARTIAL,
  [ItemCategory.Wand]: CASTER, [ItemCategory.Staff]: CASTER, [ItemCategory.Focus]: { ...CASTER, Defences: 1 },
  [ItemCategory.Sceptre]: SCEPTRE,
  [ItemCategory.Helmet]: ARMOUR, [ItemCategory.BodyArmour]: ARMOUR, [ItemCategory.Shield]: ARMOUR,
  [ItemCategory.Buckler]: ARMOUR, [ItemCategory.Gloves]: GLOVES, [ItemCategory.Boots]: BOOTS,
  [ItemCategory.Ring]: JEWELLERY, [ItemCategory.Amulet]: JEWELLERY, [ItemCategory.Belt]: JEWELLERY,
  [ItemCategory.Quiver]: QUIVER, [ItemCategory.Jewel]: JEWEL,
};

/**
 * Affixes that get a score; implicits, runes, enchants and the like are not ranked. A crafted mod is: it is on
 * the item the buyer gets (the owner's Rune Suit: its only resistance was crafted, so its resistance total
 * had no score and was never picked).
 */
const RANKED_TYPES = new Set<ModifierType>([ModifierType.Explicit, ModifierType.Fractured, ModifierType.Desecrated, ModifierType.Crafted]);

/** Filters this pick turns on or off; the rest (implicits, runes, hidden ones...) keep their state. */
const CANDIDATE_TAGS = new Set<FilterTag>([
  FilterTag.Explicit, FilterTag.Pseudo, FilterTag.Property, FilterTag.Fractured, FilterTag.Desecrated,
]);

const DPS_IDS = new Set(["item.total_dps", "item.physical_dps", "item.elemental_dps"]);

/** A rare's filter is turned on from this score; a magic item's whenever its tags matter at all. */
export const RARE_MIN_SCORE = 3;
/** At most this many filters are turned on. */
export const MAX_PICKED = 4;

// Tags read from the (English) stat refs, for an affix copied without its advanced description or
// with the tags in another language.
const TAGS_BY_TEXT: Array<[RegExp, string]> = [
  [/Resistance/, "Resistance"],
  [/Fire|Cold|Lightning|Elemental/, "Elemental"],
  [/Chaos/, "Chaos"],
  [/maximum Life|Life Regeneration|as Life/, "Life"],
  [/Mana/, "Mana"],
  [/Strength|Dexterity|Intelligence|Attributes/, "Attribute"],
  [/Armour|Evasion|Energy Shield|Block/, "Defences"],
  [/Speed/, "Speed"],
  [/Critical/, "Critical"],
  [/Damage/, "Damage"],
  [/Physical/, "Physical"],
  [/Attack|Accuracy/, "Attack"],
  [/Spell|Cast/, "Caster"],
  [/Minion/, "Minion"],
  [/Level of all/, "Gem"],
];

/** Tags in English, as the weights name them; a game in another language gives its own words. */
const KNOWN_TAGS = new Set<string>([
  ...Object.values(WEIGHTS).flatMap((weights) => Object.keys(weights!)),
  "Fire", "Cold", "Lightning", "Aura",
]);

/**
 * The affix's tags: the game's (when they are in English) and the ones its stats read as. Both: the game
 * tags "+2 to Level of all Melee Skills" Attack only and "increased Armour" Armour, which say nothing of
 * what the mod is worth (a skill level, a defence); its own words do.
 */
function modTags(mod: ParsedModifier): string[] {
  const text = mod.stats.map((stat) => stat.stat.ref).join("\n");
  const read = TAGS_BY_TEXT.filter(([re]) => re.test(text)).map(([, tag]) => tag);
  const game = mod.info.tags.some((tag) => KNOWN_TAGS.has(tag)) ? mod.info.tags : [];
  return [...new Set([...game, ...read])];
}

/** 2 for tier 1, a quarter less per tier below, at least 0.25; 1.5 (a middling tier) when the text has no tier. */
function tierScore(tier: number | undefined): number {
  if (tier == null) return 1.5;
  return Math.max(0.25, 2 - 0.25 * (tier - 1));
}

/** The three heaviest tags count 0.75, 0.5 and 0.25 of their weight; one tag of the top weight alone +0.5. */
function relevance(tags: string[], weights: TagWeights): number {
  const sorted = tags.map((tag) => weights[tag] ?? 0).sort((a, b) => b - a);
  let score = 0;
  [0.75, 0.5, 0.25].forEach((share, i) => {
    if (i < sorted.length) score += sorted[i] * share;
  });
  if (sorted.length === 1 && sorted[0] >= 3) score += 0.5;
  return score;
}

/** Up to 0.5 for a perfect roll; 0.25 for a mod without a range. */
function rollScore(mod: ParsedModifier): number {
  const parts = mod.stats
    .map((stat) => stat.roll)
    .filter((roll) => roll != null && roll.max !== roll.min)
    .map((roll) => Math.min(1, Math.max(0, (roll!.value - roll!.min) / (roll!.max - roll!.min))));
  if (!parts.length) return 0.25;
  return (0.5 * parts.reduce((a, b) => a + b, 0)) / parts.length;
}

function bonus(mod: ParsedModifier): number {
  const text = mod.stats.map((stat) => stat.stat.ref).join("\n");
  let score = 0;
  if (/Spirit/.test(text)) score += 2;
  if (/Rarity of Items/.test(text)) score += 1;
  return score;
}

export interface ModRank {
  score: number;
  /** The tags' part alone: below or at 0 the mod does not matter for this kind of item. */
  relevance: number;
}

export function rankModifier(mod: ParsedModifier, weights: TagWeights): ModRank {
  const rel = relevance(modTags(mod), weights);
  return { score: tierScore(mod.info.tier) + rel + rollScore(mod) + bonus(mod), relevance: rel };
}

/** What a mod's score is made of, for the card's tooltip (the same parts as `rankModifier`). */
export interface ScoreBreakdown {
  tier: number | undefined;
  tierScore: number;
  /** The tags that counted, heaviest first, with what each added. */
  tags: Array<{ tag: string; score: number }>;
  tagsScore: number;
  /** How well it rolled, 0..1; null for a mod without a range. */
  roll: number | null;
  rollScore: number;
  bonus: number;
  total: number;
}

/** The breakdown of one affix's score on this item; null when the card does not rank it (a unique, an implicit...). */
export function scoreBreakdown(item: ParsedItem, mod: ParsedModifier): ScoreBreakdown | null {
  if (!ranksMods(item) || !RANKED_TYPES.has(mod.info.type)) return null;
  const weights = WEIGHTS[item.category!]!;
  const weighted = modTags(mod)
    .map((tag) => ({ tag, weight: weights[tag] ?? 0 }))
    .sort((a, b) => b.weight - a.weight);
  const tags = weighted.slice(0, 3).map(({ tag, weight }, i) => ({ tag, score: weight * [0.75, 0.5, 0.25][i] }));
  if (weighted.length === 1 && weighted[0].weight >= 3) tags[0].score += 0.5;
  const ranged = mod.stats.map((stat) => stat.roll).filter((roll) => roll != null && roll.max !== roll.min);
  const roll = ranged.length
    ? ranged.reduce((sum, r) => sum + Math.min(1, Math.max(0, (r!.value - r!.min) / (r!.max - r!.min))), 0) / ranged.length
    : null;
  const parts = { tierScore: tierScore(mod.info.tier), tagsScore: relevance(modTags(mod), weights), rollScore: rollScore(mod), bonus: bonus(mod) };
  return {
    tier: mod.info.tier,
    ...parts,
    tags: tags.filter((t) => t.score !== 0),
    roll,
    total: parts.tierScore + parts.tagsScore + parts.rollScore + parts.bonus,
  };
}

/** The ranked affixes behind a filter (a property or pseudo total has several). */
function rankedSources(filter: StatFilter): ParsedModifier[] {
  return [...new Set(filter.sources.map((source) => source.modifier))].filter((mod) => RANKED_TYPES.has(mod.info.type));
}

/** Whether the pick applies: identified magic and rare items (corrupted ones too: their mods still price them). */
export function ranksMods(item: ParsedItem): boolean {
  return (
    (item.rarity === ItemRarity.Magic || item.rarity === ItemRarity.Rare) &&
    !item.isUnidentified &&
    item.category != null &&
    WEIGHTS[item.category] != null
  );
}

/**
 * Turns on the best ranked filters of a magic or rare item and turns its other mod, pseudo and
 * property filters off. A filter whose affix is already behind a turned-on filter is skipped (the
 * accuracy of a hybrid mod whose physical part is in the physical DPS). Totals and properties win
 * a tie with the mods they sum up.
 */
export function pickRankedFilters(item: ParsedItem, filters: StatFilter[]): void {
  if (!ranksMods(item)) return;
  const weights = WEIGHTS[item.category!]!;
  const magic = item.rarity === ItemRarity.Magic;

  const shown = filters.filter((filter) => !filter.hidden && CANDIDATE_TAGS.has(filter.tag));
  // Physical and elemental DPS rank on their own mods; the total mixes them and is left to the user
  // (PoE Overlay II's idea: a total is not picked when its parts are there).
  const split = shown.some((filter) => filter.tradeId[0] === "item.physical_dps" || filter.tradeId[0] === "item.elemental_dps");
  const candidates = shown.filter((filter) => !(split && filter.tradeId[0] === "item.total_dps"));
  // A weapon's DPS already counts its attack speed: the speed mods rank with the DPS filters, and
  // "Attacks per Second" is not picked next to them.
  const speed = candidates.find((filter) => filter.tradeId[0] === "item.aps");
  const dps = candidates.some((filter) => DPS_IDS.has(filter.tradeId[0]));
  const ranked = candidates
    .filter((filter) => !(dps && filter === speed))
    .map((filter) => {
      const mods = [
        ...rankedSources(filter),
        ...(speed && DPS_IDS.has(filter.tradeId[0]) ? rankedSources(speed) : []),
      ];
      const ranks = mods.map((mod) => rankModifier(mod, weights));
      const best = ranks.reduce<ModRank | undefined>((a, b) => (!a || b.score > a.score ? b : a), undefined);
      return { filter, mods, best, summary: filter.tag !== FilterTag.Explicit && filter.tag !== FilterTag.Fractured };
    })
    .filter((entry) => entry.best && (magic ? entry.best.relevance > 0 : entry.best.score >= RARE_MIN_SCORE))
    .sort((a, b) => b.best!.score - a.best!.score || Number(b.summary) - Number(a.summary));

  const used = new Set<ParsedModifier>();
  const picked = new Set<StatFilter>();
  for (const entry of ranked) {
    if (picked.size >= MAX_PICKED) break;
    if (entry.mods.some((mod) => used.has(mod))) continue;
    picked.add(entry.filter);
    entry.mods.forEach((mod) => used.add(mod));
  }

  // Every shown candidate, the DPS total left out of the ranking too: EE2 turns it on by itself.
  for (const filter of shown) {
    filter.disabled = !picked.has(filter);
  }
}
