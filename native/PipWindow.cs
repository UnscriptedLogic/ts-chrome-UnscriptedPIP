internal sealed class PipWindow(nint handle, int browserProcessId, WindowBounds bounds, bool multi) : IDisposable
{
    private const int CursorPadding = 10;
    private const int ReturnDelayMs = 160;
    private WindowBounds home = bounds;
    private WindowSlide? slide;
    private bool displaced;
    private bool interactionLocked;
    private long returnAfter;
    private OpacityLayer opacityLayer;

    public bool IsOpen => multi ? WindowsDesktop.BelongsToBrowser(handle, browserProcessId) :
        WindowsDesktop.IsPictureInPicture(handle, browserProcessId);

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
            returnAfter = 0;
            WindowBounds target = slide?.Destination ?? current;
            if (!displaced || slide?.Returning == true || target.Contains(cursor, CursorPadding))
            {
                WindowBounds? peer = multi ? WindowsDesktop.FindPeer(browserProcessId, settings.PeerId) : null;
                WindowBounds? destination = FindDodgePosition(home, WindowsDesktop.WorkArea(home), cursor, peer);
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

    internal static WindowBounds? FindDodgePosition(WindowBounds home, WindowBounds workArea, ScreenPoint? cursor, WindowBounds? peer = null)
    {
        const int gap = 18;
        int rightmost = Math.Max(workArea.Left, workArea.Right - home.Width);
        int bottommost = Math.Max(workArea.Top, workArea.Bottom - home.Height);
        Span<ScreenPoint> options =
        [
            new(home.Left - home.Width - gap, home.Top),
            new(home.Right + gap, home.Top),
            new(home.Left, home.Top - home.Height - gap),
            new(home.Left, home.Bottom + gap),
            new(workArea.Left, workArea.Top),
            new(rightmost, workArea.Top),
            new(workArea.Left, bottommost),
            new(rightmost, bottommost),
        ];

        WindowBounds? best = null;
        int bestOverlap = int.MaxValue;
        long bestDistance = long.MaxValue;
        foreach (ScreenPoint option in options)
        {
            int x = Math.Clamp(option.X, workArea.Left, rightmost);
            int y = Math.Clamp(option.Y, workArea.Top, bottommost);
            WindowBounds candidate = home.At(x, y);
            if (candidate == home || (cursor is ScreenPoint point && candidate.Contains(point, CursorPadding))) continue;

            int overlap = (candidate.Intersects(home) ? 1 : 0) +
                (peer is WindowBounds other && candidate.Intersects(other) ? 2 : 0);
            long dx = x - home.Left;
            long dy = y - home.Top;
            long distance = dx * dx + dy * dy;
            if (overlap > bestOverlap || (overlap == bestOverlap && distance >= bestDistance)) continue;
            best = candidate;
            bestOverlap = overlap;
            bestDistance = distance;
        }
        return best;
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
