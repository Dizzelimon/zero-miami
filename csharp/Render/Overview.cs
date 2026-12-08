using StbImageSharp;
namespace ZeroMiami;
public sealed class Overview
{
    readonly int[] colors;
    readonly int width, height;
    Overview(ImageResult image)
    {
        width = image.Width; height = image.Height; colors = new int[width * height];
        for (int p = 0; p < colors.Length; p++) { int i = p * 3; colors[p] = Ink.Quant(Ink.Rgb(image.Data[i], image.Data[i + 1], image.Data[i + 2])); }
    }
    public static Overview Load(string assets, V source)
    {
        if (!source.Present) return null;
        string path = Path.Combine(assets, "cs2-maps", Path.GetFileName(source.Text));
        if (!File.Exists(path)) return null;
        using var stream = File.OpenRead(path); return new(ImageResult.FromStream(stream, ColorComponents.RedGreenBlue));
    }
    public int Sample(float u, float v) => colors[Math.Clamp((int)(v * height), 0, height - 1) * width + Math.Clamp((int)(u * width), 0, width - 1)];
}
