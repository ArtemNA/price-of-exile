//! The card of a listed item (pointer over a listing row of the price check): its own transparent,
//! click-through window beside the popup, on the side with more room, as tall as the game, so a
//! long card fits whatever the popup's height (Exiled Exchange 2 shows it left of the price check).
//!
//! The window is shown (empty) as soon as a card is asked for and stays shown while the popup is:
//! a hidden WebView2 window throttles its timers and rendering, which made the first version, that
//! drew the card hidden and showed the window afterwards, slow to react (owner, 21.11.2026).
//! Hiding a card only clears the page; the window goes with the popup (`hide_window`).

use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Instant;

use tauri::{AppHandle, Emitter, Manager};

use crate::constants::{CARD_EVENT, CARD_WIDTH_LOGICAL, CARD_WINDOW as LABEL};
use crate::platform::{self, Rect};
use crate::state::AppState;

/// Each card asked for gets a number; the page answers with it once drawn (for the log).
static GENERATION: AtomicU64 = AtomicU64::new(0);
/// When the latest card was asked for: the log says how long the page took to draw it.
static ASKED: Mutex<Option<(u64, Instant)>> = Mutex::new(None);

pub fn init(app: &AppHandle) -> tauri::Result<()> {
    if let Some(window) = app.get_webview_window(LABEL) {
        platform::make_no_activate(window.hwnd()?.0 as platform::RawHwnd);
        window.set_ignore_cursor_events(true)?;
    }
    Ok(())
}

/// Which side the card goes and the card window's rect. The side: the left of the listing
/// `column` when the card fits there (the min / max panel is on the right of a centred one), else the side
/// with more room. Measured from the column, not from the popup window, which has transparent room around it
/// and may reach the game's edges: so the card follows a column the user dragged. The position: right against
/// the column; the card covers the min / max panel and related items while it shows rather than stand
/// beyond them, away from its row (owner, 21.11.2026). Kept inside the game, as tall as the game; with too
/// little room it overlaps the column rather than leave the game.
pub fn placement(game: Rect, column: Rect, width: i32) -> (Rect, &'static str) {
    let room_left = column.x - game.x;
    let room_right = (game.x + game.width) - (column.x + column.width);
    let left = room_left >= width || room_left >= room_right;
    let x = if left {
        (column.x - width).max(game.x)
    } else {
        (column.x + column.width).min(game.x + game.width - width)
    };
    let rect = Rect {
        x,
        y: game.y,
        width,
        height: game.height,
    };
    (rect, if left { "left" } else { "right" })
}

fn card_hwnd(app: &AppHandle) -> Option<platform::RawHwnd> {
    let window = app.get_webview_window(LABEL)?;
    Some(window.hwnd().ok()?.0 as platform::RawHwnd)
}

/// The listing column's rect on screen: the popup's rows span `row_left`..`row_right` (logical px of
/// the page). The card goes beside the column, not beside the window: the APT layout's window also
/// holds related items left or right of the column (owner's bug report 21.11.2026: with "Opposite the
/// cursor" and related items shown, the card landed beyond them, away from its row).
pub fn column_rect(popup: Rect, row_left: f64, row_right: f64, scale: f64) -> Rect {
    let left = (row_left * scale).round() as i32;
    let right = (row_right * scale).round() as i32;
    Rect {
        x: popup.x + left,
        y: popup.y,
        width: (right - left).max(1),
        height: popup.height,
    }
}

/// Shows `card` next to the popup row from `row_top` to `row_bottom`, `row_left` to `row_right`
/// (logical px of the popup page).
pub fn show(
    app: &AppHandle,
    card: serde_json::Value,
    row_top: f64,
    row_bottom: f64,
    row_left: f64,
    row_right: f64,
) -> Result<(), String> {
    let state = app.state::<AppState>();
    if !state.popup_visible() {
        return Ok(());
    }
    let game = state.placement().ok_or("no game placement")?.game;
    let popup = platform::window_rect(state.popup_hwnd()).ok_or("no popup rect")?;
    let scale = state.game_hwnd().map_or(1.0, platform::monitor_scale);
    let width = (CARD_WIDTH_LOGICAL * scale).round() as i32;
    let column = column_rect(popup, row_left, row_right, scale);
    let (rect, side) = placement(game, column, width);
    let generation = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    *ASKED.lock().unwrap() = Some((generation, Instant::now()));
    // Visible before the page draws: a hidden window would draw slowly (see the module docs).
    if let Some(hwnd) = card_hwnd(app) {
        platform::show_no_activate(hwnd, rect);
    }
    // The row in the card window's logical px: the window starts at the game's top.
    let offset = f64::from(popup.y - game.y) / scale;
    app.emit_to(
        LABEL,
        CARD_EVENT,
        serde_json::json!({
            "generation": generation,
            "card": card,
            "rowTop": offset + row_top,
            "rowBottom": offset + row_bottom,
            "side": side,
        }),
    )
    .map_err(|e| e.to_string())
}

/// The page drew the card of `generation`: log how long that took after it was asked for.
pub fn ready(generation: u64) {
    if let Some((asked, at)) = *ASKED.lock().unwrap()
        && asked == generation
    {
        log::info!("[card] drawn in {} ms", at.elapsed().as_millis());
    }
}

