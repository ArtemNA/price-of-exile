import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, signal } from '@angular/core';
import { ItemCategory, ItemRarity, itemIsModifiable } from '@/parser';
import { GEM, GRANTS_REAL_SKILL } from '@/parser/meta';
import { ModifierType } from '@/parser/modifiers';
import { ITEM_BY_REF } from '@/assets/data';
import { SearchCard } from '@shared/price-check/card';
import { PcColumn } from '@shared/price-check/column';
import { PcIcon } from '@shared/price-check/icon';
import { ExchangeHead, NinjaPrice, RateLimits, RelatedItems, SearchRow, StackValue } from '@shared/price-check/parts';
import { type CurrencyOption, type ItemLine, type ListingColumn, type ListingOption, PriceCheckView, type QuickPrice } from '@shared/price-check/price-check-view';
import { ListingFilters } from '@shared/price-check/listing-filters';
import { ExchangeTrades, SiteListings } from '@shared/price-check/market';
import { ExchangeOffers, Listings } from '@shared/price-check/results';
import { modTextParts, type TextPart } from '@shared/price-check/text-parts';
import { NumInput } from '@shared/ui/num-input';
import { INTERNAL_TRADE_IDS, ItemIsElementalModifier, type FilterNumeric, type ItemFilters, type StatFilter } from '../../src/lib/ee2/web/price-check/filters/interfaces';
import { picksTabletMod, tabletModOf, TIERS } from '../../src/app/tablets/tablet-mods';
import { scoreBreakdown } from '../../src/lib/ee2/web/price-check/filters/rank-mods';
import { RATE_LIMIT_RULES, RATE_LIMIT_RULES_REVISION } from '../../src/lib/ee2/web/price-check/trade/common';
import { ANY_CURRENCY_EQUIVALENT, MODS_PRESET_ID, STANDARD_PRICE_CURRENCIES, USUAL_CURRENCIES } from '../../src/app/constants';
import { currencyRates, ninjaLeague, requestNinjaPrices } from '../../src/app/core/currency-rates';
import { exchangeChosen, exchangeTrades, marketDivines, marketRates, requestExchangePrices } from '../../src/app/core/exchange-prices';
import { t, tr, TranslatePipe, TrPipe } from '../../src/app/core/i18n';
import { autoCurrency } from '../../src/app/core/ninja-prices';
import { settings } from '../../src/app/core/settings';
import { displayRounding, usePoeninja } from '../../src/app/ee2-shims/prices';
import { type BulkHave, bulkLines } from '../../src/app/price-check/bulk-search';
import { cardLines, type CardLine } from '../../src/app/price-check/card-view';
import { type CorruptedState, ownLine, type RarityChoice } from '../../src/app/price-check/filter-view';
import { currentCatalyst } from '../../src/app/price-check/item-editor';
import { ItemEditorView } from '../../src/app/price-check/item-editor-view';
import { ListingCardView } from '../../src/app/price-check/listing-card-view';
import { cardProfile } from '../../src/app/price-check/search-card';
import type { GroupedResult } from '../../src/app/price-check/trade-search';
import { ee2WindowWidth } from './ee2-window-width';

interface ModDetail {
  name: string | null;
  kind: 'Prefix' | 'Suffix' | null;
  tier: number | null;
  ranges: string[];
  score: { tier: string; tags: string; tagParts: string; roll: string; rollPct: number | null; bonus: string | null; total: string } | null;
}

/** Bulk: EE2's three currencies to pay with, in its order. */
const BULK_CURRENCIES: readonly BulkHave[] = ['exalted', 'chaos', 'divine'];

/**
 * EE2 `TradeListing.vue` `isLikelyPriceFixed`: a full page of listings of which fewer than five
 * ask for exalted, chaos, divine (or a small amount of the cheap orbs) is most likely priced in odd
 * currencies to look cheap.
 */
