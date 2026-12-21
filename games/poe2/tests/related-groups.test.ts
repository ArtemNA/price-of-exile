import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { ITEM_BY_REF, ITEM_DROP, ITEMS_ITERATOR, type BaseType } from '@/assets/data';
import { relatedItems } from '../src/app/core/ninja-prices';
import { loadGameDataFromDisk } from './game-data';

beforeAll(loadGameDataFromDisk);

const names = (items: Iterable<BaseType>) => [...new Set([...items].filter((item) => item.namespace === 'ITEM' && item.tradeTag).map((item) => item.refName))].sort();
const groupOf = (id: string) => {
  const group = relatedItems(id, new Map());
  return (group?.related ?? []).map((entry) => entry.name).sort();
};

/** The game and the exchange have them, our item data does not (F-102). */
const NOT_IN_DATA = [
  "ITEM::Zarokh's Reliquary Key: Sandstorm Visage",
  "ITEM::Zarokh's Reliquary Key: Sekhema's Resolve",
  "UNIQUE::Sekhema's Resolve // Ring",
];

describe('groups of related items (item-drop.json)', () => {
  it('name items the data knows', () => {
    const known = (id: string) => {
      const [ns, name] = id.split('::');
      const [ref, base] = name.split(' // ');
      const found = ITEM_BY_REF(ns as BaseType['namespace'], ref);
      return !!found && (ns !== 'UNIQUE' || found.some((unique) => unique.unique!.base === base));
    };
    const ids = new Set(ITEM_DROP.flatMap((entry) => [...entry.query, ...entry.items]));
    expect([...ids].filter((id) => !known(id)).sort()).toEqual(NOT_IN_DATA);
  });

  it('have every item of a kind', () => {
    const tagged = (tag: string) => names(ITEMS_ITERATOR(`"tags": ["${tag}"`));
    const liquids = tagged('mushrune');
    const bones = names(ITEMS_ITERATOR('"tradeTag":')).filter((name) => /^\w+ (Collarbone|Jawbone|Rib|Cranium|Vertebrae)$/.test(name));
    const kinds: Array<[string, string[]]> = [
      ['Necrotic Catalyst', tagged('catalyst')],
      ['Refined Necrotic Catalyst', tagged('jewel_catalyst')],
      ['Liquid Envy', liquids.filter((name) => !name.startsWith('Ancient '))],
      ['Ancient Liquid Envy', liquids.filter((name) => name.startsWith('Ancient '))],
      ['Preserved Rib', bones],
    ];
    expect(kinds.map(([, all]) => all.length)).toEqual([13, 13, 13, 13, 12]);
    for (const [name, all] of kinds) expect(groupOf(`ITEM::${name}`), name).toEqual(all);
  });

  it('put the reforging currency of Conquerors of Wraeclast together by what it goes on, weakest first', () => {
    // Upgrading, plain, Greater and Perfect Forgemark (poe2wiki.net, 2026-12-21; owner, 2026-12-21).
    const group = (name: string) => relatedItems(`ITEM::${name}`, new Map())?.related.map((entry) => entry.name);
    expect(group('Sanguine Iron')).toEqual(['Sanguar Resin', 'Crimson Iron', 'Sanguine Iron', 'Sovereign Iron']); // weapon or quiver
    expect(group('Undying Hide')).toEqual(['Sanguar Thread', 'Scarlet Hide', 'Incurable Hide', 'Undying Hide']); // armour or belt
    expect(group('Sanguar Oil')).toEqual(['Sanguar Oil', 'Vermilion Gold', 'Auric Gold', 'Eternal Gold']); // amulet or ring
    expect(group('Raw Bloodstone')).toBeUndefined(); // the only one for jewels
    expect(group('Bloodvial of Sevira')).toEqual(['Bloodvial of Komaki', 'Bloodvial of Eldra', 'Bloodvial of Rithva', 'Bloodvial of Sevira']);
  });

  it('put each essence with its own tiers, weakest first, and the corrupted ones together', () => {
    // Owner, 2026-12-22: "essence of the Body, all 4 tiers", the six without tiers in one group.
    const group = (name: string) => relatedItems(`ITEM::${name}`, new Map())?.related.map((entry) => entry.name);
    const essences = names(ITEMS_ITERATOR('Essence of ')).filter((name) => /^(Lesser |Greater |Perfect )?Essence of /.test(name));
    const kinds = essences.filter((name) => name.startsWith('Perfect ')).map((name) => name.slice('Perfect '.length));
    expect(kinds).toHaveLength(19);
    for (const kind of kinds) expect(group(kind), kind).toEqual([`Lesser ${kind}`, kind, `Greater ${kind}`, `Perfect ${kind}`]);
    const corrupted = ['Essence of Delirium', 'Essence of Horror', 'Essence of Hysteria', 'Essence of Insanity', 'Essence of the Abyss', 'Essence of the Breach'];
    expect(essences.filter((name) => !kinds.some((kind) => name.endsWith(kind)))).toEqual([...corrupted].sort());
    for (const name of corrupted) expect(group(name), name).toEqual(corrupted);
  });

  it('put omens with what they change, the Abyss ones apart, a few per group', () => {
    // Owner, 2026-12-22: one group of 26 Ritual omens was too many; by what they change, league mechanics without a group.
    const group = (name: string) => relatedItems(`ITEM::${name}`, new Map())?.related.map((entry) => entry.name) ?? [];
    const items = (name: string) => relatedItems(`ITEM::${name}`, new Map())?.items.map((entry) => entry.name) ?? [];
    expect(group('Omen of Chaotic Rarity')).toEqual(['Omen of Chaotic Rarity', 'Omen of Chaotic Quantity', 'Omen of Chaotic Monsters', 'Omen of Chaotic Effectiveness']);
    expect(items('Omen of Chaotic Quantity')).toEqual(['Chaos Orb']);
    expect(group('Omen of the Blessed')).toEqual(['Omen of the Blessed', 'Omen of Sanctification']);
    expect(items('Omen of Sanctification')).toContain('Divine Orb');
    expect(group('Omen of Resurgence')).toEqual(['Omen of Amelioration', 'Omen of Resurgence', 'Omen of Refreshment']);
    expect(group('Omen of Dextral Coronation')).toEqual(['Omen of Sinistral Coronation', 'Omen of Dextral Coronation', 'Omen of Homogenising Coronation']);
    expect(items('Omen of Homogenising Coronation')).toEqual(['Regal Orb', 'Greater Regal Orb', 'Perfect Regal Orb']);
    for (const name of ['Omen of Bartering', 'Omen of Gambling', 'Omen of Secret Compartments', 'Omen of the Hunt']) expect(group(name), name).toEqual([]);
    const abyss = group('Omen of Putrefaction');
    expect(abyss).toEqual(['Omen of Abyssal Echoes', 'Omen of Putrefaction', 'Omen of Light', 'Omen of Sinistral Necromancy', 'Omen of Dextral Necromancy', 'Omen of the Sovereign', 'Omen of the Liege', 'Omen of the Blackblooded']);
    expect(group('Omen of Abyssal Echoes')).toEqual(abyss);
    const omenGroups = ITEM_DROP.filter((entry) => entry.query.some((id) => id.startsWith('ITEM::Omen of ')));
    expect(Math.max(...omenGroups.map((entry) => entry.query.length))).toBeLessThanOrEqual(8);
  });

  it('put the kinds of poe.ninja exchange items together, tiers and levels weakest first', () => {
    // Owner, 2026-12-22: "do them all" (runes, currency, fragments, expedition, uncut gems, verisium, soul cores, idols).
    const group = (name: string) => relatedItems(`ITEM::${name}`, new Map())?.related.map((entry) => entry.name) ?? [];
    const all = (re: RegExp) => names(ITEMS_ITERATOR('"tradeTag":')).filter((name) => re.test(name));
    expect(group('Greater Iron Rune')).toEqual(['Lesser Iron Rune', 'Iron Rune', 'Greater Iron Rune', 'Perfect Iron Rune']);
    expect(group('Perfect Charging Rune')).toEqual(['Charging Rune', 'Greater Charging Rune', 'Perfect Charging Rune']);
    expect(all(/^Perfect \w+ Rune$/).filter((name) => group(name).length < 3)).toEqual([]);
    expect(group("Yugul's Orb of Sacrifice")).toHaveLength(4);
    expect(group('Ancient Infuser')).toHaveLength(5);
    expect(group("Gemcutter's Prism")).toEqual(["Armourer's Scrap", "Blacksmith's Whetstone", "Arcanist's Etcher", "Glassblower's Bauble", "Gemcutter's Prism"]);
    expect(group("Ulaman's Gaze")).toHaveLength(4);
    expect(group("Sevira's Second Signet")).toEqual(["Sevira's First Signet", "Sevira's Second Signet", "Sevira's Third Signet"]);
    expect(group('Origin Spark')).toHaveLength(3);
    expect(group('Shattered Triskelion')).toEqual(['Shattered Triskelion', 'The Triskelion Reforged']);
    expect(group('Void Flux')).toEqual(['Blazing Flux', 'Chilling Flux', 'Crackling Flux', 'Void Flux', 'Perfect Flux']);
    const levels = (name: string) => group(name).map((entry) => Number(/Level (\d+)/.exec(entry)?.[1]));
    expect(levels('Thaumaturgic Flux (Level 20)')).toEqual([13, 15, 16, 17, 18, 19, 20]);
    expect(levels('Uncut Skill Gem (Level 7)')).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(levels('Uncut Spirit Gem (Level 4)')).toEqual(Array.from({ length: 17 }, (_, i) => i + 4));
    expect(levels('Uncut Support Gem (Level 1)')).toEqual([1, 2, 3, 4, 5]);
    expect(group('Runic Alloy')).toHaveLength(13);
    expect(group('Warding Starlit Ore')).toHaveLength(4);
    expect(group("Olroth's Crest of the Sun")).toHaveLength(4);
    expect(group('Soul Core of Xopec')).toEqual(all(/^Soul Core of /));
    expect(group("Atziri's Soul Core of Vitality")).toHaveLength(4);
    expect(group("Jiquani's Soul Core of Snares")).toHaveLength(13);
    expect(group('Wolf Idol')).toHaveLength(13);
    expect(group('Idol of Silk')).toHaveLength(16);
    expect(group('Carved Majesty')).toHaveLength(4);
  });

  it("are priced by the game's exchange too: it knows their ids", () => {
    // Traded in Conquerors of Wraeclast (the app's own exchange cache, 2026-12-21); poe2wiki.net gives each item's id.
    const ids = JSON.parse(readFileSync(new URL('../public/data/exchange-ids.json', import.meta.url), 'utf-8')) as Record<string, string>;
    const names = Object.entries(ids).filter(([id]) => id.startsWith('Currency/ConquerorsReforge')).map(([, name]) => name);
    expect(names).toHaveLength(17);
    expect(names.filter((name) => !ITEM_BY_REF('ITEM', name))).toEqual([]);
  });

  it('have every Legacy that is traded, with its unique', () => {
    const legacies = names(ITEMS_ITERATOR('"refName": "Legacy of ')).filter((name) => name.startsWith('Legacy of '));
    expect(legacies.length).toBeGreaterThan(60);
    const expected = (name: string) => (ITEM_BY_REF('UNIQUE', name.slice('Legacy of '.length)) ? 2 : 1);
    expect(legacies.filter((name) => groupOf(`ITEM::${name}`).length !== expected(name))).toEqual([]);
  });

  it('still show when one of their items is unknown', () => {
    const group = relatedItems('UNIQUE::The Changing Seasons // Seal Relic', new Map())!;
    expect(group.related.map((entry) => entry.name)).toEqual(['The Changing Seasons']);
    expect(group.items.map((entry) => entry.name)).toEqual(['Sandstorm Visage']);
    // Nothing but the item itself is left: no list.
    expect(relatedItems('UNIQUE::The Burden of Leadership // Tapestry Relic', new Map())).toBeNull();
  });
});
