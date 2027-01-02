mod browser;
mod chat;
mod clipboard;
mod constants;
mod exchange;
mod game;
mod hotkeys;
mod platform;
mod poe2;
mod popup;
mod ritual;
mod shortcuts;
mod stash;
mod state;
mod takeover;
mod test_instance;
mod toast;
mod card;
mod tray;
mod updates;

use std::collections::HashMap;

use tauri::{AppHandle, Emitter, Manager, WindowEvent};

use constants::{
    BROWSER_WINDOW, DEV_IDENTIFIER_SUFFIX, ENV_TEST_INSTANCE, ENV_TEST_TRIGGER, FOREGROUND_WATCHDOG_PERIOD, LOG_MAX_BYTES,
    MAIN_WINDOW, POPUP_WINDOW,
};
use game::Game;
use poe2::{game_config, reader, runes, test_trigger};
use platform::ForegroundInfo;
use state::AppState;

pub(crate) fn log_to_ui(app: &AppHandle, message: String) {
    log::info!("{message}");
    let _ = app.emit_to(MAIN_WINDOW, "log", message);
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ForegroundPayload {
    title: String,
    /// The game in front, if any.
    game: Option<Game>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Status {
    game_title: String,
    game_active: bool,
}

pub(crate) fn on_foreground(app: &AppHandle, info: ForegroundInfo) {
    let state = app.state::<AppState>();
    if info.is_own_process && info.hwnd == state.popup_hwnd() {
        // Expected only while the user types into the popup; otherwise it is WS_EX_NOACTIVATE.
        // Windows still lets a click activate it right after our own main window was in front:
        // give the keyboard straight back to the game.
        if !state.popup_focused() {
            log_to_ui(
                app,
                "WARNING: popup became the foreground window, focusing the game".into(),
            );
            if let Some(game) = state.game_hwnd() {
                platform::focus(game);
            }
        }
        // Keep the game state as is.
        return;
    }
    if info.is_own_process && Some(info.hwnd) == browser::hwnd(app) {
        // The built-in browser in front of the game: keep the game as "active" so the browser
        // hotkey can bring the user back (hotkeys check the foreground before acting).
        if state.popup_visible() {
            popup::hide_now(app, false);
        }
        return;
    }

    let front_game = state.game_of_window(&info.title).filter(|_| !info.is_own_process);
    let is_game = front_game.is_some();
    if let Some(game) = front_game {
        // Before the hotkeys: they are the current game's.
        game::switch_to(app, game);
    }
    state.set_game_hwnd(is_game.then_some(info.hwnd));
    if is_game {
        // Clicked back into the game while typing in the popup: popup stops taking focus.
        popup::release_focus(app, false);
        // A pinned craft helper comes back with the game.
        let _ = app.emit_to(POPUP_WINDOW, "game-front", ());
    }

    let _ = app.emit_to(
        MAIN_WINDOW,
        "foreground",
        ForegroundPayload {
            title: info.title,
            game: front_game,
        },
    );
    // Every time, not only when the game state flips: a registration that failed is retried.
    hotkeys::sync_game_hotkeys(app);
    if !is_game && state.popup_visible() && !state.keep_popup_on_blur {
        popup::hide_now(app, false);
    }
    if reader::shown_for().is_some_and(|game| front_game != Some(game)) {
        reader::hide(app);
    }
    runes::sync(app);
}

/// Whether the game state the app keeps no longer matches the window in front, i.e. a
/// foreground event was missed or handled out of order. The popup and the built-in browser in
/// front keep the game state as it is (see `on_foreground`), so they never count.
fn game_state_is_stale(
    game: Option<platform::RawHwnd>,
    front: &ForegroundInfo,
    front_is_game: bool,
    popup: platform::RawHwnd,
    browser: Option<platform::RawHwnd>,
) -> bool {
    if front.is_own_process && (front.hwnd == popup || Some(front.hwnd) == browser) {
        return false;
    }
    let expected = (front_is_game && !front.is_own_process).then_some(front.hwnd);
    game != expected
}

/// Once a second: put right a game state that disagrees with the window in front, and retry
/// hotkeys another app held. The price check otherwise stayed dead until the next alt-tab.
fn watch_game_state(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(FOREGROUND_WATCHDOG_PERIOD);
        let state = app.state::<AppState>();
        let front = platform::current_foreground();
        let front_is_game = state.game_of_window(&front.title).is_some();
        let stale = game_state_is_stale(
            state.game_hwnd(),
            &front,
            front_is_game,
            state.popup_hwnd(),
            browser::hwnd(&app),
        );
        if stale {
            log_to_ui(
                &app,
                format!(
                    "[focus] game state was out of date (game {}, in front: game {}), fixed",
                    if state.game_hwnd().is_some() { "active" } else { "inactive" },
                    if front_is_game { "yes" } else { "no" },
                ),
            );
            on_foreground(&app, front);
        } else if state.game_hwnd().is_some() {
            hotkeys::sync_game_hotkeys(&app);
        }
    });
}

