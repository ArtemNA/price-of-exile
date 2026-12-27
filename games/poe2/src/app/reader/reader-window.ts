import { Component, computed, signal } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { READER_LABELS_EVENT } from '../constants';
import type { ReaderLabel } from '../host';
import { TrPipe } from '../core/i18n';
import { settings } from '../core/settings';
import { hotkeyLabel } from '../settings/hotkey';

interface LabelsEvent {
  labels: ReaderLabel[];
  /** The window's top, screen pixels: labels stand at their row's top below it. */
  top: number;
  /** Screen pixels per CSS pixel. */
  scale: number;
  /** Watch mode is on: the badge shows, with or without prices. */
  watching?: boolean;
}

/**
 * The price reader's column right of the Expedition panel: each row's price at its height.
 * The most valuable row's stands out: larger, dark on gold, pointing at its row.
 * Click-through; shown by the host after a read, hidden by the hotkey or when the game goes away.
 */
@Component({
  selector: 'app-reader-window',
  imports: [TrPipe],
  template: `
    <div class="relative h-full w-full overflow-hidden font-sans" data-test="reader">
      @if (watching()) {
        <span class="absolute left-1 top-0 flex h-5 max-w-[calc(100%-8px)] items-center gap-1.5 overflow-hidden whitespace-nowrap rounded-full border border-good-line bg-good-bg/90 px-2 text-[11px] font-semibold text-good [text-shadow:0_1px_2px_#000]"
          data-test="reader-watching">
          <span class="h-2 w-2 flex-none rounded-full bg-good shadow-[0_0_6px_var(--color-good)]"></span>
          <span class="truncate" [title]="'Watching · {0} to stop' | tr: stopKey()">{{ 'Watching · {0}' | tr: stopKey() }}</span>
        </span>
      }
      @for (label of placed(); track $index) {
        @if (label.top) {
          <span class="absolute left-0.5 h-0 w-0 border-y-9 border-r-10 border-y-transparent border-r-gold-soft drop-shadow-[0_0_1px_#000]"
            [style.top.px]="label.y + label.height / 2 - 9"></span>
        }
        <span class="absolute flex items-center whitespace-nowrap rounded-[3px] tabular-nums"
          data-test="reader-label"
          [attr.data-top]="label.top || null"
          [class]="look(label)"
          [style.top.px]="label.y" [style.height.px]="label.height">
          @if (label.parts?.length) {
            @for (part of label.parts; track $index) {
              <span class="flex items-center gap-0.5" [class.ml-1.5]="part.each" [class.text-muted]="part.each && !label.top" [class.opacity-75]="part.each && label.top" [class.font-normal]="part.each"
                ><span>{{ part.each ? '(' : '' }}{{ part.amount }}</span
                >@if (part.icon) {<img [src]="part.icon" [alt]="part.currency" [title]="part.currency" [class]="part.each ? 'h-4 w-4 object-contain' : 'h-5 w-5 object-contain'" data-test="reader-currency" />} @else {<span>{{ part.currency }}</span>}<span>{{ part.each ? ')' : '' }}</span></span>
            }
          } @else {
            {{ label.text }}
          }
        </span>
      }
    </div>
  `,
  host: { class: 'block h-full' },
})
export class ReaderWindow {
  protected readonly placed = signal<ReaderLabel[]>([]);
  protected readonly watching = signal(false);
  protected readonly stopKey = computed(() => {
    const key = settings().hotkeys['price-reader-watch'];
    return key ? hotkeyLabel(key).replace(/ \+ /g, '+') : '—';
  });

  constructor() {
    void getCurrentWindow().listen<LabelsEvent>(READER_LABELS_EVENT, ({ payload }) => this.show(payload));
    // The labels may have been sent before this page loaded.
    void invoke<LabelsEvent | null>('reader_labels').then((payload) => payload && this.show(payload), () => undefined);
  }

  protected look(label: ReaderLabel): string {
    if (label.top) return 'left-3 bg-gold-soft px-2 text-base font-bold text-chrome shadow-[0_0_0_1px_#000,0_0_12px_var(--color-gold)]';
    const shape = 'left-1 border px-1.5 text-[13px] font-semibold [text-shadow:0_1px_2px_#000] ';
    return shape + (label.kind === 'price' ? 'border-frame bg-panel/85 text-gold-soft' : 'border-line bg-panel/70 text-muted');
  }

  private show(payload: LabelsEvent): void {
    const scale = payload.scale || 1;
    this.watching.set(!!payload.watching);
    this.placed.set(
      payload.labels.map((label) => {
        const grown = label.top ? 3 : 0;
        return {
          ...label,
          y: (label.y - payload.top) / scale - 3 - grown,
          height: Math.max(22, label.height / scale + 6) + 2 * grown,
        };
      }),
    );
  }
}
