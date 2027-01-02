//! Pre-created hidden popup window, shown next to the game on demand without taking focus.

use tauri::{AppHandle, Emitter, Manager};

use crate::constants::{
    DPI_REPOSITION_DELAY, FOCUS_RETRY_DELAY, HIDE_AFTER_BLANK, ITEM_CHECK_HEIGHT_LOGICAL, ITEM_CHECK_WIDTH_LOGICAL,
    POE_PANEL_WIDTH_RATIO, POPUP_HEIGHT_LOGICAL, POPUP_MARGIN_LOGICAL, POPUP_TOP_RATIO,
    POPUP_WIDTH_LOGICAL, POPUP_WINDOW as LABEL, PRICE_CHECK_FULL_HEIGHT_LOGICAL,
    STASH_PANEL_HEIGHT_LOGICAL, STASH_PANEL_WIDTH_LOGICAL,
};
use crate::hotkeys::CheckTarget;
use crate::poe2::{reader, runes};
use crate::platform::{self, Point, Rect};
use crate::state::AppState;

/// Call once on startup, after the popup window exists.
pub fn init(app: &AppHandle) -> tauri::Result<()> {
    let window = app
        .get_webview_window(LABEL)
        .expect("popup window is declared in tauri.conf.json");
    let raw = window.hwnd()?.0 as platform::RawHwnd;
    platform::make_no_activate(raw);
    app.state::<AppState>().set_popup_hwnd(raw);

    let handle = app.clone();
    platform::watch_escape(move || {
        // Runs inside the keyboard hook: just post the work and return.
        log::info!("[focus] Esc pressed");
        let inner = handle.clone();
        let _ = handle.run_on_main_thread(move || hide(&inner, true));
    });

    let handle = app.clone();
    platform::watch_escape_pass(move || {
        log::info!("[focus] Esc pressed, hiding the price reader");
        let inner = handle.clone();
        let _ = handle.run_on_main_thread(move || reader::hide(&inner));
    });

    let handle = app.clone();
    platform::watch_moves(move || {
        // The game moved or changed size under the popup: it would hang in the wrong place.
        let state = handle.state::<AppState>();
        let Some(placement) = state.placement() else {
            return;
        };
        let now = state.game_hwnd().and_then(platform::client_rect);
        if state.popup_visible() && now.is_some_and(|rect| rect != placement.game) {
            log::info!("[focus] game window moved, hiding the popup");
            let inner = handle.clone();
            let _ = handle.run_on_main_thread(move || hide(&inner, true));
        }
    });

    let handle = app.clone();
    platform::watch_clicks(move |point| {
        // Runs inside the mouse hook: decide fast, post the work.
        let state = handle.state::<AppState>();
        if !clicked_outside_in_game(&state, point) {
            return false;
        }
        log::info!("[focus] click outside the popup");
        let inner = handle.clone();
        let _ = handle.run_on_main_thread(move || hide(&inner, true));
        true
    });
    Ok(())
}

/// A click into the game but not on the popup closes the popup and does not reach the game
/// (no walking to where the user clicked). Clicks on other windows pass as usual, and beside a pinned popup.
fn clicked_outside_in_game(state: &AppState, point: Point) -> bool {
    let Some(game) = state.game_hwnd() else {
        return false;
    };
    let inside = |rect: Option<Rect>| {
        rect.is_some_and(|r| {
            point.x >= r.x && point.x < r.x + r.width && point.y >= r.y && point.y < r.y + r.height
        })
    };
    state.popup_visible()
        && !state.popup_pinned()
        && platform::current_foreground().hwnd == game
        && inside(platform::client_rect(game))
        && !inside(platform::window_rect(state.popup_hwnd()))
}

