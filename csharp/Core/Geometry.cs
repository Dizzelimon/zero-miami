namespace ZeroMiami;

public static partial class Rules
{

    public static V tileKey(V layer = null, V tx = null, V ty = null)
    {
        layer ??= V.U;
        tx ??= V.U;
        ty ??= V.U;
        return V.S("" + layer.Text + ":" + tx.Text + "," + ty.Text + "");
    }

    public static V getLayerTiles(V map = null, V layer = null)
    {
        map ??= V.U;
        layer ??= V.N(0);
        if ((V.B(layer == V.N(1)) && map["lowerTiles"]))
        {
            return map["lowerTiles"];
        }
        return (map["tiles"] || map["solid"]);
    }

    public static V getTileKind(V map = null, V tx = null, V ty = null, V layer = null, V dynWorld = null)
    {
        map ??= V.U;
        tx ??= V.U;
        ty ??= V.U;
        layer ??= V.N(0);
        dynWorld ??= V.Null;
        if ((((V.B(tx < V.N(0)) || V.B(ty < V.N(0))) || V.B(tx >= map["cols"])) || V.B(ty >= map["rows"])))
        {
            return V.N(1);
        }
        V grid = getLayerTiles(map, layer);
        V raw = ((grid && grid[ty]) ? grid[ty][tx] : V.N(1));
        if (dynWorld)
        {
            if (((V.B(raw == V.N(3)) && dynWorld["openDoors"]) && dynWorld["openDoors"].has(tileKey(layer, tx, ty))))
            {
                return V.N(0);
            }
            if ((((V.B(raw == V.N(4)) || V.B(raw == V.N(5))) && dynWorld["brokenTiles"]) && dynWorld["brokenTiles"].has(tileKey(layer, tx, ty))))
            {
                return V.N(0);
            }
        }
        return raw;
    }

    public static V isSolidTile(V map = null, V tx = null, V ty = null, V layer = null, V dynWorld = null)
    {
        map ??= V.U;
        tx ??= V.U;
        ty ??= V.U;
        layer ??= V.N(0);
        dynWorld ??= V.Null;
        V k = getTileKind(map, tx, ty, layer, dynWorld);
        return (((((V.B(k == V.N(1)) || V.B(k == V.N(2))) || V.B(k == V.N(3))) || V.B(k == V.N(4))) || V.B(k == V.N(5))) || V.B(k == V.N(7)));
    }

    public static V isOpaqueTile(V map = null, V tx = null, V ty = null, V layer = null, V dynWorld = null)
    {
        map ??= V.U;
        tx ??= V.U;
        ty ??= V.U;
        layer ??= V.N(0);
        dynWorld ??= V.Null;
        V k = getTileKind(map, tx, ty, layer, dynWorld);
        return (((V.B(k == V.N(1)) || V.B(k == V.N(2))) || V.B(k == V.N(3))) || V.B(k == V.N(5)));
    }

    public static V isNavBlockedTile(V map = null, V tx = null, V ty = null, V layer = null)
    {
        map ??= V.U;
        tx ??= V.U;
        ty ??= V.U;
        layer ??= V.N(0);
        V k = getTileKind(map, tx, ty, layer, V.Null);
        return ((V.B(k == V.N(1)) || V.B(k == V.N(2))) || V.B(k == V.N(7)));
    }

    public static V getMapClearanceGrid(V map = null, V layer = null)
    {
        map ??= V.U;
        layer ??= V.N(0);
        V editVer = (map["editVersion"] || V.N(0));
        if ((V.B(!map["_clearanceByLayer"].Truth) || V.B(map["_clearanceEditVer"] != editVer)))
        {
            map["_clearanceByLayer"] = V.Arr(V.Null, V.Null);
            map["_clearanceEditVer"] = editVer;
        }
        V idx = ((V.B(layer == V.N(1)) && map["lowerTiles"]) ? V.N(1) : V.N(0));
        V cached = map["_clearanceByLayer"][idx];
        if ((cached && V.B(cached["length"] == (map["cols"] * map["rows"]))))
        {
            return cached;
        }
        V cols = map["cols"];
        V rows = map["rows"];
        V grid = V.Buffer((cols * rows));
        for (V y = V.N(0); V.B(y < rows); y += V.N(1))
        {
            for (V x = V.N(0); V.B(x < cols); x += V.N(1))
            {
                if (isNavBlockedTile(map, x, y, idx))
                {
                    grid[((y * cols) + x)] = V.N(0);
                    continue;
                }
                V touchesSolid = V.B(false);
                for (V dy = (-V.N(1)); (V.B(dy <= V.N(1)) && V.B(!touchesSolid.Truth)); dy += V.N(1))
                {
                    for (V dx = (-V.N(1)); V.B(dx <= V.N(1)); dx += V.N(1))
                    {
                        if ((V.B(dx == V.N(0)) && V.B(dy == V.N(0))))
                        {
                            continue;
                        }
                        if (isNavBlockedTile(map, (x + dx), (y + dy), idx))
                        {
                            touchesSolid = V.B(true);
                            break;
                        }
                    }
                }
                grid[((y * cols) + x)] = (touchesSolid ? V.N(1) : V.N(2));
            }
        }
        map["_clearanceByLayer"][idx] = grid;
        return grid;
    }

