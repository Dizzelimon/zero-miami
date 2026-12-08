using System.Security.Cryptography;
using System.Numerics;
namespace ZeroMiami;

public static class Regression
{
    public static void Run(string assets)
    {
        string tmp = Path.GetTempFileName();
        try
        {
            Parity.Write(tmp);
            string hash = Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(tmp))).ToLowerInvariant();
            if (hash != "d7a8d8cfd4cf9ef0ff7a009949e196961c91635e3d98913727c7b5d8c41336a5") throw new Exception("Match regression: " + hash);
        }
        finally { File.Delete(tmp); }
        Console.WriteLine("24 deterministic match snapshots passed");
        foreach (var map in Rules.Maps.Value)
        {
            var state = Rules.createGameState(V.Obj().With("mapId", map["id"]));
            Rules.dispatchCommand(state, V.Obj().With("type", "START_MATCH").With("mapId", map["id"]));
            var terrain = new Terrain(map, assets); var scene = new Scene(terrain);
            for (int layer = 0; layer < terrain.Cells.Length; layer++)
            {
                var a = state["player"]; a["layer"] = layer;
                if (layer == 1) { var p = map["floorPortals"][0]; bool end = p["toLayer"] == 1; a["x"] = p[end ? "destX" : "x"]; a["y"] = p[end ? "destY" : "y"]; }
                scene.Draw(state, a);
                if (scene.View.Color.Distinct().Count() < 18) throw new Exception("Empty scene " + map["id"].Text);
                Vector3 p3 = scene.View.Center + new Vector3(13, -11, 5); var screen = scene.View.Project(p3); var world = scene.View.Aim(screen.X, screen.Y, p3.Z);
                if (Vector2.Distance(world, new(p3.X, p3.Y)) > .002) throw new Exception("Aim projection failed");
            }
            Console.WriteLine(map["id"].Text + " geometry, lighting and picking passed");
        }
    }
}
