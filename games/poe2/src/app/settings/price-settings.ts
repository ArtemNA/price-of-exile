import { Component } from '@angular/core';
import { OtherGame } from '@shared/settings/other-game';
import { PriceSourceSetting } from '@shared/settings/price-source';
import { LISTING_TYPES } from '../constants';
import { TrPipe } from '../core/i18n';
import { type PriceCheckSettings, settings, updateSettings } from '../core/settings';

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
      <app-price-source label="Expedition prices and the rates at the top" [hint]="'The game\\'s own exchange: prices follow the last hour\\'s trades. Hardly traded items take poe.ninja\\'s price.'" [value]="settings().priceCheck.readerPrices"
        (changed)="set({ readerPrices: $event })" />
      <app-other-game setting="prices" />
    </div>
  `,
  host: { class: 'flex flex-col gap-5' },
})
export class PriceSettings {
  protected readonly settings = settings;
  protected readonly listingTypes = LISTING_TYPES;

  protected set(patch: Partial<PriceCheckSettings>): void {
    updateSettings({ priceCheck: { ...settings().priceCheck, ...patch } });
  }
}
