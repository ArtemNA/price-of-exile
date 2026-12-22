import { Component, computed } from '@angular/core';
import { ItemCategory } from '@/parser';
import { applyIncr } from '@/parser/advanced-mod-desc';
import { ITEM_BY_REF } from '@/assets/data';
import { SearchCard } from '@shared/price-check/card';
import { PcColumn } from '@shared/price-check/column';
import { ExchangeHead, NinjaPrice, RateLimits, RelatedItems, SearchRow, StackValue } from '@shared/price-check/parts';
import { PcIcon } from '@shared/price-check/icon';
import { type CurrencyOption, type ListingColumn, type ListingOption, PriceCheckView, type QuickPrice } from '@shared/price-check/price-check-view';
import { ListingFilters } from '@shared/price-check/listing-filters';
import { ExchangeTrades, SiteListings } from '@shared/price-check/market';
import { ExchangeOffers, Listings } from '@shared/price-check/results';
import { modTextParts, numberParts, type TextPart } from '@shared/price-check/text-parts';
import { FilterTag, type FilterGroup, type StatFilter } from '../../src/lib/apt/web/price-check/filters/interfaces';
import { roundRoll } from '../../src/lib/apt/web/price-check/filters/util';
import { RATE_LIMIT_RULES, RATE_LIMIT_RULES_REVISION } from '../../src/lib/apt/web/price-check/trade/common';
import { currencyRates, exchangeTrades } from '../../src/app/core/currency-rates';
import { autoCurrency, displayRounding } from '../../src/app/core/ninja-prices';
import { t, tr, TranslatePipe, TrErrorPipe, TrPipe } from '../../src/app/core/i18n';
import { cardLines, type CardLine, tierCode } from '../../src/app/price-check/card-view';
import { fitColumn } from '../../src/app/price-check/column-place';
import { type CorruptedState, filterText, isTwiceCorrupted, mercTier, ownLine, RARITY_CHOICES, type RarityChoice, rollOptions } from '../../src/app/price-check/filter-view';
import { itemLines } from '../../src/app/price-check/item-filter-chips';
import type { GroupedResult } from '../../src/app/price-check/trade-search';
import { host } from '../../src/app/host';

/**
 * Path of Exile's price check: the shared card in its column, with what only this game has: influences, the
 * skills of a mercenary, the sacrifice of an Inscribed Ultimatum, dust. The layout grew out of Awakened PoE
 * Trade's (hence the folder's name).
 */
@Component({
  selector: 'pc-price-check',
  imports: [TranslatePipe, TrErrorPipe, TrPipe, PcIcon, PcColumn, SearchCard, ExchangeHead, NinjaPrice, RelatedItems, SearchRow, Listings, ExchangeOffers, ExchangeTrades, SiteListings, ListingFilters, StackValue, RateLimits],
  templateUrl: './apt-price-check.html',
  host: {
    class: 'pc-price-check relative flex min-h-0 flex-1 flex-row',
    '(mousedown)': 'backdropDown($event)',
    '(document:mousedown)': 'closePopovers($event)',
  },
})
export class AptPriceCheck extends PriceCheckView {
  constructor() {
    super();
    fitColumn();
  }

  /** A click on the transparent part beside the column is a click into the game: it closes. */
  protected backdropDown(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (target === event.currentTarget || target.hasAttribute('data-pc-backdrop')) void host.hidePopup();
  }

  // The card

  readonly itemLines = computed(() => {
    const filters = this.active()?.filters;
    return filters ? itemLines(filters) : [];
  });

  readonly searchState = this.searches.state;
  readonly searchFellBack = this.searches.fellBack;
  readonly cardActions = computed(() => {
    const all = this.hasSearch('card.exact') ? 'card.exact' : null;
    return { all, none: all && this.hasSearch('card.base') ? 'card.base' : null };
  });
  readonly presetTabs = computed(() => (this.presets()?.presets ?? []).map(({ id }) => ({ id, label: t(id) })));

  private hasSearch(id: string): boolean {
    return this.presets()?.presets.some((preset) => preset.id === id) ?? false;
  }

  override readonly offersAnyBase = true;

  rarityText(choice: RarityChoice): string {
    return tr(RARITY_CHOICES.find((option) => option.value === choice)!.label);
  }

  corruptedLabel(state: CorruptedState): string {
    if (state === 'any') return tr('Corrupted or not');
    if (state === 'not') return t('item.not_corrupted');
    return t(isTwiceCorrupted(this.active()!.filters) ? 'item.twice_corrupted' : 'item.corrupted');
  }

  override expandGroup(group: FilterGroup): void {
    this.toggleGroup(group);
  }

