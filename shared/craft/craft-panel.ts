import { Component, computed, DestroyRef, effect, ElementRef, inject, input, linkedSignal, signal, viewChild } from '@angular/core';
import { ITEM_BY_TRANSLATED } from '@/assets/data';
import { ItemRarity, type ParsedItem } from '@/parser';
import { POEDB_SITE } from '@game/constants';
import { affixLimit, craftPageNames, isFinished, itemHas, lacksModDetails, SOURCE_RULES } from '@game/core/craft-pages';
import { settings } from '@game/core/settings';
import { host } from '@game/host';
import { tr, TrPipe } from '../core/i18n';
import type { CraftMod, Side } from './page';
import { bestWay, craftRows, extraAffixes, findMod, itemAffixes, leaving, reachable, sameMod, standsInWay, statRows, weigh, type CraftItem, type CraftRow, type Placed, type StatRow } from './pool';
import { loadCraftPage, type LoadedPage } from './source';

const BASE = 'normal';

/** Our own names of the sources; the others keep the page's title (an item's name, in the game language). */
const SECTION_TITLES: Record<string, string> = {
  normal: 'Base modifiers',
  essence: 'Essences',
  perfect_essence: 'Perfect essences and alloys',
  desecrated: 'Desecration',
  liquid: 'Liquid emotions',
  breach_minion: 'Genesis Tree: minions',
  breach_caster: 'Genesis Tree: casters',
  shaper: 'Shaper',
  elder: 'Elder',
  crusader: 'Crusader',
  redeemer: 'Redeemer',
  hunter: 'Hunter',
  warlord: 'Warlord',
  delve: 'Fossils',
  incursion: 'Incursion',
  veiled: 'Veiled',
  master: 'Bench',
  bestiary: 'Beasts',
  sentinel: 'Recombinator',
};

/** Next to a row there is little room. */
const SHORT_TITLES: Record<string, string> = { normal: 'Base', breach_minion: 'minions', breach_caster: 'casters', perfect_essence: 'Perfect essences' };

/** Sources that share a group of the list; its rows say which of them it is. */
const GROUPS: Record<string, { title: string; sections: readonly string[] }> = {
  genesis: { title: 'Genesis Tree', sections: ['breach_minion', 'breach_caster'] },
  influence: { title: 'Influences', sections: ['shaper', 'elder', 'crusader', 'redeemer', 'hunter', 'warlord'] },
  other: { title: 'Other sources', sections: ['incursion', 'sentinel', 'infamous', 'haunted', 'rotmother', 'warbands'] },
};
/** What a player reaches for first; a source that is not here comes after the others. */
const GROUP_ORDER = ['normal', 'master', 'essence', 'veiled', 'bestiary', 'delve', 'influence', 'other'];
/** Of a group itself: that group. */
const groupOf = (section: string) => Object.keys(GROUPS).find((id) => GROUPS[id].sections.includes(section)) ?? section;

const canCome = ({ state }: CraftRow) => state.kind === 'free' || state.kind === 'reroll';
const place = (group: string) => (GROUP_ORDER.includes(group) ? GROUP_ORDER.indexOf(group) : GROUP_ORDER.length);

/** A source next to a row: its picture, or its name when it has none. */
interface SourceMark {
  key: string;
  section: string;
  label: string;
  icon: string | null;
  /** Can still give it. */
  open: boolean;
}

/** A line of the list. */
interface ListRow {
  stat: StatRow;
  /** The source whose numbers it shows. */
  way: CraftRow;
  marks: SourceMark[];
  /** What the line says, made once: the list is long, and it is drawn again for each line the pointer passes. */
  text: string;
  source: string | null;
  icon: string | null;
  title: string;
  blocked: string | null;
  can: boolean;
  /** The line cut at its numbers: they are what one looks for. */
  parts: ReadonlyArray<{ text: string; number: boolean }>;
  tags: ReadonlyArray<{ text: string; color: string | null }>;
  tiers: readonly TierCell[];
  /** Its tiers are told by the item level; not when their maker says which one it is. */
  leveled: boolean;
  /** How often it comes on this item against the others, null when the site does not know. */
  weight: string | null;
  weightTitle: string;
  /** It takes a modifier of the item off. */
  swaps: boolean;
}

