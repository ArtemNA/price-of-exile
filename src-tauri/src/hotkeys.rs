//! Global hotkeys. Like APT, they are registered only while the game is the foreground
//! window, so RegisterHotKey never steals keys from other applications. Which keys do what
//! comes from the settings (`set_hotkeys`), as APT `Shortcuts.updateActions` gets it from the config.

use std::collections::HashMap;
use std::str::FromStr;
use std::time::Instant;

use tauri::plugin::TauriPlugin;
use tauri::{AppHandle, Emitter, Manager, Wry};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

use crate::chat::{self, ChatCommand};
use crate::constants::{MAIN_WINDOW, POPUP_WINDOW};
use crate::game::Game;
use crate::platform::{self, KeyAction, Rect, vk};
use crate::state::AppState;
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
    /// Open the item on poewiki.net, PoEDB or Craft of Exile, or type it into the stash
    /// search, without showing the popup (APT `wikiKey` and the like).
    Wiki,
    Poedb,
    CraftOfExile,
    StashSearch,
    /// The stash search panel with the presets; copies nothing.
    StashPanel,
    /// Show the built-in browser, or hide it and go back to the game; copies nothing.
    Browser,
    /// Open the settings window (APT opens its overlay with Shift+Space); copies nothing.
    Settings,
}

impl HotkeyAction {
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
#[derive(Clone, Copy, PartialEq, Eq, Hash, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum CheckTarget {
    PriceCheck,
    ItemCheck,
    StashSearch,
}

/// Virtual key of the hotkey's main key, when it is one we can name (letters, digits, F-keys, numpad).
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
    None
}

/// Keys of the hotkey that the user may still hold: released before we press our own,
/// otherwise the game sees e.g. Ctrl+D+C (APT `Shortcuts.register`).
fn held_keys(shortcut: &Shortcut) -> Vec<u16> {
    let modifiers = [
        (Modifiers::CONTROL, vk::CONTROL),
        (Modifiers::ALT, vk::MENU),
        (Modifiers::SHIFT, vk::SHIFT),
        (Modifiers::SUPER, vk::LWIN),
    ];
    code_vk(shortcut.key)
        .into_iter()
        .chain(
            modifiers
                .into_iter()
                .filter(|(modifier, _)| shortcut.mods.contains(*modifier))
                .map(|(_, key)| key),
        )
        .collect()
}

