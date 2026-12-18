// Stage 20.1: the search card. Every piece of equipment gets the same tabs (Quick, Exact, Base),
// every mod is a row with a filter of its own, a unique keeps its DPS and defences, and the
// rarity is the item's own. The owner's three items of 2026-12-17 are the cases that failed.
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { parseClipboard, type ParsedItem } from '@/parser';
import { createTradeRequest } from '../src/lib/ee2/web/price-check/trade/pathofexile-trade';
import type { FilterPreset, StatFilter } from '../src/lib/ee2/web/price-check/filters/interfaces';
import { createCardPresets, heldBy, isModRow, usesSearchCard } from '../src/app/price-check/search-card';
import { ownLine, rarityChoice, requestFilters, setRarityChoice, RARITY_CHOICES } from '../src/app/price-check/filter-view';
import { sameSearch } from '../src/app/price-check/search-card';
import { cardLines, cardSections, sectionOf, tierCode } from '../src/app/price-check/card-view';
import { scoreBreakdown } from '../src/lib/ee2/web/price-check/filters/rank-mods';
import { loadGameDataFromDisk } from './game-data';
import * as items from './items';

beforeAll(loadGameDataFromDisk);

const parse = (text: string): ParsedItem => parseClipboard(text)._unsafeUnwrap();
const OPTIONS = {
  league: 'Standard',
  currency: undefined,
  listingType: 'securable' as const,
  collapseListings: 'api' as const,
  activateStockFilter: false,
  searchStatRange: 10,
  useEn: true,
};
const card = (text: string) => createCardPresets(parse(text), OPTIONS);
const tab = (text: string, id: string): FilterPreset => card(text).presets.find((p) => p.id === id)!;
const on = (preset: FilterPreset) => preset.stats.filter((s) => !s.disabled).map((s) => s.text.trim()).sort();
const row = (preset: FilterPreset, text: string): StatFilter => preset.stats.find((s) => s.text.trim() === text)!;
const rarityQuery = (text: string, id: string) => {
  const item = parse(text);
  const preset = createCardPresets(item, OPTIONS).presets.find((p) => p.id === id)!;
  return (createTradeRequest(preset.filters, preset.stats, item).query as any).filters?.type_filters?.filters?.rarity;
};

describe('search card: the owner\'s items', () => {
  it('a magic Greatmace searches magic items only, and can search any rarity but unique', () => {
    expect(rarityQuery(items.MAGIC_GREATMACE, 'card.quick')).toEqual({ option: 'magic' });
    expect(rarityQuery(items.MAGIC_GREATMACE, 'card.exact')).toEqual({ option: 'magic' });
    expect(rarityQuery(items.MAGIC_GREATMACE, 'card.base')).toEqual({ option: 'nonunique' });
    // Item level 65: EE2 had no "Base item" preset (and so no magic rarity) below 67.
    expect(card(items.MAGIC_GREATMACE).presets.map((p) => p.id)).toEqual(['card.quick', 'card.exact', 'card.base']);
  });

  it('a local "Adds # to # Physical Damage" is a row of its own, held by the physical DPS', () => {
    const exact = tab(items.MAGIC_GREATMACE_LOCAL, 'card.exact');
    const adds = row(exact, 'Adds # to # Physical Damage');
    expect(adds).toBeDefined();
    expect(adds.disabled).toBe(false);
    expect(heldBy(adds, exact.stats)?.tradeId[0]).toBe('item.physical_dps');
    // Quick searches the DPS in its place (the same mod, more listings).
    expect(on(tab(items.MAGIC_GREATMACE_LOCAL, 'card.quick'))).toEqual(['Physical DPS: #']);
  });

  it('a unique weapon has its physical DPS (off) and every variable mod at its own value', () => {
    const exact = tab(items.UNIQUE_MACE, 'card.exact');
    const pdps = exact.stats.find((s) => s.tradeId[0] === 'item.physical_dps')!;
    expect(pdps).toMatchObject({ disabled: true });
    expect(Math.round(pdps.roll!.value)).toBe(374); // (251 + 463) / 2 × 1.05 at 20 % quality
    // Its base implicit (Stun Buildup) stays off: it hardly moves a unique's price.
    expect(on(exact)).toEqual(['# to Strength', '#% increased Physical Damage', 'Gain # Life per enemy killed']);
    expect(exact.stats.find((s) => s.tag === 'explicit' && s.text === '#% increased Physical Damage')!.roll!.min).toBe(82);
    expect(card(items.UNIQUE_MACE).active).toBe('card.exact');
    expect(card(items.UNIQUE_MACE).presets.map((p) => p.id)).toEqual(['card.quick', 'card.exact']);
  });
});

