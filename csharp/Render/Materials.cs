using System.Collections.Concurrent;
using System.Numerics;
using StbImageSharp;
namespace ZeroMiami;

public static class Ink
{
    public static int Rgb(int r, int g, int b) => Math.Clamp(r, 0, 255) << 16 | Math.Clamp(g, 0, 255) << 8 | Math.Clamp(b, 0, 255);
    public static int Mix(int a, int b, float t) => Rgb((int)((a >> 16) * (1 - t) + (b >> 16) * t), (int)(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t), (int)((a & 255) * (1 - t) + (b & 255) * t));
    public static int Lit(int c, float f) => Rgb((int)((c >> 16) * f), (int)(((c >> 8) & 255) * f), (int)((c & 255) * f));
    public static int Shift(int c, int n) => Rgb((c >> 16) + n, ((c >> 8) & 255) + n, (c & 255) + n);
    public static int Quant(int c) => c & 0xf8f8f8;
}
public sealed class Material
{
    public const int Size = 32;
    readonly int[] palette = new int[32 * 32 * 32];
    static readonly ConcurrentDictionary<int, Material> solids = new();
    public static Material Solid(int color) => solids.GetOrAdd(color, c => new Material((_, _) => c));
    public Material(Func<int, int, int> paint)
    {
        for (int y = 0; y < 32; y++) for (int x = 0; x < 32; x++)
            {
                int c = paint(x, y);
                for (int s = 0; s < 32; s++)
                {
                    float sun = s / 31f;
                    int shaded = Ink.Lit(c, .48f + sun * .67f);
                    // Cool penumbra, amber highlights and a limited per-material palette.
                    palette[(s << 10) + (y << 5) + x] = Ink.Quant(Ink.Mix(shaded, s < 15 ? 0x656381 : 0xffe4ba, s < 15 ? .12f : .035f));
                }
            }
    }
    public int Sample(float u, float v, int light) => palette[(light << 10) + (((int)MathF.Floor(v) & 31) << 5) + ((int)MathF.Floor(u) & 31)];
    public static Material FromFile(string path)
    {
        using var f = File.OpenRead(path); var im = ImageResult.FromStream(f, ColorComponents.RedGreenBlue);
        return new((x, y) =>
        {
            int x0 = x * im.Width / 32, y0 = y * im.Height / 32, x1 = Math.Max(x0 + 1, (x + 1) * im.Width / 32), y1 = Math.Max(y0 + 1, (y + 1) * im.Height / 32);
            long r = 0, g = 0, b = 0; int n = 0;
            for (int j = y0; j < y1; j++) for (int i = x0; i < x1; i++) { int p = (j * im.Width + i) * 3; r += im.Data[p]; g += im.Data[p + 1]; b += im.Data[p + 2]; n++; }
            return Ink.Rgb((int)(r / n), (int)(g / n), (int)(b / n));
        });
    }
}
public sealed class MapMaterials
{
    public readonly Material Floor, Wall, Cap, Trim, Crate, Steel, Stair, Door, Glass, Vent;
    public readonly int Accent;
    public MapMaterials(string map, string assetRoot)
    {
        var (floor, wall, trim, style) = map switch
        {
            "de_mirage" => (0xb89974, 0xca9f79, 0x5a8782, 0),
            "de_dust2" => (0xc3a67e, 0xc2b198, 0x809195, 0),
            "de_inferno" => (0xb59c89, 0xd19e6c, 0x536d62, 1),
            "de_anubis" => (0xd1b38b, 0xc49469, 0x489597, 0),
            "cs_office" => (0x727b88, 0xa3a9a8, 0x608493, 2),
            "de_ancient" => (0x88937f, 0xb0aa8a, 0x637d6e, 1),
            "de_nuke" => (0x7d8b92, 0x91a1ac, 0x488094, 3),
            "de_vertigo" => (0x99968b, 0xc0b08e, 0xb87c49, 3),
            _ => (0x9b9890, 0xb4aa9e, 0x728d7c, 1)
        };
        Accent = trim;
        static int Noise(int x, int y) { uint h = (uint)(x * 734287 + y * 912271); h ^= h >> 13; h *= 1274126177; return (int)(h >> 28) - 7; }
        Material Load(string slot, Func<int, int, int> paint)
        {
            string p = Path.Combine(assetRoot, "cs2-materials", map, slot + ".png");
            return File.Exists(p) ? Material.FromFile(p) : new Material(paint);
        }
        Floor = Load("floor", (x, y) =>
        {
            int row = y / 8, offset = (x + row % 2 * 8) % 16;
            int n = Noise(x, y) / 2 + Noise((x + row % 2 * 8) / 16, row);
            if (style == 2) n = (x + y) % 4 == 0 ? -8 : Noise(x / 2, y / 2) / 2;
            if (style == 3) n = x == 0 || y == 0 ? -23 : x == 2 && y == 2 || x == 29 && y == 29 ? -35 : (y % 6 == 0 && x % 8 < 3 ? 6 : 0);
            else if (style != 2) n += (y % 8 == 0 || offset == 0) ? -18 : (y % 8 == 1 ? 8 : 0);
            return Ink.Shift(floor, n);
        });
        Wall = Load("wall", (x, y) =>
        {
            int t = Noise(x / 2, y / 2) + (style == 3 ? ((x % 6 == 0) ? -23 : (x % 6 == 1 ? 12 : 0)) : ((y % 10 == 0 || (x + (y / 10 % 2) * 10) % 20 == 0) ? -18 : 0));
            if (y > 25) t -= 8 + (y - 26) * 2; return Ink.Shift(wall, t);
        });
        int roof = map switch { "de_mirage" => 0xb89176, "de_inferno" => 0xb3775e, "de_nuke" => 0x80939b, "de_ancient" => 0x808672, "cs_office" => 0x737b81, _ => Ink.Mix(wall, 0x4c5056, .44f) };
        Cap = new((x, y) =>
        {
            int band;
            if (style == 3) band = (x % 8) switch { 0 => -22, 1 => 14, _ => 0 };
            else if (map == "de_inferno") band = ((x + (y / 6 % 2) * 4) % 8) switch { 0 => -28, 1 => -12, 2 => 9, _ => 0 };
            else band = (y % 16 == 0 || (x + 8 * (y / 16)) % 32 == 0) ? -15 : (y % 16 == 1 ? 7 : 0);
            return Ink.Shift(roof, band + Noise(x / 3, y / 3) / 2);
        });
        Trim = Material.Solid(trim);
        Crate = Load("crate", (x, y) =>
        {
            int c = 0x987347; if (x < 3 || x > 28 || y < 3 || y > 28 || Math.Abs(x - y) < 2) c = 0xb39461;
            if (x % 8 == 4) c = 0x76563c; if ((x == 2 || x == 29) && (y == 2 || y == 29)) c = 0x384147; return Ink.Shift(c, Noise(x / 5, y));
        });
        Steel = new((x, y) => Ink.Shift(0x7d8586, x % 12 == 1 ? -25 : y % 7 == 1 ? 6 : Noise(x, y) / 2));
        Stair = new((x, y) => Ink.Shift(floor, y % 8 < 2 ? -40 : y % 8 == 2 ? 24 : Noise(x, y)));
        Door = new((x, y) => Ink.Shift(style is 2 or 3 ? 0x768d96 : 0x9b7353, x % 9 == 0 ? -22 : y == 3 || y == 27 ? 8 : Noise(x / 2, y) / 2));
        Glass = new((x, y) => Ink.Shift(0x7caaa9, (x + y) % 21 < 2 ? 23 : 0));
        Vent = new((x, y) => Ink.Shift(0x62727b, y % 4 <= 1 ? -26 : 7));
    }
}
