import { Component, input, signal } from '@angular/core';
import { GAME, type HotkeyAction } from '@game/constants';
import { editBothGames, otherGame, settings, updateSettings } from '@game/core/settings';
import { tr, TrPipe } from '../core/i18n';
import { withOwnHotkey, withSameHotkey } from '../settings-file';
import { ChangedBoth } from './changed-both';
import { hotkeyLabel } from './hotkey';
import { HotkeyInput } from './hotkey-input';

export interface HotkeyRow {
  action: HotkeyAction;
  /** English texts; the template translates them. */
  label: string;
  hint: string;
  /** The other game does not have this action: nothing to share. */
  oneGame?: boolean;
}

/** Settings → Hotkeys: one row per action. `conflicts`: hotkey owners that share a key. */
@Component({
  selector: 'app-hotkey-list',
  imports: [ChangedBoth, HotkeyInput, TrPipe],
  templateUrl: './hotkey-list.html',
})
export class HotkeyList {
  readonly rows = input.required<readonly HotkeyRow[]>();
  readonly conflicts = input.required<ReadonlySet<string>>();
  protected readonly settings = settings;

  /** The hotkey changed last for both games, and what it was. */
  protected readonly changed = signal<{ action: HotkeyAction; previous: string | null } | null>(null);

  /** The other game's hotkey when it is another one; undefined when the same, or that game was never opened. */
  protected otherHotkey(action: HotkeyAction): string | null | undefined {
    // Just changed for both: the file follows in a moment.
    if (this.changed()?.action === action) return undefined;
    const theirs = (otherGame()?.['hotkeys'] as Partial<Record<HotkeyAction, string | null>> | undefined)?.[action];
    return theirs === settings().hotkeys[action] ? undefined : theirs;
  }

  protected label(hotkey: string | null | undefined): string {
    return hotkey ? hotkeyLabel(hotkey) : tr('None');
  }

  protected setHotkey(action: HotkeyAction, hotkey: string | null): void {
    const previous = settings().hotkeys[action];
    if (hotkey === previous) return;
    const shared = otherGame() !== null && this.otherHotkey(action) === undefined;
    this.changed.set(shared ? { action, previous } : null);
    updateSettings({ hotkeys: { ...settings().hotkeys, [action]: hotkey } });
  }

  protected same(action: HotkeyAction): void {
    this.changed.set(null);
    editBothGames(withSameHotkey(action, settings().hotkeys[action]));
  }

  protected only(action: HotkeyAction): void {
    const changed = this.changed();
    this.changed.set(null);
    if (changed) editBothGames(withOwnHotkey(GAME, action, settings().hotkeys[action], changed.previous));
  }
}