describe('search card: the same for every item', () => {
  // Parsed in the tests, once the game data is loaded.
  const fixtures = () => readdirSync(new URL('./fixtures/items/', import.meta.url))
    .filter((name) => name.endsWith('.txt'))
    .map((name) => [name, readFileSync(new URL(`./fixtures/items/${name}`, import.meta.url), 'utf-8')] as const)
    .map(([name, text]) => [name, parseClipboard(text)] as const)
    .filter(([, parsed]) => parsed.isOk() && usesSearchCard(parsed._unsafeUnwrap()))
    .map(([name, parsed]) => [name, parsed._unsafeUnwrap()] as const);

  it('covers the equipment among the fixtures', () => {
    expect(fixtures().length).toBeGreaterThanOrEqual(12);
  });

  it('gives every item Quick, Exact and Base (a unique Quick and Exact)', () => {
    for (const [name, item] of fixtures()) {
      const ids = createCardPresets(item, OPTIONS).presets.map((p) => p.id);
      const want = item.rarity === 'Unique' ? ['card.quick', 'card.exact'] : ['card.quick', 'card.exact', 'card.base'];
      expect(ids, name).toEqual(want);
    }
  });

  it('has a row for every stat line of every mod', () => {
    for (const [name, item] of fixtures()) {
      for (const preset of createCardPresets(item, OPTIONS).presets) {
        const covered = new Set(preset.stats.filter(isModRow).flatMap((s) => s.sources.map((source) => source.stat)));
        const lines = item.newMods.flatMap((mod) => mod.stats);
        const missing = lines.filter((stat) => !covered.has(stat)).map((stat) => stat.stat.ref);
        expect(missing, `${name} ${preset.id}`).toEqual([]);
      }
    }
  });

  it('searches a non-unique item\'s own rarity in Quick and Exact', () => {
    for (const [name, item] of fixtures()) {
      if (item.rarity === 'Unique') continue;
      for (const preset of createCardPresets(item, OPTIONS).presets.filter((p) => p.id !== 'card.base')) {
        expect(preset.filters.rarity?.value, `${name} ${preset.id}`).toBe(item.rarity!.toLowerCase());
      }
    }
  });

  it('turns on at most four filters in Quick, and some for every magic or rare item', () => {
    for (const [name, item] of fixtures()) {
      const quick = createCardPresets(item, OPTIONS).presets.find((p) => p.id === 'card.quick')!;
      const count = quick.stats.filter((s) => !s.disabled).length;
      if (item.rarity === 'Magic' || item.rarity === 'Rare') expect(count, name).toBeGreaterThan(0);
      if (item.rarity === 'Rare') expect(count, name).toBeLessThanOrEqual(4);
    }
  });

  it('turns no property or pseudo total on in Exact', () => {
    for (const [name, item] of fixtures()) {
      const exact = createCardPresets(item, OPTIONS).presets.find((p) => p.id === 'card.exact')!;
      const wrong = exact.stats.filter((s) => !s.disabled && !isModRow(s)).map((s) => s.text);
      expect(wrong, name).toEqual([]);
    }
  });

  it('searches the exact base with its item level in Base, mods off but fractured ones', () => {
    const base = tab(items.AMULET_FRACTURED, 'card.base');
    expect(base.filters.searchRelaxed?.disabled).toBe(true);
    expect(base.filters.itemLevel?.disabled).toBe(false);
    expect(base.stats.filter((s) => !s.disabled).every((s) => s.tag === 'fractured')).toBe(true);
    expect(tab(items.NORMAL_HELMET, 'card.base').filters.rarity?.value).toBe('normal');
    expect(card(items.NORMAL_HELMET).active).toBe('card.base');
  });

  it('marks a rune only by the property its own line feeds', () => {
    const exact = tab(items.RARE_BOW, 'card.exact');
    expect(heldBy(row(exact, 'Bow Attacks fire an additional Arrow'), exact.stats)).toBeNull();
    expect(heldBy(row(exact, 'Leeches #% of Physical Damage as Life'), exact.stats)).toBeNull();
    const runePhys = exact.stats.find((s) => s.tag === 'rune' && s.text.includes('increased Physical Damage'))!;
    expect(heldBy(runePhys, exact.stats)?.tradeId[0]).toBe('item.physical_dps');
  });

  it('ranks the mods of a corrupted rare too, and opens it with every mod (it cannot change any more)', () => {
    expect(card(items.RARE_CROSSBOW).active).toBe('card.exact');
    const quick = tab(items.RARE_CROSSBOW, 'card.quick'); // corrupted
    expect(quick.filters.corrupted).toMatchObject({ value: true, exact: true });
    expect(quick.stats.filter((s) => !s.disabled).length).toBeLessThanOrEqual(4);
  });

  it('does not pick Attacks per Second next to the DPS it is part of', () => {
    for (const text of [items.RARE_BOW, items.RARE_CROSSBOW]) {
      const picked = tab(text, 'card.quick').stats.filter((s) => !s.disabled).map((s) => s.tradeId[0]);
      // The physical DPS, not the total that mixes it with elemental (PoE Overlay II's idea).
      expect(picked.some((id) => id === 'item.physical_dps' || id === 'item.elemental_dps')).toBe(true);
      expect(picked).not.toContain('item.total_dps');
      expect(picked).not.toContain('item.aps');
    }
  });

  it('hides a total that repeats one mod, keeps one that sums or widens it', () => {
    const exact = tab(items.RARE_RING, 'card.exact');
    expect(exact.stats.find((s) => s.statRef === '+# total to Strength')?.hidden).toBe('card.hide_total_of_one_mod');
    expect(exact.stats.find((s) => s.statRef === '#% total Elemental Resistance')?.hidden).toBeUndefined();
    // The belt's elemental total has one source (its fire resistance) but searches every element.
    const belt = tab(items.RARE_BELT, 'card.exact').stats.find((s) => s.statRef === '#% total Elemental Resistance')!;
    expect(belt.sources).toHaveLength(1);
    expect(belt.hidden).toBeUndefined();
  });

  it('turns on a rare jewel\'s mods without tiers in the text', () => {
    expect(on(tab(items.JEWEL, 'card.quick')).length).toBeGreaterThan(0);
  });
});

