import { listingCardHover } from './listing-card-hover';
import { computed, DestroyRef, Directive, effect, inject, input, signal, untracked } from '@angular/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import type { ParsedItem } from '@/parser';
import type { FilterGroup, FilterNumeric, FilterOrGroup, FilterTag, StatFilter } from '../../lib/apt/web/price-check/filters/interfaces';
import { apiToSatisfySearch } from '../../lib/apt/web/price-check/trade/common';
import { CLOUDFLARE_CHECK_ERROR } from '../constants';
import { currencyRates } from '../core/currency-rates';
import { itemQuote, queryId, relatedItems, ultimatumItems } from '../core/ninja-prices';
import { t } from '../core/i18n';
import { settings, updateSettings } from '../core/settings';
import { host } from '../host';
import type { ItemView } from '../popup-window/item-view';
import { isPopupHidden } from '../popup-window/reveal';
import { BulkHave, BulkRow, BulkSearch, bulkSiteUrl, MarketRatio, marketRatio, priceOffers } from './bulk-search';
import { baseSwitch, corruptedState, type CorruptedState, mercLinks, pickRollOption, setCorrupted, setExactBase } from './filter-view';
import { CardSearches, retryAfter } from './card-searches';
import { activePreset, createItemPresets, Presets, shouldSearchImmediately } from './price-check';
import { GroupedResult, TradeSearch, tradeSiteUrl } from './trade-search';

type BulkLine = { kind: 'offer'; row: BulkRow } | { kind: 'ratio'; ratio: MarketRatio };

/**
 * The price check logic: filters, trade and bulk searches, prices. The view extends it with its template
 * (addons/apt-theme `AptPriceCheck`). APT filter objects are mutable by design: edits change them in place
 * and bump `revision`.
 */
@Directive({
  host: { class: 'flex min-h-0 flex-1 flex-col' },
})
export abstract class PriceCheckPanel {
  readonly item = input.required<ParsedItem>();
  readonly view = input.required<ItemView>();

  readonly cloudflareError = CLOUDFLARE_CHECK_ERROR;
  /** Pointer over a listing row → the listed item's card beside the popup. */
  private readonly cardHover = listingCardHover;
  readonly searches = new CardSearches();
  readonly presets = this.searches.presets;
  readonly error = signal<string | null>(null);
  /** Filters changed since the last search: the user starts the next one. */
  readonly stale = signal(true);
  readonly search = new TradeSearch();
  readonly bulk = new BulkSearch();
  /** Bait offers (far below poe.ninja) are hidden unless the user asks to see them. */
  readonly hideBait = signal(true);
  private readonly revision = signal(0);
  private previousItem?: ParsedItem;

  /**
   * The same preset object after an edit, so it never counts as equal: everything read from it
   * (corrupted, base, item lines, stat filters) has to be read again on each `revision`.
   */
  readonly active = computed(
    () => {
      this.revision();
      const presets = this.presets();
      return presets ? activePreset(presets) : null;
    },
    { equal: () => false },
  );

  readonly base = computed(() => {
    const active = this.active();
    return active ? baseSwitch(active.filters) : null;
  });

  readonly corrupted = computed(() => {
    const active = this.active();
    return active ? corruptedState(active.filters) : null;
  });

  setBase(exact: boolean): void {
    setExactBase(this.active()!.filters, exact);
    this.markChanged();
  }

  setCorruptedState(state: CorruptedState): void {
    setCorrupted(this.active()!.filters, state);
    this.markChanged();
  }

  mercLinks(group: FilterGroup) {
    return mercLinks(group);
  }

  /** Any / Prefix / Suffix of an empty affix, Required / N-1 of a mercenary support. */
  pickOption(filter: StatFilter, value: number): void {
    pickRollOption(filter, value);
    this.markChanged();
  }

  hiddenReason(filter: FilterOrGroup): string {
    const reason = filter.group ? filter.meta.hidden : filter.hidden;
    return reason ? t(reason) : '';
  }

  /** Like APT: the bulk exchange when no stat filter is on and the item can be exchanged. */
  readonly activeTab = computed<'trade' | 'bulk'>(() => {
    const active = this.active();
    return active ? apiToSatisfySearch(this.item(), active.stats, active.filters) : 'trade';
  });

