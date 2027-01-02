# Price of Exile

A price check overlay for **Path of Exile** and **Path of Exile 2** on Windows: trade listings, currency rates from
the game's own Currency Exchange, poe.ninja prices, bulk exchange, item and map check, stash search presets and chat
commands. Downloads: [Releases](https://github.com/ArtemNA/price-of-exile/releases/latest).

One app for both games: it sees which game is in front and works with that one. Hotkeys: **Ctrl + D** price check,
**Alt + D** item and map check, **Shift + Space** settings (all can be changed). The interface is in English, Ukrainian
and Russian; the English and Russian game clients are supported. The installed version updates itself.

- [Path of Exile](#path-of-exile)
- [Path of Exile 2](#path-of-exile-2)
- [Settings for two games](#settings-for-two-games)
- [Moving from the separate Price of Exile 2 app](#moving-from-the-separate-price-of-exile-2-app)
- [Development](#development)

## Path of Exile

The items, listings and prices in these pictures are examples, not live data.

The item reads as the game's tooltip and every line is a switch; the searched ones are framed. The tier is on the left,
the property a mod is part of on the right, its min / max in the panel beside the card. Left of it, the card of a
listed item, shown while the pointer is on the eye next to its price.

The price check opens on its own choice of lines (**Auto**); **All mods** searches every mod at the item's own value,
**No mods** just the base and its item level. The buttons beside the name open the item on the wiki, PoEDB, Craft of
Exile and FilterBlade, which shows how your loot filter there treats it (in both games). Drag it by its title bar and it opens there again; the strip under it sets
its bottom edge.

![Price check of a rare body armour with the card of a listing](docs/readme/price-check-rare.png)

| A weapon: its DPS and the mods behind it | An amulet: the oils of its anointment and their price |
|---|---|
| ![Price check of a rare axe](docs/readme/price-check-weapon.png) | ![Price check of an anointed amulet](docs/readme/price-check-amulet.png) |

A unique: searched with every mod that can differ, its poe.ninja price with the 7 day trend, the disenchanting value,
and the rest of its set with prices.

![Price check of a unique with related items](docs/readme/price-check-unique.png)

Whatever is traded on the game's own Currency Exchange (currency, fragments, divination cards) shows its real trades of
the last 24 hours: the price in each currency, how many went for it, and the last hours one by one. With them stand the
poe.ninja price, what your stack is worth and related items; the trade site's listings open with a click.

![Fragment of the Chimera: trades in the game and related items](docs/readme/related-items-bulk.png)

![Divine Orb: trades in the game by the hour](docs/readme/bulk-currency.png)

| A mercenary warrant: skills with their supports | An unidentified unique: which one is it? |
|---|---|
| ![Price check of a mercenary warrant](docs/readme/mercenary-warrant.png) | ![Choosing an unidentified unique](docs/readme/unidentified-unique.png) |

The **Graphite** theme:

| | |
|---|---|
| ![A rare body armour in Graphite](docs/readme/graphite-rare.png) | ![A unique in Graphite](docs/readme/graphite-unique.png) |

## Path of Exile 2

The price check in the default Game look: the item as the game's tooltip, each line its own switch,
its min / max in a panel beside it. Auto turns on the mods that matter for this kind of item (hover a
tier for its score); All mods and No mods are one click away.

![Price check of a rare amulet](games/poe2/docs/readme/price-check-rare.png)

A unique searches at once; its related items stand beside it in two columns.

![Price check of a unique](games/poe2/docs/readme/price-check-unique.png)

A magic weapon with its physical DPS, and a waystone, in the same card.

![Price check of a magic weapon](games/poe2/docs/readme/price-check-magic.png) ![Price check of a waystone](games/poe2/docs/readme/price-check-waystone.png)

Tablets show how much each mod adds to their value, in tiers from S to D; the price check picks the dear ones by itself.
The whole list, tablet by tablet, is in Settings → Tablet mods. It is a rough hint: each mod is judged alone, and two weak
ones together can be worth far more. Mark mods or a whole tier there and save them as a stash search (or copy it): it finds the
tablets with at least one of them. Which mods are S or A follows the listings of
[StashSage](https://github.com/rheinze08/StashSage), as of the date shown there.

![Price check of a tablet with the tiers of its mods](games/poe2/docs/readme/price-check-tablet.png) ![Tiers of the tablet mods in the settings](games/poe2/docs/readme/tablet-mods.png)

The same view of the game's Currency Exchange: currency, runes, fragments and lineage gems with their trades of the last
24 hours, the poe.ninja price with its 7 day trend, and the stack's value.

![Sevira's Third Signet: trades in the game and related items](games/poe2/docs/readme/currency-exchange.png)

The Graphite theme:

![Price check in the Graphite look](games/poe2/docs/readme/graphite-rare.png) ![A unique in the Graphite look](games/poe2/docs/readme/graphite-unique.png)

Item check (DPS, wiki, PoE2DB, FilterBlade, Find in Stash) and waystone check with marked mods. On an item that can be crafted, in
both games, its "Crafting" button opens a craft helper: the prefixes and suffixes its kind can have, what gives each, and what the ones it has keep off. A click on one
opens its tiers, "+" tries it on. Alt+C puts the helper away and brings it back as it was; the pin in its title bar keeps it over the game.

![Item check of a crossbow](games/poe2/docs/readme/item-check.png) ![Waystone check](games/poe2/docs/readme/map-check.png)

<img src="docs/readme/craft-helper.png" width="900" alt="Craft helper of a rare ring: its modifiers, and the tiers of maximum Mana opened" />

Only in Path of Exile 2: an item editor in the price check (runes, catalysts; runes you always use can be saved for a kind
of item, and its empty sockets then count them right away), the Expedition rune overlay (Alt + R) and
prices beside the rows of the Runeshape Combinations panel (Alt + X).

In both games Alt + X puts prices on the items of the Ritual window. They are told by their pictures: uniques, omens and
the like, in Path of Exile 1 also currency stacks and corpses.

## Settings for two games

Each game has its own settings behind the PoE 1 / PoE 2 tabs: from the game the settings open on that game. The interface
language, the theme, the hotkeys and the chat commands are shared. Where a setting both games have differs, a line under
it says so and one click makes it the same there; a hotkey changed for both can be kept to one game the same way.

![Settings with the tabs of both games](docs/readme/settings-two-games.png)

Two themes (Overlay → Theme) for both games: **Game**, the default, in the colours of the game's tooltip with its header
art, and **Graphite**, the same layout on neutral graphite with an ice-blue accent. How to make your own:
[THEMING.md](THEMING.md).

## Moving from the separate Price of Exile 2 app

Path of Exile 2 had an app of its own until this one took it in. Its update installs this app, which on the first start
takes over its settings and shortcuts and removes it. Hotkeys and chat commands that differ from your Path of Exile ones
stay as they were, for Path of Exile 2 only. A Price of Exile 2 shortcut pinned to the taskbar has to be pinned again.
The portable version does not update itself: download this one.

## Development

```
games/poe1   the Path of Exile page: parser and data from Awakened PoE Trade, filters, map check
games/poe2   the Path of Exile 2 page: parser and data from Exiled Exchange 2, runes, price reader, item editor
shared       code both pages use (shared/README.md)
src-tauri    the host: game detection, hotkeys, windows, tray; what only PoE 2 needs is in src/poe2
```

`npm run dev` serves both pages and starts the app under the identifier `com.artemna.poe-trade-overlay.dev`, so its
settings, WebView data and logs are apart from an installed release. Testing without the game: run
`scripts/fake-game.ps1` and start the app with `POE_GAME_TITLE="PoE Fake Game"` (`POE_GAME2_TITLE` for Path of Exile 2).

`npm run gate` runs the checks a change needs: a change in one game runs that game's and the common ones, a change in
shared code all of them. `npm run gate -- all` runs everything. Checks of the running app on a hidden desktop:
`tools/two-games.ps1`, `tools/popup-shots.ps1`, `games/poe2/tools/bg-check.ps1`.

`npx tauri build` builds the installer; the updater signature needs the key in the shell.

### Releases

Push a tag that matches `version` in `src-tauri/tauri.conf.json` (`git tag v0.1.0 && git push origin v0.1.0`):
`.github/workflows/release.yml` builds the NSIS installer and the portable exe, signs the installer for the updater and
publishes the release with `latest.json`, `SHA256SUMS.txt` and notes from `.github/RELEASE_NOTES.md` plus the tag's
section of `CHANGELOG.md` (write it before tagging). The signing key is the repository secret
`TAURI_SIGNING_PRIVATE_KEY`; its public half is in `tauri.conf.json`. Bump `version` in `tauri.conf.json`, `Cargo.toml`
and `package.json` together.

## Credits

Item parsers, trade queries and game data come from [Awakened PoE Trade](https://github.com/SnosMe/awakened-poe-trade)
and [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2), the dearest tablet mods from the listings of
[StashSage](https://github.com/rheinze08/StashSage) (all MIT); see
[THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md). Not affiliated with Grinding Gear Games.
