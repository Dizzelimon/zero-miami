namespace ZeroMiami;

public static partial class Rules
{
    static readonly V T_NAMES = V.Arr(V.S("Phoenix"), V.S("Viper"), V.S("Kobra"), V.S("Ashen"), V.S("Sable"));
    static readonly V CT_NAMES = V.Arr(V.S("Echo"), V.S("Vanguard"), V.S("Rook"), V.S("Atlas"), V.S("Kestrel"));
    static readonly V STARTER_PISTOLS = V.Set(V.Arr(V.S("glock18"), V.S("usps"), V.S("p2000")));

    public static V normalizePlayerName(V name = null)
    {
        name ??= V.U;
        V clean = V.AsText((name || V.S(""))).trim().replace("\\s+", V.S(" ")).slice(V.N(0), V.N(16));
        return (clean || V.S("PLAYER"));
    }

    public static V createWeaponInstance(V weaponId = null)
    {
        weaponId ??= V.U;
        V cfg = CS2_WEAPONS[weaponId];
        return V.Obj()
            .With("id", cfg["id"])
            .With("ammo", cfg["magSize"])
            .With("reserve", cfg["reserveMax"])
            .With("magSize", cfg["magSize"])
            .With("reloading", V.B(false))
            .With("reloadTimer", V.N(0))
            .With("cooldown", V.N(0))
            .With("silenced", V.AsBool(cfg["silenced"]))
            .With("burstMode", V.B(false));
    }

    public static V createEmptyInput()
    {
        return V.Obj()
            .With("up", V.B(false))
            .With("down", V.B(false))
            .With("left", V.B(false))
            .With("right", V.B(false))
            .With("walk", V.B(false))
            .With("fire", V.B(false))
            .With("interact", V.B(false))
            .With("reload", V.B(false))
            .With("shiftLook", V.B(false))
            .With("aimX", V.N(0))
            .With("aimY", V.N(0));
    }

    public static V createEmptyGrenades()
    {
        return V.Obj().With("smoke", V.N(0)).With("flashbang", V.N(0)).With("he", V.N(0)).With("molotov", V.N(0)).With("incendiary", V.N(0)).With("decoy", V.N(0));
    }

    public static V getDefaultPistolId(V team = null, V loadout = null)
    {
        team ??= V.U;
        loadout ??= V.Null;
        if (V.B(team == V.S("T")))
        {
            return V.S("glock18");
        }
        V ctStart = loadout["CT"]["starter"];
        return (V.B(ctStart == V.S("p2000")) ? V.S("p2000") : V.S("usps"));
    }

    public static V getOwnedGrenadeTypes(V actor = null)
    {
        actor ??= V.U;
        if ((V.B(!actor.Truth) || V.B(!actor["grenades"].Truth)))
        {
            return V.Arr();
        }
        V order = V.Arr(V.S("he"), V.S("flashbang"), V.S("smoke"), V.S("molotov"), V.S("incendiary"), V.S("decoy"));
        return order.filter(V.F(args19 => { V k = V.Arg(args19, 0); return V.B((actor["grenades"][k] || V.N(0)) > V.N(0)); }));
    }

    public static V canWeaponWallbangCrate(V cfg = null)
    {
        cfg ??= V.U;
        if (V.B(!cfg.Truth))
        {
            return V.B(false);
        }
        return ((V.B(cfg["category"] == V.S("rifles")) || V.B(cfg["modelStyle"]["kind"] == V.S("rifle"))) || V.B(cfg["modelStyle"]["kind"] == V.S("sniper")));
    }

    public static V computeSprayRecoilOffset(V cfg = null, V shotIndex = null, V inst = null)
    {
        cfg ??= V.U;
        shotIndex ??= V.U;
        inst ??= V.Null;
        if ((V.B(!cfg.Truth) || V.B(shotIndex <= V.N(0))))
        {
            return V.N(0);
        }
        V kind = (cfg["modelStyle"]["kind"] || V.S("rifle"));
        if ((((V.B(kind == V.S("sniper")) || V.B(kind == V.S("shotgun"))) || V.B(kind == V.S("knife"))) || V.B(kind == V.S("zeus"))))
        {
            return V.N(0);
        }
        V isSilenced = ((inst && V.B(V.S(inst["silenced"].TypeName) == V.S("boolean"))) ? inst["silenced"] : V.AsBool(cfg["silenced"]));
        if ((V.isArray(cfg["sprayPattern"]) && V.B(cfg["sprayPattern"]["length"] > V.N(0))))
        {
            V idx = Calc.min((cfg["sprayPattern"]["length"] - V.N(1)), shotIndex);
            V val = cfg["sprayPattern"][idx];
            return (val * (isSilenced ? V.N(0.82) : V.N(1.0)));
        }
        V baseKick = ((V.B(kind == V.S("pistol")) || V.B(kind == V.S("revolver"))) ? Calc.min(V.N(0.05), (shotIndex * V.N(0.011))) : (V.B(kind == V.S("smg")) ? Calc.min(V.N(0.11), (shotIndex * V.N(0.014))) : (V.B(kind == V.S("lmg")) ? Calc.min(V.N(0.12), (shotIndex * V.N(0.012))) : Calc.min(V.N(0.105), (shotIndex * V.N(0.015))))));
        if (V.B(shotIndex <= V.N(3)))
        {
            return (((V.B((shotIndex % V.N(2)) == V.N(0)) ? V.N(1) : (-V.N(1))) * baseKick) * V.N(0.55));
        }
        V sway = Calc.sin(((shotIndex - V.N(2)) * V.N(0.78)));
        V silencedFactor = (isSilenced ? V.N(0.76) : V.N(1.0));
        return ((sway * baseKick) * silencedFactor);
    }

    public static V ensureScoreboardEntry(V state = null, V actor = null)
    {
        state ??= V.U;
        actor ??= V.U;
        if (V.B(!state["scoreboardStats"][actor["id"]].Truth))
        {
            state["scoreboardStats"][actor["id"]] = V.Obj()
                .With("id", actor["id"])
                .With("name", actor["name"])
                .With("team", actor["team"])
                .With("isPlayer", V.AsBool(actor["isPlayer"]))
                .With("kills", V.N(0))
                .With("deaths", V.N(0))
                .With("assists", V.N(0));
        }
        else
        {
            state["scoreboardStats"][actor["id"]]["name"] = actor["name"];
            state["scoreboardStats"][actor["id"]]["team"] = actor["team"];
        }
        return state["scoreboardStats"][actor["id"]];
    }

    public static V createActor(V options0 = null)
    {
        options0 ??= V.U;
        V id = options0["id"];
        V name = options0["name"];
        V team = options0["team"];
        V isPlayer = options0["isPlayer"];
        V spawn = options0["spawn"];
        V economy = options0["economy"];
        V loadout = V.Default(options0["loadout"], () => V.Null);
        V rng = options0["rng"];
        V defaultPistol = getDefaultPistolId(team, loadout);
        V secId = (economy["secondary"] || defaultPistol);
        V primId = (economy["primary"] || V.Null);
        V variant = (V.B(team == V.S("T")) ? (V.B(rng.Call() < V.N(0.5)) ? V.S("t_ember") : V.S("t_saffron")) : (V.B(rng.Call() < V.N(0.5)) ? V.S("ct_tide") : V.S("ct_ion")));
        return V.Obj()
            .With("id", id)
            .With("name", name)
            .With("team", team)
            .With("isPlayer", isPlayer)
            .With("isHumanControlled", V.AsBool(isPlayer))
            .With("variant", variant)
            .With("x", spawn["x"])
            .With("y", spawn["y"])
            .With("layer", (spawn["layer"] || V.N(0)))
            .With("stunTimer", V.N(0))
            .With("downedTimer", V.N(0))
            .With("corpseVx", V.N(0))
            .With("corpseVy", V.N(0))
            .With("scoped", V.B(false))
            .With("stepAccum", V.N(0))
            .With("maskId", V.Null)
            .With("vx", V.N(0))
            .With("vy", V.N(0))
            .With("angle", (spawn["angle"] || V.N(0)))
            .With("hp", COMBAT_CONFIG["maxHp"])
            .With("maxHp", COMBAT_CONFIG["maxHp"])
            .With("armor", (economy["armor"] || V.N(0)))
            .With("maxArmor", COMBAT_CONFIG["maxArmor"])
            .With("helmet", V.AsBool(economy["helmet"]))
            .With("defuseKit", V.AsBool(economy["defuseKit"]))
            .With("radius", (isPlayer ? COMBAT_CONFIG["playerRadius"] : COMBAT_CONFIG["botRadius"]))
            .With("alive", V.B(true))
            .With("activeSlot", (primId ? V.S("primary") : V.S("secondary")))
            .With("weapons", V.Obj()
            .With("primary", (primId ? createWeaponInstance(primId) : V.Null))
            .With("secondary", createWeaponInstance(secId))
            .With("melee", createWeaponInstance(V.S("knife")))
            .With("zeus", (economy["zeus"] ? createWeaponInstance(V.S("zeus")) : V.Null)))
            .With("grenades", (economy["grenades"] ? V.Obj().Merge(economy["grenades"]) : createEmptyGrenades()))
            .With("activeGrenadeType", V.Null)
            .With("triggerReleased", V.B(true))
            .With("gaitPhase", V.N(0))
            .With("gaitSpeed", V.N(0))
            .With("moveHeading", V.N(0))
            .With("animState", V.S("idle"))
            .With("animTime", V.N(0))
            .With("fireAnimTimer", V.N(0))
            .With("hitFlashTimer", V.N(0))
            .With("recoilKick", V.N(0))
            .With("spreadBloom", V.N(0))
            .With("sprayShots", V.N(0))
            .With("sprayIdleTime", V.N(1.0))
            .With("recoilAngleOffset", V.N(0))
            .With("noiseTimer", V.N(0))
            .With("noiseX", spawn["x"])
            .With("noiseY", spawn["y"])
            .With("damageByAttacker", V.Obj())
            .With("aiState", V.S("patrol"))
            .With("patrol", V.Arr())
            .With("patrolIndex", V.N(0))
            .With("alertTimer", V.N(0))
            .With("blindTimer", V.N(0))
            .With("fireCooldown", V.N(0.25))
            .With("utilityCooldown", (V.N(1.6) + (rng.Call() * V.N(2.2))))
            .With("investigateTarget", V.Null)
            .With("investigateTimer", V.N(0))
            .With("flankTarget", V.Null)
            .With("flankTimer", V.N(0))
            .With("coverTarget", V.Null)
            .With("coverTimer", V.N(0))
            .With("postPlantSpot", V.Null)
            .With("postPlantAngle", V.N(0))
            .With("strafeDir", (V.B(rng.Call() < V.N(0.5)) ? (-V.N(1)) : V.N(1)))
            .With("strafeTimer", (V.N(0.7) + (rng.Call() * V.N(0.8))))
            .With("radarRevealTimer", V.N(0))
            .With("path", V.Arr())
            .With("pathIndex", V.N(0))
            .With("pathRecalcTimer", (rng.Call() * V.N(0.4)))
            .With("lastNavX", spawn["x"])
            .With("lastNavY", spawn["y"])
            .With("stuckTimer", V.N(0))
            .With("stuckCount", V.N(0))
            .With("targetSiteId", V.Null)
            .With("attackRoute", V.Null)
            .With("attackWaypointIdx", V.N(0))
            .With("radioOrder", V.Null)
            .With("tradeTarget", V.Null)
            .With("tradeTimer", V.N(0))
            .With("rallyTimer", V.N(0));
    }

    public static V createC4State()
    {
        return V.Obj()
            .With("carrierId", V.Null)
            .With("planted", V.B(false))
            .With("siteId", V.Null)
            .With("x", V.N(0))
            .With("y", V.N(0))
            .With("timer", TIMERS_CONFIG["c4Timer"])
            .With("beepAccum", V.N(0))
            .With("plantProgress", V.N(0))
            .With("plantingActorId", V.Null)
            .With("defuseProgress", V.N(0))
            .With("defusingActorId", V.Null)
            .With("plantBonusPaid", V.B(false))
            .With("tenSecTriggered", V.B(false));
    }

    public static V createHostagesForMap(V map = null)
    {
        map ??= V.U;
        if (((V.B(!map.Truth) || V.B(map["modeType"] != V.S("hostage"))) || V.B(!V.isArray(map["hostageSpawns"]).Truth)))
        {
            return V.Arr();
        }
        return map["hostageSpawns"].map(V.F(args20 =>
        {
            V h = V.Arg(args20, 0); return V.Obj()
            .With("id", h["id"])
            .With("name", h["name"])
            .With("x", h["x"])
            .With("y", h["y"])
            .With("rescued", V.B(false))
            .With("carrierId", V.Null)
            .With("pickupActorId", V.Null)
            .With("pickupProgress", V.N(0));
        }));
    }

    public static V cloneSnapshot(V obj = null)
    {
        obj ??= V.U;
        return V.Parse(V.JsonString(obj));
    }

    public static V emitEvent(V state = null, V type = null, V payload = null)
    {
        state ??= V.U;
        type ??= V.U;
        payload ??= V.Obj();
        state["events"].push(V.Obj().Merge(payload).With("type", type));
        return V.U;
    }

    public static V consumeEvents(V state = null)
    {
        state ??= V.U;
        if (V.B(state["events"]["length"] == V.N(0)))
        {
            return V.Arr();
        }
        V @out = state["events"].slice();
        state["events"]["length"] = V.N(0);
        return @out;
    }

    public static V getControlledActor(V state = null)
    {
        state ??= V.U;
        if ((state["controlledActorId"] && V.B(state["controlledActorId"] != V.S("player"))))
        {
            V controlled = state["actors"].find(V.F(args21 => { V a = V.Arg(args21, 0); return (V.B(a["id"] == state["controlledActorId"]) && a["alive"]); }));
            if (controlled)
            {
                return controlled;
            }
        }
        return state["player"];
    }

    public static V getSpectateTarget(V state = null)
    {
        state ??= V.U;
        V controlled = getControlledActor(state);
        if ((controlled && controlled["alive"]))
        {
            return controlled;
        }
        if (state["spectateActorId"])
        {
            V spec = state["actors"].find(V.F(args22 => { V a = V.Arg(args22, 0); return ((V.B(a["id"] == state["spectateActorId"]) && a["alive"]) && V.B(a["team"] == state["playerSide"])); }));
            if (spec)
            {
                return spec;
            }
        }
        V ally = state["actors"].find(V.F(args23 => { V a24 = V.Arg(args23, 0); return (a24["alive"] && V.B(a24["team"] == state["playerSide"])); }));
        if (ally)
        {
            state["spectateActorId"] = ally["id"];
            return ally;
        }
        V anyAlive = state["actors"].find(V.F(args25 => { V a26 = V.Arg(args25, 0); return a26["alive"]; }));
        return (anyAlive || state["player"]);
    }

    public static V getActorWeaponInstance(V actor = null)
    {
        actor ??= V.U;
        if (V.B(!actor.Truth))
        {
            return V.Null;
        }
        if (V.B(actor["activeSlot"] == V.S("c4")))
        {
            return actor["weapons"]["melee"];
        }
        return (((actor["weapons"][actor["activeSlot"]] || actor["weapons"]["primary"]) || actor["weapons"]["secondary"]) || actor["weapons"]["melee"]);
    }

    public static V getActiveWeaponState(V state = null)
    {
        state ??= V.U;
        return getActorWeaponInstance(getControlledActor(state));
    }

    public static V getActiveWeaponConfig(V state = null)
    {
        state ??= V.U;
        V inst = getActorWeaponInstance(getControlledActor(state));
        return CS2_WEAPONS[inst["id"]];
    }

    public static V getTotalGrenades(V grenades = null)
    {
        grenades ??= V.U;
        return ((((((grenades["smoke"] || V.N(0)) + (grenades["flashbang"] || V.N(0))) + (grenades["he"] || V.N(0))) + (grenades["molotov"] || V.N(0))) + (grenades["incendiary"] || V.N(0))) + (grenades["decoy"] || V.N(0)));
    }

    public static V getActorCredits(V state = null, V actor = null)
    {
        state ??= V.U;
        actor ??= V.U;
        if (V.B(V.S(actor["netCredits"].TypeName) == V.S("number")))
        {
            return actor["netCredits"];
        }
        if (V.B(actor["id"] == V.S("player")))
        {
            return state["economy"]["credits"];
        }
        V econ = findBotEconomy(state, actor);
        return (econ ? econ["credits"] : V.N(0));
    }

    public static V getScoreboardSnapshot(V state = null)
    {
        state ??= V.U;
        V makeTeamRows = V.F(args27 =>
        {
            V team = V.Arg(args27, 0); V list = state["actors"].filter(V.F(args29 => { V a30 = V.Arg(args29, 0); return V.B(a30["team"] == team); })).map(V.F(args28 =>
            {
                V a = V.Arg(args28, 0); V st = ensureScoreboardEntry(state, a);
                V wInst = getActorWeaponInstance(a);
                V wCfg = (wInst ? CS2_WEAPONS[wInst["id"]] : V.Null);
                return V.Obj()
                    .With("id", a["id"])
                    .With("name", a["name"])
                    .With("team", a["team"])
                    .With("isPlayer", V.B(a["id"] == V.S("player")))
                    .With("isHuman", V.AsBool(a["isHumanControlled"]))
                    .With("isBot", (V.B(!a["isPlayer"].Truth) && V.B(!a["isHumanControlled"].Truth)))
                    .With("isControlled", V.B(a["id"] == state["controlledActorId"]))
                    .With("alive", a["alive"])
                    .With("hp", a["hp"])
                    .With("kills", st["kills"])
                    .With("deaths", st["deaths"])
                    .With("assists", st["assists"])
                    .With("credits", getActorCredits(state, a))
                    .With("hasC4", ((V.B(state["map"]["modeType"] != V.S("hostage")) && V.B(!state["c4"]["planted"].Truth)) && V.B(state["c4"]["carrierId"] == a["id"])))
                    .With("hasDefuseKit", V.AsBool(a["defuseKit"]))
                    .With("weapon", (wCfg ? wCfg["shortName"] : V.S("")))
                    .With("ping", (a["isHumanControlled"] ? V.Coalesce(state["netPingMs"], () => V.N(8)) : V.N(0)));
            }));
            list.sort(V.F(args31 => { V a32 = V.Arg(args31, 0); V b = V.Arg(args31, 1); return (((b["kills"] - a32["kills"]) || (b["assists"] - a32["assists"])) || (a32["deaths"] - b["deaths"])); }));
            return list;
        });
        return V.Obj()
            .With("mapName", state["map"]["name"])
            .With("mapId", state["map"]["id"])
            .With("roundNumber", state["roundNumber"])
            .With("score", V.Obj().Merge(state["score"]))
            .With("T", makeTeamRows.Call(V.S("T")))
            .With("CT", makeTeamRows.Call(V.S("CT")));
    }

    public static V initRoundActors(V state = null)
    {
        state ??= V.U;
        V map = state["map"];
        V playerSide = state["playerSide"];
        V enemySide = (V.B(playerSide == V.S("T")) ? V.S("CT") : V.S("T"));
        V tSpawns = map["tSpawns"];
        V ctSpawns = map["ctSpawns"];
        V pSpawns = (V.B(playerSide == V.S("T")) ? tSpawns : ctSpawns);
        V eSpawns = (V.B(enemySide == V.S("T")) ? tSpawns : ctSpawns);
        V player = createActor(V.Obj()
            .With("id", V.S("player"))
            .With("name", normalizePlayerName(state["playerName"]))
            .With("team", playerSide)
            .With("isPlayer", V.B(true))
            .With("spawn", pSpawns[V.N(0)])
            .With("economy", state["economy"])
            .With("loadout", state["loadout"])
            .With("rng", state["rng"]));
        player["variant"] = (V.B(playerSide == V.S("T")) ? V.S("t_ember") : V.S("ct_tide"));
        if (V.B(state["mode"] == V.S("hotline")))
        {
            player["maskId"] = (state["hotlineMask"] || V.S("richard"));
        }
        V isWingman = V.B(state["mode"] == V.S("wingman"));
        V teamCap = (isWingman ? MATCH_CONFIG["wingmanTeamSize"] : MATCH_CONFIG["teamSize"]);
        V allies = V.Arr();
        if (((V.B(state["mode"] == V.S("competitive")) || V.B(state["mode"] == V.S("wingman"))) || V.B(state["mode"] == V.S("hotline"))))
        {
            for (V i = V.N(1); V.B(i < teamCap); i += V.N(1))
            {
                V botEcon = state["botEconomies"][playerSide][i];
                V ally = createActor(V.Obj()
                    .With("id", V.S("ally_" + i.Text + ""))
                    .With("name", ((V.B(playerSide == V.S("T")) ? T_NAMES[i] : CT_NAMES[i]) || V.S("Ally " + i.Text + "")))
                    .With("team", playerSide)
                    .With("isPlayer", V.B(false))
                    .With("spawn", pSpawns[(i % pSpawns["length"])])
                    .With("economy", botEcon)
                    .With("rng", state["rng"]));
                V patrols = (V.B(playerSide == V.S("T")) ? map["tPatrols"] : map["ctPatrols"]);
                ally["patrol"] = (patrols[(i % patrols["length"])] || V.Arr(pSpawns[i])).map(V.F(args33 => { V pt = V.Arg(args33, 0); return V.Obj().Merge(pt); }));
                ally["patrolIndex"] = Calc.min((ally["patrol"]["length"] - V.N(1)), V.N(1));
                allies.push(ally);
            }
        }
        V enemyCount = (isWingman ? MATCH_CONFIG["wingmanTeamSize"] : ((V.B(state["mode"] == V.S("solo")) || V.B(state["mode"] == V.S("practice"))) ? V.N(4) : MATCH_CONFIG["teamSize"]));
        V enemies = V.Arr();
        for (V i34 = V.N(0); V.B(i34 < enemyCount); i34 += V.N(1))
        {
            V botEcon35 = state["botEconomies"][enemySide][i34];
            V enemy = createActor(V.Obj()
                .With("id", V.S("enemy_" + i34.Text + ""))
                .With("name", ((V.B(enemySide == V.S("T")) ? T_NAMES[i34] : CT_NAMES[i34]) || V.S("Bot " + (i34 + V.N(1)).Text + "")))
                .With("team", enemySide)
                .With("isPlayer", V.B(false))
                .With("spawn", eSpawns[(i34 % eSpawns["length"])])
                .With("economy", botEcon35)
                .With("rng", state["rng"]));
            V patrols36 = (V.B(enemySide == V.S("T")) ? map["tPatrols"] : map["ctPatrols"]);
            enemy["patrol"] = (patrols36[(i34 % patrols36["length"])] || V.Arr(eSpawns[i34])).map(V.F(args37 => { V pt38 = V.Arg(args37, 0); return V.Obj().Merge(pt38); }));
            enemy["patrolIndex"] = Calc.min((enemy["patrol"]["length"] - V.N(1)), V.N(1));
            enemies.push(enemy);
        }
        state["player"] = player;
        state["controlledActorId"] = V.S("player");
        state["spectateActorId"] = V.Null;
        state["actors"] = V.Arr().Append(player).Extend(allies).Extend(enemies);
        state["bots"] = V.Arr().Extend(allies).Extend(enemies);
        state["dynWorld"] = V.Obj().With("openDoors", V.Set()).With("brokenTiles", V.Set());
        state["doors"] = (map["doors"] || V.Arr()).map(V.F(args39 => { V d = V.Arg(args39, 0); return V.Obj().Merge(d).With("open", V.B(false)).With("kickCooldown", V.N(0)); }));
        state["soundRipples"] = V.Arr();
        foreach (V a in state["actors"])
        {
            ensureScoreboardEntry(state, a);
            if ((state["remotePlayers"] && state["remotePlayers"][a["id"]]))
            {
                a["isHumanControlled"] = V.B(true);
                a["name"] = normalizePlayerName((state["remotePlayers"][a["id"]]["name"] || a["name"]));
                ensureScoreboardEntry(state, a);
            }
        }
        state["activeWingmanSiteId"] = ((isWingman && V.B(map["modeType"] != V.S("hostage"))) ? (map["wingmanSite"] || V.S("A")) : V.Null);
        V tActors = state["actors"].filter(V.F(args40 => { V a41 = V.Arg(args40, 0); return V.B(a41["team"] == V.S("T")); }));
        V chosenSiteId = (state["activeWingmanSiteId"] || (V.B(state["rng"].Call() < V.N(0.52)) ? V.S("A") : V.S("B")));
        V routes = (map["attackRoutes"][chosenSiteId] || V.Arr());
        tActors.forEach(V.F(args42 =>
        {
            V tActor = V.Arg(args42, 0); V idx = V.Arg(args42, 1); if ((V.B(!tActor["isHumanControlled"].Truth) && V.B(routes["length"] > V.N(0))))
            {
                tActor["targetSiteId"] = chosenSiteId;
                tActor["attackRoute"] = routes[(idx % routes["length"])].map(V.F(args43 => { V p = V.Arg(args43, 0); return V.Obj().Merge(p); }));
                tActor["attackWaypointIdx"] = Calc.min((tActor["attackRoute"]["length"] - V.N(1)), V.N(1));
                tActor["rallyTimer"] = (V.B(state["mode"] == V.S("competitive")) ? V.N(1.4) : V.N(0));
            }
            return V.U;
        }));
        state["c4"] = createC4State();
        state["droppedItems"] = V.Arr();
        state["hostages"] = createHostagesForMap(map);
        state["lockTargetId"] = V.Null;
        state["teamPing"] = V.Null;
        state["playerRoundKills"] = V.N(0);
        state["playerRoundDamage"] = V.N(0);
        state["playerRoundHeadshots"] = V.N(0);
        state["damageGiven"] = V.Obj();
        state["damageTaken"] = V.Obj();
        state["playerMultiKill"] = V.Obj().With("count", V.N(0)).With("timer", V.N(0));
        state["hotlineScore"] = V.N(0);
        state["hotlineMaxCombo"] = V.N(0);
        state["hotlineDamageTaken"] = V.N(0);
        state["hotlineRank"] = V.Null;
        if (V.B(map["modeType"] != V.S("hostage")))
        {
            if (V.B(playerSide == V.S("T")))
            {
                state["c4"]["carrierId"] = player["id"];
            }
            else
            {
                if (V.B(tActors["length"] > V.N(0)))
                {
                    state["c4"]["carrierId"] = tActors[V.N(0)]["id"];
                }
            }
        }
        planTeamEconomy(state);
        autoBuyForBots(state);
        return V.U;
    }

    public static V planTeamEconomy(V state = null)
    {
        state ??= V.U;
        state["teamBuyPlan"] = V.Obj().With("T", V.S("full")).With("CT", V.S("full"));
        V isPistolRound = (V.B(state["roundNumber"] == V.N(1)) || (state["halftimeDone"] && V.B(state["roundNumber"] == (MATCH_CONFIG["halftimeRound"] + V.N(1)))));
        if (isPistolRound)
        {
            state["teamBuyPlan"]["T"] = V.S("pistol");
            state["teamBuyPlan"]["CT"] = V.S("pistol");
            return V.U;
        }
        foreach (V team in V.Arr(V.S("T"), V.S("CT")))
        {
            V teamActors = state["actors"].filter(V.F(args44 => { V a = V.Arg(args44, 0); return V.B(a["team"] == team); }));
            if (V.B(teamActors["length"] == V.N(0)))
            {
                continue;
            }
            V sum = V.N(0);
            foreach (V a45 in teamActors)
            {
                sum += getActorCredits(state, a45);
            }
            V avg = (sum / teamActors["length"]);
            if ((V.B(avg < V.N(2200)) && V.B(state["lossStreak"][team] < V.N(3))))
            {
                state["teamBuyPlan"][team] = V.S("eco");
            }
            else
            {
                if (V.B(avg < V.N(3700)))
                {
                    state["teamBuyPlan"][team] = V.S("force");
                }
                else
                {
                    state["teamBuyPlan"][team] = V.S("full");
                }
            }
        }
        return V.U;
    }

    public static V autoBuyForBots(V state = null)
    {
        state ??= V.U;
        V diff = (BOT_DIFFICULTIES[state["difficulty"]] || BOT_DIFFICULTIES["normal"]);
        foreach (V bot in state["bots"])
        {
            if (bot["isHumanControlled"])
            {
                continue;
            }
            V econ = findBotEconomy(state, bot);
            if (V.B(!econ.Truth))
            {
                continue;
            }
            V buyPlan = ((state["teamBuyPlan"] && state["teamBuyPlan"][bot["team"]]) || V.S("full"));
            if (V.B(buyPlan == V.S("pistol")))
            {
                if ((V.B(econ["credits"] >= V.N(650)) && V.B(!econ["armor"].Truth)))
                {
                    econ["credits"] -= V.N(650);
                    econ["armor"] = V.N(100);
                    bot["armor"] = V.N(100);
                }
                else
                {
                    if (V.B(econ["credits"] >= V.N(500)))
                    {
                        if (((V.B(state["rng"].Call() < (V.N(0.45) * diff["utilityMult"])) && V.B((econ["grenades"]["smoke"] || V.N(0)) < V.N(1))) && V.B(econ["credits"] >= V.N(300))))
                        {
                            econ["credits"] -= V.N(300);
                            econ["grenades"]["smoke"] = V.N(1);
                            bot["grenades"]["smoke"] = V.N(1);
                        }
                        if (((V.B(state["rng"].Call() < (V.N(0.5) * diff["utilityMult"])) && V.B((econ["grenades"]["flashbang"] || V.N(0)) < V.N(1))) && V.B(econ["credits"] >= V.N(200))))
                        {
                            econ["credits"] -= V.N(200);
                            econ["grenades"]["flashbang"] = V.N(1);
                            bot["grenades"]["flashbang"] = V.N(1);
                        }
                    }
                }
                continue;
            }
            if (V.B(buyPlan == V.S("eco")))
            {
                if (((V.B(econ["credits"] >= V.N(2300)) && V.B(!econ["primary"].Truth)) && V.B(state["rng"].Call() < V.N(0.4))))
                {
                    econ["credits"] -= V.N(300);
                    econ["secondary"] = V.S("p250");
                    bot["weapons"]["secondary"] = createWeaponInstance(V.S("p250"));
                }
                continue;
            }
            if ((V.B(!econ["armor"].Truth) && V.B(econ["credits"] >= V.N(1000))))
            {
                econ["credits"] -= V.N(1000);
                econ["armor"] = V.N(100);
                econ["helmet"] = V.B(true);
                bot["armor"] = V.N(100);
                bot["helmet"] = V.B(true);
            }
            if (V.B(!econ["primary"].Truth))
            {
                V pool = (V.B(bot["team"] == V.S("T")) ? (V.B(buyPlan == V.S("force")) ? V.Arr(V.Obj()
                    .With("id", V.S("galil"))
                    .With("price", V.N(1800)), V.Obj()
                    .With("id", V.S("mac10"))
                    .With("price", V.N(1050)), V.Obj()
                    .With("id", V.S("mp7"))
                    .With("price", V.N(1500))) : V.Arr(V.Obj()
                    .With("id", V.S("ak47"))
                    .With("price", V.N(2700)), V.Obj()
                    .With("id", V.S("galil"))
                    .With("price", V.N(1800)), V.Obj()
                    .With("id", V.S("mac10"))
                    .With("price", V.N(1050)))) : (V.B(buyPlan == V.S("force")) ? V.Arr(V.Obj()
                    .With("id", V.S("famas"))
                    .With("price", V.N(2050)), V.Obj()
                    .With("id", V.S("mp9"))
                    .With("price", V.N(1250)), V.Obj()
                    .With("id", V.S("ump45"))
                    .With("price", V.N(1200))) : V.Arr(V.Obj()
                    .With("id", V.S("m4a4"))
                    .With("price", V.N(3000)), V.Obj()
                    .With("id", V.S("famas"))
                    .With("price", V.N(2050)), V.Obj()
                    .With("id", V.S("mp9"))
                    .With("price", V.N(1250)))));
                if (((V.B(buyPlan == V.S("full")) && V.B(econ["credits"] >= V.N(4750))) && V.B(state["rng"].Call() < V.N(0.18))))
                {
                    econ["credits"] -= V.N(4750);
                    econ["primary"] = V.S("awp");
                }
                else
                {
                    foreach (V item in pool)
                    {
                        if (V.B(econ["credits"] >= item["price"]))
                        {
                            econ["credits"] -= item["price"];
                            econ["primary"] = item["id"];
                            break;
                        }
                    }
                }
                if (econ["primary"])
                {
                    bot["weapons"]["primary"] = createWeaponInstance(econ["primary"]);
                    bot["activeSlot"] = V.S("primary");
                }
            }
            if ((((V.B(bot["team"] == V.S("CT")) && V.B(!econ["defuseKit"].Truth)) && V.B(econ["credits"] >= V.N(400))) && V.B(state["rng"].Call() < V.N(0.55))))
            {
                econ["credits"] -= V.N(400);
                econ["defuseKit"] = V.B(true);
                bot["defuseKit"] = V.B(true);
            }
            if ((((V.B((bot["grenades"]["smoke"] || V.N(0)) < V.N(1)) && V.B(econ["credits"] >= V.N(300))) && V.B(getTotalGrenades(bot["grenades"]) < ECONOMY_CONFIG["maxGrenadesTotal"])) && V.B(state["rng"].Call() < (V.N(0.8) * diff["utilityMult"]))))
            {
                econ["credits"] -= V.N(300);
                econ["grenades"]["smoke"] = V.N(1);
                bot["grenades"]["smoke"] = V.N(1);
            }
            if ((((V.B((bot["grenades"]["flashbang"] || V.N(0)) < V.N(1)) && V.B(econ["credits"] >= V.N(200))) && V.B(getTotalGrenades(bot["grenades"]) < ECONOMY_CONFIG["maxGrenadesTotal"])) && V.B(state["rng"].Call() < (V.N(0.85) * diff["utilityMult"]))))
            {
                econ["credits"] -= V.N(200);
                econ["grenades"]["flashbang"] = V.N(1);
                bot["grenades"]["flashbang"] = V.N(1);
            }
            V fireKey = (V.B(bot["team"] == V.S("T")) ? V.S("molotov") : V.S("incendiary"));
            V firePrice = CS2_GRENADES[fireKey]["price"];
            if ((((V.B((bot["grenades"][fireKey] || V.N(0)) < V.N(1)) && V.B(econ["credits"] >= firePrice)) && V.B(getTotalGrenades(bot["grenades"]) < ECONOMY_CONFIG["maxGrenadesTotal"])) && V.B(state["rng"].Call() < (V.N(0.65) * diff["utilityMult"]))))
            {
                econ["credits"] -= firePrice;
                econ["grenades"][fireKey] = V.N(1);
                bot["grenades"][fireKey] = V.N(1);
            }
        }
        return V.U;
    }

    public static V findBotEconomy(V state = null, V bot = null)
    {
        state ??= V.U;
        bot ??= V.U;
        V list = state["botEconomies"][bot["team"]];
        if (V.B(!list.Truth))
        {
            return V.Null;
        }
        V idx = V.AsNumber(bot["id"].split(V.S("_"))[V.N(1)]);
        return (V.Finite(idx) ? list[idx] : V.Null);
    }

    public static V createInitialBotEconomies()
    {
        V makeTeam = V.F(args46 =>
        {
            return V.from(V.Obj()
            .With("length", MATCH_CONFIG["teamSize"]), V.F(args47 =>
            {
                return V.Obj()
            .With("credits", ECONOMY_CONFIG["startCredits"])
            .With("primary", V.Null)
            .With("secondary", V.Null)
            .With("armor", V.N(0))
            .With("helmet", V.B(false))
            .With("defuseKit", V.B(false))
            .With("zeus", V.B(false))
            .With("grenades", createEmptyGrenades());
            }));
        });
        return V.Obj().With("T", makeTeam.Call()).With("CT", makeTeam.Call());
    }

