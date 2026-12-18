import { DateTime } from "luxon";
import { tradeRequest } from "../../../../../app/price-check/trade-request"; // [port]
import {
  TradeResponse,
  Account,
  getTradeEndpoint,
  RATE_LIMIT_RULES,
  adjustRateLimits,
  tradeTag,
  preventQueueCreation,
} from "./common";
import { ItemFilters } from "../filters/interfaces";
import { ParsedItem } from "@/parser";
import { Cache } from "./Cache";

interface TradeRequest {
  engine: "new";
  query: {
    status: { option: "online" | "onlineleague" | "any" };
    have: string[];
    want: string[];
    minimum?: number;
    fulfillable?: null;
  };
  sort: { have: "asc" };
}

interface SearchResult {
  id: string;
  result: Record<string, FetchResult>;
  total: number;
}

interface FetchResult {
  id: string;
  listing: {
    indexed: string;
    offers: Array<{
      exchange: {
        currency: string;
        amount: number;
      };
      item: {
        amount: number;
        stock: number;
      };
    }>;
    account: Account;
  };
}

export interface PricingResult {
  id: string;
  relativeDate: string;
  exchangeAmount: number;
  itemAmount: number;
  stock: number;
  accountStatus: "offline" | "online" | "afk";
  isMine: boolean;
  accountName: string;
  ign: string;
}

const cache = new Cache();

async function requestTradeResultList(
  body: TradeRequest,
  leagueId: string,
): Promise<SearchResult> {
  let data = cache.get<SearchResult>([body, leagueId]);

  if (!data) {
    preventQueueCreation([{ count: 1, limiters: RATE_LIMIT_RULES.EXCHANGE }]);

    // [port] `waitMulti` + `Host.proxy`, timed (trade-request.ts)
    const response = await tradeRequest(
      "exchange",
      RATE_LIMIT_RULES.EXCHANGE,
      `${getTradeEndpoint()}/api/trade2/exchange/${leagueId}`,
      {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
    );
    adjustRateLimits(RATE_LIMIT_RULES.EXCHANGE, response.headers);

    const _data = (await response.json()) as TradeResponse<SearchResult>;
    if (_data.error) {
      throw new Error(_data.error.message);
    } else {
      data = _data;
    }

    cache.set<SearchResult>(
      [body, leagueId],
      data,
      Cache.deriveTtl(...RATE_LIMIT_RULES.EXCHANGE),
    );
  }

  return data;
}

function toPricingResult(
  result: FetchResult,
  opts: { accountName: string },
  offer: number,
): PricingResult {
  return {
    id: result.id,
    relativeDate:
      DateTime.fromISO(result.listing.indexed).toRelative({ style: "short" }) ??
      "",
    exchangeAmount: result.listing.offers[offer].exchange.amount,
    itemAmount: result.listing.offers[offer].item.amount,
    stock: result.listing.offers[offer].item.stock,
    isMine: result.listing.account.name === opts.accountName,
    ign: result.listing.account.lastCharacterName,
    accountName: result.listing.account.name,
    accountStatus: result.listing.account.online
      ? result.listing.account.online.status === "afk"
        ? "afk"
        : "online"
      : "offline",
  };
}

export interface BulkSearch {
  queryId: string;
  haveTag: string;
  total: number;
  listed: PricingResult[];
}

export function createTradeRequest(
  filters: ItemFilters,
  item: ParsedItem,
  have: string[],
): TradeRequest {
  if (
    filters.trade.listingType === "securable" ||
    filters.trade.listingType === "available"
  ) {
    console.error(
      "securable and available are not supported for bulk, you shouldn't ever see this",
    );
    filters.trade.listingType = "online";
  }
  return {
    engine: "new",
    query: {
      have,
      want: [tradeTag(item)!],
      status: {
        option: filters.trade.listingType,
      },
      minimum:
        filters.stackSize && !filters.stackSize.disabled
          ? filters.stackSize.value
          : undefined,
      // fulfillable: null
    },
    sort: { have: "asc" },
  };
}

const SHOW_RESULTS = 8;

/**
 * Bulk search. Changes from EE2 (price-of-exile-2):
 * - A listing with several offers (one seller, items priced apart, as logbooks are) gives a row per
 *   offer in the currency; EE2 dropped such listings, and an item sold that way had no rows at all.
 * - `listed` holds every offer found, cheapest first, not the first 8: the app hides bait offers
 *   first and shows 8 of the rest, so 8 cheap bait offers no longer leave the table empty.
 * - Any currency but divine with fewer than 8 offers in an incomplete combined answer is loaded on
 *   demand (EE2: exalted only, at over 100 found), as its guessed total would show offers never loaded.
 */
export async function execBulkSearch(
  item: ParsedItem,
  filters: ItemFilters,
  have: string[],
  opts: { accountName: string },
): Promise<Array<BulkSearch | null>> {
  const query = await requestTradeResultList(
    createTradeRequest(filters, item, have),
    filters.trade.league,
  );

  const results = Object.values(query.result);
  const incomplete = results.length < query.total;

  const resultByHave = have.map((tradeTag) => {
    const offers = results.flatMap((result) =>
      result.listing.offers.flatMap((offer, index) =>
        offer.exchange.currency === tradeTag ? [{ result, index }] : [],
      ),
    );
    const listingsTag = new Set(offers.map(({ result }) => result.id)).size;

    const loadedOnDemand =
      tradeTag !== "divine" &&
      have.length > 1 &&
      offers.length < SHOW_RESULTS &&
      incomplete;
    if (loadedOnDemand) return null;

    const price = ({ result, index }: (typeof offers)[number]) =>
      result.listing.offers[index].exchange.amount /
      result.listing.offers[index].item.amount;
    const listed = offers
      .sort((a, b) => price(a) - price(b))
      .map(({ result, index }) => {
        const row = toPricingResult(result, opts, index);
        return result.listing.offers.length > 1
          ? { ...row, id: `${row.id}:${index}` }
          : row;
      });

    const chaosIsLoaded =
      tradeTag === "divine" &&
      listingsTag < results.length &&
      (results.length - listingsTag >= SHOW_RESULTS || !incomplete);

    return {
      queryId: query.id,
      haveTag: tradeTag,
      // this is a best guess when making request with multiple `have` currencies
      total: chaosIsLoaded
        ? listingsTag
        : query.total - (results.length - listingsTag),
      listed,
    };
  });

  return resultByHave;
}
