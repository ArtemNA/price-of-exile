/** The games the app serves. Each has its own page (`/poe1/`, `/poe2/`); Rust counterpart: src-tauri/src/game.rs. */
export type Game = 'poe1' | 'poe2';

export const GAMES: ReadonlyArray<{ id: Game; label: string }> = [
  { id: 'poe1', label: 'PoE 1' },
  { id: 'poe2', label: 'PoE 2' },
];
