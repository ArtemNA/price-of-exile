import { NgTemplateOutlet } from '@angular/common';
import { Component, input } from '@angular/core';
import { TranslatePipe, TrErrorPipe, TrPipe } from '@game/core/i18n';
import { Currency } from '../ui/currency';
import { NumInput } from '../ui/num-input';
import { PcIcon } from './icon';
import { ItemLinks } from './item-links';
import type { PriceCheckView } from './price-check-view';

// The smaller parts of a price check.

/** The "Rate limiting" tab at the bottom beside the column, with the trade site's limits (APT `RateLimiterState.vue`). */
@Component({
  selector: 'pc-rate-limits',
  template: `
    <button class="pc-rate-tab pointer-events-auto" [class]="side() === 'left' ? 'right-0' : 'left-0'" [class.pc-rate-limited]="m().isLimited()"
      (click)="m().showRateLimits.set(!m().showRateLimits())">Rate limiting</button>
    @if (m().showRateLimits()) {
      <div class="pc-sans pointer-events-auto absolute bottom-0 z-20 mb-8 border-4 border-(--pc-900) bg-(--pc-800) p-4 text-(--pc-400)" [class]="side() === 'left' ? 'right-0' : 'left-0'">
        @for (limit of m().rateLimits(); track limit.policy) {
          <div [class.text-[#fc8181]]="limit.hasQueue">Policy: {{ limit.policy }}</div>
          @for (rule of limit.rules; track $index) {
            <div>{{ rule.active }} / {{ rule.max }} over {{ rule.window }}s{{ rule.queue ? ' (queue: ' + rule.queue + ')' : '' }}</div>
          }
        }
      </div>
    }
  `,
  host: { class: 'contents' },
})
export class RateLimits {
  readonly m = input.required<PriceCheckView>();
  /** The side of the column it stands on. */
  readonly side = input.required<'left' | 'right'>();
}

/** The exchange's checks: the name and the stock stand in the card's blocks; the content goes between them. */
@Component({
  selector: 'pc-exchange-head',
  imports: [NumInput, ItemLinks],
  template: `
    <div class="pc-filter-name pc-card-block pc-plain-block" [attr.data-rarity]="m().rarityKey()">{{ m().view().name }}</div>
    <pc-item-links class="pc-item-links-row" [m]="m()" />
    <ng-content />
    @if (m().itemLines().length) {
      <div class="pc-card-block pc-plain-block flex flex-wrap justify-center gap-2">
        @for (line of m().itemLines(); track line.key) {
          @if (line.kind === 'numeric') {
            <div class="pc-chip pr-1" [class.pc-chip-active]="!line.filter.disabled">
              <button class="pl-2" (click)="m().toggleNumeric(line.filter)">{{ line.name }}</button>
              <app-num-input class="pc-chip-input" [style.width]="m().chipInputWidth(line.filter.value)" [value]="line.filter.value" [label]="line.name"
                (valueChange)="m().setNumeric(line.filter, 'value', $event)" (submit)="m().runSearch()" />
            </div>
          } @else {
            <button class="pc-chip px-2" [class.pc-chip-active]="line.active" (click)="m().clickItemLine(line)">{{ line.text }}</button>
          }
        }
      </div>
    }
  `,
  host: { class: 'contents' },
})
export class ExchangeHead {
  readonly m = input.required<PriceCheckView>();
}

/** The poe.ninja price as a block of its own: the price, the week's change, its chart. */
@Component({
  selector: 'pc-ninja-price',
  imports: [Currency, TranslatePipe, TrPipe],
  template: `
    @if (m().ninjaQuick() || m().ninjaUnknown()) {
      <div class="pc-card-block pc-card-price" [class.pc-card-price-wide]="wide()" data-test="card-price">
        <div class="pc-card-price-title">{{ 'Price on poe.ninja' | tr }}</div>
        @if (m().ninjaQuick(); as price) {
          <div class="pc-card-price-value">
            @if (m().ninjaBaseOnly()) {<span class="pc-card-price-base">{{ 'trade_result.base_item' | t }}</span>}
            <span [class.pc-golden]="price.div">{{ price.min }}</span>
            @if (price.max) {<span class="pc-card-price-sign">~</span><span [class.pc-golden]="price.div">{{ price.max }}</span>}
            <app-currency [tag]="price.div ? 'divine' : price.currency" [size]="28" />
          </div>
          @if (wide() && m().ninjaAlso(); as also) {<div class="pc-card-price-also">≈ {{ also }}</div>}
          @if (m().trendView(); as trend) {
            <button type="button" class="pc-card-price-trend" [title]="'Open on poe.ninja' | tr" (click)="m().openNinja()">
              <span [class]="trend.forecast === 'down' ? 'text-[#e53e3e]' : trend.forecast === 'up' ? 'text-[#48bb78]' : ''">{{ trend.forecast === 'down' ? '▼' : trend.forecast === 'up' ? '▲' : '±' }} {{ trend.text }}</span>
              <span>{{ 'trade_result.graph_7d' | t }}</span>
              <svg viewBox="0 0 48 32" class="h-4 w-10 overflow-visible" preserveAspectRatio="none">
                <path [attr.d]="trend.path.area" style="fill: var(--pc-700)" />
                <path [attr.d]="trend.path.line" fill="none" style="stroke: var(--pc-500)" stroke-width="1" vector-effect="non-scaling-stroke" />
              </svg>
            </button>
          }
        } @else {
          <div class="pc-card-price-value"><span class="pc-card-price-sign">?</span></div>
        }
      </div>
    }
  `,
  host: { class: 'contents' },
})
export class NinjaPrice {
  readonly m = input.required<PriceCheckView>();
  /** The price on the left, a large chart on the right. */
  readonly wide = input(false);
}

