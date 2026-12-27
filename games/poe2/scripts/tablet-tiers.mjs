// Refreshes the tiers of src/app/tablets/tablet-tiers.data.ts from the listings StashSage publishes with its
// releases (https://github.com/rheinze08/StashSage, MIT). Run it now and then, from games/poe2:
//
//   node scripts/tablet-tiers.mjs [folder with the downloaded files]
//
// Its data is sure only about the dearest mods, so it decides who is S or A: a mod of any tier that reaches S or A
// there moves up, a mod that is S or A here and not there drops to the tier it has there (B, C or D). Mods that are
// neither here nor there, and mods with too few listings, keep their tiers.
//
// Only the tiers are written here: no listing, price or file of StashSage goes into the repository.
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RELEASE = 'https://api.github.com/repos/rheinze08/StashSage/releases/latest';
const DATA_FILE = fileURLToPath(new URL('../src/app/tablets/tablet-tiers.data.ts', import.meta.url));
/** Price of a tablet with the mod against one with a middling mod in its place. */
const TIER_FROM = [['S', 6], ['A', 3], ['B', 1.5], ['C', 1.1], ['D', 0]];
/** Fewer listings with the mod say too little. */
const MIN_LISTINGS = 30;
/** Pulls the effects of rare mods towards none. */
const RIDGE = 3;

export const tierOf = (ratio) => TIER_FROM.find(([, from]) => ratio >= from)[0];
const isTop = (tier) => tier === 'S' || tier === 'A';

/** What stands in for any class or function a pickle names: nothing of the file is ever run. */
class Inert {
  constructor(name, args) {
    this.name = name;
    this.args = args;
  }
}

/** Reads a Python pickle as plain data; an instruction it does not know is an error. */
export function readPickle(bytes) {
  const MARK = Symbol('mark');
  const stack = [];
  const memo = [];
  let at = 0;
  const skip = (n) => {
    if (at + n > bytes.length) throw new Error('The pickle is cut short');
    return (at += n) - n;
  };
  const text = (n) => bytes.toString('utf8', skip(n), at);
  const raw = (n) => bytes.subarray(skip(n), at);
  const size64 = () => Number(bytes.readBigUInt64LE(skip(8)));
  const toMark = () => {
    const from = stack.lastIndexOf(MARK);
    if (from < 0) throw new Error('No mark in the pickle');
    return stack.splice(from).slice(1);
  };
  const put = (dict, items) => {
    if (dict instanceof Map) for (let i = 0; i < items.length; i += 2) dict.set(items[i], items[i + 1]);
  };
  const make = () => {
    const args = stack.pop();
    stack.push(new Inert(stack.pop()?.name, args));
  };
  for (;;) {
    const code = bytes[skip(1)];
    switch (code) {
      case 0x80: skip(1); break; // PROTO
      case 0x95: skip(8); break; // FRAME
      case 0x94: memo.push(stack.at(-1)); break; // MEMOIZE
      case 0x68: stack.push(memo[bytes[skip(1)]]); break; // BINGET
      case 0x6a: stack.push(memo[bytes.readUInt32LE(skip(4))]); break; // LONG_BINGET
      case 0x28: stack.push(MARK); break;
      case 0x30: stack.pop(); break;
      case 0x4e: stack.push(null); break;
      case 0x88: stack.push(true); break;
      case 0x89: stack.push(false); break;
      case 0x4a: stack.push(bytes.readInt32LE(skip(4))); break;
      case 0x4b: stack.push(bytes[skip(1)]); break;
      case 0x4d: stack.push(bytes.readUInt16LE(skip(2))); break;
      case 0x8a: { // LONG1
        const n = bytes[skip(1)];
        stack.push(n ? Number(BigInt.asIntN(n * 8, BigInt(`0x${Buffer.from(raw(n)).reverse().toString('hex')}`))) : 0);
        break;
      }
      case 0x47: stack.push(bytes.readDoubleBE(skip(8))); break;
      case 0x8c: stack.push(text(bytes[skip(1)])); break;
      case 0x58: stack.push(text(bytes.readUInt32LE(skip(4)))); break;
      case 0x43: stack.push(raw(bytes[skip(1)])); break;
      case 0x42: stack.push(raw(bytes.readUInt32LE(skip(4)))); break;
      case 0x8e: case 0x96: stack.push(raw(size64())); break;
      case 0x7d: stack.push(new Map()); break;
      case 0x5d: stack.push([]); break;
      case 0x29: stack.push([]); break;
      case 0x74: stack.push(toMark()); break;
      case 0x85: case 0x86: case 0x87: stack.push(stack.splice(-(code - 0x84))); break;
      case 0x65: { const items = toMark(); for (const item of items) stack.at(-1).push(item); break; }
      case 0x61: { const item = stack.pop(); stack.at(-1).push(item); break; }
      case 0x75: { const items = toMark(); put(stack.at(-1), items); break; }
      case 0x73: { const items = stack.splice(-2); put(stack.at(-1), items); break; }
      case 0x93: { const [module, name] = stack.splice(-2); stack.push(new Inert(`${module}.${name}`)); break; }
      case 0x52: case 0x81: make(); break; // REDUCE, NEWOBJ
      case 0x62: { const state = stack.pop(); stack.at(-1).state = state; break; } // BUILD
      case 0x2e: return stack.pop();
      default: throw new Error(`Unknown pickle instruction 0x${code.toString(16)} at ${at - 1}`);
    }
  }
}

