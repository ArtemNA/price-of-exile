import { Component, computed } from '@angular/core';
import { OtherGame } from '@shared/settings/other-game';
import { PriceSourceSetting } from '@shared/settings/price-source';
import { LISTING_TYPES } from '../constants';
import { TrPipe } from '../core/i18n';
import { type PriceCheckSettings, settings, updateSettings } from '../core/settings';
import { scopeLabel } from '../price-check/item-editor';

/** Settings → Price check: whose listings and where the prices come from, as Path of Exile 2 has them. */
@Component({
  selector: 'app-price-settings',
  imports: [OtherGame, PriceSourceSetting, TrPipe],
  template: `
    <div class="flex flex-col gap-1.5">
      <span class="text-bright">{{ 'Listings by default' | tr }}</span>
      <div class="flex gap-1">
        @for (option of listingTypes; track option.value) {
          <button class="h-8 border px-3"
            [class]="settings().priceCheck.listingType === option.value ? 'border-gold bg-selected text-gold-soft' : 'border-line-strong bg-raised hover:border-gold'"
            [attr.aria-pressed]="settings().priceCheck.listingType === option.value" [title]="option.hint | tr"
            (click)="set({ listingType: option.value })">{{ option.label | tr }}</button>
        }
      </div>
      <span class="text-[12px] text-muted">{{ 'Instant buyout: merchant tabs only, no whispers. The price check can change it for one search.' | tr }}</span>
    </div>
    <div class="flex flex-col gap-1.5">
      <app-price-source label="Expedition and Ritual prices and the rates at the top" [hint]="'The game\\'s own exchange: prices follow the last hour\\'s trades. Hardly traded items take poe.ninja\\'s price.'" [value]="settings().priceCheck.readerPrices"
        (changed)="set({ readerPrices: $event })" />
      <app-other-game setting="prices" />
    </div>
    <div class="flex flex-col gap-1.5" data-test="saved-runes">
      <span class="text-bright">{{ 'Saved runes' | tr }}</span>
      @for (entry of savedRunes(); track entry.id) {
        <div class="flex h-8 items-center gap-2 border border-line bg-well px-2">
          <span class="w-36 flex-none">{{ entry.label | tr }}</span>
          <span class="min-w-0 flex-1 truncate text-mod" [title]="entry.names">{{ entry.names }}</span>
          <button class="px-1 text-muted hover:text-bad" [title]="'Remove {0}' | tr: (entry.label | tr)" [attr.data-test]="'forget-' + entry.id" (click)="forget(entry.id)">✕</button>
        </div>
      }
      <span class="text-[12px] text-muted">{{ 'A price check puts them into the empty sockets of such an item. To save some, open the sockets next to the name in the price check, pick the runes and choose "Always use for".' | tr }}</span>
    </div>
  `,
  host: { class: 'flex flex-col gap-5' },
})
export class PriceSettings {
  protected readonly settings = settings;
  protected readonly listingTypes = LISTING_TYPES;

  /** "Bow: Greater Iron Rune × 2"; an empty socket of several is a dash. */
  protected readonly savedRunes = computed(() =>
    Object.entries(settings().priceCheck.savedRunes).map(([id, list]) => {
      const alike = new Set(list).size === 1;
      return { id, label: scopeLabel(id), names: alike ? String(list[0]) : list.map((name) => name ?? '–').join(', ') };
    }),
  );

  protected forget(id: string): void {
    const { [id]: _, ...savedRunes } = settings().priceCheck.savedRunes;
    this.set({ savedRunes });
  }

  protected set(patch: Partial<PriceCheckSettings>): void {
    updateSettings({ priceCheck: { ...settings().priceCheck, ...patch } });
  }
}
