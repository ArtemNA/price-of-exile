import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { unpackPage, type CraftData } from '@shared/craft/data';
import { craftRows, findMod, itemAffixes, type Placed } from '@shared/craft/pool';
import { parseClipboard } from '@/parser';
import { affixLimit, canCraftHelp, craftPageNames, isFinished, itemHas, SOURCE_RULES } from '../src/app/core/craft-pages';
import { loadGameDataFromDisk } from './game-data';

beforeAll(loadGameDataFromDisk);

const data = (lang: string) => JSON.parse(readFileSync(new URL(`../public/data/${lang}/craft-mods.json`, import.meta.url), 'utf8')) as CraftData;
const en = data('en');
const ru = data('ru');
const text = (name: string, dir = 'items') => readFileSync(new URL(`./fixtures/${dir}/${name}.txt`, import.meta.url), 'utf8');
const item = (name: string) => parseClipboard(text(name))._unsafeUnwrap();
const pageOf = (name: string) => {
  const found = craftPageNames(item(name)).find((page) => page in en.pages)!;
  return { found, page: unpackPage(en, found)! };
};

describe('the shipped modifiers', () => {
  it('are there for every kind of item in both languages', () => {
    const names = JSON.parse(readFileSync(new URL('../scripts/craft-pages.json', import.meta.url), 'utf8')) as string[];
    for (const { pages, mods } of [en, ru]) {
      expect(Object.keys(pages)).toEqual(names);
      for (const name of names) expect(new Set(pages[name].map((number) => mods[number].side)), name).toEqual(new Set([1, 2]));
    }
  });
});

