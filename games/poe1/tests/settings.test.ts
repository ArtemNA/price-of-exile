import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { DEFAULT_HOTKEYS, DEFAULT_MAP_CHECK, SETTINGS_VERSION } from '../src/app/constants';
import { defaultSettings, upgradeSettings } from '../src/app/core/settings';
import { themeById } from '../src/app/themes';
import { hotkeyConflicts, hotkeyLabel, recordHotkey } from '../src/app/settings/hotkey';

function key(code: string, mods: { ctrl?: boolean; alt?: boolean; shift?: boolean } = {}, key = code) {
  return { code, key, ctrlKey: Boolean(mods.ctrl), altKey: Boolean(mods.alt), shiftKey: Boolean(mods.shift) };
}

describe('settings', () => {
  it('upgrades the localStorage format of the first versions', () => {
    const marks = { ...DEFAULT_MAP_CHECK, profile: 2 };
    const settings = upgradeSettings({ language: 'en', useIntlSite: true, accountName: 'me', leagueId: 'Keepers', mapCheck: marks });
    expect(settings).toEqual({
      ...defaultSettings(),
      useIntlSite: true,
      accountName: 'me',
      leagueId: 'Keepers',
      mapCheck: marks,
    });
    expect(settings.configVersion).toBe(SETTINGS_VERSION);
    expect(settings.hotkeys).toEqual(DEFAULT_HOTKEYS);
  });

  it('gives old settings the default chat commands and keeps edited ones', () => {
    expect(upgradeSettings({ language: 'en' }).commands.map((c) => [c.text, c.hotkey])).toEqual([
      ['/hideout', 'F5'],
      ['/exit', 'F9'],
      ['@last ty', null],
      ['/invite @last', null],
      ['/tradewith @last', null],
      ['/hideout @last', null],
    ]);
    const commands = [{ text: '/kingsmarch', hotkey: 'F6', send: true }];
    expect(upgradeSettings({ configVersion: 1, commands }).commands).toEqual(commands);
    expect(upgradeSettings({ configVersion: 1, commands: 'broken' }).commands).toEqual(defaultSettings().commands);
  });

  it('gives old settings the stash search presets and the panel hotkey', () => {
    const settings = upgradeSettings({ configVersion: 1, hotkeys: { 'price-check': 'Ctrl+KeyD' } });
    expect(settings.hotkeys['stash-panel']).toBe('Alt+KeyF');
    expect(settings.stashSearch.map((group) => group.title)).toEqual(['Map rolling', 'Dump sorting']);
    expect(settings.stashSearch[0].entries.map((entry) => entry.text)).not.toContain('Reflect');
    const groups = [{ id: 7, title: 'Mine', enableHotkeys: false, entries: [] }];
    expect(upgradeSettings({ configVersion: 1, stashSearch: groups }).stashSearch).toEqual(groups);
  });

  it('does not take a key already given to something else for the new craft helper hotkey', () => {
    const of = (more: object) => upgradeSettings({ configVersion: SETTINGS_VERSION, hotkeys: { wiki: null }, ...more }).hotkeys['craft-panel'];
    expect(of({})).toBe('Alt+KeyC');
    expect(of({ hotkeys: { wiki: 'Alt+KeyC' } })).toBeNull();
    expect(of({ commands: [{ text: '/hideout', hotkey: 'Alt+KeyC', send: true }] })).toBeNull();
    expect(of({ stashSearch: [{ id: 1, title: 'x', enableHotkeys: true, entries: [{ id: 1, name: '', text: 'x', hotkey: 'Alt+KeyC' }] }] })).toBeNull();
    // Given to both by the player: left alone, the settings mark it.
    expect(of({ hotkeys: { wiki: 'Alt+KeyC', 'craft-panel': 'Alt+KeyC' } })).toBe('Alt+KeyC');
  });

  it('gives old settings Shift+Space to open the settings from the game, as in APT', () => {
    const settings = upgradeSettings({ configVersion: 1, hotkeys: { 'price-check': 'Ctrl+KeyD' } });
    expect(settings.hotkeys.settings).toBe('Shift+Space');
    // Someone who cleared it keeps it cleared.
    expect(upgradeSettings({ configVersion: 1, hotkeys: { settings: null } }).hotkeys.settings).toBeNull();
  });

  it('leaves out the hotkeys only PoE 2 has', () => {
    const hotkeys = { ...DEFAULT_HOTKEYS, runes: 'Alt+KeyD' };
    expect(upgradeSettings({ configVersion: SETTINGS_VERSION, hotkeys }).hotkeys).toEqual(DEFAULT_HOTKEYS);
  });

  it('fills missing nested fields and survives a damaged file', () => {
    const settings = upgradeSettings({ configVersion: 1, hotkeys: { wiki: 'Alt+KeyW' }, priceCheck: { searchStatRange: 5 } });
    expect(settings.hotkeys).toEqual({ ...DEFAULT_HOTKEYS, wiki: 'Alt+KeyW' });
    expect(settings.priceCheck).toEqual({ ...defaultSettings().priceCheck, searchStatRange: 5 });
    expect(upgradeSettings('not json')).toEqual(defaultSettings());
    expect(upgradeSettings(null)).toEqual(defaultSettings());
  });
});

