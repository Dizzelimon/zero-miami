using System.Text.Json;
namespace ZeroMiami;
public record MapStroke(int X, int Y, int Layer, int Tool);
public static class MapEdits
{
    public static V Apply(V source, string changes)
    {
        var strokes = JsonSerializer.Deserialize<MapStroke[]>(changes) ?? Array.Empty<MapStroke>();
        if (strokes.Length > 4096) throw new ArgumentException("Карта содержит более 4096 правок");
        var map = V.Obj().Merge(source);
        foreach (string key in new[] { "tiles", "lowerTiles", "sites", "doors", "tSpawns", "ctSpawns", "floorPortals" })
            if (source[key].Present) map[key] = V.Parse(JsonSerializer.Serialize(source[key].Plain()));
        foreach (var s in strokes)
        {
            if (s.X <= 0 || s.Y <= 0 || s.X >= map["cols"].Int - 1 || s.Y >= map["rows"].Int - 1 || s.Layer is < 0 or > 1 || s.Tool is < 0 or > 11) throw new ArgumentException("Некорректная ячейка");
            var grid = map[s.Layer == 0 ? "tiles" : "lowerTiles"]; if (!grid.Present) throw new ArgumentException("Этаж отсутствует");
            int ts = map["tileSize"].Int; float x = (s.X + .5f) * ts, y = (s.Y + .5f) * ts;
            if (s.Tool < 8)
            {
                grid[s.Y][s.X] = s.Tool;
                var doors = map["doors"]; map["doors"] = V.Arr(doors.Where(d => d["tx"] != s.X || d["ty"] != s.Y || d["layer"] != s.Layer).ToArray());
                if (s.Tool == 3) map["doors"].push(V.Obj().With("id", $"door_{s.Layer}_{s.X}_{s.Y}").With("tx", s.X).With("ty", s.Y).With("x", x).With("y", y).With("layer", s.Layer).With("orientation", "h").With("material", "wood"));
            }
            else
            {
                var points = s.Tool switch { 8 => map["tSpawns"], 9 => map["ctSpawns"], _ => map["sites"] };
                var p = s.Tool < 10 ? points[0] : points.FirstOrDefault(b => b["id"] == (s.Tool == 10 ? "A" : "B"));
                if (p is null || !p.Present) continue;
                grid[s.Y][s.X] = 0; p["x"] = x; p["y"] = y; p["layer"] = s.Layer;
            }
        }
        map["editVersion"] = source["editVersion"].Int + 1;
        return map;
    }
}
