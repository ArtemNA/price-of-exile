import type { Theme } from '../../src/app/themes';
import { Ee2PriceCheck } from './ee2-price-check';
import { Ee2PriceCheckMessage } from './ee2-price-check-message';
import { Ee2UnidentifiedPicker } from './ee2-unidentified-picker';

/** Exiled Exchange 2's look: its colours everywhere, its price check layout. */
export const EE2_THEME: Theme = {
  id: 'ee2',
  label: 'Exiled Exchange 2',
  priceCheck: Ee2PriceCheck,
  priceCheckMessage: Ee2PriceCheckMessage,
  unidentifiedPicker: Ee2UnidentifiedPicker,
  // As tall as the game, next to the game's inventory or stash panel. 600 px (EE2: 460): the search
  // card's rail of min / max stands beside its lines (stage 21).
  priceCheckSize: { width: 600, fullHeight: true },
  // The popup position setting applies as in our theme; "Opposite the cursor" is EE2's own.
};

/** The EE2 layout on hueless graphite with an ice-blue accent (theme.css `graphite`); the default theme. */
export const GRAPHITE_THEME: Theme = { ...EE2_THEME, id: 'graphite', label: 'Graphite' };

/**
 * The game's look (stage 21, the owner's pick: the look of the poe2-companion card): the EE2 layout with the
 * game's tooltip colours, its header art and Fontin. It took over the id of our old two-column theme, so a
 * saved choice of that one lands here.
 */
export const GAME_THEME: Theme = { ...EE2_THEME, id: 'price-of-exile-2', label: 'Game' };
