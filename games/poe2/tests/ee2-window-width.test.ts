import { describe, expect, it } from 'vitest';
import { LISTING_CARD_MODES } from '../src/app/constants';
import { ee2WindowWidth } from '../addons/ee2-theme/ee2-window-width';

const COLUMN = 460;
const SIDES = ['center', 'left', 'right'] as const;

describe('EE2-layout window width', () => {
  // The owner, 0.1.0: the listed item's card jumped right and left as the pointer moved along the row
  // by the eye. The window grew for the card only once it showed (844 -> 1500 px centred); the host
  // moved it before the page drew the new width, the column stood aside for a few frames, the eye
  // left the pointer, the card went, the window shrank... The card's room is there before any hover.
  it("has the card's room before the pointer is on any listing", () => {
    expect(ee2WindowWidth(COLUMN, 'center', { wide: false, editor: false, listingCard: 'eye' })).toBe(1500);
    expect(ee2WindowWidth(COLUMN, 'right', { wide: false, editor: false, listingCard: 'eye' })).toBe(980);
    expect(ee2WindowWidth(COLUMN, 'left', { wide: true, editor: true, listingCard: 'keybind' })).toBe(980);
  });

  it('is the same with and without a card for every card setting but off', () => {
    for (const side of SIDES) {
      for (const listingCard of LISTING_CARD_MODES.filter((mode) => mode !== 'off')) {
        for (const wide of [false, true]) {
          for (const editor of [false, true]) {
            const room = side === 'center' ? 2 * 520 : 520;
            expect(ee2WindowWidth(COLUMN, side, { wide, editor, listingCard }), `${side} ${listingCard} ${wide} ${editor}`).toBe(COLUMN + room);
          }
        }
      }
    }
  });

  it('keeps the old widths with the card off', () => {
    expect(ee2WindowWidth(COLUMN, 'center', { wide: false, editor: false, listingCard: 'off' })).toBe(844);
    expect(ee2WindowWidth(COLUMN, 'center', { wide: false, editor: true, listingCard: 'off' })).toBe(1260);
    expect(ee2WindowWidth(COLUMN, 'right', { wide: true, editor: false, listingCard: 'off' })).toBe(844);
    expect(ee2WindowWidth(COLUMN, 'left', { wide: false, editor: false, listingCard: 'off' })).toBe(652);
  });
});
