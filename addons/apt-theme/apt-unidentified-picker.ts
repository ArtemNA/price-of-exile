import { Component, input } from '@angular/core';
import { host } from '../../src/app/host';
import type { BaseType } from '@/assets/data';
import { TranslatePipe } from '../../src/app/core/i18n';
import { AptColumn, fitColumn } from './apt-column';

/** "Which one?" for an unidentified unique (APT `UnidentifiedResolver.vue`) in the card's blocks. */
@Component({
  selector: 'app-apt-unidentified-picker',
  imports: [TranslatePipe, AptColumn],
  template: `
    @if (side() !== 'left') {
      <div class="flex-1" data-apt-backdrop></div>
    }
    <apt-column [side]="side()">
      <div class="apt-checks flex min-h-0 flex-col">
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
    </apt-column>
    @if (side() !== 'right') {
      <div class="flex-1" data-apt-backdrop></div>
    }
  `,
  host: { class: 'apt-price-check relative flex min-h-0 flex-1 flex-row', '(mousedown)': 'backdropDown($event)' },
})
export class AptUnidentifiedPicker {
  readonly baseName = input.required<string>();
  readonly variants = input.required<BaseType[]>();
  /** The popup's callback. */
  readonly pick = input.required<(unique: BaseType) => void>();
  protected readonly side = fitColumn(() => this.variants());

  /** A click beside the column is a click into the game: it closes. */
  protected backdropDown(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (target === event.currentTarget || target.hasAttribute('data-apt-backdrop')) void host.hidePopup();
  }
}
