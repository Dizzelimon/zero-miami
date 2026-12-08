using Microsoft.AspNetCore.Components;
using Microsoft.JSInterop;
using System.Text;
using System.Text.Json;
namespace ZeroMiami;

public partial class Game
{
    static readonly string[] tabs = ["Играть", "Инвентарь", "Сеть", "Редактор", "Настройки"];
    string page = tabs[0], map = "de_mirage", team = "CT", mode = "competitive", name = "Игрок", mask = "richard", difficulty = "normal", code = "", skin = "default", crosshair = "#91ffbc";
    string panel = "", error = "", chat = "";
    int pitch = 8, volume = 75, music = 20;
    readonly Dictionary<string,int> kills=new();
    V loadout = Rules.createDefaultLoadout(), hud = V.U;
    MatchRoom room; Seat seat;
    readonly Queue<string> chats = new();
    readonly HashSet<string> keys = new();
    readonly Queue<byte[]> replay = new();
    float mouseX = .53f, mouseY = .5f;
    bool firing, playingReplay;
    DotNetObjectReference<Game> reference;
    CancellationTokenSource life;
    protected override async Task OnAfterRenderAsync(bool first)
    {
        if (!first) return;
        reference = DotNetObjectReference.Create(this);
        string prefs = await JS.InvokeAsync<string>("zm.attach", reference);
        if (!string.IsNullOrEmpty(prefs))
        {
            try
            {
                var saved = V.Parse(prefs);
                if (Rules.Maps.Value.Any(m => m["id"] == saved["map"])) map = saved["map"].Text;
                if (saved["name"].Present) name = saved["name"].Text;
                if (saved["team"] == "T") team = "T";
                if (saved["mode"].Text is "competitive" or "hotline" or "wingman") mode = saved["mode"].Text;
                if (saved["skin"].Present) skin = saved["skin"].Text;
                if (saved["mask"].Present) mask = saved["mask"].Text;
                if (saved["difficulty"].Present) difficulty = saved["difficulty"].Text;
                loadout = Rules.normalizeLoadout(saved["loadout"]);
                if(saved["kills"].Present)foreach(var k in V.entries(saved["kills"]))kills[k[0].Text]=Math.Max(0,k[1].Int);
                volume = Math.Clamp(saved["volume"].Int, 0, 100); music = Math.Clamp(saved["music"].Int, 0, 100);
                pitch = Math.Clamp(saved["pitch"].Int, 3, 14);
                if (System.Text.RegularExpressions.Regex.IsMatch(saved["crosshair"].Text, "^#[a-fA-F0-9]{6}$")) crosshair = saved["crosshair"].Text;
                StateHasChanged();
            }
            catch (JsonException) { }
        }
    }
    Task Save() => JS.InvokeVoidAsync("zm.save", JsonSerializer.Serialize(new { map, team, mode, name, mask, difficulty, skin, volume, music, pitch, crosshair, kills, loadout = loadout.Plain() })).AsTask();
    async Task Join(bool shared)
    {
        if (room != null) return;
        try
        {
            await Save();
            var cfg = V.Obj().With("mapId", map).With("mode", mode).With("hotlineMask", mask).With("difficulty", difficulty).With("loadout", loadout);
            string edits = await JS.InvokeAsync<string>("zm.getMap", map);
            if (!string.IsNullOrEmpty(edits)) cfg.With("customMap", MapEdits.Apply(Rules.getMapById(map), edits));
            (room, seat) = Server.Join(shared ? code : "", name, team, cfg, shared);
            seat.Camera.View.Pitch(pitch);
            seat.Skin = skin;
            error = ""; panel = ""; hud = V.U; life = new(); StateHasChanged();
            await JS.InvokeVoidAsync("zm.audio", volume / 100f, music / 100f);
            _ = Frames(room, life.Token);
        }
        catch (Exception e) when (e is InvalidOperationException or ArgumentException or JsonException) { error = e.Message; }
    }
    async Task Frames(MatchRoom active, CancellationToken stop)
    {
        try
        {
            while (!stop.IsCancellationRequested && ReferenceEquals(room, active))
            {
                if (!playingReplay)
                {
                    (byte[] status, byte[] pixels) frame;
                    lock (active) frame = active.Frame(seat);
                    hud = V.Parse(Encoding.UTF8.GetString(frame.status));
                    foreach (var e in hud["events"]) if (e["type"] == "chat") { chats.Enqueue(e["line"].Text); while (chats.Count > 4) chats.Dequeue(); }
                    bool counted=false;
                    foreach(var e in hud["events"])if(e["ownKill"].Truth && e["weapon"].Present){
                        string weapon=e["weapon"].Text;kills[weapon]=kills.GetValueOrDefault(weapon)+1;counted=true;
                    }
                    if(counted)await Save();
                    replay.Enqueue(frame.pixels); while (replay.Count > 55) replay.Dequeue();
                    await JS.InvokeVoidAsync("zm.paint", stop, frame.pixels, hud["events"].Plain());
                    StateHasChanged();
                }
                await Task.Delay(32, stop);
            }
        }
        catch (OperationCanceledException) { }
        catch (JSDisconnectedException) { }
        catch (Exception e) { if (ReferenceEquals(room, active)) { error = "Матч остановлен: " + e.Message; Leave(); StateHasChanged(); } }
    }
    void Leave() { life?.Cancel(); if (room != null) Server.Leave(room, seat); room = null; seat = null; hud = V.U; panel = ""; keys.Clear(); firing = false; replay.Clear(); chats.Clear(); playingReplay = false; }
    public async ValueTask DisposeAsync()
    {
        Leave(); life?.Dispose();
        if (reference != null) try { await JS.InvokeVoidAsync("zm.detach"); } catch (JSDisconnectedException) { } catch (InvalidOperationException) { }
        reference?.Dispose();
    }
    void Send(V msg) { if (room != null) lock (room) room.Command(seat, msg); }
    void Cmd(string type, string key = null, string val = null)
    {
        var m = V.Obj().With("type", type); if (key != null) m.With(key, val); Send(m);
    }
    void Op(string op) => Send(V.Obj().With("op", op));
    void Close()
    {
        if (panel == "меню" && hud["paused"].Truth) Cmd("TOGGLE_PAUSE");
        panel = ""; keys.Clear(); firing = false; Input();
    }
    void Open(string which)
    {
        if (panel == which) { Close(); return; }
        panel = which; keys.Clear(); firing = false; Input();
        if (which == "меню" && room != null && !room.Shared && !hud["paused"].Truth) Cmd("TOGGLE_PAUSE");
    }
    void SubmitChat() { if (!string.IsNullOrWhiteSpace(chat)) Send(V.Obj().With("op", "chat").With("text", chat)); chat = ""; Close(); }
    static string Clock(int time) => TimeSpan.FromSeconds(Math.Clamp(time, 0, 3599)).ToString(@"m\:ss");
    static string WeaponName(V id) => Rules.CS2_WEAPONS[id]["name"].Present ? Rules.CS2_WEAPONS[id]["name"].Text : "Снаряжение";
    string Hint() => hud["lobby"].Truth ? "" : !hud["alive"].Truth ? "E · взять бота" : hud["phase"].Text switch
    {
        "buy" => "B · закупка     Пробел · закончить закупку",
        "round_end" => "Раунд окончен · Enter для продолжения",
        "match_end" => "Матч окончен · Esc для выхода",
        "planted" => "Бомба установлена · удерживай E для обезвреживания",
        _ => ""
    };
    IEnumerable<V> Shop()
    {
        var side = hud["team"];
        return Rules.getLoadoutWeaponIds(loadout, side).Select(id => Rules.CS2_WEAPONS[id])
            .Concat(Rules.GRENADE_LIST).Concat(Rules.EQUIPMENT_LIST)
            .Where(item => item["price"] > 0 && (item["side"] == side || item["side"] == "BOTH"));
    }
    void Input() => Send(V.Obj().With("op", "input").With("x", mouseX).With("y", mouseY).With("up", keys.Contains("KeyW"))
        .With("down", keys.Contains("KeyS")).With("left", keys.Contains("KeyA")).With("right", keys.Contains("KeyD"))
        .With("interact", keys.Contains("KeyE")).With("walk", keys.Contains("ShiftLeft") || keys.Contains("ShiftRight")).With("fire", firing));
    [JSInvokable]
    public void Pointer(float x, float y, bool fire)
    {
        if (room == null || panel.Length > 0) return; mouseX = x; mouseY = y; firing = fire; Input();
    }
    [JSInvokable]
    public async Task Key(string key, bool down)
    {
        if (room == null) return;
        if (key == "Blur") { keys.Clear(); firing = false; Input(); return; }
        if (!down) { keys.Remove(key); if (key == "Tab" && panel == "счёт") Close(); Input(); StateHasChanged(); return; }
        if (key == "Escape") { if (panel.Length > 0) Close(); else Open("меню"); }
        else if (key == "KeyB" && panel is "" or "закуп") { Open("закуп"); }
        else if (panel.Length > 0) return;
        else
        {
            keys.Add(key);
            switch (key)
            {
                case "KeyE": Cmd(hud["alive"].Truth ? "INTERACT_DOOR" : "TAKE_CONTROL_BOT"); Cmd("EXECUTE_DOWNED"); break;
                case "KeyR": Cmd("RELOAD"); break;
                case "KeyG": Cmd("DROP_ITEM"); break;
                case "KeyF": Cmd("PICKUP_ITEM"); break;
                case "RightMouse": Cmd("TOGGLE_ALT_FIRE"); break;
                case "WheelUp": case "WheelDown": Send(V.Obj().With("type", "CYCLE_WEAPON").With("dir", key == "WheelUp" ? -1 : 1)); break;
                case "Digit1": case "Digit2": case "Digit3": case "Digit4": case "Digit5": Cmd("SELECT_SLOT", "slot", new[] { "primary", "secondary", "melee", "grenade", "c4" }[key[^1] - '1']); break;
                case "Space": if (hud["phase"] == "buy") Cmd("SKIP_BUY"); break;
                case "Enter": if (hud["phase"] == "round_end") Cmd("NEXT_ROUND"); else Open("чат"); break;
                case "Tab": Open("счёт"); break;
                case "KeyZ": Cmd("RADIO_COMMAND", "radio", "FOLLOW"); break;
                case "KeyX": Cmd("RADIO_COMMAND", "radio", "HOLD"); break;
                case "F9":
                    if (!playingReplay) { playingReplay = true; try { foreach (var frame in replay.ToArray()) { if (room == null) break; await JS.InvokeVoidAsync("zm.paint", frame, Array.Empty<object>()); await Task.Delay(50); } } finally { playingReplay = false; } }
                    break;
            }
        }
        Input(); StateHasChanged();
    }
}
