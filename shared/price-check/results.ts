import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, type TemplateRef } from '@angular/core';
import { TranslatePipe, TrPipe } from '@game/core/i18n';
import type { GroupedResult } from '@game/price-check/trade-search';
import { Currency } from '../ui/currency';
import { PcIcon } from './icon';
import { ListingFilters } from './listing-filters';
import { SearchError, TradeLink } from './parts';
import type { BulkTableLine, ListingColumn, PriceCheckView } from './price-check-view';

/** Rows of APT's listing tables. */
const TABLE_ROWS = 20;
/** The exchange shows at least this many rows. */
const BULK_TABLE_ROWS = 8;

/** Who sells: their status, how long ago it was listed, "You" for the user's own. */
@Component({
  selector: 'pc-seller',
  imports: [TrPipe],
  template: `
    <div class="inline-flex items-center">
      <div class="pc-status" [class]="'pc-status-' + status()"></div>
      <div class="pc-sans ml-1 text-xs">{{ when() }}</div>
    </div>
    @if (mine()) {
      <span class="ml-1 rounded bg-(--pc-400) px-1 text-(--pc-800)">{{ 'You' | tr }}</span>
    }
  `,
  host: { class: 'contents' },
})
export class Seller {
  readonly status = input.required<string>();
  readonly when = input.required<string>();
  readonly mine = input(false);
}

/** The trade site's listings (APT `TradeListing.vue`). Notes above them and whatever stands under them come as content. */
@Component({
  selector: 'pc-listings',
  imports: [NgTemplateOutlet, TranslatePipe, SearchError, Seller],
  template: `
    @if (m().search.error(); as message) {
      <pc-search-error [m]="m()" [message]="message" />
    } @else {
      <div class="flex min-h-0 flex-col">
        <ng-content select="[notes]" />
        <div class="mb-1 flex items-baseline pl-2 text-(--pc-500)">
          <span class="mr-1">{{ 'trade_result.matched' | t: '' }}</span>
          @if (m().search.searchResult(); as list) {
            <span data-test="matched">{{ list.total }}{{ list.inexact ? '+' : '' }}</span>
          } @else {
            <span class="text-(--pc-600)">...</span>
          }
          <span class="flex-1"></span>
          <ng-content select="[wait]" />
        </div>
        <div class="pc-scroll flex min-h-0 flex-col overflow-x-hidden overflow-y-auto" (scroll)="m().rowLeave()">
          <table class="pc-table w-full">
            <thead>
              <tr class="text-left">
                @if (m().listingEye()) {
                  <th><div>&nbsp;</div></th>
                }
                <th><div class="px-2">{{ 'trade_result.price' | t }}</div></th>
                @for (column of columns(); track column.label) {
                  <th><div class="px-2">{{ column.label }}</div></th>
                }
                <th class="w-full"><div class="pr-2 pl-4"><span class="ml-1" style="padding-left: 0.375rem">{{ 'trade_result.listed' | t }}</span></div></th>
              </tr>
            </thead>
            <tbody>
              @for (row of rows(); track $index) {
                @if (!row) {
                  <tr><td colspan="100" class="text-transparent">***</td></tr>
                } @else {
                  <tr data-listing-row data-test="listing-row" (mouseenter)="m().rowEnter(row, $event)" (mousemove)="m().rowMove(row, $event)" (mouseleave)="m().rowLeave()">
                    @if (m().listingEye()) {
                      <td class="pc-eye" data-test="listing-eye" (mouseenter)="m().eyeEnter(row, $event)" (mouseleave)="m().eyeLeave()">
                        @if (m().hasCard(row)) {
                          <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M8 3C4.4 3 1.6 5.6 0.6 8c1 2.4 3.8 5 7.4 5s6.4-2.6 7.4-5C14.4 5.6 11.6 3 8 3zm0 8.2A3.2 3.2 0 1 1 8 4.8a3.2 3.2 0 0 1 0 6.4zm0-1.6a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2z" fill="currentColor"/></svg>
                        }
                      </td>
                    }
                    <td class="px-2 whitespace-nowrap"><ng-container *ngTemplateOutlet="price(); context: { $implicit: row }" /></td>
                    @for (column of columns(); track column.label) {
                      <td [class]="column.cls" [class.pc-same-count]="column.marked?.(row)" [attr.data-test]="column.test">{{ column.value(row) ?? '' }}</td>
                    }
                    <td class="pr-2 pl-4 whitespace-nowrap">
                      <pc-seller [status]="m().sellerStatus(row)" [when]="row.relativeDate" [mine]="row.isMine" />
                      <ng-container *ngTemplateOutlet="marks() ?? null; context: { $implicit: row }" />
                    </td>
                  </tr>
                }
              }
            </tbody>
          </table>
          <ng-content />
        </div>
      </div>
    }
  `,
  host: { class: 'contents' },
})
export class Listings {
  readonly m = input.required<PriceCheckView>();
  readonly columns = input.required<ListingColumn<GroupedResult>[]>();
  /** What stands in the price cell; `$implicit`: the row. */
  readonly price = input.required<TemplateRef<unknown>>();
  /** After the time; `$implicit`: the row. */
  readonly marks = input<TemplateRef<unknown>>();

  /** At most 20; empty ones keep the stripes going while they load. */
  protected readonly rows = computed(() => {
    const { search } = this.m();
    const found = search.searchResult();
    const rows: Array<GroupedResult | null> = found ? [...search.rows()] : [];
    while (rows.length < Math.min(TABLE_ROWS, found?.result.length ?? 0)) rows.push(null);
    return rows;
  });
}

