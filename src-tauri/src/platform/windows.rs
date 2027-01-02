//! All WinAPI calls live here, so other modules stay platform-agnostic.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU32, Ordering};
use std::sync::{Mutex, OnceLock};

use crate::constants::COPY_RELEASE_DELAY;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Gdi::{
    BI_RGB, BITMAPINFO, BITMAPINFOHEADER, BitBlt, CAPTUREBLT, ClientToScreen, CreateCompatibleBitmap,
    CreateCompatibleDC, DIB_RGB_COLORS, DeleteDC, DeleteObject, GetDC, GetDIBits,
    MONITOR_DEFAULTTONEAREST, MonitorFromWindow, ReleaseDC, SRCCOPY, SelectObject,
};
use windows::Win32::System::Com::CoTaskMemFree;
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Threading::{AttachThreadInput, GetCurrentThreadId};
use windows::Win32::UI::Accessibility::{HWINEVENTHOOK, SetWinEventHook};
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBD_EVENT_FLAGS, KEYBDINPUT, KEYEVENTF_EXTENDEDKEY,
    KEYEVENTF_KEYUP, MAPVK_VK_TO_VSC, MapVirtualKeyW, SendInput, VIRTUAL_KEY, VK_ESCAPE,
};
use windows::Win32::UI::Shell::{
    FOLDERID_Documents, KNOWN_FOLDER_FLAG, QUNS_RUNNING_D3D_FULL_SCREEN, SHGetKnownFolderPath,
    SHQueryUserNotificationState,
};
use windows::Win32::UI::WindowsAndMessaging::{
    BringWindowToTop, CallNextHookEx, DispatchMessageW, EVENT_SYSTEM_FOREGROUND, FindWindowW,
    GWL_EXSTYLE, GetClientRect, GetCursorPos, GetForegroundWindow, GetMessageW, GetWindowLongPtrW,
    GetWindowRect, GetWindowTextW, GetWindowThreadProcessId, HC_ACTION, HWND_TOPMOST,
    KBDLLHOOKSTRUCT, KBDLLHOOKSTRUCT_FLAGS, LLKHF_INJECTED, LLKHF_UP, MSG, MSLLHOOKSTRUCT, SW_HIDE, SWP_NOACTIVATE, SWP_SHOWWINDOW,
    SetForegroundWindow, SetWindowLongPtrW, SetWindowPos, SetWindowsHookExW, ShowWindow,
    TranslateMessage, WH_KEYBOARD_LL, WH_MOUSE_LL, WINEVENT_OUTOFCONTEXT,
    WM_LBUTTONDOWN, WM_LBUTTONUP, WM_MBUTTONDOWN, WM_MBUTTONUP, WM_RBUTTONDOWN, WM_RBUTTONUP,
    WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
};

fn run_message_loop() {
    let mut msg = MSG::default();
    unsafe {
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    }
}

/// Raw window handle that can be sent between threads.
pub type RawHwnd = isize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize)]
pub struct Point {
    pub x: i32,
    pub y: i32,
}

pub struct ForegroundInfo {
    pub hwnd: RawHwnd,
    pub title: String,
    pub is_own_process: bool,
}

fn hwnd(raw: RawHwnd) -> HWND {
    HWND(raw as *mut _)
}

pub fn window_title(raw: RawHwnd) -> String {
    let mut buf = [0u16; 512];
    let len = unsafe { GetWindowTextW(hwnd(raw), &mut buf) };
    String::from_utf16_lossy(&buf[..len.max(0) as usize])
}

fn foreground_info(raw: RawHwnd) -> ForegroundInfo {
    let mut pid = 0u32;
    unsafe { GetWindowThreadProcessId(hwnd(raw), Some(&mut pid)) };
    ForegroundInfo {
        hwnd: raw,
        title: window_title(raw),
        is_own_process: pid == std::process::id(),
    }
}

pub fn current_foreground() -> ForegroundInfo {
    if is_test_instance() {
        return foreground_info(*TEST_FOREGROUND.lock().unwrap());
    }
    foreground_info(unsafe { GetForegroundWindow() }.0 as RawHwnd)
}

/// Whether `raw` is in front, without its title: reading that waits for the thread of a window of ours,
/// which the keyboard hook must not.
pub fn is_foreground(raw: RawHwnd) -> bool {
    unsafe { GetForegroundWindow() }.0 as RawHwnd == raw
}

/// A test instance (`ENV_TEST_INSTANCE`) runs on a hidden desktop next to a user who may be
/// playing: it sends no input, takes no focus and installs no keyboard or mouse hooks, and the
/// window "in front" is whatever the test says (`set_test_foreground`), since on a hidden
/// desktop GetForegroundWindow is always 0.
static TEST_INSTANCE: AtomicBool = AtomicBool::new(false);
static TEST_FOREGROUND: Mutex<RawHwnd> = Mutex::new(0);

