# Price of Exile 2

A Path of Exile 2 price check overlay for Windows: trade listings, poe.ninja prices, bulk exchange,
item and waystone check, stash search presets and chat commands. Downloads:
[Releases](https://github.com/ArtemNA/price-of-exile-2/releases/latest).

Hotkeys: Ctrl + D price check, Alt + D item / waystone check (Settings → Hotkeys). The interface is in
English, Ukrainian and Russian; the English and Russian game clients are supported. The installed
version updates itself (Settings → About).

## Screenshots

The price check in the default Game look: the item as the game's tooltip, each line its own switch,
its min / max in a panel beside it. Auto turns on the mods that matter for this kind of item (hover a
tier for its score); All mods and No mods are one click away.

![Price check of a rare amulet](docs/readme/price-check-rare.png)

A unique searches at once; its related items stand beside it in two columns.

![Price check of a unique](docs/readme/price-check-unique.png)

A magic weapon with its physical DPS, and a waystone, in the same card.

![Price check of a magic weapon](docs/readme/price-check-magic.png) ![Price check of a waystone](docs/readme/price-check-waystone.png)

What is traded on the game's own Currency Exchange: its trades of the last 24 hours, the poe.ninja price with its 7 day
trend, and the stack's value.

![Sevira's Third Signet: trades in the game and related items](docs/readme/currency-exchange.png)

The Graphite look: a neutral dark gray.

![Price check in the Graphite look](docs/readme/graphite-rare.png) ![A unique in the Graphite look](docs/readme/graphite-unique.png)

Item check (DPS, wiki, PoE2DB, Find in Stash) and waystone check with marked mods.

![Item check of a crossbow](docs/readme/item-check.png) ![Waystone check](docs/readme/map-check.png)

The message in the screen corner when the overlay starts:

![Start message](docs/readme/start-message.png)

Two themes ship with the app (Settings → Overlay → Theme), both with the same price check: the item as
the game's tooltip, each line its own switch, its min / max in a panel beside it. Game, the default, in
the game's tooltip colours and header art; and Graphite, a neutral dark gray with an ice-blue accent.
How to make your own: [THEMING.md](../../THEMING.md).

The item parser, trade queries and game data come from
[Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2) (MIT); see [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.2.0.

## Running the app in development

```bash
npm run dev
```

This is `tauri dev` with `src-tauri/tauri.dev.conf.json`: the dev build runs under the identifier
`com.artemna.price-of-exile-2.dev`, so its settings file, WebView data and logs are separate from an
installed release.

Testing without the game: run `scripts/fake-game.ps1` and start the app with `POE_GAME_TITLE="PoE Fake Game"`
(and `POE_KEEP_POPUP=1` for screenshots); see the comments in `scripts/`.

## Releases

Push a tag that matches `version` in `src-tauri/tauri.conf.json` (`git tag v0.1.0 && git push origin v0.1.0`):
`.github/workflows/release.yml` builds the NSIS installer and the portable exe, signs the installer for the
updater and publishes the release with `latest.json`, `SHA256SUMS.txt` and notes from `.github/RELEASE_NOTES.md`
plus the tag's section of `CHANGELOG.md` (write it before tagging). The signing key is the repository secret
`TAURI_SIGNING_PRIVATE_KEY`; its public half is in `tauri.conf.json`. Bump `version` in `tauri.conf.json`,
`Cargo.toml` and `package.json` together.

A local `npx tauri build` signs too and needs the key in the shell; the comments at the top of
`release.yml` show how, or how to build without the signature.

## Building

```bash
ng build
```

The Angular build goes to `dist/`.

## Running unit tests

```bash
npm test
```

Vitest runs the app's tests and Exiled Exchange 2's parser specs; `cargo test --manifest-path src-tauri/Cargo.toml`
runs the host's.
