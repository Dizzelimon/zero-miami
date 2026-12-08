using System.Numerics;
namespace ZeroMiami;

public sealed partial class Scene(Terrain terrain, int width = 512, int height = 288)
{
    public readonly Raster View = new(width, height);
    public Terrain Ground => terrain;

    public void Draw(V state, V viewer)
    {
        int layer = Math.Clamp(viewer["layer"].Int, 0, terrain.Cells.Length - 1);
        float cx = viewer["x"].Float, cy = viewer["y"].Float;
        View.Center = new(cx, cy, terrain.HeightAt(cx, cy, layer));
        View.Zoom = viewer["scoped"].Truth ? 2.0f : 1.24f;
        View.Clear();
        int tile = terrain.Tile, dx = (int)(View.Width / View.Zoom / 2 / tile) + 4, dy = (int)(View.Height / View.Zoom / 2 / tile) + 5;
        for (int y = Math.Max(0, (int)cy / tile - dy); y <= Math.Min(terrain.Height - 1, (int)cy / tile + dy); y++)
            for (int x = Math.Max(0, (int)cx / tile - dx); x <= Math.Min(terrain.Width - 1, (int)cx / tile + dx); x++)
                Cell(state, x, y, layer);
        foreach (var passage in state["map"]["floorPortals"]) Passage(passage, layer);
        foreach (var site in state["map"]["sites"]) if (site["layer"].Int == layer)
            {
                float x = site["x"].Float, y = site["y"].Float, r = site["radius"].Float * .52f;
                Vector3 P(float a, float b) => new(x + a, y + b, terrain.HeightAt(x + a, y + b, layer) + .8f);
                for (int i = 0; i < 16; i += 2)
                {
                    float a = i * MathF.Tau / 16, b = (i + 1) * MathF.Tau / 16;
                    View.Line(P(r * MathF.Cos(a), r * MathF.Sin(a)), P(r * MathF.Cos(b), r * MathF.Sin(b)), 0xb18954, 2);
                }
                var glyph = site["id"] == "A" ? new[] { (-8, 8), (0, -9), (8, 8), (4, 1), (-4, 1) } : new[] { (-6, 8), (-6, -8), (4, -8), (8, -4), (4, 0), (-6, 0), (5, 0), (8, 5), (4, 8), (-6, 8) };
                for (int i = 1; i < glyph.Length; i++) View.Line(P(glyph[i - 1].Item1, glyph[i - 1].Item2), P(glyph[i].Item1, glyph[i].Item2), 0xad5f41, 2);
            }
        foreach (var a in state["actors"])
        {
            if (a["layer"].Int != layer || Math.Abs(a["x"].Float - cx) > dx * tile || Math.Abs(a["y"].Float - cy) > dy * tile) continue;
            if (a["team"] != viewer["team"] && !Rules.hasLineOfSight(state["map"], state["smokes"], cx, cy, a["x"], a["y"], layer, state["dynWorld"]).Truth) continue;
            Character.Draw(View, terrain, a, layer);
        }
        foreach (string key in new[] { "bullets", "grenades", "hostages", "droppedItems", "fires" })
        {
            foreach (var item in state[key])
            {
                if (item["layer"].Int != layer || item["rescued"].Truth) continue;
                float x = item["x"].Float, y = item["y"].Float, z = terrain.HeightAt(x, y, layer);
                if (!float.IsFinite(x + y)) continue;
                if (key == "bullets")
                {
                    float a = item["angle"].Float; View.Line(new(x, y, z + 17), new(x - 8 * MathF.Cos(a), y - 8 * MathF.Sin(a), z + 17), 0xffd595);
                }
                else
                {
                    float size = key switch { "fires" => 9, "hostages" => 4, _ => 2 };
                    var m = Material.Solid(key switch { "fires" => 0xdd752d, "hostages" => 0xb59275, "grenades" => 0x627052, _ => 0x41434a });
                    Box(new(x - size, y - size, z), new(x + size, y + size, z + (key == "hostages" ? 17 : 4)), m, m, 26);
                }
            }
        }
        if (state["c4"]["planted"].Truth && state["c4"]["layer"].Int == layer)
        {
            var c = state["c4"]; float x = c["x"].Float, y = c["y"].Float, z = terrain.HeightAt(x, y, layer);
            Box(new(x - 4, y - 3, z), new(x + 4, y + 3, z + 4), terrain.Paint.Steel, Material.Solid(0xd36a42), 26);
        }
        Atmosphere(state, viewer, layer);
        Radar(state,viewer,layer);
    }

