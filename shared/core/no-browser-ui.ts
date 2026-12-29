import { BLOCKED_BROWSER_KEYS, BLOCKED_MOUSE_BUTTONS } from '@game/constants';

/** "Ctrl+Shift+KeyR" for a key event (modifiers in a fixed order, then `code`). */
export function keyCombo(e: Pick<KeyboardEvent, 'ctrlKey' | 'shiftKey' | 'altKey' | 'code'>): string {
  return [e.ctrlKey && 'Ctrl', e.shiftKey && 'Shift', e.altKey && 'Alt', e.code].filter(Boolean).join('+');
}

const blockedKeys = new Set(BLOCKED_BROWSER_KEYS);

/**
 * The app's windows are WebView2 pages: without this a right click opens the browser menu (Back,
 * Refresh, Save as, Print, More tools, Inspect) and F5, Ctrl+P, Ctrl+F, Alt+Left… act as in a browser.
 * The WebView2 setting AreDefaultContextMenusEnabled = false did not hide the menu on an already
 * loaded page, so the page cancels these events itself. Capture phase, so it runs
 * first; it only cancels the default action, the app's own handlers still see the event.
 */
export function installNoBrowserUi(target: Pick<Window, 'addEventListener'>): void {
  target.addEventListener('contextmenu', (e) => e.preventDefault(), { capture: true });
  target.addEventListener(
    'keydown',
    (e) => {
      if (blockedKeys.has(keyCombo(e as KeyboardEvent))) e.preventDefault();
    },
    { capture: true },
  );
  for (const type of ['mousedown', 'mouseup', 'auxclick'] as const) {
    target.addEventListener(
      type,
      (e) => {
        if (BLOCKED_MOUSE_BUTTONS.includes((e as MouseEvent).button)) e.preventDefault();
      },
      { capture: true },
    );
  }
  // Ctrl + wheel zooms the page. Ctrl may still be held from the price check hotkey, so scroll as without it.
  // Bubble phase: a field that uses the wheel itself has cancelled the event by now.
  target.addEventListener(
    'wheel',
    (event) => {
      const e = event as WheelEvent;
      if (!e.ctrlKey || e.defaultPrevented) return;
      e.preventDefault();
      scrollNearest(e.composedPath(), e.deltaY, (element) => getComputedStyle(element).overflowY);
    },
    { passive: false },
  );
}

/** Scrolls the first element of `path` (inner to outer) that can go further by `delta`, as the wheel does. */
export function scrollNearest(path: EventTarget[], delta: number, overflowY: (element: Element) => string): void {
  for (const target of path) {
    const element = target as Element;
    if (!(element.scrollHeight > element.clientHeight) || !['auto', 'scroll'].includes(overflowY(element))) continue;
    const before = element.scrollTop;
    element.scrollTop += delta;
    if (element.scrollTop !== before) return;
  }
}
