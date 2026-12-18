import { describe, expect, it } from 'vitest';
import {
  applyChange,
  isEmptyFile,
  joinSettings,
  otherSettings,
  type SettingsFile,
  splitSettings,
  withOwnCommands,
  withOwnHotkey,
  withSameCommands,
  withSameHotkey,
  withSetting,
} from '../settings-file';

const legacy = { configVersion: 3, leagueId: 'L1', theme: 'graphite', hotkeys: { 'price-check': 'Ctrl+KeyQ' }, commands: [{ text: '/hideout' }] };

describe('settings file of both games', () => {
  it('reads the old PoE1 settings whole, and gives PoE2 only the shared part of them', () => {
    expect(joinSettings({ settings: legacy }, 'poe1')).toEqual(legacy);
    const { configVersion, leagueId, ...shared } = legacy;
    expect(joinSettings({ settings: legacy }, 'poe2')).toEqual(shared);
  });

  it('knows a new install', () => {
    expect(isEmptyFile({})).toBe(true);
    expect(isEmptyFile({ settings: legacy })).toBe(false);
    expect(joinSettings({}, 'poe1')).toBeUndefined();
  });

  it('writes the first joint file without losing anything', () => {
    const file: SettingsFile = { settings: legacy };
    const { common, own } = splitSettings(file, 'poe1', undefined, legacy);
    expect(own).toEqual({ configVersion: 3, leagueId: 'L1' });
    expect(joinSettings({ ...file, common, poe1: own }, 'poe1')).toEqual(legacy);
  });

  it('keeps the old shared settings when a page of one game saves before they were moved', () => {
    const now = { theme: 'game', leagueId: 'L2' };
    const { common } = splitSettings({ settings: legacy }, 'poe2', { theme: 'graphite', leagueId: 'L2' }, now);
    expect(common).toEqual({ theme: 'game', hotkeys: legacy.hotkeys, commands: legacy.commands });
  });

  it('writes only what this page changed: the other page may have changed the rest meanwhile', () => {
    const before = { theme: 'game', uiLanguage: 'en', hotkeys: { a: '1', b: '2' }, leagueId: 'L1' };
    const file: SettingsFile = { common: { theme: 'graphite', uiLanguage: 'en', hotkeys: { a: '1', b: '9', 'poe2-only': '3' } } };
    const { common, own } = splitSettings(file, 'poe1', before, { ...before, uiLanguage: 'uk', hotkeys: { a: '5', b: '2' } });
    expect(common).toEqual({ theme: 'graphite', uiLanguage: 'uk', hotkeys: { a: '5', b: '9', 'poe2-only': '3' } });
    expect(own).toEqual({ leagueId: 'L1' });
  });

  it('keeps what one game has different to that game', () => {
    const file: SettingsFile = {
      common: { hotkeys: { a: '1', b: '2' }, commands: ['shared'] },
      poe2: { hotkeyOverrides: { b: '7' }, commandsOverride: ['mine'] },
    };
    expect(joinSettings(file, 'poe1')).toMatchObject({ hotkeys: { a: '1', b: '2' }, commands: ['shared'] });
    const two = joinSettings(file, 'poe2')!;
    expect(two).toMatchObject({ hotkeys: { a: '1', b: '7' }, commands: ['mine'] });
    const { common, own } = splitSettings(file, 'poe2', two, { ...two, hotkeys: { a: '4', b: '8' }, commands: ['new'] });
    expect(common).toEqual({ hotkeys: { a: '4', b: '2' }, commands: ['shared'] });
    expect(own).toEqual({ hotkeyOverrides: { b: '8' }, commandsOverride: ['new'] });
  });

  it('keeps an edited override through later changes of something else', () => {
    const file: SettingsFile = { common: { hotkeys: { a: '1', b: '2' }, commands: ['shared'] }, poe2: { hotkeyOverrides: { b: '7' }, commandsOverride: ['mine'] } };
    const opened = joinSettings(file, 'poe2')!;
    const edited = { ...opened, hotkeys: { a: '1', b: '8' }, commands: ['new'] };
    const first = splitSettings(file, 'poe2', opened, edited);
    const second = splitSettings({ common: first.common, poe2: first.own }, 'poe2', edited, { ...edited, leagueId: 'L2' });
    expect(second.own).toEqual({ hotkeyOverrides: { b: '8' }, commandsOverride: ['new'], leagueId: 'L2' });
  });

  const both: SettingsFile = {
    common: { hotkeys: { a: 'new', b: '2' }, commands: ['new'] },
    poe1: { priceCheck: { searchStatRange: 15, listingCard: 'eye' } },
    poe2: { leagueId: 'L2', priceCheck: { searchStatRange: 10, readerPrices: 'ninja' } },
  };

  it('changes a setting in the other game and nothing else there', () => {
    const file = withSetting('poe2', 'priceCheck.searchStatRange', 15)(both);
    expect(file.poe2).toEqual({ leagueId: 'L2', priceCheck: { searchStatRange: 15, readerPrices: 'ninja' } });
    expect({ common: file.common, poe1: file.poe1 }).toEqual({ common: both.common, poe1: both.poe1 });
  });

  it('never makes a part for a game that was not opened: it would pass for an old format', () => {
    const { poe2, ...one } = both;
    expect(withSetting('poe2', 'accountName', 'me')(one)).toEqual(one);
    expect(otherSettings(one, 'poe1')).toBeNull();
  });

  it('keeps a hotkey just changed for both to one game, and evens them again', () => {
    const own = withOwnHotkey('poe1', 'a', 'new', 'old')(both);
    expect(joinSettings(own, 'poe1')!['hotkeys']).toEqual({ a: 'new', b: '2' });
    expect(otherSettings(own, 'poe1')!['hotkeys']).toEqual({ a: 'old', b: '2' });
    // "Change it there too", asked from either game.
    for (const hotkey of ['new', 'old']) {
      const same = withSameHotkey('a', hotkey)(own);
      for (const game of ['poe1', 'poe2'] as const) expect(joinSettings(same, game)!['hotkeys']).toEqual({ a: hotkey, b: '2' });
      expect(same.poe1).toEqual({ ...(both.poe1 as object), hotkeyOverrides: undefined });
    }
  });

  it('does the same with the chat commands', () => {
    const own = withOwnCommands('poe2', ['new'], ['old'])(both);
    expect([joinSettings(own, 'poe1')!['commands'], joinSettings(own, 'poe2')!['commands']]).toEqual([['old'], ['new']]);
    const same = withSameCommands(['new'])(own);
    expect([joinSettings(same, 'poe1')!['commands'], joinSettings(same, 'poe2')!['commands']]).toEqual([['new'], ['new']]);
  });

  it('passes a change of the other game on as its shared part only', () => {
    const current = { theme: 'game', leagueId: 'L1' };
    const change = { common: { theme: 'graphite' }, own: { leagueId: 'L9' } };
    expect(applyChange(current, 'poe1', { game: 'poe2', ...change })).toEqual({ theme: 'graphite', leagueId: 'L1' });
    expect(applyChange(current, 'poe1', { game: 'poe1', ...change })).toEqual({ theme: 'graphite', leagueId: 'L9' });
  });

  it('survives a damaged file', () => {
    expect(joinSettings({ common: 'x', poe1: [1], settings: null }, 'poe1')).toBeUndefined();
  });
});
