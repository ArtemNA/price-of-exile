import type { Type } from '@angular/core';
import { GAME_THEME, GRAPHITE_THEME } from '../../addons/apt-theme/theme';

/**
 * A look of the app: one layout of the price check (addons/apt-theme, see THEMING.md) in one of two looks. A
 * theme recolours every window through the CSS tokens of src/styles.css under `html[data-theme="<id>"]` and
 * brings its views of the price check over PriceCheckPanel's logic. Views are created with NgComponentOutlet,
 * which binds no outputs.
 */
export interface Theme {
  id: string;
  label: string;
  /** The price check view: a subclass of PriceCheckPanel with its own template. */
  priceCheck: Type<unknown>;
  /** The "which unique is it?" view; inputs `baseName`, `variants` and `pick` (a callback). */
  unidentifiedPicker: Type<unknown>;
  /** A price check without an item (it cannot be read); input `message`. */
  priceCheckMessage: Type<unknown>;
}

/** In the settings' order, the default first. */
export const THEMES: readonly Theme[] = [GAME_THEME, GRAPHITE_THEME];

/** The theme a fresh install starts with. */
export const DEFAULT_THEME = GAME_THEME.id;

/** The theme by its id; '' or one this build does not have (the dropped "apt", "price-of-exile", "vaal"): the default. */
export function themeById(id: string): Theme {
  return THEMES.find((theme) => theme.id === id) ?? GAME_THEME;
}