    public static V circleHitsSolid(V map = null, V cx = null, V cy = null, V radius = null, V layer = null, V dynWorld = null, V options6 = null)
    {
        map ??= V.U;
        cx ??= V.U;
        cy ??= V.U;
        radius ??= V.U;
        layer ??= V.N(0);
        dynWorld ??= V.Null;
        options6 ??= V.Obj();
        V ignoreDynamicInteractables = V.Default(options6["ignoreDynamicInteractables"], () => V.B(false));
        V ts = map["tileSize"];
        V minTx = Calc.floor(((cx - radius) / ts));
        V maxTx = Calc.floor(((cx + radius) / ts));
        V minTy = Calc.floor(((cy - radius) / ts));
        V maxTy = Calc.floor(((cy + radius) / ts));
        for (V ty = minTy; V.B(ty <= maxTy); ty += V.N(1))
        {
            for (V tx = minTx; V.B(tx <= maxTx); tx += V.N(1))
            {
                V blocked = (ignoreDynamicInteractables ? isNavBlockedTile(map, tx, ty, layer) : isSolidTile(map, tx, ty, layer, dynWorld));
                if (V.B(!blocked.Truth))
                {
                    continue;
                }
                V rx = (tx * ts);
                V ry = (ty * ts);
                V nearestX = Calc.max(rx, Calc.min(cx, (rx + ts)));
                V nearestY = Calc.max(ry, Calc.min(cy, (ry + ts)));
                V dx = (cx - nearestX);
                V dy = (cy - nearestY);
                if (V.B(((dx * dx) + (dy * dy)) < (radius * radius)))
                {
                    return V.B(true);
                }
            }
        }
        return V.B(false);
    }

    public static V findNearestWalkablePoint(V map = null, V x = null, V y = null, V radius = null, V options4 = null)
    {
        map ??= V.U;
        x ??= V.U;
        y ??= V.U;
        radius ??= V.N(7.5);
        options4 ??= V.Obj();
        V preferOpen = V.Default(options4["preferOpen"], () => V.B(false));
        V layer = V.Default(options4["layer"], () => V.N(0));
        V dynWorld = V.Default(options4["dynWorld"], () => V.Null);
        V ts = map["tileSize"];
        V cx = Calc.max(V.N(0), Calc.min((map["cols"] - V.N(1)), Calc.floor((x / ts))));
        V cy = Calc.max(V.N(0), Calc.min((map["rows"] - V.N(1)), Calc.floor((y / ts))));
        if (V.B(!circleHitsSolid(map, x, y, radius, layer, dynWorld).Truth))
        {
            V clear = getMapClearanceGrid(map, layer);
            if ((V.B(!preferOpen.Truth) || V.B(clear[((cy * map["cols"]) + cx)] >= V.N(2))))
            {
                return V.Obj().With("x", x).With("y", y).With("tx", cx).With("ty", cy);
            }
        }
        V clear1 = getMapClearanceGrid(map, layer);
        V fallback = V.Null;
        V fallbackDistSq = V.N(double.PositiveInfinity);
        for (V rad = V.N(0); V.B(rad <= V.N(18)); rad += V.N(1))
        {
            V bestOpen = V.Null;
            V bestOpenDistSq = V.N(double.PositiveInfinity);
            for (V dy = (-rad); V.B(dy <= rad); dy += V.N(1))
            {
                for (V dx = (-rad); V.B(dx <= rad); dx += V.N(1))
                {
                    if (((V.B(rad > V.N(0)) && V.B(Calc.abs(dx) != rad)) && V.B(Calc.abs(dy) != rad)))
                    {
                        continue;
                    }
                    V tx = (cx + dx);
                    V ty = (cy + dy);
                    if ((((V.B(tx < V.N(1)) || V.B(ty < V.N(1))) || V.B(tx >= (map["cols"] - V.N(1)))) || V.B(ty >= (map["rows"] - V.N(1)))))
                    {
                        continue;
                    }
                    V cVal = clear1[((ty * map["cols"]) + tx)];
                    if (V.B(cVal == V.N(0)))
                    {
                        continue;
                    }
                    V wx = ((tx + V.N(0.5)) * ts);
                    V wy = ((ty + V.N(0.5)) * ts);
                    if (circleHitsSolid(map, wx, wy, radius, layer, dynWorld))
                    {
                        continue;
                    }
                    V dSq = (((wx - x) * (wx - x)) + ((wy - y) * (wy - y)));
                    if ((V.B(cVal >= V.N(2)) && V.B(dSq < bestOpenDistSq)))
                    {
                        bestOpenDistSq = dSq;
                        bestOpen = V.Obj().With("x", wx).With("y", wy).With("tx", tx).With("ty", ty);
                    }
                    if (V.B(dSq < fallbackDistSq))
                    {
                        fallbackDistSq = dSq;
                        fallback = V.Obj().With("x", wx).With("y", wy).With("tx", tx).With("ty", ty);
                    }
                }
            }
            if (bestOpen)
            {
                return bestOpen;
            }
            if ((V.B(!preferOpen.Truth) && fallback))
            {
                return fallback;
            }
        }
        return fallback;
    }

    public static V hasAdjacentCover(V map = null, V tx = null, V ty = null, V layer = null)
    {
        map ??= V.U;
        tx ??= V.U;
        ty ??= V.U;
        layer ??= V.N(0);
        V reach = (V.B(map["tileSize"] <= V.N(20)) ? V.N(2) : V.N(1));
        V found = V.N(0);
        for (V dy = (-reach); V.B(dy <= reach); dy += V.N(1))
        {
            for (V dx = (-reach); V.B(dx <= reach); dx += V.N(1))
            {
                if ((V.B(dx == V.N(0)) && V.B(dy == V.N(0))))
                {
                    continue;
                }
                if (V.B((Calc.abs(dx) + Calc.abs(dy)) > (reach + V.N(1))))
                {
                    continue;
                }
                V k = getTileKind(map, (tx + dx), (ty + dy), layer);
                if (V.B(k == V.N(2)))
                {
                    return V.N(2);
                }
                if (V.B(k == V.N(1)))
                {
                    found = V.N(1);
                }
            }
        }
        return found;
    }

