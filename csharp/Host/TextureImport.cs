using System.Diagnostics;
using StbImageSharp;
namespace ZeroMiami;

public static class TextureImport
{
    public static void Copy(string root, string map, string slot, string file)
    {
        if (!Rules.Maps.Value.Any(m => m["id"] == map) || slot is not ("floor" or "wall" or "crate"))
            throw new ArgumentException("Укажи карту и поверхность floor, wall или crate");
        using var f = File.OpenRead(file); var image = ImageResult.FromStream(f, ColorComponents.RedGreenBlue);
        var pixels = new int[32 * 32];
        for (int y = 0; y < 32; y++) for (int x = 0; x < 32; x++)
            {
                long r = 0, g = 0, b = 0; int count = 0;
                int left = x * image.Width / 32, top = y * image.Height / 32;
                for (int j = top; j < Math.Max(top + 1, (y + 1) * image.Height / 32); j++) for (int i = left; i < Math.Max(left + 1, (x + 1) * image.Width / 32); i++)
                    {
                        int p = (j * image.Width + i) * 3; r += image.Data[p]; g += image.Data[p + 1]; b += image.Data[p + 2]; count++;
                    }
                pixels[y * 32 + x] = Ink.Quant(Ink.Rgb((int)(r / count), (int)(g / count), (int)(b / count)));
            }
        string target = Path.Combine(root, "cs2-materials", map, slot + ".png"); Directory.CreateDirectory(Path.GetDirectoryName(target));
        string tmp = target + "." + Guid.NewGuid() + ".tmp"; File.WriteAllBytes(tmp, PngCodec.Encode(32, 32, pixels)); File.Move(tmp, target, true); Console.WriteLine(target);
    }
    public static async Task FromVpk(string root, string map, string slot, string cli, string vpk, string entry)
    {
        if (!entry.EndsWith(".vtex_c", StringComparison.OrdinalIgnoreCase)) throw new ArgumentException("Нужен путь к цветовой текстуре .vtex_c внутри VPK");
        string work = Directory.CreateTempSubdirectory("zero-material-").FullName;
        try
        {
            var start = new ProcessStartInfo(cli) { UseShellExecute = false };
            foreach (var arg in new[] { "-i", vpk, "-f", entry, "-e", "vtex_c", "-d", "-o", work }) start.ArgumentList.Add(arg);
            using var process = Process.Start(start); await process.WaitForExitAsync();
            if (process.ExitCode != 0) throw new InvalidDataException("Source 2 Viewer завершился с ошибкой");
            var png = Directory.GetFiles(work, "*.png", SearchOption.AllDirectories);
            if (png.Length != 1) throw new InvalidDataException("Выбери одну цветовую текстуру, которая экспортируется в PNG");
            Copy(root, map, slot, png[0]);
        }
        finally { Directory.Delete(work, true); }
    }
}