/// Release the hotkey, then press Ctrl+C (APT `pressKeysToCopyItemText`).
fn copy_sequence(shortcut: &Shortcut) -> Vec<KeyAction> {
    held_keys(shortcut)
        .into_iter()
        .map(KeyAction::Up)
        .chain([
            KeyAction::Down(vk::CONTROL),
            KeyAction::Down(vk::C),
            KeyAction::Up(vk::C),
            KeyAction::Up(vk::CONTROL),
        ])
        .collect()
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ItemTextPayload {
    target: CheckTarget,
    text: String,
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
            if event.state() != ShortcutState::Pressed {
                return;
            }
            let found = app
                .state::<AppState>()
                .hotkeys()
                .into_iter()
                .find(|(s, _)| s == shortcut);
            if let Some((shortcut, binding)) = found {
                warn_if_exclusive_fullscreen(app);
                // While the built-in browser is in front only its own hotkey acts: the others
                // would copy from or type into the page.
                let state = app.state::<AppState>();
                let game_in_front = state
                    .game_hwnd()
                    .is_some_and(|game| platform::current_foreground().hwnd == game);
                if !game_in_front && !matches!(binding, Binding::Item(HotkeyAction::Browser)) {
                    return;
                }
                let app = app.clone();
                // Clipboard polling and typing sleep, keep them off the event loop.
                std::thread::spawn(move || match binding {
                    Binding::Item(HotkeyAction::StashPanel) => open_stash_panel(&app),
                    Binding::Item(HotkeyAction::Settings) => tray::show_game_settings(&app),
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
        })
        .build()
}

/// RegisterHotKey binds to a window owned by the main thread, so (un)register there.
/// A failure (another app holds the keys, e.g. APT with the same price check key) is logged
/// once; the next sync retries it.
fn set_registered(app: &AppHandle, shortcuts: Vec<Shortcut>, enabled: bool) {
    // RegisterHotKey is shared by every desktop of the session: a test instance takes no key at all.
    if platform::is_test_instance() {
        return;
    }
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        let gs = handle.global_shortcut();
        let state = handle.state::<AppState>();
        for shortcut in shortcuts {
            if enabled {
                if gs.is_registered(shortcut) {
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
/// that does not parse. A hotkey set twice works for the first use only (item actions in
/// declaration order, then chat commands, then stash presets); the settings page marks such pairs itself.
pub fn parse_hotkeys(
    config: &HashMap<HotkeyAction, Option<String>>,
    commands: &[ChatHotkey],
    stash_presets: &[StashHotkey],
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
    let (list, errors) = parse_hotkeys(config, commands, stash_presets);
    let state = app.state::<AppState>();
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
    if let Err(e) = chat::type_in_chat(game, command, &held_keys(shortcut)) {
        log_to_ui(app, format!("Chat command failed: {e}"));
    }
}

fn preset_search(app: &AppHandle, shortcut: &Shortcut, text: &str) {
    let Some(game) = app.state::<AppState>().game_hwnd() else {
        return;
    };
    if let Err(e) = stash::search(game, text, &held_keys(shortcut)) {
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
    let payload = ItemTextPayload {
        target: CheckTarget::StashSearch,
        text: String::new(),
        game_rect,
        elapsed_ms: 0,
    };
    popup::show_check(app, game_rect, CheckTarget::StashSearch, payload);
}

fn check_item(app: &AppHandle, shortcut: &Shortcut, action: HotkeyAction) {
    let state = app.state::<AppState>();
    let Some(game) = state.game_hwnd() else {
        return;
    };
    if !state.try_begin_check() {
        return;
    }

    let started = Instant::now();
    let result = clipboard::read_item_text(|| platform::send_keys(&copy_sequence(shortcut)));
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
    act_on_text(app, game, action, text, elapsed_ms);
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
        game_rect,
        elapsed_ms,
    };
    popup::show_check(app, game_rect, target, payload);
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
    fn skips_bad_and_repeated_hotkeys() {
        let (list, errors) = parse_hotkeys(
            &config(&[
                (HotkeyAction::PriceCheck, Some("Ctrl+KeyD")),
                (HotkeyAction::ItemCheck, Some("Ctrl+KeyD")),
                (HotkeyAction::Wiki, Some("Ctrl+Nonsense")),
            ]),
            &[chat(Some("Ctrl+KeyD"), "/hideout")],
            &[],
        );
        assert_eq!(list.len(), 1);
        assert!(matches!(list[0].1, Binding::Item(HotkeyAction::PriceCheck)));
        assert_eq!(errors.len(), 1, "{errors:?}");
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
        let (old, _) = parse_hotkeys(&old, &[], &[]);
        let (new, _) = parse_hotkeys(&new, &[], &[]);
        let removed = removed_shortcuts(&old, &new);
        assert_eq!(removed, vec![Shortcut::from_str("Alt+KeyD").unwrap()]);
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

    #[test]
    fn parses_the_settings_hotkey() {
        let (list, errors) = parse_hotkeys(&config(&[(HotkeyAction::Settings, Some("Shift+Space"))]), &[], &[]);
        assert!(errors.is_empty());
        assert_eq!(list[0].0, Shortcut::new(Some(Modifiers::SHIFT), Code::Space));
        assert!(matches!(list[0].1, Binding::Item(HotkeyAction::Settings)));
    }

    #[test]
    fn releases_every_held_key() {
        let shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyD);
        assert_eq!(held_keys(&shortcut), vec![0x44, 0x11, 0x12]);
        assert_eq!(code_vk(Code::Digit7), Some(0x37));
        assert_eq!(code_vk(Code::F5), Some(0x74));
        assert_eq!(code_vk(Code::Numpad3), Some(0x63));
        assert_eq!(code_vk(Code::Space), None);
    }
}