/** A numpy array of floats as { shape, get(row, column) }. */
function floats(array) {
  const [, shape, type, byColumns, bytes] = array.state;
  const width = { f4: 4, f8: 8 }[type.args[0]];
  if (!width || shape.reduce((a, b) => a * b) * width !== bytes.length) throw new Error('Not an array of floats');
  const read = (i) => (width === 4 ? bytes.readFloatLE(i * 4) : bytes.readDoubleLE(i * 8));
  const [rows, columns = 1] = shape;
  return { shape, get: (r, c = 0) => read(byColumns ? r + c * rows : r * columns + c) };
}

/** The listings of one tablet: { mods: names of the columns, listings: [{ price, uses, values }] }. */
export function readListings(bytes) {
  const bundle = readPickle(bytes);
  const names = bundle.get('feature_cols');
  const table = floats(bundle.get('X_all'));
  const prices = floats(bundle.get('model_price'));
  const uses = names.indexOf('remaining_uses');
  if (uses < 0 || table.shape[1] !== names.length || table.shape[0] !== prices.shape[0]) throw new Error('Unexpected table of listings');
  const listings = Array.from({ length: table.shape[0] }, (_, r) => ({
    price: prices.get(r),
    uses: table.get(r, uses),
    values: names.map((_, c) => (c === uses ? 0 : table.get(r, c))),
  }));
  return { names, listings };
}

/** A mod's text without its numbers and plurals: the same for both sides. */
export const keyOf = (text) =>
  text
    .toLowerCase()
    .replace('the first unearthed runic monster will be a rare monster', 'the first 1 unearthed runic monsters will be rare monsters')
    .replace(/\ban additional\b/g, '1 additional')
    .replace(/[+-]?(\d+(\.\d+)?|#)/g, '#')
    // Spirits, Strongboxes, Essences and Shrines stay as they are: "2 additional" of them is a mod of its own.
    .replace(/additional (boss)es\b/, 'additional $1')
    .replace(/additional times\b/, 'additional time')
    .replace(/additional rare monsters when\b/, 'additional rare monster when')
    .replace('buried strongboxes', 'buried strongbox')
    .replace('verisium sentries', 'verisium sentry')
    .replace('vaal relics', 'vaal relic')
    .replace(/\s+/g, ' ')
    .trim();

function solve(matrix, right) {
  const n = right.length;
  const m = matrix.map((row, i) => [...row, right[i]]);
  for (let i = 0; i < n; i++) {
    let best = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[best][i])) best = r;
    [m[i], m[best]] = [m[best], m[i]];
    for (let r = i + 1; r < n; r++) {
      const f = m[r][i] / m[i][i];
      if (f) for (let c = i; c <= n; c++) m[r][c] -= f * m[i][c];
    }
  }
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = m[i][n];
    for (let c = i + 1; c < n; c++) sum -= m[i][c] * x[c];
    x[i] = sum / m[i][i];
  }
  return x;
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2;
};

/**
 * How many times dearer each mod makes the tablet at its best roll, and in how many listings it is seen.
 * A regression of the logarithm of the price. Nearly every tablet has the same number of mods, so what one adds is
 * known only against the others: the middling mod of its affix counts as adding nothing.
 */
export function modEffects(rows, { names, listings }) {
  const keys = new Map(rows.map(([, , text], i) => [keyOf(text), i + 2]));
  if (keys.size !== rows.length) throw new Error('Two mods of a tablet read the same');
  const column = names.map((name) => keys.get(keyOf(name)));
  const best = [];
  for (const { values } of listings) values.forEach((v, c) => { if (v && column[c]) best[column[c]] = Math.max(best[column[c]] ?? 0, v); });

  const size = rows.length + 2;
  const matrix = Array.from({ length: size }, (_, i) => Array.from({ length: size }, (_, j) => (i === j && i > 1 ? RIDGE : i === j ? 1e-6 : 0)));
  const right = Array(size).fill(0);
  const seen = Array(size).fill(0);
  for (const { price, uses, values } of listings) {
    const present = new Map([[0, 1], [1, (uses - 10) / 10]]);
    values.forEach((v, c) => { const i = column[c]; if (v && i) present.set(i, (present.get(i) ?? 0) + v / best[i]); });
    const y = Math.log(price);
    for (const [i, v] of present) {
      seen[i]++;
      right[i] += v * y;
      for (const [j, w] of present) matrix[i][j] += v * w;
    }
  }
  const effect = solve(matrix, right);
  const middling = Object.fromEntries(['P', 'S'].map((affix) => [affix, median(rows.flatMap((row, i) => (row[1] === affix && seen[i + 2] ? [effect[i + 2]] : [])))]));
  return rows.map((row, i) => ({ ratio: Math.exp(effect[i + 2] - middling[row[1]]), listings: seen[i + 2] }));
}

