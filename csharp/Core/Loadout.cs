namespace ZeroMiami;

public static partial class Rules
{

    public static V createDefaultLoadout()
    {
        V @out = V.Obj().With("T", V.Obj()).With("CT", V.Obj());
        foreach (V side in V.Arr(V.S("T"), V.S("CT")))
        {
            foreach (V group in V.values(CS2_LOADOUT_SLOTS[side]))
            {
                foreach (V slot in group)
                {
                    @out[side][slot["key"]] = slot["defaultId"];
                }
            }
        }
        return @out;
    }

    public static V normalizeLoadout(V raw = null)
    {
        raw ??= V.U;
        V def = createDefaultLoadout();
        if ((V.B(!raw.Truth) || V.B(V.S(raw.TypeName) != V.S("object"))))
        {
            return def;
        }
        foreach (V side in V.Arr(V.S("T"), V.S("CT")))
        {
            V src = (raw[side] || V.Obj());
            foreach (V group in V.values(CS2_LOADOUT_SLOTS[side]))
            {
                foreach (V slot in group)
                {
                    V picked = src[slot["key"]];
                    def[side][slot["key"]] = (slot["options"].includes(picked) ? picked : slot["defaultId"]);
                }
            }
        }
        return def;
    }

    public static V getLoadoutWeaponIds(V loadout = null, V side = null, V category = null)
    {
        loadout ??= V.U;
        side ??= V.U;
        category ??= V.Null;
        V safe = normalizeLoadout(loadout);
        V s = (V.B(side == V.S("CT")) ? V.S("CT") : V.S("T"));
        V groups = (category ? V.Arr((CS2_LOADOUT_SLOTS[s][category] || V.Arr())) : V.values(CS2_LOADOUT_SLOTS[s]));
        V ids = V.Arr();
        V seen = V.Set();
        foreach (V group in groups)
        {
            foreach (V slot in group)
            {
                V id = (safe[s][slot["key"]] || slot["defaultId"]);
                if (V.B(!seen.has(id).Truth))
                {
                    seen.add(id);
                    ids.push(id);
                }
            }
        }
        return ids;
    }
}
