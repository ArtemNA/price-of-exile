import { Component, computed, input } from '@angular/core';
import { Currency } from '../ui/currency';
import { PcIcon } from './icon';
import type { PriceCheckView } from './price-check-view';

/** Who sells and in what currency: two buttons, each with its popover. The exchange has no currency button. */
@Component({
  selector: 'pc-listing-filters',
  imports: [Currency, PcIcon],
  template: `
    @if (m().active()) {
      <span class="pc-filter-popover pc-online relative">
        <button class="mr-1 truncate rounded px-2" [class]="m().onlineWarning() ? 'text-[#ed8936]' : 'text-(--pc-500)'" [title]="m().onlineTitle()" data-test="online-button" (click)="m().toggleOnline()">
          <pc-icon name="history" /> {{ m().onlineLabel() }}
        </button>
        @if (m().onlineOpen()) {
          <div class="pc-tippy pc-tippy-dark absolute top-full left-0 z-30 mt-2 p-0!" data-test="online-popover">
            <div class="pc-tippy-arrow left-6"></div>
            <div class="flex gap-x-8 rounded bg-(--pc-800) p-2 text-(--pc-400)">
              @for (column of m().listingChoices(); track $index) {
                <div class="flex flex-col gap-y-1">
                  @for (option of column; track option.text) {
                    @if (option.kind === 'flag') {
                      <div class="mb-1" [class.invisible]="option.invisible">
                        <button class="flex items-center whitespace-nowrap" style="height: 1.375rem" (click)="option.pick()">
                          <pc-icon [name]="option.on ? 'toggle-on' : 'toggle-off'" class="pr-1" [class]="option.on ? 'text-(--pc-300)' : 'text-(--pc-600)'" />
                          <span class="pc-cap-centre">{{ option.text }}</span>
                        </button>
                      </div>
                    } @else {
                      <button class="flex h-5 items-center gap-x-1 whitespace-nowrap" [class.mt-3]="option.apart" (click)="option.pick()">
                        <span class="pc-radio" [class.pc-radio-on]="option.on"></span><span class="pc-cap-centre">{{ option.text }}</span>
                      </button>
                    }
                  }
                </div>
              }
            </div>
          </div>
        }
      </span>
      @if (m().activeTab() !== 'bulk') {
        <span class="pc-filter-popover pc-currency relative">
          <!-- Three icons are drawn smaller and closer, without the arrow: the card's button is narrow. -->
          <button class="flex items-center rounded whitespace-nowrap" data-test="currency-button" [class.gap-x-0.5]="!manyIcons()" [class.px-1.5]="!manyIcons()" [class.px-0.5]="manyIcons()"
            [class]="m().currencyWarning() ? 'text-[#ed8936]' : 'text-(--pc-500)'"
            [title]="m().currencyTitle()" (click)="m().toggleCurrency()">
            @if (m().currencyIcons(); as tags) {
              @for (tag of tags; track tag) {
                <app-currency [tag]="tag" [size]="manyIcons() ? 14 : 16" />
              }
            } @else {
              <span class="pc-approx">≈</span><app-currency [tag]="m().anyCurrencyTag" [size]="16" />
            }
            @if (!manyIcons()) {
              <pc-icon name="chevron-down" class="pl-0.5 text-[0.625rem]" />
            }
          </button>
          @if (m().currencyOpen()) {
            <div class="pc-tippy pc-tippy-dark absolute top-full left-0 z-30 mt-2 p-0!" data-test="currency-popover">
              <div class="pc-tippy-arrow left-4"></div>
              <div class="flex flex-col gap-y-1 rounded bg-(--pc-800) p-2 text-(--pc-400)">
                @for (option of m().currencyChoices(); track option.value) {
                  <button class="flex h-5 items-center gap-x-1 whitespace-nowrap" [attr.data-test]="'currency-' + (option.value ?? 'any')" (click)="m().setCurrency(option.value)">
                    <span class="pc-radio" [class.pc-radio-on]="(m().active()!.filters.trade.currency ?? null) === option.value"></span><span class="pc-cap-centre">{{ option.text }}</span>
                  </button>
                }
              </div>
            </div>
          }
        </span>
      }
    }
  `,
  host: { class: 'contents' },
})
export class ListingFilters {
  readonly m = input.required<PriceCheckView>();
  protected readonly manyIcons = computed(() => (this.m().currencyIcons()?.length ?? 0) > 2);
}
