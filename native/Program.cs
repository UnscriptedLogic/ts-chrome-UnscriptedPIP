using System.Diagnostics;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        try
        {
            Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.ThrowException);
            Application.EnableVisualStyles();
            Run(new NativePipe());
        }
        catch (IOException)
        {
            // Chrome may close stdout while a notification is being sent.
        }
    }

    private static void Run(NativePipe pipe)
    {
        const int AttachTimeoutMs = 2400;
        if (!pipe.TryRead(Timeout.Infinite, out HostSettings settings)) return;
        string? playerId = settings.PlayerId;
        int browserProcess = WindowsDesktop.FindChromeAncestor();
        Stopwatch clock = Stopwatch.StartNew();
        PipWindow? window = null;
        bool opacityFailed = false;
        bool dodgeFailed = false;
        bool attachFailed = false;
        (int Percent, bool KeepLayer)? lastOpacityRequest = null;
        long nextOpacityCheck = 0;
        OpacityOverlay? overlay = null;
        int? sliderOpacity = null;
        using ApplicationContext context = new();
        using System.Windows.Forms.Timer timer = new() { Interval = 16 };

        void Tick(object? sender, EventArgs args)
        {
            while (pipe.TryRead(0, out HostSettings change)) settings = change;
            if (pipe.IsClosed || window is { IsOpen: false })
            {
                timer.Stop();
                context.ExitThread();
                return;
            }

            long now = clock.ElapsedMilliseconds;
            if (window is null)
            {
                if (attachFailed) return;
                if (TryAttach(browserProcess, playerId, settings.PeerId, out window))
                {
                    pipe.Send(new { type = "ready" });
                }
                else
                {
                    attachFailed = browserProcess == 0 || now >= AttachTimeoutMs;
                    if (attachFailed)
                        pipe.Send(new { type = "error", detail = "Could not attach desktop controls. Reopen PiP to retry." });
                    timer.Interval = attachFailed ? 350 : 120;
                    return;
                }
            }

            bool adjusting = overlay?.IsAdjusting == true;
            if (!adjusting && sliderOpacity is int value)
            {
                sliderOpacity = null;
                settings = settings with { Opacity = value };
                pipe.Send(new { type = "opacityChanged", opacity = value });
            }

            bool alt = WindowsDesktop.AltHeld;
            bool hovered = false;
            bool showOverlay = false;
            WindowBounds bounds = default;
            if (window!.ReadBounds(out bounds) && WindowsDesktop.ReadCursor(out ScreenPoint cursor))
            {
                bool failed = !window.UpdateDodge(settings, bounds, cursor, now, alt, WindowsDesktop.LeftButtonHeld);
                if (failed && !dodgeFailed)
                    pipe.Send(new { type = "error", detail = "Windows could not move the PiP window." });
                else if (!failed && dodgeFailed && !opacityFailed)
                    pipe.Send(new { type = "ready" });
                dodgeFailed = failed;

                nint overlayHandle = overlay is { Visible: true } ? overlay.Handle : 0;
                hovered = bounds.Contains(cursor) && window.IsHovered(cursor, overlayHandle);
                showOverlay = playerId is null && !window.IsSliding && (adjusting || hovered && (!settings.Dodge || alt));
            }

            int baseOpacity = sliderOpacity ?? settings.Opacity;
            bool useHoverOpacity = settings.HoverOpaque && (hovered || adjusting) && baseOpacity < 100;
            (int Percent, bool KeepLayer) requestedOpacity = useHoverOpacity ? (100, true) : (baseOpacity, false);
            if (lastOpacityRequest != requestedOpacity || now >= nextOpacityCheck)
            {
                lastOpacityRequest = requestedOpacity;
                bool success = window.SetOpacity(requestedOpacity.Percent, requestedOpacity.KeepLayer);
                nextOpacityCheck = now + (success ? 500 : 250);
                if (!success && !opacityFailed)
                    pipe.Send(new { type = "error", detail = "Windows could not change the PiP window opacity." });
                else if (success && opacityFailed && !dodgeFailed)
                    pipe.Send(new { type = "ready" });
                opacityFailed = !success;
            }

            if (showOverlay)
            {
                overlay ??= new OpacityOverlay(value => sliderOpacity = value);
                overlay.ShowOver(bounds, window.Dpi, baseOpacity);
            }
            else if (overlay is { Visible: true })
            {
                overlay.Hide();
            }

            int interval = window.IsSliding ? 12 : settings.Dodge || hovered || adjusting ? 24 : 45;
            if (timer.Interval != interval) timer.Interval = interval;
        }

        try
        {
            timer.Tick += Tick;
            timer.Start();
            Application.Run(context);
        }
        finally
        {
            overlay?.Dispose();
            window?.Dispose();
        }
    }

    private static bool TryAttach(int browserProcess, string? playerId, string? peerId, out PipWindow? window)
    {
        window = null;
        if (browserProcess == 0) return false;
        bool multi = playerId is not null;
        nint handle = playerId is null ? WindowsDesktop.FindPictureInPicture(browserProcess) :
            WindowsDesktop.FindPlayer(browserProcess, playerId);
        if (handle == 0 || !WindowsDesktop.ReadBounds(handle, out WindowBounds bounds)) return false;
        if (multi)
        {
            if (!WindowsDesktop.SetTopmost(handle, true)) return false;
            if (WindowsDesktop.FindPeer(browserProcess, peerId) is WindowBounds peer && bounds.Intersects(peer) &&
                PipWindow.FindDodgePosition(bounds, WindowsDesktop.WorkArea(bounds), null, peer) is WindowBounds next &&
                !next.Intersects(peer) && WindowsDesktop.Move(handle, next)) bounds = next;
        }
        window = new PipWindow(handle, browserProcess, bounds, multi);
        return true;
    }
}
