import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, THEMES, themeById } from '../src/app/themes';

describe('themes', () => {
  it('starts with the look of the game, the same layout as Graphite', () => {
    expect(DEFAULT_THEME).toBe('game');
    const theme = themeById('');
    expect(theme.id).toBe('game');
    expect(theme.priceCheck).toBeDefined();
    expect(theme.priceCheck).toBe(themeById('graphite').priceCheck);
  });

  it('offers Game and Graphite, the default first', () => {
    expect(THEMES.map((t) => t.id)).toEqual(['game', 'graphite']);
  });

  it('sends the dropped themes (Awakened PoE Trade, Vaal, our older two-column look) to the default', () => {
    for (const id of ['apt', 'vaal', 'price-of-exile']) expect(themeById(id).id).toBe('game');
  });
});
