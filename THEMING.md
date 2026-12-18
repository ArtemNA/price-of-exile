# Theming Price of Exile

Price of Exile ships with two themes, **Game** (the default) and **Graphite**: one layout (`games/poe1/addons/apt-theme`) in two
looks, picked in Settings → Overlay → Theme. The Awakened PoE Trade look was dropped on 2026-12-18. This page is for
anyone who wants to make another one.

## How a theme works

- **Colours and fonts are CSS variables.** `games/poe1/src/styles.css` declares the design tokens in Tailwind 4's
  `@theme` block (`--color-panel`, `--color-text`, `--color-gold`, `--color-mod`, … and `--font-sans`,
  `--font-display`). Every template uses only these (`bg-panel`, `text-muted`, `border-line`); there are
  no hard-coded colours in the templates. A theme gives the variables its own values.
- **The theme is an attribute on `<html>`.** Each window sets `data-theme="<theme id>"`, so a theme's CSS is
  scoped with `html[data-theme='<id>'] { --color-panel: …; }` and can add any rule it needs under the same
  selector (rounded corners, cursors, …).
- **A theme brings its price check view.** The price check logic is `PriceCheckPanel`
  (`games/poe1/src/app/price-check/price-check-panel.ts`, a base class without a template): parsing, filters, the card's
  searches, trade search, bulk, poe.ninja, related items. A view subclasses it with its own template (and styles);
  every signal and method of the base class is there for the template. Game and Graphite share `AptPriceCheck`. A
  theme also brings its unidentified unique picker (`unidentifiedPicker`) and the message for an item that cannot
  be read (`priceCheckMessage`).
- **Window size and placement.** The view asks for its window itself (`fitColumn` in `games/poe1/addons/apt-theme/apt-column.ts`):
  a 480 px column with the same transparent room on both sides, as tall as the game, always centred. Call
  `revealPopup()` once the window has its size: the content is invisible until then.
- **The card's own variables.** Besides the `--apt-*` greys, `theme.css` may set `--card-*` (box, panel, inputs, accent,
  the frame of a searched line, prefix and suffix colours); the fallbacks are in `apt-price-check.css`.

## Making a theme

1. **Folder.** `games/poe1/addons/<name>/`, for example by copying `games/poe1/addons/apt-theme/`.
2. **`theme.css`** with the tokens under your selector. Start from the token list in `games/poe1/src/styles.css`;
   anything you do not set keeps our value.

   ```css
   html[data-theme='my-theme'] {
     --font-sans: 'My Font', sans-serif;
     --color-panel: #202428;
     --color-text: #e6e6e6;
     --color-gold: #4aa3df; /* primary action, focus, active borders */
   }
   ```

   Fonts: put the files in your folder and declare them with `@font-face` (relative `url()`s are bundled).
   Ship only fonts whose licence allows it.
3. **`theme.ts`** registers it:

   ```ts
   import type { Theme } from '../../src/app/themes';

   export const MY_THEME: Theme = {
     id: 'my-theme', // the data-theme value
     label: 'My theme', // shown in Settings → Overlay → Theme
     priceCheck: AptPriceCheck, // or your own view
     unidentifiedPicker: AptUnidentifiedPicker,
     priceCheckMessage: AptPriceCheckMessage,
   };
   ```
4. **Add it to the app:** append the theme to `THEMES` in `games/poe1/src/app/themes.ts` and the CSS file to
   `styles` in `games/poe1/angular.json` (after `games/poe1/src/styles.css`). `DEFAULT_THEME` there is the theme a fresh install
   starts with.
5. **Own price check (optional):** `class MyPriceCheck extends PriceCheckPanel` with
   `@Component({ templateUrl: './my-price-check.html', imports: [...] })`, starting from
   `games/poe1/addons/apt-theme/apt-price-check.html`.
6. **Texts:** use `{{ 'English text' | tr }}` for new texts and add their translations to
   `games/poe1/public/i18n/uk.json` and `ru.json` (`ui` section); missing ones stay English.

## Testing

`npm run dev`, pick the theme in Settings → Overlay, and check every window: price check (a rare item, a unique,
currency with bulk offers, a fragment with related items), item check, map check, stash search, settings, the start
message. Pictures of the real popup without the game, on a hidden desktop and without requests to the trade site:
`games/poe1/tools/popup-shots.ps1` (its head says how). By hand: `scripts/fake-game.ps1` and `POE_GAME_TITLE="PoE Fake Game"`.
