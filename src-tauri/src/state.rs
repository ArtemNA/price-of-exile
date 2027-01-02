use std::collections::HashMap;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU64, AtomicUsize, Ordering};
use tauri_plugin_global_shortcut::Shortcut;

use crate::constants::{DEFAULT_TRADE_HOST, ENV_KEEP_POPUP, PAGE_READY_STEP, PAGE_READY_WAIT};
use crate::game::Game;
use crate::poe2::game_config::CopyKeys;
use crate::hotkeys::{Binding, CheckTarget};
use crate::platform::RawHwnd;
use crate::popup::Placement;

/// What the settings of one game tell the host.
struct GameConfig {
    title: String,
    /// Set from the game's dev variable: the settings do not change the title then.
    title_fixed: bool,
    /// Hotkeys from the settings and what they do.
    hotkeys: Vec<(Shortcut, Binding)>,
    /// Trade site of the game language, where the built-in browser opens.
    trade_host: String,
}

impl GameConfig {
    fn new(game: Game) -> Self {
        let env_title = std::env::var(game.title_variable()).ok();
        Self {
            title_fixed: env_title.is_some(),
            title: env_title.unwrap_or_else(|| game.default_title().into()),
            hotkeys: Vec::new(),
            trade_host: DEFAULT_TRADE_HOST.into(),
        }
    }
}

pub struct AppState {
    /// By `Game::index`.
    games: Mutex<[GameConfig; 2]>,
    /// The game in front now or last: the popup is on its page, its hotkeys are the ones that work.
    game: AtomicUsize,
    /// The popup's page listens for checks; false while it loads.
    page_ready: AtomicBool,
    /// When that page began to load: the log says how long it took.
    page_asked: Mutex<std::time::Instant>,
    /// The game whose settings the settings window shows.
    pub settings_game: AtomicUsize,
    /// The first page of the settings window took the work of the app's start (`claim_start`).
    pub start_claimed: AtomicBool,
    /// Hotkeys whose registration failed (another app holds them); logged once, retried by the watchdog.
    failed_hotkeys: Mutex<Vec<Shortcut>>,
    /// Foreground game window, 0 when the game is not active.
    game_hwnd: AtomicIsize,
    popup_hwnd: AtomicIsize,
    popup_visible: AtomicBool,
    /// How many times the popup was shown: a delayed hide is dropped when it was shown again meanwhile.
    popup_shows: AtomicU64,
    /// The popup temporarily has keyboard focus (the user is typing into it).
    popup_focused: AtomicBool,
    /// The player pinned what the popup shows (`popup::pin`).
    popup_pinned: AtomicBool,
    /// Guards against a second price check while the clipboard is still being polled.
    busy: AtomicBool,
    /// Test instance: the item text the next check takes instead of copying it.
    test_item_text: Mutex<Option<String>>,
    /// Popup centred on the game rather than opposite to the cursor (settings).
    popup_centred: AtomicBool,
    /// PoE 2: keys held down while C copies the item and where they came from (`game_config::copy_keys`).
    copy_keys: Mutex<CopyKeys>,
    /// Advanced descriptions key the settings set instead of the game config's.
    copy_key_override: Mutex<Option<u16>>,
    placement: Mutex<Option<Placement>>,
    /// The size each kind of check last fitted itself to: the next one shows at it at once.
    fitted: Mutex<HashMap<CheckTarget, (f64, f64)>>,
    /// See `ENV_KEEP_POPUP`.
    pub keep_popup_on_blur: bool,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            games: Mutex::new(Game::ALL.map(GameConfig::new)),
            game: AtomicUsize::new(0),
            page_ready: AtomicBool::new(false),
            page_asked: Mutex::new(std::time::Instant::now()),
            settings_game: AtomicUsize::new(0),
            start_claimed: AtomicBool::new(false),
            failed_hotkeys: Mutex::new(Vec::new()),
            game_hwnd: AtomicIsize::new(0),
            popup_hwnd: AtomicIsize::new(0),
            popup_visible: AtomicBool::new(false),
            popup_shows: AtomicU64::new(0),
            popup_focused: AtomicBool::new(false),
            popup_pinned: AtomicBool::new(false),
            busy: AtomicBool::new(false),
            test_item_text: Mutex::new(None),
            popup_centred: AtomicBool::new(true),
            copy_keys: Mutex::new(CopyKeys::initial()),
            copy_key_override: Mutex::new(None),
            placement: Mutex::new(None),
            fitted: Mutex::new(HashMap::new()),
            keep_popup_on_blur: std::env::var(ENV_KEEP_POPUP).is_ok_and(|v| v == "1"),
        }
    }
}

