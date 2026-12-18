//! Pre-created hidden popup window, shown next to the game on demand without taking focus.

use tauri::{AppHandle, Emitter, Manager};

use crate::constants::{
    DPI_REPOSITION_DELAY, FOCUS_RETRY_DELAY, HIDE_AFTER_BLANK, ITEM_CHECK_HEIGHT_LOGICAL, ITEM_CHECK_WIDTH_LOGICAL,
    POPUP_HEIGHT_LOGICAL, POPUP_MARGIN_LOGICAL, POPUP_TOP_RATIO,
    POPUP_WIDTH_LOGICAL, POPUP_WINDOW as LABEL, STASH_PANEL_HEIGHT_LOGICAL,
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

/// The popup is always centred across the game (APT's "opposite the cursor" was dropped, owner 18.12.2026).
/// Vertically the price check hangs from near the top, the smaller ones are centred (APT anchors them at
/// 50 %). `size` is in logical pixels: the target's default, or what the page asked for (`fit`).
pub fn geometry(game: Rect, scale: f64, target: CheckTarget, size: (f64, f64)) -> Rect {
    let px = |logical: f64| (logical * scale).round() as i32;
    let (logical_width, logical_height) = size;
    let margin = px(POPUP_MARGIN_LOGICAL);
    let width = px(logical_width).min(game.width - 2 * margin).max(0);
    // Asked taller than the game (a theme as tall as the game, like APT): the whole game height,
    // top to bottom, without margins.
    let full_height = target == CheckTarget::PriceCheck && px(logical_height) >= game.height;
    let height = if full_height {
        game.height
    } else {
        px(logical_height).min(game.height - 2 * margin).max(0)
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
        x: game.x + (game.width - width) / 2,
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

    fn at(game: Rect, scale: f64, target: CheckTarget, size: (f64, f64)) -> (i32, i32, i32, i32) {
        let rect = geometry(game, scale, target, size);
        (rect.x, rect.y, rect.width, rect.height)
    }

    #[test]
    fn the_price_check_is_centred_and_as_tall_as_the_game() {
        // 480 px of column and 520 px beside it on both sides (addons/apt-theme/window-width.ts).
        let asked = (1520.0, 100_000.0);
        assert_eq!(at(GAME, 1.0, CheckTarget::PriceCheck, asked), (200, 0, 1520, 1080));
        // A narrower game takes the room from both sides: the column stays in the middle.
        let small = Rect {
            x: 100,
            y: 50,
            width: 1280,
            height: 720,
        };
        assert_eq!(at(small, 1.0, CheckTarget::PriceCheck, asked), (124, 50, 1232, 720));
    }

    #[test]
    fn scales_with_dpi_and_fits_small_games() {
        let size = default_size(CheckTarget::PriceCheck);
        assert_eq!(at(GAME, 1.0, CheckTarget::PriceCheck, size), (480, 108, 960, 590));
        assert_eq!(at(GAME, 1.25, CheckTarget::PriceCheck, size), (360, 108, 1200, 738));
        let small = Rect {
            x: 100,
            y: 50,
            width: 800,
            height: 600,
        };
        assert_eq!(at(small, 1.0, CheckTarget::PriceCheck, size), (124, 74, 752, 552));
    }

    #[test]
    fn the_smaller_checks_are_in_the_middle_and_inside_the_game() {
        let size = default_size(CheckTarget::ItemCheck);
        assert_eq!(at(GAME, 1.0, CheckTarget::ItemCheck, size), (770, 375, 380, 330));
        assert_eq!(at(GAME, 1.0, CheckTarget::ItemCheck, (440.0, 600.0)), (740, 240, 440, 600));
        assert_eq!(at(GAME, 1.0, CheckTarget::ItemCheck, (440.0, 2000.0)), (740, 24, 440, 1032));
        assert_eq!(at(GAME, 1.0, CheckTarget::StashSearch, (360.0, 200.0)), (780, 440, 360, 200));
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

fn show(app: &AppHandle, game: Rect, target: CheckTarget) {
    let Some(window) = app.get_webview_window(LABEL) else {
        return;
    };
    let state = app.state::<AppState>();
    let scale = game_scale(&state);
    state.set_placement(Placement { game, target });
    state.count_popup_show();
    place(
        &window,
        state.popup_hwnd(),
        geometry(
            game,
            scale,
            target,
            // The size this kind of check last fitted itself to, so it does not open at the default
            // and then jump (the page asks for its size only once it has the item).
            state.fitted_size(target).unwrap_or_else(|| default_size(target)),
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
    target: CheckTarget,
    payload: impl serde::Serialize + Clone + Send + 'static,
) {
    let inner = app.clone();
    let _ = app.run_on_main_thread(move || {
        show(&inner, game, target);
        let _ = inner.emit_to(LABEL, "item-text", payload);
    });
}

/// The page measured its content (the map check grows with the mods): resize the shown popup to it,
/// keeping its side and anchor. Ignored once the popup is hidden.
/// Fits the shown popup to `width` × `height`, measured for `asked` (the check the page shows).
///
/// A size for another check than the one shown is ignored: when a price check opened right after a
/// map check, the host widened the window, the old map check content reflowed, and the page, not yet
/// told about the new check, asked for the map check's height, which squeezed the price check
/// (owner, 21.11.2026: «вікно сжате по висоті там все якось перекривилось»).
pub fn fit(app: &AppHandle, asked: CheckTarget, width: f64, height: f64) {
    let Some(window) = app.get_webview_window(LABEL) else {
        return;
    };
    let state = app.state::<AppState>();
    let Some(Placement { game, target }) = state.placement() else {
        return;
    };
    if !state.popup_visible() {
        log::info!("[fit] ignored a size while the popup is hidden");
        return;
    }
    if asked != target {
        log::info!("[fit] ignored a size for another check than the one shown");
        return;
    }
    let scale = game_scale(&state);
    state.set_fitted_size(target, (width, height));
    place(
        &window,
        state.popup_hwnd(),
        geometry(
            game,
            scale,
            target,
            (width, height),
        ),
        scale,
    );
}

/// The stash search panel dragged by its title bar (the page sends each step): moves the shown popup by
/// (dx, dy) logical px, kept inside the game. Returns how far it moved, logical px, for the page to keep
/// the place. Ignored once the popup is hidden or shows a check: the page may send the panel's place when a
/// price check has already opened over it.
pub fn nudge(app: &AppHandle, dx: f64, dy: f64) -> (f64, f64) {
    let state = app.state::<AppState>();
    let (Some(window), Some(Placement { game, target }), Some(now)) = (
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