export function isLikelyPriceFixed(rows: ReadonlyArray<{ priceCurrency: string; priceAmount: number }>): boolean {
  if (rows.length <= 15) return false;
  const common = rows.filter(
    (row) =>
      /chaos|exalted|divine/i.test(row.priceCurrency) ||
      ((row.priceCurrency === 'aug' || row.priceCurrency === 'regal' || row.priceCurrency === 'transmute') && row.priceAmount < 30),
  );
  return common.length < 5;
}

/**
 * Path of Exile 2's price check: the shared card in its column, with what only this game has: the item editor
 * (runes, catalysts), unrevealed mods, how the pick scored a mod, what is worth taking out of the sockets. The
 * layout grew out of Exiled Exchange 2's (hence the folder's name).
 */
@Component({
  selector: 'pc-price-check',
  imports: [NgTemplateOutlet, TranslatePipe, TrPipe, NumInput, PcIcon, PcColumn, SearchCard, ExchangeHead, NinjaPrice, RelatedItems, SearchRow, Listings, ExchangeOffers, ExchangeTrades, SiteListings, ListingFilters, StackValue, RateLimits, ItemEditorView, ListingCardView],
  templateUrl: './ee2-price-check.html',
  host: { class: 'pc-price-check relative flex min-h-0 flex-1 flex-row', '(mousedown)': 'backdropDown($event)', '(document:mousedown)': 'closePopovers($event)' },
})
export class Ee2PriceCheck extends PriceCheckView {
  constructor() {
    super();
    // The oils of an instilment have their own poe.ninja prices.
    effect(() => {
      const oils = (this.active()?.stats ?? []).flatMap((filter) => filter.oils ?? []);
      if (oils.length) requestNinjaPrices(oils.map((name) => `ITEM::${name}`));
    });
  }

  protected override newItem(): void {
    super.newItem();
    // The title bar's rates: asked for only when a new hour is out.
    if (exchangeChosen()) void requestExchangePrices(ninjaLeague());
    this.editorOpen.set(false);
  }

  protected override closePopovers(event: MouseEvent): void {
    super.closePopovers(event);
    if (this.editorOpen() && !(event.target as Element | null)?.closest?.('.pc-editor')) this.editorOpen.set(false);
  }

  /**
   * Beside the column, on the side facing the screen centre: related items and the "Rate limiting"
   * tab, over the transparent rest of the window. Centred, the window grows on both sides so the
   * column itself stays in the centre of the game.
   */
  override themeWindowWidth(width: number): number {
    // The rate limiting panel, once opened, needs about as much room as the related items. The
    // editor's and the card's room is there from the start, never only while they show
    // (`ee2WindowWidth`).
    return ee2WindowWidth(width, this.popupSide(), {
      wide: this.relatedColumns().length > 0 || this.showRateLimits(),
      editor: !!this.editorKind(),
      listingCard: settings().priceCheck.listingCard,
    });
  }

  // The item editor, in a popover beside the column

  readonly editorOpen = signal(false);
  /** Where its popover starts: level with its button, measured from the window's top. */
  readonly editorTop = signal(0);
  toggleEditor(event: MouseEvent): void {
    const button = event.currentTarget as HTMLElement;
    this.editorTop.set(Math.max(0, button.getBoundingClientRect().top - 8));
    this.editorOpen.set(!this.editorOpen());
  }

  /** The editor button shows the catalyst on the item (EE2 `currentCatalyst`), else a rune or an empty socket. */
  readonly editorButtonIcon = computed(() =>
    this.editorKind() === 'catalyst' ? currentCatalyst(this.checkedItem())?.icon : undefined,
  );
  readonly hasSocketed = computed(() => this.checkedItem().augmentSockets?.augments.some((augment) => augment) ?? false);

  /** What the button says: the sockets, or which saved runes the price already counts. */
  readonly editorTitle = computed(() => {
    if (this.editorKind() === 'catalyst') return tr('Quality');
    if (!this.edits().saved) return tr('Sockets');
    return tr('Priced with your saved runes: {0}', Object.values(this.edits().augments).map((augment) => augment.name).join(', '));
  });

  /** What stands beside the column keeps clear of the card's side panel: its width, the gap and a little air. */
  readonly sideOffset = 'calc(var(--card-side, 8rem) + 0.5rem)';

