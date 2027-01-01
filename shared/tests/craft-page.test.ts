import { describe, expect, it } from 'vitest';
import { isPlausible, packPages, unpackPage } from '../craft/data';
import { craftOpenFor, setCraftOpen } from '../craft/open';
import { plainText, readCraftPage, type CraftMod, type CraftPage } from '../craft/page';
import { craftRows, extraAffixes, extraCrafted, findMod, itemAffixes, leaving, shape, sameMod, statRows, tierSpan, weigh, type CraftItem, type Placed } from '../craft/pool';

const row = (more: Record<string, unknown>) => ({
  Name: 'of Joy',
  Level: '18',
  ModGenerationTypeID: '2',
  ModFamilyList: ['ManaRegeneration'],
  str: '<span class="mod-value">(20<span class="ndash">—</span>29)</span>% increased Mana Regeneration Rate',
  adds_no: [],
  spawn_no: ['ring', 'default'],
  ...more,
});

/** The page as the site sends it, cut to a few mods. */
const html = `<script>let ModsView = 1;</script><script>new ModsView(${JSON.stringify({
  config: { normal: { title: 'Base' }, essence: { title: '<i>Essence</i>' }, corrupted: { title: 'Corrupted' }, Rune: { title: 'Rune' }, elder: { title: 'Elder' } },
  normal: [
    row({ DropChance: '750', mod_no: ['<span class="badge">Mana</span>', 'Life &amp; more', ''] }),
    row({ DropChance: 1, Name: 'of &quot;Warmth&quot;', ModFamilyList: ['LightRadiusAndManaRegeneration'], str: '(8—12)% increased Mana Regeneration Rate<br/>5% increased Light Radius' }),
    row({ Name: 'Greater', ModGenerationTypeID: '1', str: 'Upgrades Radius to Medium<br>local jewel effect base radius [150]<br>minion area of effect +% [3,6]', spawn_no: ['no_fire_spell_mods', 'default'], adds_no: ['x'] }),
  ],
  essence: [row({ Name: '<a href="E"><img src="x"/>Essence of the "Mind" }</a>', Removes: true })],
  corrupted: [row({ ModGenerationTypeID: '5' })],
  Rune: { 0: row({ ModGenerationTypeID: 0 }) },
  elder: [],
})});</script>`;

