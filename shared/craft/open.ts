import { signal } from '@angular/core';

/** The item whose check the player turned into the craft helper. Not kept: the next item check opens small again. */
const opened = signal<object | null>(null);

export const craftOpenFor = (item: object): boolean => opened() === item;

export function setCraftOpen(item: object, open: boolean): void {
  opened.set(open ? item : null);
}
