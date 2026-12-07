using System.Runtime.InteropServices;

internal sealed class CompactTitleFont : IDisposable
{
    private const string Face = "Mustica Pro SemBd";
    private readonly nint resource;
    private nint font;
    private int fontDpi;

    public CompactTitleFont()
    {
        using Stream stream = typeof(CompactTitleFont).Assembly.GetManifestResourceStream("MusticaPro-SemiBold.otf")
            ?? throw new InvalidOperationException("Missing Mustica Pro font resource.");
        byte[] bytes = new byte[stream.Length];
        stream.ReadExactly(bytes);
        resource = AddFontMemResourceEx(bytes, (uint)bytes.Length, 0, out _);
    }

    public Size Measure(string title, int dpi)
    {
        using Graphics surface = Graphics.FromHwnd(0);
        Size size = Size.Empty;
        WithFont(surface, dpi, dc => GetTextExtentPoint32W(dc, title, title.Length, out size));
        return size;
    }

    public void Draw(Graphics surface, int dpi, Rectangle clip, string title, Point start, Color color, int repeatGap)
    {
        WithFont(surface, dpi, dc =>
        {
            IntersectClipRect(dc, clip.Left, clip.Top, clip.Right, clip.Bottom);
            SetBkMode(dc, 1); // TRANSPARENT
            SetTextColor(dc, (uint)(color.R | color.G << 8 | color.B << 16));
            TextOutW(dc, start.X, start.Y, title, title.Length);
            if (repeatGap > 0) TextOutW(dc, start.X + repeatGap, start.Y, title, title.Length);
        });
    }

    private void WithFont(Graphics surface, int dpi, Action<nint> draw)
    {
        if (fontDpi != dpi)
        {
            if (font != 0) DeleteObject(font);
            int height = -(int)Math.Round(14 * dpi / 96.0);
            font = CreateFontW(height, 0, 0, 0, 400, 0, 0, 0, 1, 0, 0, 5, 0,
                resource != 0 ? Face : "Segoe UI");
            fontDpi = dpi;
        }

        nint dc = surface.GetHdc();
        int state = SaveDC(dc);
        try
        {
            if (state == 0) return;
            if (font != 0) SelectObject(dc, font);
            draw(dc);
        }
        finally
        {
            if (state != 0) RestoreDC(dc, state);
            surface.ReleaseHdc(dc);
        }
    }

    public void Dispose()
    {
        if (font != 0) DeleteObject(font);
        if (resource != 0) RemoveFontMemResourceEx(resource);
    }

    [DllImport("gdi32.dll")] private static extern nint AddFontMemResourceEx(byte[] bytes, uint length, nint reserved, out uint count);
    [DllImport("gdi32.dll")] private static extern bool RemoveFontMemResourceEx(nint handle);
    [DllImport("gdi32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern nint CreateFontW(int height, int width, int escapement, int orientation, int weight,
        uint italic, uint underline, uint strikeOut, uint charset, uint precision, uint clip, uint quality, uint pitch, string face);
    [DllImport("gdi32.dll")] private static extern bool DeleteObject(nint handle);
    [DllImport("gdi32.dll")] private static extern nint SelectObject(nint dc, nint handle);
    [DllImport("gdi32.dll")] private static extern int SaveDC(nint dc);
    [DllImport("gdi32.dll")] private static extern bool RestoreDC(nint dc, int state);
    [DllImport("gdi32.dll")] private static extern int IntersectClipRect(nint dc, int left, int top, int right, int bottom);
    [DllImport("gdi32.dll")] private static extern int SetBkMode(nint dc, int mode);
    [DllImport("gdi32.dll")] private static extern uint SetTextColor(nint dc, uint color);
    [DllImport("gdi32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern bool GetTextExtentPoint32W(nint dc, string text, int length, out Size size);
    [DllImport("gdi32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern bool TextOutW(nint dc, int x, int y, string text, int length);
}
