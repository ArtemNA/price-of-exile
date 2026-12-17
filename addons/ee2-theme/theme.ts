import type { Theme } from '../../src/app/themes';
import { Ee2PriceCheck } from './ee2-price-check';
import { Ee2PriceCheckMessage } from './ee2-price-check-message';
import { Ee2UnidentifiedPicker } from './ee2-unidentified-picker';

/**
 * The price check every theme shares since stage 21: the search card in a column (its layout grew out
 * of Exiled Exchange 2's, hence the folder's name), as tall as the game, next to its inventory or stash
 * panel; the min / max panel stands outside the column. The Exiled Exchange 2 look itself was dropped
 * on 2026-12-17 (the owner: it had left its first idea behind): its saved choice shows the default.
 */
const LAYOUT: Omit<Theme, 'id' | 'label'> = {
  priceCheck: Ee2PriceCheck,
  priceCheckMessage: Ee2PriceCheckMessage,
  unidentifiedPicker: Ee2UnidentifiedPicker,
  priceCheckSize: { width: 480, fullHeight: true },
};

/**
 * The game's look (stage 21, the owner's pick: the look of the poe2-companion card): the game's tooltip
 * colours, its header art and Fontin; the default theme. It took over the id of our old two-column
 * theme, so a saved choice of that one lands here.
 */
export const GAME_THEME: Theme = { ...LAYOUT, id: 'price-of-exile-2', label: 'Game' };

/** The same layout on hueless graphite with an ice-blue accent (theme.css `graphite`). */
export const GRAPHITE_THEME: Theme = { ...LAYOUT, id: 'graphite', label: 'Graphite' };
