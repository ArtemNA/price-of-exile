import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseClipboard, type ParsedItem } from '@/parser';
import { setHttpFetch } from '../src/app/core/http';
import {
  bestOffer,
  bulkHaves,
  type BulkPrices,
  BulkSearch,
  bulkSiteUrl,
  type BulkLine,
  bulkLines,
  type BulkRow,
  marketRatio,
  pickHave,
  priceOffers,
  shownOffers,
  stackWorth,
} from '../src/app/price-check/bulk-search';
import { activePreset, createItemPresets } from '../src/app/price-check/price-check';
import { loadGameDataFromDisk } from './game-data';
import * as items from './items';

beforeAll(loadGameDataFromDisk);

/** Live trade2 exchange answers, Forbidden Rites 30.10.2026 (accounts anonymized). */
const exchange = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/trade2-exchange-${name}.json`, import.meta.url), 'utf-8'));
/** Exalted Orb, have divine + chaos: 5 offers. */
const EXALTED_ORB = exchange('exalted-orb-divine-chaos');
/** Greater Iron Rune, have exalted + divine + chaos: 36 offers, two listings with two offers each. */
const RUNE_ALL = exchange('greater-iron-rune-divine-exalted-chaos');
/** Greater Iron Rune, have exalted: 9 offers. */
const RUNE_EXALTED = exchange('greater-iron-rune-exalted');
/** Divine Orb, have exalted + chaos: 2 offers. */
const DIVINE_ORB_EXCHANGE = exchange('divine-orb-exalted-chaos');

/** poe.ninja, Forbidden Rites (tests/fixtures/ninja-poe2-exchange-currency.json and -runes.json). */
const RATES = { exalted: 672.9, chaos: 10.2 };
const PRICES = {
  exalted: { div: 0.001486, rates: RATES },
  rune: { div: 0.007355, rates: RATES },
  divine: { div: 1, rates: RATES },
} satisfies Record<string, BulkPrices>;

const DIVINE_ORB = `Item Class: Stackable Currency
Rarity: Currency
Divine Orb
--------
Stack Size: 12/20
--------
Randomises the numeric values of the random modifiers on an item
--------
Right click this item then left click a magic, rare or unique item to apply it.
Shift click to unstack.
`;
const RUNE = readFileSync(new URL('./fixtures/items/rune.txt', import.meta.url), 'utf-8');

const parse = (text: string): ParsedItem => parseClipboard(text)._unsafeUnwrap();

/** Offers of a response paid with `have`, as EE2 `toPricingResult` makes them. */
function offersOf(response: any, have: string) {
  return Object.values(response.result)
    .filter((result: any) => result.listing.offers.length === 1 && result.listing.offers[0].exchange.currency === have)
    .map((result: any) => ({
      id: result.id,
      relativeDate: '',
      exchangeAmount: result.listing.offers[0].exchange.amount,
      itemAmount: result.listing.offers[0].item.amount,
      stock: result.listing.offers[0].item.stock,
      accountStatus: 'online' as const,
      isMine: false,
      accountName: result.listing.account.name,
      ign: result.listing.account.lastCharacterName,
    }))
    .sort((a, b) => a.exchangeAmount / a.itemAmount - b.exchangeAmount / b.itemAmount);
}

/** Serves the responses in turn and records the requests. */
function serve(...responses: any[]) {
  const requests: Array<{ url: string; body: any }> = [];
  setHttpFetch(async (input, init) => {
    requests.push({ url: String(input), body: JSON.parse(String(init?.body)) });
    return Response.json(responses[requests.length - 1], {
      headers: { 'x-rate-limit-rules': 'Ip', 'x-rate-limit-ip': '100:1:1', 'x-rate-limit-ip-state': '0:1:0' },
    });
  });
  return requests;
}

describe('bulkHaves (EE2)', () => {
  it('pays with exalted, divine and chaos; a currency only with the other two', () => {
    expect(bulkHaves(parse(RUNE))).toEqual(['exalted', 'divine', 'chaos']);
    expect(bulkHaves(parse(items.CURRENCY_EXALTED))).toEqual(['divine', 'chaos']);
    expect(bulkHaves(parse(items.CURRENCY_CHAOS))).toEqual(['exalted', 'divine']);
    expect(bulkHaves(parse(DIVINE_ORB))).toEqual(['exalted', 'chaos']);
  });
});

describe('offers of a real exchange answer', () => {
  it('reads "exchange" as what you pay and "item" as what you get', () => {
    const [offer] = Object.values(EXALTED_ORB.result as Record<string, any>)[0].listing.offers;
    expect(offer.exchange).toMatchObject({ currency: 'divine', amount: 1 });
    expect(offer.item).toMatchObject({ currency: 'exalted', amount: 100, stock: 3640 });
  });

  it('marks rune offers far below poe.ninja (4.9 ex) as bait', () => {
    const rows = priceOffers(offersOf(RUNE_ALL, 'exalted'), 'exalted', PRICES.rune);
    expect(rows.map((r) => [r.exchangeAmount, r.isBait])).toEqual([
      [1, true], [2, true], [15, false], [30, false], [60, false], [100, false], [111, false], [400, false],
    ]);
    expect(bestOffer(rows)?.exchangeAmount).toBe(15);
    expect(bestOffer(rows)?.divPerItem).toBeCloseTo(15 / 672.9);
  });

  it('sees the "1 div → 1" placeholders as overpriced, not bait', () => {
    const rows = priceOffers(offersOf(RUNE_ALL, 'divine'), 'divine', PRICES.rune);
    expect(rows[0]).toMatchObject({ exchangeAmount: 9, itemAmount: 10, isBait: false });
    expect(rows.some((r) => r.isBait)).toBe(false);
  });

  it('prices Exalted Orbs paid with divines', () => {
    const rows = priceOffers(offersOf(EXALTED_ORB, 'divine'), 'divine', PRICES.exalted);
    expect(rows.map((r) => [r.exchangeAmount, r.itemAmount])).toEqual([[1, 100], [1, 1], [5, 1], [999, 1]]);
    expect(rows.some((r) => r.isBait)).toBe(false);
    expect(bestOffer(rows)?.divPerItem).toBeCloseTo(0.01);
  });

  it('marks "1 ex → 1 divine" as bait', () => {
    const exalted = priceOffers(offersOf(DIVINE_ORB_EXCHANGE, 'exalted'), 'exalted', PRICES.divine);
    expect(exalted.map((r) => r.isBait)).toEqual([true]);
    expect(bestOffer(exalted)).toBeUndefined();
    const chaos = priceOffers(offersOf(DIVINE_ORB_EXCHANGE, 'chaos'), 'chaos', PRICES.divine);
    expect(chaos.map((r) => [r.exchangeAmount, r.isBait])).toEqual([[11, false]]);
  });

  it('marks nothing without a poe.ninja price', () => {
    const rows = priceOffers(offersOf(RUNE_ALL, 'exalted'), 'exalted', { rates: RATES });
    expect(rows.some((r) => r.isBait)).toBe(false);
    expect(priceOffers(offersOf(RUNE_ALL, 'exalted'), 'exalted', {})[0].divPerItem).toBeUndefined();
  });
});

describe('marketRatio (APT)', () => {
  it('pays exalted or chaos for the poe.ninja price of one item, or round amounts for cheap items', () => {
    expect(marketRatio('exalted', PRICES.rune)?.exchangeAmount).toBeCloseTo(4.949, 3);
    expect(marketRatio('exalted', PRICES.rune)?.itemAmount).toBe(1);
    expect(marketRatio('chaos', PRICES.rune)).toMatchObject({ exchangeAmount: 10 });
    expect(marketRatio('chaos', PRICES.rune)?.itemAmount).toBeCloseTo(133.3, 1);
    expect(marketRatio('chaos', PRICES.divine)?.exchangeAmount).toBeCloseTo(10.2);
    // Dear items too: the owner missed the row in every currency (22.12.2026).
    expect(marketRatio('chaos', { div: 2, rates: RATES })).toEqual({ exchangeAmount: 20.4, itemAmount: 1 });
  });

  it('pays one or two divines for cheap items, the price for dear ones', () => {
    expect(marketRatio('divine', PRICES.exalted)).toMatchObject({ exchangeAmount: 1 });
    expect(marketRatio('divine', PRICES.exalted)?.itemAmount).toBeCloseTo(672.9, 0);
    expect(marketRatio('divine', { div: 0.5, rates: RATES })).toEqual({ exchangeAmount: 2, itemAmount: 4 });
    expect(marketRatio('divine', { div: 3, rates: RATES })).toEqual({ exchangeAmount: 3, itemAmount: 1 });
  });

  it('needs the poe.ninja price and rates', () => {
    expect(marketRatio('divine', { rates: RATES })).toBeUndefined();
    expect(marketRatio('exalted', { div: 0.01 })).toBeUndefined();
  });
});

describe('bulkLines', () => {
  const offer = (exchangeAmount: number) => ({ exchangeAmount, itemAmount: 1, isBait: false }) as BulkRow;
  const prices = { div: 3, rates: RATES };
  const said = (lines: BulkLine[]) => lines.map((line) => (line.kind === 'ratio' ? 'ratio' : line.row.exchangeAmount));

  it('puts the market ratio among the offers by its price, in every currency', () => {
    expect(said(bulkLines([offer(2), offer(4)], true, 'divine', prices))).toEqual([2, 'ratio', 4]);
    expect(said(bulkLines([offer(20), offer(40)], true, 'chaos', prices))).toEqual([20, 'ratio', 40]);
    expect(said(bulkLines([offer(2000), offer(2100)], true, 'exalted', prices))).toEqual([2000, 'ratio', 2100]);
  });

  it('keeps it when cheaper offers fill the table, or there are none', () => {
    const cheap = Array.from({ length: 12 }, () => offer(2.5));
    expect(said(bulkLines(cheap, true, 'divine', prices))).toEqual([2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 'ratio']);
    expect(said(bulkLines([], true, 'divine', prices))).toEqual(['ratio']);
    expect(said(bulkLines([offer(2)], true, 'divine', {}))).toEqual([2]);
  });
});

describe('stackWorth', () => {
  it('shows exalted with chaos next to it, divines once a stack is worth one', () => {
    expect(stackWorth(12, 0.01, RATES, 'Greater Iron Rune')).toBe('81 ex · 1.2 c');
    expect(stackWorth(40, 0.05, RATES, 'Greater Iron Rune')).toBe('2 div · 1346 ex · 20 c');
    expect(stackWorth(3, 1, RATES, 'Divine Orb')).toBe('2019 ex · 31 c'); // divines themselves in exalted
    expect(stackWorth(7, 0.001486, RATES, 'Exalted Orb')).toBe('0.11 c'); // no "7 ex" for exalted orbs
  });
});

describe('BulkSearch', () => {
  it('searches all currencies at once and shows the one with the cheapest real offer', async () => {
    const requests = serve(RUNE_ALL);
    const item = parse(RUNE);
    const { filters } = activePreset(createItemPresets(item, 'Forbidden Rites'));
    const bulk = new BulkSearch(() => PRICES.rune);
    await bulk.search(item, filters);

    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe('https://www.pathofexile.com/api/trade2/exchange/Forbidden Rites');
    expect(requests[0].body).toMatchObject({
      engine: 'new',
      query: { have: ['exalted', 'divine', 'chaos'], want: ['greater-iron-rune'], status: { option: 'online' } },
      sort: { have: 'asc' },
    });
    expect(bulk.error()).toBeNull();
    expect(bulk.selected()).toBe('exalted');
    // The listing with a 10 ex and a 2 div offer gives a row per currency (EE2 left it out).
    expect(bulk.current()?.listed.map((r) => r.exchangeAmount)).toEqual([1, 2, 10, 15, 30, 60, 100, 111, 400]);
    // The whole answer came (36 of 36): the listings with an exalted offer, the two-offer one too.
    expect(bulk.results().exalted?.total).toBe(9);
    expect(bulk.results().divine?.listed[0]).toMatchObject({ exchangeAmount: 9, itemAmount: 10, stock: 53, accountStatus: 'afk' });
    expect(bulk.results().chaos?.listed.map((r) => r.exchangeAmount)).toEqual([1, 1, 1, 2, 10, 10, 1000]);
    expect(bulkSiteUrl(item, filters, 'exalted')).toContain('/trade2/exchange/poe2/Forbidden Rites?q=');
  });

  it('shows the currency with more offers without poe.ninja prices (EE2)', async () => {
    serve(RUNE_ALL);
    const item = parse(RUNE);
    const { filters } = activePreset(createItemPresets(item, 'Forbidden Rites 2'));
    const bulk = new BulkSearch();
    await bulk.search(item, filters);
    expect(bulk.selected()).toBe('divine');
  });

  it('never pays for Exalted Orbs with exalted', async () => {
    const requests = serve(EXALTED_ORB);
    const item = parse(items.CURRENCY_EXALTED);
    const { filters } = activePreset(createItemPresets(item, 'Forbidden Rites'));
    filters.stackSize = { value: 7, disabled: false }; // the stock filter, "Stock ≥ 7"
    const bulk = new BulkSearch(() => PRICES.exalted);
    await bulk.search(item, filters);

    expect(requests[0].body.query).toMatchObject({ have: ['divine', 'chaos'], want: ['exalted'], minimum: 7 });
    expect(bulk.haves()).toEqual(['divine', 'chaos']);
    expect(bulk.selected()).toBe('divine');
    expect(bulk.current()?.listed.map((r) => `${r.exchangeAmount}→${r.itemAmount}`)).toEqual(['1→100', '1→1', '5→1', '999→1']);
    expect(bulk.results().chaos?.listed.map((r) => `${r.exchangeAmount}→${r.itemAmount}`)).toEqual(['1→1']);
  });

  it('loads exalted on demand when the combined search is crowded with other currencies', async () => {
    // As if 250 offers were found and the first 100 (by the raw amount) held only 3 exalted ones.
    const result = Object.fromEntries(
      Object.entries(RUNE_ALL.result as Record<string, any>).filter(([, r]) => {
        const [offer] = r.listing.offers;
        return r.listing.offers.length > 1 || offer.exchange.currency !== 'exalted' || offer.exchange.amount < 30;
      }),
    );
    const crowded = { ...RUNE_ALL, result, total: 250 };
    const requests = serve(crowded, RUNE_EXALTED);
    const item = parse(RUNE);
    const { filters } = activePreset(createItemPresets(item, 'Forbidden Rites 3'));
    const bulk = new BulkSearch(() => PRICES.rune);
    await bulk.search(item, filters);

    expect(requests.map((r) => r.body.query.have)).toEqual([['exalted', 'divine', 'chaos'], ['exalted']]);
    expect(bulk.selected()).toBe('exalted');
    expect(bulk.current()?.listed.map((r) => r.exchangeAmount)).toEqual([1, 2, 10, 15, 30, 60, 100, 111, 400]);
    expect(bulk.current()?.total).toBe(9);
    // EE2 subtracts it from its guess for divine, but never below the 22 divine offers in hand.
    expect(bulk.results().divine?.listed).toHaveLength(22);
    expect(bulk.results().divine?.total).toBe(22);
  });
});

describe('pickHave', () => {
  it('falls back to the first currency when nothing was found', () => {
    expect(pickHave(['exalted', 'divine'], {}, PRICES.rune)).toBe('exalted');
  });
});

describe('bulk search of an Expedition Logbook (owner report 15.12.2026: switching currency showed no offers)', () => {
  const LOGBOOK = `Item Class: Expedition Logbook