describe('a modifiers page', () => {
  it('gives its prefixes and suffixes, without implicits and runes', () => {
    const page = readCraftPage(html)!;
    expect(page.sections).toEqual([
      { id: 'normal', title: 'Base' },
      { id: 'essence', title: 'Essence' },
    ]);
    expect(page.mods).toEqual([
      { section: 'normal', side: 2, name: 'of Joy', level: 18, families: ['ManaRegeneration'], text: '(20-29)% increased Mana Regeneration Rate', weight: 750, tags: ['Mana', 'Life & more'] },
      {
        section: 'normal', side: 2, name: 'of "Warmth"', level: 18, families: ['LightRadiusAndManaRegeneration'],
        text: '(8-12)% increased Mana Regeneration Rate\n5% increased Light Radius',
      },
      { section: 'normal', side: 1, name: 'Greater', level: 18, families: ['ManaRegeneration'], text: 'Upgrades Radius to Medium', adds: ['x'], not: ['no_fire_spell_mods'] },
      { section: 'essence', side: 2, source: 'Essence of the "Mind" }', level: 18, families: ['ManaRegeneration'], text: '(20-29)% increased Mana Regeneration Rate', removes: true },
    ]);
  });

  it.each(['', '<html>Just a moment…</html>', 'new ModsView(', 'new ModsView({"config":{}', 'new ModsView({"config":{}})', 'new ModsView({nonsense})'])(
    'is nothing when the site sends something else: %s',
    (other) => expect(readCraftPage(other)).toBeNull(),
  );

  it('reads entities and dashes as text', () => {
    expect(plainText('a &amp; b&#39;s<br>  (1&ndash;2)&nbsp;&unknown;')).toBe("a & b's\n(1-2) &unknown;");
  });

  it('comes back from the shipped data as it was, each mod stored once', () => {
    const page = readCraftPage(html)!;
    const data = packPages('2026-12-31', { Rings: page, Amulets: { ...page, mods: page.mods.slice(0, 2) } });
    expect(data.mods).toHaveLength(4);
    expect(unpackPage(data, 'Rings')).toEqual(page);
    expect(unpackPage(data, 'Amulets')!.sections.map(({ id }) => id)).toEqual(['normal']);
    expect(unpackPage(data, 'toString')).toBeNull();
  });

  it.each<[string, (mod: CraftMod) => CraftMod | null]>([
    ['a source', (m) => (m.section === 'essence' ? null : m)],
    ['the levels', (m) => ({ ...m, level: 1 })],
    ['the weights', ({ weight: _, ...m }) => m],
    ['the families', (m) => ({ ...m, families: [] })],
    ['the tags given', ({ adds: _, ...m }) => m],
    ['the tags that forbid', ({ not: _, ...m }) => m],
    ['what removes a mod', ({ removes: _, ...m }) => m],
  ])('does not stand in for the shipped one without %s', (_, change) => {
    const once = readCraftPage(html)!;
    const page = { ...once, mods: [...once.mods, ...once.mods] };
    expect(isPlausible({ ...page, mods: page.mods.map(change).filter((m) => m !== null) }, page)).toBe(false);
    expect(isPlausible(page, page)).toBe(true);
    // The only mod of a source may go with a patch.
    expect(isPlausible({ ...once, mods: once.mods.slice(0, 3) }, once)).toBe(true);
  });

  it('gives the same mod in another reading', () => {
    const [page, again] = [readCraftPage(html)!, readCraftPage(html)!];
    expect(page.mods.map((m) => again.mods.indexOf(sameMod(again, m)!))).toEqual([0, 1, 2, 3]);
    expect(sameMod(again, { ...page.mods[0], level: 2 })).toBeUndefined();
  });

  it('stands in for the shipped one only when it is about as long', () => {
    const page = readCraftPage(html)!;
    const cut = (count: number): CraftPage => ({ ...page, mods: page.mods.slice(0, count) });
    expect(isPlausible(page, page)).toBe(true);
    expect(isPlausible(cut(1), page)).toBe(false);
    expect(isPlausible({ ...page, mods: page.mods.map((mod) => ({ ...mod, section: 'essence' })) }, page)).toBe(false);
  });
});

describe('the craft helper', () => {
  it('is open for the item it was opened for, not for the next check, also of the same item', () => {
    const item = { name: 'Ring' };
    setCraftOpen(item, true);
    expect(craftOpenFor(item)).toBe(true);
    expect(craftOpenFor({ ...item })).toBe(false);
    setCraftOpen(item, false);
    expect(craftOpenFor(item)).toBe(false);
  });
});

describe('the weight of a line', () => {
  const tiers = [
    { section: 'normal', side: 1, level: 80, families: [], text: 'a', weight: 100 },
    { section: 'normal', side: 1, level: 40, families: [], text: 'b', weight: 500 },
    { section: 'normal', side: 1, level: 1, families: [], text: 'c' },
  ] as CraftMod[];
  const at = (itemLevel: number, certain = false) => weigh(tiers, { itemLevel, rules: { normal: { certain } } } as unknown as CraftItem);
  it('is that of the tiers the item level allows', () => {
    expect([at(80), at(79), at(39), at(39, true)]).toEqual([600, 500, 0, 600]);
  });
});

describe('a mod the site lists twice', () => {
  const mod: CraftMod = { section: 'normal', side: 1, level: 1, families: ['a'], text: 'a' };
  it('is one tier, with the weight, whichever of the two the item has', () => {
    const page: CraftPage = { sections: [{ id: 'normal', title: '' }], mods: [{ ...mod }, { ...mod, weight: 100 }, { ...mod }] };
    const item: CraftItem = { itemLevel: 80, limits: { 1: 3, 2: 3 }, rules: {} } as unknown as CraftItem;
    for (const has of page.mods) {
      const rows = craftRows(page, [{ side: 1, text: 'a', mod: has } as Placed], item);
      expect(rows.map(({ tiers, state }) => [tiers.map(({ weight }) => weight), state.kind])).toEqual([[[100], 'on']]);
    }
  });
});

