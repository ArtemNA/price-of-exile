import { Component, input } from '@angular/core';
import type { HotkeyAction } from '@game/constants';
import { settings, updateSettings } from '@game/core/settings';
import { TrPipe } from '../core/i18n';
import { withOwnHotkey } from '../settings-file';
import { HotkeyInput } from './hotkey-input';
import { OwnToggle } from './own-toggle';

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
  imports: [HotkeyInput, OwnToggle, TrPipe],
  templateUrl: './hotkey-list.html',
})
export class HotkeyList {
  readonly rows = input.required<readonly HotkeyRow[]>();
  readonly conflicts = input.required<ReadonlySet<string>>();
  protected readonly settings = settings;

  protected isOwn(action: HotkeyAction): boolean {
    return action in (settings().hotkeyOverrides ?? {});
  }

  protected setOwn(action: HotkeyAction, own: boolean): void {
    updateSettings(withOwnHotkey(settings(), action, own) as { hotkeyOverrides?: Partial<Record<HotkeyAction, string | null>> });
  }

  protected setHotkey(action: HotkeyAction, hotkey: string | null): void {
    updateSettings({ hotkeys: { ...settings().hotkeys, [action]: hotkey } });
  }
}
