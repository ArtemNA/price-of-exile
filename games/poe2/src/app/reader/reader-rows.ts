/**
 * The Expedition price reader's rows: the OCR lines of the "Runeshape Combinations" panel ("3x
 * Gemcutter's Prism", ru "Руна агонии Фенумы (1)") become an item and a quantity, matched to the game's
 * item names (OCR slips such as "Cemcutter's" or "IX" for "1x" allowed), then a price label.
 * Ideas from PoeAncientsPriceHelper (stack markers, fuzzy names); no code of it: it has no licence.
 */

export interface ReaderLine {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ReaderRow {
  /** The line it came from. */
  line: ReaderLine;
  quantity: number;
  /** The name as read (cleaned). */
  read: string;
  /** The line has a count ("3x …", "… (1)"): a row of the panel for certain, not some other text. */
  counted?: boolean;
  /** The count could not be read: `quantity` is 1, there may be more. */
  countUnsure?: boolean;
}

/** An item the game has, as the matcher knows it. */
export interface NameEntry {
  ns: string;
  /** Name in the game language, as the panel shows it. */
  name: string;
  /** English name, for prices. */
  refName: string;
}

/** Characters OCR reads instead of the digit 1 before the "x" ("IX", "lx", "|x"). */
const ONE_LOOKALIKES = /[Il|!i]/g;

/** "3x Name", "IX Name" (1x), "13x Name" (a stray mark read as 1: "13x" stays 13, it is rare). */
const EN_ROW = /^\s*([0-9Il|!i]{1,3})\s*[xXхХ×]\s+(.+?)\s*$/;
/** ru: "Name (1)", scraps after it allowed ("(1) , )", "(1) .C": the picture's edge read as marks). */
const RU_ROW = /^\s*(.+?)\s*\((\d{1,3})\)(?:[\s,.;:|)\]]+\p{L}{0,2})?[\s,.;:|)\]]*$/u;

/** A line as a row: its quantity and name, or null when it holds no letters to match. */
export function parseLine(line: ReaderLine): ReaderRow | null {
  let text = line.text.replace(/[’`´]/g, "'");
  // Trailing scraps: "Lesser Stone Rune ( ," (a picture edge read as marks).
  text = text.replace(/[\s([{,.;:-]+$/, '');
  let quantity = 1;
  let read = text;
  const ru = RU_ROW.exec(text);
  const en = !ru && EN_ROW.exec(text);
  if (ru) {
    read = ru[1];
    quantity = Number(ru[2]);
  } else if (en) {
    const digits = en[1].replace(ONE_LOOKALIKES, '1');
    if (/^\d+$/.test(digits)) {
      quantity = Number(digits);
      read = en[2];
    }
  }
  read = read.trim();
  if (!/\p{L}{3}/u.test(read) || quantity < 1) return null;
  return { line, quantity, read, counted: !!(ru || en) };
}

/** A count OCR misread before the name: "tx Name", ".lx Name", "1K Name", "l Name", "IxName". */
const EN_LOOSE = [/^[^\p{L}\p{N}|!]*(\S{1,3})\s+(\p{L}.*)$/u, /^[^\p{L}\p{N}|!]*([0-9Il|!i]{1,2}[xXхХ×])[.,:;]*(\p{L}.*)$/u];
/** ru: a count after the name with a bracket lost or its digit misread: "Name (l)", "Name 1)", "Name (1", "Name ( 1 )". */
const RU_LOOSE = [/^(.+?)\s*[([]\s*(\S{1,2}?)\s*[)\]]?$/u, /^(.+?)\s+(\S{1,2})[)\]]$/u];

/** A misread count: its digits, with the letters OCR takes for a 1; null when it cannot be told. */
function looseCount(text: string): number | null {
  const digits = text.replace(/[xXхХ×kK.,:;]+$/, '').replace(/[Il|!it]/g, '1');
  return /^\d+$/.test(digits) && Number(digits) > 0 ? Number(digits) : null;
}

/**
 * Other readings of a line whose name was not found: its count may be misread and so taken for a part of
 * the name. A long name still matches with it, a short one ("tx Chaos Orb") does not.
 */
function looseRows(line: ReaderLine): ReaderRow[] {
  const text = line.text.replace(/[’`´]/g, "'").trim();
  const found: Array<[count: string, read: string]> = [];
  for (const pattern of EN_LOOSE) {
    const match = pattern.exec(text);
    if (match) found.push([match[1], match[2]]);
  }
  for (const pattern of RU_LOOSE) {
    const match = pattern.exec(text);
    if (match) found.push([match[2], match[1]]);
  }
  return found.map(([count, read]) => {
    const quantity = looseCount(count);
    return { line, quantity: quantity ?? 1, read, counted: true, ...(quantity === null && { countUnsure: true }) };
  });
}

