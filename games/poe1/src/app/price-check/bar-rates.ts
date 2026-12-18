import { Component, computed, model } from '@angular/core';
import { PcIcon } from '@shared/price-check/icon';
import { currencyRates } from '../core/currency-rates';
import { Currency } from '../shared/currency';

/** The divine in chaos and the mirror in divines (owner, 30.11.2026, in place of APT's "⇄ 359"); a click lists more. */
@Component({
  selector: 'pc-bar-rates',
  imports: [PcIcon, Currency],
  template: `
    <div class="flex min-w-8 items-center">
      @if (divine(); as rate) {
        <button class="flex items-center gap-x-1 whitespace-nowrap" [class.pc-titlebar-open]="open() === 'divine'" (click)="toggle('divine')">
          <app-currency tag="divine" [size]="16" /> {{ round(rate) }}
        </button>
      }
      @if (mirror(); as inDivines) {
        <button class="flex items-center gap-x-1 whitespace-nowrap" [class.pc-titlebar-open]="open() === 'mirror'" (click)="toggle('mirror')">
          <app-currency tag="mirror" [size]="16" /> {{ round(inDivines) }}
        </button>
      }
    </div>
    @if (open() === 'divine' && divine(); as rate) {
      <div class="pc-tippy absolute top-[30px] left-1 z-30">
        <div class="pc-tippy-arrow left-4"></div>
        <div class="flex items-center gap-x-1 text-base">
          <div class="flex size-8 flex-none items-center justify-center"><app-currency tag="divine" [size]="32" /></div>
          <pc-icon name="arrow-right" class="px-1 text-sm text-(--pc-600)" />
          <span class="whitespace-nowrap">{{ round(rate) }}<span class="pc-sans"> ×</span></span>
          <div class="flex size-8 flex-none items-center justify-center"><app-currency tag="chaos" [size]="32" /></div>
        </div>
        @for (i of tenths; track i) {
          <div class="pl-1">{{ i / 10 }} div ⇒ {{ round((rate * i) / 10) }} c</div>
        }
      </div>
    }

    @if (open() === 'mirror' && mirror(); as inDivines) {
      <div class="pc-tippy absolute top-[30px] left-1 z-30">
        <div class="pc-tippy-arrow left-16"></div>
        <div class="flex items-center gap-x-1 text-base">
          <div class="flex size-8 flex-none items-center justify-center"><app-currency tag="mirror" [size]="32" /></div>
          <pc-icon name="arrow-right" class="px-1 text-sm text-(--pc-600)" />
          <span class="whitespace-nowrap">{{ round(inDivines) }}<span class="pc-sans"> ×</span></span>
          <div class="flex size-8 flex-none items-center justify-center"><app-currency tag="divine" [size]="32" /></div>
        </div>
        @if (divine(); as rate) {
          <div class="pl-1">1 mirror ⇒ {{ round(inDivines * rate) }} c</div>
        }
      </div>
    }
  `,
  host: { class: 'contents' },
})
export class BarRates {
  /** The list that is open in the title bar (`league` is the bar's own). */
  readonly open = model.required<string | null>();

  protected readonly divine = computed(() => currencyRates.divine());
  protected readonly mirror = computed(() => currencyRates.mirrorDivine());
  protected readonly tenths = [1, 2, 3, 4, 5, 6, 7, 8, 9];

  protected round(value: number): number {
    return Math.round(value);
  }

  protected toggle(menu: 'divine' | 'mirror'): void {
    this.open.update((open) => (open === menu ? null : menu));
  }
}
