import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dragPopup, placePopup, popupPlace, resetPopupPlace } from '@shared/popup/place';
import { settings, updateSettings, upgradeSettings } from '../src/app/core/settings';
import { host } from '../src/app/host';

/** The host: the window gets 300 px at most from where it opens. */
const inside = (value: number) => Math.min(300, Math.max(-300, value));
const move = vi.spyOn(host, 'movePopup');

const page = new EventTarget();
vi.stubGlobal('document', page);
const pointer = (type: string, screenX: number, screenY: number) => page.dispatchEvent(Object.assign(new Event(type), { screenX, screenY }));
const press = (onButton = false) =>
  ({ button: 0, screenX: 1000, screenY: 500, preventDefault: () => {}, currentTarget: new EventTarget(), target: { closest: () => (onButton ? {} : null) } }) as unknown as PointerEvent;
const settle = () => new Promise((done) => setTimeout(done));

beforeEach(() => {
  move.mockReset().mockImplementation(async (_target, x, y) => ({ x: inside(x), y: inside(y) }));
});
afterEach(() => updateSettings({ checkOffsets: {}, stashOffset: { x: 0, y: 0 } }));

describe('dragging a window by its title bar', () => {
  it('moves it with the pointer and keeps the place of that kind of window', async () => {
    dragPopup(press(), 'craft');
    pointer('pointermove', 1040, 480);
    await settle();
    expect(popupPlace('craft')).toEqual({ x: 40, y: -20 }); // a fit in the middle of the drag keeps it there
    expect(settings().checkOffsets).toEqual({});
    pointer('pointermove', 1050, 470);
    pointer('pointerup', 1050, 470);
    await settle();
    expect(move).toHaveBeenLastCalledWith('item-check', 50, -30);
    expect(settings().checkOffsets).toEqual({ craft: { x: 50, y: -30 } });
    expect(popupPlace('item')).toEqual({ x: 0, y: 0 });
    pointer('pointermove', 1200, 470);
    await settle();
    expect(popupPlace('craft')).toEqual({ x: 50, y: -30 });
  });

  it('starts from where the window really stands, not from a place outside this game', async () => {
    updateSettings({ checkOffsets: { map: { x: 900, y: 0 } } });
    dragPopup(press(), 'map');
    pointer('pointermove', 990, 500);
    pointer('pointerup', 990, 500);
    await settle();
    expect(settings().checkOffsets.map).toEqual({ x: 290, y: 0 });
  });

  it('keeps the old place when the popup hid, and leaves the buttons alone', async () => {
    updateSettings({ stashOffset: { x: 10, y: 20 } });
    move.mockResolvedValueOnce({ x: 10, y: 20 }).mockResolvedValue(null);
    dragPopup(press(), 'stash');
    pointer('pointermove', 1100, 500);
    pointer('pointerup', 1100, 500);
    await settle();
    expect(settings().stashOffset).toEqual({ x: 10, y: 20 });
    move.mockClear();
    dragPopup(press(true), 'stash');
    pointer('pointermove', 1100, 500);
    await settle();
    expect(move).not.toHaveBeenCalled();
  });

  it('goes back on a double click', async () => {
    updateSettings({ checkOffsets: { item: { x: 5, y: 6 }, map: { x: 1, y: 2 } } });
    await placePopup('item');
    expect(move).toHaveBeenLastCalledWith('item-check', 5, 6);
    resetPopupPlace(press(), 'item');
    expect(move).toHaveBeenLastCalledWith('item-check', 0, 0);
    expect(settings().checkOffsets).toEqual({ item: { x: 0, y: 0 }, map: { x: 1, y: 2 } });
  });
});

describe('the kept places', () => {
  it('load, anything unusable dropped', () => {
    const stored = { item: { x: 1, y: 2 }, map: { x: 'a', y: 1 }, craft: null, other: { x: 1, y: 1 } };
    expect(upgradeSettings({ configVersion: 6, checkOffsets: stored }).checkOffsets).toEqual({ item: { x: 1, y: 2 } });
    for (const bad of [undefined, null, 7, 'x']) expect(upgradeSettings({ configVersion: 6, checkOffsets: bad }).checkOffsets).toEqual({});
  });
});
