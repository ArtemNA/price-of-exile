import { PriceCheckMessage, UnidentifiedPicker } from '@shared/price-check/screens';
import type { Theme } from '../../src/app/themes';
import { AptPriceCheck } from './apt-price-check';

/** The price check both themes share: the search card in a column, as tall as the game. */
const LAYOUT: Omit<Theme, 'id' | 'label'> = {
  priceCheck: AptPriceCheck,
  unidentifiedPicker: UnidentifiedPicker,
  priceCheckMessage: PriceCheckMessage,
};

/** The game's look: its tooltip colours, header art per rarity and Fontin; the default theme. */
export const GAME_THEME: Theme = { ...LAYOUT, id: 'game', label: 'Game' };

/** The same layout on hueless graphite with an ice-blue accent (theme.css `graphite`). */
export const GRAPHITE_THEME: Theme = { ...LAYOUT, id: 'graphite', label: 'Graphite' };
