// Game patch of 2026-12-17 and the trade site data of that day: records copied from our
// generator (poe-data-generator/poe1) into public/data, see docs/FINDINGS.md F-89.
import { beforeAll, describe, expect, it } from 'vitest';
import { parseClipboard, type ParsedItem } from '@/parser';
import { ITEM_BY_REF, STAT_BY_REF_V2, type Stat } from '../src/lib/apt/data';
import type { StatFilter } from '../src/lib/apt/web/price-check/filters/interfaces';
import { createTradeRequest } from '../src/lib/apt/web/price-check/trade/pathofexile-trade';
import { activePreset, createItemPresets } from '../src/app/price-check/price-check';
import { loadGameDataFromDisk, loadGameDataInLanguage } from './game-data';

function parse(text: string): ParsedItem {
  const result = parseClipboard(text);
  if (result.isErr()) throw new Error(`parse failed: ${result.error}`);
  return result.value;
}

/** The stat record with this ref (a group lookup returns its member with that ref). */
function statByRef(ref: string): Stat | undefined {
  const found = STAT_BY_REF_V2(ref);
  return found && 'stats' in found ? found.stats.find((s) => s.ref === ref) : found;
}

/** Trade ids of the stat filters the price check builds for the item. */
function tradeIds(item: ParsedItem): string[] {
  const { stats } = activePreset(createItemPresets(item, 'Standard'));
  return (stats as StatFilter[]).flatMap((s) => s.tradeId);
}

/** A legacy unique quiver, as the trade site now lists it: on the Ornate Quiver base. */
const legacyQuiver = (name: string) => `Item Class: Quivers
Rarity: Unique
${name}
Ornate Quiver
--------
Requirements:
Level: 45
--------
Item Level: 80
--------
`;

const rareBelt = (header: string, line: string) => `Item Class: Belts
Rarity: Rare
Grim Cord
Leather Belt
--------
Requirements:
Level: 60
--------
Item Level: 84
--------
{ Implicit Modifier — Life }
+30(25-40) to maximum Life
--------
${header}
${line}
`;

const LEGACY_QUIVERS = [
  "Ahuana's Bite", "Asphyxia's Wrath", 'Blackgleam', 'Craghead', 'Drillneck', "Hyrri's Bite",
  "Maloney's Nightfall", 'Rearguard', "Rigwald's Quills", "Saemus' Gift", "Scorpion's Call",
  'Skirmish', 'Soul Strike', 'The Poised Prism', 'The Shattered Divinity',
];

describe('English data', () => {
  beforeAll(loadGameDataFromDisk);

  it.each(LEGACY_QUIVERS)('knows the legacy %s on Ornate Quiver and searches that base', (name) => {
    const item = parse(legacyQuiver(name));
    expect(item.info.refName).toBe(name);
    expect(item.info.unique?.base).toBe('Ornate Quiver');
    expect(item.category).toBe('Quiver');
    const { filters, stats } = activePreset(createItemPresets(item, 'Standard'));
    const query = createTradeRequest(filters, stats).query;
    expect(query.name).toBe(name);
    expect(query.type).toBe('Ornate Quiver');
  });

  it('keeps the current base of a unique that also has a legacy Ornate Quiver version', () => {
    const item = parse(legacyQuiver('Drillneck').replace('Ornate Quiver', 'Penetrating Arrow Quiver'));
    expect(item.info.unique?.base).toBe('Penetrating Arrow Quiver');
  });

  it('reads the new "Supported by Cull the Weak" mod, zero-width space and all', () => {
    const item = parse(rareBelt(
      '{ Prefix Modifier "Executioner\'s" (Tier: 1) }',
      'Socketed Gems are Supported by Level 20 ​Cull the Weak Support',
    ));
    expect(item.unknownModifiers).toEqual([]);
    expect(item.category).toBe('Belt');
    expect(tradeIds(item)).toContain('explicit.effect_1578227718');
  });

  it('reads "Gain # Rage on Hit with Axes or Swords" (Zorath\'s abyss jewel mod)', () => {
    const jewel = `Item Class: Abyss Jewels
Rarity: Rare
Grim Eye
Murderous Eye Jewel
--------
Abyss
--------
Requirements:
Level: 68
--------
Item Level: 84
--------
{ Prefix Modifier "Zorath's" (Rank: 1) }
Gain 1 Rage on Hit with Axes or Swords
--------
Place into an Abyssal Socket on an Item or into an allocated Jewel Socket on the Passive Skill Tree. Right click to remove from the Socket.
`;
    const item = parse(jewel);
    expect(item.unknownModifiers).toEqual([]);
    expect(item.category).toBe('Abyss Jewel');
    expect(tradeIds(item)).toContain('explicit.stat_2232902307');
  });

  it('reads "#% increased Damage for each Trap and Mine you have", fractured too', () => {
    const header = '{ Prefix Modifier "Saboteur\'s" (Tier: 1) — Damage }';
    const item = parse(rareBelt(header, '4(3-5)% increased Damage for each Trap and Mine you have'));
    expect(item.unknownModifiers).toEqual([]);
    expect(tradeIds(item)).toContain('explicit.stat_1351682252');

    const fractured = parse(rareBelt(header.replace('{ Prefix', '{ Fractured Prefix'), '4(3-5)% increased Damage for each Trap and Mine you have'));
    expect(fractured.unknownModifiers).toEqual([]);
    expect(fractured.isFractured).toBe(true);
    expect(tradeIds(fractured)).toContain('fractured.stat_1351682252');
  });

  it('has the trade ids the site added to known stats', () => {
    const ids = (ref: string) => Object.values(statByRef(ref)?.trade.ids ?? {}).flat();
    expect(ids('Area contains a buried Pandemonium Sentinel')).toContain('fractured.stat_70969043');
    expect(ids('Grants Level # Summon Harbinger of Storms')).toContain('implicit.effect_668260863');
    expect(ids('Gain # Rage on Hit with Axes or Swords')).toContain('fractured.stat_2232902307');
  });

  it('adds the base the legacy uniques name', () => {
    expect(ITEM_BY_REF('ITEM', 'Ornate Quiver')?.[0].craftable?.category).toBe('Quiver');
  });
});

describe('Russian data', () => {
  beforeAll(() => loadGameDataInLanguage('ru'));

  it('knows the legacy uniques on Ornate Quiver in Russian data too', () => {
    for (const name of LEGACY_QUIVERS) {
      const bases = (ITEM_BY_REF('UNIQUE', name) ?? []).map((u) => u.unique?.base);
      expect(bases, name).toContain('Ornate Quiver');
    }
  });

  it('has the new stats in Russian data', () => {
    for (const ref of ['Socketed Gems are Supported by Level # Cull the Weak Support', 'Gain # Rage on Hit with Axes or Swords', '#% increased Damage for each Trap and Mine you have']) {
      expect(statByRef(ref), ref).toBeDefined();
    }
  });
});
