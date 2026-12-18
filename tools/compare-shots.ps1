# Compares two folders of screenshots (popup-shots.ps1), pixel by pixel: a refactor must change none.
#   & .\tools\compare-shots.ps1 <before> <after>
param([Parameter(Mandatory)][string]$Before, [Parameter(Mandatory)][string]$After)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
if (-not ('ShotDiff' -as [type])) { Add-Type @'
public static class ShotDiff {
  public static string Compare(int[] p, int[] q, int width) {
    int n = 0, l = width, t = p.Length, r = 0, o = 0;
    for (int i = 0; i < p.Length; i++) if (p[i] != q[i]) { n++; int x = i % width, y = i / width; if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > o) o = y; }
    return n == 0 ? "" : n + " px in " + l + "," + t + " - " + r + "," + o;
  }
}
'@ }
function Read-Shot([string]$Path) {
  $b = New-Object Drawing.Bitmap (Resolve-Path $Path).Path
  $d = $b.LockBits((New-Object Drawing.Rectangle 0, 0, $b.Width, $b.Height), 'ReadOnly', 'Format32bppArgb')
  $p = New-Object int[] ($b.Width * $b.Height); [Runtime.InteropServices.Marshal]::Copy($d.Scan0, $p, 0, $p.Length)
  $b.UnlockBits($d); $size = @{ Pixels = $p; Width = $b.Width; Height = $b.Height }; $b.Dispose(); $size
}
$names = @(Get-ChildItem $Before, $After -Filter *.png | ForEach-Object Name | Sort-Object -Unique); $bad = 0
foreach ($n in $names) {
  $a, $b = (Join-Path $Before $n), (Join-Path $After $n)
  $d = if (-not (Test-Path $a) -or -not (Test-Path $b)) { 'only on one side' } else {
    $x = Read-Shot $a; $y = Read-Shot $b
    if ($x.Width -ne $y.Width -or $x.Height -ne $y.Height) { "size $($x.Width)x$($x.Height) / $($y.Width)x$($y.Height)" } else { [ShotDiff]::Compare($x.Pixels, $y.Pixels, $x.Width) }
  }
  if ($d) { $bad++; "$n  $d" }
}
"different: $bad of $($names.Count)"
if ($bad) { exit 1 }
