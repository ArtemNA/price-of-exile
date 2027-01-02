import type { Type } from '@angular/core';
import type { HotkeyRow } from '@shared/settings/hotkey-list';
import { tr } from '../core/i18n';
import { host } from '../host';
import { aptMapCheck, aptStashGroups, parseAptConfig } from './apt-import';
import { PriceSettings } from './price-settings';

/** Labels and hints are English texts, translated where they are shown. */
export const HOTKEY_ROWS: readonly HotkeyRow[] = [
  { action: 'price-check', label: 'Price check', hint: 'Trade listings and poe.ninja price of the hovered item' },
  { action: 'item-check', label: 'Item check', hint: 'Links and details; on maps, contracts and logbooks the map check' },
  { action: 'wiki', label: 'Open on wiki', hint: 'poewiki.net page of the item, without the popup' },
  { action: 'poedb', label: 'Open on PoEDB', hint: 'poedb.tw page of the item, without the popup' },
  { action: 'craft-of-exile', label: 'Open in Craft of Exile', hint: 'The item in the crafting simulator' },
  { action: 'filterblade', label: 'Open in FilterBlade', hint: 'How your loot filter shows the item' },
  { action: 'stash-search', label: 'Find in stash', hint: 'Types the item name into the stash search' },
  { action: 'stash-panel', label: 'Stash search presets', hint: 'Buttons with your stash searches, between the stash and the inventory' },
  { action: 'craft-panel', label: 'Craft helper', hint: 'Puts the craft helper away and brings it back as you left it; a check of another item in between does not matter' },
  { action: 'browser', label: 'Built-in browser', hint: 'Shows pathofexile.com; pressed again in the browser, back to the game' },
  { action: 'settings', label: 'Open settings', hint: 'This window, from the game' },
  { action: 'price-reader', label: 'Ritual prices', hint: 'Prices on the items of the Ritual window; again to hide them' },
];

/** The blocks of its own in the shared settings window, by the section they stand in. */
export const OWN_SETTINGS: { overlay?: Type<unknown>; hotkeys?: Type<unknown>; tablets?: Type<unknown>; prices: Type<unknown> } = { prices: PriceSettings };

export const searchExample = () => tr('Search text, e.g. "Map Tier"');

/** The app the settings can be imported from. */
export const UPSTREAM = {
  read: () => host.readAptConfig(),
  parse: parseAptConfig,
  stashGroups: aptStashGroups,
  mapCheck: aptMapCheck,
  button: () => tr('Import from Awakened PoE Trade'),
  missing: () => tr('Awakened PoE Trade settings were not found on this computer.'),
  noStash: () => tr('Awakened PoE Trade has no stash search groups.'),
  noMap: () => tr('Awakened PoE Trade has no map check settings.'),
};

/** The settings window came to the front: nothing to read again in this game. */
export function settingsFocused(): void {}
