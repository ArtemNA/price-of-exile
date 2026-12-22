import { computed, DestroyRef, Directive, effect, inject, type Signal, signal, untracked } from '@angular/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { t, tr } from '@game/core/i18n';
import { type CardLine, cardSections, type StatFilter } from '@game/price-check/card-view';
import { type CorruptedState, RARITY_CHOICES, type RarityChoice, rarityChoice, setRarityChoice } from '@game/price-check/filter-view';
import { PriceCheckPanel } from '@game/price-check/price-check-panel';
import type { BulkHave, MarketRatio } from '@game/price-check/bulk-search';
import type { GroupedResult } from '@game/price-check/trade-search';
import type { ExchangeSide } from '../core/exchange';
import { openingSide } from './market-view';
import type { TextPart } from './text-parts';
import { trendView } from './trend';

/** A price as shown: "4.5", "1 / 12", a range "3 ~ 5"; `div` prices are golden. */
export interface QuickPrice {
  min: string;
  max: string | null;
  div: boolean;
  /** The currency as it is written after the amount: "chaos", "div", "exalted". */
  currency: string;
}

type NumericFilter = { value: number; max?: number; disabled: boolean };

/**
 * An item line of the card: a number with its own min (and max) field, or a switch; a switch without `toggle`
 * only says what is searched.
 */
export type ItemLine =
  | { kind: 'numeric'; key: string; name: string; filter: NumericFilter }
  | { kind: 'logical'; key: string; text: string; active: boolean; toggle?: () => void; img?: string };

/** A line with lines of its own under it: a skill of a mercenary, the keystones of a Timeless Jewel. */
export interface LineGroup {
  meta: StatFilter;
  stats: StatFilter[];
  expanded?: boolean;
}

/** An entry of the "who sells" popover: an on / off switch, or one of a set. */
export interface ListingOption {
  kind: 'flag' | 'radio';
  text: string;
  on: boolean;
  pick: () => void;
  /** Keeps its place but is not shown: it has no say now. */
  invisible?: boolean;
  /** A little apart from the one above. */
  apart?: boolean;
}

export interface CurrencyOption {
  value: string | null;
  text: string;
}

export interface RelatedEntry {
  name: string;
  icon: string;
  highlight?: boolean;
  price: QuickPrice | null;
}

/** A column of the listings between the price and the time: which row says what. */
export interface ListingColumn<Row> {
  label: string;
  value: (row: Row) => string | number | null | undefined;
  /** Classes of its cells. */
  cls: string;
  /** A cell that stands out. */
  marked?: (row: Row) => boolean;
  test?: string;
}

/** An offer of the exchange, or poe.ninja's price slotted in where it belongs. */
export type BulkTableLine =
  | { kind: 'ratio'; ratio: MarketRatio }
  | { kind: 'offer'; row: { exchangeAmount: number; itemAmount: number; stock: number; isBait?: boolean; accountStatus: string; relativeDate: string; isMine: boolean } };

/** The trade site's limiters of one kind of request. */
type Limiters = Iterable<{ max: number; window: number; stack: unknown[]; queue: () => number; revision: () => unknown }>;

/** "Listed: any time" and the like, the same on both trade sites. */
const LISTED: ReadonlyArray<{ value: string | undefined; key: string }> = [
  { value: undefined, key: 'online_filter.listed_any_time' },
  { value: '1day', key: 'online_filter.listed_1day' },
  { value: '3days', key: 'online_filter.listed_3days' },
  { value: '1week', key: 'online_filter.listed_1week' },
  { value: '2weeks', key: 'online_filter.listed_2weeks' },
  { value: '1month', key: 'online_filter.listed_1month' },
  { value: '2months', key: 'online_filter.listed_2months' },
];
/** Listings narrowed to these are few: the button is orange. */
const LISTED_NARROW: readonly string[] = ['1day', '3days', '1week'];
/** A name longer than this gets smaller to stay on the one line of the name plate. */
const NAME_FULL_SIZE_CHARS = 22;

/**
 * What the price check of either game shows, over the game's own logic (`PriceCheckPanel`): the card, the
 * price block, the filters of who sells, the trade limits. A game's view extends it, says what is its own
 * (the abstract members) and stands the shared parts of this folder together in its template.
 */
@Directive()
export abstract class PriceCheckView extends PriceCheckPanel {
  // What each game says for itself