    public static V findNearbyCoverPoint(V map = null, V smokes = null, V fromX = null, V fromY = null, V threatX = null, V threatY = null, V options6 = null)
    {
        map ??= V.U;
        smokes ??= V.U;
        fromX ??= V.U;
        fromY ??= V.U;
        threatX ??= V.U;
        threatY ??= V.U;
        options6 ??= V.Obj();
        V minDist = V.Default(options6["minDist"], () => V.N(36));
        V maxDist = V.Default(options6["maxDist"], () => V.N(240));
        V radius = V.Default(options6["radius"], () => V.N(7.5));
        V layer = V.Default(options6["layer"], () => V.N(0));
        V dynWorld = V.Default(options6["dynWorld"], () => V.Null);
        V ts = map["tileSize"];
        V cx = Calc.floor((fromX / ts));
        V cy = Calc.floor((fromY / ts));
        V maxRad = Calc.ceil((maxDist / ts));
        V best = V.Null;
        V bestScore = V.N(double.PositiveInfinity);
        for (V dy = (-maxRad); V.B(dy <= maxRad); dy += V.N(2))
        {
            for (V dx = (-maxRad); V.B(dx <= maxRad); dx += V.N(2))
            {
                V tx = (cx + dx);
                V ty = (cy + dy);
                if ((((V.B(tx < V.N(1)) || V.B(ty < V.N(1))) || V.B(tx >= (map["cols"] - V.N(1)))) || V.B(ty >= (map["rows"] - V.N(1)))))
                {
                    continue;
                }
                if (isSolidTile(map, tx, ty, layer, dynWorld))
                {
                    continue;
                }
                V coverKind = hasAdjacentCover(map, tx, ty, layer);
                if (V.B(!coverKind.Truth))
                {
                    continue;
                }
                V wx = ((tx + V.N(0.5)) * ts);
                V wy = ((ty + V.N(0.5)) * ts);
                V dSelf = Calc.hypot((wx - fromX), (wy - fromY));
                if ((V.B(dSelf < minDist) || V.B(dSelf > maxDist)))
                {
                    continue;
                }
                if (circleHitsSolid(map, wx, wy, radius, layer, dynWorld))
                {
                    continue;
                }
                if (hasLineOfSight(map, smokes, wx, wy, threatX, threatY, layer, dynWorld))
                {
                    continue;
                }
                V score = (dSelf - (V.B(coverKind == V.N(2)) ? V.N(32) : V.N(0)));
                if (V.B(score < bestScore))
                {
                    bestScore = score;
                    best = V.Obj().With("x", wx).With("y", wy).With("coverKind", coverKind);
                }
            }
        }
        return best;
    }

