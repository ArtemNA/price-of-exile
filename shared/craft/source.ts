import { DATA_PATH, POEDB_LANGS, POEDB_SITE, type Lang } from '@game/constants';
import { poeFetch } from '../core/http';
import { isPlausible, unpackPage, type CraftData } from './data';
import { readCraftPage, type CraftPage } from './page';

/**
 * Where the craft helper's modifiers come from. The data that ships with the app is always there; the page of
 * the item's kind is read from PoE2DB / PoEDB again in the background, at most once a day, for changes
 * since the release. No answer (the site blocked by the provider, down, changed): the shipped data stays.
 */
export interface LoadedPage {
  name: string;
  page: CraftPage;
  /** The day the site was read. */
  date: string;
}

export const CRAFT_REFRESH_MS = 24 * 60 * 60 * 1000;
const CRAFT_TIMEOUT_MS = 30_000;
const CACHE = 'craft-mods-2';

interface Stored {
  at: number;
  page: CraftPage;
}

const bundles = new Map<Lang, Promise<CraftData>>();
/** When each page was last asked for in this run, and the answer, null for none. */
const asked = new Map<string, { at: number; answer: Promise<Stored | null> }>();

function bundle(lang: Lang): Promise<CraftData> {
  let data = bundles.get(lang);
  if (!data) {
    data = fetch(new URL(`${DATA_PATH}/${lang}/craft-mods.json`, document.baseURI).href).then((r) =>
      r.ok ? (r.json() as Promise<CraftData>) : Promise.reject(new Error(`craft-mods.json: HTTP ${r.status}`)),
    );
    bundles.set(lang, data);
    data.catch(() => bundles.delete(lang));
  }
  return data;
}

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const pageUrl = (name: string, lang: Lang) => `${POEDB_SITE}/${POEDB_LANGS[lang]}/${encodeURIComponent(name)}`;

/** The browser's own cache storage keeps the pages between runs; without it they are read once a run. */
async function stored(url: string): Promise<Stored | null> {
  try {
    const hit = await (await caches.open(CACHE)).match(url);
    const value = hit && ((await hit.json()) as Stored);
    return value && typeof value.at === 'number' && value.page?.mods?.length ? value : null;
  } catch {
    return null;
  }
}

async function store(url: string, value: Stored): Promise<void> {
  try {
    await (await caches.open(CACHE)).put(url, new Response(JSON.stringify(value)));
  } catch {
    // `asked` has it for this run.
  }
}

async function read(url: string, ours: CraftPage): Promise<Stored | null> {
  try {
    const response = await poeFetch(url, { signal: AbortSignal.timeout(CRAFT_TIMEOUT_MS) });
    const page = response.ok ? readCraftPage(await response.text()) : null;
    if (!page || !isPlausible(page, ours)) return null;
    const fresh = { at: Date.now(), page };
    await store(url, fresh);
    return fresh;
  } catch (e) {
    console.warn(`Craft helper: ${url} not read, the shipped data stays`, e);
    return null;
  }
}

/** Tests: forget what this run has read. */
export function resetCraftSource(): void {
  bundles.clear();
  asked.clear();
}

/**
 * The page of the first of `names` we have: `show` gets the newest one at hand, and once more when the site
 * has a newer one. Resolves when nothing more will come; false when we have no such page.
 */
export async function loadCraftPage(names: string[], lang: Lang, show: (page: LoadedPage) => void): Promise<boolean> {
  const data = await bundle(lang);
  const name = names.find((n) => Object.hasOwn(data.pages, n));
  const ours = name && unpackPage(data, name);
  if (!name || !ours) return false;
  const url = pageUrl(name, lang);
  const kept = await stored(url);
  const now = Date.now();
  const recent = (at: number | undefined) => at !== undefined && at <= now && now - at < CRAFT_REFRESH_MS;
  // After an update of the app its data may be newer than what was read before; a date to come is a wrong clock's.
  const newer = kept && kept.at <= now && day(kept.at) >= data.date && isPlausible(kept.page, ours) ? kept : null;
  show(newer ? { name, page: newer.page, date: day(newer.at) } : { name, page: ours, date: data.date });
  if (recent(newer?.at)) return true;

  // Also for the next item of the kind, checked while the site has not answered yet.
  let request = asked.get(url);
  if (!request || !recent(request.at)) {
    request = { at: now, answer: read(url, ours) };
    asked.set(url, request);
  }
  const fresh = await request.answer;
  if (fresh) show({ name, page: fresh.page, date: day(fresh.at) });
  return true;
}
