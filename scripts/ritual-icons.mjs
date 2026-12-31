// @ts-check
// Builds src-tauri/src/ritual/poe1.bin or poe2.bin: small pictures of what the game's Ritual window (Favours)
// offers, for the price reader to compare with the screen. Run it after new uniques, omens or corpses come into the game:
//   node scripts/ritual-icons.mjs poe1|poe2 [cache folder]
// The pictures come from the icon links in public/data/en/items.ndjson (web.poecdn.com, the game's own CDN);
// PoE 1's corpses, which the game data does not have, from poe.ninja's overview.
// A flask is offered empty, and the links show it full: scripts/ritual-flasks has the empty ones, made from the
// game files (Art/2DItems/Flasks: the back of the bottle with its front over it, without the liquid). A new unique
// flask needs one too; the script names those that have none.
// Items with the same picture share one entry: the page takes the one that has a price.
//
// The file, deflated: u32 count, then for each picture: u8 width and height in cells, u8 pixels per cell,
// u16 length of the names, the names ("UNIQUE::Mageblood", one per line), the pixels (BGRA, premultiplied).
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

const root = fileURLToPath(new URL('..', import.meta.url));
const game = process.argv[2];
if (game !== 'poe1' && game !== 'poe2') throw new Error('Which game: poe1 or poe2?');
const OUT = path.join(root, `src-tauri/src/ritual/${game}.bin`);
const cache = process.argv[3] ?? path.join(root, '.scratch/ritual-icons');

/** PoE 2 omens only the Abyss gives; a Ritual never offers them. */
const ABYSS_OMENS = new Set(['Abyssal Echoes', 'the Sovereign', 'the Liege', 'the Blackblooded', 'Putrefaction', 'Light', 'Sinistral Necromancy', 'Dextral Necromancy'].map((name) => `Omen of ${name}`));
/** What else a PoE 2 Ritual offers. */
const OTHERS = new Set(['An Audience with the King', 'Call of the Shadows', 'Petition Splinter', 'Sacred Bloom', 'Idol of the Sycophant', 'Idol of the Martyr', 'Idol of the Pharisee']);
/** poe.ninja's corpses; a league that has ended would do as well. */
const CORPSES = 'https://poe.ninja/poe1/api/economy/stash/current/item/overview?league=Standard&type=Corpse';
/** Pixels per cell: single cells differ in small things, larger items tell apart at half of it. */
const FINE = 24;
const COARSE = 12;
/** Omens of one family differ in little but colour: once greyed, only this fine a picture tells them apart. */
const OMEN = 48;

/** A PNG with 8 bits a channel, not interlaced, as RGBA. */
function decodePng(/** @type {Buffer} */ file) {
  let at = 8;
  let [width, height, type] = [0, 0, 0];
  const data = [];
  let palette = Buffer.alloc(0);
  let alpha = Buffer.alloc(0);
  while (at < file.length) {
    const length = file.readUInt32BE(at);
    const name = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (name === 'IHDR') {
      [width, height, type] = [body.readUInt32BE(0), body.readUInt32BE(4), body[9]];
      if (body[8] !== 8 || body[12] !== 0) throw new Error(`PNG with ${body[8]} bits, interlace ${body[12]}`);
    } else if (name === 'PLTE') palette = body;
    else if (name === 'tRNS') alpha = body;
    else if (name === 'IDAT') data.push(body);
    at += 12 + length;
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!channels) throw new Error(`PNG colour type ${type}`);
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * channels;
  const lines = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? lines[y * stride + x - channels] : 0;
      const up = y ? lines[(y - 1) * stride + x] : 0;
      const corner = y && x >= channels ? lines[(y - 1) * stride + x - channels] : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const [a, b, c] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      lines[y * stride + x] = raw[y * (stride + 1) + 1 + x] + guess;
    }
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const p = lines.subarray(i * channels, (i + 1) * channels);
    if (type === 3) rgba.set([palette[p[0] * 3], palette[p[0] * 3 + 1], palette[p[0] * 3 + 2], alpha[p[0]] ?? 255], i * 4);
    else if (channels >= 3) rgba.set([p[0], p[1], p[2], p[3] ?? 255], i * 4);
    else rgba.set([p[0], p[0], p[0], p[1] ?? 255], i * 4);
  }
  return { width, height, rgba };
}

/** The picture in the middle of its cells, as the game draws it: BGRA, premultiplied, each pixel the mean of its area. */
function fit(/** @type {ReturnType<typeof decodePng>} */ image, w, h, size) {
  const [W, H] = [w * size, h * size];
  const scale = Math.min(W / image.width, H / image.height);
  const [ox, oy] = [(W - image.width * scale) / 2, (H - image.height * scale) / 2];
  const out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const [x0, x1] = [(x - ox) / scale, (x + 1 - ox) / scale];
      const [y0, y1] = [(y - oy) / scale, (y + 1 - oy) / scale];
      const sum = [0, 0, 0, 0];
      for (let v = Math.max(0, Math.floor(y0)); v < Math.min(image.height, y1); v++) {
        for (let u = Math.max(0, Math.floor(x0)); u < Math.min(image.width, x1); u++) {
          const share = (Math.min(u + 1, x1) - Math.max(u, x0)) * (Math.min(v + 1, y1) - Math.max(v, y0));
          const p = (v * image.width + u) * 4;
          const a = image.rgba[p + 3] / 255;
          for (let c = 0; c < 3; c++) sum[c] += image.rgba[p + 2 - c] * a * share;
          sum[3] += image.rgba[p + 3] * share;
        }
      }
      const area = (x1 - x0) * (y1 - y0);
      out.set(sum.map((value) => Math.round(value / area)), (y * W + x) * 4);
    }
  }
  return out;
}