pub fn set_test_instance() {
    TEST_INSTANCE.store(true, Ordering::SeqCst);
}
pub fn is_test_instance() -> bool {
    TEST_INSTANCE.load(Ordering::SeqCst)
}
/// Test instance only: the window `current_foreground` reports.
pub fn set_test_foreground(raw: RawHwnd) {
    *TEST_FOREGROUND.lock().unwrap() = raw;
}

/// Test instance only: where `cursor_pos` says the pointer is (the user's real pointer would pick
/// the popup's side; a test may not move it).
static TEST_CURSOR: Mutex<Option<Point>> = Mutex::new(None);
pub fn set_test_cursor(point: Point) {
    *TEST_CURSOR.lock().unwrap() = Some(point);
}

/// The top-level window with exactly this title on our desktop, if any.
pub fn find_window(title: &str) -> Option<RawHwnd> {
    let wide: Vec<u16> = title.encode_utf16().chain([0]).collect();
    unsafe { FindWindowW(None, windows::core::PCWSTR(wide.as_ptr())) }
        .ok()
        .map(|h| h.0 as RawHwnd)
}

static FOREGROUND_CB: OnceLock<Box<dyn Fn(ForegroundInfo) + Send + Sync>> = OnceLock::new();

unsafe extern "system" fn on_win_event(
    _hook: HWINEVENTHOOK,
    _event: u32,
    hwnd: HWND,
    _id_object: i32,
    _id_child: i32,
    _thread: u32,
    _time: u32,
) {
    if let Some(cb) = FOREGROUND_CB.get() {
        cb(foreground_info(hwnd.0 as RawHwnd));
    }
}

/// Calls `cb` every time the foreground window changes.
/// The hook needs a message loop, so it runs on its own thread.
pub fn watch_foreground(cb: impl Fn(ForegroundInfo) + Send + Sync + 'static) {
    // A test instance would see the user's desktop switching windows: the test drives it instead.
    if is_test_instance() {
        return;
    }
    if FOREGROUND_CB.set(Box::new(cb)).is_err() {
        return;
    }
    std::thread::spawn(|| {
        let _hook = unsafe {
            SetWinEventHook(
                EVENT_SYSTEM_FOREGROUND,
                EVENT_SYSTEM_FOREGROUND,
                None,
                Some(on_win_event),
                0,
                0,
                WINEVENT_OUTOFCONTEXT,
            )
        };
        run_message_loop();
    });
}

static MOVE_CB: OnceLock<Box<dyn Fn() + Send + Sync>> = OnceLock::new();
/// Window whose moves and resizes are reported (0: none).
static MOVE_WATCHED: AtomicIsize = AtomicIsize::new(0);
const EVENT_OBJECT_LOCATIONCHANGE: u32 = 0x800B;

unsafe extern "system" fn on_location_change(
    _hook: HWINEVENTHOOK,
    _event: u32,
    window: HWND,
    id_object: i32,
    id_child: i32,
    _thread: u32,
    _time: u32,
) {
    // Fires for every moving thing (the cursor too): only the watched window itself counts.
    let watched = MOVE_WATCHED.load(Ordering::SeqCst);
    if watched == 0 || id_object != 0 || id_child != 0 || window.0 as RawHwnd != watched {
        return;
    }
    if let Some(cb) = MOVE_CB.get() {
        cb();
    }
}

/// Calls `cb` when the window set with `set_move_watch` moves or changes size. `cb` must return quickly.
pub fn watch_moves(cb: impl Fn() + Send + Sync + 'static) {
    if MOVE_CB.set(Box::new(cb)).is_err() {
        return;
    }
    std::thread::spawn(|| {
        let _hook = unsafe {
            SetWinEventHook(
                EVENT_OBJECT_LOCATIONCHANGE,
                EVENT_OBJECT_LOCATIONCHANGE,
                None,
                Some(on_location_change),
                0,
                0,
                WINEVENT_OUTOFCONTEXT,
            )
        };
        run_message_loop();
    });
}

pub fn set_move_watch(raw: Option<RawHwnd>) {
    MOVE_WATCHED.store(raw.unwrap_or(0), Ordering::SeqCst);
}

/// A Direct3D game in exclusive fullscreen: nothing can be drawn over it, the overlay included.
pub fn exclusive_fullscreen() -> bool {
    unsafe { SHQueryUserNotificationState() }
        .is_ok_and(|state| state == QUNS_RUNNING_D3D_FULL_SCREEN)
}

static ESCAPE_CB: OnceLock<Box<dyn Fn() + Send + Sync>> = OnceLock::new();
static ESCAPE_ENABLED: AtomicBool = AtomicBool::new(false);

/// Esc for the price reader: it hides the prices and still reaches the game (it closes the panel).
static ESCAPE_PASS_CB: OnceLock<Box<dyn Fn() + Send + Sync>> = OnceLock::new();
static ESCAPE_PASS_ENABLED: AtomicBool = AtomicBool::new(false);