/// Horizontally the popup is centred on the game (the default), or, like APT, sits next to the
/// game's side panel the item is in (inventory on the right → popup just left of it, stash on the
/// left → just right of it), within the game. The stash
/// search panel is always centred: the stash and the inventory are both open then. Vertically
/// the price check hangs from near the top, the smaller ones are centred (APT anchors them at 50 %).
/// `size` is in logical pixels: the target's default, or what the page asked for (`fit`).
/// `panel_ratio`: `POE_PANEL_WIDTH_RATIO`.
pub fn geometry(
    game: Rect,
    cursor: Point,
    scale: f64,
    target: CheckTarget,
    size: (f64, f64),
    centred: bool,
    panel_ratio: f64,
) -> Rect {
    let px = |logical: f64| (logical * scale).round() as i32;
    let (logical_width, logical_height) = size;
    let margin = px(POPUP_MARGIN_LOGICAL);
    let width = px(logical_width).min(game.width - 2 * margin).max(0);
    // A theme whose price check is as tall as the game: the whole game height, top to bottom,
    // without margins.
    let full_height =
        target == CheckTarget::PriceCheck && logical_height >= PRICE_CHECK_FULL_HEIGHT_LOGICAL;
    // Any other price check keeps its top and grows downwards only, down to the game's bottom
    // margin: moving the top up as it grew showed the page's old frame at the new place for a few
    // frames.
    let price_top = ((game.height as f64 * POPUP_TOP_RATIO).round() as i32).max(margin);
    let height = if full_height {
        game.height
    } else if target == CheckTarget::PriceCheck {
        px(logical_height)
            .min(game.height - margin - price_top)
            .max(0)
    } else {
        px(logical_height).min(game.height - 2 * margin).max(0)
    };

    let cursor_on_right = cursor.x > game.x + game.width / 2;
    let x = if centred || target == CheckTarget::StashSearch {
        game.x + (game.width - width) / 2
    } else {
        let panel = (game.height as f64 * panel_ratio).round() as i32;
        let (min, max) = (game.x + margin, game.x + game.width - margin - width);
        let x = if cursor_on_right {
            game.x + game.width - panel - width
        } else {
            game.x + panel
        };
        x.min(max).max(min)
    };
    let y = match target {
        _ if full_height => game.y,
        CheckTarget::PriceCheck => game.y + price_top,
        CheckTarget::ItemCheck | CheckTarget::StashSearch => {
            game.y
                + ((game.height - height) / 2)
                    .min(game.height - margin - height)
                    .max(margin)
        }
    };
    Rect {
        x,
        y,
        width,
        height,
    }
}

/// Which side of the game the popup went to: "right" when the item is in the inventory (the popup
/// sits just left of that panel, in the right half), "left" for the stash, or "center" (the
/// setting, or the stash search panel). Same decision as `geometry`. A theme whose window is wider
/// than its price check (related items beside the column) lays itself out by it.
pub fn side(game: Rect, cursor: Point, target: CheckTarget, centred: bool) -> &'static str {
    if centred || target == CheckTarget::StashSearch {
        "center"
    } else if cursor.x > game.x + game.width / 2 {
        "right"
    } else {
        "left"
    }
}

