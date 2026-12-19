//! Updates from GitHub Releases with a mirror. The updater plugin takes a list of `latest.json`
//! addresses, but the installer only from the one address inside it, with no limit on a download that
//! stands still; where GitHub opens and its files do not load, an update hung there forever. Here the
//! addresses are asked one by one, each for a short time, and the installer comes from the next place
//! when its data stops coming. A mirror cannot replace it: its signature is checked either way.

use std::future::Future;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use tauri::{AppHandle, Url};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::constants::{
    ENV_TEST_UPDATE_FEEDS, ENV_TEST_UPDATE_KEY, ENV_TEST_UPDATE_MIRROR, UPDATE_CHECK_TIMEOUT, UPDATE_FAIR_PROGRESS, UPDATE_GITHUB,
    UPDATE_MIN_PROGRESS, UPDATE_MIRROR, UPDATE_STALL,
};
use crate::log_to_ui;

/// The update found by the last check.
static FOUND: Mutex<Option<Update>> = Mutex::new(None);

/// The `latest.json` addresses of tauri.conf.json, the main one first.
fn endpoints(app: &AppHandle) -> Vec<Url> {
    if let Some(list) = test_value(ENV_TEST_UPDATE_FEEDS) {
        return list.split(' ').filter_map(|url| url.parse().ok()).collect();
    }
    let config = app.config().plugins.0.get("updater").and_then(|updater| updater.get("endpoints"));
    let list = config.and_then(|list| list.as_array()).cloned().unwrap_or_default();
    list.iter().filter_map(|url| url.as_str()?.parse().ok()).collect()
}

/// A test's own addresses and key; None in a release, whatever the environment says.
fn test_value(name: &str) -> Option<String> {
    if cfg!(debug_assertions) { std::env::var(name).ok() } else { None }
}

fn mirror() -> String {
    test_value(ENV_TEST_UPDATE_MIRROR).unwrap_or_else(|| UPDATE_MIRROR.into())
}

/// Where the installer can be had: the address in `latest.json`, then the same file elsewhere.
fn sources(named: &Url, version: &str) -> Vec<Url> {
    let file = named.path_segments().and_then(|mut parts| parts.next_back()).unwrap_or_default();
    let elsewhere = [mirror(), UPDATE_GITHUB.into()].into_iter().filter_map(|base| format!("{base}/v{version}/{file}").parse::<Url>().ok());
    let mut all = vec![named.clone()];
    for url in elsewhere {
        if url.host_str() != named.host_str() {
            all.push(url);
        }
    }
    all
}

/// Why a download was given up.
#[derive(Debug, PartialEq)]
struct GivenUp {
    reason: String,
    /// It did bring data to the end, only slowly: worth waiting for when nothing is faster.
    slow: bool,
}

impl From<String> for GivenUp {
    fn from(reason: String) -> Self {
        Self { reason, slow: false }
    }
}

/// `work`, given up when `received` grew by less than `min` within `window`.
async fn while_moving<T>(work: impl Future<Output = Result<T, String>>, received: &AtomicU64, window: Duration, min: u64) -> Result<T, GivenUp> {
    tokio::pin!(work);
    let mut before = received.load(Ordering::Relaxed);
    loop {
        match tokio::time::timeout(window, &mut work).await {
            Ok(result) => return result.map_err(GivenUp::from),
            Err(_) => {
                let now = received.load(Ordering::Relaxed);
                if now - before < min {
                    let slow = now - before >= UPDATE_MIN_PROGRESS.min(min);
                    let what = if slow { "too slow" } else { "stopped" };
                    return Err(GivenUp { reason: format!("{what} at {now} bytes"), slow });
                }
                before = now;
            }
        }
    }
}

fn host(url: &Url) -> &str {
    url.host_str().unwrap_or("?")
}

/// The newer version, if the first address that answers names one.
pub async fn check(app: &AppHandle) -> Result<Option<String>, String> {
    let mut first_error = None;
    for endpoint in endpoints(app) {
        match check_at(app, endpoint.clone()).await {
            Ok(found) => {
                let version = found.as_ref().map(|update| update.version.clone());
                *FOUND.lock().unwrap() = found;
                return Ok(version);
            }
            Err(e) => {
                log_to_ui(app, format!("Update check at {}: {e}", host(&endpoint)));
                first_error.get_or_insert(e);
            }
        }
    }
    Err(first_error.unwrap_or_else(|| "no update address".into()))
}

/// One address at a time: given all of them, the plugin stops at the first page that is not JSON.
async fn check_at(app: &AppHandle, endpoint: Url) -> Result<Option<Update>, String> {
    let builder = app.updater_builder().timeout(UPDATE_CHECK_TIMEOUT).endpoints(vec![endpoint]).map_err(|e| e.to_string())?;
    let builder = match test_value(ENV_TEST_UPDATE_KEY) {
        Some(key) => builder.pubkey(key),
        None => builder,
    };
    let found = builder.build().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?;
    Ok(found.map(|mut update| {
        // The check's limit would cut the whole download short on a slow line.
        update.timeout = None;
        update
    }))
}

/// The installer found by `check`, its signature verified, from the first place that delivers it.
pub async fn download(app: &AppHandle) -> Result<(Update, Vec<u8>), String> {
    let update = FOUND.lock().unwrap().clone().ok_or("no update found")?;
    first_fair(sources(&update.download_url, &update.version), |url, min| download_from(app.clone(), update.clone(), url, min)).await
}

