// The modifiers the craft helper ships with: node scripts/craft-mods.mjs <poe1|poe2> [page …]
// Reads the modifier pages of poedb.tw / poe2db.tw (craft-pages.json of the game lists them), one at a time, and
// writes games/<game>/public/data/<lang>/craft-mods.json. Run it before a release when the game had a patch.
// With page names only those are read again; the others stay as they are.
import { readFileSync, writeFileSync } from 'node:fs';
import { packPages, unpackPage } from '../shared/craft/data.ts';
import { readCraftPage } from '../shared/craft/page.ts';

const SITES = { poe1: 'https://poedb.tw', poe2: 'https://poe2db.tw' };
const LANGS = { en: 'us', ru: 'ru' };
const PAUSE_MS = 1000;

const [game, ...only] = process.argv.slice(2);
if (!Object.hasOwn(SITES, game ?? '')) throw new Error('Usage: node scripts/craft-mods.mjs <poe1|poe2> [page …]');
const root = new URL(`../games/${game}/`, import.meta.url);
const names = JSON.parse(readFileSync(new URL('scripts/craft-pages.json', root), 'utf8'));
const date = new Date().toISOString().slice(0, 10);

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
async function read(url) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url).catch((e) => ({ ok: false, status: String(e) }));
    const page = response.ok ? readCraftPage(await response.text()) : null;
    if (page) return page;
    if (attempt === 3) throw new Error(`${url}: ${response.ok ? 'no modifiers on the page' : response.status}`);
    await wait(PAUSE_MS * 5);
  }
}

async function make(lang, segment) {
  const file = new URL(`public/data/${lang}/craft-mods.json`, root);
  const old = only.length ? JSON.parse(readFileSync(file, 'utf8')) : null;
  const pages = {};
  for (const name of names) {
    if (old && !only.includes(name)) {
      pages[name] = unpackPage(old, name);
      continue;
    }
    pages[name] = await read(`${SITES[game]}/${segment}/${encodeURIComponent(name)}`);
    await wait(PAUSE_MS);
  }
  const data = packPages(date, pages);
  // One mod a line: a patch shows in the diff.
  const lines = (values) => `[\n${values.map((value) => JSON.stringify(value)).join(',\n')}\n]`;
  const pageLines = Object.entries(data.pages).map(([name, numbers]) => `${JSON.stringify(name)}:${JSON.stringify(numbers)}`);
  writeFileSync(file, `{"date":"${data.date}","sections":${lines(data.sections)},"mods":${lines(data.mods)},"pages":{\n${pageLines.join(',\n')}\n}}\n`);
  console.log(`${game} ${lang}: ${names.length} pages, ${data.mods.length} mods`);
}

await Promise.all(Object.entries(LANGS).map(([lang, segment]) => make(lang, segment)));
