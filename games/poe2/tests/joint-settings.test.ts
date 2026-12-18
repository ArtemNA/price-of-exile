import { describe, expect, it } from 'vitest';
import { SETTINGS_VERSION } from '../src/app/constants';
import { storedSettings } from '@shared/core/settings-store';
import { defaultSettings, upgradeSettings } from '../src/app/core/settings';

// The settings file of the joint app (shared/settings-file.ts) as the PoE 2 page reads it.
const open = (file: Parameters<typeof storedSettings>[0]) => upgradeSettings(storedSettings(file));

describe('PoE 2 settings in the file of both games', () => {
  it('opened for the first time: the defaults with the shared settings of PoE 1', () => {
    const common = { theme: 'graphite', uiLanguage: 'uk', hotkeys: { 'price-check': 'Ctrl+KeyQ' }, commands: [{ text: '/hideout', hotkey: 'F6', send: true }] };
    const settings = open({ common, poe1: { configVersion: 3, leagueId: 'Standard', accountName: 'me' } });
    const defaults = defaultSettings();
    expect(settings).toEqual({ ...defaults, ...common, hotkeys: { ...defaults.hotkeys, ...common.hotkeys } });
    expect(settings.configVersion).toBe(SETTINGS_VERSION);
  });

  it('keeps the format version of its own part', () => {
    const old = { merchantOnly: false };
    expect(open({ common: {}, poe2: { configVersion: 1, priceCheck: old } }).priceCheck.listingType).toBe('online');
  });

  it('is new without a file', () => {
    expect(open({})).toEqual(defaultSettings());
  });
});