/** The rows with their new tiers: S and A are up to the listings, both ways; the rest stays. */
export function mergeTiers(rows, effects) {
  return rows.map((row, i) => {
    const [statId, affix, text, tier] = row;
    const { ratio, listings } = effects[i];
    const theirs = tierOf(ratio);
    if (listings < MIN_LISTINGS || (!isTop(tier) && !isTop(theirs))) return row;
    return [statId, affix, text, theirs];
  });
}

const order = (a, b) => 'SABCD'.indexOf(a[3]) - 'SABCD'.indexOf(b[3]) || a[2].localeCompare(b[2], 'en');

export function readTiers(source) {
  const tablets = [...source.matchAll(/^ {2}'([^']+)': \[\n(.*?)\n {2}\],$/gms)];
  return Object.fromEntries(tablets.map(([, base, body]) => [base, body.split('\n').map((line) => JSON.parse(line.trim().replace(/,$/, '')))]));
}

export function writeTiers(source, tiers, date) {
  const body = Object.entries(tiers).map(([base, rows]) => `  '${base}': [\n${[...rows].sort(order).map((row) => `    ${JSON.stringify(row)},\n`).join('')}  ],\n`);
  return source
    .replace(/(TABLET_TIERS_DATE = ')[^']*/, `$1${date}`)
    .replace(/(TABLET_TIERS: [^\n]* = \{\n).*?\n\};/s, (_, head) => `${head}${body.join('')}};`);
}

const slugOf = (base) => base.replace(' Tablet', '').toLowerCase();

/** The two files of each tablet: { listings: bytes, info: { league, scrape_captured_at } }. */
async function load(bases, folder) {
  let list;
  if (folder) list = fs.readdirSync(folder).map((name) => ({ name, bytes: async () => fs.readFileSync(join(folder, name)) }));
  else {
    const get = async (url) => {
      const response = await fetch(url, { headers: { 'User-Agent': 'tablet-tiers' } });
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
      return response;
    };
    const release = await (await get(RELEASE)).json();
    console.log(`StashSage ${release.tag_name}, published ${release.published_at.slice(0, 10)}`);
    list = release.assets.map((asset) => ({
      name: asset.name,
      bytes: async () => {
        const bytes = Buffer.from(await (await get(asset.browser_download_url)).arrayBuffer());
        if (asset.digest && asset.digest !== `sha256:${createHash('sha256').update(bytes).digest('hex')}`) throw new Error(`Damaged download: ${asset.name}`);
        return bytes;
      },
    }));
  }
  const one = (end) => {
    const found = list.filter(({ name }) => name.endsWith(end));
    if (found.length !== 1) throw new Error(`${found.length} files end with ${end}, one expected`);
    return found[0].bytes();
  };
  return Promise.all(bases.map(async (base) => ({
    base,
    listings: readListings(await one(`__tablet_${slugOf(base)}_knn_model.pkl`)),
    info: JSON.parse(await one(`__tablet_${slugOf(base)}_xgb_model.pricing.json`)),
  })));
}

async function main() {
  const source = fs.readFileSync(DATA_FILE, 'utf8').replace(/\r\n/g, '\n');
  const tiers = readTiers(source);
  const loaded = await load(Object.keys(tiers), process.argv[2]);
  const leagues = new Set(loaded.map(({ info }) => info.league));
  if (leagues.size !== 1) throw new Error(`Different leagues: ${[...leagues].join(', ')}`);
  // The tablets of one release are collected together; the oldest date is the honest one.
  const date = loaded.map(({ info }) => info.scrape_captured_at.slice(0, 10)).sort()[0];
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw new Error(`No date of the prices: ${date}`);
  console.log(`${[...leagues][0]}, prices of ${date}`);

  for (const { base, listings } of loaded) {
    const rows = tiers[base];
    const effects = modEffects(rows, listings);
    const merged = mergeTiers(rows, effects);
    console.log(`\n${base}: ${listings.listings.length} listings`);
    rows.forEach((row, i) => {
      const { ratio, listings: count } = effects[i];
      const say = (what) => console.log(`  ${what}  ${row[2]} (x${ratio.toFixed(1)}, ${count} listings)`);
      if (merged[i].slice(3).join('') !== row.slice(3).join('')) say(`${row.slice(3).join('')} -> ${merged[i][3]}`);
      else if (count < MIN_LISTINGS && isTop(row[3]) !== isTop(tierOf(ratio))) say(`${row.slice(3).join('')} kept, too few listings for ${tierOf(ratio)}`);
    });
    const known = new Set(rows.map(([, , text]) => keyOf(text)));
    // The first column is the uses; a column every listing has is the tablet's own line.
    const strange = listings.names.filter((name, c) => name !== 'remaining_uses' && !known.has(keyOf(name)) && !listings.listings.every(({ values }) => values[c]));
    if (strange.length) console.log(`  not in our list: ${strange.join('; ')}`);
    tiers[base] = merged;
  }
  fs.writeFileSync(DATA_FILE, writeTiers(source, tiers, date));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
