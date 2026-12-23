import { STASH_SEARCH_MAX_LENGTH } from '../constants';
import type { StashSearchGroup } from '../core/settings';
import { TABLET_TOKENS } from './tablet-tokens.data';

/** The stash search group the regexes go to, one entry per tablet, named after it. */
export const TABLETS_GROUP = 'Tablets';

export interface TabletRegex {
  /** `"Ritual Tablet" "a|b"`: that tablet with at least one of the mods; empty when none is marked. */
  text: string;
  tooLong: boolean;
}

/**
 * The stash search of a tablet with at least one of the mods. All of them at once would hardly ever
 * be found: a tablet holds a few mods only. Readable pieces while they fit, else the shortest ones.
 * `language` is the game's.
 */
export function tabletRegex(base: string, statIds: Iterable<string>, language: string): TabletRegex {
  const data = TABLET_TOKENS[language];
  const ids = [...statIds].filter((id) => data?.tokens[id]);
  const build = (pieces: Readonly<Record<string, string | null>>) => `"${data.bases[base]}" "${[...new Set(ids.map((id) => pieces[id]))].sort().join('|')}"`;
  if (!ids.length) return { text: '', tooLong: false };
  const readable = build(data.tokens);
  const text = readable.length > STASH_SEARCH_MAX_LENGTH ? build(data.short) : readable;
  return { text, tooLong: text.length > STASH_SEARCH_MAX_LENGTH };
}

/** The text saved for the tablet; undefined when there is none. */
export function savedTabletRegex(groups: StashSearchGroup[], base: string): string | undefined {
  return groups.find((g) => g.title === TABLETS_GROUP)?.entries.find((e) => e.name === base)?.text;
}

/** The mods a saved text was made of, so that it can be changed later. */
export function modsOfRegex(text: string, statIds: Iterable<string>, language: string): Set<string> {
  // The "|" of "( —|$)" is no alternative of the search.
  const alternatives = new Set((/^"[^"]*" "([^"]*)"$/.exec(text)?.[1] ?? '').split(/\|(?![^(]*\))/));
  const data = TABLET_TOKENS[language];
  return new Set([...statIds].filter((id) => [data?.tokens[id], data?.short[id]].some((piece) => piece && alternatives.has(piece))));
}
