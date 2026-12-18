//! The games the app serves. Each has its own page (`/poe1/`, `/poe2/`: two separate builds, because their
//! game data live in module globals), and the windows load the page of the game they are for.
//! TypeScript counterpart: `src/shared/game.ts`.

use std::path::Path;
use std::sync::OnceLock;
use std::sync::atomic::Ordering;

use tauri::utils::config::WebviewUrl;
use tauri::{AppHandle, Config, Manager, Url};

use crate::constants::{
    CARD_WINDOW, DEFAULT_GAME_TITLE, POE1_ITEM_FIRST_LINES, POE2_ITEM_FIRST_LINES, DEFAULT_GAME2_TITLE, ENV_GAME_TITLE, ENV_GAME2_TITLE, LAST_GAME_KEY, MAIN_WINDOW,
    POPUP_WINDOW, SETTINGS_FILE,
};
use crate::state::AppState;
use crate::{log_to_ui, popup};

#[derive(Clone, Copy, PartialEq, Eq, Debug, Default, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Game {
    #[default]
    Poe1,
    Poe2,
}

impl Game {
    pub const ALL: [Game; 2] = [Game::Poe1, Game::Poe2];

    pub fn index(self) -> usize {
        self as usize
    }
    pub fn from_index(index: usize) -> Game {
        Game::ALL[index]
    }
    /// Exact window title until the settings arrive.
    pub fn default_title(self) -> &'static str {
        [DEFAULT_GAME_TITLE, DEFAULT_GAME2_TITLE][self.index()]
    }
    /// Dev variable that sets the title and wins over the settings.
    pub fn title_variable(self) -> &'static str {
        [ENV_GAME_TITLE, ENV_GAME2_TITLE][self.index()]
    }
    pub fn name(self) -> &'static str {
        ["PoE 1", "PoE 2"][self.index()]
    }
    /// Page of the trade site the built-in browser opens.
    pub fn trade_path(self) -> &'static str {
        ["/trade", "/trade2"][self.index()]
    }
    /// Copied text is an item when it starts with one of these.
    pub fn item_first_lines(self) -> &'static [&'static str] {
        [POE1_ITEM_FIRST_LINES, POE2_ITEM_FIRST_LINES][self.index()]
    }
    pub fn page(self) -> &'static str {
        ["poe1/index.html", "poe2/index.html"][self.index()]
    }
}

/// The game played last, from the settings file (the popup's page writes it).
fn last_game(settings: &Path) -> Game {
    std::fs::read(settings)
        .ok()
        .and_then(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).ok())
        .and_then(|file| serde_json::from_value(file.get(LAST_GAME_KEY)?.clone()).ok())
        .unwrap_or_default()
}

/// Before the windows exist: each opens on the page of the game played last, so none loads twice.
pub fn set_start_pages(config: &mut Config) -> Game {
    let game = std::env::var_os("APPDATA")
        .map(|dir| last_game(&Path::new(&dir).join(&config.identifier).join(SETTINGS_FILE)))
        .unwrap_or_default();
    for window in &mut config.app.windows {
        window.url = WebviewUrl::App(game.page().into());
    }
    game
}

/// Address of the app's pages, read once the windows exist: asking a window for it later could wait on the
/// main thread.
static ORIGIN: OnceLock<Url> = OnceLock::new();

pub fn init(app: &AppHandle) -> tauri::Result<()> {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
        let _ = ORIGIN.set(window.url()?);
    }
    Ok(())
}

/// Loads `game`'s page in the window `label`.
fn open_page(app: &AppHandle, label: &str, game: Game) {
    let (Some(window), Some(origin)) = (app.get_webview_window(label), ORIGIN.get()) else {
        return;
    };
    let mut url = origin.clone();
    url.set_path(game.page());
    url.set_query(None);
    url.set_fragment(None);
    if let Err(e) = window.navigate(url) {
        log_to_ui(app, format!("Opening the {} page in {label} failed: {e}", game.name()));
    }
}

/// `game` came to the front: the popup and the card go to its page (a no-op while it is the same game).
pub fn switch_to(app: &AppHandle, game: Game) {
    let state = app.state::<AppState>();
    if !state.set_game(game) {
        return;
    }
    log_to_ui(app, format!("[game] {} is in front: loading its page", game.name()));
    popup::hide_now(app, false);
    open_page(app, POPUP_WINDOW, game);
    open_page(app, CARD_WINDOW, game);
}

/// The settings window goes to `game`'s settings.
pub fn show_settings_page(app: &AppHandle, game: Game) {
    let state = app.state::<AppState>();
    if state.settings_game.swap(game.index(), Ordering::SeqCst) != game.index() {
        open_page(app, MAIN_WINDOW, game);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_game_played_last() {
        let file = std::env::temp_dir().join(format!("poe-last-game-{}.json", std::process::id()));
        for (text, game) in [
            (r#"{"lastGame":"poe2","poe1":{}}"#, Game::Poe2),
            (r#"{"lastGame":"poe1"}"#, Game::Poe1),
            (r#"{"settings":{}}"#, Game::Poe1),
            (r#"{"lastGame":"poe3"}"#, Game::Poe1),
            ("damaged", Game::Poe1),
        ] {
            std::fs::write(&file, text).unwrap();
            assert_eq!(last_game(&file), game, "{text}");
        }
        std::fs::remove_file(&file).unwrap();
        assert_eq!(last_game(&file), Game::Poe1);
    }
}
