# Shared code

Used by the pages of both games. Each game is built on its own, so a file here is compiled twice, once in
each game.

- `@shared/...` is this folder; a game imports from here by that name. Files that both games had at the same
  place keep a one-line re-export there (`export * from '@shared/core/i18n'`), so their imports did not change.
- `@game/...` is `src/app` of the game being built. Through it the shared code takes what differs: constants,
  settings, the host, currency rates. Both games must have what is asked for (`tests/borders.test.ts`).
- Nothing here imports a game by its folder.

A change here needs every gate: `npm run gate` sees to that.

The price check both games share: [price-check](price-check/README.md). The settings window: `settings/settings-window.*`, what a
game adds to it is in its `src/app/settings/own.ts`.
