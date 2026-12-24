import { signal } from '@angular/core';
import { ItemRarity, type ParsedItem } from '@/parser';
import type { StatFilter } from '../../lib/ee2/web/price-check/filters/interfaces';
import { DATA_PATH, NO_TIER_CATEGORIES } from '../constants';
import { tr } from '../core/i18n';

/**
 * Mod tiers from the game files (public/data/mod-tiers.json, built by the poe2-companion project's
 * `scripts/make-mod-tiers.mjs`; this lookup is ported from its `src/app/card/mod-tiers.ts`). For a
 * mod the item text names ("Crackling", Tier 7) on a given base: how many tiers its family has on
 * that kind of item, the best tier the item's level allows, and the tier above.
 * The game's "(Tier: N)" in the text is trusted; the roll ranges only choose between families that
 * share an affix name (local / global, one- / two-handed).
 */

/** [family, generation (1 prefix, 2 suffix), domain, level, spawn weights [[tag, weight]…], roll ranges, id] */
type Row = [number, number, number, number, Array<[number, number]>, Array<[number, number]>, string];

export interface ModTierData {
  tags: string[];
  rows: Row[];
  names: { en: Record<string, number[]>; ru: Record<string, number[]> };
  /** Base name (English) → [mod domain, tag indices]. */
  bases: Record<string, [number, number[]]>;
}

export interface NextTier {
  /** Affix name of the tier above (English, from the game's Mods table). */
  name: string;
  /** Item level it needs. */
  level: number;
  /** Its roll ranges, as the item text shows them. */
  ranges: Array<[number, number]>;
}

export interface TierInfo {
  /** The game's "(Tier: N)": 1 is the best. */
  current: number;
  /** The tier above this one on this kind of item; absent at tier 1. */
  next?: NextTier;
  /** Tiers of this mod family that can roll on this kind of item. */
  count: number;
  /** The best tier this item level allows (never worse than the current one). */
  bestAtLevel: number;
}

export interface TierQuery {
  name: string;
  side: 'prefix' | 'suffix';
  tier: number;
  /** English base name (EE2 `info.refName`). */
  base: string;
  itemLevel: number;
  /** The mod's roll ranges from the text, to choose between families sharing a name. */
  ranges: Array<[number, number]>;
}

/** The weight of a row on a base: the first of the row's spawn tags the base has decides. */
function weightOn(row: Row, baseTags: ReadonlySet<number>): number {
  for (const [tag, weight] of row[4]) if (baseTags.has(tag)) return weight;
  return 0;
}

/** How far the text's ranges are from a row's (0 = the same); the game stores some ×10 or ×100. */
function rangeDistance(row: Row, ranges: Array<[number, number]>): number {
  let total = 0;
  for (const [a, b] of ranges) {
    let best = Infinity;
    for (const [x, y] of row[5]) {
      for (const scale of [1, 10, 100]) best = Math.min(best, Math.abs(x / scale - a) + Math.abs(y / scale - b));
    }
    total += best;
  }
  return total;
}

/** The rows with this affix name and side that can roll on the base, and the base's tags. */
function candidates(data: ModTierData, q: Omit<TierQuery, 'tier' | 'itemLevel'>): { rows: Row[]; baseTags: Set<number> } | null {
  const base = data.bases[q.base];
  if (!base) return null;
  const [domain, tagList] = base;
  const baseTags = new Set(tagList);
  const generation = q.side === 'prefix' ? 1 : 2;
  const ids = data.names.en[q.name] ?? data.names.ru[q.name] ?? [];
  const rows = ids.map((i) => data.rows[i]).filter((r) => r[1] === generation && r[2] === domain && weightOn(r, baseTags) > 0);
  return rows.length ? { rows, baseTags } : null;
}

/** The family of a row on the base, best tier (highest level) first. */
function familyOf(data: ModTierData, chosen: Row, baseTags: ReadonlySet<number>): Row[] {
  return data.rows.filter((r) => r[0] === chosen[0] && weightOn(r, baseTags) > 0).sort((a, b) => b[3] - a[3]);
}

