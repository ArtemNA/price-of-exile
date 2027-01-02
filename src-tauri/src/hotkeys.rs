//! Global hotkeys. Like APT, they are registered only while the game is the foreground
//! window, so RegisterHotKey never steals keys from other applications. A keyboard hook takes them
//! first, so the game does not see the key either (`watch_keys`). Which keys do what
//! comes from the settings (`set_hotkeys`), as APT `Shortcuts.updateActions` gets it from the config.

use std::collections::HashMap;
use std::str::FromStr;
use std::time::Instant;

use tauri::plugin::TauriPlugin;
use tauri::{AppHandle, Emitter, Manager, Wry};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

use crate::chat::{self, ChatCommand};
use crate::constants::{COPY_RELEASE_DELAY, MAIN_WINDOW, POPUP_WINDOW};
use crate::game::Game;
use crate::platform::{self, KeyAction, Point, Press, Rect, vk};
use crate::state::AppState;
use crate::poe2::{reader, runes};
use crate::{browser, clipboard, log_to_ui, popup, stash, tray};

/// What a hotkey does with the hovered item.
/// Declaration order is the priority when two actions share a hotkey.
#[derive(
    Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Debug, serde::Serialize, serde::Deserialize,
)]
#[serde(rename_all = "kebab-case")]
pub enum HotkeyAction {
    PriceCheck,
    ItemCheck,
    /// Open the item on the game wiki, PoEDB, Craft of Exile or FilterBlade, or type it into the stash
    /// search, without showing the popup (APT `wikiKey` and the like).
    Wiki,
    Poedb,
    CraftOfExile,
    Filterblade,
    StashSearch,
    /// The stash search panel with the presets; copies nothing.
    StashPanel,
    /// Put the craft helper away or bring it back as it was; copies nothing.
    CraftPanel,
    /// Show the built-in browser, or hide it and go back to the game; copies nothing.
    Browser,
    /// Open the settings window (APT and EE2 open their overlay with Shift+Space); copies nothing.
    Settings,
    /// Turn the Expedition rune overlay on or off; copies nothing.
    Runes,
    /// Read the prices of the Ritual window (both games) or of PoE 2's Expedition panel, or hide them.
    PriceReader,
    /// The price reader's watch mode on or off: it follows the panel (open, scroll, close).
    PriceReaderWatch,
}

impl HotkeyAction {
    /// Whether `game` has it. Both games share their hotkeys, so each gets the other's too.
    fn is_in(self, game: Game) -> bool {
        game == Game::Poe2 || !matches!(self, HotkeyAction::Runes | HotkeyAction::PriceReaderWatch)
    }

    /// The popup the action shows, if any.
    fn target(self) -> Option<CheckTarget> {
        match self {
            HotkeyAction::PriceCheck => Some(CheckTarget::PriceCheck),
            HotkeyAction::ItemCheck => Some(CheckTarget::ItemCheck),
            HotkeyAction::StashPanel => Some(CheckTarget::StashSearch),
            _ => None,
        }
    }
}

/// What a registered hotkey is bound to.
#[derive(Clone)]
pub enum Binding {
    Item(HotkeyAction),
    Chat(ChatCommand),
    /// A stash search preset: its text goes into the stash search right away.
    Stash(String),
}

/// A chat command as the settings page sends it.
#[derive(serde::Deserialize)]
pub struct ChatHotkey {
    hotkey: Option<String>,
    #[serde(flatten)]
    command: ChatCommand,
}

/// A stash search preset with a hotkey, as the settings page sends it.
#[derive(serde::Deserialize)]
pub struct StashHotkey {
    hotkey: String,
    text: String,
}

/// Which popup a hotkey opens: a check of the hovered item (APT `copy-item` targets) or the
/// stash search panel.
#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum CheckTarget {
    PriceCheck,
    ItemCheck,
    StashSearch,
}

/// Virtual key of the hotkey's main key, as RegisterHotKey gets it (global-hotkey `key_to_vk`): every
/// key the settings can record (`KEY_CODE` in `hotkey.ts`).
fn code_vk(code: Code) -> Option<u16> {
    let name = code.to_string();
    let suffix = |prefix: &str| name.strip_prefix(prefix).map(str::to_owned);
    if let Some(letter) = suffix("Key").filter(|s| s.len() == 1) {
        return Some(letter.as_bytes()[0] as u16);
    }
    if let Some(digit) = suffix("Digit").and_then(|s| s.parse::<u16>().ok()) {
        return Some(0x30 + digit);
    }
    if let Some(digit) = suffix("Numpad").and_then(|s| s.parse::<u16>().ok()) {
        return Some(0x60 + digit);
    }
    if let Some(n) = suffix("F").and_then(|s| s.parse::<u16>().ok()) {
        return (1..=24).contains(&n).then_some(0x6F + n);
    }
    Some(match code {
        Code::Tab => 0x09,
        Code::Pause => 0x13,
        Code::Space => 0x20,
        Code::PageUp => 0x21,
        Code::PageDown => 0x22,
        Code::End => 0x23,
        Code::Home => 0x24,
        Code::ArrowLeft => 0x25,
        Code::ArrowUp => 0x26,
        Code::ArrowRight => 0x27,
        Code::ArrowDown => 0x28,
        Code::Insert => 0x2D,
        Code::Delete => 0x2E,
        Code::NumpadMultiply => 0x6A,
        Code::NumpadAdd => 0x6B,
        Code::NumpadSubtract => 0x6D,
        Code::NumpadDecimal => 0x6E,
        Code::NumpadDivide => 0x6F,
        Code::Semicolon => 0xBA,
        Code::Equal => 0xBB,
        Code::Comma => 0xBC,
        Code::Minus => 0xBD,
        Code::Period => 0xBE,
        Code::Slash => 0xBF,
        Code::Backquote => 0xC0,
        Code::BracketLeft => 0xDB,
        Code::Backslash => 0xDC,
        Code::BracketRight => 0xDD,
        Code::Quote => 0xDE,
        _ => return None,
    })
}

