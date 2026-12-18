import { Component, computed, input } from '@angular/core';
import { GAME } from '@game/constants';
import { editBothGames, otherGame, settings } from '@game/core/settings';
import { tr, TrPipe } from '../core/i18n';
import { withSetting } from '../settings-file';
import { gameLabel, OTHER_GAME, SAME_SETTINGS, type SameSettingId, settingPath, valueAt } from './same-settings';

/**
 * A quiet line under a setting both games have, only while they differ: what the other game has, and one click to
 * make it the same there (owner's choice of three designs, 18.12.2026). Nothing for someone who plays one game.
 */
@Component({
  selector: 'app-other-game',
  imports: [TrPipe],
  // Nothing to say: no gap either.
  host: { '[class.hidden]': '!line()' },
  template: `
    @if (line(); as other) {
      <span class="flex flex-wrap gap-x-1.5 text-[12px] text-muted" data-test="other-game">
        <span>{{ 'In {0}: {1}.' | tr: name : other.text }}</span>
        @if (other.take) {
          <button type="button" class="text-gold underline underline-offset-3 hover:text-gold-hover" (click)="take(other.value)">{{ 'Use it here' | tr }}</button>
        } @else if (other.possible) {
          <button type="button" class="text-gold underline underline-offset-3 hover:text-gold-hover" (click)="give()">{{ 'Change it there too' | tr }}</button>
        }
      </span>
    }
  `,
})
export class OtherGame {
  readonly setting = input.required<SameSettingId>();
  protected readonly name = gameLabel(OTHER_GAME);

  private readonly mine = computed(() => valueAt(settings(), settingPath(this.setting(), GAME)));
  protected readonly line = computed(() => {
    const value = valueAt(otherGame(), settingPath(this.setting(), OTHER_GAME));
    if (value === undefined || value === this.mine()) return null;
    const known = SAME_SETTINGS[this.setting()] as { text: (value: unknown) => string; both?: readonly unknown[] };
    // An empty account name is nothing to copy there: the one from there is wanted here.
    return { value, text: tr(known.text(value)), take: this.mine() === '', possible: !known.both || known.both.includes(this.mine()) };
  });

  protected give(): void {
    editBothGames(withSetting(OTHER_GAME, settingPath(this.setting(), OTHER_GAME), this.mine()));
  }

  protected take(value: unknown): void {
    editBothGames(withSetting(GAME, settingPath(this.setting(), GAME), value));
  }
}
