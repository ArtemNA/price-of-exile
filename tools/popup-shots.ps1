# Screenshots and checks of the real popup that never disturb the user: the fake game and a test instance of
# the app (src-tauri/src/test_instance.rs) run on a hidden Win32 desktop. No hotkeys, hooks, input or focus;
# every HTTP request of the pages is answered from files, so nothing reaches the trade site or poe.ninja
# (item pictures still come from web.poecdn.com). It has its own identifier, so the dev settings stay as they are.
#
#   npx tauri build --debug --no-bundle --config src-tauri/tauri.test.conf.json
#   & .\tools\popup-shots.ps1 [-Game poe1|poe2] -Steps <file.json> -Out <folder> [-Theme game|graphite] [-Width 1920 -Height 1080]
#
# Steps: [{ "name": "rare", "item": "rare-axe", "fetch": "rare-chest-crafted" (or "none"), "js": "...", "wait": 300, "shot": ["popup", "card"] }]
#   item  a file of the game's tests/fixtures/items, or a path from the game's folder (none: the popup stays as it is); js: run in the popup page after it is drawn
#   fetch a file of tests/fixtures (fetch-<name>.json) or a path from the game's folder; exchange: a path; shot: popup, card, toast
#   click  selectors clicked one after another at their place on the screen, before js: unlike element.click() the
#          click goes to whatever covers the element
#   command: a raw line for test_instance.rs
param([ValidateSet('poe1', 'poe2')][string]$Game = 'poe1', [Parameter(Mandatory)][string]$Steps, [Parameter(Mandatory)][string]$Out, [string]$Theme = '', [int]$Width = 1920, [int]$Height = 1080, [string]$Settings = '{}')
$ErrorActionPreference = 'Stop'
$app = Split-Path $PSScriptRoot -Parent
$root = Join-Path $app "games\$Game"
$exe = Join-Path $app 'src-tauri\target\debug\price-of-exile.exe'
$id = 'com.artemna.poe-trade-overlay.popup-shots.dev'
Add-Type -AssemblyName System.Drawing
. "$PSScriptRoot\hidden-desktop.ps1"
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
$file = if ($Game -eq 'poe1') { @{ settings = $set } } else {
  if ($Theme -eq 'game') { $set.theme = 'price-of-exile-2' }
  $common = [ordered]@{}
  foreach ($key in 'theme', 'uiLanguage', 'startMessage', 'autoUpdate') { if ($set.Contains($key)) { $common[$key] = $set[$key]; $set.Remove($key) } }
  @{ lastGame = 'poe2'; common = $common; poe2 = $set }
}
[IO.File]::WriteAllText("$settingsDir\settings.json", ($file | ConvertTo-Json -Depth 20), $utf8)
Remove-Item $log, "$work\commands.txt" -ErrorAction SilentlyContinue

# `$Fetch` 'none': the search finds nothing.
function Answers([string]$Fetch, [string]$Exchange = '') {
  $default = if ($Game -eq 'poe1') { 'fetch-rare-chest-crafted' } else { 'trade2-fetch-listing-card' }
  $name = if ($Fetch -eq 'none') { $default } elseif ($Game -eq 'poe1') { "fetch-$Fetch" } else { "trade2-fetch-$Fetch" }
  $file = if ($Fetch -match '[\\/]') { Join-Path $root $Fetch } else { "$fixtures\$name.json" }
  $ids = @(if ($Fetch -ne 'none') { (Get-Content $file -Raw | ConvertFrom-Json).result.id })
  [IO.File]::WriteAllText("$work\search.json", (@{ id = 'test'; complexity = 1; total = $(if ($ids.Count) { 137 } else { 0 }); result = $ids } | ConvertTo-Json), $utf8)
  $map = [ordered]@{} # a part of the address => the file with the answer, the first that fits
  if ($Game -eq 'poe1') {
    $map['/api/trade/search/'] = "$work\search.json"
    $map['/api/trade/fetch/'] = $file
    $map['/api/trade/exchange/'] = if ($Exchange) { Join-Path $root $Exchange } else { "$fixtures\bulk-chaos-divine.json" }
    $map['poe.ninja'] = "$fixtures\ninja-shots.json"
    $map['leagues'] = "$fixtures\leagues.json"
  } else {
    $map['/api/trade2/search/'] = "$work\search.json"
    $map['/api/trade2/fetch/'] = $file
    $map['/api/trade2/exchange/'] = if ($Exchange) { Join-Path $root $Exchange } else { "$fixtures\trade2-exchange-divine-orb-exalted-chaos.json" }
    $map['/data/leagues'] = "$fixtures\leagues-trade2.json"
    foreach ($type in 'Currency', 'Runes', 'Breach', 'Fragments') { $map["type=$type"] = "$fixtures\ninja-poe2-exchange-$($type.ToLower()).json" }
    $map['type=UniqueAccessories'] = "$fixtures\ninja-poe2-stash-uniqueaccessories.json"
  }
  $json = '[' + (($map.Keys | ForEach-Object { '[' + (ConvertTo-Json $_) + ',' + (ConvertTo-Json ([string]$map[$_])) + ']' }) -join ',') + ']'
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
$any = if ($Game -eq 'poe1') { 'rare-chest-crafted' } else { 'listing-card' }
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
$saved = $env:POE_GAME_TITLE, $env:POE_GAME2_TITLE, $env:POE_TEST_DIR, $env:HTTPS_PROXY, $env:HTTP_PROXY, $env:POE_KEEP_POPUP
$started = @()
try {
  $env:POE_GAME_TITLE, $env:POE_GAME2_TITLE = if ($Game -eq 'poe1') { 'PoE Fake Game', 'PoE No Game' } else { 'PoE No Game', 'PoE Fake Game' }; $env:POE_TEST_DIR = $work; $env:HTTPS_PROXY = $env:HTTP_PROXY = 'http://127.0.0.1:9'
  Answers $any
  $started += [PopupShots]::Start('popup-shots', "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe", "-NoProfile -ExecutionPolicy Bypass -STA -File `"$app\scripts\fake-game.ps1`" -X 0 -Y 0 -Width $Width -Height $Height -HideText")
  $started += [PopupShots]::Start('popup-shots', $exe, '')
  $sw = [Diagnostics.Stopwatch]::StartNew()
  while ([PopupShots]::Find($desk, 'PoE Fake Game') -eq 0) { if ($sw.ElapsedMilliseconds -gt 15000) { throw 'No fake game' }; Start-Sleep -Milliseconds 100 }
  if ($Game -eq 'poe1') { WaitLog 'poe.ninja' 15000 } else { WaitLog 'PoE 2 page ready' 15000; Start-Sleep 1 } # PoE 2 asks for prices with the first check
  Send 'front PoE Fake Game'
  foreach ($step in (Get-Content $Steps -Raw | ConvertFrom-Json)) {
    if ($step.fetch -or $step.exchange) { Answers $(if ($step.fetch) { $step.fetch } else { $any }) $step.exchange }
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
  $env:POE_GAME_TITLE, $env:POE_GAME2_TITLE, $env:POE_TEST_DIR, $env:HTTPS_PROXY, $env:HTTP_PROXY, $env:POE_KEEP_POPUP = $saved
  [void][PopupShots]::CloseDesktop($desk)
  "left: $(@(Get-Process | Where-Object { $_.Path -eq $exe }).Count) processes"
}
