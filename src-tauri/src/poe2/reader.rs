//! The Expedition price reader: on a hotkey, one picture of the game's "Runeshape Combinations"
//! panel goes through the Windows OCR (Windows.Media.Ocr, part of Windows: nothing to install for
//! English; a Russian game needs the Russian OCR language). No scanning in the background: one
//! picture per press. The popup page (which has the game data and poe.ninja prices) turns the lines
//! into prices and sends them back; a click-through window shows them beside the panel's rows.
//! Ideas from PoeAncientsPriceHelper (the panel's place, upscaling before OCR, "1x" read as "Ix");
//! no code of it: it has no licence.
//! The same hotkey reads the Ritual window ("Favours") when that is open: no text there, so its items
//! are told by their pictures (`ritual`), and each price stands on its item. PoE 1 has that window too, and
//! nothing else of this.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use windows::Globalization::Language;
use windows::Graphics::Imaging::{
    BitmapAlphaMode, BitmapBounds, BitmapDecoder, BitmapInterpolationMode, BitmapPixelFormat,
    BitmapTransform, ColorManagementMode, ExifOrientationMode,
};
use windows::Media::Ocr::OcrEngine;
use windows::Storage::Streams::{DataWriter, IRandomAccessStream, InMemoryRandomAccessStream};
use windows::Storage::{FileAccessMode, StorageFile};
use windows::core::HSTRING;

use crate::constants::{
    POPUP_WINDOW, READER_LABEL_WIDTH_LOGICAL, READER_OPEN_SHARE, READER_SAME_LEVEL, READER_LIVE_PERIOD,
    READER_MIN_BRIGHTNESS, READER_PANEL_MARGIN, READER_PANEL_MIN_LINES, READER_PANEL_MIN_SHARE, READER_REGION,
    READER_SCALE, READER_STATS_PERIOD, READER_STATS_PERIOD_TEST, READER_STILL_DIFF, READER_WATCH_PERIOD, READER_WINDOW
    as LABEL, RITUAL_COLUMNS, RITUAL_DARK, RITUAL_UNSURE_LOOKS, RITUAL_LEAST_POINTS, RITUAL_LIT, RITUAL_LIT_LEVEL,
    RITUAL_MORE_LINES, RITUAL_OPEN_LINES, RITUAL_REREADS, RITUAL_REREAD_DELAY, RITUAL_RESTLESS_FOR,
    RITUAL_RESTLESS_PERIOD, RITUAL_RESTLESS_READS, RITUAL_ROWS, RITUAL_SAME_SHARE, RITUAL_UNCOVERED_LINES,
};
use crate::log_to_ui;
use crate::game::Game;
use crate::platform::{self, Rect};
use crate::ritual;
use crate::state::AppState;

/// Event to the popup page: the lines read, to price.
pub const READER_LINES_EVENT: &str = "reader-lines";
/// Event to the popup page: the items of the Ritual window, to price.
pub const READER_ITEMS_EVENT: &str = "reader-items";
/// Event to the reader window: the labels to show.
pub const READER_LABELS_EVENT: &str = "reader-labels";

/// One line of text the OCR found, in screen pixels.
#[derive(Clone, Debug, serde::Serialize)]
pub struct Line {
    pub text: String,
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct LinesPayload {
    lines: Vec<Line>,
    /// The part of the screen that was read.
    area: Rect,
    elapsed_ms: u128,
}

/// An item of the Ritual window: its cells in screen pixels, and what it is by its picture (`ritual::Found`).
#[derive(Clone, serde::Serialize)]
struct Item {
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    names: Vec<String>,
    others: Vec<String>,
    /// PoE 1: how many its cell says there are; 0 when the number could not be read.
    count: Option<u32>,
}

/// A price to show beside a row, as the popup page computed it.
#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
pub struct Label {
    /// Top and height of the row, screen pixels.
    pub y: i32,
    pub height: i32,
    /// Left and width of an item of the Ritual window: its price stands on it, not beside a row.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub x: Option<i32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub width: Option<i32>,
    pub text: String,
    /// "price", "unknown" (no price), "pending" (prices still loading).
    pub kind: String,
    /// The price as amounts with their currency icons, for the page (passed through as it is).
    #[serde(default)]
    pub parts: serde_json::Value,
    /// The row as matched ("3x Gemcutter's Prism"), for the log.
    #[serde(default)]
    pub row: String,
    /// The most valuable of the rows, for the page to make it stand out.
    #[serde(default)]
    pub top: bool,
}

/// The rows and prices as the log tells them, once per change: "1x Mind Rune = 3 ex | 2x … = ?".
pub fn labels_summary(labels: &[Label]) -> String {
    labels
        .iter()
        .map(|l| format!("{} = {}", if l.row.is_empty() { "?" } else { &l.row }, l.text))
        .collect::<Vec<_>>()
        .join(" | ")
}

struct Inner {
    /// The game last read.
    game: Game,
    /// The game language: "en" or "ru".
    lang: String,
    /// The panel's place: left, top, right, bottom; the left and right as shares of the game's
    /// height from its left edge (the panel keeps its size with the height, whatever the width),
    /// top and bottom as shares of its height.
    region: [f64; 4],
    /// The area last read, for the labels.
    area: Option<Rect>,
    /// Where the panel stood across the region, and the game window it was found in: both ways of reading
    /// take only these columns from then on (the whole height stays: the rows may grow).
    columns: Option<(Rect, i32, i32)>,
    /// The Ritual window as last read; None after the Expedition panel.
    ritual: Option<Ritual>,
    /// Where the prices window stands while shown.
    rect: Option<Rect>,
    shown: bool,
    /// A read is on screen or coming: the page's labels (sent again as prices load) are shown only
    /// then, never after a hide.
    active: bool,
    /// The last labels sent, for a window whose page loads after them.
    last: Option<serde_json::Value>,
    /// Where the prices are drawn on the items of the Ritual window.
    covers: Vec<Rect>,
    /// The items of the Ritual window (left and top, screen pixels) that look different: another item, none any more,
    /// or a tooltip over them. Their prices are not shown.
    changed: Vec<(i32, i32)>,
    /// What the log last said of the rows and prices.
    logged: String,
    /// The panel's picture when read (`frame_sample`): an area that looks different means it closed.
    baseline: Option<Vec<u8>>,
    /// The Ritual window was read, and its prices are not up yet: the window may already show watch mode's badge.
    starting: bool,
    /// Bumped each time the prices come up: the look-out of an earlier read sees it and stops.
    shown_run: u64,
    /// Test instance: the picture the next read takes instead of the screen (it stands for the
    /// game window's client area); "none": no panel.
    test_image: Option<PathBuf>,
    /// Watch mode: the panel's area is looked at all the time and read again when it changes.
    watching: bool,
    /// Bumped on every switch of watch mode: an old loop sees it and stops.
    watch_run: u64,
}

/// What tells whether the Ritual window is still open with the same items.
#[derive(Clone)]
struct Ritual {
    /// The grid in the picture of the area watched.
    grid: ritual::Grid,
    /// The share of its lines seen when read.
    lines: f32,
    /// The most seen since, with the prices on it: they cover a part.
    lines_shown: f32,
    /// Each item in pixels of the area, and how it looked.
    items: Vec<(Rect, Vec<u8>)>,
    /// Where the mouse was over the window, if it was: the item under it was lit.
    mouse: Option<(i32, i32)>,
    /// What each cell offers: its place and names.
    offer: Vec<(i32, i32, Vec<String>)>,
    read_at: std::time::Instant,
    /// How many times in a row it looked changed right after a read, and was read again with the same items.
    repeats: u32,
}

impl Ritual {
    /// Read again and again for nothing: something moves in the picture, and only a great change counts.
    fn restless(&self) -> bool {
        self.repeats >= RITUAL_RESTLESS_READS && self.read_at.elapsed() < RITUAL_RESTLESS_FOR
    }

    fn count_repeats(&mut self, before: &Ritual) {
        let same = self.offer == before.offer && before.read_at.elapsed() < RITUAL_RESTLESS_PERIOD;
        self.repeats = if same { before.repeats + 1 } else { 0 };
    }
}

/// Every 2nd pixel of every 2nd row of an item.
fn item_sample(pixels: &[u8], width: i32, item: Rect) -> Vec<u8> {
    frame_sample_every(&cut(pixels, width, item), item.width, 2)
}

/// The share of an item's points that look as before, leaving out those under `covers` and those as dark as an
/// empty cell both times: most of a small item's picture is, whatever the item. None when too few are left.
/// `lit`: under the mouse then or now. Its background differs, so only the bright parts count, and roughly.
fn item_share(item: Rect, before: &[u8], now: &[u8], covers: &[Rect], lit: bool) -> Option<f64> {
    let (dark, level) = if lit { (RITUAL_LIT, RITUAL_LIT_LEVEL) } else { (RITUAL_DARK, READER_SAME_LEVEL) };
    let across = (item.width.max(1) + 1) / 2;
    let (mut same, mut seen) = (0, 0);
    for (i, (a, b)) in (0..).zip(before.iter().zip(now)) {
        let (x, y) = (item.x + i % across * 2, item.y + i / across * 2);
        if covers.iter().any(|c| x >= c.x && x < c.x + c.width && y >= c.y && y < c.y + c.height) {
            continue;
        }
        if a.max(b) < &dark {
            continue;
        }
        seen += 1;
        same += u32::from(a.abs_diff(*b) <= level);
    }
    (seen >= RITUAL_LEAST_POINTS).then(|| f64::from(same) / f64::from(seen))
}

/// Where the prices on the items are drawn, in pixels of the area, with some room: what is under them tells nothing
/// of the items (`item-label.ts` places them, `reader-window.ts` has the glow of the dearest). On a narrow cell
/// the longest stick out to the left by up to 15 CSS pixels.
fn label_covers(labels: &[Label], area: Rect, scale: f64) -> Vec<Rect> {
    let cell = f64::from(area.width) / RITUAL_COLUMNS as f64;
    let high = (13.0 * scale).max(cell * 0.29) + 3.0 * scale;
    labels
        .iter()
        .filter_map(|label| {
            let (x, width) = (label.x?, label.width?);
            let glow = if label.top { 5.0 * scale } else { 0.0 };
            let left = (glow + (cell * 0.25).max(15.0 * scale)) as i32;
            let bottom = label.y + label.height - area.y;
            Some(Rect {
                x: x - area.x - left,
                y: bottom - (high + glow).ceil() as i32,
                width: width + left + (glow + scale).ceil() as i32,
                height: (high + 2.0 * glow + scale).ceil() as i32,
            })
        })
        .collect()
}

impl Inner {
    /// What the page shows: the last labels without those of `changed`.
    fn labels(&self) -> Option<serde_json::Value> {
        let mut payload = self.last.clone()?;
        if let Some(labels) = payload["labels"].as_array_mut() {
            labels.retain(|label| !self.changed.iter().any(|&(x, y)| label["x"] == x && label["y"] == y));
        }
        Some(payload)
    }