describe('the mods of the item', () => {
  const text = [
    'Item Level: 79',
    '--------',
    '{ Implicit Modifier — Elemental }',
    '+1 Prefix Modifier allowed',
    '-1(-2-1) Suffix Modifier allowed (implicit)',
    '--------',
    '{ Prefix Modifier "Wraith\'s" (Tier: 4) — Evasion }',
    '30(27-32)% increased Evasion Rating — Unscalable Value',
    '(Evasion is explained here)',
    '(Another word is explained',
    'over two lines)',
    '{ Master Crafted Suffix Modifier "of Craft" (Rank: 1) }',
    '+12(9-12) to Strength (crafted)',
    '5% increased Light Radius',
    '{ Свойство-суффикс "магмы" (Уровень: 2) }',
    '+37(36-40)% к сопротивлению огню',
    '{ Desecrated Suffix Modifier }',
    '--------',
    'Corrupted',
  ].join('\r\n');

  it('are read with their side, name and lines', () => {
    expect(itemAffixes(text)).toEqual([
      { side: 1, name: "Wraith's", text: '30(27-32)% increased Evasion Rating' },
      { side: 2, name: 'of Craft', text: '+12(9-12) to Strength\n5% increased Light Radius', crafted: true },
      { side: 2, name: 'магмы', text: '+37(36-40)% к сопротивлению огню' },
      { side: 2, name: null, text: '', desecrated: true },
    ]);
  });

  it('and how many more it takes', () => {
    expect(extraAffixes(text)).toEqual({ 1: 1, 2: -1 });
    expect(extraAffixes('+1 допустимых свойств-суффиксов')).toEqual({ 1: 0, 2: 1 });
  });

  it('a crafted one is the essence’s, also under the name of an ordinary mod', () => {
    const base = mod({ name: 'of Joy', text: '(20-29)% Mana' });
    const essence = mod({ section: 'essence', name: undefined, source: 'Essence', text: '(20-29)% Mana' });
    const affix = { side: 2 as const, name: 'of Joy', text: '25(20-29)% Mana' };
    const at = { sections: [], mods: [base, essence] };
    expect([findMod(at, affix), findMod(at, { ...affix, crafted: true })]).toEqual([base, essence]);
  });

  it('a bone reveals ordinary mods too: the name tells them', () => {
    const base = mod({ name: 'Fortuitous', text: '(8-12)% Life' });
    const bone = mod({ section: 'desecrated', name: 'Lightless', text: '(4-8)% Life', families: ['Other'] });
    const at = { sections: [], mods: [base, bone] };
    const found = (name: string, text: string) => findMod(at, { side: 2, name, text, desecrated: true });
    expect([found('Fortuitous', '10(8-12)% Life'), found('Lightless', '5(4-8)% Life')]).toEqual([base, bone]);
  });

  it('a crafted one with the rolls of no essence is the one its name says', () => {
    const base = mod({ name: 'of Joy', text: '(20-29)% Mana' });
    const essence = mod({ section: 'essence', name: undefined, source: 'Essence', text: '(40-49)% Mana' });
    expect(findMod({ sections: [], mods: [base, essence] }, { side: 2, name: 'of Joy', text: '25(20-29)% Mana', crafted: true })).toBe(base);
  });

  it('and how many more crafted ones, in both game languages', () => {
    expect(['Can have 1 additional Crafted Modifiers', 'Может иметь дополнительных ремесленных свойств: 2', 'Can have up to 3 Crafted Modifiers'].map((line) => extraCrafted(`Rare\n${line} (rune)\n`))).toEqual([1, 2, 0]);
  });

  it('have the shape of the page’s text whatever their numbers', () => {
    expect(shape('+143(124-151) to Evasion')).toBe(shape('+(124-151) to Evasion'));
    expect(shape('-20(-25--15)% to X')).toBe(shape('(-25--15)% to X'));
    expect(shape('Adds 1(1-4) to 50.5(46-66) Damage')).toBe(shape('Adds (1-4) to (46-66) Damage'));
    expect(shape('b 5\na 6')).toBe(shape('a (1-2)\nb 7'));
    expect(shape('1% more X')).not.toBe(shape('1% more Y'));
  });
});

const mod = (more: Partial<CraftMod>): CraftMod => ({ section: 'normal', side: 2, level: 1, families: ['Mana'], text: '(10-19)% Mana', name: 'of Joy', ...more });

