import { Component, Directive, input } from '@angular/core';
import type { BaseType } from '@/assets/data';
import { TranslatePipe, TrPipe } from '@game/core/i18n';
import { host } from '@game/host';
import { fitColumn } from '@game/price-check/column-place';
import { PcColumn } from './column';

/** A price check with no item to search by, in the card's column and blocks. */
@Directive()
abstract class ColumnScreen {
  constructor() {
    fitColumn();
  }

  /** A click beside the column is a click into the game: it closes. */
  protected backdropDown(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (target === event.currentTarget || target.hasAttribute('data-pc-backdrop')) void host.hidePopup();
  }
}

/** "Which one?" for an unidentified unique (APT `UnidentifiedResolver.vue`). */
@Component({
  selector: 'pc-unidentified-picker',
  imports: [TranslatePipe, PcColumn],
  template: `
    <div class="flex-1" data-pc-backdrop></div>
    <pc-column>
      <div class="pc-checks flex min-h-0 flex-col">
        <div class="pc-card-block pc-plain-block pc-card-question">{{ 'item.identification' | t: baseName() }}</div>
        <div class="grid grid-cols-2 gap-2 overflow-auto">
          @for (unique of variants(); track unique.refName) {
            <button class="pc-card-block pc-card-pick flex w-full items-center gap-x-3 p-2" data-test="pick" (click)="pick()(unique)">
              @if (unique.icon && unique.icon !== '%NOT_FOUND%') {
                <img [src]="unique.icon" alt="" class="w-12" />
              } @else {
                <span class="pc-img-404 w-12"></span>
              }
              <div class="text-left leading-tight">{{ unique.name }}</div>
            </button>
          }
        </div>
      </div>
    </pc-column>
    <div class="flex-1" data-pc-backdrop></div>
  `,
  host: { class: 'pc-price-check relative flex min-h-0 flex-1 flex-row', '(mousedown)': 'backdropDown($event)' },
})
export class UnidentifiedPicker extends ColumnScreen {
  readonly baseName = input.required<string>();
  readonly variants = input.required<BaseType[]>();
  /** The popup's callback: the views are created with NgComponentOutlet, which has no outputs. */
  readonly pick = input.required<(unique: BaseType) => void>();
}

/** A price check without an item (it cannot be read, it was copied in another game language): the reason. */
@Component({
  selector: 'pc-price-check-message',
  imports: [TranslatePipe, TrPipe, PcColumn],
  template: `
    <div class="flex-1" data-pc-backdrop></div>
    <pc-column>
      <div class="pc-checks flex min-h-0 flex-col" data-test="check-message">
        @if (tone() === 'info') {
          <div class="pc-card-block pc-plain-block">{{ message() }}</div>
        } @else {
          <div class="pc-error-box">
            @if (tone(); as kind) {
              <div class="mb-1 text-[#fc8181]">{{ kind === 'error' ? ('item.parse_error' | t) : ('Wrong game language' | tr) }}</div>
            }
            {{ message() }}
          </div>
        }
      </div>
    </pc-column>
    <div class="flex-1" data-pc-backdrop></div>
  `,
  host: { class: 'pc-price-check relative flex min-h-0 flex-1 flex-row', '(mousedown)': 'backdropDown($event)' },
})
export class PriceCheckMessage extends ColumnScreen {
  readonly message = input.required<string>();
  /** With it the box has a heading. */
  readonly tone = input<'error' | 'warning' | 'info' | null>(null);
}
