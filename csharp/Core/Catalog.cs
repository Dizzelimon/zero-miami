using System.Reflection;
namespace ZeroMiami;

public static partial class Rules
{
    public static string Resource(string name)
    {
        var assembly = typeof(Rules).Assembly;
        using var stream = assembly.GetManifestResourceStream("ZeroMiami." + name) ?? throw new FileNotFoundException(name);
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }
    static readonly Lazy<V> Arsenal = new(() => V.Parse(Resource("Data.arsenal.json")));
    public static V CS2_EQUIPMENT => Arsenal.Value["CS2_EQUIPMENT"];
    public static V CS2_GRENADES => Arsenal.Value["CS2_GRENADES"];
    public static V CS2_WEAPONS => Arsenal.Value["CS2_WEAPONS"];
    public static V EQUIPMENT_LIST => Arsenal.Value["EQUIPMENT_LIST"];
    public static V GRENADE_LIST => Arsenal.Value["GRENADE_LIST"];
    public static V WEAPON_LIST => Arsenal.Value["WEAPON_LIST"];
    public static V BOT_DIFFICULTIES => Arsenal.Value["BOT_DIFFICULTIES"];
    public static V COMBAT_CONFIG => Arsenal.Value["COMBAT_CONFIG"];
    public static V CS2_LOADOUT_SLOTS => Arsenal.Value["CS2_LOADOUT_SLOTS"];
    public static V DEFAULT_CROSSHAIR => Arsenal.Value["DEFAULT_CROSSHAIR"];
    public static V DEFAULT_GAME_SETTINGS => Arsenal.Value["DEFAULT_GAME_SETTINGS"];
    public static V DEFAULT_KEYBINDS => Arsenal.Value["DEFAULT_KEYBINDS"];
    public static V ECONOMY_CONFIG => Arsenal.Value["ECONOMY_CONFIG"];
    public static V HOTLINE_MASKS => Arsenal.Value["HOTLINE_MASKS"];
    public static V MATCH_CONFIG => Arsenal.Value["MATCH_CONFIG"];
    public static V SOLID_TILE_NAMES => Arsenal.Value["SOLID_TILE_NAMES"];
    public static V TIMERS_CONFIG => Arsenal.Value["TIMERS_CONFIG"];
    public static V WEAPON_SKINS => Arsenal.Value["WEAPON_SKINS"];
    public static readonly Lazy<V> Maps = new(() =>
    {
        var maps = V.Parse(Resource("Data.maps.json"));
        foreach (var m in maps)
        {
            m["tiles"] = Decode(m["gridRows"]);
            m["lowerTiles"] = m["lowerGridRows"].Present ? Decode(m["lowerGridRows"]) : V.Null;
            // Publish immutable navigation caches before any room can see the shared map.
            getMapClearanceGrid(m, 0);
            if (m["lowerTiles"].Present) getMapClearanceGrid(m, 1);
        }
        return maps;
    });
    public static V Decode(V rows) => V.Arr(rows.Select(row => V.Arr(row.Text.Select(c => V.N(".#CDGVSH".IndexOf(c))).ToArray())).ToArray());
    public static V getMapById(V id) => Maps.Value.FirstOrDefault(m => m["id"] == id) ?? Maps.Value[0];
    public static V getSurfaceAt(V map, V x, V y, V layer)
    {
        if (getTileKind(map, Calc.floor(x / map["tileSize"]), Calc.floor(y / map["tileSize"]), layer) == 6) return map["surface"] == "metal" ? "metal" : "wood";
        return layer == 1 ? (map["id"] == "de_nuke" ? "metal" : "concrete") : map["surface"];
    }
    public static V getCalloutAt(V map, V x, V y, V layer = null)
    {
        int tx = (int)(x.Num / map["tileSize"].Num), ty = (int)(y.Num / map["tileSize"].Num);
        if (layer == 1 && map["id"] == "de_mirage" && tx >= 78) return "Паласы";
        if (layer == 1 && map["id"] == "de_inferno") return "Апартаменты";
        foreach (var c in map["callouts"].OrderByDescending(c => c["layer"].Present))
            if ((!c["layer"].Present || c["layer"] == (layer ?? V.N(0))) && tx >= c["x1"].Int && tx <= c["x2"].Int && ty >= c["y1"].Int && ty <= c["y2"].Int) return c["name"];
        return map["name"];
    }
}
