# Programs and windows on a desktop nobody sees: the UI checks dot-source this.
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