describe('search card: rarity choice', () => {
  it('sends the chosen rarity, or none for Any', () => {
    const item = parse(items.MAGIC_GREATMACE);
    const preset = createCardPresets(item, OPTIONS).presets[0];
    const sent = () => (createTradeRequest(requestFilters(preset.filters), preset.stats, item).query as any).filters?.type_filters?.filters?.rarity;
    expect(rarityChoice(preset.filters)).toBe('magic');
    expect(RARITY_CHOICES.map((choice) => choice.value)).toEqual(['any', 'nonunique', 'normal', 'magic', 'rare']);
    for (const value of ['nonunique', 'normal', 'magic', 'rare'] as const) {
      setRarityChoice(preset.filters, value);
      expect(rarityChoice(preset.filters)).toBe(value);
      expect(sent()).toEqual({ option: value });
    }
    setRarityChoice(preset.filters, 'any');
    expect(rarityChoice(preset.filters)).toBe('any');
    expect(sent()).toBeUndefined();
    setRarityChoice(preset.filters, 'rare');
    expect(sent()).toEqual({ option: 'rare' });
  });

  it('has no choice for a unique: its name is searched', () => {
    expect(rarityChoice(card(items.UNIQUE_MACE).presets[0].filters)).toBeNull();
  });
});

describe('search card: review round 1', () => {
  const FLASK = 'Item Class: Life Flasks\nRarity: Magic\nConcentrated Ultimate Life Flask\n--------\nRecovers 1600 Life over 3 Seconds\nConsumes 10 of 75 Charges on use\nCurrently has 75 Charges\n--------\nRequires: Level 60\n--------\nItem Level: 82\n--------\n{ Prefix Modifier "Concentrated" (Tier: 1) — Life }\n40(35-40)% increased Amount Recovered\n';

  it('prices a flask against its own base, without item level in Base', () => {
    const presets = card(FLASK).presets;
    for (const preset of presets) expect(preset.filters.searchRelaxed?.disabled, preset.id).toBe(true);
    expect(presets.find((p) => p.id === 'card.base')!.filters.itemLevel?.disabled).toBe(true);
    expect(tab(items.MAGIC_CHARM, 'card.base').filters.itemLevel?.disabled ?? true).toBe(true);
  });

  it('searches a plain base without fractured ones in Base', () => {
    expect(tab(items.RARE_RING, 'card.base').filters.fractured).toEqual({ value: false });
    expect(tab(items.AMULET_FRACTURED, 'card.base').filters.fractured).toBeUndefined();
  });

  it('leaves runes off in Exact', () => {
    const exact = tab(items.RARE_BOW, 'card.exact');
    expect(exact.stats.filter((s) => s.tag === 'rune' && !s.disabled)).toEqual([]);
    expect(exact.stats.some((s) => s.tag === 'explicit' && !s.disabled)).toBe(true);
  });

  it('leaves a unique\'s base implicit off in Quick and Exact, a rare\'s on in Exact', () => {
    const implicit = (text: string, id: string) => tab(text, id).stats.find((s) => s.tag === 'implicit')!;
    expect(implicit(items.UNIQUE_MACE, 'card.quick').disabled).toBe(true);
    expect(implicit(items.UNIQUE_MACE, 'card.exact').disabled).toBe(true);
    expect(implicit(items.RARE_RING, 'card.exact').disabled).toBe(false);
  });

  it('does not ask for more rune sockets in Quick', () => {
    const presets = card(items.RARE_BOW).presets; // three rune sockets, one more than its base
    expect(presets.find((p) => p.id === 'card.quick')!.filters.augmentSockets?.disabled).toBe(true);
    expect(presets.find((p) => p.id === 'card.exact')!.filters.augmentSockets?.disabled).toBe(false);
  });

  it('names only a property the user can see as the holder', () => {
    const exact = tab(items.RARE_CROSSBOW, 'card.exact'); // its physical DPS is hidden
    const adds = exact.stats.find((s) => s.text === 'Adds # to # Physical Damage')!;
    expect(heldBy(adds, exact.stats)?.tradeId[0]).toBe('item.total_dps');
  });

  it('shows a two-number mod as the item has it', () => {
    const item = parse(items.MAGIC_GREATMACE_LOCAL);
    const exact = createCardPresets(item, OPTIONS).presets.find((p) => p.id === 'card.exact')!;
    const adds = exact.stats.find((s) => s.text === 'Adds # to # Physical Damage')!;
    expect(ownLine(adds, item.rawText)).toBe('Adds 15 to 19 Physical Damage');
    expect(ownLine(exact.stats.find((s) => s.tag === 'property')!, item.rawText)).toBeNull();
  });

  it('knows when Quick would search the same as Exact', () => {
    const presets = card(items.RARE_RING).presets;
    expect(sameSearch(presets[0], presets[0])).toBe(true);
    expect(sameSearch(presets[0], presets[1])).toBe(false);
    // The same filters on, one bound apart: not the same search.
    const a = structuredClone(presets[1]);
    const b = structuredClone(presets[1]);
    expect(sameSearch(a, b)).toBe(true);
    const bound = b.stats.find((s) => !s.disabled && s.roll)!;
    bound.roll!.min = Number(bound.roll!.min) - 1;
    expect(sameSearch(a, b)).toBe(false);
  });

  it('takes a two-number line only of the filter\'s own kind, whole, at the filter\'s roll', () => {
    const item = parse(items.MAGIC_GREATMACE_LOCAL);
    const adds = createCardPresets(item, OPTIONS).presets[1].stats.find((s) => s.text === 'Adds # to # Physical Damage')!;
    const raw = item.rawText;
    // A longer line that starts the same, and a rune line, are not this mod.
    expect(ownLine(adds, raw.replace('Adds 15(10-16) to 19(18-28) Physical Damage', 'Adds 15(10-16) to 19(18-28) Physical Damage to Attacks'))).toBeNull();
    expect(ownLine(adds, raw.replace('Adds 15(10-16) to 19(18-28) Physical Damage', 'Adds 3 to 5 Physical Damage (rune)\nAdds 15(10-16) to 19(18-28) Physical Damage'))).toBe('Adds 15 to 19 Physical Damage');
    // A catalyst raised the roll: the text's numbers are not the filter's any more.
    const raised = { ...adds, roll: { ...adds.roll!, value: adds.roll!.value + 5 } };
    expect(ownLine(raised, raw)).toBeNull();
    // A line of the same text whose numbers are not this filter's is skipped for the next one.
    expect(ownLine(adds, raw.replace('Adds 15(10-16) to 19(18-28) Physical Damage', 'Adds 1 to 2 Physical Damage (fractured)\nAdds 15(10-16) to 19(18-28) Physical Damage'))).toBe('Adds 15 to 19 Physical Damage');
    // An added rune's line has its own suffix.
    expect(ownLine({ ...adds, tag: 'added-rune' as typeof adds.tag }, raw.replace('Adds 15(10-16) to 19(18-28) Physical Damage', 'Adds 15 to 19 Physical Damage (added rune)'))).toBe('Adds 15 to 19 Physical Damage');
  });
});
describe('search card: lines of the card (stage 21)', () => {
  it('codes each line by where its mod sits: P / S with the tier, I, R, Σ, nothing for a property', () => {
    const exact = tab(items.RARE_BOW, 'card.exact');
    const code = (pred: (s: StatFilter) => boolean) => tierCode(exact.stats.find(pred)!).tier;
    expect(code((s) => s.tag === 'explicit' && s.text === '#% increased Physical Damage')).toBe('P3');
    expect(code((s) => s.text === 'Leeches #% of Physical Damage as Life')).toBe('S1');
    expect(code((s) => s.tag === 'implicit')).toBe('I');
    expect(code((s) => s.tag === 'rune')).toBe('R');
    expect(code((s) => s.tag === 'property')).toBe('');
    expect(tierCode(tab(items.RARE_RING, 'card.exact').stats.find((s) => s.tag === 'pseudo')!).tier).toBe('Σ');
  });

  it('folds pseudo totals and hidden filters that are off, keeps them in place once seen', () => {
    const quick = tab(items.RARE_RING, 'card.quick');
    const { shown, more } = cardLines(quick.stats);
    expect(shown.map((l) => l.filter.text.trim())).toContain('#% total Elemental Resistance'); // on: shown
    expect(more.every((l) => l.filter.disabled && (l.filter.hidden != null || l.filter.tag === 'pseudo'))).toBe(true);
    expect(more.length).toBeGreaterThan(0);
    // Turning the shown total off does not move it into the fold.
    const total = shown.find((l) => l.filter.text.trim() === '#% total Elemental Resistance')!.filter;
    total.disabled = true;
    expect(cardLines(quick.stats).shown.some((l) => l.filter === total)).toBe(true);
    // A folded line the user turns on leaves the fold: it must not search unseen.
    const folded = more[0].filter;
    folded.disabled = false;
    expect(cardLines(quick.stats).shown.some((l) => l.filter === folded)).toBe(true);
    folded.disabled = true;
    expect(cardLines(quick.stats).shown.some((l) => l.filter === folded)).toBe(true);
  });

  it('folds only sums: every mod of the item stays a line, even one EE2 hides', () => {
    for (const fixture of [items.UNIQUE_MACE, items.RARE_RING, items.RARE_BOW]) {
      for (const id of ['card.quick', 'card.exact']) {
        const stats = tab(fixture, id).stats;
        const { shown, more } = cardLines(stats);
        expect(more.every((l) => l.filter.tag === 'pseudo')).toBe(true);
        expect(stats.filter((s) => s.tag !== 'pseudo').every((s) => shown.some((l) => l.filter === s))).toBe(true);
      }
    }
    // A unique's fixed roll is hidden by EE2 and still a line of the card.
    const fixed = tab(items.UNIQUE_MACE, 'card.exact').stats.filter((s) => s.tag !== 'pseudo' && s.hidden);
    expect(fixed.length).toBeGreaterThan(0);
  });

  it('prices a fractured item as a crafting base and never shows a mod twice (the owner\'s Morbid Grinder)', () => {
    const text = readFileSync('tests/fixtures/items/rare-greathammer-fractured.txt', 'utf8');
    const presets = card(text);
    expect(presets.active).toBe('card.base');
    const base = tab(text, 'card.base');
    expect(base.stats.filter((s) => !s.disabled).map((s) => `${s.tag} ${s.text.trim()}`).sort()).toEqual([
      'fractured Adds # to # Lightning Damage',
      'fractured Gain # Mana per enemy killed',
      'fractured Warcries Empower an additional Attack',
    ]);
    // Turning the crafting base's fractured mods off does not bring their own lines back (the owner's screenshot).
    const copies = base.stats.filter((s) => s.hidden === 'filters.hide_for_crafting' && !s.disabled);
    cardLines(base.stats);
    for (const copy of copies) copy.disabled = true;
    const after = cardLines(base.stats).shown.map((l) => `${l.filter.tag === 'fractured' ? 'explicit' : l.filter.tag} ${l.filter.text.trim()}`);
    expect(new Set(after).size, after.join(' / ')).toBe(after.length);
    for (const id of ['card.quick', 'card.exact', 'card.base']) {
      const shown = cardLines(tab(text, id).stats).shown.filter((l) => l.filter.tag !== 'pseudo' && l.filter.tag !== 'property');
      // A rune and a mod may say the same ("#% increased Physical Damage"): one line each is right.
      const texts = shown.map((l) => `${l.filter.tag === 'fractured' ? 'explicit' : l.filter.tag} ${l.filter.text.trim()}`);
      expect(new Set(texts).size, id + ': ' + texts.join(' / ')).toBe(texts.length);
    }
  });

  it('picks a skill level and crit chance on an amulet (the owner\'s Lapis Amulet, as PoE Overlay II does)', () => {
    const quick = tab(readFileSync('tests/fixtures/items/rare-amulet-melee.txt', 'utf8'), 'card.quick');
    const picked = on(quick);
    expect(picked).toContain('# to Level of all Melee Skills');
    expect(picked).toContain('#% increased Critical Hit Chance');
    expect(picked.some((text) => /total Elemental Resistance/.test(text))).toBe(true);
    // Defences and the armour of the body armour stay off.
    expect(picked).not.toContain('#% increased Evasion Rating');
  });

  it('opens a base worth crafting on (quality over 20, an extra rune socket) as a crafting base, as PoE Overlay II routes it', () => {
    // The owner's bow without its corruption and its third (extra) rune socket.
    const socketed = items.RARE_BOW.replace(/\r?\n--------\r?\nCorrupted\s*$/, '');
    expect(card(socketed).active).toBe('card.base'); // more rune sockets than the base has
    const clean = socketed.replace(/Sockets: S S S/, 'Sockets: S S');
    expect(clean).not.toBe(socketed);
    expect(card(clean).active).toBe('card.quick');
    const over = clean.replace(/Quality: \+20%/, 'Quality: +23%');
    expect(over).not.toBe(clean);
    expect(card(over).active).toBe('card.base');
  });

  it('ranks a crafted mod: a resistance total made of one picks (the owner\'s Rune Suit, as PoE Overlay II does)', () => {
    const picked = on(tab(readFileSync('tests/fixtures/items/rare-body-crafted-res.txt', 'utf8'), 'card.quick'));
    expect(picked.some((text) => /total Elemental Resistance/.test(text)), picked.join(' / ')).toBe(true);
    expect(picked.some((text) => /total maximum Life/.test(text)), picked.join(' / ')).toBe(true);
  });

  it('breaks a mod\'s score down into the parts the pick adds up (the tooltip on its tier)', () => {
    const item = parse(readFileSync('tests/fixtures/items/rare-greathammer-fractured.txt', 'utf8'));
    const kurgal = item.newMods.find((mod) => mod.info.name === "Kurgal's")!;
    const parts = scoreBreakdown(item, kurgal)!;
    expect(parts.tier).toBe(1);
    expect(parts.tierScore).toBe(2);
    expect(parts.tags.map((t) => t.tag)).toContain('Physical');
    expect(parts.roll).toBeCloseTo((117 - 110) / (154 - 110), 5);
    expect(parts.total).toBeCloseTo(parts.tierScore + parts.tagsScore + parts.rollScore + parts.bonus, 9);
    expect(parts.tags.reduce((sum, t) => sum + t.score, 0)).toBeCloseTo(parts.tagsScore, 9);
  });

  it('names the property a local mod is part of', () => {
    const exact = tab(items.MAGIC_GREATMACE_LOCAL, 'card.exact');
    const adds = cardLines(exact.stats).shown.find((l) => l.filter.text === 'Adds # to # Physical Damage')!;
    expect(adds.note).toBe('pDPS');
    expect(adds.tier).toBe('P6');
  });

  it('parts the lines into the game\'s groups: properties, implicits and runes, affixes, sums', () => {
    const exact = tab(items.RARE_BOW, 'card.exact');
    const lines = cardLines(exact.stats);
    // As the card unfolded: every line in the item's order.
    const all = [...lines.shown, ...lines.more].sort((a, b) => exact.stats.indexOf(a.filter) - exact.stats.indexOf(b.filter));
    for (const line of all) {
      const tag = line.filter.tag;
      const want = tag === 'property' ? 'property' : tag === 'pseudo' ? 'sum' : ['implicit', 'enchant', 'rune', 'added-rune'].includes(tag) ? 'implicit' : 'explicit';
      expect(sectionOf(line.filter)).toBe(want);
      expect(line.section).toBe(want);
    }
    const sections = cardSections(all);
    expect(sections.map((s) => s.kind)).toEqual(['property', 'implicit', 'explicit', 'sum'].filter((k) => all.some((l) => l.section === k)));
    expect(sections.map((s) => s.kind)).toEqual(expect.arrayContaining(['property', 'implicit', 'explicit']));
    // Within a group the item's order stays.
    for (const s of sections) expect(s.lines.map((l) => exact.stats.indexOf(l.filter))).toEqual(s.lines.map((l) => exact.stats.indexOf(l.filter)).sort((a, b) => a - b));
    // An empty affix group is kept only when asked (unrevealed or unknown mods go there).
    const props = all.filter((l) => l.section === 'property');
    expect(cardSections(props).map((s) => s.kind)).toEqual(['property']);
    expect(cardSections(props, true).map((s) => s.kind)).toEqual(['property', 'explicit']);
  });
});