    public static V createGameState(V options0 = null)
    {
        options0 ??= V.Obj();
        V map = V.Default(options0["map"], () => V.Null);
        V mapId = V.Default(options0["mapId"], () => V.S("de_dust2"));
        V playerSide = V.Default(options0["playerSide"], () => V.S("T"));
        V playerName = V.Default(options0["playerName"], () => V.S("PLAYER"));
        V mode = V.Default(options0["mode"], () => V.S("competitive"));
        V difficulty = V.Default(options0["difficulty"], () => V.S("normal"));
        V hotlineMask = V.Default(options0["hotlineMask"], () => V.S("richard"));
        V loadout = V.Default(options0["loadout"], () => V.Null);
        V rng = V.Default(options0["rng"], () => V.F(_ => V.N(Random.Shared.NextDouble())));
        V resolvedMap = (map || getMapById(mapId));
        V side = (V.B(playerSide == V.S("CT")) ? V.S("CT") : V.S("T"));
        V resolvedLoadout = normalizeLoadout((loadout || createDefaultLoadout()));
        V economy = V.Obj()
            .With("credits", (V.B(mode == V.S("hotline")) ? ECONOMY_CONFIG["hotlineStartCredits"] : ECONOMY_CONFIG["startCredits"]))
            .With("primary", V.Null)
            .With("secondary", getDefaultPistolId(side, resolvedLoadout))
            .With("armor", V.N(0))
            .With("helmet", V.B(false))
            .With("defuseKit", V.B(false))
            .With("zeus", V.B(false))
            .With("grenades", createEmptyGrenades());
        V state = V.Obj()
            .With("mode", mode)
            .With("difficulty", (BOT_DIFFICULTIES[difficulty] ? difficulty : V.S("normal")))
            .With("hotlineMask", (HOTLINE_MASKS[hotlineMask] ? hotlineMask : V.S("richard")))
            .With("loadout", resolvedLoadout)
            .With("lastBuyItems", V.Arr())
            .With("playerSide", side)
            .With("playerName", normalizePlayerName(playerName))
            .With("phase", V.S("title"))
            .With("paused", V.B(false))
            .With("roundNumber", V.N(1))
            .With("halftimeDone", V.B(false))
            .With("overtime", V.B(false))
            .With("winsTarget", MATCH_CONFIG["winsToWin"])
            .With("activeWingmanSiteId", V.Null)
            .With("score", V.Obj()
            .With("T", V.N(0))
            .With("CT", V.N(0)))
            .With("lossStreak", V.Obj()
            .With("T", V.N(0))
            .With("CT", V.N(0)))
            .With("buyTimer", TIMERS_CONFIG["buyDuration"])
            .With("roundTimer", TIMERS_CONFIG["roundDuration"])
            .With("elapsedTime", V.N(0))
            .With("lastRoundOutcome", V.Null)
            .With("roundRewardPaid", V.B(false))
            .With("settings", V.Obj().Merge(DEFAULT_GAME_SETTINGS))
            .With("mapId", resolvedMap["id"])
            .With("map", resolvedMap)
            .With("economy", economy)
            .With("botEconomies", createInitialBotEconomies())
            .With("teamBuyPlan", V.Obj()
            .With("T", V.S("pistol"))
            .With("CT", V.S("pistol")))
            .With("scoreboardStats", V.Obj())
            .With("damageGiven", V.Obj())
            .With("damageTaken", V.Obj())
            .With("remotePlayers", V.Obj())
            .With("remoteInputs", V.Obj())
            .With("netPingMs", V.N(0))
            .With("player", V.Null)
            .With("controlledActorId", V.S("player"))
            .With("spectateActorId", V.Null)
            .With("actors", V.Arr())
            .With("bots", V.Arr())
            .With("dynWorld", V.Obj()
            .With("openDoors", V.Set())
            .With("brokenTiles", V.Set()))
            .With("doors", V.Arr())
            .With("soundRipples", V.Arr())
            .With("c4", createC4State())
            .With("droppedItems", V.Arr())
            .With("hostages", V.Arr())
            .With("lockTargetId", V.Null)
            .With("teamPing", V.Null)
            .With("playerRoundKills", V.N(0))
            .With("playerRoundDamage", V.N(0))
            .With("playerRoundHeadshots", V.N(0))
            .With("playerMultiKill", V.Obj()
            .With("count", V.N(0))
            .With("timer", V.N(0)))
            .With("hotlineScore", V.N(0))
            .With("hotlineMaxCombo", V.N(0))
            .With("hotlineDamageTaken", V.N(0))
            .With("hotlineRank", V.Null)
            .With("smokes", V.Arr())
            .With("fires", V.Arr())
            .With("thrownGrenades", V.Arr())
            .With("decoys", V.Arr())
            .With("bullets", V.Arr())
            .With("killFeed", V.Arr())
            .With("lastSharedContact", V.Obj()
            .With("T", V.Null)
            .With("CT", V.Null))
            .With("nextEntityId", V.N(1))
            .With("reverseSignal", V.Obj()
            .With("lastDetection", V.Null)
            .With("trainingEcho", V.Null))
            .With("trainingSnapshot", V.Null)
            .With("input", createEmptyInput())
            .With("events", V.Arr())
            .With("rng", rng);
        initRoundActors(state);
        return state;
    }

    public static V setupRound(V state = null, V options1 = null)
    {
        state ??= V.U;
        options1 ??= V.Obj();
        V preserveTrainingEcho = V.Default(options1["preserveTrainingEcho"], () => V.B(false));
        state["phase"] = V.S("buy");
        state["paused"] = V.B(false);
        state["buyTimer"] = (V.B(state["mode"] == V.S("practice")) ? V.N(20) : (V.B(state["mode"] == V.S("wingman")) ? V.N(10) : TIMERS_CONFIG["buyDuration"]));
        state["roundTimer"] = (V.B(state["mode"] == V.S("wingman")) ? TIMERS_CONFIG["wingmanRoundDuration"] : (V.B(state["mode"] == V.S("hotline")) ? TIMERS_CONFIG["hotlineRoundDuration"] : TIMERS_CONFIG["roundDuration"]));
        state["roundRewardPaid"] = V.B(false);
        state["lastRoundOutcome"] = V.Null;
        state["smokes"] = V.Arr();
        state["fires"] = V.Arr();
        state["thrownGrenades"] = V.Arr();
        state["decoys"] = V.Arr();
        state["bullets"] = V.Arr();
        state["droppedItems"] = V.Arr();
        state["soundRipples"] = V.Arr();
        state["lastSharedContact"] = V.Obj().With("T", V.Null).With("CT", V.Null);
        initRoundActors(state);
        state["input"] = createEmptyInput();
        state["input"]["aimX"] = (state["player"]["x"] + (Calc.cos(state["player"]["angle"]) * V.N(140)));
        state["input"]["aimY"] = (state["player"]["y"] + (Calc.sin(state["player"]["angle"]) * V.N(140)));
        state["reverseSignal"]["lastDetection"] = V.Null;
        if (V.B(!preserveTrainingEcho.Truth))
        {
            state["reverseSignal"]["trainingEcho"] = V.Null;
        }
        return V.U;
    }

    public static V beginLivePhase(V state = null)
    {
        state ??= V.U;
        if (V.B(state["phase"] != V.S("buy")))
        {
            return V.U;
        }
        state["phase"] = V.S("live");
        if (V.B(state["mode"] == V.S("practice")))
        {
            state["trainingSnapshot"] = V.Obj().With("economy", cloneSnapshot(state["economy"])).With("roundNumber", state["roundNumber"]);
        }
        emitEvent(state, V.S("round_live"), V.Obj().With("roundNumber", state["roundNumber"]));
        return V.U;
    }

    public static V spawnDroppedWeapon(V state = null, V actor = null, V weaponInst = null, V slot = null, V options4 = null)
    {
        state ??= V.U;
        actor ??= V.U;
        weaponInst ??= V.U;
        slot ??= V.U;
        options4 ??= V.Obj();
        V toss = V.Default(options4["toss"], () => V.B(true));
        if (((V.B(!weaponInst.Truth) || V.B(slot == V.S("melee"))) || V.B(slot == V.S("zeus"))))
        {
            return V.Null;
        }
        V speed = (toss ? V.N(175) : V.N(55));
        V ang = (toss ? actor["angle"] : ((state["rng"].Call() * V.N(Math.PI)) * V.N(2)));
        V item = V.Obj()
            .With("id", state["nextEntityId"]++)
            .With("kind", V.S("weapon"))
            .With("weaponId", weaponInst["id"])
            .With("slot", slot)
            .With("ammo", weaponInst["ammo"])
            .With("reserve", weaponInst["reserve"])
            .With("magSize", weaponInst["magSize"])
            .With("x", actor["x"])
            .With("y", actor["y"])
            .With("layer", (actor["layer"] || V.N(0)))
            .With("vx", (Calc.cos(ang) * speed))
            .With("vy", (Calc.sin(ang) * speed))
            .With("pickupLockTimer", (toss ? V.N(0.55) : V.N(0.15)))
            .With("droppedById", actor["id"]);
        state["droppedItems"].push(item);
        return item;
    }

    public static V spawnDroppedC4(V state = null, V actor = null, V options2 = null)
    {
        state ??= V.U;
        actor ??= V.U;
        options2 ??= V.Obj();
        V toss = V.Default(options2["toss"], () => V.B(true));
        if ((V.B(state["map"]["modeType"] == V.S("hostage")) || state["c4"]["planted"]))
        {
            return V.Null;
        }
        if (V.B(state["c4"]["carrierId"] != actor["id"]))
        {
            return V.Null;
        }
        state["c4"]["carrierId"] = V.Null;
        if (V.B(state["c4"]["plantingActorId"] == actor["id"]))
        {
            state["c4"]["plantingActorId"] = V.Null;
            state["c4"]["plantProgress"] = V.N(0);
        }
        V speed = (toss ? V.N(160) : V.N(40));
        V ang = (toss ? actor["angle"] : ((state["rng"].Call() * V.N(Math.PI)) * V.N(2)));
        V item = V.Obj()
            .With("id", state["nextEntityId"]++)
            .With("kind", V.S("c4"))
            .With("weaponId", V.S("c4"))
            .With("slot", V.S("c4"))
            .With("ammo", V.N(1))
            .With("reserve", V.N(0))
            .With("magSize", V.N(1))
            .With("x", actor["x"])
            .With("y", actor["y"])
            .With("layer", (actor["layer"] || V.N(0)))
            .With("vx", (Calc.cos(ang) * speed))
            .With("vy", (Calc.sin(ang) * speed))
            .With("pickupLockTimer", (toss ? V.N(0.65) : V.N(0.15)))
            .With("droppedById", actor["id"]);
        state["droppedItems"].push(item);
        emitEvent(state, V.S("c4_dropped"), V.Obj().With("x", actor["x"]).With("y", actor["y"]).With("actorId", actor["id"]));
        return item;
    }

    public static V dropActiveItem(V state = null, V actor = null)
    {
        state ??= V.U;
        actor ??= V.U;
        if ((V.B(!actor.Truth) || V.B(!actor["alive"].Truth)))
        {
            return V.B(false);
        }
        if (((V.B(state["phase"] != V.S("buy")) && V.B(state["phase"] != V.S("live"))) && V.B(state["phase"] != V.S("planted"))))
        {
            return V.B(false);
        }
        if ((((V.B(state["map"]["modeType"] != V.S("hostage")) && V.B(!state["c4"]["planted"].Truth)) && V.B(state["c4"]["carrierId"] == actor["id"])) && (V.B(actor["activeSlot"] == V.S("c4")) || (V.B(actor["activeSlot"] == V.S("melee")) && V.B(!actor["weapons"]["primary"].Truth)))))
        {
            spawnDroppedC4(state, actor, V.Obj().With("toss", V.B(true)));
            actor["activeSlot"] = (actor["weapons"]["primary"] ? V.S("primary") : (actor["weapons"]["secondary"] ? V.S("secondary") : V.S("melee")));
            emitEvent(state, V.S("item_dropped"), V.Obj().With("kind", V.S("c4")).With("weaponId", V.S("c4")).With("actorId", actor["id"]).With("x", actor["x"]).With("y", actor["y"]));
            return V.B(true);
        }
        if ((V.B(actor["activeSlot"] == V.S("primary")) && actor["weapons"]["primary"]))
        {
            V oldW = actor["weapons"]["primary"];
            if (oldW["reloading"])
            {
                oldW["reloading"] = V.B(false);
                oldW["reloadTimer"] = V.N(0);
                if (V.B(actor["id"] == state["controlledActorId"]))
                {
                    emitEvent(state, V.S("reload_cancel"), V.Obj().With("weaponId", oldW["id"]));
                }
            }
            spawnDroppedWeapon(state, actor, oldW, V.S("primary"), V.Obj().With("toss", V.B(true)));
            actor["weapons"]["primary"] = V.Null;
            if (V.B(actor["id"] == V.S("player")))
            {
                state["economy"]["primary"] = V.Null;
            }
            actor["activeSlot"] = (actor["weapons"]["secondary"] ? V.S("secondary") : V.S("melee"));
            emitEvent(state, V.S("item_dropped"), V.Obj().With("kind", V.S("weapon")).With("weaponId", oldW["id"]).With("actorId", actor["id"]).With("x", actor["x"]).With("y", actor["y"]));
            return V.B(true);
        }
        if ((V.B(actor["activeSlot"] == V.S("secondary")) && actor["weapons"]["secondary"]))
        {
            V oldW48 = actor["weapons"]["secondary"];
            if (oldW48["reloading"])
            {
                oldW48["reloading"] = V.B(false);
                oldW48["reloadTimer"] = V.N(0);
                if (V.B(actor["id"] == state["controlledActorId"]))
                {
                    emitEvent(state, V.S("reload_cancel"), V.Obj().With("weaponId", oldW48["id"]));
                }
            }
            spawnDroppedWeapon(state, actor, oldW48, V.S("secondary"), V.Obj().With("toss", V.B(true)));
            actor["weapons"]["secondary"] = V.Null;
            if (V.B(actor["id"] == V.S("player")))
            {
                state["economy"]["secondary"] = V.Null;
            }
            actor["activeSlot"] = (actor["weapons"]["primary"] ? V.S("primary") : V.S("melee"));
            emitEvent(state, V.S("item_dropped"), V.Obj().With("kind", V.S("weapon")).With("weaponId", oldW48["id"]).With("actorId", actor["id"]).With("x", actor["x"]).With("y", actor["y"]));
            return V.B(true);
        }
        if ((((V.B(state["map"]["modeType"] != V.S("hostage")) && V.B(!state["c4"]["planted"].Truth)) && V.B(state["c4"]["carrierId"] == actor["id"])) && V.B(actor["activeSlot"] == V.S("melee"))))
        {
            spawnDroppedC4(state, actor, V.Obj().With("toss", V.B(true)));
            emitEvent(state, V.S("item_dropped"), V.Obj().With("kind", V.S("c4")).With("weaponId", V.S("c4")).With("actorId", actor["id"]).With("x", actor["x"]).With("y", actor["y"]));
            return V.B(true);
        }
        return V.B(false);
    }

    public static V findNearestPickupItem(V state = null, V actor = null, V maxDist = null)
    {
        state ??= V.U;
        actor ??= V.U;
        maxDist ??= V.N(46);
        if ((V.B(!actor.Truth) || V.B(!actor["alive"].Truth)))
        {
            return V.Null;
        }
        V layer = (actor["layer"] || V.N(0));
        V best = V.Null;
        V bestDist = maxDist;
        foreach (V item in state["droppedItems"])
        {
            if (V.B((item["layer"] || V.N(0)) != layer))
            {
                continue;
            }
            if ((V.B(item["kind"] == V.S("c4")) && V.B(actor["team"] != V.S("T"))))
            {
                continue;
            }
            V d = Calc.hypot((item["x"] - actor["x"]), (item["y"] - actor["y"]));
            if (V.B(d <= bestDist))
            {
                bestDist = d;
                best = item;
            }
        }
        return best;
    }

    public static V equipGroundItem(V state = null, V actor = null, V item = null, V options3 = null)
    {
        state ??= V.U;
        actor ??= V.U;
        item ??= V.U;
        options3 ??= V.Obj();
        V allowSwap = V.Default(options3["allowSwap"], () => V.B(false));
        V idx = state["droppedItems"].indexOf(item);
        if (V.B(idx < V.N(0)))
        {
            return V.B(false);
        }
        if (V.B(item["kind"] == V.S("c4")))
        {
            if (((V.B(actor["team"] != V.S("T")) || state["c4"]["planted"]) || state["c4"]["carrierId"]))
            {
                return V.B(false);
            }
            state["droppedItems"].splice(idx, V.N(1));
            state["c4"]["carrierId"] = actor["id"];
            emitEvent(state, V.S("item_pickup"), V.Obj().With("kind", V.S("c4")).With("weaponId", V.S("c4")).With("actorId", actor["id"]).With("x", actor["x"]).With("y", actor["y"]));
            return V.B(true);
        }
        V slot = (V.B(item["slot"] == V.S("secondary")) ? V.S("secondary") : V.S("primary"));
        V existing = actor["weapons"][slot];
        if ((existing && V.B(!allowSwap.Truth)))
        {
            return V.B(false);
        }
        state["droppedItems"].splice(idx, V.N(1));
        if (existing)
        {
            if (existing["reloading"])
            {
                existing["reloading"] = V.B(false);
                existing["reloadTimer"] = V.N(0);
                if (V.B(actor["id"] == state["controlledActorId"]))
                {
                    emitEvent(state, V.S("reload_cancel"), V.Obj().With("weaponId", existing["id"]));
                }
            }
            spawnDroppedWeapon(state, actor, existing, slot, V.Obj().With("toss", V.B(true)));
        }
        V cfg = CS2_WEAPONS[item["weaponId"]];
        actor["weapons"][slot] = V.Obj()
            .With("id", cfg["id"])
            .With("ammo", item["ammo"])
            .With("reserve", item["reserve"])
            .With("magSize", cfg["magSize"])
            .With("reloading", V.B(false))
            .With("reloadTimer", V.N(0))
            .With("cooldown", V.N(0.14));
        if (V.B(actor["id"] == V.S("player")))
        {
            state["economy"][slot] = cfg["id"];
        }
        if (((V.B(slot == V.S("primary")) || V.B(!actor["weapons"]["primary"].Truth)) || allowSwap))
        {
            actor["activeSlot"] = slot;
        }
        emitEvent(state, V.S("item_pickup"), V.Obj().With("kind", V.S("weapon")).With("weaponId", cfg["id"]).With("actorId", actor["id"]).With("x", actor["x"]).With("y", actor["y"]));
        return V.B(true);
    }

    public static V updateDroppedItems(V state = null, V dt = null)
    {
        state ??= V.U;
        dt ??= V.U;
        for (V i = (state["droppedItems"]["length"] - V.N(1)); V.B(i >= V.N(0)); i -= V.N(1))
        {
            V item = state["droppedItems"][i];
            if (V.B(item["pickupLockTimer"] > V.N(0)))
            {
                item["pickupLockTimer"] = Calc.max(V.N(0), (item["pickupLockTimer"] - dt));
            }
            V spd = Calc.hypot(item["vx"], item["vy"]);
            V iLayer = (item["layer"] || V.N(0));
            if (V.B(spd > V.N(2)))
            {
                V moved = moveCircleWithCollisions(state["map"], item["x"], item["y"], (item["vx"] * dt), (item["vy"] * dt), V.N(5.5), iLayer, state["dynWorld"]);
                if (V.B(Calc.abs((moved["x"] - (item["x"] + (item["vx"] * dt)))) > V.N(0.5)))
                {
                    item["vx"] *= (-V.N(0.35));
                }
                if (V.B(Calc.abs((moved["y"] - (item["y"] + (item["vy"] * dt)))) > V.N(0.5)))
                {
                    item["vy"] *= (-V.N(0.35));
                }
                item["x"] = moved["x"];
                item["y"] = moved["y"];
                V drag = Calc.exp(((-dt) * V.N(7.5)));
                item["vx"] *= drag;
                item["vy"] *= drag;
            }
            else
            {
                item["vx"] = V.N(0);
                item["vy"] = V.N(0);
            }
            foreach (V actor in state["actors"])
            {
                if (V.B(!actor["alive"].Truth))
                {
                    continue;
                }
                if (V.B((actor["layer"] || V.N(0)) != iLayer))
                {
                    continue;
                }
                if ((V.B(item["pickupLockTimer"] > V.N(0)) && V.B(item["droppedById"] == actor["id"])))
                {
                    continue;
                }
                if (V.B(Calc.hypot((actor["x"] - item["x"]), (actor["y"] - item["y"])) <= V.N(22)))
                {
                    if (equipGroundItem(state, actor, item, V.Obj().With("allowSwap", V.B(false))))
                    {
                        break;
                    }
                }
            }
        }
        return V.U;
    }

    public static V attemptBuy(V state = null, V itemId = null, V actorOverride = null, V options3 = null)
    {
        state ??= V.U;
        itemId ??= V.U;
        actorOverride ??= V.Null;
        options3 ??= V.Obj();
        V dropToTeammate = V.Default(options3["dropToTeammate"], () => V.B(false));
        if (V.B(state["phase"] != V.S("buy")))
        {
            emitEvent(state, V.S("buy_rejected"), V.Obj().With("itemId", itemId).With("reason", V.S("NOT_BUY_PHASE")));
            return V.B(false);
        }
        V actor = (actorOverride || state["player"]);
        V econ = (V.B(actor["id"] == V.S("player")) ? state["economy"] : findBotEconomy(state, actor));
        if (V.B(!econ.Truth))
        {
            return V.B(false);
        }
        V side = actor["team"];
        V rememberBuy = V.F(args49 =>
        {
            if ((V.B(actor["id"] == V.S("player")) && V.B(!dropToTeammate.Truth)))
            {
                if (V.B(!state["_currentRoundBuys"].Truth))
                {
                    state["_currentRoundBuys"] = V.Arr();
                }
                state["_currentRoundBuys"].push(itemId);
                state["lastBuyItems"] = state["_currentRoundBuys"].slice();
            }
            return V.U;
        });
        if (((V.B(itemId == V.S("kevlar")) || V.B(itemId == V.S("kevlar_helmet"))) || V.B(itemId == V.S("defuse_kit"))))
        {
            V eq = CS2_EQUIPMENT[itemId];
            if ((V.B(eq["side"] != V.S("BOTH")) && V.B(eq["side"] != side)))
            {
                emitEvent(state, V.S("buy_rejected"), V.Obj().With("itemId", itemId).With("reason", V.S("WRONG_SIDE")));
                return V.B(false);
            }
            if (V.B(itemId == V.S("defuse_kit")))
            {
                if (econ["defuseKit"])
                {
                    emitEvent(state, V.S("buy_rejected"), V.Obj().With("itemId", itemId).With("reason", V.S("ALREADY_OWNED")));
                    return V.B(false);
                }
                if (V.B(econ["credits"] < eq["price"]))
                {
                    emitEvent(state, V.S("buy_rejected"), V.Obj().With("itemId", itemId).With("reason", V.S("INSUFFICIENT_FUNDS")));
                    return V.B(false);
                }
                econ["credits"] -= eq["price"];
                econ["defuseKit"] = V.B(true);
                actor["defuseKit"] = V.B(true);
                rememberBuy.Call();
                emitEvent(state, V.S("buy_success"), V.Obj().With("itemId", itemId).With("price", eq["price"]).With("credits", econ["credits"]).With("actorId", actor["id"]));
                return V.B(true);
            }
            if (V.B(itemId == V.S("kevlar")))
            {
                if (V.B(econ["armor"] >= V.N(100)))
                {
                    emitEvent(state, V.S("buy_rejected"), V.Obj().With("itemId", itemId).With("reason", V.S("ALREADY_OWNED")));
                    return V.B(false);
                }
                if (V.B(econ["credits"] < eq["price"]))
                {
                    emitEvent(state, V.S("buy_rejected"), V.Obj().With("itemId", itemId).With("reason", V.S("INSUFFICIENT_FUNDS")));
                    return V.B(false);
                }
                econ["credits"] -= eq["price"];
                econ["armor"] = V.N(100);
                actor["armor"] = V.N(100);
                rememberBuy.Call();
                emitEvent(state, V.S("buy_success"), V.Obj().With("itemId", itemId).With("price", eq["price"]).With("credits", econ["credits"]).With("actorId", actor["id"]));
                return V.B(true);
            }
            if (V.B(itemId == V.S("kevlar_helmet")))
            {
                if ((V.B(econ["armor"] >= V.N(100)) && econ["helmet"]))
                {
                    emitEvent(state, V.S("buy_rejected"), V.Obj().With("itemId", itemId).With("reason", V.S("ALREADY_OWNED")));
                    return V.B(false);
                }
                V cost = (V.B(econ["armor"] >= V.N(100)) ? eq["upgradePrice"] : eq["price"]);
                if (V.B(econ["credits"] < cost))
                {
                    emitEvent(state, V.S("buy_rejected"), V.Obj().With("itemId", itemId).With("reason", V.S("INSUFFICIENT_FUNDS")));
                    return V.B(false);
                }
                econ["credits"] -= cost;
                econ["armor"] = V.N(100);
                econ["helmet"] = V.B(true);
                actor["armor"] = V.N(100);
                actor["helmet"] = V.B(true);
                rememberBuy.Call();
                emitEvent(state, V.S("buy_success"), V.Obj().With("itemId", itemId).With("price", cost).With("credits", econ["credits"]).With("actorId", actor["id"]));
                return V.B(true);
            }
        }
        V gCfg = CS2_GRENADES[itemId];
        if (gCfg)
        {
            if ((V.B(gCfg["side"] != V.S("BOTH")) && V.B(gCfg["side"] != side)))
            {
                emitEvent(state, V.S("buy_rejected"), V.Obj().With("itemId", itemId).With("reason", V.S("WRONG_SIDE")));
                return V.B(false);
            }
            V curCount = (econ["grenades"][itemId] || V.N(0));
            if ((V.B(curCount >= gCfg["maxCarry"]) || V.B(getTotalGrenades(econ["grenades"]) >= ECONOMY_CONFIG["maxGrenadesTotal"])))
            {
                emitEvent(state, V.S("buy_rejected"), V.Obj().With("itemId", itemId).With("reason", V.S("MAX_CHARGES")));
                return V.B(false);
            }
            if (V.B(econ["credits"] < gCfg["price"]))
            {
                emitEvent(state, V.S("buy_rejected"), V.Obj().With("itemId", itemId).With("reason", V.S("INSUFFICIENT_FUNDS")));
                return V.B(false);
            }
            econ["credits"] -= gCfg["price"];
            econ["grenades"][itemId] = (curCount + V.N(1));
            actor["grenades"][itemId] = (curCount + V.N(1));
            rememberBuy.Call();
            emitEvent(state, V.S("buy_success"), V.Obj().With("itemId", itemId).With("price", gCfg["price"]).With("credits", econ["credits"]).With("actorId", actor["id"]));
            return V.B(true);
        }
        V wCfg = CS2_WEAPONS[itemId];
        if ((V.B(!wCfg.Truth) || V.B(wCfg["slot"] == V.S("melee"))))
        {
            emitEvent(state, V.S("buy_rejected"), V.Obj().With("itemId", itemId).With("reason", V.S("INVALID_ITEM")));
            return V.B(false);
        }
        if ((V.B(wCfg["side"] != V.S("BOTH")) && V.B(wCfg["side"] != side)))
        {
            emitEvent(state, V.S("buy_rejected"), V.Obj().With("itemId", itemId).With("reason", V.S("WRONG_SIDE")));
            return V.B(false);
        }
        if (((V.B(actor["id"] == V.S("player")) && V.B(wCfg["slot"] != V.S("zeus"))) && state["loadout"]))
        {
            V allowed = getLoadoutWeaponIds(state["loadout"], side);
            if (V.B(!allowed.includes(itemId).Truth))
            {
                emitEvent(state, V.S("buy_rejected"), V.Obj().With("itemId", itemId).With("reason", V.S("NOT_IN_LOADOUT")));
                return V.B(false);
            }
        }
        if (V.B(!dropToTeammate.Truth))
        {
            if ((V.B(wCfg["slot"] == V.S("zeus")) && econ["zeus"]))
            {
                emitEvent(state, V.S("buy_rejected"), V.Obj().With("itemId", itemId).With("reason", V.S("ALREADY_OWNED")));
                return V.B(false);
            }
            if ((V.B(wCfg["slot"] == V.S("primary")) && V.B(econ["primary"] == itemId)))
            {
                emitEvent(state, V.S("buy_rejected"), V.Obj().With("itemId", itemId).With("reason", V.S("ALREADY_OWNED")));
                return V.B(false);
            }
            if ((V.B(wCfg["slot"] == V.S("secondary")) && V.B(econ["secondary"] == itemId)))
            {
                emitEvent(state, V.S("buy_rejected"), V.Obj().With("itemId", itemId).With("reason", V.S("ALREADY_OWNED")));
                return V.B(false);
            }
        }
        if (V.B(econ["credits"] < wCfg["price"]))
        {
            emitEvent(state, V.S("buy_rejected"), V.Obj().With("itemId", itemId).With("reason", V.S("INSUFFICIENT_FUNDS")));
            return V.B(false);
        }
        econ["credits"] -= wCfg["price"];
        if ((dropToTeammate && (V.B(wCfg["slot"] == V.S("primary")) || V.B(wCfg["slot"] == V.S("secondary")))))
        {
            V freshInst = createWeaponInstance(itemId);
            spawnDroppedWeapon(state, actor, freshInst, wCfg["slot"], V.Obj().With("toss", V.B(true)));
            emitEvent(state, V.S("buy_success"), V.Obj().With("itemId", itemId).With("price", wCfg["price"]).With("credits", econ["credits"]).With("actorId", actor["id"]).With("dropped", V.B(true)));
            return V.B(true);
        }
        if (V.B(wCfg["slot"] == V.S("zeus")))
        {
            econ["zeus"] = V.B(true);
            actor["weapons"]["zeus"] = createWeaponInstance(V.S("zeus"));
            actor["activeSlot"] = V.S("zeus");
        }
        else
        {
            if (V.B(wCfg["slot"] == V.S("primary")))
            {
                if (actor["weapons"]["primary"])
                {
                    spawnDroppedWeapon(state, actor, actor["weapons"]["primary"], V.S("primary"), V.Obj().With("toss", V.B(true)));
                }
                econ["primary"] = itemId;
                actor["weapons"]["primary"] = createWeaponInstance(itemId);
                actor["activeSlot"] = V.S("primary");
            }
            else
            {
                if (V.B(wCfg["slot"] == V.S("secondary")))
                {
                    if ((actor["weapons"]["secondary"] && V.B(!STARTER_PISTOLS.has(actor["weapons"]["secondary"]["id"]).Truth)))
                    {
                        spawnDroppedWeapon(state, actor, actor["weapons"]["secondary"], V.S("secondary"), V.Obj().With("toss", V.B(true)));
                    }
                    econ["secondary"] = itemId;
                    actor["weapons"]["secondary"] = createWeaponInstance(itemId);
                    actor["activeSlot"] = V.S("secondary");
                }
            }
        }
        rememberBuy.Call();
        emitEvent(state, V.S("buy_success"), V.Obj().With("itemId", itemId).With("price", wCfg["price"]).With("credits", econ["credits"]).With("actorId", actor["id"]));
        return V.B(true);
    }

    public static V performAutobuy(V state = null, V actor = null)
    {
        state ??= V.U;
        actor ??= V.U;
        if ((V.B(state["phase"] != V.S("buy")) || V.B(!actor.Truth)))
        {
            return V.U;
        }
        V side = actor["team"];
        V allowed = getLoadoutWeaponIds(state["loadout"], side);
        V pickFirst = V.F(args50 => { V cands = V.Arg(args50, 0); return cands.find(V.F(args51 => { V id = V.Arg(args51, 0); return allowed.includes(id); })); });
        attemptBuy(state, V.S("kevlar_helmet"), actor);
        if (V.B(side == V.S("CT")))
        {
            attemptBuy(state, V.S("defuse_kit"), actor);
        }
        V riflePref = (V.B(side == V.S("T")) ? V.Arr(V.S("ak47"), V.S("sg553"), V.S("galil"), V.S("mac10"), V.S("mp7"), V.S("ump45")) : V.Arr(V.S("m4a1s"), V.S("m4a4"), V.S("aug"), V.S("famas"), V.S("mp9"), V.S("mp7"), V.S("ump45")));
        V rifle = pickFirst.Call(riflePref);
        if (rifle)
        {
            attemptBuy(state, rifle, actor);
        }
        attemptBuy(state, V.S("smoke"), actor);
        attemptBuy(state, V.S("flashbang"), actor);
        attemptBuy(state, V.S("he"), actor);
        attemptBuy(state, (V.B(side == V.S("T")) ? V.S("molotov") : V.S("incendiary")), actor);
        return V.U;
    }

    public static V getLossBonus(V streak = null)
    {
        streak ??= V.U;
        V idx = Calc.max(V.N(0), Calc.min(V.N(4), (streak - V.N(1))));
        return Calc.min(ECONOMY_CONFIG["lossMax"], (ECONOMY_CONFIG["lossBase"] + (idx * ECONOMY_CONFIG["lossStep"])));
    }

