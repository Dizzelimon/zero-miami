export function tileKey(layer, tx, ty) {
  return `${layer}:${tx},${ty}`;
}

export function getLayerTiles(map, layer = 0) {
  if (layer === 1 && map.lowerTiles) return map.lowerTiles;
  return map.tiles || map.solid;
}

export function getTileKind(map, tx, ty, layer = 0, dynWorld = null) {
  if (tx < 0 || ty < 0 || tx >= map.cols || ty >= map.rows) {
    return 1;
  }
  const grid = getLayerTiles(map, layer);
  const raw = grid && grid[ty] ? grid[ty][tx] : 1;
  if (dynWorld) {
    if (raw === 3 && dynWorld.openDoors && dynWorld.openDoors.has(tileKey(layer, tx, ty))) {
      return 0;
    }
    if ((raw === 4 || raw === 5) && dynWorld.brokenTiles && dynWorld.brokenTiles.has(tileKey(layer, tx, ty))) {
      return 0;
    }
  }
  return raw;
}

export function isSolidTile(map, tx, ty, layer = 0, dynWorld = null) {
  const k = getTileKind(map, tx, ty, layer, dynWorld);
  return k === 1 || k === 2 || k === 3 || k === 4 || k === 5 || k === 7;
}

// Glass (tile === 4) and Half-Cover (tile === 7) do NOT block Line of Sight or bullets!
export function isOpaqueTile(map, tx, ty, layer = 0, dynWorld = null) {
  const k = getTileKind(map, tx, ty, layer, dynWorld);
  return k === 1 || k === 2 || k === 3 || k === 5;
}

// Static structural solid for A* navigation: doors (3), glass (4), vents (5) are passable/interactive!
function isNavBlockedTile(map, tx, ty, layer = 0) {
  const k = getTileKind(map, tx, ty, layer, null);
  return k === 1 || k === 2 || k === 7;
}

// Cached clearance grid per layer (auto-invalidates when user edits a map in Map Editor!):
// 0 = hard solid (wall/crate/low-cover), 1 = walkable adjacent to wall/crate (8-dir), 2 = open corridor center
export function getMapClearanceGrid(map, layer = 0) {
  const editVer = map.editVersion || 0;
  if (!map._clearanceByLayer || map._clearanceEditVer !== editVer) {
    map._clearanceByLayer = [null, null];
    map._clearanceEditVer = editVer;
  }
  const idx = layer === 1 && map.lowerTiles ? 1 : 0;
  const cached = map._clearanceByLayer[idx];
  if (cached && cached.length === map.cols * map.rows) {
    return cached;
  }
  const cols = map.cols;
  const rows = map.rows;
  const grid = new Uint8Array(cols * rows);
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      if (isNavBlockedTile(map, x, y, idx)) {
        grid[y * cols + x] = 0;
        continue;
      }
      let touchesSolid = false;
      for (let dy = -1; dy <= 1 && !touchesSolid; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          if (isNavBlockedTile(map, x + dx, y + dy, idx)) {
            touchesSolid = true;
            break;
          }
        }
      }
      grid[y * cols + x] = touchesSolid ? 1 : 2;
    }
  }
  map._clearanceByLayer[idx] = grid;
  return grid;
}

export function circleHitsSolid(map, cx, cy, radius, layer = 0, dynWorld = null, { ignoreDynamicInteractables = false } = {}) {
  const ts = map.tileSize;
  const minTx = Math.floor((cx - radius) / ts);
  const maxTx = Math.floor((cx + radius) / ts);
  const minTy = Math.floor((cy - radius) / ts);
  const maxTy = Math.floor((cy + radius) / ts);

  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      const blocked = ignoreDynamicInteractables
        ? isNavBlockedTile(map, tx, ty, layer)
        : isSolidTile(map, tx, ty, layer, dynWorld);
      if (!blocked) continue;
      const rx = tx * ts;
      const ry = ty * ts;
      const nearestX = Math.max(rx, Math.min(cx, rx + ts));
      const nearestY = Math.max(ry, Math.min(cy, ry + ts));
      const dx = cx - nearestX;
      const dy = cy - nearestY;
      if (dx * dx + dy * dy < radius * radius) {
        return true;
      }
    }
  }
  return false;
}