/** A tier of a line: the item level it needs. */
interface TierCell {
  label: string;
  title: string;
  /** The item's level is enough. */
  open: boolean;
  /** The item has it. */
  on: boolean;
  /** The line's numbers are of this one. */
  shown: boolean;
}

/** The colours of the game for what the tags name, in both game languages. */
const TAG_COLORS: Record<string, string> = {
  Fire: '#e8794f', Огонь: '#e8794f', Cold: '#6fb7e8', Холод: '#6fb7e8', Lightning: '#e6cf5a', Молния: '#e6cf5a', Chaos: '#cf7fc4', Хаос: '#cf7fc4',
  Life: '#e06666', Здоровье: '#e06666', Mana: '#7f9cf0', Мана: '#7f9cf0', Speed: '#8fd18a', Скорость: '#8fd18a',
};

/** "+(20–29)% to …": the numbers with their sign, range and percent. */
const NUMBERS = /([+-]?(?:\d[\d.,]*(?:\([^)]*\))?|\([^)]*\d[^)]*\))%?)/;

/** Lines are not marked under a list that moves: that made it scroll in steps. */
const SCROLL_REST_MS = 120;

/** Rows of one side under a heading. */
interface ListGroup {
  id: string;
  /** None for the ordinary mods of the merged list, and under the heading of a block. */
  title: string | null;
  rows: ListRow[];
  free: number;
  total: number;
  open: boolean;
}

/** Prefixes and suffixes side by side: a source of its own, or the whole merged list, without a heading. */
interface ListBlock {
  id: string;
  title: string | null;
  free: number;
  total: number;
  open: boolean;
  /** How the source works. */
  note: string | null;
  columns: ListGroup[][];
}

/** By source, a block for each as on PoEDB, or by modifier, one line with everything that gives it. */
type CraftView = 'source' | 'modifier';
const VIEW_KEY = 'craft-view';
function storedView(): CraftView {
  try {
    return localStorage.getItem(VIEW_KEY) === 'modifier' ? 'modifier' : 'source';
  } catch {
    return 'source';
  }
}
const view = signal<CraftView>(storedView());

/** Kept while the app runs. */
const onlyPossible = signal(false);
/** Groups the player opened or closed. */
const switched = signal<ReadonlyMap<string, boolean>>(new Map());

/**
 * The craft helper: the prefixes and suffixes the item's kind can have, by source or by modifier, with what the
 * item has marked and what it can no longer get struck out. "+" tries a mod on, "×" takes one off. All of it is in
 * one list, so that what a mod closes elsewhere is seen: the line under the pointer, or the picked one, marks them.
 */
@Component({
  selector: 'app-craft-panel',
  imports: [TrPipe],
  templateUrl: './craft-panel.html',
  host: { class: 'flex min-h-0 flex-1 flex-col' },
})
export class CraftPanel {
  readonly item = input.required<ParsedItem>();
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly loaded = signal<LoadedPage | null>(null);
  protected readonly failed = signal(false);
  protected readonly onlyPossible = onlyPossible;
  protected readonly site = new URL(POEDB_SITE).hostname;

  private readonly lang = computed(() => settings().language);
  /** What was tried on is of this item and in this language. */
  private readonly subject = computed(() => ({ item: this.item(), lang: this.lang() }));
  protected readonly planned = linkedSignal<object, CraftMod[]>({ source: this.subject, computation: () => [] });
  protected readonly removed = linkedSignal<object, ReadonlySet<string>>({ source: this.subject, computation: () => new Set() });
  /** To be tried on once it is said which modifier of the item goes for it. */
  protected readonly waiting = linkedSignal<object, CraftMod | null>({ source: this.subject, computation: () => null });

  /** Nothing can be added, or it cannot be told what can. */
  protected readonly locked = computed(() => {
    const item = this.item();
    if (item.isCorrupted) return 'Corrupted: its modifiers can no longer be crafted on.';
    if (item.isMirrored) return 'Mirrored: its modifiers can no longer be crafted on.';
    if (isFinished(item)) return 'Its modifiers can no longer be changed.';
    if (item.isUnidentified) return 'Unidentified: what it has, and so what it can still get, is not known.';
    if (lacksModDetails(item)) return 'Copied without its mod details: what it has, and so what it can still get, is not known.';
    return null;
  });