    public static V finishRound(V state = null, V winnerTeam = null, V reason = null)
    {
        state ??= V.U;
        winnerTeam ??= V.U;
        reason ??= V.U;
        if (state["roundRewardPaid"])
        {
            return V.U;
        }
        state["roundRewardPaid"] = V.B(true);
        V loserTeam = (V.B(winnerTeam == V.S("T")) ? V.S("CT") : V.S("T"));
        state["score"][winnerTeam] += V.N(1);
        state["lossStreak"][winnerTeam] = V.N(0);
        state["lossStreak"][loserTeam] += V.N(1);
        V winAmount = (((V.B(reason == V.S("C4_EXPLODED")) || V.B(reason == V.S("C4_DEFUSED"))) || V.B(reason == V.S("HOSTAGE_RESCUED"))) ? ECONOMY_CONFIG["winObjReward"] : ECONOMY_CONFIG["winReward"]);
        V lossAmount = getLossBonus(state["lossStreak"][loserTeam]);
        V playerWon = V.B(winnerTeam == state["playerSide"]);
        V prevPlayerCredits = state["economy"]["credits"];
        V playerDelta = (playerWon ? winAmount : lossAmount);
        state["economy"]["credits"] = Calc.min(ECONOMY_CONFIG["maxCredits"], (prevPlayerCredits + playerDelta));
        if (V.B(!state["player"]["alive"].Truth))
        {
            state["economy"]["primary"] = V.Null;
            state["economy"]["secondary"] = getDefaultPistolId(state["playerSide"], state["loadout"]);
            state["economy"]["armor"] = V.N(0);
            state["economy"]["helmet"] = V.B(false);
            state["economy"]["defuseKit"] = V.B(false);
            state["economy"]["zeus"] = V.B(false);
            state["economy"]["grenades"] = createEmptyGrenades();
        }
        else
        {
            state["economy"]["primary"] = (state["player"]["weapons"]["primary"] ? state["player"]["weapons"]["primary"]["id"] : V.Null);
            state["economy"]["secondary"] = (state["player"]["weapons"]["secondary"] ? state["player"]["weapons"]["secondary"]["id"] : getDefaultPistolId(state["playerSide"], state["loadout"]));
            state["economy"]["armor"] = state["player"]["armor"];
            state["economy"]["helmet"] = state["player"]["helmet"];
            state["economy"]["defuseKit"] = state["player"]["defuseKit"];
            state["economy"]["zeus"] = V.AsBool((state["player"]["weapons"]["zeus"] && V.B(state["player"]["weapons"]["zeus"]["ammo"] > V.N(0))));
            state["economy"]["grenades"] = V.Obj().Merge(state["player"]["grenades"]);
        }
        foreach (V team in V.Arr(V.S("T"), V.S("CT")))
        {
            V teamReward = (V.B(team == winnerTeam) ? winAmount : lossAmount);
            V list = state["botEconomies"][team];
            for (V i = V.N(0); V.B(i < list["length"]); i += V.N(1))
            {
                list[i]["credits"] = Calc.min(ECONOMY_CONFIG["maxCredits"], (list[i]["credits"] + teamReward));
            }
        }
        foreach (V bot in state["bots"])
        {
            V econ = findBotEconomy(state, bot);
            if (V.B(!econ.Truth))
            {
                continue;
            }
            if (V.B(!bot["alive"].Truth))
            {
                econ["primary"] = V.Null;
                econ["secondary"] = V.Null;
                econ["armor"] = V.N(0);
                econ["helmet"] = V.B(false);
                econ["defuseKit"] = V.B(false);
                econ["grenades"] = createEmptyGrenades();
            }
            else
            {
                econ["primary"] = (bot["weapons"]["primary"] ? bot["weapons"]["primary"]["id"] : V.Null);
                econ["secondary"] = (bot["weapons"]["secondary"] ? bot["weapons"]["secondary"]["id"] : V.Null);
                econ["armor"] = bot["armor"];
                econ["helmet"] = bot["helmet"];
                econ["defuseKit"] = bot["defuseKit"];
                econ["grenades"] = V.Obj().Merge(bot["grenades"]);
            }
        }
        V hotlineRank = V.Null;
        if (V.B(state["mode"] == V.S("hotline")))
        {
            V speedBonus = Calc.round((state["roundTimer"] * V.N(18)));
            V noDmgBonus = ((V.B(state["hotlineDamageTaken"] == V.N(0)) && playerWon) ? V.N(1200) : V.N(0));
            V totalPts = (((state["hotlineScore"] + speedBonus) + noDmgBonus) + (playerWon ? V.N(800) : V.N(0)));
            state["hotlineScore"] = totalPts;
            hotlineRank = (V.B(totalPts >= V.N(5200)) ? V.S("S") : (V.B(totalPts >= V.N(3900)) ? V.S("A+") : (V.B(totalPts >= V.N(2900)) ? V.S("A") : (V.B(totalPts >= V.N(2000)) ? V.S("B") : (V.B(totalPts >= V.N(1200)) ? V.S("C") : V.S("D"))))));
            state["hotlineRank"] = hotlineRank;
        }
        V winnerActors = state["actors"].filter(V.F(args52 => { V a = V.Arg(args52, 0); return V.B(a["team"] == winnerTeam); }));
        V mvpActor = (winnerActors[V.N(0)] || state["player"]);
        V mvpBest = (-V.N(1));
        foreach (V a53 in winnerActors)
        {
            V st = state["scoreboardStats"][a53["id"]];
            V pts = ((V.B(a53["id"] == V.S("player")) ? (state["playerRoundKills"] * V.N(3)) : (st ? st["kills"] : V.N(0))) + (a53["alive"] ? V.N(1) : V.N(0)));
            if (V.B(pts > mvpBest))
            {
                mvpBest = pts;
                mvpActor = a53;
            }
        }
        V playerMvp = ((mvpActor && V.B(mvpActor["id"] == V.S("player"))) && playerWon);
        V halftimeTriggered = V.B(false);
        V overtimeTriggered = V.B(false);
        V totalRoundsPlayed = (state["score"]["T"] + state["score"]["CT"]);
        V halfAt = (V.B(state["mode"] == V.S("wingman")) ? V.N(4) : MATCH_CONFIG["halftimeRound"]);
        if ((((V.B(state["mode"] == V.S("competitive")) || V.B(state["mode"] == V.S("wingman"))) && V.B(!state["halftimeDone"].Truth)) && V.B(totalRoundsPlayed == halfAt)))
        {
            state["halftimeDone"] = V.B(true);
            halftimeTriggered = V.B(true);
        }
        V baseGoal = (V.B(state["mode"] == V.S("wingman")) ? V.N(5) : MATCH_CONFIG["winsToWin"]);
        if ((((V.B(state["mode"] == V.S("competitive")) || V.B(state["mode"] == V.S("wingman"))) && V.B(state["score"]["T"] == (state["winsTarget"] - V.N(1)))) && V.B(state["score"]["CT"] == (state["winsTarget"] - V.N(1)))))
        {
            state["overtime"] = V.B(true);
            state["winsTarget"] = Calc.max(state["winsTarget"], (state["score"]["T"] + MATCH_CONFIG["overtimeStep"]));
            overtimeTriggered = V.B(true);
        }
        state["lastRoundOutcome"] = V.Obj()
            .With("winner", winnerTeam)
            .With("playerWon", playerWon)
            .With("reason", reason)
            .With("reward", (state["economy"]["credits"] - prevPlayerCredits))
            .With("plantBonusPaid", state["c4"]["plantBonusPaid"])
            .With("siteId", state["c4"]["siteId"])
            .With("roundNumber", state["roundNumber"])
            .With("mvpName", (mvpActor ? mvpActor["name"] : V.S("")))
            .With("playerMvp", playerMvp)
            .With("playerRoundKills", state["playerRoundKills"])
            .With("playerRoundDamage", state["playerRoundDamage"])
            .With("playerRoundHeadshots", state["playerRoundHeadshots"])
            .With("halftimeTriggered", halftimeTriggered)
            .With("overtimeTriggered", overtimeTriggered)
            .With("hotlineRank", hotlineRank)
            .With("hotlineScore", state["hotlineScore"])
            .With("hotlineMaxCombo", state["hotlineMaxCombo"]);
        if ((V.B(state["mode"] == V.S("practice")) && state["reverseSignal"]["lastDetection"]))
        {
            state["reverseSignal"]["trainingEcho"] = V.Obj()
                .With("x", state["reverseSignal"]["lastDetection"]["x"])
                .With("y", state["reverseSignal"]["lastDetection"]["y"])
                .With("age", V.N(0))
                .With("maxAge", TIMERS_CONFIG["reverseSignalEchoFade"]);
        }
        emitEvent(state, V.S("reload_cancel"), V.Obj());
        dispatchCommand(state, V.Obj().With("type", V.S("CLEAR_INPUT")));
        V winsGoal = (V.B(state["mode"] == V.S("practice")) ? V.N(999) : (state["overtime"] ? state["winsTarget"] : baseGoal));
        V isMatchOver = (V.B(state["mode"] != V.S("practice")) && (V.B(state["score"]["T"] >= winsGoal) || V.B(state["score"]["CT"] >= winsGoal)));
        state["phase"] = (isMatchOver ? V.S("match_end") : V.S("round_end"));
        emitEvent(state, V.S("round_end"), V.Obj()
            .With("winner", winnerTeam)
            .With("reason", reason)
            .With("matchOver", isMatchOver)
            .With("halftimeTriggered", halftimeTriggered)
            .With("overtimeTriggered", overtimeTriggered)
            .With("hotlineRank", hotlineRank));
        return V.U;
    }

    public static V applyHalftimeSwap(V state = null)
    {
        state ??= V.U;
        V prevT = state["score"]["T"];
        state["score"]["T"] = state["score"]["CT"];
        state["score"]["CT"] = prevT;
        state["lossStreak"] = V.Obj().With("T", V.N(0)).With("CT", V.N(0));
        state["playerSide"] = (V.B(state["playerSide"] == V.S("T")) ? V.S("CT") : V.S("T"));
        state["economy"] = V.Obj()
            .With("credits", ECONOMY_CONFIG["startCredits"])
            .With("primary", V.Null)
            .With("secondary", getDefaultPistolId(state["playerSide"], state["loadout"]))
            .With("armor", V.N(0))
            .With("helmet", V.B(false))
            .With("defuseKit", V.B(false))
            .With("zeus", V.B(false))
            .With("grenades", createEmptyGrenades());
        state["botEconomies"] = createInitialBotEconomies();
        foreach (V meta in V.values((state["remotePlayers"] || V.Obj())))
        {
            meta["team"] = (V.B(meta["team"] == V.S("T")) ? V.S("CT") : V.S("T"));
        }
        emitEvent(state, V.S("halftime"), V.Obj().With("newPlayerSide", state["playerSide"]));
        return V.U;
    }

    public static V resetMatchState(V state = null, V mode = null, V options = null)
    {
        state ??= V.U;
        mode ??= V.U;
        options ??= V.Obj();
        state["mode"] = (mode || state["mode"]);
        if (options["mapId"])
        {
            state["mapId"] = options["mapId"];
            state["map"] = getMapById(options["mapId"]);
        }
        if ((V.B(options["playerSide"] == V.S("T")) || V.B(options["playerSide"] == V.S("CT"))))
        {
            state["playerSide"] = options["playerSide"];
        }
        if (V.B(V.S(options["playerName"].TypeName) == V.S("string")))
        {
            state["playerName"] = normalizePlayerName(options["playerName"]);
        }
        if ((options["difficulty"] && BOT_DIFFICULTIES[options["difficulty"]]))
        {
            state["difficulty"] = options["difficulty"];
        }
        if ((options["hotlineMask"] && HOTLINE_MASKS[options["hotlineMask"]]))
        {
            state["hotlineMask"] = options["hotlineMask"];
        }
        if (options["loadout"])
        {
            state["loadout"] = normalizeLoadout(options["loadout"]);
        }
        state["_currentRoundBuys"] = V.Arr();
        state["roundNumber"] = V.N(1);
        state["halftimeDone"] = V.B(false);
        state["overtime"] = V.B(false);
        state["winsTarget"] = (V.B(state["mode"] == V.S("wingman")) ? V.N(5) : MATCH_CONFIG["winsToWin"]);
        state["score"] = V.Obj().With("T", V.N(0)).With("CT", V.N(0));
        state["lossStreak"] = V.Obj().With("T", V.N(0)).With("CT", V.N(0));
        state["killFeed"] = V.Arr();
        state["scoreboardStats"] = V.Obj();
        V startCreds = (V.B(state["mode"] == V.S("practice")) ? ECONOMY_CONFIG["maxCredits"] : (V.B(state["mode"] == V.S("hotline")) ? ECONOMY_CONFIG["hotlineStartCredits"] : ECONOMY_CONFIG["startCredits"]));
        state["economy"] = V.Obj()
            .With("credits", startCreds)
            .With("primary", V.Null)
            .With("secondary", getDefaultPistolId(state["playerSide"], state["loadout"]))
            .With("armor", V.N(0))
            .With("helmet", V.B(false))
            .With("defuseKit", V.B(false))
            .With("zeus", V.B(false))
            .With("grenades", createEmptyGrenades());
        state["botEconomies"] = createInitialBotEconomies();
        if (V.B(state["mode"] == V.S("hotline")))
        {
            foreach (V team in V.Arr(V.S("T"), V.S("CT")))
            {
                foreach (V e in state["botEconomies"][team])
                {
                    e["credits"] = ECONOMY_CONFIG["hotlineStartCredits"];
                }
            }
        }
        state["trainingSnapshot"] = V.Null;
        setupRound(state, V.Obj().With("preserveTrainingEcho", V.B(false)));
        return V.U;
    }

    public static V performTrainingRetry(V state = null)
    {
        state ??= V.U;
        if (V.B(state["mode"] != V.S("practice")))
        {
            return V.B(false);
        }
        if ((V.B(state["phase"] == V.S("title")) || V.B(state["phase"] == V.S("match_end"))))
        {
            return V.B(false);
        }
        if (state["reverseSignal"]["lastDetection"])
        {
            state["reverseSignal"]["trainingEcho"] = V.Obj()
                .With("x", state["reverseSignal"]["lastDetection"]["x"])
                .With("y", state["reverseSignal"]["lastDetection"]["y"])
                .With("age", V.N(0))
                .With("maxAge", TIMERS_CONFIG["reverseSignalEchoFade"]);
        }
        if (state["trainingSnapshot"])
        {
            state["economy"] = cloneSnapshot(state["trainingSnapshot"]["economy"]);
            state["roundNumber"] = state["trainingSnapshot"]["roundNumber"];
        }
        setupRound(state, V.Obj().With("preserveTrainingEcho", V.B(true)));
        beginLivePhase(state);
        emitEvent(state, V.S("training_retry"), V.Obj().With("hasEcho", V.AsBool(state["reverseSignal"]["trainingEcho"])));
        return V.B(true);
    }

    public static V getMaskConfig(V state = null, V actor = null)
    {
        state ??= V.U;
        actor ??= V.U;
        if ((V.B(!actor.Truth) || V.B(state["mode"] != V.S("hotline"))))
        {
            return V.Null;
        }
        V id = (actor["maskId"] || (actor["isPlayer"] ? state["hotlineMask"] : V.Null));
        return (id ? (HOTLINE_MASKS[id] || V.Null) : V.Null);
    }

    public static V addSoundRipple(V state = null, V x = null, V y = null, V layer = null, V maxRadius = null, V kind = null, V team = null)
    {
        state ??= V.U;
        x ??= V.U;
        y ??= V.U;
        layer ??= V.U;
        maxRadius ??= V.N(64);
        kind ??= V.S("step");
        team ??= V.Null;
        if (V.B(!state["soundRipples"].Truth))
        {
            state["soundRipples"] = V.Arr();
        }
        state["soundRipples"].push(V.Obj()
            .With("id", state["nextEntityId"]++)
            .With("x", x)
            .With("y", y)
            .With("layer", (layer || V.N(0)))
            .With("age", V.N(0))
            .With("maxAge", (V.B(kind == V.S("fire")) ? V.N(0.55) : V.N(0.45)))
            .With("maxRadius", maxRadius)
            .With("kind", kind)
            .With("team", team));
        if (V.B(state["soundRipples"]["length"] > V.N(28)))
        {
            state["soundRipples"].shift();
        }
        return V.U;
    }

    public static V breakDestructibleTile(V state = null, V tx = null, V ty = null, V layer = null, V tileKind = null, V hitX = null, V hitY = null)
    {
        state ??= V.U;
        tx ??= V.U;
        ty ??= V.U;
        layer ??= V.U;
        tileKind ??= V.U;
        hitX ??= V.U;
        hitY ??= V.U;
        V key = tileKey((layer || V.N(0)), tx, ty);
        if (state["dynWorld"]["brokenTiles"].has(key))
        {
            return V.B(false);
        }
        state["dynWorld"]["brokenTiles"].add(key);
        V ts = state["map"]["tileSize"];
        V cx = V.Coalesce(hitX, () => ((tx + V.N(0.5)) * ts));
        V cy = V.Coalesce(hitY, () => ((ty + V.N(0.5)) * ts));
        if (V.B(tileKind == V.N(4)))
        {
            emitEvent(state, V.S("glass_break"), V.Obj().With("tx", tx).With("ty", ty).With("layer", (layer || V.N(0))).With("x", cx).With("y", cy));
            addSoundRipple(state, cx, cy, (layer || V.N(0)), V.N(120), V.S("break"), V.Null);
        }
        else
        {
            if (V.B(tileKind == V.N(5)))
            {
                emitEvent(state, V.S("vent_break"), V.Obj().With("tx", tx).With("ty", ty).With("layer", (layer || V.N(0))).With("x", cx).With("y", cy));
                addSoundRipple(state, cx, cy, (layer || V.N(0)), V.N(130), V.S("break"), V.Null);
            }
        }
        return V.B(true);
    }

    public static V findNearestDoor(V state = null, V actor = null, V maxDist = null)
    {
        state ??= V.U;
        actor ??= V.U;
        maxDist ??= V.N(42);
        if ((((V.B(!actor.Truth) || V.B(!actor["alive"].Truth)) || V.B(!state["doors"].Truth)) || V.B(state["doors"]["length"] == V.N(0))))
        {
            return V.Null;
        }
        V layer = (actor["layer"] || V.N(0));
        V best = V.Null;
        V bestDist = maxDist;
        foreach (V d in state["doors"])
        {
            if (V.B((d["layer"] || V.N(0)) != layer))
            {
                continue;
            }
            V dist = Calc.hypot((d["x"] - actor["x"]), (d["y"] - actor["y"]));
            if (V.B(dist <= bestDist))
            {
                bestDist = dist;
                best = d;
            }
        }
        return best;
    }

    public static V interactDoor(V state = null, V actor = null, V door = null, V options3 = null)
    {
        state ??= V.U;
        actor ??= V.U;
        door ??= V.U;
        options3 ??= V.Obj();
        V kick = V.Default(options3["kick"], () => V.B(false));
        if (((V.B(!actor.Truth) || V.B(!actor["alive"].Truth)) || V.B(!door.Truth)))
        {
            return V.B(false);
        }
        if (V.B(door["kickCooldown"] > V.N(0)))
        {
            return V.B(false);
        }
        V key = tileKey((door["layer"] || V.N(0)), door["tx"], door["ty"]);
        V opening = V.B(!door["open"].Truth);
        door["open"] = opening;
        door["kickCooldown"] = V.N(0.25);
        if (opening)
        {
            state["dynWorld"]["openDoors"].add(key);
        }
        else
        {
            state["dynWorld"]["openDoors"].delete(key);
        }
        V stunnedCount = V.N(0);
        if ((opening && kick))
        {
            V mask = getMaskConfig(state, actor);
            V kickRange = (COMBAT_CONFIG["doorKickRange"] * (mask["doorKickMult"] || V.N(1.0)));
            V stunDur = (mask["doorStunDuration"] || COMBAT_CONFIG["doorStunDuration"]);
            V doorDmg = (mask["doorDamage"] || V.N(0));
            foreach (V other in state["actors"])
            {
                if ((V.B(!other["alive"].Truth) || V.B(other["team"] == actor["team"])))
                {
                    continue;
                }
                if (V.B((other["layer"] || V.N(0)) != (door["layer"] || V.N(0))))
                {
                    continue;
                }
                V dist = Calc.hypot((other["x"] - door["x"]), (other["y"] - door["y"]));
                if (V.B(dist <= kickRange))
                {
                    other["stunTimer"] = Calc.max((other["stunTimer"] || V.N(0)), stunDur);
                    if (V.B(!other["isHumanControlled"].Truth))
                    {
                        other["aiState"] = V.S("blinded");
                        other["blindTimer"] = Calc.max((other["blindTimer"] || V.N(0)), stunDur);
                    }
                    stunnedCount += V.N(1);
                    if (V.B(doorDmg > V.N(0)))
                    {
                        applyDamage(state, other, doorDmg, V.Obj()
                            .With("attackerId", actor["id"])
                            .With("attackerTeam", actor["team"])
                            .With("weaponId", V.S("knife"))
                            .With("armorPen", V.N(0.9))
                            .With("headshot", V.B(false))
                            .With("hitAngle", Calc.atan2((other["y"] - door["y"]), (other["x"] - door["x"]))));
                    }
                }
            }
        }
        emitEvent(state, V.S("door_toggle"), V.Obj()
            .With("doorId", door["id"])
            .With("open", door["open"])
            .With("kicked", V.AsBool((opening && kick)))
            .With("material", (door["material"] || V.S("wood")))
            .With("stunnedCount", stunnedCount)
            .With("x", door["x"])
            .With("y", door["y"])
            .With("layer", (door["layer"] || V.N(0))));
        addSoundRipple(state, door["x"], door["y"], (door["layer"] || V.N(0)), (kick ? V.N(115) : V.N(75)), V.S("door"), actor["team"]);
        return V.B(true);
    }

    public static V checkFloorPortals(V state = null, V actor = null, V prevX = null, V prevY = null)
    {
        state ??= V.U;
        actor ??= V.U;
        prevX ??= V.U;
        prevY ??= V.U;
        foreach (V p in (state["map"]["floorPortals"] || V.Arr()))
        {
            V side = passageFrom(p, (actor["layer"] || V.N(0)));
            if (V.B(!side.Truth))
            {
                continue;
            }
            V x = actor["x"];
            V y = actor["y"];
            if (p["direction"])
            {
                V dx = (side["destX"] - side["x"]);
                V dy = (side["destY"] - side["y"]);
                V length = Calc.hypot(dx, dy);
                if (V.B(!length.Truth))
                {
                    continue;
                }
                V midX = ((side["x"] + side["destX"]) / V.N(2));
                V midY = ((side["y"] + side["destY"]) / V.N(2));
                V oldDepth = (((prevX - midX) * dx) + ((prevY - midY) * dy));
                V depth = (((x - midX) * dx) + ((y - midY) * dy));
                if ((V.B(oldDepth > V.N(0)) || V.B(depth <= V.N(0))))
                {
                    continue;
                }
                V fraction = ((-oldDepth) / (depth - oldDepth));
                V crossX = (prevX + ((x - prevX) * fraction));
                V crossY = (prevY + ((y - prevY) * fraction));
                if (V.B(Calc.abs((((crossX - midX) * dy) - ((crossY - midY) * dx))) > (length * p["halfWidth"])))
                {
                    continue;
                }
            }
            else
            {
                V r = (p["radius"] || V.N(24));
                if ((V.B(Calc.hypot((x - side["x"]), (y - side["y"])) > r) || V.B(Calc.hypot((prevX - side["x"]), (prevY - side["y"])) <= r)))
                {
                    continue;
                }
                x = side["destX"];
                y = side["destY"];
            }
            if (circleHitsSolid(state["map"], x, y, actor["radius"], side["targetLayer"], state["dynWorld"]))
            {
                continue;
            }
            V.assign(actor, V.Obj().With("x", x).With("y", y).With("layer", side["targetLayer"]));
            emitEvent(state, V.S("layer_change"), V.Obj()
                .With("actorId", actor["id"])
                .With("isPlayer", V.B(actor["id"] == state["controlledActorId"]))
                .With("layer", actor["layer"])
                .With("portalName", p["name"])
                .With("x", x)
                .With("y", y));
            return V.B(true);
        }
        return V.B(false);
    }

    public static V handleRadioCommand(V state = null, V actor = null, V radio = null)
    {
        state ??= V.U;
        actor ??= V.U;
        radio ??= V.U;
        if ((V.B(!actor.Truth) || V.B(!actor["alive"].Truth)))
        {
            return V.U;
        }
        V allies = state["bots"].filter(V.F(args54 => { V b = V.Arg(args54, 0); return ((b["alive"] && V.B(!b["isHumanControlled"].Truth)) && V.B(b["team"] == actor["team"])); }));
        V text = V.S("");
        if (V.B(radio == V.S("FOLLOW")))
        {
            text = V.S("За мной!");
            foreach (V b55 in allies)
            {
                b55["radioOrder"] = V.Obj().With("type", V.S("FOLLOW")).With("targetActorId", actor["id"]).With("timer", V.N(16));
                b55["path"] = V.Arr();
            }
        }
        else
        {
            if (V.B(radio == V.S("HOLD")))
            {
                text = V.S("Держать позицию!");
                foreach (V b56 in allies)
                {
                    b56["radioOrder"] = V.Obj().With("type", V.S("HOLD")).With("x", b56["x"]).With("y", b56["y"]).With("layer", (b56["layer"] || V.N(0))).With("timer", V.N(18));
                    b56["path"] = V.Arr();
                }
            }
            else
            {
                if ((V.B(radio == V.S("GO_A")) || V.B(radio == V.S("GO_B"))))
                {
                    V siteId = (V.B(radio == V.S("GO_A")) ? V.S("A") : V.S("B"));
                    text = V.S("Идём на " + siteId.Text + "!");
                    V site = (state["map"]["sites"].find(V.F(args57 => { V s = V.Arg(args57, 0); return V.B(s["id"] == siteId); })) || state["map"]["sites"][V.N(0)]);
                    if (site)
                    {
                        foreach (V b58 in allies)
                        {
                            b58["targetSiteId"] = site["id"];
                            b58["radioOrder"] = V.Obj()
                                .With("type", V.S("GO_SITE"))
                                .With("siteId", site["id"])
                                .With("x", site["x"])
                                .With("y", site["y"])
                                .With("layer", (site["layer"] || V.N(0)))
                                .With("timer", V.N(22));
                            b58["path"] = V.Arr();
                        }
                    }
                }
                else
                {
                    if (V.B(radio == V.S("DROP_WEAPON")))
                    {
                        text = V.S("Сбрось оружие!");
                        V donor = V.Null;
                        V bestDist = V.N(double.PositiveInfinity);
                        foreach (V b59 in allies)
                        {
                            V econ = findBotEconomy(state, b59);
                            V canBuyDrop = ((V.B(state["phase"] == V.S("buy")) && econ) && V.B(econ["credits"] >= V.N(2700)));
                            V canGiveOwn = V.AsBool(b59["weapons"]["primary"]);
                            if ((V.B(!canBuyDrop.Truth) && V.B(!canGiveOwn.Truth)))
                            {
                                continue;
                            }
                            V d = Calc.hypot((b59["x"] - actor["x"]), (b59["y"] - actor["y"]));
                            if (V.B(d < bestDist))
                            {
                                bestDist = d;
                                donor = b59;
                            }
                        }
                        if (donor)
                        {
                            V econ60 = findBotEconomy(state, donor);
                            V rifleId = (V.B(donor["team"] == V.S("T")) ? V.S("ak47") : V.S("m4a4"));
                            V riflePrice = CS2_WEAPONS[rifleId]["price"];
                            V droppedInst = V.Null;
                            if (((V.B(state["phase"] == V.S("buy")) && econ60) && V.B(econ60["credits"] >= riflePrice)))
                            {
                                econ60["credits"] -= riflePrice;
                                droppedInst = createWeaponInstance(rifleId);
                            }
                            else
                            {
                                if (donor["weapons"]["primary"])
                                {
                                    droppedInst = donor["weapons"]["primary"];
                                    donor["weapons"]["primary"] = V.Null;
                                    if (econ60)
                                    {
                                        econ60["primary"] = V.Null;
                                    }
                                    donor["activeSlot"] = (donor["weapons"]["secondary"] ? V.S("secondary") : V.S("melee"));
                                }
                            }
                            if (droppedInst)
                            {
                                V ang = Calc.atan2((actor["y"] - donor["y"]), (actor["x"] - donor["x"]));
                                V item = V.Obj()
                                    .With("id", state["nextEntityId"]++)
                                    .With("kind", V.S("weapon"))
                                    .With("weaponId", droppedInst["id"])
                                    .With("slot", V.S("primary"))
                                    .With("ammo", droppedInst["ammo"])
                                    .With("reserve", droppedInst["reserve"])
                                    .With("magSize", droppedInst["magSize"])
                                    .With("x", (actor["x"] - (Calc.cos(ang) * V.N(18))))
                                    .With("y", (actor["y"] - (Calc.sin(ang) * V.N(18))))
                                    .With("layer", (actor["layer"] || V.N(0)))
                                    .With("vx", (Calc.cos(ang) * V.N(70)))
                                    .With("vy", (Calc.sin(ang) * V.N(70)))
                                    .With("pickupLockTimer", V.N(0.12))
                                    .With("droppedById", donor["id"]);
                                state["droppedItems"].push(item);
                                emitEvent(state, V.S("item_dropped"), V.Obj()
                                    .With("kind", V.S("weapon"))
                                    .With("weaponId", droppedInst["id"])
                                    .With("actorId", donor["id"])
                                    .With("x", item["x"])
                                    .With("y", item["y"]));
                                text = V.S("" + donor["name"].Text + " скинул " + CS2_WEAPONS[droppedInst["id"]]["shortName"].Text + "");
                            }
                        }
                    }
                }
            }
        }
        emitEvent(state, V.S("radio_command"), V.Obj().With("radio", radio).With("actorId", actor["id"]).With("actorName", actor["name"]).With("text", text));
        return V.U;
    }

    public static V resolveCommandActor(V state = null, V cmd = null)
    {
        state ??= V.U;
        cmd ??= V.U;
        if (cmd["actorId"])
        {
            V found = state["actors"].find(V.F(args61 => { V a = V.Arg(args61, 0); return V.B(a["id"] == cmd["actorId"]); }));
            if (found)
            {
                return found;
            }
        }
        return getControlledActor(state);
    }