    public static V moveCircleWithCollisions(V map = null, V x = null, V y = null, V dx = null, V dy = null, V radius = null, V layer = null, V dynWorld = null)
    {
        map ??= V.U;
        x ??= V.U;
        y ??= V.U;
        dx ??= V.U;
        dy ??= V.U;
        radius ??= V.U;
        layer ??= V.N(0);
        dynWorld ??= V.Null;
        V nx = x;
        V ny = y;
        if (circleHitsSolid(map, nx, ny, radius, layer, dynWorld))
        {
            V safe = findNearestWalkablePoint(map, nx, ny, radius, V.Obj().With("layer", layer).With("dynWorld", dynWorld));
            if (safe)
            {
                V pull = V.N(0.38);
                nx += ((safe["x"] - nx) * pull);
                ny += ((safe["y"] - ny) * pull);
                if ((V.B(!circleHitsSolid(map, safe["x"], safe["y"], radius, layer, dynWorld).Truth) && circleHitsSolid(map, nx, ny, radius, layer, dynWorld)))
                {
                    nx = safe["x"];
                    ny = safe["y"];
                }
            }
        }
        V blockedX = V.B(false);
        V blockedY = V.B(false);
        if (V.B(dx != V.N(0)))
        {
            V candX = (nx + dx);
            if (V.B(!circleHitsSolid(map, candX, ny, radius, layer, dynWorld).Truth))
            {
                nx = candX;
            }
            else
            {
                blockedX = V.B(true);
                V lo = V.N(0);
                V hi = V.N(1);
                for (V i = V.N(0); V.B(i < V.N(6)); i += V.N(1))
                {
                    V mid = ((lo + hi) * V.N(0.5));
                    if (V.B(!circleHitsSolid(map, (nx + (dx * mid)), ny, radius, layer, dynWorld).Truth))
                    {
                        lo = mid;
                    }
                    else
                    {
                        hi = mid;
                    }
                }
                nx += (dx * lo);
            }
        }
        if (V.B(dy != V.N(0)))
        {
            V candY = (ny + dy);
            if (V.B(!circleHitsSolid(map, nx, candY, radius, layer, dynWorld).Truth))
            {
                ny = candY;
            }
            else
            {
                blockedY = V.B(true);
                V lo2 = V.N(0);
                V hi3 = V.N(1);
                for (V i4 = V.N(0); V.B(i4 < V.N(6)); i4 += V.N(1))
                {
                    V mid5 = ((lo2 + hi3) * V.N(0.5));
                    if (V.B(!circleHitsSolid(map, nx, (ny + (dy * mid5)), radius, layer, dynWorld).Truth))
                    {
                        lo2 = mid5;
                    }
                    else
                    {
                        hi3 = mid5;
                    }
                }
                ny += (dy * lo2);
            }
        }
        V stepMag = Calc.hypot(dx, dy);
        if (((blockedX && V.B(Calc.abs(dy) < V.N(0.05))) && V.B(stepMag > V.N(0.01))))
        {
            V probeX = (nx + (Calc.sign(dx) * Calc.max(V.N(1.5), Calc.abs(dx))));
            V nudge = Calc.min((Calc.abs(dx) * V.N(0.9)), V.N(3.0));
            V upClear = (V.B(!circleHitsSolid(map, probeX, (ny - V.N(5.5)), radius, layer, dynWorld).Truth) && V.B(!circleHitsSolid(map, nx, (ny - nudge), radius, layer, dynWorld).Truth));
            V downClear = (V.B(!circleHitsSolid(map, probeX, (ny + V.N(5.5)), radius, layer, dynWorld).Truth) && V.B(!circleHitsSolid(map, nx, (ny + nudge), radius, layer, dynWorld).Truth));
            if ((upClear && V.B(!downClear.Truth)))
            {
                ny -= nudge;
            }
            else
            {
                if ((downClear && V.B(!upClear.Truth)))
                {
                    ny += nudge;
                }
            }
        }
        else
        {
            if (((blockedY && V.B(Calc.abs(dx) < V.N(0.05))) && V.B(stepMag > V.N(0.01))))
            {
                V probeY = (ny + (Calc.sign(dy) * Calc.max(V.N(1.5), Calc.abs(dy))));
                V nudge6 = Calc.min((Calc.abs(dy) * V.N(0.9)), V.N(3.0));
                V leftClear = (V.B(!circleHitsSolid(map, (nx - V.N(5.5)), probeY, radius, layer, dynWorld).Truth) && V.B(!circleHitsSolid(map, (nx - nudge6), ny, radius, layer, dynWorld).Truth));
                V rightClear = (V.B(!circleHitsSolid(map, (nx + V.N(5.5)), probeY, radius, layer, dynWorld).Truth) && V.B(!circleHitsSolid(map, (nx + nudge6), ny, radius, layer, dynWorld).Truth));
                if ((leftClear && V.B(!rightClear.Truth)))
                {
                    nx -= nudge6;
                }
                else
                {
                    if ((rightClear && V.B(!leftClear.Truth)))
                    {
                        nx += nudge6;
                    }
                }
            }
        }
        return V.Obj().With("x", nx).With("y", ny);
    }

    public static V raycastWalls(V map = null, V x1 = null, V y1 = null, V x2 = null, V y2 = null, V stepPx = null, V layer = null, V dynWorld = null, V options8 = null)
    {
        map ??= V.U;
        x1 ??= V.U;
        y1 ??= V.U;
        x2 ??= V.U;
        y2 ??= V.U;
        stepPx ??= V.N(4);
        layer ??= V.N(0);
        dynWorld ??= V.Null;
        options8 ??= V.Obj();
        V opaqueOnly = V.Default(options8["opaqueOnly"], () => V.B(false));
        V ignoreCrates = V.Default(options8["ignoreCrates"], () => V.B(false));
        V dx = (x2 - x1);
        V dy = (y2 - y1);
        V totalDist = Calc.hypot(dx, dy);
        V ts = map["tileSize"];
        V isHit = V.F(args7 =>
        {
            V tx = V.Arg(args7, 0); V ty = V.Arg(args7, 1); V k = getTileKind(map, tx, ty, layer, dynWorld);
            if ((ignoreCrates && V.B(k == V.N(2))))
            {
                return V.B(false);
            }
            if (opaqueOnly)
            {
                return (((V.B(k == V.N(1)) || V.B(k == V.N(2))) || V.B(k == V.N(3))) || V.B(k == V.N(5)));
            }
            return ((((V.B(k == V.N(1)) || V.B(k == V.N(2))) || V.B(k == V.N(3))) || V.B(k == V.N(4))) || V.B(k == V.N(5)));
        });
        if (V.B(totalDist < V.N(0.0001)))
        {
            V tx8 = Calc.floor((x1 / ts));
            V ty9 = Calc.floor((y1 / ts));
            V hit = isHit.Call(tx8, ty9);
            return V.Obj()
                .With("hit", hit)
                .With("x", x1)
                .With("y", y1)
                .With("dist", V.N(0))
                .With("tileKind", (hit ? getTileKind(map, tx8, ty9, layer, dynWorld) : V.N(0)))
                .With("tx", tx8)
                .With("ty", ty9)
                .With("nx", V.N(0))
                .With("ny", V.N(0));
        }
        V steps = Calc.max(V.N(1), Calc.ceil((totalDist / stepPx)));
        V ux = (dx / totalDist);
        V uy = (dy / totalDist);
        V prevX = x1;
        V prevY = y1;
        V prevTx = Calc.floor((x1 / ts));
        V prevTy = Calc.floor((y1 / ts));
        for (V i = V.N(1); V.B(i <= steps); i += V.N(1))
        {
            V d = Calc.min(totalDist, (i * stepPx));
            V px = (x1 + (ux * d));
            V py = (y1 + (uy * d));
            V tx10 = Calc.floor((px / ts));
            V ty11 = Calc.floor((py / ts));
            if (isHit.Call(tx10, ty11))
            {
                V nx = V.N(0);
                V ny = V.N(0);
                if ((V.B(tx10 != prevTx) && V.B(ty11 == prevTy)))
                {
                    nx = (V.B(prevTx < tx10) ? (-V.N(1)) : V.N(1));
                }
                else
                {
                    if ((V.B(ty11 != prevTy) && V.B(tx10 == prevTx)))
                    {
                        ny = (V.B(prevTy < ty11) ? (-V.N(1)) : V.N(1));
                    }
                    else
                    {
                        V hitXOnly = isHit.Call(tx10, prevTy);
                        V hitYOnly = isHit.Call(prevTx, ty11);
                        if ((hitXOnly && V.B(!hitYOnly.Truth)))
                        {
                            nx = (V.B(prevTx < tx10) ? (-V.N(1)) : V.N(1));
                        }
                        else
                        {
                            if ((hitYOnly && V.B(!hitXOnly.Truth)))
                            {
                                ny = (V.B(prevTy < ty11) ? (-V.N(1)) : V.N(1));
                            }
                            else
                            {
                                nx = (V.B(Calc.abs(ux) >= Calc.abs(uy)) ? (-Calc.sign(ux)) : V.N(0));
                                ny = (V.B(Calc.abs(uy) > Calc.abs(ux)) ? (-Calc.sign(uy)) : V.N(0));
                            }
                        }
                    }
                }
                return V.Obj()
                    .With("hit", V.B(true))
                    .With("x", prevX)
                    .With("y", prevY)
                    .With("dist", Calc.hypot((prevX - x1), (prevY - y1)))
                    .With("tileKind", getTileKind(map, tx10, ty11, layer, dynWorld))
                    .With("tx", tx10)
                    .With("ty", ty11)
                    .With("nx", nx)
                    .With("ny", ny);
            }
            prevX = px;
            prevY = py;
            prevTx = tx10;
            prevTy = ty11;
        }
        return V.Obj()
            .With("hit", V.B(false))
            .With("x", x2)
            .With("y", y2)
            .With("dist", totalDist)
            .With("tileKind", V.N(0))
            .With("tx", (-V.N(1)))
            .With("ty", (-V.N(1)))
            .With("nx", V.N(0))
            .With("ny", V.N(0));
    }

