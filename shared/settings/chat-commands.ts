import { Component, computed, input, signal } from '@angular/core';
import { GAME } from '@game/constants';
import { type ChatCommand, editBothGames, otherGame, settings, updateSettings } from '@game/core/settings';
import { TrPipe } from '../core/i18n';
import { withOwnCommands, withSameCommands } from '../settings-file';
import { ChangedBoth } from './changed-both';
import { HotkeyInput } from './hotkey-input';

/** Settings → Chat: the chat commands and their hotkeys. `conflicts`: hotkey owners that share a key (`chat-<index>`). */
@Component({
  selector: 'app-chat-commands',
  imports: [ChangedBoth, HotkeyInput, TrPipe],
  templateUrl: './chat-commands.html',
})
export class ChatCommands {
  readonly conflicts = input.required<ReadonlySet<string>>();
  protected readonly settings = settings;
  /** The chat placeholder for the last whisperer (an `@` cannot stand in template text). */
  protected readonly lastTarget = '@last';

  /** The commands before the first change made here for both games. */
  protected readonly before = signal<ChatCommand[] | null>(null);
  protected readonly differs = computed(() => {
    const theirs = otherGame()?.['commands'];
    // Changed here for both: the file follows in a moment.
    return this.before() === null && theirs !== undefined && JSON.stringify(theirs) !== JSON.stringify(settings().commands);
  });

  protected same(): void {
    this.before.set(null);
    editBothGames(withSameCommands(settings().commands));
  }

  protected only(): void {
    const before = this.before();
    this.before.set(null);
    if (before) editBothGames(withOwnCommands(GAME, settings().commands, before));
  }

  private change(commands: ChatCommand[]): void {
    if (otherGame() !== null && !this.differs() && !this.before()) this.before.set(settings().commands);
    updateSettings({ commands });
  }

  protected updateCommand(index: number, patch: Partial<ChatCommand>): void {
    const now = settings().commands[index];
    if (!Object.entries(patch).some(([key, value]) => now[key as keyof ChatCommand] !== value)) return;
    this.change(settings().commands.map((command, i) => (i === index ? { ...command, ...patch } : command)));
  }

  protected addCommand(): void {
    this.change([...settings().commands, { text: '', hotkey: null, send: true }]);
  }

  protected removeCommand(index: number): void {
    this.change(settings().commands.filter((_, i) => i !== index));
  }
}