export function findNearestWalkablePoint(map, x, y, radius = 7.5, { preferOpen = false, layer = 0, dynWorld = null } = {}) {
  const ts = map.tileSize;
  const cx = Math.max(0, Math.min(map.cols - 1, Math.floor(x / ts)));
  const cy = Math.max(0, Math.min(map.rows - 1, Math.floor(y / ts)));

  if (!circleHitsSolid(map, x, y, radius, layer, dynWorld)) {
    const clear = getMapClearanceGrid(map, layer);
    if (!preferOpen || clear[cy * map.cols + cx] >= 2) {
      return { x, y, tx: cx, ty: cy };
    }
  }

  const clear = getMapClearanceGrid(map, layer);
  let fallback = null;
  let fallbackDistSq = Infinity;

  for (let rad = 0; rad <= 18; rad += 1) {
    let bestOpen = null;
    let bestOpenDistSq = Infinity;

    for (let dy = -rad; dy <= rad; dy += 1) {
      for (let dx = -rad; dx <= rad; dx += 1) {
        if (rad > 0 && Math.abs(dx) !== rad && Math.abs(dy) !== rad) continue;
        const tx = cx + dx;
        const ty = cy + dy;
        if (tx < 1 || ty < 1 || tx >= map.cols - 1 || ty >= map.rows - 1) continue;
        const cVal = clear[ty * map.cols + tx];
        if (cVal === 0) continue;
        const wx = (tx + 0.5) * ts;
        const wy = (ty + 0.5) * ts;
        if (circleHitsSolid(map, wx, wy, radius, layer, dynWorld)) continue;

        const dSq = (wx - x) * (wx - x) + (wy - y) * (wy - y);
        if (cVal >= 2 && dSq < bestOpenDistSq) {
          bestOpenDistSq = dSq;
          bestOpen = { x: wx, y: wy, tx, ty };
        }
        if (dSq < fallbackDistSq) {
          fallbackDistSq = dSq;
          fallback = { x: wx, y: wy, tx, ty };
        }
      }
    }

    if (bestOpen) return bestOpen;
    if (!preferOpen && fallback) return fallback;
  }

  return fallback;
}

export function hasAdjacentCover(map, tx, ty, layer = 0) {
  const reach = map.tileSize <= 20 ? 2 : 1;
  let found = 0;
  for (let dy = -reach; dy <= reach; dy += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) {
      if (dx === 0 && dy === 0) continue;
      if (Math.abs(dx) + Math.abs(dy) > reach + 1) continue;
      const k = getTileKind(map, tx + dx, ty + dy, layer);
      if (k === 2) return 2;
      if (k === 1) found = 1;
    }
  }
  return found;
}

export function findNearbyCoverPoint(map, smokes, fromX, fromY, threatX, threatY, { minDist = 36, maxDist = 240, radius = 7.5, layer = 0, dynWorld = null } = {}) {
  const ts = map.tileSize;
  const cx = Math.floor(fromX / ts);
  const cy = Math.floor(fromY / ts);
  const maxRad = Math.ceil(maxDist / ts);
  let best = null;
  let bestScore = Infinity;

  for (let dy = -maxRad; dy <= maxRad; dy += 2) {
    for (let dx = -maxRad; dx <= maxRad; dx += 2) {
      const tx = cx + dx;
      const ty = cy + dy;
      if (tx < 1 || ty < 1 || tx >= map.cols - 1 || ty >= map.rows - 1) continue;
      if (isSolidTile(map, tx, ty, layer, dynWorld)) continue;
      const coverKind = hasAdjacentCover(map, tx, ty, layer);
      if (!coverKind) continue;

      const wx = (tx + 0.5) * ts;
      const wy = (ty + 0.5) * ts;
      const dSelf = Math.hypot(wx - fromX, wy - fromY);
      if (dSelf < minDist || dSelf > maxDist) continue;
      if (circleHitsSolid(map, wx, wy, radius, layer, dynWorld)) continue;

      if (hasLineOfSight(map, smokes, wx, wy, threatX, threatY, layer, dynWorld)) continue;

      const score = dSelf - (coverKind === 2 ? 32 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = { x: wx, y: wy, coverKind };
      }
    }
  }
  return best;
}