  readonly lines = computed(() => cardLines(this.active()?.stats ?? [], this.searches.state() != null));
  override readonly groups = computed(() => (this.active()?.stats ?? []).filter((entry): entry is FilterGroup => !!entry.group));

  override lineOf(filter: StatFilter): CardLine {
    const { tier, kind } = tierCode(filter);
    return { filter, section: 'explicit', tier, tierKind: kind, note: null };
  }

  /** Unknown mods are listed after the affixes (APT `UnknownModifier.vue`), except on maps and sentinels. */
  readonly unknownMods = computed(() => {
    const item = this.item();
    return item.category === ItemCategory.Sentinel || item.category === ItemCategory.Map ? [] : item.unknownModifiers;
  });

  lineParts(filter: StatFilter): TextPart[] {
    const own = ownLine(filter, this.item().rawText);
    return own ? numberParts(own) : modTextParts(filterText(filter).trim(), filter.roll?.value);
  }

  /** What a line says on hover: its full text, the range the roll comes from, APT's reminder and why it is not searched. */
  lineTitle(filter: StatFilter): string {
    const bounds = filter.roll?.bounds;
    return [
      this.lineParts(filter).map((part) => part.text).join(''),
      bounds && `${filter.roll!.value} [${bounds.min}–${bounds.max}]`,
      filter.reminderText,
      this.hiddenReason(filter),
      // Without a tier there is no tooltip of its own for the mods behind the line (a property, a merged unique mod).
      ...(tierCode(filter).tier ? [] : this.modDetail(filter).flatMap((mod) => [mod.title, ...mod.lines])),
    ]
      .filter(Boolean)
      .join('\n');
  }

  lineOptions(filter: StatFilter) {
    return rollOptions(filter)?.map(({ key, value }) => ({ value, text: t(key), on: filter.option!.value === value })) ?? null;
  }

  pickLineOption(filter: StatFilter, value: number): void {
    this.pickOption(filter, value);
  }

  /** "Q20" next to the defences and DPS: they are searched at 20 % quality. */
  q20(filter: StatFilter): { text: string; title: string } | null {
    const ids = ['item.armour', 'item.evasion_rating', 'item.energy_shield', 'item.ward', 'item.total_dps', 'item.physical_dps'];
    if (!ids.includes(filter.tradeId[0])) return null;
    const quality = Math.max(20, this.item().quality || 0);
    return { text: `Q${quality}`, title: t('item.prop_quality', quality) };
  }

  /**
   * Where a mod comes from when its colour does not say it: the influence icon, or a short word for what
   * changes its price (corrupted, eldritch, synthesised, foulborn, vestigial implicits, veiled and Delve mods…).
   */
  kindBadge(filter: StatFilter): { cls: string; text: string; title: string } | null {
    const plain: string[] = [
      FilterTag.Explicit, FilterTag.Implicit, FilterTag.Pseudo, FilterTag.Property, FilterTag.Enchant, FilterTag.Crafted, FilterTag.Fractured,
      FilterTag.Variant, FilterTag.FilterGroup, FilterTag.Brick, FilterTag.MercenaryPrimary, FilterTag.MercenarySecondary, FilterTag.MercenaryUtility, FilterTag.MercenarySupport,
    ];
    if (plain.includes(filter.tag) || this.item().category === ItemCategory.Gem) return null;
    const title = t(`filters.tag_${filter.tag.replace('-', '_')}`);
    const icon = filter.tag.startsWith('explicit-') && !['explicit-essence', 'explicit-infamous'].includes(filter.tag);
    return { cls: icon ? `pc-kind-icon pc-kind-${filter.tag}` : `pc-kind-${filter.tag}`, text: icon ? '' : title.slice(0, 3), title };
  }

  /** The tier of a mercenary's support: 3 is the best, 4 gilded. */
  mercTierOf(filter: StatFilter): { cls: string; text: string } | null {
    const merc = mercTier(filter);
    return merc && { cls: `apt-${merc.kind}`, text: merc.kind === 'merc-gilded' ? t('filters.tier_gilded', merc.tier) : `T${merc.tier}` };
  }

