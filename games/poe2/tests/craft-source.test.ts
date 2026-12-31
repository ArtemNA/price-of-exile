import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { packPages } from '@shared/craft/data';
import type { CraftMod } from '@shared/craft/page';
import { CRAFT_REFRESH_MS, loadCraftPage, resetCraftSource, type LoadedPage } from '@shared/craft/source';

const poeFetch = vi.hoisted(() => vi.fn());
vi.mock('@shared/core/http', () => ({ poeFetch }));

const mod = (text: string): CraftMod => ({ section: 'normal', side: 1, name: text, level: 1, families: [text], text });
const ours = [mod('one'), mod('two'), mod('three'), mod('four')];
const row = (Name: string) => ({ Name, Level: '1', ModGenerationTypeID: '1', ModFamilyList: [Name], str: Name });
const site = (...names: string[]) => new Response(`new ModsView(${JSON.stringify({ config: { normal: { title: 'Base' } }, normal: names.map(row) })})`);

const START = Date.parse('2026-12-31T12:00:00Z');
let kept: Map<string, string>;
let shipped: string;

async function load(names = ['Rings']): Promise<LoadedPage[]> {
  const shown: LoadedPage[] = [];
  await loadCraftPage(names, 'en', (page) => shown.push(page));
  return shown;
}
const texts = (pages: LoadedPage[]) => pages.map(({ page }) => page.mods.map(({ text }) => text).join());

beforeEach(() => {
  vi.useFakeTimers({ now: START, toFake: ['Date'] });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  resetCraftSource();
  poeFetch.mockReset();
  kept = new Map();
  shipped = '2026-12-20';
  vi.stubGlobal('document', { baseURI: 'http://localhost/' });
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(packPages(shipped, { Rings: { sections: [{ id: 'normal', title: 'Base' }], mods: ours } }))));
  vi.stubGlobal('caches', {
    open: async () => ({
      match: async (url: string) => (kept.has(url) ? new Response(kept.get(url)) : undefined),
      put: async (url: string, response: Response) => void kept.set(url, await response.text()),
    }),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the modifiers of the craft helper', () => {
  it('are the shipped ones at once, then the ones of the site', async () => {
    poeFetch.mockResolvedValue(site('one', 'two', 'three', 'four', 'five'));
    const shown = await load();
    expect(texts(shown)).toEqual(['one,two,three,four', 'one,two,three,four,five']);
    expect(shown.map(({ date }) => date)).toEqual(['2026-12-20', '2026-12-31']);
    expect(poeFetch.mock.calls[0][0]).toMatch(/\/us\/Rings$/);
  });

  it('ask the site for a page once a day, also after a restart', async () => {
    poeFetch.mockImplementation(async () => site('one', 'two', 'three', 'four', 'five'));
    await load();
    expect(texts(await load())).toEqual(['one,two,three,four,five']);
    resetCraftSource();
    vi.setSystemTime(START + CRAFT_REFRESH_MS - 1);
    expect(texts(await load())).toEqual(['one,two,three,four,five']);
    expect(poeFetch).toHaveBeenCalledTimes(1);
    vi.setSystemTime(START + CRAFT_REFRESH_MS);
    await load();
    expect(poeFetch).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['does not answer', () => Promise.reject(new Error('blocked'))],
    ['refuses', async () => new Response(await site('one', 'two', 'no').text(), { status: 403 })],
    ['sends something else', async () => new Response('<html>Just a moment…</html>')],
    ['sends a page with little of it', async () => site('other')],
  ])('stay the shipped ones when the site %s, and it is not asked again that day', async (_, answer) => {
    poeFetch.mockImplementation(answer);
    expect(texts(await load())).toEqual(['one,two,three,four']);
    expect(texts(await load())).toEqual(['one,two,three,four']);
    expect(poeFetch).toHaveBeenCalledTimes(1);
    expect(kept.size).toBe(0);
  });

  it('reach the next item of the kind too when the site answers late, without another request', async () => {
    let answer!: (response: Response) => void;
    poeFetch.mockReturnValue(new Promise<Response>((done) => (answer = done)));
    const both = [load(), load()];
    await vi.waitFor(() => expect(poeFetch).toHaveBeenCalled());
    answer(site('one', 'two', 'three', 'four', 'five'));
    for (const shown of await Promise.all(both)) expect(texts(shown)).toEqual(['one,two,three,four', 'one,two,three,four,five']);
    expect(poeFetch).toHaveBeenCalledTimes(1);
  });

  it('stay for the run when nothing can be stored', async () => {
    vi.stubGlobal('caches', undefined);
    poeFetch.mockImplementation(async () => site('one', 'two', 'three', 'four', 'five'));
    await load();
    expect(texts(await load()).at(-1)).toBe('one,two,three,four,five');
    expect(poeFetch).toHaveBeenCalledTimes(1);
  });

  it('read by a clock that was ahead do not count', async () => {
    vi.setSystemTime(START + 400 * CRAFT_REFRESH_MS);
    poeFetch.mockImplementation(async () => site('one', 'two', 'three', 'four', 'five'));
    await load();
    resetCraftSource();
    vi.setSystemTime(START);
    poeFetch.mockRejectedValue(new Error('blocked'));
    expect(texts(await load())).toEqual(['one,two,three,four']);
  });

  it('of a newer release win over what was read before', async () => {
    poeFetch.mockImplementation(async () => site('one', 'two', 'old'));
    await load();
    resetCraftSource();
    shipped = '2027-01-02';
    vi.setSystemTime(Date.parse('2027-01-03T12:00:00Z'));
    poeFetch.mockRejectedValue(new Error('blocked'));
    expect(texts(await load())).toEqual(['one,two,three,four']);
  });

  it('are none for a page we do not have', async () => {
    expect(await loadCraftPage(['Nothing', 'toString'], 'en', () => undefined)).toBe(false);
    expect(poeFetch).not.toHaveBeenCalled();
  });
});
