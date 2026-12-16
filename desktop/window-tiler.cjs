"use strict";

/**
 * ChromeDeck v0.13.0 Wave B — Windows 独立浏览器窗口智能网格平铺 / 置前 / 最小化引擎。
 *
 * 严格限定作用域：仅匹配命令行含 `--user-data-dir=<profilesRoot>\...` 的工作台隔离窗口，
 * 绝不干扰用户本机的常规浏览器或其它桌面软件。
 */

const { execFile } = require("node:child_process");
const path = require("node:path");

/**
 * 纯函数：在给定工作区（扣除任务栏后的 WorkingArea）内计算 N 个窗口的最佳网格坐标。
 * @param {number} count 窗口数
 * @param {{ x: number, y: number, width: number, height: number }} workArea
 * @param {number} gap 窗口间距（像素）
 * @returns {Array<{ x: number, y: number, width: number, height: number }>}
 */
function computeGridRects(count, workArea, gap = 6) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (n === 0) return [];
  const area = {
    x: Number.isFinite(Number(workArea?.x)) ? Math.floor(Number(workArea.x)) : 0,
    y: Number.isFinite(Number(workArea?.y)) ? Math.floor(Number(workArea.y)) : 0,
    width: Math.max(320, Math.floor(Number(workArea?.width) || 1920)),
    height: Math.max(240, Math.floor(Number(workArea?.height) || 1040)),
  };
  const g = Math.max(0, Math.min(32, Math.floor(Number(gap) || 0)));

  let cols = 1;
  let rows = 1;
  if (n === 1) {
    cols = 1;
    rows = 1;
  } else if (n === 2) {
    cols = 2;
    rows = 1;
  } else if (n <= 4) {
    cols = 2;
    rows = 2;
  } else if (n <= 6) {
    cols = 3;
    rows = 2;
  } else if (n <= 9) {
    cols = 3;
    rows = 3;
  } else {
    cols = Math.ceil(Math.sqrt(n));
    rows = Math.ceil(n / cols);
  }

  const totalGapX = g * (cols + 1);
  const totalGapY = g * (rows + 1);
  const cellW = Math.max(240, Math.floor((area.width - totalGapX) / cols));
  const cellH = Math.max(180, Math.floor((area.height - totalGapY) / rows));

  const rects = [];
  for (let i = 0; i < n; i += 1) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const isLastRow = row === rows - 1;
    const itemsInRow = isLastRow ? (n - row * cols) : cols;

    // 末行不满列时让该行平分总宽度，不留大黑洞
    const rowCols = Math.max(1, itemsInRow);
    const rowCellW = isLastRow && itemsInRow < cols
      ? Math.max(240, Math.floor((area.width - g * (rowCols + 1)) / rowCols))
      : cellW;

    const x = area.x + g + col * (rowCellW + g);
    const y = area.y + g + row * (cellH + g);
    const width = col === rowCols - 1
      ? Math.max(240, area.x + area.width - g - x)
      : rowCellW;
    const height = row === rows - 1
      ? Math.max(180, area.y + area.height - g - y)
      : cellH;
    rects.push({ x, y, width, height });
  }
  return rects;
}

/**
 * 调用 Win32 API 对所有工作台已打开的独立浏览器窗口执行 tile / front / minimize。
 */
function tileRunningBrowserWindows({
  profilesRoot,
  action = "tile",
  gap = 6,
} = {}) {
  const mode = ["tile", "front", "minimize"].includes(String(action || "").toLowerCase())
    ? String(action).toLowerCase()
    : "tile";

  if (process.platform !== "win32") {
    return Promise.resolve({ ok: false, action: mode, count: 0, error: "窗口平铺当前仅支持 Windows 平台。" });
  }
  const root = path.resolve(String(profilesRoot || "")).replace(/[\\/]+$/, "");
  if (!root) {
    return Promise.resolve({ ok: false, action: mode, count: 0, error: "缺少浏览器 Profile 根目录。" });
  }

  const systemRoot = process.env.SystemRoot || "C:\\Windows";
  const ps = path.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");

  const script = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class CdWinTiler {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextLength(IntPtr hWnd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  public static List<object[]> FindBrowserWindows(HashSet<uint> targetPids) {
    var list = new List<object[]>();
    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd)) return true;
      uint pid = 0;
      GetWindowThreadProcessId(hWnd, out pid);
      if (!targetPids.Contains(pid)) return true;
      int len = GetWindowTextLength(hWnd);
      if (len <= 0) return true;
      var cls = new StringBuilder(64);
      GetClassName(hWnd, cls, cls.Capacity);
      string clsName = cls.ToString();
      if (!clsName.StartsWith("Chrome_WidgetWin")) return true;
      var sb = new StringBuilder(len + 1);
      GetWindowText(hWnd, sb, sb.Capacity);
      list.Add(new object[] { hWnd.ToInt64(), (int)pid, sb.ToString() });
      return true;
    }, IntPtr.Zero);
    return list;
  }
}
"@

