import { beforeEach, describe, expect, it, vi } from 'vitest';
import { concealPopup, isPopupHidden, popupHidden, popupRevealed, revealPopup } from '../src/app/popup-window/reveal';

let frames: Array<() => void> = [];
const frame = () => frames.splice(0).forEach((run) => run());

beforeEach(() => {
  vi.useFakeTimers();
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => frames.push(run));
});

describe('the popup content', () => {
  it('shows two frames after the check is drawn', () => {
    concealPopup();
    revealPopup();
    frame();
    expect(popupRevealed()).toBe(false);
    frame();
    expect(popupRevealed()).toBe(true);
  });

  it('shows by itself when a check never says it is drawn', () => {
    concealPopup();
    vi.advanceTimersByTime(601);
    expect(popupRevealed()).toBe(true);
  });

  it('stays invisible after the popup hid, however long, and whatever was still on its way', () => {
    concealPopup();
    revealPopup();
    popupHidden();
    frame();
    frame();
    revealPopup();
    frame();
    frame();
    vi.advanceTimersByTime(60_000);
    expect([popupRevealed(), isPopupHidden()]).toEqual([false, true]);
    concealPopup();
    expect(isPopupHidden()).toBe(false);
  });

  it('drops a reveal asked for before the next check', () => {
    concealPopup();
    revealPopup();
    concealPopup();
    frame();
    frame();
    expect(popupRevealed()).toBe(false);
  });
});