    /// Watch mode tells what shows: it is for PoE 2's Expedition panel only.
    fn watched(&self) -> bool {
        self.watching && self.game == Game::Poe2 && !self.ritual_on()
    }

    /// Prices of the Ritual window are on screen or coming.
    fn ritual_on(&self) -> bool {
        self.active && self.ritual.is_some()
    }

    /// Watch mode is about to look at `area` of the Expedition panel, PoE 2 in front. False while the Ritual
    /// window's prices show there: it waits until they are gone.
    fn follow_panel(&mut self, area: Rect) -> bool {
        if self.ritual_on() {
            return false;
        }
        self.game = Game::Poe2;
        self.area = Some(area);
        self.ritual = None;
        self.active = true;
        true
    }

    /// PoE 1's prices are still up or coming. Of no use once PoE 2 is in front.
    fn left_by_poe1(&self) -> bool {
        self.game == Game::Poe1 && (self.active || self.shown)
    }

    /// No prices any more. Whether any were on screen.
    fn drop_prices(&mut self) -> bool {
        self.active = false;
        std::mem::replace(&mut self.shown, false)
    }

    /// Whether `labels` belong to what was read last: the page sends an earlier read's again as prices load.
    fn takes(&self, labels: &[Label]) -> bool {
        labels.iter().all(|label| label.width.is_some() == self.ritual.is_some())
    }
}

static INNER: Mutex<Inner> = Mutex::new(IDLE);

const IDLE: Inner = Inner {
    game: Game::Poe2,
    lang: String::new(),
    region: READER_REGION,
    area: None,
    columns: None,
    ritual: None,
    rect: None,
    shown: false,
    active: false,
    last: None,
    covers: Vec::new(),
    changed: Vec::new(),
    logged: String::new(),
    baseline: None,
    starting: false,
    shown_run: 0,
    test_image: None,
    watching: false,
    watch_run: 0,
};

/// The game language and the panel's place from the settings (None: the default place).
pub fn set_config(lang: String, region: Option<[f64; 4]>) {
    let mut inner = INNER.lock().unwrap();
    inner.lang = lang;
    inner.region = region.unwrap_or(READER_REGION);
}

pub fn set_test_image(path: PathBuf) {
    INNER.lock().unwrap().test_image = Some(path);
}

/// Where the panel stands in `game` (client area, screen pixels).
pub fn region_rect(game: Rect, region: [f64; 4]) -> Rect {
    let h = game.height as f64;
    let x0 = game.x + (region[0] * h).round() as i32;
    let x1 = (game.x + (region[2] * h).round() as i32).min(game.x + game.width);
    let y0 = game.y + (region[1] * h).round() as i32;
    let y1 = game.y + (region[3] * h).round() as i32;
    Rect {
        x: x0,
        y: y0,
        width: (x1 - x0).max(0),
        height: (y1 - y0).max(0),
    }
}

/// The hotkey: read the panel and show the prices, or hide them if they are shown or still coming
/// (a press while poe.ninja prices load hid nothing and read the panel again).
pub fn toggle(app: &AppHandle) {
    let (on, watched) = {
        let inner = INNER.lock().unwrap();
        (inner.shown || inner.active, inner.watched())
    };
    // Watch mode has its badge up all the time, and follows the Expedition panel only.
    if on && watched {
        match read_open_ritual(app, None) {
            Ok(true) => return,
            Ok(false) => {}
            Err(e) => log_to_ui(app, format!("Price reader: {e}")),
        }
    }
    if on {
        hide(app);
        return;
    }
    if let Err(e) = read(app) {
        log_to_ui(app, format!("Price reader: {e}"));
    }
}

fn winrt() {
    // WinRT on this thread; an already set mode is fine.
    unsafe {
        let _ = windows::Win32::System::WinRT::RoInitialize(
            windows::Win32::System::WinRT::RO_INIT_MULTITHREADED,
        );
    }
}

/// The game in front and its client area on the screen, once its page can take what is read: right after a
/// switch of the games it is still loading.
fn front(app: &AppHandle) -> Result<(Game, Rect), String> {
    let state = app.state::<AppState>();
    if !state.wait_page_ready() {
        return Err("the price check page did not load in time".into());
    }
    let which = state.game();
    let game_hwnd = state.hwnd_of(which).ok_or("the game is not in front")?;
    Ok((which, platform::client_rect(game_hwnd).ok_or("no game window")?))
}

/// Reads the Ritual window of the game in front, and nothing else. False when it is not open.
/// `before`: as it was, when it is read again because it looked changed.
fn read_open_ritual(app: &AppHandle, before: Option<&Ritual>) -> Result<bool, String> {
    winrt();
    let (which, game) = front(app)?;
    let test_image = INNER.lock().unwrap().test_image.clone();
    read_ritual(app, which, game, test_image.as_deref(), before)
}

fn read(app: &AppHandle) -> Result<(), String> {
    let started = std::time::Instant::now();
    if read_open_ritual(app, None)? {
        return Ok(());
    }
    let (which, game) = front(app)?;
    let (lang, region, test_image) = {
        let inner = INNER.lock().unwrap();
        (inner.lang.clone(), inner.region, inner.test_image.clone())
    };
    if which == Game::Poe1 {
        return Err("the Ritual window is not open".into());
    }
    let whole = region_rect(game, region);
    if whole.width < 16 || whole.height < 16 {
        return Err("the game window is too small".into());
    }
    let mut area = whole;
    let lines = match test_image {
        // The picture stands for the client area: read the same share of it, then put the lines
        // where that share is on the game window.
        Some(path) => {
            let lines = ocr_file(&path, &lang, region, area)?;
            INNER.lock().unwrap().baseline = look(area, Some(path)).map(|frame| frame.sample);
            lines
        }
        None => {
            let capture = |area: Rect| platform::capture(area).ok_or("could not take a picture of the screen");
            let known = INNER.lock().unwrap().columns.filter(|&(found_in, _, _)| found_in == game);
            let mut read = None;
            if let Some((_, x0, x1)) = known {
                area = Rect { x: whole.x + x0, width: x1 - x0, ..whole };
                let pixels = capture(area)?;
                let lines = ocr_pixels(&pixels, area, &lang)?;
                if lines.len() >= READER_PANEL_MIN_LINES {
                    read = Some((pixels, lines));
                }
            }
            let (pixels, lines) = match read {
                Some(read) => read,
                // Not found yet, or the panel stands elsewhere now: the whole region.
                None => {
                    area = whole;
                    let pixels = capture(whole)?;
                    let lines = ocr_pixels(&pixels, whole, &lang)?;
                    match text_columns(panel_columns(&pixels, whole.width), &lines, whole) {
                        Some((x0, x1)) => {
                            INNER.lock().unwrap().columns = Some((game, x0, x1));
                            area = Rect { x: whole.x + x0, width: x1 - x0, ..whole };
                            log_to_ui(app, format!("Price reader: panel found at columns {x0}..{x1} of {} px, looking there only", whole.width));
                            (cut_columns(&pixels, whole.width, x0, x1), lines)
                        }
                        None => (pixels, lines),
                    }
                }
            };
            INNER.lock().unwrap().baseline = Some(frame_sample(&pixels, area.width));
            lines
        }
    };
    let elapsed_ms = started.elapsed().as_millis();
    log_to_ui(
        app,
        format!(
            "Price reader: {} lines read in {elapsed_ms} ms",
            lines.len()
        ),
    );
    {
        let mut inner = INNER.lock().unwrap();
        inner.game = which;
        inner.area = Some(area);
        inner.ritual = None;
        inner.active = true;
    }
    app.emit_to(
        POPUP_WINDOW,
        READER_LINES_EVENT,
        LinesPayload {
            lines,
            area,
            elapsed_ms,
        },
    )
    .map_err(|e| e.to_string())
}

/// Reads the Ritual window if it is open: its items go to the popup page to price. False when it is not.
fn read_ritual(app: &AppHandle, which: Game, game: Rect, test_image: Option<&Path>, before: Option<&Ritual>) -> Result<bool, String> {
    let started = std::time::Instant::now();
    let mouse = platform::cursor_pos();
    // Test instance: the picture stands for the client area, whatever its own size.
    let (pixels, width, height) = match test_image {
        Some(path) if path.as_os_str() == "none" => return Ok(false),
        Some(path) => file_pixels(path)?,
        None => (platform::capture(game).ok_or("could not take a picture of the screen")?, game.width, game.height),
    };
    let picture = ritual::Picture { pixels: &pixels, width: width as usize, height: height as usize };
    let Some(grid) = ritual::find_grid(picture) else {
        return Ok(false);
    };
    let found = ritual::read_items(picture, grid, which);
    let (across, down) = (f64::from(game.width) / f64::from(width), f64::from(game.height) / f64::from(height));
    let cells = |column: usize, row: usize, wide: usize, high: usize| {
        let place = |start: f64, cells: usize, scale: f64| ((start + cells as f64 * grid.cell) * scale).round() as i32;
        let (x, y) = (place(grid.x, column, across), place(grid.y, row, down));
        Rect { x: game.x + x, y: game.y + y, width: place(grid.x, column + wide, across) - x, height: place(grid.y, row + high, down) - y }
    };
    let area = cells(0, 0, RITUAL_COLUMNS, RITUAL_ROWS);
    let items: Vec<Item> = found
        .into_iter()
        .map(|f| {
            let Rect { x, y, width, height } = cells(f.column, f.row, f.width, f.height);
            Item { x, y, width, height, names: f.names, others: f.others, count: f.count }
        })
        .collect();
    log_to_ui(
        app,
        format!(
            "Price reader: Ritual window, {} items ({} not recognized) read in {} ms",
            items.len(),
            items.iter().filter(|i| i.names.is_empty()).count(),
            started.elapsed().as_millis()
        ),
    );
    let seen = test_image.is_none().then(|| {
        let picture = cut(&pixels, game.width, Rect { x: area.x - game.x, y: area.y - game.y, ..area });
        let grid = ritual::Grid { x: 0.0, y: 0.0, cell: grid.cell };
        ritual_state(&picture, area, grid, items.iter().map(|i| Rect { x: i.x - area.x, y: i.y - area.y, width: i.width, height: i.height }))
    });
    let offer: Vec<_> = items.iter().map(|i| (i.x, i.y, i.names.clone())).collect();
    let mut ritual = seen.unwrap_or(Ritual { grid, lines: 0.0, lines_shown: 0.0, items: Vec::new(), mouse: None, offer: Vec::new(), read_at: started, repeats: 0 });
    ritual.offer = offer;
    ritual.mouse = mouse_over(area, mouse);
    if let Some(before) = before {
        ritual.count_repeats(before);
    }
    // Left while its items were being told apart: its prices would show nowhere.
    app.state::<AppState>().hwnd_of(which).ok_or("the game is no longer in front")?;
    {
        let mut inner = INNER.lock().unwrap();
        inner.baseline = match test_image {
            Some(path) => look(area, Some(path.to_owned())).map(|frame| frame.sample),
            // Not looked at: the grid's lines and the items tell.
            None => Some(Vec::new()),
        };
        inner.game = which;
        inner.starting = true;
        inner.area = Some(area);
        inner.ritual = Some(ritual);
        inner.changed.clear();
        inner.active = true;
    }
    app.emit_to(POPUP_WINDOW, READER_ITEMS_EVENT, serde_json::json!({ "items": items })).map_err(|e| e.to_string())?;
    Ok(true)
}

/// A part of a picture (BGRA, `width` wide).
fn cut(pixels: &[u8], width: i32, part: Rect) -> Vec<u8> {
    let row = |y: i32| ((y * width + part.x) * 4) as usize;
    (part.y..part.y + part.height).flat_map(|y| pixels[row(y)..row(y) + (part.width * 4) as usize].iter().copied()).collect()
}

/// `pixels`: the picture of the window's cells, `items` the places in it.
fn ritual_state(pixels: &[u8], area: Rect, grid: ritual::Grid, items: impl Iterator<Item = Rect>) -> Ritual {
    Ritual {
        grid,
        lines: ritual::lines_seen(ritual::Picture { pixels, width: area.width as usize, height: area.height as usize }, grid),
        lines_shown: 0.0,
        items: items
            .map(|item| (item, item_sample(pixels, area.width, item)))
            .collect(),
        mouse: None,
        offer: Vec::new(),
        read_at: std::time::Instant::now(),
        repeats: 0,
    }
}

/// What a look at the Ritual window says.
#[derive(Debug, PartialEq)]
enum RitualLook {
    Same,
    Closed,
    OtherItems,
    /// Some differ, or most with lines hidden: it may be a tooltip of something else, and goes sooner or later. An
    /// item turned grey (too dear now), deferred or bought stays so.
    SomeItems,
}

impl RitualLook {
    /// How many looks in a row must say so. More than one: it may be a frame of the window moving or of a passing effect.
    fn looks(&self) -> u32 {
        if *self == RitualLook::SomeItems { RITUAL_UNSURE_LOOKS } else { 2 }
    }
}

/// How the window looks now, and which of its items look different. `covers`: where the prices are drawn.
/// `mouse`: where it is over the window, if it is. The item under it is lit, and a tooltip may hide others.
fn compare_ritual(was: &mut Ritual, pixels: &[u8], width: i32, covers: &[Rect], mouse: Option<(i32, i32)>) -> (RitualLook, Vec<Rect>) {
    let height = pixels.len() / 4 / width.max(1) as usize;
    let lines = ritual::lines_seen(ritual::Picture { pixels, width: width as usize, height }, was.grid);
    if lines < was.lines * RITUAL_OPEN_LINES {
        return (RitualLook::Closed, Vec::new());
    }
    // A tooltip was up when the window was read, and is gone.
    if lines > was.lines * RITUAL_MORE_LINES {
        return (RitualLook::OtherItems, Vec::new());
    }
    was.lines_shown = was.lines_shown.max(lines);
    let hidden = lines < was.lines_shown * RITUAL_UNCOVERED_LINES;
    let least = if was.restless() { READER_OPEN_SHARE } else { RITUAL_SAME_SHARE };
    let on = |item: &Rect, mouse: Option<(i32, i32)>| {
        mouse.is_some_and(|(x, y)| (item.x..item.x + item.width).contains(&x) && (item.y..item.y + item.height).contains(&y))
    };
    let looks: Vec<(Rect, bool)> = was
        .items
        .iter()
        .filter_map(|(item, sample)| {
            let lit = on(item, mouse) || on(item, was.mouse);
            let share = item_share(*item, sample, &item_sample(pixels, width, *item), covers, lit)?;
            Some((*item, share < if lit { READER_OPEN_SHARE } else { least }))
        })
        .collect();
    let changed: Vec<Rect> = looks.iter().filter(|(_, changed)| *changed).map(|(item, _)| *item).collect();
    let most = changed.len() * 2 > looks.len();
    let look = match () {
        () if most && changed.len() > 1 && !hidden => RitualLook::OtherItems,
        () if mouse.is_none() && (most || !changed.is_empty() && !hidden) => RitualLook::SomeItems,
        () => RitualLook::Same,
    };
    (look, changed)
}

fn engine(lang: &str) -> Result<OcrEngine, String> {
    let tag = if lang == "ru" { "ru" } else { "en-US" };
    let language = Language::CreateLanguage(&HSTRING::from(tag)).map_err(|e| e.to_string())?;
    if !OcrEngine::IsLanguageSupported(&language).unwrap_or(false) {
        return Err(format!(
            "Windows has no OCR language {tag}: add it in Settings → Time & language → Language (the language's \"Optical character recognition\")"
        ));
    }
    OcrEngine::TryCreateFromLanguage(&language).map_err(|e| e.to_string())
}

/// A line the OCR found: its text, left, top, width, height in the picture's pixels.
type Found = (String, f64, f64, f64, f64);

/// OCR of a decoded picture's part `bounds` (in the picture's pixels), upscaled first: the panel's
/// small font reads far better enlarged (READER_SCALE: 2× reads every row of the sample pictures,
/// slips left to the name matcher; at its own size 14 of 17). Lines come back in the picture's pixels.
fn recognize(
    decoder: &BitmapDecoder,
    bounds: BitmapBounds,
    lang: &str,
) -> Result<Vec<Found>, String> {
    let err = |e: windows::core::Error| e.to_string();
    let transform = BitmapTransform::new().map_err(err)?;
    let (w, h) = (
        decoder.PixelWidth().map_err(err)?,
        decoder.PixelHeight().map_err(err)?,
    );
    transform.SetScaledWidth(w * READER_SCALE).map_err(err)?;
    transform.SetScaledHeight(h * READER_SCALE).map_err(err)?;
    transform
        .SetInterpolationMode(BitmapInterpolationMode::Fant)
        .map_err(err)?;
    transform
        .SetBounds(BitmapBounds {
            X: bounds.X * READER_SCALE,
            Y: bounds.Y * READER_SCALE,
            Width: bounds.Width * READER_SCALE,
            Height: bounds.Height * READER_SCALE,
        })
        .map_err(err)?;
    let bitmap = decoder
        .GetSoftwareBitmapTransformedAsync(
            BitmapPixelFormat::Bgra8,
            BitmapAlphaMode::Premultiplied,
            &transform,
            ExifOrientationMode::IgnoreExifOrientation,
            ColorManagementMode::DoNotColorManage,
        )
        .map_err(err)?
        .join()
        .map_err(err)?;
    let result = engine(lang)?
        .RecognizeAsync(&bitmap)
        .map_err(err)?
        .join()
        .map_err(err)?;
    let scale = READER_SCALE as f64;
    let mut lines = Vec::new();
    for line in result.Lines().map_err(err)? {
        let (mut x0, mut y0, mut x1, mut y1) = (f64::MAX, f64::MAX, f64::MIN, f64::MIN);
        for word in line.Words().map_err(err)? {
            let r = word.BoundingRect().map_err(err)?;
            x0 = x0.min(r.X as f64);
            y0 = y0.min(r.Y as f64);
            x1 = x1.max((r.X + r.Width) as f64);
            y1 = y1.max((r.Y + r.Height) as f64);
        }
        if x0 > x1 {
            continue;
        }
        let text = line.Text().map_err(err)?.to_string();
        lines.push((
            text,
            bounds.X as f64 + x0 / scale,
            bounds.Y as f64 + y0 / scale,
            (x1 - x0) / scale,
            (y1 - y0) / scale,
        ));
    }
    Ok(lines)
}

/// A picture of the screen (BGRA, top-down rows) as an in-memory BMP the bitmap decoder takes.
pub fn bmp(pixels: &[u8], width: u32, height: u32) -> Vec<u8> {
    let data = (width * height * 4) as usize;
    let mut out = Vec::with_capacity(54 + data);
    out.extend_from_slice(b"BM");
    out.extend_from_slice(&((54 + data) as u32).to_le_bytes());
    out.extend_from_slice(&[0; 4]);
    out.extend_from_slice(&54u32.to_le_bytes());
    out.extend_from_slice(&40u32.to_le_bytes());
    out.extend_from_slice(&(width as i32).to_le_bytes());
    // Negative height: rows from the top.
    out.extend_from_slice(&(-(height as i32)).to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes());
    out.extend_from_slice(&32u16.to_le_bytes());
    out.extend_from_slice(&[0; 4]); // BI_RGB
    out.extend_from_slice(&(data as u32).to_le_bytes());
    out.extend_from_slice(&[0; 16]);
    out.extend_from_slice(&pixels[..data.min(pixels.len())]);
    out
}

fn ocr_pixels(pixels: &[u8], area: Rect, lang: &str) -> Result<Vec<Line>, String> {
    let err = |e: windows::core::Error| e.to_string();
    let (w, h) = (area.width as u32, area.height as u32);
    let stream = InMemoryRandomAccessStream::new().map_err(err)?;
    let writer = DataWriter::CreateDataWriter(&stream).map_err(err)?;
    writer.WriteBytes(&bmp(pixels, w, h)).map_err(err)?;
    writer.StoreAsync().map_err(err)?.join().map_err(err)?;
    writer.DetachStream().map_err(err)?;
    stream.Seek(0).map_err(err)?;
    let stream: IRandomAccessStream = stream.into();
    let decoder = BitmapDecoder::CreateAsync(&stream)
        .map_err(err)?
        .join()
        .map_err(err)?;
    let lines = recognize(
        &decoder,
        BitmapBounds {
            X: 0,
            Y: 0,
            Width: w,
            Height: h,
        },
        lang,
    )?;
    Ok(lines
        .into_iter()
        .map(|(text, x, y, width, height)| Line {
            text,
            x: area.x + x.round() as i32,
            y: area.y + y.round() as i32,
            width: width.round() as i32,
            height: height.round() as i32,
        })
        .collect())
}

/// Test instance: a picture file as the screen would be (BGRA), with its size.
fn file_pixels(path: &Path) -> Result<(Vec<u8>, i32, i32), String> {
    let err = |e: windows::core::Error| e.to_string();
    let file = StorageFile::GetFileFromPathAsync(&HSTRING::from(path.as_os_str())).map_err(err)?.join().map_err(err)?;
    let stream = file.OpenAsync(FileAccessMode::Read).map_err(err)?.join().map_err(err)?;
    let decoder = BitmapDecoder::CreateAsync(&stream).map_err(err)?.join().map_err(err)?;
    let (w, h) = (decoder.PixelWidth().map_err(err)?, decoder.PixelHeight().map_err(err)?);
    let data = decoder
        .GetPixelDataTransformedAsync(
            BitmapPixelFormat::Bgra8,
            BitmapAlphaMode::Premultiplied,
            &BitmapTransform::new().map_err(err)?,
            ExifOrientationMode::IgnoreExifOrientation,
            ColorManagementMode::DoNotColorManage,
        )
        .map_err(err)?
        .join()
        .map_err(err)?;
    Ok((data.DetachPixelData().map_err(err)?.to_vec(), w as i32, h as i32))
}

/// Test instance: the file stands for the game's client area.
fn ocr_file(path: &Path, lang: &str, region: [f64; 4], area: Rect) -> Result<Vec<Line>, String> {
    let err = |e: windows::core::Error| e.to_string();
    let file = StorageFile::GetFileFromPathAsync(&HSTRING::from(path.as_os_str()))
        .map_err(err)?
        .join()
        .map_err(err)?;
    let stream = file
        .OpenAsync(FileAccessMode::Read)
        .map_err(err)?
        .join()
        .map_err(err)?;
    let decoder = BitmapDecoder::CreateAsync(&stream)
        .map_err(err)?
        .join()
        .map_err(err)?;
    let (w, h) = (
        decoder.PixelWidth().map_err(err)?,
        decoder.PixelHeight().map_err(err)?,
    );
    let image = region_rect(
        Rect {
            x: 0,
            y: 0,
            width: w as i32,
            height: h as i32,
        },
        region,
    );
    let lines = recognize(
        &decoder,
        BitmapBounds {
            X: image.x as u32,
            Y: image.y as u32,
            Width: image.width as u32,
            Height: image.height as u32,
        },
        lang,
    )?;
    // Picture pixels to the game window: the same share of the read area.
    let sx = area.width as f64 / image.width.max(1) as f64;
    let sy = area.height as f64 / image.height.max(1) as f64;
    Ok(lines
        .into_iter()
        .map(|(text, x, y, width, height)| Line {
            text,
            x: area.x + ((x - image.x as f64) * sx).round() as i32,
            y: area.y + ((y - image.y as f64) * sy).round() as i32,
            width: (width * sx).round() as i32,
            height: (height * sy).round() as i32,
        })
        .collect())
}

/// The popup page's prices: the window stands right of the read area, as tall as it; over the Ritual window's grid.
pub fn show_labels(app: &AppHandle, labels: Vec<Label>) -> Result<(), String> {
    let (area, on_items, game, watching) = {
        let inner = INNER.lock().unwrap();
        (inner.area.filter(|_| inner.active), inner.ritual.is_some(), inner.game, inner.watched())
    };
    let Some(area) = area else {
        return Ok(());
    };
    let Some(game) = app.state::<AppState>().hwnd_of(game) else {
        return Ok(());
    };
    window(app)?;
    let scale = platform::monitor_scale(game);
    let beside = Rect {
        x: area.x + area.width,
        width: (READER_LABEL_WIDTH_LOGICAL * scale).round() as i32,
        ..area
    };
    let rect = if on_items { area } else { beside };
    // The page places the labels by their screen top: give it the window's top and left too. `watching`:
    // the page shows the watch mode badge.
    // `width`: the window may not have it yet when the page draws.
    let payload = serde_json::json!({ "labels": labels, "top": rect.y, "left": rect.x, "width": rect.width, "scale": scale, "watching": watching });
    // `active` is checked under the lock, with `hide` taking it too: prices still loading came in
    // right after a hide and showed the window again, so the hotkey seemed not to close it.
    let mut inner = INNER.lock().unwrap();
    if !inner.active || !inner.takes(&labels) || inner.ritual.is_some() != on_items {
        return Ok(());
    }
    inner.covers = if on_items { label_covers(&labels, area, scale) } else { Vec::new() };
    inner.last = Some(payload);
    inner.rect = Some(rect);
    let summary = labels_summary(&labels);
    let news = (summary != inner.logged)
        .then(|| format!("Price reader: {} rows: {}", labels.len(), if summary.is_empty() { "none" } else { &summary }));
    inner.logged = summary;
    let starting = std::mem::take(&mut inner.starting);
    if starting || !inner.shown {
        inner.shown = true;
        inner.shown_run += 1;
        // Esc closes the game's panel: it hides the prices too (the key still reaches the game).
        platform::set_escape_pass_enabled(true);
        // In watch mode the watch loop tells an open panel from a closed one.
        if !inner.watched()
            && let Some(baseline) = inner.baseline.clone()
        {
            let ritual = inner.ritual.clone().filter(|_| inner.test_image.is_none());
            watch_panel(app.clone(), area, baseline, ritual, inner.shown_run);
        }
    }
    drop(inner);
    if let Some(news) = news {
        log_to_ui(app, news);
    }
    place(app)
}

/// Brings the window to what the state says now: its labels and place, or hidden. On the main
/// thread, which owns the window, and never under the lock: showing it from another thread waits
/// for the main thread, and that one waited for the lock (`last_labels`, asked by the window's page
/// as it loads), so the whole app froze on the first prices.
fn place(app: &AppHandle) -> Result<(), String> {
    let handle = app.clone();
    app.run_on_main_thread(move || {
        let Some(window) = handle.get_webview_window(LABEL) else {
            return;
        };
        let Ok(hwnd) = window.hwnd() else {
            return;
        };
        let hwnd = hwnd.0 as platform::RawHwnd;
        let (rect, last) = {
            let inner = INNER.lock().unwrap();
            (inner.rect.filter(|_| inner.shown), inner.labels())
        };
        match rect {
            Some(rect) => {
                let _ = window.emit_to(LABEL, READER_LABELS_EVENT, last);
                platform::show_no_activate(hwnd, rect);
            }
            None => platform::hide(hwnd),
        }
    })
    .map_err(|e| e.to_string())
}

/// Mean brightness of a picture (BGRA), from every 7th pixel: enough to tell the light parchment
/// of the panel from the game under it.
pub fn brightness(pixels: &[u8]) -> f64 {
    let (mut sum, mut count) = (0u64, 0u64);
    for px in pixels.as_chunks::<4>().0.iter().step_by(7) {
        sum += (u64::from(px[0]) * 114 + u64::from(px[1]) * 587 + u64::from(px[2]) * 299) / 1000;
        count += 1;
    }
    if count == 0 { 0.0 } else { sum as f64 / count as f64 }
}

/// The share of points (0..1) that look the same in two samples; another size: none.
pub fn same_share(a: &[u8], b: &[u8]) -> f64 {
    if a.len() != b.len() || a.is_empty() {
        return 0.0;
    }
    a.iter().zip(b).filter(|(x, y)| x.abs_diff(**y) <= READER_SAME_LEVEL).count() as f64 / a.len() as f64
}

/// While the prices show: a look at the panel's area every READER_WATCH_PERIOD (one BitBlt, no
/// OCR); once it no longer looks as when read, twice in a row, the panel closed (or shows other
/// rows, so the prices stand beside the wrong ones) and the prices hide.
/// The Ritual window is told by its grid instead (`compare_ritual`), and read again when it offers other items.
fn watch_panel(app: AppHandle, area: Rect, baseline: Vec<u8>, ritual: Option<Ritual>, run: u64) {
    std::thread::spawn(move || {
        if let Some(ritual) = ritual {
            watch_ritual(&app, area, ritual, run);
            return;
        }
        let mut changed = 0;
        let mut share = 1.0;
        loop {
            std::thread::sleep(READER_WATCH_PERIOD);
            let test_image = {
                let inner = INNER.lock().unwrap();
                if !inner.shown || inner.watching || inner.shown_run != run {
                    drop(inner);
                    // Hidden by hand: how the panel's place looked last tells whether that was missed.
                    log_to_ui(&app, format!("Price reader: stopped looking, {:.0}% of the panel's picture was the same", share * 100.0));
                    return;
                }
                inner.test_image.clone()
            };
            let Some(frame) = look(area, test_image) else {
                continue;
            };
            share = same_share(&baseline, &frame.sample);
            changed = if share < READER_OPEN_SHARE { changed + 1 } else { 0 };
            if changed >= 2 {
                log_to_ui(&app, format!("Price reader: the panel closed ({:.0}% of its picture left), hiding the prices", share * 100.0));
                hide(&app);
                return;
            }
        }
    });
}

/// Where the mouse is in the area, if it is over it.
fn mouse_over(area: Rect, mouse: platform::Point) -> Option<(i32, i32)> {
    let (x, y) = (mouse.x - area.x, mouse.y - area.y);
    ((0..area.width).contains(&x) && (0..area.height).contains(&y)).then_some((x, y))
}

fn watch_ritual(app: &AppHandle, area: Rect, mut was: Ritual, run: u64) {
    let (mut last, mut times) = (RitualLook::Same, 0);
    let (mut drawn, mut before) = (Vec::new(), Vec::<Rect>::new());
    loop {
        std::thread::sleep(READER_WATCH_PERIOD);
        let covers = || {
            let inner = INNER.lock().unwrap();
            (inner.shown && inner.ritual_on() && inner.shown_run == run).then(|| inner.covers.clone())
        };
        let Some(now) = covers() else {
            return;
        };
        let Some(pixels) = platform::capture(area) else {
            continue;
        };
        // Prices just sent again may still stand as before.
        let both: Vec<Rect> = drawn.iter().chain(&now).copied().collect();
        drawn = now;
        let (look, changed) = compare_ritual(&mut was, &pixels, area.width, &both, mouse_over(area, platform::cursor_pos()));
        // Twice in a row, as below.
        let still: Vec<_> = changed.iter().filter(|item| before.contains(item)).map(|item| (area.x + item.x, area.y + item.y)).collect();
        // A tooltip from one item to the next is not one lasting change.
        let same = look == last && (look != RitualLook::SomeItems || changed == before);
        before = changed;
        let news = {
            let mut inner = INNER.lock().unwrap();
            let news = inner.shown_run == run && inner.ritual_on() && inner.changed != still;
            if news {
                inner.changed = still;
            }
            news
        };
        if news && let Err(e) = place(app) {
            log_to_ui(app, format!("Price reader: {e}"));
        }
        times = if same { times + 1 } else { 1 };
        last = look;
        if last == RitualLook::Same || times < last.looks() || covers().is_none() {
            continue;
        }
        let closed = last == RitualLook::Closed;
        log_to_ui(app, format!("Price reader: the Ritual window {}", if closed { "closed, hiding the prices" } else { "offers other items, reading it again" }));
        hide(app);
        if !closed {
            read_again(app, &was);
        }
        return;
    }
}

/// The Ritual window looks changed: reads it, and only it, again. A tooltip may be in the way for a moment.
fn read_again(app: &AppHandle, was: &Ritual) {
    for _ in 0..RITUAL_REREADS {
        std::thread::sleep(RITUAL_REREAD_DELAY);
        // The player pressed the key meanwhile.
        if INNER.lock().unwrap().ritual_on() {
            return;
        }
        match read_open_ritual(app, Some(was)) {
            Ok(true) => return,
            Ok(false) => std::thread::sleep(READER_WATCH_PERIOD),
            Err(e) => {
                log_to_ui(app, format!("Price reader: {e}"));
                return;
            }
        }
    }
    log_to_ui(app, "Price reader: the Ritual window closed".into());
}

/// A small picture of the area for telling frames apart: grey, every 8th pixel of every 8th row.
pub fn frame_sample(pixels: &[u8], width: i32) -> Vec<u8> {
    frame_sample_every(pixels, width, 8)
}

fn frame_sample_every(pixels: &[u8], width: i32, step: usize) -> Vec<u8> {
    let w = width.max(1) as usize;
    let rows = pixels.len() / 4 / w;
    let mut out = Vec::with_capacity((rows / step + 1) * (w / step + 1));
    for y in (0..rows).step_by(step) {
        for x in (0..w).step_by(step) {
            let px = &pixels[(y * w + x) * 4..(y * w + x) * 4 + 3];
            out.push(((u32::from(px[0]) * 114 + u32::from(px[1]) * 587 + u32::from(px[2]) * 299) / 1000) as u8);
        }
    }
    out
}

/// Mean difference of two samples (0..255); another size counts as all different. A few levels
/// of the game moving at the area's edges stay below READER_STILL_DIFF.
pub fn frame_diff(a: &[u8], b: &[u8]) -> f64 {
    if a.len() != b.len() || a.is_empty() {
        return 255.0;
    }
    a.iter().zip(b).map(|(x, y)| f64::from(x.abs_diff(*y))).sum::<f64>() / a.len() as f64
}

/// Watch mode on or off (its hotkey). On: the panel's area is looked at every READER_LIVE_PERIOD
/// while the game is in front, read again (OCR) once it changed and holds still, and the prices
/// follow (open, scroll, close); the prices window shows a badge the whole time.
pub fn toggle_watch(app: &AppHandle) {
    let (on, run) = {
        let mut inner = INNER.lock().unwrap();
        inner.watching = !inner.watching;
        inner.watch_run += 1;
        // The Ritual window's prices, on screen or coming, still need theirs to be hidden with it.
        if !inner.ritual_on() {
            inner.baseline = None;
        }
        (inner.watching, inner.watch_run)
    };
    log_to_ui(app, format!("Price reader: watch mode {}", if on { "on" } else { "off" }));
    if on {
        let app = app.clone();
        std::thread::spawn(move || watch_loop(app, run));
    } else {
        hide(app);
    }
}

/// One look at the panel's area: a sample to compare frames, whether it may hold a panel at all
/// (the parchment is light; a dark area is no panel and needs no OCR), and how to read it.
struct Frame {
    sample: Vec<u8>,
    light: bool,
    pixels: Option<Vec<u8>>,
    file: Option<PathBuf>,
}

fn look(area: Rect, test_image: Option<PathBuf>) -> Option<Frame> {
    match test_image {
        Some(path) => {
            // Test instance: the picture file stands for the screen; its name and time tell frames apart.
            let none = path.as_os_str() == "none";
            let stamp = std::fs::metadata(&path)
                .and_then(|m| m.modified())
                .map(|t| format!("{t:?}"))
                .unwrap_or_default();
            let key = format!("{}|{stamp}", path.display());
            let mut hash = 0xcbf29ce484222325u64;
            for b in key.bytes() {
                hash = (hash ^ u64::from(b)).wrapping_mul(0x100000001b3);
            }
            Some(Frame {
                sample: hash.to_le_bytes().repeat(8),
                light: !none,
                pixels: None,
                file: (!none).then_some(path),
            })
        }
        None => {
            let pixels = platform::capture(area)?;
            Some(Frame {
                sample: frame_sample(&pixels, area.width),
                light: brightness(&pixels) >= READER_MIN_BRIGHTNESS,
                pixels: Some(pixels),
                file: None,
            })
        }
    }
}

/// Where the panel stands across `pixels` (BGRA, `width` wide): the widest run of light columns
/// (the parchment; the game around it is darker), short dark gaps (icon frames, text) bridged.
/// None when no run covers READER_PANEL_MIN_SHARE of the width (no panel there).
pub fn panel_columns(pixels: &[u8], width: i32) -> Option<(i32, i32)> {
    let w = width.max(1) as usize;
    let rows = pixels.len() / 4 / w;
    if rows == 0 {
        return None;
    }
    let column = |x: usize| {
        let (mut sum, mut n) = (0u32, 0u32);
        for y in (0..rows).step_by(4) {
            let p = &pixels[(y * w + x) * 4..(y * w + x) * 4 + 3];
            sum += (u32::from(p[0]) * 114 + u32::from(p[1]) * 587 + u32::from(p[2]) * 299) / 1000;
            n += 1;
        }
        f64::from(sum) / f64::from(n.max(1))
    };
    let light: Vec<bool> = (0..w).map(|x| column(x) >= READER_MIN_BRIGHTNESS).collect();
    let gap = (w / 30).max(2);
    let (mut best, mut start, mut last_light) = (None::<(usize, usize)>, None::<usize>, 0usize);
    for (x, &on) in light.iter().enumerate() {
        if on {
            if start.is_none() {
                start = Some(x);
            }
            last_light = x;
        } else if let Some(s) = start
            && x - last_light > gap
        {
            if best.is_none_or(|(a, b)| last_light - s > b - a) {
                best = Some((s, last_light));
            }
            start = None;
        }
    }
    if let Some(s) = start
        && best.is_none_or(|(a, b)| last_light - s > b - a)
    {
        best = Some((s, last_light));
    }
    let (a, b) = best?;
    // The panel has darker game on both sides: a run reaching the region's edge is a light scene
    // around it, not the panel (the game log of 2026-12-15 had "0..498" and "14..763").
    let inside = a > 0 && b + 1 < w;
    ((b - a + 1) as f64 >= w as f64 * READER_PANEL_MIN_SHARE && inside).then_some((a as i32, b as i32 + 1))
}

/// The panel's columns with their margin, when they can be trusted: enough lines were read and every one lies
/// inside. A bright game around the panel makes the run wider (safe), never one that cuts text.
fn text_columns(found: Option<(i32, i32)>, lines: &[Line], area: Rect) -> Option<(i32, i32)> {
    let (x0, x1) = found?;
    let (x0, x1) = (x0 - READER_PANEL_MARGIN, x1 + READER_PANEL_MARGIN);
    let inside = lines.iter().all(|l| l.x - area.x >= x0 && l.x + l.width - area.x <= x1);
    (lines.len() >= READER_PANEL_MIN_LINES && inside).then_some((x0.max(0), x1.min(area.width)))
}

/// The columns `x0..x1` of a picture (BGRA, `width` wide).
fn cut_columns(pixels: &[u8], width: i32, x0: i32, x1: i32) -> Vec<u8> {
    pixels.chunks_exact(width as usize * 4).flat_map(|row| &row[x0 as usize * 4..x1 as usize * 4]).copied().collect()
}

/// What watch mode costs, logged every READER_STATS_PERIOD: looks (screen grabs) and reads (OCR).
#[derive(Default)]
struct WatchStats {
    looks: u32,
    look_ms: f64,
    look_max: f64,
    reads: u32,
    read_ms: f64,
    read_max: f64,
}

impl WatchStats {
    fn line(&self, seconds: f64, area: Option<Rect>) -> String {
        let avg = |sum: f64, n: u32| if n == 0 { 0.0 } else { sum / f64::from(n) };
        let size = area.map_or("-".into(), |a| format!("{}×{} px", a.width, a.height));
        format!(
            "Price reader (watching) over {seconds:.0} s: {} looks of {size} (avg {:.1} ms, max {:.1} ms), {} reads (avg {:.0} ms, max {:.0} ms), busy {:.1}% of one core",
            self.looks,
            avg(self.look_ms, self.looks),
            self.look_max,
            self.reads,
            avg(self.read_ms, self.reads),
            self.read_max,
            (self.look_ms + self.read_ms) / (seconds * 10.0),
        )
    }
}

fn watch_loop(app: AppHandle, run: u64) {
    winrt();
    let mut previous: Option<Vec<u8>> = None;
    let mut read: Option<Vec<u8>> = None;
    let mut empty_reads = 0;
    let mut stats = WatchStats::default();
    let mut stats_since = std::time::Instant::now();
    let mut last_area = None;
    let stats_period = if platform::is_test_instance() { READER_STATS_PERIOD_TEST } else { READER_STATS_PERIOD };
    loop {
        if stats_since.elapsed() >= stats_period {
            log_to_ui(&app, stats.line(stats_since.elapsed().as_secs_f64(), last_area));
            stats = WatchStats::default();
            stats_since = std::time::Instant::now();
        }
        std::thread::sleep(READER_LIVE_PERIOD);
        let (lang, region, test_image, mut columns) = {
            let inner = INNER.lock().unwrap();
            if !inner.watching || inner.watch_run != run {
                return;
            }
            (inner.lang.clone(), inner.region, inner.test_image.clone(), inner.columns)
        };
        let state = app.state::<AppState>();
        let Some(game) = state.hwnd_of(Game::Poe2).filter(|_| state.page_is_ready()).and_then(platform::client_rect) else {
            // The game away: `on_foreground` hid the window; read anew on return, once the page listens.
            previous = None;
            read = None;
            continue;
        };
        let region_area = region_rect(game, region);
        if region_area.width < 16 || region_area.height < 16 {
            continue;
        }
        if columns.is_some_and(|(found_in, _, _)| found_in != game) {
            columns = None;
            INNER.lock().unwrap().columns = None;
            previous = None;
            read = None;
        }
        let area = match columns {
            Some((_, x0, x1)) => Rect { x: region_area.x + x0, width: x1 - x0, ..region_area },
            None => region_area,
        };
        last_area = Some(area);
        let left = INNER.lock().unwrap().left_by_poe1();
        if left {
            hide(&app);
        }
        if !INNER.lock().unwrap().follow_panel(area) {
            previous = None;
            read = None;
            continue;
        }
        let looked = std::time::Instant::now();
        let Some(frame) = look(area, test_image) else {
            continue;
        };
        if INNER.lock().unwrap().ritual_on() {
            continue;
        }
        let ms = looked.elapsed().as_secs_f64() * 1000.0;
        stats.looks += 1;
        stats.look_ms += ms;
        stats.look_max = stats.look_max.max(ms);
        let still = previous.as_deref().is_some_and(|p| frame_diff(p, &frame.sample) < READER_STILL_DIFF);
        previous = Some(frame.sample.clone());
        if !frame.light {
            // No panel: no prices, the badge stays.
            if read.take().is_some() || !shown() {
                let _ = show_labels(&app, Vec::new());
            }
            continue;
        }
        let new = read.as_deref().is_none_or(|r| frame_diff(r, &frame.sample) >= READER_STILL_DIFF);
        if !still || !new {
            if !shown() {
                let _ = show_labels(&app, Vec::new());
            }
            continue;
        }
        // Changed since the last read and held still for one look (a scroll has stopped): read it.
        read = Some(frame.sample);
        let started = std::time::Instant::now();
        let found = match &frame.pixels {
            Some(pixels) if columns.is_none() => panel_columns(pixels, area.width),
            _ => None,
        };
        let lines = match (frame.pixels, frame.file) {
            (Some(pixels), _) => ocr_pixels(&pixels, area, &lang),
            (None, Some(path)) => ocr_file(&path, &lang, region, area),
            _ => continue,
        };
        let ms = started.elapsed().as_secs_f64() * 1000.0;
        stats.reads += 1;
        stats.read_ms += ms;
        stats.read_max = stats.read_max.max(ms);
        match lines {
            Ok(lines) => {
                // Text found where the panel's columns are: from now on only they are looked at.
                if let Some((x0, x1)) = text_columns(found, &lines, area) {
                    INNER.lock().unwrap().columns = Some((game, x0, x1));
                    previous = None;
                    read = None;
                    log_to_ui(&app, format!("Price reader (watching): panel found at columns {x0}..{x1} of {} px, looking there only", region_area.width));
                }
                // Nothing to read in the narrowed area several times: look at the whole region again.
                empty_reads = if lines.is_empty() && columns.is_some() { empty_reads + 1 } else { 0 };
                if empty_reads >= 3 {
                    INNER.lock().unwrap().columns = None;
                    empty_reads = 0;
                    log_to_ui(&app, "Price reader (watching): no text in the panel's columns, looking at the whole area again".into());
                }
                let elapsed_ms = started.elapsed().as_millis();
                log_to_ui(&app, format!("Price reader (watching): {} lines read in {elapsed_ms} ms", lines.len()));
                // The Ritual window may have been read meanwhile.
                if INNER.lock().unwrap().ritual_on() {
                    continue;
                }
                let _ = app.emit_to(POPUP_WINDOW, READER_LINES_EVENT, LinesPayload { lines, area, elapsed_ms });
            }
            Err(e) => log_to_ui(&app, format!("Price reader: {e}")),
        }
    }
}

pub fn hide(app: &AppHandle) {
    let was = {
        let mut inner = INNER.lock().unwrap();
        platform::set_escape_pass_enabled(false);
        inner.drop_prices()
    };
    let _ = place(app);
    if was {
        log_to_ui(app, "Price reader: hidden".into());
    }
}

/// What the reader window shows now (its page may load after the labels were sent).
pub fn last_labels() -> Option<serde_json::Value> {
    INNER.lock().unwrap().labels()
}

pub fn shown() -> bool {
    INNER.lock().unwrap().shown
}

/// The game whose prices show, if any do.
pub fn shown_for() -> Option<Game> {
    let inner = INNER.lock().unwrap();
    inner.shown.then_some(inner.game)
}

/// Built on the first prices, kept (hidden) after that: transparent, no frame, never takes the
/// focus, click-through.
///
/// Its page is PoE 2's for both games: it only draws the labels it gets.
fn window(app: &AppHandle) -> Result<WebviewWindow, String> {
    // One at a time: the page's labels come in bursts (prices loading), and two calls each building
    // a window left one nobody hid, so the prices never went away.
    static BUILDING: Mutex<()> = Mutex::new(());
    let _one = BUILDING.lock().unwrap();
    if let Some(window) = app.get_webview_window(LABEL) {
        return Ok(window);
    }
    let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App(Game::Poe2.page().into()))
        .title("Price of Exile — price reader")
        .inner_size(READER_LABEL_WIDTH_LOGICAL, 400.0)
        .visible(false)
        .focused(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .build()
        .map_err(|e| e.to_string())?;
    let hwnd = window.hwnd().map_err(|e| e.to_string())?.0 as platform::RawHwnd;
    platform::make_no_activate(hwnd);
    let _ = window.set_ignore_cursor_events(true);
    platform::tune_webview(&window);
    Ok(window)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn watch_mode_waits_for_the_ritual_window_and_goes_on_after_the_other_game() {
        let area = Rect { x: 1, y: 2, width: 3, height: 4 };
        let grid = ritual::Grid { x: 0.0, y: 0.0, cell: 50.0 };
        let ritual = || Some(Ritual { grid, lines: 1.0, lines_shown: 0.0, items: Vec::new(), mouse: None, offer: Vec::new(), read_at: std::time::Instant::now(), repeats: 0 });
        let label = |width: Option<i32>| -> Label {
            serde_json::from_value(serde_json::json!({ "y": 0, "height": 1, "width": width, "text": "1 c", "kind": "price" })).unwrap()
        };
        // PoE 1 was read last: the badge and the prices are PoE 2's again.
        let mut inner = Inner { game: Game::Poe1, watching: true, ..IDLE };
        assert!(!inner.watched());
        assert!(inner.follow_panel(area));
        assert!(inner.watched() && inner.active && inner.area.is_some_and(|a| a.width == 3));
        assert!(inner.takes(&[label(None)]) && inner.takes(&[]) && !inner.takes(&[label(Some(50))]));
        // PoE 1 left with its prices up, or before they came: they go first, then the panel as ever.
        for shown in [true, false] {
            let mut left = Inner { game: Game::Poe1, watching: true, active: true, shown, ritual: ritual(), ..IDLE };
            assert!(left.left_by_poe1());
            assert_eq!(left.drop_prices(), shown);
            assert!(left.follow_panel(area) && left.watched() && !left.shown && !left.left_by_poe1());
        }
        // Its prices up or coming: watch mode leaves them alone, and an earlier read's prices do not take their place.
        inner.ritual = ritual();
        inner.area = None;
        assert!(!inner.left_by_poe1());
        assert!(!inner.follow_panel(area) && inner.ritual.is_some() && inner.area.is_none());
        assert!(!inner.watched());
        assert!(inner.takes(&[label(Some(50))]) && !inner.takes(&[label(None)]));
        // Hidden: the panel again.
        inner.active = false;
        assert!(inner.follow_panel(area) && inner.ritual.is_none() && inner.watched());
    }

    #[test]
    fn the_panel_scales_with_the_game_height_from_its_left_edge() {
        let game = Rect {
            x: 100,
            y: 50,
            width: 1920,
            height: 1080,
        };
        let r = region_rect(game, READER_REGION);
        assert_eq!(r.x, 100 + (READER_REGION[0] * 1080.0).round() as i32);
        assert_eq!(r.y, 50 + (READER_REGION[1] * 1080.0).round() as i32);
        // A 21:9 game: the same panel, the same distance from the left.
        let wide = region_rect(
            Rect {
                width: 2520,
                ..game
            },
            READER_REGION,
        );
        assert_eq!((wide.x, wide.width), (r.x, r.width));
        // Narrower than the region: cut at the window's edge.
        let narrow = region_rect(Rect { width: 300, ..game }, READER_REGION);
        assert_eq!(narrow.x + narrow.width, 100 + 300);
    }

    /// Local only: `READER_SAMPLES=<folder of pictures> cargo test reader_samples -- --ignored --nocapture`
    /// reads each picture as the reader would (it stands for the game window) and prints the lines.
    #[test]
    #[ignore]
    fn reader_samples() {
        let Ok(dir) = std::env::var("READER_SAMPLES") else {
            return;
        };
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            for lang in ["en", "ru"] {
                let area = Rect { x: 0, y: 0, width: 1000, height: 1000 };
                let lines = ocr_file(&path, lang, READER_REGION, area).unwrap();
                println!("== {} {lang}", path.display());
                for line in lines {
                    println!("  {}", line.text);
                }
            }
        }
    }

