internal enum CompactAction { Play, Pause, Previous, Next, Loop }

internal sealed record CompactPlaybackState(bool Paused, bool Looping, bool Previous, bool Next);

internal sealed class CompactPlaybackBar : TableLayoutPanel
{
    private static readonly Color Accent = Color.FromArgb(255, 135, 54);
    private static readonly Color TextColor = Color.FromArgb(255, 231, 215);
    private readonly ToolTip tooltips = new();
    private readonly Button previous;
    private readonly Button playback;
    private readonly Button next;
    private readonly Button loop;
    private CompactPlaybackState? state;

    public CompactPlaybackBar(Action<CompactAction> dispatch)
    {
        ColumnCount = 4;
        RowCount = 1;
        for (int index = 0; index < ColumnCount; index++)
            ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 25));
        RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        previous = AddButton("\u23EE", "Previous video", () => dispatch(CompactAction.Previous));
        playback = AddButton("\u25B6", "Play", () => dispatch(state?.Paused == true ? CompactAction.Play : CompactAction.Pause));
        next = AddButton("\u23ED", "Next video", () => dispatch(CompactAction.Next));
        loop = AddButton("\u21BB", "Turn loop on", () => dispatch(CompactAction.Loop));
        SetPlayback(null);
    }

    public void SetPlayback(CompactPlaybackState? current)
    {
        state = current;
        previous.Enabled = current?.Previous == true;
        next.Enabled = current?.Next == true;
        playback.Enabled = loop.Enabled = current is not null;
        bool paused = current?.Paused != false;
        playback.Text = paused ? "\u25B6" : "\u2161";
        Describe(playback, paused ? "Play" : "Pause");
        bool looping = current?.Looping == true;
        loop.ForeColor = looping ? Accent : TextColor;
        loop.FlatAppearance.BorderColor = looping ? Accent : Color.FromArgb(108, 64, 40);
        Describe(loop, looping ? "Turn loop off" : "Turn loop on");
    }

    private Button AddButton(string symbol, string label, Action action)
    {
        Button button = new()
        {
            Text = symbol,
            Dock = DockStyle.Fill,
            FlatStyle = FlatStyle.Flat,
            ForeColor = TextColor,
            BackColor = Color.FromArgb(38, 25, 18),
            Margin = new Padding(2, 0, 2, 0),
            UseVisualStyleBackColor = false,
        };
        button.FlatAppearance.BorderColor = Color.FromArgb(108, 64, 40);
        Describe(button, label);
        button.Click += (_, _) => action();
        Controls.Add(button);
        return button;
    }

    private void Describe(Button button, string label)
    {
        button.AccessibleName = label;
        tooltips.SetToolTip(button, label);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) tooltips.Dispose();
        base.Dispose(disposing);
    }
}