#[tauri::command]
fn get_status(state: tauri::State<AppState>, game: Game) -> Status {
    Status {
        game_title: state.game_title(game),
        game_active: state.game_hwnd().is_some() && state.game() == game,
    }
}

/// True once per run: the settings page that gets it does the work of the app's start (the start message,
/// the update check). The window loads a page again for each game.
#[tauri::command]
fn claim_start(state: tauri::State<AppState>) -> bool {
    !state.start_claimed.swap(true, std::sync::atomic::Ordering::SeqCst)
}

/// The popup's page of `game` listens for checks now.
#[tauri::command]
fn popup_ready(state: tauri::State<AppState>, game: Game) {
    state.set_page_ready(game);
}

/// A game's tab in the settings window.
#[tauri::command]
fn select_settings_game(app: AppHandle, game: Game) {
    tray::select_settings(&app, game);
}

/// Settings of `game` the host needs (APT `update-host-config`): game window title, hotkeys, chat commands
/// and stash search presets.
/// PoE 2 also sends where the popup goes and the advanced descriptions key that overrides its game config
/// ("Alt", "Shift", "Ctrl"; none: read the config). Returns a message for every hotkey that cannot be used.
#[tauri::command]
#[allow(clippy::too_many_arguments)] // the page's named arguments
fn set_host_config(
    app: AppHandle,
    game: Game,
    game_title: String,
    hotkeys: HashMap<hotkeys::HotkeyAction, Option<String>>,
    commands: Vec<hotkeys::ChatHotkey>,
    stash_presets: Vec<hotkeys::StashHotkey>,
    popup_position: Option<String>,
    copy_key: Option<String>,
) -> Vec<String> {
    let state = app.state::<AppState>();
    state.set_game_title(game, game_title.trim().to_string());
    let mut errors = Vec::new();
    if game == Game::Poe2 {
        state.set_popup_centred(popup_position.as_deref() != Some("opposite-cursor"));
        let copy_key_override = copy_key.and_then(|name| {
            let key = game_config::override_key(&name);
            if key.is_none() {
                errors.push(format!("Copy key {name:?}: unknown, the game config is used"));
            }
            key
        });
        state.set_copy_key_override(copy_key_override);
        // The user may have changed the key in the game since.
        refresh_copy_keys(&app, false);
    }
    errors.extend(hotkeys::set_hotkeys(&app, game, &hotkeys, &commands, &stash_presets));
    // The title may now match (or no longer match) the window in front.
    on_foreground(&app, platform::current_foreground());
    errors
}

/// Reads the copy keys (the settings' override, else the game config) and logs them on the first
/// read and when they changed. Returns whether the keys changed.
fn refresh_copy_keys(app: &AppHandle, first: bool) -> bool {
    let state = app.state::<AppState>();
    let copy = game_config::copy_keys(state.copy_key_override());
    let description = copy.describe();
    let previous = state.set_copy_keys(copy.clone());
    if previous != copy || first {
        log_to_ui(app, format!("Copy keys: {description}"));
    }
    previous.keys != copy.keys
}

/// The copy keys for the settings page.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct CopyKeysStatus {
    /// "Ctrl+Alt+C".
    keys: String,
    source: game_config::CopyKeysSource,
    /// The config file, or why it was not read.
    detail: String,
    /// They differ from the last read: the page sends its hotkeys again, so the new copy keys are
    /// refused as a hotkey and the old ones allowed.
    changed: bool,
}

/// Reads the copy keys again (the user may have rebound the key in the game) and returns them.
#[tauri::command]
fn get_copy_keys(app: AppHandle) -> CopyKeysStatus {
    let changed = refresh_copy_keys(&app, false);
    let copy = app.state::<AppState>().copy_keys_info();
    CopyKeysStatus {
        keys: game_config::describe(&copy.keys),
        source: copy.source,
        detail: copy.detail,
        changed,
    }
}

