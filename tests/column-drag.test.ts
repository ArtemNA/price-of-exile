import { describe, expect, it } from 'vitest';
import { dragColumn, MIN_COLUMN_HEIGHT, resizeColumn, upgradeColumnOffsets } from '../src/app/price-check/column-drag';
import { defaultSettings, upgradeSettings } from '../src/app/core/settings';

const bounds = { left: 520, top: 0, width: 480, titleHeight: 24, windowWidth: 1520, windowHeight: 861 };

describe('dragging the price check column', () => {
  it('moves by the pointer from where it was', () => {
    expect(dragColumn({ x: 0, y: 0 }, 100, 50, bounds)).toEqual({ x: 100, y: 50 });
    expect(dragColumn({ x: -40, y: 30 }, 10, -10, bounds)).toEqual({ x: -30, y: 20 });
  });

  it('keeps the column inside the window across and its title bar inside it down', () => {
    expect(dragColumn({ x: 0, y: 0 }, -9999, -9999, bounds)).toEqual({ x: -520, y: 0 });
    expect(dragColumn({ x: 0, y: 0 }, 9999, 9999, bounds)).toEqual({ x: 1520 - 520 - 480, y: 861 - 24 });
  });

  it('stays put when the window is narrower than the column', () => {
    expect(dragColumn({ x: 0, y: 0 }, 300, 0, { ...bounds, left: 0, windowWidth: 400 })).toEqual({ x: 0, y: 0 });
  });

  it('keeps the bottom the user set: a drag of the edge, between the minimum and the window\'s bottom', () => {
    expect(resizeColumn(600, -100, 50, 861)).toBe(500);
    expect(resizeColumn(600, -900, 50, 861)).toBe(MIN_COLUMN_HEIGHT);
    expect(resizeColumn(600, 900, 50, 861)).toBe(811);
    // A drag keeps the height it had.
    expect(dragColumn({ x: 0, y: 0, height: 500 }, 10, 10, bounds)).toEqual({ x: 10, y: 10, height: 500 });
  });

  it('keeps stored offsets per side, numbers only', () => {
    expect(upgradeColumnOffsets({ left: { x: 10, y: 20 }, right: { x: 'a', y: 1 }, top: { x: 1, y: 1 } })).toEqual({ left: { x: 10, y: 20 } });
    expect(upgradeColumnOffsets({ center: { x: 0, y: 0, height: 500 }, left: { x: 0, y: 0, height: -3 } })).toEqual({ center: { x: 0, y: 0, height: 500 }, left: { x: 0, y: 0 } });
    for (const bad of [null, 7, 'x', []]) expect(upgradeColumnOffsets(bad)).toEqual({});
  });

  it('is in the settings, empty by default and checked on load', () => {
    expect(defaultSettings().columnOffsets).toEqual({});
    expect(upgradeSettings({ configVersion: 6, columnOffsets: { center: { x: 5, y: 6 } } }).columnOffsets).toEqual({ center: { x: 5, y: 6 } });
    expect(upgradeSettings({ configVersion: 6, columnOffsets: { center: { x: null } } }).columnOffsets).toEqual({});
  });
});
