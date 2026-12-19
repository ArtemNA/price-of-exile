import type { ListingCardMode } from '../../src/app/constants';
import type { PopupSide } from '../../src/app/host';
import { BESIDE_WIDTH } from '../../src/app/price-check/column-place';

/** EE2's related items panel beside the column: max-width 24 rem. */
export const EE2_RELATED_WIDTH = 384;
/** Without related items the window still reaches beside the column for the "Rate limiting" tab (mx-6 px-4). */
export const EE2_RATE_TAB_WIDTH = 192;
/** The item editor's popover beside the column: w-96 and its gap to the column. */
export const EE2_EDITOR_WIDTH = 400;
/** A listed item's card beside the column: art and text as wide as most items need. */
export const EE2_CARD_WIDTH = BESIDE_WIDTH;

/** What may stand beside the column of an EE2-layout price check. */
export interface Ee2Beside {
  /** Related items, or the rate limiting panel once opened. */
  wide: boolean;
  /** The item has an editor (sockets, a catalyst). */
  editor: boolean;
  /** The listed item's card setting. */
  listingCard: ListingCardMode;
}

/**
 * The window width of an EE2-layout price check: the column and, on the side facing the screen
 * centre (both sides when centred), room for what stands beside it, over the transparent rest of
 * the window.
 *
 * Room for anything that opens on a pointer (the editor's popover, a listing's card) is there from
 * the start, never only while it shows: the host moves the window before the page draws the new
 * width, so the column stood aside for a few frames (FINDINGS F-49), and for the card a still
 * pointer was then off the eye, the card went, the window shrank back, the eye was under the
 * pointer again... (the card jumped back and forth, F-58).
 */
export function ee2WindowWidth(column: number, side: PopupSide, beside: Ee2Beside): number {
  const room = Math.max(
    beside.wide ? EE2_RELATED_WIDTH : EE2_RATE_TAB_WIDTH,
    beside.editor ? EE2_EDITOR_WIDTH : 0,
    beside.listingCard !== 'off' ? EE2_CARD_WIDTH : 0,
  );
  return side === 'center' ? column + 2 * room : column + room;
}