#[tauri::command]
fn hide_popup(app: AppHandle) {
    popup::hide(&app, true);
}

/// The page has the craft helper again: shows the popup for it; false when the game is not in front.
#[tauri::command]
fn show_craft(app: AppHandle, cursor: platform::Point) -> bool {
    popup::show_craft(&app, cursor)
}

/// The popup stays when the user clicks beside it or presses Esc.
#[tauri::command]
fn pin_popup(app: AppHandle, pinned: bool) {
    popup::pin(&app, pinned);
}

/// The user clicked an input in the popup: it takes the keyboard.
#[tauri::command]
fn popup_focus_input(app: AppHandle) -> bool {
    let focused = popup::focus_for_input(&app);
    if !focused {
        log_to_ui(&app, "Could not give the popup keyboard focus".into());
    }
    focused
}

/// Typing is done: keyboard back to the game, popup back to no-activate.
#[tauri::command]
fn popup_release_focus(app: AppHandle) {
    popup::release_focus(&app, true);
}

/// The popup page asks for a size that fits its content, in logical pixels, for the check it
/// measured (`target`); returns the popup's side of the game ("left", "right", "center") for a
/// theme laying things out beside its column. (x, y): how far from its anchor the user left it.
#[tauri::command]
fn fit_popup(
    app: AppHandle,
    target: hotkeys::CheckTarget,
    width: f64,
    height: f64,
    x: f64,
    y: f64,
) -> &'static str {
    popup::fit(&app, target, (width, height), popup::Offset { x, y })
}

/// The popup dragged by its title bar (`popup::move_to`).
#[tauri::command]
fn move_popup(
    app: AppHandle,
    target: hotkeys::CheckTarget,
    x: f64,
    y: f64,
) -> Option<popup::Offset> {
    popup::move_to(&app, target, popup::Offset { x, y })
}

/// The rune overlay: on or off, and move mode (`runes.rs`).
#[tauri::command]
fn runes_state() -> runes::RunesState {
    runes::state()
}

/// Async: a sync command runs on the main thread, where building the window would wait on itself.
#[tauri::command]
async fn runes_set_enabled(app: AppHandle, enabled: bool) {
    runes::set_enabled(&app, enabled);
}

#[tauri::command]
async fn runes_set_moving(app: AppHandle, moving: bool) {
    runes::set_moving(&app, moving);
}

/// The place the settings keep, as a share of the game window; None: the default place.
#[tauri::command]
fn runes_set_position(app: AppHandle, position: Option<(f64, f64)>) {
    runes::set_position(&app, position);
}

#[tauri::command]
fn runes_reset_position(app: AppHandle) {
    runes::reset_position(&app);
}

/// The overlay page drags itself by (dx, dy) CSS pixels; returns its new place for the settings.
#[tauri::command]
fn runes_drag(app: AppHandle, dx: f64, dy: f64) -> Option<(f64, f64)> {
    runes::drag(&app, dx, dy)
}

/// The price reader: the game language and the panel's place (None: the default one).
#[tauri::command]
fn reader_set_config(lang: String, region: Option<[f64; 4]>) {
    reader::set_config(lang, region);
}

/// The popup page priced the lines read: show them beside the panel's rows.
/// Async: building the reader window on the main thread would wait on itself.
#[tauri::command]
async fn reader_show(app: AppHandle, labels: Vec<reader::Label>) -> Result<(), String> {
    reader::show_labels(&app, labels)
}

#[tauri::command]
fn reader_labels() -> Option<serde_json::Value> {
    reader::last_labels()
}

#[tauri::command]
fn reader_hide(app: AppHandle) {
    reader::hide(&app);
}

/// In a test's folder: hours of the exchange as `exchange.rs` keeps them.
const TEST_HOURS: &str = "exchange-hours.json";

/// Item prices from the game's Currency Exchange.
#[tauri::command]
async fn exchange_prices(app: AppHandle, game: Game, league: String) -> Result<serde_json::Value, String> {
    // A test with saved answers asks no site (`test_fetch`): its `exchange.json`, else poe.ninja's prices show.
    if let Some(dir) = test_instance::dir() {
        if let Some((prices, _)) = exchange::saved(&dir.join(TEST_HOURS), game, &[]) {
            return serde_json::to_value(prices).map_err(|e| e.to_string());
        }
        let saved = std::fs::read_to_string(dir.join("exchange.json")).map_err(|_| "no saved answer")?;
        return serde_json::from_str(&saved).map_err(|e| e.to_string());
    }
    serde_json::to_value(exchange::load(&app, game, league).await?).map_err(|e| e.to_string())
}

