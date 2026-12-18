import { Component, input } from '@angular/core';
import { type ChatCommand, settings, updateSettings } from '@game/core/settings';
import { TrPipe } from '../core/i18n';
import { withOwnCommands } from '../settings-file';
import { HotkeyInput } from './hotkey-input';
import { OwnToggle } from './own-toggle';

/** Settings → Chat: the chat commands and their hotkeys. `conflicts`: hotkey owners that share a key (`chat-<index>`). */
@Component({
  selector: 'app-chat-commands',
  imports: [HotkeyInput, OwnToggle, TrPipe],
  templateUrl: './chat-commands.html',
})
export class ChatCommands {
  readonly conflicts = input.required<ReadonlySet<string>>();
  protected readonly settings = settings;
  /** The chat placeholder for the last whisperer (an `@` cannot stand in template text). */
  protected readonly lastTarget = '@last';

  protected setOwn(own: boolean): void {
    updateSettings(withOwnCommands(settings(), own) as { commandsOverride?: ChatCommand[] });
  }

  protected updateCommand(index: number, patch: Partial<ChatCommand>): void {
    updateSettings({ commands: settings().commands.map((command, i) => (i === index ? { ...command, ...patch } : command)) });
  }

  protected addCommand(): void {
    updateSettings({ commands: [...settings().commands, { text: '', hotkey: null, send: true }] });
  }

  protected removeCommand(index: number): void {
    updateSettings({ commands: settings().commands.filter((_, i) => i !== index) });
  }
}
