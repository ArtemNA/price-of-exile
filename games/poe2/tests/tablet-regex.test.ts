// The stash search of Settings → Tablet mods: every piece is run, as the game runs it, over every text
// a tablet can show (tests/fixtures/tablet-lines.json, extracted from the game by
// scripts/tablet-tokens.mjs). It must find its own mod in every roll and nothing else.
import * as fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STASH_SEARCH_MAX_LENGTH } from '../src/app/constants';
import { withMapRollingEntry } from '../src/app/map-check/map-rolling-entry';
import { TABLETS } from '../src/app/tablets/tablet-mods';
import { modsOfRegex, savedTabletRegex, tabletRegex, TABLETS_GROUP } from '../src/app/tablets/tablet-regex';
import { TABLET_TOKENS } from '../src/app/tablets/tablet-tokens.data';

interface Lines {
  fixed: string[];
  prefixes: string[];
  suffixes: string[];
  mods: Array<{ affix: boolean; lines: string[] }>;
  rows: Record<string, string[]>;
}
const LINES: Record<string, Lines> = JSON.parse(fs.readFileSync('tests/fixtures/tablet-lines.json', 'utf8'));
const statIds = [...new Set(TABLETS.flatMap(({ mods }) => mods.map((mod) => mod.statId)))];
const words = (line: string) => line.replace(/[-+]?\d+(\.\d+)?(\([-\d.]+\))?/g, '#').toLowerCase();
const UNSCALABLE = ' — Unscalable Value';

/** The game's search: every quoted part is a regex that some line has to match. */
const finds = (search: string, item: string) => [...search.matchAll(/"([^"]*)"/g)].every(([, part]) => new RegExp(part, 'im').test(item));

describe.each(['en', 'ru'])('tablet regex, %s', (language) => {
  const { fixed, prefixes, suffixes, mods, rows } = LINES[language];
  const { bases, tokens: readable, short } = TABLET_TOKENS[language];
  const both = [readable, short];

  it('has a piece for every mod of the tiers and a name for every tablet', () => {
    for (const tokens of both) expect(statIds.filter((id) => !tokens[id])).toEqual([]);
    expect(TABLETS.filter(({ base }) => !bases[base])).toEqual([]);
  });

  it.each(both)('finds each mod in every roll', (tokens) => {
    for (const id of statIds) {
      expect(rows[id].length, id).toBeGreaterThan(0);
      for (const line of rows[id]) for (const end of ['', UNSCALABLE]) expect(new RegExp(tokens[id]!).test(line + end), `${tokens[id]} ⇢ ${line}${end}`).toBe(true);
    }
  });

  it.each(both)('finds nothing else a tablet can show', (tokens) => {
    const names = Object.values(bases).flatMap((base) => prefixes.flatMap((prefix) => suffixes.map((suffix) => `${prefix} ${base} ${suffix}`)));
    const texts = [...fixed, ...prefixes, ...suffixes, ...names].join('\n');
    for (const id of statIds) {
      const regex = new RegExp(tokens[id]!, 'im');
      expect(regex.exec(texts)?.[0], `${tokens[id]} in a name`).toBeUndefined();
      const own = new Set(rows[id]);
      const ownWords = new Set(rows[id].map(words));
      for (const { affix, lines } of mods)
        for (const line of lines) if (!own.has(line) && (affix || !ownWords.has(words(line)))) {
          expect(regex.test(line), `${tokens[id]} (${id}) also finds "${line}"`).toBe(false);
        }
    }
  });

  it('fits the game for every mod of the tiers S to C, tablet by tablet', () => {
    for (const { base, mods: all } of TABLETS) {
      const { text, tooLong } = tabletRegex(base, all.filter((mod) => mod.tier !== 'D').map((mod) => mod.statId), language);
      expect(text, base).not.toBe('');
      expect(tooLong, `${base} ${text.length}`).toBe(false);
    }
  });

  it('reads the marks back from the saved text', () => {
    for (const { base, mods: all } of TABLETS) {
      const ids = all.map((mod) => mod.statId);
      expect(modsOfRegex(tabletRegex(base, ids, language).text, ids, language)).toEqual(new Set(ids));
      expect(modsOfRegex(tabletRegex(base, ids.slice(2, 5), language).text, ids, language)).toEqual(new Set(ids.slice(2, 5)));
    }
  });
});

describe('tablet stash search', () => {
  const tablet = (base: string, ...lines: string[]) => ['Item Class: Tablet', 'Rarity: Rare', 'Dread Ledger', base, '{ Implicit Modifier }', '10 uses remaining', '{ Prefix Modifier "Breeding" (Tier: 1) }', ...lines].join('\n');
  const search = tabletRegex('Overseer Tablet', ['stat_588512487', 'stat_775597083'], 'en').text;

  it('finds a tablet with at least one of the mods, of that kind only', () => {
    expect(finds(search, tablet('Overseer Tablet', 'Map has 2(1-2) additional random Modifiers'))).toBe(true);
    expect(finds(search, tablet('Overseer Tablet', 'Map contains 2 additional Azmeri Spirits', '7(4-10)% increased Pack Size in Map'))).toBe(true);
    expect(finds(search, tablet('Overseer Tablet', 'Map contains 1 additional Azmeri Spirit'))).toBe(false);
    expect(finds(search, tablet('Ritual Tablet', 'Map has 2(1-2) additional random Modifiers'))).toBe(false);
  });

  it('is empty with no mods and too long with too many', () => {
    expect(tabletRegex('Overseer Tablet', [], 'en')).toEqual({ text: '', tooLong: false });
    const all = tabletRegex('Overseer Tablet', statIds, 'en');
    expect(all.text.length).toBeGreaterThan(STASH_SEARCH_MAX_LENGTH);
    expect(all.tooLong).toBe(true);
  });

  it('keeps one entry per tablet and leaves the other groups alone', () => {
    const put = (groups: ReturnType<typeof withMapRollingEntry>, base: string, text: string) => withMapRollingEntry(groups, base, text, [base], TABLETS_GROUP);
    const mine = [{ id: 1, title: 'Map rolling', enableHotkeys: true, entries: [{ id: 1, name: 'Ritual Tablet', text: 'mine', hotkey: null }] }];
    const groups = put(put(put(mine, 'Ritual Tablet', 'a'), 'Abyss Tablet', 'b'), 'Ritual Tablet', 'c');
    expect(groups[0]).toEqual(mine[0]);
    expect(groups[1].entries.map((e) => [e.name, e.text])).toEqual([['Ritual Tablet', 'c'], ['Abyss Tablet', 'b']]);
    expect(savedTabletRegex(groups, 'Ritual Tablet')).toBe('c');
    expect(savedTabletRegex(groups, 'Breach Tablet')).toBeUndefined();
  });
});
