import { signal } from '@angular/core';

/**
 * Whether the popup's content may be seen. The host shows the (transparent) window as soon as a hotkey is
 * pressed, before the page has the item: until the new item is drawn and the window has its size, the old
 * item would flash for a moment. So the content is invisible from the popup hiding until the next check is drawn.
 */
const revealed = signal(true);
export const popupRevealed = revealed.asReadonly();

/** Counts the checks the popup was given: the views fit the window again for each, also for the same text twice. */
const check = signal(0);
export const popupCheck = check.asReadonly();

/** However the page fares with a check, its content shows after this long. */
const REVEAL_FALLBACK_MS = 600;
let fallback: ReturnType<typeof setTimeout> | undefined;
/** Each conceal's number: a reveal asked for before it is dropped. */
let concealed = 0;
let hidden = false;

/** The popup hid: nothing shows until the next check, however long that takes. */
export function popupHidden(): void {
  hidden = true;
  concealed++;
  clearTimeout(fallback);
  revealed.set(false);
}

export function isPopupHidden(): boolean {
  return hidden;
}

/** A check is on its way. */
export function concealPopup(): void {
  hidden = false;
  concealed++;
  revealed.set(false);
  clearTimeout(fallback);
  fallback = setTimeout(() => revealed.set(true), REVEAL_FALLBACK_MS);
}

/** The check's data is there: the view draws it and fits the window. */
export function popupHasCheck(): void {
  check.update((n) => n + 1);
}

/** Shows the content once a frame has the layout (two frames: the resize, then the layout). */
export function revealPopup(): void {
  const asked = concealed;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (hidden || asked !== concealed) return;
      clearTimeout(fallback);
      revealed.set(true);
    }),
  );
}
