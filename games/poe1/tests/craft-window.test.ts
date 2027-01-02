import { signal } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ParsedItem } from '@/parser';

const { calls, state } = vi.hoisted(() => ({ calls: [] as string[], state: { inFront: true } }));
vi.mock('@tauri-apps/api/event', () => ({ listen: () => Promise.resolve(() => undefined) }));
vi.mock('@angular/core', async (actual) => ({ ...(await actual<object>()), effect: () => undefined }));
vi.mock('../src/app/host', () => ({
  host: {
    hidePopup: () => void calls.push('hide'),
    popupReleaseFocus: async () => void calls.push('release'),
    showCraft: async ({ x }: { x: number }) => (calls.push(`show at ${x}`), state.inFront),
    pinPopup: async () => undefined,
  },
}));

const item = (name: string) => ({ name }) as unknown as ParsedItem;

describe('the craft helper put away and brought back', () => {
  let open: typeof import('@shared/craft/open');
  let reveal: typeof import('@shared/popup/reveal');
  let craft: import('@shared/craft/craft-window').CraftWindow;
  /** What the popup has. */
  const now = signal<ParsedItem | null>(null);
  const settle = () => new Promise((done) => setTimeout(done));
  const [ring, belt] = [item('ring'), item('belt')];
  /** The host hid the popup, as it does for any reason. */
  const hidden = async () => {
    reveal.popupHidden();
    craft.comeBack();
    await settle();
  };
  const check = (next: ParsedItem) => {
    reveal.concealPopup();
    now.set(next);
  };

  beforeEach(async () => {
    vi.resetModules();
    open = await import('@shared/craft/open');
    reveal = await import('@shared/popup/reveal');
    const { CraftWindow } = await import('@shared/craft/craft-window');
    const shown = Object.assign(() => now() !== null && open.craftOpenFor(now()!), {}) as never;
    craft = new CraftWindow({ shown, show: (next) => (now.set(next), open.setCraftOpen(next, true)), fit: () => calls.push('fit') });
    now.set(null);
    state.inFront = true;
    craft.checked(ring, { x: 7, y: 0 });
    check(ring);
    open.setCraftOpen(ring, true);
    calls.length = 0;
  });

  it('by one key', async () => {
    craft.toggle();
    expect(calls).toEqual(['hide']);
    await hidden();
    calls.length = 0;
    craft.toggle();
    await settle();
    expect(calls).toEqual(['release', 'show at 7', 'fit']);
    expect(reveal.isPopupHidden()).toBe(false);
  });

  it('after another item was checked', async () => {
    check(belt);
    craft.toggle();
    await settle();
    expect([now(), calls.includes('hide')]).toEqual([ring, false]);
  });

  it('does nothing before it was ever opened', async () => {
    vi.resetModules();
    const { CraftWindow } = await import('@shared/craft/craft-window');
    new CraftWindow({ shown: signal(false), show: () => calls.push('page'), fit: () => undefined }).toggle();
    await settle();
    expect(calls).toEqual([]);
  });

  it('comes back by itself only pinned, and not when the player closed it', async () => {
    await hidden();
    expect(calls).toEqual([]);
    craft.toggle();
    await settle();
    open.toggleCraftPin();
    check(belt);
    calls.length = 0;
    // Closing the other check does not put the helper away.
    craft.close();
    await hidden();
    expect([now(), calls]).toEqual([ring, ['hide', 'release', 'show at 7', 'fit']]);
    calls.length = 0;
    craft.close();
    await hidden();
    expect(calls).toEqual(['hide']);
  });

  it('pinned, waits for the game while another window is in front', async () => {
    open.toggleCraftPin();
    state.inFront = false;
    await hidden();
    expect([calls.includes('fit'), reveal.isPopupHidden()]).toEqual([false, true]);
    state.inFront = true;
    craft.comeBack();
    await settle();
    expect(calls.at(-1)).toBe('fit');
  });

  it('pinned, leaves Esc to the game', () => {
    craft.escape();
    expect(calls).toEqual(['hide']);
    calls.length = 0;
    open.toggleCraftPin();
    craft.escape();
    expect(calls).toEqual(['release']);
  });
});
