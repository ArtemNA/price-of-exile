import { describe, expect, it } from 'vitest';
import { matchRows, missedRows, NameMatcher, normalizeName, parseLine, type ReaderLine } from '../src/app/reader/reader-rows';

const line = (text: string, y = 0): ReaderLine => ({ text, x: 300, y, width: 200, height: 18 });

// What the Windows OCR read from pictures of the panel (the probe of 2026-12-11), slips included.
const EN_READ = [
  'CowbimtlDYß',
  'lx Greater Jeweller\'s Orb',
  '3x Gemcutter\'s Prism',
  '3x Glassblower\'s Bauble',
  '2x Cemcutter\'s Prism',
  'IX Lesser Jeweller\'s Orb',
  'Uncut Spirit Gem',
  '2x Orb of Transmutation',
  'lx Courtesan Mannan\'s Rune of Cruelty',
  'IX Lesser Stone Rune ( ,',
  '3x Perfect Orb of Augmentation',
];

const NAMES = [
  ['ITEM', "Greater Jeweller's Orb"],
  ['ITEM', "Lesser Jeweller's Orb"],
  ['ITEM', "Gemcutter's Prism"],
  ['ITEM', "Glassblower's Bauble"],
  ['ITEM', 'Uncut Spirit Gem'],
  ['ITEM', 'Orb of Transmutation'],
  ['ITEM', 'Orb of Augmentation'],
  ['ITEM', 'Perfect Orb of Augmentation'],
  ['ITEM', "Courtesan Mannan's Rune of Cruelty"],
  ['ITEM', 'Lesser Stone Rune'],
  ['ITEM', 'Greater Stone Rune'],
].map(([ns, name]) => ({ ns, name, refName: name }));

