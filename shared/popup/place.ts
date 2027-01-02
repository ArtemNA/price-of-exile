import { settings, updateSettings } from '@game/core/settings';
import { type CheckTarget, host } from '@game/host';
import type { PopupKind, PopupOffset } from './offsets';

export type { PopupKind } from './offsets';

// Where the user left the popup: dragged by its title bar, each kind of window apart (they differ in size).
// The price check has its own: its column moves inside a window as large as the game (price-check/column.ts).

/** The window being dragged and its place so far: a fit in the middle of a drag keeps it there. */
let dragged: { kind: PopupKind; offset: PopupOffset } | null = null;

export function popupPlace(kind: PopupKind): PopupOffset {
  if (dragged?.kind === kind) return dragged.offset;
  const { stashOffset, checkOffsets } = settings();
  return (kind === 'stash' ? stashOffset : checkOffsets[kind]) ?? { x: 0, y: 0 };
}

function savePopupPlace(kind: PopupKind, offset: PopupOffset): void {
  const place = { x: Math.round(offset.x), y: Math.round(offset.y) };
  const old = popupPlace(kind);
  if (place.x === old.x && place.y === old.y) return;
  updateSettings(kind === 'stash' ? { stashOffset: place } : { checkOffsets: { ...settings().checkOffsets, [kind]: place } });
}

const targetOf = (kind: PopupKind): CheckTarget => (kind === 'stash' ? 'stash-search' : 'item-check');

/** A press on the bar's own buttons is theirs. */
const ownControl = (event: Event) => !!(event.target as Element).closest('button, a, input, select');

/** Puts a window that is not fitted to its content (a message) where the user left it. */
export async function placePopup(kind: PopupKind): Promise<void> {
  const { x, y } = popupPlace(kind);
  if (x || y) await host.movePopup(targetOf(kind), x, y).catch(() => null);
}

/** A press on the title bar: the window follows the pointer, and its place is saved on release. */
export function dragPopup(event: PointerEvent, kind: PopupKind): void {
  if (event.button !== 0 || ownControl(event)) return;
  event.preventDefault();
  const handle = event.currentTarget as HTMLElement;
  try {
    handle.setPointerCapture(event.pointerId); // the pointer may run ahead of the window
  } catch {
    // a pointer made up by a test cannot be captured
  }
  // screenX: the window moves under the pointer, so the page's own coordinates would follow it.
  const { screenX, screenY } = event;
  const target = targetOf(kind);
  const start = popupPlace(kind);
  let wanted: PopupOffset | null = null;
  let placed: PopupOffset | null = null;
  /** Where the window really stood: a place kept in a larger game is not reached in this one. */
  let from: PopupOffset | null = null;
  let moving: Promise<void> | null = null;
  // One move at a time, always to the newest place: the pointer reports faster than a window moves.
  const follow = async () => {
    from ??= await host.movePopup(target, start.x, start.y);
    while (from && wanted) {
      const at = { x: from.x + wanted.x, y: from.y + wanted.y };
      wanted = null;
      const reached = await host.movePopup(target, at.x, at.y);
      if (!reached) return; // the popup hid
      placed = reached;
      dragged = { kind, offset: reached };
    }
  };
  const end = new AbortController();
  document.addEventListener('pointermove', (e) => {
    wanted = { x: e.screenX - screenX, y: e.screenY - screenY };
    moving ??= follow()
      .catch(() => undefined)
      .finally(() => (moving = null));
  }, end);
  const stop = async () => {
    end.abort();
    await moving;
    dragged = null;
    if (placed) savePopupPlace(kind, placed);
  };
  document.addEventListener('pointerup', stop, end);
  document.addEventListener('pointercancel', stop, end);
  handle.addEventListener('lostpointercapture', stop, end); // the popup hid in the middle of the drag
}

/** A double click on the title bar puts the window back where the host opens it. */
export function resetPopupPlace(event: MouseEvent, kind: PopupKind): void {
  if (ownControl(event)) return;
  savePopupPlace(kind, { x: 0, y: 0 });
  void host.movePopup(targetOf(kind), 0, 0).catch(() => null);
}
