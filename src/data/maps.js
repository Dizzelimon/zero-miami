import { NAV_EDITS, NAV_SLOPES } from './cs2Navigation.js';
import { buildPassages } from './floorPassages.js';
import { CS2_MAPS_RAW } from './cs2MapsData.js';

// Tile kinds:
// 0 = floor ('.')
// 1 = solid stone/masonry wall ('#')
// 2 = solid wooden crate/cover ('C') - rifles wallbang 0.45x, grenades fly OVER
// 3 = interactive door ('D') - openable/kickable, penetrable while closed
// 4 = breakable glass ('G') - transparent to LOS, shatters on impact
// 5 = breakable vent/grate ('V') - shatters on impact into shortcut
// 6 = walkable stairs/ramp ('S')
// 7 = half-cover / low barricade ('H') - blocks movement, bullets & LOS pass OVER!
export const TILE_FROM_CHAR = {
  '.': 0,
  '#': 1,
  C: 2,
  D: 3,
  G: 4,
  V: 5,
  S: 6,
  H: 7,
};

export const CHAR_FROM_TILE = ['.', '#', 'C', 'D', 'G', 'V', 'S', 'H'];

const MAP_OVERRIDE_STORAGE_KEY = 'zero_miami_map_overrides_v3';

function decodeGridRows(gridRows) {
  if (!gridRows) return null;
  return gridRows.map((row) =>
    Array.from(row, (ch) => TILE_FROM_CHAR[ch] ?? 1)
  );
}

export function encodeGridRows(tiles) {
  if (!tiles) return null;
  return tiles.map((row) => row.map((v) => CHAR_FROM_TILE[v] || '#').join(''));
}

function rebuildDoorsFromTiles(map) {
  const doors = [];
  const ts = map.tileSize;
  const scanLayer = (grid, layer) => {
    if (!grid) return;
    for (let y = 1; y < map.rows - 1; y += 1) {
      for (let x = 1; x < map.cols - 1; x += 1) {
        if (grid[y][x] === 3) {
          const wallHoriz = (grid[y][x - 1] === 1 || grid[y][x + 1] === 1);
          doors.push({
            id: `door_${layer}_${x}_${y}`,
            tx: x,
            ty: y,
            x: (x + 0.5) * ts,
            y: (y + 0.5) * ts,
            layer,
            orientation: wallHoriz ? 'h' : 'v',
            material: map.surface === 'metal' ? 'metal' : 'wood',
          });
        }
      }
    }
  };
  scanLayer(map.tiles, 0);
  if (map.hasLowerLayer && map.lowerTiles) {
    scanLayer(map.lowerTiles, 1);
  }
  return doors;
}

function expandMap(raw) {
  const tiles = decodeGridRows(raw.gridRows);
  const edits = NAV_EDITS[raw.id];
  const lowerTiles = decodeGridRows(raw.lowerGridRows) ||
    (edits?.[1].length ? Array.from({ length: raw.rows }, () => Array(raw.cols).fill(1)) : null);
  const grids = [tiles, lowerTiles];
  for (const [layer, spans] of (edits || []).entries()) {
    for (const [x, y, chars] of spans) {
      for (let i = 0; i < chars.length; i++) grids[layer][y][x + i] = TILE_FROM_CHAR[chars[i]];
    }
  }
  const floorPortals = buildPassages(raw, grids);
  const solid = tiles.map((row) => row.map((v) => (v === 1 || v === 2 || v === 7 ? v : 0)));
  return {
    ...raw,
    floorPortals,
    slopes: NAV_SLOPES[raw.id],
    hasLowerLayer: Boolean(lowerTiles),
    gridRows: encodeGridRows(tiles),
    lowerGridRows: encodeGridRows(lowerTiles),
    tiles,
    lowerTiles,
    solid,
    editVersion: 0,
  };
}

export const MAP_LIST = CS2_MAPS_RAW.map(expandMap);

export const MAPS = Object.fromEntries(MAP_LIST.map((m) => [m.id, m]));

const ORIGINAL_RAW_BY_ID = Object.fromEntries(CS2_MAPS_RAW.map((r) => [r.id, r]));

export function getMapById(mapId) {
  return MAPS[mapId] || MAPS.de_mirage || MAP_LIST[0];
}

export function serializeMapOverride(map) {
  return {
    id: map.id,
    gridRows: encodeGridRows(map.tiles),
    lowerGridRows: map.lowerTiles ? encodeGridRows(map.lowerTiles) : null,
    tSpawns: (map.tSpawns || []).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), layer: p.layer || 0 })),
    ctSpawns: (map.ctSpawns || []).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), layer: p.layer || 0 })),
    sites: (map.sites || []).map((s) => ({ ...s, x: Math.round(s.x), y: Math.round(s.y) })),
    floorPortals: (map.floorPortals || []).map((fp) => ({ ...fp })),
  };
}

function getBrowserStorage() {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage || null;
  } catch {
    return null;
  }
}