  /**
   * The tooltip on a line's tier: the mods behind it (`Explicit "Rapturous" (Tier: 2)`), the range each of
   * their values rolls in and, for a total, what each adds.
   */
  modDetail(filter: StatFilter): Array<{ title: string; lines: string[] }> {
    return filter.sources
      .filter((source) => source.modifier.info)
      .map((source) => {
        const { info } = source.modifier;
        let title = t(`item.mod_${info.type}`);
        if (info.name != null) title += ` "${info.name}"`;
        if (info.tier != null) title += ` (${t('item.mod_tier', info.tier)})`;
        if (info.rank != null) title += ` (${t('item.mod_rank', info.rank)})`;
        const lines = source.modifier.stats.map((parsed) => {
          const applied = applyIncr(info, parsed) ?? parsed;
          const sign = applied.translation.negate ? -1 : 1;
          const roll = applied.roll && roundRoll(applied.roll.value * sign, applied.roll.dp);
          const text = modTextParts(applied.translation.string, roll).map((part) => part.text).join('');
          const range = applied.roll && applied.roll.min !== applied.roll.max ? ` [${[applied.roll.min * sign, applied.roll.max * sign].sort((a, b) => a - b).join('–')}]` : '';
          const own = parsed === source.stat && filter.tag === FilterTag.Pseudo ? source.contributes?.value : undefined;
          return own != null && own !== applied.roll?.value ? `${text}${range} → ${roundRoll(own, filter.roll?.dp ?? false)}` : text + range;
        });
        return { title, lines };
      });
  }

  /** The oils of an anointment and what they cost together; no price while poe.ninja lacks one of them. */
  anointment(filter: StatFilter): { oils: Array<{ icon: string; name: string }>; price: QuickPrice | null } | null {
    if (!filter.oils) return null;
    const oils = filter.oils.map((name) => ITEM_BY_REF('ITEM', name)?.[0]);
    if (oils.some((oil) => !oil)) return null;
    const chaos = filter.oils.map((name) => currencyRates.prices().get(`ITEM::${name}`)?.chaos);
    const total = chaos.every((value) => value != null) ? chaos.reduce<number>((sum, value) => sum + value!, 0) : undefined;
    return { oils: oils.map((oil) => ({ icon: oil!.icon, name: oil!.name })), price: this.quickOf(total) };
  }

  // Prices, in chaos

  private quick(min: number, max: number, currency: string, fraction: boolean): QuickPrice {
    const a = displayRounding(min, fraction);
    const b = displayRounding(max, fraction);
    return { min: a, max: a === b ? null : b, div: currency === 'div', currency };
  }

  private quickOf(chaos: number | undefined): QuickPrice | null {
    if (chaos == null) return null;
    const value = autoCurrency(chaos, currencyRates.divine());
    return this.quick(value.min, value.max, value.currency, true);
  }

  readonly ninjaQuick = computed(() => {
    const value = this.ninjaValue();
    return value && this.quick(value.min, value.max, value.currency, this.active()?.filters.stackSize != null);
  });

  readonly ninjaAlso = computed(() => {
    const chaos = this.ninja()?.price?.chaos;
    return chaos != null && this.ninjaQuick()?.div ? `${displayRounding(chaos)} chaos` : null;
  });

  /** No poe.ninja line: "?" for items that are not crafting bases (APT `PriceTrend.vue` showFallback). */
  readonly ninjaUnknown = computed(() => {
    const info = this.item().info;
    return !this.ninjaValue() && !info.craftable && info.refName !== 'Mercenary Warrant' && info.refName !== 'Viscera';
  });

  readonly relatedColumns = computed(() => {
    const group = this.related();
    const columns = !group ? [] : [group.related, group.items];
    return columns.filter((column) => column.length).map((column) => column.map((entry) => ({ ...entry, price: this.quickOf(entry.chaos) })));
  });

  readonly stackValue = computed(() => {
    const filters = this.active()?.filters;
    // The exchange's price when traded enough (`currencyRates.rates`), else poe.ninja's; the block above stays poe.ninja's.
    const chaos = currencyRates.rates().get(this.item().info.refName) ?? this.ninja()?.price?.chaos;
    if (!filters?.stackSize || chaos == null) return null;
    const isDivine = this.item().info.refName === 'Divine Orb';
    const priceFor = (n: number) => {
      const value = isDivine ? { min: n * chaos, currency: 'chaos' } : autoCurrency(n * chaos, currencyRates.divine());
      return `${displayRounding(value.min)} ${value.currency}`;
    };
    const have = filters.stackSize.value;
    const stack = this.item().stackSize?.max;
    return {
      have: { amount: have, price: priceFor(have) },
      stack: stack ? { amount: stack, price: priceFor(stack) } : null,
    };
  });

  // Who sells, and for what

  readonly onlineLabel = computed(() => {
    const trade = this.active()?.filters.trade;
    if (!trade) return '';
    if (trade.offline) return t('Offline');
    if (this.activeTab() !== 'bulk' && trade.merchantOnly) return tr('Instant');
    return t('Online');
  });

  /** "Instant" is the trade site's and APT's "Merchant Only"; the panel has no room for that. */
  override readonly onlineTitle = computed(() => (this.onlineLabel() === tr('Instant') ? t('online_filter.merchant_toggle') : this.onlineLabel()));