/// Clears the card (pointer left the row or the eye, new search); the window stays for the next one.
pub fn hide(app: &AppHandle) {
    GENERATION.fetch_add(1, Ordering::SeqCst);
    let _ = app.emit_to(LABEL, CARD_EVENT, serde_json::Value::Null);
}

/// The popup hid: the card window goes too. Its page was told to clear (`hide`) a few frames before, or
/// the next card would start with the last frame of this one.
pub fn hide_window(app: &AppHandle) {
    if let Some(hwnd) = card_hwnd(app) {
        platform::hide(hwnd);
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

    /// The listing column as tall as the game, `width` wide.
    fn column(x: i32, width: i32) -> Rect {
        Rect {
            x,
            width,
            ..GAME
        }
    }

    #[test]
    fn goes_left_of_the_column_where_it_fits() {
        // Next to the inventory (column 774..1254).
        let (rect, side) = placement(GAME, column(774, 480), 460);
        assert_eq!((side, rect.x, rect.width, rect.height), ("left", 314, 460, 1080));
        // Next to the stash (666..1146): over the stash. Centred, a pixel off the middle: left too.
        let (rect, side) = placement(GAME, column(666, 480), 460);
        assert_eq!((side, rect.x), ("left", 206));
        assert_eq!(placement(GAME, column(718, 480), 460).1, "left");
    }

    #[test]
    fn follows_a_dragged_column() {
        // Centred (720..1200), then dragged 300 px left and 300 px right inside the same window.
        assert_eq!(placement(GAME, column(720, 480), 460).1, "left");
        let (rect, side) = placement(GAME, column(420, 480), 460);
        assert_eq!((side, rect.x), ("right", 900));
        let (rect, side) = placement(GAME, column(1020, 480), 460);
        assert_eq!((side, rect.x + rect.width), ("left", 1020));
    }

    #[test]
    fn finds_the_column_inside_the_window() {
        let window = Rect {
            x: 900,
            y: 200,
            width: 900,
            height: 700,
        };
        let at = column_rect(window, 440.0, 900.0, 1.0);
        assert_eq!((at.x, at.width), (1340, 460));
        // Scaled 1.5: page px become screen px.
        let at = column_rect(window, 100.0, 300.0, 1.5);
        assert_eq!((at.x, at.width), (1050, 300));
    }

    /// Price of Exile 2 F-58: there the popup window grew for the card while it showed, so a still pointer
    /// fell off the eye and the card went and came back in a loop. Here the card has its own window and the
    /// popup's width depends on its side only (addons/apt-theme/window-width.ts); this pins the other half:
    /// in every popup position the card stands beside the column, never over it (over the eye), and on the
    /// same side on every hover.
    #[test]
    fn the_card_never_covers_the_column_in_any_position() {
        use crate::hotkeys::CheckTarget;
        use crate::platform::Point;
        const COLUMN: f64 = 480.0;
        const BESIDE: f64 = 520.0;
        for (width, height) in [(1920, 1080), (2560, 1440), (3440, 1440), (1280, 720)] {
            let game = Rect {
                width,
                height,
                ..GAME
            };
            for (centred, cursor_x, left, rooms) in [
                (true, width / 4, BESIDE, 2.0),
                (false, width / 4, 0.0, 1.0),
                (false, width * 3 / 4, BESIDE, 1.0),
            ] {
                let cursor = Point {
                    x: cursor_x,
                    y: height / 2,
                };
                let asked = COLUMN + rooms * BESIDE;
                let popup = crate::popup::geometry(
                    game,
                    cursor,
                    1.0,
                    CheckTarget::PriceCheck,
                    (asked, 100_000.0),
                    centred,
                );
                // A narrower window takes the room from beside the column: evenly when centred.
                let left = (left - (asked - f64::from(popup.width)) / rooms).max(0.0).min(left);
                for dragged in [-200.0, 0.0, 200.0] {
                    let at = (left + dragged).clamp(0.0, f64::from(popup.width) - COLUMN);
                    let column = column_rect(popup, at, at + COLUMN, 1.0);
                    let (card, side) = placement(game, column, 460);
                    let case = format!("game {width} centred {centred} cursor {cursor_x} dragged {dragged}: column {}..{}, card {side} {}", column.x, column.x + column.width, card.x);
                    let apart = card.x + card.width <= column.x || card.x >= column.x + column.width;
                    let room = column.x.max(game.width - column.x - column.width);
                    // Only a game too narrow for both has the card over the column; its window lets the pointer through.
                    assert!(apart || room < 460, "the card covers the column: {case}");
                    assert_eq!(placement(game, column, 460), (card, side), "{case}");
                }
            }
        }
    }

    #[test]
    fn stays_inside_the_game() {
        let small = Rect {
            width: 1360,
            ..GAME
        };
        // 440 px each side of the column: the card overlaps it but stays in the game.
        let (rect, side) = placement(small, column(440, 480), 460);
        assert_eq!((side, rect.x), ("left", 0));
    }
}