pub fn default_size(target: CheckTarget) -> (f64, f64) {
    match target {
        CheckTarget::PriceCheck => (POPUP_WIDTH_LOGICAL, POPUP_HEIGHT_LOGICAL),
        CheckTarget::ItemCheck => (ITEM_CHECK_WIDTH_LOGICAL, ITEM_CHECK_HEIGHT_LOGICAL),
        CheckTarget::StashSearch => (STASH_PANEL_WIDTH_LOGICAL, STASH_PANEL_HEIGHT_LOGICAL),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Path of Exile: 986 px at 1600 px tall, as APT measures it.
    const PANEL: f64 = 986.0 / 1600.0;

    const GAME: Rect = Rect {
        x: 0,
        y: 0,
        width: 1920,
        height: 1080,
    };

    #[test]
    fn a_dragged_panel_stays_inside_the_game() {
        let panel = Rect {
            x: 780,
            y: 440,
            width: 360,
            height: 200,
        };
        let at = |dx, dy| {
            let rect = nudged(GAME, panel, (dx, dy));
            (rect.x, rect.y, rect.width, rect.height)
        };
        assert_eq!(at(-100.0, 50.4), (680, 490, 360, 200));
        assert_eq!(at(-5000.0, -5000.0), (0, 0, 360, 200));
        assert_eq!(at(5000.0, 5000.0), (1560, 880, 360, 200));
    }

    #[test]
    fn side_of_the_popup() {
        let cursor = |x| Point { x, y: 300 };
        assert_eq!(
            side(GAME, cursor(1700), CheckTarget::PriceCheck, false),
            "right"
        );
        assert_eq!(
            side(GAME, cursor(200), CheckTarget::PriceCheck, false),
            "left"
        );
        assert_eq!(
            side(GAME, cursor(200), CheckTarget::PriceCheck, true),
            "center"
        );
        assert_eq!(
            side(GAME, cursor(1700), CheckTarget::StashSearch, false),
            "center"
        );
        // The side matches where `geometry` put the popup: right of the middle for "right".
        let right = geometry(
            GAME,
            cursor(1700),
            1.0,
            CheckTarget::PriceCheck,
            (460.0, 590.0),
            false,
            PANEL,
        );
        assert_eq!(right.x, 1920 - 666 - 460);
    }

    #[test]
    fn full_height_takes_the_whole_game() {
        for (cursor_x, centred) in [(1700, false), (200, false), (1700, true)] {
            let rect = geometry(
                GAME,
                Point {
                    x: cursor_x,
                    y: 300,
                },
                1.0,
                CheckTarget::PriceCheck,
                (460.0, 100_000.0),
                centred,
                PANEL,
            );
            assert_eq!((rect.y, rect.width, rect.height), (0, 460, 1080));
        }
        let x_of = |cursor_x, centred| {
            geometry(
                GAME,
                Point {
                    x: cursor_x,
                    y: 300,
                },
                1.0,
                CheckTarget::PriceCheck,
                (460.0, 100_000.0),
                centred,
                PANEL,
            )
            .x
        };
        assert_eq!(x_of(1700, false), 1920 - 666 - 460);
        assert_eq!(x_of(200, false), 666);
        assert_eq!(x_of(1700, true), (1920 - 460) / 2);
        // On a game not at the screen origin and with DPI scaling: still exactly the game.
        let moved = Rect {
            x: 100,
            y: 50,
            width: 1600,
            height: 900,
        };
        let rect = geometry(
            moved,
            Point { x: 1500, y: 300 },
            1.25,
            CheckTarget::PriceCheck,
            (460.0, 100_000.0),
            false,
            PANEL,
        );
        assert_eq!((rect.y, rect.height, rect.width), (50, 900, 575));
    }

    #[test]
    fn only_the_full_height_ask_takes_the_whole_game() {
        // Our own price check asking the game's height or more keeps its top and stops at the
        // bottom margin: it grows downwards, never up.
        for asked in [1079.0, 1080.0, 5000.0] {
            let ours = geometry(
                GAME,
                Point { x: 1700, y: 300 },
                1.0,
                CheckTarget::PriceCheck,
                (960.0, asked),
                false,
                PANEL,
            );
            assert_eq!((ours.y, ours.height), (108, 1080 - 108 - 24));
        }
        let grown = geometry(
            GAME,
            Point { x: 1700, y: 300 },
            1.0,
            CheckTarget::PriceCheck,
            (960.0, 900.0),
            false,
            PANEL,
        );
        assert_eq!((grown.y, grown.height), (108, 900));
        // The item / map check keeps its margins even when it asks more than the game.
        let item = geometry(
            GAME,
            Point { x: 1700, y: 300 },
            1.0,
            CheckTarget::ItemCheck,
            (440.0, 100_000.0),
            false,
            PANEL,
        );
        assert_eq!((item.y, item.height), (24, 1080 - 48));
    }

    #[test]
    fn opposite_side_of_cursor() {
        let left = geometry(
            GAME,
            Point { x: 1700, y: 300 },
            1.0,
            CheckTarget::PriceCheck,
            default_size(CheckTarget::PriceCheck),
            false,
            PANEL,
        );
        // Just left of the inventory: 1080 * 986 / 1600 = 666 px wide.
        assert_eq!(
            (left.x, left.y, left.width, left.height),
            (1920 - 666 - 960, 108, 960, 590)
        );
        let right = geometry(
            GAME,
            Point { x: 200, y: 300 },
            1.0,
            CheckTarget::PriceCheck,
            default_size(CheckTarget::PriceCheck),
            false,
            PANEL,
        );
        // Just right of the stash.
        assert_eq!(right.x, 666);
    }

    #[test]
    fn scales_with_dpi_and_fits_small_games() {
        let scaled = geometry(
            GAME,
            Point { x: 1700, y: 0 },
            1.25,
            CheckTarget::PriceCheck,
            default_size(CheckTarget::PriceCheck),
            false,
            PANEL,
        );
        assert_eq!((scaled.width, scaled.height), (1200, 738));
        let small = Rect {
            x: 100,
            y: 50,
            width: 800,
            height: 600,
        };
        let fitted = geometry(
            small,
            Point { x: 700, y: 0 },
            1.0,
            CheckTarget::PriceCheck,
            default_size(CheckTarget::PriceCheck),
            false,
            PANEL,
        );
        assert_eq!(
            (fitted.x, fitted.y, fitted.width, fitted.height),
            (124, 50 + 60, 752, 600 - 60 - 24)
        );
    }

    #[test]
    fn item_check_is_small_and_centred() {
        let rect = geometry(
            GAME,
            Point { x: 1700, y: 300 },
            1.0,
            CheckTarget::ItemCheck,
            default_size(CheckTarget::ItemCheck),
            false,
            PANEL,
        );
        assert_eq!(
            (rect.x, rect.y, rect.width, rect.height),
            (1920 - 666 - 380, (1080 - 330) / 2, 380, 330)
        );
    }

    #[test]
    fn centred_by_default_setting() {
        let rect = geometry(
            GAME,
            Point { x: 1700, y: 300 },
            1.0,
            CheckTarget::PriceCheck,
            default_size(CheckTarget::PriceCheck),
            true,
            PANEL,
        );
        assert_eq!((rect.x, rect.y), ((1920 - 960) / 2, 108));
    }

    #[test]
    fn stash_panel_is_centred() {
        let rect = geometry(
            GAME,
            Point { x: 1700, y: 300 },
            1.0,
            CheckTarget::StashSearch,
            (360.0, 200.0),
            false,
            PANEL,
        );
        assert_eq!(
            (rect.x, rect.y, rect.width, rect.height),
            ((1920 - 360) / 2, (1080 - 200) / 2, 360, 200)
        );
    }

    #[test]
    fn fitted_map_check_stays_centred_and_inside_the_game() {
        let rect = geometry(
            GAME,
            Point { x: 200, y: 300 },
            1.0,
            CheckTarget::ItemCheck,
            (440.0, 600.0),
            false,
            PANEL,
        );
        assert_eq!(
            (rect.x, rect.y, rect.width, rect.height),
            (666, 240, 440, 600)
        );
        let tall = geometry(
            GAME,
            Point { x: 200, y: 300 },
            1.0,
            CheckTarget::ItemCheck,
            (440.0, 2000.0),
            false,
            PANEL,
        );
        assert_eq!((tall.y, tall.height), (24, 1080 - 48));
    }
}

/// Scale of the game's monitor (the popup may still be on another one).
fn game_scale(state: &AppState) -> f64 {
    state.game_hwnd().map_or(1.0, platform::monitor_scale)
}

/// Places the popup; if it comes from a monitor with another scale, again once Windows has
/// resized it for the new one.
fn place(window: &tauri::WebviewWindow, hwnd: platform::RawHwnd, rect: Rect, scale: f64) {
    let moved_scale = window
        .scale_factor()
        .is_ok_and(|old| (old - scale).abs() > f64::EPSILON);
    platform::show_no_activate(hwnd, rect);
    // The test's `track` command lines the page's frames up with these moves (same clock).
    if platform::is_test_instance() {
        let ms = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_millis());
        log::info!(
            "[test] place {ms} {} {} {} {}",
            rect.x,
            rect.y,
            rect.width,
            rect.height
        );
    }
    if moved_scale {
        std::thread::spawn(move || {
            std::thread::sleep(DPI_REPOSITION_DELAY);
            platform::show_no_activate(hwnd, rect);
        });
    }
}