async function download(/** @type {string} */ url) {
  if (!url.startsWith('https://')) return fs.readFileSync(url);
  const file = path.join(cache, `${createHash('sha1').update(url).digest('hex')}.png`);
  if (!fs.existsSync(file)) {
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`${answer.status} ${url}`);
    fs.writeFileSync(file, Buffer.from(await answer.arrayBuffer()));
  }
  return fs.readFileSync(file);
}

fs.mkdirSync(cache, { recursive: true });
/** @type {any[]} */
const items = fs.readFileSync(path.join(root, `games/${game}/public/data/en/items.ndjson`), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
/** @type {Map<string, { w: number, h: number, omen: boolean, names: Set<string> }>} */
const pictures = new Map();
function add(/** @type {string} */ icon, /** @type {{ w: number, h: number }} */ { w, h }, /** @type {string[]} */ names, omen = false) {
  const picture = pictures.get(icon) ?? { w, h, omen, names: new Set() };
  for (const name of names) picture.names.add(name);
  pictures.set(icon, picture);
}

/** An item's cells, from its icon link: base64 of `[25, 14, { "f": "2DItems/…", "w": 2, "h": 3, "scale": 1 }]`. */
function cells(/** @type {string} */ icon) {
  const [, , of] = JSON.parse(Buffer.from(icon.split('/image/')[1].split('/')[0], 'base64url').toString());
  return { w: of.w ?? 1, h: of.h ?? 1 };
}

if (game === 'poe2') {
  for (const { name, refName, namespace, icon, w, h } of items) {
    const omen = namespace === 'ITEM' && refName.startsWith('Omen of ') && !ABYSS_OMENS.has(refName);
    if (!(namespace === 'UNIQUE' || omen || (namespace === 'ITEM' && OTHERS.has(refName)))) continue;
    if (!icon?.startsWith('https://') || refName === 'INCOMPLETE') continue;
    // The game renamed a few (Brynabas to Byrnabas): poe.ninja has the new name, the data's reference is the old one.
    add(icon, { w, h }, [refName, name].map((known) => `${namespace}::${known}`), omen);
  }
} else {
  // Rare and magic items show no price, but must not pass for a unique: their bases are named BASE::.
  for (const { refName, namespace, icon, tradeTag, craftable } of items) {
    // Only heists give replicas, and most look like the unique itself.
    if (refName.startsWith('Replica ')) continue;
    const ns = namespace === 'UNIQUE' ? 'UNIQUE' : namespace !== 'ITEM' ? '' : tradeTag ? 'ITEM' : craftable ? 'BASE' : '';
    if (ns && icon?.startsWith('https://web.poecdn.com/gen/image/')) add(icon, cells(icon), [`${ns}::${refName}`]);
  }
  // A corpse's picture is the same whether it is a perfect one or not.
  const { lines } = await (await fetch(CORPSES)).json();
  for (const { name, icon } of lines) add(icon, cells(icon), [`CORPSE::${name.replace(/^(Perfect|Imperfect) /, '')}`]);
}
for (const [icon, picture] of [...pictures]) {
  const [, , of] = JSON.parse(Buffer.from(icon.split('/image/')[1].split('/')[0], 'base64url').toString());
  // `level`: how full it is.
  if (!of.level || ![...picture.names].some((name) => name.startsWith('UNIQUE::'))) continue;
  const empty = path.join(root, `scripts/ritual-flasks/${game}/${path.basename(of.f)}.png`);
  if (fs.existsSync(empty)) pictures.set(empty, picture);
  else console.warn(`No picture of an empty ${[...picture.names].join(', ')}: ${path.relative(root, empty)}`);
}
const waiting = [...pictures.keys()];
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let icon = waiting.pop(); icon; icon = waiting.pop()) await download(icon);
}));
const parts = [];
for (const [icon, { w, h, omen, names }] of pictures) {
  const size = omen ? OMEN : w * h <= 2 ? FINE : COARSE;
  const text = Buffer.from([...names].join('\n'));
  const head = Buffer.from([w, h, size, text.length & 255, text.length >> 8]);
  parts.push(head, text, fit(decodePng(await download(icon)), w, h, size));
}
const count = Buffer.alloc(4);
count.writeUInt32LE(pictures.size);
const file = deflateSync(Buffer.concat([count, ...parts]), { level: 9 });
fs.writeFileSync(OUT, file);
console.log(`${pictures.size} pictures, ${Math.round(file.length / 1024)} KB: ${path.relative(root, OUT)}`);