  // The card

  /**
   * Every trade check is drawn as the card, only the exchange (currency, runes) keeps its own blocks; with mods
   * to search by it would be the card too.
   */
  readonly cardLayout = computed(() => !this.marketOnly() && (this.activeTab() !== 'bulk' || (this.active()?.stats.length ?? 0) > 0));

  protected readonly exchangeTrades = exchangeTrades;
  override readonly offSite = computed(() => !!this.item().info.notOnExchange);

  readonly itemLines = computed<ItemLine[]>(() => {
    const filters = this.active()?.filters;
    if (!filters) return [];
    const chips: ItemLine[] = [];
    const numeric = (key: string, filter: FilterNumeric | undefined, i18n: string) => {
      if (filter) chips.push({ kind: 'numeric', key, name: t(i18n, ''), filter });
    };
    const logical = (key: string, filter: { disabled: boolean } | undefined, text: string, always = false) => {
      if (filter) {
        chips.push({ kind: 'logical', key, text, active: always || !filter.disabled, toggle: () => (filter.disabled = !filter.disabled) });
      }
    };
    numeric('socketNumber', filters.socketNumber, 'item.gem_sockets');
    numeric('linkedSockets', filters.linkedSockets, 'item.linked_sockets');
    numeric('mapTier', filters.mapTier, 'item.map_tier');
    numeric('awardedAscendancyPoints', filters.awardedAscendancyPoints, 'item.ascendancy_points');
    numeric('areaLevel', filters.areaLevel, 'item.area_level');
    numeric('heistWingsRevealed', filters.heistWingsRevealed, 'item.heist_wings_revealed');
    numeric('sentinelCharge', filters.sentinelCharge, 'item.sentinel_charge');
    numeric('itemLevel', filters.itemLevel, 'item.item_level');
    numeric('requiresLevel', filters.requires?.level, 'item.requires_level');
    numeric('stackSize', filters.stackSize, 'item.stock');
    numeric('whiteSockets', filters.whiteSockets, 'item.white_sockets');
    numeric('augmentSockets', filters.augmentSockets, 'item.augment_sockets');
    numeric('gemLevel', filters.gemLevel, 'item.gem_level');
    numeric('quality', filters.quality, 'item.quality');
    if (filters.unidentifiedTier) {
      numeric('unidentifiedTier', filters.unidentifiedTier as FilterNumeric, 'item.unidentified_tier');
    } else {
      logical('unidentified', filters.unidentified, t('item.unidentified'));
    }
    // The unrevealed mods (`veiled`) stand among the affixes, with their number.
    logical('foil', filters.foil, t('item.foil_unique'));
    if (filters.mirrored) logical('mirrored', filters.mirrored, t(filters.mirrored.disabled ? 'item.not_mirrored' : 'item.mirrored'), true);
    if (filters.sanctified) {
      logical('sanctified', filters.sanctified, t(filters.sanctified.disabled ? 'item.not_sanctified' : 'item.sanctified'), true);
    }
    if (filters.ultimatumHint) logical('ultimatum', filters.ultimatumHint, t(`item.${filters.ultimatumHint.value.toLowerCase()}`));
    return chips;
  });


  readonly lines = computed(() => {
    const active = this.active();
    return active ? cardLines(active.stats, this.checkedItem()) : { shown: [] as CardLine[], more: [] as CardLine[] };
  });

  /** Unknown mods are listed after the filters (EE2 `UnknownModifier.vue`), except on sentinels and unique maps. */
  readonly unknownMods = computed(() => {
    const item = this.item();
    if (item.category === ItemCategory.Sentinel || (item.category === ItemCategory.Map && item.rarity === ItemRarity.Unique)) return [];
    return item.unknownModifiers;
  });

  /** The unrevealed desecrated mods, searched as one filter: a row of its own after the stats. */
  readonly unrevealed = computed(() => {
    this.active();
    return this.statView().groups.find((group) => group.unrevealed)?.unrevealed ?? null;
  });