const item = ({ rules, ...more }: Partial<CraftItem> = {}): CraftItem => ({
  limits: { 1: 3, 2: 3 },
  itemLevel: 80,
  rare: true,
  has: [],
  locked: false,
  rules: { normal: {}, ...(rules ?? { essence: { certain: true }, perfect_essence: { certain: true, removes: 'always' } }) },
  ...more,
});

describe('the tiers of a line', () => {
  const at = (...levels: number[]) => levels.map((level) => mod({ level }));
  const of = (tiers: CraftMod[], itemLevel: number) => {
    const { lost, top } = tierSpan(tiers, { limits: { 1: 3, 2: 3 }, itemLevel, rare: true, has: [], locked: false, rules: {} });
    return [lost, top];
  };
  it('name the best that can come and the ones the item level is too low for', () => {
    expect(of(at(80, 60, 1), 80)).toEqual([null, 'T1/3']);
    expect(of(at(80, 60, 1), 79)).toEqual(['T1', 'T2/3']);
    expect(of(at(80, 60, 1), 59)).toEqual(['T1–T2', 'T3/3']);
    expect(of(at(80, 60), 59)).toEqual(['T1–T2', null]);
  });
});

describe('what can still be added', () => {
  const page: CraftPage = {
    sections: [],
    mods: [
      mod({}),
      mod({ level: 60, text: '(20-29)% Mana', name: 'of Bliss' }),
      mod({ section: 'essence', text: '(30-39)% Mana', name: undefined, source: 'Essence' }),
      mod({ families: ['Light', 'Mana'], text: '5% Mana and Light', name: 'of Light' }),
      mod({ families: ['Fire'], text: '+(1-5) Fire', name: 'of Fire', adds: ['no_cold'] }),
      mod({ families: ['Cold'], text: '+(1-5) Cold', name: 'of Cold', not: ['no_cold'] }),
      mod({ families: ['Late'], text: 'Late', name: 'of Late', level: 80 }),
      mod({ section: 'essence', families: ['Sure'], text: 'Sure', name: undefined, source: 'Essence', level: 80 }),
      mod({ section: 'perfect_essence', families: ['Perfect'], text: 'Perfect', name: undefined, source: 'Perfect', removes: true }),
      mod({ side: 1, families: ['Life'], text: 'Life', name: 'Healthy' }),
    ],
  };
  const put = (m: CraftMod): Placed => ({ key: m.text, side: m.side, text: m.text, mod: m, planned: false });
  const states = (placed: CraftMod[], limit = 3, itemLevel = 70) =>
    Object.fromEntries(craftRows(page, placed.map(put), item({ limits: { 1: limit, 2: limit }, itemLevel })).map(({ section, tiers, state }) => [`${section} ${tiers[0].text.replace(/^\S*[)%]\S* /, '')}`, state.kind]));

  it('on an empty item: all its level allows; an essence does not ask for the level', () => {
    expect(states([])).toEqual({
      'normal Mana': 'free', 'essence Mana': 'free', 'normal Mana and Light': 'free', 'normal Fire': 'free', 'normal Cold': 'free', 'normal Late': 'level',
      'essence Sure': 'free', 'perfect_essence Perfect': 'free', 'normal Life': 'free',
    });
  });

  it('of a mod the page lists twice with other tags one tier is shown, and both stay behind it', () => {
    const twice: CraftPage = { sections: [], mods: [mod({ tags: ['Armour'] }), mod({ tags: ['Evasion'] })] };
    const [line, ...more] = craftRows(twice, [], item({}));
    expect([more.length, line.tiers.length, line.mods.map(({ tags }) => tags)]).toEqual([0, 1, [['Armour'], ['Evasion']]]);
  });

  it('the grades of a named source go as on the page, whatever their levels; the others by level, then as on the page', () => {
    const from = (section: string, levels: number[]) => levels.map((level, i) => mod({ section, level, text: `(${i}-9) X`, name: `${i}`, source: section === 'essence' ? `E${i}` : undefined }));
    const order = (section: string, levels: number[]) =>
      craftRows({ sections: [], mods: from(section, levels) }, [], item({ rules: { essence: { certain: true } } }))[0].tiers.map(({ name }) => name).join('');
    expect(order('essence', [1, 1, 82, 28])).toBe('3210');
    expect(order('bestiary', [20, 20, 30])).toBe('210');
    expect(order('normal', [1, 1, 30])).toBe('201');
  });

  it('a mod blocks its family in every source, also a mod of two families', () => {
    expect(states([page.mods[0]])).toMatchObject({ 'normal Mana': 'on', 'essence Mana': 'blocked', 'normal Mana and Light': 'blocked', 'normal Fire': 'free' });
    expect(states([page.mods[2]])).toMatchObject({ 'normal Mana': 'blocked', 'essence Mana': 'on' });
  });

  it('a mod blocks what does not go with a tag it gives', () => {
    expect(states([page.mods[4]])).toMatchObject({ 'normal Fire': 'on', 'normal Cold': 'blocked' });
  });

  it('a full side takes only what removes a mod first', () => {
    expect(states([page.mods[4]], 1)).toMatchObject({ 'normal Mana': 'full', 'perfect_essence Perfect': 'free', 'normal Life': 'free', 'normal Cold': 'blocked' });
  });

  it('what takes a modifier off names the ones that can go', () => {
    const [mana, , , , fire, , , , perfect, life] = page.mods;
    const goes = (placed: Placed[], limits: 1 | 2 | 3 = 3, by = perfect, rules: CraftItem['rules'] = { perfect_essence: { removes: 'always' } }) =>
      leaving(placed, by, { limits: { 1: limits, 2: limits }, rules }).map(({ text }) => text);
    // With room any of them, on a full side one of that side, never a fractured one.
    expect(goes([put(life), put(fire)])).toEqual([life.text, fire.text]);
    expect(goes([put(life), put(fire)], 1)).toEqual([fire.text]);
    expect(goes([{ ...put(fire), fractured: true }, put(life)])).toEqual([life.text]);
    expect(goes([{ ...put(fire), fractured: true }], 1)).toEqual([]);
    // More than fit already, as it may be while trying on: one still goes, of the side that has too many.
    expect(goes([put(mana), put(fire)], 1)).toEqual([mana.text, fire.text]);
    // One that gave the side its place cannot go for a mod of that side.
    const place = put(mod({ side: 1, families: ['Place'], text: '+1 Suffix Modifier allowed' }));
    expect(leaving([place, put(fire), put(mana)], perfect, { limits: { 1: 1, 2: 2 }, rules: { perfect_essence: { removes: 'always' } } }).map(({ text }) => text)).toEqual([fire.text, mana.text]);
    // Nor while that side has too many: it would have still more.
    const bySide = { limits: { 1: 2, 2: 2 }, rules: { perfect_essence: { removes: 'always' as const } } };
    expect(leaving([place, put(life), put(fire), put(mana), put(page.mods[5])], { ...perfect, side: 1 }, bySide)).toEqual([put(life)]);
    expect(goes([put(life), put(fire)], 3, perfect, { perfect_essence: { removes: 'side' } })).toEqual([fire.text]);
    // An ordinary mod takes nothing off, a bone only on a full item.
    expect(goes([put(fire)], 1, mana)).toEqual([]);
    const bone = { perfect_essence: { removes: 'full' as const } };
    expect([goes([put(fire)], 1, perfect, bone), goes([put(fire), put(life)], 1, perfect, bone)]).toEqual([[], [fire.text]]);
  });

  it('a full side of fractured mods takes nothing, a source for rare items waits for one', () => {
    const [, , , , fire] = page.mods;
    const state = (placed: Placed[], more: Partial<CraftItem>) => craftRows(page, placed, item(more)).find(({ section }) => section === 'perfect_essence')!.state.kind;
    expect(state([{ ...put(fire), fractured: true }], { limits: { 1: 1, 2: 1 } })).toBe('full');
    const rules = { perfect_essence: { certain: true, rareOnly: true } };
    expect([state([], { rules, rare: false }), state([], { rules })]).toEqual(['early', 'free']);
  });

  it('an essence that gives one of three attributes is one row, free while one of them is', () => {
    const three = ['Str', 'Dex', 'Int'].map((family) => mod({ section: 'essence', families: [family], text: '+(1-5) to any', name: undefined, source: 'Infinite' }));
    const str = mod({ families: ['Str'], text: '+(1-9) Str' });
    const rows = (placed: CraftMod[]) => craftRows({ sections: [], mods: [str, ...three] }, placed.map(put), item()).map(({ state }) => state.kind);
    expect(rows([])).toEqual(['free', 'free']);
    expect(rows([str])).toEqual(['on', 'free']);
    expect(rows([str, three[1], three[2]])).toEqual(['on', 'on']);
  });

  it('the tier shown is the best one the level allows, or the one the item has', () => {
    const best = (level: number) => craftRows(page, [], item({ itemLevel: level }))[0].best;
    expect([best(59), best(60)]).toEqual([1, 0]);
    expect(craftRows(page, [put(page.mods[0])], item())[0].best).toBe(1);
  });

  describe('by the rules of the source', () => {
    const only = (more: Partial<CraftMod>): CraftPage => ({ sections: [], mods: [mod({ section: 'source', ...more })] });
    const state = (page: CraftPage, placed: Placed[], more: Partial<CraftItem>) => craftRows(page, placed, item(more))[0].state.kind;
    const fire = page.mods[4];

    it('what works on a magic item is too late on a rare one', () => {
      const rules = { source: { magicOnly: true } };
      expect([state(only({}), [], { rules, rare: false }), state(only({}), [], { rules, rare: true })]).toEqual(['free', 'rare']);
    });

    it('an influence or a rune is needed first', () => {
      const rules = { source: { needs: 'Hunter' } };
      expect([state(only({}), [], { rules, has: ['Elder'] }), state(only({}), [], { rules, has: ['Hunter'] })]).toEqual(['needs', 'free']);
    });

    it('one modifier of the bench, or three with the one that allows them', () => {
      const rules = { master: { one: 'crafted' as const } };
      const bench = only({ section: 'master' });
      const many = mod({ families: ['ItemGenerationCanHaveMultipleCraftedMods'], text: 'Many' });
      const crafted = (m: CraftMod | null, key: string): Placed => ({ key, side: 2, text: key, mod: m, planned: false, crafted: true });
      expect(state(bench, [put(fire)], { rules })).toBe('free');
      expect(state(bench, [crafted(null, 'a')], { rules })).toBe('single');
      expect(state(bench, [crafted(fire, 'a'), crafted(many, 'b')], { rules, limits: { 1: 3, 2: 5 } })).toBe('free');
      expect(state(bench, [crafted(fire, 'a'), crafted(many, 'b'), crafted(null, 'c')], { rules, limits: { 1: 3, 2: 5 } })).toBe('single');
    });

    it('one desecrated modifier, also one not revealed; on a full item it makes room', () => {
      const rules = { desecrated: { one: 'desecrated' as const, removes: 'full' as const } };
      const bone = only({ section: 'desecrated' });
      const limits = { 1: 1, 2: 1 };
      expect(state(bone, [{ key: 'a', side: 1, text: '', mod: null, planned: false, desecrated: true }], { rules })).toBe('single');
      expect(state(bone, [{ ...put(page.mods[4]), mod: mod({ section: 'desecrated', side: 1, families: ['Other'] }), side: 1, planned: true }], { rules })).toBe('single');
      // The same line from a perfect essence: found among the desecrated ones, but the item says nothing of it.
      expect(state(bone, [{ ...put(page.mods[4]), mod: mod({ section: 'desecrated', side: 1, families: ['Other'] }), side: 1 }], { rules })).toBe('free');
      expect(state(bone, [put(fire)], { rules, limits })).toBe('full');
      expect(state(bone, [put(fire), put(page.mods[9])], { rules, limits })).toBe('free');
    });

    it('an essence and an alloy share the one crafted modifier, a bone and an altered bone the one desecrated', () => {
      const rules = {
        essence: { one: 'crafted' as const }, perfect_essence: { one: 'crafted' as const, removes: 'always' as const },
        desecrated: { one: 'desecrated' as const }, breach_otherworldly: { one: 'desecrated' as const },
      };
      const from = (section: string, family: string) => mod({ section, families: [family], text: section });
      const sections = ['essence', 'perfect_essence', 'desecrated', 'breach_otherworldly'];
      const all: CraftPage = { sections: [], mods: sections.map((section, i) => from(section, `New${i}`)) };
      const kinds = (section: string, more: Partial<CraftItem> = {}) =>
        craftRows(all, [{ ...put(from(section, 'Old')), planned: true }], item({ rules, ...more })).map(({ state }) => state.kind);
      for (const section of sections.slice(0, 2)) expect(kinds(section)).toEqual(['single', 'single', 'free', 'free']);
      for (const section of sections.slice(2)) expect(kinds(section)).toEqual(['free', 'free', 'single', 'single']);
      // A rune allows one more crafted, not one more bone.
      expect(kinds('essence', { moreCrafted: 1 })).toEqual(['free', 'free', 'free', 'free']);
      expect(kinds('desecrated', { moreCrafted: 1 })).toEqual(['free', 'free', 'single', 'single']);
      // With that rune the one that is there may be what goes.
      expect(leaving([put(from('essence', 'Old'))].map((p) => ({ ...p, planned: true })), all.mods[1], { limits: { 1: 3, 2: 3 }, rules, moreCrafted: 1 })).toHaveLength(1);
      // Without it, it is not what goes for another.
      const placed = [{ ...put(from('essence', 'Old')), key: 'old', planned: true }, put(fire)];
      expect(leaving(placed, all.mods[1], { limits: { 1: 3, 2: 3 }, rules }).map(({ key }) => key)).toEqual([fire.text]);
    });

    it('what comes with the item cannot be added; to a locked item nothing can', () => {
      expect(state(only({}), [], { rules: { source: { born: true } } })).toBe('born');
      expect(state(only({ section: 'new league' }), [], {})).toBe('born');
      expect(state(only({}), [], { locked: true })).toBe('locked');
      expect(state(only({}), [put(only({}).mods[0])], { locked: true })).toBe('on');
    });

    it('what rolls the item anew asks only a fractured modifier', () => {
      const rules = { source: { rerolls: true } };
      const same = only({ families: ['Fire'] });
      expect(state(same, [], { rules })).toBe('free');
      expect(state(same, [put(fire)], { rules, limits: { 1: 1, 2: 1 } })).toBe('reroll');
      expect(state(same, [{ ...put(fire), fractured: true }], { rules })).toBe('blocked');
      expect(state(only({}), [{ ...put(fire), fractured: true }, put(page.mods[9])], { rules, limits: { 1: 1, 2: 1 } })).toBe('full');
    });
  });

  it('the sources of a stat stand in one line, which shows the way that is open', () => {
    const essence = mod({ section: 'essence', text: '(30-39)% Mana', name: undefined, source: 'Essence' });
    const two: CraftPage = { sections: [], mods: [mod({}), essence, mod({ side: 1, text: '(1-2)% Mana' })] };
    const lines = (more: Partial<CraftItem>, placed: Placed[] = []) => statRows(craftRows(two, placed, item(more))).map(({ side, ways, main }) => [side, ways.length, main.section, main.state.kind]);
    expect(lines({})).toEqual([[2, 2, 'normal', 'free'], [1, 1, 'normal', 'free']]);
    expect(lines({ limits: { 1: 3, 2: 1 }, rules: { essence: { removes: 'always' } } }, [put(page.mods[4])])[0]).toEqual([2, 2, 'essence', 'free']);
    expect(lines({}, [put(essence)])[0]).toEqual([2, 2, 'essence', 'on']);
    // An essence that would roll the item anew does not hide that the ordinary one has no place.
    expect(lines({ limits: { 1: 3, 2: 1 }, rules: { essence: { rerolls: true } } }, [put(page.mods[4])])[0]).toEqual([2, 2, 'normal', 'full']);
  });

  it('a mod of the item is found by name and text, by text alone, and not guessed', () => {
    const find = (name: string | null, text: string) => findMod(page, { side: 2, name, text });
    expect(find('of Bliss', '25(20-29)% Mana')).toBe(page.mods[1]);
    expect(find(null, '33(30-39)% Mana')).toBe(page.mods[2]);
    const both: CraftPage = { sections: [], mods: [mod({ section: 'master' }), mod({ section: 'essence' })] };
    expect([true, undefined].map((crafted) => findMod(both, { side: 2, name: null, text: '12(10-19)% Mana', crafted })?.section)).toEqual(['master', 'essence']);
    expect(find('of Fire', 'worded otherwise')).toBe(page.mods[4]);
    expect(find('of Unknown', 'Something')).toBeNull();
    const twins: CraftPage = { sections: [], mods: [mod({ families: ['Local'] }), mod({ families: ['Global'] })] };
    expect(findMod(twins, { side: 2, name: 'of Joy', text: '12(10-19)% Mana' })).toBeNull();
  });
});