/** Lower case, letters and digits only, one space between words: what OCR keeps reliably. */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * A normalized name without the letters the parchment's ornament after it was read as ("blazing flux c"
 * from "Blazing Flux .C"). Never numbers: a gem's level or tier ("level 19", "rage ii", II read as "ll").
 */
function withoutScraps(key: string): string {
  return key.replace(/(?: (?![ivxl]+$)\p{L}{1,2})$/u, '');
}

function levenshtein(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const value = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row.push(value);
      best = Math.min(best, value);
    }
    if (best > limit) return limit + 1;
    prev = row;
  }
  return prev[b.length];
}

/** Finds names fast: exact first, then the closest within a few slips (one per 8 letters, at least one). */
export class NameMatcher {
  private readonly exact = new Map<string, NameEntry>();
  private readonly byLength = new Map<number, Array<[string, NameEntry]>>();

  constructor(entries: Iterable<NameEntry>) {
    for (const entry of entries) {
      const key = normalizeName(entry.name);
      if (!key || this.exact.has(key)) continue;
      this.exact.set(key, entry);
      const list = this.byLength.get(key.length) ?? [];
      list.push([key, entry]);
      this.byLength.set(key.length, list);
    }
  }

  match(read: string): NameEntry | null {
    const key = normalizeName(read);
    if (!key) return null;
    const bare = withoutScraps(key);
    return this.exact.get(key) ?? this.exact.get(bare) ?? this.closest(key) ?? (bare === key ? null : this.closest(bare));
  }

  private closest(key: string): NameEntry | null {
    const limit = Math.max(1, Math.floor(key.length / 8));
    let best: NameEntry | null = null;
    let bestDistance = limit + 1;
    let tie = false;
    for (let length = key.length - limit; length <= key.length + limit; length++) {
      for (const [name, entry] of this.byLength.get(length) ?? []) {
        const distance = levenshtein(key, name, bestDistance);
        if (distance < bestDistance) [best, bestDistance, tie] = [entry, distance, false];
        else if (distance === bestDistance && best && best.refName !== entry.refName) tie = true;
      }
    }
    // Two names equally close: a guess would be a wrong price.
    return tie ? null : best;
  }
}

export interface PricedRow extends ReaderRow {
  item: NameEntry;
  /** Found by poe.ninja's name only: the game data does not have it yet (a new item). */
  ninjaOnly?: boolean;
}

/**
 * The rows of the lines that name an item the game has; with `fallback` (poe.ninja's names), also
 * those of items it does not have yet: a game update adds items before our data has them.
 */
export function matchRows(lines: ReaderLine[], matcher: NameMatcher, fallback?: NameMatcher): PricedRow[] {
  return lines.flatMap((line) => {
    const row = parseLine(line);
    if (!row) return [];
    for (const reading of [row, ...looseRows(line)]) {
      const item = matcher.match(reading.read);
      if (item) return [{ ...reading, item }];
      const ninja = fallback?.match(reading.read);
      if (ninja) return [{ ...reading, item: ninja, ninjaOnly: true }];
    }
    return [];
  });
}

/** Rows of the panel (they have a count) whose item was not recognized: shown without a price, not left out. */
export function missedRows(lines: ReaderLine[], matched: PricedRow[]): ReaderRow[] {
  const found = new Set(matched.map((row) => row.line));
  return lines.flatMap((line) => {
    const row = found.has(line) ? null : parseLine(line);
    return row?.counted ? [row] : [];
  });
}
