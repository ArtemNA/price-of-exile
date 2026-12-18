import { Component } from '@angular/core';
import { OtherGame } from '@shared/settings/other-game';
import { PriceSourceSetting } from '@shared/settings/price-source';
import { TrPipe } from '../core/i18n';
import { type PriceCheckSettings, settings, updateSettings } from '../core/settings';

/** Settings → Price check: where the prices come from and whose listings, as Path of Exile has them. */
@Component({
  selector: 'app-price-settings',
  imports: [OtherGame, PriceSourceSetting, TrPipe],
  template: `
    <div class="flex flex-col gap-1.5">
      <app-price-source label="Currency rates and prices" [hint]="'The game\\'s own exchange: prices follow the day\\'s trades, the last hours count most. Hardly traded items take poe.ninja\\'s price.'" [value]="settings().priceCheck.currencyPrices"
        (changed)="set({ currencyPrices: $event })" />
      <app-other-game setting="prices" />
    </div>
    <label class="flex items-start gap-2.5">
      <input type="checkbox" class="mt-0.5 accent-gold" [checked]="settings().priceCheck.merchantOnly"
        (change)="set({ merchantOnly: $any($event.target).checked })" />
      <span class="flex flex-col"><span class="text-bright">{{ 'Instant buyout only' | tr }}</span>
        <span class="text-[12px] text-muted">{{ 'Listings in merchant tabs; turn off to include offers you have to whisper for.' | tr }}</span></span>
    </label>
  `,
  host: { class: 'flex flex-col gap-5' },
})
export class PriceSettings {
  protected readonly settings = settings;

  protected set(patch: Partial<PriceCheckSettings>): void {
    updateSettings({ priceCheck: { ...settings().priceCheck, ...patch } });
  }
}
