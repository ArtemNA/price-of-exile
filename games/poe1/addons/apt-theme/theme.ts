import type { Theme } from '../../src/app/themes';
import { AptPriceCheck } from './apt-price-check';
import { AptPriceCheckMessage } from './apt-price-check-message';
import { AptUnidentifiedPicker } from './apt-unidentified-picker';

/** The price check both themes share: the search card in a column, as tall as the game. */
const LAYOUT: Omit<Theme, 'id' | 'label'> = {
  priceCheck: AptPriceCheck,
  unidentifiedPicker: AptUnidentifiedPicker,
  priceCheckMessage: AptPriceCheckMessage,
};

/** The game's look: its tooltip colours, header art per rarity and Fontin; the default theme. */
export const GAME_THEME: Theme = { ...LAYOUT, id: 'game', label: 'Game' };

/** The same layout on hueless graphite with an ice-blue accent (theme.css `graphite`). */
export const GRAPHITE_THEME: Theme = { ...LAYOUT, id: 'graphite', label: 'Graphite' };
