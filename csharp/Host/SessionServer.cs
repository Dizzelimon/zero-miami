using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
namespace ZeroMiami;

public sealed class SessionServer(string assets, bool lan, int port)
{
    readonly ConcurrentDictionary<string, MatchRoom> rooms = new();
    static readonly string[] Modes = { "competitive", "wingman", "hotline" };
    public async Task Run(bool browser)
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.Logging.SetMinimumLevel(LogLevel.Warning);
        builder.Services.AddRazorComponents().AddInteractiveServerComponents().AddHubOptions(o => o.MaximumReceiveMessageSize = 320_000);
        builder.Services.AddSingleton(this);
        var app = builder.Build();
        app.UseAntiforgery();
        app.MapRazorComponents<App>().AddInteractiveServerRenderMode();
        app.MapGet("/bridge.js", () => Results.Text(Rules.Resource("Web.bridge.js"), "text/javascript"));
        app.MapGet("/screen.css", () => Results.Text(Rules.Resource("Web.screen.css"), "text/css"));
        app.MapGet("/backdrop.webp", () => Results.Stream(typeof(Rules).Assembly.GetManifestResourceStream("ZeroMiami.backdrop.webp"), "image/webp"));
        app.MapGet("/assets/{pack}/{file}", (string pack, string file) =>
        {
            if (pack is not ("cs2-sounds" or "hm-music") || Path.GetFileName(file) != file || file.Contains('\\') || file.Contains(':')) return Results.NotFound();
            string mime = Path.GetExtension(file).ToLowerInvariant() switch { ".mp3" => "audio/mpeg", ".wav" => "audio/wav", ".ogg" => "audio/ogg", ".json" => "application/json", _ => null };
            string path = Path.Combine(assets, pack, file);
            return mime != null && File.Exists(path) ? Results.File(path, mime, enableRangeProcessing: true) : Results.NotFound();
        });
        app.MapGet("/music", () => Results.Json(Directory.Exists(Path.Combine(assets, "hm-music")) ? Directory.EnumerateFiles(Path.Combine(assets, "hm-music")).Where(f => Path.GetExtension(f) is ".mp3" or ".ogg" or ".wav").Select(Path.GetFileName) : Array.Empty<string>()));
        var url = $"http://127.0.0.1:{port}";
        app.Urls.Add(lan ? $"http://0.0.0.0:{port}" : url); await app.StartAsync();
        Console.WriteLine("ZERO MIAMI  " + url);
        if (lan) foreach (var addr in Dns.GetHostAddresses(Dns.GetHostName()).Where(a => a.AddressFamily == AddressFamily.InterNetwork)) Console.WriteLine($"LAN  http://{addr}:{port}");
        if (browser) try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch (Exception e) { Console.WriteLine(e.Message); }
        var stop = app.Lifetime.ApplicationStopping;
        var beacon = lan ? Beacon(stop) : Task.CompletedTask;
        await app.WaitForShutdownAsync(); await beacon;
    }
    async Task Beacon(CancellationToken stop)
    {
        using var udp = new UdpClient() { EnableBroadcast = true };
        try
        {
            while (!stop.IsCancellationRequested)
            {
                foreach (var room in rooms.Values.Where(r => r.Shared))
                {
                    byte[] beacon;
                    lock (room) beacon = JsonSerializer.SerializeToUtf8Bytes(new { type = "zero_miami_3d", code = room.Code, port, map = room.State["map"]["name"].Text, players = room.Count });
                    try { await udp.SendAsync(beacon, new IPEndPoint(IPAddress.Broadcast, 4175), stop); } catch (SocketException) { }
                }
                await Task.Delay(1500, stop);
            }
        }
        catch (OperationCanceledException) { }
    }
    public static async Task Discover()
    {
        using var udp = new UdpClient(4175); using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(4));
        var seen = new HashSet<string>();
        try
        {
            while (true)
            {
                var reply = await udp.ReceiveAsync(stop.Token);
                try
                {
                    var data = V.Parse(Encoding.UTF8.GetString(reply.Buffer)); if (data["type"] == "zero_miami_3d" && seen.Add(data["code"].Text))
                        Console.WriteLine($"http://{reply.RemoteEndPoint.Address}:{data["port"].Int}  {data["map"].Text}  {data["code"].Text}");
                }
                catch (JsonException) { }
            }
        }
        catch (OperationCanceledException) { }
        if (seen.Count == 0) Console.WriteLine("Комнаты не найдены");
    }
    async Task Simulate(MatchRoom room)
    {
        using var ticks = new PeriodicTimer(TimeSpan.FromMilliseconds(8));
        var clock = Stopwatch.StartNew(); double previous = 0, balance = 0;
        while (await ticks.WaitForNextTickAsync())
        {
            lock (room)
            {
                if (room.Count == 0) return;
                double now = clock.Elapsed.TotalSeconds; balance += Math.Min(.2, now - previous); previous = now;
                while (balance >= 1d / 60) { room.Tick(); balance -= 1d / 60; }
            }
        }
    }
    public bool Lan => lan;
    public (MatchRoom Room, Seat Seat) Join(string code, string name, string team, V config, bool shared)
    {
        code = code.Trim().ToUpperInvariant();
        name = name.Trim(); name = name.Length == 0 ? "Игрок" : name[..Math.Min(name.Length, 16)];
        if (code.Length == 0)
        {
            if (rooms.Count >= 32) throw new InvalidOperationException("Сервер заполнен");
            config.With("playerName", name).With("playerSide", team);
            var room = new MatchRoom(config, shared && lan, assets);
            var seat = room.Join(name, team);
            rooms[room.Code] = room;
            _ = Simulate(room);
            return (room, seat);
        }
        if (!rooms.TryGetValue(code, out var existing) || !existing.Shared) throw new InvalidOperationException("Комната не найдена");
        lock (existing)
        {
            if (existing.Count == 0) throw new InvalidOperationException("Комната закрыта");
            return (existing, existing.Join(name, team));
        }
    }
    public void Leave(MatchRoom room, Seat seat)
    {
        lock (room) { room.Leave(seat); if (room.Count == 0) rooms.TryRemove(room.Code, out _); }
    }
}