describe('the sources', () => {
  it('have a rule each: without one all of it could be added', () => {
    expect(Object.keys(SOURCE_RULES).sort()).toEqual(en.sections.map(({ id }) => id).sort());
  });

  it('that need a rune find it on the item in both languages', () => {
    const stats = ['en', 'ru'].flatMap((lang) =>
      readFileSync(new URL(`../public/data/${lang}/stats.ndjson`, import.meta.url), 'utf8')
        .split('\n')
        .filter((line) => /"Can roll (?!Ring)/.test(line))
        .map((line) => (JSON.parse(line) as { matchers: Array<{ string: string }> }).matchers[0].string),
    );
    const found = stats.map((rawText) => itemHas({ rawText } as Parameters<typeof itemHas>[0]));
    expect(found.map((ids) => ids.length)).toEqual(Array(12).fill(1));
    expect(new Set(found.flat()).size).toBe(6);
  });
});

describe('the page of an item', () => {
  it.each([
    ['rare-ring', 'Rings', 3],
    ['jewel', 'Ruby', 2],
    ['charm', 'Charms', 1],
    ['rare-body-crafted-res', 'Body_Armours_str', 3],
    ['rare-amulet-melee', 'Amulets', 3],
    ['weapon', undefined, 3],
  ])('%s: %s', (name, page, limit) => {
    expect(canCraftHelp(item(name))).toBe(true);
    if (page) expect(pageOf(name).found).toBe(page);
    expect(affixLimit(item(name))).toBe(limit);
  });

  it.each(['unique', 'divine-orb', 'rune', 'waystone', 'uncut-gem'])('none for %s', (name) => expect(canCraftHelp(item(name))).toBe(false));

  it('is known for every item of the fixtures the helper opens on', () => {
    const files = readdirSync(new URL('./fixtures/items/', import.meta.url)).map((file) => file.replace('.txt', ''));
    const missing = files.filter((name) => {
      const parsed = parseClipboard(text(name));
      return parsed.isOk() && canCraftHelp(parsed.value) && !craftPageNames(parsed.value).some((page) => page in en.pages);
    });
    expect(missing).toEqual([]);
  });
});

describe('an item no craft works on any more', () => {
  it.each([['Sanctified', true], ['Unmodifiable', true], ['Corrupted', false]])('%s: %s', (line, finished) => {
    const item = parseClipboard(`${text('rare-ring').trimEnd()}\n--------\n${line}\n`)._unsafeUnwrap();
    expect(isFinished(item)).toBe(finished);
  });
});

describe('the mods of a real item', () => {
  const unknown = (rawText: string, page: Parameters<typeof findMod>[0]) => itemAffixes(rawText).filter((affix) => !findMod(page, affix)).map((affix) => affix.text);

  it('a tablet by its present name', () => {
    const tablet = parseClipboard(text('tablet').replace('Delirium Precursor Tablet', 'Delirium Tablet'))._unsafeUnwrap();
    expect([canCraftHelp(tablet), craftPageNames(tablet)[0], affixLimit(tablet)]).toEqual([true, 'Delirium_Tablet', 2]);
  });

  it('a mod of a former league, which its kind no longer gets, stays unknown', () => {
    expect(unknown(text('jewel'), pageOf('jewel').page)).toEqual(['3(2-4)% increased Attack Speed']);
  });

  it.each(['rare-ring', 'charm', 'rare-amulet-melee', 'rare-body-crafted-res', 'amulet-fractured-desecrated'])('are all found: %s', (name) => {
    expect(itemAffixes(text(name)).length).toBeGreaterThan(1);
    expect(unknown(text(name), pageOf(name).page)).toEqual([]);
  });

  it.each(['rare-ring-attack', 'rare-ring-life-res'])('are all found in Russian: %s', (name) => {
    expect(unknown(text(name, 'items-ru'), unpackPage(ru, 'Rings')!)).toEqual([]);
  });

  it('Mana Regeneration on a ring strikes it out as an essence and from the Genesis Tree', () => {
    const { page } = pageOf('rare-ring');
    const mod = findMod(page, { side: 2, name: 'of Joy', text: '25(20-29)% increased Mana Regeneration Rate' })!;
    const placed: Placed[] = [{ key: 'a', side: 2, text: mod.text, mod, planned: false }];
    const rows = craftRows(page, placed, { limits: { 1: 3, 2: 3 }, itemLevel: 80, rare: true, has: [], locked: false, rules: SOURCE_RULES }).filter(({ tiers }) => tiers[0].families.includes('ManaRegeneration'));
    expect(rows.map(({ section, state }) => [section, state.kind])).toEqual([
      ['normal', 'on'],
      ['breach_caster', 'blocked'],
      ['perfect_essence', 'blocked'],
    ]);
  });

  it('an altered bone adds an Otherworldly modifier to a rare ring, unless it has a desecrated one', () => {
    const { page } = pageOf('rare-ring');
    const bone = page.mods.find(({ section }) => section === 'desecrated')!;
    const states = (placed: Placed[]) =>
      new Set(craftRows(page, placed, { limits: { 1: 3, 2: 3 }, itemLevel: 80, rare: true, has: [], locked: false, rules: SOURCE_RULES }).filter(({ section }) => section === 'breach_otherworldly').map(({ state }) => state.kind));
    expect(states([])).toEqual(new Set(['free']));
    expect(states([{ key: 'a', side: bone.side, text: bone.text, mod: bone, planned: true }])).not.toContain('free');
  });

  it('an essence and an alloy share the one crafted modifier of a ring, and a bone still goes with them', () => {
    const { page } = pageOf('rare-ring');
    const essence = page.mods.find(({ section }) => section === 'essence')!;
    const alloy = page.mods.find(({ section, source }) => section === 'perfect_essence' && source?.includes('Alloy'))!;
    const states = (on: typeof essence, section: string) =>
      new Set(craftRows(page, [{ key: 'a', side: on.side, text: on.text, mod: on, planned: true }], { limits: { 1: 3, 2: 3 }, itemLevel: 80, rare: true, has: [], locked: false, rules: SOURCE_RULES })
        .filter((row) => row.section === section && !['on', 'blocked'].includes(row.state.kind)).map(({ state }) => state.kind));
    expect(states(essence, 'perfect_essence')).toEqual(new Set(['single']));
    expect(states(alloy, 'perfect_essence')).toEqual(new Set(['single']));
    expect(states(alloy, 'desecrated')).toEqual(new Set(['free']));
    expect(['essence', 'perfect_essence', 'liquid'].map((section) => SOURCE_RULES[section].one)).toEqual(['crafted', 'crafted', 'crafted']);
  });

  it('on a full rare jewel a liquid emotion still comes, on a rare ring a plain essence does not', () => {
    const states = (page: Parameters<typeof findMod>[0], limit: number, section: string) => {
      const own = page.mods.find((mod) => mod.side === 1 && mod.section === 'normal')!;
      const placed: Placed[] = [{ key: 'a', side: 1, text: own.text, mod: own, planned: false }];
      const item = { limits: { 1: limit, 2: limit }, itemLevel: 80, rare: true, has: [], locked: false, rules: SOURCE_RULES };
      return new Set(craftRows(page, placed, item).filter((row) => row.section === section && row.side === 1).map(({ state }) => state.kind));
    };
    expect(states(pageOf('jewel').page, 1, 'liquid')).toContain('free');
    expect(states(pageOf('jewel').page, 1, 'desecrated')).toEqual(new Set(['full']));
    expect(states(pageOf('rare-ring').page, 3, 'essence')).not.toContain('free');
  });
});