    void Cell(V state, int x, int y, int layer)
    {
        var mat = terrain.Paint; int tile = terrain.Tile; char k = terrain.Cell(x, y, layer);
        if (k is 'D' or 'G' or 'V' && Rules.getTileKind(state["map"], x, y, layer, state["dynWorld"]) == 0) k = '.';
        float px = x * tile, py = y * tile;
        Vector3 P(float u, float v) => new(px + u * tile, py + v * tile, terrain.HeightAt(px + u * tile, py + v * tile, layer));
        Vector3 a = P(0, 0), b = P(1, 0), c = P(1, 1), d = P(0, 1);
        int light = 8 + (int)(21 * terrain.Sun(x, y, 0, layer));
        View.Quad(a, b, c, d, k == 'S' ? mat.Stair : mat.Floor, light);
        float h = Terrain.Top(k);
        if (h <= 0) return;
        var wall = k switch { '#' => mat.Wall, 'C' => mat.Crate, 'G' => mat.Glass, 'D' => mat.Door, 'V' => mat.Vent, _ => mat.Steel };
        var top = k == '#' ? mat.Cap : wall;
        Vector3 lift = new(0, 0, h);
        int sun = 13 + (int)(16 * terrain.Sun(x, y, h, layer));
        if (k == '#')
        {
            View.Quad(a + lift, b + lift, c + lift, d + lift, top, sun - 5, 16, 16);
            RoofFitting(x, y, layer, a, Math.Max(a.Z, c.Z) + h);
            void Face(Vector3 p, Vector3 q, int nx, int ny, int shade)
            {
                if (terrain.Cell(nx, ny, layer) == '#') return;
                View.Quad(p, q, q + lift, p + lift, wall, sun - shade);
                var rim = lift * .86f;
                View.Quad(p + rim, q + rim, q + lift, p + lift, mat.Trim, sun - 3);
                View.Line(p + lift, q + lift, 0x9a8b76);
                Cornice(p, q, lift, x, y, layer);
            }
            Face(a, b, x, y - 1, 7); Face(b, c, x + 1, y, 8); Face(c, d, x, y + 1, 11); Face(d, a, x - 1, y, 4);
        }
        else
        {
            float z = terrain.Z(x, y, layer), inset = k == 'D' || k == 'G' ? 4 : 1;
            Box(new(px + inset, py + 1, z), new(px + tile - inset, py + tile - 1, z + h), wall, top, sun);
        }
    }
    void Box(Vector3 lo, Vector3 hi, Material side, Material lid, int light)
    {
        Vector3 a = lo, b = new(hi.X, lo.Y, lo.Z), c = new(hi.X, hi.Y, lo.Z), d = new(lo.X, hi.Y, lo.Z), h = new(0, 0, hi.Z - lo.Z);
        View.Quad(a, b, b + h, a + h, side, light - 2); View.Quad(b, c, c + h, b + h, side, light - 7);
        View.Quad(c, d, d + h, c + h, side, light - 11); View.Quad(d, a, a + h, d + h, side, light - 4);
        View.Quad(a + h, b + h, c + h, d + h, lid, light);
    }

    void Atmosphere(V state, V viewer, int layer)
    {
        // Integrate scattering between each visible surface and the camera.
        // The shadow field changes along the view ray, including above rooflines.
        var ray = View.ViewRay;
        var emitters=Emitters(state,layer);
        var smoke = state["smokes"].Where(s => s["layer"].Int == layer && s["clearTimer"] <= 0).ToArray();
        float flash = Math.Clamp(viewer["blindTimer"].Float, 0, 1);
        for (int y = 0; y < View.Height; y += 4) for (int x = 0; x < View.Width; x += 4)
            {
                int i = y * View.Width + x; float depth = View.Depth[i]; if (depth < -9999) continue;
                var p = View.Unproject(x + 1, y + 1, depth);
                float beam = 0;
                for (int n = 0; n < 5; n++)
                {
                    var q = p + ray * (4 + n * 9); int tx = (int)q.X / terrain.Tile, ty = (int)q.Y / terrain.Tile;
                    beam += terrain.Sun(tx, ty, q.Z - terrain.Z(tx, ty, layer), layer);
                }
                float localLight=0;
                foreach(var light in emitters){
                    float distance=Vector2.DistanceSquared(new(p.X,p.Y),light.position);
                    if(distance<light.radius*light.radius)localLight+=light.strength*(1-distance/(light.radius*light.radius));
                }
                float fog = 0;
                foreach (var s in smoke)
                {
                    float dx = p.X - s["x"].Float, dy = p.Y - s["y"].Float, r = s["radius"].Float;
                    float density = 1 - (dx * dx + dy * dy) / (r * r);
                    if (density > 0 && !s["bulletHoles"].Any(h => Vector2.DistanceSquared(new(p.X, p.Y), new(h["x"].Float, h["y"].Float)) < 100))
                        fog = Math.Max(fog, Math.Min(.96f, density * 1.7f) * Math.Clamp(s["ttl"].Float, 0, 1));
                }
                for (int j = y; j < Math.Min(View.Height, y + 4); j++) for (int k = x; k < Math.Min(View.Width, x + 4); k++)
                    {
                        int idx = j * View.Width + k; int color = View.Color[idx];
                        if (terrain.Overviews[layer] is { } overview && !terrain.HasFloorTexture)
                        {
                            var at = View.Unproject(k + .5f, j + .5f, View.Depth[idx]);
                            if (Math.Abs(at.Z - terrain.HeightAt(at.X, at.Y, layer)) < .8f)
                            {
                                int tint = overview.Sample(at.X / (terrain.Width * terrain.Tile), at.Y / (terrain.Height * terrain.Tile));
                                color = Ink.Mix(color, tint, .32f);
                            }
                        }
                        int c = Ink.Mix(color, 0xffddb2, .013f * beam);
                        if(localLight>0)c=Ink.Mix(c,0xffaf55,Math.Min(.6f,localLight));
                        if (fog > 0) c = Ink.Mix(c, 0xa3a4a1, fog);
                        if (flash > 0) c = Ink.Mix(c, 0xfff5dc, flash);
                        View.Color[idx] = c;
                    }
            }
    }
}
