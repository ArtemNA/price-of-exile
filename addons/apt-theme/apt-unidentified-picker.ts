import { Component, effect, input } from '@angular/core';
import { PRICE_CHECK_FULL_HEIGHT } from '../../src/app/constants';
import { host } from '../../src/app/host';
import type { BaseType } from '@/assets/data';
import { TranslatePipe } from '../../src/app/core/i18n';
import { AptTitleBar } from './apt-title-bar';
import { COLUMN_WIDTH } from './window-width';

/** "Which one?" for an unidentified unique (APT `UnidentifiedResolver.vue`) in the card's blocks. */
@Component({
  selector: 'app-apt-unidentified-picker',
  imports: [TranslatePipe, AptTitleBar],
  template: `
    <div class="apt-column flex min-h-0 flex-none flex-col self-start" [style.width.px]="width">
      <apt-title-bar />
      <div class="apt-body apt-checks flex min-h-0 flex-col bg-(--apt-800)">
        <div class="apt-card-block apt-plain-block apt-card-question">{{ 'item.identification' | t: baseName() }}</div>
        <div class="grid grid-cols-2 gap-2 overflow-auto">
          @for (unique of variants(); track unique.refName) {
            <button class="apt-card-block apt-card-pick flex w-full items-center gap-x-3 p-2" data-test="pick" (click)="pick()(unique)">
              <img [src]="unique.icon" alt="" class="w-12" />
              <div class="text-left leading-tight">{{ unique.name }}</div>
            </button>
          }
        </div>
      </div>
    </div>
  `,
  host: { class: 'apt-price-check relative flex min-h-0 flex-1 flex-row' },
})
export class AptUnidentifiedPicker {
  protected readonly width = COLUMN_WIDTH;
  readonly baseName = input.required<string>();
  readonly variants = input.required<BaseType[]>();
  /** The popup's callback. */
  readonly pick = input.required<(unique: BaseType) => void>();

  constructor() {
    effect(() => {
      this.variants();
      void host.fitPopup('price-check', COLUMN_WIDTH, PRICE_CHECK_FULL_HEIGHT);
    });
  }
}
