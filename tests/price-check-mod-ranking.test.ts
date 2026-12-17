// Which stat filters a price check turns on by itself for magic and rare items (mod ranking,
// src/lib/ee2/web/price-check/filters/rank-mods.ts). The expected picks for the Montante, the
// Two-Point Quiver and the Giant Maul are the ones the owner showed as right (2026-12-16); the item
// texts are rebuilt from their screenshots, so tiers and ranges are approximate.
import { parseClipboard } from "@/parser";
import { init } from "@/assets/data";
import { setupTests } from "@specs/vitest.setup";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { createTestCreateOptions } from "@specs/helper";
import { beforeAll, describe, expect, it } from "vitest";

const MONTANTE = `Item Class: Two Hand Swords
Rarity: Magic
Reliable Montante of Thirst
--------
Physical Damage: 60-140
Critical Hit Chance: 6.50%
Attacks per Second: 1.15
--------
Requires: Level 56
--------
Item Level: 65
--------
{ Implicit Modifier }
20% increased Area of Effect for Attacks (implicit)
--------
{ Prefix Modifier "Reliable" (Tier: 8) — Attack }
+34(33-60) to Accuracy Rating
{ Suffix Modifier "of Thirst" (Tier: 2) — Mana, Physical, Attack }
Leeches 7.63(7-7.9)% of Physical Damage as Mana
`;

const QUIVER = `Item Class: Quivers
Rarity: Rare
Storm Fletch
Two-Point Quiver
--------
Requires: Level 52
--------
Item Level: 65
--------
{ Implicit Modifier }
22(20-30)% increased Accuracy Rating (implicit)
--------
{ Prefix Modifier "Frosted" (Tier: 5) — Damage, Elemental, Cold, Attack }
Adds 7(6-8) to 12(11-13) Cold damage to Attacks
{ Prefix Modifier "Serrated" (Tier: 2) — Damage, Physical, Attack }
Adds 11(10-12) to 19(18-21) Physical Damage to Attacks
{ Prefix Modifier "Smouldering" (Tier: 4) — Damage, Elemental, Fire, Attack }
Adds 13(12-15) to 20(19-23) Fire damage to Attacks
{ Suffix Modifier "of Puncturing" (Tier: 6) — Damage, Critical, Attack }
12(10-14)% increased Critical Damage Bonus for Attack Damage
`;

// One hybrid prefix: its physical part is in the physical DPS, its accuracy is a filter of its own.
const MAUL = `Item Class: Two Hand Maces
Rarity: Magic
Reaver's Giant Maul
--------
Quality: +20% (augmented)
Physical Damage: 163-325
Critical Hit Chance: 5.00%
Attacks per Second: 1.00
--------
Requires: Level 61
--------
Item Level: 65
--------
{ Prefix Modifier "Reaver's" (Tier: 4) — Damage, Physical, Attack }
40(35-44)% increased Physical Damage
+126(101-135) to Accuracy Rating
`;

const RING = `Item Class: Rings
Rarity: Rare
Doom Loop
Ruby Ring
--------
Requires: Level 60
--------
Item Level: 75
--------
{ Implicit Modifier }
+25(20-30)% to Fire Resistance (implicit)
--------
{ Prefix Modifier "Vigorous" (Tier: 2) — Life }
+95(85-99) to maximum Life
{ Prefix Modifier "Glowing" (Tier: 6) — Mana }
+40(35-44) to maximum Mana
{ Suffix Modifier "of the Kiln" (Tier: 3) — Elemental, Fire, Resistance }
+31(31-35)% to Fire Resistance
{ Suffix Modifier "of Light" (Tier: 1) }
15(10-15)% increased Light Radius
`;

const BOOTS = `Item Class: Boots
Rarity: Rare
Gale Stride
Cavalry Boots
--------
Evasion Rating: 120
--------
Requires: Level 50
--------
Item Level: 70
--------
{ Prefix Modifier "Cheetah's" (Tier: 2) — Speed }
30% increased Movement Speed
{ Prefix Modifier "Robust" (Tier: 5) — Life }
+60(55-69) to maximum Life
{ Suffix Modifier "of the Squall" (Tier: 4) — Elemental, Lightning, Resistance }
+25(21-25)% to Lightning Resistance
{ Suffix Modifier "of Fortitude" (Tier: 3) }
+50(41-55) to Stun Threshold
`;

/** statRefs of the filters the active preset turns on. */
function picked(text: string): string[] {
  const item = parseClipboard(text)._unsafeUnwrap();
  const { presets, active } = createPresets(item, createTestCreateOptions());
  const preset = presets.find((p) => p.id === active)!;
  return preset.stats.filter((filter) => !filter.disabled).map((filter) => filter.statRef).sort();
}

describe("mod ranking picks the filters of magic and rare items", () => {
  beforeAll(async () => {
    setupTests();
    await init("en");
  });

  it("magic Montante: both of its mods, not the base's physical DPS", () => {
    expect(picked(MONTANTE)).toEqual(["# to Accuracy Rating", "Leeches #% of Physical Damage as Mana"]);
  });

  it("magic Giant Maul: the physical DPS its hybrid mod raises, not the same mod's accuracy again", () => {
    expect(picked(MAUL)).toEqual(["Physical DPS: #"]);
  });

  it("rare Two-Point Quiver: its four damage mods, not the implicit", () => {
    expect(picked(QUIVER)).toEqual([
      "#% increased Critical Damage Bonus for Attack Damage",
      "Adds # to # Cold damage to Attacks",
      "Adds # to # Fire damage to Attacks",
      "Adds # to # Physical Damage to Attacks",
    ]);
  });

  it("rare ring: life and resistance totals, not mana or light radius", () => {
    expect(picked(RING)).toEqual(["#% total Elemental Resistance", "+# total maximum Life"]);
  });

  it("rare ring without tags in its text (another game language): tags read from the stats", () => {
    const untagged = RING.replace(/ — [A-Za-z, ]+ }/g, " }");
    expect(untagged).not.toContain("— Life");
    expect(picked(untagged)).toEqual(["#% total Elemental Resistance", "+# total maximum Life"]);
  });

  it("rare boots: movement speed, life and resistance, not stun threshold or the base's evasion", () => {
    expect(picked(BOOTS)).toEqual(["#% increased Movement Speed", "#% total Elemental Resistance", "+# total maximum Life"]);
  });
});
