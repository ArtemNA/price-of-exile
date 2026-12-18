/**
 * The settings file of both games: `common` holds what they share, `poe1` and `poe2` the rest, each with
 * the format version of its own game. A page works with one flat object (`joinSettings`) and writes back
 * only what changed (`splitSettings`), so the pages of two games never overwrite each other.
 */
import type { Game } from './game';

type Dict = Record<string, unknown>;

/** Settings both games share. Hotkeys and commands can differ in one game: its `hotkeyOverrides`, `commandsOverride`. */
export const COMMON_KEYS = ['uiLanguage', 'theme', 'autoUpdate', 'startMessage', 'hotkeys', 'commands'] as const;

export interface SettingsFile {
  common?: unknown;
  poe1?: unknown;
  poe2?: unknown;
  /** The flat PoE1 settings of the versions before the joint app; only read, and kept as a backup. */
  settings?: unknown;
}

const dict = (value: unknown): Dict | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Dict) : undefined;

const isCommon = (key: string) => (COMMON_KEYS as readonly string[]).includes(key);
const pick = (from: Dict, common: boolean): Dict => Object.fromEntries(Object.entries(from).filter(([key]) => isCommon(key) === common));

/** Shared settings of the file; before the first save in the joint format, those of the old PoE1 settings. */
function commonOf(file: SettingsFile): Dict {
  return { ...pick(dict(file.settings) ?? {}, true), ...dict(file.common) };
}

/** Whether the file has nothing at all: the app was just installed. */
export function isEmptyFile(file: SettingsFile): boolean {
  return !dict(file.common) && !dict(file.poe1) && !dict(file.poe2) && !dict(file.settings);
}

/** One flat settings object for `game`'s page, not upgraded yet; undefined when the file has nothing for it. */
export function joinSettings(file: SettingsFile, game: Game): Dict | undefined {
  const own = dict(file[game]) ?? (game === 'poe1' ? dict(file.settings) : undefined);
  const common = commonOf(file);
  if (!own && !Object.keys(common).length) return undefined;
  const joined: Dict = { ...own, ...common };
  const overrides = dict(own?.['hotkeyOverrides']);
  if (overrides) joined['hotkeys'] = { ...dict(common['hotkeys']), ...overrides };
  if (Array.isArray(own?.['commandsOverride'])) joined['commands'] = own['commandsOverride'];
  return joined;
}

/**
 * The parts to write after `game`'s page changed `before` into `after` (no `before`: everything counts as
 * changed). A hotkey or the commands this game overrides change here only, everything else shared for both.
 */
export function splitSettings(file: SettingsFile, game: Game, before: object | undefined, after: object): { common: Dict; own: Dict } {
  const [old, now] = [(before ?? {}) as Dict, after as Dict];
  const common = commonOf(file);
  const own = pick(now, false);
  const overrides = dict(own['hotkeyOverrides']);
  // The page edits `hotkeys` and `commands`: what is this game's own is always what they say now.
  if (overrides) own['hotkeyOverrides'] = Object.fromEntries(Object.keys(overrides).map((action) => [action, dict(now['hotkeys'])?.[action] ?? null]));
  if (Array.isArray(own['commandsOverride'])) own['commandsOverride'] = now['commands'];
  for (const key of COMMON_KEYS) {
    if (now[key] === old[key]) continue;
    if (key === 'hotkeys') {
      const [from, to] = [dict(old[key]) ?? {}, dict(now[key]) ?? {}];
      // The other game may have actions of its own in there: only the changed ones are touched.
      const shared = { ...dict(common[key]) };
      for (const [action, hotkey] of Object.entries(to)) {
        if (hotkey !== from[action] && !(overrides && action in overrides)) shared[action] = hotkey;
      }
      common[key] = shared;
    } else if (key !== 'commands' || !Array.isArray(own['commandsOverride'])) {
      common[key] = now[key];
    }
  }
  return { common, own };
}

/** The flat settings of `game` after another window wrote `common` and, for the same game, `own`. */
export function applyChange(current: object, game: Game, change: { game: Game; common: unknown; own: unknown }): Dict | undefined {
  const own = change.game === game ? change.own : pick(current as Dict, false);
  return joinSettings({ common: change.common, [game]: own }, game);
}

interface Own {
  hotkeys: Dict;
  commands: unknown[];
  hotkeyOverrides?: Dict;
  commandsOverride?: unknown[];
}

/** The change that makes `action`'s hotkey this game's own (starting from the shared one) or shared again. */
export function withOwnHotkey(settings: Pick<Own, 'hotkeys' | 'hotkeyOverrides'>, action: string, own: boolean): Pick<Own, 'hotkeyOverrides'> {
  const { [action]: _, ...others } = settings.hotkeyOverrides ?? {};
  const overrides = own ? { ...others, [action]: settings.hotkeys[action] ?? null } : others;
  return { hotkeyOverrides: Object.keys(overrides).length ? overrides : undefined };
}

/** The same for the chat commands, which are shared or own as a whole list. */
export function withOwnCommands(settings: Pick<Own, 'commands'>, own: boolean): Pick<Own, 'commandsOverride'> {
  return { commandsOverride: own ? settings.commands : undefined };
}
