// Finds, for every mod of src/app/tablets/tablet-tiers.data.ts, the shortest piece of its line that no
// other text of a tablet holds, English and Russian: the stash search regex of Settings → Tablet mods
// is made of these. Writes src/app/tablets/tablet-tokens.data.ts and the texts they were checked
// against (tests/fixtures/tablet-lines.json, for the test).
//
// What the game's search reads is the owner's probe of 29.11.2026 (FINDINGS F-47): the advanced text
// (affix headers with names and tiers, roll ranges, " — Unscalable Value"), not the description.
//
// Reads, read-only, what our data generator exported from the installed game:
//
//   node scripts/tablet-tokens.mjs
import * as fs from 'node:fs';

// Our game folder is games/poe2; the generator sits beside the repository (GENERATOR overrides it).
const VENDOR = `${process.env.GENERATOR ?? '../../../poe-data-generator/poe2'}/dataParser/data/vendor`;
const LANGS = { en: 'English', ru: 'Russian' };
const TABLET_CLASS = 'TowerAugmentation';
const [PREFIX, SUFFIX] = [1, 2];
// Shorter pieces are unique today but the first to clash after a patch.
const MIN_LENGTH = 6;
/** The least length of the short pieces, for a search that would not fit the game's limit otherwise. */
const SHORT_LENGTH = Number(process.env.SHORT ?? 4);

const table = (lang, name) => JSON.parse(fs.readFileSync(`${VENDOR}/tables/${lang}/${name}.json`, 'utf8'));
const plain = (text) => text.replace(/\[([^\]|]*)\|([^\]]*)\]/g, '$2').replace(/\[([^\]]*)\]/g, '$1');
const forms = (name) => (name.includes('<if:') ? [...name.matchAll(/\{([^}]*)\}/g)].map((m) => m[1]) : [name]);
const unique = (values) => [...new Set(values)];

/** Stat id -> { English: [{ range, text, how }], Russian: … }; the tablet's own file wins over the general ones. */
function readDescriptions() {
  const all = new Map();
  for (const file of ['stat_descriptions', 'map_stat_descriptions', 'tablet_stat_descriptions']) {
    const bytes = fs.readFileSync(`${VENDOR}/files/data@StatDescriptions@${file}.csd`);
    const text = bytes[0] === 0xff && bytes[1] === 0xfe ? bytes.toString('utf16le').slice(1) : bytes.toString('utf8');
    let entry = null;
    let expectIds = false;
    let lang = 'English';
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (/^description\b/.test(line)) {
        expectIds = true;
        lang = 'English';
        entry = null;
      } else if (expectIds && line) {
        const ids = line.split(/\s+/).slice(1);
        entry = { ids, English: [], Russian: [] };
        for (const id of ids) all.set(id, entry);
        expectIds = false;
      } else if (/^(no_description|include)\b/.test(line)) entry = null;
      else if (entry) {
        const language = line.match(/^lang\s+"([^"]+)"/);
        const variant = line.match(/^(.*?)\s*"((?:[^"\\]|\\.)*)"\s*(.*)$/);
        if (language) lang = language[1];
        else if (variant && entry[lang]) entry[lang].push({ ranges: variant[1].split(/\s+/), text: plain(variant[2]), how: variant[3] });
      }
    }
  }
  return all;
}

const inRange = (range, value) => {
  if (range === '#' || range === undefined) return true;
  const [low, high = low] = range.split('|');
  return (low === '#' || value >= Number(low)) && (high === '#' || value <= Number(high));
};
function shown(value, how) {
  if (/negate/.test(how)) value = -value;
  if (/divide_by_one_hundred/.test(how)) value /= 100;
  if (/milliseconds_to_seconds/.test(how)) value /= 1000;
  return value;
}

const mods = table('English', 'Mods');
const stats = table('English', 'Stats');
const descriptions = readDescriptions();