/** Families sharing the name: the closest ranges win. */
function closest(rows: Row[], ranges: Array<[number, number]>): Row {
  return rows.reduce((a, b) => (rangeDistance(b, ranges) < rangeDistance(a, ranges) ? b : a));
}

export function lookupTier(data: ModTierData, q: TierQuery): TierInfo | null {
  const found = candidates(data, q);
  if (!found) return null;
  const chosen = closest(found.rows, q.ranges);
  const family = familyOf(data, chosen, found.baseTags);
  const levels = family.map((r) => r[3]);
  const count = Math.max(levels.length, q.tier);
  const firstAllowed = levels.findIndex((level) => level <= q.itemLevel);
  const bestAtLevel = firstAllowed < 0 ? count : Math.min(firstAllowed + 1, q.tier);
  // The tier above: one place higher in the family, scaled the way the text shows the ranges.
  const above = q.tier >= 2 ? family[q.tier - 2] : undefined;
  const next = above ? nextTier(data, above, chosen, q.ranges) : undefined;
  return { current: q.tier, count, bestAtLevel, ...(next ? { next } : {}) };
}

/**
 * For checks: the tier our data gives the row closest to the text's ranges (its place in the
 * family on this base), or null when the data has no such affix on the base.
 */
export function dataTier(data: ModTierData, q: Omit<TierQuery, 'tier' | 'itemLevel'>): number | null {
  const found = candidates(data, q);
  if (!found) return null;
  const chosen = closest(found.rows, q.ranges);
  return familyOf(data, chosen, found.baseTags).indexOf(chosen) + 1;
}

/** English name of a row: the names map points at it. */
function rowName(data: ModTierData, row: Row): string {
  let names = rowNames.get(data);
  if (!names) {
    names = new Map();
    for (const [name, ids] of Object.entries(data.names.en)) for (const id of ids) if (!names.has(data.rows[id])) names.set(data.rows[id], name);
    rowNames.set(data, names);
  }
  return names.get(row) ?? row[6];
}

/** English name of each row, built once per data set. */
const rowNames = new WeakMap<ModTierData, Map<Row, string>>();

/** The game stores some rolls ×10 or ×100: the scale that brings the chosen row's ranges to the text's. */
function textScale(chosen: Row, ranges: Array<[number, number]>): number {
  const first = chosen[5][0];
  const shown = ranges[0];
  if (!first || !shown) return 1;
  return [1, 10, 100].reduce((best, s) => (Math.abs(first[0] / s - shown[0]) < Math.abs(first[0] / best - shown[0]) ? s : best), 1);
}

function nextTier(data: ModTierData, above: Row, chosen: Row, ranges: Array<[number, number]>): NextTier {
  const scale = textScale(chosen, ranges);
  return { name: rowName(data, above), level: above[3], ranges: above[5].map(([a, b]) => [a / scale, b / scale] as [number, number]) };
}

/** One affix block of the advanced item text (Ctrl+Alt+C). */
export interface TextAffix {
  name: string;
  side: 'prefix' | 'suffix';
  tier: number;
  /** The "(min-max)" ranges of its lines, in order. */
  ranges: Array<[number, number]>;
}

/** `{ Prefix Modifier "Crackling" (Tier: 7) — Damage }`, `{ Префикс "Пылающий" (Уровень: 5) }`. */
const HEADER = /^\{ (.*?)(?: "([^"]+)")?(?: \((?:Tier|Уровень|Rank|Ранг): (\d+)[^)]*\))?(?: — ([^}]*))? \}$/;
const NUMBER_RANGE = /(-?\d+(?:\.\d+)?)\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g;

/**
 * The prefix and suffix blocks of the item text with a name and a tier. EE2's parsed rolls merge
 * "Adds 1(1-4) to 50(46-66)" into one roll, so the ranges are read from the text itself.
 */