  /** The item lines above the mods: links, item level, quality, mirrored... */
  abstract readonly itemLines: Signal<ItemLine[]>;
  /** The card's lines: shown ones and the folded rest. */
  abstract readonly lines: Signal<{ shown: CardLine[]; more: CardLine[] }>;
  abstract readonly unknownMods: Signal<ReadonlyArray<{ text: string }>>;
  /** The affix group stays even without a line: something else stands there (`withExplicit`). */
  readonly keepsExplicit: Signal<boolean> = computed(() => this.unknownMods().length > 0);
  readonly groups: Signal<LineGroup[]> = signal([]);
  /** What a card with no mod lines says. */
  emptyNote(): string | null {
    return null;
  }
  /** The line under a name that is itself the base (a white item) offers "Any <category>". */
  readonly offersAnyBase: boolean = false;

  /** The card's own choice of filters, the user's, or null for an item without the card's searches. */
  abstract readonly searchState: Signal<'auto' | 'edited' | null>;
  /** Nothing was found with every mod, so the card's choice was searched. */
  abstract readonly searchFellBack: Signal<boolean>;
  /** The ids of "All mods" and "No mods", when the item has them. */
  abstract readonly cardActions: Signal<{ all: string | null; none: string | null }>;
  /** Upstream's presets, for the items without the card's own searches. */
  abstract readonly presetTabs: Signal<Array<{ id: string; label: string }>>;

  abstract rarityText(choice: RarityChoice): string;
  abstract corruptedLabel(state: CorruptedState): string;
  abstract lineParts(filter: StatFilter): TextPart[];
  abstract lineTitle(filter: StatFilter): string;
  /** The tooltip of a line's tier: what the game's template draws there; null: none. */
  abstract modDetail(filter: StatFilter): unknown;
  /** "Q20" next to the defences and DPS: they are searched at 20 % quality. */
  abstract q20(filter: StatFilter): { text: string; title: string } | null;
  abstract anointment(filter: StatFilter): { oils: Array<{ icon: string; name: string }>; price: QuickPrice | null } | null;
  /** The choices of a line in place of min / max: Any / Prefix / Suffix of an empty affix and the like. */
  abstract lineOptions(filter: StatFilter): Array<{ value: number; text: string; on: boolean }> | null;
  abstract pickLineOption(filter: StatFilter, value: number): void;
  /** The full name behind the short note on a line's right. */
  holderTitle(_filter: StatFilter): string {
    return '';
  }
  lineOf(_filter: StatFilter): CardLine {
    throw new Error('This game has no groups of lines');
  }
  expandGroup(_group: LineGroup): void {}

  abstract readonly ninjaQuick: Signal<QuickPrice | null>;
  /** The same price in another currency, for the wide block: "55 chaos". */
  abstract readonly ninjaAlso: Signal<string | null>;
  /** poe.ninja has no price for an item that should have one: "?". */
  abstract readonly ninjaUnknown: Signal<boolean>;
  abstract readonly relatedColumns: Signal<RelatedEntry[][]>;
  abstract readonly stackValue: Signal<{ have: { amount: number; price: string }; stack: { amount: number; price: string } | null } | null>;

  abstract readonly onlineLabel: Signal<string>;
  readonly onlineTitle: Signal<string> = computed(() => this.onlineLabel());
  /** The "who sells" popover, in columns. */
  abstract readonly listingChoices: Signal<ListingOption[][]>;
  abstract readonly currencyChoices: Signal<CurrencyOption[]>;
  abstract readonly currencyTitle: Signal<string>;
  abstract readonly currencyIcons: Signal<string[] | null>;
  /** The icon beside "≈" for any currency. */
  abstract readonly anyCurrencyTag: string;
  /** How this game's filters say "listed any time". */
  abstract readonly anyTime: null | undefined;

  abstract limiters(): { search: Limiters; exchange: Limiters; fetch: Limiters };
  abstract readonly showResults: Signal<boolean>;

  // The listings: the listed item's card beside a row, the exchange's table

  abstract hasCard(row: GroupedResult): boolean;
  sellerStatus(row: GroupedResult): string {
    return row.accountStatus;
  }
  /** The currencies to pay with that are shown. */
  abstract shownHaves(): readonly BulkHave[];
  abstract bulkTable(): BulkTableLine[];

