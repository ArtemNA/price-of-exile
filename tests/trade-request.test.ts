import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RateLimiter } from '../src/lib/ee2/web/price-check/trade/RateLimiter';
import { adjustRateLimits } from '../src/lib/ee2/web/price-check/trade/common';
import { setHttpFetch } from '../src/app/core/http';
import { host, type TradeTiming } from '../src/app/host';
import { startTradeWaits, tradeRequest, tradeWaitNote } from '../src/app/price-check/trade-request';

const URL_SEARCH = 'www.pathofexile.com/api/trade2/search/Standard';

/** A site that answers after `ms`. */
const site = (ms: number, body = '{"ok":1}') =>
  setHttpFetch(() => new Promise((resolve) => setTimeout(() => resolve(new Response(body, { status: 200, headers: { 'x-a': 'b' } })), ms)));

let logged: TradeTiming[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  logged = [];
  vi.spyOn(host, 'logTrade').mockImplementation((timing) => void logged.push(timing));
  startTradeWaits();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('tradeRequest', () => {
  it('hands over the answer and logs the site’s time', async () => {
    site(840);
    const request = tradeRequest('search', new Set([new RateLimiter(15, 60)]), URL_SEARCH);
    await vi.advanceTimersByTimeAsync(840);
    const response = await request;
    expect(await response.json()).toEqual({ ok: 1 });
    expect(response.headers.get('x-a')).toBe('b');
    await vi.advanceTimersByTimeAsync(1);
    expect(logged).toEqual([{ kind: 'search', status: 200, error: null, queueMs: 0, siteMs: 840, limit: '1/15' }]);
  });

  it('times the queue for the limits apart from the site', async () => {
    site(200);
    const limiters = new Set([new RateLimiter(1, 10)]);
    await RateLimiter.waitMulti(limiters);
    const request = tradeRequest('fetch', limiters, URL_SEARCH);
    await vi.advanceTimersByTimeAsync(10_200);
    await request;
    await vi.advanceTimersByTimeAsync(1);
    expect(logged).toMatchObject([{ kind: 'fetch', queueMs: 10_000, siteMs: 200 }]);
  });

  it('logs the limit as the site counts it, other programs included', async () => {
    const headers = { 'x-rate-limit-rules': 'Ip', 'x-rate-limit-ip': '50:300:300', 'x-rate-limit-ip-state': '31:300:0' };
    setHttpFetch(() => Promise.resolve(new Response('{}', { headers })));
    const limiters = new Set<RateLimiter>();
    adjustRateLimits(limiters, (await tradeRequest('fetch', limiters, URL_SEARCH)).headers);
    await vi.advanceTimersByTimeAsync(1);
    expect(logged).toMatchObject([{ limit: '31/50' }]);
  });

  it('logs a failed request and passes its error on', async () => {
    setHttpFetch(() => Promise.reject('offline'));
    await expect(tradeRequest('search', new Set(), URL_SEARCH)).rejects.toThrow('No connection');
    await vi.advanceTimersByTimeAsync(1);
    expect(logged).toMatchObject([{ status: null, error: expect.stringContaining('No connection') }]);
    expect(tradeWaitNote()).toBeNull();
  });
});

describe('tradeWaitNote', () => {
  it('names the site once it takes 3 seconds, until it answers', async () => {
    site(8_000);
    const request = tradeRequest('search', new Set(), URL_SEARCH);
    await vi.advanceTimersByTimeAsync(2_500);
    expect(tradeWaitNote()).toBeNull();
    await vi.advanceTimersByTimeAsync(2_500);
    expect(tradeWaitNote()).toEqual({ reason: 'site', seconds: 5 });
    await vi.advanceTimersByTimeAsync(3_000);
    await request;
    expect(tradeWaitNote()).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(vi.getTimerCount()).toBe(0); // the clock of the note stopped
  });

  it('names the limit with the seconds left', async () => {
    site(0);
    const limiters = new Set([new RateLimiter(1, 60)]);
    await RateLimiter.waitMulti(limiters);
    const request = tradeRequest('fetch', limiters, URL_SEARCH);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(tradeWaitNote()).toEqual({ reason: 'limit', seconds: 40 });
    await vi.advanceTimersByTimeAsync(41_000);
    await request;
    expect(tradeWaitNote()).toBeNull();
  });

  it('forgets the requests of an earlier search, also those that leave the queue later', async () => {
    site(10_000);
    const limiters = new Set([new RateLimiter(1, 5)]);
    await RateLimiter.waitMulti(limiters);
    const sent = tradeRequest('search', new Set(), URL_SEARCH);
    const queued = tradeRequest('fetch', limiters, URL_SEARCH);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(tradeWaitNote()?.reason).toBe('site');
    startTradeWaits();
    expect(tradeWaitNote()).toBeNull();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(tradeWaitNote()).toBeNull();
    await vi.advanceTimersByTimeAsync(10_000);
    await Promise.all([sent, queued]);
    await vi.advanceTimersByTimeAsync(1);
    expect(logged).toHaveLength(2);
  });
});
