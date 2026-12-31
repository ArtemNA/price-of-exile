import { Component, computed, effect, ElementRef, inject, input, linkedSignal, signal, viewChild } from '@angular/core';
import { ITEM_BY_TRANSLATED } from '@/assets/data';
import { ItemRarity, type ParsedItem } from '@/parser';
import { POEDB_SITE } from '@game/constants';
import { affixLimit, craftPageNames, isFinished, itemHas, lacksModDetails, SOURCE_RULES } from '@game/core/craft-pages';
import { settings } from '@game/core/settings';
import { host } from '@game/host';
import { tr, TrPipe } from '../core/i18n';
import type { CraftMod, Side } from './page';
import { bestWay, craftRows, extraAffixes, findMod, itemAffixes, reachable, sameMod, standsInWay, statRows, type CraftItem, type CraftRow, type Placed, type StatRow } from './pool';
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
}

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
  protected readonly changed = computed(() => this.planned().length > 0 || this.removed().size > 0);

  protected readonly limits = computed<Record<Side, number>>(() => {
    const limit = affixLimit(this.item());
    const { rawText } = this.item();
    // "+1 Suffix Modifier allowed" may be taken off or tried on as well.
    const changes = [
      ...this.own().filter(({ key }) => this.removed().has(key)).map(({ text }) => ({ text, sign: -1 })),
      ...this.planned().map(({ text }) => ({ text, sign: 1 })),
    ].map(({ text, sign }) => ({ extra: extraAffixes(text), sign }));
    const most = (side: Side) => {
      const own = this.placed().filter((mod) => mod.side === side && !mod.planned).length;
      // An item that has more than we know of (a new league's rule) can have that many.
      return Math.max(changes.reduce((sum, { extra, sign }) => sum + sign * extra[side], limit + extraAffixes(rawText)[side]), own);
    };
    return { 1: most(1), 2: most(2) };
  });

  /** What was tried on takes a modifier of the item away, and it was not said which. */
  protected readonly owes = computed(() => {
    const taking = this.planned().filter(({ section }) => SOURCE_RULES[section]?.removes === 'always').length;
    const over = ([1, 2] as const).some((side) => this.placed().filter((mod) => mod.side === side).length > this.limits()[side]);
    return (over && this.placed().some(({ fractured }) => !fractured)) || (taking > this.removed().size && this.placed().some(({ planned, fractured }) => !planned && !fractured));
  });

  protected readonly sides = computed(() =>
    ([1, 2] as const).map((side) => {
      const mods = this.placed().filter((mod) => mod.side === side);
      return { side, title: side === 1 ? 'Prefixes' : 'Suffixes', mods, taken: mods.length, limit: this.limits()[side] };
    }),
  );

  /** A magic item takes one of each side until it is rare. */
  protected readonly magic = computed(() => this.item().rarity === ItemRarity.Magic && !this.rare() && affixLimit(this.item()) > 1);
  private readonly rare = computed(
    () =>
      this.item().rarity === ItemRarity.Rare ||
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
  private readonly narrowed = computed(() => this.source() !== null || this.words().length > 0);

  private group(id: string, title: string | null, lines: Array<{ stat: StatRow; way: CraftRow }>): ListGroup {
    const shown = onlyPossible() ? lines.filter(({ stat, way: line }) => (this.source() ? [line] : stat.ways).some((way) => canCome(way) || way.state.kind === 'on')) : lines;
    return {
      id,
      title,
      rows: shown.map(({ stat, way }) => ({ stat, way, marks: this.marks(stat, way, id) })),
      free: lines.filter(({ way }) => canCome(way)).length,
      total: lines.length,
      open: title === null || this.narrowed() || this.isOpen(id),
    };
  }

  protected readonly blocks = computed<ListBlock[]>(() => (view() === 'source' ? this.bySource() : [this.byModifier()]).filter(({ columns }) => columns.some((groups) => groups.some(({ rows }) => rows.length))));

  /** In the order of the page. */
  private bySource(): ListBlock[] {
    return [...this.titles()].map(([id, title]) => {
      const lines = this.found().filter(({ way }) => way.section === id);
      const columns = ([1, 2] as const).map((side) => [this.group(id, null, lines.filter(({ stat }) => stat.side === side))]);
      const count = (of: 'free' | 'total') => columns.reduce((sum, [group]) => sum + group[of], 0);
      return { id, title, free: count('free'), total: count('total'), open: this.narrowed() || this.isOpen(id), columns };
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
    return { id: 'all', title: null, free: 0, total: 0, open: true, columns };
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
  protected readonly rivals = computed(() => {
    const stat = this.stats().find(({ key }) => key === (this.pointedKey() ?? this.pickedKey()));
    return new Set(stat ? this.met(stat).map(({ key }) => key) : []);
  });
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('search');

  constructor() {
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
    const group = groupOf(id);
    const has = itemHas(this.item());
    const needs = SOURCE_RULES[id]?.needs;
    // Closed to begin with: what cannot be added, and influences the item has not got.
    return switched().get(id) ?? (group !== 'other' && (group !== 'influence' || (needs ? has.includes(needs) : has.length > 0)));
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

  protected point(key: string | null): void {
    this.pointedKey.set(key);
  }

  protected pick(key: string | null): void {
    this.pickedKey.update((now) => (now === key ? null : key));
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
    setTimeout(() => [...this.element.querySelectorAll<HTMLElement>('[data-key]')].find((row) => row.dataset['key'] === key)?.scrollIntoView({ block: 'center' }));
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
    if (SOURCE_RULES[way.section]?.rerolls) {
      this.removed.set(new Set(this.own().filter(({ fractured }) => !fractured).map(({ key }) => key)));
      this.planned.set([mod]);
    } else {
      this.planned.update((mods) => [...mods, mod]);
    }
    // What it closes is marked and named.
    this.pickedKey.set(stat.ways.includes(way) ? stat.key : way.key);
  }

  protected take(mod: Placed): void {
    // The line under the pointer goes away without a mouseleave.
    this.pointedKey.set(null);
    // The item's own mods made room for it, and what was tried on after it was for an item without them.
    if (mod.planned && mod.mod && SOURCE_RULES[mod.mod.section]?.rerolls) this.reset();
    else if (mod.planned) this.planned.update((mods) => mods.filter((_, i) => `plan-${i}` !== mod.key));
    else this.removed.update((keys) => new Set(keys).add(mod.key));
  }

  protected reset(): void {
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
  protected blockNote(id: string): string | null {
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
