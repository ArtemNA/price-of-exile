import { effect, type Signal, untracked } from '@angular/core';
import { listen } from '@tauri-apps/api/event';
import type { ParsedItem } from '@/parser';
import { host, type Point } from '@game/host';
import { concealPopup, isPopupHidden, popupHidden } from '../popup/reveal';
import { craftPinned, craftStays, lastCrafted, putCraftAway } from './open';

/** What the popup's page does for its craft helper. */
export interface CraftPage {
  /** The popup's check is the helper now, seen or not. */
  shown: Signal<boolean>;
  /** Puts the helper on this item in the place of whatever the popup has. */
  show(item: ParsedItem): void;
  /** Gives the window the size of the content once it is drawn, and shows it. */
  fit(): void;
}

/** The helper's hotkey puts it away and brings it back as it was; a pinned one comes back by itself. */
export class CraftWindow {
  /** Where the pointer was when each item was copied: the popup's side of the game. */
  private readonly cursors = new WeakMap<object, Point>();
  /** The events it lives by are listened to. */
  readonly ready: Promise<unknown>;
  private readonly unlisten: Array<Promise<() => void>>;

  /** In an injection context. */
  constructor(private readonly page: CraftPage) {
    effect(() => void host.pinPopup(page.shown() && craftPinned()).catch(() => undefined));
    this.unlisten = [listen('craft-toggle', () => this.toggle()), listen('game-front', () => this.comeBack())];
    this.ready = Promise.all(this.unlisten);
  }

  destroy(): void {
    for (const unlisten of this.unlisten) void unlisten.then((fn) => fn());
  }

  checked(item: ParsedItem, cursor: Point): void {
    this.cursors.set(item, cursor);
  }

  toggle(): void {
    if (untracked(this.page.shown) && !isPopupHidden()) this.close();
    else void this.open();
  }

  /** The player's own way to close the popup, whatever it has. */
  close(): void {
    if (untracked(this.page.shown)) putCraftAway();
    void host.hidePopup();
  }

  /** Esc while the popup has the keyboard. */
  escape(): void {
    if (untracked(this.page.shown) && untracked(craftPinned)) void host.popupReleaseFocus();
    else this.close();
  }

  /** The popup hid, or the game is in front again: the pinned helper returns, also after another check took its place. */
  comeBack(): void {
    if (isPopupHidden() && untracked(craftStays)) void this.open();
  }

  private async open(): Promise<void> {
    const item = lastCrafted() as ParsedItem | null;
    if (!item) return;
    await host.popupReleaseFocus();
    concealPopup();
    this.page.show(item);
    // Not while another window is in front: then it waits for the game.
    if (await host.showCraft(this.cursors.get(item) ?? { x: 0, y: 0 }).catch(() => false)) this.page.fit();
    else popupHidden();
  }
}
