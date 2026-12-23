import { computed, DestroyRef, Directive, effect, inject, input, signal, untracked } from '@angular/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { ItemRarity, type ParsedItem } from '@/parser';
import type { FilterNumeric, FilterPreset, FilterTag, ItemFilters, StatFilter } from '../../lib/ee2/web/price-check/filters/interfaces';
import {
  apiToSatisfySearch,
  RATE_LIMIT_RULES,
  RATE_LIMIT_RULES_REVISION,
} from '../../lib/ee2/web/price-check/trade/common';
import {
  CLOUDFLARE_CHECK_ERROR,
  DEFAULT_CURRENCY_OPTIONS,
  MODS_PRESET_ID,
  MODS_PRESET_LABEL,
  PRICE_CHECK_FULL_HEIGHT,
  PRICE_CHECK_WIDTH,
} from '../constants';
import { currencyName, currencyRates, requestNinjaPrices, toDivine } from '../core/currency-rates';
import { marketDivines, marketRates, ownDivines } from '../core/exchange-prices';
import { applyEdits, editorKind, editorPriceIds, extractionValue, type ItemEdits, NO_EDITS, savedEdits } from './item-editor';
import { cardPlace, cardShown, type CardPlace } from './listing-card';
import {
  idsToPrice,
  itemQuote,
  queryId,
  relatedItems,
} from '../core/ninja-prices';
import { t, tr } from '../core/i18n';
import { settings, updateSettings } from '../core/settings';
import { host } from '../host';
import { themeById } from '../themes';
import type { ItemView } from '../popup-window/item-view';
import {
  BulkHave,
  BulkPrices,
  BulkSearch,
  bulkSiteUrl,
  priceOffers,
} from './bulk-search';

import { isForeignPrice, limiterUsage, summarizeListings } from './listing-summary';
import {
  baseSwitch,
  corruptedState,
  type CorruptedState,
  fitListingType,
  groupStats,
  setCorrupted,
  setExactBase,
  statTemplate,
  type UnrevealedRow,
  unrevealedRow,
} from './filter-view';

import { popupSide } from './column-place';
import { activePreset, createItemPresets, Presets, setPresetsLeague, shouldSearchImmediately } from './price-check';
import { CARD_PRESET_IDS, CARD_PRESET_LABELS, cardProfile, heldBy, sameSearch } from './search-card';
import { revealPopup } from '../popup-window/reveal';
import { tradeWaitNote } from './trade-request';
import { GroupedResult, TradeSearch, tradeSiteUrl } from './trade-search';

/**
 * The price check logic: filters, trade and bulk searches, prices. The view extends it (shared/price-check
 * `PriceCheckView`, then addons/ee2-theme). APT filter objects are mutable by design: edits change them in
 * place and bump `revision`.
 */
@Directive()
export class PriceCheckPanel {
  readonly item = input.required<ParsedItem>();
  readonly view = input.required<ItemView>();
  /**
   * A note about the copied item (copied without mod details), translated. Our view leaves it to
   * the popup, which shows it above the panel; a theme's own view shows it inside its layout.
   */
  readonly warning = input<string | null>(null);

  readonly cloudflareError = CLOUDFLARE_CHECK_ERROR;
  readonly presets = signal<Presets | null>(null);
  readonly error = signal<string | null>(null);
  /** Filters changed since the last search: the user starts the next one. */
  readonly stale = signal(true);
  readonly search = new TradeSearch();
  readonly bulk = new BulkSearch(() => this.bulkPrices());
  /** Bait offers (far below poe.ninja) are hidden unless the user asks to see them. */
  readonly hideBait = signal(true);
  private readonly revision = signal(0);
  private previous?: { item: ParsedItem; presets: Presets };

  /** Other runes in the sockets or a catalyst's quality (`item-editor.ts`); none for a new item. */
  readonly edits = signal<ItemEdits>(NO_EDITS);
  /** The item the filters and the search are made from: the copied one with the edits. */
  readonly checkedItem = computed(() => applyEdits(this.item(), this.edits()));
  readonly editorKind = computed(() => editorKind(this.item()));

