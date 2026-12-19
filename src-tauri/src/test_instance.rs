//! Debug builds only (`ENV_TEST_DIR`): a test on a hidden desktop drives the app through files, because
//! real keys and a real foreground window exist only on the user's desktop. The app reads and deletes
//! `commands.txt` in that folder, one command per line:
//!   front <window title>          that window (the fake game) is now in front
//!   check <action> <item file>    the action's hotkey was pressed over this item (`price-check`)
//!   memory                        the WebView2 memory target of every window, as it is now, goes to the log
//!   update                        the update check and download (POE_TEST_UPDATE_*), nothing is installed
//!   stash                         the stash search panel's hotkey
//!   hide                          the popup hides as its close button hides it
//!   eval <window> <script>        runs the script in that window's page; `testLog(text)` there logs a line
//! HTTP requests of the pages never leave the machine: `answers.json` in the folder maps a part of the
//! URL to a file with the answer (`test_fetch`). Each command is logged as "[test] <command>".

use std::path::PathBuf;

use serde::Deserialize;
use tauri::{AppHandle, Manager};

use crate::constants::{ENV_TEST_DIR, TEST_COMMANDS_PERIOD};
use crate::hotkeys::{self, HotkeyAction};
use crate::platform;
use crate::state::AppState;
use crate::{on_foreground, popup, updates};

/// The test's folder; None in a release, whatever the environment says.
pub fn dir() -> Option<PathBuf> {
    if !cfg!(debug_assertions) {
        return None;
    }
    std::env::var_os(ENV_TEST_DIR).map(PathBuf::from)
}

#[tauri::command]
pub fn is_test_instance() -> bool {
    platform::is_test_instance()
}

/// Whether the pages' requests are answered from the test's folder (`test_fetch`).
#[tauri::command]
pub fn has_test_answers() -> bool {
    dir().is_some()
}

#[tauri::command]
pub fn test_log(text: String) {
    if platform::is_test_instance() {
        // The PoE 2 page marks its lines itself.
        let mark = if text.starts_with("[test]") { "" } else { "[test] " };
        log::info!("{mark}{text}");
    }
}

/// The saved answer for a page's HTTP request; None (a failed request) when the test has none.
#[tauri::command]
pub fn test_fetch(url: String, body: Option<String>) -> Option<String> {
    let dir = dir()?;
    let answers: Vec<(String, String)> =
        serde_json::from_str(&std::fs::read_to_string(dir.join("answers.json")).ok()?).ok()?;
    let found = answers.into_iter().find(|(part, _)| url.contains(part));
    log::info!(
        "[test] request {} {url} {}",
        if found.is_some() { "answered" } else { "refused" },
        body.unwrap_or_default()
    );
    std::fs::read_to_string(dir.join(found?.1)).ok()
}

pub fn watch(app: AppHandle, dir: PathBuf) {
    let path = dir.join("commands.txt");
    std::thread::spawn(move || {
        loop {
            std::thread::sleep(TEST_COMMANDS_PERIOD);
            let Ok(text) = std::fs::read_to_string(&path) else {
                continue;
            };
            let _ = std::fs::remove_file(&path);
            for line in text.lines().map(str::trim).filter(|l| !l.is_empty()) {
                let result = run(&app, line);
                log::info!("[test] {line}: {result:?}");
            }
        }
    });
}

fn run(app: &AppHandle, line: &str) -> Result<(), String> {
    let (command, arg) = line.split_once(' ').unwrap_or((line, ""));
    match command {
        "front" => {
            platform::set_test_foreground(platform::find_window(arg).ok_or("no such window")?);
            on_foreground(app, platform::current_foreground());
        }
        "check" => {
            let (action, path) = arg.split_once(' ').ok_or("expected: <action> <item file>")?;
            let action = HotkeyAction::deserialize(serde_json::Value::from(action)).map_err(|e| e.to_string())?;
            let text = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
            let game = app.state::<AppState>().game_hwnd().ok_or("the game is not in front")?;
            hotkeys::act_on_text(app, game, action, text, platform::cursor_pos(), 0);
        }
        "memory" => app.webview_windows().values().for_each(platform::log_memory_target),
        // Everything but the install, which would close the app and run an installer.
        "update" => {
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                let found = updates::check(&app).await;
                log::info!("[test] update found: {found:?}");
                if let Ok(Some(_)) = found {
                    let got = updates::download(&app).await.map(|(_, bytes)| bytes.len());
                    log::info!("[test] update downloaded: {got:?}");
                }
            });
        }
        "stash" => hotkeys::open_stash_panel(app),
        "hide" => popup::hide(app, false),
        "eval" => {
            let (window, script) = arg.split_once(' ').ok_or("expected: <window> <script>")?;
            let window = app.get_webview_window(window).ok_or("no such window")?;
            window.eval(script).map_err(|e| e.to_string())?;
        }
        _ => return Err("unknown command".into()),
    }
    Ok(())
}
