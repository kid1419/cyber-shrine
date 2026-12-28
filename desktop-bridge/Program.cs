using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace DesktopBridge;

internal sealed class BridgeCommand
{
    [JsonPropertyName("id")]
    public int Id { get; set; }

    [JsonPropertyName("cmd")]
    public string Cmd { get; set; } = "";

    [JsonPropertyName("excludePid")]
    public int ExcludePid { get; set; }

    [JsonPropertyName("hideIcons")]
    public bool HideIcons { get; set; } = true;

    [JsonPropertyName("hideTaskbar")]
    public bool HideTaskbar { get; set; } = true;

    [JsonPropertyName("hideWindows")]
    public bool HideWindows { get; set; } = true;
}

internal sealed class BridgeResponse
{
    [JsonPropertyName("id")]
    public int Id { get; set; }

    [JsonPropertyName("ok")]
    public bool Ok { get; set; }

    [JsonPropertyName("error")]
    public string? Error { get; set; }

    [JsonPropertyName("isHidden")]
    public bool IsHidden { get; set; }

    [JsonPropertyName("sysListViewHwnd")]
    public string? SysListViewHwnd { get; set; }

    [JsonPropertyName("shellDefViewHwnd")]
    public string? ShellDefViewHwnd { get; set; }

    [JsonPropertyName("taskbarHwnds")]
    public List<string>? TaskbarHwnds { get; set; }

    [JsonPropertyName("hiddenWindowCount")]
    public int HiddenWindowCount { get; set; }

    [JsonPropertyName("candidateWindowCount")]
    public int CandidateWindowCount { get; set; }

    [JsonPropertyName("sampleWindows")]
    public List<string>? SampleWindows { get; set; }

    [JsonPropertyName("osVersion")]
    public string? OsVersion { get; set; }
}

internal static class NativeMethods
{
    public const int SW_HIDE = 0;
    public const int SW_SHOW = 5;
    public const int SW_SHOWMINNOACTIVE = 7;
    public const int SW_RESTORE = 9;

    public const int GWL_EXSTYLE = -20;
    public const long WS_EX_TOOLWINDOW = 0x00000080L;
    public const long WS_EX_APPWINDOW = 0x00040000L;

