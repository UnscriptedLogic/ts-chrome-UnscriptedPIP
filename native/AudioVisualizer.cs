using System.Drawing.Drawing2D;

internal enum VisualizerStyle { Off, Lines, Squares }

internal readonly record struct VisualizerPalette(Color Start, Color End)
{
    public Color TransparencyKey => KeyIsFree(Color.Magenta) ? Color.Magenta :
        KeyIsFree(Color.Cyan) ? Color.Cyan : Color.Yellow;

    private bool KeyIsFree(Color key) => !Near(Start, key) && !Near(End, key);

    // These keys are RGB cube corners. A gradient can only approach one if an endpoint does.
    private static bool Near(Color color, Color key) => !color.IsEmpty &&
        Math.Abs(color.R - key.R) + Math.Abs(color.G - key.G) + Math.Abs(color.B - key.B) <= 3;

    public Color AtBand(int band, Color fallback)
    {
        if (Start.IsEmpty) return fallback;
        if (End.IsEmpty) return Start;
        double progress = band / (double)(VisualizerFrame.SampleCount - 1);
        int Channel(int start, int end) => (int)Math.Round(start + (end - start) * progress);
        return Color.FromArgb(Channel(Start.R, End.R), Channel(Start.G, End.G), Channel(Start.B, End.B));
    }
}

internal sealed record VisualizerFrame(VisualizerStyle Style, byte[] Samples)
{
    public const int SampleCount = 24;
    private static readonly Color[] EqualizerColors =
    [
        Color.FromArgb(147, 86, 239), Color.FromArgb(165, 61, 228), Color.FromArgb(192, 52, 228),
        Color.FromArgb(223, 54, 224), Color.FromArgb(245, 63, 184), Color.FromArgb(251, 68, 144),
        Color.FromArgb(255, 69, 109), Color.FromArgb(255, 75, 75), Color.FromArgb(255, 94, 50),
        Color.FromArgb(255, 123, 42), Color.FromArgb(255, 158, 35), Color.FromArgb(255, 193, 37),
        Color.FromArgb(255, 219, 47), Color.FromArgb(248, 233, 58), Color.FromArgb(218, 247, 51),
        Color.FromArgb(177, 239, 48), Color.FromArgb(130, 230, 46), Color.FromArgb(87, 224, 61),
        Color.FromArgb(46, 216, 103), Color.FromArgb(36, 219, 166), Color.FromArgb(42, 218, 224),
        Color.FromArgb(47, 187, 245), Color.FromArgb(53, 147, 250), Color.FromArgb(81, 111, 255),
    ];

    public void Draw(Graphics surface, Rectangle area, VisualizerPalette palette)
    {
        if (Samples.Length != SampleCount || area.Width < 16 || area.Height < 4) return;
        float step = area.Width / (float)Samples.Length;
        if (Style == VisualizerStyle.Lines)
        {
            float thickness = Math.Clamp(area.Height / 18f, 1f, 3f);
            using Pen outline = new(Color.FromArgb(37, 19, 11), thickness + 2);
            PointF[] points = new PointF[SampleCount];
            for (int index = 0; index < points.Length; index++)
                points[index] = new PointF(area.Left + (index + 0.5f) * step,
                    area.Bottom - 2 - Samples[index] * (area.Height - 4) / 255f);
            using Brush lineColor = palette.End.IsEmpty
                ? new SolidBrush(palette.AtBand(0, Color.FromArgb(255, 165, 75)))
                : new LinearGradientBrush(new PointF(points[0].X, 0), new PointF(points[^1].X, 0),
                    palette.Start, palette.End) { WrapMode = WrapMode.TileFlipX };
            using Pen line = new(lineColor, thickness);
            surface.DrawLines(outline, points);
            surface.DrawLines(line, points);
            return;
        }

        int rows = Math.Clamp(area.Height / 4, 1, 12);
        float rowHeight = area.Height / (float)rows;
        float tileHeight = rowHeight - Math.Min(2, rowHeight / 3);
        float tileWidth = step - Math.Min(2, step / 3);
        using SolidBrush brush = new(EqualizerColors[0]);
        for (int index = 0; index < Samples.Length; index++)
        {
            int lit = (Samples[index] * rows + 127) / 255;
            if (lit == 0) continue;
            brush.Color = palette.AtBand(index, EqualizerColors[index]);
            float x = area.Left + index * step + (step - tileWidth) / 2;
            for (int row = 0; row < lit; row++)
                surface.FillRectangle(brush, x, area.Bottom - (row + 1) * rowHeight, tileWidth, tileHeight);
        }
    }
}