/// `cb` runs on Esc while `set_escape_pass_enabled(true)`, before the key goes on to the game.
/// Uses the hook `watch_escape` installs. `cb` must return quickly.
pub fn watch_escape_pass(cb: impl Fn() + Send + Sync + 'static) {
    let _ = ESCAPE_PASS_CB.set(Box::new(cb));
}

pub fn set_escape_pass_enabled(enabled: bool) {
    ESCAPE_PASS_ENABLED.store(enabled, Ordering::SeqCst);
}

/// What the hook does with a key press.
#[derive(Clone, Copy, PartialEq)]
pub enum Press {
    /// Not a hotkey.
    Ignore,
    /// A hotkey: the game gets neither the press nor its repeats.
    Take,
    /// A hotkey RegisterHotKey is to deliver: only the repeats are taken. We release the key ourselves
    /// when typing, so a repeat would count as another press.
    TakeRepeats,
}

type HotkeyCb = Box<dyn Fn(u16) -> Press + Send + Sync>;
static HOTKEY_CB: OnceLock<HotkeyCb> = OnceLock::new();
/// Modifiers the user's fingers are on, a bit per key of `vk::MODIFIER_SIDES`: from the hook, so what
/// we press or release ourselves does not count.
static FINGERS_ON: AtomicU32 = AtomicU32::new(0);
/// Modifiers released by us for a moment (`Typing`), same bits.
static LENT: AtomicU32 = AtomicU32::new(0);
/// Counts the key events the hook has seen, ours too: Windows drops a slow hook without a word.
static HOOK_SEEN: AtomicU32 = AtomicU32::new(0);

fn side_bit(key: u16) -> u32 {
    vk::MODIFIER_SIDES.iter().position(|side| *side == key).map_or(0, |at| 1 << at)
}

fn modifier_bits(keys: &[u16]) -> u32 {
    keys.iter().fold(0, |bits, &key| bits | side_bit(key))
}

/// Keeps `on` (`FINGERS_ON`) up to date with a key event.
fn track_modifier(on: &AtomicU32, key: u32, up: bool, injected: bool) {
    let bit = side_bit(key as u16);
    if injected || bit == 0 {
        return;
    }
    if up {
        on.fetch_and(!bit, Ordering::SeqCst);
    } else {
        on.fetch_or(bit, Ordering::SeqCst);
    }
}

/// The key whose press was a hotkey and is still down (0: none).
static HOTKEY_HELD: AtomicU32 = AtomicU32::new(0);

/// Key presses before anyone else sees them: `cb` gets the virtual key and says what to do with it. RegisterHotKey alone does not hide the key: it still
/// counts as down in GetAsyncKeyState and raw input, so a game reading those moves on Ctrl+D.
/// Uses the hook `watch_escape` installs. `cb` must return quickly.
pub fn watch_hotkeys(cb: impl Fn(u16) -> Press + Send + Sync + 'static) {
    let _ = HOTKEY_CB.set(Box::new(cb));
}

/// Whether to take a key event from the game. Injected keys (ours, key remappers') are left to
/// RegisterHotKey. The release always goes on: the key may have been down before the hotkey.
fn takes_key(held: &AtomicU32, vk: u32, up: bool, injected: bool, press: impl FnOnce() -> Press) -> bool {
    if injected {
        return false;
    }
    let repeat = held.load(Ordering::SeqCst) == vk;
    if up {
        if repeat {
            held.store(0, Ordering::SeqCst);
        }
        return false;
    }
    if repeat {
        return true;
    }
    let press = press();
    if press != Press::Ignore {
        held.store(vk, Ordering::SeqCst);
    }
    press == Press::Take
}

/// By the flags, not the message: with Alt held a press is WM_SYSKEYDOWN, and Alt may still be held from
/// the hotkey that opened the popup.
fn is_esc_press(key: u32, flags: KBDLLHOOKSTRUCT_FLAGS) -> bool {
    key == VK_ESCAPE.0 as u32 && !flags.contains(LLKHF_UP)
}