  protected readonly unknown = computed(() => Boolean(this.item().isUnidentified) || lacksModDetails(this.item()));

  private readonly own = computed<Placed[]>(() => {
    const page = this.loaded()?.page;
    if (!page) return [];
    return itemAffixes(this.item().rawText).map((affix, i) => ({
      key: `own-${i}`,
      side: affix.side,
      text: affix.text || affix.name || tr('Not revealed yet'),
      mod: findMod(page, affix),
      planned: false,
      crafted: affix.crafted,
      desecrated: affix.desecrated,
      fractured: affix.fractured,
    }));
  });
  protected readonly placed = computed<Placed[]>(() => {
    const page = this.loaded()?.page;
    if (!page) return [];
    return [
      ...this.own().filter(({ key }) => !this.removed().has(key)),
      // The site's page may have come after the mod was tried on.
      ...this.planned().map((mod, i) => ({ key: `plan-${i}`, side: mod.side, text: mod.text, mod: sameMod(page, mod) ?? mod, planned: true })),
    ];
  });
  protected readonly changed = computed(() => this.planned().length > 0 || this.removed().size > 0 || this.asRare());

  protected readonly limits = computed<Record<Side, number>>(() => {
    const limit = affixLimit(this.item());
    const { rawText } = this.item();
    // "+1 Suffix Modifier allowed" may be taken off or tried on as well.
    const changes = [
      ...this.own().filter(({ key }) => this.removed().has(key)).map(({ text }) => ({ text, sign: -1 })),
      ...this.planned().map(({ text }) => ({ text, sign: 1 })),
    ].map(({ text, sign }) => ({ extra: extraAffixes(text), sign }));
    const most = (side: Side) => {
      const known = limit + extraAffixes(rawText)[side];
      // An item that has more than we know of (a new league's rule) can have that many.
      const whole = Math.max(known, this.own().filter((mod) => mod.side === side).length);
      return changes.reduce((sum, { extra, sign }) => sum + sign * extra[side], whole);
    };
    return { 1: most(1), 2: most(2) };
  });

  /** The mods one of which goes for the one that waits. */
  protected readonly leaving = computed(() => new Set(this.leavingFor(this.waiting()).map(({ key }) => key)));
  private leavingFor(mod: CraftMod | null): Placed[] {
    return mod ? leaving(this.placed(), mod, { limits: this.limits(), rules: SOURCE_RULES }) : [];
  }

  protected readonly sides = computed(() =>
    ([1, 2] as const).map((side) => {
      const mods = this.placed().filter((mod) => mod.side === side);
      const limit = this.limits()[side];
      return {
        side,
        title: side === 1 ? 'Prefixes' : 'Suffixes',
        mods,
        taken: mods.length,
        limit,
        left: Math.max(0, limit - mods.length),
        empty: Array.from({ length: Math.max(0, limit - mods.length) }, (_, i) => i),
        /** Only after taking off what gave it more places. */
        over: mods.length > limit,
      };
    }),
  );

  /** The player plans the item as if it were rare already. */
  protected readonly asRare = linkedSignal<ParsedItem, boolean>({ source: this.item, computation: () => false });
  /** Not rare on its own: a magic item takes one of each side, and some sources ask for a rare one. */
  protected readonly toBeRare = computed(() =>
    this.item().rarity === ItemRarity.Rare || affixLimit(this.item()) === 1 || this.locked() !== null ? null : this.rare() ? 'rare' : 'magic',
  );
  /** Everything of its own was rolled away by what was tried on. */
  protected readonly rerolled = computed(() => this.planned().some(({ section }) => SOURCE_RULES[section]?.rerolls) && this.own().some(({ fractured }) => !fractured));
  private readonly rare = computed(
    () =>
      this.item().rarity === ItemRarity.Rare ||
      this.asRare() ||
      this.planned().some(({ section }) => SOURCE_RULES[section]?.magicOnly || SOURCE_RULES[section]?.removes || SOURCE_RULES[section]?.rerolls) ||
      this.sides().some(({ taken }) => taken > 1),
  );
  private readonly craftItem = computed<CraftItem>(() => ({
    limits: this.limits(),
    itemLevel: this.item().itemLevel ?? 100,
    rare: this.rare(),
    has: itemHas(this.item()),
    locked: this.locked() !== null,
    rules: SOURCE_RULES,
  }));

