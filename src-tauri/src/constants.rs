//! Static, tunable values of the Rust side in one place.
//! TypeScript counterparts live in `src/app/constants.ts`.

use std::time::Duration;

use crate::platform::vk;

/// Exact title of the game window until the settings arrive (`set_host_config`).
/// Override with the `ENV_GAME_TITLE` variable, which then wins over the settings.
pub const DEFAULT_GAME_TITLE: &str = "Path of Exile";
pub const DEFAULT_GAME2_TITLE: &str = "Path of Exile 2";

/// Dev: any window can stand in for the game (e.g. Notepad with item text).
pub const ENV_GAME_TITLE: &str = "POE_GAME_TITLE";
pub const ENV_GAME2_TITLE: &str = "POE_GAME2_TITLE";
/// Dev: `=1` keeps the popup open when the game loses focus (needed for screenshots).
pub const ENV_KEEP_POPUP: &str = "POE_KEEP_POPUP";
/// Debug builds only: the folder a test on a hidden desktop drives the app through (`test_instance.rs`).
pub const ENV_TEST_DIR: &str = "POE_TEST_DIR";
pub const TEST_COMMANDS_PERIOD: Duration = Duration::from_millis(30);

/// Dev, debug builds only: `=1` makes a test instance for a hidden desktop (`platform::is_test_instance`),
/// driven by the PoE 2 checks: `ENV_TEST_TRIGGER` is a file of commands (`poe2/test_trigger.rs`).
pub const ENV_TEST_INSTANCE: &str = "POE_TEST_INSTANCE";
pub const ENV_TEST_TRIGGER: &str = "POE_TEST_TRIGGER";
pub const TEST_TRIGGER_PERIOD: Duration = Duration::from_millis(50);

/// Debug builds must run under the dev identifier (`npm run dev`, `tauri.dev.conf.json`), so their
/// settings file, WebView data and log never touch those of an installed release.
pub const DEV_IDENTIFIER_SUFFIX: &str = ".dev";

/// The settings file the pages keep (`SETTINGS_FILE` in constants.ts) and its key for the game played last.
pub const SETTINGS_FILE: &str = "settings.json";
pub const LAST_GAME_KEY: &str = "lastGame";
/// A hotkey pressed while the popup's page still loads (the app starts, the other game came to the front)
/// waits for it this long.
pub const PAGE_READY_WAIT: Duration = Duration::from_secs(8);
pub const PAGE_READY_STEP: Duration = Duration::from_millis(20);

/// Built-in browser: created on first use; trade requests run inside its page.
pub const BROWSER_WINDOW: &str = "browser";
/// The trade sites the browser may be on and make requests for: the page has to be
/// on the request's host to send it with its cookies. The game language picks one (ru for Russian).
pub const BROWSER_HOSTS: [&str; 2] = ["www.pathofexile.com", "ru.pathofexile.com"];
/// Until the settings tell the game language's site (`set_trade_host`).
pub const DEFAULT_TRADE_HOST: &str = "www.pathofexile.com";
/// Title of the built-in browser window.
pub const BROWSER_TITLE: &str = "pathofexile.com — Price of Exile";
pub const BROWSER_WIDTH_LOGICAL: f64 = 1100.0;
pub const BROWSER_HEIGHT_LOGICAL: f64 = 800.0;
/// Global of the page where request results wait to be collected.
pub const BROWSER_REPLIES_GLOBAL: &str = "__poeTradeOverlayReplies";
/// Request paths in the log are cut to this length (fetch URLs carry long id lists).
pub const BROWSER_LOG_URL_CHARS: usize = 80;
/// A failed trade request's message in the log is cut to this length.
pub const TRADE_LOG_ERROR_CHARS: usize = 120;
/// How often we look for a result in the page.
pub const BROWSER_POLL_DELAY: Duration = Duration::from_millis(25);
pub const BROWSER_LOAD_TIMEOUT: Duration = Duration::from_secs(20);
pub const BROWSER_REQUEST_TIMEOUT: Duration = Duration::from_secs(30);