    public static V hasBodyClearLine(V map = null, V x1 = null, V y1 = null, V x2 = null, V y2 = null, V radius = null, V layer = null, V dynWorld = null)
    {
        map ??= V.U;
        x1 ??= V.U;
        y1 ??= V.U;
        x2 ??= V.U;
        y2 ??= V.U;
        radius ??= V.N(7.5);
        layer ??= V.N(0);
        dynWorld ??= V.Null;
        V dx = (x2 - x1);
        V dy = (y2 - y1);
        V dist = Calc.hypot(dx, dy);
        if (V.B(dist < V.N(1)))
        {
            return V.B(true);
        }
        V step = Calc.max(V.N(3), (radius * V.N(0.55)));
        V steps = Calc.ceil((dist / step));
        for (V i = V.N(1); V.B(i <= steps); i += V.N(1))
        {
            V t = (i / steps);
            if (circleHitsSolid(map, (x1 + (dx * t)), (y1 + (dy * t)), radius, layer, dynWorld, V.Obj().With("ignoreDynamicInteractables", V.B(true))))
            {
                return V.B(false);
            }
        }
        return V.B(true);
    }

    public static V segmentIntersectsCircle(V x1 = null, V y1 = null, V x2 = null, V y2 = null, V cx = null, V cy = null, V r = null)
    {
        x1 ??= V.U;
        y1 ??= V.U;
        x2 ??= V.U;
        y2 ??= V.U;
        cx ??= V.U;
        cy ??= V.U;
        r ??= V.U;
        V dx = (x2 - x1);
        V dy = (y2 - y1);
        V lenSq = ((dx * dx) + (dy * dy));
        if (V.B(lenSq == V.N(0)))
        {
            return V.B(Calc.hypot((cx - x1), (cy - y1)) <= r);
        }
        V t = Calc.max(V.N(0), Calc.min(V.N(1), ((((cx - x1) * dx) + ((cy - y1) * dy)) / lenSq)));
        V projX = (x1 + (t * dx));
        V projY = (y1 + (t * dy));
        V distSq = (((cx - projX) * (cx - projX)) + ((cy - projY) * (cy - projY)));
        return V.B(distSq <= (r * r));
    }

    public static V isPointInsideActiveSmoke(V sm = null, V px = null, V py = null)
    {
        sm ??= V.U;
        px ??= V.U;
        py ??= V.U;
        if (((V.B(!sm.Truth) || V.B(sm["ttl"] <= V.N(0))) || V.B((sm["clearTimer"] || V.N(0)) > V.N(0))))
        {
            return V.B(false);
        }
        V dx = (px - sm["x"]);
        V dy = (py - sm["y"]);
        if (V.B(((dx * dx) + (dy * dy)) > ((sm["radius"] * sm["radius"]) * V.N(0.88))))
        {
            return V.B(false);
        }
        if ((sm["bulletHoles"] && V.B(sm["bulletHoles"]["length"] > V.N(0))))
        {
            for (V i = V.N(0); V.B(i < sm["bulletHoles"]["length"]); i += V.N(1))
            {
                V h = sm["bulletHoles"][i];
                if (V.B(h["ttl"] > V.N(0)))
                {
                    V hdx = (px - h["x"]);
                    V hdy = (py - h["y"]);
                    if (V.B(((hdx * hdx) + (hdy * hdy)) <= (h["r"] * h["r"])))
                    {
                        return V.B(false);
                    }
                }
            }
        }
        return V.B(true);
    }

