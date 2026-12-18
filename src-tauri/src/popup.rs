//! Pre-created hidden popup window, shown next to the game on demand without taking focus.

use tauri::{AppHandle, Emitter, Manager};

use crate::constants::{
    DPI_REPOSITION_DELAY, FOCUS_RETRY_DELAY, HIDE_AFTER_BLANK, ITEM_CHECK_HEIGHT_LOGICAL, ITEM_CHECK_WIDTH_LOGICAL,
    POE_PANEL_WIDTH_RATIO, POPUP_HEIGHT_LOGICAL, POPUP_MARGIN_LOGICAL, POPUP_TOP_RATIO,
    POPUP_WIDTH_LOGICAL, POPUP_WINDOW as LABEL, PRICE_CHECK_COLUMN_LOGICAL, STASH_PANEL_HEIGHT_LOGICAL,
    STASH_PANEL_WIDTH_LOGICAL,
};
use crate::hotkeys::CheckTarget;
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
/// (no walking to where the user clicked). Clicks on other windows pass as usual.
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
pub fn geometry(
    game: Rect,
    cursor: Point,
    scale: f64,
    target: CheckTarget,
    size: (f64, f64),
    centred: bool,
) -> Rect {
    let px = |logical: f64| (logical * scale).round() as i32;
    let (logical_width, logical_height) = size;
    let margin = px(POPUP_MARGIN_LOGICAL);
    let panel = (game.height as f64 * POE_PANEL_WIDTH_RATIO).round() as i32;
    let beside_panel = !centred && target != CheckTarget::StashSearch;
    let mut width = px(logical_width).min(game.width - 2 * margin).max(0);
    if beside_panel && target == CheckTarget::PriceCheck {
        // The price check asks for room beside its column: with too little beside the game's panel that
        // room gives way, or the whole window would be pushed over the panel and the column with it.
        let room = (game.width - panel - margin).max(px(PRICE_CHECK_COLUMN_LOGICAL));
        width = width.min(room);
    }
    // Asked taller than the game (a theme as tall as the game, like APT): the whole game height,
    // top to bottom, without margins.
    let full_height = target == CheckTarget::PriceCheck && px(logical_height) >= game.height;
    let height = if full_height {
        game.height
    } else {
        px(logical_height).min(game.height - 2 * margin).max(0)
    };

    let cursor_on_right = cursor.x > game.x + game.width / 2;
    let x = if !beside_panel {
        game.x + (game.width - width) / 2
    } else {
        let (min, max) = (game.x + margin, game.x + game.width - margin - width);
        let x = if cursor_on_right {
            game.x + game.width - panel - width
        } else {
            game.x + panel
        };
        x.min(max).max(min)
    };
    let top = match target {
        CheckTarget::PriceCheck => (game.height as f64 * POPUP_TOP_RATIO).round() as i32,
        CheckTarget::ItemCheck | CheckTarget::StashSearch => (game.height - height) / 2,
    };
    let y = if full_height {
        game.y
    } else {
        game.y + top.min(game.height - margin - height).max(margin)
    };
    Rect {
        x,
        y,
        width,
        height,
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

    const GAME: Rect = Rect {
        x: 0,
        y: 0,
        width: 1920,
        height: 1080,
    };

    #[test]
    fn full_height_takes_the_whole_game() {
        let rect = geometry(
            GAME,
            Point { x: 1700, y: 300 },
            1.0,
            CheckTarget::PriceCheck,
            (460.0, 100_000.0),
            false,
        );
        assert_eq!((rect.y, rect.height), (0, 1080));
    }

    #[test]
    fn centred_is_centred() {
        let rect = geometry(
            GAME,
            Point { x: 1700, y: 300 },
            1.0,
            CheckTarget::PriceCheck,
            (960.0, 590.0),
            true,
        );
        assert_eq!(rect.x, (1920 - 960) / 2);
    }

    #[test]
    fn side_of_the_popup() {
        assert_eq!(
            side(
                GAME,
                Point { x: 1700, y: 0 },
                CheckTarget::PriceCheck,
                false
            ),
            "right"
        );
        assert_eq!(
            side(GAME, Point { x: 200, y: 0 }, CheckTarget::PriceCheck, false),
            "left"
        );
        assert_eq!(
            side(GAME, Point { x: 200, y: 0 }, CheckTarget::PriceCheck, true),
            "centre"
        );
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
        );
        // Beside the inventory (370 px of the 800) there is no room for more than the column.
        assert_eq!(
            (fitted.x, fitted.y, fitted.width, fitted.height),
            (124, 74, 480, 552)
        );
    }

    #[test]
    fn the_column_never_covers_the_panel_the_item_is_in() {
        // The column stands at the window's edge next to the panel (window-width.ts: 480 + 520 px).
        for (width, height) in [(1280, 720), (1366, 768), (1536, 864), (1920, 1080), (3440, 1440)] {
            let game = Rect {
                width,
                height,
                ..GAME
            };
            let panel = (f64::from(height) * POE_PANEL_WIDTH_RATIO).round() as i32;
            let at = |x| {
                geometry(
                    game,
                    Point { x, y: 300 },
                    1.0,
                    CheckTarget::PriceCheck,
                    (1000.0, 100_000.0),
                    false,
                )
            };
            let inventory = at(width - 10);
            assert_eq!(inventory.x + inventory.width, width - panel, "{width}");
            assert!(inventory.width >= 480, "{width}");
            assert_eq!(at(10).x, panel, "{width}");
        }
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
        );
        assert_eq!(
            (rect.x, rect.y, rect.width, rect.height),
            ((1920 - 360) / 2, (1080 - 200) / 2, 360, 200)
        );
    }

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
    fn fitted_map_check_stays_centred_and_inside_the_game() {
        let rect = geometry(
            GAME,
            Point { x: 200, y: 300 },
            1.0,
            CheckTarget::ItemCheck,
            (440.0, 600.0),
            false,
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
        );
        assert_eq!((tall.y, tall.height), (24, 1080 - 48));
    }
}

