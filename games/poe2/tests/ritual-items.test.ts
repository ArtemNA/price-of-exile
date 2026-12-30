import { expect, it } from 'vitest';
import type { PricedRow } from '../src/app/reader/reader-rows';
import { type RitualItem, ritualLabel, ritualRows } from '../src/app/reader/ritual-items';
import type { ValuedLabel } from '../src/app/reader/top-price';

const item = (names: string[], others: string[] = []): RitualItem => ({ x: 100, y: 200, width: 52, height: 104, names, others });
const PRICES: Record<string, number> = { Mageblood: 90, Kingsguard: 2, 'The Biting Gale': 3, Byrnabas: 0.5 };
const price = (row: PricedRow): ValuedLabel => {
  const divines = PRICES[row.item.refName];
  const base = { y: 0, height: 0, row: row.item.name };
  if (row.item.refName === 'Loading') return { ...base, text: '…', kind: 'pending' };
  return divines === undefined ? { ...base, text: '?', kind: 'unknown' } : { ...base, text: `${divines} div`, kind: 'price', divines, parts: [{ amount: `${divines}`, currency: 'divine' }] };
};
const label = (of: RitualItem) => ritualLabel(of, ritualRows(of, () => true), price);

it('puts the price on the item', () => {
  expect(label(item(['UNIQUE::Mageblood']))).toEqual({ x: 100, y: 200, width: 52, height: 104, text: '90 div', kind: 'price', divines: 90, row: 'Mageblood', parts: [{ amount: '90', currency: 'divine' }] });
});

it('adds a "?" when another item looks the same', () => {
  const shown = label(item(['UNIQUE::Mageblood'], ['ITEM::Omen of Corruption']));
  expect(shown).toMatchObject({ text: '90 div?', divines: 90, row: 'Mageblood (or Omen of Corruption)' });
  expect(label(item(['UNIQUE::Kingsguard', 'UNIQUE::The Biting Gale']))).toMatchObject({ text: '3 div?' });
});

it('takes the name that has a price', () => {
  expect(label(item(['UNIQUE::Brynabas', 'UNIQUE::Byrnabas'])).text).toBe('0.5 div');
});

it('shows "?" without a price or a name, "…" while prices load', () => {
  expect(label(item(['ITEM::Sacred Bloom']))).toMatchObject({ text: '?', kind: 'unknown' });
  expect(label(item(['ITEM::Sacred Bloom'], ['ITEM::Omen of Corruption'])).text).toBe('?');
  expect(label(item([]))).toMatchObject({ x: 100, width: 52, text: '?', kind: 'unknown' });
  expect(label(item(['ITEM::Sacred Bloom', 'ITEM::Loading']))).toMatchObject({ text: '…', kind: 'pending' });
});

it('looks an item the game data does not have up by the price source\'s name', () => {
  const rows = ritualRows(item(['UNIQUE::Brynabas', 'UNIQUE::Byrnabas']), (_, name) => name === 'Brynabas');
  expect(rows.map((row) => [row.item.ns, row.item.refName, !!row.ninjaOnly])).toEqual([['UNIQUE', 'Brynabas', false], ['UNIQUE', 'Byrnabas', true]]);
});
