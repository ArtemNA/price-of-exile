// The app windows cancel the WebView2 right-click menu and browser keys (FINDINGS F-90).
import { describe, expect, it } from 'vitest';
import { installNoBrowserUi, keyCombo } from '../src/app/core/no-browser-ui';

type Listener = (e: Event) => void;

/** A minimal event target that runs listeners like the page would. */
function page() {
  const listeners = new Map<string, Listener[]>();
  const target = {
    addEventListener: (type: string, fn: Listener) => listeners.set(type, [...(listeners.get(type) ?? []), fn]),
  };
  installNoBrowserUi(target as unknown as Window);
  return (type: string, init: Record<string, unknown> = {}) => {
    let prevented = false;
    const event = { type, ...init, preventDefault: () => (prevented = true) } as unknown as Event;
    for (const fn of listeners.get(type) ?? []) fn(event);
    return prevented;
  };
}

const key = (code: string, mods: { ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean } = {}) => ({
  code,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
});

describe('no browser UI in the app windows', () => {
  it('cancels the right-click menu', () => {
    expect(page()('contextmenu')).toBe(true);
  });

  it('cancels reload, print, find, devtools, back and zoom keys', () => {
    const dispatch = page();
    for (const k of [
      key('F5'),
      key('KeyR', { ctrlKey: true }),
      key('KeyP', { ctrlKey: true }),
      key('KeyF', { ctrlKey: true }),
      key('KeyI', { ctrlKey: true, shiftKey: true }),
      key('F12'),
      key('ArrowLeft', { altKey: true }),
      key('Equal', { ctrlKey: true }),
    ]) {
      expect(dispatch('keydown', k), keyCombo(k)).toBe(true);
    }
  });

  it('leaves typing and editing keys alone', () => {
    const dispatch = page();
    for (const k of [
      key('KeyR'),
      key('KeyC', { ctrlKey: true }),
      key('KeyV', { ctrlKey: true }),
      key('KeyA', { ctrlKey: true }),
      key('KeyZ', { ctrlKey: true }),
      key('Backspace'),
      key('ArrowLeft'),
    ]) {
      expect(dispatch('keydown', k), keyCombo(k)).toBe(false);
    }
  });

  it('cancels the back and forward mouse buttons and Ctrl + wheel, not plain clicks or scrolling', () => {
    const dispatch = page();
    expect(dispatch('mouseup', { button: 3 })).toBe(true);
    expect(dispatch('auxclick', { button: 4 })).toBe(true);
    expect(dispatch('mouseup', { button: 0 })).toBe(false);
    expect(dispatch('wheel', { ctrlKey: true })).toBe(true);
    expect(dispatch('wheel', { ctrlKey: false })).toBe(false);
  });
});
