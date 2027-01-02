import { afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, signal, viewChild } from '@angular/core';
import { listen } from '@tauri-apps/api/event';
import { parseClipboard, type ParsedItem } from '@/parser';
import { refreshExchangeRates, trackCurrencyRates } from '../core/currency-rates';
import { loadI18n, t, tr, TrPipe } from '../core/i18n';
import { Leagues } from '../core/leagues';
import { installRitualPrices } from '../reader/ritual-prices';
import { settings, updateSettings } from '../core/settings';
import { loadGameData } from '../game-data';
import { openUrl } from '@tauri-apps/plugin-opener';
import { CheckTarget, host, ItemActionEvent, ItemTextEvent } from '../host';
import { craftOfExileUrl, filterBladeUrl, poedbUrl, stashSearchText, wikiUrl } from '../core/item-links';
import { CRAFT_CHECK_HEIGHT, CRAFT_CHECK_WIDTH, GAME_LANGS, ITEM_CHECK_WIDTH, type Lang, MAP_CHECK_WIDTH, STASH_PANEL_WIDTH } from '../constants';
import { CraftPanel } from '@shared/craft/craft-panel';
import { CraftWindow } from '@shared/craft/craft-window';
import { craftOpenFor, craftPinned, setCraftOpen, toggleCraftPin } from '@shared/craft/open';
import { hotkeyLabel } from '@shared/settings/hotkey';
import { canCraftHelp } from '../core/craft-pages';
import { ItemCheckPanel } from '../item-check/item-check-panel';
import { isMapLike } from '../map-check/map-check';
import { MapCheckPanel } from '../map-check/map-check-panel';
import { StashPanel } from '../stash-search/stash-panel';
import { NgComponentOutlet } from '@angular/common';
import { themeById } from '../themes';
import { identifiedVariants, identifyAs, needsIdentification } from '../price-check/unidentified';
import type { BaseType } from '@/assets/data';
import { ItemView, toItemView } from './item-view';
import { concealPopup, popupHasCheck, popupHidden, popupRevealed, revealPopup } from './reveal';

/** The popup: price check (the theme's view: title bar, filters, listings), item check, map check or the stash panel. */
@Component({
  selector: 'app-popup-window',
  imports: [NgComponentOutlet, CraftPanel, ItemCheckPanel, MapCheckPanel, StashPanel, TrPipe],
  templateUrl: './popup-window.html',
  // Esc normally reaches the host's keyboard hook; while the popup has the keyboard
  // (typing into a field) it arrives here instead.
  host: { '(document:keydown.escape)': 'craft.escape()' },
})
export class PopupWindow {
  protected readonly target = signal<CheckTarget>('price-check');
  /** The content is invisible from the hotkey until the new item is drawn at its final size (reveal.ts). */
  protected readonly revealed = popupRevealed;
  /**
   * A new item, map check or stash panel until the window has its height: no scrollbar meanwhile.
   * The host shows the window at a default size first, so the content overflowed it for a frame
   * or two and a scrollbar flashed.
   */
  protected readonly fitting = signal(false);
  protected readonly parsed = signal<ParsedItem | null>(null);
  protected readonly item = signal<ItemView | null>(null);
  protected readonly error = signal<string | null>(null);
  /** The item is in another game language than the settings: their labels. */
  /** The theme's price check view over PriceCheckPanel's logic. */
  protected readonly priceCheckView = computed(() => themeById(settings().theme).priceCheck);
  /** The theme's unidentified unique picker; `pick` is its callback. */
  protected readonly themePicker = computed(() => themeById(settings().theme).unidentifiedPicker);
  protected readonly messageView = computed(() => themeById(settings().theme).priceCheckMessage);
  /** Why there is no item to check, for the window's target. */
  protected readonly message = computed(() => {
    const lang = this.languageMismatch();
    if (lang) return tr('The game copied this item in {0}, but the game language in the settings is {1}. Change it in Settings → General → Game language.', lang.copied, lang.chosen);
    const error = this.error();
    return error ? tr('Cannot read this item: {0}', t(error)) : null;
  });
  protected readonly pick = (unique: BaseType) => this.identify(unique);
  protected readonly languageMismatch = signal<{ copied: string; chosen: string } | null>(null);
  /** Uniques an unidentified unique can be, while the user has not picked one (price check only). */
  protected readonly variants = signal<BaseType[]>([]);
  private readonly leagues = inject(Leagues);
  protected readonly mapCheck = computed(() => {
    const item = this.parsed();
    return this.target() === 'item-check' && item !== null && isMapLike(item);
  });
  /** The item can be crafted: its check has the button of the craft helper. */
  protected readonly craftable = computed(() => {
    const item = this.parsed();
    return this.target() === 'item-check' && item !== null && !this.mapCheck() && canCraftHelp(item);
  });
  protected readonly craftHelp = computed(() => this.craftable() && craftOpenFor(this.parsed()!));
  protected readonly craftPinned = craftPinned;
  protected readonly toggleCraftPin = toggleCraftPin;
  protected readonly craft = new CraftWindow({ shown: this.craftHelp, show: (item) => this.showCraft(item), fit: () => afterNextRender(() => this.fit(), { injector: this.injector }) });
  protected readonly closeTitle = computed(() => {
    const key = settings().hotkeys['craft-panel'];
    return this.craftHelp() && key ? tr('Close; {0} brings it back as it was', hotkeyLabel(key)) : '';
  });
  protected readonly title = computed(() =>
    tr(
      this.target() === 'price-check'
        ? 'Price check'
        : this.target() === 'stash-search'
          ? 'Stash search'
          : this.mapCheck()
            ? 'Map check'
            : 'Item check',
    ),
  );
  /** Item and map check content; the window takes its height (see `fit`). */
  private readonly fitContent = viewChild<ElementRef<HTMLElement>>('fitContent');
  private readonly injector = inject(Injector);

