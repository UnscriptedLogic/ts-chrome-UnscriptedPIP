internal sealed class OpacityOverlay : Form
{
    private bool syncing;
    private readonly TrackBar slider = new()
    {
        AccessibleName = "Window opacity",
        Minimum = 20,
        Maximum = 100,
        TickStyle = TickStyle.None,
        AutoSize = false,
        Dock = DockStyle.Fill,
        Margin = Padding.Empty,
    };
    private readonly Label readout = new()
    {
        AutoSize = true,
        Dock = DockStyle.Fill,
        TextAlign = ContentAlignment.MiddleRight,
        ForeColor = Color.White,
        Margin = new Padding(0, 0, 6, 0),
    };

    public OpacityOverlay(Action<int> opacityChanged, Action collapse)
    {
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        ShowInTaskbar = false;
        TopMost = true;
        BackColor = Color.FromArgb(30, 30, 30);
        Text = "UnscriptedPIP controls";

        Button compact = new() { Text = "\u266B", AccessibleName = "Collapse to music icon", Dock = DockStyle.Fill, Margin = Padding.Empty };
        compact.Click += (_, _) => collapse();
        TableLayoutPanel layout = new() { Dock = DockStyle.Fill, ColumnCount = 3, RowCount = 1 };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 28));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.Controls.Add(slider, 0, 0);
        layout.Controls.Add(readout, 1, 0);
        layout.Controls.Add(compact, 2, 0);
        Controls.Add(layout);
        slider.ValueChanged += (_, _) =>
        {
            readout.Text = $"{slider.Value}%";
            if (!syncing) opacityChanged(slider.Value);
        };
    }

    protected override bool ShowWithoutActivation => true;

    protected override CreateParams CreateParams
    {
        get
        {
            CreateParams parameters = base.CreateParams;
            parameters.ExStyle |= 0x08000080; // WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW
            return parameters;
        }
    }

    public bool IsAdjusting => slider.Capture || slider.Focused && WindowsDesktop.LeftButtonHeld;

    public void ShowOver(WindowBounds window, uint dpi, int opacity)
    {
        double scale = Math.Max(dpi, 96) / 96.0;
        int inset = (int)Math.Round(12 * scale);
        int top = (int)Math.Round(38 * scale);
        int width = Math.Min(window.Width - inset * 2, (int)Math.Round(200 * scale));
        int height = (int)Math.Round(32 * scale);
        if (width < 90 || top + height > window.Height)
        {
            Hide();
            return;
        }
        Rectangle target = new(window.Left + inset, window.Top + top, width, height);
        if (Bounds != target) Bounds = target;
        if (!IsAdjusting && slider.Value != opacity)
        {
            syncing = true;
            try { slider.Value = opacity; }
            finally { syncing = false; }
        }
        if (readout.Text.Length == 0) readout.Text = $"{slider.Value}%";
        if (!Visible) Show();
    }
}
