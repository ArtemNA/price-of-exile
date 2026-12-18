import { invoke } from '@tauri-apps/api/core';
import { setHttpFetch } from './core/http';

/**
 * Test instance only (debug builds with POE_TEST_DIR, `src-tauri/src/test_instance.rs`): the page's HTTP
 * requests are answered from files and never reach a site; `testLog` writes to the app's log. A release
 * gets `false` from the host and changes nothing.
 */
export async function installTestHooks(): Promise<void> {
  if (!(await invoke<boolean>('is_test_instance'))) return;
  Object.assign(window, { testLog: (text: unknown) => invoke<void>('test_log', { text: String(text) }) });
  setHttpFetch(async (input, init) => {
    const body = typeof init?.body === 'string' ? init.body : null;
    const answer = await invoke<string | null>('test_fetch', { url: String(input), body });
    if (answer == null) throw new Error('no saved answer');
    return new Response(answer, { status: 200, headers: { 'content-type': 'application/json' } });
  });
}