/// `get` from the first place that keeps a fair speed. When none does (the player's own line is slow),
/// the ones that did bring data are waited for.
async fn first_fair<T, F: Future<Output = Result<T, GivenUp>>>(places: Vec<Url>, get: impl Fn(Url, u64) -> F) -> Result<T, String> {
    let mut slow = Vec::new();
    let mut errors = Vec::new();
    for url in places {
        match get(url.clone(), UPDATE_FAIR_PROGRESS).await {
            Ok(done) => return Ok(done),
            Err(e) if e.slow => slow.push(url),
            Err(e) => errors.push(format!("{}: {}", host(&url), e.reason)),
        }
    }
    for url in slow {
        match get(url.clone(), UPDATE_MIN_PROGRESS).await {
            Ok(done) => return Ok(done),
            Err(e) => errors.push(format!("{}: {}", host(&url), e.reason)),
        }
    }
    Err(errors.join("; "))
}

async fn download_from(app: AppHandle, mut update: Update, url: Url, min: u64) -> Result<(Update, Vec<u8>), GivenUp> {
    update.download_url = url.clone();
    let received = AtomicU64::new(0);
    let work = async {
        let count = |chunk: usize, _: Option<u64>| {
            received.fetch_add(chunk as u64, Ordering::Relaxed);
        };
        update.download(count, || {}).await.map_err(|e| e.to_string())
    };
    match while_moving(work, &received, UPDATE_STALL, min).await {
        Ok(bytes) => {
            log_to_ui(&app, format!("Update {} downloaded from {}: {} bytes", update.version, host(&url), bytes.len()));
            Ok((update, bytes))
        }
        Err(e) => {
            log_to_ui(&app, format!("Update download from {}: {}", host(&url), e.reason));
            Err(e)
        }
    }
}

/// Downloads and starts the installer, which closes the app.
pub async fn install(app: &AppHandle) -> Result<(), String> {
    let (update, bytes) = download(app).await?;
    update.install(bytes).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    const WINDOW: Duration = Duration::from_millis(40);

    fn run<T>(work: impl Future<Output = T>) -> T {
        tauri::async_runtime::block_on(work)
    }

    #[test]
    fn the_installer_is_looked_for_on_github_and_the_mirror() {
        let list = |url: &str| sources(&url.parse().unwrap(), "1.1.0").iter().map(Url::to_string).collect::<Vec<_>>();
        let github = format!("{UPDATE_GITHUB}/v1.1.0/App_1.1.0_x64-setup.exe");
        let mirror = format!("{UPDATE_MIRROR}/v1.1.0/App_1.1.0_x64-setup.exe");
        assert_eq!(list(&github), [github.clone(), mirror.clone()]);
        assert_eq!(list(&mirror), [mirror, github]);
    }

    #[test]
    fn a_download_that_stands_still_is_given_up() {
        let received = AtomicU64::new(16_384);
        let hangs = std::future::pending::<Result<(), String>>();
        assert_eq!(run(while_moving(hangs, &received, WINDOW, 10)), Err(GivenUp { reason: "stopped at 16384 bytes".into(), slow: false }));
    }

    #[test]
    fn a_slow_download_that_moves_is_waited_for() {
        let received = AtomicU64::new(0);
        let slow = async {
            for _ in 0..30 {
                tokio::time::sleep(Duration::from_millis(5)).await;
                received.fetch_add(100, Ordering::Relaxed);
            }
            Ok(7)
        };
        assert_eq!(run(while_moving(slow, &received, WINDOW, 10)), Ok(7));
    }

    #[test]
    fn a_trickle_counts_as_standing_still() {
        let received = AtomicU64::new(0);
        let trickle = async {
            loop {
                tokio::time::sleep(Duration::from_millis(5)).await;
                received.fetch_add(1, Ordering::Relaxed);
            }
        };
        assert!(run(while_moving::<()>(trickle, &received, WINDOW, 1000)).is_err_and(|e| !e.slow));
    }

    #[test]
    fn a_throttled_download_is_left_but_remembered_as_slow() {
        let received = AtomicU64::new(0);
        let throttled = async {
            loop {
                tokio::time::sleep(Duration::from_millis(5)).await;
                received.fetch_add(UPDATE_MIN_PROGRESS, Ordering::Relaxed);
            }
        };
        assert!(run(while_moving::<()>(throttled, &received, WINDOW, 1 << 30)).is_err_and(|e| e.slow));
    }

    /// The places asked, in order, when `a` and `b` behave as given: None delivers, Some(slow) gives up.
    fn asked(a: Option<bool>, b: Option<bool>) -> (Vec<String>, Result<(), String>) {
        let calls = Mutex::new(Vec::new());
        let places = ["https://a/f", "https://b/f"].map(|url| url.parse().unwrap()).to_vec();
        let result = run(first_fair(places, |url, min| {
            let patient = min == UPDATE_MIN_PROGRESS;
            calls.lock().unwrap().push(format!("{}{}", host(&url), if patient { " patient" } else { "" }));
            std::future::ready(match if host(&url) == "a" { a } else { b } {
                Some(slow) if !(slow && patient) => Err(GivenUp { reason: "no".into(), slow }),
                _ => Ok(()),
            })
        }));
        (calls.into_inner().unwrap(), result)
    }

    #[test]
    fn a_slow_place_is_left_for_the_next_and_waited_for_only_when_none_is_fair() {
        assert_eq!(asked(None, None), (vec!["a".into()], Ok(())));
        assert_eq!(asked(Some(true), None), (vec!["a".into(), "b".into()], Ok(())));
        assert_eq!(asked(Some(true), Some(false)), (vec!["a".into(), "b".into(), "a patient".into()], Ok(())));
        assert_eq!(asked(Some(false), Some(false)), (vec!["a".into(), "b".into()], Err("a: no; b: no".into())));
    }
}
