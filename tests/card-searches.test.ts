import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseClipboard } from '@/parser';
import { CardSearches, retryAfter } from '../src/app/price-check/card-searches';
import { activePreset, createItemPresets } from '../src/app/price-check/price-check';
import { loadGameDataFromDisk } from './game-data';

beforeAll(loadGameDataFromDisk);

const presets = (name: string) => createItemPresets(parseClipboard(readFileSync(`tests/fixtures/items/${name}.txt`, 'utf8'))._unsafeUnwrap(), 'Standard');
const started = (name: string, searchesItself = true) => {
  const card = new CardSearches();
  card.start(presets(name), searchesItself);
  return card;
};

describe('Auto and Edited', () => {
  it('opens on Auto, an edit makes it Edited, the reset goes back', () => {
    const card = started('rare-axe', false);
    expect(card.state()).toBe('auto');
    card.changed();
    expect(card.state()).toBe('edited');
    card.apply(presets('rare-axe'), null);
    expect(card.state()).toBe('auto');
  });

  it('stays Auto when only the sellers or the currency change, and keeps them through a reset', () => {
    const card = started('rare-axe', false);
    activePreset(card.presets()!).filters.trade.currency = 'divine';
    card.changed(false);
    expect(card.state()).toBe('auto');
    card.apply(presets('rare-axe'), 'card.exact');
    expect(card.state()).toBe('edited');
    expect(card.presets()!.active).toBe('card.exact');
    expect(card.presets()!.presets.map((p) => p.filters.trade.currency)).toEqual(['divine', 'divine', 'divine']);
  });

  it('has no state for items with the presets of APT', () => {
    expect(started('rare-map').state()).toBeNull();
  });
});

describe('the fallback of a unique', () => {
  it('searches the pick once when no listing has every mod, still as Auto', () => {
    const card = started('unique-sword');
    expect(card.presets()!.active).toBe('card.exact');
    expect(card.fallBack(0)).toBe(true);
    expect(card.presets()!.active).toBe('card.quick');
    expect([card.state(), card.fellBack()]).toEqual(['auto', true]);
    expect(card.fallBack(0)).toBe(false);
  });

  it('does not when something was found, after an edit, or for a search the user started', () => {
    const found = started('unique-sword');
    expect(found.fallBack(3)).toBe(false);
    expect(found.fallBack(0)).toBe(false);
    const edited = started('unique-sword');
    edited.changed();
    expect(edited.fallBack(0)).toBe(false);
    expect(started('rare-ring-corrupted', false).fallBack(0)).toBe(false);
  });

  it('goes back to every mod on reset', () => {
    const card = started('unique-sword');
    card.fallBack(0);
    card.changed();
    card.apply(presets('unique-sword'), null);
    expect([card.presets()!.active, card.state(), card.fellBack()]).toEqual(['card.exact', 'auto', false]);
  });

  it('reads how long the limits ask to wait', () => {
    expect(retryAfter('Retry after 4 seconds')).toBe(4300);
    expect(retryAfter('pathofexile.com limits requests: retry in 60 s')).toBeNull();
    expect(retryAfter(null)).toBeNull();
  });
});
