using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

[StructLayout(LayoutKind.Sequential)]
internal readonly record struct ScreenPoint(int X, int Y);

internal readonly record struct LayeredAttributes(uint ColorKey, byte Alpha, uint Flags);

internal struct OpacityLayer
{
    public bool Added;
    public LayeredAttributes? Original;
}

[StructLayout(LayoutKind.Sequential)]
internal readonly record struct WindowBounds(int Left, int Top, int Right, int Bottom)
{
    public int Width => Right - Left;
    public int Height => Bottom - Top;

    public WindowBounds At(int left, int top) => new(left, top, left + Width, top + Height);

    public WindowBounds ClampTo(WindowBounds area) => At(
        Math.Clamp(Left, area.Left, Math.Max(area.Left, area.Right - Width)),
        Math.Clamp(Top, area.Top, Math.Max(area.Top, area.Bottom - Height)));

    public bool Contains(ScreenPoint point, int padding = 0) =>
        point.X >= Left - padding && point.X < Right + padding &&
        point.Y >= Top - padding && point.Y < Bottom + padding;

    public bool Intersects(WindowBounds other) =>
        Left < other.Right && Right > other.Left && Top < other.Bottom && Bottom > other.Top;
}

internal static class WindowsDesktop
{
    private const int WindowStyle = -16;
    private const int ExtendedStyle = -20;
    private const int VisibleResizableFrame = 0x10040000;
    private const int MinimizeOrMaximizeBox = 0x00030000;
    private const int Layered = 0x00080000;
    private const uint UseAlpha = 2;
    private const int Topmost = 0x00000008;
    private const int NoSizeZOrderOrActivate = 0x0015;
    private const uint KeepPosition = 0x0002;
    private const uint ShowWindowFlag = 0x0040;
    private const uint HideWindowFlag = 0x0080;
    private const string PlayerTitle = "UnscriptedPIP [";
    private const int Alt = 0x12;
    private const int LeftMouseButton = 0x01;

    public static int FindChromeAncestor()
    {
        nint snapshot = CreateToolhelp32Snapshot(2, 0);
        if (snapshot == -1) return 0;
        try
        {
            Dictionary<int, int> parents = new();
            ProcessEntry entry = new() { Size = (uint)Marshal.SizeOf<ProcessEntry>() };
            if (Process32First(snapshot, ref entry))
            {
                do parents[(int)entry.ProcessId] = (int)entry.ParentProcessId;
                while (Process32Next(snapshot, ref entry));
            }

            int processId = Environment.ProcessId;
            for (int depth = 0; depth < 8 && parents.TryGetValue(processId, out int parent); depth++)
            {
                processId = parent;
                if (IsChromeProcess(processId)) return processId;
            }
            return 0;
        }
        finally
        {
            CloseHandle(snapshot);
        }
    }

    public static bool IsChromeProcess(int processId)
    {
        if (processId <= 0) return false;
        try
        {
            using Process process = Process.GetProcessById(processId);
            return process.ProcessName.Equals("chrome", StringComparison.OrdinalIgnoreCase);
        }
        catch (Exception error) when (error is ArgumentException or InvalidOperationException or Win32Exception)
        {
            return false;
        }
    }

    public static nint FindPictureInPicture(int browserProcessId)
    {
        nint candidate = 0;
        StringBuilder text = new(128);
        EnumWindows((window, _) =>
        {
            if (!IsPictureInPicture(window, browserProcessId)) return true;
            if (ReadTitle(window).StartsWith(PlayerTitle, StringComparison.Ordinal)) return true;
            text.Clear();
            GetClassName(window, text, text.Capacity);
            if (text.ToString() != "Chrome_WidgetWin_1") return true;

            if (candidate == 0)
            {
                candidate = window;
                return true;
            }
            // If Chrome exposes two candidates, leave both windows alone.
            candidate = 0;
            return false;
        }, 0);
        return candidate;
    }

    public static nint FindPlayer(int browserProcessId, string playerId)
    {
        string title = $"{PlayerTitle}{playerId}]";
        nint match = 0;
        EnumWindows((window, _) =>
        {
            if (!IsChromeWindow(window, browserProcessId) || !ReadTitle(window).StartsWith(title, StringComparison.Ordinal))
                return true;
            match = window;
            return false;
        }, 0);
        return match;
    }