    #[test]
    fn a_panel_is_told_from_a_scene_as_light_as_it() {
        // 128×128: parchment with rows of text, against snow with rocks of the same mean brightness.
        let picture = |level: &dyn Fn(usize, usize) -> u8| -> Vec<u8> {
            (0..128 * 128).flat_map(|i| { let v = level(i % 128, i / 128); [v, v, v, 255] }).collect()
        };
        let panel = picture(&|_, y| if y % 16 < 8 { 150 } else { 90 });
        let snow = picture(&|x, y| if (x / 16 + y / 48) % 2 == 0 { 200 } else { 40 });
        assert!((brightness(&panel) - brightness(&snow)).abs() < 12.0, "as light as the panel");
        let sample = |pixels: &[u8]| frame_sample(pixels, 128);
        assert!(same_share(&sample(&panel), &sample(&snow)) < READER_OPEN_SHARE);
        // Still open: the same picture, a little lighter (fading in), or a tooltip over a third of it.
        let lighter = picture(&|_, y| if y % 16 < 8 { 158 } else { 98 });
        let tooltip = picture(&|_, y| if y < 40 { 10 } else if y % 16 < 8 { 150 } else { 90 });
        assert_eq!(same_share(&sample(&panel), &sample(&panel)), 1.0);
        assert_eq!(same_share(&sample(&panel), &sample(&lighter)), 1.0);
        assert!(same_share(&sample(&panel), &sample(&tooltip)) >= READER_OPEN_SHARE);
        assert_eq!(same_share(&sample(&panel), &sample(&panel)[..10]), 0.0);
    }

