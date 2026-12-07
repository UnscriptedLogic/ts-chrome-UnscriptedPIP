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
        CompactPlayer? compact = null;
        VisualizerOverlay? visualizerOverlay = null;
        VisualizerFrame? visualizer = null;
        long visualizerExpires = 0;
        string sourceTitle = "YouTube";
        int? sliderOpacity = null;
        using ApplicationContext context = new();
        using System.Windows.Forms.Timer timer = new() { Interval = 16 };

        void Expand()
        {
            if (window?.IsCollapsed != true) return;
            ScreenPoint? position = compact is { WasMoved: true } ? new ScreenPoint(compact.Left, compact.Top) : null;
            if (window.Expand(position))
            {
                compact?.Hide();
                pipe.Send(new { type = "compactVisibility", visible = false });
            }
            else pipe.Send(new { type = "error", detail = "Windows could not restore the PiP window." });
        }

        void Collapse()
        {
            if (window is null || window.IsCollapsed || !window.ReadBounds(out WindowBounds bounds)) return;
            uint dpi = window.Dpi;
            if (!window.Collapse())
            {
                pipe.Send(new { type = "error", detail = "Windows could not collapse the PiP window." });
                return;
            }
            if (window.ReadBounds(out WindowBounds restored)) bounds = restored;
            overlay?.Hide();
            visualizerOverlay?.Hide();
            compact ??= new CompactPlayer(Expand, action =>
                pipe.Send(new { type = "compactAction", action = action.ToString().ToLowerInvariant() }));
            compact.SetTitle(sourceTitle);
            pipe.TakeCompactPlayback();
            compact.SetPlayback(null);
            if (compact.ShowAt(bounds, dpi))
            {
                pipe.Send(new { type = "compactVisibility", visible = true });
                return;
            }
            Expand();
            pipe.Send(new { type = "error", detail = "Windows could not keep the compact player on top." });
        }

        void Tick(object? sender, EventArgs args)
        {
            while (pipe.TryRead(0, out HostSettings change)) settings = change;
            if (pipe.TakeSourceTitle() is string title)
            {
                sourceTitle = title;
                compact?.SetTitle(title);
            }
            if (pipe.IsClosed || window is { IsOpen: false })
            {
                timer.Stop();
                context.ExitThread();
                return;
            }

            long now = clock.ElapsedMilliseconds;
            if (pipe.TakeVisualizerFrame() is VisualizerFrame received && received.Style == settings.Visualizer)
            {
                visualizer = received.Samples.Length > 0 ? received : null;
                visualizerExpires = now + 400;
            }
            if (visualizer is not null && (now >= visualizerExpires || visualizer.Style != settings.Visualizer))
                visualizer = null;
            if (window is null)
            {
                if (attachFailed) return;
                if (TryAttach(browserProcess, playerId, out window))
                {
                    pipe.Send(new { type = "ready", supportsCollapse = true, supportsVisualizer = true });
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

            bool collapseRequested = pipe.TakeCollapseRequest();
            if (window!.IsCollapsed && window.IsVisible) Expand();
            if (collapseRequested) Collapse();
            if (window.IsCollapsed)
            {
                if (pipe.TakeCompactPlayback() is CompactPlaybackState playback) compact?.SetPlayback(playback);
                compact?.SetVisualizer(visualizer, settings.Palette);
                timer.Interval = visualizer is null ? 100 : 33;
                return;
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
                    pipe.Send(new { type = "ready", supportsCollapse = true, supportsVisualizer = true });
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
                    pipe.Send(new { type = "ready", supportsCollapse = true, supportsVisualizer = true });
                opacityFailed = !success;
            }

            if (showOverlay)
            {
                overlay ??= new OpacityOverlay(value => sliderOpacity = value, Collapse);
                overlay.ShowOver(bounds, window.Dpi, baseOpacity);
            }
            else if (overlay is { Visible: true })
            {
                overlay.Hide();
            }

            if (visualizer is not null && window.ReadBounds(out WindowBounds playerBounds))
            {
                visualizerOverlay ??= new VisualizerOverlay();
                visualizerOverlay.ShowOver(window, playerBounds, visualizer, settings.Palette, requestedOpacity.Percent);
            }
            else if (visualizerOverlay is { Visible: true }) visualizerOverlay.Hide();

            int interval = window.IsSliding ? 12 : settings.Dodge || hovered || adjusting ? 24 : visualizer is not null ? 33 : 45;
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
            visualizerOverlay?.Dispose();
            compact?.Dispose();
            window?.Dispose();
        }
    }

    private static bool TryAttach(int browserProcess, string? playerId, out PipWindow? window)
    {
        window = null;
        if (browserProcess == 0) return false;
        bool multi = playerId is not null;
        nint handle = playerId is null ? WindowsDesktop.FindPictureInPicture(browserProcess) :
            WindowsDesktop.FindPlayer(browserProcess, playerId);
        if (handle == 0 || !WindowsDesktop.ReadBounds(handle, out WindowBounds bounds)) return false;
        if (multi)
        {
            WindowBounds workArea = WindowsDesktop.WorkArea(bounds);
            List<WindowBounds> peers = WindowsDesktop.ReadOtherPlayers(browserProcess, handle, workArea);
            WindowBounds next = PlayerPlacement.FindOpeningPosition(bounds, workArea, peers);
            if (next != bounds && WindowsDesktop.Move(handle, next)) bounds = next;
            if (!WindowsDesktop.SetTopmost(handle, true)) return false;
        }
        window = new PipWindow(handle, browserProcess, bounds, multi);
        return true;
    }
}
