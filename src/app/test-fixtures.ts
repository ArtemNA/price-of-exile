/**
 * Test instance only: trade site answers a test on a hidden desktop gives the popup
 * (`trade <search.json> <fetch.json>` in `src-tauri/src/test_trigger.rs`), so the listings come
 * from saved files instead of the site. Empty in a release: nothing ever sets them.
 */
let trade: { search: string; fetch: string } | null = null;

export function setTestTrade(answers: { search: string; fetch: string }): void {
  trade = answers;
}

let testLog: ((text: string) => void) | null = null;

export function setTestLog(log: (text: string) => void): void {
  testLog = log;
}

/** A line for the test's log (timings and the like); nothing in a release. */
export function testReport(text: string): void {
  testLog?.(text);
}

/** A saved answer file may say how slow the site is: `"testDelayMs": 8000` at its top level. */
export async function testTradeDelay(url: string): Promise<void> {
  const file = url.includes('/api/trade2/fetch/') ? trade?.fetch : trade?.search;
  const ms = (JSON.parse(file ?? '{}') as { testDelayMs?: number }).testDelayMs;
  if (ms) await new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * The saved answer for a trade search, fetch or bulk exchange URL, or null to ask the site. Bulk
 * exchange answers come from the search file's `exchange`, keyed by the currencies paid with
 * ("exalted,divine,chaos"); each exchange request is logged as "[test] exchange query <have>".
 */
export function testTradeResponse(url: string, init?: RequestInit): Response | null {
  if (!trade) return null;
  if (url.includes('/api/trade2/exchange/')) {
    const have = (JSON.parse(String(init?.body)) as { query: { have: string[] } }).query.have.join(',');
    testReport(`[test] exchange query ${have}`);
    const answer = (JSON.parse(trade.search) as { exchange?: Record<string, unknown> }).exchange?.[have];
    // No saved answer: an error, never a request to the site.
    return Response.json(answer ?? { error: { code: 0, message: `no saved exchange answer for ${have}` } });
  }
  if (url.includes('/api/trade2/search/')) testReport(`[test] search query ${String(init?.body)}`);
  const body = url.includes('/api/trade2/search/') ? trade.search : url.includes('/api/trade2/fetch/') ? trade.fetch : null;
  return body == null ? null : new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
}
