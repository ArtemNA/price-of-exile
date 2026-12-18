# Screenshots and checks of the real popup that never disturb the user: the fake game and a test instance of
# the app (src-tauri/src/test_instance.rs) run on a hidden Win32 desktop. No hotkeys, hooks, input or focus;
# every HTTP request of the pages is answered from files, so nothing reaches the trade site or poe.ninja
# (item pictures still come from web.poecdn.com). It has its own identifier, so the dev settings stay as they are.
#
#   npx tauri build --debug --no-bundle --config src-tauri/tauri.test.conf.json
#   & .\tools\popup-shots.ps1 -Steps <file.json> -Out <folder> [-Theme game|graphite] [-Width 1920 -Height 1080]
#
# Steps: [{ "name": "rare", "item": "rare-axe", "fetch": "rare-chest-crafted" (or "none"), "js": "...", "wait": 300, "shot": ["popup", "card"] }]
#   item  a file of tests/fixtures/items, or a path from the project's root (none: the popup stays as it is); js: run in the popup page after it is drawn
#   fetch a file of tests/fixtures (fetch-<name>.json) or a path from the project's root; exchange: a path; shot: popup, card, toast
#   click  selectors clicked one after another at their place on the screen, before js: unlike element.click() the
#          click goes to whatever covers the element
#   command: a raw line for test_instance.rs
param([Parameter(Mandatory)][string]$Steps, [Parameter(Mandatory)][string]$Out, [string]$Theme = '', [int]$Width = 1920, [int]$Height = 1080, [string]$Settings = '{}')
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $root 'src-tauri\target\debug\price-of-exile.exe'
$id = 'com.artemna.poe-trade-overlay.popup-shots.dev'
Add-Type -AssemblyName System.Drawing
if (-not ('PopupShots' -as [type])) { Add-Type @'
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class PopupShots {
  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern IntPtr CreateDesktop(string n, IntPtr d, IntPtr m, uint f, uint a, IntPtr s);
  [DllImport("user32.dll")] public static extern bool CloseDesktop(IntPtr h);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct SI { public int cb; public string r, desk, title; public int x, y, w, h, cx, cy, fill, flags; public short show, r2; public IntPtr r3, i, o, e; }
  [StructLayout(LayoutKind.Sequential)] struct PI { public IntPtr hp, ht; public int pid, tid; }
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateProcess(string app, StringBuilder cmd, IntPtr pa, IntPtr ta, bool inh, uint f, IntPtr env, string dir, ref SI si, out PI pi);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumDesktopWindows(IntPtr d, EnumProc f, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  public static int Start(string desk, string exe, string args) {
    var si = new SI(); si.cb = Marshal.SizeOf(si); si.desk = "WinSta0\\" + desk; PI pi;
    if (!CreateProcess(exe, new StringBuilder("\"" + exe + "\" " + args), IntPtr.Zero, IntPtr.Zero, false, 0x08000000 /* no console: ours would get the app's log */, IntPtr.Zero, null, ref si, out pi)) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
    CloseHandle(pi.ht); CloseHandle(pi.hp); return pi.pid;
  }
  delegate bool ChildProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, ChildProc f, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  // A left click at a point of the window, as Windows would post it to the page: it hits what is on top there.
  public static bool Click(IntPtr window, int x, int y) {
    IntPtr page = IntPtr.Zero, at = (IntPtr)((y << 16) | (x & 0xffff));
    EnumChildWindows(window, (h, l) => { var s = new StringBuilder(256); GetClassName(h, s, 256); if (s.ToString() == "Chrome_RenderWidgetHostHWND") { page = h; return false; } return true; }, IntPtr.Zero);
    return page != IntPtr.Zero && PostMessage(page, 0x200, IntPtr.Zero, at) && PostMessage(page, 0x201, (IntPtr)1, at) && PostMessage(page, 0x202, IntPtr.Zero, at);
  }
  public static IntPtr Find(IntPtr desk, string part) {
    IntPtr found = IntPtr.Zero;
    EnumDesktopWindows(desk, (h, l) => { var s = new StringBuilder(256); GetWindowText(h, s, 256); if (s.ToString().Contains(part)) { found = h; return false; } return true; }, IntPtr.Zero);
    return found;
  }
}
'@ }
$work = Join-Path $root '.scratch\popup-shots'
New-Item -ItemType Directory -Force $work, $Out | Out-Null
$fixtures = Join-Path $root 'tests\fixtures'
$settingsDir = Join-Path $env:APPDATA $id
$log = Join-Path $env:LOCALAPPDATA "$id\logs\Price of Exile Test.log"
$utf8 = New-Object Text.UTF8Encoding $false

# The settings: the defaults at the current version, the theme asked for.
$version = [int]([regex]::Match([IO.File]::ReadAllText("$root\src\app\constants.ts"), 'SETTINGS_VERSION = (\d+)').Groups[1].Value)
$set = [ordered]@{ configVersion = $version; leagueId = 'Standard'; theme = $Theme; startMessage = $false; autoUpdate = $false }
foreach ($p in ($Settings | ConvertFrom-Json).PSObject.Properties) { $set[$p.Name] = $p.Value }
New-Item -ItemType Directory -Force $settingsDir | Out-Null
[IO.File]::WriteAllText("$settingsDir\settings.json", (@{ settings = $set } | ConvertTo-Json -Depth 20), $utf8)
Remove-Item $log, "$work\commands.txt" -ErrorAction SilentlyContinue

# `$Fetch` 'none': the search finds nothing.
function Answers([string]$Fetch, [string]$Exchange = '') {
  $file = if ($Fetch -match '[\\/]') { Join-Path $root $Fetch } else { "$fixtures\fetch-$(if ($Fetch -eq 'none') { 'rare-chest-crafted' } else { $Fetch }).json" }
  $ids = @(if ($Fetch -ne 'none') { (Get-Content $file -Raw | ConvertFrom-Json).result.id })
  [IO.File]::WriteAllText("$work\search.json", (@{ id = 'test'; complexity = 1; total = $(if ($ids.Count) { 137 } else { 0 }); result = $ids } | ConvertTo-Json), $utf8)
  $map = @(, @('/api/trade/search/', "$work\search.json")), @(, @('/api/trade/fetch/', $file)), @(, @('/api/trade/exchange/', $(if ($Exchange) { Join-Path $root $Exchange } else { "$fixtures\bulk-chaos-divine.json" }))),
    @(, @('poe.ninja', "$fixtures\ninja-shots.json")), @(, @('leagues', "$fixtures\leagues.json"))
  $json = '[' + (($map | ForEach-Object { '[' + (($_[0] | ForEach-Object { ConvertTo-Json ([string]$_) }) -join ',') + ']' }) -join ',') + ']'
  [IO.File]::WriteAllText("$work\answers.json", $json, $utf8)
}
function ReadLog { if (-not (Test-Path $log)) { return '' }; $f = [IO.File]::Open($log, 'Open', 'Read', 'ReadWrite'); try { (New-Object IO.StreamReader $f).ReadToEnd() } finally { $f.Close() } }
function WaitLog([string]$Text, [int]$Ms = 8000) {
  $sw = [Diagnostics.Stopwatch]::StartNew()
  while ($sw.ElapsedMilliseconds -lt $Ms) { if ((ReadLog).Contains($Text)) { return }; Start-Sleep -Milliseconds 40 }
  throw "Not in the log after $Ms ms: $Text`n" + ((ReadLog) -split "`n" | Select-Object -Last 15 | Out-String)
}
function Send([string[]]$Lines) {
  while (Test-Path "$work\commands.txt") { Start-Sleep -Milliseconds 10 }
  [IO.File]::WriteAllLines("$work\commands.tmp", $Lines, $utf8); Move-Item -Force "$work\commands.tmp" "$work\commands.txt"
}
$script:n = 0
# Runs the script in the popup page, then waits until the fonts and pictures are there and nothing moves.
function Page([string]$Js) {
  $script:n++
  $js = "(async () => { try { $Js } catch (e) { testLog('script failed: ' + e) } await document.fonts.ready; await Promise.race([Promise.all([...document.images].map((i) => i.decode().catch(() => 0))), new Promise((r) => setTimeout(r, 2500))]); let last = ''; for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 60)); const now = getComputedStyle(document.querySelector('section')).visibility + document.body.innerHTML.length + ' ' + innerWidth + 'x' + innerHeight; if (now === last && now.startsWith('visible')) break; last = now; } testLog('page $($script:n)'); })()"
  Send "eval popup $($js -replace '\s*\r?\n\s*', ' ')"; WaitLog "[test] page $($script:n)"
}
function Shot([string]$Window, [string]$Path) {
  $h = [PopupShots]::Find($desk, $Window); $r = New-Object PopupShots+RECT; [void][PopupShots]::GetWindowRect($h, [ref]$r)
  $bmp = New-Object Drawing.Bitmap ($r.R - $r.L), ($r.B - $r.T); $g = [Drawing.Graphics]::FromImage($bmp); $dc = $g.GetHdc()
  [void][PopupShots]::PrintWindow($h, $dc, 2); $g.ReleaseHdc($dc); $g.Dispose(); $bmp.Save($Path); $bmp.Dispose()
  "{0}  {1},{2} {3}x{4}" -f (Split-Path $Path -Leaf), $r.L, $r.T, ($r.R - $r.L), ($r.B - $r.T)
}

$desk = [PopupShots]::CreateDesktop('popup-shots', 0, 0, 0, 0x10000000, 0)
if ($desk -eq 0) { throw 'CreateDesktop failed' }
$saved = $env:POE_GAME_TITLE, $env:POE_TEST_DIR, $env:HTTPS_PROXY, $env:HTTP_PROXY, $env:POE_KEEP_POPUP
$started = @()
try {
  $env:POE_GAME_TITLE = 'PoE Fake Game'; $env:POE_TEST_DIR = $work; $env:HTTPS_PROXY = $env:HTTP_PROXY = 'http://127.0.0.1:9'
  Answers 'rare-chest-crafted'
  $started += [PopupShots]::Start('popup-shots', "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe", "-NoProfile -ExecutionPolicy Bypass -STA -File `"$root\scripts\fake-game.ps1`" -X 0 -Y 0 -Width $Width -Height $Height -HideText")
  $started += [PopupShots]::Start('popup-shots', $exe, '')
  $sw = [Diagnostics.Stopwatch]::StartNew()
  while ([PopupShots]::Find($desk, 'PoE Fake Game') -eq 0) { if ($sw.ElapsedMilliseconds -gt 15000) { throw 'No fake game' }; Start-Sleep -Milliseconds 100 }
  WaitLog 'poe.ninja' 15000
  Send 'front PoE Fake Game'
  foreach ($step in (Get-Content $Steps -Raw | ConvertFrom-Json)) {
    if ($step.fetch -or $step.exchange) { Answers $(if ($step.fetch) { $step.fetch } else { 'rare-chest-crafted' }) $step.exchange }
    if ($step.command) { Send $step.command }
    if ($step.item) { Send "check price-check $(if ($step.item -match '[\\/]') { Join-Path $root $step.item } else { "$fixtures\items\$($step.item).txt" })"; Page '' }
    foreach ($selector in @($step.click | Where-Object { $_ })) {
      Page "const e = document.querySelector('$selector'), b = e.getBoundingClientRect(), k = devicePixelRatio; testLog('at $($script:n + 1) ' + Math.round((b.left + b.width / 2) * k) + ' ' + Math.round((b.top + b.height / 2) * k));"
      $at = [regex]::Match((ReadLog), "\[test\] at $($script:n) (\d+) (\d+)")
      if (-not [PopupShots]::Click([PopupShots]::Find($desk, 'popup'), $at.Groups[1].Value, $at.Groups[2].Value)) { 'click: no page window' }
      Start-Sleep -Milliseconds 250
    }
    if ($step.js) { Page $step.js }
    if ($step.wait) { Start-Sleep -Milliseconds $step.wait }
    foreach ($w in @($step.shot | Where-Object { $_ })) { Shot @{ popup = 'popup'; card = 'item card'; toast = 'started' }[$w] (Join-Path $Out "$($step.name)$(if ($w -ne 'popup') { "-$w" }).png") }
  }
} finally {
  foreach ($line in (ReadLog) -split "`n") {
    $text = ($line -replace '^(\[[^\]]*\]){4} (\[test\] )?', '').Trim()
    if ($text -cmatch '^(say|script failed|page error|request refused)' -or $line -cmatch '\[(ERROR|WARN)\]') { $text }
  }
  foreach ($p in $started) { & taskkill /PID $p /T /F 2>&1 | Out-Null }
  $env:POE_GAME_TITLE, $env:POE_TEST_DIR, $env:HTTPS_PROXY, $env:HTTP_PROXY, $env:POE_KEEP_POPUP = $saved
  [void][PopupShots]::CloseDesktop($desk)
  "left: $(@(Get-Process | Where-Object { $_.Path -eq $exe }).Count) processes"
}
