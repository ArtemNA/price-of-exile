import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { listen } from '@tauri-apps/api/event';
import { EXCHANGE_SYNCED_EVENT } from '@game/constants';
import { settings } from '@game/core/settings';
import { type ExchangeSynced, exchangeSynced, syncedTimes } from '../core/exchange';
import { interfaceLanguage, TrPipe } from '../core/i18n';

type PriceSource = 'exchange' | 'ninja';

/** Settings → Price check: prices from the game's Currency Exchange or from poe.ninja, and how fresh the former are. */
@Component({
  selector: 'app-price-source',
  imports: [TrPipe],
  template: `
    <div class="flex flex-col gap-1.5">
      <span class="text-bright">{{ label() | tr }}</span>
      <div class="flex gap-1">
        @for (option of sources; track option.value) {
          <button class="h-8 border px-3" [class]="value() === option.value ? 'border-gold bg-selected text-gold-soft' : 'border-line-strong bg-raised hover:border-gold'"
            [attr.aria-pressed]="value() === option.value" [attr.data-test]="'reader-prices-' + option.value" (click)="changed.emit(option.value)">{{ option.label | tr }}</button>
        }
      </div>
      <span class="text-[12px] text-muted">{{ hint() | tr }}</span>
      @if (value() === 'exchange') {
        <span class="text-[11px] text-muted" data-test="exchange-synced">
          @if (times(); as times) {
            {{ 'Prices include trades made before {0}. Downloaded {1}; newer ones come with the first price check after {2}.' | tr: times.until : times.at : times.next }}
          } @else {
            {{ 'Not updated yet: it happens with the next price check.' | tr }}
          }
        </span>
      }
    </div>
  `,
})
export class PriceSourceSetting {
  /** English; translated here. `hint`: how the game's prices are made (src-tauri/src/exchange.rs). */
  readonly label = input.required<string>();
  readonly hint = input.required<string>();
  readonly value = input.required<PriceSource>();
  readonly changed = output<PriceSource>();
  protected readonly sources: ReadonlyArray<{ value: PriceSource; label: string }> = [
    { value: 'exchange', label: 'Currency Exchange' },
    { value: 'ninja', label: 'poe.ninja' },
  ];
  private readonly synced = signal<ExchangeSynced | null>(null);
  protected readonly times = computed(() => syncedTimes(this.synced(), settings().leagueId, interfaceLanguage()));

  constructor() {
    const read = () => void exchangeSynced().then((synced) => this.synced.set(synced)).catch(() => undefined);
    read();
    const unlisten = listen(EXCHANGE_SYNCED_EVENT, read);
    inject(DestroyRef).onDestroy(() => void unlisten.then((fn) => fn()));
  }
}