  /** EE2 `showMissingFracturedWarning`: a fractured item on "Base item" without a fractured mod. */
  readonly missingFractured = computed(() => {
    const item = this.item();
    return (
      !!item.isFractured &&
      (this.presets()?.active === 'filters.preset_base_item' || cardProfile(this.presets()?.active ?? '') === 'base') &&
      !item.statsByType.some((calc) => calc.type === ModifierType.Fractured)
    );
  });

  override readonly keepsExplicit = computed(() => this.unknownMods().length > 0 || this.unrevealed() != null || this.missingFractured());
  override emptyNote(): string {
    return t('filters.empty');
  }

  readonly searchState = this.cardState;
  readonly searchFellBack = this.exactFellBack;
  /** EE2's own presets; our extra "Mods" is not offered. */
  private readonly offered = computed(() => (this.presets()?.presets ?? []).filter((preset) => preset.id !== MODS_PRESET_ID));
  readonly presetTabs = computed(() => this.offered().map(({ id }) => ({ id, label: this.presetLabel(id) })));
  readonly cardActions = computed(() => {
    const find = (profile: string) => this.offered().find((preset) => cardProfile(preset.id) === profile)?.id ?? null;
    return { all: find('exact'), none: find('base') };
  });

  rarityText(choice: RarityChoice): string {
    if (choice === 'any' || choice === this.rarityKey()) return this.view().rarity;
    return tr(this.rarityChoices.find((option) => option.value === choice)?.label ?? choice);
  }

  corruptedLabel(state: CorruptedState): string {
    const twice = this.active()?.filters.corrupted?.twice;
    return tr(state === 'only' ? (twice ? 'Twice corrupted' : 'Corrupted') : state === 'not' ? 'Not corrupted' : 'Corrupted or not');
  }

  filterText(filter: StatFilter): string {
    // "Adds 15 to 19 Physical Damage" as the item has it, not both numbers as the filter's one average.
    const own = ownLine(filter, this.item().rawText);
    if (own) return own;
    return INTERNAL_TRADE_IDS.includes(filter.tradeId[0]) ? t(filter.tradeId[0], '#', '#') : filter.text;
  }

  lineParts(filter: StatFilter): TextPart[] {
    return modTextParts(this.filterText(filter), filter.roll?.value);
  }

  lineTitle(filter: StatFilter): string {
    return this.filterText(filter);
  }

  override holderTitle(filter: StatFilter): string {
    return this.holderName(filter) ?? '';
  }

  /**
   * What the tooltip on a line's tier says: the mod's name and tier, the range each of its values rolls
   * in, and how the pick scored it (rank-mods.ts `scoreBreakdown`; none for what the pick does not rank).
   */
  modDetail(stat: StatFilter): ModDetail | null {
    const mod = stat.sources[0]?.modifier;
    if (!mod || (mod.info.tier == null && !mod.info.name)) return null;
    const kind = mod.info.generation === 'prefix' ? 'Prefix' : mod.info.generation === 'suffix' ? 'Suffix' : null;
    const ranges = mod.stats
      .filter((s) => s.roll && s.roll.min !== s.roll.max)
      .map((s) => `${s.roll!.value} [${s.roll!.min}–${s.roll!.max}]`);
    const parts = scoreBreakdown(this.checkedItem(), mod);
    const f = (n: number) => n.toFixed(2);
    return {
      name: mod.info.name ?? null,
      kind,
      tier: mod.info.tier ?? null,
      ranges,
      score: parts && {
        tier: f(parts.tierScore),
        tags: f(parts.tagsScore),
        tagParts: parts.tags.map((t) => `${t.tag} ${f(t.score)}`).join(', '),
        roll: f(parts.rollScore),
        rollPct: parts.roll == null ? null : Math.round(parts.roll * 100),
        bonus: parts.bonus ? f(parts.bonus) : null,
        total: f(parts.total),
      },
    };
  }
  /** The tier of a tablet's mod (tablet-mods.ts); null for any other line. */
  tabletTier(filter: StatFilter) {
    const mod = tabletModOf(this.checkedItem(), filter);
    return mod ? { tier: mod.tier, unsure: mod.unsure, label: TIERS.find(({ tier }) => tier === mod.tier)!.label, picked: picksTabletMod(mod) } : null;
  }