describe('hotkey recording', () => {
  it('records modifiers and the key code', () => {
    expect(recordHotkey(key('KeyD', { ctrl: true, shift: true }, 'D'))).toEqual({ hotkey: 'Ctrl+Shift+KeyD' });
    expect(recordHotkey(key('F5'))).toEqual({ hotkey: 'F5' });
    expect(recordHotkey(key('Digit1', { alt: true }, '1'))).toEqual({ hotkey: 'Alt+Digit1' });
  });

  it('waits for a key after a modifier, clears on Backspace, cancels on Esc', () => {
    expect(recordHotkey(key('ControlLeft', { ctrl: true }, 'Control'))).toBe('wait');
    expect(recordHotkey(key('IntlBackslash'))).toBe('wait');
    expect(recordHotkey(key('Backspace'))).toBe('clear');
    expect(recordHotkey(key('Escape'))).toBe('cancel');
  });

  it('shows hotkeys readably and finds the ones used twice', () => {
    expect(hotkeyLabel('Ctrl+Shift+KeyD')).toBe('Ctrl + Shift + D');
    expect(hotkeyLabel('Alt+Digit1')).toBe('Alt + 1');
    expect(hotkeyLabel('Numpad3')).toBe('Num 3');
    expect(hotkeyConflicts({ a: 'Ctrl+KeyD', b: 'Ctrl+KeyD', c: 'F5', d: null })).toEqual(new Set(['a', 'b']));
  });
});

describe('listing card setting', () => {
  it('defaults to the eye icon and keeps a valid stored value', () => {
    expect(upgradeSettings({}).priceCheck.listingCard).toBe('eye');
    expect(upgradeSettings({ priceCheck: { listingCard: 'always' } }).priceCheck.listingCard).toBe('always');
  });

  it('falls back to the default for an unknown value', () => {
    expect(upgradeSettings({ priceCheck: { listingCard: 'sometimes' } }).priceCheck.listingCard).toBe('eye');
  });
});

describe('settings version 2 (0.1.20)', () => {
  const v1 = {
    configVersion: 1,
    theme: 'price-of-exile',
    accountName: 'me',
    leagueId: 'Keepers',
    hotkeys: { ...DEFAULT_HOTKEYS, 'price-check': 'Ctrl+Q' },
    stashSearch: [{ id: 7, title: 'Maps', enableHotkeys: true, entries: [{ id: 1, name: 'T16', text: 'tier:16', hotkey: null }] }],
    mapCheck: { ...DEFAULT_MAP_CHECK, profile: 2 },
  };

  it('resets the theme to the default once and keeps everything else', () => {
    const settings = upgradeSettings(v1);
    expect(settings.theme).toBe('');
    expect(settings.configVersion).toBe(SETTINGS_VERSION);
    expect(settings.accountName).toBe('me');
    expect(settings.leagueId).toBe('Keepers');
    expect(settings.hotkeys['price-check']).toBe('Ctrl+Q');
    expect(settings.stashSearch).toEqual(v1.stashSearch);
    expect(settings.mapCheck.profile).toBe(2);
  });

  it('keeps a theme chosen after the reset', () => {
    expect(upgradeSettings({ ...v1, configVersion: SETTINGS_VERSION, theme: 'graphite' }).theme).toBe('graphite');
  });
});

describe('settings version 3: the look of the game, no Awakened PoE Trade theme', () => {
  it('opens whatever theme was saved, without an error, on the look of the game', () => {
    for (const theme of ['', 'apt', 'graphite', 'price-of-exile', 'vaal']) {
      const settings = upgradeSettings({ configVersion: 2, theme, accountName: 'me', leagueId: 'Keepers' });
      expect(settings).toMatchObject({ configVersion: SETTINGS_VERSION, accountName: 'me', leagueId: 'Keepers' });
      expect(themeById(settings.theme).id).toBe('game');
    }
  });

  it('shows the default for a dropped theme named in a current file', () => {
    expect(themeById(upgradeSettings({ configVersion: SETTINGS_VERSION, theme: 'apt' }).theme).id).toBe('game');
  });
});