  protected readonly view = view.asReadonly();
  protected readonly VIEWS: ReadonlyArray<{ id: CraftView; label: string; title: string }> = [
    { id: 'source', label: 'By source', title: 'What each source can give, as on PoEDB' },
    { id: 'modifier', label: 'By modifier', title: 'One line for a modifier, with everything that gives it' },
  ];
  private readonly ways = computed<CraftRow[]>(() => {
    const page = this.loaded()?.page;
    return page ? craftRows(page, this.placed(), this.craftItem()) : [];
  });
  /** Every way to each stat, whatever the view. */
  private readonly merged = computed(() => statRows(this.ways()));
  /** The lines of the list: by source each way is one of its own. */
  private readonly stats = computed<StatRow[]>(() =>
    view() === 'modifier' ? this.merged() : this.ways().map((way) => ({ key: way.key, side: way.side, ways: [way], main: way })),
  );
  private readonly titles = computed(
    () => new Map((this.loaded()?.page.sections ?? []).map(({ id, title }) => [id, SECTION_TITLES[id] ? tr(SECTION_TITLES[id]) : title])),
  );

  /** The sources to choose from, with how many stats each can still add. */
  protected readonly sourceList = computed(() =>
    [...this.titles()].map(([id, title]) => ({
      id,
      title,
      free: this.merged().filter(({ ways }) => ways.some((way) => way.section === id && canCome(way))).length,
    })),
  );
  private readonly pickedSource = linkedSignal<ParsedItem, string | null>({ source: this.item, computation: () => null });
  protected readonly source = computed(() => this.sourceList().find(({ id }) => id === this.pickedSource()) ?? null);
  protected readonly menu = linkedSignal<ParsedItem, boolean>({ source: this.item, computation: () => false });

  protected readonly query = linkedSignal<ParsedItem, string>({ source: this.item, computation: () => '' });
  private readonly words = computed(() => this.query().toLowerCase().split(/\s+/).filter(Boolean));

  /** The lines the search and the source leave, by side. */
  private readonly found = computed<Array<{ stat: StatRow; way: CraftRow }>>(() => {
    const words = this.words();
    const source = this.source()?.id;
    const hit = ({ ways }: StatRow) => {
      const text = ways
        .flatMap(({ section, tiers }) => [this.titles().get(section), ...tiers.map((mod) => `${mod.text} ${mod.source ?? ''} ${mod.tags?.join(' ') ?? ''}`)])
        .join('\n')
        .toLowerCase();
      return words.every((word) => text.includes(word));
    };
    return this.stats().flatMap((stat) => {
      const way = source ? bestWay(stat.ways.filter(({ section }) => section === source)) : stat.main;
      return way && (!words.length || hit(stat)) ? [{ stat, way }] : [];
    });
  });
  /** With a source or a search every heading is open. */
  protected readonly narrowed = computed(() => this.source() !== null || this.words().length > 0);

  private group(id: string, title: string | null, lines: Array<{ stat: StatRow; way: CraftRow }>): ListGroup {
    const shown = onlyPossible() ? lines.filter(({ stat, way: line }) => (this.source() ? [line] : stat.ways).some((way) => canCome(way) || way.state.kind === 'on')) : lines;
    return {
      id,
      title,
      rows: shown.map(({ stat, way }) => this.row(stat, way, id)),
      free: lines.filter(({ way }) => canCome(way)).length,
      total: lines.length,
      open: title === null || this.narrowed() || this.isOpen(id),
    };
  }

