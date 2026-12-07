using System.Drawing.Drawing2D;

internal sealed class CompactPlayer : Form
{
    private static readonly Color Accent = Color.FromArgb(255, 135, 54);
    private readonly Button note;
    private readonly CompactPlaybackBar playbackBar;
    private readonly Font noteFont = new("Segoe UI Symbol", 24);
    private readonly CompactTitleFont titleFont = new();
    private readonly System.Windows.Forms.Timer marquee = new() { Interval = 33 };
    private string sourceTitle = "YouTube";
    private Size titleSize;
    private Size compactSize;
    private int titleOffset;
    private VisualizerFrame? visualizer;
    private VisualizerPalette visualizerPalette;
    private Point dragStart;
    private Rectangle gestureBounds;
    private bool dragging, resizing;
    private bool notePressed, noteDragged;

    public bool WasMoved { get; private set; }

    public CompactPlayer(Action expand, Action<CompactAction> dispatch)
    {
        Text = "UnscriptedPIP compact player";
        AccessibleName = "Compact PiP: YouTube";
        FormBorderStyle = FormBorderStyle.None;
        ControlBox = false;
        StartPosition = FormStartPosition.Manual;
        BackColor = Color.FromArgb(24, 18, 14);
        ForeColor = Color.FromArgb(255, 231, 215);
        DoubleBuffered = true;
        ResizeRedraw = true;

        note = new Button
        {
            AccessibleName = "Expand PiP",
            FlatStyle = FlatStyle.Flat,
            ForeColor = Accent,
            Font = noteFont,
            Text = "\u266B",
        };
        note.FlatAppearance.BorderSize = 0;
        note.Click += (_, _) =>
        {
            if (!notePressed && !noteDragged) expand();
        };
        note.MouseDown += (_, e) =>
        {
            if (e.Button != MouseButtons.Left) return;
            notePressed = true;
            noteDragged = false;
            BeginGesture(resize: false);
        };
        note.MouseMove += (_, _) =>
        {
            if (!notePressed || !note.Capture) return;
            if (!noteDragged && Math.Abs(MousePosition.X - dragStart.X) < ScalePixels(6) &&
                Math.Abs(MousePosition.Y - dragStart.Y) < ScalePixels(6)) return;
            noteDragged = true;
            MoveGesture();
        };
        note.MouseUp += (_, e) =>
        {
            if (e.Button != MouseButtons.Left) return;
            bool clicked = notePressed && !noteDragged && note.ClientRectangle.Contains(e.Location);
            dragging = notePressed = false;
            if (clicked) expand();
        };
        Controls.Add(note);
        playbackBar = new CompactPlaybackBar(dispatch);
        Controls.Add(playbackBar);
        marquee.Tick += (_, _) =>
        {
            titleOffset = (titleOffset + 1) % (titleSize.Width + ScalePixels(28));
            Invalidate(TitleBounds);
        };
        MeasureTitle();
    }

    protected override bool ShowWithoutActivation => true;

    protected override CreateParams CreateParams
    {
        get
        {
            CreateParams parameters = base.CreateParams;
            parameters.ExStyle &= ~0x00040000; // WS_EX_APPWINDOW
            parameters.ExStyle |= 0x00000088; // WS_EX_TOOLWINDOW | WS_EX_TOPMOST
            return parameters;
        }
    }

    public bool ShowAt(WindowBounds player, uint dpi)
    {
        double scale = Math.Max(dpi, 96) / 96.0;
        MinimumSize = new Size((int)Math.Round(178 * scale), (int)Math.Round(110 * scale));
        Size size = compactSize.IsEmpty ? new Size((int)Math.Round(252 * scale), (int)Math.Round(124 * scale)) : compactSize;
        WindowBounds bounds = new(player.Left, player.Top, player.Left + size.Width, player.Top + size.Height);
        bounds = bounds.ClampTo(WindowsDesktop.WorkArea(player));
        WasMoved = false;
        notePressed = noteDragged = false;
        titleOffset = 0;
        Bounds = new Rectangle(bounds.Left, bounds.Top, bounds.Width, bounds.Height);
        Show();
        return WindowsDesktop.SetTopmost(Handle, true);
    }

    public void SetTitle(string title)
    {
        if (title == sourceTitle) return;
        sourceTitle = title;
        AccessibleName = $"Compact PiP: {title}";
        titleOffset = 0;
        MeasureTitle();
        Invalidate(TitleBounds);
    }

    private int ScalePixels(int pixels) => (int)Math.Round(pixels * DeviceDpi / 96.0);

    private Rectangle TitleBounds => Rectangle.FromLTRB(note.Right + ScalePixels(5), 0,
        Math.Max(note.Right + ScalePixels(5), ClientSize.Width - ScalePixels(22)), ScalePixels(42));

    private Rectangle ResizeGrip => new(ClientSize.Width - ScalePixels(23), ClientSize.Height - ScalePixels(23),
        ScalePixels(23), ScalePixels(23));

    private Rectangle VisualizerBounds
    {
        get
        {
            Rectangle title = TitleBounds;
            int bottom = playbackBar.Top - ScalePixels(5);
            int height = Math.Min(ScalePixels(58), Math.Max(0, bottom - title.Bottom));
            return new Rectangle(title.Left, bottom - height, title.Width, height);
        }
    }

    public void SetVisualizer(VisualizerFrame? frame, VisualizerPalette palette)
    {
        if (visualizer == frame && visualizerPalette == palette) return;
        visualizer = frame;
        visualizerPalette = palette;
        Invalidate(VisualizerBounds);
    }