$rootEsc = [Regex]::Escape($env:CAW_PROFILES_ROOT)
$action = $env:CAW_TILE_ACTION
$gap = [int]$env:CAW_TILE_GAP

$procs = Get-CimInstance -ClassName Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe' OR Name='brave.exe'" | Where-Object {
  $_.CommandLine -match ('--user-data-dir=("?)' + $rootEsc + '\\\\')
}

$pidSet = New-Object 'System.Collections.Generic.HashSet[uint32]'
$pidProfile = @{}
foreach ($p in $procs) {
  if ($p.CommandLine -match '--type=') { continue }
  [void]$pidSet.Add([uint32]$p.ProcessId)
  if ($p.CommandLine -match ('--user-data-dir=("?)' + $rootEsc + '\\\\([^"\\s\\\\]+)')) {
    $pidProfile[[int]$p.ProcessId] = $Matches[2]
  } else {
    $pidProfile[[int]$p.ProcessId] = ('pid-' + $p.ProcessId)
  }
}

if ($pidSet.Count -eq 0) {
  @{ ok = $true; action = $action; count = 0; windows = @() } | ConvertTo-Json -Compress
  exit 0
}

$rawWins = [CdWinTiler]::FindBrowserWindows($pidSet)
$wins = @()
foreach ($w in $rawWins) {
  $hwnd = [int64]$w[0]
  $pidVal = [int]$w[1]
  $title = [string]$w[2]
  $prof = $pidProfile[$pidVal]
  if (-not $prof) { $prof = ('pid-' + $pidVal) }
  $wins += [pscustomobject]@{ hwnd = $hwnd; pid = $pidVal; profile = $prof; title = $title }
}
$wins = @($wins | Sort-Object profile, hwnd)
$n = $wins.Count
if ($n -eq 0) {
  @{ ok = $true; action = $action; count = 0; windows = @() } | ConvertTo-Json -Compress
  exit 0
}

$wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$SW_RESTORE = 9
$SW_MINIMIZE = 6
$SWP_NOZORDER = 0x0004
$SWP_SHOWWINDOW = 0x0040
$SWP_NOMOVE = 0x0002
$SWP_NOSIZE = 0x0001
$HWND_TOPMOST = [IntPtr](-1)
$HWND_NOTOPMOST = [IntPtr](-2)