    public static V dispatchCommand(V state = null, V cmd = null)
    {
        state ??= V.U;
        cmd ??= V.U;
        if ((V.B(!cmd.Truth) || V.B(!cmd["type"].Truth)))
        {
            return state;
        }
        switch (cmd["type"].Text)
        {
            case "SET_LOADOUT_OPTIONS":
                {
                    if (cmd["mapId"])
                    {
                        state["mapId"] = cmd["mapId"];
                        state["map"] = getMapById(cmd["mapId"]);
                    }
                    if ((V.B(cmd["playerSide"] == V.S("T")) || V.B(cmd["playerSide"] == V.S("CT"))))
                    {
                        state["playerSide"] = cmd["playerSide"];
                        state["economy"]["secondary"] = getDefaultPistolId(state["playerSide"], state["loadout"]);
                    }
                    if (V.B(V.S(cmd["playerName"].TypeName) == V.S("string")))
                    {
                        state["playerName"] = normalizePlayerName(cmd["playerName"]);
                        if (state["player"])
                        {
                            state["player"]["name"] = state["playerName"];
                            ensureScoreboardEntry(state, state["player"]);
                        }
                    }
                    if ((cmd["difficulty"] && BOT_DIFFICULTIES[cmd["difficulty"]]))
                    {
                        state["difficulty"] = cmd["difficulty"];
                    }
                    if ((cmd["hotlineMask"] && HOTLINE_MASKS[cmd["hotlineMask"]]))
                    {
                        state["hotlineMask"] = cmd["hotlineMask"];
                    }
                    if (cmd["loadout"])
                    {
                        state["loadout"] = normalizeLoadout(cmd["loadout"]);
                        if (V.B(state["phase"] == V.S("title")))
                        {
                            state["economy"]["secondary"] = getDefaultPistolId(state["playerSide"], state["loadout"]);
                        }
                    }
                    if (V.B(state["phase"] == V.S("title")))
                    {
                        initRoundActors(state);
                    }
                    break;
                }
            case "START_MATCH":
                {
                    resetMatchState(state, (cmd["mode"] || V.S("competitive")), cmd);
                    emitEvent(state, V.S("match_started"), V.Obj().With("mode", state["mode"]));
                    break;
                }
            case "START_TRAINING":
                {
                    resetMatchState(state, V.S("practice"), cmd);
                    emitEvent(state, V.S("match_started"), V.Obj().With("mode", V.S("practice")));
                    break;
                }
            case "RESTART_MATCH":
                {
                    resetMatchState(state, state["mode"], cmd);
                    emitEvent(state, V.S("match_started"), V.Obj().With("mode", state["mode"]));
                    break;
                }
            case "BUY_ITEM":
                {
                    V actor = (cmd["actorId"] ? state["actors"].find(V.F(args62 => { V a = V.Arg(args62, 0); return V.B(a["id"] == cmd["actorId"]); })) : state["player"]);
                    attemptBuy(state, cmd["itemId"], actor, V.Obj().With("dropToTeammate", V.AsBool(cmd["dropToTeammate"])));
                    break;
                }
            case "AUTOBUY":
                {
                    V actor65 = (cmd["actorId"] ? state["actors"].find(V.F(args63 => { V a64 = V.Arg(args63, 0); return V.B(a64["id"] == cmd["actorId"]); })) : state["player"]);
                    performAutobuy(state, actor65);
                    break;
                }
            case "REBUY":
                {
                    V actor68 = (cmd["actorId"] ? state["actors"].find(V.F(args66 => { V a67 = V.Arg(args66, 0); return V.B(a67["id"] == cmd["actorId"]); })) : state["player"]);
                    V list = (V.isArray(state["lastBuyItems"]) ? state["lastBuyItems"].slice() : V.Arr());
                    foreach (V itemId in list)
                    {
                        attemptBuy(state, itemId, actor68);
                    }
                    break;
                }
            case "SKIP_BUY":
                {
                    beginLivePhase(state);
                    break;
                }
            case "NEXT_ROUND":
                {
                    if (V.B(state["phase"] == V.S("round_end")))
                    {
                        V doHalf = V.AsBool((state["lastRoundOutcome"] && state["lastRoundOutcome"]["halftimeTriggered"]));
                        V doOT = V.AsBool((state["lastRoundOutcome"] && state["lastRoundOutcome"]["overtimeTriggered"]));
                        state["roundNumber"] += V.N(1);
                        state["_currentRoundBuys"] = V.Arr();
                        if (doHalf)
                        {
                            applyHalftimeSwap(state);
                        }
                        if ((doOT || state["overtime"]))
                        {
                            state["economy"]["credits"] = Calc.max(state["economy"]["credits"], ECONOMY_CONFIG["overtimeCredits"]);
                            foreach (V team in V.Arr(V.S("T"), V.S("CT")))
                            {
                                foreach (V e in state["botEconomies"][team])
                                {
                                    e["credits"] = Calc.max(e["credits"], ECONOMY_CONFIG["overtimeCredits"]);
                                }
                            }
                        }
                        setupRound(state, V.Obj().With("preserveTrainingEcho", V.B(state["mode"] == V.S("practice"))));
                        emitEvent(state, V.S("next_round"), V.Obj().With("roundNumber", state["roundNumber"]).With("halftime", doHalf).With("overtime", state["overtime"]));
                    }
                    break;
                }
            case "TRAINING_RETRY":
                {
                    performTrainingRetry(state);
                    break;
                }
            case "SELECT_SLOT":
                {
                    V p = resolveCommandActor(state, cmd);
                    if ((V.B(!p.Truth) || V.B(!p["alive"].Truth)))
                    {
                        break;
                    }
                    V curW = getActorWeaponInstance(p);
                    V switched = V.B(false);
                    if (((V.B(cmd["slot"] == V.S("primary")) && p["weapons"]["primary"]) && V.B(p["activeSlot"] != V.S("primary"))))
                    {
                        p["activeSlot"] = V.S("primary");
                        switched = V.B(true);
                    }
                    else
                    {
                        if (((V.B(cmd["slot"] == V.S("secondary")) && p["weapons"]["secondary"]) && V.B(p["activeSlot"] != V.S("secondary"))))
                        {
                            p["activeSlot"] = V.S("secondary");
                            switched = V.B(true);
                        }
                        else
                        {
                            if ((V.B(cmd["slot"] == V.S("melee")) && V.B(p["activeSlot"] != V.S("melee"))))
                            {
                                p["activeSlot"] = V.S("melee");
                                switched = V.B(true);
                            }
                            else
                            {
                                if ((((V.B(cmd["slot"] == V.S("zeus")) && p["weapons"]["zeus"]) && V.B(p["weapons"]["zeus"]["ammo"] > V.N(0))) && V.B(p["activeSlot"] != V.S("zeus"))))
                                {
                                    p["activeSlot"] = V.S("zeus");
                                    switched = V.B(true);
                                }
                                else
                                {
                                    if (V.B(cmd["slot"] == V.S("grenade")))
                                    {
                                        V owned = getOwnedGrenadeTypes(p);
                                        if (V.B(owned["length"] > V.N(0)))
                                        {
                                            if ((cmd["grenadeType"] && owned.includes(cmd["grenadeType"])))
                                            {
                                                p["activeGrenadeType"] = cmd["grenadeType"];
                                                p["activeSlot"] = V.S("grenade");
                                                switched = V.B(true);
                                            }
                                            else
                                            {
                                                if (V.B(p["activeSlot"] != V.S("grenade")))
                                                {
                                                    p["activeGrenadeType"] = (owned.includes(p["activeGrenadeType"]) ? p["activeGrenadeType"] : owned[V.N(0)]);
                                                    p["activeSlot"] = V.S("grenade");
                                                    switched = V.B(true);
                                                }
                                                else
                                                {
                                                    V idx = owned.indexOf(p["activeGrenadeType"]);
                                                    p["activeGrenadeType"] = owned[((idx + V.N(1)) % owned["length"])];
                                                    switched = V.B(true);
                                                }
                                            }
                                        }
                                    }
                                    else
                                    {
                                        if (((((V.B(cmd["slot"] == V.S("c4")) && V.B(state["map"]["modeType"] != V.S("hostage"))) && V.B(!state["c4"]["planted"].Truth)) && V.B(state["c4"]["carrierId"] == p["id"])) && V.B(p["activeSlot"] != V.S("c4"))))
                                        {
                                            p["activeSlot"] = V.S("c4");
                                            switched = V.B(true);
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if (switched)
                    {
                        p["scoped"] = V.B(false);
                    }
                    if (((switched && curW) && curW["reloading"]))
                    {
                        curW["reloading"] = V.B(false);
                        curW["reloadTimer"] = V.N(0);
                        if (V.B(p["id"] == state["controlledActorId"]))
                        {
                            emitEvent(state, V.S("reload_cancel"), V.Obj().With("weaponId", curW["id"]));
                        }
                    }
                    break;
                }
            case "CYCLE_WEAPON":
                {
                    V p69 = resolveCommandActor(state, cmd);
                    if ((V.B(!p69.Truth) || V.B(!p69["alive"].Truth)))
                    {
                        break;
                    }
                    V items = V.Arr();
                    if (p69["weapons"]["primary"])
                    {
                        items.push(V.Obj().With("slot", V.S("primary")));
                    }
                    if (p69["weapons"]["secondary"])
                    {
                        items.push(V.Obj().With("slot", V.S("secondary")));
                    }
                    items.push(V.Obj().With("slot", V.S("melee")));
                    if ((p69["weapons"]["zeus"] && V.B(p69["weapons"]["zeus"]["ammo"] > V.N(0))))
                    {
                        items.push(V.Obj().With("slot", V.S("zeus")));
                    }
                    foreach (V gType in getOwnedGrenadeTypes(p69))
                    {
                        items.push(V.Obj().With("slot", V.S("grenade")).With("grenadeType", gType));
                    }
                    if (((V.B(state["map"]["modeType"] != V.S("hostage")) && V.B(!state["c4"]["planted"].Truth)) && V.B(state["c4"]["carrierId"] == p69["id"])))
                    {
                        items.push(V.Obj().With("slot", V.S("c4")));
                    }
                    if (V.B(items["length"] <= V.N(1)))
                    {
                        break;
                    }
                    V curIdx = items.findIndex(V.F(args70 => { V it = V.Arg(args70, 0); return (V.B(it["slot"] == V.S("grenade")) ? (V.B(p69["activeSlot"] == V.S("grenade")) && V.B(p69["activeGrenadeType"] == it["grenadeType"])) : V.B(it["slot"] == p69["activeSlot"])); }));
                    if (V.B(curIdx < V.N(0)))
                    {
                        curIdx = V.N(0);
                    }
                    V step = (V.B(cmd["dir"] < V.N(0)) ? (-V.N(1)) : V.N(1));
                    V next = items[(((curIdx + step) + items["length"]) % items["length"])];
                    dispatchCommand(state, V.Obj().With("type", V.S("SELECT_SLOT")).With("slot", next["slot"]).With("grenadeType", next["grenadeType"]).With("actorId", p69["id"]));
                    break;
                }
            case "THROW_HELD_GRENADE":
                {
                    if (((V.B(state["phase"] != V.S("live")) && V.B(state["phase"] != V.S("planted"))) || state["paused"]))
                    {
                        break;
                    }
                    V p71 = resolveCommandActor(state, cmd);
                    if (((V.B(!p71.Truth) || V.B(!p71["alive"].Truth)) || V.B(p71["activeSlot"] != V.S("grenade"))))
                    {
                        break;
                    }
                    V owned72 = getOwnedGrenadeTypes(p71);
                    V gType73 = ((p71["activeGrenadeType"] && V.B((p71["grenades"][p71["activeGrenadeType"]] || V.N(0)) > V.N(0))) ? p71["activeGrenadeType"] : owned72[V.N(0)]);
                    if (gType73)
                    {
                        V target = ((V.B(cmd["x"] != V.U) && V.B(cmd["y"] != V.U)) ? V.Obj().With("x", cmd["x"]).With("y", cmd["y"]) : V.Null);
                        V ok = tryThrowGrenade(state, p71, gType73, target, V.Obj().With("shortThrow", V.AsBool(cmd["shortThrow"])));
                        if (ok)
                        {
                            V rest = getOwnedGrenadeTypes(p71);
                            if ((V.B(rest["length"] > V.N(0)) && V.B((p71["grenades"][gType73] || V.N(0)) > V.N(0))))
                            {
                                p71["activeGrenadeType"] = gType73;
                            }
                            else
                            {
                                p71["activeSlot"] = (p71["weapons"]["primary"] ? V.S("primary") : (p71["weapons"]["secondary"] ? V.S("secondary") : V.S("melee")));
                                p71["activeGrenadeType"] = (rest[V.N(0)] || V.Null);
                            }
                        }
                    }
                    break;
                }
            case "TOGGLE_ALT_FIRE":
                {
                    V p74 = resolveCommandActor(state, cmd);
                    if ((V.B(!p74.Truth) || V.B(!p74["alive"].Truth)))
                    {
                        break;
                    }
                    V w = getActorWeaponInstance(p74);
                    V cfg = (w ? CS2_WEAPONS[w["id"]] : V.Null);
                    if (V.B(!cfg.Truth))
                    {
                        break;
                    }
                    if (cfg["canToggleSilencer"])
                    {
                        w["silenced"] = V.B(!w["silenced"].Truth);
                        emitEvent(state, V.S("silencer_toggle"), V.Obj()
                            .With("weaponId", cfg["id"])
                            .With("silenced", w["silenced"])
                            .With("isPlayer", V.B(p74["id"] == state["controlledActorId"]))
                            .With("x", p74["x"])
                            .With("y", p74["y"])
                            .With("layer", (p74["layer"] || V.N(0))));
                    }
                    else
                    {
                        if (cfg["canBurst"])
                        {
                            w["burstMode"] = V.B(!w["burstMode"].Truth);
                            emitEvent(state, V.S("burst_toggle"), V.Obj().With("weaponId", cfg["id"]).With("burstMode", w["burstMode"]).With("isPlayer", V.B(p74["id"] == state["controlledActorId"])));
                        }
                    }
                    break;
                }
            case "EXECUTE_DOWNED":
                {
                    if ((V.B(state["phase"] != V.S("live")) && V.B(state["phase"] != V.S("planted"))))
                    {
                        break;
                    }
                    V p75 = resolveCommandActor(state, cmd);
                    if ((V.B(!p75.Truth) || V.B(!p75["alive"].Truth)))
                    {
                        break;
                    }
                    V pLayer = (p75["layer"] || V.N(0));
                    V downed = state["actors"].find(V.F(args76 => { V a77 = V.Arg(args76, 0); return ((((a77["alive"] && V.B(a77["team"] != p75["team"])) && V.B((a77["layer"] || V.N(0)) == pLayer)) && V.B(a77["downedTimer"] > V.N(0))) && V.B(Calc.hypot((a77["x"] - p75["x"]), (a77["y"] - p75["y"])) <= V.N(44))); }));
                    if (downed)
                    {
                        downed["downedTimer"] = V.N(0);
                        if (V.B(state["mode"] == V.S("hotline")))
                        {
                            state["hotlineScore"] = ((state["hotlineScore"] || V.N(0)) + V.N(900));
                        }
                        applyDamage(state, downed, V.N(999), V.Obj()
                            .With("attackerId", p75["id"])
                            .With("attackerTeam", p75["team"])
                            .With("weaponId", V.S("knife"))
                            .With("armorPen", V.N(1.0))
                            .With("headshot", V.B(true))
                            .With("execution", V.B(true))
                            .With("hitAngle", Calc.atan2((downed["y"] - p75["y"]), (downed["x"] - p75["x"]))));
                        emitEvent(state, V.S("execution_finish"), V.Obj().With("x", downed["x"]).With("y", downed["y"]).With("layer", pLayer).With("victimName", downed["name"]));
                    }
                    break;
                }
            case "TOGGLE_SCOPE":
                {
                    V p78 = resolveCommandActor(state, cmd);
                    if ((V.B(!p78.Truth) || V.B(!p78["alive"].Truth)))
                    {
                        break;
                    }
                    V w79 = getActorWeaponInstance(p78);
                    V cfg80 = (w79 ? CS2_WEAPONS[w79["id"]] : V.Null);
                    if (((cfg80 && cfg80["hasScope"]) && V.B(!w79["reloading"].Truth)))
                    {
                        p78["scoped"] = (V.B(V.S(cmd["scoped"].TypeName) == V.S("boolean")) ? cmd["scoped"] : V.B(!p78["scoped"].Truth));
                        emitEvent(state, V.S("scope_toggle"), V.Obj()
                            .With("scoped", p78["scoped"])
                            .With("weaponId", cfg80["id"])
                            .With("isPlayer", V.B(p78["id"] == state["controlledActorId"]))
                            .With("x", p78["x"])
                            .With("y", p78["y"]));
                    }
                    else
                    {
                        p78["scoped"] = V.B(false);
                    }
                    break;
                }
            case "KNIFE_HEAVY":
                {
                    if ((V.B(state["phase"] != V.S("live")) && V.B(state["phase"] != V.S("planted"))))
                    {
                        break;
                    }
                    V p81 = resolveCommandActor(state, cmd);
                    if (((V.B(!p81.Truth) || V.B(!p81["alive"].Truth)) || V.B(p81["activeSlot"] != V.S("melee"))))
                    {
                        break;
                    }
                    V w82 = p81["weapons"]["melee"];
                    if ((w82 && V.B(w82["cooldown"] <= V.N(0))))
                    {
                        fireActorWeapon(state, p81, V.Obj().With("heavy", V.B(true)));
                    }
                    break;
                }
            case "INTERACT_DOOR":
                {
                    if (((V.B(state["phase"] != V.S("buy")) && V.B(state["phase"] != V.S("live"))) && V.B(state["phase"] != V.S("planted"))))
                    {
                        break;
                    }
                    V p83 = resolveCommandActor(state, cmd);
                    V door = findNearestDoor(state, p83, V.N(44));
                    if (door)
                    {
                        interactDoor(state, p83, door, V.Obj().With("kick", (V.AsBool(cmd["kick"]) || V.B(state["mode"] == V.S("hotline")))));
                    }
                    break;
                }
            case "RADIO_COMMAND":
                {
                    if (((V.B(state["phase"] != V.S("buy")) && V.B(state["phase"] != V.S("live"))) && V.B(state["phase"] != V.S("planted"))))
                    {
                        break;
                    }
                    V p84 = resolveCommandActor(state, cmd);
                    handleRadioCommand(state, p84, cmd["radio"]);
                    break;
                }
            case "DROP_ITEM":
                {
                    V p85 = resolveCommandActor(state, cmd);
                    dropActiveItem(state, p85);
                    break;
                }
            case "PICKUP_ITEM":
                {
                    V p86 = resolveCommandActor(state, cmd);
                    if (((p86 && p86["alive"]) && ((V.B(state["phase"] == V.S("buy")) || V.B(state["phase"] == V.S("live"))) || V.B(state["phase"] == V.S("planted")))))
                    {
                        V near = findNearestPickupItem(state, p86, V.N(48));
                        if (near)
                        {
                            equipGroundItem(state, p86, near, V.Obj().With("allowSwap", V.B(true)));
                        }
                    }
                    break;
                }
            case "CYCLE_SPECTATE":
                {
                    if (((V.B(state["phase"] == V.S("live")) || V.B(state["phase"] == V.S("planted"))) && V.B(!getControlledActor(state)["alive"].Truth)))
                    {
                        V allies = state["actors"].filter(V.F(args87 => { V a88 = V.Arg(args87, 0); return (a88["alive"] && V.B(a88["team"] == state["playerSide"])); }));
                        if (V.B(allies["length"] > V.N(0)))
                        {
                            V curIdx91 = allies.findIndex(V.F(args89 => { V a90 = V.Arg(args89, 0); return V.B(a90["id"] == state["spectateActorId"]); }));
                            V next92 = allies[((curIdx91 + V.N(1)) % allies["length"])];
                            state["spectateActorId"] = next92["id"];
                        }
                    }
                    break;
                }
            case "TAKE_CONTROL_BOT":
                {
                    if ((V.B(state["phase"] != V.S("live")) && V.B(state["phase"] != V.S("planted"))))
                    {
                        break;
                    }
                    V cur = getControlledActor(state);
                    if ((cur && cur["alive"]))
                    {
                        break;
                    }
                    V targetId = (cmd["botId"] || state["spectateActorId"]);
                    V bot = (targetId ? state["actors"].find(V.F(args93 => { V a94 = V.Arg(args93, 0); return (((V.B(a94["id"] == targetId) && a94["alive"]) && V.B(a94["team"] == state["playerSide"])) && V.B(!a94["isHumanControlled"].Truth)); })) : V.Null);
                    if (V.B(!bot.Truth))
                    {
                        bot = state["actors"].find(V.F(args95 => { V a96 = V.Arg(args95, 0); return ((a96["alive"] && V.B(a96["team"] == state["playerSide"])) && V.B(!a96["isHumanControlled"].Truth)); }));
                    }
                    if (bot)
                    {
                        bot["isHumanControlled"] = V.B(true);
                        bot["aiState"] = V.S("human");
                        bot["path"] = V.Arr();
                        bot["triggerReleased"] = V.B(true);
                        state["controlledActorId"] = bot["id"];
                        state["spectateActorId"] = bot["id"];
                        state["input"]["aimX"] = (bot["x"] + (Calc.cos(bot["angle"]) * V.N(140)));
                        state["input"]["aimY"] = (bot["y"] + (Calc.sin(bot["angle"]) * V.N(140)));
                        emitEvent(state, V.S("bot_takeover"), V.Obj().With("botId", bot["id"]).With("botName", bot["name"]));
                    }
                    break;
                }
            case "RELOAD":
                {
                    if ((V.B(state["phase"] == V.S("live")) || V.B(state["phase"] == V.S("planted"))))
                    {
                        V p97 = resolveCommandActor(state, cmd);
                        if ((V.B(!p97.Truth) || V.B(!p97["alive"].Truth)))
                        {
                            break;
                        }
                        V w98 = getActorWeaponInstance(p97);
                        V cfg99 = CS2_WEAPONS[w98["id"]];
                        if ((((V.B(!w98["reloading"].Truth) && V.B(cfg99["reloadTime"] > V.N(0))) && V.B(w98["ammo"] < w98["magSize"])) && V.B(w98["reserve"] > V.N(0))))
                        {
                            w98["reloading"] = V.B(true);
                            w98["reloadTimer"] = cfg99["reloadTime"];
                            p97["animState"] = V.S("reload");
                            p97["animTime"] = V.N(0);
                            emitEvent(state, V.S("reload_start"), V.Obj()
                                .With("weaponId", w98["id"])
                                .With("reloadTime", cfg99["reloadTime"])
                                .With("isPlayer", V.B(p97["id"] == state["controlledActorId"]))
                                .With("x", p97["x"])
                                .With("y", p97["y"]));
                        }
                    }
                    break;
                }
            case "LOCK_OR_PING":
                {
                    V p100 = resolveCommandActor(state, cmd);
                    if ((((V.B(state["phase"] == V.S("live")) || V.B(state["phase"] == V.S("planted"))) && p100) && p100["alive"]))
                    {
                        handleLockOrPing(state, cmd["x"], cmd["y"], p100);
                    }
                    break;
                }
            case "THROW_GRENADE":
                {
                    if (((V.B(state["phase"] == V.S("live")) || V.B(state["phase"] == V.S("planted"))) && V.B(!state["paused"].Truth)))
                    {
                        V p101 = resolveCommandActor(state, cmd);
                        V target102 = ((V.B(cmd["x"] != V.U) && V.B(cmd["y"] != V.U)) ? V.Obj().With("x", cmd["x"]).With("y", cmd["y"]) : V.Null);
                        tryThrowGrenade(state, p101, cmd["grenadeType"], target102, V.Obj().With("shortThrow", V.AsBool(cmd["shortThrow"])));
                    }
                    break;
                }
            case "TOGGLE_PAUSE":
                {
                    if (((V.B(state["phase"] == V.S("buy")) || V.B(state["phase"] == V.S("live"))) || V.B(state["phase"] == V.S("planted"))))
                    {
                        state["paused"] = (V.B(V.S(cmd["paused"].TypeName) == V.S("boolean")) ? cmd["paused"] : V.B(!state["paused"].Truth));
                        if (state["paused"])
                        {
                            dispatchCommand(state, V.Obj().With("type", V.S("CLEAR_INPUT")));
                        }
                        emitEvent(state, V.S("pause_changed"), V.Obj().With("paused", state["paused"]));
                    }
                    break;
                }
            case "SET_SETTINGS":
                {
                    if (V.B(V.S(cmd["muted"].TypeName) == V.S("boolean")))
                    {
                        state["settings"]["muted"] = cmd["muted"];
                    }
                    if (V.B(V.S(cmd["reducedEffects"].TypeName) == V.S("boolean")))
                    {
                        state["settings"]["reducedEffects"] = cmd["reducedEffects"];
                        if ((cmd["reducedEffects"] && V.B(state["settings"]["visualMode"] != V.S("clean"))))
                        {
                            state["settings"]["visualMode"] = V.S("clean");
                        }
                        else
                        {
                            if ((V.B(!cmd["reducedEffects"].Truth) && V.B(state["settings"]["visualMode"] == V.S("clean"))))
                            {
                                state["settings"]["visualMode"] = V.S("hotline");
                            }
                        }
                    }
                    if (((V.B(cmd["visualMode"] == V.S("hotline")) || V.B(cmd["visualMode"] == V.S("acid"))) || V.B(cmd["visualMode"] == V.S("clean"))))
                    {
                        state["settings"]["visualMode"] = cmd["visualMode"];
                        state["settings"]["reducedEffects"] = V.B(cmd["visualMode"] == V.S("clean"));
                    }
                    if (V.B(V.S(cmd["fogOfWar"].TypeName) == V.S("boolean")))
                    {
                        state["settings"]["fogOfWar"] = cmd["fogOfWar"];
                    }
                    if ((V.B(V.S(cmd["fogSoftness"].TypeName) == V.S("number")) && V.Finite(cmd["fogSoftness"])))
                    {
                        state["settings"]["fogSoftness"] = Calc.max(V.N(0), Calc.min(V.N(1), cmd["fogSoftness"]));
                    }
                    if ((V.B(V.S(cmd["wallDepth3d"].TypeName) == V.S("number")) && V.Finite(cmd["wallDepth3d"])))
                    {
                        state["settings"]["wallDepth3d"] = Calc.max(V.N(0), Calc.min(V.N(1), cmd["wallDepth3d"]));
                    }
                    if ((V.B(V.S(cmd["screenShake"].TypeName) == V.S("number")) && V.Finite(cmd["screenShake"])))
                    {
                        state["settings"]["screenShake"] = Calc.max(V.N(0), Calc.min(V.N(1), cmd["screenShake"]));
                    }
                    if (V.B(V.S(cmd["spatialAudio"].TypeName) == V.S("boolean")))
                    {
                        state["settings"]["spatialAudio"] = cmd["spatialAudio"];
                    }
                    if ((V.B(V.S(cmd["sfxVolume"].TypeName) == V.S("number")) && V.Finite(cmd["sfxVolume"])))
                    {
                        state["settings"]["sfxVolume"] = Calc.max(V.N(0), Calc.min(V.N(1), cmd["sfxVolume"]));
                    }
                    if ((V.B(V.S(cmd["footstepVolume"].TypeName) == V.S("number")) && V.Finite(cmd["footstepVolume"])))
                    {
                        state["settings"]["footstepVolume"] = Calc.max(V.N(0), Calc.min(V.N(1), cmd["footstepVolume"]));
                    }
                    if (V.B(V.S(cmd["showTrajectories"].TypeName) == V.S("boolean")))
                    {
                        state["settings"]["showTrajectories"] = cmd["showTrajectories"];
                    }
                    if (V.B(V.S(cmd["showDamageReport"].TypeName) == V.S("boolean")))
                    {
                        state["settings"]["showDamageReport"] = cmd["showDamageReport"];
                    }
                    if (V.B(V.S(cmd["musicEnabled"].TypeName) == V.S("boolean")))
                    {
                        state["settings"]["musicEnabled"] = cmd["musicEnabled"];
                    }
                    if ((V.B(V.S(cmd["musicVolume"].TypeName) == V.S("number")) && V.Finite(cmd["musicVolume"])))
                    {
                        state["settings"]["musicVolume"] = Calc.max(V.N(0), Calc.min(V.N(1), cmd["musicVolume"]));
                    }
                    if ((V.B(V.S(cmd["musicTrack"].TypeName) == V.S("string")) && V.B(cmd["musicTrack"]["length"] > V.N(0))))
                    {
                        state["settings"]["musicTrack"] = cmd["musicTrack"];
                    }
                    emitEvent(state, V.S("settings_changed"), V.Obj().Merge(state["settings"]));
                    break;
                }
            case "CLEAR_INPUT":
                {
                    state["input"]["up"] = V.B(false);
                    state["input"]["down"] = V.B(false);
                    state["input"]["left"] = V.B(false);
                    state["input"]["right"] = V.B(false);
                    state["input"]["walk"] = V.B(false);
                    state["input"]["fire"] = V.B(false);
                    state["input"]["interact"] = V.B(false);
                    state["input"]["reload"] = V.B(false);
                    state["input"]["shiftLook"] = V.B(false);
                    V ctrl = getControlledActor(state);
                    if (ctrl)
                    {
                        ctrl["triggerReleased"] = V.B(true);
                    }
                    break;
                }
            case "INPUT_STATE":
                {
                    if ((cmd["actorId"] && V.B(cmd["actorId"] != state["controlledActorId"])))
                    {
                        if (V.B(!state["remoteInputs"][cmd["actorId"]].Truth))
                        {
                            state["remoteInputs"][cmd["actorId"]] = createEmptyInput();
                        }
                        V.assign(state["remoteInputs"][cmd["actorId"]], cmd["input"]);
                    }
                    else
                    {
                        V.assign(state["input"], cmd["input"]);
                    }
                    break;
                }
            default:
                break;
        }
        return state;
    }

    public static V computeThrowTarget(V state = null, V actor = null, V maxRange = null, V aimX = null, V aimY = null)
    {
        state ??= V.U;
        actor ??= V.U;
        maxRange ??= V.U;
        aimX ??= V.U;
        aimY ??= V.U;
        V dx = (aimX - actor["x"]);
        V dy = (aimY - actor["y"]);
        V dist = Calc.hypot(dx, dy);
        V throwDist = Calc.min(maxRange, Calc.max(V.N(44), dist));
        V ang = (V.B(dist > V.N(0.001)) ? Calc.atan2(dy, dx) : actor["angle"]);
        V rawX = (actor["x"] + (Calc.cos(ang) * throwDist));
        V rawY = (actor["y"] + (Calc.sin(ang) * throwDist));
        V hit = raycastWalls(state["map"], actor["x"], actor["y"], rawX, rawY, V.N(4));
        return V.Obj().With("x", (hit["hit"] ? (hit["x"] - (Calc.cos(ang) * V.N(14))) : rawX)).With("y", (hit["hit"] ? (hit["y"] - (Calc.sin(ang) * V.N(14))) : rawY));
    }

    public static V tryThrowGrenade(V state = null, V actor = null, V grenadeType = null, V targetOverride = null, V options4 = null)
    {
        state ??= V.U;
        actor ??= V.U;
        grenadeType ??= V.U;
        targetOverride ??= V.Null;
        options4 ??= V.Obj();
        V shortThrow = V.Default(options4["shortThrow"], () => V.B(false));
        if ((V.B(!actor.Truth) || V.B(!actor["alive"].Truth)))
        {
            return V.B(false);
        }
        V type = grenadeType;
        if (V.B(type == V.S("fire_nade")))
        {
            type = (V.B((actor["grenades"]["molotov"] || V.N(0)) > V.N(0)) ? V.S("molotov") : V.S("incendiary"));
        }
        V cfg = CS2_GRENADES[type];
        if (V.B(!cfg.Truth))
        {
            return V.B(false);
        }
        if (V.B((actor["grenades"][type] || V.N(0)) <= V.N(0)))
        {
            return V.B(false);
        }
        actor["grenades"][type] -= V.N(1);
        if (V.B(actor["id"] == V.S("player")))
        {
            state["economy"]["grenades"][type] = actor["grenades"][type];
        }
        V aimX = V.U;
        V aimY = V.U;
        if (targetOverride)
        {
            aimX = targetOverride["x"];
            aimY = targetOverride["y"];
        }
        else
        {
            if (V.B(actor["id"] == state["controlledActorId"]))
            {
                aimX = state["input"]["aimX"];
                aimY = state["input"]["aimY"];
            }
            else
            {
                if ((state["remoteInputs"] && state["remoteInputs"][actor["id"]]))
                {
                    aimX = state["remoteInputs"][actor["id"]]["aimX"];
                    aimY = state["remoteInputs"][actor["id"]]["aimY"];
                }
                else
                {
                    aimX = (actor["x"] + (Calc.cos(actor["angle"]) * V.N(180)));
                    aimY = (actor["y"] + (Calc.sin(actor["angle"]) * V.N(180)));
                }
            }
        }
        V dx = (aimX - actor["x"]);
        V dy = (aimY - actor["y"]);
        V rawDist = Calc.hypot(dx, dy);
        V ang = (V.B(rawDist > V.N(0.001)) ? Calc.atan2(dy, dx) : actor["angle"]);
        V maxDist = (cfg["throwRange"] * (shortThrow ? V.N(0.42) : V.N(1.0)));
        V desiredDist = Calc.min(maxDist, Calc.max((shortThrow ? V.N(28) : V.N(44)), (rawDist * (shortThrow ? V.N(0.55) : V.N(1.0)))));
        V speed = (desiredDist / Calc.max(V.N(0.35), cfg["fuse"]));
        state["thrownGrenades"].push(V.Obj()
            .With("id", state["nextEntityId"]++)
            .With("type", type)
            .With("ownerId", actor["id"])
            .With("ownerTeam", actor["team"])
            .With("layer", (actor["layer"] || V.N(0)))
            .With("startX", actor["x"])
            .With("startY", actor["y"])
            .With("x", actor["x"])
            .With("y", actor["y"])
            .With("vx", (Calc.cos(ang) * speed))
            .With("vy", (Calc.sin(ang) * speed))
            .With("z", (shortThrow ? V.N(10) : V.N(14)))
            .With("vz", (shortThrow ? V.N(46) : V.N(95)))
            .With("bounces", V.N(0))
            .With("shortThrow", V.AsBool(shortThrow))
            .With("targetX", (actor["x"] + (Calc.cos(ang) * desiredDist)))
            .With("targetY", (actor["y"] + (Calc.sin(ang) * desiredDist)))
            .With("fuse", cfg["fuse"])
            .With("maxFuse", cfg["fuse"]));
        emitEvent(state, V.S("grenade_thrown"), V.Obj()
            .With("grenadeType", type)
            .With("shortThrow", V.AsBool(shortThrow))
            .With("x", actor["x"])
            .With("y", actor["y"])
            .With("layer", (actor["layer"] || V.N(0)))
            .With("ownerId", actor["id"]));
        return V.B(true);
    }

    public static V extinguishOverlappingFires(V state = null, V smokeX = null, V smokeY = null, V smokeRadius = null, V layer = null)
    {
        state ??= V.U;
        smokeX ??= V.U;
        smokeY ??= V.U;
        smokeRadius ??= V.U;
        layer ??= V.N(0);
        state["fires"] = state["fires"].filter(V.F(args103 =>
        {
            V f = V.Arg(args103, 0); if (V.B((f["layer"] || V.N(0)) != layer))
            {
                return V.B(true);
            }
            V dist = Calc.hypot((f["x"] - smokeX), (f["y"] - smokeY));
            return V.B(dist > (smokeRadius + (f["radius"] * V.N(0.55))));
        }));
        return V.U;
    }

    public static V updateGrenadesAndHazards(V state = null, V dt = null)
    {
        state ??= V.U;
        dt ??= V.U;
        V flying = V.Arr();
        foreach (V g in state["thrownGrenades"])
        {
            g["fuse"] -= dt;
            V gLayer = (g["layer"] || V.N(0));
            g["vz"] -= (V.N(210) * dt);
            g["z"] += (g["vz"] * dt);
            if (V.B(g["z"] <= V.N(0)))
            {
                g["z"] = V.N(0);
                if (V.B(Calc.abs(g["vz"]) > V.N(18)))
                {
                    g["vz"] = (Calc.abs(g["vz"]) * V.N(0.34));
                    g["vx"] *= V.N(0.72);
                    g["vy"] *= V.N(0.72);
                }
                else
                {
                    g["vz"] = V.N(0);
                    g["vx"] *= Calc.exp(((-dt) * V.N(4.5)));
                    g["vy"] *= Calc.exp(((-dt) * V.N(4.5)));
                }
            }
            V nextX = (g["x"] + (g["vx"] * dt));
            V nextY = (g["y"] + (g["vy"] * dt));
            V hit = raycastWalls(state["map"], g["x"], g["y"], nextX, nextY, V.N(3), gLayer, state["dynWorld"], V.Obj().With("ignoreCrates", V.B(g["z"] > V.N(5))));
            if (hit["hit"])
            {
                if (V.B(hit["tileKind"] == V.N(4)))
                {
                    breakDestructibleTile(state, hit["tx"], hit["ty"], gLayer, V.N(4), hit["x"], hit["y"]);
                    g["x"] = nextX;
                    g["y"] = nextY;
                }
                else
                {
                    g["x"] = hit["x"];
                    g["y"] = hit["y"];
                    V dot = ((g["vx"] * hit["nx"]) + (g["vy"] * hit["ny"]));
                    if (V.B(dot < V.N(0)))
                    {
                        g["vx"] = ((g["vx"] - ((V.N(2) * dot) * hit["nx"])) * V.N(0.62));
                        g["vy"] = ((g["vy"] - ((V.N(2) * dot) * hit["ny"])) * V.N(0.62));
                    }
                    else
                    {
                        g["vx"] *= (-V.N(0.58));
                        g["vy"] *= (-V.N(0.58));
                    }
                    g["bounces"] = ((g["bounces"] || V.N(0)) + V.N(1));
                    emitEvent(state, V.S("grenade_bounce"), V.Obj().With("grenadeType", g["type"]).With("x", g["x"]).With("y", g["y"]).With("layer", gLayer));
                    addSoundRipple(state, g["x"], g["y"], gLayer, V.N(70), V.S("bounce"), g["ownerTeam"]);
                }
            }
            else
            {
                g["x"] = nextX;
                g["y"] = nextY;
            }
            if (V.B(g["fuse"] <= V.N(0)))
            {
                detonateGrenade(state, g);
            }
            else
            {
                flying.push(g);
            }
        }
        state["thrownGrenades"] = flying;
        state["smokes"] = state["smokes"].filter(V.F(args104 =>
        {
            V s = V.Arg(args104, 0); s["ttl"] -= dt;
            if (V.B(s["clearTimer"] > V.N(0)))
            {
                s["clearTimer"] = Calc.max(V.N(0), (s["clearTimer"] - dt));
            }
            if ((s["bulletHoles"] && V.B(s["bulletHoles"]["length"] > V.N(0))))
            {
                s["bulletHoles"] = s["bulletHoles"].filter(V.F(args105 =>
                {
                    V h = V.Arg(args105, 0); h["ttl"] -= dt;
                    return V.B(h["ttl"] > V.N(0));
                }));
            }
            return V.B(s["ttl"] > V.N(0));
        }));
        V activeFires = V.Arr();
        foreach (V f in state["fires"])
        {
            f["ttl"] -= dt;
            if (V.B(f["ttl"] <= V.N(0)))
            {
                continue;
            }
            V coveredBySmoke = state["smokes"].some(V.F(args106 => { V s107 = V.Arg(args106, 0); return V.B(Calc.hypot((s107["x"] - f["x"]), (s107["y"] - f["y"])) <= (s107["radius"] + (f["radius"] * V.N(0.55)))); }));
            if (coveredBySmoke)
            {
                continue;
            }
            f["burnTick"] += dt;
            if (V.B(f["burnTick"] >= V.N(0.25)))
            {
                V tickDmg = Calc.round((f["dps"] * V.N(0.25)));
                f["burnTick"] -= V.N(0.25);
                foreach (V actor in state["actors"])
                {
                    if (V.B(!actor["alive"].Truth))
                    {
                        continue;
                    }
                    if (V.B(Calc.hypot((actor["x"] - f["x"]), (actor["y"] - f["y"])) <= f["radius"]))
                    {
                        applyDamage(state, actor, tickDmg, V.Obj()
                            .With("attackerId", f["ownerId"])
                            .With("attackerTeam", f["ownerTeam"])
                            .With("weaponId", f["type"])
                            .With("armorPen", V.N(0.9))
                            .With("headshot", V.B(false)));
                    }
                }
            }
            activeFires.push(f);
        }
        state["fires"] = activeFires;
        V activeDecoys = V.Arr();
        foreach (V d in state["decoys"])
        {
            d["ttl"] -= dt;
            if (V.B(d["ttl"] <= V.N(0)))
            {
                continue;
            }
            d["pulseTimer"] -= dt;
            if (V.B(d["pulseTimer"] <= V.N(0)))
            {
                d["pulseTimer"] = V.N(0.85);
                emitEvent(state, V.S("weapon_fire"), V.Obj()
                    .With("weaponId", (V.B(d["team"] == V.S("T")) ? V.S("ak47") : V.S("m4a4")))
                    .With("x", d["x"])
                    .With("y", d["y"])
                    .With("angle", V.N(0))
                    .With("isPlayer", V.B(false)));
                V safeDecoy = findNearestWalkablePoint(state["map"], d["x"], d["y"], COMBAT_CONFIG["botRadius"]);
                foreach (V bot in state["bots"])
                {
                    if (((V.B(!bot["alive"].Truth) || bot["isHumanControlled"]) || V.B(bot["team"] == d["team"])))
                    {
                        continue;
                    }
                    if (((V.B(Calc.hypot((bot["x"] - d["x"]), (bot["y"] - d["y"])) <= V.N(460)) && V.B(bot["aiState"] == V.S("patrol"))) && safeDecoy))
                    {
                        bot["aiState"] = V.S("investigate");
                        bot["investigateTarget"] = V.Obj().With("x", safeDecoy["x"]).With("y", safeDecoy["y"]);
                        bot["investigateTimer"] = V.N(3.0);
                    }
                }
            }
            activeDecoys.push(d);
        }
        state["decoys"] = activeDecoys;
        state["killFeed"] = state["killFeed"].filter(V.F(args108 =>
        {
            V k = V.Arg(args108, 0); k["ttl"] -= dt;
            return V.B(k["ttl"] > V.N(0));
        }));
        if (state["reverseSignal"]["lastDetection"])
        {
            state["reverseSignal"]["lastDetection"]["age"] += dt;
            if (V.B(state["reverseSignal"]["lastDetection"]["age"] >= state["reverseSignal"]["lastDetection"]["maxAge"]))
            {
                state["reverseSignal"]["lastDetection"] = V.Null;
            }
        }
        if (state["reverseSignal"]["trainingEcho"])
        {
            state["reverseSignal"]["trainingEcho"]["age"] += dt;
            if (V.B(state["reverseSignal"]["trainingEcho"]["age"] >= state["reverseSignal"]["trainingEcho"]["maxAge"]))
            {
                state["reverseSignal"]["trainingEcho"] = V.Null;
            }
        }
        return V.U;
    }

    public static V detonateGrenade(V state = null, V g = null)
    {
        state ??= V.U;
        g ??= V.U;
        V cfg = CS2_GRENADES[g["type"]];
        if (V.B(!cfg.Truth))
        {
            return V.U;
        }
        V gLayer = (g["layer"] || V.N(0));
        if (V.B(g["type"] == V.S("smoke")))
        {
            state["smokes"].push(V.Obj()
                .With("id", state["nextEntityId"]++)
                .With("x", g["x"])
                .With("y", g["y"])
                .With("layer", gLayer)
                .With("radius", cfg["radius"])
                .With("ttl", cfg["duration"])
                .With("maxTtl", cfg["duration"])
                .With("clearTimer", V.N(0))
                .With("bulletHoles", V.Arr()));
            extinguishOverlappingFires(state, g["x"], g["y"], cfg["radius"], gLayer);
            emitEvent(state, V.S("smoke_detonated"), V.Obj().With("x", g["x"]).With("y", g["y"]).With("layer", gLayer));
            addSoundRipple(state, g["x"], g["y"], gLayer, V.N(110), V.S("nade"), g["ownerTeam"]);
        }
        else
        {
            if ((V.B(g["type"] == V.S("molotov")) || V.B(g["type"] == V.S("incendiary"))))
            {
                V inSmoke = state["smokes"].some(V.F(args109 => { V s = V.Arg(args109, 0); return (V.B((s["layer"] || V.N(0)) == gLayer) && V.B(Calc.hypot((s["x"] - g["x"]), (s["y"] - g["y"])) <= s["radius"])); }));
                if (V.B(!inSmoke.Truth))
                {
                    state["fires"].push(V.Obj()
                        .With("id", state["nextEntityId"]++)
                        .With("type", g["type"])
                        .With("ownerId", g["ownerId"])
                        .With("ownerTeam", g["ownerTeam"])
                        .With("x", g["x"])
                        .With("y", g["y"])
                        .With("layer", gLayer)
                        .With("radius", cfg["radius"])
                        .With("ttl", cfg["duration"])
                        .With("maxTtl", cfg["duration"])
                        .With("dps", cfg["dps"])
                        .With("burnTick", V.N(0.25)));
                }
                emitEvent(state, V.S("fire_detonated"), V.Obj().With("grenadeType", g["type"]).With("x", g["x"]).With("y", g["y"]).With("layer", gLayer));
                addSoundRipple(state, g["x"], g["y"], gLayer, V.N(125), V.S("nade"), g["ownerTeam"]);
            }
            else
            {
                if (V.B(g["type"] == V.S("flashbang")))
                {
                    V blinded = V.N(0);
                    foreach (V actor in state["actors"])
                    {
                        if ((V.B(!actor["alive"].Truth) || V.B((actor["layer"] || V.N(0)) != gLayer)))
                        {
                            continue;
                        }
                        if ((V.B(actor["team"] == g["ownerTeam"]) && V.B(state["mode"] != V.S("practice"))))
                        {
                            continue;
                        }
                        V dist = Calc.hypot((actor["x"] - g["x"]), (actor["y"] - g["y"]));
                        if ((V.B(dist <= cfg["radius"]) && hasLineOfSight(state["map"], V.Arr(), g["x"], g["y"], actor["x"], actor["y"], gLayer, state["dynWorld"])))
                        {
                            V angToFlash = Calc.atan2((g["y"] - actor["y"]), (g["x"] - actor["x"]));
                            V lookDiff = angleDiff(actor["angle"], angToFlash);
                            V turnedAway = (actor["isHumanControlled"] && V.B(lookDiff > V.N(1.75)));
                            V baseDur = (actor["isHumanControlled"] ? (cfg["duration"] * V.N(0.65)) : cfg["duration"]);
                            V dur = (turnedAway ? V.N(0.35) : (baseDur * Calc.max(V.N(0.45), (V.N(1) - ((dist / cfg["radius"]) * V.N(0.45))))));
                            actor["blindTimer"] = Calc.max((actor["blindTimer"] || V.N(0)), dur);
                            if ((V.B(actor["id"] == state["controlledActorId"]) && V.B(dur >= V.N(0.9))))
                            {
                                emitEvent(state, V.S("flash_blind"), V.Obj().With("duration", dur));
                            }
                            if (V.B(!actor["isHumanControlled"].Truth))
                            {
                                actor["aiState"] = V.S("blinded");
                            }
                            if (V.B(state["c4"]["defusingActorId"] == actor["id"]))
                            {
                                state["c4"]["defusingActorId"] = V.Null;
                                state["c4"]["defuseProgress"] = V.N(0);
                            }
                            blinded += V.N(1);
                        }
                    }
                    emitEvent(state, V.S("flash_detonated"), V.Obj().With("x", g["x"]).With("y", g["y"]).With("layer", gLayer).With("blindedCount", blinded));
                    addSoundRipple(state, g["x"], g["y"], gLayer, V.N(150), V.S("nade"), g["ownerTeam"]);
                }
                else
                {
                    if (V.B(g["type"] == V.S("he")))
                    {
                        V clearedSmoke = V.B(false);
                        foreach (V sm in state["smokes"])
                        {
                            if (V.B((sm["layer"] || V.N(0)) != gLayer))
                            {
                                continue;
                            }
                            if (V.B(Calc.hypot((sm["x"] - g["x"]), (sm["y"] - g["y"])) <= (sm["radius"] + (cfg["radius"] * V.N(0.85)))))
                            {
                                sm["clearTimer"] = Calc.max((sm["clearTimer"] || V.N(0)), TIMERS_CONFIG["smokeHeClearDuration"]);
                                clearedSmoke = V.B(true);
                            }
                        }
                        if (clearedSmoke)
                        {
                            emitEvent(state, V.S("smoke_cleared"), V.Obj().With("x", g["x"]).With("y", g["y"]).With("layer", gLayer));
                        }
                        V ts = state["map"]["tileSize"];
                        V radTiles = Calc.ceil((cfg["radius"] / ts));
                        V ctx = Calc.floor((g["x"] / ts));
                        V cty = Calc.floor((g["y"] / ts));
                        for (V dy = (-radTiles); V.B(dy <= radTiles); dy += V.N(1))
                        {
                            for (V dx = (-radTiles); V.B(dx <= radTiles); dx += V.N(1))
                            {
                                V tx = (ctx + dx);
                                V ty = (cty + dy);
                                V k = getTileKind(state["map"], tx, ty, gLayer, state["dynWorld"]);
                                if ((V.B(k == V.N(4)) || V.B(k == V.N(5))))
                                {
                                    if (V.B(Calc.hypot((((tx + V.N(0.5)) * ts) - g["x"]), (((ty + V.N(0.5)) * ts) - g["y"])) <= cfg["radius"]))
                                    {
                                        breakDestructibleTile(state, tx, ty, gLayer, k);
                                    }
                                }
                            }
                        }
                        foreach (V actor110 in state["actors"])
                        {
                            if ((V.B(!actor110["alive"].Truth) || V.B((actor110["layer"] || V.N(0)) != gLayer)))
                            {
                                continue;
                            }
                            V dist111 = Calc.hypot((actor110["x"] - g["x"]), (actor110["y"] - g["y"]));
                            if ((V.B(dist111 <= cfg["radius"]) && hasLineOfSight(state["map"], V.Arr(), g["x"], g["y"], actor110["x"], actor110["y"], gLayer, state["dynWorld"])))
                            {
                                V falloff = Calc.max(V.N(0.2), (V.N(1) - (dist111 / cfg["radius"])));
                                V dmg = Calc.round((cfg["maxDamage"] * falloff));
                                applyDamage(state, actor110, dmg, V.Obj()
                                    .With("attackerId", g["ownerId"])
                                    .With("attackerTeam", g["ownerTeam"])
                                    .With("weaponId", V.S("he"))
                                    .With("armorPen", V.N(0.6))
                                    .With("headshot", V.B(false)));
                            }
                        }
                        emitEvent(state, V.S("he_detonated"), V.Obj().With("x", g["x"]).With("y", g["y"]).With("layer", gLayer));
                        addSoundRipple(state, g["x"], g["y"], gLayer, V.N(180), V.S("nade"), g["ownerTeam"]);
                    }
                    else
                    {
                        if (V.B(g["type"] == V.S("decoy")))
                        {
                            state["decoys"].push(V.Obj()
                                .With("id", state["nextEntityId"]++)
                                .With("team", g["ownerTeam"])
                                .With("x", g["x"])
                                .With("y", g["y"])
                                .With("layer", gLayer)
                                .With("ttl", cfg["duration"])
                                .With("pulseTimer", V.N(0.2)));
                        }
                    }
                }
            }
        }
        return V.U;
    }

    public static V applyDamage(V state = null, V target = null, V rawDamage = null, V meta = null)
    {
        state ??= V.U;
        target ??= V.U;
        rawDamage ??= V.U;
        meta ??= V.U;
        if (V.B(!target["alive"].Truth))
        {
            return V.U;
        }
        V effectiveDmg = rawDamage;
        if (meta["headshot"])
        {
            V hsMult = (meta["headshotMult"] || V.N(2.8));
            effectiveDmg = Calc.round((rawDamage * hsMult));
        }
        V hpDmg = effectiveDmg;
        if (V.B(target["armor"] > V.N(0)))
        {
            V pen = ((meta["headshot"] && V.B(!target["helmet"].Truth)) ? V.N(1.0) : V.Coalesce(meta["armorPen"], () => V.N(0.65)));
            hpDmg = Calc.max(V.N(1), Calc.round((effectiveDmg * pen)));
            V armorCost = Calc.max(V.N(1), Calc.round(((effectiveDmg * (V.N(1) - pen)) * V.N(0.5))));
            target["armor"] = Calc.max(V.N(0), (target["armor"] - armorCost));
        }
        target["hp"] = Calc.max(V.N(0), (target["hp"] - hpDmg));
        target["hitFlashTimer"] = V.N(0.16);
        if ((meta["attackerId"] && V.B(meta["attackerTeam"] != target["team"])))
        {
            target["damageByAttacker"][meta["attackerId"]] = ((target["damageByAttacker"][meta["attackerId"]] || V.N(0)) + hpDmg);
            if ((V.B(meta["attackerId"] == state["controlledActorId"]) || V.B(meta["attackerId"] == V.S("player"))))
            {
                state["playerRoundDamage"] = ((state["playerRoundDamage"] || V.N(0)) + hpDmg);
                if (V.B(!state["damageGiven"][target["id"]].Truth))
                {
                    state["damageGiven"][target["id"]] = V.Obj().With("name", target["name"]).With("damage", V.N(0)).With("hits", V.N(0));
                }
                state["damageGiven"][target["id"]]["damage"] += hpDmg;
                state["damageGiven"][target["id"]]["hits"] += V.N(1);
            }
            if ((V.B(target["id"] == V.S("player")) || V.B(target["id"] == state["controlledActorId"])))
            {
                V att = state["actors"].find(V.F(args112 => { V a = V.Arg(args112, 0); return V.B(a["id"] == meta["attackerId"]); }));
                V aName = (att ? att["name"] : V.S("Enemy"));
                if (V.B(!state["damageTaken"][meta["attackerId"]].Truth))
                {
                    state["damageTaken"][meta["attackerId"]] = V.Obj().With("name", aName).With("damage", V.N(0)).With("hits", V.N(0));
                }
                state["damageTaken"][meta["attackerId"]]["damage"] += hpDmg;
                state["damageTaken"][meta["attackerId"]]["hits"] += V.N(1);
            }
        }
        if (V.B(target["id"] == V.S("player")))
        {
            state["hotlineDamageTaken"] = ((state["hotlineDamageTaken"] || V.N(0)) + hpDmg);
        }
        if (((((((V.B(state["mode"] == V.S("hotline")) && V.B(!meta["execution"].Truth)) && V.B(!target["isHumanControlled"].Truth)) && V.B(target["hp"] > V.N(0))) && V.B(target["hp"] <= V.N(28))) && V.B(!target["downedTimer"].Truth)) && ((V.B(meta["weaponId"] == V.S("knife")) || meta["doorKick"]) || V.B(hpDmg >= V.N(42)))))
        {
            target["downedTimer"] = V.N(3.0);
            target["stunTimer"] = Calc.max((target["stunTimer"] || V.N(0)), V.N(3.0));
            target["aiState"] = V.S("blinded");
        }
        emitEvent(state, V.S("hit"), V.Obj()
            .With("targetType", (V.B(target["id"] == state["controlledActorId"]) ? V.S("player") : V.S("bot")))
            .With("targetId", target["id"])
            .With("attackerId", (meta["attackerId"] || V.Null))
            .With("x", target["x"])
            .With("y", target["y"])
            .With("layer", (target["layer"] || V.N(0)))
            .With("hitAngle", V.Coalesce(meta["hitAngle"], () => V.N(0)))
            .With("damage", hpDmg)
            .With("headshot", V.AsBool(meta["headshot"]))
            .With("wallbang", V.AsBool(meta["wallbang"]))
            .With("armored", V.B(target["armor"] > V.N(0))));
        if (V.B(target["hp"] <= V.N(0)))
        {
            target["alive"] = V.B(false);
            target["downedTimer"] = V.N(0);
            target["animState"] = V.S("down");
            target["radarRevealTimer"] = V.N(0);
            V kbAngle = V.Coalesce(meta["hitAngle"], () => V.N(0));
            V wKb = CS2_WEAPONS[meta["weaponId"]];
            V kbForce = (((V.B(meta["weaponId"] == V.S("awp")) || V.B(meta["weaponId"] == V.S("he"))) || V.B(wKb["pellets"] > V.N(1))) ? V.N(230) : ((meta["headshot"] || meta["execution"]) ? V.N(145) : V.N(85)));
            target["corpseVx"] = (Calc.cos(kbAngle) * kbForce);
            target["corpseVy"] = (Calc.sin(kbAngle) * kbForce);
            if (V.B(target["id"] == state["controlledActorId"]))
            {
                emitEvent(state, V.S("reload_cancel"), V.Obj());
                state["controlledActorId"] = V.S("player");
                V nextAlly = state["actors"].find(V.F(args113 => { V a114 = V.Arg(args113, 0); return (a114["alive"] && V.B(a114["team"] == state["playerSide"])); }));
                state["spectateActorId"] = (nextAlly ? nextAlly["id"] : V.Null);
            }
            if (V.B(state["lockTargetId"] == target["id"]))
            {
                state["lockTargetId"] = V.Null;
            }
            if (V.B(state["c4"]["plantingActorId"] == target["id"]))
            {
                state["c4"]["plantingActorId"] = V.Null;
                state["c4"]["plantProgress"] = V.N(0);
            }
            if (V.B(state["c4"]["defusingActorId"] == target["id"]))
            {
                state["c4"]["defusingActorId"] = V.Null;
                state["c4"]["defuseProgress"] = V.N(0);
            }
            if (target["weapons"]["primary"])
            {
                spawnDroppedWeapon(state, target, target["weapons"]["primary"], V.S("primary"), V.Obj().With("toss", V.B(false)));
                target["weapons"]["primary"] = V.Null;
            }
            else
            {
                if ((target["weapons"]["secondary"] && V.B(!STARTER_PISTOLS.has(target["weapons"]["secondary"]["id"]).Truth)))
                {
                    spawnDroppedWeapon(state, target, target["weapons"]["secondary"], V.S("secondary"), V.Obj().With("toss", V.B(false)));
                    target["weapons"]["secondary"] = V.Null;
                }
            }
            if (((V.B(state["map"]["modeType"] != V.S("hostage")) && V.B(!state["c4"]["planted"].Truth)) && V.B(state["c4"]["carrierId"] == target["id"])))
            {
                spawnDroppedC4(state, target, V.Obj().With("toss", V.B(false)));
            }
            foreach (V h in state["hostages"])
            {
                if (V.B(h["carrierId"] == target["id"]))
                {
                    h["carrierId"] = V.Null;
                    h["pickupActorId"] = V.Null;
                    h["pickupProgress"] = V.N(0);
                    h["x"] = target["x"];
                    h["y"] = target["y"];
                }
            }
            V victimStats = ensureScoreboardEntry(state, target);
            victimStats["deaths"] += V.N(1);
            V attacker = state["actors"].find(V.F(args115 => { V a116 = V.Arg(args115, 0); return V.B(a116["id"] == meta["attackerId"]); }));
            if ((attacker && V.B(attacker["team"] != target["team"])))
            {
                V attStats = ensureScoreboardEntry(state, attacker);
                attStats["kills"] += V.N(1);
                foreach (V entry117 in V.entries(target["damageByAttacker"]))
                {
                    V helperId = entry117[0];
                    V dmgSum = entry117[1];
                    if ((V.B(helperId == attacker["id"]) || V.B(dmgSum < V.N(40))))
                    {
                        continue;
                    }
                    V helper = state["actors"].find(V.F(args118 => { V a119 = V.Arg(args118, 0); return V.B(a119["id"] == helperId); }));
                    if ((helper && V.B(helper["team"] == attacker["team"])))
                    {
                        ensureScoreboardEntry(state, helper)["assists"] += V.N(1);
                    }
                }
            }
            V reward = V.N(0);
            V isLocalKill = ((attacker && (V.B(attacker["id"] == state["controlledActorId"]) || attacker["isPlayer"])) && V.B(attacker["team"] != target["team"]));
            if (isLocalKill)
            {
                V wCfg = CS2_WEAPONS[meta["weaponId"]];
                reward = (wCfg ? wCfg["killReward"] : V.N(300));
                state["economy"]["credits"] = Calc.min(ECONOMY_CONFIG["maxCredits"], (state["economy"]["credits"] + reward));
                state["playerRoundKills"] += V.N(1);
                if (meta["headshot"])
                {
                    state["playerRoundHeadshots"] = ((state["playerRoundHeadshots"] || V.N(0)) + V.N(1));
                }
                V mask = getMaskConfig(state, attacker);
                state["playerMultiKill"]["count"] += V.N(1);
                state["playerMultiKill"]["timer"] = (V.N(3.2) * (mask["comboTimerMult"] || V.N(1.0)));
                if (V.B(state["mode"] == V.S("hotline")))
                {
                    V comboBonus = (state["playerMultiKill"]["count"] * V.N(450));
                    V styleBonus = (((meta["headshot"] ? V.N(350) : V.N(0)) + (V.B(meta["weaponId"] == V.S("knife")) ? V.N(600) : V.N(0))) + (meta["wallbang"] ? V.N(400) : V.N(0)));
                    state["hotlineScore"] = ((((state["hotlineScore"] || V.N(0)) + V.N(500)) + comboBonus) + styleBonus);
                    state["hotlineMaxCombo"] = Calc.max((state["hotlineMaxCombo"] || V.N(0)), state["playerMultiKill"]["count"]);
                }
                emitEvent(state, V.S("combo_kill"), V.Obj()
                    .With("count", state["playerMultiKill"]["count"])
                    .With("roundKills", state["playerRoundKills"])
                    .With("headshot", V.AsBool(meta["headshot"]))
                    .With("wallbang", V.AsBool(meta["wallbang"]))
                    .With("weaponId", meta["weaponId"])
                    .With("reward", reward)
                    .With("x", target["x"])
                    .With("y", target["y"])
                    .With("layer", (target["layer"] || V.N(0))));
            }
            else
            {
                if (((attacker && V.B(!attacker["isPlayer"].Truth)) && V.B(attacker["team"] != target["team"])))
                {
                    V econ = findBotEconomy(state, attacker);
                    V wCfg120 = CS2_WEAPONS[meta["weaponId"]];
                    if (econ)
                    {
                        econ["credits"] = Calc.min(ECONOMY_CONFIG["maxCredits"], (econ["credits"] + (wCfg120 ? wCfg120["killReward"] : V.N(300))));
                    }
                }
            }
            if (((attacker && attacker["alive"]) && V.B(attacker["team"] != target["team"])))
            {
                V diff = (BOT_DIFFICULTIES[state["difficulty"]] || BOT_DIFFICULTIES["normal"]);
                if (V.B(state["rng"].Call() < diff["tradeChance"]))
                {
                    V trader = V.Null;
                    V bestD = V.N(360);
                    foreach (V b in state["bots"])
                    {
                        if ((((V.B(!b["alive"].Truth) || b["isHumanControlled"]) || V.B(b["team"] != target["team"])) || V.B(b["id"] == target["id"])))
                        {
                            continue;
                        }
                        if (V.B((b["layer"] || V.N(0)) != (target["layer"] || V.N(0))))
                        {
                            continue;
                        }
                        V d = Calc.hypot((b["x"] - target["x"]), (b["y"] - target["y"]));
                        if (V.B(d < bestD))
                        {
                            bestD = d;
                            trader = b;
                        }
                    }
                    if (((trader && V.B(trader["aiState"] != V.S("engage"))) && V.B(trader["aiState"] != V.S("blinded"))))
                    {
                        trader["aiState"] = V.S("trade");
                        trader["tradeTarget"] = V.Obj().With("x", attacker["x"]).With("y", attacker["y"]).With("layer", (attacker["layer"] || V.N(0)));
                        trader["tradeTimer"] = V.N(3.4);
                        trader["path"] = V.Arr();
                    }
                }
            }
            state["killFeed"].unshift(V.Obj()
                .With("id", state["nextEntityId"]++)
                .With("killer", (attacker ? attacker["name"] : V.S("Utility")))
                .With("killerTeam", (meta["attackerTeam"] || V.S("T")))
                .With("killerIsPlayer", V.AsBool((attacker && (attacker["isPlayer"] || V.B(attacker["id"] == state["controlledActorId"])))))
                .With("weaponId", meta["weaponId"])
                .With("victim", target["name"])
                .With("victimTeam", target["team"])
                .With("victimIsPlayer", V.AsBool((target["isPlayer"] || V.B(target["id"] == state["controlledActorId"]))))
                .With("headshot", V.AsBool(meta["headshot"]))
                .With("wallbang", V.AsBool(meta["wallbang"]))
                .With("throughSmoke", V.AsBool(meta["throughSmoke"]))
                .With("attackerBlind", V.AsBool((attacker && V.B(attacker["blindTimer"] > V.N(0.35)))))
                .With("noscope", V.AsBool(meta["noscope"]))
                .With("execution", V.AsBool(meta["execution"]))
                .With("ttl", V.N(6.0)));
            if (V.B(state["killFeed"]["length"] > V.N(5)))
            {
                state["killFeed"]["length"] = V.N(5);
            }
            emitEvent(state, V.S("kill"), V.Obj()
                .With("targetType", (target["isPlayer"] ? V.S("player") : V.S("bot")))
                .With("targetId", target["id"])
                .With("attackerId", (meta["attackerId"] || V.Null))
                .With("x", target["x"])
                .With("y", target["y"])
                .With("layer", (target["layer"] || V.N(0)))
                .With("hitAngle", V.Coalesce(meta["hitAngle"], () => V.N(0)))
                .With("headshot", V.AsBool(meta["headshot"]))
                .With("wallbang", V.AsBool(meta["wallbang"]))
                .With("throughSmoke", V.AsBool(meta["throughSmoke"]))
                .With("noscope", V.AsBool(meta["noscope"]))
                .With("execution", V.AsBool(meta["execution"]))
                .With("weaponId", meta["weaponId"]));
        }
        else
        {
            if ((V.B(!target["isHumanControlled"].Truth) && V.B(target["blindTimer"] <= V.N(0))))
            {
                V attacker123 = state["actors"].find(V.F(args121 => { V a122 = V.Arg(args121, 0); return V.B(a122["id"] == meta["attackerId"]); }));
                if (attacker123)
                {
                    V shouldTakeCover = ((V.B(target["hp"] <= V.N(60)) || V.B(state["rng"].Call() < V.N(0.38))) && V.B(target["aiState"] != V.S("take_cover")));
                    if (shouldTakeCover)
                    {
                        V cover = findNearbyCoverPoint(state["map"], state["smokes"], target["x"], target["y"], attacker123["x"], attacker123["y"], V.Obj()
                            .With("minDist", V.N(32))
                            .With("maxDist", V.N(230))
                            .With("radius", target["radius"]));
                        if (cover)
                        {
                            target["aiState"] = V.S("take_cover");
                            target["coverTarget"] = cover;
                            target["coverTimer"] = V.N(1.45);
                            target["investigateTarget"] = V.Obj().With("x", attacker123["x"]).With("y", attacker123["y"]);
                            target["path"] = V.Arr();
                        }
                    }
                    if ((((V.B(target["aiState"] == V.S("patrol")) || V.B(target["aiState"] == V.S("investigate"))) || V.B(target["aiState"] == V.S("flank"))) || V.B(target["aiState"] == V.S("post_plant"))))
                    {
                        target["aiState"] = V.S("alert");
                        target["alertTimer"] = (COMBAT_CONFIG["botAlertDelay"] * V.N(0.45));
                        target["angle"] = Calc.atan2((attacker123["y"] - target["y"]), (attacker123["x"] - target["x"]));
                    }
                }
            }
        }
        return V.U;
    }

    public static V fireActorWeapon(V state = null, V actor = null, V options2 = null)
    {
        state ??= V.U;
        actor ??= V.U;
        options2 ??= V.Obj();
        V heavy = V.Default(options2["heavy"], () => V.B(false));
        V inst = getActorWeaponInstance(actor);
        V cfg = CS2_WEAPONS[inst["id"]];
        if (V.B(!cfg.Truth))
        {
            return V.U;
        }
        V isLocalCtrl = V.B(actor["id"] == state["controlledActorId"]);
        V aLayer = (actor["layer"] || V.N(0));
        V mask = getMaskConfig(state, actor);
        if (V.B(cfg["slot"] == V.S("melee")))
        {
            inst["cooldown"] = (heavy ? (cfg["heavyInterval"] || V.N(0.78)) : cfg["fireInterval"]);
            actor["fireAnimTimer"] = (heavy ? V.N(0.24) : V.N(0.16));
            actor["recoilKick"] = (heavy ? V.N(6.5) : V.N(4));
            if (((heavy && mask) && mask["knifeLunge"]))
            {
                V moved = moveCircleWithCollisions(state["map"], actor["x"], actor["y"], (Calc.cos(actor["angle"]) * mask["knifeLunge"]), (Calc.sin(actor["angle"]) * mask["knifeLunge"]), actor["radius"], aLayer, state["dynWorld"]);
                actor["x"] = moved["x"];
                actor["y"] = moved["y"];
            }
            emitEvent(state, V.S("weapon_fire"), V.Obj()
                .With("weaponId", V.S("knife"))
                .With("heavy", V.AsBool(heavy))
                .With("x", actor["x"])
                .With("y", actor["y"])
                .With("layer", aLayer)
                .With("angle", actor["angle"])
                .With("isPlayer", isLocalCtrl));
            V probeX = (actor["x"] + (Calc.cos(actor["angle"]) * (cfg["range"] * V.N(0.72))));
            V probeY = (actor["y"] + (Calc.sin(actor["angle"]) * (cfg["range"] * V.N(0.72))));
            V wallHit = raycastWalls(state["map"], actor["x"], actor["y"], probeX, probeY, V.N(3), aLayer, state["dynWorld"]);
            if ((wallHit["hit"] && (V.B(wallHit["tileKind"] == V.N(4)) || V.B(wallHit["tileKind"] == V.N(5)))))
            {
                breakDestructibleTile(state, wallHit["tx"], wallHit["ty"], aLayer, wallHit["tileKind"], wallHit["x"], wallHit["y"]);
            }
            foreach (V target in state["actors"])
            {
                if ((V.B(!target["alive"].Truth) || V.B(target["team"] == actor["team"])))
                {
                    continue;
                }
                if (V.B((target["layer"] || V.N(0)) != aLayer))
                {
                    continue;
                }
                V dist = Calc.hypot((target["x"] - actor["x"]), (target["y"] - actor["y"]));
                if (V.B(dist <= ((cfg["range"] + target["radius"]) + (heavy ? V.N(6) : V.N(0)))))
                {
                    V angToTarget = Calc.atan2((target["y"] - actor["y"]), (target["x"] - actor["x"]));
                    if ((V.B(angleDiff(actor["angle"], angToTarget) <= V.N(0.98)) && hasLineOfSight(state["map"], V.Arr(), actor["x"], actor["y"], target["x"], target["y"], aLayer, state["dynWorld"])))
                    {
                        V isBackstab = V.B(angleDiff(target["angle"], angToTarget) < V.N(1.05));
                        V baseDmg = (isBackstab ? (heavy ? (cfg["backstabDamage"] || V.N(155)) : V.N(110)) : (heavy ? (cfg["heavyDamage"] || V.N(65)) : cfg["damage"]));
                        V finalDmg = Calc.round((baseDmg * (mask["knifeDmgMult"] || V.N(1.0))));
                        applyDamage(state, target, finalDmg, V.Obj()
                            .With("attackerId", actor["id"])
                            .With("attackerTeam", actor["team"])
                            .With("weaponId", V.S("knife"))
                            .With("armorPen", cfg["armorPen"])
                            .With("headshot", V.B(false))
                            .With("hitAngle", angToTarget));
                        emitEvent(state, V.S("knife_hit"), V.Obj().With("x", target["x"]).With("y", target["y"]).With("layer", aLayer).With("heavy", V.AsBool((heavy || isBackstab))));
                        break;
                    }
                }
            }
            return V.U;
        }
        if (V.B(inst["ammo"] <= V.N(0)))
        {
            inst["cooldown"] = V.N(0.22);
            if (isLocalCtrl)
            {
                emitEvent(state, V.S("empty_click"), V.Obj().With("weaponId", cfg["id"]).With("slot", cfg["slot"]));
            }
            return V.U;
        }
        V isBurst = V.AsBool((cfg["canBurst"] && inst["burstMode"]));
        V burstCount = (isBurst ? Calc.min(V.N(3), inst["ammo"]) : V.N(1));
        inst["ammo"] -= burstCount;
        inst["cooldown"] = (isBurst ? Calc.max(V.N(0.36), (cfg["fireInterval"] * V.N(2.8))) : cfg["fireInterval"]);
        actor["fireAnimTimer"] = V.N(0.14);
        actor["recoilKick"] = (V.B(cfg["slot"] == V.S("primary")) ? V.N(4.2) : V.N(2.6));
        V sprayWindow = Calc.max(V.N(0.24), (cfg["fireInterval"] * V.N(2.4)));
        if (V.B(actor["sprayIdleTime"] <= sprayWindow))
        {
            actor["sprayShots"] = Calc.min(V.N(20), ((actor["sprayShots"] || V.N(0)) + V.N(1)));
        }
        else
        {
            actor["sprayShots"] = V.N(0);
        }
        actor["sprayIdleTime"] = V.N(0);
        V patternOffset = computeSprayRecoilOffset(cfg, actor["sprayShots"], inst);
        actor["recoilAngleOffset"] = patternOffset;
        actor["spreadBloom"] = Calc.min(V.N(20), ((((actor["spreadBloom"] || V.N(0)) + (cfg["spread"] * V.N(64))) + V.N(2.0)) + (actor["sprayShots"] * V.N(0.45))));
        V isSilenced = (V.B(V.S(inst["silenced"].TypeName) == V.S("boolean")) ? inst["silenced"] : V.AsBool(cfg["silenced"]));
        if (V.B(!isSilenced.Truth))
        {
            actor["noiseTimer"] = V.N(0.32);
            actor["noiseX"] = actor["x"];
            actor["noiseY"] = actor["y"];
            addSoundRipple(state, actor["x"], actor["y"], aLayer, V.N(155), V.S("fire"), actor["team"]);
        }
        else
        {
            addSoundRipple(state, actor["x"], actor["y"], aLayer, V.N(48), V.S("fire"), actor["team"]);
        }
        if (V.B(!actor["isHumanControlled"].Truth))
        {
            V rasmusBoost = ((V.B(state["mode"] == V.S("hotline")) && V.B(state["hotlineMask"] == V.S("rasmus"))) ? V.N(2.5) : V.N(1.0));
            actor["radarRevealTimer"] = (TIMERS_CONFIG["radarRevealDuration"] * rasmusBoost);
        }
        V muzzleX = (actor["x"] + (Calc.cos(actor["angle"]) * (actor["radius"] + V.N(7))));
        V muzzleY = (actor["y"] + (Calc.sin(actor["angle"]) * (actor["radius"] + V.N(7))));
        V muzzleWall = raycastWalls(state["map"], actor["x"], actor["y"], muzzleX, muzzleY, V.N(2), aLayer, state["dynWorld"]);
        V sx = (muzzleWall["hit"] ? muzzleWall["x"] : muzzleX);
        V sy = (muzzleWall["hit"] ? muzzleWall["y"] : muzzleY);
        V baseSpread = (cfg["spread"] * ((cfg["canToggleSilencer"] && V.B(!isSilenced.Truth)) ? V.N(1.32) : V.N(1.0)));
        V isNoscope = V.AsBool(((cfg["hasScope"] && actor["isHumanControlled"]) && V.B(!actor["scoped"].Truth)));
        if (isNoscope)
        {
            baseSpread = (cfg["hipfireSpread"] || (cfg["spread"] * V.N(4)));
        }
        V actorSpeed = Calc.hypot((actor["vx"] || V.N(0)), (actor["vy"] || V.N(0)));
        if ((cfg["moveSpreadPenalty"] && V.B(actorSpeed > V.N(45))))
        {
            V speedFrac = Calc.min(V.N(1), ((actorSpeed - V.N(45)) / V.N(140)));
            baseSpread += (cfg["moveSpreadPenalty"] * speedFrac);
        }
        else
        {
            if ((V.B(actorSpeed > V.N(130)) && V.B(cfg["category"] == V.S("rifles"))))
            {
                baseSpread += (V.N(0.028) * Calc.min(V.N(1), ((actorSpeed - V.N(130)) / V.N(80))));
            }
        }
        V spreadMult = (V.N(1.0) + Calc.min(V.N(0.65), (actor["sprayShots"] * V.N(0.045))));
        if (V.B(!actor["isHumanControlled"].Truth))
        {
            V diff = (BOT_DIFFICULTIES[state["difficulty"]] || BOT_DIFFICULTIES["normal"]);
            spreadMult *= diff["spreadMult"];
        }
        if ((isLocalCtrl && state["lockTargetId"]))
        {
            V locked = state["actors"].find(V.F(args124 => { V a = V.Arg(args124, 0); return (V.B(a["id"] == state["lockTargetId"]) && a["alive"]); }));
            if (locked)
            {
                V toLocked = Calc.atan2((locked["y"] - actor["y"]), (locked["x"] - actor["x"]));
                if (V.B(angleDiff(actor["angle"], toLocked) <= V.N(0.22)))
                {
                    spreadMult *= V.N(0.78);
                }
            }
        }
        V pellets = ((cfg["pellets"] || V.N(1)) * burstCount);
        V wallbangCapable = canWeaponWallbangCrate(cfg);
        V doorPenCapable = ((wallbangCapable || V.B(cfg["modelStyle"]["kind"] == V.S("smg"))) || V.B(cfg["modelStyle"]["kind"] == V.S("lmg")));
        for (V i = V.N(0); V.B(i < pellets); i += V.N(1))
        {
            V burstFan = (isBurst ? ((i - V.N(1)) * V.N(0.016)) : V.N(0));
            V spreadOffset = (((((state["rng"].Call() - V.N(0.5)) * V.N(2)) * baseSpread) * spreadMult) + burstFan);
            V finalAngle = ((actor["angle"] + patternOffset) + spreadOffset);
            state["bullets"].push(V.Obj()
                .With("id", state["nextEntityId"]++)
                .With("ownerId", actor["id"])
                .With("ownerTeam", actor["team"])
                .With("weaponId", cfg["id"])
                .With("layer", aLayer)
                .With("x", sx)
                .With("y", sy)
                .With("vx", (Calc.cos(finalAngle) * cfg["bulletSpeed"]))
                .With("vy", (Calc.sin(finalAngle) * cfg["bulletSpeed"]))
                .With("angle", finalAngle)
                .With("damage", cfg["damage"])
                .With("armorPen", cfg["armorPen"])
                .With("headshotMult", cfg["headshotMult"])
                .With("canWallbangCrate", wallbangCapable)
                .With("canPenetrateDoor", doorPenCapable)
                .With("wallbanged", V.B(false))
                .With("passedSmoke", V.B(false))
                .With("noscope", isNoscope)
                .With("inCrate", V.B(false))
                .With("cratePenDist", V.N(0))
                .With("maxCrateDepth", V.N(42))
                .With("distTraveled", V.N(0))
                .With("maxRange", cfg["range"]));
        }
        if ((actor["scoped"] && (V.B(cfg["id"] == V.S("awp")) || V.B(cfg["id"] == V.S("ssg08")))))
        {
            actor["scoped"] = V.B(false);
        }
        emitEvent(state, V.S("weapon_fire"), V.Obj()
            .With("weaponId", cfg["id"])
            .With("soundId", ((V.B(!isSilenced.Truth) && cfg["unsilencedSoundId"]) ? cfg["unsilencedSoundId"] : cfg["soundId"]))
            .With("silenced", isSilenced)
            .With("x", sx)
            .With("y", sy)
            .With("layer", aLayer)
            .With("angle", actor["angle"])
            .With("isPlayer", isLocalCtrl)
            .With("sprayShots", actor["sprayShots"]));
        if (((V.B(inst["ammo"] == V.N(0)) && V.B(cfg["reloadTime"] > V.N(0))) && V.B(inst["reserve"] > V.N(0))))
        {
            V reloadMult = (mask["reloadMult"] || V.N(1.0));
            inst["reloading"] = V.B(true);
            inst["reloadTimer"] = (cfg["reloadTime"] * reloadMult);
            actor["scoped"] = V.B(false);
            emitEvent(state, V.S("reload_start"), V.Obj()
                .With("weaponId", cfg["id"])
                .With("reloadTime", inst["reloadTimer"])
                .With("isPlayer", isLocalCtrl)
                .With("x", actor["x"])
                .With("y", actor["y"])
                .With("layer", aLayer));
        }
        return V.U;
    }

    public static V tickActorWeapons(V state = null, V actor = null, V dt = null)
    {
        state ??= V.U;
        actor ??= V.U;
        dt ??= V.U;
        if (V.B(actor["recoilKick"] > V.N(0)))
        {
            actor["recoilKick"] = Calc.max(V.N(0), (actor["recoilKick"] - (dt * V.N(24))));
        }
        if (V.B(actor["spreadBloom"] > V.N(0)))
        {
            actor["spreadBloom"] = Calc.max(V.N(0), (actor["spreadBloom"] - (dt * V.N(18))));
        }
        if (V.B(actor["fireAnimTimer"] > V.N(0)))
        {
            actor["fireAnimTimer"] = Calc.max(V.N(0), (actor["fireAnimTimer"] - dt));
        }
        if (V.B(actor["hitFlashTimer"] > V.N(0)))
        {
            actor["hitFlashTimer"] = Calc.max(V.N(0), (actor["hitFlashTimer"] - dt));
        }
        if (V.B(actor["noiseTimer"] > V.N(0)))
        {
            actor["noiseTimer"] = Calc.max(V.N(0), (actor["noiseTimer"] - dt));
        }
        if (V.B(actor["stunTimer"] > V.N(0)))
        {
            actor["stunTimer"] = Calc.max(V.N(0), (actor["stunTimer"] - dt));
        }
        if ((V.B(actor["blindTimer"] > V.N(0)) && actor["isHumanControlled"]))
        {
            actor["blindTimer"] = Calc.max(V.N(0), (actor["blindTimer"] - dt));
        }
        actor["sprayIdleTime"] = ((actor["sprayIdleTime"] || V.N(0)) + dt);
        if (V.B(actor["sprayIdleTime"] > V.N(0.14)))
        {
            if (V.B(actor["sprayShots"] > V.N(0)))
            {
                actor["sprayShots"] = Calc.max(V.N(0), (actor["sprayShots"] - (dt * V.N(18))));
                if (V.B(actor["sprayShots"] < V.N(0.05)))
                {
                    actor["sprayShots"] = V.N(0);
                }
            }
            if (V.B(Calc.abs(actor["recoilAngleOffset"]) > V.N(0.0005)))
            {
                actor["recoilAngleOffset"] *= Calc.exp(((-dt) * V.N(12)));
            }
            else
            {
                actor["recoilAngleOffset"] = V.N(0);
            }
        }
        foreach (V key in V.Arr(V.S("primary"), V.S("secondary"), V.S("melee"), V.S("zeus")))
        {
            V w = actor["weapons"][key];
            if (V.B(!w.Truth))
            {
                continue;
            }
            if (V.B(w["cooldown"] > V.N(0)))
            {
                w["cooldown"] = Calc.max(V.N(0), (w["cooldown"] - dt));
            }
            if (w["reloading"])
            {
                w["reloadTimer"] -= dt;
                if (V.B(w["reloadTimer"] <= V.N(0)))
                {
                    w["reloading"] = V.B(false);
                    w["reloadTimer"] = V.N(0);
                    V need = (w["magSize"] - w["ammo"]);
                    V take = Calc.min(need, w["reserve"]);
                    w["ammo"] += take;
                    w["reserve"] -= take;
                    if (V.B(actor["id"] == state["controlledActorId"]))
                    {
                        emitEvent(state, V.S("reload_complete"), V.Obj().With("weaponId", w["id"]));
                    }
                }
            }
        }
        return V.U;
    }

    public static V handleLockOrPing(V state = null, V worldX = null, V worldY = null, V p = null)
    {
        state ??= V.U;
        worldX ??= V.U;
        worldY ??= V.U;
        p ??= V.U;
        if ((V.B(!p.Truth) || V.B(!p["alive"].Truth)))
        {
            return V.U;
        }
        V bestEnemy = V.Null;
        V bestDist = V.N(52);
        foreach (V actor in state["actors"])
        {
            if ((V.B(!actor["alive"].Truth) || V.B(actor["team"] == p["team"])))
            {
                continue;
            }
            V dCursor = Calc.hypot((actor["x"] - worldX), (actor["y"] - worldY));
            if (V.B(dCursor <= bestDist))
            {
                V dPlayer = Calc.hypot((actor["x"] - p["x"]), (actor["y"] - p["y"]));
                if ((V.B(dPlayer <= V.N(540)) && hasLineOfSight(state["map"], state["smokes"], p["x"], p["y"], actor["x"], actor["y"])))
                {
                    bestDist = dCursor;
                    bestEnemy = actor;
                }
            }
        }
        if (bestEnemy)
        {
            if (V.B(state["lockTargetId"] == bestEnemy["id"]))
            {
                state["lockTargetId"] = V.Null;
                emitEvent(state, V.S("lock_target"), V.Obj().With("targetId", V.Null).With("x", bestEnemy["x"]).With("y", bestEnemy["y"]));
            }
            else
            {
                state["lockTargetId"] = bestEnemy["id"];
                bestEnemy["radarRevealTimer"] = Calc.max(bestEnemy["radarRevealTimer"], V.N(2.2));
                emitEvent(state, V.S("lock_target"), V.Obj().With("targetId", bestEnemy["id"]).With("x", bestEnemy["x"]).With("y", bestEnemy["y"]));
            }
            return V.U;
        }
        V callout = getCalloutAt(state["map"], worldX, worldY);
        state["teamPing"] = V.Obj().With("x", worldX).With("y", worldY).With("callout", callout).With("ttl", V.N(6.0)).With("maxTtl", V.N(6.0));
        V safePing = findNearestWalkablePoint(state["map"], worldX, worldY, COMBAT_CONFIG["botRadius"]);
        if (safePing)
        {
            V sent = V.N(0);
            foreach (V bot in state["bots"])
            {
                if (((V.B(!bot["alive"].Truth) || bot["isHumanControlled"]) || V.B(bot["team"] != p["team"])))
                {
                    continue;
                }
                if (((V.B(bot["aiState"] == V.S("patrol")) || V.B(bot["aiState"] == V.S("attack_site"))) || V.B(bot["aiState"] == V.S("investigate"))))
                {
                    bot["aiState"] = V.S("investigate");
                    bot["investigateTarget"] = V.Obj().With("x", safePing["x"]).With("y", safePing["y"]);
                    bot["investigateTimer"] = V.N(5.0);
                    bot["path"] = V.Arr();
                    sent += V.N(1);
                    if (V.B(sent >= V.N(2)))
                    {
                        break;
                    }
                }
            }
        }
        emitEvent(state, V.S("team_ping"), V.Obj().With("x", worldX).With("y", worldY).With("callout", callout));
        return V.U;
    }

    public static V recordStride(V actor = null, V prevX = null, V prevY = null, V dt = null)
    {
        actor ??= V.U;
        prevX ??= V.U;
        prevY ??= V.U;
        dt ??= V.U;
        V dx = (actor["x"] - prevX);
        V dy = (actor["y"] - prevY);
        V distance = Calc.hypot(dx, dy);
        actor["gaitSpeed"] = Calc.min(V.N(1), (distance / (dt * COMBAT_CONFIG["playerBaseSpeed"])));
        if (V.B(distance < V.N(0.01)))
        {
            return V.U;
        }
        actor["moveHeading"] = Calc.atan2(dy, dx);
        actor["gaitPhase"] = (((actor["gaitPhase"] || V.N(0)) + ((distance * V.N(Math.PI)) / V.N(30))) % (V.N(Math.PI) * V.N(2)));
        return V.U;
    }

    public static V updateSingleHumanActor(V state = null, V p = null, V inp = null, V dt = null, V isLocalCtrl = null)
    {
        state ??= V.U;
        p ??= V.U;
        inp ??= V.U;
        dt ??= V.U;
        isLocalCtrl ??= V.U;
        if ((V.B(!p.Truth) || V.B(!p["alive"].Truth)))
        {
            return V.U;
        }
        p["gaitSpeed"] = V.N(0);
        tickActorWeapons(state, p, dt);
        V pLayer = (p["layer"] || V.N(0));
        if (V.B(p["stunTimer"] > V.N(0)))
        {
            p["vx"] = V.N(0);
            p["vy"] = V.N(0);
            p["animState"] = V.S("idle");
            p["animTime"] += dt;
            return V.U;
        }
        if ((isLocalCtrl && state["lockTargetId"]))
        {
            V locked = state["actors"].find(V.F(args125 => { V a = V.Arg(args125, 0); return V.B(a["id"] == state["lockTargetId"]); }));
            if (((((V.B(!locked.Truth) || V.B(!locked["alive"].Truth)) || V.B((locked["layer"] || V.N(0)) != pLayer)) || V.B(Calc.hypot((locked["x"] - p["x"]), (locked["y"] - p["y"])) > V.N(580))) || V.B(!hasLineOfSight(state["map"], state["smokes"], p["x"], p["y"], locked["x"], locked["y"], pLayer, state["dynWorld"]).Truth)))
            {
                state["lockTargetId"] = V.Null;
            }
        }
        V aimDx = (inp["aimX"] - p["x"]);
        V aimDy = (inp["aimY"] - p["y"]);
        if (V.B(Calc.hypot(aimDx, aimDy) > V.N(1)))
        {
            p["angle"] = Calc.atan2(aimDy, aimDx);
        }
        V mx = ((inp["right"] ? V.N(1) : V.N(0)) - (inp["left"] ? V.N(1) : V.N(0)));
        V my = ((inp["down"] ? V.N(1) : V.N(0)) - (inp["up"] ? V.N(1) : V.N(0)));
        V mag = Calc.hypot(mx, my);
        if (V.B(mag > V.N(0)))
        {
            mx /= mag;
            my /= mag;
        }
        V isCarryingHostage = state["hostages"].some(V.F(args126 => { V h = V.Arg(args126, 0); return V.B(h["carrierId"] == p["id"]); }));
        V activeW = getActorWeaponInstance(p);
        V wCfg = CS2_WEAPONS[activeW["id"]];
        V mask = getMaskConfig(state, p);
        V maskSpeedMult = (mask["moveMult"] || V.N(1.0));
        if (((mask && mask["lightSpeedMult"]) && (V.B(wCfg["category"] == V.S("pistols")) || V.B(wCfg["modelStyle"]["kind"] == V.S("smg")))))
        {
            maskSpeedMult = Calc.max(maskSpeedMult, mask["lightSpeedMult"]);
        }
        V walkMult = (inp["walk"] ? COMBAT_CONFIG["walkSpeedMult"] : V.N(1.0));
        V scopeMult = (p["scoped"] ? COMBAT_CONFIG["scopeSpeedMult"] : V.N(1.0));
        V speed = (((((COMBAT_CONFIG["playerBaseSpeed"] * (wCfg["moveMult"] || V.N(1.0))) * walkMult) * scopeMult) * maskSpeedMult) * (isCarryingHostage ? V.N(0.88) : V.N(1.0)));
        p["vx"] = (mx * speed);
        p["vy"] = (my * speed);
        if (V.B(mag > V.N(0)))
        {
            V prevX = p["x"];
            V prevY = p["y"];
            V moved = moveCircleWithCollisions(state["map"], p["x"], p["y"], (p["vx"] * dt), (p["vy"] * dt), p["radius"], pLayer, state["dynWorld"]);
            p["x"] = moved["x"];
            p["y"] = moved["y"];
            V stepped = Calc.hypot((p["x"] - prevX), (p["y"] - prevY));
            V stride = (COMBAT_CONFIG["footstepStridePx"] || V.N(74));
            if ((V.B(!inp["walk"].Truth) && V.B(stepped > V.N(0.2))))
            {
                p["stepAccum"] = ((p["stepAccum"] || V.N(0)) + stepped);
                if (V.B(p["stepAccum"] >= stride))
                {
                    p["stepAccum"] -= stride;
                    V surface = getSurfaceAt(state["map"], p["x"], p["y"], (p["layer"] || V.N(0)));
                    p["noiseTimer"] = Calc.max(p["noiseTimer"], V.N(0.22));
                    p["noiseX"] = p["x"];
                    p["noiseY"] = p["y"];
                    addSoundRipple(state, p["x"], p["y"], (p["layer"] || V.N(0)), V.N(74), V.S("step"), p["team"]);
                    emitEvent(state, V.S("footstep"), V.Obj()
                        .With("actorId", p["id"])
                        .With("isPlayer", isLocalCtrl)
                        .With("surface", surface)
                        .With("x", p["x"])
                        .With("y", p["y"])
                        .With("layer", (p["layer"] || V.N(0))));
                }
            }
            recordStride(p, prevX, prevY, dt);
            checkFloorPortals(state, p, prevX, prevY);
        }
        if (inp["reload"])
        {
            inp["reload"] = V.B(false);
            dispatchCommand(state, V.Obj().With("type", V.S("RELOAD")).With("actorId", p["id"]));
        }
        if (V.B(!inp["fire"].Truth))
        {
            p["triggerReleased"] = V.B(true);
        }
        else
        {
            if (V.B(p["activeSlot"] == V.S("grenade")))
            {
                if (p["triggerReleased"])
                {
                    p["triggerReleased"] = V.B(false);
                    dispatchCommand(state, V.Obj()
                        .With("type", V.S("THROW_HELD_GRENADE"))
                        .With("actorId", p["id"])
                        .With("x", inp["aimX"])
                        .With("y", inp["aimY"])
                        .With("shortThrow", V.AsBool(inp["walk"])));
                }
            }
            else
            {
                if (V.B(p["activeSlot"] != V.S("c4")))
                {
                    V canFireMode = ((wCfg["auto"] && V.B(!activeW["burstMode"].Truth)) || p["triggerReleased"]);
                    if (((canFireMode && V.B(activeW["cooldown"] <= V.N(0))) && V.B(!activeW["reloading"].Truth)))
                    {
                        p["triggerReleased"] = V.B(false);
                        fireActorWeapon(state, p);
                    }
                }
            }
        }
        if (V.B(!p["alive"].Truth))
        {
            p["animState"] = V.S("down");
        }
        else
        {
            if (V.B(p["fireAnimTimer"] > V.N(0)))
            {
                p["animState"] = V.S("fire");
            }
            else
            {
                if (activeW["reloading"])
                {
                    p["animState"] = V.S("reload");
                }
                else
                {
                    if (V.B(mag > V.N(0)))
                    {
                        p["animState"] = V.S("walk");
                    }
                    else
                    {
                        p["animState"] = V.S("idle");
                    }
                }
            }
        }
        p["animTime"] += dt;
        return V.U;
    }

    public static V updateHumanActors(V state = null, V dt = null)
    {
        state ??= V.U;
        dt ??= V.U;
        V localActor = getControlledActor(state);
        if ((localActor && localActor["alive"]))
        {
            updateSingleHumanActor(state, localActor, state["input"], dt, V.B(true));
        }
        if (state["remoteInputs"])
        {
            foreach (V entry127 in V.entries(state["remoteInputs"]))
            {
                V actorId = entry127[0];
                V inp = entry127[1];
                if (V.B(actorId == state["controlledActorId"]))
                {
                    continue;
                }
                V actor = state["actors"].find(V.F(args128 => { V a = V.Arg(args128, 0); return ((V.B(a["id"] == actorId) && a["alive"]) && a["isHumanControlled"]); }));
                if (actor)
                {
                    updateSingleHumanActor(state, actor, inp, dt, V.B(false));
                }
            }
        }
        return V.U;
    }

    public static V getHumanInputForActor(V state = null, V actor = null)
    {
        state ??= V.U;
        actor ??= V.U;
        if (V.B(actor["id"] == state["controlledActorId"]))
        {
            return state["input"];
        }
        if ((state["remoteInputs"] && state["remoteInputs"][actor["id"]]))
        {
            return state["remoteInputs"][actor["id"]];
        }
        return V.Null;
    }

    public static V updateC4Objective(V state = null, V dt = null)
    {
        state ??= V.U;
        dt ??= V.U;
        if (V.B(state["map"]["modeType"] == V.S("hostage")))
        {
            return V.U;
        }
        V c4 = state["c4"];
        if (V.B(state["phase"] == V.S("live")))
        {
            V carrier = (c4["carrierId"] ? state["actors"].find(V.F(args129 => { V a = V.Arg(args129, 0); return (V.B(a["id"] == c4["carrierId"]) && a["alive"]); })) : V.Null);
            V carrierInput = ((carrier && carrier["isHumanControlled"]) ? getHumanInputForActor(state, carrier) : V.Null);
            if (((((carrier && V.B(carrier["team"] == V.S("T"))) && carrierInput) && carrierInput["interact"]) && V.B(state["roundTimer"] > V.N(0))))
            {
                V site = state["map"]["sites"].find(V.F(args130 => { V s = V.Arg(args130, 0); return (((V.B(!state["activeWingmanSiteId"].Truth) || V.B(s["id"] == state["activeWingmanSiteId"])) && V.B((s["layer"] || V.N(0)) == (carrier["layer"] || V.N(0)))) && V.B(Calc.hypot((carrier["x"] - s["x"]), (carrier["y"] - s["y"])) <= s["radius"])); }));
                if (site)
                {
                    if (V.B(c4["plantingActorId"] != carrier["id"]))
                    {
                        emitEvent(state, V.S("c4_plant_start"), V.Obj()
                            .With("isPlayer", V.B(carrier["id"] == state["controlledActorId"]))
                            .With("siteId", site["id"])
                            .With("x", carrier["x"])
                            .With("y", carrier["y"]));
                    }
                    c4["plantingActorId"] = carrier["id"];
                    c4["siteId"] = site["id"];
                    c4["plantProgress"] += dt;
                    if (V.B(c4["plantProgress"] >= TIMERS_CONFIG["plantDuration"]))
                    {
                        plantC4At(state, carrier, site);
                        return V.U;
                    }
                }
                else
                {
                    if (V.B(c4["plantingActorId"] == carrier["id"]))
                    {
                        c4["plantingActorId"] = V.Null;
                        c4["plantProgress"] = V.N(0);
                    }
                }
            }
            else
            {
                if (((carrier && carrier["isHumanControlled"]) && V.B(c4["plantingActorId"] == carrier["id"])))
                {
                    c4["plantingActorId"] = V.Null;
                    c4["plantProgress"] = V.N(0);
                }
            }
        }
        else
        {
            if (V.B(state["phase"] == V.S("planted")))
            {
                c4["timer"] = Calc.max(V.N(0), (c4["timer"] - dt));
                if ((V.B(c4["timer"] <= V.N(10.0)) && V.B(!c4["tenSecTriggered"].Truth)))
                {
                    c4["tenSecTriggered"] = V.B(true);
                    emitEvent(state, V.S("c4_ten_sec"), V.Obj().With("timer", c4["timer"]));
                }
                V beepInterval = (V.B(c4["timer"] <= V.N(10)) ? V.N(0.35) : (V.B(c4["timer"] <= V.N(20)) ? V.N(0.65) : V.N(1.0)));
                c4["beepAccum"] += dt;
                if (V.B(c4["beepAccum"] >= beepInterval))
                {
                    c4["beepAccum"] = V.N(0);
                    emitEvent(state, V.S("c4_beep"), V.Obj().With("x", c4["x"]).With("y", c4["y"]).With("timer", c4["timer"]));
                }
                foreach (V actor in state["actors"])
                {
                    if (((V.B(!actor["alive"].Truth) || V.B(!actor["isHumanControlled"].Truth)) || V.B(actor["team"] != V.S("CT"))))
                    {
                        continue;
                    }
                    V inp = getHumanInputForActor(state, actor);
                    if ((inp && inp["interact"]))
                    {
                        V d = Calc.hypot((actor["x"] - c4["x"]), (actor["y"] - c4["y"]));
                        if (V.B(d <= COMBAT_CONFIG["c4DefuseRadius"]))
                        {
                            if (V.B(c4["defusingActorId"] != actor["id"]))
                            {
                                c4["defusingActorId"] = actor["id"];
                                c4["defuseProgress"] = V.N(0);
                                emitEvent(state, V.S("c4_defuse_start"), V.Obj().With("x", c4["x"]).With("y", c4["y"]).With("layer", (c4["layer"] || V.N(0))));
                                addSoundRipple(state, c4["x"], c4["y"], (c4["layer"] || V.N(0)), V.N(145), V.S("defuse"), V.S("CT"));
                                foreach (V tb in state["bots"])
                                {
                                    if (((V.B(!tb["alive"].Truth) || tb["isHumanControlled"]) || V.B(tb["team"] != V.S("T"))))
                                    {
                                        continue;
                                    }
                                    if (V.B((tb["layer"] || V.N(0)) != (c4["layer"] || V.N(0))))
                                    {
                                        continue;
                                    }
                                    if (((V.B(Calc.hypot((tb["x"] - c4["x"]), (tb["y"] - c4["y"])) <= V.N(420)) && V.B(tb["aiState"] != V.S("engage"))) && V.B(tb["aiState"] != V.S("blinded"))))
                                    {
                                        tb["aiState"] = V.S("investigate");
                                        tb["investigateTarget"] = V.Obj().With("x", c4["x"]).With("y", c4["y"]);
                                        tb["investigateTimer"] = V.N(3.5);
                                        tb["path"] = V.Arr();
                                    }
                                }
                            }
                            c4["defuseProgress"] += dt;
                            V needTime = (actor["defuseKit"] ? TIMERS_CONFIG["defuseKitDuration"] : TIMERS_CONFIG["defuseDuration"]);
                            if (V.B(c4["defuseProgress"] >= needTime))
                            {
                                c4["defuseProgress"] = needTime;
                                if ((V.B(actor["id"] == V.S("player")) || V.B(actor["id"] == state["controlledActorId"])))
                                {
                                    state["economy"]["credits"] = Calc.min(ECONOMY_CONFIG["maxCredits"], (state["economy"]["credits"] + ECONOMY_CONFIG["defuseBonus"]));
                                }
                                emitEvent(state, V.S("c4_defuse_finish"), V.Obj().With("x", c4["x"]).With("y", c4["y"]));
                                finishRound(state, V.S("CT"), V.S("C4_DEFUSED"));
                                return V.U;
                            }
                        }
                        else
                        {
                            if (V.B(c4["defusingActorId"] == actor["id"]))
                            {
                                c4["defusingActorId"] = V.Null;
                                c4["defuseProgress"] = V.N(0);
                            }
                        }
                    }
                    else
                    {
                        if (V.B(c4["defusingActorId"] == actor["id"]))
                        {
                            c4["defusingActorId"] = V.Null;
                            c4["defuseProgress"] = V.N(0);
                        }
                    }
                }
            }
        }
        return V.U;
    }

    public static V assignPostPlantDefenseSpots(V state = null)
    {
        state ??= V.U;
        V map = state["map"];
        V c4 = state["c4"];
        V ts = map["tileSize"];
        V cx = Calc.floor((c4["x"] / ts));
        V cy = Calc.floor((c4["y"] / ts));
        V minD = V.N(110);
        V maxD = V.N(320);
        V radTiles = Calc.ceil((maxD / ts));
        V candidates = V.Arr();
        for (V dy = (-radTiles); V.B(dy <= radTiles); dy += V.N(2))
        {
            for (V dx = (-radTiles); V.B(dx <= radTiles); dx += V.N(2))
            {
                V tx = (cx + dx);
                V ty = (cy + dy);
                if ((((V.B(tx < V.N(2)) || V.B(ty < V.N(2))) || V.B(tx >= (map["cols"] - V.N(2)))) || V.B(ty >= (map["rows"] - V.N(2)))))
                {
                    continue;
                }
                if (isSolidTile(map, tx, ty))
                {
                    continue;
                }
                V coverKind = hasAdjacentCover(map, tx, ty);
                if (V.B(!coverKind.Truth))
                {
                    continue;
                }
                V wx = ((tx + V.N(0.5)) * ts);
                V wy = ((ty + V.N(0.5)) * ts);
                V dist = Calc.hypot((wx - c4["x"]), (wy - c4["y"]));
                if ((V.B(dist < minD) || V.B(dist > maxD)))
                {
                    continue;
                }
                if (circleHitsSolid(map, wx, wy, COMBAT_CONFIG["botRadius"]))
                {
                    continue;
                }
                V seesBomb = hasLineOfSight(map, V.Arr(), wx, wy, c4["x"], c4["y"]);
                V score = (((seesBomb ? V.N(120) : V.N(0)) + (V.B(coverKind == V.N(2)) ? V.N(55) : V.N(20))) - (Calc.abs((dist - V.N(190))) * V.N(0.25)));
                candidates.push(V.Obj().With("x", wx).With("y", wy).With("score", score).With("seesBomb", seesBomb));
            }
        }
        candidates.sort(V.F(args131 => { V a = V.Arg(args131, 0); V b = V.Arg(args131, 1); return (b["score"] - a["score"]); }));
        V chosen = V.Arr();
        foreach (V cand in candidates)
        {
            if (chosen.some(V.F(args132 => { V p = V.Arg(args132, 0); return V.B(Calc.hypot((p["x"] - cand["x"]), (p["y"] - cand["y"])) < V.N(96)); })))
            {
                continue;
            }
            chosen.push(cand);
            if (V.B(chosen["length"] >= V.N(6)))
            {
                break;
            }
        }
        V tBots = state["bots"].filter(V.F(args133 => { V b134 = V.Arg(args133, 0); return ((b134["alive"] && V.B(!b134["isHumanControlled"].Truth)) && V.B(b134["team"] == V.S("T"))); }));
        tBots.forEach(V.F(args135 =>
        {
            V bot = V.Arg(args135, 0); V idx = V.Arg(args135, 1); V spot = chosen[(idx % Calc.max(V.N(1), chosen["length"]))];
            if (spot)
            {
                bot["postPlantSpot"] = V.Obj().With("x", spot["x"]).With("y", spot["y"]);
                bot["postPlantAngle"] = Calc.atan2((c4["y"] - spot["y"]), (c4["x"] - spot["x"]));
                bot["aiState"] = V.S("post_plant");
                bot["path"] = V.Arr();
            }
            return V.U;
        }));
        return V.U;
    }

    public static V plantC4At(V state = null, V actor = null, V site = null)
    {
        state ??= V.U;
        actor ??= V.U;
        site ??= V.U;
        V c4 = state["c4"];
        c4["planted"] = V.B(true);
        c4["siteId"] = site["id"];
        c4["x"] = actor["x"];
        c4["y"] = actor["y"];
        c4["layer"] = (actor["layer"] || V.N(0));
        c4["timer"] = TIMERS_CONFIG["c4Timer"];
        c4["beepAccum"] = V.N(0);
        c4["plantProgress"] = TIMERS_CONFIG["plantDuration"];
        c4["plantingActorId"] = V.Null;
        if (V.B(actor["activeSlot"] == V.S("c4")))
        {
            actor["activeSlot"] = (actor["weapons"]["primary"] ? V.S("primary") : (actor["weapons"]["secondary"] ? V.S("secondary") : V.S("melee")));
        }
        state["phase"] = V.S("planted");
        if ((V.B(!c4["plantBonusPaid"].Truth) && (V.B(actor["id"] == V.S("player")) || V.B(actor["id"] == state["controlledActorId"]))))
        {
            c4["plantBonusPaid"] = V.B(true);
            state["economy"]["credits"] = Calc.min(ECONOMY_CONFIG["maxCredits"], (state["economy"]["credits"] + ECONOMY_CONFIG["plantBonus"]));
        }
        assignPostPlantDefenseSpots(state);
        emitEvent(state, V.S("c4_planted"), V.Obj().With("siteId", site["id"]).With("x", c4["x"]).With("y", c4["y"]));
        return V.U;
    }

    public static V updateHostageObjective(V state = null, V dt = null)
    {
        state ??= V.U;
        dt ??= V.U;
        if ((V.B(state["map"]["modeType"] != V.S("hostage")) || V.B(state["phase"] != V.S("live"))))
        {
            return V.U;
        }
        V rescue = state["map"]["rescueZone"];
        if (V.B(!rescue.Truth))
        {
            return V.U;
        }
        foreach (V h in state["hostages"])
        {
            if (h["rescued"])
            {
                continue;
            }
            if (h["carrierId"])
            {
                V carrier = state["actors"].find(V.F(args136 => { V a = V.Arg(args136, 0); return (V.B(a["id"] == h["carrierId"]) && a["alive"]); }));
                if (V.B(!carrier.Truth))
                {
                    h["carrierId"] = V.Null;
                    continue;
                }
                h["x"] = carrier["x"];
                h["y"] = carrier["y"];
                if (V.B(Calc.hypot((h["x"] - rescue["x"]), (h["y"] - rescue["y"])) <= rescue["radius"]))
                {
                    h["rescued"] = V.B(true);
                    h["carrierId"] = V.Null;
                    if ((V.B(carrier["id"] == V.S("player")) || V.B(carrier["id"] == state["controlledActorId"])))
                    {
                        state["economy"]["credits"] = Calc.min(ECONOMY_CONFIG["maxCredits"], (state["economy"]["credits"] + V.N(500)));
                    }
                    emitEvent(state, V.S("hostage_rescued"), V.Obj().With("hostageId", h["id"]).With("x", h["x"]).With("y", h["y"]).With("carrierId", carrier["id"]));
                    finishRound(state, V.S("CT"), V.S("HOSTAGE_RESCUED"));
                    return V.U;
                }
                continue;
            }
            foreach (V actor in state["actors"])
            {
                if (((V.B(!actor["alive"].Truth) || V.B(!actor["isHumanControlled"].Truth)) || V.B(actor["team"] != V.S("CT"))))
                {
                    continue;
                }
                V inp = getHumanInputForActor(state, actor);
                V anyCarrying = state["hostages"].some(V.F(args137 => { V other = V.Arg(args137, 0); return V.B(other["carrierId"] == actor["id"]); }));
                if ((((inp && inp["interact"]) && V.B(!anyCarrying.Truth)) && V.B(Calc.hypot((actor["x"] - h["x"]), (actor["y"] - h["y"])) <= V.N(56))))
                {
                    h["pickupActorId"] = actor["id"];
                    h["pickupProgress"] += dt;
                    if (V.B(h["pickupProgress"] >= V.N(2.0)))
                    {
                        h["pickupProgress"] = V.N(0);
                        h["pickupActorId"] = V.Null;
                        h["carrierId"] = actor["id"];
                        emitEvent(state, V.S("hostage_pickup"), V.Obj().With("hostageId", h["id"]).With("carrierId", actor["id"]).With("x", h["x"]).With("y", h["y"]));
                    }
                    break;
                }
                else
                {
                    if (V.B(h["pickupActorId"] == actor["id"]))
                    {
                        h["pickupActorId"] = V.Null;
                        h["pickupProgress"] = V.N(0);
                    }
                }
            }
        }
        return V.U;
    }

    public static V moveBotTowardPoint(V state = null, V bot = null, V tx = null, V ty = null, V speed = null, V dt = null)
    {
        state ??= V.U;
        bot ??= V.U;
        tx ??= V.U;
        ty ??= V.U;
        speed ??= V.U;
        dt ??= V.U;
        V dx = (tx - bot["x"]);
        V dy = (ty - bot["y"]);
        V dist = Calc.hypot(dx, dy);
        if (V.B(dist < V.N(6)))
        {
            return V.B(true);
        }
        V ux = (dx / dist);
        V uy = (dy / dist);
        bot["angle"] = Calc.atan2(uy, ux);
        V bLayer = (bot["layer"] || V.N(0));
        V aheadX = (bot["x"] + (ux * (bot["radius"] + V.N(12))));
        V aheadY = (bot["y"] + (uy * (bot["radius"] + V.N(12))));
        V atx = Calc.floor((aheadX / state["map"]["tileSize"]));
        V aty = Calc.floor((aheadY / state["map"]["tileSize"]));
        V aheadKind = getTileKind(state["map"], atx, aty, bLayer, state["dynWorld"]);
        if (V.B(aheadKind == V.N(3)))
        {
            V door = state["doors"].find(V.F(args138 => { V d = V.Arg(args138, 0); return (((V.B(!d["open"].Truth) && V.B((d["layer"] || V.N(0)) == bLayer)) && V.B(d["tx"] == atx)) && V.B(d["ty"] == aty)); }));
            if (door)
            {
                interactDoor(state, bot, door, V.Obj().With("kick", V.B(true)));
            }
        }
        else
        {
            if ((V.B(aheadKind == V.N(4)) || V.B(aheadKind == V.N(5))))
            {
                breakDestructibleTile(state, atx, aty, bLayer, aheadKind, aheadX, aheadY);
            }
        }
        V prevX = bot["x"];
        V prevY = bot["y"];
        V step = Calc.min(dist, (speed * dt));
        V moved = moveCircleWithCollisions(state["map"], bot["x"], bot["y"], (ux * step), (uy * step), bot["radius"], bLayer, state["dynWorld"]);
        bot["x"] = moved["x"];
        bot["y"] = moved["y"];
        V stepped = Calc.hypot((bot["x"] - prevX), (bot["y"] - prevY));
        if (V.B(stepped > V.N(0.2)))
        {
            bot["stepAccum"] = ((bot["stepAccum"] || V.N(0)) + stepped);
            if (V.B(bot["stepAccum"] >= V.N(78)))
            {
                bot["stepAccum"] -= V.N(78);
                V surface = getSurfaceAt(state["map"], bot["x"], bot["y"], bLayer);
                addSoundRipple(state, bot["x"], bot["y"], bLayer, V.N(70), V.S("step"), bot["team"]);
                emitEvent(state, V.S("footstep"), V.Obj()
                    .With("actorId", bot["id"])
                    .With("isPlayer", V.B(false))
                    .With("surface", surface)
                    .With("x", bot["x"])
                    .With("y", bot["y"])
                    .With("layer", bLayer));
            }
        }
        recordStride(bot, prevX, prevY, dt);
        checkFloorPortals(state, bot, prevX, prevY);
        return V.B(dist <= (step + V.N(5)));
    }

    public static V moveBotAlongPath(V state = null, V bot = null, V gx = null, V gy = null, V speed = null, V dt = null, V goalLayer = null)
    {
        state ??= V.U;
        bot ??= V.U;
        gx ??= V.U;
        gy ??= V.U;
        speed ??= V.U;
        dt ??= V.U;
        goalLayer ??= (bot["layer"] || V.N(0));
        V bLayer = (bot["layer"] || V.N(0));
        bot["pathRecalcTimer"] -= dt;
        if ((V.B(bot["path"]["length"] == V.N(0)) || (V.B(bot["pathRecalcTimer"] <= V.N(0)) && V.B(!bot["path"][bot["pathIndex"]]["portalId"].Truth))))
        {
            bot["path"] = findGridPath(state["map"], bot["x"], bot["y"], gx, gy, bot["radius"], bLayer, goalLayer);
            bot["pathIndex"] = V.N(0);
            bot["pathRecalcTimer"] = (V.N(0.72) + (state["rng"].Call() * V.N(0.25)));
        }
        if (V.B(bot["path"]["length"] == V.N(0)))
        {
            return V.B(false);
        }
        V wp = bot["path"][bot["pathIndex"]];
        V crossing = (wp["portalId"] && V.B(bLayer == wp["layer"]));
        V prevX = bot["x"];
        V prevY = bot["y"];
        V reached = moveBotTowardPoint(state, bot, (crossing ? wp["destX"] : wp["x"]), (crossing ? wp["destY"] : wp["y"]), speed, dt);
        if (V.B(bot["layer"] != bLayer))
        {
            bot["path"] = V.Arr();
            bot["pathIndex"] = V.N(0);
            return V.B(false);
        }
        V movedFrame = Calc.hypot((bot["x"] - prevX), (bot["y"] - prevY));
        if (V.B(movedFrame < ((speed * dt) * V.N(0.18))))
        {
            bot["stuckTimer"] += dt;
            if (V.B(bot["stuckTimer"] >= V.N(0.42)))
            {
                bot["stuckTimer"] = V.N(0);
                bot["stuckCount"] += V.N(1);
                V safe = findNearestWalkablePoint(state["map"], bot["x"], bot["y"], bot["radius"], V.Obj()
                    .With("preferOpen", V.B(true))
                    .With("layer", (bot["layer"] || V.N(0)))
                    .With("dynWorld", state["dynWorld"]));
                if (safe)
                {
                    V pull = moveCircleWithCollisions(state["map"], bot["x"], bot["y"], ((safe["x"] - bot["x"]) * V.N(0.45)), ((safe["y"] - bot["y"]) * V.N(0.45)), bot["radius"], (bot["layer"] || V.N(0)), state["dynWorld"]);
                    bot["x"] = pull["x"];
                    bot["y"] = pull["y"];
                }
                bot["path"] = findGridPath(state["map"], bot["x"], bot["y"], gx, gy, bot["radius"], (bot["layer"] || V.N(0)), goalLayer);
                bot["pathIndex"] = V.N(0);
                bot["pathRecalcTimer"] = V.N(0.55);
                if (V.B(bot["stuckCount"] >= V.N(3)))
                {
                    bot["stuckCount"] = V.N(0);
                    return V.B(true);
                }
            }
        }
        else
        {
            bot["stuckTimer"] = Calc.max(V.N(0), (bot["stuckTimer"] - (dt * V.N(2))));
            bot["stuckCount"] = V.N(0);
        }
        if ((reached && V.B(bot["pathIndex"] < (bot["path"]["length"] - V.N(1)))))
        {
            bot["pathIndex"] += V.N(1);
        }
        return (V.B(bot["pathIndex"] == (bot["path"]["length"] - V.N(1))) && reached);
    }

    public static V applyActorSeparation(V state = null, V dt = null)
    {
        state ??= V.U;
        dt ??= V.U;
        V alive = state["actors"].filter(V.F(args139 => { V a = V.Arg(args139, 0); return a["alive"]; }));
        V minSep = (COMBAT_CONFIG["botRadius"] * V.N(2.25));
        for (V i = V.N(0); V.B(i < alive["length"]); i += V.N(1))
        {
            V a140 = alive[i];
            if (a140["isHumanControlled"])
            {
                continue;
            }
            V pushX = V.N(0);
            V pushY = V.N(0);
            for (V j = V.N(0); V.B(j < alive["length"]); j += V.N(1))
            {
                if (V.B(i == j))
                {
                    continue;
                }
                V b = alive[j];
                V dx = (a140["x"] - b["x"]);
                V dy = (a140["y"] - b["y"]);
                V d = Calc.hypot(dx, dy);
                if (V.B(d < minSep))
                {
                    V overlap = ((minSep - d) / minSep);
                    if (V.B(d > V.N(0.01)))
                    {
                        pushX += ((dx / d) * overlap);
                        pushY += ((dy / d) * overlap);
                    }
                    else
                    {
                        V ang = (((i * V.N(1.7)) + (j * V.N(0.9))) % (V.N(Math.PI) * V.N(2)));
                        pushX += (Calc.cos(ang) * V.N(0.5));
                        pushY += (Calc.sin(ang) * V.N(0.5));
                    }
                }
            }
            if ((V.B(pushX != V.N(0)) || V.B(pushY != V.N(0))))
            {
                V mag = Calc.hypot(pushX, pushY);
                V step = Calc.min((V.N(48) * dt), ((mag * V.N(28)) * dt));
                V moved = moveCircleWithCollisions(state["map"], a140["x"], a140["y"], ((pushX / mag) * step), ((pushY / mag) * step), a140["radius"], (a140["layer"] || V.N(0)), state["dynWorld"]);
                a140["x"] = moved["x"];
                a140["y"] = moved["y"];
            }
        }
        return V.U;
    }

    public static V tryBotUseUtility(V state = null, V bot = null, V visibleEnemy = null, V assignedDefuserId = null)
    {
        state ??= V.U;
        bot ??= V.U;
        visibleEnemy ??= V.U;
        assignedDefuserId ??= V.U;
        if (V.B(bot["utilityCooldown"] > V.N(0)))
        {
            return V.B(false);
        }
        V c4 = state["c4"];
        V fireType = (V.B((bot["grenades"]["molotov"] || V.N(0)) > V.N(0)) ? V.S("molotov") : (V.B((bot["grenades"]["incendiary"] || V.N(0)) > V.N(0)) ? V.S("incendiary") : V.Null));
        if (fireType)
        {
            if (((V.B(state["phase"] == V.S("planted")) && V.B(bot["team"] == V.S("T"))) && (c4["defusingActorId"] || state["lastSharedContact"]["T"])))
            {
                V dC4 = Calc.hypot((bot["x"] - c4["x"]), (bot["y"] - c4["y"]));
                V fireOnBomb = state["fires"].some(V.F(args141 => { V f = V.Arg(args141, 0); return V.B(Calc.hypot((f["x"] - c4["x"]), (f["y"] - c4["y"])) <= f["radius"]); }));
                if (((V.B(!fireOnBomb.Truth) && V.B(dC4 <= V.N(255))) && hasLineOfSight(state["map"], V.Arr(), bot["x"], bot["y"], c4["x"], c4["y"])))
                {
                    bot["angle"] = Calc.atan2((c4["y"] - bot["y"]), (c4["x"] - bot["x"]));
                    if (tryThrowGrenade(state, bot, fireType, V.Obj().With("x", c4["x"]).With("y", c4["y"])))
                    {
                        bot["utilityCooldown"] = V.N(4.2);
                        return V.B(true);
                    }
                }
            }
            else
            {
                if ((visibleEnemy && V.B(Calc.hypot((visibleEnemy["x"] - bot["x"]), (visibleEnemy["y"] - bot["y"])) <= V.N(235))))
                {
                    V fireNear = state["fires"].some(V.F(args142 => { V f143 = V.Arg(args142, 0); return V.B(Calc.hypot((f143["x"] - visibleEnemy["x"]), (f143["y"] - visibleEnemy["y"])) <= f143["radius"]); }));
                    if ((V.B(!fireNear.Truth) && V.B(state["rng"].Call() < V.N(0.25))))
                    {
                        if (tryThrowGrenade(state, bot, fireType, V.Obj().With("x", visibleEnemy["x"]).With("y", visibleEnemy["y"])))
                        {
                            bot["utilityCooldown"] = V.N(4.5);
                            return V.B(true);
                        }
                    }
                }
            }
        }
        if (V.B((bot["grenades"]["smoke"] || V.N(0)) > V.N(0)))
        {
            if (((V.B(state["phase"] == V.S("planted")) && V.B(bot["team"] == V.S("CT"))) && V.B(bot["id"] == assignedDefuserId)))
            {
                V dC4144 = Calc.hypot((bot["x"] - c4["x"]), (bot["y"] - c4["y"]));
                V smokeOnBomb = state["smokes"].some(V.F(args145 => { V s = V.Arg(args145, 0); return V.B(Calc.hypot((s["x"] - c4["x"]), (s["y"] - c4["y"])) <= s["radius"]); }));
                if ((((V.B(!smokeOnBomb.Truth) && V.B(dC4144 >= V.N(45))) && V.B(dC4144 <= V.N(220))) && hasLineOfSight(state["map"], V.Arr(), bot["x"], bot["y"], c4["x"], c4["y"])))
                {
                    bot["angle"] = Calc.atan2((c4["y"] - bot["y"]), (c4["x"] - bot["x"]));
                    if (tryThrowGrenade(state, bot, V.S("smoke"), V.Obj().With("x", c4["x"]).With("y", c4["y"])))
                    {
                        bot["utilityCooldown"] = V.N(4.0);
                        return V.B(true);
                    }
                }
            }
            else
            {
                if (((V.B(bot["team"] == V.S("T")) && V.B(state["phase"] == V.S("live"))) && bot["targetSiteId"]))
                {
                    V site = state["map"]["sites"].find(V.F(args146 => { V s147 = V.Arg(args146, 0); return V.B(s147["id"] == bot["targetSiteId"]); }));
                    if (site)
                    {
                        V dSite = Calc.hypot((bot["x"] - site["x"]), (bot["y"] - site["y"]));
                        V smokeNearSite = state["smokes"].some(V.F(args148 => { V s149 = V.Arg(args148, 0); return V.B(Calc.hypot((s149["x"] - site["x"]), (s149["y"] - site["y"])) <= V.N(130)); }));
                        if ((((V.B(!smokeNearSite.Truth) && V.B(dSite >= V.N(110))) && V.B(dSite <= V.N(250))) && hasLineOfSight(state["map"], V.Arr(), bot["x"], bot["y"], site["x"], site["y"])))
                        {
                            bot["angle"] = Calc.atan2((site["y"] - bot["y"]), (site["x"] - bot["x"]));
                            if (tryThrowGrenade(state, bot, V.S("smoke"), V.Obj().With("x", site["x"]).With("y", site["y"])))
                            {
                                bot["utilityCooldown"] = V.N(4.5);
                                return V.B(true);
                            }
                        }
                    }
                }
            }
        }
        if (V.B((bot["grenades"]["flashbang"] || V.N(0)) > V.N(0)))
        {
            V contact = (visibleEnemy ? V.Obj().With("x", visibleEnemy["x"]).With("y", visibleEnemy["y"]) : (bot["investigateTarget"] || state["lastSharedContact"][bot["team"]]));
            if (contact)
            {
                V dContact = Calc.hypot((contact["x"] - bot["x"]), (contact["y"] - bot["y"]));
                if (((V.B(dContact >= V.N(125)) && V.B(dContact <= V.N(265))) && hasLineOfSight(state["map"], V.Arr(), bot["x"], bot["y"], contact["x"], contact["y"])))
                {
                    V midX = (bot["x"] + ((contact["x"] - bot["x"]) * V.N(0.78)));
                    V midY = (bot["y"] + ((contact["y"] - bot["y"]) * V.N(0.78)));
                    bot["angle"] = Calc.atan2((contact["y"] - bot["y"]), (contact["x"] - bot["x"]));
                    if (tryThrowGrenade(state, bot, V.S("flashbang"), V.Obj().With("x", midX).With("y", midY)))
                    {
                        bot["utilityCooldown"] = V.N(3.6);
                        return V.B(true);
                    }
                }
            }
        }
        return V.B(false);
    }

    public static V recordPlayerDetection(V state = null, V bot = null, V reason = null)
    {
        state ??= V.U;
        bot ??= V.U;
        reason ??= V.U;
        V ctrl = getControlledActor(state);
        state["reverseSignal"]["lastDetection"] = V.Obj()
            .With("x", ctrl["x"])
            .With("y", ctrl["y"])
            .With("age", V.N(0))
            .With("maxAge", TIMERS_CONFIG["reverseSignalLiveFade"])
            .With("botId", bot["id"])
            .With("reason", reason);
        return V.U;
    }

    public static V updateBots(V state = null, V dt = null)
    {
        state ??= V.U;
        dt ??= V.U;
        V p = getControlledActor(state);
        V c4 = state["c4"];
        foreach (V team in V.Arr(V.S("T"), V.S("CT")))
        {
            if (state["lastSharedContact"][team])
            {
                state["lastSharedContact"][team]["age"] += dt;
                if (V.B(state["lastSharedContact"][team]["age"] > V.N(5.0)))
                {
                    state["lastSharedContact"][team] = V.Null;
                }
            }
        }
        V assignedDefuserId = V.Null;
        if (V.B(state["phase"] == V.S("planted")))
        {
            V existing = (c4["defusingActorId"] ? state["actors"].find(V.F(args150 => { V a = V.Arg(args150, 0); return V.B(a["id"] == c4["defusingActorId"]); })) : V.Null);
            if ((((((existing && existing["alive"]) && V.B(!existing["isHumanControlled"].Truth)) && V.B(existing["team"] == V.S("CT"))) && V.B(existing["aiState"] != V.S("engage"))) && V.B(existing["aiState"] != V.S("blinded"))))
            {
                assignedDefuserId = existing["id"];
            }
            else
            {
                if (V.B(!c4["defusingActorId"].Truth))
                {
                    V bestDist = V.N(double.PositiveInfinity);
                    foreach (V bot in state["bots"])
                    {
                        if (((((V.B(!bot["alive"].Truth) || bot["isHumanControlled"]) || V.B(bot["team"] != V.S("CT"))) || V.B(bot["aiState"] == V.S("engage"))) || V.B(bot["aiState"] == V.S("blinded"))))
                        {
                            continue;
                        }
                        V d = Calc.hypot((bot["x"] - c4["x"]), (bot["y"] - c4["y"]));
                        if (V.B(d < bestDist))
                        {
                            bestDist = d;
                            assignedDefuserId = bot["id"];
                        }
                    }
                }
            }
        }
        V droppedC4Item = V.Null;
        V assignedC4RetrieverId = V.Null;
        if ((((V.B(state["map"]["modeType"] != V.S("hostage")) && V.B(state["phase"] == V.S("live"))) && V.B(!c4["planted"].Truth)) && V.B(!c4["carrierId"].Truth)))
        {
            droppedC4Item = (state["droppedItems"].find(V.F(args151 => { V it = V.Arg(args151, 0); return V.B(it["kind"] == V.S("c4")); })) || V.Null);
            if (droppedC4Item)
            {
                V bestDist152 = V.N(double.PositiveInfinity);
                foreach (V bot153 in state["bots"])
                {
                    if (((V.B(!bot153["alive"].Truth) || bot153["isHumanControlled"]) || V.B(bot153["team"] != V.S("T"))))
                    {
                        continue;
                    }
                    V d154 = Calc.hypot((bot153["x"] - droppedC4Item["x"]), (bot153["y"] - droppedC4Item["y"]));
                    if (V.B(d154 < bestDist152))
                    {
                        bestDist152 = d154;
                        assignedC4RetrieverId = bot153["id"];
                    }
                }
            }
        }
        foreach (V team155 in V.Arr(V.S("T"), V.S("CT")))
        {
            V teamEngaging = state["bots"].some(V.F(args156 => { V b = V.Arg(args156, 0); return (((b["alive"] && V.B(!b["isHumanControlled"].Truth)) && V.B(b["team"] == team155)) && (V.B(b["aiState"] == V.S("engage")) || V.B(b["aiState"] == V.S("alert")))); }));
            V hasFlanker = state["bots"].some(V.F(args157 => { V b158 = V.Arg(args157, 0); return (((b158["alive"] && V.B(!b158["isHumanControlled"].Truth)) && V.B(b158["team"] == team155)) && V.B(b158["aiState"] == V.S("flank"))); }));
            V contact = state["lastSharedContact"][team155];
            if (((teamEngaging && contact) && V.B(!hasFlanker.Truth)))
            {
                V cand = state["bots"].find(V.F(args159 => { V b160 = V.Arg(args159, 0); return ((((b160["alive"] && V.B(!b160["isHumanControlled"].Truth)) && V.B(b160["team"] == team155)) && ((V.B(b160["aiState"] == V.S("patrol")) || V.B(b160["aiState"] == V.S("investigate"))) || V.B(b160["aiState"] == V.S("attack_site")))) && V.B(b160["id"] != assignedDefuserId)); }));
                if (cand)
                {
                    V rawFlankX = (state["map"]["width"] * V.N(0.5));
                    V rawFlankY = (V.B(contact["y"] < (state["map"]["height"] * V.N(0.5))) ? (state["map"]["height"] * V.N(0.65)) : (state["map"]["height"] * V.N(0.35)));
                    V safeFlank = findNearestWalkablePoint(state["map"], rawFlankX, rawFlankY, cand["radius"], V.Obj().With("preferOpen", V.B(true)));
                    if (safeFlank)
                    {
                        cand["aiState"] = V.S("flank");
                        cand["flankTarget"] = V.Obj().With("x", safeFlank["x"]).With("y", safeFlank["y"]);
                        cand["flankTimer"] = V.N(4.5);
                        cand["path"] = V.Arr();
                    }
                }
            }
        }
        foreach (V bot161 in state["bots"])
        {
            if (bot161["isHumanControlled"])
            {
                continue;
            }
            if (V.B(!bot161["alive"].Truth))
            {
                bot161["animState"] = V.S("down");
                bot161["radarRevealTimer"] = V.N(0);
                continue;
            }
            bot161["gaitSpeed"] = V.N(0);
            tickActorWeapons(state, bot161, dt);
            if (V.B(bot161["radarRevealTimer"] > V.N(0)))
            {
                bot161["radarRevealTimer"] = Calc.max(V.N(0), (bot161["radarRevealTimer"] - dt));
            }
            if (V.B(bot161["utilityCooldown"] > V.N(0)))
            {
                bot161["utilityCooldown"] = Calc.max(V.N(0), (bot161["utilityCooldown"] - dt));
            }
            if (V.B(bot161["team"] != state["playerSide"]))
            {
                foreach (V friend in state["actors"])
                {
                    if ((V.B(!friend["alive"].Truth) || V.B(friend["team"] != state["playerSide"])))
                    {
                        continue;
                    }
                    if ((V.B(Calc.hypot((bot161["x"] - friend["x"]), (bot161["y"] - friend["y"])) <= V.N(460)) && hasLineOfSight(state["map"], state["smokes"], friend["x"], friend["y"], bot161["x"], bot161["y"])))
                    {
                        bot161["radarRevealTimer"] = TIMERS_CONFIG["radarRevealDuration"];
                        break;
                    }
                }
            }
            if ((V.B(bot161["blindTimer"] > V.N(0)) || V.B(bot161["stunTimer"] > V.N(0))))
            {
                if (V.B(bot161["blindTimer"] > V.N(0)))
                {
                    bot161["blindTimer"] = Calc.max(V.N(0), (bot161["blindTimer"] - dt));
                }
                bot161["aiState"] = V.S("blinded");
                bot161["animState"] = V.S("idle");
                bot161["animTime"] += dt;
                if ((V.B(bot161["blindTimer"] <= V.N(0)) && V.B(bot161["stunTimer"] <= V.N(0))))
                {
                    bot161["aiState"] = V.S("patrol");
                }
                continue;
            }
            V diff = (BOT_DIFFICULTIES[state["difficulty"]] || BOT_DIFFICULTIES["normal"]);
            V bLayer = (bot161["layer"] || V.N(0));
            if (bot161["radioOrder"])
            {
                bot161["radioOrder"]["timer"] -= dt;
                if (V.B(bot161["radioOrder"]["timer"] <= V.N(0)))
                {
                    bot161["radioOrder"] = V.Null;
                }
            }
            if (V.B(bot161["rallyTimer"] > V.N(0)))
            {
                bot161["rallyTimer"] = Calc.max(V.N(0), (bot161["rallyTimer"] - dt));
            }
            V visibleEnemy = V.Null;
            V bestEnemyDist = V.N(double.PositiveInfinity);
            foreach (V other in state["actors"])
            {
                if ((V.B(!other["alive"].Truth) || V.B(other["team"] == bot161["team"])))
                {
                    continue;
                }
                if (V.B((other["layer"] || V.N(0)) != bLayer))
                {
                    continue;
                }
                V dist = Calc.hypot((other["x"] - bot161["x"]), (other["y"] - bot161["y"]));
                if (V.B(dist > COMBAT_CONFIG["botSightRange"]))
                {
                    continue;
                }
                V ang = Calc.atan2((other["y"] - bot161["y"]), (other["x"] - bot161["x"]));
                V inFov = ((((V.B(bot161["aiState"] == V.S("alert")) || V.B(bot161["aiState"] == V.S("engage"))) || V.B(bot161["aiState"] == V.S("trade"))) || V.B(angleDiff(bot161["angle"], ang) <= (COMBAT_CONFIG["botFovRad"] * V.N(0.5)))) || V.B(dist < V.N(70)));
                if (V.B(!inFov.Truth))
                {
                    continue;
                }
                if ((hasLineOfSight(state["map"], state["smokes"], bot161["x"], bot161["y"], other["x"], other["y"], bLayer, state["dynWorld"]) && V.B(dist < bestEnemyDist)))
                {
                    bestEnemyDist = dist;
                    visibleEnemy = other;
                }
            }
            if (((((((visibleEnemy && V.B(bestEnemyDist <= V.N(250))) && V.B(bot161["activeSlot"] == V.S("primary"))) && bot161["weapons"]["primary"]) && V.B(bot161["weapons"]["primary"]["ammo"] == V.N(0))) && bot161["weapons"]["secondary"]) && V.B(bot161["weapons"]["secondary"]["ammo"] > V.N(0))))
            {
                bot161["weapons"]["primary"]["reloading"] = V.B(false);
                bot161["weapons"]["primary"]["reloadTimer"] = V.N(0);
                bot161["activeSlot"] = V.S("secondary");
            }
            else
            {
                if ((((V.B(!visibleEnemy.Truth) && V.B(bot161["activeSlot"] == V.S("secondary"))) && bot161["weapons"]["primary"]) && (V.B(bot161["weapons"]["primary"]["ammo"] > V.N(0)) || V.B(bot161["weapons"]["primary"]["reserve"] > V.N(0)))))
                {
                    bot161["activeSlot"] = V.S("primary");
                    if (((V.B(bot161["weapons"]["primary"]["ammo"] == V.N(0)) && V.B(!bot161["weapons"]["primary"]["reloading"].Truth)) && V.B(bot161["weapons"]["primary"]["reserve"] > V.N(0))))
                    {
                        V pCfg = CS2_WEAPONS[bot161["weapons"]["primary"]["id"]];
                        bot161["weapons"]["primary"]["reloading"] = V.B(true);
                        bot161["weapons"]["primary"]["reloadTimer"] = pCfg["reloadTime"];
                    }
                }
            }
            tryBotUseUtility(state, bot161, visibleEnemy, assignedDefuserId);
            V isMoving = V.B(false);
            V activeInst = getActorWeaponInstance(bot161);
            V activeCfg = CS2_WEAPONS[activeInst["id"]];
            if (visibleEnemy)
            {
                V ang162 = Calc.atan2((visibleEnemy["y"] - bot161["y"]), (visibleEnemy["x"] - bot161["x"]));
                if (((V.B(bot161["aiState"] != V.S("alert")) && V.B(bot161["aiState"] != V.S("engage"))) && V.B(bot161["aiState"] != V.S("take_cover"))))
                {
                    if (V.B(c4["defusingActorId"] == bot161["id"]))
                    {
                        c4["defusingActorId"] = V.Null;
                        c4["defuseProgress"] = V.N(0);
                    }
                    bot161["aiState"] = V.S("alert");
                    bot161["alertTimer"] = V.N(0);
                    bot161["investigateTarget"] = V.Obj().With("x", visibleEnemy["x"]).With("y", visibleEnemy["y"]);
                    state["lastSharedContact"][bot161["team"]] = V.Obj().With("x", visibleEnemy["x"]).With("y", visibleEnemy["y"]).With("age", V.N(0));
                    if (V.B(visibleEnemy["id"] == p["id"]))
                    {
                        recordPlayerDetection(state, bot161, V.S("sight"));
                        emitEvent(state, V.S("bot_alert"), V.Obj().With("botId", bot161["id"]).With("x", bot161["x"]).With("y", bot161["y"]));
                    }
                }
                else
                {
                    if (V.B(bot161["aiState"] == V.S("alert")))
                    {
                        bot161["angle"] = ang162;
                        bot161["alertTimer"] += dt;
                        bot161["investigateTarget"] = V.Obj().With("x", visibleEnemy["x"]).With("y", visibleEnemy["y"]);
                        if (V.B(bot161["alertTimer"] >= (COMBAT_CONFIG["botAlertDelay"] * diff["alertMult"])))
                        {
                            bot161["aiState"] = V.S("engage");
                        }
                    }
                    else
                    {
                        if (V.B(bot161["aiState"] == V.S("engage")))
                        {
                            bot161["angle"] = ang162;
                            bot161["investigateTarget"] = V.Obj().With("x", visibleEnemy["x"]).With("y", visibleEnemy["y"]);
                            state["lastSharedContact"][bot161["team"]] = V.Obj().With("x", visibleEnemy["x"]).With("y", visibleEnemy["y"]).With("age", V.N(0));
                            if (activeInst["reloading"])
                            {
                                V cover = findNearbyCoverPoint(state["map"], state["smokes"], bot161["x"], bot161["y"], visibleEnemy["x"], visibleEnemy["y"], V.Obj()
                                    .With("minDist", V.N(28))
                                    .With("maxDist", V.N(220))
                                    .With("radius", bot161["radius"])
                                    .With("layer", bLayer)
                                    .With("dynWorld", state["dynWorld"]));
                                if (cover)
                                {
                                    bot161["aiState"] = V.S("take_cover");
                                    bot161["coverTarget"] = cover;
                                    bot161["coverTimer"] = Calc.max(V.N(1.2), (activeInst["reloadTimer"] + V.N(0.2)));
                                    bot161["path"] = V.Arr();
                                }
                            }
                            bot161["strafeTimer"] -= dt;
                            if (V.B(bot161["strafeTimer"] <= V.N(0)))
                            {
                                bot161["strafeDir"] *= (-V.N(1));
                                bot161["strafeTimer"] = (V.N(0.65) + (state["rng"].Call() * V.N(0.85)));
                            }
                            V strafeAng = (ang162 + ((V.N(Math.PI) * V.N(0.5)) * bot161["strafeDir"]));
                            V moveX = ((Calc.cos(strafeAng) * COMBAT_CONFIG["botCombatSpeed"]) * V.N(0.42));
                            V moveY = ((Calc.sin(strafeAng) * COMBAT_CONFIG["botCombatSpeed"]) * V.N(0.42));
                            if (V.B(bestEnemyDist > V.N(210)))
                            {
                                moveX += ((Calc.cos(ang162) * COMBAT_CONFIG["botCombatSpeed"]) * V.N(0.35));
                                moveY += ((Calc.sin(ang162) * COMBAT_CONFIG["botCombatSpeed"]) * V.N(0.35));
                            }
                            else
                            {
                                if (V.B(bestEnemyDist < V.N(95)))
                                {
                                    moveX -= ((Calc.cos(ang162) * COMBAT_CONFIG["botCombatSpeed"]) * V.N(0.35));
                                    moveY -= ((Calc.sin(ang162) * COMBAT_CONFIG["botCombatSpeed"]) * V.N(0.35));
                                }
                            }
                            V moved = moveCircleWithCollisions(state["map"], bot161["x"], bot161["y"], (moveX * dt), (moveY * dt), bot161["radius"], bLayer, state["dynWorld"]);
                            if (V.B(Calc.hypot((moved["x"] - bot161["x"]), (moved["y"] - bot161["y"])) < V.N(0.25)))
                            {
                                bot161["strafeDir"] *= (-V.N(1));
                            }
                            bot161["x"] = moved["x"];
                            bot161["y"] = moved["y"];
                            isMoving = V.B(true);
                            if ((V.B(activeInst["cooldown"] <= V.N(0)) && V.B(!activeInst["reloading"].Truth)))
                            {
                                fireActorWeapon(state, bot161);
                                activeInst["cooldown"] = Calc.max(activeInst["cooldown"], ((activeCfg["fireInterval"] * V.N(1.45)) * diff["fireRateMult"]));
                                if ((((((V.B(bot161["activeSlot"] == V.S("primary")) && bot161["weapons"]["primary"]) && V.B(bot161["weapons"]["primary"]["ammo"] == V.N(0))) && V.B(bestEnemyDist <= V.N(250))) && bot161["weapons"]["secondary"]) && V.B(bot161["weapons"]["secondary"]["ammo"] > V.N(0))))
                                {
                                    bot161["weapons"]["primary"]["reloading"] = V.B(false);
                                    bot161["weapons"]["primary"]["reloadTimer"] = V.N(0);
                                    bot161["activeSlot"] = V.S("secondary");
                                }
                            }
                        }
                        else
                        {
                            if ((V.B(bot161["aiState"] == V.S("take_cover")) && bot161["coverTarget"]))
                            {
                                bot161["coverTimer"] -= dt;
                                V reached = moveBotAlongPath(state, bot161, bot161["coverTarget"]["x"], bot161["coverTarget"]["y"], COMBAT_CONFIG["botFlankSpeed"], dt);
                                isMoving = V.B(!reached.Truth);
                                bot161["angle"] = ang162;
                                if ((V.B(activeInst["cooldown"] <= V.N(0)) && V.B(!activeInst["reloading"].Truth)))
                                {
                                    fireActorWeapon(state, bot161);
                                    activeInst["cooldown"] = Calc.max(activeInst["cooldown"], (activeCfg["fireInterval"] * V.N(1.75)));
                                }
                                if ((V.B(bot161["coverTimer"] <= V.N(0)) && V.B(!activeInst["reloading"].Truth)))
                                {
                                    bot161["aiState"] = V.S("engage");
                                    bot161["coverTarget"] = V.Null;
                                }
                            }
                        }
                    }
                }
            }
            else
            {
                if ((V.B(bot161["aiState"] == V.S("alert")) || V.B(bot161["aiState"] == V.S("engage"))))
                {
                    bot161["aiState"] = (((V.B(state["phase"] == V.S("planted")) && V.B(bot161["team"] == V.S("T"))) && bot161["postPlantSpot"]) ? V.S("post_plant") : V.S("investigate"));
                    bot161["investigateTimer"] = V.N(3.0);
                    bot161["path"] = V.Arr();
                }
                if ((V.B(bot161["aiState"] == V.S("trade")) && bot161["tradeTarget"]))
                {
                    bot161["tradeTimer"] -= dt;
                    V reached163 = moveBotAlongPath(state, bot161, bot161["tradeTarget"]["x"], bot161["tradeTarget"]["y"], COMBAT_CONFIG["botFlankSpeed"], dt, (bot161["tradeTarget"]["layer"] || V.N(0)));
                    isMoving = V.B(!reached163.Truth);
                    if ((reached163 || V.B(bot161["tradeTimer"] <= V.N(0))))
                    {
                        bot161["aiState"] = V.S("patrol");
                        bot161["tradeTarget"] = V.Null;
                        bot161["path"] = V.Arr();
                    }
                }
                else
                {
                    if ((bot161["radioOrder"] && V.B(bot161["radioOrder"]["type"] == V.S("HOLD"))))
                    {
                        isMoving = V.B(false);
                        bot161["angle"] += ((Calc.sin(((state["elapsedTime"] * V.N(1.5)) + bot161["id"]["length"])) * dt) * V.N(0.5));
                    }
                    else
                    {
                        if ((bot161["radioOrder"] && V.B(bot161["radioOrder"]["type"] == V.S("FOLLOW"))))
                        {
                            V leader = state["actors"].find(V.F(args164 => { V a165 = V.Arg(args164, 0); return (V.B(a165["id"] == bot161["radioOrder"]["targetActorId"]) && a165["alive"]); }));
                            if (leader)
                            {
                                V dL = Calc.hypot((bot161["x"] - leader["x"]), (bot161["y"] - leader["y"]));
                                if ((V.B(dL > V.N(68)) || V.B((bot161["layer"] || V.N(0)) != (leader["layer"] || V.N(0)))))
                                {
                                    V reached166 = moveBotAlongPath(state, bot161, leader["x"], leader["y"], COMBAT_CONFIG["botCombatSpeed"], dt, (leader["layer"] || V.N(0)));
                                    isMoving = V.B(!reached166.Truth);
                                }
                            }
                            else
                            {
                                bot161["radioOrder"] = V.Null;
                            }
                        }
                        else
                        {
                            if ((bot161["radioOrder"] && V.B(bot161["radioOrder"]["type"] == V.S("GO_SITE"))))
                            {
                                V reached167 = moveBotAlongPath(state, bot161, bot161["radioOrder"]["x"], bot161["radioOrder"]["y"], COMBAT_CONFIG["botCombatSpeed"], dt, (bot161["radioOrder"]["layer"] || V.N(0)));
                                isMoving = V.B(!reached167.Truth);
                                if (reached167)
                                {
                                    bot161["radioOrder"] = V.Null;
                                }
                            }
                            else
                            {
                                if ((V.B(bot161["aiState"] == V.S("take_cover")) && bot161["coverTarget"]))
                                {
                                    bot161["coverTimer"] -= dt;
                                    V reached168 = moveBotAlongPath(state, bot161, bot161["coverTarget"]["x"], bot161["coverTarget"]["y"], COMBAT_CONFIG["botFlankSpeed"], dt);
                                    isMoving = V.B(!reached168.Truth);
                                    if ((reached168 && bot161["investigateTarget"]))
                                    {
                                        bot161["angle"] = Calc.atan2((bot161["investigateTarget"]["y"] - bot161["y"]), (bot161["investigateTarget"]["x"] - bot161["x"]));
                                    }
                                    if ((V.B(bot161["coverTimer"] <= V.N(0)) && V.B(!activeInst["reloading"].Truth)))
                                    {
                                        bot161["aiState"] = (((V.B(state["phase"] == V.S("planted")) && V.B(bot161["team"] == V.S("T"))) && bot161["postPlantSpot"]) ? V.S("post_plant") : V.S("investigate"));
                                        bot161["coverTarget"] = V.Null;
                                        bot161["path"] = V.Arr();
                                    }
                                }
                                else
                                {
                                    if ((droppedC4Item && V.B(bot161["id"] == assignedC4RetrieverId)))
                                    {
                                        moveBotAlongPath(state, bot161, droppedC4Item["x"], droppedC4Item["y"], COMBAT_CONFIG["botCombatSpeed"], dt);
                                        isMoving = V.B(true);
                                    }
                                    else
                                    {
                                        if (V.B(state["map"]["modeType"] == V.S("hostage")))
                                        {
                                            V carriedByThisBot = state["hostages"].find(V.F(args169 => { V h = V.Arg(args169, 0); return (V.B(h["carrierId"] == bot161["id"]) && V.B(!h["rescued"].Truth)); }));
                                            if ((carriedByThisBot && state["map"]["rescueZone"]))
                                            {
                                                moveBotAlongPath(state, bot161, state["map"]["rescueZone"]["x"], state["map"]["rescueZone"]["y"], (COMBAT_CONFIG["botCombatSpeed"] * V.N(0.88)), dt);
                                                isMoving = V.B(true);
                                            }
                                            else
                                            {
                                                if (V.B(bot161["team"] == V.S("CT")))
                                                {
                                                    V carriedElsewhere = state["hostages"].find(V.F(args170 => { V h171 = V.Arg(args170, 0); return (h171["carrierId"] && V.B(!h171["rescued"].Truth)); }));
                                                    V looseHostage = state["hostages"].find(V.F(args172 => { V h173 = V.Arg(args172, 0); return (V.B(!h173["carrierId"].Truth) && V.B(!h173["rescued"].Truth)); }));
                                                    V firstCtBot = state["bots"].find(V.F(args174 => { V b175 = V.Arg(args174, 0); return ((b175["alive"] && V.B(!b175["isHumanControlled"].Truth)) && V.B(b175["team"] == V.S("CT"))); }));
                                                    if ((((V.B(!carriedElsewhere.Truth) && looseHostage) && firstCtBot) && V.B(bot161["id"] == firstCtBot["id"])))
                                                    {
                                                        V dH = Calc.hypot((bot161["x"] - looseHostage["x"]), (bot161["y"] - looseHostage["y"]));
                                                        if (V.B(dH <= V.N(42)))
                                                        {
                                                            looseHostage["pickupActorId"] = bot161["id"];
                                                            looseHostage["pickupProgress"] += dt;
                                                            if (V.B(looseHostage["pickupProgress"] >= V.N(2.0)))
                                                            {
                                                                looseHostage["pickupProgress"] = V.N(0);
                                                                looseHostage["pickupActorId"] = V.Null;
                                                                looseHostage["carrierId"] = bot161["id"];
                                                                emitEvent(state, V.S("hostage_pickup"), V.Obj()
                                                                    .With("hostageId", looseHostage["id"])
                                                                    .With("carrierId", bot161["id"])
                                                                    .With("x", looseHostage["x"])
                                                                    .With("y", looseHostage["y"]));
                                                            }
                                                        }
                                                        else
                                                        {
                                                            moveBotAlongPath(state, bot161, looseHostage["x"], looseHostage["y"], COMBAT_CONFIG["botCombatSpeed"], dt);
                                                            isMoving = V.B(true);
                                                        }
                                                    }
                                                    else
                                                    {
                                                        if ((bot161["patrol"] && V.B(bot161["patrol"]["length"] > V.N(0))))
                                                        {
                                                            V wp = bot161["patrol"][bot161["patrolIndex"]];
                                                            V reached176 = moveBotAlongPath(state, bot161, wp["x"], wp["y"], COMBAT_CONFIG["botPatrolSpeed"], dt);
                                                            isMoving = V.B(!reached176.Truth);
                                                            if (reached176)
                                                            {
                                                                bot161["patrolIndex"] = ((bot161["patrolIndex"] + V.N(1)) % bot161["patrol"]["length"]);
                                                            }
                                                        }
                                                    }
                                                }
                                                else
                                                {
                                                    if (V.B(bot161["team"] == V.S("T")))
                                                    {
                                                        V carriedHostage = state["hostages"].find(V.F(args177 => { V h178 = V.Arg(args177, 0); return (h178["carrierId"] && V.B(!h178["rescued"].Truth)); }));
                                                        if (carriedHostage)
                                                        {
                                                            moveBotAlongPath(state, bot161, carriedHostage["x"], carriedHostage["y"], COMBAT_CONFIG["botCombatSpeed"], dt);
                                                            isMoving = V.B(true);
                                                        }
                                                        else
                                                        {
                                                            if ((bot161["patrol"] && V.B(bot161["patrol"]["length"] > V.N(0))))
                                                            {
                                                                V wp179 = bot161["patrol"][bot161["patrolIndex"]];
                                                                V reached180 = moveBotAlongPath(state, bot161, wp179["x"], wp179["y"], COMBAT_CONFIG["botPatrolSpeed"], dt);
                                                                isMoving = V.B(!reached180.Truth);
                                                                if (reached180)
                                                                {
                                                                    bot161["patrolIndex"] = ((bot161["patrolIndex"] + V.N(1)) % bot161["patrol"]["length"]);
                                                                }
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                        else
                                        {
                                            if (((V.B(state["phase"] == V.S("planted")) && V.B(bot161["team"] == V.S("CT"))) && V.B(bot161["id"] == assignedDefuserId)))
                                            {
                                                bot161["aiState"] = V.S("defuse");
                                                V c4Layer = (c4["layer"] || V.N(0));
                                                V dC4 = Calc.hypot((bot161["x"] - c4["x"]), (bot161["y"] - c4["y"]));
                                                if ((V.B((bot161["layer"] || V.N(0)) == c4Layer) && V.B(dC4 <= COMBAT_CONFIG["c4DefuseRadius"])))
                                                {
                                                    if ((V.B(!c4["defusingActorId"].Truth) || V.B(c4["defusingActorId"] == bot161["id"])))
                                                    {
                                                        if (V.B(c4["defusingActorId"] != bot161["id"]))
                                                        {
                                                            emitEvent(state, V.S("c4_defuse_start"), V.Obj().With("x", c4["x"]).With("y", c4["y"]));
                                                        }
                                                        c4["defusingActorId"] = bot161["id"];
                                                        c4["defuseProgress"] += dt;
                                                        bot161["angle"] = Calc.atan2((c4["y"] - bot161["y"]), (c4["x"] - bot161["x"]));
                                                        V need = (bot161["defuseKit"] ? TIMERS_CONFIG["defuseKitDuration"] : TIMERS_CONFIG["defuseDuration"]);
                                                        if (V.B(c4["defuseProgress"] >= need))
                                                        {
                                                            c4["defuseProgress"] = need;
                                                            emitEvent(state, V.S("c4_defuse_finish"), V.Obj().With("x", c4["x"]).With("y", c4["y"]));
                                                            finishRound(state, V.S("CT"), V.S("C4_DEFUSED"));
                                                            return V.U;
                                                        }
                                                    }
                                                }
                                                else
                                                {
                                                    moveBotAlongPath(state, bot161, c4["x"], c4["y"], COMBAT_CONFIG["botCombatSpeed"], dt, c4Layer);
                                                    isMoving = V.B(true);
                                                }
                                            }
                                            else
                                            {
                                                if ((((V.B(state["phase"] == V.S("live")) && V.B(bot161["team"] == V.S("T"))) && V.B(c4["carrierId"] == bot161["id"])) && bot161["targetSiteId"]))
                                                {
                                                    V site = (state["map"]["sites"].find(V.F(args181 => { V s = V.Arg(args181, 0); return V.B(s["id"] == bot161["targetSiteId"]); })) || state["map"]["sites"][V.N(0)]);
                                                    V sLayer = (site["layer"] || V.N(0));
                                                    V dSite = Calc.hypot((bot161["x"] - site["x"]), (bot161["y"] - site["y"]));
                                                    if ((V.B((bot161["layer"] || V.N(0)) == sLayer) && V.B(dSite <= (site["radius"] * V.N(0.65)))))
                                                    {
                                                        bot161["aiState"] = V.S("plant");
                                                        c4["plantingActorId"] = bot161["id"];
                                                        c4["siteId"] = site["id"];
                                                        c4["plantProgress"] += dt;
                                                        if (V.B(c4["plantProgress"] >= TIMERS_CONFIG["plantDuration"]))
                                                        {
                                                            plantC4At(state, bot161, site);
                                                        }
                                                    }
                                                    else
                                                    {
                                                        bot161["aiState"] = V.S("attack_site");
                                                        moveBotAlongPath(state, bot161, site["x"], site["y"], COMBAT_CONFIG["botCombatSpeed"], dt, sLayer);
                                                        isMoving = V.B(true);
                                                    }
                                                }
                                                else
                                                {
                                                    if ((V.B(bot161["aiState"] == V.S("flank")) && bot161["flankTarget"]))
                                                    {
                                                        bot161["flankTimer"] -= dt;
                                                        V reached182 = moveBotAlongPath(state, bot161, bot161["flankTarget"]["x"], bot161["flankTarget"]["y"], COMBAT_CONFIG["botFlankSpeed"], dt);
                                                        isMoving = V.B(!reached182.Truth);
                                                        if ((reached182 || V.B(bot161["flankTimer"] <= V.N(0))))
                                                        {
                                                            bot161["aiState"] = V.S("patrol");
                                                            bot161["flankTarget"] = V.Null;
                                                            bot161["path"] = V.Arr();
                                                        }
                                                    }
                                                    else
                                                    {
                                                        if ((V.B(bot161["aiState"] == V.S("investigate")) && bot161["investigateTarget"]))
                                                        {
                                                            bot161["investigateTimer"] -= dt;
                                                            V reached183 = moveBotAlongPath(state, bot161, bot161["investigateTarget"]["x"], bot161["investigateTarget"]["y"], (COMBAT_CONFIG["botCombatSpeed"] * V.N(0.9)), dt);
                                                            isMoving = V.B(!reached183.Truth);
                                                            if ((reached183 || V.B(bot161["investigateTimer"] <= V.N(0))))
                                                            {
                                                                bot161["aiState"] = V.S("patrol");
                                                                bot161["investigateTarget"] = V.Null;
                                                                bot161["path"] = V.Arr();
                                                            }
                                                        }
                                                        else
                                                        {
                                                            if (V.B(state["phase"] == V.S("planted")))
                                                            {
                                                                if (V.B(bot161["team"] == V.S("T")))
                                                                {
                                                                    if (c4["defusingActorId"])
                                                                    {
                                                                        V reached184 = moveBotAlongPath(state, bot161, c4["x"], c4["y"], COMBAT_CONFIG["botFlankSpeed"], dt);
                                                                        isMoving = V.B(!reached184.Truth);
                                                                    }
                                                                    else
                                                                    {
                                                                        if (V.B(!bot161["postPlantSpot"].Truth))
                                                                        {
                                                                            assignPostPlantDefenseSpots(state);
                                                                        }
                                                                        if (bot161["postPlantSpot"])
                                                                        {
                                                                            V dSpot = Calc.hypot((bot161["x"] - bot161["postPlantSpot"]["x"]), (bot161["y"] - bot161["postPlantSpot"]["y"]));
                                                                            if (V.B(dSpot > V.N(20)))
                                                                            {
                                                                                V reached185 = moveBotAlongPath(state, bot161, bot161["postPlantSpot"]["x"], bot161["postPlantSpot"]["y"], COMBAT_CONFIG["botCombatSpeed"], dt);
                                                                                isMoving = V.B(!reached185.Truth);
                                                                            }
                                                                            else
                                                                            {
                                                                                isMoving = V.B(false);
                                                                                bot161["angle"] = (bot161["postPlantAngle"] + (Calc.sin(((state["elapsedTime"] * V.N(1.4)) + bot161["id"]["length"])) * V.N(0.42)));
                                                                            }
                                                                        }
                                                                    }
                                                                }
                                                                else
                                                                {
                                                                    V dC4186 = Calc.hypot((bot161["x"] - c4["x"]), (bot161["y"] - c4["y"]));
                                                                    if (V.B(dC4186 > V.N(140)))
                                                                    {
                                                                        V reached187 = moveBotAlongPath(state, bot161, c4["x"], c4["y"], (COMBAT_CONFIG["botCombatSpeed"] * V.N(0.92)), dt);
                                                                        isMoving = V.B(!reached187.Truth);
                                                                    }
                                                                    else
                                                                    {
                                                                        bot161["angle"] = (Calc.atan2((c4["y"] - bot161["y"]), (c4["x"] - bot161["x"])) + (Calc.sin((state["elapsedTime"] * V.N(2))) * V.N(0.6)));
                                                                    }
                                                                }
                                                            }
                                                            else
                                                            {
                                                                if (((V.B(bot161["team"] == V.S("T")) && bot161["attackRoute"]) && V.B(bot161["attackRoute"]["length"] > V.N(0))))
                                                                {
                                                                    V wp188 = bot161["attackRoute"][bot161["attackWaypointIdx"]];
                                                                    V reached189 = moveBotAlongPath(state, bot161, wp188["x"], wp188["y"], COMBAT_CONFIG["botPatrolSpeed"], dt);
                                                                    isMoving = V.B(!reached189.Truth);
                                                                    if ((reached189 && V.B(bot161["attackWaypointIdx"] < (bot161["attackRoute"]["length"] - V.N(1)))))
                                                                    {
                                                                        bot161["attackWaypointIdx"] += V.N(1);
                                                                    }
                                                                }
                                                                else
                                                                {
                                                                    if ((bot161["patrol"] && V.B(bot161["patrol"]["length"] > V.N(0))))
                                                                    {
                                                                        V wp190 = bot161["patrol"][bot161["patrolIndex"]];
                                                                        V reached191 = moveBotAlongPath(state, bot161, wp190["x"], wp190["y"], COMBAT_CONFIG["botPatrolSpeed"], dt);
                                                                        isMoving = V.B(!reached191.Truth);
                                                                        if (reached191)
                                                                        {
                                                                            bot161["patrolIndex"] = ((bot161["patrolIndex"] + V.N(1)) % bot161["patrol"]["length"]);
                                                                        }
                                                                    }
                                                                }
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            if (V.B(!bot161["alive"].Truth))
            {
                bot161["animState"] = V.S("down");
            }
            else
            {
                if (V.B(bot161["fireAnimTimer"] > V.N(0)))
                {
                    bot161["animState"] = V.S("fire");
                }
                else
                {
                    if (activeInst["reloading"])
                    {
                        bot161["animState"] = V.S("reload");
                    }
                    else
                    {
                        if (isMoving)
                        {
                            bot161["animState"] = V.S("walk");
                        }
                        else
                        {
                            bot161["animState"] = V.S("idle");
                        }
                    }
                }
            }
            bot161["animTime"] += dt;
        }
        applyActorSeparation(state, dt);
        return V.U;
    }

    public static V updateBullets(V state = null, V dt = null)
    {
        state ??= V.U;
        dt ??= V.U;
        V remaining = V.Arr();
        V ts = state["map"]["tileSize"];
        for (V i = V.N(0); V.B(i < state["bullets"]["length"]); i += V.N(1))
        {
            V b = state["bullets"][i];
            V oldX = b["x"];
            V oldY = b["y"];
            V stepX = (b["vx"] * dt);
            V stepY = (b["vy"] * dt);
            V stepLen = Calc.hypot(stepX, stepY);
            V subStep = V.N(3);
            V steps = Calc.max(V.N(1), Calc.ceil((stepLen / subStep)));
            V ux = (V.B(stepLen > V.N(0.0001)) ? (stepX / stepLen) : Calc.cos(b["angle"]));
            V uy = (V.B(stepLen > V.N(0.0001)) ? (stepY / stepLen) : Calc.sin(b["angle"]));
            V stopped = V.B(false);
            V segEndX = (oldX + stepX);
            V segEndY = (oldY + stepY);
            V prevX = oldX;
            V prevY = oldY;
            V bLayer = (b["layer"] || V.N(0));
            for (V s = V.N(1); V.B(s <= steps); s += V.N(1))
            {
                V d = Calc.min(stepLen, (s * subStep));
                V px = (oldX + (ux * d));
                V py = (oldY + (uy * d));
                V tx = Calc.floor((px / ts));
                V ty = Calc.floor((py / ts));
                V kind = getTileKind(state["map"], tx, ty, bLayer, state["dynWorld"]);
                if (V.B(kind == V.N(1)))
                {
                    stopped = V.B(true);
                    segEndX = prevX;
                    segEndY = prevY;
                    emitEvent(state, V.S("bullet_wall"), V.Obj().With("x", prevX).With("y", prevY).With("layer", bLayer).With("material", V.S("stone")));
                    break;
                }
                else
                {
                    if (V.B(kind == V.N(4)))
                    {
                        breakDestructibleTile(state, tx, ty, bLayer, V.N(4), px, py);
                    }
                    else
                    {
                        if (V.B(kind == V.N(5)))
                        {
                            breakDestructibleTile(state, tx, ty, bLayer, V.N(5), px, py);
                            if (V.B(!b["wallbanged"].Truth))
                            {
                                b["wallbanged"] = V.B(true);
                                b["damage"] = Calc.max(V.N(1), Calc.round((b["damage"] * V.N(0.75))));
                            }
                        }
                        else
                        {
                            if (V.B(kind == V.N(3)))
                            {
                                V door = state["doors"].find(V.F(args192 => { V dr = V.Arg(args192, 0); return (((V.B(!dr["open"].Truth) && V.B((dr["layer"] || V.N(0)) == bLayer)) && V.B(dr["tx"] == tx)) && V.B(dr["ty"] == ty)); }));
                                V isMetal = (door && V.B(door["material"] == V.S("metal")));
                                V canPen = (isMetal ? b["canWallbangCrate"] : b["canPenetrateDoor"]);
                                if (V.B(!canPen.Truth))
                                {
                                    stopped = V.B(true);
                                    segEndX = prevX;
                                    segEndY = prevY;
                                    emitEvent(state, V.S("crate_hit"), V.Obj()
                                        .With("x", prevX)
                                        .With("y", prevY)
                                        .With("layer", bLayer)
                                        .With("angle", b["angle"])
                                        .With("penetrated", V.B(false))
                                        .With("exit", V.B(false)));
                                    break;
                                }
                                if (V.B(!b["wallbanged"].Truth))
                                {
                                    b["wallbanged"] = V.B(true);
                                    b["damage"] = Calc.max(V.N(1), Calc.round((b["damage"] * (isMetal ? V.N(0.45) : V.N(0.65)))));
                                    emitEvent(state, V.S("crate_hit"), V.Obj()
                                        .With("x", prevX)
                                        .With("y", prevY)
                                        .With("layer", bLayer)
                                        .With("angle", b["angle"])
                                        .With("penetrated", V.B(true))
                                        .With("exit", V.B(false)));
                                }
                            }
                            else
                            {
                                if (V.B(kind == V.N(2)))
                                {
                                    if (V.B(!b["canWallbangCrate"].Truth))
                                    {
                                        stopped = V.B(true);
                                        segEndX = prevX;
                                        segEndY = prevY;
                                        emitEvent(state, V.S("crate_hit"), V.Obj()
                                            .With("x", prevX)
                                            .With("y", prevY)
                                            .With("layer", bLayer)
                                            .With("angle", b["angle"])
                                            .With("penetrated", V.B(false))
                                            .With("exit", V.B(false)));
                                        break;
                                    }
                                    if (V.B(!b["inCrate"].Truth))
                                    {
                                        b["inCrate"] = V.B(true);
                                        if (V.B(!b["wallbanged"].Truth))
                                        {
                                            b["wallbanged"] = V.B(true);
                                            b["damage"] = Calc.max(V.N(1), Calc.round((b["damage"] * V.N(0.45))));
                                        }
                                        emitEvent(state, V.S("crate_hit"), V.Obj()
                                            .With("x", prevX)
                                            .With("y", prevY)
                                            .With("layer", bLayer)
                                            .With("angle", b["angle"])
                                            .With("penetrated", V.B(true))
                                            .With("exit", V.B(false)));
                                    }
                                    b["cratePenDist"] += subStep;
                                    if (V.B(b["cratePenDist"] > (b["maxCrateDepth"] || V.N(42))))
                                    {
                                        stopped = V.B(true);
                                        segEndX = prevX;
                                        segEndY = prevY;
                                        emitEvent(state, V.S("crate_hit"), V.Obj()
                                            .With("x", prevX)
                                            .With("y", prevY)
                                            .With("layer", bLayer)
                                            .With("angle", b["angle"])
                                            .With("penetrated", V.B(false))
                                            .With("exit", V.B(false)));
                                        break;
                                    }
                                }
                                else
                                {
                                    if (b["inCrate"])
                                    {
                                        b["inCrate"] = V.B(false);
                                        emitEvent(state, V.S("crate_hit"), V.Obj()
                                            .With("x", px)
                                            .With("y", py)
                                            .With("layer", bLayer)
                                            .With("angle", b["angle"])
                                            .With("penetrated", V.B(true))
                                            .With("exit", V.B(true)));
                                    }
                                }
                            }
                        }
                    }
                }
                prevX = px;
                prevY = py;
            }
            foreach (V sm in state["smokes"])
            {
                if (((V.B((sm["layer"] || V.N(0)) != bLayer) || V.B(sm["ttl"] <= V.N(0))) || V.B((sm["clearTimer"] || V.N(0)) > V.N(0))))
                {
                    continue;
                }
                if (segmentIntersectsCircle(oldX, oldY, segEndX, segEndY, sm["x"], sm["y"], sm["radius"]))
                {
                    b["passedSmoke"] = V.B(true);
                    if (b["canWallbangCrate"])
                    {
                        if (V.B(!sm["bulletHoles"].Truth))
                        {
                            sm["bulletHoles"] = V.Arr();
                        }
                        if (V.B(sm["bulletHoles"]["length"] < V.N(14)))
                        {
                            sm["bulletHoles"].push(V.Obj().With("x", ((oldX + segEndX) * V.N(0.5))).With("y", ((oldY + segEndY) * V.N(0.5))).With("r", V.N(17)).With("ttl", V.N(0.95)));
                        }
                    }
                }
            }
            V hitSomething = V.B(false);
            foreach (V actor in state["actors"])
            {
                if ((V.B(!actor["alive"].Truth) || V.B(actor["team"] == b["ownerTeam"])))
                {
                    continue;
                }
                if (V.B((actor["layer"] || V.N(0)) != bLayer))
                {
                    continue;
                }
                if (segmentIntersectsCircle(oldX, oldY, segEndX, segEndY, actor["x"], actor["y"], (actor["radius"] + V.N(2.5))))
                {
                    V isHeadshot = (V.B(b["headshotMult"] > V.N(1.0)) && segmentIntersectsCircle(oldX, oldY, segEndX, segEndY, actor["x"], actor["y"], (actor["radius"] * V.N(0.42))));
                    applyDamage(state, actor, b["damage"], V.Obj()
                        .With("attackerId", b["ownerId"])
                        .With("attackerTeam", b["ownerTeam"])
                        .With("weaponId", b["weaponId"])
                        .With("armorPen", b["armorPen"])
                        .With("headshot", isHeadshot)
                        .With("headshotMult", b["headshotMult"])
                        .With("wallbang", V.AsBool(b["wallbanged"]))
                        .With("throughSmoke", V.AsBool(b["passedSmoke"]))
                        .With("noscope", V.AsBool(b["noscope"]))
                        .With("hitAngle", V.Coalesce(b["angle"], () => Calc.atan2(b["vy"], b["vx"]))));
                    hitSomething = V.B(true);
                    break;
                }
            }
            if ((hitSomething || stopped))
            {
                continue;
            }
            b["x"] = segEndX;
            b["y"] = segEndY;
            b["distTraveled"] += stepLen;
            if (V.B(b["distTraveled"] < b["maxRange"]))
            {
                remaining.push(b);
            }
        }
        state["bullets"] = remaining;
        return V.U;
    }

    public static V evaluateRoundEnd(V state = null)
    {
        state ??= V.U;
        V aliveT = state["actors"].filter(V.F(args193 => { V a = V.Arg(args193, 0); return (V.B(a["team"] == V.S("T")) && a["alive"]); }))["length"];
        V aliveCT = state["actors"].filter(V.F(args194 => { V a195 = V.Arg(args194, 0); return (V.B(a195["team"] == V.S("CT")) && a195["alive"]); }))["length"];
        if ((V.B(state["phase"] == V.S("planted")) && V.B(state["c4"]["timer"] <= V.N(0))))
        {
            emitEvent(state, V.S("c4_explode"), V.Obj().With("x", state["c4"]["x"]).With("y", state["c4"]["y"]));
            finishRound(state, V.S("T"), V.S("C4_EXPLODED"));
            return V.U;
        }
        if (V.B(aliveCT == V.N(0)))
        {
            finishRound(state, V.S("T"), V.S("CT_ELIMINATED"));
            return V.U;
        }
        if ((V.B(aliveT == V.N(0)) && V.B(state["phase"] != V.S("planted"))))
        {
            finishRound(state, V.S("CT"), V.S("T_ELIMINATED"));
            return V.U;
        }
        if ((V.B(state["phase"] == V.S("live")) && V.B(state["roundTimer"] <= V.N(0))))
        {
            finishRound(state, (V.B(state["map"]["modeType"] == V.S("hostage")) ? V.S("T") : V.S("CT")), V.S("TIMEOUT"));
        }
        return V.U;
    }

    public static V stepSimulation(V state = null, V dt = null)
    {
        state ??= V.U;
        dt ??= V.U;
        if ((state["paused"] || V.B(dt <= V.N(0))))
        {
            return state;
        }
        state["elapsedTime"] += dt;
        if (V.B(state["phase"] == V.S("buy")))
        {
            updateDroppedItems(state, dt);
            state["buyTimer"] = Calc.max(V.N(0), (state["buyTimer"] - dt));
            if (V.B(state["buyTimer"] <= V.N(0)))
            {
                beginLivePhase(state);
            }
            return state;
        }
        if ((V.B(state["phase"] != V.S("live")) && V.B(state["phase"] != V.S("planted"))))
        {
            return state;
        }
        if (V.B(state["phase"] == V.S("live")))
        {
            state["roundTimer"] = Calc.max(V.N(0), (state["roundTimer"] - dt));
        }
        if ((state["playerMultiKill"] && V.B(state["playerMultiKill"]["timer"] > V.N(0))))
        {
            state["playerMultiKill"]["timer"] = Calc.max(V.N(0), (state["playerMultiKill"]["timer"] - dt));
            if (V.B(state["playerMultiKill"]["timer"] <= V.N(0)))
            {
                state["playerMultiKill"]["count"] = V.N(0);
            }
        }
        if (state["teamPing"])
        {
            state["teamPing"]["ttl"] -= dt;
            if (V.B(state["teamPing"]["ttl"] <= V.N(0)))
            {
                state["teamPing"] = V.Null;
            }
        }
        foreach (V d in (state["doors"] || V.Arr()))
        {
            if (V.B(d["kickCooldown"] > V.N(0)))
            {
                d["kickCooldown"] = Calc.max(V.N(0), (d["kickCooldown"] - dt));
            }
        }
        if ((state["soundRipples"] && V.B(state["soundRipples"]["length"] > V.N(0))))
        {
            state["soundRipples"] = state["soundRipples"].filter(V.F(args196 =>
            {
                V r = V.Arg(args196, 0); r["age"] += dt;
                return V.B(r["age"] < r["maxAge"]);
            }));
        }
        foreach (V a in state["actors"])
        {
            if (V.B(a["downedTimer"] > V.N(0)))
            {
                a["downedTimer"] = Calc.max(V.N(0), (a["downedTimer"] - dt));
            }
            if ((V.B(!a["alive"].Truth) && (V.B(Calc.abs((a["corpseVx"] || V.N(0))) > V.N(4)) || V.B(Calc.abs((a["corpseVy"] || V.N(0))) > V.N(4)))))
            {
                V aLayer = (a["layer"] || V.N(0));
                V moved = moveCircleWithCollisions(state["map"], a["x"], a["y"], (a["corpseVx"] * dt), (a["corpseVy"] * dt), a["radius"], aLayer, state["dynWorld"]);
                if (V.B(Calc.hypot((moved["x"] - a["x"]), (moved["y"] - a["y"])) > V.N(1.5)))
                {
                    emitEvent(state, V.S("corpse_smear"), V.Obj().With("x", moved["x"]).With("y", moved["y"]).With("layer", aLayer).With("angle", Calc.atan2(a["corpseVy"], a["corpseVx"])));
                }
                a["x"] = moved["x"];
                a["y"] = moved["y"];
                V drag = Calc.exp(((-dt) * V.N(8.2)));
                a["corpseVx"] *= drag;
                a["corpseVy"] *= drag;
            }
        }
        updateGrenadesAndHazards(state, dt);
        updateDroppedItems(state, dt);
        updateHumanActors(state, dt);
        updateC4Objective(state, dt);
        updateHostageObjective(state, dt);
        updateBots(state, dt);
        updateBullets(state, dt);
        evaluateRoundEnd(state);
        return state;
    }

    public static V createCompactNetSnapshot(V state = null)
    {
        state ??= V.U;
        return V.Obj()
            .With("t", Calc.round((state["elapsedTime"] * V.N(1000))))
            .With("mapId", state["mapId"])
            .With("mode", state["mode"])
            .With("difficulty", state["difficulty"])
            .With("hotlineMask", state["hotlineMask"])
            .With("hotlineScore", (state["hotlineScore"] || V.N(0)))
            .With("hotlineRank", (state["hotlineRank"] || V.Null))
            .With("activeWingmanSiteId", (state["activeWingmanSiteId"] || V.Null))
            .With("halftimeDone", V.AsBool(state["halftimeDone"]))
            .With("overtime", V.AsBool(state["overtime"]))
            .With("phase", state["phase"])
            .With("roundNumber", state["roundNumber"])
            .With("buyTimer", V.AsNumber(state["buyTimer"].toFixed(V.N(2))))
            .With("roundTimer", V.AsNumber(state["roundTimer"].toFixed(V.N(2))))
            .With("score", V.Obj().Merge(state["score"]))
            .With("lastRoundOutcome", state["lastRoundOutcome"])
            .With("c4", V.Obj().Merge(state["c4"]))
            .With("hostages", state["hostages"].map(V.F(args197 => { V h = V.Arg(args197, 0); return V.Obj().Merge(h); })))
            .With("doors", (state["doors"] || V.Arr()).map(V.F(args198 =>
            {
                V d = V.Arg(args198, 0); return V.Obj()
            .With("id", d["id"])
            .With("tx", d["tx"])
            .With("ty", d["ty"])
            .With("x", d["x"])
            .With("y", d["y"])
            .With("layer", (d["layer"] || V.N(0)))
            .With("orientation", d["orientation"])
            .With("material", d["material"])
            .With("open", d["open"]);
            })))
            .With("brokenTiles", (state["dynWorld"] ? V.from(state["dynWorld"]["brokenTiles"]) : V.Arr()))
            .With("soundRipples", (state["soundRipples"] || V.Arr()).map(V.F(args199 =>
            {
                V r = V.Arg(args199, 0); return V.Obj()
            .With("id", r["id"])
            .With("x", Calc.round(r["x"]))
            .With("y", Calc.round(r["y"]))
            .With("layer", (r["layer"] || V.N(0)))
            .With("age", V.AsNumber(r["age"].toFixed(V.N(2))))
            .With("maxAge", r["maxAge"])
            .With("maxRadius", r["maxRadius"])
            .With("kind", r["kind"]);
            })))
            .With("droppedItems", state["droppedItems"].map(V.F(args200 =>
            {
                V it = V.Arg(args200, 0); return V.Obj()
            .With("id", it["id"])
            .With("kind", it["kind"])
            .With("weaponId", it["weaponId"])
            .With("slot", it["slot"])
            .With("ammo", it["ammo"])
            .With("reserve", it["reserve"])
            .With("layer", (it["layer"] || V.N(0)))
            .With("x", (Calc.round((it["x"] * V.N(10))) / V.N(10)))
            .With("y", (Calc.round((it["y"] * V.N(10))) / V.N(10)));
            })))
            .With("actors", state["actors"].map(V.F(args201 =>
            {
                V a = V.Arg(args201, 0); V w = getActorWeaponInstance(a);
                return V.Obj()
                    .With("id", a["id"])
                    .With("name", a["name"])
                    .With("team", a["team"])
                    .With("variant", a["variant"])
                    .With("maskId", (a["maskId"] || V.Null))
                    .With("isHumanControlled", a["isHumanControlled"])
                    .With("layer", (a["layer"] || V.N(0)))
                    .With("scoped", V.AsBool(a["scoped"]))
                    .With("stunTimer", V.AsNumber((a["stunTimer"] || V.N(0)).toFixed(V.N(2))))
                    .With("x", (Calc.round((a["x"] * V.N(10))) / V.N(10)))
                    .With("y", (Calc.round((a["y"] * V.N(10))) / V.N(10)))
                    .With("vx", Calc.round(a["vx"]))
                    .With("vy", Calc.round(a["vy"]))
                    .With("angle", (Calc.round((a["angle"] * V.N(1000))) / V.N(1000)))
                    .With("hp", a["hp"])
                    .With("armor", a["armor"])
                    .With("helmet", a["helmet"])
                    .With("defuseKit", a["defuseKit"])
                    .With("alive", a["alive"])
                    .With("activeSlot", a["activeSlot"])
                    .With("activeGrenadeType", (a["activeGrenadeType"] || V.Null))
                    .With("primaryId", (a["weapons"]["primary"] ? a["weapons"]["primary"]["id"] : V.Null))
                    .With("secondaryId", (a["weapons"]["secondary"] ? a["weapons"]["secondary"]["id"] : V.Null))
                    .With("weaponId", (w ? w["id"] : V.S("knife")))
                    .With("ammo", (w ? w["ammo"] : V.N(0)))
                    .With("reserve", (w ? w["reserve"] : V.N(0)))
                    .With("reloading", (w ? w["reloading"] : V.B(false)))
                    .With("reloadTimer", (w ? V.AsNumber(w["reloadTimer"].toFixed(V.N(2))) : V.N(0)))
                    .With("silenced", (w ? V.AsBool(w["silenced"]) : V.B(false)))
                    .With("burstMode", (w ? V.AsBool(w["burstMode"]) : V.B(false)))
                    .With("downedTimer", V.AsNumber((a["downedTimer"] || V.N(0)).toFixed(V.N(2))))
                    .With("grenades", V.Obj().Merge(a["grenades"]))
                    .With("gaitPhase", V.AsNumber(a["gaitPhase"].toFixed(V.N(2))))
                    .With("gaitSpeed", V.AsNumber(a["gaitSpeed"].toFixed(V.N(2))))
                    .With("moveHeading", V.AsNumber(a["moveHeading"].toFixed(V.N(2))))
                    .With("animState", a["animState"])
                    .With("animTime", V.AsNumber(a["animTime"].toFixed(V.N(2))))
                    .With("recoilKick", V.AsNumber(a["recoilKick"].toFixed(V.N(2))))
                    .With("spreadBloom", V.AsNumber(a["spreadBloom"].toFixed(V.N(2))))
                    .With("hitFlashTimer", V.AsNumber(a["hitFlashTimer"].toFixed(V.N(2))))
                    .With("blindTimer", V.AsNumber((a["blindTimer"] || V.N(0)).toFixed(V.N(2))))
                    .With("aiState", a["aiState"])
                    .With("radarRevealTimer", V.AsNumber((a["radarRevealTimer"] || V.N(0)).toFixed(V.N(2))))
                    .With("credits", getActorCredits(state, a));
            })))
     .With("bullets", state["bullets"].map(V.F(args202 =>
     {
         V b = V.Arg(args202, 0); return V.Obj()
     .With("id", b["id"])
     .With("ownerTeam", b["ownerTeam"])
     .With("layer", (b["layer"] || V.N(0)))
     .With("x", Calc.round(b["x"]))
     .With("y", Calc.round(b["y"]))
     .With("vx", Calc.round(b["vx"]))
     .With("vy", Calc.round(b["vy"]));
     })))
     .With("smokes", state["smokes"].map(V.F(args203 =>
     {
         V s = V.Arg(args203, 0); return V.Obj()
     .With("id", s["id"])
     .With("x", Calc.round(s["x"]))
     .With("y", Calc.round(s["y"]))
     .With("layer", (s["layer"] || V.N(0)))
     .With("radius", s["radius"])
     .With("ttl", V.AsNumber(s["ttl"].toFixed(V.N(2))))
     .With("clearTimer", V.AsNumber((s["clearTimer"] || V.N(0)).toFixed(V.N(2))))
     .With("bulletHoles", (s["bulletHoles"] || V.Arr()).map(V.F(args204 =>
     {
         V h205 = V.Arg(args204, 0); return V.Obj()
     .With("x", Calc.round(h205["x"]))
     .With("y", Calc.round(h205["y"]))
     .With("r", h205["r"])
     .With("ttl", V.AsNumber(h205["ttl"].toFixed(V.N(2))));
     })));
     })))
     .With("fires", state["fires"].map(V.F(args206 =>
     {
         V f = V.Arg(args206, 0); return V.Obj()
     .With("id", f["id"])
     .With("x", Calc.round(f["x"]))
     .With("y", Calc.round(f["y"]))
     .With("layer", (f["layer"] || V.N(0)))
     .With("radius", f["radius"])
     .With("ttl", V.AsNumber(f["ttl"].toFixed(V.N(2))));
     })))
     .With("thrownGrenades", state["thrownGrenades"].map(V.F(args207 =>
     {
         V g = V.Arg(args207, 0); return V.Obj()
     .With("id", g["id"])
     .With("type", g["type"])
     .With("layer", (g["layer"] || V.N(0)))
     .With("x", Calc.round(g["x"]))
     .With("y", Calc.round(g["y"]))
     .With("z", Calc.round((g["z"] || V.N(0))));
     })))
     .With("killFeed", state["killFeed"].slice(V.N(0), V.N(5)))
     .With("scoreboardStats", state["scoreboardStats"]);
    }
}