    public static List<WindowBounds> ReadOtherPlayers(int browserProcessId, nint ownWindow, WindowBounds workArea)
    {
        List<WindowBounds> players = [];
        EnumWindows((window, unused) =>
        {
            if (window == ownWindow || !IsChromeWindow(window, browserProcessId) ||
                (GetWindowLong(window, ExtendedStyle) & Topmost) == 0 ||
                !ReadBounds(window, out WindowBounds bounds) || !bounds.Intersects(workArea)) return true;

            string title = ReadTitle(window);
            int idStart = PlayerTitle.Length;
            int idEnd = idStart + 32;
            if (title.Length > idEnd && title[idEnd] == ']' &&
                title.StartsWith(PlayerTitle, StringComparison.Ordinal) &&
                Guid.TryParseExact(title.AsSpan(idStart, 32), "N", out _))
                players.Add(bounds);
            return true;
        }, 0);
        return players;
    }

    private static string ReadTitle(nint window)
    {
        StringBuilder title = new(256);
        GetWindowText(window, title, title.Capacity);
        return title.ToString();
    }

    public static bool BelongsToBrowser(nint window, int browserProcessId, bool allowHidden = false)
    {
        if (!allowHidden && !IsWindowVisible(window)) return false;
        GetWindowThreadProcessId(window, out uint owner);
        return owner == browserProcessId;
    }

    private static bool IsChromeWindow(nint window, int browserProcessId)
    {
        if (!BelongsToBrowser(window, browserProcessId)) return false;
        StringBuilder name = new(64);
        GetClassName(window, name, name.Capacity);
        return name.ToString() == "Chrome_WidgetWin_1";
    }

    public static bool IsPictureInPicture(nint window, int browserProcessId)
    {
        if (!BelongsToBrowser(window, browserProcessId)) return false;
        int style = GetWindowLong(window, WindowStyle);
        int extendedStyle = GetWindowLong(window, ExtendedStyle);
        return (style & VisibleResizableFrame) == VisibleResizableFrame &&
               (style & MinimizeOrMaximizeBox) == 0 &&
               (extendedStyle & Topmost) != 0;
    }

    public static bool ReadBounds(nint window, out WindowBounds bounds) => GetWindowRect(window, out bounds) && !IsIconic(window);

    public static bool ReadCursor(out ScreenPoint point) => GetCursorPos(out point);

    public static nint WindowAt(ScreenPoint point) => GetAncestor(WindowFromPoint(point), 2);

    public static uint WindowDpi(nint window) => GetDpiForWindow(window);

    public static bool AltHeld => (GetAsyncKeyState(Alt) & 0x8000) != 0;

    public static bool LeftButtonHeld => (GetAsyncKeyState(LeftMouseButton) & 0x8000) != 0;

    public static WindowBounds WorkArea(WindowBounds bounds)
    {
        nint monitor = MonitorFromRect(ref bounds, 2);
        MonitorInfo info = new() { Size = (uint)Marshal.SizeOf<MonitorInfo>() };
        return GetMonitorInfo(monitor, ref info) ? info.WorkArea : bounds;
    }

    public static bool Move(nint window, WindowBounds bounds) =>
        SetWindowPos(window, 0, bounds.Left, bounds.Top, 0, 0, NoSizeZOrderOrActivate);

    public static bool IsVisible(nint window) => IsWindowVisible(window);

    public static bool SetVisible(nint window, bool visible) =>
        SetWindowPos(window, 0, 0, 0, 0, 0, NoSizeZOrderOrActivate | KeepPosition | (visible ? ShowWindowFlag : HideWindowFlag));

    public static bool SetTopmost(nint window, bool topmost) =>
        SetWindowPos(window, topmost ? -1 : -2, 0, 0, 0, 0, 0x0013);

