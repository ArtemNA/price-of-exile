# Joins pictures side by side, each cropped to the part that is not black, for comparing with a reference.
#   & .\tools\side-by-side.ps1 -Out pair.png -In a.png, b.png [-Height 900]
param([Parameter(Mandatory)][string]$Out, [Parameter(Mandatory)][string[]]$In, [int]$Height = 0)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
if (-not ('Crop' -as [type])) { Add-Type -ReferencedAssemblies System.Drawing.Common, System.Drawing.Primitives -TypeDefinition @'
using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices;
public static class Crop {
  public static int[] Box(Bitmap b) {
    var d = b.LockBits(new Rectangle(0, 0, b.Width, b.Height), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    var p = new byte[d.Stride * b.Height]; Marshal.Copy(d.Scan0, p, 0, p.Length); b.UnlockBits(d);
    int l = b.Width, t = b.Height, r = 0, m = 0;
    for (int y = 0; y < b.Height; y++) for (int x = 0; x < b.Width; x++) { int i = y * d.Stride + x * 4; if (p[i] + p[i + 1] + p[i + 2] > 12) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > m) m = y; } }
    return new[] { l, t, r - l + 1, m - t + 1 };
  }
}
'@ }
$parts = foreach ($f in $In) {
  $b = [Drawing.Bitmap]::FromFile((Resolve-Path $f)); $x = [Crop]::Box($b)
  $h = if ($Height) { [Math]::Min($x[3], $Height) } else { $x[3] }
  $b.Clone([Drawing.Rectangle]::new($x[0], $x[1], $x[2], $h), $b.PixelFormat); $b.Dispose()
}
$parts = @($parts); $w = 24 * ($parts.Count - 1); $h = 1
foreach ($p in $parts) { $w += $p.Width; $h = [Math]::Max($h, $p.Height) }
$all = New-Object Drawing.Bitmap $w, $h; $g = [Drawing.Graphics]::FromImage($all); $g.Clear([Drawing.Color]::FromArgb(60, 60, 60)); $at = 0
foreach ($p in $parts) { $g.DrawImage($p, $at, 0, $p.Width, $p.Height); $at += $p.Width + 24; $p.Dispose() }
$g.Dispose(); $all.Save((Join-Path $PWD $Out)); $all.Dispose(); "$Out $w x $h"
