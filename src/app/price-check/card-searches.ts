// The searches of the checked item and which of them is on. The card has no modes to keep track of: it opens
// on its own choice and says "Auto"; any change to what is searched makes it "Edited", with a way back.
// "All mods" and "No mods" are one-off actions. Items without the card's searches just switch APT's presets.

import { computed, signal } from '@angular/core';
import { activePreset, type Presets } from './price-check';
import { CARD_PRESET_IDS, cardProfile, sameSearch } from './search-card';

export class CardSearches {
  readonly presets = signal<Presets | null>(null);
  /** Every mod found nothing, so the card's pick was searched instead (said under the card). */
  readonly fellBack = signal(false);
  private readonly autoId = signal<string | null>(null);
  private readonly edited = signal(false);
  /** The fallback is for the search an item starts by itself, until anything is changed. */
  private armed = false;

  readonly state = computed<'auto' | 'edited' | null>(() => {
    const presets = this.presets();
    if (!presets || !cardProfile(presets.active)) return null;
    return !this.edited() && presets.active === this.autoId() ? 'auto' : 'edited';
  });

  /** A new item. `searchesItself`: its first search starts without the user. */
  start(presets: Presets | null, searchesItself: boolean): void {
    this.presets.set(presets);
    this.autoId.set(presets?.active ?? null);
    this.edited.set(false);
    this.fellBack.set(false);
    this.armed = searchesItself;
  }

  /** The same item afresh on `id` (null: the card's own choice). Who sells and in what currency stays. */
  apply(fresh: Presets, id: string | null): void {
    const current = this.presets();
    if (!current) return;
    const { trade } = activePreset(current).filters;
    for (const preset of fresh.presets) preset.filters.trade = { ...trade };
    const active = id && fresh.presets.some((preset) => preset.id === id) ? id : fresh.active;
    this.changed(false);
    this.presets.set({ ...fresh, active });
    // Back on the card's own choice, also when a fallback had moved it to the pick.
    if (id == null) this.autoId.set(active);
    this.edited.set(active !== this.autoId());
  }

  select(id: string): void {
    this.presets.update((presets) => presets && { ...presets, active: id });
  }

  /** The user changed the search; `edit`: what is searched, not who sells it. */
  changed(edit = true): void {
    if (edit) this.edited.set(true);
    this.fellBack.set(false);
    this.armed = false;
  }

  /** The item's own first search found `total` listings: true when the card's pick should be searched instead. */
  fallBack(total: number): boolean {
    const presets = this.presets();
    if (!this.armed || !presets) return false;
    this.armed = false;
    if (total > 0 || cardProfile(presets.active) !== 'exact') return false;
    const quick = presets.presets.find((preset) => preset.id === CARD_PRESET_IDS.quick);
    if (!quick || sameSearch(quick, activePreset(presets))) return false;
    this.select(quick.id);
    this.autoId.set(quick.id); // the card's own step: still "Auto"
    this.fellBack.set(true);
    return true;
  }
}

/** "Retry after 4 seconds" (the trade site's limits leave no room for a search now): how long to wait, ms. */
export function retryAfter(error: string | null): number | null {
  const wait = /^Retry after (\d+) seconds$/.exec(error ?? '');
  return wait ? Number(wait[1]) * 1000 + 300 : null;
}
