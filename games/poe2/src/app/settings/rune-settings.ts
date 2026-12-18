import { Component, DestroyRef, inject, signal } from '@angular/core';
import { listen } from '@tauri-apps/api/event';
import { RUNES_OPACITY_MIN, RUNES_STATE_EVENT } from '../constants';
import { TrPipe } from '../core/i18n';
import { settings, updateSettings } from '../core/settings';
import { host, type RunesState } from '../host';

/** Settings → Overlay: the Expedition rune overlay. */
@Component({
  selector: 'app-rune-settings',
  imports: [TrPipe],
  template: `
    <div class="flex flex-col gap-1.5" data-test="runes-settings">
      <span class="text-bright">{{ 'Expedition rune overlay' | tr }}</span>
      <label class="flex items-center gap-2.5">
        <input type="checkbox" class="accent-gold" data-test="runes-enabled" [checked]="runes().enabled"
          (change)="setRunesEnabled($any($event.target).checked)" />
        <span>{{ 'Show over the game' | tr }}</span>
      </label>
      <div class="flex flex-wrap items-center gap-1">
        <button class="h-8 border px-3" data-test="runes-move"
          [class]="runes().moving ? 'border-gold bg-selected text-gold-soft' : 'border-line-strong bg-raised hover:border-gold'"
          [attr.aria-pressed]="runes().moving" (click)="setRunesMoving(!runes().moving)">{{ (runes().moving ? 'Done moving' : 'Move') | tr }}</button>
        <button class="h-8 border border-line-strong bg-raised px-3 hover:border-gold disabled:opacity-50" data-test="runes-reset-settings"
          [disabled]="!settings().runes.position" (click)="resetRunesPosition()">{{ 'Default place' | tr }}</button>
      </div>
      <label class="flex items-center gap-2.5">
        <span class="w-40">{{ 'Background opacity' | tr }}</span>
        <input type="range" class="accent-gold" data-test="runes-opacity" [min]="runesOpacityMin" max="1" step="0.05"
          [value]="settings().runes.opacity" (input)="setRunesOpacity(+$any($event.target).value)" />
        <span class="w-10 tabular-nums text-muted">{{ (settings().runes.opacity * 100).toFixed(0) }} %</span>
      </label>
      <span class="text-[12px] text-muted">{{ 'The order to take the remnant runes in. Clicks pass through it into the game; it hides while the price check covers its place. Move: drag it, then Done.' | tr }}</span>
    </div>
  `,
})
export class RuneSettings {
  protected readonly settings = settings;
  /** The rune overlay as the host has it (on, move mode); the hotkey changes it too. */
  protected readonly runes = signal<RunesState>({ enabled: false, moving: false });
  protected readonly runesOpacityMin = RUNES_OPACITY_MIN;

  private readonly runesListener = (() => {
    void host.runesState().then((state) => this.runes.set(state), () => undefined);
    const unlisten = listen<RunesState>(RUNES_STATE_EVENT, ({ payload }) => this.runes.set(payload));
    inject(DestroyRef).onDestroy(() => void unlisten.then((stop) => stop()));
    return true;
  })();

  protected setRunesEnabled(enabled: boolean): void {
    void host.runesSetEnabled(enabled);
  }

  protected setRunesMoving(moving: boolean): void {
    void host.runesSetMoving(moving);
  }

  protected resetRunesPosition(): void {
    updateSettings({ runes: { ...settings().runes, position: null } });
    void host.runesResetPosition();
  }

  protected setRunesOpacity(opacity: number): void {
    updateSettings({ runes: { ...settings().runes, opacity } });
  }
}
