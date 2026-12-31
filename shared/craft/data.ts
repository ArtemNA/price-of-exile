import type { CraftMod, CraftPage, CraftSection } from './page.ts';

/**
 * The modifiers that ship with the app: public/data/<lang>/craft-mods.json, built by scripts/craft-mods.mjs.
 * The pages of a site share most of their mods (every body armour has the same essences), so each mod is
 * stored once and a page lists the numbers of its own.
 */
export interface CraftData {
  /** When the site was read, "2026-12-31". */
  date: string;
  sections: CraftSection[];
  mods: CraftMod[];
  pages: Record<string, number[]>;
}

export function packPages(date: string, pages: Record<string, CraftPage>): CraftData {
  const data: CraftData = { date, sections: [], mods: [], pages: {} };
  const numbers = new Map<string, number>();
  for (const [name, page] of Object.entries(pages)) {
    for (const section of page.sections) if (!data.sections.some(({ id }) => id === section.id)) data.sections.push(section);
    data.pages[name] = page.mods.map((mod) => {
      const key = JSON.stringify(mod);
      let number = numbers.get(key);
      if (number === undefined) {
        number = data.mods.push(mod) - 1;
        numbers.set(key, number);
      }
      return number;
    });
  }
  return data;
}

export function unpackPage(data: CraftData, name: string): CraftPage | null {
  if (!Object.hasOwn(data.pages, name)) return null;
  const mods = data.pages[name].map((number) => data.mods[number]);
  const used = new Set(mods.map((mod) => mod.section));
  return { sections: data.sections.filter(({ id }) => used.has(id)), mods };
}

/** What a page must not lose: a site that changes its form drops one of these without an error. */
const PARTS: Array<(mod: CraftMod) => unknown> = [() => true, (mod) => mod.level > 1, (mod) => mod.weight, (mod) => mod.families.length, (mod) => mod.tags, (mod) => mod.adds, (mod) => mod.not, (mod) => mod.removes, (mod) => mod.source];

/** A page read later stands in for ours only when it still looks like one, in each of its sources and parts. */
export function isPlausible(fresh: CraftPage, ours: CraftPage): boolean {
  const sections = [...new Set(ours.mods.map((mod) => mod.section))].map((id) => (mod: CraftMod) => mod.section === id);
  const count = (page: CraftPage, part: (mod: CraftMod) => unknown) => page.mods.filter(part).length;
  return [...PARTS, ...sections].every((part) => count(fresh, part) >= Math.floor(count(ours, part) / 2));
}