unsafe extern "system" fn on_keyboard(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code == HC_ACTION as i32 {
        let kb = unsafe { &*(lparam.0 as *const KBDLLHOOKSTRUCT) };
        HOOK_SEEN.fetch_add(1, Ordering::SeqCst);
        track_modifier(&FINGERS_ON, kb.vkCode, kb.flags.contains(LLKHF_UP), kb.flags.contains(LLKHF_INJECTED));
    }
    if code == HC_ACTION as i32 && ESCAPE_PASS_ENABLED.load(Ordering::SeqCst) {
        let kb = unsafe { &*(lparam.0 as *const KBDLLHOOKSTRUCT) };
        if is_esc_press(kb.vkCode, kb.flags)
            && let Some(cb) = ESCAPE_PASS_CB.get()
        {
            cb();
        }
    }
    if code == HC_ACTION as i32 && ESCAPE_ENABLED.load(Ordering::SeqCst) {
        let kb = unsafe { &*(lparam.0 as *const KBDLLHOOKSTRUCT) };
        if is_esc_press(kb.vkCode, kb.flags) {
            if let Some(cb) = ESCAPE_CB.get() {
                cb();
            }
            // Swallow: Esc closes the popup, not game panels.
            return LRESULT(1);
        }
    }
    if code == HC_ACTION as i32
        && let Some(cb) = HOTKEY_CB.get()
    {
        let kb = unsafe { &*(lparam.0 as *const KBDLLHOOKSTRUCT) };
        let (up, injected) = (kb.flags.contains(LLKHF_UP), kb.flags.contains(LLKHF_INJECTED));
        if takes_key(&HOTKEY_HELD, kb.vkCode, up, injected, || cb(kb.vkCode as u16)) {
            return LRESULT(1);
        }
    }
    unsafe { CallNextHookEx(None, code, wparam, lparam) }
}

/// Esc via a low-level keyboard hook rather than RegisterHotKey: such a common key
/// is often already taken by other software. `cb` must return quickly.
pub fn watch_escape(cb: impl Fn() + Send + Sync + 'static) {
    // A low-level hook sees the user's keys and clicks on every desktop.
    if is_test_instance() {
        return;
    }
    if ESCAPE_CB.set(Box::new(cb)).is_err() {
        return;
    }
    std::thread::spawn(|| {
        let _hook = unsafe {
            let module = GetModuleHandleW(None).ok();
            SetWindowsHookExW(WH_KEYBOARD_LL, Some(on_keyboard), module.map(Into::into), 0)
        };
        run_message_loop();
    });
}

pub fn set_escape_enabled(enabled: bool) {
    ESCAPE_ENABLED.store(enabled, Ordering::SeqCst);
}

type ClickCb = Box<dyn Fn(Point) -> bool + Send + Sync>;
static CLICK_CB: OnceLock<ClickCb> = OnceLock::new();
static CLICK_ENABLED: AtomicBool = AtomicBool::new(false);
/// Button-up message to swallow after a swallowed button-down, so the game never sees half a click.
static SWALLOW_UP: AtomicU32 = AtomicU32::new(0);

unsafe extern "system" fn on_mouse(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code == HC_ACTION as i32 {
        let message = wparam.0 as u32;
        let up = match message {
            WM_LBUTTONDOWN => Some(WM_LBUTTONUP),
            WM_RBUTTONDOWN => Some(WM_RBUTTONUP),
            WM_MBUTTONDOWN => Some(WM_MBUTTONUP),
            _ => None,
        };
        if let Some(up) = up {
            if CLICK_ENABLED.load(Ordering::SeqCst) {
                let info = unsafe { &*(lparam.0 as *const MSLLHOOKSTRUCT) };
                let point = Point {
                    x: info.pt.x,
                    y: info.pt.y,
                };
                if CLICK_CB.get().is_some_and(|cb| cb(point)) {
                    SWALLOW_UP.store(up, Ordering::SeqCst);
                    return LRESULT(1);
                }
            }
        } else if message != 0
            && SWALLOW_UP
                .compare_exchange(message, 0, Ordering::SeqCst, Ordering::SeqCst)
                .is_ok()
        {
            return LRESULT(1);
        }
    }
    unsafe { CallNextHookEx(None, code, wparam, lparam) }
}

/// Mouse button presses while enabled (`set_click_watch_enabled`): `cb` gets the screen point and
/// returns true to swallow the click (press and release). `cb` must return quickly.
pub fn watch_clicks(cb: impl Fn(Point) -> bool + Send + Sync + 'static) {
    // A low-level hook sees the user's keys and clicks on every desktop.
    if is_test_instance() {
        return;
    }
    if CLICK_CB.set(Box::new(cb)).is_err() {
        return;
    }
    std::thread::spawn(|| {
        let _hook = unsafe {
            let module = GetModuleHandleW(None).ok();
            SetWindowsHookExW(WH_MOUSE_LL, Some(on_mouse), module.map(Into::into), 0)
        };
        run_message_loop();
    });
}

pub fn set_click_watch_enabled(enabled: bool) {
    CLICK_ENABLED.store(enabled, Ordering::SeqCst);
}

/// Whole window in screen coordinates (physical pixels).
pub fn window_rect(raw: RawHwnd) -> Option<Rect> {
    let mut rc = RECT::default();
    unsafe { GetWindowRect(hwnd(raw), &mut rc).ok()? };
    Some(Rect {
        x: rc.left,
        y: rc.top,
        width: rc.right - rc.left,
        height: rc.bottom - rc.top,
    })
}

