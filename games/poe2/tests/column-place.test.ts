// The column of a check without listings (the "Which one?" picker, a message) was cut when the user had dragged
// it aside: its window was the column alone (the owner, 2026-12-19, unidentified Moulded Mitts).

import { afterEach, describe, expect, it } from 'vitest';
import { updateSettings } from '../src/app/core/settings';
import { BESIDE_WIDTH, COLUMN_WIDTH, columnPlace } from '../src/app/price-check/column-place';

/** Where the centred column's edges are in the window, with the place the user left it at. */
function edges(width: number) {
  const left = (width - COLUMN_WIDTH) / 2 + columnPlace({ width, height: 1080 }).x;
  return [left, left + COLUMN_WIDTH];
}

afterEach(() => updateSettings({ columnOffsets: {} }));

describe('the place of the price check column', () => {
  it('is where the user left it when the window has the room', () => {
    updateSettings({ columnOffsets: { center: { x: -75, y: 60, height: 500 } } });
    expect(columnPlace({ width: COLUMN_WIDTH + 2 * BESIDE_WIDTH, height: 1080 })).toEqual({ x: -75, y: 60, height: 500 });
  });

  it('is inside any window, also one narrower than the one it was dragged in', () => {
    for (const x of [-BESIDE_WIDTH, -75, 75, BESIDE_WIDTH]) {
      updateSettings({ columnOffsets: { center: { x, y: 0 } } });
      for (const width of [COLUMN_WIDTH, 864, 1520]) {
        const [left, right] = edges(width);
        expect(left, `${x} in ${width}`).toBeGreaterThanOrEqual(0);
        expect(right, `${x} in ${width}`).toBeLessThanOrEqual(width);
      }
    }
  });
});
