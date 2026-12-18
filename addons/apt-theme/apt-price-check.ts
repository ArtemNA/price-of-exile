import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, signal, untracked } from '@angular/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { ItemCategory, ItemRarity } from '@/parser';
import { applyIncr } from '@/parser/advanced-mod-desc';
import { ITEM_BY_REF } from '@/assets/data';
import { FilterTag, type FilterGroup, type FilterNumeric, type StatFilter } from '../../src/lib/apt/web/price-check/filters/interfaces';
import { roundRoll } from '../../src/lib/apt/web/price-check/filters/util';
import { RATE_LIMIT_RULES, RATE_LIMIT_RULES_REVISION } from '../../src/lib/apt/web/price-check/trade/common';
import { currencyRates } from '../../src/app/core/currency-rates';
import { autoCurrency, displayRounding } from '../../src/app/core/ninja-prices';
import { t, tr, TranslatePipe, TrPipe } from '../../src/app/core/i18n';
import { cardLines, type CardLine, cardSections, tierCode } from '../../src/app/price-check/card-view';
import {
  type CorruptedState,
  filterText,
  isTwiceCorrupted,
  mercTier,
  ownLine,
  RARITY_CHOICES,
  type RarityChoice,
  rarityChoice,
  rollOptions,
  setRarityChoice,
} from '../../src/app/price-check/filter-view';
import { type ItemLine, itemLines } from '../../src/app/price-check/item-filter-chips';
import { NumInput } from '../../src/app/price-check/num-input';
import { PriceCheckPanel } from '../../src/app/price-check/price-check-panel';
import { Currency } from '../../src/app/shared/currency';
import { host } from '../../src/app/host';
import { AptIcon } from './apt-icon';
import { AptColumn, fitColumn } from './apt-column';

/** One part of a mod text: the rolled number is drawn in Exo 2 (APT `ItemModifierText`). */
export interface TextPart {
  text: string;
  roll?: boolean;
}

/** An APT price: "4.5", "1 / 12", a range "3 ~ 5"; `div` prices are golden. */
interface QuickPrice {
  min: string;
  max: string | null;
  div: boolean;
}

/** Rows of APT's listing tables: at most 20, empty ones keep the stripes going while they load. */
const TABLE_ROWS = 20;
/** The exchange shows at least this many rows. */
const BULK_TABLE_ROWS = 8;
/** A name longer than this gets smaller to stay on the one line of the name plate. */
const NAME_FULL_SIZE_CHARS = 22;

