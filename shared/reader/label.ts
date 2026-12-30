// What the price reader's window shows (`reader.rs`): the page of the game in front makes the labels, the window draws them.

/** A price beside a row of the Expedition panel: its top and height in screen pixels; or on an item of the Ritual window. */
export interface ReaderLabel {
  y: number;
  height: number;
  /** Left and width of the item in the Ritual window. */
  x?: number;
  width?: number;
  text: string;
  kind: 'price' | 'unknown' | 'pending';
  /** The price as amounts with the currency's icon: the stack's, then each one's (several only). */
  parts?: ReaderPricePart[];
  /** The row as matched ("3x Gemcutter's Prism"), for the host's log. */
  row?: string;
  /** The most valuable of the rows on screen (or within a few percent of it). */
  top?: boolean;
}

/** An amount of a currency, shown with the game's icon of it (its trade id when there is none). */
export interface ReaderPricePart {
  amount: string;
  currency: string;
  icon?: string;
  each?: boolean;
}