/// Scale of the game's monitor (the popup may still be on another one), FINDINGS F-51.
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
        ),
        scale,
    );
    state.set_popup_visible(true);
    platform::set_escape_enabled(true);
    platform::set_click_watch_enabled(true);
    platform::set_move_watch(state.game_hwnd());
}

/// Shows the popup for a check and then tells its page (`item-text`). In this order: the page asks for its
/// size at once, and a size asked before the popup shows would be lost (FINDINGS F-82). On the main thread, so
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

/// The page measured its content (the map check grows with the mods): resize the shown popup to it,
/// keeping its side and anchor. Ignored once the popup is hidden.
/// Which side of the game the popup went to: "right" when the item is in the inventory (the popup
/// sits just left of that panel, in the right half), "left" for the stash, or "centre".
/// A theme whose window is wider than its price check (APT's related items beside it) needs it.
pub fn side(game: Rect, cursor: Point, target: CheckTarget, centred: bool) -> &'static str {
    if centred || target == CheckTarget::StashSearch {
        "centre"
    } else if cursor.x > game.x + game.width / 2 {
        "right"
    } else {
        "left"
    }
}

/// Fits the shown popup to `width` × `height`, measured for `asked` (the check the page shows);
/// returns the side it is on (see `side`).
///
/// A size for another check than the one shown is ignored: when a price check opened right after a
/// map check, the host widened the window, the old map check content reflowed, and the page, not yet
/// told about the new check, asked for the map check's height, which squeezed the price check
/// (owner, 21.11.2026: «вікно сжате по висоті там все якось перекривилось»).
pub fn fit(app: &AppHandle, asked: CheckTarget, width: f64, height: f64) -> &'static str {
    let Some(window) = app.get_webview_window(LABEL) else {
        return "centre";
    };
    let state = app.state::<AppState>();
    let Some(Placement {
        game,
        cursor,
        target,
    }) = state.placement()
    else {
        return "centre";
    };
    let side = side(game, cursor, target, state.popup_centred());
    if !state.popup_visible() {
        log::info!("[fit] ignored a size while the popup is hidden");
        return side;
    }
    if asked != target {
        log::info!("[fit] ignored a size for another check than the one shown");
        return side;
    }
    let scale = game_scale(&state);
    state.set_fitted_size(target, (width, height));
    place(
        &window,
        state.popup_hwnd(),
        geometry(
            game,
            cursor,
            scale,
            target,
            (width, height),
            state.popup_centred(),
        ),
        scale,
    );
    side
}

/// The stash search panel dragged by its title bar (the page sends each step): moves the shown popup by
/// (dx, dy) logical px, kept inside the game. Returns how far it moved, logical px, for the page to keep
/// the place. Ignored once the popup is hidden or shows a check: the page may send the panel's place when a
/// price check has already opened over it.
pub fn nudge(app: &AppHandle, dx: f64, dy: f64) -> (f64, f64) {
    let state = app.state::<AppState>();
    let (Some(window), Some(Placement { game, target, .. }), Some(now)) = (
        app.get_webview_window(LABEL),
        state.placement(),
        platform::window_rect(state.popup_hwnd()),
    ) else {
        return (0.0, 0.0);
    };
    if !state.popup_visible() || target != CheckTarget::StashSearch {
        return (0.0, 0.0);
    }
    let scale = game_scale(&state);
    let rect = nudged(game, now, (dx * scale, dy * scale));
    place(&window, state.popup_hwnd(), rect, scale);
    (
        f64::from(rect.x - now.x) / scale,
        f64::from(rect.y - now.y) / scale,
    )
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
    if return_focus {
        if let Some(game) = state.game_hwnd() {
            if !platform::focus(game) {
                log::info!("[focus] game refocus intercepted, retrying");
                // Something (e.g. "Windows Input Experience") took the foreground in between: retry once.
                std::thread::spawn(move || {
                    std::thread::sleep(FOCUS_RETRY_DELAY);
                    platform::focus(game);
                });
            }
        }
    }
}
