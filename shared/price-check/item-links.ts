import { Component, computed, input } from '@angular/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { TrPipe } from '@game/core/i18n';
import { itemLinks } from '@game/core/item-links';
import { settings } from '@game/core/settings';
import type { PriceCheckView } from './price-check-view';

/** The item on the wiki, PoEDB, Craft of Exile and FilterBlade: short buttons, the full name in the tooltip. */
@Component({
  selector: 'pc-item-links',
  imports: [TrPipe],
  template: `
    @for (link of links(); track link.id) {
      <button type="button" class="pc-item-link" [title]="link.title | tr" [attr.data-test]="'link-' + link.id" (click)="open(link.url)">{{ link.short }}</button>
    }
  `,
  host: { class: 'pc-item-links' },
})
export class ItemLinks {
  readonly m = input.required<PriceCheckView>();
  /** Of the item as copied: what the editor changes is not on it. */
  protected readonly links = computed(() => itemLinks(this.m().item(), settings().language));

  protected open(url: string): void {
    void openUrl(url);
  }
}
