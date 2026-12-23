import type { Tier } from './tablet-tiers.data';

/** Tiers set by hand, by tablet and stat id: they win over tablet-tiers.data.ts and carry no "?". */
export const OWN_TIERS: Readonly<Record<string, Readonly<Record<string, Tier>>>> = {};