  private row(stat: StatRow, way: CraftRow, group: string): ListRow {
    const { state } = way;
    const source = way.tiers[way.best].source ?? null;
    return {
      stat,
      way,
      marks: this.marks(stat, way, group),
      text: this.textOf(way),
      source,
      icon: source && this.icon(source),
      title: this.why(way) ?? tr('What it is, what gives it and what it closes'),
      blocked: state.kind === 'blocked' ? tr('Blocked by: {0}', this.oneLine(state.by)) : null,
      can: canCome(way),
      parts: this.textOf(way).split(NUMBERS).map((text, i) => ({ text, number: i % 2 === 1 })).filter(({ text }) => text),
      tags: (way.tiers[way.best].tags ?? []).map((text) => ({ text, color: TAG_COLORS[text] ?? null })),
      tiers: this.tierCells(way),
      leveled: !SOURCE_RULES[way.section]?.certain,
      ...this.weightOf(way),
      swaps: state.kind === 'free' && this.leavingFor(way.tiers[way.best]).length > 0,
    };
  }

  /** Before the levels: "ilvl". */
  protected readonly levelWord = computed(() => tr('ilvl {0}', '').trim());
  /** Every tier, the best first: what the item's level is too low for is struck out. */
  private tierCells(way: CraftRow): TierCell[] {
    // Its maker says which one it is: the item's level has no part in it.
    const certain = Boolean(SOURCE_RULES[way.section]?.certain);
    return way.tiers.map((mod, i) => ({
      label: certain ? `T${i + 1}` : String(mod.level),
      title: [
        `T${i + 1}${mod.name ? ` "${mod.name}"` : mod.source ? ` · ${mod.source}` : ''}`,
        ...(certain ? [] : [tr('ilvl {0}', mod.level) + (this.canReach(mod) ? '' : ` · ${tr('the item level is too low')}`)]),
        this.shown(mod.text),
        ...(mod.weight ? [tr('Weight {0}', mod.weight)] : []),
      ].join('\n'),
      open: this.canReach(mod),
      on: way.state.kind === 'on' && i === way.best,
      shown: i === way.best && way.tiers.length > 1,
    }));
  }

  /** Of each source and side: the weight of all that can still come, NaN when the site does not know it of one of them. */
  private readonly weights = computed(() => {
    const sums = new Map<string, number>();
    for (const way of this.ways()) if (canCome(way)) sums.set(`${way.section}|${way.side}`, (sums.get(`${way.section}|${way.side}`) ?? 0) + (weigh(way.tiers, this.craftItem()) || NaN));
    return sums;
  });
  private weightOf(way: CraftRow): { weight: string | null; weightTitle: string } {
    const weight = weigh(way.tiers, this.craftItem());
    if (!weight) return { weight: null, weightTitle: '' };
    const all = this.weights().get(`${way.section}|${way.side}`);
    const share = canCome(way) && all ? (100 * weight) / all : null;
    return {
      weight: String(weight),
      weightTitle:
        tr('Weight: how often it comes against the others, all tiers this item level allows together.') +
        (share === null ? '' : `\n${way.side === 1 ? tr('About {0}% of the prefixes this source can still give.', share.toFixed(1)) : tr('About {0}% of the suffixes this source can still give.', share.toFixed(1))}`),
    };
  }

  protected readonly blocks = computed<ListBlock[]>(() => (view() === 'source' ? this.bySource() : [this.byModifier()]).filter(({ columns }) => columns.some((groups) => groups.some(({ rows }) => rows.length))));

  /** In the order of the page. */
  private bySource(): ListBlock[] {
    return [...this.titles()].map(([id, title]) => {
      const lines = this.found().filter(({ way }) => way.section === id);
      const columns = ([1, 2] as const).map((side) => [this.group(id, null, lines.filter(({ stat }) => stat.side === side))]);
      const count = (of: 'free' | 'total') => columns.reduce((sum, [group]) => sum + group[of], 0);
      return { id, title, free: count('free'), total: count('total'), open: this.narrowed() || this.isOpen(id), note: this.blockNote(id), columns };
    });
  }

