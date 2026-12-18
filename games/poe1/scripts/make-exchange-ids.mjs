// Names of the items on the game's Currency Exchange, for its prices: public/data/exchange-ids.json,
// id without `Metadata/Items/` -> English name (`refName` of items.ndjson). Run after a game data update.
//
//   node make-exchange-ids.mjs --generator <dir> --game <dir> --hours <dir>
//     --generator  the PoE 1 data generator (its src/tables.mjs reads the game's tables)
//     --game       the Path of Exile install, only read
//     --hours      downloaded hours of https://web.poecdn.com/api/currency-exchange/<id>, one .json each:
//                  of ids that share a name the traded one is kept, and traded ids without a name are listed
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({ options: { generator: { type: 'string' }, game: { type: 'string' }, hours: { type: 'string' } } });
if (!args.generator || !args.game || !args.hours) throw new Error('expected --generator, --game and --hours');
process.env.POE_DIR = args.game;
const { table } = await import(pathToFileURL(join(resolve(args.generator), 'src/tables.mjs')).href);

const PREFIX = 'Metadata/Items/';
const DATA = new URL('../public/data/', import.meta.url);

const traded = new Map(); // id -> how many
for (const file of readdirSync(args.hours).filter((name) => name.endsWith('.json'))) {
  for (const market of JSON.parse(readFileSync(join(args.hours, file), 'utf8')).markets) {
    for (const [id, count] of Object.entries(market.volume_traded)) if (count) traded.set(id, (traded.get(id) ?? 0) + count);
  }
}

const known = new Set(
  readFileSync(new URL('en/items.ndjson', DATA), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((item) => item.namespace !== 'UNIQUE')
    .map((item) => item.refName),
);
const bases = await table('English', 'BaseItemTypes', ['Id', 'Name']);
const listed = new Set((await table('English', 'CurrencyExchange', ['Item'])).map((row) => bases[row.Item]?.Id));

const byName = new Map();
for (const { Id, Name } of bases) {
  if (!Id.startsWith(PREFIX) || !known.has(Name) || !(listed.has(Id) || traded.has(Id))) continue;
  byName.set(Name, [...(byName.get(Name) ?? []), Id]);
}
const out = {};
for (const [name, ids] of byName) {
  // Of ids sharing a name the one that is traded; none when that is not clear.
  const sold = ids.filter((id) => traded.has(id));
  const kept = ids.length === 1 ? ids : sold.length === 1 ? sold : [];
  for (const id of kept) out[id.slice(PREFIX.length)] = name;
}
const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync(new URL('exchange-ids.json', DATA), `${JSON.stringify(sorted, null, 0).replaceAll('","', '",\n"').replace('{', '{\n').replace('}', '\n}')}\n`);

const names = new Map(bases.map(({ Id, Name }) => [Id, Name]));
const nameless = [...traded].filter(([id]) => !(id.slice(PREFIX.length) in sorted)).sort((a, b) => b[1] - a[1]);
console.log(`${Object.keys(sorted).length} names; on the exchange ${listed.size}, traded ${traded.size}, of them without a name ${nameless.length}`);
for (const [id, count] of nameless.slice(0, 25)) console.log(`  ${count} ${id.slice(PREFIX.length)} (${names.get(id) ?? 'not in the game tables'})`);