fn show(app: &AppHandle, game: Rect, cursor: Point, target: CheckTarget) {
    let Some(window) = app.get_webview_window(LABEL) else {
        return;
    };
    let state = app.state::<AppState>();
    let scale = game_scale(&state);
    let placement = Placement {
        game,
        cursor,
        target,
    };
    state.set_placement(placement);
    state.count_popup_show();
    place(
        &window,
        state.popup_hwnd(),
        geometry(
            game,
            cursor,
            scale,
            target,
            // The size this kind of check last fitted itself to, so it does not open at the default
            // and then jump (the page asks for its size only once it has the item).
            state.fitted_size(target).unwrap_or_else(|| default_size(target)),
            state.popup_centred(),
            POE_PANEL_WIDTH_RATIO,
        ),
        scale,
    );
    state.set_popup_visible(true);
    runes::sync(app);
    platform::set_escape_enabled(!state.popup_pinned());
    platform::set_click_watch_enabled(true);
    platform::set_move_watch(state.game_hwnd());
}

/// Shows the popup for a check and then tells its page (`item-text`). In this order: the page asks for its
/// size at once, and a size asked before the popup shows would be lost. On the main thread, so
/// a delayed hide cannot fall between the two.
pub fn show_check(
    app: &AppHandle,
    game: Rect,
    cursor: Point,
    target: CheckTarget,
    payload: impl serde::Serialize + Clone + Send + 'static,
) {
    let inner = app.clone();
    let _ = app.run_on_main_thread(move || {
        show(&inner, game, cursor, target);
        let _ = inner.emit_to(LABEL, "item-text", payload);
    });
}

