using ZeroMiami;

string assetRoot = Environment.GetEnvironmentVariable("ZERO_MIAMI_ASSETS");
assetRoot ??= new[] { Path.Combine(Environment.CurrentDirectory, "assets"), Path.Combine(AppContext.BaseDirectory, "assets"), Path.GetFullPath("../assets") }.FirstOrDefault(Directory.Exists) ?? Path.Combine(AppContext.BaseDirectory, "assets");
if (args is ["--parity", var output]) { Parity.Write(output); return; }
if (args is ["--discover"]) { await SessionServer.Discover(); return; }
if (args is ["--import-texture", var map, var slot, var source]) { TextureImport.Copy(assetRoot, map, slot, source); return; }
if (args is ["--import-vpk", var mapId, var surface, var cli, var vpk, var entry]) { await TextureImport.FromVpk(assetRoot, mapId, surface, cli, vpk, entry); return; }
if (args.Length >= 3 && args[0] == "--capture")
{
    var m = Rules.getMapById(args[1]); if (m["id"] != args[1]) throw new ArgumentException("Неизвестная карта");
    var state = Rules.createGameState(V.Obj().With("mapId", args[1]));
    Rules.dispatchCommand(state, V.Obj().With("type", "START_MATCH").With("mapId", args[1]).With("playerSide", "T"));
    var player = state["player"];
    if (args.Length == 6) { player["x"] = int.Parse(args[3]); player["y"] = int.Parse(args[4]); player["layer"] = int.Parse(args[5]); }
    var ground = new Terrain(m, assetRoot);
    var scene = new Scene(ground); scene.Draw(state, player); File.WriteAllBytes(args[2], scene.View.Png()); return;
}
if (args.Contains("--self-test")) { Regression.Run(assetRoot); return; }
int port = 4174; int option = Array.IndexOf(args, "--port");
if (option >= 0 && (option + 1 == args.Length || !int.TryParse(args[option + 1], out port) || port is < 1 or > 65535)) throw new ArgumentException("Порт должен быть в диапазоне 1–65535");
await new SessionServer(assetRoot, args.Contains("--lan"), port).Run(!args.Contains("--no-browser"));