  /** The ordinary mods first and then what only another source gives. */
  private byModifier(): ListBlock {
    const source = this.source()?.id;
    const columns = ([1, 2] as const).map((side) => {
      const groups = new Map<string, Array<{ stat: StatRow; way: CraftRow }>>();
      for (const line of this.found()) {
        if (line.stat.side !== side) continue;
        // By its sources, not by the shown one: a row does not move when the item changes.
        const id = source ? groupOf(source) : line.stat.ways.map(({ section }) => groupOf(section)).reduce((a, b) => (place(b) < place(a) ? b : a));
        groups.set(id, [...(groups.get(id) ?? []), line]);
      }
      return [...groups]
        .sort(([a], [b]) => place(a) - place(b))
        .map(([id, lines]) => this.group(id, id === BASE ? null : GROUPS[id] ? tr(GROUPS[id].title) : this.titles().get(id)!, lines));
    });
    return { id: 'all', title: null, free: 0, total: 0, open: true, note: null, columns };
  }

  /** The line whose details are open. */
  private readonly pickedKey = linkedSignal<ParsedItem, string | null>({ source: this.item, computation: () => null });
  private readonly pointedKey = linkedSignal<object, string | null>({ source: this.subject, computation: () => null });
  protected readonly picked = computed(() => {
    const stat = this.stats().find(({ key }) => key === this.pickedKey());
    if (!stat) return null;
    const way = bestWay(stat.ways.filter(({ section }) => section === this.source()?.id)) ?? stat.main;
    const all = this.merged().find(({ ways }) => ways.some(({ key }) => key === way.key)) ?? stat;
    return { stat, way, ways: all.ways, reason: this.why(way), closes: this.met(stat) };
  });
  /** What the pointed line, or else the picked one, closes. */
  protected readonly rivals = computed(
    () => {
      const stat = this.stats().find(({ key }) => key === (this.pointedKey() ?? this.pickedKey()));
      return new Set(stat ? this.met(stat).map(({ key }) => key) : []);
    },
    // Most lines close nothing: then the list is not drawn again.
    { equal: (a, b) => a.size === b.size && [...a].every((key) => b.has(key)) },
  );
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('search');

  constructor() {
    this.watchPointer();
    effect((onCleanup) => {
      const item = this.item();
      const lang = this.lang();
      let current = true;
      onCleanup(() => (current = false));
      this.loaded.set(null);
      this.failed.set(false);
      loadCraftPage(craftPageNames(item), lang, (page) => {
        if (current) this.loaded.set(page);
      })
        .then((known) => {
          if (current && !known) this.failed.set(true);
        })
        .catch((e) => {
          console.error('Craft helper', e);
          if (current) this.failed.set(true);
        });
    });
  }

  /** Of a source or a group of them. */
  private isOpen(id: string): boolean {
    const has = itemHas(this.item());
    // Closed to begin with: what comes only with an item, and what needs an influence or a rune this one has not got.
    // Not what the player's own choice closes: that is to be seen.
    const usable = (section: string) => {
      const rule = SOURCE_RULES[section];
      return rule !== undefined && !rule.born && (!rule.needs || has.includes(rule.needs));
    };
    return switched().get(id) ?? (GROUPS[id]?.sections ?? [id]).some(usable);
  }

  /** The lines it keeps off the item. */
  private met(stat: StatRow): StatRow[] {
    const { tiers, best } = stat.main;
    return this.stats().filter((other) => other !== stat && other.ways.some((way) => standsInWay(tiers[best], way.tiers)));
  }

  private marks(stat: StatRow, shown: CraftRow, group: string): SourceMark[] {
    return stat.ways
      .filter((way) => way.section !== group && (way !== shown || !way.tiers[way.best].source))
      .map((way) => {
        const source = way.tiers[way.best].source;
        return {
          key: way.key,
          section: way.section,
          label: source ?? (SHORT_TITLES[way.section] ? tr(SHORT_TITLES[way.section]) : this.titles().get(way.section)!),
          icon: source ? this.icon(source) : null,
          open: canCome(way) || way.state.kind === 'on',
        };
      })
      // A name takes the place of the mod's own text: only while it is of use, or where the heading is of several.
      .filter(({ key, icon, open }) => icon || open || (key === shown.key && GROUPS[group]));
  }

  protected searchKey(event: KeyboardEvent): void {
    // Not selected natively in the popup (see NumInput).
    if ((event.ctrlKey || event.metaKey) && event.code === 'KeyA') {
      event.preventDefault();
      this.field()?.nativeElement.select();
    }
  }

