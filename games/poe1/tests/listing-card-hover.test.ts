// The listed item's card while the pointer moves along a row by the eye (seen in the PoE 2 app:
// there the card jumped right and left because the popup window grew for it). Here the card has its
// own window: the popup page asks the host for one card per eye entered, always with the same row
// rect, clears it once per eye left, and never asks the popup window for another size.

import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: string[] = [];

vi.mock('../src/app/host', () => ({
  host: {
    listingCardShow: async (_card: unknown, rect: { top: number; bottom: number; left: number; right: number }) =>
      void calls.push(`show ${rect.left},${rect.top},${rect.right},${rect.bottom}`),
    listingCardHide: async () => void calls.push('hide'),
    fitPopup: async () => void calls.push('fit'),
  },
}));

vi.mock('../src/app/price-check/listing-card', async (actual) => ({
  ...(await actual<typeof import('../src/app/price-check/listing-card')>()),
  listingCard: (item: unknown) => (item ? { title: ['card'] } : undefined),
}));

const { listingCardHover } = await import('../src/app/price-check/listing-card-hover');

/** A listing row 460 px wide at the popup page's top, and its eye. */
function rowElement(top: number): HTMLElement {
  const el = {
    getBoundingClientRect: () => ({ left: 0, right: 460, top, bottom: top + 22 }),
    closest: () => el,
  };
  return el as unknown as HTMLElement;
}

function event(target: HTMLElement): MouseEvent {
  return { currentTarget: target, shiftKey: false } as unknown as MouseEvent;
}

describe('listing card while the pointer moves along a row by the eye', () => {
  beforeEach(() => {
    calls.length = 0;
    listingCardHover.reset();
    calls.length = 0;
  });

  it('one card per eye entered, the same row rect, no popup resize', () => {
    const row = { id: 'a', item: {} };
    const el = rowElement(120);
    // The pointer enters the row away from the eye and moves to it, over it, off it and back, 6 times.
    listingCardHover.pointer(event(el), row);
    for (let hover = 0; hover < 6; hover++) {
      for (let i = 0; i < 3; i++) listingCardHover.pointer(event(el), row);
      listingCardHover.eye(event(el), row);
      // Moves over the eye bubble to the row: the row's handler runs on each.
      for (let i = 0; i < 5; i++) listingCardHover.pointer(event(el), row);
      listingCardHover.eyeLeave();
      for (let i = 0; i < 3; i++) listingCardHover.pointer(event(el), row);
    }
    listingCardHover.leave();
    const shows = calls.filter((c) => c.startsWith('show'));
    expect(shows).toHaveLength(6);
    expect(new Set(shows)).toEqual(new Set(['show 0,120,460,142']));
    expect(calls.filter((c) => c === 'hide')).toHaveLength(6);
    expect(calls).not.toContain('fit');
    // Strictly show, hide, show, hide: never two shows of one hover.
    expect(calls).toEqual(Array.from({ length: 6 }, () => ['show 0,120,460,142', 'hide']).flat());
  });

  it('another row: its own card, its own rect', () => {
    const a = { id: 'a', item: {} };
    const b = { id: 'b', item: {} };
    listingCardHover.eye(event(rowElement(120)), a);
    listingCardHover.eyeLeave();
    listingCardHover.leave();
    listingCardHover.eye(event(rowElement(142)), b);
    expect(calls).toEqual(['show 0,120,460,142', 'hide', 'show 0,142,460,164']);
  });
});
