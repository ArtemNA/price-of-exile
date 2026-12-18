import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseClipboard, type ParsedItem } from '@/parser';
import { createPresets } from '../src/lib/apt/web/price-check/filters/create-presets';
import type { FilterPreset, StatFilter } from '../src/lib/apt/web/price-check/filters/interfaces';
import { cardLines, cardSections, type CardLine } from '../src/app/price-check/card-view';
import { activePreset, createItemPresets } from '../src/app/price-check/price-check';
import { cardProfile, sameSearch, usesSearchCard } from '../src/app/price-check/search-card';
import { loadGameDataFromDisk } from './game-data';
import * as items from './items';

beforeAll(loadGameDataFromDisk);

const ITEMS = 'tests/fixtures/items/';
const read = (name: string) => readFileSync(`${ITEMS}${name}.txt`, 'utf8');
const parse = (text: string): ParsedItem => parseClipboard(text)._unsafeUnwrap();
const presets = (text: string) => createItemPresets(parse(text), 'Standard');
const preset = (text: string, profile: 'quick' | 'exact' | 'base') => presets(text).presets.find((p) => p.id === `card.${profile}`)!;
const flat = (p: FilterPreset) => p.stats.filter((s): s is StatFilter => !s.group);
const on = (p: FilterPreset) => flat(p).filter((s) => !s.disabled);
const refs = (list: StatFilter[]) => list.map((s) => s.statRef).sort();
const find = (p: FilterPreset, ref: string, tag?: string) => flat(p).find((s) => s.statRef === ref && (!tag || s.tag === tag))!;
const lineRefs = (lines: CardLine[]) => lines.map((l) => l.filter.statRef);

const ELDER_BASE = `Item Class: Rings
Rarity: Normal
Opal Ring
--------
Item Level: 86
--------
{ Implicit Modifier — Damage, Elemental }
24(15-25)% increased Elemental Damage
--------
Elder Item
`;

/** Every equipment item of the fixtures: the files and the texts of items.ts. */
const equipment = (): Array<[string, string]> =>
  [
    ['elder base', ELDER_BASE],
    ...readdirSync(ITEMS).filter((file) => file !== 'broken.txt').map((file): [string, string] => [file, readFileSync(ITEMS + file, 'utf8')]),
    ...Object.entries(items).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  ].filter(([, text]) => usesSearchCard(parse(text)));

describe('Auto keeps the choice of filters of APT', () => {
  it('turns on what the Pseudo preset does, with the same bounds, on every item', () => {
    const list = equipment().filter(([, text]) => parse(text).rarity !== 'Normal');
    expect(list.length).toBeGreaterThanOrEqual(10);
    for (const [name, text] of list) {
      const item = parse(text);
      const opts = { league: 'Standard', merchantOnly: true, collapseListings: 'api', activateStockFilter: false, searchStatRange: 10, useEn: false, currency: null } as const;
      const apt = createPresets(item, opts).presets[0];
      const key = (s: StatFilter) => [s.tradeId[0], s.roll?.min, s.roll?.max, s.option?.value].join(' ');
      const total = (s: StatFilter) => s.tradeId[0] !== 'item.total_dps';
      expect(on(preset(text, 'quick')).filter(total).map(key).sort(), name).toEqual(on(apt).filter(total).map(key).sort());
    }
  });

  it('does not search the DPS total next to the physical DPS it is made of', () => {
    const quick = preset(read('rare-axe'), 'quick');
    expect(find(quick, 'Physical DPS: #').disabled).toBe(false);
    expect(find(quick, 'Total DPS: #').disabled).toBe(true);
  });

  it('keeps the DPS total of a weapon with neither part above two thirds', () => {
    const mixed = read('rare-axe').replace('Elemental Damage: 45-92', 'Elemental Damage: 300-500');
    const quick = preset(mixed, 'quick');
    expect(find(quick, 'Total DPS: #').disabled).toBe(false);
    expect(find(quick, 'Physical DPS: #').disabled).toBe(true);
  });
});

