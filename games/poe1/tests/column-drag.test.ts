import { describe, expect, it } from 'vitest';
import { columnHeight, dragColumn, type DragBounds, keepInside, MIN_COLUMN_HEIGHT, resizeColumn } from '../src/app/price-check/column-drag';
import { upgradeSettings } from '../src/app/core/settings';
import { BESIDE_WIDTH, COLUMN_WIDTH, WINDOW_WIDTH } from '../src/app/price-check/column-place';

/** A centred column in its window in a 1080 px tall game. */
const BOUNDS: DragBounds = { left: BESIDE_WIDTH, top: 0, width: COLUMN_WIDTH, titleHeight: 24, windowWidth: WINDOW_WIDTH, windowHeight: 1080 };

describe('dragging the column', () => {
  it('moves it by the pointer from where it was, its height kept', () => {
    expect(dragColumn({ x: 10, y: 20, height: 500 }, 30.4, -5, BOUNDS)).toEqual({ x: 40, y: 15, height: 500 });
  });

  it('keeps the whole column across and its title bar down inside the window', () => {
    expect(dragColumn({ x: 0, y: 0 }, 9999, 9999, BOUNDS)).toEqual({ x: BESIDE_WIDTH, y: 1056 });
    expect(dragColumn({ x: 0, y: 0 }, -9999, -9999, BOUNDS)).toEqual({ x: -BESIDE_WIDTH, y: 0 });
  });

  it('sets the bottom between the least height and the end of the window', () => {
    expect(resizeColumn(600, 100, 50, 1080)).toBe(700);
    expect(resizeColumn(600, 900, 50, 1080)).toBe(1030);
    expect(resizeColumn(600, -900, 50, 1080)).toBe(MIN_COLUMN_HEIGHT);
  });
});

describe('a place kept in a larger game', () => {
  it('comes back inside the window', () => {
    const small = { width: 1000, height: 720 };
    expect(keepInside({ x: 500, y: 1300, height: 900 }, 480, small)).toEqual({ x: 260, y: 696, height: 900 });
    expect(keepInside({ x: -500, y: -5 }, 480, small)).toEqual({ x: -260, y: 0 });
    expect(keepInside({ x: 40, y: 50 }, 480, small)).toEqual({ x: 40, y: 50 });
  });
});

describe('the height of the column', () => {
  it('is 80 % of the game, or the bottom the user set, never past the window', () => {
    expect(columnHeight({ x: 0, y: 0 }, 0)).toBe('min(80%, calc(100% - 0px))');
    expect(columnHeight({ x: 0, y: 90, height: 500 }, 0)).toBe('min(500px, calc(100% - 90px))');
  });

  it('grows past the limit for a tall card, so the listings keep their least height', () => {
    expect(columnHeight({ x: 0, y: 90 }, 950)).toBe('max(min(80%, calc(100% - 90px)), min(950px, calc(100% - 90px)))');
  });
});

describe('the kept places', () => {
  it('load, anything unusable dropped', () => {
    const kept = (columnOffset: unknown) => upgradeSettings({ columnOffset }).columnOffset;
    expect(kept({ x: 5, y: 6, height: 700 })).toEqual({ x: 5, y: 6, height: 700 });
    expect(kept({ x: 1, y: 2, height: -3 })).toEqual({ x: 1, y: 2 });
    for (const bad of [undefined, 'x', { x: 'a', y: 1 }, { x: 10, y: null }]) expect(kept(bad)).toEqual({ x: 0, y: 0 });
    expect(upgradeSettings({ stashOffset: { x: -40, y: 12 } }).stashOffset).toEqual({ x: -40, y: 12 });
    expect(upgradeSettings({ stashOffset: { x: 10, y: null } }).stashOffset).toEqual({ x: 0, y: 0 });
    expect(upgradeSettings({ checkOffsets: { craft: { x: 3, y: 4 }, map: { x: null, y: 1 } } }).checkOffsets).toEqual({ craft: { x: 3, y: 4 } });
  });

  it('load from a file that still has the dropped popup position', () => {
    expect(upgradeSettings({ configVersion: 2, popupPosition: 'opposite-cursor' }).columnOffset).toEqual({ x: 0, y: 0 });
  });
});
