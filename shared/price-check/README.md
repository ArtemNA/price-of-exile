# The price check of both games

The card, its min / max panel, the listings, the exchange, the title bar and the two looks (Game and Graphite) are here
once; each game adds only what it alone has.

- `price-check-view.ts` `PriceCheckView`: what the templates read. It extends the game's `PriceCheckPanel` (filters,
  searches, prices). A game's view extends it and fills in the abstract members.
- `card.ts`, `card.html`: the search card. What one game has in a line (an influence, a mod's score, the item editor)
  comes as templates: `headSide`, `tierMark`, `tierTip`, `textMark`, `endMark`, `below`, `affixRows`.
- `results.ts` (listings, exchange offers), `listing-filters.ts` (who sells, for what), `parts.ts` (the rest),
  `screens.ts` (an unidentified unique, an item that cannot be read).
- `column.ts`, `column-drag.ts`, `title-bar.ts`: the column, dragged by its title bar. Where it was left is kept by the
  game (`@game/price-check/column-place`), and so are the rates in the bar (`@game/price-check/bar-rates`).
- `card.css`, `theme.css`: the styles and the looks. Classes start with `pc-`, variables with `--pc-` and `--card-`.

The games' own parts: `games/poe1/addons/apt-theme`, `games/poe2/addons/ee2-theme`.

After a change here: `npm run gate`, and the pictures before and after (`tools/popup-shots.ps1` with
`tools/card-shots/*.json`, then `tools/compare-shots.ps1`).

Fonts: Fontin SmallCaps by Jos Buivenga (exljbris, free font licence), Exo 2 by Natanael Gama (SIL OFL), as Awakened PoE
Trade ships them. Its Cyrillic font (FrizQuadrata, commercial) is not included: Cyrillic falls back to Alegreya SC.
