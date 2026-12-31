import { signal } from '@angular/core';

/** Whether the item check opens with the craft helper: closed until the player opens it, and then as it was left. */
const KEY = 'craft-open';
function stored(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}
const open = signal(stored());
export const craftOpen = open.asReadonly();

export function setCraftOpen(next: boolean): void {
  open.set(next);
  try {
    localStorage.setItem(KEY, next ? '1' : '0');
  } catch {
    // Until the app closes.
  }
}