export function moveCircleWithCollisions(map, x, y, dx, dy, radius, layer = 0, dynWorld = null) {
  let nx = x;
  let ny = y;

  // Safety rescue if an actor somehow started overlapping a wall corner or newly closed door
  if (circleHitsSolid(map, nx, ny, radius, layer, dynWorld)) {
    const safe = findNearestWalkablePoint(map, nx, ny, radius, { layer, dynWorld });
    if (safe) {
      const pull = 0.38;
      nx += (safe.x - nx) * pull;
      ny += (safe.y - ny) * pull;
      if (!circleHitsSolid(map, safe.x, safe.y, radius, layer, dynWorld) && circleHitsSolid(map, nx, ny, radius, layer, dynWorld)) {
        nx = safe.x;
        ny = safe.y;
      }
    }
  }

  let blockedX = false;
  let blockedY = false;

  if (dx !== 0) {
    const candX = nx + dx;
    if (!circleHitsSolid(map, candX, ny, radius, layer, dynWorld)) {
      nx = candX;
    } else {
      blockedX = true;
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 6; i += 1) {
        const mid = (lo + hi) * 0.5;
        if (!circleHitsSolid(map, nx + dx * mid, ny, radius, layer, dynWorld)) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      nx += dx * lo;
    }
  }

  if (dy !== 0) {
    const candY = ny + dy;
    if (!circleHitsSolid(map, nx, candY, radius, layer, dynWorld)) {
      ny = candY;
    } else {
      blockedY = true;
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 6; i += 1) {
        const mid = (lo + hi) * 0.5;
        if (!circleHitsSolid(map, nx, ny + dy * mid, radius, layer, dynWorld)) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      ny += dy * lo;
    }
  }

  // Smooth doorframe / corner slide assist
  const stepMag = Math.hypot(dx, dy);
  if (blockedX && Math.abs(dy) < 0.05 && stepMag > 0.01) {
    const probeX = nx + Math.sign(dx) * Math.max(1.5, Math.abs(dx));
    const nudge = Math.min(Math.abs(dx) * 0.9, 3.0);
    const upClear = !circleHitsSolid(map, probeX, ny - 5.5, radius, layer, dynWorld) && !circleHitsSolid(map, nx, ny - nudge, radius, layer, dynWorld);
    const downClear = !circleHitsSolid(map, probeX, ny + 5.5, radius, layer, dynWorld) && !circleHitsSolid(map, nx, ny + nudge, radius, layer, dynWorld);
    if (upClear && !downClear) ny -= nudge;
    else if (downClear && !upClear) ny += nudge;
  } else if (blockedY && Math.abs(dx) < 0.05 && stepMag > 0.01) {
    const probeY = ny + Math.sign(dy) * Math.max(1.5, Math.abs(dy));
    const nudge = Math.min(Math.abs(dy) * 0.9, 3.0);
    const leftClear = !circleHitsSolid(map, nx - 5.5, probeY, radius, layer, dynWorld) && !circleHitsSolid(map, nx - nudge, ny, radius, layer, dynWorld);
    const rightClear = !circleHitsSolid(map, nx + 5.5, probeY, radius, layer, dynWorld) && !circleHitsSolid(map, nx + nudge, ny, radius, layer, dynWorld);
    if (leftClear && !rightClear) nx -= nudge;
    else if (rightClear && !leftClear) nx += nudge;
  }

  return { x: nx, y: ny };
}