  // The card of a listed item (EE2 `TradeItem` tooltip, `listing-card.ts`): the row under the
  // pointer, Shift, whether the pointer is on the row's eye, and the window's size the card is placed in.
  private readonly cardRow = signal<{ id: string; element: HTMLElement } | null>(null);
  private readonly shiftHeld = signal(false);
  private readonly onEye = signal(false);
  /** When the pointer came onto the row or eye (`performance.now()`), for the test's timing. */
  private cardAskedAt = 0;
  /** The eye icon at the start of each listing: shown in the "eye" mode only. */
  readonly listingEye = computed(() => settings().priceCheck.listingCard === 'eye');
  private readonly windowSize = signal({ width: window.innerWidth, height: window.innerHeight });
  /**
   * The width a full-height theme last asked the window for, and the last one the host has set:
   * while they differ (a theme widening its window for the card) the card waits, so no frame
   * shows it squeezed into the old width.
   */
  private readonly fitAsked = signal(0);
  private readonly fitDone = signal(0);
  /** The listed item whose card shows now, if any. */
  readonly cardItem = computed(() => {
    const row = this.cardRow();
    if (!row || !cardShown(settings().priceCheck.listingCard, { shift: this.shiftHeld(), eye: this.onEye() })) return null;
    return this.search.rows().find((listing) => listing.id === row.id)?.displayItem ?? null;
  });
  /** Where the card stands: beside its row, on the side with more room (EE2 tippy `placement: left`, flipping). */
  readonly cardPlace = computed<CardPlace | null>(() => {
    const item = this.cardItem();
    const row = untracked(this.cardRow);
    const size = this.windowSize();
    if (!item || !row?.element.isConnected || this.fitAsked() !== this.fitDone()) return null;
    return { ...cardPlace(item, row.element.getBoundingClientRect(), size), askedAt: this.cardAskedAt };
  });

  /** The pointer came onto a listing: the mouse event says whether Shift is held, focused or not. */
  rowEnter({ id }: GroupedResult, event: MouseEvent): void {
    this.cardAskedAt = performance.now();
    this.cardRow.set({ id, element: event.currentTarget as HTMLElement });
    this.shiftHeld.set(event.shiftKey);
  }

  rowMove(_row: GroupedResult, event: MouseEvent): void {
    this.shiftHeld.set(event.shiftKey);
  }

  rowLeave(): void {
    this.cardRow.set(null);
    this.onEye.set(false);
  }

  /** The pointer came onto a listing's eye: the card stands beside the whole row, as for the row. */
  eyeEnter({ id }: GroupedResult, event: MouseEvent): void {
    const row = (event.currentTarget as HTMLElement).closest<HTMLElement>('[data-test=listing-row]');
    this.cardAskedAt = performance.now();
    if (row) this.cardRow.set({ id, element: row });
    this.onEye.set(true);
  }

  eyeLeave(): void {
    this.onEye.set(false);
  }

