using System.Numerics;
using System.IO.Compression;
using System.Buffers.Binary;
namespace ZeroMiami;

public readonly record struct Vertex(float X, float Y, float Depth, float U, float V);
public sealed class Raster
{
    public readonly int Width, Height;
    public readonly int[] Color;
    public readonly float[] Depth;
    public Vector3 Center;
    public float Zoom = 1.45f;
    float sin, cos;
    public const float Yaw = -.055f;
    static readonly float YSin = MathF.Sin(Yaw), YCos = MathF.Cos(Yaw);
    public Raster(int w, int h) { Width = w; Height = h; Color = new int[w * h]; Depth = new float[w * h]; Pitch(8); }
    public void Pitch(float degrees) { float a = degrees * MathF.PI / 180; sin = MathF.Sin(a); cos = MathF.Cos(a); }
    public void Clear() { Array.Fill(Color, 0x292934); Array.Fill(Depth, -10000); }
    public Vertex Project(Vector3 p, float u = 0, float v = 0, float actorLift = 0)
    {
        var d = p - Center; float right = d.X * YCos + d.Y * YSin, down = -d.X * YSin + d.Y * YCos;
        return new(Width * .5f + right * Zoom, Height * .5f + (down * cos - d.Z * sin - actorLift) * Zoom, down * sin + d.Z * cos, u, v);
    }
    public Vector2 Aim(float screenX, float screenY, float plane)
    {
        float right = (screenX - Width * .5f) / Zoom, down = ((screenY - Height * .5f) / Zoom + (plane - Center.Z) * sin) / cos;
        return new(Center.X + right * YCos - down * YSin, Center.Y + right * YSin + down * YCos);
    }
    public Vector3 Unproject(float x, float y, float depth)
    {
        float r = (x - Width * .5f) / Zoom, s = (y - Height * .5f) / Zoom, d = s * cos + depth * sin;
        return Center + new Vector3(r * YCos - d * YSin, r * YSin + d * YCos, depth * cos - s * sin);
    }
    public Vector3 ViewRay => new(-YSin * sin, YCos * sin, cos);
    public void Triangle(Vertex a, Vertex b, Vertex c, Material paint, int light)
    {
        float bx = b.X - a.X, by = b.Y - a.Y, cx = c.X - a.X, cy = c.Y - a.Y, det = bx * cy - by * cx;
        if (Math.Abs(det) < .0001f) return;
        int x0 = Math.Max(0, (int)MathF.Floor(Math.Min(a.X, Math.Min(b.X, c.X)))), x1 = Math.Min(Width - 1, (int)MathF.Ceiling(Math.Max(a.X, Math.Max(b.X, c.X))));
        int y0 = Math.Max(0, (int)MathF.Floor(Math.Min(a.Y, Math.Min(b.Y, c.Y)))), y1 = Math.Min(Height - 1, (int)MathF.Ceiling(Math.Max(a.Y, Math.Max(b.Y, c.Y))));
        if (x0 > x1 || y0 > y1) return;
        float ux = cy / det, uy = -cx / det, vx = -by / det, vy = bx / det, bu = b.U - a.U, cu = c.U - a.U, bv = b.V - a.V, cv = c.V - a.V, bd = b.Depth - a.Depth, cd = c.Depth - a.Depth;
        light = Math.Clamp(light, 0, 31);
        for (int y = y0; y <= y1; y++)
        {
            float u = (x0 + .5f - a.X) * ux + (y + .5f - a.Y) * uy, v = (x0 + .5f - a.X) * vx + (y + .5f - a.Y) * vy;
            for (int x = x0; x <= x1; x++, u += ux, v += vx)
            {
                if (u < -.0001f || v < -.0001f || u + v > 1.0001f) continue;
                float z = a.Depth + u * bd + v * cd; int i = y * Width + x;
                if (z < Depth[i]) continue;
                Depth[i] = z; Color[i] = paint.Sample(a.U + u * bu + v * cu, a.V + u * bv + v * cv, light);
            }
        }
    }
    public void Quad(Vector3 a, Vector3 b, Vector3 c, Vector3 d, Material mat, int light, float w = 32, float h = 32)
    {
        var p = Project(a, 0, 0); var q = Project(b, w, 0); var r = Project(c, w, h); var s = Project(d, 0, h);
        Triangle(p, q, r, mat, light); Triangle(p, r, s, mat, light);
    }
    public void Line(Vector3 a, Vector3 b, int color, int width = 1)
    {
        var p = Project(a); var q = Project(b); int n = Math.Max(1, (int)MathF.Ceiling(Math.Max(Math.Abs(p.X - q.X), Math.Abs(p.Y - q.Y))));
        for (int i = 0; i <= n; i++)
        {
            float t = (float)i / n; int x = (int)float.Lerp(p.X, q.X, t), y = (int)float.Lerp(p.Y, q.Y, t); float z = float.Lerp(p.Depth, q.Depth, t);
            for (int j = 0; j < width; j++) if ((uint)x < Width && (uint)(y + j) < Height && z + .6f >= Depth[(y + j) * Width + x]) Color[(y + j) * Width + x] = color;
        }
    }
    public byte[] Png() => PngCodec.Encode(Width, Height, Color);
}
public static class PngCodec
{
    static readonly uint[] crc = Enumerable.Range(0, 256).Select(i => { uint c = (uint)i; for (int j = 0; j < 8; j++) c = (c & 1) != 0 ? 0xedb88320 ^ (c >> 1) : c >> 1; return c; }).ToArray();
    public static byte[] Encode(int w, int h, int[] pixels)
    {
        using var output = new MemoryStream(); output.Write(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 });
        void Chunk(string name, byte[] data)
        {
            Span<byte> tmp = stackalloc byte[4]; BinaryPrimitives.WriteInt32BigEndian(tmp, data.Length); output.Write(tmp);
            var tag = System.Text.Encoding.ASCII.GetBytes(name); output.Write(tag); output.Write(data);
            uint c = uint.MaxValue; foreach (byte b in tag) c = crc[(c ^ b) & 255] ^ (c >> 8); foreach (byte b in data) c = crc[(c ^ b) & 255] ^ (c >> 8);
            BinaryPrimitives.WriteUInt32BigEndian(tmp, ~c); output.Write(tmp);
        }
        var header = new byte[13]; BinaryPrimitives.WriteInt32BigEndian(header, w); BinaryPrimitives.WriteInt32BigEndian(header.AsSpan(4), h); header[8] = 8; header[9] = 2; Chunk("IHDR", header);
        using var packed = new MemoryStream();
        using (var z = new ZLibStream(packed, CompressionLevel.Fastest, true))
        {
            var row = new byte[w * 3 + 1];
            for (int y = 0; y < h; y++) { for (int x = 0; x < w; x++) { int c = pixels[y * w + x], i = 1 + x * 3; row[i] = (byte)(c >> 16); row[i + 1] = (byte)(c >> 8); row[i + 2] = (byte)c; } z.Write(row); }
        }
        Chunk("IDAT", packed.ToArray()); Chunk("IEND", Array.Empty<byte>()); return output.ToArray();
    }
}
