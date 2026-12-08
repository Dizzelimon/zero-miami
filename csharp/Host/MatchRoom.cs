using System.Collections.Concurrent;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Text.Json;
namespace ZeroMiami;

public sealed class Seat
{
    public string ActorId;
    public bool Ready;
    public string Skin = "default";
    public long Cursor;
    public Scene Camera;
}

public sealed class MatchRoom
{
    static readonly ConcurrentDictionary<string, Lazy<Terrain>> terrainCache = new();
    readonly List<Seat> players = new();
    readonly Queue<(long seq, V data)> log = new();
    long sequence;
    public readonly string Code = Convert.ToHexString(RandomNumberGenerator.GetBytes(4));
    public readonly V State;
    public readonly Terrain Ground;
    public readonly bool Shared;
    public bool Lobby;
    public int Count => players.Count;
    public MatchRoom(V settings, bool shared, string assets)
    {
        Shared = Lobby = shared;
        State = Rules.createGameState(settings);
        Rules.dispatchCommand(State, V.Obj().Merge(settings).With("type", "START_MATCH"));
        if (settings["customMap"].Present) { State["map"] = settings["customMap"]; Rules.setupRound(State); }
        var map = State["map"];
        Ground = settings["customMap"].Present ? new Terrain(map, assets) : terrainCache.GetOrAdd(map["id"].Text, _ => new(() => new Terrain(map, assets))).Value;
    }
    public Seat Join(string name, string team)
    {
        V actor = players.Count == 0 ? State["player"] : State["actors"].OrderBy(a => a["team"].Text != team)
            .FirstOrDefault(a => a["id"] != State["controlledActorId"] && !players.Any(p => p.ActorId == a["id"].Text));
        if (actor is null) throw new InvalidOperationException("В комнате нет свободных мест");
        actor["name"] = name; actor["isHumanControlled"] = true;
        State["remotePlayers"][actor["id"]] = V.Obj().With("name", name).With("team", actor["team"]);
        State["remoteInputs"][actor["id"]] = Rules.createEmptyInput();
        Rules.ensureScoreboardEntry(State, actor)["name"] = name;
        var seat = new Seat { ActorId = actor["id"].Text, Camera = new Scene(Ground), Cursor = sequence };
        players.Add(seat); return seat;
    }
    public void Leave(Seat s)
    {
        players.Remove(s);
        State["remotePlayers"].delete(s.ActorId); State["remoteInputs"].delete(s.ActorId);
        var a = Actor(s); a["isHumanControlled"] = false;
        if (a["id"] == State["controlledActorId"]) Rules.dispatchCommand(State, V.Obj().With("type", "CLEAR_INPUT"));
    }
    V Actor(Seat seat) => State["actors"].FirstOrDefault(a => a["id"].Text == seat.ActorId) ?? State["player"];
    bool Host(Seat seat) => players.FirstOrDefault() == seat;
    void AddEvent(V e) { log.Enqueue((++sequence, e)); while (log.Count > 128) log.Dequeue(); }
    public void Tick()
    {
        if (!Lobby) Rules.stepSimulation(State, 1d / 60);
        foreach (var e in Rules.consumeEvents(State)) AddEvent(e);
    }
    public void Command(Seat seat, V msg)
    {
        string op = msg["op"].Text; var a = Actor(seat);
        if (op == "ready") { seat.Ready = !seat.Ready; return; }
        if (op == "start" && Host(seat) && players.Skip(1).All(p => p.Ready)) { Lobby = false; return; }
        if (op == "chat")
        {
            var line = msg["text"].Text.Trim(); if (line.Length > 0) AddEvent(V.Obj().With("type", "chat").With("line", a["name"].Text + " · " + line[..Math.Min(line.Length, 120)])); return;
        }
        if (Lobby) return;
        var cmd = V.Obj().With("actorId", seat.ActorId);
        if (op == "input")
        {
            var input = Rules.createEmptyInput();
            foreach (string key in new[] { "up", "down", "left", "right", "walk", "fire", "interact", "shiftLook" }) input[key] = msg[key].Truth;
            float nx = msg["x"].Float, ny = msg["y"].Float;
            if (!float.IsFinite(nx + ny)) return;
            var view = seat.Camera.View;
            var world = view.Aim(Math.Clamp(nx, 0, 1) * view.Width, Math.Clamp(ny, 0, 1) * view.Height, view.Center.Z);
            cmd.With("type", "INPUT_STATE").With("input", input.With("aimX", world.X).With("aimY", world.Y));
        }
        else
        {
            string type = msg["type"].Text;
            switch (type)
            {
                case "BUY_ITEM": if (!Rules.CS2_WEAPONS[msg["itemId"]].Present && !Rules.CS2_GRENADES[msg["itemId"]].Present && !Rules.CS2_EQUIPMENT[msg["itemId"]].Present) return; cmd.With("itemId", msg["itemId"]); break;
                case "SELECT_SLOT": cmd.With("slot", msg["slot"]); break;
                case "CYCLE_WEAPON": cmd.With("dir", msg["dir"].Int < 0 ? -1 : 1); break;
                case "RADIO_COMMAND": cmd.With("radio", msg["radio"]); break;
                case "NEXT_ROUND": case "SKIP_BUY": if (!Host(seat)) return; break;
                case "TAKE_CONTROL_BOT":
                    if (a["alive"].Truth) return;
                    if (!Shared) { Rules.dispatchCommand(State, cmd.With("type", type)); seat.ActorId = State["controlledActorId"].Text; return; }
                    var bot = State["actors"].FirstOrDefault(b => b["alive"].Truth && b["team"] == a["team"] && !b["isHumanControlled"].Truth);
                    if (bot is null) return;
                    var info = State["remotePlayers"][seat.ActorId]; State["remotePlayers"].delete(seat.ActorId); State["remoteInputs"].delete(seat.ActorId);
                    if (a["id"] == State["controlledActorId"]) State["controlledActorId"] = bot["id"];
                    seat.ActorId = bot["id"].Text; bot["name"] = info["name"]; bot["isHumanControlled"] = true;
                    State["remotePlayers"][seat.ActorId] = info; State["remoteInputs"][seat.ActorId] = Rules.createEmptyInput(); return;
                case "TOGGLE_PAUSE": if (Shared) return; break;
                case "RELOAD": case "TOGGLE_ALT_FIRE": case "INTERACT_DOOR": case "DROP_ITEM": case "PICKUP_ITEM": case "AUTOBUY": case "REBUY": case "EXECUTE_DOWNED": break;
                default: return;
            }
            cmd.With("type", type);
        }
        Rules.dispatchCommand(State, cmd);
    }
    public (byte[] status, byte[] pixels) Frame(Seat seat)
    {
        var a = Actor(seat); var w = Rules.getActorWeaponInstance(a);
        var camera = a["alive"].Truth ? a : State["actors"].FirstOrDefault(b => b["team"] == a["team"] && b["alive"].Truth) ?? a;
        a["skinId"] = seat.Skin;
        seat.Camera.Draw(State, camera);
        var events = log.Where(e => e.seq > seat.Cursor).Select(e =>
        {
            var v = e.data; float x = v["x"].Present ? v["x"].Float : a["x"].Float, y = v["y"].Present ? v["y"].Float : a["y"].Float;
            float dx = x - a["x"].Float, dy = y - a["y"].Float;
            bool blocked = (v["layer"].Present && a["layer"] != v["layer"]) || !Rules.hasLineOfSight(State["map"], V.Arr(), a["x"], a["y"], x, y, a["layer"], State["dynWorld"]).Truth;
            return new { type = v["type"].Text, ownKill=v["type"]=="kill"&&v["attackerId"]==a["id"], line = v["line"].Plain(), weapon = v["weaponId"].Plain(), surface = v["surface"].Plain(), sound = v["soundId"].Plain(), pan = Math.Clamp(dx / 250, -1, 1), gain = 1 / (1 + MathF.Sqrt(dx * dx + dy * dy) / 130), blocked };
        }).ToArray();
        seat.Cursor = sequence;
        var hud = new
        {
            code = Shared ? Code : "",
            host = Host(seat),
            lobby = Lobby,
            ready = seat.Ready,
            players = players.Select(p => new { name = Actor(p)["name"].Text, ready = p.Ready }),
            map = State["map"]["name"].Text,
            location = Rules.getCalloutAt(State["map"], camera["x"], camera["y"], camera["layer"]).Text,
            phase = State["phase"].Text,
            time = (int)Math.Ceiling((State["phase"] == "buy" ? State["buyTimer"] : State["phase"] == "planted" ? State["c4"]["timer"] : State["roundTimer"]).Num),
            round = State["roundNumber"].Int,
            score = State["score"].Plain(),
            alive = a["alive"].Truth,
            hp = a["hp"].Int,
            armor = a["armor"].Int,
            team = a["team"].Text,
            ammo = w["ammo"].Plain(),
            reserve = w["reserve"].Plain(),
            weapon = w["id"].Plain(),
            money = Rules.getActorCredits(State, a).Int,
            paused = State["paused"].Truth,
            board = Rules.getScoreboardSnapshot(State).Plain(),
            events,
            feed = State["killFeed"].Plain(),
            objective = State["c4"]["planted"].Truth,
            report = !a["alive"].Truth?V.entries(a["damageByAttacker"]).Select(row=>new{name=State["actors"].FirstOrDefault(b=>b["id"]==row[0])?["name"].Text??row[0].Text,damage=row[1].Int}).ToArray():null
        };
        return (JsonSerializer.SerializeToUtf8Bytes(hud), seat.Camera.View.Png());
    }
}
