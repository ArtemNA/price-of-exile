import { Component, computed, input, output } from '@angular/core';
import { GAME } from '@game/constants';
import { TrPipe } from '../core/i18n';
import { GAMES } from '../game';

/** Whether something holds in both games or only in this one: a click switches. */
@Component({
  selector: 'app-own-toggle',
  imports: [TrPipe],
  template: `
    <button class="h-7 w-24 border text-[12px]" [class]="own() ? 'border-gold bg-selected text-gold-soft' : 'border-line bg-panel text-muted hover:border-gold'"
      [attr.aria-pressed]="own()" [title]="(own() ? 'Only in this game. Click: the same in both games again' : 'The same in both games. Click: only in this game') | tr"
      (click)="changed.emit(!own())">{{ (own() ? 'Only {0}' : 'Both games') | tr: game() }}</button>
  `,
})
export class OwnToggle {
  readonly own = input(false);
  readonly changed = output<boolean>();
  protected readonly game = computed(() => GAMES.find(({ id }) => id === GAME)!.label);
}