  // The game's own exchange (market.ts): its block stands for whatever item was traded there, of any kind

  protected abstract readonly exchangeTrades: {
    prices: () => unknown;
    state: () => 'none' | 'loading' | 'late' | 'loaded' | 'error';
    idsOf: (name: string) => Promise<string[]>;
    trades: (ids: string[]) => Promise<ExchangeSide[]>;
    request: () => Promise<void>;
  };
  /** The trade site's own exchange does not know the item, only the game's does. */
  readonly offSite: Signal<boolean> = signal(false);
  private readonly marketFound = signal<{ item: unknown; sides: ExchangeSide[] } | null>(null);
  /** What the item was swapped for over the last day; null: nothing, or not known (yet). */
  readonly market = computed(() => {
    const found = this.marketFound();
    return found?.item === this.item() && found.sides.length ? found.sides : null;
  });
  /** The currency the user picked in the block. */
  readonly marketChoice = signal<ExchangeSide['paid'] | null>(null);
  readonly marketSide = computed(() => {
    const price = this.ninjaQuick();
    return this.marketChoice() ?? openingSide(this.market() ?? [], price?.div ? 'divine' : price?.currency);
  });
  /** No lines to search by and real trades to show: the item needs no card. */
  protected readonly marketOnly = computed(() => !!this.market() && !this.active()?.stats.length);

  /** The item whose own first search waits for the answer below: with real trades to show it is not needed. */
  private held: unknown = null;

  protected override holdsSearch(): boolean {
    this.held = this.item();
    return true;
  }