/** The exchange's offers (APT `TradeBulk.vue`). Notes above them come as content. */
@Component({
  selector: 'pc-exchange-offers',
  imports: [TranslatePipe, Currency, PcIcon, ListingFilters, SearchError, Seller, TradeLink],
  template: `
    @if (m().bulk.error(); as message) {
      <pc-search-error [m]="m()" [message]="message" />
    } @else {
      <div class="flex min-h-0 flex-col">
        <ng-content select="[notes]" />
        <div class="mb-2 flex items-center justify-between pl-2" style="min-height: 2.2rem">
          <div class="flex items-center text-(--pc-500)">
            <span class="mr-1">{{ 'trade_result.matched' | t: '' }}</span>
            @if (!m().bulk.haves().length) {
              <span class="text-(--pc-600)">...</span>
            } @else {
              <div class="flex items-center">
                @for (have of m().shownHaves(); track have) {
                  <button class="pc-btn mr-1 flex items-center" [style.background]="have !== m().bulk.selected() ? 'transparent' : null" [attr.data-test]="'bulk-have-' + have"
                    [class.cursor-default]="!asked(have)" (click)="asked(have) && m().selectHave(have)">
                    <app-currency class="pc-bulk-currency" [tag]="have" [size]="28" />
                    <span>{{ m().bulk.results()[have]?.total ?? '?' }}</span>
                  </button>
                }
                <span class="ml-1"><pc-listing-filters [m]="m()" /></span>
              </div>
            }
          </div>
          @if (m().bulk.current()) {
            <pc-trade-link [m]="m()" />
          }
          <ng-content select="[wait]" />
        </div>
        <div class="pc-scroll flex min-h-0 flex-col overflow-x-hidden overflow-y-auto">
          <table class="pc-table w-full">
            <thead>
              <tr class="text-left">
                <th><div class="px-2">{{ 'trade_result.price' | t }}</div></th>
                <th>
                  <div class="flex pr-2 pl-1 text-xs" style="line-height: 1.3125rem">
                    <span class="-ml-px mr-px inline-block w-8 text-right">{{ short() }}</span><span>&thinsp;/&thinsp;</span><span class="inline-block w-8">{{ 'trade_result.bulk' | t }}</span>
                  </div>
                </th>
                <th><div class="px-1">{{ 'trade_result.stock' | t }}</div></th>
                <th><div class="px-1">{{ 'trade_result.fulfill' | t }}</div></th>
                <th class="w-full"><div class="pr-2 pl-4"><span class="ml-1" style="padding-left: 0.375rem">{{ 'trade_result.listed' | t }}</span></div></th>
              </tr>
            </thead>
            <tbody>
              @for (line of lines(); track $index) {
                @if (!line) {
                  <tr><td colspan="100" class="text-transparent">***</td></tr>
                } @else {
                  @let deal = line.kind === 'ratio' ? line.ratio : line.row;
                  <tr [class.pc-market-ratio]="line.kind === 'ratio'" [class.opacity-50]="line.kind === 'offer' && line.row.isBait" [attr.data-test]="line.kind === 'offer' ? 'bulk-row' : 'bulk-ratio'">
                    <td class="px-2">{{ number(deal.exchangeAmount / deal.itemAmount, 4) }}</td>
                    <td class="pl-1 whitespace-nowrap">
                      <span class="inline-block w-8 text-right">{{ number(deal.exchangeAmount, 1) }}</span><span>&thinsp;/&thinsp;</span><span class="inline-block w-8">{{ number(deal.itemAmount, 1) }}</span>
                    </td>
                    @if (line.kind === 'ratio') {
                      <td class="pr-2 pl-1 text-center whitespace-nowrap" colspan="3">{{ ratioLabel() }}</td>
                    } @else {
                      <td class="px-1 text-right">{{ line.row.stock }}</td>
                      <td class="px-1 text-right">
                        @if (line.row.stock < line.row.itemAmount) {
                          <pc-icon name="warning" class="mr-1 text-(--pc-500)" />
                        }
                        {{ floor(line.row.stock / line.row.itemAmount) }}
                      </td>
                      <td class="pr-2 pl-4 whitespace-nowrap"><pc-seller [status]="line.row.accountStatus" [when]="line.row.relativeDate" [mine]="line.row.isMine" /></td>
                    }
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>
      </div>
    }
  `,
  host: { class: 'contents' },
})
export class ExchangeOffers {
  readonly m = input.required<PriceCheckView>();
  /** What the row of poe.ninja's price says, for a game that shows it. */
  readonly ratioLabel = input('');
  protected readonly floor = Math.floor;

  /** The currency paid with, as the narrow column's head has room for it. */
  protected readonly short = computed(() => {
    const have: string = this.m().bulk.selected();
    return have === 'exalted' ? 'exalt' : have === 'chaos' ? 'chaos' : 'div';
  });

  /** One the search did not ask with (the item itself) has no count and cannot be picked. */
  protected asked(have: string): boolean {
    return (this.m().bulk.haves() as readonly string[]).includes(have);
  }

  protected readonly lines = computed(() => {
    const lines: Array<BulkTableLine | null> = this.m().bulk.current() ? this.m().bulkTable().slice(0, TABLE_ROWS) : [];
    while (lines.length < BULK_TABLE_ROWS) lines.push(null);
    return lines;
  });

  protected number(value: number, digits: number): number {
    return Number(value.toFixed(digits));
  }
}