    public static V hasLineOfSight(V map = null, V smokes = null, V x1 = null, V y1 = null, V x2 = null, V y2 = null, V layer = null, V dynWorld = null)
    {
        map ??= V.U;
        smokes ??= V.U;
        x1 ??= V.U;
        y1 ??= V.U;
        x2 ??= V.U;
        y2 ??= V.U;
        layer ??= V.N(0);
        dynWorld ??= V.Null;
        V wallHit = raycastWalls(map, x1, y1, x2, y2, V.N(4), layer, dynWorld, V.Obj().With("opaqueOnly", V.B(true)));
        if (wallHit["hit"])
        {
            return V.B(false);
        }
        if ((smokes && V.B(smokes["length"] > V.N(0))))
        {
            for (V i = V.N(0); V.B(i < smokes["length"]); i += V.N(1))
            {
                V s = smokes[i];
                if (V.B((s["layer"] || V.N(0)) != layer))
                {
                    continue;
                }
                if (((V.B(s["ttl"] > V.N(0)) && V.B(!V.B(s["clearTimer"] > V.N(0)).Truth)) && segmentIntersectsCircle(x1, y1, x2, y2, s["x"], s["y"], s["radius"])))
                {
                    V pierced = V.B(false);
                    if ((s["bulletHoles"] && V.B(s["bulletHoles"]["length"] > V.N(0))))
                    {
                        foreach (V h in s["bulletHoles"])
                        {
                            if ((V.B(h["ttl"] > V.N(0)) && segmentIntersectsCircle(x1, y1, x2, y2, h["x"], h["y"], h["r"])))
                            {
                                pierced = V.B(true);
                                break;
                            }
                        }
                    }
                    if (V.B(!pierced.Truth))
                    {
                        return V.B(false);
                    }
                }
            }
        }
        return V.B(true);
    }

    public static V computeVisibilityPolygon(V map = null, V smokes = null, V originX = null, V originY = null, V maxDist = null, V layer = null, V dynWorld = null, V rayCount = null)
    {
        map ??= V.U;
        smokes ??= V.U;
        originX ??= V.U;
        originY ??= V.U;
        maxDist ??= V.N(560);
        layer ??= V.N(0);
        dynWorld ??= V.Null;
        rayCount ??= V.N(216);
        V pts = V.Arr();
        V activeSmokes = (smokes || V.Arr()).filter(V.F(args12 => { V s = V.Arg(args12, 0); return ((V.B(s["ttl"] > V.N(0)) && V.B(!V.B(s["clearTimer"] > V.N(0)).Truth)) && V.B((s["layer"] || V.N(0)) == layer)); }));
        V ts = map["tileSize"];
        V stepPx = V.N(5);
        for (V i = V.N(0); V.B(i < rayCount); i += V.N(1))
        {
            V ang = (((i / rayCount) * V.N(Math.PI)) * V.N(2));
            V ux = Calc.cos(ang);
            V uy = Calc.sin(ang);
            V hitX = (originX + (ux * maxDist));
            V hitY = (originY + (uy * maxDist));
            V steps = Calc.ceil((maxDist / stepPx));
            for (V s13 = V.N(1); V.B(s13 <= steps); s13 += V.N(1))
            {
                V d = Calc.min(maxDist, (s13 * stepPx));
                V px = (originX + (ux * d));
                V py = (originY + (uy * d));
                V tx = Calc.floor((px / ts));
                V ty = Calc.floor((py / ts));
                if (isOpaqueTile(map, tx, ty, layer, dynWorld))
                {
                    hitX = px;
                    hitY = py;
                    break;
                }
                V inSmoke = V.B(false);
                for (V k = V.N(0); V.B(k < activeSmokes["length"]); k += V.N(1))
                {
                    if (isPointInsideActiveSmoke(activeSmokes[k], px, py))
                    {
                        hitX = px;
                        hitY = py;
                        inSmoke = V.B(true);
                        break;
                    }
                }
                if (inSmoke)
                {
                    break;
                }
            }
            pts.push(V.Obj().With("x", hitX).With("y", hitY));
        }
        return pts;
    }

    public static V normalizeAngle(V angle = null)
    {
        angle ??= V.U;
        V a = angle;
        while (V.B(a > V.N(Math.PI)))
        {
            a -= (V.N(Math.PI) * V.N(2));
        }
        while (V.B(a < (-V.N(Math.PI))))
        {
            a += (V.N(Math.PI) * V.N(2));
        }
        return a;
    }

    public static V angleDiff(V a = null, V b = null)
    {
        a ??= V.U;
        b ??= V.U;
        return Calc.abs(normalizeAngle((a - b)));
    }
    static readonly V ASTAR_DIRS = V.Arr(V.Arr(V.N(1), V.N(0), V.N(1.0), V.B(false)), V.Arr((-V.N(1)), V.N(0), V.N(1.0), V.B(false)), V.Arr(V.N(0), V.N(1), V.N(1.0), V.B(false)), V.Arr(V.N(0), (-V.N(1)), V.N(1.0), V.B(false)), V.Arr(V.N(1), V.N(1), V.N(1.4142), V.B(true)), V.Arr((-V.N(1)), V.N(1), V.N(1.4142), V.B(true)), V.Arr(V.N(1), (-V.N(1)), V.N(1.4142), V.B(true)), V.Arr((-V.N(1)), (-V.N(1)), V.N(1.4142), V.B(true)));

