using System.Text.Json;
namespace ZeroMiami;

public sealed class Terrain
{
    public readonly int Width, Height, Tile;
    public readonly char[][] Cells;
    readonly float[][] elevation;
    readonly byte[][] sunlight;
    public readonly MapMaterials Paint;
    public readonly V Map;
    public readonly int Version;
    public readonly Overview[] Overviews;
    public readonly bool HasFloorTexture;
    static readonly Lazy<Dictionary<string, string[]>> heightData = new(() => JsonSerializer.Deserialize<Dictionary<string, string[]>>(Rules.Resource("Data.heights.json")));
    public Terrain(V map, string assetRoot)
    {
        Map = map; Width = map["cols"].Int; Height = map["rows"].Int; Tile = map["tileSize"].Int; Version = map["editVersion"].Int;
        Paint = new(map["id"].Text, assetRoot);
        HasFloorTexture = File.Exists(Path.Combine(assetRoot, "cs2-materials", map["id"].Text, "floor.png"));
        Overviews = [Overview.Load(assetRoot, map["worldSrc"]), Overview.Load(assetRoot, map["lowerWorldSrc"])];
        int layers = map["lowerTiles"].Present ? 2 : 1;
        Cells = new char[layers][]; elevation = new float[layers][]; sunlight = new byte[layers][];
        for (int layer = 0; layer < layers; layer++)
        {
            var grid = layer == 0 ? map["tiles"] : map["lowerTiles"];
            Cells[layer] = grid.SelectMany(row => row.Select(v => ".#CDGVSH"[v.Int])).ToArray();
            var source = heightData.Value[map["id"].Text].ElementAtOrDefault(layer);
            var heights = source == null ? new byte[Width * Height * 2] : Convert.FromBase64String(source);
            elevation[layer] = Enumerable.Range(0, Width * Height).Select(i => System.Buffers.Binary.BinaryPrimitives.ReadInt16LittleEndian(heights.AsSpan(i * 2)) / 4f).ToArray();
            sunlight[layer] = new byte[Width * Height * 6];
            int l = layer;
            Parallel.For(0, Height, y =>
            {
                for (int x = 0; x < Width; x++) for (int k = 0; k < 6; k++)
                        sunlight[l][(y * Width + x) * 6 + k] = BakeSun(x, y, k * 12, l);
            });
        }
    }
    public int Index(int x, int y) => Math.Clamp(y, 0, Height - 1) * Width + Math.Clamp(x, 0, Width - 1);
    public char Cell(int x, int y, int l) => Cells[l][Index(x, y)];
    public float Z(int x, int y, int l) => elevation[l][Index(x, y)];
    public float HeightAt(float x, float y, int l)
    {
        float tx = x / Tile - .5f, ty = y / Tile - .5f; int ix = (int)MathF.Floor(tx), iy = (int)MathF.Floor(ty);
        float u = tx - ix, v = ty - iy;
        return float.Lerp(float.Lerp(Z(ix, iy, l), Z(ix + 1, iy, l), u), float.Lerp(Z(ix, iy + 1, l), Z(ix + 1, iy + 1, l), u), v);
    }
    public static float Top(char kind) => kind switch { '#' => 46, 'C' => 14, 'D' => 23, 'G' => 18, 'V' => 14, 'H' => 8, _ => 0 };
    byte BakeSun(int x, int y, float height, int l)
    {
        float ray = Z(x, y, l) + height + 1, maxBlock = -30;
        for (int n = 1; n <= 10; n++)
        {
            int sx = x - n, sy = y - (int)(n * .55f);
            maxBlock = Math.Max(maxBlock, Z(sx, sy, l) + Top(Cell(sx, sy, l)) - (ray + n * Tile * .74f));
        }
        return (byte)Math.Clamp(221 - maxBlock * 13, 35, 255);
    }
    public float Sun(int tx, int ty, float relativeZ, int l)
    {
        float k = Math.Clamp(relativeZ / 12, 0, 4.999f); int i = (int)k;
        var a = sunlight[l]; int start = Index(tx, ty) * 6 + i; return float.Lerp(a[start], a[start + 1], k - i) / 255f;
    }
}
