import { Component, computed, input } from '@angular/core';
import { TrPipe } from '@game/core/i18n';
import { DateTime } from 'luxon';
import { Currency } from '../ui/currency';
import { marketRows, marketTabs } from './market-view';
import { TradeLink } from './parts';
import type { PriceCheckView } from './price-check-view';

/**
 * What the item was really swapped for on the game's own Currency Exchange over the last day. It stands for every
 * item traded there: the trade site's listings of such items are few and far from the real prices.
 */
@Component({
  selector: 'pc-exchange-trades',
  imports: [Currency, TrPipe],
  template: `
    <div class="pc-card-block pc-market" data-test="market">
      <div class="pc-market-head">
        <span>{{ 'Currency Exchange in the game' | tr }}</span>
        <span class="pc-market-small">{{ '{0} in 24 h' | tr: total() }}</span>
      </div>
      <div class="pc-market-small pc-market-average" data-test="market-average">{{ 'The average over 24 hours' | tr }}</div>
      <div class="pc-market-tabs">
        @for (tab of tabs(); track tab.paid) {
          <button type="button" class="pc-market-tab" [class.pc-market-tab-on]="tab.paid === m().marketSide()" [attr.aria-pressed]="tab.paid === m().marketSide()"
            [attr.data-test]="'market-' + tab.paid" (click)="m().marketChoice.set(tab.paid)">
            <app-currency [tag]="tab.paid" [size]="22" />
            <span><b>{{ tab.average }}</b><small>{{ number(tab.count) }}</small></span>
          </button>
        }
      </div>
      <div class="pc-market-rows" [class.pc-market-rows-few]="m().showResults()">
        <div class="pc-market-row pc-market-titles">
          <span>{{ 'Hour' | tr }}</span>
          <span class="pc-market-each">@if (m().marketSide(); as paid) {<app-currency [tag]="paid" [size]="14" />} {{ 'each' | tr }}</span>
          <span>{{ 'Traded' | tr }}</span>
        </div>
        @for (row of rows(); track row.hours) {
          <div class="pc-market-row" data-test="market-row">
            <span>{{ row.hours }}</span><b>{{ row.price }}</b>
            <span class="pc-market-bar" [style.width.%]="row.share"></span><span class="text-right">{{ number(row.count) }}</span>
          </div>
        }
      </div>
    </div>
  `,
  host: { class: 'contents' },
})
export class ExchangeTrades {
  readonly m = input.required<PriceCheckView>();
  protected readonly tabs = computed(() => marketTabs(this.m().market() ?? []));
  protected readonly total = computed(() => this.number(this.tabs().reduce((sum, tab) => sum + tab.count, 0)));
  protected readonly rows = computed(() =>
    marketRows(this.m().market()?.find((side) => side.paid === this.m().marketSide()), (seconds) => DateTime.fromSeconds(seconds).toFormat('HH:mm')),
  );

  protected number(value: number): string {
    return value.toLocaleString('en').replaceAll(',', ' ');
  }
}

/** In place of the trade site's listings under the exchange's trades: a click searches for them. */
@Component({
  selector: 'pc-site-listings',
  imports: [TradeLink, TrPipe],
  template: `
    <div class="pc-market-site">
      @if (m().offSite()) {
        <span class="pc-market-small">{{ "The trade site's exchange does not have it." | tr }}</span>
        <button type="button" class="pc-market-link" data-test="search" (click)="m().runSearch()">{{ 'Look on the site' | tr }}</button>
      } @else {
        <button type="button" class="pc-card-block pc-market-open" aria-expanded="false" data-test="search" (click)="m().runSearch()">
          <span>▸ {{ 'Listings on the trade site' | tr }}</span><span class="pc-market-small">{{ 'traded mostly in the game' | tr }}</span>
        </button>
        <pc-trade-link [m]="m()" />
      }
    </div>
  `,
  host: { class: 'contents' },
})
export class SiteListings {
  readonly m = input.required<PriceCheckView>();
}
