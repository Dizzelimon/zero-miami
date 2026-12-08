using System.Text.Json;
namespace ZeroMiami;

public static class Parity
{
    public static void Write(string file)
    {
        var runs = new List<object>();
        foreach (var (map, mode, side) in new[] { ("de_mirage", "competitive", "CT"), ("de_nuke", "wingman", "T"), ("cs_office", "hotline", "CT") })
        {
            var settings = V.Obj().With("mapId", map).With("mode", mode).With("playerSide", side);
            var state = Rules.createGameState(V.Obj().Merge(settings).With("rng", V.F(_ => .42)));
            var frames = new List<object>();
            void Capture() => frames.Add(Rules.createCompactNetSnapshot(state).Plain());
            foreach (var cmd in new[]{V.Obj().Merge(settings).With("type","START_MATCH"), V.Obj().With("type","BUY_ITEM").With("itemId","kevlar"),
                V.Obj().With("type","SKIP_BUY"), V.Obj().With("type","INPUT_STATE").With("input",V.Obj().With("right",true).With("fire",true).With("aimX",900).With("aimY",720))})
            {
                Rules.dispatchCommand(state, cmd); Rules.consumeEvents(state); Capture();
            }
            for (int i = 0; i < 90; i++) { Rules.stepSimulation(state, 1.0 / 60); Rules.consumeEvents(state); if (i is 0 or 5 or 59 or 89) Capture(); }
            runs.Add(frames);
        }
        File.WriteAllText(file, JsonSerializer.Serialize(runs));
    }
}
