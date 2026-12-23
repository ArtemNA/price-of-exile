// Runes saved for a kind of item (EE2 `savedAugments`): a price check puts them into empty sockets.

import { beforeAll, describe, expect, it } from 'vitest';
import { parseClipboard, type ParsedItem } from '@/parser';
import { defaultSettings, upgradeSettings } from '../src/app/core/settings';
import { applyEdits, type ItemEdits, NO_EDITS, savedEdits, saveScopes } from '../src/app/price-check/item-editor';
import { loadGameDataFromDisk } from './game-data';
import * as items from './items';

beforeAll(loadGameDataFromDisk);

const parse = (text: string): ParsedItem => parseClipboard(text)._unsafeUnwrap();

describe('saved runes', () => {
  const IRON = 'Greater Iron Rune';
  const emptyBow = () =>
    parse(
      items.RARE_BOW.replace('38% increased Physical Damage (rune)\nBow Attacks fire an additional Arrow (rune)\n--------\n', '')
        .replace('Sockets: S S S', 'Sockets: S S')
        .replace('--------\nCorrupted\n', ''),
    );
  const names = (edits: ItemEdits) => Object.entries(edits.augments).map(([index, augment]) => [Number(index), augment.refName]);

  it('go into every empty socket, the kind of item before its group', () => {
    const bow = emptyBow();
    expect(bow.augmentSockets!.augments).toEqual([null, null]);
    expect(names(savedEdits(bow, { martialWeapon: [IRON] }))).toEqual([[0, IRON], [1, IRON]]);
    const both = savedEdits(bow, { martialWeapon: ['Greater Storm Rune'], Bow: [IRON, null] });
    expect(names(both)).toEqual([[0, IRON]]);
    expect(both.saved).toBe(true);
  });

  it('count in what the check searches, and Reset leaves the item as copied', () => {
    const bow = emptyBow();
    const checked = applyEdits(bow, savedEdits(bow, { Bow: [IRON] }));
    expect(checked.weaponPHYSICAL!).toBeGreaterThan(bow.weaponPHYSICAL!);
    expect(applyEdits(bow, NO_EDITS)).toBe(bow);
  });

  it('stay out of an item with runes, of another kind, of a unique, and when none fits', () => {
    expect(savedEdits(parse(items.RARE_BOW), { Bow: [IRON] })).toBe(NO_EDITS);
    expect(savedEdits(emptyBow(), { armour: [IRON], casterWeapon: [IRON] })).toBe(NO_EDITS);
    expect(savedEdits(parse(items.UNIQUE_FOCUS), { armour: [IRON], Focus: [IRON] })).toBe(NO_EDITS);
    expect(savedEdits(emptyBow(), { Bow: ['No Such Rune'] })).toBe(NO_EDITS);
    expect(savedEdits(emptyBow(), {})).toBe(NO_EDITS);
  });

  it('can be saved for the category and its group', () => {
    const scopes = (text: string) => saveScopes(parse(text).category!).map((scope) => scope.id);
    expect(scopes(items.RARE_BOW)).toEqual(['Bow', 'martialWeapon']);
    expect(scopes(items.NORMAL_HELMET)).toEqual(['Helmet', 'armour']);
    expect(scopes(items.RARE_SCEPTRE)).toEqual(['Sceptre']);
  });

  it('are read back from the settings, broken entries left out', () => {
    const read = (savedRunes: unknown) => upgradeSettings({ ...defaultSettings(), priceCheck: { ...defaultSettings().priceCheck, savedRunes } }).priceCheck.savedRunes;
    expect(read({ Bow: [IRON, null], armour: 'x', all: [], Wand: [1] })).toEqual({ Bow: [IRON, null] });
    expect(read(undefined)).toEqual({});
  });
});
