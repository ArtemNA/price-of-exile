import { Component, effect, input } from '@angular/core';
import { PRICE_CHECK_FULL_HEIGHT } from '../../src/app/constants';
import { host } from '../../src/app/host';
import { AptTitleBar } from './apt-title-bar';
import { COLUMN_WIDTH } from './window-width';

/** A price check without an item (it cannot be read, it was copied in another game language): the card's column with the reason. */
@Component({
  selector: 'app-apt-price-check-message',
  imports: [AptTitleBar],
  template: `
    <div class="apt-column flex min-h-0 flex-none flex-col self-start" [style.width.px]="width">
      <apt-title-bar />
      <div class="apt-body apt-checks flex min-h-0 flex-col bg-(--apt-800)">
        <div class="apt-error-box" data-test="check-message">{{ message() }}</div>
      </div>
    </div>
  `,
  host: { class: 'apt-price-check relative flex min-h-0 flex-1 flex-row' },
})
export class AptPriceCheckMessage {
  protected readonly width = COLUMN_WIDTH;
  readonly message = input.required<string>();

  constructor() {
    effect(() => {
      this.message();
      void host.fitPopup('price-check', COLUMN_WIDTH, PRICE_CHECK_FULL_HEIGHT);
    });
  }
}
