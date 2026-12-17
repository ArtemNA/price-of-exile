import { signal } from '@angular/core';

/**
 * Whether the popup's content may be seen. The host shows the (transparent) window as soon as a
 * hotkey is pressed, before the page has the item: until the new item is drawn and the window has
 * its final size and side, the old item, the default size and the old side would flash for a moment.
 * The content stays invisible from the hotkey (and from the window being hidden) until then.
 */
export const popupRevealed = signal(true);

/** However the page fares, the content shows after this long (a check that never reports it is drawn). */
const REVEAL_FALLBACK_MS = 600;
let fallback = 0;

export function concealPopup(): void {
  popupRevealed.set(false);
  clearTimeout(fallback);
  fallback = window.setTimeout(() => popupRevealed.set(true), REVEAL_FALLBACK_MS);
}

/** Shows the content once the next frame has the layout (two frames: the resize, then the layout). */
export function revealPopup(): void {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      clearTimeout(fallback);
      popupRevealed.set(true);
    }),
  );
}