  /** "Q 20%" next to the defences and DPS of an item that can still take quality. */
  q20(filter: StatFilter): { text: string; title: string } | null {
    const ids = ['item.armour', 'item.evasion_rating', 'item.energy_shield', 'item.total_dps', 'item.physical_dps'];
    if (!ids.includes(filter.tradeId[0]) || !itemIsModifiable(this.item())) return null;
    return { text: 'Q20', title: t('item.prop_quality', Math.max(20, this.item().quality || 0)) };
  }

  private readonly emptyAffixKeys = ['item.has_empty_affix', 'item.has_empty_prefix', 'item.has_empty_suffix'];

  /** Any / Prefix / Suffix, those the item has room for (EE2 `FilterModifierItemHasEmpty.vue`). */
  lineOptions(filter: StatFilter): Array<{ value: number; text: string; on: boolean }> | null {
    const chosen = this.emptyAffix(filter);
    if (chosen == null) return null;
    const info = filter.additionalInfo?.emptyModifierInfo as Record<number, number> | undefined;
    return this.emptyAffixKeys.map((key, value) => ({ value, text: t(key), on: chosen === value })).filter((option) => !info || info[option.value]);
  }

  pickLineOption(filter: StatFilter, value: number): void {
    this.setEmptyAffix(filter, value);
  }

  /** "Elemental DPS": Any / Fire / Cold / Lightning (EE2 `FilterModifierItemIsElemental.vue`). */
  elementalOptions(filter: StatFilter): Array<{ value: ItemIsElementalModifier; key: string; tag: string; selected: boolean }> {
    const info = filter.additionalInfo?.elementalInfo;
    if (filter.tradeId[0] !== 'item.elemental_dps' || !info || !filter.option) return [];
    const all = [
      [ItemIsElementalModifier.Any, 'any'],
      [ItemIsElementalModifier.Fire, 'fire'],
      [ItemIsElementalModifier.Cold, 'cold'],
      [ItemIsElementalModifier.Lightning, 'lightning'],
    ] as const;
    return all
      .map(([value, tag]) => ({ value, key: INTERNAL_TRADE_IDS[12 + value], tag, selected: filter.option!.value === value }))
      .filter((option) => option.key in info);
  }

  selectElemental(filter: StatFilter, value: ItemIsElementalModifier, onlyType = false): void {
    filter.option!.value = value;
    filter.disabled = false;
    const roll = filter.additionalInfo?.elementalInfo?.[INTERNAL_TRADE_IDS[12 + value]];
    if (roll) {
      // A right click: only this element, whatever the amount.
      if (onlyType) {
        roll.min = '';
        roll.max = '';
      }
      filter.roll = roll;
    }
    this.markChanged();
  }

  /**
   * The oils of an instilment ("Allocates Cooked") and what they cost together (EE2
   * `FilterModifierAnointment.vue`); "?" while poe.ninja has no price for one of them.
   */
  anointment(filter: StatFilter): { oils: Array<{ icon: string; name: string }>; price: QuickPrice | null } | null {
    if (!filter.oils) return null;
    const oils = filter.oils.map((name) => ITEM_BY_REF('ITEM', name)?.[0]);
    if (oils.some((oil) => !oil)) return null;
    let div: number | undefined = 0;
    for (const oil of oils) {
      const price = usePoeninja().findPriceByQuery({ ns: 'ITEM', name: oil!.refName });
      if (!price) {
        div = undefined;
        break;
      }
      div += price.primaryValue;
    }
    const value = div != null && currencyRates.rates() ? usePoeninja().autoCurrency(div) : null;
    return {
      oils: oils.map((oil) => ({ icon: oil!.icon, name: oil!.name })),
      price: value ? this.quick(value.min, value.max, value.currency, false) : null,
    };
  }

  // Prices, in divines

