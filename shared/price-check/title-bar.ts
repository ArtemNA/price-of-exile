import { Component, effect, ElementRef, inject, signal } from '@angular/core';
import { TrPipe } from '@game/core/i18n';
import { Leagues } from '@game/core/leagues';
import { settings } from '@game/core/settings';
import { host } from '@game/host';
import { popupRevealed } from '@game/popup-window/reveal';
import { BarRates } from '@game/price-check/bar-rates';
import { PcIcon } from './icon';

/**
 * The price check's title bar (APT `AppTitlebar.vue`): 24 px, the game's rates on the left, the league in the
 * middle, close on the right. The league opens our league menu (upstream opens its settings there).
 */
@Component({
  selector: 'pc-title-bar',
  imports: [PcIcon, BarRates, TrPipe],
  template: `
    <div class="pc-titlebar">
      <pc-bar-rates [(open)]="menu" />
      <button class="truncate" [class.pc-titlebar-open]="menu() === 'league'" data-test="league-button" (click)="toggle()">
        {{ settings().leagueId ?? ('No league' | tr) }}
      </button>
      <button class="pc-titlebar-close" tabindex="-1" [title]="'Close' | tr" (click)="close()"><pc-icon name="window-close" /></button>
    </div>

    @if (menu() === 'league') {
      <div class="pc-tippy absolute top-[30px] left-1/2 z-30 min-w-40 -translate-x-1/2 px-0! py-1!">
        <div class="pc-tippy-arrow left-1/2 -translate-x-1/2"></div>
        @for (league of leagues.list(); track league.id) {
          <button class="block w-full px-3 py-0.5 text-left whitespace-nowrap hover:bg-(--pc-300)" [class.font-bold]="league.id === settings().leagueId"
            (click)="selectLeague(league.id)">{{ league.id }}</button>
        } @empty {
          <span class="block px-3 py-0.5 whitespace-nowrap">{{ leagues.error() ?? ('Loading leagues…' | tr) }}</span>
        }
      </div>
    }
  `,
  host: { class: 'relative block flex-none', '(document:mousedown)': 'outside($event)' },
})
export class PcTitleBar {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly settings = settings;
  protected readonly leagues = inject(Leagues);
  /** The list that is open: the leagues or one of the rates' own. */
  protected readonly menu = signal<string | null>(null);

  constructor() {
    // The popup was closed (Esc, a click beside it) or opens for another item: no list stays open.
    effect(() => {
      if (!popupRevealed()) this.menu.set(null);
    });
  }

  /** A click anywhere else closes the list, as tippy does. */
  protected outside(event: MouseEvent): void {
    if (this.menu() && !this.element.contains(event.target as Node)) this.menu.set(null);
  }

  protected toggle(): void {
    this.menu.update((open) => (open === 'league' ? null : 'league'));
  }

  protected selectLeague(id: string): void {
    this.leagues.select(id);
    this.menu.set(null);
  }

  protected close(): void {
    this.menu.set(null);
    void host.hidePopup();
  }
}