/// Shows the popup for the craft helper its page has again. False when the player is not in the game:
/// it would hang over another window.
pub fn show_craft(app: &AppHandle, cursor: Point) -> bool {
    let state = app.state::<AppState>();
    let Some(game) = state.game_hwnd().filter(|_| state.page_is_ready()) else {
        return false;
    };
    let front = platform::current_foreground().hwnd;
    if front != game && front != state.popup_hwnd() {
        return false;
    }
    let Some(rect) = platform::client_rect(game) else {
        return false;
    };
    show(app, rect, cursor, CheckTarget::ItemCheck);
    true
}

/// The page pinned what it shows, or not: then a click beside the popup and Esc are the game's and the
/// popup stays.
pub fn pin(app: &AppHandle, pinned: bool) {
    let state = app.state::<AppState>();
    state.set_popup_pinned(pinned);
    if state.popup_visible() {
        platform::set_escape_enabled(!pinned);
    }
}

/// The page measured its content (the map check grows with the mods): resize the shown popup to it,
/// keeping its side and anchor, `offset` from it (as far as it stays inside the game). Ignored once the
/// popup is hidden. Returns the side the popup is on (see `side`); "center" when there is nothing to fit.
pub fn fit(app: &AppHandle, asked: CheckTarget, size: (f64, f64), offset: Offset) -> &'static str {
    let Some(window) = app.get_webview_window(LABEL) else {
        return "center";
    };
    let state = app.state::<AppState>();
    let Some(Placement {
        game,
        cursor,
        target,
    }) = state.placement()
    else {
        return "center";
    };
    if !state.popup_visible() {
        log::info!("[fit] ignored a size while the popup is hidden");
        return "center";
    }
    let centred = state.popup_centred();
    // The page measured a check other than the one now shown: a map check's content reflowing in
    // the window just widened for a price check whose item text has not reached the page yet.
    // Its height would squeeze the price check.
    if asked != target {
        log::info!("[fit] ignored a size for another check than the one shown ({asked:?}, shown {target:?})");
        return side(game, cursor, target, centred);
    }
    let scale = game_scale(&state);
    state.set_fitted_size(target, size);
    let anchor = geometry(
        game,
        cursor,
        scale,
        target,
        size,
        centred,
        POE_PANEL_WIDTH_RATIO,
    );
    place(
        &window,
        state.popup_hwnd(),
        nudged(game, anchor, (offset.x * scale, offset.y * scale)),
        scale,
    );
    runes::sync(app);
    side(game, cursor, target, centred)
}

/// The popup dragged by its title bar (the page sends each step): puts it `offset` from its anchor, as far
/// as it stays inside the game. Returns the offset it got, for the page to keep; `None` once the popup is
/// hidden or shows another check than the dragged one. The price check's window does not move: its column
/// does, inside it.
pub fn move_to(app: &AppHandle, asked: CheckTarget, offset: Offset) -> Option<Offset> {
    let window = app.get_webview_window(LABEL)?;
    let state = app.state::<AppState>();
    let placement = state.placement()?;
    if !state.popup_visible() || asked != placement.target || asked == CheckTarget::PriceCheck {
        return None;
    }
    let scale = game_scale(&state);
    let anchor = geometry(
        placement.game,
        placement.cursor,
        scale,
        asked,
        state.fitted_size(asked).unwrap_or_else(|| default_size(asked)),
        state.popup_centred(),
        POE_PANEL_WIDTH_RATIO,
    );
    let rect = nudged(placement.game, anchor, (offset.x * scale, offset.y * scale));
    place(&window, state.popup_hwnd(), rect, scale);
    Some(Offset {
        x: f64::from(rect.x - anchor.x) / scale,
        y: f64::from(rect.y - anchor.y) / scale,
    })
}