/// Display scale of the monitor a window is on (1.0 = 96 DPI). Read from the monitor, not the
/// window: a DPI-unaware game would always report 96.
pub fn monitor_scale(raw: RawHwnd) -> f64 {
    unsafe {
        let monitor = MonitorFromWindow(hwnd(raw), MONITOR_DEFAULTTONEAREST);
        let (mut x, mut y) = (0u32, 0u32);
        if GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut x, &mut y).is_ok() && x > 0 {
            x as f64 / 96.0
        } else {
            1.0
        }
    }
}

/// Client area of a window in screen coordinates (physical pixels).
/// A picture of this part of the screen as the user sees it (BGRA, rows from the top): the game in
/// a window or borderless; exclusive fullscreen gives black. One BitBlt of the screen, no hooks.
pub fn capture(rect: Rect) -> Option<Vec<u8>> {
    if rect.width <= 0 || rect.height <= 0 {
        return None;
    }
    unsafe {
        let screen = GetDC(None);
        if screen.is_invalid() {
            return None;
        }
        let memory = CreateCompatibleDC(Some(screen));
        let bitmap = CreateCompatibleBitmap(screen, rect.width, rect.height);
        let old = SelectObject(memory, bitmap.into());
        let copied = BitBlt(memory, 0, 0, rect.width, rect.height, Some(screen), rect.x, rect.y, SRCCOPY | CAPTUREBLT).is_ok();
        let mut info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: rect.width,
                biHeight: -rect.height,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut pixels = vec![0u8; (rect.width * rect.height * 4) as usize];
        let rows = GetDIBits(memory, bitmap, 0, rect.height as u32, Some(pixels.as_mut_ptr().cast()), &mut info, DIB_RGB_COLORS);
        SelectObject(memory, old);
        let _ = DeleteObject(bitmap.into());
        let _ = DeleteDC(memory);
        ReleaseDC(None, screen);
        (copied && rows == rect.height).then_some(pixels)
    }
}

pub fn client_rect(raw: RawHwnd) -> Option<Rect> {
    let mut rc = RECT::default();
    let mut origin = POINT::default();
    unsafe {
        GetClientRect(hwnd(raw), &mut rc).ok()?;
        if !ClientToScreen(hwnd(raw), &mut origin).as_bool() {
            return None;
        }
    }
    Some(Rect {
        x: origin.x,
        y: origin.y,
        width: rc.right - rc.left,
        height: rc.bottom - rc.top,
    })
}

/// The user's Documents folder, wherever it is redirected (game configs live under it).
pub fn documents_dir() -> Option<PathBuf> {
    unsafe {
        let path = SHGetKnownFolderPath(&FOLDERID_Documents, KNOWN_FOLDER_FLAG(0), None).ok()?;
        let dir = path.to_string().ok();
        CoTaskMemFree(Some(path.0 as _));
        dir.map(PathBuf::from)
    }
}

pub fn cursor_pos() -> Point {
    if let Some(p) = *TEST_CURSOR.lock().unwrap() {
        return p;
    }
    let mut p = POINT::default();
    let _ = unsafe { GetCursorPos(&mut p) };
    Point { x: p.x, y: p.y }
}

pub mod vk {
    pub const CONTROL: u16 = 0x11;
    pub const MENU: u16 = 0x12; // Alt
    pub const SHIFT: u16 = 0x10;
    pub const LWIN: u16 = 0x5B;
    pub const RWIN: u16 = 0x5C;
    pub const LSHIFT: u16 = 0xA0;
    pub const RSHIFT: u16 = 0xA1;
    pub const LCONTROL: u16 = 0xA2;
    pub const RCONTROL: u16 = 0xA3;
    pub const LMENU: u16 = 0xA4;
    pub const RMENU: u16 = 0xA5;
    /// Every modifier key there is: the hook and a release name the side.
    pub const MODIFIER_SIDES: [u16; 8] = [LCONTROL, RCONTROL, LMENU, RMENU, LSHIFT, RSHIFT, LWIN, RWIN];
    /// No key: between a press and a release of modifiers it keeps them from being a lone tap, which
    /// opens a menu (Alt, Win) or switches the keyboard layout (Ctrl+Shift). AutoHotkey `A_MenuMaskKey`.
    pub const MASK: u16 = 0xE8;
    pub const RETURN: u16 = 0x0D;
    pub const ESCAPE: u16 = 0x1B;
    pub const HOME: u16 = 0x24;
    pub const UP: u16 = 0x26;
    pub const DELETE: u16 = 0x2E;
    pub const A: u16 = 0x41;
    pub const C: u16 = 0x43;
    pub const F: u16 = 0x46;
    pub const V: u16 = 0x56;
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum KeyAction {
    Down(u16),
    Up(u16),
}

/// Whether the key is down now, as Windows counts it: a release we sent counts too.
pub fn key_down(vk: u16) -> bool {
    unsafe { GetAsyncKeyState(vk as i32) < 0 }
}

/// A modifier key the user holds, also while it is released by us for a moment (`Typing`).
pub fn modifier_held(side: u16) -> bool {
    key_down(side) || side_bit(side) & LENT.load(Ordering::SeqCst) & FINGERS_ON.load(Ordering::SeqCst) != 0
}

/// See `vk::MASK`.
pub const MASK_TAP: [KeyAction; 2] = [KeyAction::Down(vk::MASK), KeyAction::Up(vk::MASK)];

/// Presses that give back the modifiers of `lent` the user still holds.
fn give_back_keys(lent: &[u16], fingers_on: u32) -> Vec<KeyAction> {
    let mut keys: Vec<KeyAction> =
        lent.iter().filter(|&&key| side_bit(key) & fingers_on != 0).map(|&key| KeyAction::Down(key)).collect();
    if !keys.is_empty() {
        keys.extend(MASK_TAP);
    }
    keys
}

/// Typing into the game, one at a time. A modifier under the user's finger never stays released by us:
/// those lent for it are pressed again at the end, unless the user has let go of them meanwhile.
pub struct Typing {
    lent: Vec<u16>,
    seen: u32,
    _one_at_a_time: std::sync::MutexGuard<'static, ()>,
}

impl Typing {
    pub fn start() -> Self {
        static TYPING: Mutex<()> = Mutex::new(());
        let guard = TYPING.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        Self {
            lent: Vec::new(),
            seen: 0,
            _one_at_a_time: guard,
        }
    }