impl AppState {
    /// The app starts on this game's pages.
    pub fn starting_with(game: Game) -> Self {
        let state = Self::default();
        state.game.store(game.index(), Ordering::SeqCst);
        state.settings_game.store(game.index(), Ordering::SeqCst);
        state
    }

    pub fn game(&self) -> Game {
        Game::from_index(self.game.load(Ordering::SeqCst))
    }
    /// The game now in front; returns whether it is another one than before. Its page has to load then.
    pub fn set_game(&self, game: Game) -> bool {
        let changed = self.game.swap(game.index(), Ordering::SeqCst) != game.index();
        if changed {
            self.page_ready.store(false, Ordering::SeqCst);
            *self.page_asked.lock().unwrap() = std::time::Instant::now();
            // Sizes of the other game's checks.
            self.fitted.lock().unwrap().clear();
        }
        changed
    }
    /// The popup's page of `game` listens now; a page left meanwhile does not count.
    pub fn set_page_ready(&self, game: Game) {
        if game == self.game() && !self.page_ready.swap(true, Ordering::SeqCst) {
            log::info!("[game] {} page ready in {} ms", game.name(), self.page_asked.lock().unwrap().elapsed().as_millis());
        }
    }
    pub fn page_is_ready(&self) -> bool {
        self.page_ready.load(Ordering::SeqCst)
    }
    /// Waits (never on the main thread) until the popup's page listens: an event sent earlier is lost.
    pub fn wait_page_ready(&self) -> bool {
        let started = std::time::Instant::now();
        while !self.page_is_ready() {
            if started.elapsed() > PAGE_READY_WAIT {
                return false;
            }
            std::thread::sleep(PAGE_READY_STEP);
        }
        true
    }

    /// Trade site of the current game.
    pub fn trade_host(&self) -> String {
        self.games.lock().unwrap()[self.game().index()].trade_host.clone()
    }
    pub fn set_trade_host(&self, game: Game, host: String) {
        self.games.lock().unwrap()[game.index()].trade_host = host;
    }

    pub fn game_title(&self, game: Game) -> String {
        self.games.lock().unwrap()[game.index()].title.clone()
    }
    /// Ignored when the title comes from the game's dev variable.
    pub fn set_game_title(&self, game: Game, title: String) {
        let config = &mut self.games.lock().unwrap()[game.index()];
        if !config.title_fixed {
            config.title = title;
        }
    }
    /// The game whose window has this title.
    pub fn game_of_window(&self, title: &str) -> Option<Game> {
        if title.is_empty() {
            return None;
        }
        let games = self.games.lock().unwrap();
        Game::ALL.into_iter().find(|game| games[game.index()].title == title)
    }

    /// Hotkeys of the current game.
    pub fn hotkeys(&self) -> Vec<(Shortcut, Binding)> {
        self.hotkeys_of(self.game())
    }
    pub fn hotkeys_of(&self, game: Game) -> Vec<(Shortcut, Binding)> {
        self.games.lock().unwrap()[game.index()].hotkeys.clone()
    }
    /// Returns the previous list.
    pub fn replace_hotkeys(&self, game: Game, list: Vec<(Shortcut, Binding)>) -> Vec<(Shortcut, Binding)> {
        std::mem::replace(&mut self.games.lock().unwrap()[game.index()].hotkeys, list)
    }
    /// Records whether registering `shortcut` failed; returns true when that changed (log it then).
    pub fn set_hotkey_failed(&self, shortcut: Shortcut, failed: bool) -> bool {
        let mut list = self.failed_hotkeys.lock().unwrap();
        let known = list.contains(&shortcut);
        if failed && !known {
            list.push(shortcut);
        } else if !failed && known {
            list.retain(|s| *s != shortcut);
        }
        failed != known
    }
    pub fn hotkey_failed(&self, shortcut: &Shortcut) -> bool {
        self.failed_hotkeys.lock().unwrap().contains(shortcut)
    }