    public void SetPlayback(CompactPlaybackState? state) => playbackBar.SetPlayback(state);

    private void MeasureTitle()
    {
        titleSize = titleFont.Measure(sourceTitle, DeviceDpi);
        UpdateMarquee();
    }

    private void UpdateMarquee()
    {
        if (note is null) return;
        marquee.Enabled = Visible && titleSize.Width > TitleBounds.Width && TitleBounds.Width > 0;
        if (!marquee.Enabled) titleOffset = 0;
    }

    protected override void OnVisibleChanged(EventArgs e)
    {
        base.OnVisibleChanged(e);
        UpdateMarquee();
    }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        if (note is null || playbackBar is null || ClientSize.Width < 2 || ClientSize.Height < 2) return;
        int edge = ScalePixels(6);
        note.SetBounds(edge, edge, ScalePixels(43), Math.Min(ScalePixels(48), ClientSize.Height - edge * 2));
        int buttonsHeight = ScalePixels(28);
        playbackBar.SetBounds(edge, ClientSize.Height - ScalePixels(9) - buttonsHeight,
            Math.Max(0, ClientSize.Width - edge - ScalePixels(26)), buttonsHeight);
        using GraphicsPath outline = RoundedOutline(0);
        Region? previous = Region;
        Region = new Region(outline);
        previous?.Dispose();
        UpdateMarquee();
    }

    protected override void OnDpiChanged(DpiChangedEventArgs e)
    {
        base.OnDpiChanged(e);
        MeasureTitle();
    }

    private GraphicsPath RoundedOutline(int inset)
    {
        int right = ClientSize.Width - inset;
        int bottom = ClientSize.Height - inset;
        int diameter = Math.Min(ScalePixels(24), Math.Min(right - inset, bottom - inset));
        GraphicsPath path = new();
        path.AddArc(inset, inset, diameter, diameter, 180, 90);
        path.AddArc(right - diameter, inset, diameter, diameter, 270, 90);
        path.AddArc(right - diameter, bottom - diameter, diameter, diameter, 0, 90);
        path.AddArc(inset, bottom - diameter, diameter, diameter, 90, 90);
        path.CloseFigure();
        return path;
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        Rectangle title = TitleBounds;
        Graphics surface = e.Graphics;
        surface.SmoothingMode = SmoothingMode.AntiAlias;
        using Pen border = new(Accent, ScalePixels(2));
        using GraphicsPath outline = RoundedOutline(ScalePixels(1));
        surface.DrawPath(border, outline);
        Point corner = new(ClientSize.Width - ScalePixels(7), ClientSize.Height - ScalePixels(7));
        for (int length = 5; length <= 13; length += 4)
        {
            int line = ScalePixels(length);
            surface.DrawLine(border, corner.X - line, corner.Y, corner.X, corner.Y - line);
        }
        if (title.Width == 0) return;
        Point start = new(title.Left - titleOffset, (title.Height - titleSize.Height) / 2);
        titleFont.Draw(surface, DeviceDpi, title, sourceTitle, start, ForeColor,
            marquee.Enabled ? titleSize.Width + ScalePixels(28) : 0);
        visualizer?.Draw(surface, VisualizerBounds, visualizerPalette);
    }

    protected override void OnMouseDown(MouseEventArgs e)
    {
        base.OnMouseDown(e);
        if (e.Button != MouseButtons.Left) return;
        BeginGesture(ResizeGrip.Contains(e.Location));
        Capture = true;
    }

    private void BeginGesture(bool resize)
    {
        resizing = resize;
        dragging = !resize;
        dragStart = MousePosition;
        gestureBounds = Bounds;
    }

    protected override void OnMouseMove(MouseEventArgs e)
    {
        base.OnMouseMove(e);
        Cursor = resizing || !dragging && ResizeGrip.Contains(e.Location) ? Cursors.SizeNWSE : Cursors.SizeAll;
        if (Capture) MoveGesture();
    }

    private void MoveGesture()
    {
        Point cursor = MousePosition;
        int dx = cursor.X - dragStart.X;
        int dy = cursor.Y - dragStart.Y;
        WindowBounds original = new(gestureBounds.Left, gestureBounds.Top, gestureBounds.Right, gestureBounds.Bottom);
        if (resizing)
        {
            WindowBounds area = WindowsDesktop.WorkArea(original);
            int width = Math.Clamp(original.Width + dx, MinimumSize.Width, Math.Max(MinimumSize.Width, area.Right - Left));
            int height = Math.Clamp(original.Height + dy, MinimumSize.Height, Math.Max(MinimumSize.Height, area.Bottom - Top));
            Size = compactSize = new Size(width, height);
        }
        else if (dragging)
        {
            WindowBounds next = original.At(original.Left + dx, original.Top + dy);
            next = next.ClampTo(WindowsDesktop.WorkArea(next));
            if (next.Left != Left || next.Top != Top) WasMoved = true;
            Location = new Point(next.Left, next.Top);
        }
    }

    protected override void OnMouseUp(MouseEventArgs e)
    {
        base.OnMouseUp(e);
        if (e.Button == MouseButtons.Left) Capture = false;
    }

    protected override void OnMouseCaptureChanged(EventArgs e)
    {
        base.OnMouseCaptureChanged(e);
        if (!Capture) dragging = resizing = false;
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            marquee.Dispose();
            noteFont.Dispose();
            titleFont.Dispose();
        }
        base.Dispose(disposing);
    }
}