  protected setView(next: CraftView): void {
    this.pickedKey.set(null);
    this.pointedKey.set(null);
    view.set(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Until the app closes.
    }
  }

  protected toggleGroup(id: string): void {
    if (this.narrowed()) return;
    switched.update((groups) => new Map(groups).set(id, !this.isOpen(id)));
  }

  protected pickSource(id: string | null): void {
    this.pickedSource.set(id);
    this.menu.set(false);
  }

  /**
   * The line under the pointer, by listeners of our own: one in the template draws the whole list again for every line
   * that passes under the pointer, whatever it does.
   */
  private watchPointer(): void {
    let scrolledAt = 0;
    let rest: ReturnType<typeof setTimeout> | undefined;
    const point = (key: string | null): void => {
      clearTimeout(rest);
      const wait = scrolledAt + SCROLL_REST_MS - performance.now();
      if (wait > 0) rest = setTimeout(() => point(key), wait);
      else this.pointedKey.set(key);
    };
    const end = new AbortController();
    this.element.addEventListener('mouseover', (event) => point((event.target as Element).closest<HTMLElement>('[data-key]')?.dataset['key'] ?? null), { signal: end.signal });
    this.element.addEventListener('mouseleave', () => point(null), { signal: end.signal });
    // Of the list inside: scroll does not bubble.
    this.element.addEventListener('scroll', () => (scrolledAt = performance.now()), { capture: true, passive: true, signal: end.signal });
    inject(DestroyRef).onDestroy(() => {
      end.abort();
      clearTimeout(rest);
    });
  }

  protected pick(key: string | null): void {
    this.pickedKey.update((now) => (now === key ? null : key));
  }

  /** Of a mod that is not in the list there is nothing to tell. */
  protected pickPlaced(mod: Placed): void {
    const key = this.keyOf(mod);
    if (key) this.pick(key);
  }

  /** Picks a line named in the details and brings it into view. */
  protected goTo(key: string): void {
    this.pickedKey.set(key);
    const find = () => this.blocks().find(({ columns }) => columns.some((groups) => groups.some(({ rows }) => rows.some(({ stat }) => stat.key === key))));
    if (!find()) {
      this.pickedSource.set(null);
      this.query.set('');
    }
    // Closed just now, most likely.
    if (!find()) onlyPossible.set(false);
    const holder = find();
    const group = holder?.columns.flat().find(({ rows }) => rows.some(({ stat }) => stat.key === key));
    for (const closed of [holder, group]) if (closed && !closed.open) switched.update((groups) => new Map(groups).set(closed.id, true));
    setTimeout(() => [...this.element.querySelectorAll<HTMLElement>('[data-test=craft-row]')].find((row) => row.dataset['key'] === key)?.scrollIntoView({ block: 'center' }));
  }

  /** The line of a mod the item has. */
  protected keyOf(placed: Placed): string | null {
    const { mod } = placed;
    return (mod && this.stats().find(({ ways }) => ways.some(({ tiers }) => tiers.includes(mod)))?.key) ?? null;
  }

  /** The popup has no keyboard until it asks for it (see NumInput). */
  protected takeKeyboard(event: MouseEvent): void {
    const field = this.field()?.nativeElement;
    if (!field || (document.activeElement === field && document.hasFocus())) return;
    event.preventDefault();
    void host.popupFocusInput().then((focused) => {
      if (!focused) return;
      field.focus();
      // WebView2 moves focus around while the window activates: put it back once settled.
      setTimeout(() => document.activeElement !== field && field.focus(), 50);
    });
  }

  protected add(stat: StatRow, way: CraftRow): void {
    const mod = way.tiers[way.best];
    this.waiting.set(null);
    if (SOURCE_RULES[way.section]?.rerolls) {
      this.removed.set(new Set(this.own().filter(({ fractured }) => !fractured).map(({ key }) => key)));
      this.planned.set([mod]);
    } else if (this.leavingFor(mod).length) {
      this.waiting.set(mod);
    } else {
      this.planned.update((mods) => [...mods, mod]);
    }
    // What it closes is marked and named.
    this.pickedKey.set(stat.ways.includes(way) ? stat.key : way.key);
  }

