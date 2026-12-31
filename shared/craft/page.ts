/**
 * A modifiers page of PoE2DB / PoEDB ("poe2db.tw/us/Rings#ModifiersCalc") as the craft helper needs it.
 * The page hands its data to a script of its own as JSON: `new ModsView({…})`. Read by the app
 * (craft-data.ts) and by `scripts/craft-mods.mjs`, which builds the data that ships with it; so nothing here
 * imports anything or needs a browser.
 */

/** 1 = prefix, 2 = suffix, as the game numbers them. */
export type Side = 1 | 2;

export interface CraftMod {
  /** Where it comes from: the id of a section. */
  section: string;
  side: Side;
  /** The affix name the item text shows ("of Excitement"); absent where the page gives the source's name instead. */
  name?: string;
  /** What puts it on the item ("Lesser Essence of the Mind"). */
  source?: string;
  /** Item level it needs. */
  level: number;
  /** How often it comes, against the others that can; absent where the site does not know (it prints 0 or 1 there). */
  weight?: number;
  /** An item can have one mod of a family. */
  families: string[];
  /** Its lines, with ranges: "+(20-29) to maximum Life". */
  text: string;
  /** What it is about, in the page's language ("Life", "Elemental"): the item text has the same words. */
  tags?: string[];
  /** Tags this mod gives the item: a mod that lists one in `not` cannot be added any more. */
  adds?: string[];
  not?: string[];
  /** It takes a random mod off the item first (perfect essences): a full side does not stop it. */
  removes?: true;
}

export interface CraftSection {
  id: string;
  /** The page's own title, in its language ("Essence", "Medved's Tending"). */
  title: string;
}

export interface CraftPage {
  sections: CraftSection[];
  mods: CraftMod[];
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-', minus: '-' };

/** The text of a piece of the page's HTML; line breaks stay. */
export function plainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec?: string, hex?: string, name?: string) =>
      dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : (ENTITIES[name!.toLowerCase()] ?? all),
    )
    .replace(/[–—−]/g, '-')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

/** The end of the JSON object that starts at `from`. */
function objectEnd(text: string, from: number): number {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++;
    } else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i + 1;
  }
  return -1;
}

/** What the site prints for a stat without a text of its own: "local jewel effect base radius [150]". */
const RAW_STAT = /^[a-z][a-z0-9 +%]* \[-?\d+(?:, ?-?\d+)*\]$/;

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []);

/** Sections whose rows are named after what makes them, not after the affix. */
const NAMED_BY_SOURCE = new Set(['essence', 'perfect_essence', 'liquid']);

/** The prefixes and suffixes of the page; null when it is not a page with modifiers, or not one we can read. */
export function readCraftPage(html: string): CraftPage | null {
  const mark = 'new ModsView(';
  const at = html.lastIndexOf(mark);
  if (at < 0) return null;
  const from = at + mark.length;
  const end = objectEnd(html, from);
  if (html[from] !== '{' || end < 0) return null;
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(html.slice(from, end)) as Record<string, unknown>;
  } catch {
    return null;
  }
  const config = (data['config'] ?? {}) as Record<string, { title?: unknown; icon?: unknown }>;
  const sections: CraftSection[] = [];
  const mods: CraftMod[] = [];
  for (const [id, { title }] of Object.entries(config)) {
    const raw = data[id];
    const rows = (Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? Object.values(raw) : []) as Array<Record<string, unknown>>;
    const before = mods.length;
    for (const row of rows) {
      // The rest are implicits (corruption, synthesis) and what goes into sockets.
      const side = Number(row['ModGenerationTypeID']);
      if (side !== 1 && side !== 2) continue;
      const families = strings(row['ModFamilyList']);
      const text = plainText(String(row['str'] ?? ''))
        .split('\n')
        .filter((line) => !RAW_STAT.test(line))
        .join('\n');
      if (!families.length || !text) continue;
      const name = plainText(String(row['Name'] ?? ''));
      const tags = strings(row['mod_no']).map(plainText).filter(Boolean);
      const adds = strings(row['adds_no']);
      const weight = Number(row['DropChance']) || 0;
      const not = strings(row['spawn_no']).filter((tag) => tag.startsWith('no_'));
      mods.push({
        section: id,
        side,
        ...(name && { [NAMED_BY_SOURCE.has(id) ? 'source' : 'name']: name }),
        level: Number(row['Level']) || 1,
        ...(weight > 1 && { weight }),
        families,
        text,
        ...(tags.length && { tags }),
        ...(adds.length && { adds }),
        ...(not.length && { not }),
        ...(row['Removes'] === true && { removes: true as const }),
      });
    }
    if (mods.length > before) sections.push({ id, title: plainText(typeof title === 'string' ? title : '') || id });
  }
  return mods.length ? { sections, mods } : null;
}