/// A modifier, its virtual key without a side and the keys that are it.
const MODIFIERS: [(Modifiers, u16, [u16; 2]); 4] = [
    (Modifiers::CONTROL, vk::CONTROL, [vk::LCONTROL, vk::RCONTROL]),
    (Modifiers::ALT, vk::MENU, [vk::LMENU, vk::RMENU]),
    (Modifiers::SHIFT, vk::SHIFT, [vk::LSHIFT, vk::RSHIFT]),
    (Modifiers::SUPER, vk::LWIN, [vk::LWIN, vk::RWIN]),
];

/// Releases `keys` before we press our own, otherwise the game sees e.g. Ctrl+D+C (APT
/// `Shortcuts.register`); lend the modifiers among them (`platform::Typing`). Those are never a lone
/// tap (`vk::MASK`).
pub fn release_keys(keys: &[u16]) -> Vec<KeyAction> {
    let mask = keys.iter().any(|&key| vk::MODIFIER_SIDES.contains(&key));
    mask.then_some(platform::MASK_TAP)
        .into_iter()
        .flatten()
        .chain(keys.iter().map(|&key| KeyAction::Up(key)))
        .collect()
}

/// What copying an item sends: `press`, then after `COPY_RELEASE_DELAY` `release`; `lent` are the
/// modifiers `press` releases that the user holds.
#[derive(Debug, PartialEq)]
struct CopySequence {
    press: Vec<KeyAction>,
    release: Vec<KeyAction>,
    lent: Vec<u16>,
}

/// Release the hotkey (its `main` key and the modifiers `held`), then press `copy_keys` and C: Ctrl+C,
/// or Ctrl+Alt+C in Path of Exile 2 (APT and EE2 `pressKeysToCopyItemText`).
/// A copy key the user holds stays down (APT `keepModKeys`): released by us, it would count as up while
/// the finger is still on it, and the next D would reach the game without its Ctrl.
/// The other copy keys go down and up around C, so a pressed Alt is never a lone Alt tap that
/// would open the window menu, and is never left held.
fn copy_sequence(main: Option<u16>, copy_keys: &[u16], held: &[u16]) -> CopySequence {
    // The copy key a side is, if it is one.
    let copy_key = |side: u16| {
        MODIFIERS
            .into_iter()
            .find(|(.., sides)| sides.contains(&side))
            .map(|(_, key, _)| key)
            .filter(|key| copy_keys.contains(key))
    };
    // Releasing an AltGr may release the left Ctrl Windows pressed with it, so that one is not kept.
    let lends_altgr = held.contains(&vk::RMENU) && copy_key(vk::RMENU).is_none();
    let (kept, lent): (Vec<u16>, Vec<u16>) = held
        .iter()
        .partition(|&&side| copy_key(side).is_some() && !(lends_altgr && side == vk::LCONTROL));
    let kept: Vec<u16> = kept.into_iter().filter_map(copy_key).collect();
    let pressed: Vec<u16> = copy_keys.iter().copied().filter(|key| !kept.contains(key)).collect();
    let released: Vec<u16> = main.into_iter().chain(lent.iter().copied()).collect();
    let press = release_keys(&released)
        .into_iter()
        .chain(pressed.iter().map(|&key| KeyAction::Down(key)))
        .chain([KeyAction::Down(vk::C), KeyAction::Up(vk::C)])
        .collect();
    let release = pressed.iter().rev().map(|&key| KeyAction::Up(key)).collect();
    CopySequence { press, release, lent }
}

/// Presses the copy keys, releasing them after `COPY_RELEASE_DELAY` (EE2: "Game was dropping the
/// release inputs").
fn press_copy_keys(app: &AppHandle, shortcut: &Shortcut, mut typing: platform::Typing) {
    let state = app.state::<AppState>();
    let game = state.game();
    let CopySequence { mut press, release, lent } =
        copy_sequence(code_vk(shortcut.key), &state.copy_keys(game), &typing.held());
    typing.lend(&lent);
    if game == Game::Poe1 {
        press.extend(release);
        platform::send_keys(&press);
        return;
    }
    platform::send_keys(&press);
    std::thread::sleep(COPY_RELEASE_DELAY);
    platform::send_keys(&release);
}