Rarity: Currency
Expedition Logbook
--------
Stack Size: 1/10
--------
Reveals an Ocean Biome on the Atlas
--------
Consumed via the Atlas at a Logbook Expedition node.
`;
  /** poe.ninja: 39 ex a logbook, as on the owner's screenshot. */
  const LOGBOOK_PRICES: BulkPrices = { div: 39 / RATES.exalted, rates: RATES };

  type Offer = [currency: string, amount: number, items: number];
  /** A trade2 exchange answer (synthetic, shaped as the fixtures) with one listing per offer list. */
  function answer(total: number, listings: Offer[][]) {
    const result = Object.fromEntries(
      listings.map((offers, i) => [
        `l${i}`,
        {
          id: `l${i}`,
          listing: {
            indexed: '2026-12-01T08:00:00Z',
            account: { name: `seller${i}`, lastCharacterName: `char${i}`, online: { league: 'L' } },
            offers: offers.map(([currency, amount, items]) => ({
              exchange: { currency, amount, whisper: '' },
              item: { currency: 'expedition-logbook', amount: items, stock: 10, id: `l${i}`, whisper: '' },
            })),
          },
        },
      ]),
    );
    return { id: `q${total}`, complexity: 1, result, total };
  }
  const repeat = (count: number, make: (i: number) => Offer[]) => Array.from({ length: count }, (_, i) => make(i));
  const start = (league: string) => {
    const item = parse(LOGBOOK);
    const { filters } = activePreset(createItemPresets(item, league));
    return { item, filters, bulk: new BulkSearch(() => LOGBOOK_PRICES) };
  };
  const shown = (bulk: BulkSearch) =>
    shownOffers(priceOffers(bulk.current()?.listed ?? [], bulk.selected(), LOGBOOK_PRICES), true).map((r) => r.exchangeAmount);

  it('shows the offers of sellers who price their logbooks apart (listings with several offers)', async () => {
    // The screenshot's counts: exalted 19, chaos 20, divine 18. EE2 dropped every listing with more
    // than one offer, so exalted showed 19 and no row, and was never loaded again.
    const requests = serve(
      answer(38, [
        ...repeat(18, (i) => [['divine', 1, 4 + i]]),
        [['chaos', 300, 1]],
        ...repeat(19, (i) => [['exalted', 30 + i, 1], ['exalted', 60 + i, 1]]),
      ]),
    );
    const { item, filters, bulk } = start('Logbook 1');
    await bulk.search(item, filters);
    await bulk.select('exalted');

    expect(requests).toHaveLength(1);
    expect(bulk.current()?.total).toBe(19);
    expect(bulk.current()?.listed).toHaveLength(38);
    expect(new Set(bulk.current()?.listed.map((r) => r.id)).size).toBe(38);
    expect(shown(bulk)).toEqual([30, 31, 32, 33, 34, 35, 36, 37]);
    await bulk.select('chaos');
    expect(shown(bulk)).toEqual([300]);
    await bulk.select('divine');
    expect(bulk.current()?.listed).toHaveLength(18);
  });

  it('shows the dearer exalted offers of the live answer, its 8 cheapest being bait (the reported bug)', async () => {
    // Live answer, Conquerors of Wraeclast 15.12.2026 (accounts anonymized): 60 listings, one with two
    // offers. Exalted: 1-18 ex sixteen times, then 20, 20, 44, 100; at 39 ex all under 19.5 are bait.
    // EE2 kept the 8 cheapest, all bait, and the table was empty.
    const live = exchange('expedition-logbook-exalted-divine-chaos');
    const requests = serve(live);
    const { item, filters, bulk } = start('Logbook live');
    await bulk.search(item, filters);
    await bulk.select('exalted');
    expect(requests).toHaveLength(1);
    expect(bulk.current()?.listed).toHaveLength(20);
    expect(shown(bulk)).toEqual([20, 20, 44, 100]);
    await bulk.select('divine');
    expect(shown(bulk)).toHaveLength(8);
    expect(requests).toHaveLength(1);
  });

  it('shows dearer offers when the 8 cheapest are bait', async () => {
    serve(answer(12, [...repeat(9, () => [['exalted', 3, 1]]), [['exalted', 36, 1]], [['exalted', 40, 1]], [['exalted', 45, 1]]]));
    const { item, filters, bulk } = start('Logbook 2');
    await bulk.search(item, filters);
    await bulk.select('exalted');
    expect(shown(bulk)).toEqual([36, 40, 45]);
  });

  it('loads a currency the combined answer had too few offers of, when another one is picked', async () => {
    // 150 found, the first 100 (sorted by the raw amount) nearly all divine: 2 chaos offers of many.
    const requests = serve(
      answer(150, [...repeat(98, (i) => [['divine', 1, 10 + i]]), ...repeat(2, (i) => [['chaos', 50 + i, 1]])]),
      answer(30, repeat(30, (i) => [['exalted', 35 + i, 1]])),
      answer(9, repeat(9, (i) => [['chaos', 20 + i, 1]])),
    );
    const { item, filters, bulk } = start('Logbook 3');
    await bulk.search(item, filters);
    // Exalted, shown first for an item under a divine (EE2), was loaded right away.
    expect(bulk.selected()).toBe('exalted');
    expect(shown(bulk)).toEqual([35, 36, 37, 38, 39, 40, 41, 42]);
    expect(bulk.results().chaos).toBeNull();

    await bulk.select('chaos');
    expect(requests.map((r) => r.body.query.have)).toEqual([['exalted', 'divine', 'chaos'], ['exalted'], ['chaos']]);
    expect(bulk.selected()).toBe('chaos');
    expect(shown(bulk)).toEqual([20, 21, 22, 23, 24, 25, 26, 27]);
    // Back to currencies already loaded: no request.
    await bulk.select('exalted');
    await bulk.select('divine');
    expect(requests).toHaveLength(3);
    expect(bulk.current()?.listed).toHaveLength(98);
  });
});