    /// The modifier keys down now.
    pub fn held(&self) -> Vec<u16> {
        vk::MODIFIER_SIDES.into_iter().filter(|&side| key_down(side)).collect()
    }

    /// Call right before sending the release of the modifiers `keys`: the end expects the hook to see it.
    pub fn lend(&mut self, keys: &[u16]) {
        self.lent = keys.to_vec();
        self.seen = HOOK_SEEN.load(Ordering::SeqCst);
        LENT.store(modifier_bits(keys), Ordering::SeqCst);
    }
}

impl Drop for Typing {
    fn drop(&mut self) {
        if self.lent.is_empty() {
            return;
        }
        // The game must be done with what was typed before the modifiers are back.
        std::thread::sleep(COPY_RELEASE_DELAY);
        if HOOK_SEEN.load(Ordering::SeqCst) == self.seen {
            // The hook saw nothing of what we typed: it is gone, and so is what it knew of the fingers.
            FINGERS_ON.store(0, Ordering::SeqCst);
        }
        let back = FINGERS_ON.load(Ordering::SeqCst) & modifier_bits(&self.lent);
        send_keys(&give_back_keys(&self.lent, back));
        LENT.store(0, Ordering::SeqCst);
        // Let go right while we pressed it: that release came before our press.
        let gone = back & !FINGERS_ON.load(Ordering::SeqCst);
        let release: Vec<KeyAction> =
            self.lent.iter().filter(|&&key| side_bit(key) & gone != 0).map(|&key| KeyAction::Up(key)).collect();
        send_keys(&release);
    }
}

/// Page Up/Down, End, Home, the arrows, Insert, Delete, numpad /, the Windows keys, right Ctrl and Alt.
const EXTENDED_KEYS: [u16; 15] =
    [0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2D, 0x2E, 0x6F, 0x5B, 0x5C, 0xA3, 0xA5];

pub fn send_keys(actions: &[KeyAction]) {
    if actions.is_empty() {
        return;
    }
    // SendInput types into the user's active window, whatever desktop we are on.
    if is_test_instance() {
        log::info!("[test] {} key events not sent", actions.len());
        return;
    }
    let inputs: Vec<INPUT> = actions
        .iter()
        .map(|action| {
            let (vk, mut flags) = match *action {
                KeyAction::Down(vk) => (vk, KEYBD_EVENT_FLAGS(0)),
                KeyAction::Up(vk) => (vk, KEYEVENTF_KEYUP),
            };
            // Without the flag, the scan codes of Home, Delete and the arrows are the numpad
            // ones: with Num Lock on a game reading scan codes would get digits.
            if EXTENDED_KEYS.contains(&vk) {
                flags |= KEYEVENTF_EXTENDEDKEY;
            }
            // Some games read scan codes rather than virtual keys, so send both.
            let scan = unsafe { MapVirtualKeyW(vk as u32, MAPVK_VK_TO_VSC) } as u16;
            INPUT {
                r#type: INPUT_KEYBOARD,
                Anonymous: INPUT_0 {
                    ki: KEYBDINPUT {
                        wVk: VIRTUAL_KEY(vk),
                        wScan: scan,
                        dwFlags: flags,
                        time: 0,
                        dwExtraInfo: 0,
                    },
                },
            }
        })
        .collect();
    unsafe { SendInput(&inputs, std::mem::size_of::<INPUT>() as i32) };
}

/// Popup must never take focus away from the game: clicks still work,
/// but the window does not become foreground.
pub fn make_no_activate(raw: RawHwnd) {
    unsafe {
        let ex = GetWindowLongPtrW(hwnd(raw), GWL_EXSTYLE);
        SetWindowLongPtrW(
            hwnd(raw),
            GWL_EXSTYLE,
            ex | (WS_EX_NOACTIVATE.0 | WS_EX_TOOLWINDOW.0) as isize,
        );
    }
}

/// The popup takes keyboard focus only while the user types into it, then goes back to no-activate.
pub fn set_no_activate(raw: RawHwnd, enabled: bool) {
    unsafe {
        let ex = GetWindowLongPtrW(hwnd(raw), GWL_EXSTYLE);
        let flag = WS_EX_NOACTIVATE.0 as isize;
        SetWindowLongPtrW(
            hwnd(raw),
            GWL_EXSTYLE,
            if enabled { ex | flag } else { ex & !flag },
        );
    }
}

/// Makes `raw` the foreground window and reports whether it actually is now.
/// Windows refuses SetForegroundWindow to a background process (a click on a WS_EX_NOACTIVATE
/// window does not count), so our thread briefly shares input with the current foreground
/// window's thread, which lifts that restriction.
pub fn focus(raw: RawHwnd) -> bool {
    if is_test_instance() {
        return current_foreground().hwnd == raw;
    }
    unsafe {
        let target = hwnd(raw);
        let foreground = GetForegroundWindow();
        if foreground == target {
            return true;
        }
        let ours = GetCurrentThreadId();
        let theirs = GetWindowThreadProcessId(foreground, None);
        let attached =
            theirs != 0 && theirs != ours && AttachThreadInput(ours, theirs, true).as_bool();
        let _ = SetForegroundWindow(target);
        let _ = BringWindowToTop(target);
        if attached {
            let _ = AttachThreadInput(ours, theirs, false);
        }
        GetForegroundWindow() == target
    }
}

pub fn show_no_activate(raw: RawHwnd, rect: Rect) {
    // A takeover test may run on the user's desktop (`tray::show_window`): nothing of it shows.
    if crate::constants::TAKEOVER_TEST {
        return;
    }
    unsafe {
        let _ = SetWindowPos(
            hwnd(raw),
            Some(HWND_TOPMOST),
            rect.x,
            rect.y,
            rect.width,
            rect.height,
            SWP_NOACTIVATE | SWP_SHOWWINDOW,
        );
    }
}

pub fn hide(raw: RawHwnd) {
    unsafe {
        let _ = ShowWindow(hwnd(raw), SW_HIDE);
    }
}

/// Asks WebView2 to keep a small working set (MemoryUsageTargetLevel = Low): the browser processes
/// trim memory they do not use right now. Measured in the PoE1 app (v0.1.32): 156 -> 53 MB private
/// working set between checks, a check's page side +1.2-1.6 ms. Runtimes older than
/// ICoreWebView2_19 keep the default. A test instance reads the level back into the log, so the
/// hidden-desktop check (tools/bg-check.ps1) sees that the call reached WebView2.
/// Also turns off the browser's own context menu and keys (see below), read back the same way.
pub fn tune_webview(window: &tauri::WebviewWindow) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
        ICoreWebView2_19, ICoreWebView2Settings3,
    };
    use windows::core::Interface;

    let label = window.label().to_string();
    let scheduled = window.with_webview(move |webview| unsafe {
        let core = webview
            .controller()
            .CoreWebView2()
            .and_then(|core| core.cast::<ICoreWebView2_19>());
        let result = core.as_ref().map_err(Clone::clone).and_then(|core| {
            core.SetMemoryUsageTargetLevel(COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW)
        });
        if let Err(e) = result {
            log::warn!("WebView2 low memory target for {label}: {e}");
        }
        if is_test_instance()
            && let Ok(core) = &core
        {
            let mut level = COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL::default();
            let read = core.MemoryUsageTargetLevel(&mut level);
            let name = if level == COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW {
                "Low"
            } else {
                "Normal"
            };
            log::info!("[test] memory target {label}: {name} ({read:?})");
        }
        // No browser context menu (Back, Refresh, Print, Inspect...) and no browser keys (F5,
        // Ctrl+R, Ctrl+P, Ctrl+F...): the app is not a browser. Editing keys in inputs still work.
        let settings = webview
            .controller()
            .CoreWebView2()
            .and_then(|core| core.Settings());
        let result = settings.as_ref().map_err(Clone::clone).and_then(|settings| {
            settings.SetAreDefaultContextMenusEnabled(false)?;
            settings
                .cast::<ICoreWebView2Settings3>()
                .and_then(|settings| settings.SetAreBrowserAcceleratorKeysEnabled(false))
        });
        if let Err(e) = result {
            log::warn!("WebView2 browser menu and keys for {label}: {e}");
        }
        if is_test_instance()
            && let Ok(settings) = &settings
        {
            let mut menu = windows::core::BOOL::default();
            let _ = settings.AreDefaultContextMenusEnabled(&mut menu);
            let mut keys = windows::core::BOOL::default();
            let _ = settings
                .cast::<ICoreWebView2Settings3>()
                .and_then(|settings| settings.AreBrowserAcceleratorKeysEnabled(&mut keys));
            log::info!(
                "[test] browser menu {label}: {} keys: {}",
                if menu.as_bool() { "on" } else { "off" },
                if keys.as_bool() { "on" } else { "off" }
            );
        }
    });
    if let Err(e) = scheduled {
        log::warn!("WebView2 low memory target for {}: {e}", window.label());
    }
}