/// The copy keys as a hotkey, when they are modifiers only: such a hotkey would catch the copy
/// itself, so it is reserved (EE2 `Shortcuts.updateActions`).
pub fn copy_shortcut(copy_keys: &[u16]) -> Option<Shortcut> {
    let mut mods = Modifiers::empty();
    for &key in copy_keys {
        mods |= match key {
            vk::CONTROL => Modifiers::CONTROL,
            vk::MENU => Modifiers::ALT,
            vk::SHIFT => Modifiers::SHIFT,
            _ => return None,
        };
    }
    Some(Shortcut::new(Some(mods), Code::KeyC))
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ItemTextPayload {
    target: CheckTarget,
    text: String,
    cursor: Point,
    game_rect: Rect,
    elapsed_ms: u128,
}

/// A hotkey that acts on the item without the popup; the popup page does the work.
#[derive(Clone, serde::Serialize)]
struct ItemActionPayload {
    action: HotkeyAction,
    text: String,
}

pub fn plugin() -> TauriPlugin<Wry> {
    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                on_hotkey(app, shortcut);
            }
        })
        .build()
}

/// A hotkey from the settings was pressed (or a test instance says so, `test_trigger`).
pub fn on_hotkey(app: &AppHandle, shortcut: &Shortcut) {
    let found = app
        .state::<AppState>()
        .hotkeys()
        .into_iter()
        .find(|(s, _)| s == shortcut);
    let Some((shortcut, binding)) = found else {
        return;
    };
    warn_if_exclusive_fullscreen(app);
    // While the built-in browser is in front only its own hotkey acts: the others
    // would copy from or type into the page.
    let state = app.state::<AppState>();
    let game_in_front = state
        .game_hwnd()
        .is_some_and(|game| platform::current_foreground().hwnd == game);
    // The craft helper is put away also while the user types into its search.
    let in_popup = state.popup_focused() && matches!(binding, Binding::Item(HotkeyAction::CraftPanel));
    if !game_in_front && !in_popup && !matches!(binding, Binding::Item(HotkeyAction::Browser)) {
        // Said, so a press that did nothing can be told apart from one never received.
        log_to_ui(
            app,
            format!(
                "Hotkey {shortcut} ignored: the game is not in front ({:?} is)",
                platform::current_foreground().title
            ),
        );
        return;
    }
    let app = app.clone();
    // Clipboard polling and typing sleep, keep them off the event loop.
    std::thread::spawn(move || match binding {
        Binding::Item(HotkeyAction::StashPanel) => open_stash_panel(&app),
        Binding::Item(HotkeyAction::CraftPanel) => toggle_craft(&app),
        Binding::Item(HotkeyAction::Settings) => tray::show_game_settings(&app),
        Binding::Item(HotkeyAction::Runes) => runes::toggle(&app),
        Binding::Item(HotkeyAction::PriceReader) => reader::toggle(&app),
        Binding::Item(HotkeyAction::PriceReaderWatch) => reader::toggle_watch(&app),
        Binding::Item(HotkeyAction::Browser) => {
            let game = app.state::<AppState>().game_hwnd();
            if let Err(e) = browser::toggle(&app, game) {
                log_to_ui(&app, format!("Built-in browser: {e}"));
            }
        }
        Binding::Item(action) => check_item(&app, &shortcut, action),
        Binding::Chat(command) => chat_command(&app, &shortcut, &command),
        Binding::Stash(text) => preset_search(&app, &shortcut, &text),
    });
}

/// The modifiers held now.
fn held_modifiers(down: impl Fn(u16) -> bool) -> Modifiers {
    MODIFIERS
        .into_iter()
        .filter(|(.., sides)| sides.iter().any(|&side| down(side)))
        .fold(Modifiers::empty(), |mods, (modifier, ..)| mods | modifier)
}

/// The hotkey among `hotkeys` that pressing `key` with `mods` held is: exactly these, as for RegisterHotKey.
fn pressed_hotkey(hotkeys: &[(Shortcut, Binding)], key: u16, mods: Modifiers) -> Option<&(Shortcut, Binding)> {
    hotkeys.iter().find(|(s, _)| code_vk(s.key) == Some(key) && s.mods == mods)
}

/// Actions that bring a window to the front, ours or the user's browser. Windows allows that for a
/// hotkey it delivered, so they are left to RegisterHotKey.
fn opens_a_window(binding: &Binding) -> bool {
    use HotkeyAction::{Browser, CraftOfExile, Filterblade, Poedb, Settings, Wiki};
    matches!(binding, Binding::Item(Settings | Browser | Wiki | Poedb | CraftOfExile | Filterblade))
}

/// Takes the hotkeys before the game can see them (`platform::watch_hotkeys`). RegisterHotKey stays
/// for what the hook leaves: injected keys, the browser in front, `opens_a_window`, a hook Windows
/// skipped or that the game's rights keep out. A press taken here never gets there, so it acts once.
pub fn watch_keys(app: &AppHandle) {
    let app = app.clone();
    platform::watch_hotkeys(move |key| {
        let state = app.state::<AppState>();
        let Some(game) = state.game_hwnd() else {
            return Press::Ignore;
        };
        // One another app holds stays that app's.
        let hotkeys: Vec<(Shortcut, Binding)> = state
            .hotkeys()
            .into_iter()
            .filter(|(s, _)| code_vk(s.key) == Some(key) && !state.hotkey_failed(s))
            .collect();
        if hotkeys.is_empty() {
            return Press::Ignore;
        }
        let Some((shortcut, binding)) = pressed_hotkey(&hotkeys, key, held_modifiers(platform::modifier_held)) else {
            return Press::Ignore;
        };
        if !platform::is_foreground(game) {
            return Press::Ignore;
        }
        // With a modifier lent for typing (`platform::Typing`) Windows would not see the hotkey.
        if opens_a_window(binding) && held_modifiers(platform::key_down) == shortcut.mods {
            return Press::TakeRepeats;
        }
        // Inside the keyboard hook: hand the work over and return.
        let (app, shortcut) = (app.clone(), *shortcut);
        std::thread::spawn(move || {
            // The game is not to see the modifiers go down and up alone.
            if !shortcut.mods.is_empty() {
                platform::send_keys(&platform::MASK_TAP);
            }
            on_hotkey(&app, &shortcut);
        });
        Press::Take
    });
}

