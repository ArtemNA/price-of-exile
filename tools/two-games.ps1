# Checks the app between two games on a hidden desktop: two fake game windows, the debug build, no network.
# Build first: npx tauri build --debug --no-bundle --config src-tauri/tauri.test.conf.json
param([string]$Exe = '')
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\hidden-desktop.ps1"
$root = Split-Path $PSScriptRoot -Parent
if (-not $Exe) { $Exe = Join-Path $root 'src-tauri\target\debug\price-of-exile.exe' }
$id = 'com.artemna.poe-trade-overlay.popup-shots.dev'
$work = Join-Path $root '.scratch\two-games'; $fixtures = Join-Path $root 'games\poe1\tests\fixtures'
$settings = Join-Path $env:APPDATA "$id\settings.json"
$log = Join-Path $env:LOCALAPPDATA "$id\logs\Price of Exile Test.log"
$utf8 = New-Object Text.UTF8Encoding $false
New-Item -ItemType Directory -Force $work, (Split-Path $settings) | Out-Null
$script:failed = 0; $script:n = 0

function ReadLog { if (-not (Test-Path $log)) { return '' }; $f = [IO.File]::Open($log, 'Open', 'Read', 'ReadWrite'); try { (New-Object IO.StreamReader $f).ReadToEnd() } finally { $f.Close() } }
function Wait-Until([scriptblock]$Until, [int]$Ms = 10000) { $t = [Diagnostics.Stopwatch]::StartNew(); while ($t.ElapsedMilliseconds -lt $Ms) { if (& $Until) { return $true }; Start-Sleep -Milliseconds 50 }; $false }
function Send([string[]]$Lines) {
  [void](Wait-Until { -not (Test-Path "$work\commands.txt") })
  [IO.File]::WriteAllLines("$work\commands.tmp", $Lines, $utf8); Move-Item -Force "$work\commands.tmp" "$work\commands.txt"
}
function Check([string]$What, $Ok) { if (-not $Ok) { $script:failed++ }; '{0} {1}' -f $(if ($Ok) { 'ok  ' } else { 'FAIL' }), $What }
# The value of a script in a page (`main`, `popup`, `card`), asked again until it is `$Expected`.
function Page-Is([string]$Window, [string]$Js, [string]$Expected) {
  Wait-Until {
    $script:n++; $tag = "value $($script:n) "
    Send "eval $Window window.__TAURI_INTERNALS__.invoke('test_log', { text: '$tag' + ($Js) })"
    $null = Wait-Until { (ReadLog).Contains("[test] $tag") } 700
    $value = [regex]::Match((ReadLog), [regex]::Escape("[test] $tag") + '([^\r\n]*)').Groups[1].Value
    $script:last = $value; $value -eq $Expected
  }
}
function File-Json { try { [IO.File]::ReadAllText($settings) | ConvertFrom-Json } catch { $null } }
function Start-App { Remove-Item $log, "$work\commands.txt" -ErrorAction SilentlyContinue; $script:app = [PopupShots]::Start('two-games', $exe, '') }
function Stop-App { & taskkill /PID $script:app /T /F 2>&1 | Out-Null; [void](Wait-Until { -not (Get-Process -Id $script:app -ErrorAction SilentlyContinue) }) }

# An update where GitHub opens and its files do not load: a web page in place of the first latest.json, an
# installer that stops after 20 KB (tools/update-server.mjs). Signed with a key made for this run.
$updatePort = 18917; $setup = Join-Path $work 'setup.exe'; $signKey = Join-Path $work 'update.key'
Remove-Item "$signKey*", "$setup*" -ErrorAction SilentlyContinue
[IO.File]::WriteAllBytes($setup, (New-Object byte[] 300000))
$tauriCli = Join-Path $root 'node_modules\@tauri-apps\cli\tauri.js'
& node $tauriCli signer generate --ci -p '' -w $signKey *> $null
& node $tauriCli signer sign -f $signKey -p '' $setup *> $null

$answers = @(@('/api/trade/search/', "$work\search.json"), @('/api/trade/fetch/', "$fixtures\fetch-rare-chest-crafted.json"), @('poe.ninja', "$fixtures\ninja-shots.json"), @('leagues', "$fixtures\leagues.json"))
[IO.File]::WriteAllText("$work\answers.json", (ConvertTo-Json $answers), $utf8)
$ids = @((Get-Content "$fixtures\fetch-rare-chest-crafted.json" -Raw | ConvertFrom-Json).result.id)
[IO.File]::WriteAllText("$work\search.json", (@{ id = 'test'; complexity = 1; total = 137; result = $ids } | ConvertTo-Json), $utf8)
# The settings of an installed PoE 1 app, before the joint one.
$old = @{ configVersion = 3; leagueId = 'Standard'; theme = 'graphite'; accountName = 'me'; startMessage = $false; autoUpdate = $false; hotkeys = @{ 'price-check' = 'Ctrl+KeyQ' } }
[IO.File]::WriteAllText($settings, (@{ settings = $old } | ConvertTo-Json -Depth 9), $utf8)