/// `rect` moved by (dx, dy) physical px, as far as it stays inside the game.
fn nudged(game: Rect, rect: Rect, (dx, dy): (f64, f64)) -> Rect {
    let inside = |at: i32, by: f64, size: i32, from: i32, room: i32| {
        (at + by.round() as i32).clamp(from, (from + room - size).max(from))
    };
    Rect {
        x: inside(rect.x, dx, rect.width, game.x, game.width),
        y: inside(rect.y, dy, rect.height, game.y, game.height),
        ..rect
    }
}

/// How far the user dragged the popup from its anchor (`geometry`), logical px.
#[derive(Clone, Copy, serde::Serialize)]
pub struct Offset {
    pub x: f64,
    pub y: f64,
}

/// Where the popup was last shown, for `fit`.
#[derive(Clone, Copy)]
pub struct Placement {
    pub game: Rect,
    pub cursor: Point,
    pub target: CheckTarget,
}

/// `return_focus`: give the keyboard back to the game if the popup had it (Esc, close button).
/// Not when the user switched to another application.
pub fn hide(app: &AppHandle, return_focus: bool) {
    hide_after(app, return_focus, true);
}

/// Hides at once: the caller types into the game next (stash search) or the game is not in front.
pub fn hide_now(app: &AppHandle, return_focus: bool) {
    hide_after(app, return_focus, false);
}

fn hide_after(app: &AppHandle, return_focus: bool, blank_first: bool) {
    let state = app.state::<AppState>();
    log::info!("[focus] hide popup (return focus: {return_focus})");
    platform::set_escape_enabled(false);
    platform::set_click_watch_enabled(false);
    platform::set_move_watch(None);
    state.set_popup_visible(false);
    // The pages make their content invisible first and the windows go a few frames later: hidden at once,
    // they keep their last frame, and the next hotkey shows that item for a moment.
    let _ = app.emit_to(LABEL, "popup-hidden", ());
    crate::card::hide(app);
    // With the keyboard in the popup, give it back now: the game must not miss what is typed next.
    if !blank_first || state.popup_focused() {
        hide_windows(app, return_focus);
        return;
    }
    let shows = state.popup_shows();
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(HIDE_AFTER_BLANK);
        let inner = app.clone();
        // On the main thread, as a new show (`show_check`): the two cannot cross.
        let _ = app.run_on_main_thread(move || {
            if inner.state::<AppState>().popup_shows() == shows {
                hide_windows(&inner, return_focus);
            }
        });
    });
}

fn hide_windows(app: &AppHandle, return_focus: bool) {
    // Hide first, then hand focus back: focusing the game while the popup still shows a
    // focused text field let the Windows text input host grab the foreground instead.
    platform::hide(app.state::<AppState>().popup_hwnd());
    crate::card::hide_window(app);
    runes::sync(app);
    release_focus(app, return_focus);
}

/// The user clicked an input: let the popup take the keyboard until `release_focus`.
/// Returns false when Windows refused: the caller must not start typing, or the keys
/// would go to the game (where digits are flasks and skills).
pub fn focus_for_input(app: &AppHandle) -> bool {
    let state = app.state::<AppState>();
    if !state.popup_visible() {
        return false;
    }
    if state.popup_focused() {
        return true;
    }
    platform::set_no_activate(state.popup_hwnd(), false);
    state.set_popup_focused(true);
    if platform::focus(state.popup_hwnd()) {
        log::info!("[focus] popup took the keyboard");
        return true;
    }
    log::info!("[focus] Windows refused to focus the popup");
    platform::set_no_activate(state.popup_hwnd(), true);
    state.set_popup_focused(false);
    false
}

pub fn release_focus(app: &AppHandle, return_focus: bool) {
    let state = app.state::<AppState>();
    if !state.popup_focused() {
        return;
    }
    platform::set_no_activate(state.popup_hwnd(), true);
    state.set_popup_focused(false);
    log::info!("[focus] popup released the keyboard (return to game: {return_focus})");
    if return_focus
        && let Some(game) = state.game_hwnd()
        && !platform::focus(game)
    {
        log::info!("[focus] game refocus intercepted, retrying");
        // Something (e.g. "Windows Input Experience") took the foreground in between: retry once.
        std::thread::spawn(move || {
            std::thread::sleep(FOCUS_RETRY_DELAY);
            platform::focus(game);
        });
    }
}
