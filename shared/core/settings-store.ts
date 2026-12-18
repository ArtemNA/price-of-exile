import { type Signal, signal } from '@angular/core';
import { GAME, LAST_GAME_STORE_KEY, MAIN_WINDOW_LABEL, POPUP_WINDOW_LABEL, SETTINGS_CHANGED_EVENT, SETTINGS_FILE, SETTINGS_VERSION } from '@game/constants';
import type { Game } from '../game';
import { applyChange, type FileEdit, isEmptyFile, joinSettings, otherSettings, type SettingsFile, splitSettings } from '../settings-file';

interface SettingsChange {
  from: string;
  game: Game;
  common: unknown;
  own: unknown;
}

/**
 * This game's settings in the file. Without a part of its own (the game opened for the first time) there are
 * only the shared ones, which are current: no version would be taken for the game's oldest format.
 */
export function storedSettings(file: SettingsFile): Record<string, unknown> | undefined {
  const joined = joinSettings(file, GAME);
  const own = file[GAME] ?? (GAME === 'poe1' ? file.settings : undefined);
  return joined && !own ? { ...joined, configVersion: SETTINGS_VERSION } : joined;
}

export interface SettingsStore<S extends object> {
  /** Current settings; plain module state so ported APT code can read it outside Angular DI. */
  settings: Signal<S>;
  updateSettings(patch: Partial<S>): void;
  /** The other game's settings as they are in the file; null while that game was never opened here. */
  otherGame: Signal<Readonly<Record<string, unknown>> | null>;
  /** A change of both games' parts of the file ("change it there too"). */
  editBothGames(edit: FileEdit): void;
  /**
   * Loads the settings before the app starts (call once per window). Without Tauri (unit tests)
   * the defaults stay and nothing is saved.
   */
  initSettings(): Promise<void>;
  /** No settings file was there: the app was just installed. */
  isFirstStart(): boolean;
}

/**
 * The settings of this page's game: one signal, kept in the file both games share and in step with the other
 * windows. `upgrade` brings stored settings of any version up to date; `legacy` finds the ones from before the file.
 */
export function createSettingsStore<S extends object>(defaults: S, upgrade: (stored: unknown) => S, legacy?: () => unknown): SettingsStore<S> {
  const state = signal<S>(defaults);
  const other = signal<Record<string, unknown> | null>(null);
  let edit: ((change: FileEdit) => Promise<void>) | null = null;
  /** Writes a change of the settings to the file and tells the other windows. */
  let persist: ((before: S | undefined, after: S) => Promise<void>) | null = null;
  let firstStart = false;

  async function initSettings(): Promise<void> {
    const { load } = await import('@tauri-apps/plugin-store');
    const { emit, listen } = await import('@tauri-apps/api/event');
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const store = await load(SETTINGS_FILE, { defaults: {}, autoSave: false });
    const readFile = async (): Promise<SettingsFile> => Object.fromEntries(await store.entries<unknown>());

    const file = await readFile();
    if (legacy && isEmptyFile(file)) file.settings = legacy();
    firstStart = isEmptyFile(file);
    const stored = storedSettings(file);
    const settings = upgrade(stored);
    state.set(settings);

    const label = getCurrentWindow().label;
    // One write at a time, each on the file as the previous one left it: the pages of both games write it.
    let queue: Promise<void> = Promise.resolve();
    persist = (before, after) => {
      const write = async () => {
        const { common, own } = splitSettings(await readFile(), GAME, before, after);
        await emit(SETTINGS_CHANGED_EVENT, { from: label, game: GAME, common, own } satisfies SettingsChange);
        await store.set('common', common);
        await store.set(GAME, own);
        await store.save();
        other.set(otherSettings(await readFile(), GAME)); // what is shared changed for it too
      };
      return (queue = queue.catch(() => undefined).then(write));
    };
    edit = (change) => {
      const write = async () => {
        const at = state();
        const file = change(await readFile());
        for (const key of ['common', 'poe1', 'poe2'] as const) if (file[key]) await store.set(key, file[key]);
        await store.save();
        for (const game of ['poe1', 'poe2'] as const) {
          if (file[game]) await emit(SETTINGS_CHANGED_EVENT, { from: label, game, common: file.common, own: file[game] } satisfies SettingsChange);
        }
        if (state() === at) state.set(upgrade(joinSettings(file, GAME)));
        other.set(otherSettings(file, GAME));
      };
      return (queue = queue.catch(() => undefined).then(write));
    };
    other.set(otherSettings(file, GAME));
    // Every window loads the same file; the one that changes a setting tells the others.
    await listen<SettingsChange>(SETTINGS_CHANGED_EVENT, ({ payload }) => {
      if (payload.from === label) return;
      state.set(upgrade(applyChange(state(), GAME, payload)));
      void readFile().then((file) => other.set(otherSettings(payload.game === GAME ? { ...file, common: payload.common } : { ...file, common: payload.common, [payload.game]: payload.own }, GAME)));
    });
    // Only the settings window writes the first file and an upgraded one.
    const outdated = !file.common || !file[GAME] || stored?.['configVersion'] !== SETTINGS_VERSION;
    if (outdated && label === MAIN_WINDOW_LABEL) await persist(undefined, settings);
    // The popup is always on the page of the game played last: the next start opens that one (src-tauri/src/game.rs).
    if (label === POPUP_WINDOW_LABEL && (await store.get(LAST_GAME_STORE_KEY)) !== GAME) {
      await store.set(LAST_GAME_STORE_KEY, GAME);
      await store.save();
    }
  }

  return {
    settings: state.asReadonly(),
    updateSettings(patch) {
      const before = state();
      const after = { ...before, ...patch };
      state.set(after);
      void persist?.(before, after).catch((e) => console.error('Saving settings failed', e));
    },
    otherGame: other.asReadonly(),
    editBothGames: (change) => void edit?.(change).catch((e) => console.error('Saving settings failed', e)),
    initSettings,
    isFirstStart: () => firstStart,
  };
}