    /// Local only: `READER_SAMPLES=<folder> cargo test --release reader_closing -- --ignored --nocapture`:
    /// each picture's panel against the game elsewhere on the same picture, by the old check
    /// (brightness below 0.6 of the panel's) and by the picture, and what a check costs.
    #[test]
    #[ignore]
    fn reader_closing() {
        let Ok(dir) = std::env::var("READER_SAMPLES") else {
            return;
        };
        winrt();
        let (mut looks, mut old_missed, mut missed, mut max) = (0, 0, 0, 0.0f64);
        let (mut old_time, mut time) = (std::time::Duration::ZERO, std::time::Duration::ZERO);
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            let file = StorageFile::GetFileFromPathAsync(&HSTRING::from(path.as_os_str())).unwrap().join().unwrap();
            let stream = file.OpenAsync(FileAccessMode::Read).unwrap().join().unwrap();
            let decoder = BitmapDecoder::CreateAsync(&stream).unwrap().join().unwrap();
            let (w, h) = (decoder.PixelWidth().unwrap() as i32, decoder.PixelHeight().unwrap() as i32);
            let all = decoder
                .GetPixelDataTransformedAsync(
                    windows::Graphics::Imaging::BitmapPixelFormat::Bgra8,
                    BitmapAlphaMode::Premultiplied,
                    &BitmapTransform::new().unwrap(),
                    ExifOrientationMode::IgnoreExifOrientation,
                    ColorManagementMode::DoNotColorManage,
                )
                .unwrap()
                .join()
                .unwrap()
                .DetachPixelData()
                .unwrap()
                .to_vec();
            let cut = |r: Rect| -> Vec<u8> {
                (r.y..r.y + r.height).flat_map(|y| all[((y * w + r.x) * 4) as usize..((y * w + r.x + r.width) * 4) as usize].iter().copied()).collect()
            };
            let region = region_rect(Rect { x: 0, y: 0, width: w, height: h }, READER_REGION);
            let panel = cut(region);
            let (light, sample) = (brightness(&panel), frame_sample(&panel, region.width));
            for x in (region.x + region.width + h / 20..w - region.width).step_by((h / 20) as usize) {
                for y in (0..h - region.height).step_by((h / 20) as usize) {
                    let scene = cut(Rect { x, y, ..region });
                    let started = std::time::Instant::now();
                    let old = brightness(&scene) < light * 0.6;
                    old_time += started.elapsed();
                    let started = std::time::Instant::now();
                    let share = same_share(&sample, &frame_sample(&scene, region.width));
                    time += started.elapsed();
                    looks += 1;
                    old_missed += u32::from(!old);
                    missed += u32::from(share >= READER_OPEN_SHARE);
                    max = max.max(share);
                }
            }
        }
        println!("{looks} scenes: brightness missed {old_missed}, picture missed {missed} (most alike {:.0}%)", max * 100.0);
        println!("per check: brightness {:?}, picture {:?}", old_time / looks, time / looks);
        assert_eq!(missed, 0);
    }

    #[test]
    fn frames_differ_by_their_content_not_by_noise() {
        let panel = [190u8, 190, 190, 255].repeat(64 * 64);
        let mut noisy = panel.clone();
        // The game moving in a corner (8×8 pixels): a few pixels change a lot.
        for y in 0..8 {
            for px in noisy[y * 64 * 4..(y * 64 + 8) * 4].chunks_mut(4) {
                px[..3].copy_from_slice(&[20, 20, 20]);
            }
        }
        let scrolled = [120u8, 120, 120, 255].repeat(64 * 64);
        let (a, b, c) = (frame_sample(&panel, 64), frame_sample(&noisy, 64), frame_sample(&scrolled, 64));
        assert_eq!(a.len(), 64);
        assert!(frame_diff(&a, &b) < READER_STILL_DIFF, "{}", frame_diff(&a, &b));
        assert!(frame_diff(&a, &c) >= READER_STILL_DIFF);
        assert_eq!(frame_diff(&a, &a[..10]), 255.0);
    }

    #[test]
    fn the_panel_s_columns_need_enough_text_inside_them() {
        let area = Rect { x: 100, y: 0, width: 600, height: 400 };
        let line = |x: i32, width: i32| Line { text: "1x Orb".into(), x, y: 0, width, height: 10 };
        let lines = vec![line(160, 200), line(160, 300), line(160, 250)];
        assert_eq!(text_columns(Some((40, 560)), &lines, area), Some((28, 572)));
        assert_eq!(text_columns(Some((5, 595)), &lines, area), Some((0, 600)));
        assert_eq!(text_columns(Some((40, 560)), &lines[..2], area), None);
        assert_eq!(text_columns(Some((40, 300)), &lines, area), None, "a line sticks out");
        assert_eq!(text_columns(None, &lines, area), None);
        let picture: Vec<u8> = (0..2 * 4u8).flat_map(|i| [i; 4]).collect();
        assert_eq!(cut_columns(&picture, 4, 1, 3), [1, 2, 5, 6].iter().flat_map(|&i| [i; 4]).collect::<Vec<u8>>());
    }

    /// Local only: `READER_SAMPLES=<folder> cargo test reader_narrowing -- --ignored --nocapture`:
    /// the panel's columns found on each picture, and OCR of the whole region against the narrowed one.
    #[test]
    #[ignore]
    fn reader_narrowing() {
        use windows::Graphics::Imaging::BitmapPixelFormat;
        let Ok(dir) = std::env::var("READER_SAMPLES") else {
            return;
        };
        winrt();
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            let file = StorageFile::GetFileFromPathAsync(&HSTRING::from(path.as_os_str())).unwrap().join().unwrap();
            let stream = file.OpenAsync(FileAccessMode::Read).unwrap().join().unwrap();
            let decoder = BitmapDecoder::CreateAsync(&stream).unwrap().join().unwrap();
            let (w, h) = (decoder.PixelWidth().unwrap() as i32, decoder.PixelHeight().unwrap() as i32);
            let region = region_rect(Rect { x: 0, y: 0, width: w, height: h }, READER_REGION);
            let t = BitmapTransform::new().unwrap();
            t.SetBounds(BitmapBounds { X: region.x as u32, Y: region.y as u32, Width: region.width as u32, Height: region.height as u32 }).unwrap();
            let data = decoder
                .GetPixelDataTransformedAsync(BitmapPixelFormat::Bgra8, BitmapAlphaMode::Premultiplied, &t, ExifOrientationMode::IgnoreExifOrientation, ColorManagementMode::DoNotColorManage)
                .unwrap()
                .join()
                .unwrap()
                .DetachPixelData()
                .unwrap()
                .to_vec();
            let columns = panel_columns(&data, region.width);
            println!("== {} region {}x{} columns {columns:?}", path.display(), region.width, region.height);
            let time = |area: Rect| {
                let lang = if path.to_string_lossy().contains("377131") { "ru" } else { "en" };
                let started = std::time::Instant::now();
                let lines = ocr_file(&path, lang, READER_REGION, area).unwrap();
                (started.elapsed().as_millis(), lines.len())
            };
            let full = time(region);
            println!("   full: {full:?} (ms, lines)");
        }
    }

    /// A row of pixels repeated `rows` times: `dark` columns at both sides, light between, with a
    /// dark icon frame inside.
    fn panel_picture(width: usize, rows: usize, left: usize, right: usize) -> Vec<u8> {
        let mut row = Vec::new();
        for x in 0..width {
            let light = x >= left && x < right && !(left + 20..left + 24).contains(&x);
            row.extend_from_slice(if light { &[170, 185, 200, 255] } else { &[30, 30, 35, 255] });
        }
        row.repeat(rows)
    }

    #[test]
    fn finds_the_panel_columns_across_icon_frames() {
        let pixels = panel_picture(600, 40, 40, 560);
        assert_eq!(panel_columns(&pixels, 600), Some((40, 560)));
        // A narrow light strip is no panel.
        let strip = panel_picture(600, 40, 100, 160);
        assert_eq!(panel_columns(&strip, 600), None);
        assert_eq!(panel_columns(&[30, 30, 35, 255].repeat(600 * 40), 600), None);
        // Light up to an edge of the region: a light scene, not the panel.
        assert_eq!(panel_columns(&panel_picture(600, 40, 0, 400), 600), None);
        assert_eq!(panel_columns(&panel_picture(600, 40, 14, 600), 600), None);
    }

    #[test]
    fn stats_say_how_busy_the_watch_is() {
        let stats = WatchStats { looks: 200, look_ms: 1200.0, look_max: 19.0, reads: 3, read_ms: 300.0, read_max: 140.0 };
        let area = Rect { x: 0, y: 0, width: 520, height: 660 };
        let line = stats.line(60.0, Some(area));
        assert!(line.contains("200 looks of 520×660 px (avg 6.0 ms, max 19.0 ms)"), "{line}");
        assert!(line.contains("3 reads (avg 100 ms, max 140 ms)"), "{line}");
        // 1.5 s of work in 60 s: 2.5 % of one core.
        assert!(line.contains("busy 2.5% of one core"), "{line}");
    }

    #[test]
    fn tells_what_became_of_the_ritual_window() {
        use crate::ritual::tests::Scene;
        let cell = 1080.0 * crate::constants::RITUAL_CELL;
        let grid = ritual::Grid { x: 0.0, y: 0.0, cell };
        let side = |cells: usize| (cells as f64 * cell).round() as i32;
        let look_at = |scene: &Scene| {
            let area = Rect { x: scene.grid.x.round() as i32, y: scene.grid.y.round() as i32, width: side(RITUAL_COLUMNS), height: side(RITUAL_ROWS) };
            (cut(&scene.pixels, 1920, area), area)
        };
        let window = |items: &[(&str, usize)]| {
            let mut scene = Scene::open(1920, 1080, 210.0);
            for (name, column) in items {
                scene.item(name, *column, 0);
            }
            look_at(&scene)
        };
        // Items as (column, width, height) in cells.
        let state = |pixels: &[u8], area: Rect, items: &[(usize, usize, usize)]| {
            ritual_state(pixels, area, grid, items.iter().map(|&(x, w, h)| Rect { x: side(x), y: 0, width: side(w), height: side(h) }))
        };
        // On an empty cell, or elsewhere.
        let (inside, elsewhere) = (Some((side(11), side(9))), None);
        let look = |was: &mut Ritual, pixels: &[u8], mouse| compare_ritual(was, pixels, side(RITUAL_COLUMNS), &[], mouse).0;
        let (first, area) = window(&[("UNIQUE::Mageblood", 0), ("ITEM::Omen of Whittling", 4)]);
        let width = area.width;
        let mut was = state(&first, area, &[(0, 2, 1), (4, 1, 1)]);
        assert!(was.lines > 0.8, "{}", was.lines);
        assert_eq!(look(&mut was, &first, elsewhere), RitualLook::Same);
        let mut tooltip = first.clone();
        tooltip[..(area.height / 3 * width * 4) as usize].fill(5);
        assert_eq!(look(&mut was, &tooltip, inside), RitualLook::Same);
        // Of something else: it goes in a moment, larger items stay.
        assert_eq!(look(&mut was, &tooltip, elsewhere), RitualLook::SomeItems);
        assert!(RitualLook::SomeItems.looks() > RitualLook::OtherItems.looks());
        let (rerolled, _) = window(&[("UNIQUE::Headhunter", 0), ("ITEM::Omen of Greater Annulment", 4)]);
        let (bought, _) = window(&[("ITEM::Omen of Whittling", 4)]);
        for mouse in [inside, elsewhere] {
            assert_eq!(look(&mut was, &rerolled, mouse), RitualLook::OtherItems);
        }
        // One of two bought: its price goes, and the window is read again once the mouse is off it.
        for (mouse, look) in [(inside, RitualLook::Same), (elsewhere, RitualLook::SomeItems)] {
            assert_eq!(compare_ritual(&mut was, &bought, width, &[], mouse), (look, vec![Rect { x: 0, y: 0, width: side(2), height: side(1) }]));
        }
        // The one left turned grey: too dear now.
        let mut grey = first.clone();
        for row in 0..side(1) {
            let at = |x: usize| ((row * width + side(x)) * 4) as usize;
            grey[at(4)..at(5)].iter_mut().for_each(|p| *p /= 2);
        }
        assert_eq!(look(&mut was, &grey, elsewhere), RitualLook::SomeItems);
        // Also with the mouse on it still.
        assert_eq!(compare_ritual(&mut was, &bought, width, &[], Some((side(1), 5))).1.len(), 1);
        // The game lights the background of the item under the mouse, now or when the window was read.
        for mut lit in [first.clone(), window(&[("UNIQUE::Mageblood", 0), ("ITEM::Omen of Corruption", 4)]).0] {
            let clean = lit.clone();
            for row in 0..side(1) {
                let at = |x: usize| ((row * width + side(x)) * 4) as usize;
                lit[at(4)..at(5)].iter_mut().for_each(|p| *p = p.saturating_add(20));
            }
            let (items, on, off) = ([(0, 2, 1), (4, 1, 1)], Some((side(4) + 5, 5)), Some((side(1), 5)));
            assert_eq!(compare_ritual(&mut state(&clean, area, &items), &lit, width, &[], on), (RitualLook::Same, vec![]));
            let read_lit = || Ritual { mouse: on, ..state(&lit, area, &items) };
            for mouse in [on, off, elsewhere] {
                assert_eq!(compare_ritual(&mut read_lit(), &clean, width, &[], mouse), (RitualLook::Same, vec![]));
            }
            // Bought then: a lit empty cell, and one that is not.
            let gone = window(&[("UNIQUE::Mageblood", 0)]).0;
            let mut gone_lit = gone.clone();
            for row in 0..side(1) {
                let at = |x: usize| ((row * width + side(x)) * 4) as usize;
                gone_lit[at(4)..at(5)].iter_mut().for_each(|p| *p = p.saturating_add(20));
            }
            for (now, mouse) in [(&gone_lit, on), (&gone, off), (&gone, elsewhere)] {
                assert_eq!(compare_ritual(&mut read_lit(), now, width, &[], mouse).1.len(), 1, "{mouse:?}");
            }
        }
        // Read with a tooltip over it, which is gone now.
        let mut under = state(&tooltip, area, &[]);
        assert_eq!(look(&mut under, &first, elsewhere), RitualLook::OtherItems);
        let closed = look_at(&Scene::bare(1920, 1080, 210.0)).0;
        assert_eq!(look(&mut was, &closed, elsewhere), RitualLook::Closed);
        assert_eq!(look(&mut was, &vec![0; first.len()], inside), RitualLook::Closed);

        // Larger items hide lines too.
        let columns = |name| -> Vec<(&str, usize)> { (0..5).map(|i| (name, i * 2)).collect() };
        let small = window(&columns("ITEM::Omen of Whittling")).0;
        let mut omens = state(&small, area, &[0, 2, 4, 6, 8].map(|column| (column, 1, 1)));
        assert_eq!(look(&mut omens, &small, elsewhere), RitualLook::Same);
        assert_eq!(look(&mut omens, &window(&columns("UNIQUE::Kaom's Heart")).0, elsewhere), RitualLook::SomeItems);

        // One omen for another, or a bought one: most of a small item's picture is as dark as an empty cell.
        let omen = |name: &str| window(&[(name, 0)]).0;
        let one = || state(&omen("ITEM::Omen of Whittling"), area, &[(0, 1, 1)]);
        for now in [omen("ITEM::Omen of Greater Annulment"), omen("ITEM::Omen of Sinistral Alchemy"), window(&[]).0] {
            assert_eq!(look(&mut one(), &now, elsewhere), RitualLook::SomeItems);
        }
        // Read again for nothing too often: something moves in the picture.
        let mut moved = omen("ITEM::Omen of Whittling");
        moved[(side(1) * 85 / 100 * width * 4) as usize..].iter_mut().for_each(|p| *p = p.saturating_add(40));
        let mut again = one();
        for _ in 0..RITUAL_RESTLESS_READS {
            assert!(!again.restless());
            assert_eq!(look(&mut again, &moved, elsewhere), RitualLook::SomeItems);
            let before = again;
            again = one();
            again.count_repeats(&before);
        }
        assert_eq!(look(&mut again, &moved, elsewhere), RitualLook::Same);
        let mut other = Ritual { offer: vec![(0, 0, Vec::new())], ..one() };
        other.count_repeats(&again);
        assert!(!other.restless());
    }

    #[test]
    fn the_price_of_an_item_that_looks_different_is_not_shown() {
        let label = |x: i32| serde_json::json!({ "x": x, "y": 10, "text": "1 c" });
        let payload = |labels: &[i32]| Some(serde_json::json!({ "labels": labels.iter().map(|x| label(*x)).collect::<Vec<_>>(), "top": 0 }));
        let mut inner = Inner { last: payload(&[1, 2, 3]), ..IDLE };
        assert_eq!(inner.labels(), payload(&[1, 2, 3]));
        inner.changed = vec![(2, 10), (3, 11)];
        assert_eq!(inner.labels(), payload(&[1, 3]));
        assert_eq!(IDLE.labels(), None);
    }

    /// The labels as `item-label.ts` and `reader-window.ts` draw them, on a small screen with display scaling.
    #[test]
    fn prices_on_the_items_are_no_change_of_them() {
        use crate::ritual::tests::Scene;
        for (screen, scale) in [((1920, 1080), 1.0_f64), ((1920, 1080), 1.5), ((1920, 1080), 1.75), ((1280, 720), 1.0), ((1280, 720), 1.25), ((1280, 720), 1.5)] {
            let cell: f64 = screen.1 as f64 * crate::constants::RITUAL_CELL;
            let side = |cells: usize| (cells as f64 * cell).round() as i32;
            let place = |scene: &Scene| Rect { x: scene.grid.x.round() as i32, y: scene.grid.y.round() as i32, width: side(RITUAL_COLUMNS), height: side(RITUAL_ROWS) };
            let window = |name: &str| {
                let mut scene = Scene::open(screen.0, screen.1, 210.0 * screen.1 as f64 / 1080.0);
                (0..6).for_each(|i| scene.item(name, i % 2 * 3, i / 2));
                let area = place(&scene);
                (cut(&scene.pixels, screen.0 as i32, area), area)
            };
            let (clean, area) = window("ITEM::Omen of Whittling");
            let items: Vec<Rect> = (0..6).map(|i| Rect { x: side(i % 2 * 3), y: side(i / 2), width: side(1), height: side(1) }).collect();
            let labels: Vec<Label> = items
                .iter()
                .enumerate()
                .map(|(i, r)| {
                    serde_json::from_value(serde_json::json!({ "x": area.x + r.x, "y": area.y + r.y, "width": r.width, "height": r.height, "text": "1 c", "kind": "price", "top": i == 2 })).unwrap()
                })
                .collect();
            let draw = |pixels: &mut Vec<u8>| {
                for (label, item) in labels.iter().zip(&items) {
                    let glow = if label.top { 5.0 * scale } else { 0.0 };
                    let high = (13.0 * scale).max((cell / scale * 0.29).round() * scale);
                    let bottom = f64::from(item.y + item.height) - scale;
                    for y in (bottom - high - glow).max(0.0) as i32..((bottom + glow) as i32).min(area.height) {
                        for x in (f64::from(item.x) - glow).max(0.0) as i32..(f64::from(item.x + item.width) + glow) as i32 {
                            let at = ((y * area.width + x) * 4) as usize;
                            pixels[at..at + 3].fill(200);
                        }
                    }
                }
            };
            let covers = label_covers(&labels, area, scale);
            let grid = ritual::Grid { x: 0.0, y: 0.0, cell };
            let mut was = ritual_state(&clean, area, grid, items.iter().copied());
            let mut priced = clean.clone();
            draw(&mut priced);
            assert_eq!(compare_ritual(&mut was, &priced, area.width, &covers, None), (RitualLook::Same, vec![]), "{screen:?} at {scale}");
            // The dearest one's price leaves too little of the smallest cells, its own and the one below.
            let all = |changed: &[Rect]| items.iter().enumerate().all(|(i, item)| changed.contains(item) || cell / scale <= 30.0 && [2, 4].contains(&i));
            // Without knowing where they are they would look like other items.
            assert_ne!(compare_ritual(&mut was, &priced, area.width, &[], None).0, RitualLook::Same);
            // All bought, and the prices still there.
            let mut empty = cut(&Scene::open(screen.0, screen.1, 210.0 * screen.1 as f64 / 1080.0).pixels, screen.0 as i32, area);
            draw(&mut empty);
            assert!(all(&compare_ritual(&mut was, &empty, area.width, &covers, None).1), "{screen:?} at {scale}");
            for other in ["ITEM::Omen of Greater Annulment", "ITEM::Omen of Sinistral Alchemy", "ITEM::Omen of Dextral Erasure", "ITEM::Omen of Corruption"] {
                let mut now = window(other).0;
                draw(&mut now);
                let (look, changed) = compare_ritual(&mut was, &now, area.width, &covers, None);
                assert!(look == RitualLook::OtherItems && all(&changed), "{other}, {screen:?} at {scale}");
            }
        }
    }

    #[test]
    fn bmp_header_is_top_down_32_bit() {
        let bytes = bmp(&[1, 2, 3, 4, 5, 6, 7, 8], 2, 1);
        assert_eq!(&bytes[0..2], b"BM");
        assert_eq!(bytes.len(), 54 + 8);
        assert_eq!(i32::from_le_bytes(bytes[22..26].try_into().unwrap()), -1);
        assert_eq!(u16::from_le_bytes(bytes[28..30].try_into().unwrap()), 32);
        assert_eq!(&bytes[54..], &[1, 2, 3, 4, 5, 6, 7, 8]);
    }
}
