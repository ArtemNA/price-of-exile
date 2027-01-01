import type { CraftMod, CraftPage, Side } from './page';

/** A prefix or suffix of the item, as its text has it. */
export interface Affix {
  side: Side;
  name: string | null;
  text: string;
  /** Made on the crafting bench. */
  crafted?: boolean;
  /** Added by desecration, also while it is not revealed yet. */
  desecrated?: boolean;
  /** Stays whatever is done to the item. */
  fractured?: boolean;
}

// `{ Prefix Modifier "Crackling" (Tier: 7) — Damage }`, `{ Свойство-префикс "Пылающий" (Уровень: 5) }`,
// `{ Desecrated Suffix Modifier }` of one not revealed yet.
const HEADER = /^\{ ([^"(—]*)(?:"([^"]*)")?.*\}$/;
const SECTION_END = /^-{4,}$/;

/** The prefixes and suffixes in the item's text (copied with the advanced descriptions). */
export function itemAffixes(rawText: string): Affix[] {
  const out: Array<Affix & { lines: string[] }> = [];
  let current: (Affix & { lines: string[] }) | null = null;
  let reminder = false;
  for (const raw of rawText.split(/\r?\n/)) {
    const line = raw.trim();
    const header = HEADER.exec(line);
    if (header) {
      reminder = false;
      const side = /prefix|префикс/i.test(header[1]) ? 1 : /suffix|суффикс/i.test(header[1]) ? 2 : null;
      current = side && {
        side,
        name: header[2]?.trim() || null,
        text: '',
        lines: [],
        ...(/crafted|ремесленн/i.test(header[1]) && { crafted: true }),
        ...(/desecrated|очерн[её]нн/i.test(header[1]) && { desecrated: true }),
        ...(/fractured|расколот/i.test(header[1]) && { fractured: true }),
      };
      if (current) out.push(current);
    } else if (!line || SECTION_END.test(line)) {
      current = null;
    } else if (reminder || /^\((?![\d+-])/.test(line)) {
      // "(…)" from the start of a line, also over several, explains a word of the mod.
      reminder = !line.endsWith(')');
    } else if (current) {
      current.lines.push(line.replace(/ — [^—]*$/, '').replace(/ \((?:crafted|fractured|desecrated|augmented)\)$/, ''));
    }
  }
  return out.map(({ lines, ...affix }) => ({ ...affix, text: lines.join('\n') }));
}

/** "+1 Prefix Modifier allowed" on the item: how many more (or fewer) of each side it takes. */
export function extraAffixes(rawText: string): Record<Side, number> {
  const extra: Record<Side, number> = { 1: 0, 2: 0 };
  for (const [, count, side] of rawText.matchAll(/^([+-]\d+)(?:\([^)]*\))? (?:допустимых свойств-)?(prefix|suffix|префикс|суффикс)/gim)) {
    extra[/prefix|префикс/i.test(side) ? 1 : 2] += Number(count);
  }
  return extra;
}

const RANGE = /\(\s*[+-]?\d+(?:[.,]\d+)?\s*-\s*[+-]?\d+(?:[.,]\d+)?\s*\)/g;

/** A mod's text without its numbers: the same for every tier, on the item and on the page. */
export function shape(text: string): string {
  return text
    .toLowerCase()
    .replace(/[–—−]/g, '-')
    .split('\n')
    .map((line) =>
      line
        // "33(30-39)" on the item, "(30-39)" on the page.
        .replace(/([+-]?\d+(?:[.,]\d+)?)?\(\s*[+-]?\d+(?:[.,]\d+)?\s*-\s*[+-]?\d+(?:[.,]\d+)?\s*\)/g, '#')
        .replace(/[+-]?\d+(?:[.,]\d+)?/g, '#')
        .replace(/[+-]#/g, '#')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .sort()
    .join('\n');
}

/** "Can have 1 additional Crafted Modifier" on the item: a rune of PoE 2, an enchantment of PoE 1. */
export function extraCrafted(rawText: string): number {
  const found = /^Can have (\d+) additional Crafted Modifiers?|^Может иметь дополнительных ремесленных свойств: (\d+)/im.exec(rawText);
  return Number(found?.[1] ?? found?.[2] ?? 0);
}

/** The crafting bench of PoE 1. */
const BENCH = 'master';
/** What the item's text calls crafted, the likeliest first. */
const CRAFTED = [BENCH, 'essence', 'perfect_essence', 'liquid'];
/** An altered bone desecrates as well. */
const DESECRATION = ['desecrated', 'breach_otherworldly'];
const familyKey = (mod: CraftMod) => [...mod.families].sort().join('+');
const ranges = (text: string) => (text.replace(/[–—−]/g, '-').match(RANGE) ?? []).map((r) => r.replace(/[\s+]/g, '')).join();

/**
 * The page's mod that the item has. The game's name and the text find it; a mod whose text says
 * "reduced" on the item and "increased" on the page is found by its name, one an essence made by its text.
 * Null when the page has none, or when what it has would not say which mods it stands in the way of.
 */
export function findMod(page: CraftPage, affix: Affix): CraftMod | null {
  const side = page.mods.filter((mod) => mod.side === affix.side);
  const own = shape(affix.text);
  const alike = affix.text ? side.filter((mod) => shape(mod.text) === own) : [];
  // The same line may come from the bench or from elsewhere: the item says which.
  const told = ({ section }: CraftMod): number => {
    if (affix.desecrated) return DESECRATION.includes(section) ? 0 : 1;
    if (affix.crafted) return CRAFTED.includes(section) ? CRAFTED.indexOf(section) : CRAFTED.length;
    return section === BENCH || DESECRATION.includes(section) ? 1 : 0;
  };
  alike.sort((a, b) => told(a) - told(b));
  const named = affix.name ? side.filter((mod) => mod.name === affix.name) : [];
  const sameRolls = (mods: CraftMod[]) => {
    const rolls = ranges(affix.text);
    const exact = rolls ? mods.filter((mod) => ranges(mod.text) === rolls) : [];
    return exact.length ? exact : mods;
  };
  // An essence has no name on the page, and the item calls its mod by that of an ordinary one: its rolls tell it.
  // A bone reveals ordinary mods as well, and all of them have names.
  const its = affix.crafted ? alike.filter((mod) => CRAFTED.includes(mod.section) && ranges(mod.text) === ranges(affix.text)) : [];
  for (const found of [its, alike.filter((mod) => named.includes(mod)), alike, named]) {
    const best = sameRolls(found);
    if (best.length && new Set(best.map(familyKey)).size === 1) return best[0];
  }
  return null;
}

/** Kinds of modifiers an item has one of: crafted (essences, alloys, the bench), desecrated, and a Bloodmark. */
export type OneKind = 'crafted' | 'desecrated' | 'bloodmark';

/** How a source puts its mods on an item; what a game does not say of one, stays out. */
export interface SourceRule {
  /** It names the mod it gives: the item's level does not choose the tier. */
  certain?: boolean;
  /** Takes a modifier off first: always, always one of its own side, or on an item with no place left. A full side is no obstacle then. */
  removes?: 'always' | 'side' | 'full';
  /** Rolls the item anew: nothing on it (but a fractured modifier) is in the way, and nothing stays. */
  rerolls?: boolean;
  /** Only a magic item takes it: too late on a rare one. */
  magicOnly?: boolean;
  /** Only a rare item takes it. */
  rareOnly?: boolean;
  /** Only on an item with this: an influence, a rune that opens these modifiers. */
  needs?: string;
  /** An item has one modifier of the sources that name the same kind here, more only by a line of its own. */
  one?: OneKind;
  /** Comes with the item, nothing puts it on one that is there. */
  born?: boolean;
  /** What it does to the item, to tell the player. */
  note?: string;
}

/** What the rows depend on besides the mods. */
export interface CraftItem {
  limits: Record<Side, number>;
  itemLevel: number;
  rare: boolean;
  /** What it has of the `needs` of the sources. */
  has: readonly string[];
  /** Nothing can be added: corrupted, or what it has is not known. */
  locked: boolean;
  /** Crafted modifiers it takes over the one: see `extraCrafted`. */
  moreCrafted?: number;
  rules: Readonly<Record<string, SourceRule>>;
}

/** A mod on the item (or put there to try out). */
export interface Placed {
  key: string;
  side: Side;
  text: string;
  mod: CraftMod | null;
  /** Added in the helper, not by the item. */
  planned: boolean;
  crafted?: boolean;
  desecrated?: boolean;
  fractured?: boolean;
}

export type RowState =
  /** On the item. */
  | { kind: 'on' }
  /** Can be added. */
  | { kind: 'free' }
  /** Another mod of the item stands in its way. */
  | { kind: 'blocked'; by: string }
  /** The item's level is too low for every tier. */
  | { kind: 'level'; needs: number }
  /** Every place on its side is taken. */
  | { kind: 'full' }
  /** Works on a magic item, this one is rare. */
  | { kind: 'rare' }
  /** Works on a rare item, this one is not yet. */
  | { kind: 'early' }
  /** The item has not what the source needs. */
  | { kind: 'needs' }
  /** Not for an item that is there already. */
  | { kind: 'born' }
  /** The item has its one mod of this kind. */
  | { kind: 'single'; by: string }
  /** Nothing can be added to the item. */
  | { kind: 'locked' }
  /** Can come, but nothing that is on the item stays. */
  | { kind: 'reroll' };

/** Every tier of one mod from one source. */
export interface CraftRow {
  key: string;
  section: string;
  side: Side;
  /** The best tier first. */
  tiers: CraftMod[];
  /** All of the page that stand behind the tiers: it lists some twice, with other tags. */
  mods: CraftMod[];
  /** The tier to show, its place in `tiers`: the best one that can still come, or the one the item has. */
  best: number;
  state: RowState;
}

/** One stat with every source that gives it. */
export interface StatRow {
  key: string;
  side: Side;
  /** The ordinary roll first, then the page's order. */
  ways: CraftRow[];
  /** The way to show: the one the item has, else the first that can still come. */
  main: CraftRow;
}

export const reachable = (mod: CraftMod, item: CraftItem) => Boolean(item.rules[mod.section]?.certain) || mod.level <= item.itemLevel;

/** What the tiers the item's level allows weigh together: how often the line comes, against the others of its source and side. */
export const weigh = (tiers: readonly CraftMod[], item: CraftItem) =>
  tiers.reduce((sum, mod) => sum + (reachable(mod, item) ? (mod.weight ?? 0) : 0), 0);

const statKey = (mod: CraftMod) => `${mod.side}|${shape(mod.text)}`;
const rowKey = (mod: CraftMod) => `${mod.section}|${familyKey(mod)}|${statKey(mod)}`;
const meet = (a: readonly string[] | undefined, b: readonly string[] | undefined) => Boolean(a && b && a.some((v) => b.includes(v)));

/** Whether a mod on the item keeps every tier of another one off it. */
export const standsInWay = (mod: CraftMod, tiers: readonly CraftMod[]) =>
  meet(mod.families, tiers[0].families) || tiers.every((tier) => meet(mod.adds, tier.not));

/** "Can have up to 3 Crafted Modifiers" */
const MANY_CRAFTED = 'ItemGenerationCanHaveMultipleCraftedMods';
const MOST_CRAFTED = 3;

/** The mods on the item of the kind it has one of. */
export function ofKind(placed: readonly Placed[], kind: OneKind | undefined, rules: CraftItem['rules']): Placed[] {
  if (!kind) return [];
  return placed.filter((mod) =>
    // The item's text says which of its own are crafted or desecrated.
    mod.planned || kind === 'bloodmark' ? mod.mod && rules[mod.mod.section]?.one === kind : kind === 'crafted' ? mod.crafted : mod.desecrated,
  );
}

/** How many of the kind the item can have. */
export function mostOf(kind: OneKind, placed: readonly Placed[], item: Pick<CraftItem, 'moreCrafted'>): number {
  if (kind !== 'crafted') return 1;
  return (placed.some(({ mod }) => mod?.families.includes(MANY_CRAFTED)) ? MOST_CRAFTED : 1) + (item.moreCrafted ?? 0);
}

/** Cannot come as things are, but may be tried on, with a warning. */
export const isSoft = ({ kind }: RowState) => kind === 'single' || kind === 'full' || kind === 'rare';

function stateOf(tiers: CraftMod[], placed: Placed[], item: CraftItem): RowState {
  const [first] = tiers;
  // A source the site has added since: not known how, so not offered.
  const rule = item.rules[first.section] ?? { born: true };
  const key = rowKey(first);
  if (placed.some(({ mod }) => mod && rowKey(mod) === key)) return { kind: 'on' };
  if (item.locked) return { kind: 'locked' };
  const staying = rule.rerolls ? placed.filter(({ fractured }) => fractured) : placed;
  const blocker = staying.find(({ mod }) => mod && standsInWay(mod, tiers));
  if (blocker) return { kind: 'blocked', by: blocker.text };
  if (rule.born) return { kind: 'born' };
  if (rule.needs && !item.has.includes(rule.needs)) return { kind: 'needs' };
  if (!tiers.some((tier) => reachable(tier, item))) return { kind: 'level', needs: Math.min(...tiers.map((tier) => tier.level)) };
  if (rule.magicOnly && item.rare) return { kind: 'rare' };
  if (rule.rareOnly && !item.rare) return { kind: 'early' };
  const same = ofKind(staying, rule.one, item.rules);
  if (rule.one && same.length >= mostOf(rule.one, staying, item)) return { kind: 'single', by: same[0].text };
  const taken = staying.filter(({ side }) => side === first.side).length;
  if (rule.rerolls && staying.length < placed.length && taken < item.limits[first.side]) return { kind: 'reroll' };
  if (taken < item.limits[first.side]) return { kind: 'free' };
  return leaving(placed, first, item).length ? { kind: 'free' } : { kind: 'full' };
}

/**
 * The mods of the item one of which goes when `mod` comes: its source takes a modifier off. Only those without which
 * the new one fits: on a full side one of that side, and not one that gave the side its place.
 */
export function leaving(placed: readonly Placed[], mod: CraftMod, item: Pick<CraftItem, 'limits' | 'rules' | 'moreCrafted'>): Placed[] {
  const { limits, rules } = item;
  const removes = rules[mod.section]?.removes;
  if (!removes || (removes === 'full' && placed.length < limits[1] + limits[2])) return [];
  // With no place for one more of its kind, those keep it off: they are not what goes for it.
  const kind = rules[mod.section]?.one;
  const alike = ofKind(placed, kind, rules);
  const same = kind && alike.length >= mostOf(kind, placed, item) ? alike : [];
  const count = (side: Side) => placed.filter((other) => other.side === side).length;
  return placed.filter((goes) => {
    if (goes.fractured || same.includes(goes) || (removes === 'side' && goes.side !== mod.side)) return false;
    const gave = extraAffixes(goes.text);
    return ([1, 2] as const).every((side) => {
      const after = placed.filter((other) => other !== goes && other.side === side).length + Number(mod.side === side);
      // A side with too many already does not get more.
      return after <= limits[side] - gave[side] + Math.max(0, count(side) - limits[side]);
    });
  });
}

/** The rows of a page, one for each mod of each source, in its order. */
export function craftRows(page: CraftPage, placed: Placed[], item: CraftItem): CraftRow[] {
  const groups = new Map<string, CraftMod[]>();
  for (const mod of page.mods) {
    const key = rowKey(mod);
    const group = groups.get(key);
    if (group) group.push(mod);
    else groups.set(key, [mod]);
  }
  const rows = [...groups].map(([key, mods]): CraftRow => {
    // The site lists a few mods twice, sometimes one of them without its weight.
    const once = new Map<string, CraftMod>();
    for (const mod of mods) if (!once.get(modKey(mod))?.weight) once.set(modKey(mod), mod);
    // A named source stands on the page from its weakest grade up: the levels given there do not always follow the grade.
    // So do the others where the levels are the same, but for the ordinary mods.
    const { section } = mods[0];
    const listed = section === 'normal' ? [...once.values()] : [...once.values()].reverse();
    const tiers = item.rules[section]?.certain ? listed : listed.sort((a, b) => b.level - a.level);
    const own = tiers.findIndex((tier) => placed.some(({ mod }) => mod === tier || (mod && mods.includes(mod) && modKey(mod) === modKey(tier))));
    const best = own >= 0 ? own : Math.max(0, tiers.findIndex((tier) => reachable(tier, item)));
    return { key, section: mods[0].section, side: mods[0].side, tiers, mods, best, state: stateOf(tiers, placed, item) };
  });
  // "+(25-27) to Strength, Dexterity or Intelligence" of one essence is a mod for each of the three: one row, and
  // it can come while any of them can.
  const merged = new Map<string, CraftRow>();
  for (const row of rows) {
    const face = JSON.stringify([row.section, row.side, row.tiers.map(({ text, source }) => [text, source ?? row.key])]);
    const same = merged.get(face);
    if (!same || RANK[row.state.kind] < RANK[same.state.kind]) merged.set(face, row);
  }
  return [...merged.values()];
}

/** The tiers the item's level is too low for, "T1–T4", and the best one that can come, "T5/9". */
export function tierSpan(tiers: readonly CraftMod[], item: CraftItem): { first: number; lost: string | null; top: string | null } {
  const first = tiers.findIndex((mod) => reachable(mod, item));
  const closed = first < 0 ? tiers.length : first;
  return { first, lost: closed ? (closed > 1 ? `T1–T${closed}` : 'T1') : null, top: first < 0 ? null : `T${first + 1}/${tiers.length}` };
}

/** The state a stat shows: its ordinary way tells more than an essence that rolls the item anew. */
const RANK: Record<RowState['kind'], number> = {
  on: 0, free: 1, locked: 2, full: 3, single: 4, rare: 5, early: 6, level: 7, needs: 8, born: 9, blocked: 10, reroll: 11,
};

/** The rows by stat: what gives the same line stands in one. */
export function statRows(rows: readonly CraftRow[]): StatRow[] {
  const stats = new Map<string, CraftRow[]>();
  for (const row of rows) {
    const key = statKey(row.tiers[0]);
    const ways = stats.get(key);
    if (ways) ways.push(row);
    else stats.set(key, [row]);
  }
  return [...stats].map(([key, ways]) => ({ key, side: ways[0].side, ways, main: bestWay(ways)! }));
}

/** The way that is on the item or the easiest to get. */
export function bestWay(ways: readonly CraftRow[]): CraftRow | undefined {
  return ways.length ? ways.reduce((a, b) => (RANK[b.state.kind] < RANK[a.state.kind] ? b : a)) : undefined;
}

const modKey = ({ section, side, name, source, level, families, text }: CraftMod) => JSON.stringify([section, side, name, source, level, families, text]);

/** The same mod of another reading of the page. */
export function sameMod(page: CraftPage, mod: CraftMod): CraftMod | undefined {
  if (page.mods.includes(mod)) return mod;
  const key = modKey(mod);
  return page.mods.find((other) => other.side === mod.side && modKey(other) === key);
}
