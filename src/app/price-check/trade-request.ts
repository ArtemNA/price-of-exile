import { computed, signal, untracked } from '@angular/core';
import { RateLimiter } from '../../lib/ee2/web/price-check/trade/RateLimiter';
import { TRADE_WAIT } from '../constants';
import { Host } from '../ee2-shims/ipc';
import { host } from '../host';
import { limiterUsage } from './listing-summary';

// Every request to the trade API goes through `tradeRequest`: it waits for its turn under the site's
// limits, then for the answer. The two are timed apart, so the log says which of them was slow, and
// the price check says it while the wait lasts (`tradeWaitNote`).

export type TradeRequestKind = 'search' | 'fetch' | 'exchange';

interface Wait {
  /** Which search it belongs to (`startTradeWaits`). */
  run: number;
  since: number;
  /** Set while it waits for the limits; after that it waits for the site. */
  limiters: Iterable<RateLimiter> | null;
}

/** Why the prices are not here yet: the site (seconds it has taken), or our turn under its limits (seconds left). */
export interface TradeWaitNote {
  reason: 'site' | 'limit';
  seconds: number;
}

const waits = signal<readonly Wait[]>([]);
const now = signal(0);
let run = 0;
let timer: ReturnType<typeof setInterval> | undefined;

/** Untracked: a search may start inside an effect, which must not run again when a wait ends. */
function updateWaits(change: (all: readonly Wait[]) => readonly Wait[]): void {
  const next = change(untracked(waits));
  now.set(Date.now());
  waits.set(next);
  if (next.length && timer === undefined) timer = setInterval(() => now.set(Date.now()), TRADE_WAIT.tickMs);
  if (!next.length) {
    clearInterval(timer);
    timer = undefined;
  }
}

/** A new search starts: requests still on their way for the one before no longer explain its wait. */
export function startTradeWaits(): void {
  run += 1;
  updateWaits(() => []);
}

/** Null while nothing takes long. The site goes first: a batch in the queue may follow one it has not answered. */
export const tradeWaitNote = computed<TradeWaitNote | null>(() => {
  const time = now();
  let queued: number | undefined;
  let oldest: number | undefined;
  for (const { since, limiters } of waits()) {
    if (limiters) {
      if (time - since >= TRADE_WAIT.limitNoteMs) {
        queued = Math.min(queued ?? Infinity, RateLimiter.estimateTime(1, limiters));
      }
    } else if (time - since >= TRADE_WAIT.siteNoteMs) {
      oldest = Math.min(oldest ?? Infinity, since);
    }
  }
  if (oldest !== undefined) return { reason: 'site', seconds: Math.floor((time - oldest) / 1000) };
  if (queued !== undefined) return { reason: 'limit', seconds: Math.max(1, Math.ceil(queued / 1000)) };
  return null;
});

/**
 * Waits for a turn under `limiters`, sends the request and returns the whole answer (its body read,
 * so a slow download counts as the site's time).
 */
export async function tradeRequest(kind: TradeRequestKind, limiters: Set<RateLimiter>, url: string, init?: RequestInit): Promise<Response> {
  const started = Date.now();
  const wait: Wait = { run, since: started, limiters };
  let current = wait;
  // A request of an earlier search is timed for the log, but not shown.
  const replace = (next: Wait | null) => {
    const previous = current;
    if (next) current = next;
    updateWaits((all) => {
      const rest = all.filter((other) => other !== previous);
      return next && next.run === run ? [...rest, next] : rest;
    });
  };
  updateWaits((all) => [...all, wait]);

  let sent = started;
  let status: number | null = null;
  let error: string | null = null;
  try {
    await RateLimiter.waitMulti(limiters);
    sent = Date.now();
    replace({ run: wait.run, since: sent, limiters: null });
    const response = await Host.proxy(url, init);
    status = response.status;
    const body = await response.text();
    return new Response(body, { status: response.status, headers: response.headers });
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
    throw e;
  } finally {
    const done = Date.now();
    replace(null);
    // A moment later: the caller has then taken over the site's own count of our requests
    // (`adjustRateLimits`), which includes other programs on this computer.
    setTimeout(() => {
      const usage = limiterUsage(limiters);
      host.logTrade({
        kind,
        status,
        error,
        queueMs: sent - started,
        siteMs: done - sent,
        limit: usage ? `${usage.used}/${usage.max}` : '-',
      });
    });
  }
}