$desk = [PopupShots]::CreateDesktop('two-games', 0, 0, 0, 0x10000000, 0)
if ($desk -eq 0) { throw 'CreateDesktop failed' }
$names = 'POE_GAME_TITLE', 'POE_GAME2_TITLE', 'POE_TEST_DIR', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'POE_TEST_UPDATE_FEEDS', 'POE_TEST_UPDATE_MIRROR', 'POE_TEST_UPDATE_KEY'
$saved = $names | ForEach-Object { [Environment]::GetEnvironmentVariable($_) }
$games = @()
$check = "check price-check $fixtures\items\rare-axe.txt"
$item = "document.querySelector('section') && getComputedStyle(document.querySelector('section')).visibility + ' ' + document.body.innerText.toLowerCase().includes('skull span')"
try {
  $env:POE_GAME_TITLE = 'PoE Fake One'; $env:POE_GAME2_TITLE = 'PoE Fake Two'; $env:POE_TEST_DIR = $work; $env:HTTPS_PROXY = $env:HTTP_PROXY = 'http://127.0.0.1:9'
  $env:NO_PROXY = 'localhost,127.0.0.1'; $env:POE_TEST_UPDATE_KEY = [IO.File]::ReadAllText("$signKey.pub").Trim()
  $env:POE_TEST_UPDATE_FEEDS = "http://localhost:$updatePort/page http://localhost:$updatePort/latest.json"; $env:POE_TEST_UPDATE_MIRROR = "http://127.0.0.1:$updatePort"
  $games += [PopupShots]::Start('two-games', (Get-Command node).Source, "`"$root\tools\update-server.mjs`" $updatePort `"$setup`" `"$setup.sig`"")
  foreach ($title in 'PoE Fake One', 'PoE Fake Two') {
    $games += [PopupShots]::Start('two-games', "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe", "-NoProfile -ExecutionPolicy Bypass -STA -File `"$root\scripts\fake-game.ps1`" -X 0 -Y 0 -Width 1920 -Height 1080 -HideText -Title `"$title`"")
  }
  Start-App
  if (-not (Wait-Until { [PopupShots]::Find($desk, 'PoE Fake One') -ne 0 -and [PopupShots]::Find($desk, 'PoE Fake Two') -ne 0 } 20000)) { throw 'No fake games' }

  Check 'the app starts on PoE 1 with the old settings' (Page-Is main "location.pathname + ' ' + document.documentElement.dataset.theme" '/poe1/index.html graphite')
  Check 'the file has the joint format, the old settings stay in it' (Wait-Until { $f = File-Json; $f.common.theme -eq 'graphite' -and $f.common.hotkeys.'price-check' -eq 'Ctrl+KeyQ' -and $f.poe1.accountName -eq 'me' -and $f.settings.accountName -eq 'me' -and $f.lastGame -eq 'poe1' })
  Send 'front PoE Fake One', $check
  Check 'price check over PoE 1' (Page-Is popup $item 'visible true')

  Send 'front PoE Fake Two'
  Check 'PoE 2 in front: the popup goes to its page' (Page-Is popup 'location.pathname' '/poe2/index.html')
  Check 'and the card too' (Page-Is card 'location.pathname' '/poe2/index.html')
  Check 'the settings window stays where it was' (Page-Is main 'location.pathname' '/poe1/index.html')
  Send "check item-check $root\games\poe2\tests\fixtures\items\rare-ring.txt"
  # Not a price check: that needs the league list from the site.
  Check 'item check over PoE 2' (Page-Is popup "/rune loop/i.test(document.body.innerText) && location.pathname" '/poe2/index.html')
  Send 'front PoE Fake One', $check
  Check 'back in PoE 1, a hotkey pressed before its page loaded still works' (Page-Is popup $item 'visible true')

  Send "eval main [...document.querySelectorAll('nav li button')][2].click()"
  Send "eval main [...document.querySelectorAll('nav [role=group] button')][1].click()"
  Check 'the PoE 2 tab opens its settings' (Page-Is main 'location.pathname' '/poe2/index.html')
  Check 'on the same section' (Page-Is main "document.querySelector('[aria-current=page]')?.textContent.trim()" 'Hotkeys')
  # A hotkey changed here holds in both games; one click keeps it to PoE 2, another makes both the same again.
  $line = "document.querySelector('app-hotkey-list app-changed-both')"
  Send "eval main document.querySelector('app-hotkey-input button').click()"
  Start-Sleep -Milliseconds 200
  Send "eval main document.querySelector('app-hotkey-input button').dispatchEvent(new KeyboardEvent('keydown', { code: 'F7', key: 'F7', bubbles: true }))"
  Check 'a changed hotkey holds in both games' ((Wait-Until { (File-Json).common.hotkeys.'price-check' -eq 'F7' }) -and (Page-Is main "$line.textContent.replace(/\s+/g, ' ').trim()" 'Changed in both games.Only in PoE 2'))
  Send "eval main $line.querySelector('button').click()"
  Check 'kept to PoE 2: PoE 1 has the old one again' (Wait-Until { $f = File-Json; $f.poe2.hotkeyOverrides.'price-check' -eq 'F7' -and $f.common.hotkeys.'price-check' -eq 'Ctrl+KeyQ' })
  Check 'and the line says what PoE 1 has' (Page-Is main "$line.textContent.replace(/\s+/g, ' ').trim()" 'In PoE 1: Ctrl + Q.Change it there too')
  Send "eval main $line.querySelector('button').click()"
  Check 'the same in both again' ((Wait-Until { $f = File-Json; $f.common.hotkeys.'price-check' -eq 'F7' -and -not $f.poe2.hotkeyOverrides.'price-check' }) -and (Page-Is main "$line.textContent.trim()" ''))
  # A setting each game keeps for itself.
  Send "eval main [...document.querySelectorAll('nav li button')].find((b) => b.textContent.trim() === 'Price check').click()"
  Send "eval main (() => { const i = document.querySelector('section input[inputmode=numeric]'); i.value = '15'; i.dispatchEvent(new Event('blur')); })()"
  Check 'another range here: the line offers it to PoE 1' (Page-Is main "document.querySelector('[data-test=other-game]')?.textContent.replace(/\s+/g, ' ').trim()" ('In PoE 1: ' + [char]0xB1 + '10%.Change it there too'))
  Send "eval main document.querySelector('[data-test=other-game] button').click()"
  Check 'one click changes it there, and the line goes' ((Wait-Until { (File-Json).poe1.priceCheck.searchStatRange -eq 15 }) -and (Page-Is main "String(document.querySelector('[data-test=other-game]'))" 'null'))
  Check 'the popup of PoE 1 has it at once' (Page-Is popup "location.pathname" '/poe1/index.html')
  Send "eval main [...document.querySelectorAll('nav li button')][2].click()"
  Send "eval main [...document.querySelectorAll('nav [role=group] button')][0].click()"
  Check 'back to PoE 1, on the same section' (Page-Is main "location.pathname + ' ' + document.querySelector('[aria-current=page]')?.textContent" '/poe1/index.html Hotkeys')

  Send "eval main [...document.querySelectorAll('nav li button')][1].click()"
  Send "eval main [...document.querySelectorAll('section button')].find((b) => /Game/.test(b.textContent)).click()"
  Check 'a theme picked in the settings reaches the popup' (Page-Is popup 'document.documentElement.dataset.theme' 'game')
  Check 'and the shared part of the file' (Wait-Until { $f = File-Json; $f.common.theme -eq 'game' -and $f.poe1.accountName -eq 'me' -and -not $f.poe1.theme })

  Stop-App
  $f = File-Json; $f.lastGame = 'poe2'; [IO.File]::WriteAllText($settings, ($f | ConvertTo-Json -Depth 20), $utf8)
  Start-App
  Send 'update' # the stalled download takes 10 s: read at the end
  Check 'played PoE 2 last: the next start opens its pages' ((Page-Is main 'location.pathname' '/poe2/index.html') -and (Page-Is popup 'location.pathname' '/poe2/index.html'))
  Send 'front PoE Fake One', $check
  Check 'and PoE 1 works from there' (Page-Is popup $item 'visible true')
  # The low memory target belongs to the window, not to its page: it must hold after going to the other game's.
  Send 'memory'
  $windows = 'main', 'popup', 'card', 'toast'
  Check 'WebView2 keeps the low memory target after the games switched' (Wait-Until { $t = ReadLog; -not ($windows | Where-Object { $t -notmatch "memory target now ${_}: Low" }) })
  Check 'update: a page instead of latest.json, the next address is asked' (Wait-Until { (ReadLog).Contains('[test] update found: Ok(Some("99.0.0"))') })
  Check 'update: a download that stops goes on from the mirror, signature checked' ((Wait-Until { (ReadLog).Contains('[test] update downloaded: Ok(300000)') } 45000) -and (ReadLog).Contains('Update download from localhost: stopped at 20480 bytes'))
  Check 'no errors in the log' (-not ([regex]::IsMatch((ReadLog), 'page error|\[ERROR\]|did not load in time')))
} finally {
  if ($script:failed) { "last value: $($script:last)"; (ReadLog) -split "`n" | Where-Object { $_ -notmatch 'value \d+' } | Select-Object -Last 25 }
  Stop-App; foreach ($p in $games) { & taskkill /PID $p /T /F 2>&1 | Out-Null }
  for ($i = 0; $i -lt $names.Count; $i++) { if ($null -eq $saved[$i]) { Remove-Item "Env:$($names[$i])" -ErrorAction SilentlyContinue } else { Set-Item "Env:$($names[$i])" $saved[$i] } }
  [void][PopupShots]::CloseDesktop($desk)
  "failed: $script:failed, processes left: $(@(Get-Process | Where-Object { $_.Path -eq $exe }).Count)"
}
