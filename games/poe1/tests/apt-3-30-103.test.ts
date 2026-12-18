// APT master 2498730 → 038ff62 (3.30.103): ZWSP removed from data and stripped by the parser,
// "#% increased Chance to Block" folded into the Block filter, Chronicle area level bracket 84,
// Russian "Rare-only" mod headers.
import { beforeAll, describe, expect, it } from 'vitest';
import { parseClipboard, type ParsedItem } from '@/parser';
import type { StatFilter } from '../src/lib/apt/web/price-check/filters/interfaces';
import { activePreset, createItemPresets } from '../src/app/price-check/price-check';
import { parseModInfoLine } from '../src/lib/apt/parser/advanced-mod-desc';
import { ModifierMechanic } from '../src/lib/apt/parser/modifiers';
import { loadGameDataFromDisk, loadGameDataInLanguage } from './game-data';
import * as items from './items';

function parse(text: string): ParsedItem {
  const result = parseClipboard(text);
  if (result.isErr()) throw new Error(`parse failed: ${result.error}`);
  return result.value;
}

describe('English data', () => {
  beforeAll(loadGameDataFromDisk);

  it('reads a gem-granting mod whose copied text has a zero-width space before the gem name', () => {
    const ring = items.RARE_RING.replace(
      '+21(18-22) to Dexterity',
      '+21(18-22) to Dexterity\n{ Suffix Modifier "of Anger" (Tier: 1) }\nGrants Level 20 ​Anger',
    );
    const item = parse(ring);
    expect(item.unknownModifiers).toEqual([]);
    const refs = item.newMods.flatMap((m) => m.stats.map((s) => s.stat.ref));
    expect(refs).toContain('Grants Level # Anger');
  });

  it('folds "increased Chance to Block" into the Block filter of a shield', () => {
    const shield = `Item Class: Shields
Rarity: Rare
Dusk Guard
Ezomyte Tower Shield
--------
Chance to Block: 30% (augmented)
Armour: 474
--------
Requirements:
Level: 64
Str: 159
--------
Item Level: 84
--------
{ Suffix Modifier "of the Citadel" (Tier: 1) }
20% increased Chance to Block
`;
    const item = parse(shield);
    expect(item.unknownModifiers).toEqual([]);
    const stats = activePreset(createItemPresets(item, 'Standard')).stats as StatFilter[];
    expect(stats.some((s) => s.statRef === 'Block: #%')).toBe(true);
    // The search card keeps the mod as a line of its own, off: the Block filter counts it.
    expect(stats.find((s) => s.statRef === '#% increased Chance to Block')?.disabled).toBe(true);
  });

  it('searches a Chronicle of Atzoatl of area level 84+ from 84', () => {
    // APT sets this filter only on the Currency rarity path (create-item-filters.ts), as the game copies it.
    const chronicle = `Item Class: Misc Map Items
Rarity: Currency
Chronicle of Atzoatl
--------
Area Level: 85
--------
Item Level: 85
--------
Open Rooms:
Apex of Atzoatl
--------
Take this item to the Map Device in your hideout to open a portal to the Temple of Atzoatl.
`;
    const { filters } = activePreset(createItemPresets(parse(chronicle), 'Standard'));
    expect(filters.areaLevel?.value).toBe(84);
  });
});

describe('Russian client', () => {
  beforeAll(() => loadGameDataInLanguage('ru'));

  it('tells rare-only prefixes from suffixes', () => {
    const prefix = parseModInfoLine('{ Только редкое Свойство-префикс "Тучный" (Уровень: 4) — Здоровье }');
    const suffix = parseModInfoLine('{ Только редкое Свойство-суффикс "вулкана" (Уровень: 3) — Стихии }');
    expect(prefix).toMatchObject({ mechanic: ModifierMechanic.RareOnly, generation: 'prefix', tier: 4 });
    expect(suffix).toMatchObject({ mechanic: ModifierMechanic.RareOnly, generation: 'suffix', tier: 3 });
  });
});
