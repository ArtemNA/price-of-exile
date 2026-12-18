import { signal } from '@angular/core';
import { type CopyKeysStatus, host, hostConfig } from '../host';
import { settings } from './settings';

/** The keys the host copies items with and where they came from; null until the host answers. */
export const copyKeys = signal<CopyKeysStatus | null>(null);

/** Goes up when the copy keys changed: the hotkeys are checked against them, so they go to the host again. */
const keysChanged = signal(0);

/**
 * Gives the host its part of this game's settings (it keeps none of its own); resolves to a message per unusable hotkey.
 * Reads signals: an effect that calls it runs again when they change.
 */
export async function pushHostConfig(): Promise<string[]> {
  keysChanged();
  const errors = await host.setHostConfig(hostConfig(settings()));
  refreshCopyKeys();
  return errors;
}

/** Reads the copy keys again. */
export function refreshCopyKeys(): void {
  host.getCopyKeys().then(
    (status) => {
      copyKeys.set(status);
      if (status.changed) keysChanged.update((n) => n + 1);
    },
    (e) => console.error('Reading the copy keys failed', e),
  );
}