/// What an item was swapped for there over the last day, by currency and hour.
#[tauri::command]
async fn exchange_trades(app: AppHandle, game: Game, league: String, ids: Vec<String>) -> Result<Vec<exchange::Side>, String> {
    if let Some(dir) = test_instance::dir() {
        return Ok(exchange::saved(&dir.join(TEST_HOURS), game, &ids).map_or_else(Vec::new, |(_, sides)| sides));
    }
    exchange::trades(&app, game, &league, &ids)
}

/// The newer version on GitHub Releases or its mirror; None: this one is the latest.
#[tauri::command]
async fn update_check(app: AppHandle) -> Result<Option<String>, String> {
    updates::check(&app).await
}

/// Downloads the version found and starts its installer, which closes the app.
#[tauri::command]
async fn update_install(app: AppHandle) -> Result<(), String> {
    updates::install(&app).await
}

/// When those prices were last fetched, for the settings window.
#[tauri::command]
async fn exchange_synced(app: AppHandle, game: Game) -> Option<exchange::Synced> {
    exchange::synced(&app, game)
}

/// Exiled Exchange 2's settings file (`%APPDATA%\exiled-exchange-2\apt-data\config.json`), for the
/// "Import from Exiled Exchange 2" buttons; None when EE2 is not installed. Only read, never written.
#[tauri::command]
fn read_ee2_config() -> Option<String> {
    let dir = std::env::var_os("APPDATA")?;
    let path = std::path::Path::new(&dir).join(constants::EE2_CONFIG_PATH);
    std::fs::read_to_string(path).ok()
}

/// The popup page: the pointer is over a listing row whose card should show (see `card.rs`).
#[tauri::command]
fn listing_card_show(
    app: AppHandle,
    card: serde_json::Value,
    row_top: f64,
    row_bottom: f64,
    row_left: f64,
    row_right: f64,
) -> Result<(), String> {
    card::show(&app, card, row_top, row_bottom, row_left, row_right)
}

/// The card page drew the card of `generation`.
#[tauri::command]
fn listing_card_ready(generation: u64) {
    card::ready(generation);
}

#[tauri::command]
fn listing_card_hide(app: AppHandle) {
    card::hide(&app);
}

/// Awakened PoE Trade's settings file (`%APPDATA%\awakened-poe-trade\apt-data\config.json`), for the
/// "Import from Awakened PoE Trade" buttons; None when APT is not installed. Only read, never written.
#[tauri::command]
fn read_apt_config() -> Option<String> {
    let dir = std::env::var_os("APPDATA")?;
    let path = std::path::Path::new(&dir).join(constants::APT_CONFIG_PATH);
    std::fs::read_to_string(path).ok()
}

/// A trade request through the built-in browser's page (its cookies, Cloudflare clearance).
#[tauri::command]
async fn browser_fetch(
    app: AppHandle,
    request: browser::BrowserRequest,
) -> Result<browser::BrowserResponse, String> {
    tauri::async_runtime::spawn_blocking(move || browser::fetch(&app, request))
        .await
        .map_err(|e| e.to_string())?
}

/// How long a trade request of the page took (`trade-request.ts`).
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct TradeTiming {
    kind: String,
    status: Option<u16>,
    error: Option<String>,
    queue_ms: i64,
    site_ms: i64,
    limit: String,
}

/// "[trade] search -> 200: site 840 ms, queue 0 ms, limit 3/15".
fn trade_line(timing: &TradeTiming) -> String {
    let answer = match (&timing.status, &timing.error) {
        (_, Some(error)) => {
            let error: String = error.chars().take(constants::TRADE_LOG_ERROR_CHARS).collect();
            format!("failed ({error})")
        }
        (Some(status), None) => status.to_string(),
        (None, None) => "no answer".into(),
    };
    format!(
        "[trade] {} -> {answer}: site {} ms, queue {} ms, limit {}",
        timing.kind, timing.site_ms, timing.queue_ms, timing.limit
    )
}

#[tauri::command]
fn log_trade(timing: TradeTiming) {
    log::info!("{}", trade_line(&timing));
}

/// The portable build is the bare exe, without the installer's uninstaller next to it:
/// it cannot update itself, so the page only links to the new release.
#[tauri::command]
fn is_portable() -> bool {
    std::env::current_exe()
        .ok()
        .and_then(|exe| {
            exe.parent()
                .map(|dir| dir.join(constants::INSTALLER_UNINSTALLER))
        })
        .is_none_or(|uninstaller| !uninstaller.exists())
}