/// A test instance registers only F13–F24 (with any modifiers): RegisterHotKey is shared by
/// every desktop of the session, so its Ctrl+D would take the key from the user's game.
pub fn is_test_safe(shortcut: &Shortcut) -> bool {
    matches!(
        shortcut.key,
        Code::F13
            | Code::F14
            | Code::F15
            | Code::F16
            | Code::F17
            | Code::F18
            | Code::F19
            | Code::F20
            | Code::F21
            | Code::F22
            | Code::F23
            | Code::F24
    )
}

/// RegisterHotKey binds to a window owned by the main thread, so (un)register there.
/// A failure (another app holds the keys, e.g. EE2 with the same price check key) is logged
/// once; the next sync retries it.
fn set_registered(app: &AppHandle, shortcuts: Vec<Shortcut>, enabled: bool) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        let gs = handle.global_shortcut();
        let state = handle.state::<AppState>();
        for shortcut in shortcuts {
            if enabled {
                if gs.is_registered(shortcut)
                    || (platform::is_test_instance() && !is_test_safe(&shortcut))
                {
                    continue;
                }
                match gs.register(shortcut) {
                    Ok(()) => {
                        if state.set_hotkey_failed(shortcut, false) {
                            log_to_ui(&handle, format!("Hotkey {shortcut} registered now"));
                        }
                    }
                    Err(e) => {
                        if state.set_hotkey_failed(shortcut, true) {
                            log_to_ui(
                                &handle,
                                format!("Failed to register hotkey {shortcut}: {e} (retrying while the game is in front)"),
                            );
                        }
                    }
                }
            } else if gs.is_registered(shortcut) {
                let _ = gs.unregister(shortcut);
            }
        }
    });
}

/// The shortcuts to hold and the ones to let go: those of the game in front, if any, and the rest.
/// `other`: the game that is not the current one.
fn wanted_shortcuts(active: bool, current: &[Shortcut], other: &[Shortcut]) -> (Vec<Shortcut>, Vec<Shortcut>) {
    if active {
        let drop = other.iter().filter(|s| !current.contains(s)).copied().collect();
        (current.to_vec(), drop)
    } else {
        (Vec::new(), current.iter().chain(other).copied().collect())
    }
}

/// Registers the hotkeys of the game in front and no others; none while no game is. Level-based,
/// not on a change only: a registration that failed or was lost is put right by the next call.
pub fn sync_game_hotkeys(app: &AppHandle) {
    let state = app.state::<AppState>();
    let shortcuts = |game: Game| -> Vec<Shortcut> { state.hotkeys_of(game).into_iter().map(|(s, _)| s).collect() };
    let current = state.game();
    let other: Vec<_> = Game::ALL.into_iter().filter(|game| *game != current).flat_map(shortcuts).collect();
    let (hold, drop) = wanted_shortcuts(state.game_hwnd().is_some(), &shortcuts(current), &other);
    set_registered(app, drop, false);
    set_registered(app, hold, true);
}

/// Shortcuts of `old` that `new` no longer has: only these are unregistered when the settings
/// change, so saving any setting during play does not drop and re-add the game's hotkeys.
fn removed_shortcuts(old: &[(Shortcut, Binding)], new: &[(Shortcut, Binding)]) -> Vec<Shortcut> {
    old.iter()
        .map(|(s, _)| *s)
        .filter(|s| !new.iter().any(|(n, _)| n == s))
        .collect()
}

/// Parses the hotkeys from the settings. Returns the usable ones and a message for each
/// that does not parse or is `reserved`. A hotkey set twice works for the first use only (item
/// actions in declaration order, then chat commands, then stash presets); the settings page marks
/// such pairs itself.
pub fn parse_hotkeys(
    config: &HashMap<HotkeyAction, Option<String>>,
    commands: &[ChatHotkey],
    stash_presets: &[StashHotkey],
    reserved: Option<Shortcut>,
) -> (Vec<(Shortcut, Binding)>, Vec<String>) {
    let mut list: Vec<(Shortcut, Binding)> = Vec::new();
    let mut errors = Vec::new();
    let mut entries: Vec<_> = config
        .iter()
        .filter_map(|(action, text)| Some((*action, text.as_deref()?)))
        .collect();
    entries.sort_by_key(|(action, _)| *action);
    let bindings = entries
        .into_iter()
        .map(|(action, text)| (text, Binding::Item(action)))
        .chain(commands.iter().filter_map(|command| {
            Some((
                command.hotkey.as_deref()?,
                Binding::Chat(command.command.clone()),
            ))
        }))
        .chain(
            stash_presets
                .iter()
                .map(|preset| (preset.hotkey.as_str(), Binding::Stash(preset.text.clone()))),
        );
    for (text, binding) in bindings {
        match Shortcut::from_str(text) {
            Err(e) => errors.push(format!("{text}: {e}")),
            Ok(shortcut) if Some(shortcut) == reserved => {
                errors.push(format!("{text}: the game copies the item with it"));
            }
            Ok(shortcut) if list.iter().any(|(s, _)| *s == shortcut) => {}
            Ok(shortcut) => list.push((shortcut, binding)),
        }
    }
    (list, errors)
}

