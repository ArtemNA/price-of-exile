import { Component, computed, effect, model, untracked } from '@angular/core';
import { currencyRates, ninjaLeague } from '../core/currency-rates';
import { currentMainRates, exchangeChosen, requestExchangePrices } from '../core/exchange-prices';
import { TrPipe } from '../core/i18n';
import { formatPercent, formatRate, sparkline } from '../core/ninja-prices';
import { Currency } from '../shared/currency';

/**
 * The rates in the title bar, ours (the owner, 2026-12-18) in place of EE2's "⇄ 573": the divine in exalted and
 * in chaos, without an icon of its own (it read as one with the exalted's), and a click lists all the main rates
 * with their week. They come from the game's Currency Exchange or poe.ninja (settings), the week always from
 * poe.ninja.
 */
@Component({
  selector: 'pc-bar-rates',
  imports: [Currency, TrPipe],
  template: `
    @if (rates().length) {
      <button class="pc-rates-button" data-test="rates-button" [class.pc-titlebar-open]="open() === 'rates'" (click)="toggle('rates')">
        @for (rate of barRates(); track rate.from + rate.to) {
          <span class="flex items-center gap-x-1">
            <span class="pc-rate">{{ rate.text }}</span>
            <app-currency [tag]="rate.to" />
          </span>
        }
      </button>
    } @else {
      <div></div>
    }
    @if (open() === 'rates' && rates().length) {
      <div class="pc-rates" data-test="rates-popover" (pointerdown)="$event.stopPropagation()" (dblclick)="$event.stopPropagation()">
        <div class="pc-rates-head"><span>{{ 'Rates' | tr }}</span><span>{{ 'Last 7 days' | tr }}</span></div>
        @for (rate of rates(); track rate.from + rate.to) {
          <div class="pc-rates-row" data-test="rates-row">
            <span class="pc-rates-dim">1</span>
            <app-currency [tag]="rate.from" [size]="22" />
            <span class="pc-rates-dim">=</span>
            <span class="pc-rate text-right">{{ rate.text }}</span>
            <app-currency [tag]="rate.to" [size]="22" />
            <span></span>
            @if (rate.week; as week) {
              <svg class="pc-rates-line" width="56" height="16" viewBox="0 -1 56 18" aria-hidden="true"><path [attr.d]="week.line" /></svg>
              <span class="pc-rates-change" [class.pc-rates-up]="week.change > 0" [class.pc-rates-down]="week.change < 0">{{ week.text }}</span>
            }
          </div>
        }
      </div>
    }
  `,
  host: { class: 'contents' },
})
export class BarRates {
  /** The list that is open in the title bar (`league` is the bar's own). */
  readonly open = model.required<string | null>();

  protected readonly rates = computed(() =>
    currentMainRates().map(({ from, to, amount, trend }) => ({
      from,
      to,
      text: formatRate(amount),
      week: trend && { line: sparkline(trend.graph, 56, 16).line, change: trend.change, text: formatPercent(trend.change) },
    })),
  );
  protected readonly barRates = computed(() => this.rates().filter((rate) => rate.from === 'divine'));

  constructor() {
    // Opened, or another league (poe.ninja's rates go and come with it) or source.
    effect(() => {
      currencyRates.rates();
      if (exchangeChosen()) untracked(() => void requestExchangePrices(ninjaLeague()));
    });
  }

  protected toggle(menu: 'rates'): void {
    this.open.update((open) => (open === menu ? null : menu));
  }
}
