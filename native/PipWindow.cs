internal sealed class PipWindow(nint handle, int browserProcessId, WindowBounds bounds, bool multi) : IDisposable, IWin32Window
{
    private const int CursorPadding = PlayerPlacement.CursorPadding;
    private const int ReturnDelayMs = 160;
    private WindowBounds home = bounds;
    private WindowSlide? slide;
    private bool displaced;
    private bool interactionLocked;
    private long returnAfter;
    private OpacityLayer opacityLayer;

    nint IWin32Window.Handle => handle;

    public bool IsOpen => IsCollapsed || multi
        ? WindowsDesktop.BelongsToBrowser(handle, browserProcessId, allowHidden: IsCollapsed)
        : WindowsDesktop.IsPictureInPicture(handle, browserProcessId);

    public bool IsCollapsed { get; private set; }

    public bool IsVisible => WindowsDesktop.IsVisible(handle);

    public bool Collapse()
    {
        if (!RestoreHome() || !WindowsDesktop.SetVisible(handle, false)) return false;
        IsCollapsed = true;
        return true;
    }

    public bool Expand(ScreenPoint? position = null)
    {
        if (!IsVisible && position is ScreenPoint point && ReadBounds(out WindowBounds bounds))
        {
            WindowBounds target = bounds.At(point.X, point.Y);
            WindowsDesktop.Move(handle, target.ClampTo(WindowsDesktop.WorkArea(target)));
        }
        if (!IsVisible && !WindowsDesktop.SetVisible(handle, true)) return false;
        IsCollapsed = false;
        return true;
    }

    public bool IsSliding => slide.HasValue;

    public uint Dpi => WindowsDesktop.WindowDpi(handle);

    public bool SetOpacity(int percent, bool keepLayer = false) =>
        WindowsDesktop.SetOpacity(handle, percent, keepLayer, ref opacityLayer);

    public bool ReadBounds(out WindowBounds bounds) => WindowsDesktop.ReadBounds(handle, out bounds);

    public bool IsHovered(ScreenPoint cursor, nint overlay)
    {
        nint hovered = WindowsDesktop.WindowAt(cursor);
        return hovered == handle || (overlay != 0 && hovered == overlay);
    }

    public bool UpdateDodge(HostSettings settings, WindowBounds current, ScreenPoint cursor, long milliseconds, bool alt, bool leftButton)
    {
        if (!settings.Dodge) return RestoreHome();

        interactionLocked = alt || (interactionLocked && leftButton);
        if (!displaced) home = current;
        if (interactionLocked) return RestoreHome();
        if (leftButton)
        {
            slide = null;
            return true;
        }

        if (home.Contains(cursor, displaced ? CursorPadding : 0))
        {
            if (multi && !displaced && !IsHovered(cursor, 0)) return true;
            returnAfter = 0;
            WindowBounds target = slide?.Destination ?? current;
            if (!displaced || slide?.Returning == true || target.Contains(cursor, CursorPadding))
            {
                WindowBounds workArea = WindowsDesktop.WorkArea(home);
                IReadOnlyList<WindowBounds> peers = multi ? WindowsDesktop.ReadOtherPlayers(browserProcessId, handle, workArea) : [];
                WindowBounds? destination = PlayerPlacement.FindDodgePosition(home, workArea, cursor, peers);
                if (destination is WindowBounds next && next != current)
                {
                    if (next != slide?.Destination) BeginSlide(current, next, settings, milliseconds, returning: false);
                    displaced = true;
                }
                else if (slide?.Returning == true)
                {
                    // Stay clear until the cursor leaves, even when there is no new destination.
                    slide = null;
                }
            }
        }
        else if (displaced && slide?.Returning != true)
        {
            if (returnAfter == 0) returnAfter = milliseconds + ReturnDelayMs;
            if (milliseconds >= returnAfter)
                BeginSlide(current, HomeOnScreen(), settings, milliseconds, returning: true);
        }

        return AdvanceSlide(current, milliseconds);
    }

    private void BeginSlide(WindowBounds start, WindowBounds destination, HostSettings settings, long now, bool returning)
    {
        slide = new WindowSlide(start, destination, WindowsDesktop.WorkArea(home), now, settings.Duration, settings.Easing, returning);
    }

    private bool AdvanceSlide(WindowBounds current, long milliseconds)
    {
        if (slide is not WindowSlide movement) return true;
        WindowBounds next = movement.Sample(milliseconds, out bool finished);
        if ((next.Left != current.Left || next.Top != current.Top) && !WindowsDesktop.Move(handle, next)) return false;
        if (finished)
        {
            slide = null;
            if (movement.Returning) displaced = false;
        }
        return true;
    }

    private bool RestoreHome()
    {
        if (!displaced) return true;
        slide = null;
        if (!WindowsDesktop.Move(handle, HomeOnScreen())) return false;
        displaced = false;
        returnAfter = 0;
        return true;
    }

    private WindowBounds HomeOnScreen()
    {
        WindowBounds workArea = WindowsDesktop.WorkArea(home);
        return home.ClampTo(workArea);
    }

    public void Dispose()
    {
        if (!IsOpen) return;
        if (IsCollapsed) Expand();
        RestoreHome();
        WindowsDesktop.RestoreOpacity(handle, ref opacityLayer);
        if (multi) WindowsDesktop.SetTopmost(handle, false);
    }

    private readonly record struct WindowSlide(WindowBounds Start, WindowBounds Destination, WindowBounds WorkArea,
        long StartedAt, int Duration, SlideEasing Easing, bool Returning)
    {
        public WindowBounds Sample(long milliseconds, out bool finished)
        {
            double progress = Math.Clamp((milliseconds - StartedAt) / (double)Duration, 0, 1);
            finished = progress >= 1;
            double eased = SlideCurves.Evaluate(Easing, progress);
            int left = Start.Left + (int)Math.Round((Destination.Left - Start.Left) * eased);
            int top = Start.Top + (int)Math.Round((Destination.Top - Start.Top) * eased);
            return Start.At(left, top).ClampTo(WorkArea);
        }
    }
}
