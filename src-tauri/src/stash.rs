//! Typing into the game's stash search. Port of APT `text-box.ts` `stashSearch`.

use crate::clipboard;
use crate::constants::STASH_SEARCH_FOCUS_DELAY;
use crate::hotkeys::release_keys;
use crate::platform::{self, KeyAction, RawHwnd, vk};

fn tap(key: u16, ctrl: bool) -> Vec<KeyAction> {
    let mut keys = vec![KeyAction::Down(key), KeyAction::Up(key)];
    if ctrl {
        keys.insert(0, KeyAction::Down(vk::CONTROL));
        keys.push(KeyAction::Up(vk::CONTROL));
    }
    keys
}

/// Ctrl+F (focus the search box), Ctrl+V (`text` from the clipboard), Enter.
/// `main`: the hotkey's main key, which may still be held. Held modifiers are lent (Alt+1 would make
/// Ctrl+F Ctrl+Alt+F).
pub fn search(game: RawHwnd, text: &str, main: Option<u16>) -> Result<(), String> {
    // The popup may just have handed the keyboard back: let the game take it first.
    std::thread::sleep(STASH_SEARCH_FOCUS_DELAY);
    // It may wait for another hotkey's typing, and the user may leave the game meanwhile.
    let mut typing = platform::Typing::start();
    if platform::current_foreground().hwnd != game {
        return Err("the game is not the foreground window".into());
    }
    let released: Vec<u16> = main.into_iter().chain(typing.held.iter().copied()).collect();
    clipboard::paste_text(text, || {
        typing.lend(&typing.held.clone());
        let released = release_keys(&released);
        let keys = [
            released,
            tap(vk::F, true),
            tap(vk::V, true),
            tap(vk::RETURN, false),
        ]
        .concat();
        platform::send_keys(&keys);
    })
}
