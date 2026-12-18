import { Component, input } from '@angular/core';
import { host } from '../../src/app/host';
import { AptColumn, fitColumn } from './apt-column';

/** A price check without an item (it cannot be read, it was copied in another game language): the card's column with the reason. */
@Component({
  selector: 'app-apt-price-check-message',
  imports: [AptColumn],
  template: `
    @if (side() !== 'left') {
      <div class="flex-1" data-apt-backdrop></div>
    }
    <apt-column [side]="side()">
      <div class="apt-checks flex min-h-0 flex-col">
        <div class="apt-error-box" data-test="check-message">{{ message() }}</div>
      </div>
    </apt-column>
    @if (side() !== 'right') {
      <div class="flex-1" data-apt-backdrop></div>
    }
  `,
  host: { class: 'apt-price-check relative flex min-h-0 flex-1 flex-row', '(mousedown)': 'backdropDown($event)' },
})
export class AptPriceCheckMessage {
  readonly message = input.required<string>();
  protected readonly side = fitColumn(() => this.message());

  /** A click beside the column is a click into the game: it closes. */
  protected backdropDown(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (target === event.currentTarget || target.hasAttribute('data-apt-backdrop')) void host.hidePopup();
  }
}
