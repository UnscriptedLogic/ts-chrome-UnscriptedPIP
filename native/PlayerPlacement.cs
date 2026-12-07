internal static class PlayerPlacement
{
    private const int Gap = 18;
    public const int CursorPadding = 10;

    public static WindowBounds FindOpeningPosition(WindowBounds home, WindowBounds workArea, IReadOnlyList<WindowBounds> peers)
    {
        WindowBounds start = home.ClampTo(workArea);
        if (!peers.Any(start.Intersects)) return start;
        return FindPosition(start, workArea, peers, null) ?? start;
    }

    public static WindowBounds? FindDodgePosition(WindowBounds home, WindowBounds workArea,
        ScreenPoint cursor, IReadOnlyList<WindowBounds> peers) =>
        FindPosition(home, workArea, peers, cursor);

    private static WindowBounds? FindPosition(WindowBounds home, WindowBounds workArea,
        IReadOnlyList<WindowBounds> peers, ScreenPoint? cursor)
    {
        int rightmost = Math.Max(workArea.Left, workArea.Right - home.Width);
        int bottommost = Math.Max(workArea.Top, workArea.Bottom - home.Height);
        HashSet<int> columns = [workArea.Left, rightmost, Math.Clamp(home.Left, workArea.Left, rightmost)];
        HashSet<int> rows = [workArea.Top, bottommost, Math.Clamp(home.Top, workArea.Top, bottommost)];

        void AddEdges(WindowBounds obstacle)
        {
            columns.Add(Math.Clamp(obstacle.Left - home.Width - Gap, workArea.Left, rightmost));
            columns.Add(Math.Clamp(obstacle.Right + Gap, workArea.Left, rightmost));
            rows.Add(Math.Clamp(obstacle.Top - home.Height - Gap, workArea.Top, bottommost));
            rows.Add(Math.Clamp(obstacle.Bottom + Gap, workArea.Top, bottommost));
        }

        if (cursor.HasValue) AddEdges(home);
        foreach (WindowBounds peer in peers) AddEdges(peer);

        WindowBounds? best = null;
        (long PeerOverlap, bool OverlapsHome, long Distance) bestScore = (long.MaxValue, true, long.MaxValue);
        foreach (int x in columns)
        foreach (int y in rows)
        {
            WindowBounds candidate = home.At(x, y);
            if (cursor is ScreenPoint point && (candidate == home || candidate.Contains(point, CursorPadding)))
                continue;

            long overlap = 0;
            foreach (WindowBounds peer in peers)
            {
                overlap += OverlapArea(candidate, peer);
                if (overlap > bestScore.PeerOverlap) break;
            }
            long dx = (long)x - home.Left;
            long dy = (long)y - home.Top;
            var score = (overlap, cursor.HasValue && candidate.Intersects(home), dx * dx + dy * dy);
            if (score.CompareTo(bestScore) >= 0) continue;
            best = candidate;
            bestScore = score;
        }
        return best;
    }

    private static long OverlapArea(WindowBounds a, WindowBounds b) =>
        (long)Math.Max(0, Math.Min(a.Right, b.Right) - Math.Max(a.Left, b.Left)) *
        Math.Max(0, Math.Min(a.Bottom, b.Bottom) - Math.Max(a.Top, b.Top));
}