    pub fn game_hwnd(&self) -> Option<RawHwnd> {
        Some(self.game_hwnd.load(Ordering::SeqCst)).filter(|h| *h != 0)
    }
    /// The window in front when it is `game`'s.
    pub fn hwnd_of(&self, game: Game) -> Option<RawHwnd> {
        self.game_hwnd().filter(|_| self.game() == game)
    }
    /// Keys held while C copies the item: Ctrl, in PoE 2 with the advanced descriptions key.
    pub fn copy_keys(&self, game: Game) -> Vec<u16> {
        match game {
            Game::Poe1 => vec![crate::platform::vk::CONTROL],
            Game::Poe2 => self.copy_keys.lock().unwrap().keys.clone(),
        }
    }
    pub fn copy_keys_info(&self) -> CopyKeys {
        self.copy_keys.lock().unwrap().clone()
    }
    /// Returns the previous ones.
    pub fn set_copy_keys(&self, keys: CopyKeys) -> CopyKeys {
        std::mem::replace(&mut *self.copy_keys.lock().unwrap(), keys)
    }
    pub fn copy_key_override(&self) -> Option<u16> {
        *self.copy_key_override.lock().unwrap()
    }
    pub fn set_copy_key_override(&self, key: Option<u16>) {
        *self.copy_key_override.lock().unwrap() = key;
    }
    pub fn set_test_item_text(&self, text: String) {
        *self.test_item_text.lock().unwrap() = Some(text);
    }
    pub fn take_test_item_text(&self) -> Option<String> {
        self.test_item_text.lock().unwrap().take()
    }
    pub fn popup_centred(&self) -> bool {
        self.popup_centred.load(Ordering::SeqCst)
    }
    pub fn set_popup_centred(&self, centred: bool) {
        self.popup_centred.store(centred, Ordering::SeqCst);
    }

    pub fn set_game_hwnd(&self, hwnd: Option<RawHwnd>) {
        self.game_hwnd.store(hwnd.unwrap_or(0), Ordering::SeqCst);
    }

    pub fn count_popup_show(&self) {
        self.popup_shows.fetch_add(1, Ordering::SeqCst);
    }
    pub fn popup_shows(&self) -> u64 {
        self.popup_shows.load(Ordering::SeqCst)
    }

    pub fn fitted_size(&self, target: CheckTarget) -> Option<(f64, f64)> {
        self.fitted.lock().unwrap().get(&target).copied()
    }
    pub fn set_fitted_size(&self, target: CheckTarget, size: (f64, f64)) {
        self.fitted.lock().unwrap().insert(target, size);
    }

    pub fn popup_hwnd(&self) -> RawHwnd {
        self.popup_hwnd.load(Ordering::SeqCst)
    }
    pub fn set_popup_hwnd(&self, hwnd: RawHwnd) {
        self.popup_hwnd.store(hwnd, Ordering::SeqCst);
    }

    pub fn popup_visible(&self) -> bool {
        self.popup_visible.load(Ordering::SeqCst)
    }
    pub fn set_popup_visible(&self, visible: bool) {
        self.popup_visible.store(visible, Ordering::SeqCst);
    }

    pub fn popup_focused(&self) -> bool {
        self.popup_focused.load(Ordering::SeqCst)
    }
    pub fn set_popup_focused(&self, focused: bool) {
        self.popup_focused.store(focused, Ordering::SeqCst);
    }

    pub fn popup_pinned(&self) -> bool {
        self.popup_pinned.load(Ordering::SeqCst)
    }
    pub fn set_popup_pinned(&self, pinned: bool) {
        self.popup_pinned.store(pinned, Ordering::SeqCst);
    }

    pub fn placement(&self) -> Option<Placement> {
        *self.placement.lock().unwrap()
    }
    pub fn set_placement(&self, placement: Placement) {
        *self.placement.lock().unwrap() = Some(placement);
    }


    /// Returns false if a check is already running.
    pub fn try_begin_check(&self) -> bool {
        !self.busy.swap(true, Ordering::SeqCst)
    }
    pub fn end_check(&self) {
        self.busy.store(false, Ordering::SeqCst);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tells_the_games_apart_by_their_exact_titles() {
        let state = AppState::default();
        state.set_game_title(Game::Poe1, "One".into());
        state.set_game_title(Game::Poe2, "One 2".into());
        assert_eq!(state.game_of_window("One"), Some(Game::Poe1));
        assert_eq!(state.game_of_window("One 2"), Some(Game::Poe2));
        assert_eq!(state.game_of_window("One 3"), None);
        // No window in front has no title either: never a game, even if its title was left empty.
        state.set_game_title(Game::Poe1, String::new());
        assert_eq!(state.game_of_window(""), None);
    }

    #[test]
    fn a_page_of_the_other_game_is_not_ready() {
        let state = AppState::starting_with(Game::Poe1);
        state.set_page_ready(Game::Poe1);
        assert!(state.wait_page_ready());
        assert!(!state.set_game(Game::Poe1));
        assert!(state.page_ready.load(Ordering::SeqCst));
        assert!(state.set_game(Game::Poe2));
        state.set_page_ready(Game::Poe1);
        assert!(!state.page_ready.load(Ordering::SeqCst));
        state.set_page_ready(Game::Poe2);
        assert!(state.page_ready.load(Ordering::SeqCst));
    }
}