export function raycastWalls(map, x1, y1, x2, y2, stepPx = 4, layer = 0, dynWorld = null, { opaqueOnly = false, ignoreCrates = false } = {}) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const totalDist = Math.hypot(dx, dy);
  const ts = map.tileSize;

  const isHit = (tx, ty) => {
    const k = getTileKind(map, tx, ty, layer, dynWorld);
    if (ignoreCrates && k === 2) return false;
    if (opaqueOnly) return k === 1 || k === 2 || k === 3 || k === 5;
    return k === 1 || k === 2 || k === 3 || k === 4 || k === 5;
  };

  if (totalDist < 0.0001) {
    const tx = Math.floor(x1 / ts);
    const ty = Math.floor(y1 / ts);
    const hit = isHit(tx, ty);
    return { hit, x: x1, y: y1, dist: 0, tileKind: hit ? getTileKind(map, tx, ty, layer, dynWorld) : 0, tx, ty, nx: 0, ny: 0 };
  }

  const steps = Math.max(1, Math.ceil(totalDist / stepPx));
  const ux = dx / totalDist;
  const uy = dy / totalDist;
  let prevX = x1;
  let prevY = y1;
  let prevTx = Math.floor(x1 / ts);
  let prevTy = Math.floor(y1 / ts);

  for (let i = 1; i <= steps; i += 1) {
    const d = Math.min(totalDist, i * stepPx);
    const px = x1 + ux * d;
    const py = y1 + uy * d;
    const tx = Math.floor(px / ts);
    const ty = Math.floor(py / ts);
    if (isHit(tx, ty)) {
      let nx = 0;
      let ny = 0;
      if (tx !== prevTx && ty === prevTy) {
        nx = prevTx < tx ? -1 : 1;
      } else if (ty !== prevTy && tx === prevTx) {
        ny = prevTy < ty ? -1 : 1;
      } else {
        const hitXOnly = isHit(tx, prevTy);
        const hitYOnly = isHit(prevTx, ty);
        if (hitXOnly && !hitYOnly) nx = prevTx < tx ? -1 : 1;
        else if (hitYOnly && !hitXOnly) ny = prevTy < ty ? -1 : 1;
        else {
          nx = Math.abs(ux) >= Math.abs(uy) ? -Math.sign(ux) : 0;
          ny = Math.abs(uy) > Math.abs(ux) ? -Math.sign(uy) : 0;
        }
      }
      return {
        hit: true,
        x: prevX,
        y: prevY,
        dist: Math.hypot(prevX - x1, prevY - y1),
        tileKind: getTileKind(map, tx, ty, layer, dynWorld),
        tx,
        ty,
        nx,
        ny,
      };
    }
    prevX = px;
    prevY = py;
    prevTx = tx;
    prevTy = ty;
  }

  return { hit: false, x: x2, y: y2, dist: totalDist, tileKind: 0, tx: -1, ty: -1, nx: 0, ny: 0 };
}

export function hasBodyClearLine(map, x1, y1, x2, y2, radius = 7.5, layer = 0, dynWorld = null) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return true;
  const step = Math.max(3, radius * 0.55);
  const steps = Math.ceil(dist / step);
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    if (circleHitsSolid(map, x1 + dx * t, y1 + dy * t, radius, layer, dynWorld, { ignoreDynamicInteractables: true })) {
      return false;
    }
  }
  return true;
}

