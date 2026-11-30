import type { Type } from '@angular/core';
import { APT_THEME, GRAPHITE_THEME } from '../../addons/apt-theme/theme';
import type { PopupPosition } from './constants';

/**
 * A look of the app: the APT layout (addons/apt-theme, see THEMING.md) in one of two palettes. A
 * theme recolours every window through the CSS tokens of src/styles.css under
 * `html[data-theme="<id>"]` and brings its price check view over PriceCheckPanel's logic. Our older
 * two-column look ("price-of-exile") was dropped in 0.1.32 (owner, 30.11.2026).
 */
export interface Theme {
  id: string;
  label: string;
  /** The price check view: a subclass of PriceCheckPanel with its own template. */
  priceCheck: Type<unknown>;
  /** Width of the price check window, logical px; it is as tall as the game. */
  priceCheckSize: { width: number };
  /** Where the popup goes, whatever the setting (APT always sits next to the game's panel). */
  popupPosition?: PopupPosition;
  /**
   * The "which unique is it?" view; inputs `baseName`, `variants` and `pick` (a callback: views
   * of a theme are created with NgComponentOutlet, which binds no outputs).
   */
  unidentifiedPicker: Type<unknown>;
}

/** In the settings' order: the default (Graphite), then APT. */
export const THEMES: readonly Theme[] = [GRAPHITE_THEME, APT_THEME];

/** The theme a fresh install starts with. */
export const DEFAULT_THEME = GRAPHITE_THEME.id;

/** The theme by its id; '' or an id this build does not have (the dropped "price-of-exile", "vaal"): the default. */
export function themeById(id: string): Theme {
  return THEMES.find((theme) => theme.id === id) ?? GRAPHITE_THEME;
}
