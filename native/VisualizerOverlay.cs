internal sealed class VisualizerOverlay : Form
{
    private VisualizerFrame? frame;
    private VisualizerPalette palette;
    private static readonly Color BackgroundKey = Color.Magenta;

    public VisualizerOverlay()
    {
        Text = "UnscriptedPIP audio visualizer";
        StartPosition = FormStartPosition.Manual;
        FormBorderStyle = FormBorderStyle.None;
        ControlBox = false;
        BackColor = BackgroundKey;
        TransparencyKey = BackgroundKey;
        DoubleBuffered = true;
    }

    protected override bool ShowWithoutActivation => true;

    protected override CreateParams CreateParams
    {
        get
        {
            CreateParams parameters = base.CreateParams;
            parameters.ExStyle &= ~0x00040000; // WS_EX_APPWINDOW
            parameters.ExStyle |= 0x080000A8; // WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_TRANSPARENT | WS_EX_TOPMOST
            return parameters;
        }
    }

    public void ShowOver(PipWindow player, WindowBounds bounds, VisualizerFrame next, VisualizerPalette colors, int opacity)
    {
        double scale = player.Dpi / 96.0;
        int inset = Math.Max(4, (int)Math.Round(14 * scale));
        int footer = Math.Max(16, (int)Math.Round(54 * scale));
        int height = Math.Min(bounds.Height - footer - inset,
            Math.Max(10, Math.Min(bounds.Height / 3, (int)Math.Round(84 * scale))));
        int width = bounds.Width - inset * 2;
        if (height < 4 || width < 16)
        {
            Hide();
            return;
        }

        Rectangle target = new(bounds.Left + inset, bounds.Bottom - footer - height, width, height);
        if (Bounds != target) Bounds = target;
        double alpha = opacity / 100.0;
        if (Opacity != alpha) Opacity = alpha;
        if (frame != next || palette != colors)
        {
            frame = next;
            if (palette != colors)
            {
                palette = colors;
                Color key = palette.TransparencyKey;
                BackColor = TransparencyKey = key;
            }
            Invalidate();
        }
        if (!Visible)
        {
            Show(player);
            WindowsDesktop.SetTopmost(Handle, true);
        }
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        frame?.Draw(e.Graphics, ClientRectangle, palette);
    }
}