  private async followMarket(item: ReturnType<typeof this.item>): Promise<void> {
    const exchange = this.exchangeTrades;
    let sides: ExchangeSide[] = [];
    try {
      const ids = await exchange.idsOf(item.info.refName);
      if (item !== this.item()) return;
      if (ids.length) {
        void exchange.request();
        if (exchange.prices()) sides = await exchange.trades(ids);
        else if (exchange.state() === 'loading') return; // asked again when the state changes
      }
    } catch (e) {
      console.warn(`Currency Exchange trades: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (item !== this.item()) return;
    this.marketFound.set({ item, sides });
    if (this.held !== item) return;
    this.held = null;
    if (!this.marketOnly()) this.runSearch();
  }

  // The rest is the same for both

  readonly showRateLimits = signal(false);
  readonly onlineOpen = signal(false);
  /** The price currency's popover: a button of its own next to the online one (upstream keeps it in there). */
  readonly currencyOpen = signal(false);
  /** "Show N more": the folded totals and hidden filters. */
  readonly showMore = signal(false);

  constructor() {
    super();
    effect(() => {
      this.item();
      untracked(() => this.newItem());
    });
    effect(() => {
      const item = this.item();
      this.exchangeTrades.prices();
      this.exchangeTrades.state();
      untracked(() => void this.followMarket(item));
    });
    inject(DestroyRef).onDestroy(() => (this.held = null));
  }

  /** Another item: nothing stays open from the one before. */
  protected newItem(): void {
    this.showMore.set(false);
    this.marketChoice.set(null);
    this.onlineOpen.set(false);
    this.currencyOpen.set(false);
  }

  /** A click anywhere but the online or currency popover closes them, as tippy does. */
  protected closePopovers(event: MouseEvent): void {
    if ((event.target as HTMLElement).closest?.('.pc-filter-popover')) return;
    this.onlineOpen.set(false);
    this.currencyOpen.set(false);
  }

  // Name plate, rarity and corrupted

  /** The header's rarity colour (and, in the game look, its tooltip art). */
  readonly rarityKey = computed(() => (this.item().rarity ?? 'Normal').toLowerCase());

  readonly nameSize = computed(() => {
    const length = this.view().name.length;
    return length <= NAME_FULL_SIZE_CHARS ? null : `${Math.max(0.72, (1.3 * NAME_FULL_SIZE_CHARS) / length).toFixed(2)}rem`;
  });

  readonly rarityChoices = RARITY_CHOICES;
  readonly rarity = computed(() => {
    const active = this.active();
    return active ? rarityChoice(active.filters) : null;
  });

  setRarity(choice: RarityChoice): void {
    setRarityChoice(this.active()!.filters, choice);
    this.markChanged();
  }

  /** The line goes between this item's own rarity (a unique: not unique) and any. */
  toggleRarity(choice: RarityChoice): void {
    const own = RARITY_CHOICES.find((option) => option.value === this.rarityKey())?.value ?? 'nonunique';
    this.setRarity(choice === 'any' ? own : 'any');
  }

  /** A click goes not corrupted → corrupted → either → not corrupted. */
  cycleCorrupted(): void {
    const state = this.corrupted();
    if (state) this.setCorruptedState(state === 'not' ? 'only' : state === 'only' ? 'any' : 'not');
  }

  // Lines

  clickItemLine(line: ItemLine): void {
    if (line.kind !== 'logical' || !line.toggle) return;
    line.toggle();
    this.markChanged();
  }

  toggleNumeric(filter: NumericFilter): void {
    filter.disabled = !filter.disabled;
    this.markChanged();
  }

  /** The stock field of the exchange grows with its number, like APT's (`1.2 + digits` ch). */
  chipInputWidth(value: number | '' | undefined): string {
    return `${1.2 + Math.max(String(value ?? '').length, 2)}ch`;
  }

  /** The card's groups: properties, implicits, affixes, sums. */
  readonly sections = computed(() => {
    const { shown, more } = this.lines();
    const stats: ReadonlyArray<unknown> = this.active()?.stats ?? [];
    // Unfolded lines go back into their own group, in the item's order.
    const all = this.showMore() ? [...shown, ...more].sort((a, b) => stats.indexOf(a.filter) - stats.indexOf(b.filter)) : shown;
    return cardSections(all, this.keepsExplicit());
  });

  /** Something stands above the groups, so they start with a separator. */
  readonly hasTopLines = computed(() => !!this.rarity() || this.itemLines().length > 0);

  /** A line that is off and has no value to search (a fixed roll) shows no empty min / max. */
  rollShown(filter: StatFilter): boolean {
    const has = (value: number | '' | undefined) => value !== '' && value != null;
    return !filter.disabled || has(filter.roll?.min) || has(filter.roll?.max);
  }

  fracturedHint(filter: StatFilter): string {
    return tr(this.fracturedState(filter) === 'on' ? 'Searched as a fractured mod: click to search it as a regular one' : 'Click to search it as a fractured mod');
  }

  // Price

  readonly trendView = computed(() => trendView(this.ninja()?.trend));

  openNinja(): void {
    const url = this.ninja()?.url;
    if (url) void openUrl(url);
  }

  // Who sells, and for what

  readonly onlineWarning = computed(() => LISTED_NARROW.includes(this.active()?.filters.trade.listed ?? ''));

  toggleOnline(): void {
    this.currencyOpen.set(false);
    this.onlineOpen.update((open) => !open);
  }

  toggleCurrency(): void {
    this.onlineOpen.set(false);
    this.currencyOpen.update((open) => !open);
  }

  /** "Listed any time", "in the last day"... as choices of the popover. */
  protected listedChoices(): ListingOption[] {
    const trade = this.active()?.filters.trade;
    return LISTED.map(({ value, key }) => ({
      kind: 'radio',
      text: t(key),
      on: (trade?.listed ?? undefined) === value,
      pick: () => {
        if ((trade!.listed ?? undefined) === value) return;
        (trade as { listed: string | null | undefined }).listed = value ?? this.anyTime;
        this.markChanged(false);
        this.runSearchSoon();
      },
    }));
  }

  /** Something was searched for this item. */
  readonly searched = computed(() => !!this.search.searchResult() || !!this.search.error());

  // Trade limits

  readonly rateLimits = computed(() => {
    const { search, exchange, fetch } = this.limiters();
    const policies = [
      { policy: 'trade-search-request-limit', rules: search },
      { policy: 'trade-exchange-request-limit', rules: exchange },
      { policy: 'trade-fetch-request-limit', rules: fetch },
    ];
    return policies.map(({ policy, rules }) => {
      const list = Array.from(rules);
      list.forEach((rule) => rule.revision());
      return {
        policy,
        hasQueue: list.some((rule) => rule.queue()),
        rules: list.map((rule) => ({ max: rule.max, window: rule.window, active: rule.stack.length, queue: rule.queue() })),
      };
    });
  });

  readonly isLimited = computed(() => this.rateLimits().some((limit) => limit.hasQueue));
}