/// Updates (`updates.rs`). The release files on the SourceForge mirror: `<this>/v<version>/<file>`
/// (tools/publish-mirror.sh puts them there), and on GitHub, when `latest.json` came from the mirror.
/// The `latest.json` addresses themselves are in tauri.conf.json (`plugins.updater.endpoints`).
pub const UPDATE_MIRROR: &str = "https://downloads.sourceforge.net/project/price-of-exile";
pub const UPDATE_GITHUB: &str = "https://github.com/ArtemNA/price-of-exile/releases/download";
/// An address that has not answered with `latest.json` by then is skipped.
pub const UPDATE_CHECK_TIMEOUT: Duration = Duration::from_secs(10);
/// A download is looked at this often: one that brought less than `UPDATE_FAIR_PROGRESS` bytes (25 KB/s)
/// goes on from the next place, so a dead one costs this long and a throttled one does not take hours.
/// When every place is that slow, one that brings at least `UPDATE_MIN_PROGRESS` is waited for
/// (more than the 16-20 KB after which some networks cut a blocked download: that one is dead).
pub const UPDATE_STALL: Duration = Duration::from_secs(10);
pub const UPDATE_FAIR_PROGRESS: u64 = 256 * 1024;
pub const UPDATE_MIN_PROGRESS: u64 = 32 * 1024;
/// Debug builds only: a test's own `latest.json` addresses (split by spaces), mirror and public key.
pub const ENV_TEST_UPDATE_FEEDS: &str = "POE_TEST_UPDATE_FEEDS";
pub const ENV_TEST_UPDATE_MIRROR: &str = "POE_TEST_UPDATE_MIRROR";
pub const ENV_TEST_UPDATE_KEY: &str = "POE_TEST_UPDATE_KEY";

/// Log file size before it is started over (only the latest file is kept).
pub const LOG_MAX_BYTES: u128 = 2 * 1024 * 1024;
pub const TRAY_ID: &str = "main";
/// The NSIS installer puts this next to the exe; without it the exe is the portable build.
pub const INSTALLER_UNINSTALLER: &str = "uninstall.exe";
/// Before 0.1.2 the app was "PoE Trade Overlay" and installed into its own folder, so an update
/// to Price of Exile left the Start menu and desktop shortcuts on the old exe.
/// Shortcuts with these names that start these exes are moved to the current one.
pub const OLD_SHORTCUTS: [(&str, &str); 2] = [("PoE Trade Overlay.lnk", "poe-trade-overlay.exe"), (OLD_GAME2_SHORTCUT, OLD_GAME2_EXE)];
pub const SHORTCUT_FILE: &str = if TAKEOVER_TEST { "ZZ Trial One.lnk" } else { "Price of Exile.lnk" };

/// A build that tests the takeover (`takeover.rs`, tools/takeover.ps1): it knows only the throwaway apps'
/// names, so it cannot touch the real ones. Set when compiling, so no environment can turn it on later.
pub const TAKEOVER_TEST: bool = option_env!("POE_TAKEOVER_TEST").is_some();
/// The separate PoE 2 app before the joint one.
pub const OLD_GAME2_PRODUCT: &str = if TAKEOVER_TEST { "ZZ Trial Two" } else { "Price of Exile 2" };
pub const OLD_GAME2_EXE: &str = if TAKEOVER_TEST { "zz-trial-two.exe" } else { "price-of-exile-2.exe" };
pub const OLD_GAME2_SHORTCUT: &str = if TAKEOVER_TEST { "ZZ Trial Two.lnk" } else { "Price of Exile 2.lnk" };
pub const OLD_GAME2_IDENTIFIER: &str = if TAKEOVER_TEST { "com.artemna.zz-merge-trial.two" } else { "com.artemna.price-of-exile-2" };
/// Start message in the screen corner: label, gap to the work area edge, how long it stays.
pub const TOAST_WINDOW: &str = "toast";
pub const TOAST_MARGIN_LOGICAL: f64 = 16.0;
pub const TOAST_DURATION: Duration = Duration::from_millis(4500);
/// A found update stays longer: it asks for a click.
pub const TOAST_UPDATE_DURATION: Duration = Duration::from_secs(12);
/// Event to the toast page: what to show (the start message or an update).
pub const TOAST_MESSAGE_EVENT: &str = "toast-message";
/// The settings page asks for the start message while the toast window may not exist yet (a
/// release build loads the page faster than the windows are created): wait for it this long.
pub const TOAST_WAIT: Duration = Duration::from_secs(5);
pub const TOAST_WAIT_STEP: Duration = Duration::from_millis(50);