  readonly isSearching = computed(() => this.search.isSearching() || this.bulk.isSearching());

  // poe.ninja

  /** poe.ninja entry for the item (null: it has no poe.ninja id). */
  readonly ninja = computed(() =>
    // poe.ninja's price at poe.ninja's rate: this block is poe.ninja's alone (the rest takes the exchange's).
    itemQuote(currencyRates.prices(), this.item(), settings().leagueId, currencyRates.ninjaDivine()),
  );

  readonly ninjaBaseOnly = computed(() => this.ninja()?.baseOnly ?? false);
  readonly ninjaValue = computed(() => this.ninja()?.value ?? null);

  readonly related = computed(() => {
    // Inscribed Ultimatum: what it takes and what it gives, at poe.ninja prices (owner, 25.11.2026).
    const trial = this.item().ultimatum;
    if (trial) return ultimatumItems(trial, currencyRates.prices(), currencyRates.rates());
    const query = this.ninja()?.query;
    // Prices: the exchange's where it traded enough (`currencyRates.rates`), else poe.ninja's.
    return query ? relatedItems(queryId(query), currencyRates.prices(), currencyRates.rates()) : null;
  });

  // Bulk

  /** poe.ninja chaos price of the item being priced (currency, fragment, essence, …). */
  readonly ninjaChaos = computed(() => currencyRates.rates().get(this.item().info.refName));

  private readonly bulkPriced = computed(() =>
    priceOffers(this.bulk.current()?.listed ?? [], this.bulk.selected(), this.ninjaChaos(), currencyRates.divine()),
  );

  /** Offers with poe.ninja's price slotted in where it belongs (APT "Market Ratio" row). */
  readonly bulkLines = computed<BulkLine[]>(() => {
    const rows = this.bulkPriced().filter((row) => !(this.hideBait() && row.isBait));
    const lines: BulkLine[] = rows.map((row) => ({ kind: 'offer', row }));
    const ninja = this.ninjaChaos();
    const ratio = ninja != null ? marketRatio(this.bulk.selected(), ninja, currencyRates.divine()) : undefined;
    if (ratio) {
      const perItem = ratio.exchangeAmount / ratio.itemAmount;
      const at = rows.findIndex((row) => row.exchangeAmount / row.itemAmount >= perItem);
      lines.splice(at === -1 ? lines.length : at, 0, { kind: 'ratio', ratio });
    }
    return lines;
  });

  selectHave(have: BulkHave): void {
    void this.bulk.select(have);
  }

  toggleHideBait(): void {
    this.hideBait.update((hide) => !hide);
  }

  constructor() {
    effect(() => {
      const item = this.item();
      untracked(() => this.start(item));
    });
    inject(DestroyRef).onDestroy(() => this.searchRun++); // another kind of check: no search follows
  }

  private start(item: ParsedItem): void {
    this.search.reset();
    this.bulk.reset();
    this.error.set(null);
    this.searchRun++;
    const leagueId = settings().leagueId;
    if (!leagueId) {
      this.searches.start(null, false);
      this.error.set('No league selected: choose one in the title bar.');
      return;
    }
    const presets = createItemPresets(item, leagueId, this.previous());
    this.previousItem = item;
    this.waited = false;
    const searchesItself = shouldSearchImmediately(item, presets);
    this.searches.start(presets, searchesItself);
    this.stale.set(true);
    if (searchesItself && !this.holdsSearch()) this.runSearch();
  }

  /** The item before and its searches as the user left them: the same item again keeps the currency. */
  private previous(): { item: ParsedItem; presets: Presets } | undefined {
    const presets = this.presets();
    return this.previousItem && presets ? { item: this.previousItem, presets } : undefined;
  }

  /** The view may put off the search an item starts by itself, and start it later or not at all. */
  protected holdsSearch(): boolean {
    return false;
  }

  runSearch(): void {
    const active = this.active();
    if (!active || this.isSearching()) return;
    this.stale.set(false);
    const run = ++this.searchRun;
    if (this.activeTab() === 'bulk') {
      void this.bulk.search(this.item(), active.filters);
      return;
    }
    void this.search.search(active.filters, active.stats).then(() => {
      if (run === this.searchRun) this.afterSearch();
    });
  }