/// New hotkeys of `game` from its settings: unregister the ones that are gone, register the rest if it is in front.
pub fn set_hotkeys(
    app: &AppHandle,
    game: Game,
    config: &HashMap<HotkeyAction, Option<String>>,
    commands: &[ChatHotkey],
    stash_presets: &[StashHotkey],
) -> Vec<String> {
    let state = app.state::<AppState>();
    let reserved = copy_shortcut(&state.copy_keys(game));
    let config: HashMap<_, _> = config
        .iter()
        .filter(|(action, _)| action.is_in(game))
        .map(|(action, hotkey)| (*action, hotkey.clone()))
        .collect();
    let (list, errors) = parse_hotkeys(&config, commands, stash_presets, reserved);
    if platform::is_test_instance() {
        let skipped: Vec<String> = list
            .iter()
            .filter(|(s, _)| !is_test_safe(s))
            .map(|(s, _)| s.to_string())
            .collect();
        if !skipped.is_empty() {
            log_to_ui(
                app,
                format!(
                    "[test] not registered, only F13–F24 are: {}",
                    skipped.join(", ")
                ),
            );
        }
    }
    let old = state.replace_hotkeys(game, list.clone());
    let removed = removed_shortcuts(&old, &list);
    for shortcut in &removed {
        state.set_hotkey_failed(*shortcut, false);
    }
    set_registered(app, removed, false);
    sync_game_hotkeys(app);
    errors
}

/// Exclusive fullscreen hides the overlay behind the game (APT warns the same way): say so in the
/// log and on the settings window.
fn warn_if_exclusive_fullscreen(app: &AppHandle) {
    let fullscreen = platform::exclusive_fullscreen();
    let _ = app.emit_to(MAIN_WINDOW, "exclusive-fullscreen", fullscreen);
    if fullscreen {
        log_to_ui(
            app,
            "The game runs in exclusive fullscreen: the overlay cannot show over it. Switch the game to Windowed Fullscreen.".into(),
        );
    }
}

fn chat_command(app: &AppHandle, shortcut: &Shortcut, command: &ChatCommand) {
    let Some(game) = app.state::<AppState>().game_hwnd() else {
        return;
    };
    if let Err(e) = chat::type_in_chat(game, command, code_vk(shortcut.key)) {
        log_to_ui(app, format!("Chat command failed: {e}"));
    }
}

fn preset_search(app: &AppHandle, shortcut: &Shortcut, text: &str) {
    let Some(game) = app.state::<AppState>().game_hwnd() else {
        return;
    };
    if let Err(e) = stash::search(game, text, code_vk(shortcut.key)) {
        log_to_ui(app, format!("Stash search failed: {e}"));
    }
}

/// The stash search panel: the popup with the presets, nothing is copied.
pub fn open_stash_panel(app: &AppHandle) {
    let Some(game) = app.state::<AppState>().game_hwnd() else {
        return;
    };
    if !page_ready_for(app, game) {
        return;
    }
    let Some(game_rect) = platform::client_rect(game) else {
        return;
    };
    let cursor = platform::cursor_pos();
    let payload = ItemTextPayload {
        target: CheckTarget::StashSearch,
        text: String::new(),
        cursor,
        game_rect,
        elapsed_ms: 0,
    };
    popup::show_check(app, game_rect, cursor, CheckTarget::StashSearch, payload);
}

/// The page knows whether the helper shows and what was in it.
fn toggle_craft(app: &AppHandle) {
    if app.state::<AppState>().game_hwnd().is_some_and(|game| page_ready_for(app, game)) {
        let _ = app.emit_to(POPUP_WINDOW, "craft-toggle", ());
    }
}

fn check_item(app: &AppHandle, shortcut: &Shortcut, action: HotkeyAction) {
    let state = app.state::<AppState>();
    let Some(game) = state.game_hwnd() else {
        return;
    };
    if !state.try_begin_check() {
        return;
    }

    let cursor = platform::cursor_pos();
    let started = Instant::now();
    // A test instance takes the text the test gave (`test_trigger`): the copy keys would go to
    // the user's game and the clipboard is the user's.
    let result = if platform::is_test_instance() {
        state
            .take_test_item_text()
            .ok_or_else(|| "[test] no item text given".to_string())
    } else {
        // First: it may wait for another hotkey's typing, which puts the clipboard back at its end, and
        // the user may leave the game meanwhile.
        let typing = platform::Typing::start();
        if platform::current_foreground().hwnd == game {
            clipboard::read_item_text(state.game().item_first_lines(), || press_copy_keys(app, shortcut, typing))
        } else {
            Err("The game is no longer in front".into())
        }
    };
    let elapsed_ms = started.elapsed().as_millis();
    state.end_check();

    let text = match result {
        Ok(text) => text,
        Err(e) => {
            log_to_ui(app, format!("{e} (after {elapsed_ms} ms)"));
            return;
        }
    };
    log_to_ui(app, format!("Item text read in {elapsed_ms} ms"));
    act_on_text(app, game, action, text, cursor, elapsed_ms);
}