/// Window labels, as declared in `tauri.conf.json`.
pub const MAIN_WINDOW: &str = "main";
pub const POPUP_WINDOW: &str = "popup";
/// The card of a listed item beside the popup (`card.rs`): label, width, event to its page.
pub const CARD_WINDOW: &str = "card";
pub const CARD_WIDTH_LOGICAL: f64 = 460.0;
pub const CARD_EVENT: &str = "listing-card";
/// Awakened PoE Trade's settings, under %APPDATA%: read for the import buttons (stash search, map check).
pub const APT_CONFIG_PATH: &str = "awakened-poe-trade/apt-data/config.json";
/// Exiled Exchange 2's, for the same in PoE 2.
pub const EE2_CONFIG_PATH: &str = "exiled-exchange-2/apt-data/config.json";

/// The Expedition rune tier overlay (`runes.rs`): built when it is turned on, destroyed when
/// turned off, so it costs nothing while off. Size in logical pixels; in move mode it is taller by
/// the row of buttons. By default it stands at the game's right edge, this share of the game
/// height below its top (the price reader of the Expedition panel goes to the left).
pub const RUNES_WINDOW: &str = "runes";
pub const RUNES_WIDTH_LOGICAL: f64 = 236.0;
pub const RUNES_HEIGHT_LOGICAL: f64 = 240.0;
pub const RUNES_MOVE_EXTRA_LOGICAL: f64 = 34.0;
pub const RUNES_MARGIN_LOGICAL: f64 = 24.0;
pub const RUNES_TOP_RATIO: f64 = 0.5;

/// The Expedition price reader (`reader.rs`): its window of prices, built on the first read; where
/// the "Runeshape Combinations" panel stands (left, top, right, bottom: left and right as shares of
/// the game height from its left edge, top and bottom as shares of its height; measured on 16:9
/// pictures of the panel); how much the picture is enlarged before the OCR; the price column's width.
pub const READER_WINDOW: &str = "reader";
pub const READER_REGION: [f64; 4] = [0.03, 0.09, 0.56, 0.70];
/// 2× (2026-12-15, 8 pictures, release build): OCR about half the time of 3× (77–112 ms against
/// 107–208 ms); its slips ("Cemcutter's", "гуна") are left to the name matcher.
pub const READER_SCALE: u32 = 2;
pub const READER_LABEL_WIDTH_LOGICAL: f64 = 190.0;
/// While prices show, the panel's area is looked at this often; once less than READER_OPEN_SHARE of
/// its points look as when it was read (within READER_SAME_LEVEL, 0..255), twice in a row, it closed
/// and the prices hide. By picture, not brightness: a light map kept the prices on screen
/// (2026-12-22, 9 pictures: an open panel 100%, the game elsewhere on the screen at most 33%).
pub const READER_WATCH_PERIOD: Duration = Duration::from_millis(400);
pub const READER_SAME_LEVEL: u8 = 12;
pub const READER_OPEN_SHARE: f64 = 0.5;
/// Watch mode: how often the panel's area is looked at (one BitBlt of it: ~6 ms measured on a
/// 570×660 area); frames whose mean difference is below READER_STILL_DIFF (0..255) count as the
/// same; an area darker than READER_MIN_BRIGHTNESS holds no panel (the parchment is light).
pub const READER_LIVE_PERIOD: Duration = Duration::from_millis(300);
pub const READER_STILL_DIFF: f64 = 4.0;
pub const READER_MIN_BRIGHTNESS: f64 = 70.0;
/// Watch mode, once the panel was read: only its columns are looked at, found as a run of light
/// columns covering at least this share of the region, widened by this margin (px) on each side.
pub const READER_PANEL_MIN_SHARE: f64 = 0.4;
pub const READER_PANEL_MARGIN: i32 = 12;
/// ...and only after a read with at least this many lines (two once came from a light scene).
pub const READER_PANEL_MIN_LINES: usize = 3;
/// Watch mode writes what it cost into the log this often (looks, reads, their times, how busy).
pub const READER_STATS_PERIOD: Duration = Duration::from_secs(60);
pub const READER_STATS_PERIOD_TEST: Duration = Duration::from_secs(5);