/** Every way the game can show the mod: each roll, plain and with its range. `rolled`: the number varies. */
function linesOf(mod, lang) {
  const values = new Map();
  for (let i = 1; i <= 6; i++) if (mod[`Stat${i}`] != null) values.set(stats[mod[`Stat${i}`]].Id, mod[`Stat${i}Value`]);
  const out = [];
  for (const entry of new Set([...values.keys()].map((id) => descriptions.get(id)).filter(Boolean))) {
    const ranges = entry.ids.map((id) => values.get(id) ?? [0, 0]);
    const [min, max] = ranges[0];
    const step = Math.max(1, Math.round(Math.abs(max - min) / 60));
    const rolls = min === max ? [min] : unique([...Array.from({ length: Math.floor((max - min) / step) + 1 }, (_, i) => min + i * step), max]);
    for (const roll of rolls) {
      const at = [roll, ...ranges.slice(1).map((r) => r[0])];
      // A stat the mod holds at nothing shows no line.
      if (!roll) continue;
      const variant = entry[lang].find((v) => v.ranges.every((range, i) => inRange(range, at[i])));
      if (!variant) continue;
      const number = shown(roll, variant.how);
      const range = min === max ? '' : `(${shown(min, variant.how)}-${shown(max, variant.how)})`;
      for (const suffix of unique(['', range])) {
        const text = variant.text.replace(/\{(\d*)(?::([^}]*))?\}/g, (_, i, format) => {
          const value = Number(i || 0) === 0 ? number : at[Number(i)];
          return (format?.includes('+') && value >= 0 ? '+' : '') + value + (Number(i || 0) === 0 ? suffix : '');
        });
        out.push(...text.split('\\n').map((t) => ({ text: t.trim(), roll })));
      }
    }
  }
  return out.filter((line) => line.text);
}

// The number of the tablets' mod domain moves with the game's versions (34 in November 2026, 36 in December).
const domains = unique(mods.filter((m) => m.Id.startsWith('Tower')).map((m) => m.Domain));
if (domains.length !== 1) throw new Error(`tablet mods in ${domains.length} domains: ${domains}`);
const tablets = mods.filter((m) => m.Domain === domains[0]);
const isAffix = (m) => m.GenerationType === PREFIX || m.GenerationType === SUFFIX;
const affixes = tablets.filter(isAffix);
const numberless = (text) => text.replace(/[-+]?\d+(\.\d+)?(\([-\d.]+\))?/g, '#').toLowerCase();

// The rows of the tier file: stat id -> the trade site's English text.
const source = fs.readFileSync('src/app/tablets/tablet-tiers.data.ts', 'utf8');
const rows = new Map([...source.matchAll(/^ {4}(\[.*\]),?$/gm)].map((m) => JSON.parse(m[1])).map(([id, affix, text]) => [id, { affix, text }]));

/**
 * The game's mods of a row, with the rolls that are the row's: all but those another row's words
 * stand for. "2 additional Essences" can also roll "an additional Essence", which is a row of its own.
 */
function modsOf({ affix, text }) {
  const kind = affixes.filter((m) => m.GenerationType === (affix === 'P' ? PREFIX : SUFFIX));
  // The trade site's "1 Additional Bosses" is "1 Additional Boss" in the game, "an additional" is one.
  const one = (t) => t.replace(/\ban additional\b/, '1 additional').replace(/\bBosses encased\b/, 'Boss encased');
  const pick = (test) => kind.map((mod) => ({ mod, rolls: new Set(linesOf(mod, 'English').filter((l) => test(l.text)).map((l) => l.roll)) })).filter((m) => m.rolls.size);
  const same = (convert) => pick((line) => convert(line) === convert(text));
  const exact = same(numberless);
  const found = exact.length ? exact : same((t) => numberless(one(t)));
  const elsewhere = new Set([...rows.values()].filter((row) => row.text !== text).map((row) => numberless(one(row.text))));
  return found.map(({ mod, rolls }) => ({
    mod,
    named: rolls,
    rolls: new Set([...rolls, ...linesOf(mod, 'English').filter((l) => !elsewhere.has(numberless(one(l.text)))).map((l) => l.roll)]),
  }));
}

/** A number as the game may show it, and the end of a mod's line (F-47: " — Unscalable Value" may follow). */
const NUMBER = '[-+\\d.()]+';
const LINE_END = '( —|$)';

/** A few of a mod's lines for the test: the first and the last roll of each wording. */
const sample = (lines) => {
  const byWords = new Map();
  for (const line of lines) byWords.set(numberless(line), [...(byWords.get(numberless(line)) ?? []), line]);
  return [...byWords.values()].flatMap((all) => unique([...all.slice(0, 2), ...all.slice(-2)]));
};