/// Test instance only: the memory target as WebView2 has it now, into the log.
pub fn log_memory_target(window: &tauri::WebviewWindow) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL, ICoreWebView2_19};
    use windows::core::Interface;

    let label = window.label().to_string();
    let _ = window.with_webview(move |webview| unsafe {
        let mut level = COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL::default();
        let read = webview
            .controller()
            .CoreWebView2()
            .and_then(|core| core.cast::<ICoreWebView2_19>())
            .and_then(|core| core.MemoryUsageTargetLevel(&mut level));
        log::info!("[test] memory target now {label}: {} ({read:?})", if level.0 == 1 { "Low" } else { "Normal" });
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::Win32::UI::WindowsAndMessaging::LLKHF_ALTDOWN;

    const D: u32 = 0x44;

    #[test]
    fn esc_counts_with_alt_held_too() {
        let esc = VK_ESCAPE.0 as u32;
        assert!(is_esc_press(esc, KBDLLHOOKSTRUCT_FLAGS(0)));
        assert!(is_esc_press(esc, LLKHF_ALTDOWN));
        assert!(!is_esc_press(esc, LLKHF_UP));
        assert!(!is_esc_press(esc, LLKHF_ALTDOWN | LLKHF_UP));
        assert!(!is_esc_press(D, KBDLLHOOKSTRUCT_FLAGS(0)));
    }

    #[test]
    fn a_hotkey_press_is_taken_with_its_repeats_until_the_release() {
        let held = AtomicU32::new(0);
        assert!(takes_key(&held, D, false, false, || Press::Take));
        // The repeats are taken whatever the modifiers are by then, and are no new press.
        assert!(takes_key(&held, D, false, false, || panic!("a repeat")));
        assert!(!takes_key(&held, D, true, false, || Press::Take));
        // Released: a plain D walks again.
        assert!(!takes_key(&held, D, false, false, || Press::Ignore));
    }

    #[test]
    fn a_hotkey_left_to_windows_comes_once() {
        let held = AtomicU32::new(0);
        assert!(!takes_key(&held, D, false, false, || Press::TakeRepeats));
        assert!(takes_key(&held, D, false, false, || panic!("a repeat")));
        assert!(!takes_key(&held, D, true, false, || Press::Ignore));
        assert!(!takes_key(&held, D, false, false, || Press::TakeRepeats));
    }

    #[test]
    fn a_modifier_counts_as_held_until_the_user_lets_go() {
        let on = AtomicU32::new(0);
        track_modifier(&on, vk::LMENU as u32, false, false);
        track_modifier(&on, D, false, false);
        // Our own release is not the user's.
        track_modifier(&on, vk::LMENU as u32, true, true);
        assert_eq!(on.load(Ordering::SeqCst), side_bit(vk::LMENU));
        track_modifier(&on, vk::LMENU as u32, true, false);
        assert_eq!(on.load(Ordering::SeqCst), 0);
    }

    #[test]
    fn only_what_the_user_still_holds_is_given_back() {
        use KeyAction::{Down, Up};
        let lent = [vk::RCONTROL, vk::LMENU];
        assert_eq!(give_back_keys(&lent, side_bit(vk::RCONTROL)), vec![Down(vk::RCONTROL), Down(vk::MASK), Up(vk::MASK)]);
        assert_eq!(
            give_back_keys(&lent, side_bit(vk::LMENU)),
            vec![Down(vk::LMENU), Down(vk::MASK), Up(vk::MASK)]
        );
        // Not lent, so not ours to press.
        assert_eq!(give_back_keys(&lent, side_bit(vk::LSHIFT)), vec![]);
    }

    #[test]
    fn injected_keys_are_never_taken() {
        let held = AtomicU32::new(0);
        assert!(!takes_key(&held, D, false, true, || Press::Take));
        assert!(takes_key(&held, D, false, false, || Press::Take));
        // The release we send ourselves does not end the user's press.
        assert!(!takes_key(&held, D, true, true, || Press::Take));
        assert!(takes_key(&held, D, false, false, || Press::Ignore));
    }
}