export function applyCustomMapOverride(mapId, override, { persist = true } = {}) {
  const map = MAPS[mapId];
  if (!map || !override) return false;
  if (Array.isArray(override.gridRows) && override.gridRows.length === map.rows) {
    map.gridRows = override.gridRows.slice();
    map.tiles = decodeGridRows(map.gridRows);
    map.solid = map.tiles.map((row) => row.map((v) => (v === 1 || v === 2 || v === 7 ? v : 0)));
  }
  if (Array.isArray(override.lowerGridRows) && override.lowerGridRows.length === map.rows) {
    map.lowerGridRows = override.lowerGridRows.slice();
    map.lowerTiles = decodeGridRows(map.lowerGridRows);
    map.hasLowerLayer = true;
  }
  if (Array.isArray(override.tSpawns) && override.tSpawns.length >= 1) {
    map.tSpawns = override.tSpawns.map((p) => ({ x: Number(p.x), y: Number(p.y), layer: p.layer || 0 }));
  }
  if (Array.isArray(override.ctSpawns) && override.ctSpawns.length >= 1) {
    map.ctSpawns = override.ctSpawns.map((p) => ({ x: Number(p.x), y: Number(p.y), layer: p.layer || 0 }));
  }
  if (Array.isArray(override.sites) && override.sites.length >= 1) {
    map.sites = override.sites.map((s) => ({ ...s, x: Number(s.x), y: Number(s.y), layer: s.layer || 0 }));
  }
  if (Array.isArray(override.floorPortals)) {
    map.floorPortals = override.floorPortals.map((fp) => ({ ...fp }));
  }
  map.doors = rebuildDoorsFromTiles(map);
  map.editVersion = (map.editVersion || 0) + 1;
  map._customEdited = true;

  const storage = persist ? getBrowserStorage() : null;
  if (storage) {
    try {
      const all = JSON.parse(storage.getItem(MAP_OVERRIDE_STORAGE_KEY) || '{}');
      all[mapId] = serializeMapOverride(map);
      storage.setItem(MAP_OVERRIDE_STORAGE_KEY, JSON.stringify(all));
    } catch {
      // Ignore storage errors
    }
  }
  return true;
}

export function resetCustomMapOverride(mapId) {
  const raw = ORIGINAL_RAW_BY_ID[mapId];
  const map = MAPS[mapId];
  if (!raw || !map) return false;
  const fresh = expandMap(raw);
  Object.assign(map, fresh, { editVersion: (map.editVersion || 0) + 1 });
  map._customEdited = false;
  const storage = getBrowserStorage();
  if (storage) {
    try {
      const all = JSON.parse(storage.getItem(MAP_OVERRIDE_STORAGE_KEY) || '{}');
      delete all[mapId];
      storage.setItem(MAP_OVERRIDE_STORAGE_KEY, JSON.stringify(all));
    } catch {
      // Ignore
    }
  }
  return true;
}

export function loadSavedMapOverrides() {
  const storage = getBrowserStorage();
  if (!storage) return 0;
  try {
    const all = JSON.parse(storage.getItem(MAP_OVERRIDE_STORAGE_KEY) || '{}');
    let count = 0;
    for (const [mapId, ov] of Object.entries(all)) {
      if (applyCustomMapOverride(mapId, ov, { persist: false })) count += 1;
    }
    return count;
  } catch {
    return 0;
  }
}

export function getCalloutAt(map, x, y, layer = 0) {
  if (!map || !map.callouts) return '';
  const tx = Math.floor(x / map.tileSize);
  const ty = Math.floor(y / map.tileSize);
  if (layer === 1 && map.id === 'de_mirage' && tx >= 78) return 'Паласы';
  if (layer === 1 && map.id === 'de_inferno') return 'Апартаменты';
  for (const c of map.callouts) {
    if (c.layer !== undefined && c.layer !== layer) continue;
    if (c.layer !== undefined && tx >= c.x1 && tx <= c.x2 && ty >= c.y1 && ty <= c.y2) {
      return c.name;
    }
  }
  for (const c of map.callouts) {
    if (c.layer !== undefined && c.layer !== layer) continue;
    if (tx >= c.x1 && tx <= c.x2 && ty >= c.y1 && ty <= c.y2) {
      return c.name;
    }
  }
  return map.name;
}

export function getSurfaceAt(map, x, y, layer = 0) {
  if (!map) return 'concrete';
  const grid = layer === 1 && map.lowerTiles ? map.lowerTiles : map.tiles;
  const tx = Math.floor(x / map.tileSize);
  const ty = Math.floor(y / map.tileSize);
  const kind = grid && grid[ty] ? grid[ty][tx] : 0;
  if (kind === 6) return map.surface === 'metal' ? 'metal' : 'wood';
  if (layer === 1) return map.id === 'de_nuke' ? 'metal' : 'concrete';
  return map.surface || 'concrete';
}
