import { Component } from '@angular/core';
import { COPY_KEYS, CopyKey } from '../constants';
import { copyKeys } from '../core/host-config';
import { TrPipe } from '../core/i18n';
import { settings, updateSettings } from '../core/settings';
import type { CopyKeysSource } from '../host';

/** How the copy keys' source reads after the keys ("Ctrl + Alt + C — from the game's settings"). */
const COPY_KEYS_SOURCES: Record<CopyKeysSource, string> = {
  'game-config': "from the game's settings",
  default: "the game's default: its settings could not be read",
  settings: 'set here',
};

/** Settings → Hotkeys: the keys that copy an item with its mod tiers. */
@Component({
  selector: 'app-copy-key-settings',
  imports: [TrPipe],
  template: `
    <div class="mt-5 flex flex-col gap-1.5">
      <span class="text-bright">{{ 'Item copy keys' | tr }}</span>
      @if (copyKeys(); as copy) {
        <span><span class="text-gold-soft tabular-nums">{{ copyKeysLabel(copy.keys) }}</span> — {{ copyKeySources[copy.source] | tr }}</span>
        @if (copy.source !== 'settings' && copy.detail) {
          <span class="text-[12px] break-all text-muted">{{ (copy.source === 'game-config' ? 'Read from {0}' : '{0}') | tr: copy.detail }}</span>
        }
      }
      <div class="mt-1 flex gap-1">
        @for (option of copyKeyOptions; track option.value) {
          <button class="h-8 border px-3"
            [class]="settings().copyKey === option.value ? 'border-gold bg-selected text-gold-soft' : 'border-line-strong bg-raised hover:border-gold'"
            [attr.aria-pressed]="settings().copyKey === option.value" (click)="setCopyKey(option.value)">{{ option.label | tr }}</button>
        }
      </div>
      <span class="text-[12px] text-muted">{{ 'Path of Exile 2 copies an item with its mod tiers only while its "{0}" key is held, so the overlay presses Ctrl, that key and C. This combination cannot be a hotkey.' | tr: 'Show advanced item descriptions' }}
        {{ "Choose the key here only if the overlay cannot read it from the game's settings." | tr }}</span>
    </div>
  `,
})
export class CopyKeySettings {
  protected readonly settings = settings;
  protected readonly copyKeys = copyKeys;
  protected readonly copyKeyOptions: Array<{ value: CopyKey | null; label: string }> = [
    { value: null, label: 'From the game' },
    ...COPY_KEYS.map((key) => ({ value: key, label: key })),
  ];
  protected readonly copyKeySources = COPY_KEYS_SOURCES;

  /** "Ctrl+Alt+C" → "Ctrl + Alt + C", as the hotkeys show. */
  protected copyKeysLabel(keys: string): string {
    return keys.split('+').join(' + ');
  }

  protected setCopyKey(copyKey: CopyKey | null): void {
    updateSettings({ copyKey });
  }
}