export function textAffixes(rawText: string): TextAffix[] {
  const out: TextAffix[] = [];
  let current: TextAffix | null = null;
  for (const raw of rawText.replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    const header = HEADER.exec(line);
    if (header) {
      const head = header[1];
      const side = /Prefix|Префикс/.test(head) ? 'prefix' : /Suffix|Суффикс/.test(head) ? 'suffix' : undefined;
      current = side && header[2] && header[3] ? { name: header[2], side, tier: Number(header[3]), ranges: [] } : null;
      if (current) out.push(current);
      continue;
    }
    if (!current) continue;
    if (!line || line.startsWith('--------')) {
      current = null;
      continue;
    }
    for (const [, , min, max] of line.matchAll(NUMBER_RANGE)) current.ranges.push([Number(min), Number(max)]);
  }
  return out;
}

/** The data, once loaded; null before (and when it failed to load). */
export const modTiers = signal<ModTierData | null>(null);
let loading: Promise<void> | undefined;

/** Loads public/data/mod-tiers.json once, on the first tier tip asked for. */
export function loadModTiers(): Promise<void> {
  loading ??= fetch(new URL(`${DATA_PATH}/mod-tiers.json`, document.baseURI).href)
    .then((r) => (r.ok ? (r.json() as Promise<ModTierData>) : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((data) => modTiers.set(data))
    // Not retried: the tip is asked for on every render, a failing file would be fetched in a loop.
    .catch((err) => console.error('Loading mod tiers failed', err));
  return loading;
}

/** Tests: the data read from disk. */
export function setModTiers(data: ModTierData | null): void {
  modTiers.set(data);
}

/** "33–60", "1–4 / 46–66": the ranges as the tip shows them. */
function rangeText(ranges: Array<[number, number]>): string {
  const num = (n: number) => String(Math.round(n * 100) / 100);
  return ranges.map(([a, b]) => (a === b ? num(a) : `${num(a)}–${num(b)}`)).join(' / ');
}

/**
 * The tier tip of a mod row: "Next tier: Reliable 33–60 · item level 13+ · 8 tiers", and "Top tier
 * at item level 64" first when the item's level allows nothing better. The best tier among the
 * row's prefix / suffix sources decides; null for rows without one, uniques and the data unknown.
 */
export function tierTip(filter: StatFilter, item: ParsedItem, data: ModTierData | null): string | null {
  if (!data || item.rarity === ItemRarity.Unique) return null;
  if (item.category && NO_TIER_CATEGORIES.includes(item.category)) return null;
  // The template asks for it on every check of every row: worked out once per item and filter.
  let tips = tipCache.get(item);
  if (!tips || tipCacheData.get(item) !== data) {
    tips = new Map();
    tipCache.set(item, tips);
    tipCacheData.set(item, data);
  }
  if (!tips.has(filter)) tips.set(filter, workOutTip(filter, item, data));
  return tips.get(filter)!;
}

const tipCache = new WeakMap<ParsedItem, Map<StatFilter, string | null>>();
const tipCacheData = new WeakMap<ParsedItem, ModTierData>();
const affixCache = new WeakMap<ParsedItem, ReturnType<typeof textAffixes>>();

function workOutTip(filter: StatFilter, item: ParsedItem, data: ModTierData): string | null {
  let affixes = affixCache.get(item);
  if (!affixes) affixCache.set(item, (affixes = textAffixes(item.rawText)));
  let best: TierInfo | null = null;
  for (const { modifier } of filter.sources) {
    const { name, tier, generation } = modifier.info;
    if (!name || !tier || (generation !== 'prefix' && generation !== 'suffix')) continue;
    const text = affixes.find((a) => a.name === name && a.tier === tier && a.side === generation);
    // Without the mod's own line (another client language, an odd copy) the ranges cannot choose
    // between families of the same name: no tip rather than a guess.
    if (!text) continue;
    const info = lookupTier(data, { name, side: generation, tier, base: item.info.refName, itemLevel: item.itemLevel ?? 100, ranges: text.ranges });
    if (info && (!best || info.current < best.current)) best = info;
  }
  if (!best) return null;
  const lines: string[] = [];
  if (best.current <= best.bestAtLevel && item.itemLevel != null) lines.push(tr('Top tier at item level {0}', item.itemLevel));
  if (best.next) lines.push(tr('Next tier: {0} {1} · item level {2}+ · {3} tiers', best.next.name, rangeText(best.next.ranges), best.next.level, best.count));
  return lines.length ? lines.join('\n') : null;
}
