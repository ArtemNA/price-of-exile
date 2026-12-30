import { Component, computed, signal } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { READER_LABELS_EVENT } from '../constants';
import type { ReaderLabel } from '@shared/reader/label';
import { TrPipe } from '../core/i18n';
import { settings } from '../core/settings';
import { hotkeyLabel } from '../settings/hotkey';
import { type PlacedLabel, placeOnItem } from './item-label';

interface LabelsEvent {
  labels: ReaderLabel[];
  /** The window's top, screen pixels: labels stand at their row's top below it. */
  top: number;
  /** The window's left and width, for labels on the items of the Ritual window. */
  left: number;
  width: number;
  /** Screen pixels per CSS pixel. */
  scale: number;
  /** Watch mode is on: the badge shows, with or without prices. */
  watching?: boolean;
}

/**
 * The price reader's column right of the Expedition panel: each row's price at its height.
 * The most valuable row's stands out: larger, dark on gold, pointing at its row.
 * Over the Ritual window it lies on the items instead: each price in the bottom right corner of its item,
 * on the seal a deferred item has there.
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
        @if (label.top && label.width === undefined) {
          <span class="absolute left-0.5 h-0 w-0 border-y-9 border-r-10 border-y-transparent border-r-gold-soft drop-shadow-[0_0_1px_#000]"
            [style.top.px]="label.y + label.height / 2 - 9"></span>
        }
        <span class="absolute flex items-center whitespace-nowrap rounded-[3px] tabular-nums"
          data-test="reader-label"
          [attr.data-top]="label.top || null"
          [class]="look(label)"
          [style.right.px]="label.right" [style.min-width.px]="label.least"
          [style.top.px]="label.y" [style.height.px]="label.height" [style.font-size.px]="label.font">
          @if (label.icon && label.parts?.[0]; as price) {
            <span>{{ price.amount }}</span>
            <!-- The icon's picture has an empty edge, and it stands out of the label: larger than a line of text. -->
            @if (price.icon) {
              <img [src]="price.icon" [alt]="price.currency" class="-my-2 max-w-none object-contain brightness-125 drop-shadow-[0_0_1px_#000]"
                [style.width.px]="label.icon" [style.height.px]="label.icon" [style.margin-right.px]="-label.icon / 6" data-test="reader-currency" />
            } @else {<span class="ml-0.5">{{ price.currency }}</span>}
            @if (label.text.endsWith('?')) {<span class="ml-0.5">?</span>}
          } @else if (label.parts?.length) {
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
  protected readonly placed = signal<PlacedLabel[]>([]);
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
    if (label.width !== undefined) {
      const shape = 'border px-0.5 [text-shadow:0_1px_2px_#000] ';
      if (label.top) return 'z-10 bg-gold-soft px-0.5 font-bold text-chrome shadow-[0_0_0_1px_#000,0_0_4px_1px_var(--color-gold)]';
      if (label.kind !== 'price') return shape + 'justify-center border-line bg-panel/95 text-muted';
      // Divines by colour too: the icon is small on a small screen.
      return shape + (label.text.includes(' div') ? 'border-gold bg-panel/95 font-bold text-gold-soft' : 'border-line bg-panel/85 font-semibold text-text');
    }
    if (label.top) return 'left-3 bg-gold-soft px-2 text-base font-bold text-chrome shadow-[0_0_0_1px_#000,0_0_12px_var(--color-gold)]';
    const shape = 'left-1 border px-1.5 text-[13px] font-semibold [text-shadow:0_1px_2px_#000] ';
    return shape + (label.kind === 'price' ? 'border-frame bg-panel/85 text-gold-soft' : 'border-line bg-panel/70 text-muted');
  }

  private show(payload: LabelsEvent): void {
    const scale = payload.scale || 1;
    this.watching.set(!!payload.watching);
    this.placed.set(
      payload.labels.map((label) => {
        if (label.x !== undefined && label.width !== undefined) return placeOnItem({ ...label, x: label.x, width: label.width }, { ...payload, scale });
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
