// The refresh of the tablet tiers (scripts/tablet-tiers.mjs) on made-up listings.
import * as fs from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error a script without types
import { keyOf, mergeTiers, modEffects, readListings, readPickle, readTiers, writeTiers } from '../scripts/tablet-tiers.mjs';
import { TABLET_TIERS, TABLET_TIERS_DATE } from '../src/app/tablets/tablet-tiers.data';

type Row = [string, string, string, string, string?];

// Just enough of the pickle format to write what the script reads.
const str = (text: string) => Buffer.concat([Buffer.from([0x8c, Buffer.byteLength(text)]), Buffer.from(text)]);
const int = (n: number) => { const b = Buffer.alloc(5); b[0] = 0x4a; b.writeInt32LE(n, 1); return b; };
const op = (...codes: number[]) => Buffer.from(codes);
const named = (module: string, name: string) => Buffer.concat([str(module), str(name), op(0x93)]);
function array(shape: number[], values: number[]) {
  const data = Buffer.alloc(values.length * 4);
  values.forEach((v, i) => data.writeFloatLE(v, i * 4));
  const length = Buffer.alloc(5);
  length[0] = 0x42;
  length.writeUInt32LE(data.length, 1);
  return Buffer.concat([
    named('numpy._core.multiarray', '_reconstruct'), op(0x29, 0x52),
    op(0x28), int(1), op(0x28), ...shape.map(int), op(0x74),
    named('numpy', 'dtype'), str('f4'), op(0x89, 0x88, 0x87, 0x52), op(0x89), length, data, op(0x74), op(0x62),
  ]);
}
const pickle = (...body: Buffer[]) => Buffer.concat([op(0x80, 4), ...body, op(0x2e)]);
const bundle = (names: string[], table: number[][], prices: number[]) =>
  pickle(op(0x7d, 0x28), str('feature_cols'), op(0x5d, 0x28), ...names.map(str), op(0x65),
    str('X_all'), array([table.length, names.length], table.flat()), str('model_price'), array([prices.length], prices), op(0x75));

/** Every pair of a prefix and a suffix, ten times: the price is the product of what the two are worth. */
function market(worth: Record<string, number>, prefixes: string[], suffixes: string[]) {
  const mods = [...prefixes, ...suffixes];
  const listings = Array.from({ length: 10 }, () => prefixes.flatMap((p) => suffixes.map((s) => [p, s]))).flat();
  return bundle(
    ['remaining_uses', ...mods],
    listings.map((pair) => [10, ...mods.map((mod) => (pair.includes(mod) ? 1 : 0))]),
    listings.map(([p, s]) => 5 * worth[p]! * worth[s]!),
  );
}

describe('refresh of the tablet tiers', () => {
  it('reads the listings as data and runs nothing the file names', () => {
    const { names, listings } = readListings(bundle(['remaining_uses', 'a mod'], [[10, 1], [7, 0]], [20, 5]));
    expect(names).toEqual(['remaining_uses', 'a mod']);
    expect(listings).toEqual([{ price: 20, uses: 10, values: [0, 1] }, { price: 5, uses: 7, values: [0, 0] }]);
    expect(readPickle(pickle(named('os', 'system'), str('calc'), op(0x85, 0x52)))).toMatchObject({ name: 'os.system', args: ['calc'] });
    expect(() => readPickle(op(0x80, 4, 0xff))).toThrow('Unknown pickle instruction');
    expect(() => readPickle(op(0x80, 4, 0x8c, 9, 0x41))).toThrow('cut short');
  });

  it('finds what each mod is worth from tablets that carry several', () => {
    const [p, s] = [['p1', 'p2', 'p3', 'p4', 'p5'], ['s1', 's2', 's3', 's4', 's5']].map((names) => names.map((n) => `mod ${'abcdefghij'[(n[0] === 'p' ? 0 : 5) + Number(n[1]) - 1]}`)) as [string[], string[]];
    const worth = Object.fromEntries([...p, ...s].map((mod) => [mod, 1]));
    worth[p[0]!] = 10;
    worth[s[0]!] = 4;
    worth[s[1]!] = 0.5;
    const rows: Row[] = [...p.map((text): Row => [text, 'P', text, 'D']), ...s.map((text): Row => [text, 'S', text, 'D'])];
    const effects = modEffects(rows, readListings(market(worth, p, s)));
    expect(effects.map((e: { listings: number }) => e.listings)).toEqual(Array(10).fill(50));
    const tiers = Object.fromEntries(mergeTiers(rows, effects).map((row: Row) => [row[0], row[3]]));
    expect(tiers).toEqual({ ...Object.fromEntries([...p, ...s].map((mod) => [mod, 'D'])), [p[0]!]: 'S', [s[0]!]: 'A' });
  });

  it('moves mods into S and A from any tier, out of them to their tier, and leaves the rest alone', () => {
    const cases: Array<[tier: string, unsure: '?' | undefined, ratio: number, listings: number, expected: string]> = [
      // Up, from every lower tier.
      ['D', undefined, 9, 100, 'S'], ['C', undefined, 3.5, 100, 'A'], ['B', '?', 6, 100, 'S'],
      // Down, to every lower tier.
      ['S', undefined, 2, 100, 'B'], ['A', undefined, 1.2, 100, 'C'], ['S', '?', 0.7, 100, 'D'],
      // Between the two, and a guess confirmed.
      ['S', undefined, 4, 100, 'A'], ['A', '?', 4, 100, 'A'],
      // Neither here nor there.
      ['D', undefined, 2.9, 100, 'D'], ['B', '?', 0.5, 100, 'B?'], ['C', undefined, 1.6, 100, 'C'],
      // Too few listings, or none, say nothing.
      ['S', undefined, 1, 29, 'S'], ['D', undefined, 9, 29, 'D'], ['A', '?', 1, 0, 'A?'], ['D', undefined, 9, 30, 'S'],
    ];
    const rows = cases.map(([tier, unsure], i) => [`stat_${i}`, 'P', `mod ${i}`, tier, ...(unsure ? [unsure] : [])]);
    const merged = mergeTiers(rows, cases.map(([, , ratio, listings]) => ({ ratio, listings })));
    expect(merged.map((row: Row) => row.slice(3).join(''))).toEqual(cases.map((c) => c[4]));
  });

  it('matches a mod of ours with its name there, one or many, and keeps "2 additional Shrines" a mod of its own', () => {
    expect(keyOf('Expeditions have +40% Surpassing chance to contain an additional Verisium Remnant')).toBe(keyOf('expeditions have +#% surpassing chance to contain an additional verisium remnant'));
    expect(keyOf('Ritual Altars in Map allow rerolling Favours 3 additional times')).toBe(keyOf('ritual altars in map allow rerolling favours an additional time'));
    expect(keyOf('Map contains 2 additional Shrines')).not.toBe(keyOf('Map contains an additional Shrine'));
    for (const rows of Object.values(TABLET_TIERS)) expect(new Set(rows.map((row) => keyOf(row[2]))).size).toBe(rows.length);
  });

  it('writes the file it reads', () => {
    const source = fs.readFileSync(new URL('../src/app/tablets/tablet-tiers.data.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    expect(readTiers(source)).toEqual(TABLET_TIERS);
    expect(writeTiers(source, readTiers(source), TABLET_TIERS_DATE)).toBe(source);
    expect(writeTiers(source, readTiers(source), '2027-01-31')).toContain("TABLET_TIERS_DATE = '2027-01-31'");
  });
});