    public static V smoothPath(V map = null, V startX = null, V startY = null, V rawPath = null, V bodyRadius = null, V layer = null)
    {
        map ??= V.U;
        startX ??= V.U;
        startY ??= V.U;
        rawPath ??= V.U;
        bodyRadius ??= V.U;
        layer ??= V.N(0);
        if (V.B(rawPath["length"] <= V.N(1)))
        {
            return rawPath;
        }
        V @out = V.Arr();
        V curX = startX;
        V curY = startY;
        V idx = V.N(0);
        V checkRad = (bodyRadius + V.N(0.6));
        while (V.B(idx < rawPath["length"]))
        {
            V furthest = idx;
            V maxLook = Calc.min((rawPath["length"] - V.N(1)), (idx + V.N(14)));
            for (V j = maxLook; V.B(j > idx); j -= V.N(1))
            {
                if (hasBodyClearLine(map, curX, curY, rawPath[j]["x"], rawPath[j]["y"], checkRad, layer))
                {
                    furthest = j;
                    break;
                }
            }
            V chosen = rawPath[furthest];
            @out.push(chosen);
            curX = chosen["x"];
            curY = chosen["y"];
            idx = (furthest + V.N(1));
        }
        return @out;
    }

    public static V passageFrom(V p = null, V layer = null)
    {
        p ??= V.U;
        layer ??= V.U;
        if (V.B(layer == p["fromLayer"]))
        {
            return V.Obj().With("x", p["x"]).With("y", p["y"]).With("destX", p["destX"]).With("destY", p["destY"]).With("layer", layer).With("targetLayer", p["toLayer"]);
        }
        if ((V.B(layer != p["toLayer"]) || V.B(p["direction"] == V.S("drop"))))
        {
            return V.Null;
        }
        return V.Obj().With("x", p["destX"]).With("y", p["destY"]).With("destX", p["x"]).With("destY", p["y"]).With("layer", layer).With("targetLayer", p["fromLayer"]);
    }

    public static V routeLength(V x = null, V y = null, V points = null)
    {
        x ??= V.U;
        y ??= V.U;
        points ??= V.U;
        V length = V.N(0);
        foreach (V p in points)
        {
            length += Calc.hypot((x - p["x"]), (y - p["y"]));
            x = p["x"];
            y = p["y"];
        }
        return length;
    }

    public static V findGridPath(V map = null, V startX = null, V startY = null, V goalX = null, V goalY = null, V bodyRadius = null, V layer = null, V goalLayer = null)
    {
        map ??= V.U;
        startX ??= V.U;
        startY ??= V.U;
        goalX ??= V.U;
        goalY ??= V.U;
        bodyRadius ??= V.N(7.5);
        layer ??= V.N(0);
        goalLayer ??= layer;
        V direct = V.F(args14 => { V x = V.Arg(args14, 0); V y = V.Arg(args14, 1); V gx = V.Arg(args14, 2); V gy = V.Arg(args14, 3); V floor = V.Arg(args14, 4); return findFloorPath(map, x, y, gx, gy, bodyRadius, floor); });
        if (V.B(layer == goalLayer))
        {
            V path = direct.Call(startX, startY, goalX, goalY, layer);
            if (path["length"])
            {
                return path;
            }
        }
        V queue = V.Arr(V.Obj().With("x", startX).With("y", startY).With("layer", layer).With("cost", V.N(0)).With("path", V.Arr()));
        V costs = V.Obj();
        V best = V.N(double.PositiveInfinity);
        V result = V.Arr();
        while (queue["length"])
        {
            queue.sort(V.F(args15 => { V a = V.Arg(args15, 0); V b = V.Arg(args15, 1); return (b["cost"] - a["cost"]); }));
            V node = queue.pop();
            if ((V.B(node["cost"] >= best) || V.B(node["cost"] > V.Coalesce(costs.get(node["key"]), () => V.N(double.PositiveInfinity)))))
            {
                continue;
            }
            if (V.B(node["layer"] == goalLayer))
            {
                V leg = direct.Call(node["x"], node["y"], goalX, goalY, goalLayer);
                V cost = (node["cost"] + routeLength(node["x"], node["y"], leg));
                if ((leg["length"] && V.B(cost < best)))
                {
                    best = cost;
                    result = V.Arr().Extend(node["path"]).Extend(leg);
                }
            }
            foreach (V p in (map["floorPortals"] || V.Arr()))
            {
                V side = passageFrom(p, node["layer"]);
                if ((V.B(!side.Truth) || V.B(node["arrived"] == p["id"])))
                {
                    continue;
                }
                V key = ((p["id"] + V.S(":")) + side["targetLayer"]);
                V bound = ((node["cost"] + Calc.hypot((node["x"] - side["x"]), (node["y"] - side["y"]))) + Calc.hypot((side["destX"] - side["x"]), (side["destY"] - side["y"])));
                if ((V.B(bound >= best) || V.B(bound >= V.Coalesce(costs.get(key), () => V.N(double.PositiveInfinity)))))
                {
                    continue;
                }
                V leg16 = direct.Call(node["x"], node["y"], side["x"], side["y"], node["layer"]);
                if (V.B(!leg16["length"].Truth))
                {
                    continue;
                }
                V cost17 = ((node["cost"] + routeLength(node["x"], node["y"], leg16)) + Calc.hypot((side["destX"] - side["x"]), (side["destY"] - side["y"])));
                if (V.B(cost17 >= V.Coalesce(costs.get(key), () => V.N(double.PositiveInfinity))))
                {
                    continue;
                }
                costs.set(key, cost17);
                queue.push(V.Obj()
                    .With("key", key)
                    .With("cost", cost17)
                    .With("x", side["destX"])
                    .With("y", side["destY"])
                    .With("layer", side["targetLayer"])
                    .With("arrived", p["id"])
                    .With("path", V.Arr().Extend(node["path"]).Extend(leg16).Append(V.Obj().Merge(side)
                    .With("portalId", p["id"]))));
            }
        }
        return result;
    }

