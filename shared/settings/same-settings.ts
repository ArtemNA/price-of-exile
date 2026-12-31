import { GAME, GAME_LANGS } from '@game/constants';
import { type Game, GAMES } from '../game';

/** The other game and its name. */
export const OTHER_GAME: Game = GAME === 'poe1' ? 'poe2' : 'poe1';
export const gameLabel = (game: Game) => GAMES.find(({ id }) => id === game)!.label;

interface SameSetting {
  /** Where each game keeps it. */
  path: string | Record<Game, string>;
  /** The value as a text (English, translated when shown). */
  text: (value: never) => string;
  /** Values both games have, when one has more. */
  both?: readonly unknown[];
}

const onOff = (value: boolean) => (value ? 'On' : 'Off');
const CURRENCIES: Record<string, string> = { exalted_chaos_divine: 'Exalted, Chaos or Divine', exalted: 'Exalted Orb', chaos: 'Chaos Orb', divine: 'Divine Orb', exalted_divine: 'Exalted or Divine' };
const CARD_MODES: Record<string, string> = { eye: 'Eye icon', keybind: 'Shift + hover', always: 'Hover', off: 'Off' };

/** Settings that mean the same in both games but are kept for each: what `app-other-game` can offer to change there too. */
export const SAME_SETTINGS = {
  language: { path: 'language', text: (id: string) => GAME_LANGS.find((lang) => lang.id === id)?.label ?? id },
  accountName: { path: 'accountName', text: (name: string) => name || 'None' },
  searchStatRange: { path: 'priceCheck.searchStatRange', text: (range: number) => `±${range}%` },
  defaultCurrency: { path: 'priceCheck.defaultCurrency', text: (id: string | null) => (id ? (CURRENCIES[id] ?? id) : 'Any currency'), both: [null, 'chaos', 'divine'] },
  prices: { path: { poe1: 'priceCheck.currencyPrices', poe2: 'priceCheck.readerPrices' }, text: (source: string) => (source === 'ninja' ? 'poe.ninja' : 'Currency Exchange') },
  smartInitialSearch: { path: 'priceCheck.smartInitialSearch', text: onOff },
  activateStockFilter: { path: 'priceCheck.activateStockFilter', text: onOff },
  builtinBrowser: { path: 'priceCheck.builtinBrowser', text: onOff },
  collapseListings: { path: 'priceCheck.collapseListings', text: (mode: string) => onOff(mode === 'app') },
  listingCard: { path: 'priceCheck.listingCard', text: (mode: string) => CARD_MODES[mode] ?? mode },
} satisfies Record<string, SameSetting>;

export type SameSettingId = keyof typeof SAME_SETTINGS;

export function settingPath(id: SameSettingId, game: Game): string {
  const { path } = SAME_SETTINGS[id];
  return typeof path === 'string' ? path : path[game];
}

export const valueAt = (from: object | null, path: string): unknown =>
  path.split('.').reduce<unknown>((value, key) => (value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined), from);
