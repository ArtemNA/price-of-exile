import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { ITEM_BY_REF } from '@/assets/data';
import { ninjaTypesFor } from '../src/app/core/ninja-prices';
import { loadGameDataFromDisk } from './game-data';

beforeAll(loadGameDataFromDisk);

// Every item each poe.ninja exchange overview listed for Conquerors of Wraeclast (2026-12-14): the
// route for its name must lead to that overview, or its price is never found (the Expedition price
// reader showed "?" for every Flux, which poe.ninja lists under Expedition, not Verisium).
const names = JSON.parse(readFileSync(new URL('./fixtures/ninja-poe2-names-2026-12.json', import.meta.url), 'utf-8')) as Record<string, string[]>;

// Not routed on purpose: the game data gives them no trade tag, and items without one get no
// poe.ninja types (bases, waystones). Fragments the panel of the price reader never shows.
const NO_TRADE_TAG = new Set(["Raven's Reflection", 'Shattered Triskelion', 'The Triskelion Reforged']);

describe('poe.ninja routes', () => {
  it('lead every listed item to the overview that lists it', () => {
    const misses: string[] = [];
    for (const [type, list] of Object.entries(names)) {
      for (const name of list) {
        if (!ITEM_BY_REF('ITEM', name) || NO_TRADE_TAG.has(name)) continue; // not an item the game data has by this name
        const types = ninjaTypesFor({ ns: 'ITEM', name });
        if (!types.includes(type)) misses.push(`${type}: ${name} -> ${types.join(', ') || 'none'}`);
      }
    }
    expect(misses).toEqual([]);
  });
});