  constructor() {
    // Load game data and UI strings while the popup is still hidden, so the first hotkey is fast.
    // The game language's data: loaded again when it changes in the settings (another language).
    const i18nReady = loadI18n();
    const load = (lang: Lang) => {
      const ready = Promise.all([loadGameData(lang), i18nReady]).catch((e) => {
        this.error.set(String(e));
        throw e;
      });
      ready.catch(() => {});
      return ready;
    };
    let dataLang = settings().language;
    let dataReady = load(dataLang);
    effect(() => {
      const lang = settings().language;
      if (lang !== dataLang) [dataLang, dataReady] = [lang, load(lang)];
    });
    void this.leagues.load();
    effect(() => trackCurrencyRates(settings().leagueId));

    const readerListens = installRitualPrices(this.injector, () => dataReady.then(() => undefined));
    // Hidden: nothing of this item may show when the window is shown for the next one.
    const unlistenHidden = listen('popup-hidden', () => {
      popupHidden();
      this.craft.comeBack();
    });
    const unlisten = listen<ItemTextEvent>('item-text', async ({ payload }) => {
      concealPopup();
      host.popupLostKeyboard(); // a new check: the popup was hidden or never had it
      this.error.set(null);
      this.languageMismatch.set(null);
      this.target.set(payload.target);
      this.fitting.set(payload.target !== 'price-check');
      void this.leagues.refreshIfOld();
      refreshExchangeRates();
      if (payload.target === 'stash-search') {
        afterNextRender(() => this.fit(), { injector: this.injector });
        return;
      }
      try {
        await dataReady;
      } catch {
        return;
      }
      const result = parseClipboard(payload.text);
      this.variants.set([]);
      if (result.isOk()) {
        let item = result.value;
        if (payload.target === 'price-check' && needsIdentification(item)) {
          const variants = identifiedVariants(item);
          // One possible unique: no need to ask (APT does the same).
          if (variants.length === 1) item = identifyAs(item, variants[0]);
          else this.variants.set(variants);
        }
        this.craft.checked(item, payload.cursor);
        this.parsed.set(item);
        this.item.set(toItemView(item));
      } else {
        this.parsed.set(null);
        this.item.set(null);
        this.error.set(result.error);
        // Copied in another language than the settings say: tell which one to pick.
        const copiedIn = GAME_LANGS.find((lang) => payload.text.startsWith(lang.itemClass));
        const chosen = GAME_LANGS.find((lang) => lang.id === settings().language);
        this.languageMismatch.set(copiedIn && chosen && copiedIn.id !== chosen.id ? { copied: copiedIn.label, chosen: chosen.label } : null);
      }
      popupHasCheck();
      // Fit even when the height did not change: the host has just shown the window at the default size.
      afterNextRender(() => this.fit(), { injector: this.injector });
    });
    // Link and stash search hotkeys: act on the item, the popup stays as it is.
    const unlistenAction = listen<ItemActionEvent>('item-action', async ({ payload }) => {
      try {
        await dataReady;
      } catch {
        return;
      }
      const result = parseClipboard(payload.text);
      if (result.isErr()) return;
      const item = result.value;
      switch (payload.action) {
        case 'wiki':
          return openUrl(wikiUrl(item));
        case 'poedb':
          return openUrl(poedbUrl(item, settings().language));
        case 'craft-of-exile':
          return openUrl(craftOfExileUrl(item));
        case 'filterblade':
          return openUrl(filterBladeUrl(item));
        case 'stash-search':
          return host.stashSearch(stashSearchText(item)).catch(() => undefined);
      }
    });
    void Promise.all([unlisten, unlistenAction, unlistenHidden, readerListens, this.craft.ready]).then(() => host.popupReady());
    // Later changes of the content (marks, the stash error) resize the window too.
    const resizes = new ResizeObserver(() => this.fit());
    effect(() => {
      resizes.disconnect();
      const content = this.fitContent()?.nativeElement;
      if (content) resizes.observe(content);
    });
    inject(DestroyRef).onDestroy(() => {
      resizes.disconnect();
      this.craft.destroy();
      void unlisten.then((fn) => fn());
      void unlistenHidden.then((fn) => fn());
      void unlistenAction.then((fn) => fn());
    });
  }

