import { host } from '../host';
import { settings } from './settings';

/**
 * Gives the host this game's title and hotkeys; resolves to a message per unusable hotkey. The host keeps
 * none of its own: the settings window sends every change, and the popup too, as the settings window may
 * be on the other game's page.
 */
export function pushHostConfig(): Promise<string[]> {
  const { gameTitle, hotkeys, commands, stashSearch } = settings();
  const stashPresets = stashSearch
    .filter((group) => group.enableHotkeys)
    .flatMap((group) => group.entries)
    .filter((entry) => entry.hotkey && entry.text.trim())
    .map((entry) => ({ hotkey: entry.hotkey!, text: entry.text }));
  return host.setHostConfig(gameTitle, hotkeys, commands.filter((command) => command.text.trim()), stashPresets);
}