    public const uint DWMWA_CLOAKED = 14;
    public const uint RDW_INVALIDATE = 0x0001;
    public const uint RDW_ALLCHILDREN = 0x0080;
    public const uint RDW_UPDATENOW = 0x0100;

    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    public delegate bool ConsoleCtrlHandlerDelegate(uint ctrlType);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool SetConsoleCtrlHandler(ConsoleCtrlHandlerDelegate handler, bool add);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
        public int Width => Right - Left;
        public int Height => Bottom - Top;
    }

    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    public static extern IntPtr FindWindow(string? lpClassName, string? lpWindowName);

    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    public static extern IntPtr FindWindowEx(IntPtr parentHandle, IntPtr childAfter, string? className, string? windowTitle);

    [DllImport("user32.dll")]
    public static extern bool EnumWindows(EnumWindowsProc enumProc, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool IsWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    public static extern int GetWindowTextLength(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")]
    private static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")]
    private static extern int GetWindowLong32(IntPtr hWnd, int nIndex);

    public static long GetWindowLongPtr(IntPtr hWnd, int nIndex)
    {
        return IntPtr.Size == 8
            ? GetWindowLongPtr64(hWnd, nIndex).ToInt64()
            : GetWindowLong32(hWnd, nIndex);
    }

    [DllImport("user32.dll")]
    public static extern bool InvalidateRect(IntPtr hWnd, IntPtr lpRect, bool bErase);

    [DllImport("user32.dll")]
    public static extern bool RedrawWindow(IntPtr hWnd, IntPtr lprcUpdate, IntPtr hrgnUpdate, uint flags);

    [DllImport("dwmapi.dll")]
    public static extern int DwmGetWindowAttribute(IntPtr hwnd, uint dwAttribute, out int pvAttribute, int cbAttribute);
}

internal static class DesktopController
{
    private static readonly object SyncLock = new();

    private static readonly HashSet<string> ExcludedClasses = new(StringComparer.OrdinalIgnoreCase)
    {
        "Progman",
        "WorkerW",
        "Shell_TrayWnd",
        "Shell_SecondaryTrayWnd",
        "Windows.UI.Core.CoreWindow",
        "Shell_InputSwitchTopLevelWindow",
        "ForegroundStaging",
        "NotifyIconOverflowWindow",
        "TopLevelWindowForOverflowXamlIsland",
        "EdgeUiInputTopWndClass",
        "MultitaskingViewFrame",
        "ApplicationFrameWindow_Hidden",
        "Button", // Start button fallback
        "DV2ControlHost",
        "Windows.Internal.Shell.TabProxyWindow"
    };

    private static readonly HashSet<string> ExcludedProcessNames = new(StringComparer.OrdinalIgnoreCase)
    {
        "wallpaper32",
        "wallpaper64",
        "webwallpaper32",
        "ui32",
        "DesktopBridge",
        "SearchHost",
        "StartMenuExperienceHost",
        "ShellExperienceHost",
        "TextInputHost",
        "LockApp",
        "GameBar"
    };

    private static bool _isHidden;
    private static int _parentWatchPid;
    private static Thread? _parentWatchThread;
    private static IntPtr _hiddenSysListView = IntPtr.Zero;
    private static readonly List<IntPtr> _hiddenTaskbars = new();
    private static readonly List<IntPtr> _minimizedWindows = new();
    private static IntPtr _previousForeground = IntPtr.Zero;

    public static bool IsHidden
    {
        get
        {
            lock (SyncLock)
            {
                return _isHidden;
            }
        }
    }

    private static string GetClassName(IntPtr hWnd)
    {
        var sb = new StringBuilder(256);
        int len = NativeMethods.GetClassName(hWnd, sb, sb.Capacity);
        return len > 0 ? sb.ToString() : string.Empty;
    }

    private static string GetWindowTitle(IntPtr hWnd)
    {
        int len = NativeMethods.GetWindowTextLength(hWnd);
        if (len <= 0) return string.Empty;
        var sb = new StringBuilder(len + 1);
        NativeMethods.GetWindowText(hWnd, sb, sb.Capacity);
        return sb.ToString();
    }

    private static string GetProcessNameSafe(uint pid)
    {
        try
        {
            using var proc = Process.GetProcessById((int)pid);
            return proc.ProcessName ?? string.Empty;
        }
        catch
        {
            return string.Empty;
        }
    }

    private static bool IsCloaked(IntPtr hWnd)
    {
        int cloaked = 0;
        int hr = NativeMethods.DwmGetWindowAttribute(hWnd, NativeMethods.DWMWA_CLOAKED, out cloaked, sizeof(int));
        return hr == 0 && cloaked != 0;
    }

    public static (IntPtr shellDefView, IntPtr sysListView) FindDesktopIconHandles()
    {
        // Strategy 1: Progman -> SHELLDLL_DefView -> SysListView32 (Win11 24H2+ and standard)
        IntPtr progman = NativeMethods.FindWindow("Progman", null);
        if (progman != IntPtr.Zero)
        {
            IntPtr defView = NativeMethods.FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
            if (defView != IntPtr.Zero)
            {
                IntPtr listView = NativeMethods.FindWindowEx(defView, IntPtr.Zero, "SysListView32", "FolderView");
                if (listView == IntPtr.Zero)
                    listView = NativeMethods.FindWindowEx(defView, IntPtr.Zero, "SysListView32", null);
                return (defView, listView);
            }
        }

        // Strategy 2: Enumerate top-level WorkerW windows (Wallpaper Engine classic layout)
        IntPtr foundDefView = IntPtr.Zero;
        IntPtr foundListView = IntPtr.Zero;
        NativeMethods.EnumWindows((hWnd, _) =>
        {
            string cls = GetClassName(hWnd);
            if (string.Equals(cls, "WorkerW", StringComparison.Ordinal))
            {
                IntPtr defView = NativeMethods.FindWindowEx(hWnd, IntPtr.Zero, "SHELLDLL_DefView", null);
                if (defView != IntPtr.Zero)
                {
                    foundDefView = defView;
                    IntPtr listView = NativeMethods.FindWindowEx(defView, IntPtr.Zero, "SysListView32", "FolderView");
                    if (listView == IntPtr.Zero)
                        listView = NativeMethods.FindWindowEx(defView, IntPtr.Zero, "SysListView32", null);
                    foundListView = listView;
                    return false;
                }
            }
            return true;
        }, IntPtr.Zero);

        return (foundDefView, foundListView);
    }

    public static List<IntPtr> FindTaskbars()
    {
        var list = new List<IntPtr>();
        IntPtr primary = NativeMethods.FindWindow("Shell_TrayWnd", null);
        if (primary != IntPtr.Zero)
            list.Add(primary);

        NativeMethods.EnumWindows((hWnd, _) =>
        {
            string cls = GetClassName(hWnd);
            if (string.Equals(cls, "Shell_SecondaryTrayWnd", StringComparison.Ordinal))
            {
                if (!list.Contains(hWnd))
                    list.Add(hWnd);
            }
            return true;
        }, IntPtr.Zero);

        return list;
    }

    public static List<(IntPtr hWnd, string desc)> FindCandidateUserWindows(int excludePid)
    {
        uint selfPid = (uint)Environment.ProcessId;
        var results = new List<(IntPtr, string)>();

        NativeMethods.EnumWindows((hWnd, _) =>
        {
            if (!NativeMethods.IsWindowVisible(hWnd)) return true;
            if (NativeMethods.IsIconic(hWnd)) return true;
            if (IsCloaked(hWnd)) return true;

            NativeMethods.GetWindowThreadProcessId(hWnd, out uint pid);
            if (pid == selfPid) return true;
            if (excludePid > 0 && pid == (uint)excludePid) return true;

            string cls = GetClassName(hWnd);
            if (string.IsNullOrEmpty(cls) || ExcludedClasses.Contains(cls)) return true;

            string procName = GetProcessNameSafe(pid);
            if (!string.IsNullOrEmpty(procName) && ExcludedProcessNames.Contains(procName)) return true;

            long exStyle = NativeMethods.GetWindowLongPtr(hWnd, NativeMethods.GWL_EXSTYLE);
            bool isToolWindow = (exStyle & NativeMethods.WS_EX_TOOLWINDOW) != 0;
            bool isAppWindow = (exStyle & NativeMethods.WS_EX_APPWINDOW) != 0;
            if (isToolWindow && !isAppWindow) return true;

            if (!NativeMethods.GetWindowRect(hWnd, out var rect)) return true;
            if (rect.Width <= 4 || rect.Height <= 4) return true;

            string title = GetWindowTitle(hWnd);
            results.Add((hWnd, $"{procName} | {cls} | {title}"));
            return true;
        }, IntPtr.Zero);

        return results;
    }

    public static BridgeResponse SelfTest(int id)
    {
        var (defView, listView) = FindDesktopIconHandles();
        var taskbars = FindTaskbars();
        var candidates = FindCandidateUserWindows(0);

        var tbStrings = new List<string>();
        foreach (var tb in taskbars)
            tbStrings.Add($"0x{tb.ToInt64():X}");

        var samples = new List<string>();
        for (int i = 0; i < Math.Min(8, candidates.Count); i++)
            samples.Add(candidates[i].desc);

        return new BridgeResponse
        {
            Id = id,
            Ok = true,
            IsHidden = IsHidden,
            ShellDefViewHwnd = $"0x{defView.ToInt64():X}",
            SysListViewHwnd = $"0x{listView.ToInt64():X}",
            TaskbarHwnds = tbStrings,
            CandidateWindowCount = candidates.Count,
            SampleWindows = samples,
            OsVersion = Environment.OSVersion.VersionString
        };
    }

    public static BridgeResponse Hide(BridgeCommand cmd)
    {
        lock (SyncLock)
        {
            // Keep existing saved lists if already hidden; only capture newly visible items if not hidden
            bool freshHide = !_isHidden;
            if (freshHide)
            {
                _hiddenSysListView = IntPtr.Zero;
                _hiddenTaskbars.Clear();
                _minimizedWindows.Clear();
                _previousForeground = NativeMethods.GetForegroundWindow();
            }

            if (cmd.HideIcons)
            {
                var (_, listView) = FindDesktopIconHandles();
                if (listView != IntPtr.Zero && NativeMethods.IsWindowVisible(listView))
                {
                    // NEVER hide Progman or WorkerW — Wallpaper Engine renders inside them!
                    NativeMethods.ShowWindow(listView, NativeMethods.SW_HIDE);
                    NativeMethods.InvalidateRect(listView, IntPtr.Zero, true);
                    _hiddenSysListView = listView;
                }
                else if (listView != IntPtr.Zero && _hiddenSysListView == IntPtr.Zero)
                {
                    _hiddenSysListView = listView;
                }
            }

            if (cmd.HideTaskbar)
            {
                var taskbars = FindTaskbars();
                foreach (var tb in taskbars)
                {
                    if (NativeMethods.IsWindowVisible(tb))
                    {
                        NativeMethods.ShowWindow(tb, NativeMethods.SW_HIDE);
                        if (!_hiddenTaskbars.Contains(tb))
                            _hiddenTaskbars.Add(tb);
                    }
                }
            }

            if (cmd.HideWindows)
            {
                var candidates = FindCandidateUserWindows(cmd.ExcludePid);
                foreach (var (hWnd, _) in candidates)
                {
                    if (NativeMethods.ShowWindowAsync(hWnd, NativeMethods.SW_SHOWMINNOACTIVE))
                    {
                        if (!_minimizedWindows.Contains(hWnd))
                            _minimizedWindows.Add(hWnd);
                    }
                }
            }

            if (cmd.ExcludePid > 0)
            {
                EnsureParentWatchdog(cmd.ExcludePid);
            }

            _isHidden = true;

            return new BridgeResponse
            {
                Id = cmd.Id,
                Ok = true,
                IsHidden = true,
                SysListViewHwnd = $"0x{_hiddenSysListView.ToInt64():X}",
                HiddenWindowCount = _minimizedWindows.Count
            };
        }
    }

    public static void EnsureParentWatchdog(int parentPid)
    {
        if (parentPid <= 0 || _parentWatchPid == parentPid) return;
        _parentWatchPid = parentPid;
        _parentWatchThread = new Thread(() =>
        {
            try
            {
                using var proc = Process.GetProcessById(parentPid);
                proc.WaitForExit();
            }
            catch
            {
                // Parent already exited
            }
            finally
            {
                if (IsHidden)
                {
                    try { ForceRestore(0); } catch { }
                }
            }
        })
        {
            IsBackground = true,
            Name = "ParentPidWatchdog"
        };
        _parentWatchThread.Start();
    }

    public static BridgeResponse Restore(int id)
    {
        lock (SyncLock)
        {
            // 1. Always locate & restore desktop icons (not just cached handle)
            var (_, activeListView) = FindDesktopIconHandles();
            var iconHandles = new HashSet<IntPtr>();
            if (_hiddenSysListView != IntPtr.Zero) iconHandles.Add(_hiddenSysListView);
            if (activeListView != IntPtr.Zero) iconHandles.Add(activeListView);
            foreach (var lv in iconHandles)
            {
                if (NativeMethods.IsWindow(lv))
                {
                    NativeMethods.ShowWindow(lv, NativeMethods.SW_SHOW);
                    NativeMethods.ShowWindowAsync(lv, NativeMethods.SW_SHOW);
                    NativeMethods.RedrawWindow(
                        lv,
                        IntPtr.Zero,
                        IntPtr.Zero,
                        NativeMethods.RDW_INVALIDATE | NativeMethods.RDW_ALLCHILDREN | NativeMethods.RDW_UPDATENOW
                    );
                }
            }
            _hiddenSysListView = IntPtr.Zero;

            // 2. Always locate & restore ALL taskbars (primary + secondary monitors)
            var tbHandles = new HashSet<IntPtr>(_hiddenTaskbars);
            foreach (var tb in FindTaskbars()) tbHandles.Add(tb);
            foreach (var tb in tbHandles)
            {
                if (NativeMethods.IsWindow(tb))
                {
                    NativeMethods.ShowWindow(tb, NativeMethods.SW_SHOW);
                    NativeMethods.ShowWindowAsync(tb, NativeMethods.SW_SHOW);
                }
            }
            _hiddenTaskbars.Clear();

            // 3. Restore minimized windows in reverse Z-order (bottom to top)
            int restoredCount = 0;
            for (int i = _minimizedWindows.Count - 1; i >= 0; i--)
            {
                IntPtr hWnd = _minimizedWindows[i];
                if (NativeMethods.IsWindow(hWnd) && NativeMethods.IsIconic(hWnd))
                {
                    NativeMethods.ShowWindowAsync(hWnd, NativeMethods.SW_RESTORE);
                    restoredCount++;
                }
            }
            _minimizedWindows.Clear();

            // 4. Restore previous foreground window if still valid
            if (_previousForeground != IntPtr.Zero && NativeMethods.IsWindow(_previousForeground))
            {
                NativeMethods.SetForegroundWindow(_previousForeground);
            }
            _previousForeground = IntPtr.Zero;

            _isHidden = false;

            return new BridgeResponse
            {
                Id = id,
                Ok = true,
                IsHidden = false,
                HiddenWindowCount = restoredCount
            };
        }
    }

    public static BridgeResponse ForceRestore(int id)
    {
        lock (SyncLock)
        {
            var (_, listView) = FindDesktopIconHandles();
            if (listView != IntPtr.Zero && NativeMethods.IsWindow(listView))
            {
                NativeMethods.ShowWindow(listView, NativeMethods.SW_SHOW);
                NativeMethods.RedrawWindow(
                    listView,
                    IntPtr.Zero,
                    IntPtr.Zero,
                    NativeMethods.RDW_INVALIDATE | NativeMethods.RDW_ALLCHILDREN | NativeMethods.RDW_UPDATENOW
                );
            }

            var taskbars = FindTaskbars();
            foreach (var tb in taskbars)
            {
                if (NativeMethods.IsWindow(tb))
                    NativeMethods.ShowWindow(tb, NativeMethods.SW_SHOW);
            }

            // Also restore any windows tracked by this session
            int restoredCount = 0;
            for (int i = _minimizedWindows.Count - 1; i >= 0; i--)
            {
                IntPtr hWnd = _minimizedWindows[i];
                if (NativeMethods.IsWindow(hWnd) && NativeMethods.IsIconic(hWnd))
                {
                    NativeMethods.ShowWindowAsync(hWnd, NativeMethods.SW_RESTORE);
                    restoredCount++;
                }
            }
            _minimizedWindows.Clear();
            _hiddenTaskbars.Clear();
            _hiddenSysListView = IntPtr.Zero;
            _previousForeground = IntPtr.Zero;
            _isHidden = false;

            return new BridgeResponse
            {
                Id = id,
                Ok = true,
                IsHidden = false,
                SysListViewHwnd = $"0x{listView.ToInt64():X}",
                HiddenWindowCount = restoredCount
            };
        }
    }
}

internal static class Program
{
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    private static void WriteResponse(BridgeResponse res)
    {
        string json = JsonSerializer.Serialize(res, JsonOpts);
        Console.Out.WriteLine(json);
        Console.Out.Flush();
    }

    public static int Main(string[] args)
    {
        Console.InputEncoding = Encoding.UTF8;
        Console.OutputEncoding = Encoding.UTF8;

        if (args.Length > 0)
        {
            string arg = args[0].Trim().ToLowerInvariant();
            if (arg == "--selftest")
            {
                var res = DesktopController.SelfTest(0);
                WriteResponse(res);
                return 0;
            }
            if (arg == "--force-restore")
            {
                var res = DesktopController.ForceRestore(0);
                WriteResponse(res);
                return 0;
            }
        }

        // Ensure OS shutdown / Ctrl+C / console close signals restore taskbar & icons
        NativeMethods.SetConsoleCtrlHandler(_ =>
        {
            if (DesktopController.IsHidden)
            {
                try { DesktopController.ForceRestore(0); } catch { }
            }
            return false;
        }, true);

        // Crash-proof watchdog: if this process exits while desktop is hidden, restore immediately
        AppDomain.CurrentDomain.ProcessExit += (_, _) =>
        {
            if (DesktopController.IsHidden)
            {
                try { DesktopController.ForceRestore(0); } catch { }
            }
        };

        try
        {
            string? line;
            while ((line = Console.In.ReadLine()) != null)
            {
                if (string.IsNullOrWhiteSpace(line)) continue;

                BridgeCommand? cmd;
                try
                {
                    cmd = JsonSerializer.Deserialize<BridgeCommand>(line);
                }
                catch (Exception ex)
                {
                    WriteResponse(new BridgeResponse { Id = 0, Ok = false, Error = $"Invalid JSON: {ex.Message}" });
                    continue;
                }

                if (cmd == null) continue;

                try
                {
                    switch (cmd.Cmd.ToLowerInvariant())
                    {
                        case "hide":
                            WriteResponse(DesktopController.Hide(cmd));
                            break;
                        case "restore":
                            WriteResponse(DesktopController.Restore(cmd.Id));
                            break;
                        case "force_restore":
                            WriteResponse(DesktopController.ForceRestore(cmd.Id));
                            break;
                        case "status":
                            WriteResponse(new BridgeResponse
                            {
                                Id = cmd.Id,
                                Ok = true,
                                IsHidden = DesktopController.IsHidden
                            });
                            break;
                        case "selftest":
                            WriteResponse(DesktopController.SelfTest(cmd.Id));
                            break;
                        case "exit":
                            if (DesktopController.IsHidden)
                                DesktopController.Restore(cmd.Id);
                            WriteResponse(new BridgeResponse { Id = cmd.Id, Ok = true, IsHidden = false });
                            return 0;
                        default:
                            WriteResponse(new BridgeResponse { Id = cmd.Id, Ok = false, Error = $"Unknown cmd: {cmd.Cmd}" });
                            break;
                    }
                }
                catch (Exception ex)
                {
                    WriteResponse(new BridgeResponse { Id = cmd.Id, Ok = false, Error = ex.Message, IsHidden = DesktopController.IsHidden });
                }
            }
        }
        finally
        {
            // EOF on stdin (parent Electron crashed or was killed) -> guaranteed restore!
            if (DesktopController.IsHidden)
            {
                try { DesktopController.ForceRestore(0); } catch { }
            }
        }

        return 0;
    }
}
