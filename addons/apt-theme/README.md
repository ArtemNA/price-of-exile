# Price check layout and themes (addon)

The app's two looks, Game (the default: the game's tooltip colours, header art and Fontin) and Graphite, and the
price check they share: the search card in one column, its min / max panel beside it, over our own price check
logic (`AptPriceCheck extends PriceCheckPanel`). The layout grew out of Awakened PoE Trade's (APT), hence the
folder's name, and follows the search card of Price of Exile 2; the Awakened PoE Trade look itself was dropped on
2026-12-18. How themes work and how to make one: [THEMING.md](../../THEMING.md).

Files: `theme.ts` (registration), `theme.css` (palettes over our tokens, fonts, global styles),
`apt-price-check.*` (the price check), `apt-column.ts` (the column: dragging, its bottom edge, fitting the
window), `window-width.ts`, `apt-title-bar.ts`, `apt-unidentified-picker.ts`, `apt-price-check-message.ts` (an item
that cannot be read), `apt-icon.ts` (Font Awesome glyphs APT uses, as SVG), `images/` and `fonts/`.

Credits: the images in `images/` (influence icons, stash) and the font files come from Awakened PoE Trade,
MIT © Alexander Drozdov (`LICENSE-awakened-poe-trade.txt`). Fonts: Fontin and Fontin SmallCaps by Jos Buivenga
(exljbris, free font licence), Exo 2 by Natanael Gama (SIL OFL). APT's Cyrillic font (FrizQuadrata, commercial) is
not included: Cyrillic falls back to Alegreya SC. The header art of the Game theme
(`public/images/item-display`) is Path of Exile 2 game art, which belongs to Grinding Gear Games.
