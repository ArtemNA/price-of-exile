import type { ExchangeSide } from '../core/exchange';

/** Hours of trades shown under the currencies. */
export const MARKET_ROWS = 6;

export interface MarketTab {
  paid: ExchangeSide['paid'];
  /** How many of the item went for it over the day. */
  count: number;
  /** One item in it, on average. */
  average: string;
}

export interface MarketRow {
  /** When, on the user's clock: "16:00–17:00". */
  hours: string;
  price: string;
  count: number;
  /** Of the busiest hour shown, in percent: the bar's length. */
  share: number;
}

const HOUR_S = 3600;
const amount = (value: number) => (value >= 100 ? Math.round(value) : value >= 10 ? Number(value.toFixed(1)) : Number(value.toFixed(2)));

/** One item's price as the exchange says it: "7.29", and "1 / 21" where one of the currency buys many. */
export function marketPrice(paid: number, count: number): string {
  const price = paid / count;
  return price >= 0.1 ? String(amount(price)) : `1 / ${amount(count / paid)}`;
}

/** The currencies the item was swapped for, the most used first. */
export function marketTabs(sides: readonly ExchangeSide[]): MarketTab[] {
  return sides
    .map(({ paid, hours }) => {
      const count = hours.reduce((sum, hour) => sum + hour[1], 0);
      return { paid, count, average: marketPrice(hours.reduce((sum, hour) => sum + hour[2], 0), count) };
    })
    .sort((a, b) => b.count - a.count);
}

/** The currency to open with: the one the price above is in, else the most used. */
export function openingSide(sides: readonly ExchangeSide[], priceIn: string | undefined): ExchangeSide['paid'] | undefined {
  return sides.find((side) => side.paid === priceIn)?.paid ?? marketTabs(sides)[0]?.paid;
}

/** The newest hours in which anything was swapped for the currency. `clock`: unix seconds as the user's time. */
export function marketRows(side: ExchangeSide | undefined, clock: (seconds: number) => string): MarketRow[] {
  const hours = side?.hours.slice(0, MARKET_ROWS) ?? [];
  const busiest = Math.max(...hours.map((hour) => hour[1]));
  return hours.map(([start, count, paid]) => ({
    hours: `${clock(start)}–${clock(start + HOUR_S)}`,
    price: marketPrice(paid, count),
    count,
    share: Math.round((count / busiest) * 100),
  }));
}
