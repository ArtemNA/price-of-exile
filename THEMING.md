# Theming Price of Exile

Price of Exile ships with two themes, **Game** (the default) and **Graphite**: one layout (`shared/price-check`) in two
looks for both games, picked in Settings → Overlay → Theme. This page is for
anyone who wants to make another one.

## How a theme works

- **Colours and fonts are CSS variables.** `src/styles.css` of each game declares the design tokens in Tailwind 4's
  `@theme` block (`--color-panel`, `--color-text`, `--color-gold`, `--color-mod`, … and `--font-sans`,
  `--font-display`). Every template uses only these (`bg-panel`, `text-muted`, `border-line`); there are
  no hard-coded colours in the templates. A theme gives the variables its own values.
- **The theme is an attribute on `<html>`.** Each window sets `data-theme="<theme id>"`, so a theme's CSS is
  scoped with `html[data-theme='<id>'] { --color-panel: …; }` and can add any rule it needs under the same
  selector (rounded corners, cursors, …).
- **The price check has variables of its own** (`shared/price-check/theme.css`): `--pc-900` … `--pc-200` for the gray
  scale, `--pc-stripe` for odd listing rows, `--pc-yellow` / `--pc-yellow-ink` for accents, and `--card-*` for the card
  (box, panel, inputs, the frame of a searched line, prefix and suffix colours; fallbacks in `card.css`). The header
  art per rarity is each game's own (`--art-*`).
- **A theme brings its price check view** per game: the price check itself (`priceCheck`), the unidentified unique picker
  (`unidentifiedPicker`) and the message for an item that cannot be read (`priceCheckMessage`). Game and Graphite share
  them; how they are built: [shared/price-check](shared/price-check/README.md).

## Making a theme

1. **Colours.** A block under your selector in `shared/price-check/theme.css`, for example a copy of Graphite's, with both
   the tokens and the `--pc-*` variables. Anything you do not set keeps our value.

   ```css
   html[data-theme='my-theme'] {
     --font-sans: 'My Font', sans-serif;
     --color-panel: #202428;
     --pc-800: #202428;
   }
   ```

   Fonts: put the files in `shared/price-check/fonts` and declare them with `@font-face`. Ship only fonts whose licence
   allows it.
2. **Register it in each game:** one more line next to `GRAPHITE_THEME` in `games/poe1/addons/apt-theme/theme.ts` and
   `games/poe2/addons/ee2-theme/theme.ts`, then in `THEMES` (`games/poe1/src/app/themes.ts`) and `ADDON_THEMES`
   (`games/poe2/src/app/addons.ts`). The theme is one setting for both games, so both need it.
3. **Own price check (optional):** a class that extends `PriceCheckView` with its own template, starting from the game's
   `apt-price-check.html` or `ee2-price-check.html`. The view asks for its window itself and calls `revealPopup()` once the
   window has its size: the content is invisible until then.
4. **Texts:** use `{{ 'English text' | tr }}` for new texts and add their translations to `public/i18n/uk.json` and `ru.json`
   (`ui` section) of both games; a test fails on a missing one.

## Testing

`npm run dev`, pick the theme in Settings → Overlay, and check every window: price check (a rare item, a unique,
currency with bulk offers, a fragment with related items), item check, map check, stash search, settings, the start
message. Pictures of the real popup without the game, on a hidden desktop and without requests to the trade site:
`tools/popup-shots.ps1` (its head says how). By hand: `scripts/fake-game.ps1` and `POE_GAME_TITLE="PoE Fake Game"`.