/// The Ritual window ("Favours"), read by the price reader too (`ritual.rs`): its grid of cells, a
/// cell's side and the grid's top as shares of the game height (measured on two whole pictures of the
/// game, 2026-12-30).
pub const RITUAL_COLUMNS: usize = 12;
pub const RITUAL_ROWS: usize = 10;
pub const RITUAL_CELL: f64 = 0.04877;
pub const RITUAL_TOP: f64 = 0.2475;
/// The grid's lines are lighter than the cells beside them by this many levels (0..255) along at least this
/// share of their length, and this share of the lines must be seen (items hide some).
pub const RITUAL_LINE_CONTRAST: f32 = 4.0;
pub const RITUAL_LINE_SHARE: f32 = 0.4;
pub const RITUAL_LINES_SEEN: f64 = 0.6;
/// The least likeness (1: the same picture) to name an item, and for one of a single cell, where
/// different icons look more alike.
pub const RITUAL_MIN_SCORE: f32 = 0.7;
pub const RITUAL_MIN_SCORE_CELL: f32 = 0.78;
/// Icons whose likeness comes this near the best one's may be it too. More in grey (an item that costs
/// more tribute than there is): omens of a kind differ in their colour only.
pub const RITUAL_CLOSE_CALL: f32 = 0.008;
pub const RITUAL_CLOSE_CALL_GREY: f32 = 0.03;
/// How far ahead a greyed omen must be of one like it to be sure, as a part of all they differ by.
pub const RITUAL_SURE_LEAD: f32 = 0.2;
/// The least likeness of a round spot to a socket, for the parts of an item it hides to be left out (PoE 1).
pub const RITUAL_SOCKET: f32 = 0.38;
/// The least likeness to read a digit of a stack's count, the first and a later one. Where a later one is
/// less like, but more than this, the number is left unread.
pub const RITUAL_DIGIT_FIRST: f32 = 0.75;
pub const RITUAL_DIGIT_NEXT: f32 = 0.78;
pub const RITUAL_DIGIT_DOUBT: f32 = 0.69;
pub const RITUAL_DIGIT_AFTER_1: f32 = 0.5;
/// A first digit less like than this is no number at all.
pub const RITUAL_DIGIT_NONE: f32 = 0.66;
/// While its prices show: with less than this share of the lines seen at first the window closed (a
/// tooltip hides some); with nearly all of them there, a changed item means other items are offered.
pub const RITUAL_OPEN_LINES: f32 = 0.35;
pub const RITUAL_UNCOVERED_LINES: f32 = 0.9;
/// An item with less than this share of its points as before is another one (the same: 1; another omen in its
/// place or an empty cell: 0.91 at most, however much its price covers).
pub const RITUAL_SAME_SHARE: f64 = 0.93;
/// Darker points (0..255) tell nothing: an empty cell is as dark.
pub const RITUAL_DARK: u8 = 20;
/// The same for an item under the mouse, whose background the game lights (by about 12), and how far its points may differ.
pub const RITUAL_LIT: u8 = 50;
pub const RITUAL_LIT_LEVEL: u8 = 25;
/// Fewer points than this left of an item tell nothing either.
pub const RITUAL_LEAST_POINTS: u32 = 24;
/// Read again this many times in a row, each this soon after the last, with the same items every time: the picture
/// moves by itself.
pub const RITUAL_RESTLESS_READS: u32 = 3;
pub const RITUAL_RESTLESS_PERIOD: Duration = Duration::from_secs(12);
/// Taken for that this long.
pub const RITUAL_RESTLESS_FOR: Duration = Duration::from_secs(60);
/// More lines than this many times those seen when it was read: a tooltip hid some then.
pub const RITUAL_MORE_LINES: f32 = 1.08;
/// Looks in a row (`READER_WATCH_PERIOD`) before items that may be under a tooltip are taken for others.
pub const RITUAL_UNSURE_LOOKS: u32 = 10;
/// Tries to read the window again: a tooltip over it goes sooner or later.
pub const RITUAL_REREADS: u32 = 20;
/// The prices are off the screen this long before the window is read again.
pub const RITUAL_REREAD_DELAY: Duration = Duration::from_millis(120);

/// Width of the game's side panels (stash, inventory) as a share of the game height, for
/// "opposite the cursor": as in Path of Exile until measured in PoE2.
pub const POE_PANEL_WIDTH_RATIO: f64 = 986.0 / 1600.0;