export function segmentIntersectsCircle(x1, y1, x2, y2, cx, cy, r) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.hypot(cx - x1, cy - y1) <= r;
  }
  const t = Math.max(0, Math.min(1, ((cx - x1) * dx + (cy - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  const distSq = (cx - projX) * (cx - projX) + (cy - projY) * (cy - projY);
  return distSq <= r * r;
}

function isPointInsideActiveSmoke(sm, px, py) {
  if (!sm || sm.ttl <= 0 || (sm.clearTimer || 0) > 0) return false;
  const dx = px - sm.x;
  const dy = py - sm.y;
  if (dx * dx + dy * dy > sm.radius * sm.radius * 0.88) return false;
  if (sm.bulletHoles && sm.bulletHoles.length > 0) {
    for (let i = 0; i < sm.bulletHoles.length; i += 1) {
      const h = sm.bulletHoles[i];
      if (h.ttl > 0) {
        const hdx = px - h.x;
        const hdy = py - h.y;
        if (hdx * hdx + hdy * hdy <= h.r * h.r) return false;
      }
    }
  }
  return true;
}

// Note: Glass (tile === 4), Half-Cover (tile === 7), and HE-cleared CS2 smokes do NOT block Line of Sight!
export function hasLineOfSight(map, smokes, x1, y1, x2, y2, layer = 0, dynWorld = null) {
  const wallHit = raycastWalls(map, x1, y1, x2, y2, 4, layer, dynWorld, { opaqueOnly: true });
  if (wallHit.hit) {
    return false;
  }
  if (smokes && smokes.length > 0) {
    for (let i = 0; i < smokes.length; i += 1) {
      const s = smokes[i];
      if ((s.layer || 0) !== layer) continue;
      if (s.ttl > 0 && !(s.clearTimer > 0) && segmentIntersectsCircle(x1, y1, x2, y2, s.x, s.y, s.radius)) {
        // Check if a bullet peephole or HE dispersion opens this line
        let pierced = false;
        if (s.bulletHoles && s.bulletHoles.length > 0) {
          for (const h of s.bulletHoles) {
            if (h.ttl > 0 && segmentIntersectsCircle(x1, y1, x2, y2, h.x, h.y, h.r)) {
              pierced = true;
              break;
            }
          }
        }
        if (!pierced) return false;
      }
    }
  }
  return true;
}

/**
 * Fast 360-degree 2D Raycast Visibility Polygon for Fog of War.
 * Stops at solid walls (1), crates (2), closed doors (3), unbroken vents (5), and active smokes.
 * Sees right through intact glass windows (4), half-cover (7), and HE-dispersed smokes!
 */
export function computeVisibilityPolygon(map, smokes, originX, originY, maxDist = 560, layer = 0, dynWorld = null, rayCount = 216) {
  const pts = [];
  const activeSmokes = (smokes || []).filter((s) => s.ttl > 0 && !(s.clearTimer > 0) && (s.layer || 0) === layer);
  const ts = map.tileSize;
  const stepPx = 5;

  for (let i = 0; i < rayCount; i += 1) {
    const ang = (i / rayCount) * Math.PI * 2;
    const ux = Math.cos(ang);
    const uy = Math.sin(ang);
    let hitX = originX + ux * maxDist;
    let hitY = originY + uy * maxDist;

    const steps = Math.ceil(maxDist / stepPx);
    for (let s = 1; s <= steps; s += 1) {
      const d = Math.min(maxDist, s * stepPx);
      const px = originX + ux * d;
      const py = originY + uy * d;
      const tx = Math.floor(px / ts);
      const ty = Math.floor(py / ts);
      if (isOpaqueTile(map, tx, ty, layer, dynWorld)) {
        hitX = px;
        hitY = py;
        break;
      }
      let inSmoke = false;
      for (let k = 0; k < activeSmokes.length; k += 1) {
        if (isPointInsideActiveSmoke(activeSmokes[k], px, py)) {
          hitX = px;
          hitY = py;
          inSmoke = true;
          break;
        }
      }
      if (inSmoke) break;
    }
    pts.push({ x: hitX, y: hitY });
  }
  return pts;
}

export function normalizeAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function angleDiff(a, b) {
  return Math.abs(normalizeAngle(a - b));
}

// Fast binary min-heap for A* pathfinding
class MinHeap {
  constructor() {
    this.nodes = [];
    this.scores = [];
  }

  push(node, score) {
    const nodes = this.nodes;
    const scores = this.scores;
    let i = nodes.length;
    nodes.push(node);
    scores.push(score);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (scores[p] <= score) break;
      nodes[i] = nodes[p];
      scores[i] = scores[p];
      i = p;
    }
    nodes[i] = node;
    scores[i] = score;
  }

  pop() {
    const nodes = this.nodes;
    const scores = this.scores;
    const top = nodes[0];
    const lastNode = nodes.pop();
    const lastScore = scores.pop();
    if (nodes.length > 0) {
      let i = 0;
      const len = nodes.length;
      while (true) {
        const l = (i << 1) + 1;
        const r = l + 1;
        let smallest = i;
        if (l < len && scores[l] < scores[smallest]) smallest = l;
        if (r < len && scores[r] < scores[smallest]) smallest = r;
        if (smallest === i) break;
        nodes[i] = nodes[smallest];
        scores[i] = scores[smallest];
        i = smallest;
      }
      nodes[i] = lastNode;
      scores[i] = lastScore;
    }
    return top;
  }

  get size() {
    return this.nodes.length;
  }
}

const ASTAR_DIRS = [
  [1, 0, 1.0, false],
  [-1, 0, 1.0, false],
  [0, 1, 1.0, false],
  [0, -1, 1.0, false],
  [1, 1, 1.4142, true],
  [-1, 1, 1.4142, true],
  [1, -1, 1.4142, true],
  [-1, -1, 1.4142, true],
];

function smoothPath(map, startX, startY, rawPath, bodyRadius, layer = 0) {
  if (rawPath.length <= 1) return rawPath;
  const out = [];
  let curX = startX;
  let curY = startY;
  let idx = 0;
  const checkRad = bodyRadius + 0.6;

  while (idx < rawPath.length) {
    let furthest = idx;
    const maxLook = Math.min(rawPath.length - 1, idx + 14);
    for (let j = maxLook; j > idx; j -= 1) {
      if (hasBodyClearLine(map, curX, curY, rawPath[j].x, rawPath[j].y, checkRad, layer)) {
        furthest = j;
        break;
      }
    }
    const chosen = rawPath[furthest];
    out.push(chosen);
    curX = chosen.x;
    curY = chosen.y;
    idx = furthest + 1;
  }
  return out;
}

// A passage consists of two approaches. A one-way balcony only has an outward edge.
export function passageFrom(p, layer) {
  if (layer === p.fromLayer) return { x: p.x, y: p.y, destX: p.destX, destY: p.destY, layer, targetLayer: p.toLayer };
  if (layer !== p.toLayer || p.direction === 'drop') return null;
  return { x: p.destX, y: p.destY, destX: p.x, destY: p.y, layer, targetLayer: p.fromLayer };
}

function routeLength(x, y, points) {
  let length = 0;
  for (const p of points) {
    length += Math.hypot(x - p.x, y - p.y);
    x = p.x;
    y = p.y;
  }
  return length;
}

export function findGridPath(map, startX, startY, goalX, goalY, bodyRadius = 7.5, layer = 0, goalLayer = layer) {
  const direct = (x, y, gx, gy, floor) => findFloorPath(map, x, y, gx, gy, bodyRadius, floor);
  if (layer === goalLayer) {
    const path = direct(startX, startY, goalX, goalY, layer);
    if (path.length) return path;
  }
  // Dijkstra over landings, with same-floor A* for each leg. Separate upstairs
  // rooms may share a layer and require a trip through the ground floor.
  const queue = [{ x: startX, y: startY, layer, cost: 0, path: [] }];
  const costs = new Map();
  let best = Infinity, result = [];
  while (queue.length) {
    queue.sort((a, b) => b.cost - a.cost);
    const node = queue.pop();
    if (node.cost >= best || node.cost > (costs.get(node.key) ?? Infinity)) continue;
    if (node.layer === goalLayer) {
      const leg = direct(node.x, node.y, goalX, goalY, goalLayer);
      const cost = node.cost + routeLength(node.x, node.y, leg);
      if (leg.length && cost < best) { best = cost; result = [...node.path, ...leg]; }
    }
    for (const p of map.floorPortals || []) {
      const side = passageFrom(p, node.layer);
      if (!side || node.arrived === p.id) continue;
      const key = p.id + ':' + side.targetLayer;
      const bound = node.cost + Math.hypot(node.x - side.x, node.y - side.y) +
        Math.hypot(side.destX - side.x, side.destY - side.y);
      if (bound >= best || bound >= (costs.get(key) ?? Infinity)) continue;
      const leg = direct(node.x, node.y, side.x, side.y, node.layer);
      if (!leg.length) continue;
      const cost = node.cost + routeLength(node.x, node.y, leg) + Math.hypot(side.destX - side.x, side.destY - side.y);
      if (cost >= (costs.get(key) ?? Infinity)) continue;
      costs.set(key, cost);
      queue.push({ key, cost, x: side.destX, y: side.destY, layer: side.targetLayer, arrived: p.id,
        path: [...node.path, ...leg, { ...side, portalId: p.id }] });
    }
  }
  return result;
}

function findFloorPath(map, startX, startY, goalX, goalY, bodyRadius, layer) {
  const ts = map.tileSize;
  const cols = map.cols;
  const rows = map.rows;
  const clear = getMapClearanceGrid(map, layer);

  const safeStart = findNearestWalkablePoint(map, startX, startY, bodyRadius, { layer });
  const safeGoal = findNearestWalkablePoint(map, goalX, goalY, bodyRadius, { layer });
  if (!safeStart || !safeGoal) return [];

  const sx = safeStart.tx;
  const sy = safeStart.ty;
  const gx = safeGoal.tx;
  const gy = safeGoal.ty;

  if (sx === gx && sy === gy) {
    return [{ x: safeGoal.x, y: safeGoal.y, layer }];
  }

  if (hasBodyClearLine(map, startX, startY, safeGoal.x, safeGoal.y, bodyRadius + 1.0, layer)) {
    return [{ x: safeGoal.x, y: safeGoal.y, layer }];
  }

  const total = cols * rows;
  const gScore = new Float32Array(total);
  gScore.fill(1e9);
  const closed = new Uint8Array(total);
  const parent = new Int32Array(total);
  parent.fill(-1);

  const startIdx = sy * cols + sx;
  const goalIdx = gy * cols + gx;

  gScore[startIdx] = 0;
  const open = new MinHeap();
  open.push(startIdx, Math.hypot(gx - sx, gy - sy));

  let found = false;
  while (open.size > 0) {
    const cur = open.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;

    if (cur === goalIdx) {
      found = true;
      break;
    }

    const cx = cur % cols;
    const cy = (cur - cx) / cols;
    const curG = gScore[cur];

    for (let i = 0; i < ASTAR_DIRS.length; i += 1) {
      const [dx, dy, baseCost, isDiag] = ASTAR_DIRS[i];
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const nIdx = ny * cols + nx;
      if (closed[nIdx]) continue;
      const nClear = clear[nIdx];
      if (nClear === 0) continue;

      if (isDiag) {
        if (clear[cy * cols + nx] === 0 || clear[ny * cols + cx] === 0) continue;
      }

      const kind = getTileKind(map, nx, ny, layer, null);
      const interactCost = kind === 3 ? 1.35 : (kind === 4 || kind === 5) ? 2.1 : 1.0;
      const wallPenalty = nClear >= 2 ? 1.0 : 2.6;
      const tentG = curG + baseCost * wallPenalty * interactCost;
      if (tentG < gScore[nIdx]) {
        gScore[nIdx] = tentG;
        parent[nIdx] = cur;
        const h = Math.hypot(gx - nx, gy - ny);
        open.push(nIdx, tentG + h);
      }
    }
  }

  if (!found) {
    return [];
  }

  const rawPath = [];
  let trace = goalIdx;
  while (trace !== -1 && trace !== startIdx) {
    const tx = trace % cols;
    const ty = (trace - tx) / cols;
    rawPath.push({
      x: (tx + 0.5) * ts,
      y: (ty + 0.5) * ts,
      layer,
    });
    trace = parent[trace];
  }
  rawPath.reverse();
  if (rawPath.length > 0 && !circleHitsSolid(map, safeGoal.x, safeGoal.y, bodyRadius, layer)) {
    rawPath[rawPath.length - 1] = { x: safeGoal.x, y: safeGoal.y, layer };
  }

  return smoothPath(map, startX, startY, rawPath, bodyRadius, layer);
}
