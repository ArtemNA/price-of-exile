import { signal } from '@angular/core';
import type { CraftMod } from './page';
import type { LoadedPage } from './source';

/** The item whose check the player turned into the craft helper. Not kept: the next item check opens small again. */
const opened = signal<object | null>(null);
/** The item the helper was opened on last, for its hotkey. */
let last: object | null = null;
/** The player closed the helper: a pinned one does not come back by itself. */
let away = false;

/** The helper stays over the game: clicks beside it and Esc are the game's. Until the app closes. */
const pin = signal(false);
export const craftPinned = pin.asReadonly();
export function toggleCraftPin(): void {
  pin.update((on) => !on);
}

export const craftOpenFor = (item: object): boolean => opened() === item;
export const lastCrafted = (): object | null => last;

export function setCraftOpen(item: object, open: boolean): void {
  opened.set(open ? item : null);
  if (open) last = item;
  away = !open;
}

export function putCraftAway(): void {
  away = true;
}

/** Pinned and not closed by the player: whatever hid it, it comes back. */
export const craftStays = (): boolean => pin() && !away && last !== null;

/** What the player set up in the helper, for when it is drawn again on the same item. */
export interface CraftState {
  lang: string;
  loaded: LoadedPage | null;
  planned: CraftMod[];
  removed: ReadonlySet<string>;
  waiting: CraftMod | null;
  asRare: boolean;
  source: string | null;
  query: string;
  tags: readonly string[];
  tagsOpen: boolean;
  picked: string | null;
  /** Of the list, px. */
  scroll: number;
}

/** Of one item: the one before is gone. */
let kept: { item: object; state: CraftState } | null = null;

export function keepCraft(item: object, state: CraftState): void {
  kept = { item, state };
}

/** `lang`: for what is in the language of the game data. */
export function keptCraft(item: object, lang?: string): CraftState | null {
  return kept?.item === item && (lang === undefined || kept.state.lang === lang) ? kept.state : null;
}
