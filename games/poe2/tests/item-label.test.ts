import { expect, it } from 'vitest';
import type { ReaderLabel } from '@shared/reader/label';
import { placeOnItem } from '../src/app/reader/item-label';

/** A price on an item two cells wide, in the third column of the window. */
const place = (amount: string, cell: number, scale = 1, unsure = false) => {
  const label = { x: 200 + 2 * cell, y: 100, width: 2 * cell, height: cell, text: `${amount} c${unsure ? '?' : ''}`, kind: 'price', parts: [{ amount, currency: 'chaos' }] } satisfies ReaderLabel;
  return placeOnItem(label, { top: 100, left: 200, width: 12 * cell, scale });
};
const amount = (...args: Parameters<typeof place>) => place(...args).parts?.[0].amount;

it('puts the price in the corner of its item by the width the host gives', () => {
  expect(place('26', 53)).toMatchObject({ right: 8 * 53 + 1, icon: 20, font: 53 * 0.25 });
  expect(place('26', 106, 2)).toMatchObject({ right: 8 * 53 + 1, icon: 20, font: 53 * 0.25 });
});

it('shortens a price in narrow cells only', () => {
  expect([amount('8.9', 53, 1, true), amount('0.4', 53)]).toEqual(['8.9', '0.4']);
  expect([amount('8.9', 35), amount('8.9', 35, 1, true), amount('0.4', 35)]).toEqual(['8.9', '9', '<1']);
});

it('leaves a range as it is', () => {
  expect([amount('1–15', 35, 1, true), amount('0.3–1', 35)]).toEqual(['1–15', '0.3–1']);
});