  readonly listingChoices = computed<ListingOption[][]>(() => {
    const trade = this.active()?.filters.trade;
    if (!trade) return [];
    const bulk = this.activeTab() === 'bulk';
    const offline: ListingOption = { kind: 'flag', text: t('online_filter.offline_toggle'), on: trade.offline, pick: () => this.setOffline() };
    const other: ListingOption = bulk
      ? { kind: 'flag', text: tr('Hide offers far below poe.ninja'), on: this.hideBait(), pick: () => this.toggleHideBait() }
      : { kind: 'flag', text: t('online_filter.merchant_toggle'), on: trade.merchantOnly, pick: () => this.toggleMerchantOnly() };
    return [[offline, ...(bulk ? [] : this.listedChoices())], [{ ...other, invisible: trade.offline }]];
  });

  private setOffline(): void {
    const trade = this.active()!.filters.trade;
    // APT: offline sellers come with "listed in the last 2 months".
    if (this.activeTab() !== 'bulk') trade.listed = trade.offline ? null : '2months';
    this.toggleOffline();
  }

  readonly anyTime = null;
  readonly anyCurrencyTag = 'chaos';
  private readonly currencyKeys: Array<{ value: string | null; key: string }> = [
    { value: null, key: 'online_filter.currency_any' },
    { value: 'chaos', key: 'online_filter.currency_only_chaos' },
    { value: 'divine', key: 'online_filter.currency_only_div' },
    { value: 'chaos_divine', key: 'online_filter.currency_chaos_div' },
    // Price of Exile: the trade site sorts mixed currencies by its own rates, which can put mirror
    // listings before cheaper divine ones (owner, 30.11.2026); this keeps only mirror prices.
    { value: 'mirror', key: 'online_filter.currency_only_mirror' },
  ];
  readonly currencyChoices = computed<CurrencyOption[]>(() => this.currencyKeys.map(({ value, key }) => ({ value, text: t(key) })));

  private readonly currency = computed(() => this.active()?.filters.trade.currency ?? null);
  readonly currencyIcons = computed(() => {
    const currency = this.currency();
    return currency == null ? null : currency === 'chaos_divine' ? ['chaos', 'divine'] : [currency];
  });
  readonly currencyTitle = computed(() => (this.currencyChoices().find(({ value }) => value === this.currency()) ?? this.currencyChoices()[0]).text);
  // Results

  protected readonly exchangeTrades = exchangeTrades;
  /** The exchange (currency, fragments) and what is only traded there (divination cards) need no card. */
  readonly cardLayout = computed(() => this.activeTab() !== 'bulk' && !this.marketOnly());

  /** The listings stay under the card after an edit (Search is lit then); the exchange hides its old offers. */
  readonly showResults = computed(() => !this.stale() || this.isSearching() || (this.activeTab() !== 'bulk' && this.searched()));

  readonly listingColumns = computed<ListingColumn<GroupedResult>[]>(() => {
    const item = this.item();
    const filters = this.active()?.filters;
    const gem = item.category === ItemCategory.Gem;
    const right = 'px-2 text-right whitespace-nowrap';
    const columns: ListingColumn<GroupedResult>[] = [];
    if (item.stackSize) columns.push({ label: t('trade_result.stock'), cls: 'px-2 text-right', value: (row) => row.stackSize });
    if (this.sacrificeCount() != null) {
      // The trade site cannot filter the count; the checked item's count stands out.
      const value = (row: GroupedResult) => (row.sacrificeCount != null ? `x${row.sacrificeCount}` : '');
      columns.push({ label: tr('Sacrifice'), cls: right, value, marked: (row) => this.sameSacrifice(row) });
    }
    if (filters?.itemLevel) columns.push({ label: t('trade_result.item_level'), cls: right, value: (row) => row.itemLevel });
    if (gem) columns.push({ label: t('trade_result.gem_level'), cls: 'pl-2 whitespace-nowrap', value: (row) => row.level });
    if (filters?.quality || gem) columns.push({ label: t('trade_result.quality'), cls: `${right} text-[#63b3ed]`, value: (row) => row.quality });
    if (item.info.refName === "Facetor's Lens") {
      columns.push({ label: t('trade_result.stored_experience'), cls: 'px-2 text-right', value: (row) => row.storedExperience, test: 'listing-experience' });
    }
    return columns;
  });

  hasCard(row: GroupedResult): boolean {
    return !!row.item;
  }
  shownHaves() {
    return this.bulk.haves();
  }
  bulkTable() {
    return this.bulkLines();
  }

  limiters() {
    RATE_LIMIT_RULES_REVISION();
    return { search: RATE_LIMIT_RULES.SEARCH, exchange: RATE_LIMIT_RULES.EXCHANGE, fetch: RATE_LIMIT_RULES.FETCH };
  }
}
