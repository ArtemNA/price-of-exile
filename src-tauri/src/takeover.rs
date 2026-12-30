//! The joint app takes over from the separate "Price of Exile 2" app: an update of that app installs this one
//! beside it. On the first start here the old app is closed, its settings become PoE 2's here, its shortcuts
//! start this exe, and it is uninstalled. Tried on throwaway apps first.
//! Its settings file is only read and stays where it is, as a backup.

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use serde_json::{Map, Value, json};
use windows::Win32::System::RestartManager::{
    RmEndSession, RmForceShutdown, RmRegisterResources, RmShutdown, RmStartSession,
};
use windows::core::{HSTRING, PCWSTR, PWSTR};

use crate::constants::{DEV_IDENTIFIER_SUFFIX, LAST_GAME_KEY, OLD_GAME2_EXE, OLD_GAME2_IDENTIFIER, OLD_GAME2_PRODUCT, SETTINGS_FILE, TAKEOVER_TEST};

/// Settings both games share; `COMMON_KEYS` in shared/settings-file.ts.
const COMMON_KEYS: [&str; 6] = ["uiLanguage", "theme", "autoUpdate", "startMessage", "hotkeys", "commands"];
/// Hotkeys the PoE 1 app did not have when the old PoE 2 app was around: nothing they could differ from.
const GAME2_ACTIONS: [&str; 3] = ["runes", "price-reader", "price-reader-watch"];
const UNINSTALL_TIMEOUT: Duration = Duration::from_secs(20);

/// Dev and test builds leave the user's installed apps alone; a build made to test the takeover has the
/// names of throwaway apps compiled in (`TAKEOVER_TEST`).
pub fn allowed(identifier: &str) -> bool {
    TAKEOVER_TEST || !(cfg!(debug_assertions) || identifier.ends_with(DEV_IDENTIFIER_SUFFIX))
}