const data = {};
const fixture = {};
const problems = [];
const words = table('English', 'Words');
for (const [id, lang] of Object.entries(LANGS)) {
  const names = table(lang, 'Mods');
  const wordTexts = table(lang, 'Words');
  const client = new Map(table(lang, 'ClientStrings').map((c) => [c.Id, plain(c.Text ?? '')]));
  const classes = table(lang, 'ItemClasses');
  const tabletClass = table('English', 'ItemClasses').find((c) => c.Id === TABLET_CLASS)._index;
  const english = table('English', 'BaseItemTypes');
  const bases = english.filter((b) => b.ItemClass === tabletClass).map((b) => [b.Name, table(lang, 'BaseItemTypes')[b._index].Name]);
  const nameOf = (m) => forms(names[m._index].Name ?? '').filter(Boolean);
  const pre = unique(affixes.filter((m) => m.GenerationType === PREFIX).flatMap(nameOf));
  const suf = unique(affixes.filter((m) => m.GenerationType === SUFFIX).flatMap(nameOf));
  // Every word a rare name can be made of: which lists tablets take is not known, so all of them.
  const rareWords = unique(words.flatMap((w) => forms(lang === 'English' ? w.Text ?? '' : wordTexts[w._index].Text2 || wordTexts[w._index].Text || '')).filter(Boolean));
  const label = (cid) => {
    if (!client.has(cid)) throw new Error(`${lang}: no client string ${cid}`);
    return client.get(cid);
  };
  const fixed = [
    `${label('ItemDisplayStringClass')}: ${classes[tabletClass].Name}`,
    ...['Normal', 'Magic', 'Rare', 'Unique'].map((r) => `${label('ItemDisplayStringRarity')}: ${label(`ItemDisplayString${r}`)}`),
    `${label('ItemDisplayStringItemLevel')}: 82`,
    ...['ItemPopupCorrupted', 'ItemPopupMirrored', 'ItemPopupUnidentified'].map(label),
    ...['Prefix', 'Suffix', 'Implicit', 'Unique', 'Crafted', 'Fractured', 'Desecrated'].map((h) => label(`ModDescriptionLine${h}`)),
    ...['Tier', 'Rank', 'Level'].map((h) => label(`ModDescriptionLine${h}`)),
    label('DescriptionLabelFixedValueStat').replace(/<[^>]*>|[{}]/g, ''),
  ];
  const others = tablets.map((m) => ({ mod: m, lines: unique(linesOf(m, lang).map((l) => l.text)) }));
  // The name lines of every magic tablet, both orders of the base: Russian puts it first.
  const magic = bases.flatMap(([, base]) => [`${base}`, ...pre.map((p) => `${p} ${base}`), ...suf.map((s) => `${base} ${s}`), ...pre.flatMap((p) => suf.map((s) => `${p} ${base} ${s}`))]);
  const lowWords = rareWords.map((w) => w.toLowerCase());
  const ends = new Set(lowWords.flatMap((w) => [...w].map((_, i) => w.slice(i))));
  const starts = new Set(lowWords.flatMap((w) => [...w].map((_, i) => w.slice(0, i + 1))));
  /** Whether a rare name of two words can hold the piece. */
  const inRareName = (piece) => [...piece.matchAll(/ /g)].some(({ index }) => ends.has(piece.slice(0, index)) && starts.has(piece.slice(index + 1)));
  const rest = [...fixed, ...pre, ...suf, ...magic, ...rareWords].join('\n').toLowerCase();

  /** The shortest piece that every line of `own` holds and no other text of a tablet does. */
  const tokenOf = (own) => {
    const ownTexts = new Set(own.map((l) => l.text));
    const fixedNumber = new Set(own.map((l) => l.roll)).size === 1;
    const ownWords = new Set([...ownTexts].map(numberless));
    // The very same text on another mod is the same to the search; so is a unique tablet's roll of it.
    const foreign = others.flatMap((o) => o.lines.filter((l) => !ownTexts.has(l) && (isAffix(o.mod) || !ownWords.has(numberless(l)))));
    const blob = `\n${rest}\n${foreign.join('\n').toLowerCase()}\n`;
    const shortest = [...ownTexts].reduce((a, b) => (b.length < a.length ? b : a));
    const plainPiece = (digits, words, least = MIN_LENGTH) => {
      for (let length = least; length <= shortest.length; length++)
        for (let at = 0; at + length <= shortest.length; at++) {
          const piece = shortest.slice(at, at + length);
          if (/^\s|\s$|[.*?^${}()|[\]\\"!+%#—]/.test(piece) || (!digits && /\d/.test(piece))) continue;
          if (words && at > 0 && shortest[at - 1] !== ' ') continue;
          const low = piece.toLowerCase();
          if (inRareName(low)) continue;
          if ([...ownTexts].every((t) => t.includes(piece)) && !blob.includes(low)) return piece;
          // At the start of the line: `^` is a line's start to the search (F-47).
          if (at === 0 && [...ownTexts].every((t) => t.startsWith(piece)) && !blob.includes(`\n${low}`)) return `^${piece}`;
        }
      return null;
    };
    /** With the number as a pattern, or up to the end of the line: longer, so only when nothing else will do. */
    const patternPiece = () => {
      const words = shortest.replace(/[-+]?\d+(\.\d+)?/, '#');
      const starts = [...words].flatMap((_, at) => (at === 0 || words[at - 1] === ' ' ? [at] : []));
      const all = `${rest}\n${foreign.join('\n')}`.split('\n');
      const options = starts.flatMap((at) =>
        [...words].flatMap((_, end) => {
          const piece = words.slice(at, end + 1);
          if (piece.length < MIN_LENGTH || / $|^#|#$|[.*?^${}()|[\]\\"!+—]/.test(piece)) return [];
          const text = piece.replace('#', NUMBER);
          return [...(at === 0 ? [`^${text}`] : []), ...(piece.includes('#') ? [text] : []), ...(end === words.length - 1 ? [`${text}${LINE_END}`] : [])];
        }),
      );
      return options.sort((x, y) => x.length - y.length).find((option) => {
        const regex = new RegExp(option, 'i');
        return [...ownTexts].every((t) => regex.test(t)) && !all.some((line) => regex.test(line));
      });
    };
    // From the start of a word where there is such a piece. A number only where the words alone do
    // not tell two mods apart, and only a fixed one.
    const piece = plainPiece(false, true) ?? plainPiece(false, false) ?? (fixedNumber ? plainPiece(true, true) : null) ?? patternPiece() ?? null;
    const short = [plainPiece(false, false, SHORT_LENGTH), fixedNumber ? plainPiece(true, false, SHORT_LENGTH) : null, piece].filter(Boolean).sort((a, b) => a.length - b.length)[0] ?? null;
    return { piece, short, shortest };
  };

  const tokens = {};
  const short = {};
  const fixtureRows = {};
  for (const [statId, row] of rows) {
    const mine = modsOf(row);
    if (!mine.length) {
      if (id === 'en') problems.push(`no game mod: ${statId} ${row.text}`);
      continue;
    }
    const linesFor = (rollsOf) => mine.flatMap((m) => linesOf(m.mod, lang).filter((l) => rollsOf(m).has(l.roll)));
    // Failing a piece for all of the row's rolls, one for those its words name.
    let own = linesFor((m) => m.rolls);
    let token = tokenOf(own);
    if (!token.piece) {
      own = linesFor((m) => m.named);
      token = tokenOf(own);
      if (token.piece) problems.push(`${id}: only as "${row.text}": ${token.piece}`);
    }
    tokens[statId] = token.piece;
    short[statId] = token.short;
    fixtureRows[statId] = sample(unique(own.map((l) => l.text)));
    if (!token.piece) problems.push(`${id}: no token: ${statId} ${row.text} | ${token.shortest}`);
  }
  data[id] = { bases: Object.fromEntries(bases), tokens, short };
  fixture[id] = {
    fixed,
    prefixes: pre,
    suffixes: suf,
    mods: others.map((o) => ({ affix: isAffix(o.mod), lines: sample(o.lines) })),
    rows: fixtureRows,
  };
}
console.log(problems.join('\n'));
fs.writeFileSync('tests/fixtures/tablet-lines.json', JSON.stringify(fixture));
fs.writeFileSync(
  'src/app/tablets/tablet-tokens.data.ts',
  `// Generated by scripts/tablet-tokens.mjs from the game files: do not edit by hand.
// Per game language: the names of the tablets, and by stat id the piece of each mod's line that no other
// text of a tablet holds (see the script). In the case the game shows it. The tokens start at a word where
// they can; the short ones are the shortest, for a search over the game's limit.
export const TABLET_TOKENS: Readonly<Record<string, { bases: Readonly<Record<string, string>>; tokens: Readonly<Record<string, string | null>>; short: Readonly<Record<string, string | null>> }>> = ${JSON.stringify(data, null, 2)};\n`,
);