if ($action -eq 'minimize') {
  foreach ($w in $wins) {
    [void][CdWinTiler]::ShowWindow([IntPtr]$w.hwnd, $SW_MINIMIZE)
  }
} elseif ($action -eq 'front') {
  foreach ($w in $wins) {
    $h = [IntPtr]$w.hwnd
    [void][CdWinTiler]::ShowWindow($h, $SW_RESTORE)
    [void][CdWinTiler]::SetWindowPos($h, $HWND_TOPMOST, 0, 0, 0, 0, ($SWP_NOMOVE -bor $SWP_NOSIZE -bor $SWP_SHOWWINDOW))
    [void][CdWinTiler]::SetWindowPos($h, $HWND_NOTOPMOST, 0, 0, 0, 0, ($SWP_NOMOVE -bor $SWP_NOSIZE -bor $SWP_SHOWWINDOW))
  }
  [void][CdWinTiler]::SetForegroundWindow([IntPtr]$wins[$n - 1].hwnd)
} else {
  $cols = 1; $rows = 1
  if ($n -eq 1) { $cols = 1; $rows = 1 }
  elseif ($n -eq 2) { $cols = 2; $rows = 1 }
  elseif ($n -le 4) { $cols = 2; $rows = 2 }
  elseif ($n -le 6) { $cols = 3; $rows = 2 }
  elseif ($n -le 9) { $cols = 3; $rows = 3 }
  else { $cols = [int][Math]::Ceiling([Math]::Sqrt($n)); $rows = [int][Math]::Ceiling($n / [double]$cols) }

  $cellW = [Math]::Max(240, [int][Math]::Floor(($wa.Width - $gap * ($cols + 1)) / $cols))
  $cellH = [Math]::Max(180, [int][Math]::Floor(($wa.Height - $gap * ($rows + 1)) / $rows))

  for ($i = 0; $i -lt $n; $i++) {
    $row = [int][Math]::Floor($i / $cols)
    $col = $i % $cols
    $isLastRow = ($row -eq ($rows - 1))
    $itemsInRow = if ($isLastRow) { $n - $row * $cols } else { $cols }
    $rowCols = [Math]::Max(1, $itemsInRow)
    $rowCellW = if ($isLastRow -and $itemsInRow -lt $cols) {
      [Math]::Max(240, [int][Math]::Floor(($wa.Width - $gap * ($rowCols + 1)) / $rowCols))
    } else { $cellW }
    $x = $wa.X + $gap + $col * ($rowCellW + $gap)
    $y = $wa.Y + $gap + $row * ($cellH + $gap)
    $wPx = if ($col -eq ($rowCols - 1)) { [Math]::Max(240, $wa.X + $wa.Width - $gap - $x) } else { $rowCellW }
    $hPx = if ($row -eq ($rows - 1)) { [Math]::Max(180, $wa.Y + $wa.Height - $gap - $y) } else { $cellH }
    $h = [IntPtr]$wins[$i].hwnd
    [void][CdWinTiler]::ShowWindow($h, $SW_RESTORE)
    [void][CdWinTiler]::SetWindowPos($h, [IntPtr]::Zero, $x, $y, $wPx, $hPx, ($SWP_NOZORDER -bor $SWP_SHOWWINDOW))
    [void][CdWinTiler]::SetWindowPos($h, $HWND_TOPMOST, 0, 0, 0, 0, ($SWP_NOMOVE -bor $SWP_NOSIZE -bor $SWP_SHOWWINDOW))
    [void][CdWinTiler]::SetWindowPos($h, $HWND_NOTOPMOST, 0, 0, 0, 0, ($SWP_NOMOVE -bor $SWP_NOSIZE -bor $SWP_SHOWWINDOW))
  }
}

$summary = @($wins | ForEach-Object { @{ profile = $_.profile; title = $_.title } })
@{ ok = $true; action = $action; count = $n; windows = $summary } | ConvertTo-Json -Depth 4 -Compress
`;

  return new Promise((resolve) => {
    execFile(
      ps,
      ["-NoProfile", "-NonInteractive", "-Command", script],
      {
        env: {
          ...process.env,
          CAW_PROFILES_ROOT: root,
          CAW_TILE_ACTION: mode,
          CAW_TILE_GAP: String(Math.max(0, Math.min(32, Number(gap) || 6))),
        },
        windowsHide: true,
        timeout: 15000,
      },
      (error, stdout, stderr) => {
        if (error) {
          resolve({
            ok: false,
            action: mode,
            count: 0,
            error: `窗口操作失败：${String(stderr || error.message || error).trim().slice(0, 180)}`,
          });
          return;
        }
        try {
          const parsed = JSON.parse(String(stdout || "").trim() || "{}");
          resolve({
            ok: Boolean(parsed.ok),
            action: mode,
            count: Number(parsed.count) || 0,
            windows: Array.isArray(parsed.windows) ? parsed.windows : [],
          });
        } catch {
          resolve({ ok: true, action: mode, count: 0, windows: [] });
        }
      },
    );
  });
}

module.exports = {
  computeGridRects,
  tileRunningBrowserWindows,
};
