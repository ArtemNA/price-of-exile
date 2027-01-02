import type { Type } from '@angular/core';
import type { HotkeyRow } from '@shared/settings/hotkey-list';
import { refreshCopyKeys } from '../core/host-config';
import { tr } from '../core/i18n';
import { host } from '../host';
import { CopyKeySettings } from './copy-key-settings';
import { ee2MapCheck, ee2StashGroups, parseEe2Config } from './ee2-import';
import { PriceSettings } from './price-settings';
import { RuneSettings } from './rune-settings';
import { TabletSettings } from './tablet-settings';

/** Labels and hints are English texts, translated where they are shown. */
export const HOTKEY_ROWS: readonly HotkeyRow[] = [
  { action: 'price-check', label: 'Price check', hint: 'Trade listings and poe.ninja price of the hovered item' },
  { action: 'item-check', label: 'Item check', hint: 'Links and details; on waystones and logbooks the map check' },
  { action: 'wiki', label: 'Open on wiki', hint: 'poe2wiki.net page of the item, without the popup' },
  { action: 'poedb', label: 'Open on PoEDB', hint: 'poe2db.tw page of the item, without the popup' },
  { action: 'craft-of-exile', label: 'Open in Craft of Exile', hint: 'The item in the crafting simulator' },
  { action: 'filterblade', label: 'Open in FilterBlade', hint: 'How your loot filter shows the item' },
  { action: 'stash-search', label: 'Find in stash', hint: 'Types the item name into the stash search' },
  { action: 'stash-panel', label: 'Stash search presets', hint: 'Buttons with your stash searches, between the stash and the inventory' },
  { action: 'craft-panel', label: 'Craft helper', hint: 'Puts the craft helper away and brings it back as you left it; a check of another item in between does not matter' },
  { action: 'browser', label: 'Built-in browser', hint: 'Shows pathofexile.com; pressed again in the browser, back to the game' },
  { action: 'settings', label: 'Open settings', hint: 'This window, from the game' },
  { action: 'runes', oneGame: true, label: 'Rune overlay', hint: 'Expedition rune order over the game, on and off' },
  { action: 'price-reader', label: 'Expedition and Ritual prices', hint: 'Prices beside the rows of the Runeshape Combinations panel or on the items of the Ritual window; again to hide them' },
  { action: 'price-reader-watch', oneGame: true, label: 'Price reader: watch mode', hint: 'Follows the Expedition panel all the time (open, scroll, close); a green badge shows it is on' },
];

/** The blocks of its own in the shared settings window, by the section they stand in. */
export const OWN_SETTINGS: { overlay?: Type<unknown>; hotkeys?: Type<unknown>; tablets?: Type<unknown>; prices: Type<unknown> } = { overlay: RuneSettings, hotkeys: CopyKeySettings, prices: PriceSettings, tablets: TabletSettings };

export const searchExample = () => tr('Search text, e.g. "Waystone Tier"');

/** The app the settings can be imported from. */
export const UPSTREAM = {
  read: () => host.readEe2Config(),
  parse: parseEe2Config,
  stashGroups: ee2StashGroups,
  mapCheck: ee2MapCheck,
  button: () => tr('Import from Exiled Exchange 2'),
  missing: () => tr('Exiled Exchange 2 settings were not found on this computer.'),
  noStash: () => tr('Exiled Exchange 2 has no stash search groups.'),
  noMap: () => tr('Exiled Exchange 2 has no map check settings.'),
};

/** The settings window came to the front: the copy key may have been rebound in the game since. */
export const settingsFocused = refreshCopyKeys;
