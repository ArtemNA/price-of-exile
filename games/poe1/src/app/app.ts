import { Component, effect } from '@angular/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { SettingsWindow } from './settings/settings-window';
import { PopupWindow } from './popup-window/popup-window';
import { ToastWindow } from './toast-window/toast-window';
import { CardWindow } from './card-window/card-window';
import { interfaceLanguage, loadUiLanguage, tr } from './core/i18n';
import { pushHostConfig } from './core/host-config';
import { host } from './host';
import { poeWebApi } from '@/web/Config';
import { settings } from './core/settings';
import { themeById } from './themes';

/** Both Tauri windows load the same app; the window label picks the view. */
@Component({
  selector: 'app-root',
  imports: [SettingsWindow, PopupWindow, ToastWindow, CardWindow],
  template: `
    @if (label === 'popup') {
      <app-popup-window />
    } @else if (label === 'toast') {
      <app-toast-window />
    } @else if (label === 'card') {
      <app-card-window />
    } @else {
      <app-settings-window />
    }
  `,
})
export class App {
  protected readonly label = getCurrentWindow().label;

  constructor() {
    if (this.label === 'popup' || this.label === 'toast' || this.label === 'card') {
      document.documentElement.classList.add('popup');
    }
    // The theme's tokens apply under html[data-theme], in every window.
    effect(() => {
      document.documentElement.dataset['theme'] = themeById(settings().theme).id;
    });
    // Every window follows the setting when it changes in the settings window.
    effect(() => {
      const lang = settings().uiLanguage;
      loadUiLanguage(lang).catch((err) => console.error('Loading the interface language failed', err));
    });
    // The tray belongs to the host: the settings window gives it the labels.
    if (this.label !== 'popup' && this.label !== 'toast' && this.label !== 'card') {
      effect(() => {
        interfaceLanguage();
        void host.setTrayLabels({ settings: tr('Settings'), browser: tr('Built-in browser'), quit: tr('Quit') });
      });
    }
    // The host's part of this game's settings, from both windows: the settings window may show the other game.
    if (this.label !== 'toast' && this.label !== 'card') {
      effect(() => {
        settings();
        void host.setTradeHost(poeWebApi());
      });
    }
    if (this.label === 'popup') {
      // The settings window shows what is wrong with a hotkey.
      effect(() => void pushHostConfig().catch((e) => console.error('Sending the hotkeys to the host failed', e)));
    }
  }
}
