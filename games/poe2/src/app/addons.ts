import type { Theme } from './themes';
import { GAME_THEME, GRAPHITE_THEME } from '../../addons/ee2-theme/theme';

// The themes the app ships with; they live in addons/ee2-theme (its theme.ts exports them, its theme.css
// goes to `styles` in angular.json after src/styles.css).
export const ADDON_THEMES: readonly Theme[] = [GAME_THEME, GRAPHITE_THEME];
/** The theme a fresh install starts with: the game's look (stage 21). */
export const DEFAULT_THEME_ID: string | null = GAME_THEME.id;