/** Mod text with the rolled value in place of `#` (APT splits on `[+-]?#`, dropping the sign). */
export function modTextParts(text: string, roll: number | undefined): TextPart[] {
  const parts: TextPart[] = [];
  const pieces = text.split(/(?<![#])[+-]?[#]/gm);
  pieces.forEach((piece, i) => {
    if (piece !== '') parts.push({ text: piece });
    if (i !== pieces.length - 1) parts.push(roll == null ? { text: '#' } : { text: String(roll), roll: true });
  });
  return parts;
}

/** A text with its numbers already in it, the numbers apart ("Adds 36 to 79 Physical Damage"). */
export function numberParts(text: string): TextPart[] {
  return text.split(/(\d+(?:\.\d+)?)/).filter(Boolean).map((part) => (/^\d/.test(part) ? { text: part, roll: true } : { text: part }));
}

/**
 * The price check every theme shares: the search card in a column, its min / max panel and related items
 * beside it, over the logic of PriceCheckPanel. The layout grew out of Awakened PoE Trade's (hence the folder's
 * name) and follows the search card of Price of Exile 2.
 */
@Component({
  selector: 'app-apt-price-check',
  imports: [NgTemplateOutlet, TranslatePipe, TrPipe, NumInput, Currency, AptIcon, AptColumn],
  templateUrl: './apt-price-check.html',
  host: {
    class: 'apt-price-check relative flex min-h-0 flex-1 flex-row',
    '(mousedown)': 'backdropDown($event)',
    '(document:mousedown)': 'closeFilterPopovers($event)',
  },
})
export class AptPriceCheck extends PriceCheckPanel {
  /** The side of the game the popup is on. */
  protected readonly popupSide = fitColumn();

  /** Price of Exile: a click anywhere but the online or currency popover closes them, as tippy does (owner, 30.11.2026). */
  protected closeFilterPopovers(event: MouseEvent): void {
    if ((event.target as HTMLElement).closest?.('.apt-filter-popover')) return;
    this.onlineOpen.set(false);
    this.currencyOpen.set(false);
  }

  /** A click on the transparent part beside the column is a click into the game: it closes. */
  protected backdropDown(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (target === event.currentTarget || target.hasAttribute('data-apt-backdrop')) void host.hidePopup();
  }

  /** The side of the column the min / max panel and related items are on: the one facing the screen centre. */
  protected readonly relatedSide = computed(() => (this.popupSide() === 'right' ? 'left' : 'right'));

  protected readonly showRateLimits = signal(false);
  protected readonly onlineOpen = signal(false);
  /** Price of Exile: the price currency popover, a button of its own next to the online one (owner, 30.11.2026). */
  protected readonly currencyOpen = signal(false);

  constructor() {
    super();
    effect(() => {
      this.item();
      untracked(() => {
        this.showMore.set(false);
        this.onlineOpen.set(false);
        this.currencyOpen.set(false);
      });
    });
  }

  // Name plate

  /** The header's rarity colour (and, in the game look, its tooltip art). */
  protected readonly rarityKey = computed(() => (this.item().rarity ?? 'Normal').toLowerCase());

  protected readonly nameSize = computed(() => {
    const length = this.view().name.length;
    return length <= NAME_FULL_SIZE_CHARS ? null : `${Math.max(0.72, (1.3 * NAME_FULL_SIZE_CHARS) / length).toFixed(2)}rem`;
  });

  // Rarity and corrupted lines

  protected readonly rarityChoices = RARITY_CHOICES;

  protected readonly rarity = computed(() => {
    const active = this.active();
    return active ? rarityChoice(active.filters) : null;
  });

  protected setRarity(choice: RarityChoice): void {
    setRarityChoice(this.active()!.filters, choice);
    this.markChanged();
  }

  /** The line goes between this item's own rarity and any. */
  protected toggleRarity(choice: RarityChoice): void {
    const own = RARITY_CHOICES.find((option) => option.value === this.rarityKey())?.value ?? 'nonunique';
    this.setRarity(choice === 'any' ? own : 'any');
  }

  protected rarityLabel(choice: RarityChoice): string {
    return RARITY_CHOICES.find((option) => option.value === choice)!.label;
  }

  protected corruptedLabel(state: CorruptedState): string {
    if (state === 'any') return tr('Corrupted or not');
    if (state === 'not') return t('item.not_corrupted');
    return t(isTwiceCorrupted(this.active()!.filters) ? 'item.twice_corrupted' : 'item.corrupted');
  }

  /** A click goes not corrupted → corrupted → either → not corrupted. */
  protected cycleCorrupted(): void {
    const state = this.corrupted();
    if (state) this.setCorruptedState(state === 'not' ? 'only' : state === 'only' ? 'any' : 'not');
  }

  // Item lines (APT `FiltersBlock.vue`, in its order)

  protected readonly chips = computed<ItemLine[]>(() => {
    const filters = this.active()?.filters;
    return filters ? itemLines(filters) : [];
  });

  protected clickChip(chip: ItemLine): void {
    if (chip.kind !== 'logical' || !chip.toggle) return;
    chip.toggle();
    this.markChanged();
  }

  protected toggleNumeric(filter: FilterNumeric): void {
    filter.disabled = !filter.disabled;
    this.markChanged();
  }

  /** The stock field of the exchange grows with its number, like APT's (`1.2 + digits` ch). */
  protected chipInputWidth(value: number | undefined): string {
    return `${1.2 + Math.max(String(value ?? '').length, 2)}ch`;
  }

  // Lines of the card

  protected readonly lines = computed(() => cardLines(this.active()?.stats ?? [], this.searches.state() != null));

  /** "Show N more": the folded totals and hidden filters. */
  protected readonly showMore = signal(false);

  protected readonly sections = computed(() => {
    const { shown, more } = this.lines();
    const stats = this.active()?.stats ?? [];
    // Unfolded lines go back into their own group, in the item's order.
    const all = this.showMore() ? [...shown, ...more].sort((a, b) => stats.indexOf(a.filter) - stats.indexOf(b.filter)) : shown;
    return cardSections(all, this.unknownMods().length > 0);
  });

  protected readonly groups = computed(() => (this.active()?.stats ?? []).filter((entry): entry is FilterGroup => !!entry.group));

  protected lineOf(filter: StatFilter): CardLine {
    const { tier, kind } = tierCode(filter);
    return { filter, section: 'explicit', tier, tierKind: kind, note: null };
  }

  protected hasSearch(id: string): boolean {
    return this.presets()?.presets.some((preset) => preset.id === id) ?? false;
  }

  /** Unknown mods are listed after the affixes (APT `UnknownModifier.vue`), except on maps and sentinels. */
  protected readonly unknownMods = computed(() => {
    const item = this.item();
    return item.category === ItemCategory.Sentinel || item.category === ItemCategory.Map ? [] : item.unknownModifiers;
  });

  protected lineParts(filter: StatFilter): TextPart[] {
    const own = ownLine(filter, this.item().rawText);
    return own ? numberParts(own) : modTextParts(filterText(filter).trim(), filter.roll?.value);
  }

  /** What a line says on hover: its full text, the range the roll comes from, APT's reminder and why it is not searched. */
  protected lineTitle(filter: StatFilter): string {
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

  /** A line that is off and has no value to search (a fixed roll) shows no empty min / max. */
  protected rollShown(filter: StatFilter): boolean {
    const has = (value: number | '' | undefined) => value !== '' && value != null;
    return !filter.disabled || has(filter.roll?.min) || has(filter.roll?.max);
  }

  /** "Q20" next to the defences and DPS: they are searched at 20 % quality. */
  protected q20(filter: StatFilter): { text: string; title: string } | null {
    const ids = ['item.armour', 'item.evasion_rating', 'item.energy_shield', 'item.ward', 'item.total_dps', 'item.physical_dps'];
    if (!ids.includes(filter.tradeId[0])) return null;
    const quality = Math.max(20, this.item().quality || 0);
    return { text: `Q${quality}`, title: t('item.prop_quality', quality) };
  }

  /**
   * Where a mod comes from when its colour does not say it: the influence icon, or a short word for what
   * changes its price (corrupted, eldritch, synthesised, foulborn, vestigial implicits, veiled and Delve mods…).
   */
  protected kindBadge(filter: StatFilter): { cls: string; text: string; title: string } | null {
    const plain: string[] = [
      FilterTag.Explicit, FilterTag.Implicit, FilterTag.Pseudo, FilterTag.Property, FilterTag.Enchant, FilterTag.Crafted, FilterTag.Fractured,
      FilterTag.Variant, FilterTag.FilterGroup, FilterTag.Brick, FilterTag.MercenaryPrimary, FilterTag.MercenarySecondary, FilterTag.MercenaryUtility, FilterTag.MercenarySupport,
    ];
    if (plain.includes(filter.tag) || this.item().category === ItemCategory.Gem) return null;
    const title = t(`filters.tag_${filter.tag.replace('-', '_')}`);
    const icon = filter.tag.startsWith('explicit-') && !['explicit-essence', 'explicit-infamous'].includes(filter.tag);
    return { cls: icon ? `apt-kind-icon apt-kind-${filter.tag}` : `apt-kind-${filter.tag}`, text: icon ? '' : title.slice(0, 3), title };
  }

  /** The tier of a mercenary's support: 3 is the best, 4 gilded. */
  protected mercTierOf(filter: StatFilter): { cls: string; text: string } | null {
    const merc = mercTier(filter);
    return merc && { cls: `apt-${merc.kind}`, text: merc.kind === 'merc-gilded' ? t('filters.tier_gilded', merc.tier) : `T${merc.tier}` };
  }

  protected rollOptionsOf(filter: StatFilter) {
    return rollOptions(filter);
  }

  /**
   * The tooltip on a line's tier: the mods behind it (`Explicit "Rapturous" (Tier: 2)`), the range each of
   * their values rolls in and, for a total, what each adds.
   */
  protected modDetail(filter: StatFilter): Array<{ title: string; lines: string[] }> {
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
  protected anointment(filter: StatFilter): { oils: Array<{ icon: string; name: string }>; price: QuickPrice | null } | null {
    if (!filter.oils) return null;
    const oils = filter.oils.map((name) => ITEM_BY_REF('ITEM', name)?.[0]);
    if (oils.some((oil) => !oil)) return null;
    const chaos = filter.oils.map((name) => currencyRates.prices().get(`ITEM::${name}`)?.chaos);
    const total = chaos.every((value) => value != null) ? chaos.reduce<number>((sum, value) => sum + value!, 0) : undefined;
    return { oils: oils.map((oil) => ({ icon: oil!.icon, name: oil!.name })), price: this.relatedQuick(total) };
  }

  // poe.ninja price (APT `PriceTrend.vue` + `ItemQuickPrice.vue`)

  protected toQuick(min: number, max: number, currency: string, fraction: boolean): QuickPrice {
    const a = displayRounding(min, fraction);
    const b = displayRounding(max, fraction);
    return { min: a, max: a === b ? null : b, div: currency === 'div' };
  }

  protected readonly ninjaQuick = computed(() => {
    const value = this.ninjaValue();
    if (!value) return null;
    return this.toQuick(value.min, value.max, value.currency, this.active()?.filters.stackSize != null);
  });

  /** No poe.ninja line: "?" for items that are not crafting bases (APT `PriceTrend.vue` showFallback). */
  protected readonly ninjaUnknown = computed(() => {
    const info = this.item().info;
    return !this.ninjaValue() && !info.craftable && info.refName !== 'Mercenary Warrant' && info.refName !== 'Viscera';
  });

  // Related items: the item's own set, and what it drops or turns into (APT `RelatedItems.vue`)

  protected readonly relatedColumns = computed(() => {
    const group = this.related();
    return !group || 'error' in group ? [] : [group.related, group.items].filter((column) => column.length);
  });

  protected relatedQuick(chaos: number | undefined): QuickPrice | null {
    if (chaos == null) return null;
    const value = autoCurrency(chaos, currencyRates.divine());
    return this.toQuick(value.min, value.max, value.currency, true);
  }

  /**
   * Arrows and the sparkline. The number is ours (the week's change, F-34), the look APT's:
   * ⌃⌃ green when up, ⌄⌄ red when down, ± when flat.
   */
  protected readonly trendView = computed(() => {
    const trend = this.ninja()?.trend;
    if (!trend) return null;
    const rounded = Math.round(Math.abs(trend.change));
    const forecast = rounded === 0 ? 'const' : trend.change > 0 ? 'up' : 'down';
    return { forecast, text: `${rounded} %`, path: this.trendPaths(trend.graph) };
  });

  /** APT's 3 × 2 rem area chart: smooth line, gray-700 fill below, a little air above and below. */
  private trendPaths(graph: Array<number | null>): { line: string; area: string } {
    const points = graph.filter((p): p is number => p != null);
    const mean = points.reduce((a, b) => a + b, 0) / points.length;
    const spread = Math.sqrt(points.map((x) => (x - mean) ** 2).reduce((a, b) => a + b, 0) / Math.max(1, points.length - 1));
    const lo = Math.min(...points) - (spread || 1);
    const hi = Math.max(...points) + (spread || 1);
    const W = 48;
    const H = 32;
    const xy = points.map((p, i) => [points.length > 1 ? (i / (points.length - 1)) * W : 0, H - ((p - lo) / (hi - lo)) * H]);
    const r = (n: number) => Math.round(n * 10) / 10;
    let line = `M${r(xy[0][0])},${r(xy[0][1])}`;
    for (let i = 1; i < xy.length; i++) {
      // Catmull-Rom → Bézier: the "smooth" curve of ApexCharts.
      const p0 = xy[Math.max(0, i - 2)];
      const p1 = xy[i - 1];
      const p2 = xy[i];
      const p3 = xy[Math.min(xy.length - 1, i + 1)];
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      line += ` C${r(c1[0])},${r(c1[1])} ${r(c2[0])},${r(c2[1])} ${r(p2[0])},${r(p2[1])}`;
    }
    return { line, area: `${line} L${W},${H} L0,${H} Z` };
  }

  protected openNinja(): void {
    const url = this.ninja()?.url;
    if (url) void openUrl(url);
  }

  // Results

  /** Something was searched for this item. */
  protected readonly searched = computed(() => !!this.search.searchResult() || !!this.search.error());

  /** The listings stay under the card after an edit (Search is lit then); the exchange hides its old offers. */
  protected readonly showResults = computed(() => !this.stale() || this.isSearching() || (this.activeTab() !== 'bulk' && this.searched()));

  protected readonly aptRows = computed(() => {
    const rows: Array<ReturnType<typeof this.search.rows>[number] | null> = [...this.search.rows()];
    while (rows.length < TABLE_ROWS && this.search.searchResult() && rows.length < this.search.searchResult()!.result.length) rows.push(null);
    return rows;
  });

  /** Bulk: at least 8 rows, the Market Ratio row among them (APT `selectedResults`). */
  protected readonly aptBulkLines = computed(() => {
    const lines: Array<ReturnType<typeof this.bulkLines>[number] | null> = this.bulk.current() ? this.bulkLines().slice(0, TABLE_ROWS) : [];
    while (lines.length < BULK_TABLE_ROWS) lines.push(null);
    return lines;
  });

  protected readonly floor = Math.floor;

  protected bulkNumber(value: number, digits: number): number {
    return Number(value.toFixed(digits));
  }

  protected readonly onlineLabel = computed(() => {
    const trade = this.active()?.filters.trade;
    if (!trade) return '';
    if (trade.offline) return t('Offline');
    if (this.activeTab() !== 'bulk' && trade.merchantOnly) return tr('Instant');
    return t('Online');
  });

  /** "Instant" is the trade site's and APT's "Merchant Only"; the panel has no room for that. */
  protected readonly onlineTitle = computed(() => (this.onlineLabel() === tr('Instant') ? t('online_filter.merchant_toggle') : this.onlineLabel()));

  /** The price currency button: "≈ chaos" for any (the site's "Chaos Orb Equivalent"), else the currencies' icons. */
  protected readonly currencyIcons = computed(() => {
    const currency = this.active()?.filters.trade.currency ?? null;
    return currency == null ? null : currency === 'chaos_divine' ? ['chaos', 'divine'] : [currency];
  });

  protected readonly currencyTitle = computed(() => {
    const currency = this.active()?.filters.trade.currency ?? null;
    return (this.currencyOptions.find((option) => option.value === currency) ?? this.currencyOptions[0]).key;
  });

  protected readonly currencyWarning = computed(() => {
    const currency = this.active()?.filters.trade.currency;
    return Boolean(currency && currency !== 'chaos_divine');
  });

  protected toggleOnline(): void {
    this.currencyOpen.set(false);
    this.onlineOpen.update((open) => !open);
  }

  protected toggleCurrency(): void {
    this.onlineOpen.set(false);
    this.currencyOpen.update((open) => !open);
  }

  protected readonly onlineWarning = computed(() => {
    const trade = this.active()?.filters.trade;
    return Boolean(trade && trade.listed && ['1day', '3days', '1week'].includes(trade.listed));
  });

  protected readonly listedOptions: Array<{ value: string | null; key: string }> = [
    { value: null, key: 'online_filter.listed_any_time' },
    { value: '1day', key: 'online_filter.listed_1day' },
    { value: '3days', key: 'online_filter.listed_3days' },
    { value: '1week', key: 'online_filter.listed_1week' },
    { value: '2weeks', key: 'online_filter.listed_2weeks' },
    { value: '1month', key: 'online_filter.listed_1month' },
    { value: '2months', key: 'online_filter.listed_2months' },
  ];

  protected readonly currencyOptions: Array<{ value: string | null; key: string }> = [
    { value: null, key: 'online_filter.currency_any' },
    { value: 'chaos', key: 'online_filter.currency_only_chaos' },
    { value: 'divine', key: 'online_filter.currency_only_div' },
    { value: 'chaos_divine', key: 'online_filter.currency_chaos_div' },
    // Price of Exile: the trade site sorts mixed currencies by its own rates, which can put mirror
    // listings before cheaper divine ones (owner, 30.11.2026); this keeps only mirror prices.
    { value: 'mirror', key: 'online_filter.currency_only_mirror' },
  ];

  protected setOffline(): void {
    const trade = this.active()!.filters.trade;
    // APT: offline sellers come with "listed in the last 2 months".
    if (this.activeTab() !== 'bulk') trade.listed = trade.offline ? null : '2months';
    this.toggleOffline();
  }

  protected setListed(value: string | null): void {
    this.active()!.filters.trade.listed = value;
    this.markChanged(false);
    this.runSearchSoon();
  }

  protected setCurrency(value: string | null): void {
    this.active()!.filters.trade.currency = value;
    this.markChanged(false);
    this.runSearchSoon();
  }

  // Stack value (APT `StackValue.vue`)

  protected readonly stackValue = computed(() => {
    const filters = this.active()?.filters;
    const chaos = this.ninja()?.price?.chaos;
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

  // Rate limiting tab (APT `RateLimiterState.vue`)

  protected readonly rateLimits = computed(() => {
    RATE_LIMIT_RULES_REVISION();
    const policies = [
      { policy: 'trade-search-request-limit', rules: RATE_LIMIT_RULES.SEARCH },
      { policy: 'trade-exchange-request-limit', rules: RATE_LIMIT_RULES.EXCHANGE },
      { policy: 'trade-fetch-request-limit', rules: RATE_LIMIT_RULES.FETCH },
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

  protected readonly isLimited = computed(() => this.rateLimits().some((limit) => limit.hasQueue));
}
