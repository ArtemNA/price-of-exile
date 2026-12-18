import { Component, computed, effect, ElementRef, inject, signal, untracked } from '@angular/core';
import { currencyRates, ninjaLeague } from '../../src/app/core/currency-rates';
import { currentMainRates, exchangeChosen, requestExchangePrices } from '../../src/app/core/exchange-prices';
import { TrPipe } from '../../src/app/core/i18n';
import { Leagues } from '../../src/app/core/leagues';
import { formatPercent, formatRate, sparkline } from '../../src/app/core/ninja-prices';
import { settings } from '../../src/app/core/settings';
import { host } from '../../src/app/host';
import { popupRevealed } from '../../src/app/popup-window/reveal';
import { Currency } from '../../src/app/shared/currency';
import { Ee2Icon } from './ee2-icon';

/**
 * EE2's title bar (`AppTitlebar.vue`): 24 px, gray-900, gray-600 text; the rates on the left, the
 * league in the middle, close on the right. The league opens our league menu (EE2 opens its settings).
 * The rates are ours (the owner, 2026-12-18) in place of EE2's "⇄ 573": the divine in exalted and in
 * chaos, without an icon of its own (it read as one with the exalted's), and a click lists all the main
 * rates with their week (EE2's tenths of a divine are gone). They come from the game's Currency Exchange
 * or poe.ninja (settings), the week always from poe.ninja.
 */
@Component({
  selector: 'ee2-title-bar',
  imports: [Ee2Icon, Currency, TrPipe],
  template: `
    <div class="ee2-titlebar">
      @if (rates().length) {
        <button class="ee2-rates-button" data-test="rates-button" [class.ee2-titlebar-open]="menu() === 'rates'" (click)="toggle('rates')">
          @for (rate of barRates(); track rate.from + rate.to) {
            <span class="flex items-center gap-x-1">
              <span class="ee2-rate">{{ rate.text }}</span>
              <app-currency [tag]="rate.to" />
            </span>
          }
        </button>
      } @else {
        <div></div>
      }
      <button class="truncate" [class.ee2-titlebar-open]="menu() === 'league'" (click)="toggle('league')">
        {{ settings().leagueId ?? ('No league' | tr) }}
      </button>
      <button class="ee2-titlebar-close" tabindex="-1" [title]="'Close' | tr" (click)="close()"><ee2-icon name="window-close" /></button>
    </div>

    @if (menu() === 'rates' && rates().length) {
      <div class="ee2-rates" data-test="rates-popover" (pointerdown)="$event.stopPropagation()" (dblclick)="$event.stopPropagation()">
        <div class="ee2-rates-head"><span>{{ 'Rates' | tr }}</span><span>{{ 'Last 7 days' | tr }}</span></div>
        @for (rate of rates(); track rate.from + rate.to) {
          <div class="ee2-rates-row" data-test="rates-row">
            <span class="ee2-rates-dim">1</span>
            <app-currency [tag]="rate.from" [size]="22" />
            <span class="ee2-rates-dim">=</span>
            <span class="ee2-rate text-right">{{ rate.text }}</span>
            <app-currency [tag]="rate.to" [size]="22" />
            <span></span>
            @if (rate.week; as week) {
              <svg class="ee2-rates-line" width="56" height="16" viewBox="0 -1 56 18" aria-hidden="true"><path [attr.d]="week.line" /></svg>
              <span class="ee2-rates-change" [class.ee2-rates-up]="week.change > 0" [class.ee2-rates-down]="week.change < 0">{{ week.text }}</span>
            }
          </div>
        }
      </div>
    }

    @if (menu() === 'league') {
      <div class="ee2-tippy absolute top-[30px] left-1/2 z-30 min-w-40 -translate-x-1/2 px-0! py-1!">
        <div class="ee2-tippy-arrow left-1/2 -translate-x-1/2"></div>
        @for (league of leagues.list(); track league.id) {
          <button class="block w-full px-3 py-0.5 text-left whitespace-nowrap hover:bg-(--ee2-300)" [class.font-bold]="league.id === settings().leagueId"
            (click)="selectLeague(league.id)">{{ league.id }}</button>
        } @empty {
          <span class="block px-3 py-0.5 whitespace-nowrap">{{ leagues.error() ?? ('Loading leagues…' | tr) }}</span>
        }
      </div>
    }
  `,
  host: { class: 'relative block flex-none', '(document:mousedown)': 'outside($event)' },
})
export class Ee2TitleBar {
  private readonly element = inject(ElementRef<HTMLElement>);

  /** A click anywhere else closes the popover, as tippy does. */
  protected outside(event: MouseEvent): void {
    if (this.menu() && !this.element.nativeElement.contains(event.target as Node)) this.menu.set(null);
  }

  protected readonly settings = settings;
  protected readonly leagues = inject(Leagues);
  protected readonly rates = computed(() => {
    return currentMainRates().map(({ from, to, amount, trend }) => ({
      from,
      to,
      text: formatRate(amount),
      week: trend && { line: sparkline(trend.graph, 56, 16).line, change: trend.change, text: formatPercent(trend.change) },
    }));
  });
  protected readonly barRates = computed(() => this.rates().filter((rate) => rate.from === 'divine'));
  protected readonly menu = signal<'rates' | 'league' | null>(null);

  constructor() {
    // The popup was closed (Esc, a click beside it) or opens for another item: no list stays open.
    effect(() => {
      if (!popupRevealed()) this.menu.set(null);
    });
    // Opened, or another league (poe.ninja's rates go and come with it) or source.
    effect(() => {
      currencyRates.rates();
      if (exchangeChosen()) untracked(() => void requestExchangePrices(ninjaLeague()));
    });
  }

  protected toggle(menu: 'rates' | 'league'): void {
    this.menu.update((open) => (open === menu ? null : menu));
  }

  protected selectLeague(id: string): void {
    this.leagues.select(id);
    this.menu.set(null);
  }

  protected close(): void {
    this.menu.set(null);
    host.hidePopup();
  }
}
