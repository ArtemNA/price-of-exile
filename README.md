# Price of Exile

A Path of Exile price check overlay for Windows: trade listings, poe.ninja prices, item and map check,
stash search presets and chat commands. Downloads: [Releases](https://github.com/ArtemNA/price-of-exile/releases/latest).

## Screenshots

A rare axe in the default **Game** look: every line of the item is a switch, its tier on the left, the property it is
part of on the right, its min / max in the panel beside the card. Left of it, the card of a listed item, shown while
the pointer is on the eye next to its price. (The listings in these pictures are test data.)

![Price check of a rare axe with the card of a listing](docs/readme/price-check-rare.png)

Fragments and currency: bulk offers from the currency exchange with the market ratio from poe.ninja, what your
stack is worth, and related items.

![Fragment of the Chimera: bulk offers and related items](docs/readme/related-items-bulk.png)

A unique: searched with every mod that can differ, its poe.ninja price, the disenchanting value under the listings and
related items beside them; below in the **Graphite** theme.

![Farrul's Fur with related items](docs/readme/price-check-unique.png)

![The same in Graphite](docs/readme/graphite-unique.png)

Divine Orb bulk offers.

![Divine Orb bulk offers](docs/readme/bulk-currency.png)

The message in the screen corner when the overlay starts:

![Start message](docs/readme/start-message.png)

Two themes ship with the app (Settings → Overlay → Theme): **Game**, the default, in the colours of the game's tooltip with its header art, and **Graphite**, the same layout on neutral graphite with an ice-blue accent. How to make your own: [THEMING.md](THEMING.md).

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.2.0.

## Running the app in development

```bash
npm run dev
```

This is `tauri dev` with `src-tauri/tauri.dev.conf.json`: the dev build runs under the identifier
`com.artemna.poe-trade-overlay.dev`, so its settings file, WebView data and logs are separate from an
installed release. A debug build started with the release identifier (plain `tauri dev`) refuses to start.

Testing without the game: run `scripts/fake-game.ps1` and start the app with `POE_GAME_TITLE="PoE Fake Game"`
(and `POE_KEEP_POPUP=1` for screenshots); see the comments in `scripts/`.

## Releases

Push a tag that matches `version` in `src-tauri/tauri.conf.json` (`git tag v0.1.0 && git push origin v0.1.0`):
`.github/workflows/release.yml` builds the NSIS installer and the portable exe, signs the installer for the
updater and publishes the release with `latest.json`, `SHA256SUMS.txt` and notes from `.github/RELEASE_NOTES.md`
plus the tag's section of `CHANGELOG.md` (write it before tagging). The signing key is the repository secret `TAURI_SIGNING_PRIVATE_KEY`; its public half is in
`tauri.conf.json`. Bump `version` in `tauri.conf.json`, `Cargo.toml` and `package.json` together.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