describe('every mod is a line', () => {
  it('keeps the local mods behind the DPS and says which property they are in', () => {
    const { shown } = cardLines(preset(read('rare-axe'), 'quick').stats, true);
    const note = (ref: string) => shown.find((l) => l.filter.statRef === ref)?.note;
    expect(note('#% increased Physical Damage')).toBe('pDPS');
    expect(note('Adds # to # Physical Damage')).toBe('pDPS');
    expect(note('Adds # to # Fire Damage')).toBe('eDPS');
    expect(note('#% increased Attack Speed')).toBe('APS');
    expect(note('#% increased Critical Strike Chance')).toBe('Crit');
  });

  it('shows each stat line of every item exactly once', () => {
    for (const [name, text] of equipment()) {
      const item = parse(text);
      const wanted = [...new Set(item.newMods.flatMap((mod) => mod.stats.map((s) => `${mod.info.type} ${s.stat.ref}`)))].sort();
      for (const p of createItemPresets(item, 'Standard').presets) {
        const mods = cardLines(p.stats, true).shown.filter((l) => l.section === 'explicit' || l.section === 'implicit');
        const got = mods.map((l) => `${l.filter.sources[0].modifier.info.type} ${l.filter.statRef}`).sort();
        expect(got, `${name} ${p.id}`).toEqual(wanted);
      }
    }
  });

  it('folds a total that only repeats one mod, and the other totals that are off', () => {
    const { shown, more } = cardLines(preset(read('rare-armour-fractured'), 'quick').stats, true);
    expect(lineRefs(shown)).toContain('+# to Strength');
    expect(lineRefs(more)).toContain('+# total to Strength');
    expect(more.find((l) => l.filter.statRef === '+# total to Strength')!.filter.hidden).toBe('card.hide_total_of_one_mod');
    // A total Auto searches is shown even when one mod makes it.
    expect(lineRefs(cardLines(preset(read('rare-amulet-anointed'), 'quick').stats, true).shown)).toContain('+# total maximum Life');
  });

  it('keeps a folded line in view once it is turned on, and a shown one after it is turned off', () => {
    const { stats } = preset(read('rare-armour-fractured'), 'quick');
    const first = cardLines(stats, true);
    const total = first.more.find((l) => l.filter.tag === 'pseudo')!.filter;
    const life = first.shown.find((l) => l.filter.statRef === '+# total maximum Life')!.filter;
    total.disabled = false;
    life.disabled = true;
    const shown = cardLines(stats, true).shown.map((l) => l.filter);
    expect(shown).toContain(total);
    expect(shown).toContain(life);
    total.disabled = true;
    expect(cardLines(stats, true).shown.map((l) => l.filter)).toContain(total);
  });

  it('parts the lines as the game does, prefixes before suffixes, with their tiers', () => {
    const { shown } = cardLines(preset(read('rare-amulet-anointed'), 'quick').stats, true);
    const sections = cardSections(shown);
    expect(sections.map((s) => s.kind)).toEqual(['implicit', 'explicit', 'sum']);
    expect(sections[0].lines.map((l) => l.tier)).toEqual(['', 'I']);
    expect(lineRefs(sections[0].lines)[0]).toMatch(/^Allocates/);
    expect(sections[1].lines.map((l) => l.tier)).toEqual(['P1', 'P1', 'P7', 'S2', 'S1', 'S']);
    // In the item's order: the gem levels, which APT keeps apart, stand between life and mana.
    expect(lineRefs(sections[1].lines).slice(0, 3)).toEqual(['+# to maximum Life', '+# to Level of all Skill Gems', '+# to maximum Mana']);
    const axe = cardSections(cardLines(preset(read('rare-axe'), 'quick').stats, true).shown).find((s) => s.kind === 'explicit')!;
    expect(axe.lines.map((l) => l.tier)).toEqual(['P1', 'P1', 'P5', 'S3', 'S2', 'S']);
    // A crafted prefix after the suffixes still stands with the prefixes.
    const crafted = read('rare-axe').replace('Master Crafted Suffix', 'Master Crafted Prefix');
    expect(cardSections(cardLines(preset(crafted, 'quick').stats, true).shown).find((s) => s.kind === 'explicit')!.lines.map((l) => l.tier)).toEqual(['P1', 'P1', 'P5', 'P', 'S3', 'S2']);
    expect(cardSections([], true).map((s) => s.kind)).toEqual(['explicit']);
  });
});

describe('fractured items', () => {
  const text = read('rare-armour-fractured');

  it('open on the crafting base with the fractured mod searched as fractured', () => {
    const p = presets(text);
    expect(p.active).toBe('card.base');
    const base = activePreset(p);
    expect(on(base).map((s) => [s.statRef, s.tag])).toEqual([['+# to maximum Life', 'fractured']]);
    expect(base.filters.itemLevel).toMatchObject({ value: 86, disabled: false });
    expect(base.filters.searchRelaxed?.disabled).toBe(true);
    expect(base.filters.rarity).toEqual({ value: 'nonunique', disabled: false });
  });

  it('show the fractured mod once, also after it is turned off', () => {
    const { stats } = preset(text, 'base');
    const life = () => cardLines(stats, true).shown.filter((l) => l.filter.statRef === '+# to maximum Life');
    expect(life()).toHaveLength(1);
    life()[0].filter.disabled = true;
    expect(life()).toHaveLength(1);
    expect(life()[0].filter.tag).toBe('fractured');
  });

  it('stay one line when F searches the mod as a regular one, on and off', () => {
    for (const profile of ['base', 'exact'] as const) {
      const { stats } = preset(text, profile);
      const life = () => cardLines(stats, true);
      const line = life().shown.find((l) => l.filter.statRef === '+# to maximum Life')!.filter;
      for (const tag of ['explicit', 'fractured', 'explicit'] as const) {
        line.tag = tag;
        for (const disabled of [false, true]) {
          line.disabled = disabled;
          const all = [...life().shown, ...life().more].filter((l) => l.filter.statRef === '+# to maximum Life');
          expect(all.map((l) => l.filter), `${profile} ${tag} ${disabled}`).toEqual([line]);
        }
      }
    }
  });

  it('search a corrupted one with every mod instead', () => {
    expect(presets(`${text}--------\nCorrupted\n`).active).toBe('card.exact');
  });
});