  private quick(min: number, max: number, currency: string, fraction: boolean): QuickPrice {
    const a = displayRounding(min, fraction);
    const b = displayRounding(max, fraction);
    return { min: a, max: a === b ? null : b, div: currency === 'div', currency };
  }

  /**
   * EE2 shows poe.ninja's price in its core currency (exalted, the Exalted Orb itself too) or in
   * divines from about one up; the Divine Orb always in exalted (EE2 `PriceTrend.vue`).
   */
  readonly ninjaQuick = computed(() => {
    const div = this.ninja()?.price?.primaryValue;
    const rates = currencyRates.rates();
    if (div == null || !rates) return null;
    // poe.ninja's price at poe.ninja's rates: this block is poe.ninja's alone (the rest takes the exchange's).
    const value = autoCurrency(div, rates, undefined, this.item().info.refName === 'Divine Orb');
    return this.quick(value.min, value.max, value.currency, this.active()?.filters.stackSize != null);
  });

  readonly ninjaAlso = computed(() => {
    const div = this.ninja()?.price?.primaryValue;
    const rates = currencyRates.rates();
    const shown = this.ninjaQuick();
    if (div == null || !rates || !shown) return null;
    const other = shown.currency === 'chaos' ? 'exalted' : 'chaos';
    return this.item().info.refName === (other === 'chaos' ? 'Chaos Orb' : 'Exalted Orb') ? null : `${displayRounding(div * rates[other])} ${other}`;
  });

  /** No poe.ninja line: EE2 still shows "?" for items that are not crafting bases. */
  readonly ninjaUnknown = computed(() => this.ninja() != null && !this.ninjaQuick() && !this.ninjaLoading() && !this.item().info.craftable);

  /** The item's own versions, and the items around it. */
  readonly relatedColumns = computed(() => {
    const group = this.related();
    const rates = marketRates();
    const price = (div: number | undefined) => {
      if (div == null || !rates) return null;
      const value = autoCurrency(div, rates);
      return this.quick(value.min, value.max, value.currency, true);
    };
    const columns = !group ? [] : [group.related, group.items];
    return columns.filter((column) => column.length).map((column) => column.map((entry) => ({ ...entry, price: price(entry.div) })));
  });

  /** A price in divines as EE2's `ItemQuickPrice` writes it with the currency as text. */
  money(div: number): string {
    const value = usePoeninja().autoCurrency(div);
    return `${displayRounding(value.min)} ${value.currency === 'div' ? 'div' : value.currency === 'exalted' ? 'ex' : value.currency}`;
  }