fn uninstall_key() -> String {
    format!(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{OLD_GAME2_PRODUCT}")
}

/// Folder of the old app, only when its registry entry really points at that app.
fn old_dir() -> Option<PathBuf> {
    let key = windows_registry::CURRENT_USER.open(uninstall_key()).ok()?;
    let location = key.get_string("InstallLocation").ok()?;
    let dir = PathBuf::from(location.trim_matches('"'));
    (dir.file_name()? == OLD_GAME2_PRODUCT && dir.join("uninstall.exe").exists()).then_some(dir)
}

/// Closes the processes of exactly this exe file, as the installer does.
fn close(exe: &Path) -> Result<(), u32> {
    unsafe {
        let mut session = 0u32;
        let mut name = [0u16; 64];
        let started = RmStartSession(&mut session, None, PWSTR(name.as_mut_ptr()));
        if started.0 != 0 {
            return Err(started.0);
        }
        let file = HSTRING::from(exe.as_os_str());
        let mut result = RmRegisterResources(session, Some(&[PCWSTR(file.as_ptr())]), None, None);
        if result.0 == 0 {
            result = RmShutdown(session, RmForceShutdown.0 as u32, None);
        }
        let _ = RmEndSession(session);
        if result.0 == 0 { Ok(()) } else { Err(result.0) }
    }
}

fn read_object(path: &Path) -> Option<Map<String, Value>> {
    let text = std::fs::read(path).ok()?;
    match serde_json::from_slice(&text).ok()? {
        Value::Object(object) => Some(object),
        _ => None,
    }
}

/// The settings file with the old PoE 2 app's settings in it as PoE 2's. What both games share stays as PoE 1
/// has it; hotkeys and commands that differ become PoE 2's own. Without PoE 1 settings everything is PoE 2's.
fn import(mut file: Map<String, Value>, old: &Map<String, Value>) -> Map<String, Value> {
    let (mut shared, mut own): (Map<_, _>, Map<_, _>) =
        old.clone().into_iter().partition(|(key, _)| COMMON_KEYS.contains(&key.as_str()));
    // The shared part this file has: the joint format's, else the one of the old PoE 1 settings.
    let current = ["common", "settings"].iter().find_map(|key| file.get(*key)?.as_object());
    let Some(current) = current else {
        file.insert("common".into(), Value::Object(shared));
        file.insert("poe2".into(), Value::Object(own));
        file.insert(LAST_GAME_KEY.into(), json!("poe2"));
        return file;
    };
    let mut common: Map<String, Value> =
        current.iter().filter(|(key, _)| COMMON_KEYS.contains(&key.as_str())).map(|(k, v)| (k.clone(), v.clone())).collect();

    if let Some(Value::Object(theirs)) = shared.remove("hotkeys") {
        let ours = common.entry("hotkeys").or_insert_with(|| json!({}));
        let mut overrides = Map::new();
        if let Some(ours) = ours.as_object_mut() {
            for (action, hotkey) in theirs {
                if GAME2_ACTIONS.contains(&action.as_str()) {
                    ours.insert(action, hotkey);
                } else if ours.get(&action) != Some(&hotkey) {
                    overrides.insert(action, hotkey);
                }
            }
        }
        if !overrides.is_empty() {
            own.insert("hotkeyOverrides".into(), Value::Object(overrides));
        }
    }
    if let Some(theirs) = shared.remove("commands").filter(Value::is_array)
        && common.get("commands") != Some(&theirs)
    {
        own.insert("commandsOverride".into(), theirs);
    }
    file.insert("common".into(), Value::Object(common));
    file.insert("poe2".into(), Value::Object(own));
    file
}

/// Imports the old app's settings once. Ok(false): nothing to import.
fn import_settings(own_file: &Path, old_file: &Path) -> std::io::Result<bool> {
    let current = read_object(own_file);
    if current.is_none() && own_file.exists() {
        // Unreadable: the page falls back to the defaults, as before; nothing is written over it here.
        return Ok(false);
    }
    let current = current.unwrap_or_default();
    if current.contains_key("poe2") {
        return Ok(false);
    }
    let Some(old) = read_object(old_file).and_then(|file| file.get("settings")?.as_object().cloned()) else {
        return Ok(false);
    };
    let text = serde_json::to_vec_pretty(&import(current, &old))?;
    if let Some(dir) = own_file.parent() {
        std::fs::create_dir_all(dir)?;
    }
    // Whole or not at all: a crash here must not leave half a file.
    let draft = own_file.with_extension("import");
    std::fs::write(&draft, text)?;
    std::fs::rename(&draft, own_file)?;
    Ok(true)
}

/// What `prepare` found, for `finish`; its lines go to the log once there is one.
pub struct Takeover {
    old: Option<PathBuf>,
    pub notes: Vec<String>,
}

/// Before the windows exist (their pages read the settings): closes the old app and imports its settings.
/// `None` when the app may not do this (`allowed`) or cannot tell where the settings are.
pub fn prepare(identifier: &str) -> Option<Takeover> {
    if !allowed(identifier) {
        return None;
    }
    let data = PathBuf::from(std::env::var_os("APPDATA")?);
    let mut notes = Vec::new();
    let mut old = old_dir();
    if let Some(dir) = &old
        && let Err(code) = close(&dir.join(OLD_GAME2_EXE))
    {
        notes.push(format!("Closing the old {OLD_GAME2_PRODUCT} failed: {code}"));
    }
    let old_file = data.join(OLD_GAME2_IDENTIFIER).join(SETTINGS_FILE);
    match import_settings(&data.join(identifier).join(SETTINGS_FILE), &old_file) {
        Ok(true) => notes.push(format!("Settings of {OLD_GAME2_PRODUCT} imported")),
        Ok(false) => {}
        Err(e) => {
            // Its settings are not safe here yet: it stays installed, the next start tries again.
            notes.push(format!("Importing the settings of {OLD_GAME2_PRODUCT} failed: {e}"));
            old = None;
        }
    }
    Some(Takeover { old, notes })
}

/// Uninstalls the old app; call off the main thread, after the shortcuts moved.
pub fn finish(takeover: &Takeover) {
    let Some(dir) = &takeover.old else {
        return;
    };
    if let Err(e) = std::process::Command::new(dir.join("uninstall.exe")).arg("/S").status() {
        log::warn!("The uninstaller of {OLD_GAME2_PRODUCT} did not start: {e}");
        return;
    }
    // It copies itself to the temp folder and returns at once; its registry entry goes last.
    let started = Instant::now();
    while windows_registry::CURRENT_USER.open(uninstall_key()).is_ok() {
        if started.elapsed() > UNINSTALL_TIMEOUT {
            log::warn!("{OLD_GAME2_PRODUCT} is still installed: the next start tries again");
            return;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    log::info!("{OLD_GAME2_PRODUCT} uninstalled in {} ms", started.elapsed().as_millis());
}

#[cfg(test)]
mod tests {
    use super::*;

    fn object(value: Value) -> Map<String, Value> {
        value.as_object().unwrap().clone()
    }

    fn old() -> Map<String, Value> {
        object(json!({
            "configVersion": 5, "leagueId": "L2", "theme": "graphite", "uiLanguage": "uk", "runes": { "opacity": 0.5 },
            "hotkeys": { "price-check": "Alt+KeyD", "item-check": "Alt+KeyE", "runes": "Alt+KeyR" },
            "commands": [{ "text": "/hideout", "hotkey": "F5", "send": true }],
        }))
    }

    #[test]
    fn only_poe2_everything_is_its() {
        let file = import(Map::new(), &old());
        assert_eq!(file["lastGame"], "poe2");
        assert_eq!(file["common"]["theme"], "graphite");
        assert_eq!(file["common"]["hotkeys"]["price-check"], "Alt+KeyD");
        assert_eq!(file["poe2"], json!({ "configVersion": 5, "leagueId": "L2", "runes": { "opacity": 0.5 } }));
    }

    #[test]
    fn poe1_settings_stay_and_differences_become_poe2s_own() {
        let one = json!({
            "configVersion": 3, "leagueId": "L1", "theme": "game", "uiLanguage": "en",
            "hotkeys": { "price-check": "Ctrl+KeyD", "item-check": "Alt+KeyE" },
            "commands": [{ "text": "/hideout", "hotkey": "F5", "send": true }],
        });
        let file = import(object(json!({ "settings": one })), &old());
        assert_eq!(file["settings"], one, "the old PoE 1 settings are untouched");
        assert_eq!(file["common"]["theme"], "game");
        assert_eq!(file["common"]["hotkeys"], json!({ "price-check": "Ctrl+KeyD", "item-check": "Alt+KeyE", "runes": "Alt+KeyR" }));
        assert_eq!(file["poe2"]["hotkeyOverrides"], json!({ "price-check": "Alt+KeyD" }));
        assert!(file["poe2"].get("commandsOverride").is_none(), "the same commands stay shared");
        assert!(file.get("lastGame").is_none());
        assert!(file["common"].get("leagueId").is_none());
    }

    #[test]
    fn other_commands_become_poe2s_own() {
        let file = import(object(json!({ "common": { "commands": [], "hotkeys": {} }, "poe1": {} })), &old());
        assert_eq!(file["poe2"]["commandsOverride"][0]["text"], "/hideout");
        // An action the shared part does not name has PoE 1's default there: PoE 2's is its own.
        assert_eq!(file["poe2"]["hotkeyOverrides"]["item-check"], "Alt+KeyE");
    }

    #[test]
    fn imports_once_and_never_over_a_file_it_cannot_read() {
        let dir = std::env::temp_dir().join(format!("poe-takeover-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (own, theirs) = (dir.join("new").join("settings.json"), dir.join("old.json"));
        assert!(!import_settings(&own, &theirs).unwrap(), "no old app");
        std::fs::write(&theirs, "{ damaged").unwrap();
        assert!(!import_settings(&own, &theirs).unwrap());
        assert!(!own.exists());
        std::fs::write(&theirs, json!({ "settings": old() }).to_string()).unwrap();
        assert!(import_settings(&own, &theirs).unwrap());
        let mut file = read_object(&own).unwrap();
        file["poe2"]["leagueId"] = json!("CHANGED");
        std::fs::write(&own, Value::Object(file).to_string()).unwrap();
        assert!(!import_settings(&own, &theirs).unwrap(), "the second start changes nothing");
        assert_eq!(read_object(&own).unwrap()["poe2"]["leagueId"], "CHANGED");
        std::fs::write(&own, "{ damaged").unwrap();
        assert!(!import_settings(&own, &theirs).unwrap());
        assert_eq!(std::fs::read_to_string(&own).unwrap(), "{ damaged");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn dev_and_test_builds_leave_the_installed_apps_alone() {
        assert!(!allowed("com.artemna.poe-trade-overlay.trial.dev"));
        // Unit tests are debug builds.
        assert!(!allowed("com.artemna.poe-trade-overlay"));
    }
}
