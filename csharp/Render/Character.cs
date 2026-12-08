using System.Numerics;
namespace ZeroMiami;

// Coordinates in this rig are forward, left and up. Feet follow the motion vector
// independently of the chest so backing up and strafing retain their own stride.
public sealed class Character
{
    readonly Raster raster;
    readonly Vector3 origin;
    readonly float sine, cosine;
    readonly int light;
    Character(Raster r, Vector3 position, float angle, int sun)
    {
        raster = r; origin = position; sine = MathF.Sin(angle); cosine = MathF.Cos(angle); light = sun;
    }

    Vertex Joint(float forward, float left, float up)
    {
        var p = origin + new Vector3(forward * cosine - left * sine, forward * sine + left * cosine, up);
        return raster.Project(p, actorLift: up * .36f);
    }

    void Ring(float f, float l, float z, float length, float width, float height, int color, float taper = 1)
    {
        const int sides = 8;
        Span<Vertex> low = stackalloc Vertex[sides], high = stackalloc Vertex[sides];
        for (int i = 0; i < sides; i++)
        {
            float a = (i + .5f) * MathF.Tau / sides, x = MathF.Cos(a) * length, y = MathF.Sin(a) * width;
            low[i] = Joint(f + x, l + y, z); high[i] = Joint(f + x * taper, l + y * taper, z + height);
        }
        var material = Material.Solid(color);
        for (int i = 0; i < sides; i++)
        {
            int j = (i + 1) % sides;
            float az = (i + 1) * MathF.Tau / sides;
            int diffuse = (int)(7 * MathF.Cos(az) * cosine - 6 * MathF.Sin(az) * sine);
            raster.Triangle(low[i], low[j], high[j], material, light - 8 + diffuse);
            raster.Triangle(low[i], high[j], high[i], material, light - 8 + diffuse);
            if (i >= 1 && i < sides - 1) raster.Triangle(high[0], high[i], high[j], material, light);
        }
    }

    public static void Draw(Raster r, Terrain terrain, V actor, int layer)
    {
        float x = actor["x"].Float, y = actor["y"].Float, z = terrain.HeightAt(x, y, layer);
        int sun = 10 + (int)(20 * terrain.Sun((int)x / terrain.Tile, (int)y / terrain.Tile, 12, layer));
        var rig = new Character(r, new(x, y, z + .6f), actor["angle"].Float, sun);
        bool ct = actor["team"] == "CT", hurt = actor["hitFlashTimer"] > 0;
        int dark = 0x252936, skin = hurt ? 0xcf756a : 0xe8ac84, cloth = ct ? 0x4e7182 : 0xe0d6ba;
        int vest = ct ? 0x384958 : 0x8d7051, cap = ct ? 0x667c83 : 0xd5a548;
        if (!actor["alive"].Truth) { rig.Ring(-4, 0, 0, 11, 5, 3, cloth); rig.Ring(6, 0, 0, 5, 4, 4, cap); return; }
        float phase = actor["gaitPhase"].Float, speed = actor["gaitSpeed"].Float;
        float step = MathF.Sin(phase) * speed, angle = actor["moveHeading"].Float - actor["angle"].Float;
        float bob = Math.Abs(MathF.Cos(phase)) * speed * 1.3f;
        rig.Ring(1, 1, 0, 11, 8, .1f, 0x514d47);
        for (int side = -1; side <= 1; side += 2)
        {
            float along = step * side * 6, f = along * MathF.Cos(angle), l = side * 3.8f + along * MathF.Sin(angle);
            float lift = Math.Max(0, MathF.Cos(phase) * side) * speed * 2;
            rig.Ring(f + 1, l, lift + 1, 5.2f, 2.9f, 2, ct ? 0x293542 : 0x9e4543);
            rig.Ring(f, l, lift + 3, 3.1f, 2.8f, 6, 0x343846);
            rig.Ring(f * .5f, l, 8, 3.7f, 3.2f, 5, ct ? 0x4f6068 : 0x494750);
        }
        float b = 12 + bob;
        rig.Ring(0, 0, b, 5.6f, 7, 3, dark);
        rig.Ring(0, 0, b + 3, 5.6f, 8.5f, 9, cloth, .95f);
        if (ct) rig.Ring(.5f, 0, b + 5, 5.8f, 7.7f, 5, vest);
        for (int i = -1; i <= 1; i++) rig.Ring(4.5f, i * 3.5f, b + 3, 2, 1.6f, 4, vest);
        float recoil = Math.Clamp(actor["recoilKick"].Float, 0, 2);
        bool reload = actor["animState"] == "reload";
        for (int side = -1; side <= 1; side += 2)
        {
            rig.Ring(1, side * 7.3f, b + 8, 4.1f, 3.3f, 3, cloth);
            rig.Ring(4.5f, side * 6.5f, b + 6, 4.6f, 2.3f, 3, ct ? vest : skin);
            rig.Ring(reload ? 6 : 8.5f, side * 4, b + 6.5f, 3.0f, 2.2f, 3, dark);
        }
        string slot = actor["activeSlot"].Text;
        float reach = reload ? 8 : 12 - recoil;
        int finish = actor["skinId"].Text switch { "asiimov" => 0xe7d6ba, "neon_rider" => 0xbb5798, "fade" => 0xda904e, "hyper_beast" => 0x50a39c, "printstream" => 0xd0d5d6, "hotline_pink" => 0xd14e90, _ => 0x30383e };
        if (slot == "grenade") rig.Ring(reach, 3, b + 7, 2.6f, 2.3f, 3, 0x889462);
        else
        {
            float length = slot switch { "primary" => 10, "melee" => 5, _ => 4.5f };
            rig.Ring(reach + length * .5f, 2, b + 8, length, 1.6f, 2.3f, slot == "melee" ? 0xa3b3b0 : finish);
            if (slot == "primary") rig.Ring(reach + length * 1.6f, 2, b + 9, 4, .9f, 1.1f, 0x646b69);
        }
        rig.Ring(0, 0, b + 11, 4.8f, 4.8f, 5, skin);
        rig.Ring(3.3f, 0, b + 14, 2.7f, 5.0f, 2.3f, 0x26343d);
        rig.Ring(4, -2.6f, b + 15, 1.6f, 1.8f, .8f, 0x809da4);
        int head = actor["maskId"].Truth ? 0xceae91 : cap;
        rig.Ring(-.8f, 0, b + 16, 5.4f, 5.3f, 3.5f, head, .82f);
        rig.Ring(ct ? 2.3f : -3.5f, 0, b + 17, 3.2f, 4.2f, 1.3f, head);
    }
}