  /** Shift pressed or let go over a still pointer (only heard while the window has the keyboard). */
  private watchCardKeys(): void {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Shift') this.shiftHeld.set(event.type === 'keydown');
    };
    const blur = () => this.shiftHeld.set(false);
    const resize = () => this.windowSize.set({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    window.addEventListener('blur', blur);
    window.addEventListener('resize', resize);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', key);
      window.removeEventListener('blur', blur);
      window.removeEventListener('resize', resize);
    });
  }

  /** The editor changed the item: the filters are made again from it, the user searches. */
  setEdits(edits: ItemEdits): void {
    this.edits.set(edits);
    this.start(this.checkedItem(), false);
  }

  /**
   * EE2 `ExtractionValue`: what the socketed runes, cores and idols would bring minus the Orb of
   * Extraction, and whether the cheapest listing costs less than that.
   */
  readonly extraction = computed(() => {
    const value = extractionValue(this.checkedItem(), currencyRates.prices());
    if (!value) return null;
    const cheapest = this.summary().cheapest?.div;
    return { ...value, worth: cheapest != null && cheapest < value.net };
  });

  /**
   * The same preset object after an edit, so it never counts as equal: everything read from it
   * (corrupted, base, chips, stat groups) has to be read again on each `revision`.
   */
  readonly active = computed(
    () => {
      this.revision();
      const presets = this.presets();
      return presets ? activePreset(presets) : null;
    },
    { equal: () => false },
  );

  // Header (design A+B): the item, its base and status switches, the poe.ninja answer.

  readonly base = computed(() => {
    const active = this.active();
    return active ? baseSwitch(active.filters) : null;
  });

  readonly corrupted = computed(() => {
    const active = this.active();
    return active ? corruptedState(active.filters) : null;
  });

  /** "in Physical DPS": the property that also sums up this mod (search card rows). */
  holderName(filter: StatFilter): string | null {
    const active = this.active();
    if (!active || !cardProfile(active.id)) return null;
    const holder = heldBy(filter, active.stats);
    if (!holder) return null;
    const name = statTemplate(holder).replace(/[:\s]*[+#%]*\s*$/, '');
    return tr('in {0}', name);
  }

  /** Exact found nothing, so Quick was searched instead (the search card, once per item). */
  readonly exactFellBack = signal(false);

  /**
   * The search card has no modes for the user to keep track of: it opens on its own choice (Quick, or
   * Exact for a unique) and says `Auto`; any change to what is searched makes it `Edited`, with a
   * reset back to the card's choice. `All mods` and `No mods` (Exact, Base) are one-off actions.
   * Who sells and in what currency are not part of it: they stay through a reset or an action.
   */
  readonly autoId = signal<string | null>(null);
  readonly edited = signal(false);
  readonly cardState = computed<'auto' | 'edited' | null>(() => {
    const presets = this.presets();
    if (!presets || !cardProfile(presets.active)) return null;
    return !this.edited() && presets.active === this.autoId() ? 'auto' : 'edited';
  });

  /** Starts the card afresh for the item on `id` (null: the card's own choice), keeping the listing choices. */
  applyCard(id: string | null): void {
    const presets = this.presets();
    const leagueId = settings().leagueId;
    if (!presets || !leagueId) return;
    const trade = activePreset(presets).filters.trade;
    const fresh = createItemPresets(this.checkedItem(), leagueId, this.previous);
    for (const preset of fresh.presets) preset.filters.trade = { ...trade };
    if (id && fresh.presets.some((preset) => preset.id === id)) fresh.active = id;
    this.presets.set(fresh);
    this.markChanged(false);
    this.edited.set(fresh.active !== this.autoId());
  }

  readonly searchedOnce = computed(() => !!(this.search.searchResult() || this.bulk.current()));

  setBase(exact: boolean): void {
    setExactBase(this.active()!.filters, exact);
    this.markChanged();
  }

  setCorruptedState(state: CorruptedState): void {
    setCorrupted(this.active()!.filters, state);
    this.markChanged();
  }

  // Stat filters (design A+B): groups, tiers, hidden ones, the mods behind totals.

  readonly statView = computed(() => {
    const active = this.active();
    return active ? groupStats(active.stats, unrevealedRow(this.checkedItem(), active.filters)) : { groups: [], hidden: [] };
  });

  /** The unrevealed desecrated mods are searched as one EE2 item filter ("veiled"). */
  toggleUnrevealed(row: UnrevealedRow): void {
    row.filter.disabled = !row.filter.disabled;
    this.markChanged();
  }

  /** "1 Empty or Crafted Modifier": which affix has to be free (APT `ItemHasEmptyModifier`). */
  emptyAffix(filter: StatFilter): number | null {
    return filter.tradeId[0] === 'item.has_empty_modifier' && filter.option ? filter.option.value : null;
  }

  setEmptyAffix(filter: StatFilter, value: number): void {
    filter.option!.value = value;
    filter.disabled = false;
    this.markChanged();
  }

  /** Divine value of a listing price, by the exchange's rates and prices, else poe.ninja's (null until there are rates). */
  readonly toDivine = computed(() => {
    const rates = marketRates();
    currencyRates.prices();
    return rates ? (amount: number, currency: string) => toDivine(amount, currency, rates, (name) => marketDivines({ ns: 'ITEM', name })) : null;
  });

  readonly summary = computed(() => summarizeListings(this.search.groupedResults(), this.toDivine()));

  /** What a long wait for prices is for (trade-request.ts). */
  readonly tradeWaitNote = tradeWaitNote;
  /** The tooltip of that note. */
  readonly limits = computed(() => {
    RATE_LIMIT_RULES_REVISION();
    const format = (usage?: { used: number; max: number }) => (usage ? `${usage.used}/${usage.max}` : '—');
    return this.activeTab() === 'bulk'
      ? tr('Exchange {0}', format(limiterUsage(RATE_LIMIT_RULES.EXCHANGE)))
      : tr('Search {0} · Fetch {1}', format(limiterUsage(RATE_LIMIT_RULES.SEARCH)), format(limiterUsage(RATE_LIMIT_RULES.FETCH)));
  });

  // Tabs

  /** Like APT: the bulk exchange when no stat filter is on and the item can be exchanged. */
  readonly activeTab = computed<'trade' | 'bulk'>(() => {
    const active = this.active();
    return active ? apiToSatisfySearch(this.checkedItem(), active.stats, active.filters) : 'trade';
  });

  /** A listing type the current tab's API takes (EE2 sets "online" for bulk). */
  fitListing(): void {
    const active = this.active();
    if (!active) return;
    fitListingType(active.filters.trade, this.tradeApi(), settings().priceCheck.listingType);
    this.revision.update((n) => n + 1);
  }

  readonly isSearching = computed(() => this.search.isSearching() || this.bulk.isSearching());

  // poe.ninja

  /** poe.ninja entry for the item (null: poe.ninja has no prices for this kind of item). */
  readonly ninja = computed(() =>
    itemQuote(currencyRates.prices(), currencyRates.states(), currencyRates.rates(), this.item(), settings().leagueId),
  );

  readonly ninjaLoading = computed(
    () => (currencyRates.rates() == null && !currencyRates.error()) || (this.ninja()?.pending ?? false),
  );
  readonly ninjaBaseOnly = computed(() => this.ninja()?.baseOnly ?? false);

  readonly related = computed(() => {
    const query = this.ninja()?.query;
    return query ? relatedItems(queryId(query), currencyRates.prices(), ownDivines) : null;
  });

  // Bulk

  /** Price of the item being priced (currency, fragment, rune, …) and the rates: the exchange's, else poe.ninja's. */
  protected readonly bulkPrices = computed<BulkPrices>(() => {
    const query = this.ninja()?.query;
    return { div: query ? marketDivines(query) : undefined, rates: marketRates() };
  });

  readonly bulkPriced = computed(() =>
    priceOffers(this.bulk.current()?.listed ?? [], this.bulk.selected(), this.bulkPrices()),
  );

  selectHave(have: BulkHave): void {
    void this.bulk.select(have);
  }

  /** Which API the search goes to: listing types differ between the trade site and bulk exchange. */
  readonly tradeApi = computed(() => (this.activeTab() === 'bulk' ? 'bulk' : 'trade'));
  readonly currencyOptions = DEFAULT_CURRENCY_OPTIONS;
  /**
   * The buyout currency differs from the one the settings start a search with ("Any currency" unless
   * changed there): the currency button is highlighted, as a narrowed filter.
   */
  readonly currencyWarning = computed(() => {
    const trade = this.active()?.filters.trade;
    return Boolean(trade && (trade.currency ?? null) !== (settings().priceCheck.defaultCurrency ?? null));
  });


  constructor() {
    effect(() => {
      const item = this.item();
      untracked(() => {
        this.edits.set(savedEdits(item, settings().priceCheck.savedRunes));
        this.start(this.checkedItem());
      });
    });
    effect(() => {
      const leagueId = settings().leagueId;
      untracked(() => this.leagueChanged(leagueId));
    });
    // poe.ninja: the overview types of the item and its related items, the first time one is checked.
    effect(() => requestNinjaPrices(idsToPrice(this.item())));
    // The editor's prices: socketables, catalysts, the Orb of Extraction.
    effect(() => {
      if (this.editorKind()) requestNinjaPrices(editorPriceIds(this.item(), this.edits()));
    });
    this.fitHeightToFilters();
    this.watchCardKeys();
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      clearTimeout(this.fallbackTimer);
    });
  }

  /** The side of the game the popup is on, for a theme laying things out beside its column. */
  readonly popupSide = popupSide;

  /**
   * The window width a full-height theme needs now (a theme may put related items beside its
   * column, over the transparent rest of a wider window). Ours: the column itself.
   */
  themeWindowWidth(width: number): number {
    return width;
  }

  /**
   * A click on the transparent part of a theme's wider window (on the view's host element itself,
   * not on its content) closes the popup, as a click into the game beside it would: the host's
   * click watch does not see clicks on our own window. A theme binds it to its host's mousedown.
   */
  backdropDown(event: MouseEvent): void {
    if (event.target === event.currentTarget) void host.hidePopup();
  }

  /**
   * The window is as tall as the game, the theme's column wide plus what the theme stands beside it
   * (every theme lays the price check out as one column since stage 21; the two-column look with a
   * window fitted to the filters is gone).
   */
  private fitHeightToFilters(): void {
    const size = themeById(settings().theme).priceCheckSize;
    effect(() => {
      this.item(); // a new item: the theme may want another width (related items or not)
      const width = this.themeWindowWidth(size?.width ?? PRICE_CHECK_WIDTH);
      this.fitAsked.set(width);
      void host.fitPopup('price-check', width, PRICE_CHECK_FULL_HEIGHT).then((side) => {
        this.popupSide.set(side);
        this.windowSize.set({ width: window.innerWidth, height: window.innerHeight });
        this.fitDone.set(width);
        revealPopup(); // drawn at its size and on its side: the content may show (reveal.ts)
      });
    });
  }

  /** Filters for the item; `fresh`: a newly copied item (another tab may suit it, a unique searches at once). */
  private start(item: ParsedItem, fresh = true): void {
    this.search.reset();
    this.bulk.reset();
    this.error.set(null);
    const leagueId = settings().leagueId;
    if (!leagueId) {
      this.presets.set(null);
      this.error.set('No league selected: choose one in the title bar.');
      return;
    }
    const presets = createItemPresets(item, leagueId, this.previous);
    this.exactFellBack.set(false);
    clearTimeout(this.fallbackTimer);
    this.searchRun++; // a reply for the item before is not acted on
    // Only the search a newly copied item starts by itself (a unique): not after an edit in the item editor.
    this.fallbackArmed = fresh && shouldSearchImmediately(item, presets);
    this.previous = { item, presets };
    this.presets.set(presets);
    this.autoId.set(presets.active);
    this.edited.set(false);
    this.fitListing();
    this.stale.set(true);
    if (fresh && shouldSearchImmediately(item, presets) && !this.holdsSearch()) this.runSearch();
  }

  /**
   * The league changed while the window shows an item: search there, not in the league the
   * filters were made for. Without a league so far (the list was still loading) the check starts now.
   */
  private leagueChanged(leagueId: string | undefined): void {
    const presets = this.presets();
    if (!leagueId) return;
    if (!presets) {
      if (this.error()) this.start(this.checkedItem());
      return;
    }
    if (!setPresetsLeague(presets, leagueId)) return;
    clearTimeout(this.fallbackTimer);
    const searched = this.searchedOnce() || this.isSearching();
    this.search.reset();
    this.bulk.reset();
    this.revision.update((n) => n + 1);
    this.stale.set(true);
    if (searched || (shouldSearchImmediately(this.checkedItem(), presets) && !this.holdsSearch())) this.runSearch();
  }

  /** The view may put off the search an item starts by itself, and start it later or not at all. */
  protected holdsSearch(): boolean {
    return false;
  }

  runSearch(): void {
    void this.launchSearch();
  }

  /** Starts the search of the active tab; resolves when it is done (undefined: nothing started). */
  private launchSearch(): Promise<void> | undefined {
    const active = this.active();
    if (!active || this.isSearching()) return undefined;
    this.fitListing(); // the tab can follow the filters, from bulk to trade and back
    this.stale.set(false);
    clearTimeout(this.fallbackTimer);
    const run = ++this.searchRun;
    if (this.activeTab() === 'bulk') return this.bulk.search(this.checkedItem(), active.filters);
    return this.search.search(active.filters, active.stats, this.checkedItem()).then(() => this.fallBackFromExact(active, run));
  }

  /** Each search's number: a reply that comes after another search started is not acted on. */
  private searchRun = 0;
  /** The fallback below is for the item's own automatic search as it opened, before any edit (`start`, `markChanged`). */
  private fallbackArmed = false;
  private fallbackTimer = 0;

  /**
   * The item's first search on the card's Exact (a unique) with no listing at all searches Quick
   * instead, once, and says so; not when Quick would send the same filters, and never after the user
   * changed anything (an empty Exact they asked for stays empty). The trade site's limits may not
   * allow a second search yet (EE2 does not queue one: "Retry after N seconds"), so Quick waits
   * that long once instead of showing the error.
   */
  private fallBackFromExact(searched: FilterPreset, run: number): void {
    const presets = this.presets();
    if (run !== this.searchRun || !this.fallbackArmed || !presets || activePreset(presets) !== searched) return;
    this.fallbackArmed = false;
    if (cardProfile(searched.id) !== 'exact') return;
    const result = this.search.searchResult();
    if (!result || result.total !== 0 || this.search.error()) return;
    const quick = presets.presets.find((preset) => preset.id === CARD_PRESET_IDS.quick);
    if (!quick || sameSearch(quick, searched)) return;
    this.selectPreset(quick.id);
    // The card's own step, not the user's: still "Auto", now on Quick.
    this.autoId.set(quick.id);
    this.edited.set(false);
    this.exactFellBack.set(true);
    const quickSearch = this.launchSearch();
    const retry = this.searchRun;
    void quickSearch?.then(() => this.waitOutLimit(retry));
  }

  /** The fallback's search was refused by the limit: search again once the wait is over, if nothing happened since. */
  private waitOutLimit(run: number): void {
    if (this.destroyed || run !== this.searchRun || !this.exactFellBack()) return;
    const wait = /Retry after (\d+) seconds/.exec(this.search.error() ?? '');
    if (!wait) return;
    // Cleared by any edit, tab or item change (`markChanged`, `selectPreset`, `start`), a league change and a new search.
    this.fallbackTimer = window.setTimeout(() => {
      if (run === this.searchRun && this.exactFellBack() && this.activeTab() !== 'bulk') this.runSearch();
    }, Number(wait[1]) * 1000 + 300);
  }

  private destroyed = false;
  selectPreset(id: string): void {
    this.exactFellBack.set(false);
    clearTimeout(this.fallbackTimer);
    this.presets.update((presets) => presets && { ...presets, active: id });
    this.markChanged();
  }

  presetLabel(id: string): string {
    if (CARD_PRESET_LABELS[id]) return tr(CARD_PRESET_LABELS[id]);
    return id === MODS_PRESET_ID ? tr(MODS_PRESET_LABEL) : t(id);
  }

  /** Stat and item filter edits wait for the Search button, like in APT. `edit`: a change to what is searched (the card's "Edited"). */
  markChanged(edit = true): void {
    if (edit) this.edited.set(true);
    this.fallbackArmed = false;
    this.exactFellBack.set(false); // the note was about the search before this edit
    clearTimeout(this.fallbackTimer);
    this.revision.update((n) => n + 1);
    this.stale.set(true);
  }

  // Item filters

  setNumeric(filter: FilterNumeric, which: 'value' | 'max', value: number | ''): void {
    if (which === 'value') {
      if (value === '') return;
      filter.value = value;
    } else {
      filter.max = value === '' ? undefined : value;
    }
    filter.disabled = false;
    this.markChanged();
  }

  // Trade options change the search right away (as in APT and EE2).

  setListingType(value: string): void {
    const trade = this.active()!.filters.trade;
    if (trade.listingType === value) return;
    trade.listingType = value as ItemFilters['trade']['listingType'];
    this.revision.update((n) => n + 1);
    this.runSearchSoon();
  }

  setCurrency(value: string | null): void {
    const trade = this.active()!.filters.trade;
    if ((trade.currency ?? null) === value) return;
    trade.currency = value ?? undefined;
    this.revision.update((n) => n + 1);
    this.runSearchSoon();
  }

  runSearchSoon(): void {
    this.stale.set(true);
    if (!this.isSearching()) this.runSearch();
  }

  // Stat filters

  toggleStat(filter: StatFilter): void {
    filter.disabled = !filter.disabled;
    this.markChanged();
  }

  /** A mod the trade site knows both as explicit and as fractured: 'on' while searched as fractured. */
  fracturedState(filter: StatFilter): 'on' | 'off' | null {
    if (filter.tag !== 'explicit' && filter.tag !== 'fractured') return null;
    if (this.item().rarity !== ItemRarity.Rare) return null; // only a rare can be fractured
    const ids = filter.sources[0]?.stat.stat.trade.ids;
    if (!ids?.explicit || !ids?.fractured) return null;
    return filter.tag === 'fractured' ? 'on' : 'off';
  }

  toggleFractured(filter: StatFilter): void {
    const type = filter.tag === 'fractured' ? 'explicit' : 'fractured';
    const ids = filter.sources[0].stat.stat.trade.ids;
    filter.tag = type as FilterTag;
    filter.tradeId = ids[type];
    this.markChanged();
  }

  setRoll(filter: StatFilter, which: 'min' | 'max', value: number | ''): void {
    if (!filter.roll) return;
    filter.roll[which] = value;
    filter.disabled = false;
    this.markChanged();
  }

  // Listings

  /** Priced in neither exalted, chaos nor divine orbs ("1 chance"): marked, as the site ranks it by its own rate. */
  foreignPrice(row: GroupedResult): boolean {
    return isForeignPrice(row.priceCurrency);
  }

  /** The mark's tooltip: which currency, and why the listing may only look cheap. */
  foreignPriceTitle(row: GroupedResult): string {
    const name = currencyName(row.priceCurrency) ?? row.priceCurrency;
    return tr('Priced in {0}, not in Exalted, Chaos or Divine Orbs: the trade site ranks it by its own rate, so it may only look cheap.', name);
  }

  openTradeSite(): void {
    const active = this.active();
    if (!active) return;
    const url =
      this.activeTab() === 'bulk'
        ? bulkSiteUrl(this.checkedItem(), active.filters, this.bulk.selected())
        : tradeSiteUrl(active.filters, active.stats, this.checkedItem(), this.stale() ? undefined : this.search.searchResult()?.id);
    // With the built-in browser on, the trade site opens there, logged in (APT `TradeLinks.vue`).
    if (settings().priceCheck.builtinBrowser) void host.browserOpen(url);
    else void openUrl(url);
  }

  /** Cloudflare blocked the request: the built-in browser takes over the requests and shows the check. */
  openBrowserForCheck(): void {
    updateSettings({ priceCheck: { ...settings().priceCheck, builtinBrowser: true } });
    void host.browserOpen();
  }
}
