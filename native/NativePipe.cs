using System.Buffers.Binary;
using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;

internal readonly record struct HostSettings(int Opacity, bool HoverOpaque, bool Dodge, int Duration,
    SlideEasing Easing, string? PlayerId, VisualizerStyle Visualizer, VisualizerPalette Palette);

internal sealed class NativePipe
{
    private readonly BlockingCollection<HostSettings> commands = new(8);
    private readonly Stream output = Console.OpenStandardOutput();
    private int collapseRequested;
    private string? sourceTitle;
    private VisualizerFrame? visualizerFrame;
    private CompactPlaybackState? compactPlayback;

    public NativePipe()
    {
        Thread reader = new(ReadCommands) { IsBackground = true };
        reader.Start();
    }

    public bool IsClosed => commands.IsCompleted;

    public bool TryRead(int waitMilliseconds, out HostSettings settings) =>
        commands.TryTake(out settings, waitMilliseconds);

    public bool TakeCollapseRequest() => Interlocked.Exchange(ref collapseRequested, 0) != 0;

    public string? TakeSourceTitle() => Interlocked.Exchange(ref sourceTitle, null);
    public VisualizerFrame? TakeVisualizerFrame() => Interlocked.Exchange(ref visualizerFrame, null);
    public CompactPlaybackState? TakeCompactPlayback() => Interlocked.Exchange(ref compactPlayback, null);

    public void Send<T>(T message)
    {
        byte[] json = JsonSerializer.SerializeToUtf8Bytes(message);
        Span<byte> header = stackalloc byte[4];
        BinaryPrimitives.WriteInt32LittleEndian(header, json.Length);
        output.Write(header);
        output.Write(json);
        output.Flush();
    }

    private void ReadCommands()
    {
        using Stream input = Console.OpenStandardInput();
        Span<byte> header = stackalloc byte[4];
        try
        {
            while (input.ReadAtLeast(header, header.Length, false) == header.Length)
            {
                int length = BinaryPrimitives.ReadInt32LittleEndian(header);
                if (length < 2 || length > 4096) return;
                byte[] json = new byte[length];
                input.ReadExactly(json);
                using JsonDocument message = JsonDocument.Parse(json);
                JsonElement root = message.RootElement;
                if (root.ValueKind != JsonValueKind.Object ||
                    !root.TryGetProperty("type", out JsonElement type) || type.ValueKind != JsonValueKind.String) continue;
                if (type.GetString() == "collapse")
                {
                    Interlocked.Exchange(ref collapseRequested, 1);
                    continue;
                }
                if (type.GetString() == "title")
                {
                    if (root.TryGetProperty("title", out JsonElement value) && value.ValueKind == JsonValueKind.String)
                        Interlocked.Exchange(ref sourceTitle, value.GetString());
                    continue;
                }
                if (type.GetString() == "visualizerFrame")
                {
                    ReadVisualizerFrame(root);
                    continue;
                }
                if (type.GetString() == "compactPlayback")
                {
                    Interlocked.Exchange(ref compactPlayback,
                        new CompactPlaybackState(IsTrue(root, "paused"), IsTrue(root, "looping"),
                            IsTrue(root, "previous"), IsTrue(root, "next")));
                    continue;
                }
                if (type.GetString() != "settings" ||
                    !root.TryGetProperty("opacity", out JsonElement opacity) || opacity.ValueKind != JsonValueKind.Number ||
                    !opacity.TryGetInt32(out int percent) || percent is < 20 or > 100 ||
                    !root.TryGetProperty("dodge", out JsonElement dodge) ||
                    dodge.ValueKind is not (JsonValueKind.True or JsonValueKind.False)) continue;

                bool hoverOpaque = root.TryGetProperty("hoverOpaque", out JsonElement hover) &&
                    hover.ValueKind == JsonValueKind.True;
                int duration = root.TryGetProperty("duration", out JsonElement speed) &&
                    speed.ValueKind == JsonValueKind.Number && speed.TryGetInt32(out int ms)
                    ? Math.Clamp(ms, 50, 1000) : 200;
                string? easingName = root.TryGetProperty("easing", out JsonElement easing) &&
                    easing.ValueKind == JsonValueKind.String ? easing.GetString() : null;
                if (!Enum.TryParse(easingName, out SlideEasing curve) || Enum.GetName(curve) != easingName)
                    curve = SlideEasing.CubicOut;
                string? playerId = root.TryGetProperty("playerId", out JsonElement player) &&
                    player.ValueKind == JsonValueKind.String ? player.GetString() : null;
                if (playerId is not null && !Guid.TryParseExact(playerId, "N", out _)) continue;
                commands.Add(new HostSettings(percent, hoverOpaque, dodge.GetBoolean(), duration, curve, playerId,
                    ReadVisualizerStyle(root, "visualizerStyle"), ReadPalette(root)));
            }
        }
        catch (IOException)
        {
            // Chrome disconnected or the final message was cut short.
        }
        catch (JsonException)
        {
            // Reject a malformed message and end the connection.
        }
        finally
        {
            commands.CompleteAdding();
        }
    }

    private static bool IsTrue(JsonElement root, string property) =>
        root.TryGetProperty(property, out JsonElement value) && value.ValueKind == JsonValueKind.True;

    private static VisualizerPalette ReadPalette(JsonElement root)
    {
        if (!root.TryGetProperty("visualizerColorMode", out JsonElement mode) || mode.ValueKind != JsonValueKind.String)
            return default;
        Color start = ReadColor(root, "visualizerColorStart");
        if (start.IsEmpty) return default;
        return mode.GetString() switch
        {
            "solid" => new VisualizerPalette(start, Color.Empty),
            "gradient" => new VisualizerPalette(start, ReadColor(root, "visualizerColorEnd")),
            _ => default,
        };
    }

    private static Color ReadColor(JsonElement root, string property)
    {
        if (root.TryGetProperty(property, out JsonElement value) && value.ValueKind == JsonValueKind.String &&
            value.GetString() is { Length: 7 } text && text[0] == '#' &&
            int.TryParse(text.AsSpan(1), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out int rgb))
            return Color.FromArgb(rgb | unchecked((int)0xff000000));
        return Color.Empty;
    }

    private static VisualizerStyle ReadVisualizerStyle(JsonElement root, string property) =>
        root.TryGetProperty(property, out JsonElement value) && value.ValueKind == JsonValueKind.String
            ? value.GetString() switch
            {
                "Lines" => VisualizerStyle.Lines,
                "Squares" => VisualizerStyle.Squares,
                _ => VisualizerStyle.Off,
            }
            : VisualizerStyle.Off;

    private void ReadVisualizerFrame(JsonElement root)
    {
        VisualizerStyle style = ReadVisualizerStyle(root, "style");
        if (style == VisualizerStyle.Off || !root.TryGetProperty("samples", out JsonElement values) ||
            values.ValueKind != JsonValueKind.Array || values.GetArrayLength() is not (0 or VisualizerFrame.SampleCount)) return;
        byte[] samples = new byte[values.GetArrayLength()];
        int index = 0;
        foreach (JsonElement value in values.EnumerateArray())
        {
            if (value.ValueKind != JsonValueKind.Number || !value.TryGetByte(out samples[index++])) return;
        }
        Interlocked.Exchange(ref visualizerFrame, new VisualizerFrame(style, samples));
    }
}