  /** Each search's number: a reply that comes after another search, an edit or a new item is not acted on. */
  private searchRun = 0;
  /** The second search already waited for the limits once. */
  private waited = false;

  /** A unique none of which has every mod at its value: the card's pick is searched once instead. */
  private afterSearch(): void {
    if (isPopupHidden()) return; // nobody is looking: no second request
    const result = this.search.searchResult();
    if (result && !this.search.error()) {
      if (this.searches.fallBack(result.total)) this.runSearch();
      return;
    }
    // The limits had no room for that second search: it waits for its turn once instead of showing the error.
    const wait = this.searches.fellBack() && !this.waited ? retryAfter(this.search.error()) : null;
    if (wait == null) return;
    this.waited = true;
    const run = this.searchRun;
    setTimeout(() => {
      if (run === this.searchRun && !isPopupHidden()) this.runSearch();
    }, wait);
  }

  /** "Auto" (null), "All mods" or "No mods": the card starts afresh, the item's listing choices stay. */
  applyCard(id: string | null): void {
    const leagueId = settings().leagueId;
    if (!leagueId || !this.presets()) return;
    this.searches.apply(createItemPresets(this.item(), leagueId), id);
    this.markChanged(false);
  }

  selectPreset(id: string): void {
    this.searches.select(id);
    this.markChanged();
  }

  /** Stat and item filter edits wait for the Search button, like in APT. `edit`: what is searched changed, not who sells it. */
  markChanged(edit = true): void {
    this.searches.changed(edit);
    this.searchRun++;
    this.revision.update((n) => n + 1);
    this.stale.set(true);
  }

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

  // Online filters change the search right away (as in APT).

  toggleOffline(): void {
    const trade = this.active()!.filters.trade;
    trade.offline = !trade.offline;
    this.markChanged(false);
    this.runSearchSoon();
  }

  toggleMerchantOnly(): void {
    const trade = this.active()!.filters.trade;
    trade.merchantOnly = !trade.merchantOnly;
    this.markChanged(false);
    this.runSearchSoon();
  }

  readonly currencyWarning = computed(() => {
    const currency = this.active()?.filters.trade.currency;
    return currency != null && currency !== 'chaos_divine';
  });

  setCurrency(value: string | null): void {
    this.active()!.filters.trade.currency = value;
    this.markChanged(false);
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

  toggleGroup(group: FilterGroup): void {
    group.expanded = !group.expanded;
    this.revision.update((n) => n + 1);
  }

  /** A mod the trade site knows both as explicit and as fractured: 'on' while searched as fractured. */
  fracturedState(filter: StatFilter): 'on' | 'off' | null {
    if (filter.tag !== 'explicit' && filter.tag !== 'fractured') return null;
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

  readonly listingEye = computed(() => this.cardHover.eyes);
  rowEnter(row: GroupedResult, event: MouseEvent): void {
    this.cardHover.pointer(event, row);
  }
  rowMove(row: GroupedResult, event: MouseEvent): void {
    this.cardHover.pointer(event, row);
  }
  rowLeave(): void {
    this.cardHover.leave();
  }
  eyeEnter(row: GroupedResult, event: MouseEvent): void {
    this.cardHover.eye(event, row);
  }
  eyeLeave(): void {
    this.cardHover.eyeLeave();
  }

  /** Inscribed Ultimatum: the sacrifice count the checked item asks for (the trade site cannot filter it). */
  readonly sacrificeCount = computed(() => this.item().ultimatum?.sacrificeCount);

  /** Shown above the listings of an ultimatum with a count (currency, cards), like the exchange note. */
  readonly sacrificeCountNote = "The trade site can't filter by sacrifice count, so listings may ask for a different amount. Check the Sacrifice column.";

  /** A listed ultimatum with the same sacrifice count as the checked one. */
  sameSacrifice(row: GroupedResult): boolean {
    return this.sacrificeCount() != null && row.sacrificeCount === this.sacrificeCount();
  }

  openTradeSite(): void {
    const active = this.active();
    if (!active) return;
    const url =
      this.activeTab() === 'bulk'
        ? bulkSiteUrl(this.item(), active.filters, this.bulk.selected())
        : tradeSiteUrl(active.filters, active.stats, this.stale() ? undefined : this.search.searchResult()?.id);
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
