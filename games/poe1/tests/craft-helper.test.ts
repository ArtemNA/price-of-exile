import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { unpackPage, type CraftData } from '@shared/craft/data';
import { craftRows, findMod, itemAffixes, type Placed } from '@shared/craft/pool';
import { parseClipboard } from '@/parser';
import { affixLimit, canCraftHelp, craftPageNames, itemHas, SOURCE_RULES } from '../src/app/core/craft-pages';
import { loadGameDataFromDisk } from './game-data';
import { RARE_RING } from './items';

beforeAll(loadGameDataFromDisk);

const data = (lang: string) => JSON.parse(readFileSync(new URL(`../public/data/${lang}/craft-mods.json`, import.meta.url), 'utf8')) as CraftData;
const en = data('en');
const ru = data('ru');
const text = (name: string) => readFileSync(new URL(`./fixtures/items/${name}.txt`, import.meta.url), 'utf8');
const parse = (raw: string) => parseClipboard(raw)._unsafeUnwrap();

describe('the shipped modifiers', () => {
  it('are there for every kind of item in both languages', () => {
    const names = JSON.parse(readFileSync(new URL('../scripts/craft-pages.json', import.meta.url), 'utf8')) as string[];
    for (const { pages, mods } of [en, ru]) {
      expect(Object.keys(pages)).toEqual(names);
      for (const name of names) expect(new Set(pages[name].map((number) => mods[number].side)), name).toEqual(new Set([1, 2]));
    }
  });

  it('have a rule for each of their sources: without one all of it could be added', () => {
    expect(Object.keys(SOURCE_RULES).sort()).toEqual(en.sections.map(({ id }) => id).sort());
  });
});

describe('the page of an item', () => {
  it.each([
    ['rare-axe', 'Two_Hand_Axes', 3],
    ['rare-amulet-anointed', 'Amulets', 3],
    ['rare-ring-corrupted', 'Rings', 3],
  ])('%s: %s', (name, page, limit) => {
    const item = parse(text(name));
    expect([canCraftHelp(item), craftPageNames(item), affixLimit(item)]).toEqual([true, [page], limit]);
  });

  it.each(['unique-sword', 'currency-chaos', 'gem-arc', 'rare-map'])('none for %s', (name) => expect(canCraftHelp(parse(text(name)))).toBe(false));

  it('is known for every item of the fixtures the helper opens on', () => {
    const missing = readdirSync(new URL('./fixtures/items/', import.meta.url)).filter((file) => {
      const parsed = parseClipboard(text(file.replace('.txt', '')));
      return parsed.isOk() && canCraftHelp(parsed.value) && !craftPageNames(parsed.value).some((page) => page in en.pages);
    });
    expect(missing).toEqual([]);
  });
});

describe('the mods of a real item', () => {
  const page = unpackPage(en, 'Rings')!;
  const placed: () => Placed[] = () => itemAffixes(RARE_RING).map((affix, i) => ({ key: `${i}`, ...affix, mod: findMod(page, affix), planned: false }));
  const states = (raw: string) => {
    const item = { limits: { 1: 3, 2: 3 }, itemLevel: 84, rare: true, has: itemHas(parse(raw)), locked: false, rules: SOURCE_RULES };
    const kinds: Record<string, Set<string>> = {};
    for (const row of craftRows(page, placed(), item)) (kinds[`${row.section} ${row.side}`] ??= new Set()).add(row.state.kind);
    return kinds;
  };

  it('are all found', () => {
    expect(placed().map(({ mod }) => mod?.families)).toEqual([['IncreasedLife'], ['FireResistance'], ['LightningResistance'], ['Dexterity']]);
  });

  it('a full side takes nothing from the bench, an essence rolls the item anew', () => {
    const kinds = states(RARE_RING);
    expect(kinds['master 2']).not.toContain('free');
    expect(kinds['master 1']).toContain('free');
    // Its orb takes a modifier off.
    expect(kinds['veiled 2']).toContain('free');
    expect(kinds['essence 2']).toEqual(new Set(['reroll']));
    expect(kinds['hunter 1']).toEqual(new Set(['needs']));
  });

  it('a second bench mod does not come, with a free place as well', () => {
    const bench = page.mods.find(({ section, side }) => section === 'master' && side === 1)!;
    const on: Placed[] = [{ key: 'a', side: 1, text: bench.text, mod: bench, planned: true }];
    const item = { limits: { 1: 3, 2: 3 }, itemLevel: 84, rare: true, has: [], locked: false, rules: SOURCE_RULES } as const;
    const kinds = (placed: Placed[], more = 0) => new Set(craftRows(page, placed, { ...item, moreCrafted: more }).filter(({ section, side }) => section === 'master' && side === 2).map(({ state }) => state.kind));
    expect(kinds([])).toEqual(new Set(['free']));
    expect(kinds(on)).not.toContain('free');
    expect(kinds(on)).toContain('single');
    // An enchantment allows one more.
    expect(kinds(on, 1)).toContain('free');
  });

  it('an influence opens its mods', () => {
    expect(states(`${RARE_RING}--------\nHunter Item\n`)['hunter 1']).toContain('free');
  });
});