/// Waits for the popup's page; false when it does not come or the user left `game` meanwhile.
fn page_ready_for(app: &AppHandle, game: platform::RawHwnd) -> bool {
    let state = app.state::<AppState>();
    if !state.wait_page_ready() {
        log_to_ui(app, "The price check page did not load in time".into());
        return false;
    }
    state.game_hwnd() == Some(game)
}

/// The copied text goes to the popup page: a check shows the popup, a link or search action does not.
pub fn act_on_text(
    app: &AppHandle,
    game: platform::RawHwnd,
    action: HotkeyAction,
    text: String,
    cursor: Point,
    elapsed_ms: u128,
) {
    if !page_ready_for(app, game) {
        return;
    }
    let Some(target) = action.target() else {
        let _ = app.emit_to(
            POPUP_WINDOW,
            "item-action",
            ItemActionPayload { action, text },
        );
        return;
    };
    let Some(game_rect) = platform::client_rect(game) else {
        log_to_ui(app, "Game window is gone".into());
        return;
    };
    let payload = ItemTextPayload {
        target,
        text,
        cursor,
        game_rect,
        elapsed_ms,
    };
    popup::show_check(app, game_rect, cursor, target, payload);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config(entries: &[(HotkeyAction, Option<&str>)]) -> HashMap<HotkeyAction, Option<String>> {
        entries
            .iter()
            .map(|(action, text)| (*action, text.map(str::to_owned)))
            .collect()
    }

    fn chat(hotkey: Option<&str>, text: &str) -> ChatHotkey {
        ChatHotkey {
            hotkey: hotkey.map(str::to_owned),
            command: ChatCommand {
                text: text.to_owned(),
                send: true,
            },
        }
    }

    #[test]
    fn parses_the_settings_format() {
        let (list, errors) = parse_hotkeys(
            &config(&[
                (HotkeyAction::PriceCheck, Some("Ctrl+KeyD")),
                (HotkeyAction::Wiki, Some("Alt+Shift+Digit1")),
                (HotkeyAction::Poedb, None),
            ]),
            &[chat(Some("F5"), "/hideout"), chat(None, "@last ty")],
            &[StashHotkey {
                hotkey: "Alt+Digit1".into(),
                text: "\"Map Tier\"".into(),
            }],
            None,
        );
        assert!(errors.is_empty(), "{errors:?}");
        assert_eq!(list.len(), 4);
        assert!(matches!(&list[3].1, Binding::Stash(text) if text == "\"Map Tier\""));
        let wiki = list
            .iter()
            .find(|(_, b)| matches!(b, Binding::Item(HotkeyAction::Wiki)))
            .unwrap()
            .0;
        assert_eq!(
            wiki,
            Shortcut::new(Some(Modifiers::ALT | Modifiers::SHIFT), Code::Digit1)
        );
        assert!(matches!(&list[2],
            (s, Binding::Chat(c)) if *s == Shortcut::new(None, Code::F5) && c.text == "/hideout"));
    }

    #[test]
    fn knows_the_item_actions_by_the_settings_names_in_both_games() {
        for name in ["wiki", "poedb", "craft-of-exile", "filterblade", "stash-search"] {
            let action: HotkeyAction = serde_json::from_value(name.into()).unwrap();
            assert!(action.is_in(Game::Poe1) && action.is_in(Game::Poe2));
            assert!(action.target().is_none(), "{name} opens no popup");
        }
    }

    #[test]
    fn knows_the_craft_helper_hotkey_in_both_games() {
        let action: HotkeyAction = serde_json::from_value("craft-panel".into()).unwrap();
        assert!(Game::ALL.into_iter().all(|game| action.is_in(game)));
        // The page shows the popup, and nothing is copied.
        assert!(action.target().is_none());
        assert!(!opens_a_window(&Binding::Item(action)));
    }

    #[test]
    fn a_test_instance_registers_only_f13_to_f24() {
        assert!(is_test_safe(
            &Shortcut::from_str("Ctrl+Alt+Shift+F20").unwrap()
        ));
        assert!(is_test_safe(&Shortcut::from_str("F13").unwrap()));
        assert!(!is_test_safe(&Shortcut::from_str("Ctrl+KeyD").unwrap()));
        assert!(!is_test_safe(&Shortcut::from_str("F12").unwrap()));
        assert!(!is_test_safe(&Shortcut::from_str("Shift+Space").unwrap()));
    }

    #[test]
    fn keeps_unchanged_hotkeys_registered_when_settings_change() {
        let old = config(&[
            (HotkeyAction::PriceCheck, Some("Ctrl+KeyD")),
            (HotkeyAction::ItemCheck, Some("Alt+KeyD")),
        ]);
        let new = config(&[
            (HotkeyAction::PriceCheck, Some("Ctrl+KeyD")),
            (HotkeyAction::ItemCheck, Some("Alt+KeyE")),
        ]);
        let (old, _) = parse_hotkeys(&old, &[], &[], None);
        let (new, _) = parse_hotkeys(&new, &[], &[], None);
        let removed = removed_shortcuts(&old, &new);
        assert_eq!(removed, vec![Shortcut::from_str("Alt+KeyD").unwrap()]);
    }

    #[test]
    fn parses_the_settings_hotkey() {
        let (list, errors) = parse_hotkeys(
            &config(&[(HotkeyAction::Settings, Some("Shift+Space"))]),
            &[],
            &[],
            None,
        );
        assert!(errors.is_empty());
        assert_eq!(
            list[0].0,
            Shortcut::new(Some(Modifiers::SHIFT), Code::Space)
        );
        assert!(matches!(list[0].1, Binding::Item(HotkeyAction::Settings)));
    }

    #[test]
    fn skips_bad_and_repeated_hotkeys() {
        let (list, errors) = parse_hotkeys(
            &config(&[
                (HotkeyAction::PriceCheck, Some("Ctrl+KeyD")),
                (HotkeyAction::ItemCheck, Some("Ctrl+KeyD")),
                (HotkeyAction::Wiki, Some("Ctrl+Nonsense")),
            ]),
            &[chat(Some("Ctrl+KeyD"), "/hideout")],
            &[],
            None,
        );
        assert_eq!(list.len(), 1);
        assert!(matches!(list[0].1, Binding::Item(HotkeyAction::PriceCheck)));
        assert_eq!(errors.len(), 1, "{errors:?}");
    }

    /// Every key the settings record (`KEY_CODE` in `shared/settings/hotkey.ts`) can be taken from the game.
    #[test]
    fn every_recordable_key_has_its_virtual_key() {
        let named = [
            ("Digit7", 0x37),
            ("F5", 0x74),
            ("F24", 0x87),
            ("Numpad3", 0x63),
            ("NumpadAdd", 0x6B),
            ("NumpadSubtract", 0x6D),
            ("NumpadMultiply", 0x6A),
            ("NumpadDivide", 0x6F),
            ("NumpadDecimal", 0x6E),
            ("Backquote", 0xC0),
            ("Minus", 0xBD),
            ("Equal", 0xBB),
            ("BracketLeft", 0xDB),
            ("BracketRight", 0xDD),
            ("Backslash", 0xDC),
            ("Semicolon", 0xBA),
            ("Quote", 0xDE),
            ("Comma", 0xBC),
            ("Period", 0xBE),
            ("Slash", 0xBF),
            ("Space", 0x20),
            ("Tab", 0x09),
            ("Insert", 0x2D),
            ("Delete", 0x2E),
            ("Home", 0x24),
            ("End", 0x23),
            ("PageUp", 0x21),
            ("PageDown", 0x22),
            ("ArrowUp", 0x26),
            ("ArrowDown", 0x28),
            ("ArrowLeft", 0x25),
            ("ArrowRight", 0x27),
            ("Pause", 0x13),
        ];
        for (name, key) in named {
            assert_eq!(code_vk(Shortcut::from_str(name).unwrap().key), Some(key), "{name}");
        }
    }

    #[test]
    fn copy_sequence_keeps_the_ctrl_the_user_holds() {
        use KeyAction::{Down, Up};
        // Either Ctrl will do.
        for side in [vk::LCONTROL, vk::RCONTROL] {
            let copy = copy_sequence(Some(0x44), &[vk::CONTROL], &[side]);
            assert_eq!(copy.press, vec![Up(0x44), Down(vk::C), Up(vk::C)]);
            assert_eq!((copy.release, copy.lent), (vec![], vec![]));
        }
        // Path of Exile 2: only Alt is ours.
        let copy = copy_sequence(Some(0x44), &[vk::CONTROL, vk::MENU], &[vk::LCONTROL]);
        assert_eq!(copy.press, vec![Up(0x44), Down(vk::MENU), Down(vk::C), Up(vk::C)]);
        assert_eq!((copy.release, copy.lent), (vec![Up(vk::MENU)], vec![]));
    }

    /// Without it C alone would reach the game.
    #[test]
    fn copy_sequence_presses_a_ctrl_already_let_go() {
        use KeyAction::{Down, Up};
        let copy = copy_sequence(Some(0x44), &[vk::CONTROL], &[]);
        assert_eq!(copy.press, vec![Up(0x44), Down(vk::CONTROL), Down(vk::C), Up(vk::C)]);
        assert_eq!((copy.release, copy.lent), (vec![Up(vk::CONTROL)], vec![]));
    }

    #[test]
    fn copy_sequence_lends_what_the_copy_does_not_need() {
        use KeyAction::{Down, Up};
        let copy = copy_sequence(Some(0x44), &[vk::CONTROL], &[vk::LMENU]);
        assert_eq!(
            copy.press,
            vec![
                Down(vk::MASK),
                Up(vk::MASK),
                Up(0x44),
                Up(vk::LMENU),
                Down(vk::CONTROL),
                Down(vk::C),
                Up(vk::C)
            ]
        );
        assert_eq!((copy.release, copy.lent), (vec![Up(vk::CONTROL)], vec![vk::LMENU]));
        // Path of Exile 2 copies with Alt: it stays down.
        let copy = copy_sequence(Some(0x44), &[vk::CONTROL, vk::MENU], &[vk::LMENU]);
        assert_eq!(copy.press, vec![Up(0x44), Down(vk::CONTROL), Down(vk::C), Up(vk::C)]);
        assert_eq!((copy.release, copy.lent), (vec![Up(vk::CONTROL)], vec![]));
    }

    #[test]
    fn copy_sequence_does_not_rely_on_the_ctrl_of_an_altgr_it_releases() {
        use KeyAction::{Down, Up};
        let altgr = [vk::LCONTROL, vk::RMENU];
        let copy = copy_sequence(None, &[vk::CONTROL], &altgr);
        assert_eq!(copy.press[copy.press.len() - 3..], [Down(vk::CONTROL), Down(vk::C), Up(vk::C)]);
        assert_eq!((copy.release, copy.lent), (vec![Up(vk::CONTROL)], altgr.to_vec()));
        // Kept as a whole when Alt is a copy key too.
        assert_eq!(copy_sequence(None, &[vk::CONTROL, vk::MENU], &altgr).lent, Vec::<u16>::new());
    }

    #[test]
    fn what_opens_a_window_is_left_to_windows() {
        assert!(opens_a_window(&Binding::Item(HotkeyAction::Settings)));
        assert!(opens_a_window(&Binding::Item(HotkeyAction::Wiki)));
        assert!(!opens_a_window(&Binding::Item(HotkeyAction::PriceCheck)));
        assert!(!opens_a_window(&Binding::Stash("map".into())));
    }

    #[test]
    fn a_hotkey_needs_exactly_its_modifiers() {
        let ctrl_d = Shortcut::new(Some(Modifiers::CONTROL), Code::KeyD);
        let f5 = Shortcut::new(None, Code::F5);
        let bind = |shortcut| (shortcut, Binding::Item(HotkeyAction::PriceCheck));
        let hotkeys = [bind(ctrl_d), bind(f5)];
        let pressed = |key, mods| pressed_hotkey(&hotkeys, key, mods).map(|(shortcut, _)| *shortcut);
        assert_eq!(pressed(0x44, Modifiers::CONTROL), Some(ctrl_d));
        assert_eq!(pressed(0x74, Modifiers::empty()), Some(f5));
        // Walking right, and another combination.
        assert_eq!(pressed(0x44, Modifiers::empty()), None);
        assert_eq!(pressed(0x44, Modifiers::CONTROL | Modifiers::SHIFT), None);
        let held = held_modifiers(|key| key == vk::RCONTROL || key == vk::RWIN);
        assert_eq!(held, Modifiers::CONTROL | Modifiers::SUPER);
    }

    #[test]
    fn the_copy_keys_are_reserved() {
        let ctrl_alt_c = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyC);
        assert_eq!(copy_shortcut(&[vk::CONTROL, vk::MENU]), Some(ctrl_alt_c));
        assert_eq!(
            copy_shortcut(&[vk::CONTROL]),
            Some(Shortcut::new(Some(Modifiers::CONTROL), Code::KeyC))
        );
        assert_eq!(copy_shortcut(&[vk::CONTROL, 0x5A]), None);
        // The Shift override of the settings reserves Ctrl+Shift+C instead.
        let shift = crate::game_config::read_copy_keys(Some(vk::SHIFT), None);
        assert_eq!(
            copy_shortcut(&shift.keys),
            Some(Shortcut::new(
                Some(Modifiers::CONTROL | Modifiers::SHIFT),
                Code::KeyC
            ))
        );

        let (list, errors) = parse_hotkeys(
            &config(&[
                (HotkeyAction::PriceCheck, Some("Ctrl+Alt+KeyC")),
                (HotkeyAction::ItemCheck, Some("Ctrl+KeyC")),
            ]),
            &[],
            &[],
            Some(ctrl_alt_c),
        );
        assert_eq!(list.len(), 1);
        assert!(matches!(list[0].1, Binding::Item(HotkeyAction::ItemCheck)));
        assert_eq!(errors.len(), 1, "{errors:?}");
    }

    #[test]
    fn the_rune_overlay_and_the_watch_mode_are_poe2_only() {
        assert!([HotkeyAction::Runes, HotkeyAction::PriceReaderWatch].into_iter().all(|a| !a.is_in(Game::Poe1) && a.is_in(Game::Poe2)));
        assert!(Game::ALL.into_iter().all(|game| HotkeyAction::PriceReader.is_in(game)));
        assert!(Game::ALL.into_iter().all(|game| HotkeyAction::PriceCheck.is_in(game)));
    }

    #[test]
    fn holds_only_the_hotkeys_of_the_game_in_front() {
        let keys = |list: &[&str]| -> Vec<Shortcut> { list.iter().map(|s| Shortcut::from_str(s).unwrap()).collect() };
        let (one, two) = (keys(&["Ctrl+KeyD", "F5"]), keys(&["Alt+KeyD", "F5"]));
        assert_eq!(wanted_shortcuts(true, &one, &two), (one.clone(), keys(&["Alt+KeyD"])));
        assert_eq!(wanted_shortcuts(true, &two, &one), (two.clone(), keys(&["Ctrl+KeyD"])));
        let (hold, drop) = wanted_shortcuts(false, &one, &two);
        assert!(hold.is_empty());
        assert_eq!(drop.len(), 4);
    }
}
