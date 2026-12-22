import { afterEveryRender, Component, computed, DestroyRef, ElementRef, inject, output, signal } from '@angular/core';
import { TrPipe } from '@game/core/i18n';
import { COLUMN_WIDTH, columnPlace, saveColumnPlace } from '@game/price-check/column-place';
import { type ColumnOffset, columnHeight, dragColumn, resizeColumn } from './column-drag';
import { PcTitleBar } from './title-bar';

/** Under the last block: the ground's padding and the strip that sets the bottom, CSS px. */
const BELOW_CARD = 14;

/**
 * The price check's column: the title bar, which drags it inside the (transparent) window, its content, and a
 * strip at the bottom that sets how far down it reaches. The window itself does not move: what stands beside
 * the column moves with it.
 */
@Component({
  selector: 'pc-column',
  imports: [PcTitleBar, TrPipe],
  template: `
    <pc-title-bar class="pc-drag-bar" data-test="title-bar" (pointerdown)="dragStart($event)" (dblclick)="dragReset($event)" />
    <div class="pc-body relative flex min-h-0 flex-col bg-(--pc-800)"><ng-content /></div>
    <div class="pc-resize" data-test="resize-edge" [title]="'Drag to set the bottom; double click: back to 80% of the height' | tr"
      (pointerdown)="resizeStart($event)" (dblclick)="resizeReset()"></div>
  `,
  host: {
    class: 'pc-column flex min-h-0 flex-none flex-col self-start',
    'data-test': 'column',
    '[style.width.px]': 'width',
    '[style.transform]': 'transform()',
    '[style.max-height]': 'limit()',
  },
})
export class PcColumn {
  protected readonly width = COLUMN_WIDTH;
  /** The column is being dragged: the card of a listing would stay where its row was. */
  readonly dragStarted = output<void>();
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** The page's size: a place kept in a larger game is brought back inside this one. */
  private readonly window = signal({ width: window.innerWidth, height: window.innerHeight });

  /** While the column is dragged: its place so far (saved on release); else the saved one. */
  private readonly dragged = signal<ColumnOffset | null>(null);
  readonly offset = computed<ColumnOffset>(() => this.dragged() ?? columnPlace(this.window()));
  /** For what stands beside the column without being inside it. */
  readonly transform = computed(() => {
    const { x, y } = this.offset();
    return x || y ? `translate(${x}px, ${y}px)` : null;
  });
  /** The height the content needs: the card and, with listings, their least height; 0 when it can shrink (the picker). */
  private readonly need = signal(0);
  protected readonly limit = computed(() => columnHeight(this.offset(), this.need()));

  constructor() {
    afterEveryRender({ read: () => this.measure() });
    const resized = () => this.window.set({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', resized);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('resize', resized));
  }

  private measure(): void {
    const list = this.element.querySelector<HTMLElement>('.pc-scroll');
    const last = this.element.querySelector('[data-test=card]') ? this.element.querySelector('.pc-checks')?.lastElementChild : null;
    const { top } = this.element.getBoundingClientRect();
    let need = 0;
    if (list) {
      const least = parseFloat(getComputedStyle(list).minHeight) || 0;
      // A list at its least height sticks out of its block, over what stands below: measured from the block then.
      const end = Math.min(list.getBoundingClientRect().bottom, list.parentElement!.getBoundingClientRect().bottom);
      const below = this.element.getBoundingClientRect().bottom - end;
      need = Math.ceil(list.getBoundingClientRect().top - top + least + Math.max(0, below));
    } else if (last) {
      need = Math.ceil(last.getBoundingClientRect().bottom - top + BELOW_CARD);
    }
    if (Math.abs(need - this.need()) > 1) this.need.set(need);
  }

  /** A press on the bar's own buttons and menus is theirs. */
  private static ownControl(event: Event): boolean {
    return !!(event.target as Element).closest('button, a, input, select, [role="button"], .pc-tippy, .pc-rates');
  }

  protected dragStart(event: PointerEvent): void {
    if (event.button !== 0 || PcColumn.ownControl(event)) return;
    const start = this.offset();
    const rect = this.element.getBoundingClientRect();
    const bounds = {
      left: rect.left - start.x,
      top: rect.top - start.y,
      width: rect.width,
      titleHeight: (event.currentTarget as HTMLElement).getBoundingClientRect().height,
      windowWidth: window.innerWidth,
      windowHeight: window.innerHeight,
    };
    this.track(event, (dx, dy) => dragColumn(start, dx, dy, bounds));
  }

  protected resizeStart(event: PointerEvent): void {
    if (event.button !== 0) return;
    const start = this.offset();
    const rect = this.element.getBoundingClientRect();
    this.track(event, (_dx, dy) => ({ ...start, height: resizeColumn(rect.height, dy, rect.top, window.innerHeight) }));
  }

  /** Follows the pointer until it is released, then saves the place it left the column at. */
  private track(event: PointerEvent, place: (dx: number, dy: number) => ColumnOffset): void {
    event.preventDefault();
    this.dragStarted.emit();
    const handle = event.currentTarget as HTMLElement;
    const { clientX, clientY } = event;
    try {
      handle.setPointerCapture(event.pointerId); // the pointer may leave the window's drawn part
    } catch {
      // a pointer made up by a test cannot be captured
    }
    const end = new AbortController();
    const stop = () => {
      end.abort();
      const offset = this.dragged();
      if (offset) saveColumnPlace(offset);
      this.dragged.set(null);
    };
    document.addEventListener('pointermove', (e) => this.dragged.set(place(e.clientX - clientX, e.clientY - clientY)), end);
    document.addEventListener('pointerup', stop, end);
    document.addEventListener('pointercancel', stop, end);
    handle.addEventListener('lostpointercapture', stop, end); // the popup hid in the middle of the drag
  }

  /** A double click on the title bar puts the column back where the popup opens it; its bottom stays as set. */
  protected dragReset(event: MouseEvent): void {
    if (PcColumn.ownControl(event)) return;
    const { height } = this.offset();
    saveColumnPlace({ x: 0, y: 0, ...(height ? { height } : {}) });
  }

  protected resizeReset(): void {
    const { x, y } = this.offset();
    saveColumnPlace({ x, y });
  }
}