    public static bool SetOpacity(nint window, int percent, bool keepLayer, ref OpacityLayer layer)
    {
        if (!ReadExtendedStyle(window, out int style)) return false;
        bool isLayered = (style & Layered) != 0;
        if (!isLayered)
        {
            // Chrome can rebuild the style while the same window is still open.
            layer = default;
            if (percent == 100) return true;
            if (!SetExtendedStyle(window, style | Layered)) return false;
            layer.Added = true;
        }
        else if (percent == 100 && !keepLayer && layer.Added)
        {
            if (!SetExtendedStyle(window, style & ~Layered)) return false;
            layer = default;
            return true;
        }

        bool hasAttributes = GetLayeredWindowAttributes(window, out uint colorKey, out byte currentAlpha, out uint flags);
        if (!layer.Added)
        {
            // A per-pixel layered window has no constant attributes to preserve.
            if (!hasAttributes) return percent == 100;
            layer.Original ??= new LayeredAttributes(colorKey, currentAlpha, flags);
        }

        byte alpha = (byte)Math.Round(percent * 255.0 / 100.0);
        if (hasAttributes && (flags & UseAlpha) != 0 && currentAlpha == alpha) return true;
        if (SetLayeredWindowAttributes(window, hasAttributes ? colorKey : 0, alpha,
                hasAttributes ? flags | UseAlpha : UseAlpha)) return true;
        if (!isLayered) RestoreOpacity(window, ref layer);
        return false;
    }

    public static void RestoreOpacity(nint window, ref OpacityLayer layer)
    {
        if (ReadExtendedStyle(window, out int style) && (style & Layered) != 0)
        {
            if (layer.Added) SetExtendedStyle(window, style & ~Layered);
            else if (layer.Original is LayeredAttributes original)
                SetLayeredWindowAttributes(window, original.ColorKey, original.Alpha, original.Flags);
        }
        layer = default;
    }

    private static bool ReadExtendedStyle(nint window, out int style)
    {
        style = GetWindowLong(window, ExtendedStyle);
        return style != 0 || Marshal.GetLastPInvokeError() == 0;
    }

    private static bool SetExtendedStyle(nint window, int style) =>
        SetWindowLong(window, ExtendedStyle, style) != 0 || Marshal.GetLastPInvokeError() == 0;

    [StructLayout(LayoutKind.Sequential)]
    private struct MonitorInfo
    {
        public uint Size;
        public WindowBounds MonitorArea;
        public WindowBounds WorkArea;
        public uint Flags;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct ProcessEntry
    {
        public uint Size, Usage, ProcessId;
        public nuint DefaultHeap;
        public uint ModuleId, Threads, ParentProcessId;
        public int Priority;
        public uint Flags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Name;
    }

    private delegate bool EnumerateWindow(nint window, nint unused);

    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumerateWindow callback, nint unused);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(nint window);
    [DllImport("user32.dll")] private static extern bool IsIconic(nint window);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(nint window, out uint processId);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(nint window, StringBuilder text, int count);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(nint window, StringBuilder text, int count);
    [DllImport("user32.dll", SetLastError = true)] private static extern int GetWindowLong(nint window, int index);
    [DllImport("user32.dll", SetLastError = true)] private static extern int SetWindowLong(nint window, int index, int value);
    [DllImport("user32.dll")] private static extern bool GetWindowRect(nint window, out WindowBounds bounds);
    [DllImport("user32.dll")] private static extern bool GetCursorPos(out ScreenPoint point);
    [DllImport("user32.dll")] private static extern nint WindowFromPoint(ScreenPoint point);
    [DllImport("user32.dll")] private static extern nint GetAncestor(nint window, uint flags);
    [DllImport("user32.dll")] private static extern uint GetDpiForWindow(nint window);
    [DllImport("user32.dll")] private static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] private static extern nint MonitorFromRect(ref WindowBounds bounds, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern bool GetMonitorInfo(nint monitor, ref MonitorInfo info);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(nint window, nint insertAfter, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll")] private static extern bool SetLayeredWindowAttributes(nint window, uint key, byte alpha, uint flags);
    [DllImport("user32.dll")] private static extern bool GetLayeredWindowAttributes(nint window, out uint key, out byte alpha, out uint flags);
    [DllImport("kernel32.dll")] private static extern nint CreateToolhelp32Snapshot(uint flags, uint processId);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern bool Process32First(nint snapshot, ref ProcessEntry entry);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern bool Process32Next(nint snapshot, ref ProcessEntry entry);
    [DllImport("kernel32.dll")] private static extern bool CloseHandle(nint handle);
}