describe('which search an item opens on', () => {
  const active = (text: string) => cardProfile(presets(text).active);

  it('follows what can still happen to the item', () => {
    expect(active(read('rare-axe'))).toBe('quick');
    expect(active(read('magic-axe'))).toBe('quick');
    expect(active(read('rare-ring-corrupted'))).toBe('exact');
    expect(active(read('unique-sword'))).toBe('exact');
    expect(active(read('rare-axe').replace('Quality: +20%', 'Quality: +28%'))).toBe('base');
    expect(active('Item Class: Rings\nRarity: Normal\nOpal Ring\n--------\nItem Level: 84\n')).toBe('base');
  });

  it('searches a white base by its item level and influence, its implicit off', () => {
    const base = preset(ELDER_BASE, 'base');
    expect(on(base)).toEqual([]);
    expect(base.filters).toMatchObject({ itemLevel: { value: 86, disabled: false }, rarity: { value: 'normal' }, influences: [{ value: 'Elder', disabled: false }] });
  });

  it('leaves influenced items to APT', () => {
    expect(active(`${read('rare-axe')}--------\nShaper Item\n`)).toBe('quick');
  });

  it('keeps the presets of APT for maps, gems, currency and unidentified items', () => {
    for (const text of [items.RARE_MAP, items.GEM_ARC, items.CURRENCY_CHAOS, items.UNIDENTIFIED_CORRUPTED, items.MERCENARY_WARRANT]) {
      expect(cardProfile(presets(text).active)).toBeNull();
    }
  });
});

describe('All mods and the crafting base', () => {
  it('search every mod at its own value, without properties and totals', () => {
    const exact = preset(read('rare-ring-corrupted'), 'exact');
    expect(on(exact).map((s) => [s.statRef, s.roll?.min]).sort()).toEqual([
      ['+# to Dexterity', 21],
      ['+# to maximum Life', 68],
      ['+#% to Cold Resistance', 30],
      ['+#% to Fire Resistance', 42],
    ]);
    expect(exact.filters.corrupted).toMatchObject({ value: true, exact: true });
    expect(on(preset(read('rare-axe'), 'exact')).some((s) => s.tag === 'property' || s.tag === 'pseudo')).toBe(false);
  });

  it('take the better, lower mana costs too', () => {
    const ring = read('rare-ring-corrupted').replace('+21(18-22) to Dexterity', '-7(-8--5) to Total Mana Cost of Skills');
    expect(find(preset(ring, 'exact'), '+# to Total Mana Cost of Skills').roll).toMatchObject({ value: -7, min: undefined, max: -7 });
  });

  it('start a corrupted white base on corrupted ones', () => {
    expect(preset(`${ELDER_BASE}--------\nCorrupted\n`, 'base').filters.corrupted).toMatchObject({ value: true, exact: true });
  });

  it('include the crafted mod', () => {
    expect(refs(on(preset(read('rare-amulet-anointed'), 'exact')))).toContain('+#% to Cold and Lightning Resistances');
  });

  it('leave out the base implicit and the fixed mods of a unique', () => {
    expect(refs(on(preset(read('unique-sword'), 'exact')))).toEqual(['#% increased Attack Speed', '#% increased Physical Damage', '+# to maximum Life']);
  });

  it('leave out a fixed local mod of a unique', () => {
    const fixed = read('unique-sword').replace('431(400-500)%', '431%');
    expect(refs(on(preset(fixed, 'exact')))).toEqual(['#% increased Attack Speed', '+# to maximum Life']);
  });

  it('leave out the base implicit of a corrupted unique too', () => {
    const exact = preset(`${read('unique-sword')}--------\nCorrupted\n`, 'exact');
    expect(find(exact, '+#% to Global Critical Strike Multiplier', 'implicit').disabled).toBe(true);
  });

  it('turn no mod on for a base without fractured ones', () => {
    expect(on(preset(read('rare-axe'), 'base')).filter((s) => s.tag !== 'property')).toEqual([]);
    expect(on(preset(read('magic-axe'), 'base')).filter((s) => s.tag !== 'property')).toEqual([]);
  });

  it('are told apart from each other', () => {
    const p = presets(read('unique-sword'));
    expect(sameSearch(p.presets[0], p.presets[1])).toBe(false);
    expect(sameSearch(p.presets[0], presets(read('unique-sword')).presets[0])).toBe(true);
  });

  it('search the own rarity of a magic or rare item', () => {
    expect(preset(read('rare-axe'), 'quick').filters.rarity).toEqual({ value: 'rare', disabled: false });
    expect(preset(read('magic-axe'), 'quick').filters.rarity).toEqual({ value: 'magic', disabled: false });
  });
});
