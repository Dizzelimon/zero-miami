using System.Numerics;
namespace ZeroMiami;
public sealed partial class Scene
{
    // Architectural detail follows the existing solid footprint. Its silhouette
    // stays inside the collision volume and never introduces a new route blocker.
    void Cornice(Vector3 a, Vector3 b, Vector3 lift, int x, int y, int layer)
    {
        var m = terrain.Paint;
        var edge = b - a;
        var outer = new Vector3(edge.Y, -edge.X, 0); if (outer.LengthSquared() < 1) return;
        outer = Vector3.Normalize(outer) * .8f;
        Vector3 P(float s, float t) => a + edge * s + lift * t + outer;
        View.Quad(P(0, .1f), P(1, .1f), P(1, .18f), P(0, .18f), m.Trim, 17);
        if (((x + 2 * y) % 5) == 0)
        {
            View.Quad(P(.23f, .25f), P(.76f, .25f), P(.76f, .70f), P(.23f, .70f), m.Vent, 18);
            View.Line(P(.17f, .71f), P(.82f, .71f), 0xc4b296);
        }
    }

    void RoofFitting(int x, int y, int layer, Vector3 origin, float z)
    {
        var m = terrain.Paint;
        if (x % 6 != 2 || y % 5 != 1 || terrain.Cell(x + 1, y, layer) != '#' || terrain.Cell(x, y + 1, layer) != '#') return;
        Vector3 lo = new(origin.X + 1, origin.Y + 1, z + 1);
        Box(lo, lo + new Vector3(11, 7, 3), m.Steel, m.Vent, 22);
        View.Line(lo + new Vector3(2, 7, 2), lo + new Vector3(2, 14, 2), 0x6a6561);
    }
    void Passage(V p, int layer)
    {
        bool entry = p["fromLayer"] == layer; if (!entry && p["toLayer"] != layer) return;
        var start = new Vector2(p[entry ? "x" : "destX"].Float, p[entry ? "y" : "destY"].Float);
        var end = new Vector2(p[entry ? "destX" : "x"].Float, p[entry ? "destY" : "y"].Float);
        if (Vector2.DistanceSquared(start, new(View.Center.X, View.Center.Y)) > 140000) return;
        var delta = end - start; if (delta.LengthSquared() < 1) return;
        Vector2 forward = Vector2.Normalize(delta), side = new(-forward.Y, forward.X);
        Vector3 P(float along, float across)
        {
            var v = start + forward * along + side * across;
            return new(v.X, v.Y, terrain.HeightAt(v.X, v.Y, layer) + 1.2f);
        }
        float half = Math.Clamp(p["halfWidth"].Float * .65f, 7, 15);
        for (int i = -12; i <= 12; i += 4)
        {
            View.Quad(P(i, -half), P(i, half), P(i + 1.5f, half), P(i + 1.5f, -half), terrain.Paint.Trim, 21);
        }
        foreach (int sign in new[] { -1, 1 })
        {
            for (int i = -12; i <= 12; i += 12) View.Line(P(i, sign * half), P(i, sign * half) + Vector3.UnitZ * 7, 0x645c4c);
            View.Line(P(-12, sign * half) + Vector3.UnitZ * 7, P(12, sign * half) + Vector3.UnitZ * 7, 0xd1ad70, 2);
        }
    }
}