/** Related items: the item's own set and what it drops or turns into, a column each; a long list scrolls inside. */
@Component({
  selector: 'pc-related-items',
  imports: [TrPipe],
  template: `
    @if (m().relatedColumns(); as columns) {
      @if (columns.length) {
        <div class="pc-card-related" data-test="card-related">
          <div class="pc-card-price-title">{{ 'Related items' | tr }}</div>
          <div class="pc-card-related-list" [class.pc-card-related-two]="columns.length > 1">
            @for (column of columns; track $index) {
              <div class="pc-card-related-column">
                @for (entry of column; track $index) {
                  <div class="pc-card-related-row" [class.pc-card-related-on]="entry.highlight" [title]="entry.name">
                    <span class="pc-card-related-icon">
                      @if (entry.icon === '404') {<span class="pc-img-404 max-h-full max-w-full"></span>} @else {<img [src]="entry.icon" alt="" />}
                    </span>
                    <span class="pc-card-related-name">{{ entry.name }}</span>
                    @if (entry.price; as price) {
                      <span class="pc-card-related-price" [class.pc-golden]="price.div">{{ price.min }}{{ price.max ? ' ~ ' + price.max : '' }} {{ price.currency }}</span>
                    } @else {
                      <span class="pc-card-related-price">?</span>
                    }
                  </div>
                }
              </div>
            }
          </div>
        </div>
      }
    }
  `,
  host: { class: 'contents' },
})
export class RelatedItems {
  readonly m = input.required<PriceCheckView>();
}

/** Opens the search on the trade site. */
@Component({
  selector: 'pc-trade-link',
  imports: [PcIcon, TranslatePipe],
  template: `<button class="pc-btn pc-card-trade" [title]="'trade_result.trade' | t" data-test="card-trade" (click)="m().openTradeSite()"><pc-icon name="external-link" /></button>`,
  host: { class: 'contents' },
})
export class TradeLink {
  readonly m = input.required<PriceCheckView>();
}

/** Search stays above the listings: after an edit they are old, and the button (lit then) searches again. */
@Component({
  selector: 'pc-search-row',
  imports: [TradeLink, TrPipe],
  template: `
    <div class="pc-card-block pc-card-block-actions">
      <div class="pc-card-actions">
        <button class="pc-btn pc-card-search" [class.pc-card-search-stale]="m().stale() && m().searched() && m().showResults()" data-test="search" (click)="m().runSearch()">{{ 'Search' | tr }}</button>
        @if (m().activeTab() !== 'bulk') {
          <pc-trade-link [m]="m()" />
        }
      </div>
    </div>
  `,
  host: { class: 'contents' },
})
export class SearchRow {
  readonly m = input.required<PriceCheckView>();
}

/** A search that failed: why, and what to do about it (APT `UiErrorBox.vue`). */
@Component({
  selector: 'pc-search-error',
  imports: [TranslatePipe, TrErrorPipe, TrPipe],
  template: `
    <div class="pc-error-box">
      <div class="mb-1 text-[#fc8181]">{{ 'trade_result.error' | t }}</div>
      @if (message() === m().cloudflareError) {
        <p class="pc-sans">{{ '{0}. Pass the check in the built-in browser; the overlay then searches through it.' | tr: (message() | tr) }}</p>
        <div class="mt-2 flex gap-x-2">
          <button class="pc-btn" (click)="m().openBrowserForCheck()">{{ 'Open browser' | tr }}</button>
        </div>
      } @else {
        <p class="pc-sans">Error: {{ message() | trError }}</p>
        <div class="mt-2 flex gap-x-2">
          <button class="pc-btn" (click)="m().runSearch()">{{ 'Retry' | tr }}</button>
          <button class="pc-btn" (click)="m().openTradeSite()">{{ 'Browser' | tr }}</button>
        </div>
      }
    </div>
  `,
  host: { class: 'contents' },
})
export class SearchError {
  readonly m = input.required<PriceCheckView>();
  readonly message = input.required<string>();
}

/** What the stack and a full one are worth (APT `StackValue.vue`). */
@Component({
  selector: 'pc-stack-value',
  imports: [NgTemplateOutlet, PcIcon, TranslatePipe],
  template: `
    @if (m().stackValue(); as value) {
      <div class="mt-2 flex-none rounded border border-dashed border-(--pc-600) p-2">
        <div class="flex leading-none text-(--pc-400)">
          <div class="w-1/2">{{ 'trade_result.you_have' | t }} <ng-container *ngTemplateOutlet="worth; context: { $implicit: value.have }" /></div>
          @if (value.stack; as stack) {
            <div class="w-1/2 pl-2">{{ 'trade_result.stack' | t }} <ng-container *ngTemplateOutlet="worth; context: { $implicit: stack }" /></div>
          }
        </div>
      </div>
    }
    <ng-template #worth let-entry>
      <span class="pc-sans">×</span> {{ entry.amount }} <pc-icon name="arrow-right" class="px-1 text-xs text-(--pc-600)" /> {{ entry.price }}
    </ng-template>
  `,
  host: { class: 'contents' },
})
export class StackValue {
  readonly m = input.required<PriceCheckView>();
}