  private showCraft(item: ParsedItem): void {
    this.error.set(null);
    this.languageMismatch.set(null);
    this.variants.set([]);
    this.fitting.set(true);
    this.target.set('item-check');
    this.parsed.set(item);
    this.item.set(toItemView(item));
    setCraftOpen(item, true);
  }

  /** Item, map check and the stash panel: the window is as tall as the content; the price check keeps its size. */
  private fit(): void {
    const content = this.fitContent()?.nativeElement;
    const section = content?.closest('section');
    if (this.target() === 'price-check') return;
    if (!content || !section) return revealPopup(); // no item to check: a message at the default size
    // The stash panel opens where the user left it (the host centres it on each fit).
    const offset = this.target() === 'stash-search' ? settings().stashOffset : { x: 0, y: 0 };
    const chrome = section.offsetHeight - (content.parentElement?.clientHeight ?? 0);
    const width = this.target() === 'stash-search' ? STASH_PANEL_WIDTH : this.mapCheck() ? MAP_CHECK_WIDTH : this.craftHelp() ? CRAFT_CHECK_WIDTH : ITEM_CHECK_WIDTH;
    const height = this.craftHelp() ? CRAFT_CHECK_HEIGHT : Math.ceil(content.offsetHeight + chrome);
    void host
      .fitPopup(this.target(), width, height)
      .then(() => (offset.x || offset.y ? host.movePopup(offset.x, offset.y) : undefined))
      .catch(() => undefined)
      // The window has its new size; let the page take it before scrolling is allowed again.
      .finally(() => {
        requestAnimationFrame(() => requestAnimationFrame(() => this.fitting.set(false)));
        revealPopup();
      });
  }

  /**
   * The stash search panel moves by its title bar: each step of the drag moves the window (kept inside the
   * game), and the place is kept from the game's centre. The price check's column has its own (shared/price-check/column.ts).
   */
  protected headerDown(event: PointerEvent): void {
    if (this.target() !== 'stash-search' || event.button !== 0 || (event.target as Element).closest('button')) return;
    event.preventDefault();
    try {
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    } catch {
      // a pointer made up by a test cannot be captured
    }
    const old = settings().stashOffset;
    // screenX: the window moves under the pointer, so the page's own coordinates would follow it.
    let last = { x: event.screenX, y: event.screenY };
    let moved = { x: 0, y: 0 };
    let steps: Promise<unknown> = Promise.resolve();
    const end = new AbortController();
    document.addEventListener('pointermove', (e) => {
      const step = { x: e.screenX - last.x, y: e.screenY - last.y };
      last = { x: e.screenX, y: e.screenY };
      steps = steps
        .then(() => host.movePopup(step.x, step.y))
        .then(([x, y]) => (moved = { x: moved.x + x, y: moved.y + y }))
        .catch(() => undefined);
    }, end);
    const stop = () => {
      end.abort();
      void steps.then(() => {
        if (moved.x || moved.y) updateSettings({ stashOffset: { x: Math.round(old.x + moved.x), y: Math.round(old.y + moved.y) } });
      });
    };
    document.addEventListener('pointerup', stop, end);
    document.addEventListener('pointercancel', stop, end);
  }

  /** A double click on the stash panel's title bar puts it back in the centre. */
  protected headerReset(event: MouseEvent): void {
    const { x, y } = settings().stashOffset;
    if (this.target() !== 'stash-search' || (event.target as Element).closest('button') || (!x && !y)) return;
    updateSettings({ stashOffset: { x: 0, y: 0 } });
    void host.movePopup(-x, -y).catch(() => undefined);
  }

  /** A click outside the number fields ends typing: keyboard back to the game (no-op otherwise). */
  protected pointerDown(event: Event): void {
    if (!(event.target as HTMLElement).closest('app-num-input, [data-keyboard]')) void host.popupReleaseFocus();
  }

  protected identify(unique: BaseType): void {
    concealPopup();
    const item = identifyAs(this.parsed()!, unique);
    this.variants.set([]);
    this.parsed.set(item);
    this.item.set(toItemView(item));
    popupHasCheck();
  }

  protected close(): void {
    this.craft.close();
  }
}