/// The start message in the screen corner.
#[tauri::command]
fn show_toast(app: AppHandle, message: Option<serde_json::Value>) {
    toast::show_when_ready(&app, message.unwrap_or_else(toast::start_message));
}

/// What the toast page shows (it may load after `show_toast` asked for it).
#[tauri::command]
fn toast_message() -> serde_json::Value {
    toast::message()
}

/// The trade site of the game language (www. or ru.pathofexile.com) for the built-in browser.
#[tauri::command]
fn set_trade_host(app: AppHandle, game: Game, host: String) -> Result<(), String> {
    if !constants::BROWSER_HOSTS.contains(&host.as_str()) {
        return Err(format!("not a trade site: {host}"));
    }
    app.state::<AppState>().set_trade_host(game, host);
    Ok(())
}

/// Tray menu labels in the interface language.
#[tauri::command]
fn set_tray_labels(app: AppHandle, labels: tray::TrayLabels) -> Result<(), String> {
    tray::set_labels(&app, &labels).map_err(|e| e.to_string())
}

/// The settings window (a click on the start message).
#[tauri::command]
fn open_settings(app: AppHandle) {
    tray::show_settings(&app);
}

/// Shows the built-in browser, on `url` if given.
#[tauri::command]
async fn browser_open(app: AppHandle, url: Option<String>) -> Result<(), String> {
    browser::open(&app, url.as_deref())
}

