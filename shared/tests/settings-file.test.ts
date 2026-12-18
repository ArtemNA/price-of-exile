import { describe, expect, it } from 'vitest';
import { applyChange, isEmptyFile, joinSettings, type SettingsFile, splitSettings, withOwnCommands, withOwnHotkey } from '../settings-file';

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

  it('gives one game a hotkey or commands of its own and takes them back', () => {
    const file: SettingsFile = { common: { hotkeys: { a: '1', b: '2' }, commands: ['shared'] }, poe2: {} };
    const shared = joinSettings(file, 'poe2') as Parameters<typeof withOwnHotkey>[0] & Parameters<typeof withOwnCommands>[0];
    let own = { ...shared, ...withOwnHotkey(shared, 'b', true), ...withOwnCommands(shared, true) };
    expect(own).toMatchObject({ hotkeyOverrides: { b: '2' }, commandsOverride: ['shared'] });
    own = { ...own, hotkeys: { a: '1', b: '9' } };
    const saved = splitSettings(file, 'poe2', shared, own);
    expect(saved.common).toEqual(file.common);
    expect(joinSettings({ common: saved.common, poe2: saved.own }, 'poe2')!['hotkeys']).toEqual({ a: '1', b: '9' });
    const back = { ...own, ...withOwnHotkey(own, 'b', false), ...withOwnCommands(own, false) };
    const again = splitSettings({ common: saved.common, poe2: saved.own }, 'poe2', own, back);
    expect(joinSettings({ common: again.common, poe2: again.own }, 'poe2')).toMatchObject({ hotkeys: { a: '1', b: '2' }, commands: ['shared'] });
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