  /** The modifier that goes for the one that waits was named. */
  protected swap(goes: Placed): void {
    const mod = this.waiting();
    if (!mod) return;
    this.waiting.set(null);
    this.pointedKey.set(null);
    this.drop(goes);
    this.planned.update((mods) => [...mods, mod]);
  }

  private drop(mod: Placed): void {
    if (mod.planned) this.planned.update((mods) => mods.filter((_, i) => `plan-${i}` !== mod.key));
    else this.removed.update((keys) => new Set(keys).add(mod.key));
  }

  protected take(mod: Placed): void {
    this.waiting.set(null);
    // The line under the pointer goes away without a mouseleave.
    this.pointedKey.set(null);
    // The item's own mods made room for it, and what was tried on after it was for an item without them.
    if (mod.planned && mod.mod && SOURCE_RULES[mod.mod.section]?.rerolls) this.reset();
    else this.drop(mod);
  }

  protected reset(): void {
    this.waiting.set(null);
    this.asRare.set(false);
    this.pointedKey.set(null);
    this.planned.set([]);
    this.removed.set(new Set());
  }

  /** Why the row cannot be added; null when it can. */
  protected why(row: CraftRow): string | null {
    const { state } = row;
    switch (state.kind) {
      case 'blocked':
        return tr('Blocked by: {0}', this.oneLine(state.by));
      case 'level':
        return tr('Needs item level {0}', state.needs);
      case 'full':
        return row.side === 1 ? tr('Every prefix is taken') : tr('Every suffix is taken');
      case 'rare':
        return tr('Only a magic item takes it');
      case 'early':
        return tr('Only a rare item takes it');
      case 'needs':
        return this.note(row.section) ?? tr('Needs: {0}', this.titles().get(row.section)!);
      case 'born':
        return this.note(row.section) ?? tr('Comes with the item, nothing adds it');
      case 'single':
        return tr('Has one of this source already: an item takes one');
      case 'locked':
        return tr(this.locked()!);
      case 'reroll':
        return this.note(row.section);
      default:
        return null;
    }
  }

  protected readonly canCome = canCome;

  /** The line's text: with the item's own roll when the item has it. */
  protected textOf(way: CraftRow): string {
    const own = way.state.kind === 'on' && this.placed().find(({ mod }) => mod && way.tiers.includes(mod));
    return this.shown(own ? own.text : way.tiers[way.best].text);
  }

  protected oneLine(text: string): string {
    return this.shown(text).replaceAll('\n', ' · ');
  }

  /** The numbers of a tier alone: its text is the line's. */
  protected numbers(text: string): string {
    const found = text.match(/[+-]?(?:\(\s*[+-]?[\d.,]+\s*-\s*[+-]?[\d.,]+\s*\)|\d+(?:[.,]\d+)?)%?/g);
    return this.shown(found?.join(' / ') ?? text);
  }

  /** What to say of a way that is open or on the item: what a source needs is there then. */
  protected use(way: CraftRow): string | null {
    return SOURCE_RULES[way.section]?.needs ? null : this.note(way.section);
  }

  /** How the source works, in its heading. */
  private blockNote(id: string): string | null {
    return this.note(id) ?? (SOURCE_RULES[id]?.born ? tr('Comes with the item, nothing adds it') : null);
  }

  private note(section: string): string | null {
    const note = SOURCE_RULES[section]?.note;
    return note ? tr(note) : null;
  }

  protected sectionTitle(section: string): string {
    return this.titles().get(section)!;
  }

  /** "(25-34)" with a dash that is no minus; "(-25--15)" would not be readable. */
  protected shown(text: string): string {
    return text.replace(/(\d)-(?=-\d)/g, '$1 – ').replace(/(\d)-(?=\d)/g, '$1–');
  }

  protected canReach(mod: CraftMod): boolean {
    return reachable(mod, this.craftItem());
  }

  /** The picture of an essence or an emotion, when the game data has it. */
  protected icon(source: string): string | null {
    const icon = ITEM_BY_TRANSLATED('ITEM', source)?.[0]?.icon;
    return icon && !icon.includes('%NOT_FOUND%') ? icon : null;
  }
}