/// "Find in stash": hide the popup and type `text` into the game's stash search.
#[tauri::command]
fn stash_search(app: AppHandle, text: String) -> Result<(), String> {
    let Some(game) = app.state::<AppState>().game_hwnd() else {
        return Err("The game is not active".into());
    };
    popup::hide_now(&app, true);
    // Waits for the keyboard and the clipboard: keep it off the event loop.
    std::thread::spawn(move || {
        if let Err(e) = stash::search(game, &text, None) {
            log_to_ui(&app, format!("Stash search failed: {e}"));
        }
    });
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Before the windows exist: their pages ask for it as soon as they load.
    let poe2_test = cfg!(debug_assertions) && std::env::var(ENV_TEST_INSTANCE).is_ok_and(|v| v == "1");
    if test_instance::dir().is_some() || poe2_test || constants::TAKEOVER_TEST {
        platform::set_test_instance();
    }
    let mut context = tauri::generate_context!();
    // The settings of the separate PoE 2 app, before any page reads them.
    let takeover = takeover::prepare(&context.config().identifier);
    let game = game::set_start_pages(context.config_mut());
    tauri::Builder::default()
        // First: a second launch only brings up the settings of the running one.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            tray::show_settings(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .manage(AppState::starting_with(game))
        .plugin(
            tauri_plugin_log::Builder::default()
                .level(log::LevelFilter::Info)
                .max_file_size(LOG_MAX_BYTES)
                .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepOne)
                .build(),
        )
        .plugin(hotkeys::plugin())
        .invoke_handler(tauri::generate_handler![
            get_status,
            claim_start,
            popup_ready,
            select_settings_game,
            set_host_config,
            show_toast,
            toast_message,
            set_tray_labels,
            set_trade_host,
            is_portable,
            open_settings,
            browser_fetch,
            browser_open,
            hide_popup,
            show_craft,
            pin_popup,
            popup_focus_input,
            popup_release_focus,
            stash_search,
            fit_popup,
            move_popup,
            listing_card_show,
            listing_card_ready,
            listing_card_hide,
            read_apt_config,
            read_ee2_config,
            get_copy_keys,
            log_trade,
            runes_state,
            runes_set_enabled,
            runes_set_moving,
            runes_set_position,
            runes_reset_position,
            runes_drag,
            reader_set_config,
            reader_show,
            reader_labels,
            reader_hide,
            exchange_prices,
            exchange_trades,
            exchange_synced,
            update_check,
            update_install,
            test_instance::is_test_instance,
            test_instance::has_test_answers,
            test_instance::test_log,
            test_instance::test_fetch
        ])
        .setup(move |app| {
            let identifier = &app.config().identifier;
            if cfg!(debug_assertions) && !constants::TAKEOVER_TEST && !identifier.ends_with(DEV_IDENTIFIER_SUFFIX) {
                return Err(format!(
                    "debug build with the release identifier {identifier}: start it with `npm run dev`, so it does not use the settings of an installed release"
                )
                .into());
            }
            for note in takeover.iter().flat_map(|takeover| &takeover.notes) {
                log::info!("{note}");
            }
            // An install updated from an older app ("PoE Trade Overlay", the separate PoE 2 app): its
            // shortcuts still start the old exe, and the PoE 2 app is still installed.
            if let Some(takeover) = takeover.filter(|_| !is_portable()) {
                std::thread::spawn(move || {
                    if let Ok(exe) = std::env::current_exe() {
                        for old in shortcuts::migrate(&exe) {
                            log::info!("Shortcut {} now starts {}", old.display(), exe.display());
                        }
                    }
                    takeover::finish(&takeover);
                });
            }
            let handle = app.handle().clone();
            game::init(&handle)?;
            refresh_copy_keys(&handle, true);
            popup::init(&handle)?;
            hotkeys::watch_keys(&handle);
            // A test instance must not show an icon on the user's taskbar.
            if !platform::is_test_instance() {
                tray::init(&handle)?;
            }
            toast::init(&handle)?;
            card::init(&handle)?;
            // Every window that exists now (main, popup, toast, card); the browser sets its own.
            for window in handle.webview_windows().values() {
                platform::tune_webview(window);
            }
            // The settings window starts hidden (the app lives in the tray); the page shows it on
            // the first start. Dev builds show it right away.
            if cfg!(debug_assertions) {
                tray::show_settings(&handle);
            }

            let watcher_handle = handle.clone();
            platform::watch_foreground(move |info| on_foreground(&watcher_handle, info));
            on_foreground(&handle, platform::current_foreground());
            watch_game_state(handle.clone());
            if let Some(dir) = test_instance::dir() {
                test_instance::watch(handle.clone(), dir);
            }
            if let Some(path) = std::env::var_os(ENV_TEST_TRIGGER).filter(|_| poe2_test) {
                test_trigger::watch(handle.clone(), path.into());
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the settings window keeps the app running in the tray; Quit is in its menu.
            if window.label() == MAIN_WINDOW {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
            // Closing the built-in browser only hides it: its page keeps serving trade requests.
            if window.label() == BROWSER_WINDOW {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(context)
        .expect("error while building tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn front(hwnd: platform::RawHwnd, own: bool) -> ForegroundInfo {
        ForegroundInfo { hwnd, title: String::new(), is_own_process: own }
    }

    #[test]
    fn a_trade_request_is_logged_with_the_site_and_the_queue_apart() {
        let read = |text: &str| trade_line(&serde_json::from_str(text).unwrap());
        // As `host.logTrade` sends it.
        assert_eq!(
            read(r#"{"kind":"search","status":200,"error":null,"queueMs":12,"siteMs":840,"limit":"3/15"}"#),
            "[trade] search -> 200: site 840 ms, queue 12 ms, limit 3/15"
        );
        let failed = read(&format!(
            r#"{{"kind":"fetch","status":null,"error":"{}","queueMs":0,"siteMs":5,"limit":"-"}}"#,
            "\u{456}".repeat(500)
        ));
        assert!(failed.starts_with("[trade] fetch -> failed ("));
        assert_eq!(failed.matches('\u{456}').count(), constants::TRADE_LOG_ERROR_CHARS);
    }

    #[test]
    fn game_in_front_but_believed_inactive_is_stale() {
        // The price check hotkey is registered but ignored: the state says the game is not active.
        assert!(game_state_is_stale(None, &front(7, false), true, 1, None));
    }

    #[test]
    fn other_window_in_front_but_believed_game_is_stale() {
        assert!(game_state_is_stale(Some(7), &front(9, false), false, 1, None));
    }

    #[test]
    fn matching_state_is_not_stale() {
        assert!(!game_state_is_stale(Some(7), &front(7, false), true, 1, None));
        assert!(!game_state_is_stale(None, &front(9, false), false, 1, None));
    }

    #[test]
    fn popup_or_browser_in_front_keep_the_game_state() {
        assert!(!game_state_is_stale(Some(7), &front(1, true), false, 1, Some(2)));
        assert!(!game_state_is_stale(Some(7), &front(2, true), false, 1, Some(2)));
    }

    #[test]
    fn own_settings_window_in_front_is_not_the_game() {
        assert!(game_state_is_stale(Some(7), &front(3, true), false, 1, Some(2)));
    }
}