/// Price check window size in logical pixels (shrinks to fit a smaller game window).
pub const POPUP_WIDTH_LOGICAL: f64 = 960.0;
pub const POPUP_HEIGHT_LOGICAL: f64 = 590.0;
/// Item check window size in logical pixels; it is vertically centred on the game.
pub const ITEM_CHECK_WIDTH_LOGICAL: f64 = 380.0;
pub const ITEM_CHECK_HEIGHT_LOGICAL: f64 = 330.0;
/// Stash search panel size in logical pixels until the page fits it; centred on the game,
/// between the stash and the inventory.
pub const STASH_PANEL_WIDTH_LOGICAL: f64 = 360.0;
pub const STASH_PANEL_HEIGHT_LOGICAL: f64 = 300.0;
/// After the popup moved to a monitor with another scale, Windows resizes it for that scale:
/// set its place once more after this delay.
pub const DPI_REPOSITION_DELAY: Duration = Duration::from_millis(80);
/// Gap between the popup and the game window edge, logical pixels.
pub const POPUP_MARGIN_LOGICAL: f64 = 24.0;
/// The popup's top edge sits this share of the game height below the game's top.
pub const POPUP_TOP_RATIO: f64 = 0.1;

/// A theme whose price check is as tall as the game asks this height or more (the page's
/// PRICE_CHECK_FULL_HEIGHT); any other asked height keeps the top above.
pub const PRICE_CHECK_FULL_HEIGHT_LOGICAL: f64 = 100_000.0;

/// Chat commands (APT `text-box.ts`): the last whisper partner, at the start or end of a command.
pub const CHAT_PLACEHOLDER_LAST: &str = "@last";
/// First characters the game clears the chat input for by itself: global, party, whisper,
/// trade, guild channels and commands.
pub const CHAT_AUTO_CLEAR: [char; 6] = ['#', '%', '@', '$', '&', '/'];

/// The clipboard is put back this long after a stash search pasted into the game (APT `RESTORE_AFTER`).
pub const CLIPBOARD_RESTORE_AFTER: Duration = Duration::from_millis(120);
/// Wait for the game to have the keyboard again after the popup gave it back, before typing into it.
pub const STASH_SEARCH_FOCUS_DELAY: Duration = Duration::from_millis(60);

/// Clipboard polling after Ctrl+C (APT `HostClipboard`: 48 ms × up to 500 ms).
pub const CLIPBOARD_POLL_DELAY: Duration = Duration::from_millis(48);
pub const CLIPBOARD_POLL_LIMIT: Duration = Duration::from_millis(500);

/// How often (4× a second: one GetForegroundWindow and one GetWindowText) the foreground watchdog compares the window in front with what the app believes
/// (a missed foreground event or a hotkey another app held left the price check dead until the next alt-tab).
pub const FOREGROUND_WATCHDOG_PERIOD: Duration = Duration::from_millis(250);

/// Second attempt to give the keyboard back to the game if the first one was intercepted.
pub const FOCUS_RETRY_DELAY: Duration = Duration::from_millis(150);
/// How long the popup window stays after its page was told to blank (about three frames).
pub const HIDE_AFTER_BLANK: Duration = Duration::from_millis(50);

/// Clipboard text is item text when it starts with one of these, per game language (APT `HostClipboard.ts`).
pub const POE1_ITEM_FIRST_LINES: &[&str] = &["Item Class: ", "Класс предмета: "];
/// In PoE 2 uncut gems start with the rarity, not the item class (EE2 `HostClipboard.ts`).
pub const POE2_ITEM_FIRST_LINES: &[&str] = &["Item Class: ", "Rarity: ", "Класс предмета: ", "Редкость: "];

/// PoE2 copies the advanced item descriptions (mod headers, tiers) only while their key is held
/// with Ctrl+C. The key is read from the game config (EE2 `GameConfig.ts`), relative to the
/// user's Documents folder; Alt (Ctrl+Alt+C) when the file or the action is missing.
pub const GAME_CONFIG_FILE: &str = r"My Games\Path of Exile 2\poe2_production_Config.ini";
pub const GAME_CONFIG_SECTION: &str = "ACTION_KEYS";
pub const ADVANCED_DESCRIPTIONS_ACTION: &str = "show_advanced_item_descriptions";
pub const DEFAULT_ADVANCED_DESCRIPTIONS_KEYS: &[u16] = &[vk::MENU];
/// Advanced descriptions keys the settings may set instead of the game config's, for players whose
/// config cannot be read (`set_host_config` `copy_key`; `COPY_KEY_OVERRIDES` in `constants.ts`).
pub const COPY_KEY_OVERRIDES: [(&str, u16); 3] = [
    ("Alt", vk::MENU),
    ("Shift", vk::SHIFT),
    ("Ctrl", vk::CONTROL),
];
/// The modifiers of the copy keys are released this long after C (EE2: "Game was dropping the
/// release inputs").
pub const COPY_RELEASE_DELAY: Duration = Duration::from_millis(10);

