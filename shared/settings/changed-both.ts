import { Component, computed, input, output } from '@angular/core';
import { GAME } from '@game/constants';
import { TrPipe } from '../core/i18n';
import { gameLabel, OTHER_GAME } from './same-settings';

/**
 * The line under something both games share (hotkeys, chat commands): after a change, that it holds in both, with
 * one click to keep it to this game; while the games differ, what the other has, with one click to even them.
 */
@Component({
  selector: 'app-changed-both',
  imports: [TrPipe],
  // Nothing to say: no gap either.
  host: { '[class.hidden]': 'other() === null && !changed()' },
  template: `
    @if (other() !== null) {
      <span class="flex flex-wrap gap-x-1.5 text-[12px] text-muted" data-test="other-game">
        <span>{{ other()! | tr: otherName : value() }}</span>
        <button type="button" class="text-gold underline underline-offset-3 hover:text-gold-hover" (click)="same.emit()">{{ 'Change it there too' | tr }}</button>
      </span>
    } @else if (changed()) {
      <span class="flex flex-wrap gap-x-1.5 text-[12px] text-muted" data-test="changed-both">
        <span>{{ 'Changed in both games.' | tr }}</span>
        <button type="button" class="text-gold underline underline-offset-3 hover:text-gold-hover" (click)="only.emit()">{{ 'Only in {0}' | tr: name }}</button>
      </span>
    }
  `,
})
export class ChangedBoth {
  /** English text about the other game ("In {0}: {1}."), null while both are the same. */
  readonly other = input.required<string | null>();
  readonly value = input('');
  /** Changed here for both games since the section was opened. */
  readonly changed = input(false);
  readonly same = output();
  readonly only = output();
  protected readonly name = gameLabel(GAME);
  protected readonly otherName = gameLabel(OTHER_GAME);
}