describe('price reader rows', () => {
  it('reads the quantity, with "IX" / "lx" as 1x', () => {
    expect(parseLine(line('3x Gemcutter\'s Prism'))).toMatchObject({ quantity: 3, read: "Gemcutter's Prism" });
    expect(parseLine(line('IX Lesser Jeweller\'s Orb'))).toMatchObject({ quantity: 1, read: "Lesser Jeweller's Orb" });
    expect(parseLine(line('lx Katla\'s Gloom'))).toMatchObject({ quantity: 1, read: "Katla's Gloom" });
    expect(parseLine(line('Uncut Spirit Gem'))).toMatchObject({ quantity: 1, read: 'Uncut Spirit Gem' });
    expect(parseLine(line('Руна агонии Фенумы (1)'))).toMatchObject({ quantity: 1, read: 'Руна агонии Фенумы' });
    // Read at 2x (2026-12-15): scraps after the count.
    expect(parseLine(line('Руна высушивания Фенумы (1) , )'))).toMatchObject({ quantity: 1, read: 'Руна высушивания Фенумы' });
    expect(parseLine(line('Руна плетения Фенумы (2) |'))).toMatchObject({ quantity: 2, read: 'Руна плетения Фенумы' });
    expect(parseLine(line('IX Lesser Stone Rune ( ,'))).toMatchObject({ quantity: 1, read: 'Lesser Stone Rune' });
    expect(parseLine(line('21:5'))).toBeNull();
  });

  it('matches names with OCR slips, never guessing between two equally close', () => {
    const matcher = new NameMatcher(NAMES);
    expect(matcher.match("Cemcutter's Prism")?.name).toBe("Gemcutter's Prism");
    expect(matcher.match('CowbimtlDYß')).toBeNull();
    // "Lesser" and "Greater" differ too much to be a slip.
    expect(matcher.match('Gesser Stone Rune')?.name).toBe('Lesser Stone Rune');
    expect(normalizeName('Ёлка’s  Orb')).toBe('елка s orb');
  });

  // A panel of 2026-12-22: the ornament right of the text came as ".C", and the short name fell out.
  it('reads a name with the parchment ornament after it taken for letters', () => {
    const names = ['Blazing Flux', 'Chilling Flux', 'Crackling Flux', 'Rage I', 'Rage', 'Uncut Skill Gem', 'Uncut Skill Gem (Level 19)'];
    const matcher = new NameMatcher(names.map((name) => ({ ns: 'ITEM', name, refName: name })));
    const read = ['lx Crackling Flux t', 'lx Blazing Flux .C', 'IX Chilling Flux', "2x BIazing Flux 'f", 'lx Uncut Skill Gem (Level 19) .C'];
    expect(matchRows(read.map((text) => line(text)), matcher).map((row) => `${row.quantity}x ${row.item.name}`)).toEqual([
      '1x Crackling Flux',
      '1x Blazing Flux',
      '1x Chilling Flux',
      '2x Blazing Flux',
      '1x Uncut Skill Gem (Level 19)',
    ]);
    expect(matcher.match('Rage I')?.name).toBe('Rage I');
    // Another tier is another item: no price instead of a wrong one.
    expect(matcher.match('Rage ll')).toBeNull();
    expect(parseLine(line('Жгучий расплав (3) .C'))).toMatchObject({ quantity: 3, read: 'Жгучий расплав' });
  });

  // A short name allows one slip: a misread count taken for a part of it made the whole row fall out.
  it('reads a short name whose count was misread', () => {
    const matcher = new NameMatcher(['Chaos Orb', 'Vaal Orb', 'Rage', 'Rage I', 'Сфера хаоса'].map((name) => ({ ns: 'ITEM', name, refName: name })));
    const read = (text: string) => matchRows([line(text)], matcher).map((row) => `${row.quantity}${row.countUnsure ? '?' : ''}x ${row.item.name}`)[0];
    for (const text of ['1x Chaos Orb', 'tx Chaos Orb', '.lx Chaos Orb', '1x. Chaos Orb', '1K Chaos Orb', 'l Chaos Orb', '1XChaos Orb', 'IxChaos Orb']) {
      expect(read(text), text).toBe('1x Chaos Orb');
    }
    for (const text of ['Сфера хаоса (1)', 'Сфера хаоса (l)', 'Сфера хаоса (1', 'Сфера хаоса 1)', 'Сфера хаоса ( 1 )']) {
      expect(read(text), text).toBe('1x Сфера хаоса');
    }
    expect(read('2K Vaal Orb')).toBe('2x Vaal Orb');
    // The count cannot be told: one's price, not a guess at the stack's.
    expect(read('Zx Chaos Orb')).toBe('1?x Chaos Orb');
    expect(read('lx Rage ll')).toBeUndefined();
  });

  it('keeps a row whose item is not known, not other text of the panel', () => {
    const lines = ['1x Some New Rune', "3x Gemcutter's Prism", 'Runeshape Combinations', 'CowbimtlDYß', 'Новая руна (2)'].map((text) => line(text));
    expect(missedRows(lines, matchRows(lines, new NameMatcher(NAMES))).map((row) => row.read)).toEqual(['Some New Rune', 'Новая руна']);
  });

  it('finds an item the game data does not have yet by poe.ninja\'s name', () => {
    const ninja = new NameMatcher([{ ns: 'ITEM', name: 'Ancient Rune of Blades', refName: 'Ancient Rune of Blades' }]);
    const rows = matchRows([line('1x Ancient Rune of Blades'), line("3x Gemcutter's Prism"), line('Runeshape Combinations')], new NameMatcher(NAMES), ninja);
    expect(rows.map((row) => [row.item.name, row.ninjaOnly ?? false])).toEqual([
      ['Ancient Rune of Blades', true],
      ["Gemcutter's Prism", false],
    ]);
    // Without the fallback it is left out, as before.
    expect(matchRows([line('1x Ancient Rune of Blades')], new NameMatcher(NAMES))).toEqual([]);
  });

  it('turns the probe lines into the rows of the panel', () => {
    const rows = matchRows(EN_READ.map((text, i) => line(text, i * 49)), new NameMatcher(NAMES));
    expect(rows.map((row) => `${row.quantity}x ${row.item.name}`)).toEqual([
      "1x Greater Jeweller's Orb",
      "3x Gemcutter's Prism",
      "3x Glassblower's Bauble",
      "2x Gemcutter's Prism",
      "1x Lesser Jeweller's Orb",
      '1x Uncut Spirit Gem',
      '2x Orb of Transmutation',
      "1x Courtesan Mannan's Rune of Cruelty",
      '1x Lesser Stone Rune',
      '3x Perfect Orb of Augmentation',
    ]);
  });
});
