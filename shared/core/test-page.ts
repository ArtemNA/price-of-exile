import { invoke } from '@tauri-apps/api/core';
import { setHttpFetch } from './http';

/**
 * A test with a folder of answers (debug builds with POE_TEST_DIR, `src-tauri/src/test_instance.rs`): the page's
 * HTTP requests are answered from files and never reach a site; `testLog` writes to the app's log. A release
 * gets `false` from the host and changes nothing.
 */
export async function installTestPage(): Promise<void> {
  if (!(await invoke<boolean>('has_test_answers'))) return;
  Object.assign(window, { testLog: (text: unknown) => invoke<void>('test_log', { text: String(text) }) });
  // Errors of the page go to the same log: nobody sees its console on a hidden desktop.
  const report = (error: unknown) => void invoke('test_log', { text: `page error: ${error instanceof Error ? error.stack : String(error)}` });
  window.addEventListener('error', (event) => report(event.error ?? event.message));
  window.addEventListener('unhandledrejection', (event) => report(event.reason));
  const consoleError = console.error;
  console.error = (...args: unknown[]) => {
    consoleError(...args);
    args.forEach(report);
  };
  setHttpFetch(async (input, init) => {
    const body = typeof init?.body === 'string' ? init.body : null;
    const answer = await invoke<string | null>('test_fetch', { url: String(input), body });
    if (answer == null) throw new Error('no saved answer');
    // Wide limits, so a run of checks is not held back by the ones of the trade site.
    const limits = { 'x-rate-limit-rules': 'Ip', 'x-rate-limit-ip': '1000:1:1', 'x-rate-limit-ip-state': '1:1:0' };
    return new Response(answer, { status: 200, headers: { 'content-type': 'application/json', ...limits } });
  });
}
