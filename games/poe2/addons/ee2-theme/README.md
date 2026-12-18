# Path of Exile 2's own part of the price check

The price check is shared by both games ([shared/price-check](../../../../shared/price-check/README.md)); here is what only
Path of Exile 2 has: the item editor (runes, soul cores, idols, catalysts) in a popover beside the column, unrevealed mods,
how the pick scored a mod, listings priced in odd currencies, what is worth taking out of the sockets. The layout grew out
of Exiled Exchange 2's (EE2), hence the folder's name.

Files: `ee2-price-check.*` (the view over the shared parts), `ee2-window-width.ts` (room beside the column), `theme.ts`
(registration of the looks), `theme.css` (its header art), `images/`.

The listed item's card (EE2's listing tooltip, Settings → Price check: off / eye icon / Shift + hover /
hover) is our `app-listing-card`: beside the hovered row, centred on it, left of
the column when there is room. The window widens for it while it shows, and the card waits for the
wider window. The eye at the start of each listing (the default) is ours, not EE2's: no key needed.

Credits: `images/404.png`, `images/rune.png`, `images/empty-socket.png`, `images/extractor.png` come from Exiled Exchange 2,
MIT © 2020 Alexander Drozdov and the Exiled Exchange 2 contributors (fork by Kvan7,
https://github.com/Kvan7/Exiled-Exchange-2; `LICENSE-exiled-exchange-2.txt`).