    public static V findFloorPath(V map = null, V startX = null, V startY = null, V goalX = null, V goalY = null, V bodyRadius = null, V layer = null)
    {
        map ??= V.U;
        startX ??= V.U;
        startY ??= V.U;
        goalX ??= V.U;
        goalY ??= V.U;
        bodyRadius ??= V.U;
        layer ??= V.U;
        V ts = map["tileSize"];
        V cols = map["cols"];
        V rows = map["rows"];
        V clear = getMapClearanceGrid(map, layer);
        V safeStart = findNearestWalkablePoint(map, startX, startY, bodyRadius, V.Obj().With("layer", layer));
        V safeGoal = findNearestWalkablePoint(map, goalX, goalY, bodyRadius, V.Obj().With("layer", layer));
        if ((V.B(!safeStart.Truth) || V.B(!safeGoal.Truth)))
        {
            return V.Arr();
        }
        V sx = safeStart["tx"];
        V sy = safeStart["ty"];
        V gx = safeGoal["tx"];
        V gy = safeGoal["ty"];
        if ((V.B(sx == gx) && V.B(sy == gy)))
        {
            return V.Arr(V.Obj().With("x", safeGoal["x"]).With("y", safeGoal["y"]).With("layer", layer));
        }
        if (hasBodyClearLine(map, startX, startY, safeGoal["x"], safeGoal["y"], (bodyRadius + V.N(1.0)), layer))
        {
            return V.Arr(V.Obj().With("x", safeGoal["x"]).With("y", safeGoal["y"]).With("layer", layer));
        }
        V total = (cols * rows);
        V gScore = V.FloatBuffer(total);
        gScore.fill(V.N(1e9));
        V closed = V.Buffer(total);
        V parent = V.Buffer(total);
        parent.fill((-V.N(1)));
        V startIdx = ((sy * cols) + sx);
        V goalIdx = ((gy * cols) + gx);
        gScore[startIdx] = V.N(0);
        var open = new Heap();
        open.push(startIdx, Calc.hypot((gx - sx), (gy - sy)));
        V found = V.B(false);
        while (V.B(open["size"] > V.N(0)))
        {
            V cur = open.pop();
            if (closed[cur])
            {
                continue;
            }
            closed[cur] = V.N(1);
            if (V.B(cur == goalIdx))
            {
                found = V.B(true);
                break;
            }
            V cx = (cur % cols);
            V cy = ((cur - cx) / cols);
            V curG = gScore[cur];
            for (V i = V.N(0); V.B(i < ASTAR_DIRS["length"]); i += V.N(1))
            {
                V tuple18 = ASTAR_DIRS[i];
                V dx = tuple18[0];
                V dy = tuple18[1];
                V baseCost = tuple18[2];
                V isDiag = tuple18[3];
                V nx = (cx + dx);
                V ny = (cy + dy);
                if ((((V.B(nx < V.N(0)) || V.B(ny < V.N(0))) || V.B(nx >= cols)) || V.B(ny >= rows)))
                {
                    continue;
                }
                V nIdx = ((ny * cols) + nx);
                if (closed[nIdx])
                {
                    continue;
                }
                V nClear = clear[nIdx];
                if (V.B(nClear == V.N(0)))
                {
                    continue;
                }
                if (isDiag)
                {
                    if ((V.B(clear[((cy * cols) + nx)] == V.N(0)) || V.B(clear[((ny * cols) + cx)] == V.N(0))))
                    {
                        continue;
                    }
                }
                V kind = getTileKind(map, nx, ny, layer, V.Null);
                V interactCost = (V.B(kind == V.N(3)) ? V.N(1.35) : ((V.B(kind == V.N(4)) || V.B(kind == V.N(5))) ? V.N(2.1) : V.N(1.0)));
                V wallPenalty = (V.B(nClear >= V.N(2)) ? V.N(1.0) : V.N(2.6));
                V tentG = (curG + ((baseCost * wallPenalty) * interactCost));
                if (V.B(tentG < gScore[nIdx]))
                {
                    gScore[nIdx] = tentG;
                    parent[nIdx] = cur;
                    V h = Calc.hypot((gx - nx), (gy - ny));
                    open.push(nIdx, (tentG + h));
                }
            }
        }
        if (V.B(!found.Truth))
        {
            return V.Arr();
        }
        V rawPath = V.Arr();
        V trace = goalIdx;
        while ((V.B(trace != (-V.N(1))) && V.B(trace != startIdx)))
        {
            V tx = (trace % cols);
            V ty = ((trace - tx) / cols);
            rawPath.push(V.Obj().With("x", ((tx + V.N(0.5)) * ts)).With("y", ((ty + V.N(0.5)) * ts)).With("layer", layer));
            trace = parent[trace];
        }
        rawPath.reverse();
        if ((V.B(rawPath["length"] > V.N(0)) && V.B(!circleHitsSolid(map, safeGoal["x"], safeGoal["y"], bodyRadius, layer).Truth)))
        {
            rawPath[(rawPath["length"] - V.N(1))] = V.Obj().With("x", safeGoal["x"]).With("y", safeGoal["y"]).With("layer", layer);
        }
        return smoothPath(map, startX, startY, rawPath, bodyRadius, layer);
    }
}
