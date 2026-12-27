import { expect, it } from 'vitest';
import { markTop, type ValuedLabel } from '../src/app/reader/top-price';

const label = (divines?: number, kind: ValuedLabel['kind'] = divines === undefined ? 'unknown' : 'price'): ValuedLabel => ({ y: 0, height: 18, text: '', kind, divines });
/** The places of the marked rows among rows worth these. */
const marked = (...labels: ValuedLabel[]) => markTop(labels).flatMap((shown, i) => (shown.top ? [i] : []));

it('marks the most valuable row, however cheap all are', () => {
  expect(marked(label(0.014), label(0.04), label(0.02))).toEqual([1]);
  expect(marked(label(0.0001), label(0.003))).toEqual([1]);
});

it('marks rows worth nearly the same together', () => {
  expect(marked(label(1), label(0.96), label(0.94))).toEqual([0, 1]);
});

it('looks past rows without a price', () => {
  expect(marked(label(), label(2), label(1))).toEqual([1]);
});

it('marks none while a price loads, nor when nothing stands out', () => {
  expect(marked(label(2), label(1), label(undefined, 'pending'))).toEqual([]);
  expect(marked(label(2))).toEqual([]);
  expect(marked(label(2), label(2))).toEqual([]);
  expect(marked(label(), label())).toEqual([]);
  expect(marked()).toEqual([]);
});