  readonly stackValue = computed(() => {
    const filters = this.active()?.filters;
    // The exchange's price when traded enough, else poe.ninja's (the "Price on poe.ninja" block above stays poe.ninja's).
    const query = this.ninja()?.query;
    const div = query ? marketDivines(query) : undefined;
    if (!filters?.stackSize || div == null || !marketRates()) return null;
    const ninja = usePoeninja();
    const priceFor = (n: number) => {
      const value = ninja.autoCurrency(n * div);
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

  /** "Instant" / "Online" / "Offline" (EE2 `OnlineFilter.vue`). */
  readonly onlineLabel = computed(() => {
    const type = this.active()?.filters.trade.listingType;
    return type === 'securable' ? tr('Instant') : type === 'any' ? tr('Offline') : tr('Online');
  });

  readonly listingChoices = computed<ListingOption[][]>(() => {
    const trade = this.active()?.filters.trade;
    const option = (value: ItemFilters['trade']['listingType'], text: string): ListingOption => ({
      kind: 'radio',
      text,
      on: trade?.listingType === value,
      pick: () => this.setListingType(value),
    });
    const offline = option('any', t('online_filter.offline_toggle'));
    if (this.activeTab() === 'bulk') return [[option('onlineleague', t('online_filter.in_league_toggle')), option('online', tr('Online')), offline]];
    const types = [option('available', tr('Instant or Online')), option('securable', tr('Instant')), option('online', tr('Online')), offline];
    return [[...types, ...this.listedChoices().map((choice, i) => ({ ...choice, apart: i === 0 }))]];
  });

  readonly anyTime = undefined;
  readonly anyCurrencyTag = ANY_CURRENCY_EQUIVALENT;
  readonly currencyChoices = computed<CurrencyOption[]>(() => this.currencyOptions.map(({ value, label }) => ({ value, text: tr(label) })));

  /** The chosen currencies' icons; null for any currency ("≈" and the site's equivalent). */
  readonly currencyIcons = computed(() => {
    const currency = this.active()?.filters.trade.currency ?? null;
    if (currency === USUAL_CURRENCIES) return [...STANDARD_PRICE_CURRENCIES];
    return currency == null ? null : currency === 'exalted_divine' ? ['exalted', 'divine'] : [currency];
  });

  /** "Buyout currency: Divine Orb". */
  readonly currencyTitle = computed(() => {
    const currency = this.active()?.filters.trade.currency ?? null;
    return `${tr('Buyout currency')}: ${this.currencyChoices().find(({ value }) => value === currency)?.text ?? currency}`;
  });

  // Results

  /** Until a filter changes; then the listings go and Search is what is left. */
  readonly showResults = computed(() => !this.stale() || this.isSearching());

  readonly listingColumns = computed<ListingColumn<GroupedResult>[]>(() => {
    const category = this.item().category!;
    const filters = this.active()?.filters;
    const gem = GEM.has(category);
    const right = 'px-2 text-right whitespace-nowrap';
    const left = 'pl-2 whitespace-nowrap';
    const columns: ListingColumn<GroupedResult>[] = [];
    if (this.item().stackSize) columns.push({ label: t('trade_result.stock'), cls: 'px-2 text-right', value: (row) => row.stackSize });
    if (filters?.itemLevel) columns.push({ label: t('trade_result.item_level'), cls: right, value: (row) => row.itemLevel });
    if (gem || category === ItemCategory.UncutGem) columns.push({ label: t('trade_result.gem_level'), cls: left, value: (row) => row.level });
    if (gem || GRANTS_REAL_SKILL.has(category)) columns.push({ label: t('trade_result.gem_sockets'), cls: left, value: (row) => row.gemSockets });
    if (gem || (filters?.quality && !filters.quality.disabled)) columns.push({ label: t('trade_result.quality'), cls: `${right} text-[#63b3ed]`, value: (row) => row.quality });
    return columns;
  });

  hasCard(row: GroupedResult): boolean {
    return !!row.displayItem;
  }

  override sellerStatus(row: GroupedResult): string {
    return row.isInstantBuyout ? 'instant' : row.accountStatus;
  }

  /** "1 regal (0.1 ex)": the core currency's worth next to other currencies (EE2 `TradeItem.vue`). */
  listingPrice(row: ReturnType<typeof this.search.rows>[number]): string {
    const normalized =
      row.normalizedPriceCurrency && row.priceCurrency !== row.normalizedPriceCurrency.id && row.priceCurrency !== 'divine' && row.normalizedPrice
        ? ` (${row.normalizedPrice} ${row.normalizedPriceCurrency.abbrev})`
        : '';
    return `${row.priceAmount} ${row.priceCurrency}${normalized}`;
  }

  readonly likelyPriceFixed = computed(() => isLikelyPriceFixed(this.search.groupedResults()));

  /** "Filter by Exalt/Divine": EE2 sets the currency to exalted or divine and searches again. */
  filterExaltDivine(): void {
    this.setCurrency('exalted_divine');
  }

  /** EE2's three currencies; one we do not search with (the item itself) stays "?". */
  shownHaves() {
    return BULK_CURRENCIES;
  }

  /** Bait offers are left out silently, as EE2 shows none; the market ratio stands among the rest, as in PoE 1. */
  bulkTable() {
    return bulkLines(this.bulkPriced(), this.hideBait(), this.bulk.selected(), this.bulkPrices());
  }

  limiters() {
    RATE_LIMIT_RULES_REVISION();
    return { search: RATE_LIMIT_RULES.SEARCH, exchange: RATE_LIMIT_RULES.EXCHANGE, fetch: RATE_LIMIT_RULES.FETCH };
  }
}
