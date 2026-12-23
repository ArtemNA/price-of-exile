// Item check: links to item databases, stash search text and weapon DPS.
// Port of APT `item-check/hotkeyable-actions.ts` and the DPS part of `ItemInfo.vue`.

import type { ParsedItem } from '@/parser';
import { getPropQuality, propAt20Quality, QUALITY_STATS } from '@/parser/calc-q20';
import { CRAFT_OF_EXILE_SITE, DEFAULT_LANG, FILTERBLADE_SITE, Lang, POE_WIKI_SITE, POEDB_LANGS, POEDB_SITE } from '../constants';
import { poedbPath } from './poedb-pages';

export function wikiUrl(item: ParsedItem): string {
  // APT passes the raw name to window.open; the opener plugin needs a valid URL.
  return `${POE_WIKI_SITE}/${encodeURIComponent(item.info.refName.replaceAll(' ', '_'))}`;
}

export function poedbUrl(item: ParsedItem, lang: Lang = DEFAULT_LANG): string {
  return `${POEDB_SITE}/${POEDB_LANGS[lang]}/${poedbPath(item)}`;
}

export function craftOfExileUrl(item: ParsedItem): string {
  return `${CRAFT_OF_EXILE_SITE}/?game=poe1&eimport=${encodeURIComponent(item.rawText)}`;
}

/** Craft of Exile only makes sense for bases that can still be crafted on. */
export function canCraftOfExile(item: ParsedItem): boolean {
  return Boolean(item.info.craftable) && !item.isCorrupted && !item.isMirrored;
}

/** FilterBlade shows the item as the user's own loot filter there does (EE2 `openFilterBlade`). */
export function filterBladeUrl(item: ParsedItem): string {
  return `${FILTERBLADE_SITE}/?game=Poe1&importItem=${encodeURIComponent(item.rawText)}`;
}

/** A site that knows the item: `short` for a narrow button, `title` an English text for `tr`. */
export interface ItemLink {
  id: 'wiki' | 'poedb' | 'craft-of-exile' | 'filterblade';
  short: string;
  title: string;
  url: string;
}

/** The item's links in the price check; Craft of Exile only for what can be crafted on. */
export function itemLinks(item: ParsedItem, lang: Lang = DEFAULT_LANG): ItemLink[] {
  return [
    { id: 'wiki', short: 'Wiki', title: 'Open on poewiki.net', url: wikiUrl(item) },
    { id: 'poedb', short: 'PoEDB', title: 'Open on poedb.tw', url: poedbUrl(item, lang) },
    ...(canCraftOfExile(item) ? [{ id: 'craft-of-exile', short: 'Craft', title: 'Open in Craft of Exile', url: craftOfExileUrl(item) } as const] : []),
    { id: 'filterblade', short: 'Filter', title: 'Open in FilterBlade', url: filterBladeUrl(item) },
  ];
}

/** Stash search text: the item name in quotes, matched as a phrase by the game. */
export function stashSearchText(item: ParsedItem): string {
  return JSON.stringify(item.info.name);
}

export interface WeaponDps {
  /** At the item's current quality. */
  phys: number;
  elem: number;
  total: number;
  /** At 20 % quality, as the price check filters and the trade site count it; only when it is higher. */
  q20?: { phys: number; total: number };
}

export function weaponDps(item: ParsedItem): WeaponDps | null {
  if (!item.weaponAS) return null;
  const phys = Math.round(item.weaponAS * (item.weaponPHYSICAL ?? 0));
  const elem = Math.round(item.weaponAS * (item.weaponELEMENTAL ?? 0));
  const dps: WeaponDps = { phys, elem, total: phys + elem };
  // Quality raises physical damage only (APT `weaponProps`).
  if (item.weaponPHYSICAL && getPropQuality(item) < 20) {
    const physQ20 = propAt20Quality(item.weaponPHYSICAL, QUALITY_STATS.PHYSICAL_DAMAGE, undefined, item).roll.value;
    // Truncated like the filter values (APT `roundRoll`), so both show the same numbers.
    const physDps = item.weaponAS * physQ20;
    const q20 = { phys: Math.trunc(physDps), total: Math.trunc(physDps + item.weaponAS * (item.weaponELEMENTAL ?? 0)) };
    if (q20.phys > phys) dps.q20 = q20;
  }
  return dps;
}
