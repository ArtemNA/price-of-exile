import { describe, expect, it } from 'vitest';
import { columnHeight, dragColumn, type DragBounds, keepInside, MIN_COLUMN_HEIGHT, resizeColumn } from '../src/app/price-check/column-drag';
import { upgradeSettings } from '../src/app/core/settings';
import { BESIDE_WIDTH, COLUMN_WIDTH, windowWidth } from '../addons/apt-theme/window-width';

/** A centred column in its window in a 1080 px tall game. */
const BOUNDS: DragBounds = { left: BESIDE_WIDTH, top: 0, width: COLUMN_WIDTH, titleHeight: 24, windowWidth: windowWidth('centre'), windowHeight: 1080 };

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
  it('comes back inside the window, on each side', () => {
    const small = { width: 1000, height: 720 };
    expect(keepInside({ x: 500, y: 1300, height: 900 }, 'centre', 480, small)).toEqual({ x: 260, y: 696, height: 900 });
    expect(keepInside({ x: 500, y: 0 }, 'right', 480, small)).toEqual({ x: 0, y: 0 });
    expect(keepInside({ x: -50, y: -5 }, 'left', 480, small)).toEqual({ x: 0, y: 0 });
    expect(keepInside({ x: 40, y: 50 }, 'left', 480, small)).toEqual({ x: 40, y: 50 });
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

describe('the window of the price check', () => {
  it('depends on the side only: the room beside the column is always there', () => {
    expect([windowWidth('centre'), windowWidth('left'), windowWidth('right')]).toEqual([1520, 1000, 1000]);
  });
});

describe('the kept places', () => {
  it('load per side, anything unusable dropped', () => {
    const { columnOffsets, stashOffset } = upgradeSettings({
      columnOffsets: { centre: { x: 5, y: 6, height: 700 }, left: { x: 'a', y: 1 }, right: { x: 1, y: 2, height: -3 }, top: { x: 1, y: 1 } },
      stashOffset: { x: 10, y: null },
    });
    expect(columnOffsets).toEqual({ centre: { x: 5, y: 6, height: 700 }, right: { x: 1, y: 2 } });
    expect(stashOffset).toEqual({ x: 0, y: 0 });
    expect(upgradeSettings({ columnOffsets: 'x' }).columnOffsets).toEqual({});
    expect(upgradeSettings({ stashOffset: { x: -40, y: 12 } }).stashOffset).toEqual({ x: -40, y: 12 });
  });
});
