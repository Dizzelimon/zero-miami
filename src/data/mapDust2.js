import { MATCH_CONFIG, SOLID_TILE_NAMES } from './config.js';

const COLS = 56;
const ROWS = 52;
const TS = MATCH_CONFIG.tileSize; // 32 -> 1792 x 1664

function createGrid(fill) {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(fill));
}

function carveRect(wall, floor, x1, y1, x2, y2, floorTile = 'sand') {
  for (let y = y1; y <= y2; y += 1) {
    for (let x = x1; x <= x2; x += 1) {
      if (x <= 0 || y <= 0 || x >= COLS - 1 || y >= ROWS - 1) continue;
      wall[y][x] = null;
      floor[y][x] = floorTile;
    }
  }
}

function buildDust2Map() {
  const floor = createGrid('sand');
  const wall = createGrid('adobe_wall');
  const prop = createGrid(null);
  const decal = createGrid(null);
  const zones = createGrid('sand');

  // Outer stone border
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      if (x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1) {
        wall[y][x] = 'stacked_sandstone';
      } else if ((x + y) % 7 === 0) {
        wall[y][x] = 'stacked_sandstone';
      }
    }
  }

  // 1. T Spawn (South)
  carveRect(wall, floor, 16, 42, 36, 49, 'sand');
  // 2. Outside Tunnels -> Upper Tunnels -> B Site
  carveRect(wall, floor, 5, 38, 17, 46, 'sand_tracks');
  carveRect(wall, floor, 3, 24, 11, 41, 'limestone_slabs');
  carveRect(wall, floor, 5, 19, 10, 25, 'limestone_slabs'); // B Tunnels exit
  // 3. Lower Tunnels (Upper Tunnels -> Mid)
  carveRect(wall, floor, 11, 27, 24, 31, 'limestone_slabs');
  // 4. B Site (NW)
  carveRect(wall, floor, 3, 5, 16, 20, 'sandstone_paving');
  // B Doors & B Window into CT Mid
  carveRect(wall, floor, 16, 13, 19, 15, 'sandstone_paving'); // B Doors
  carveRect(wall, floor, 16, 8, 19, 9, 'sandstone_paving');   // B Window
  // 5. Suicide & Top Mid & Mid
  carveRect(wall, floor, 25, 36, 28, 42, 'sand_tracks');
  carveRect(wall, floor, 23, 19, 29, 36, 'sandstone_paving');
  // Mid Doors sniper gap (x=25..26 open)
  carveRect(wall, floor, 25, 17, 26, 19, 'sandstone_paving');
  // 6. CT Mid & CT Spawn
  carveRect(wall, floor, 18, 11, 29, 18, 'sandstone_paving');
  carveRect(wall, floor, 28, 5, 38, 12, 'limestone_slabs');
  // 7. Catwalk / Short A (Mid -> Short -> A Site)
  carveRect(wall, floor, 29, 23, 42, 27, 'sandstone_paving');
  carveRect(wall, floor, 38, 13, 42, 26, 'limestone_slabs');
  carveRect(wall, floor, 41, 12, 44, 14, 'limestone_slabs');
  // 8. Outside Long -> Long Doors -> Long A -> A Cross / A Ramp
  carveRect(wall, floor, 35, 39, 46, 47, 'sand');
  carveRect(wall, floor, 43, 35, 48, 40, 'plaster_floor'); // Long Doors room
  carveRect(wall, floor, 45, 33, 47, 36, 'sand');          // Long Doors exit
  carveRect(wall, floor, 46, 14, 53, 34, 'dune');          // Long A & Pit
  carveRect(wall, floor, 38, 10, 52, 15, 'sandstone_paving'); // A Cross / Ramp
  // 9. A Site (NE)
  carveRect(wall, floor, 42, 4, 52, 14, 'limestone_slabs');
  carveRect(wall, floor, 37, 7, 43, 11, 'sandstone_paving'); // CT to A Cross

  // Tactical CS2 Dust 2 cover props
  // B Site crates & car
  prop[9][8] = 'wood_crate';
  prop[10][8] = 'wood_crate';
  prop[12][11] = 'wood_crate';
  prop[14][5] = 'blue_barrel';
  // Mid Xbox & CT Mid cover
  prop[23][26] = 'wood_crate';
  prop[15][22] = 'wood_crate';
  // Short / Catwalk box
  prop[20][40] = 'wood_crate';
  // Long A Pit & Car cover
  prop[30][49] = 'sandbag_barrier';
  prop[19][52] = 'blue_barrel';
  prop[21][47] = 'wood_crate';
  // A Site boxes (Triple / Default)
  prop[8][46] = 'wood_crate';
  prop[9][46] = 'wood_crate';
  prop[8][45] = 'wood_crate';
  prop[11][49] = 'metal_crate';
  // T Spawn / Suicide cover
  prop[44][21] = 'wood_crate';
  prop[44][31] = 'wood_crate';

  // Decals
  decal[7][47] = 'site_a';
  decal[11][9] = 'site_b';
  decal[46][26] = 'spawn_t';
  decal[8][33] = 'spawn_ct';
  decal[25][30] = 'painted_arrow';
  decal[35][46] = 'painted_arrow';
  decal[21][7] = 'painted_arrow';

  const solid = createGrid(false);
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      if (wall[y][x] && SOLID_TILE_NAMES.has(wall[y][x])) solid[y][x] = true;
      if (prop[y][x] && SOLID_TILE_NAMES.has(prop[y][x])) solid[y][x] = true;
    }
  }

  const callouts = [
    { name: 'A Site', x1: 42, y1: 4, x2: 52, y2: 14 },
    { name: 'A Ramp / Cross', x1: 38, y1: 10, x2: 52, y2: 15 },
    { name: 'Long A / Pit', x1: 46, y1: 15, x2: 53, y2: 34 },
    { name: 'Long Doors', x1: 43, y1: 33, x2: 48, y2: 40 },
    { name: 'Outside Long', x1: 35, y1: 39, x2: 46, y2: 47 },
    { name: 'Catwalk / Short', x1: 29, y1: 12, x2: 44, y2: 27 },
    { name: 'CT Spawn', x1: 28, y1: 5, x2: 38, y2: 12 },
    { name: 'CT Mid', x1: 18, y1: 11, x2: 29, y2: 18 },
    { name: 'Mid Doors', x1: 23, y1: 17, x2: 29, y2: 20 },
    { name: 'Mid', x1: 23, y1: 20, x2: 29, y2: 36 },
    { name: 'Suicide', x1: 25, y1: 36, x2: 28, y2: 42 },
    { name: 'Lower Tunnels', x1: 11, y1: 27, x2: 24, y2: 31 },
    { name: 'Upper Tunnels', x1: 3, y1: 19, x2: 11, y2: 41 },
    { name: 'Outside Tunnels', x1: 5, y1: 38, x2: 17, y2: 46 },
    { name: 'B Site', x1: 3, y1: 5, x2: 16, y2: 20 },
    { name: 'T Spawn', x1: 16, y1: 42, x2: 36, y2: 49 },
  ];

  const tSpawns = [
    { x: 26.5 * TS, y: 46.5 * TS, angle: -Math.PI / 2 },
    { x: 23.5 * TS, y: 46.5 * TS, angle: -Math.PI / 2 },
    { x: 29.5 * TS, y: 46.5 * TS, angle: -Math.PI / 2 },
    { x: 20.5 * TS, y: 45.5 * TS, angle: -Math.PI / 2 },
    { x: 32.5 * TS, y: 45.5 * TS, angle: -Math.PI / 2 },
  ];

  const ctSpawns = [
    { x: 33.5 * TS, y: 8.5 * TS, angle: Math.PI / 2 },
    { x: 31.0 * TS, y: 8.5 * TS, angle: Math.PI / 2 },
    { x: 35.5 * TS, y: 8.5 * TS, angle: Math.PI / 2 },
    { x: 29.5 * TS, y: 10.0 * TS, angle: Math.PI },
    { x: 36.5 * TS, y: 10.0 * TS, angle: 0 },
  ];

  return {
    id: 'de_dust2',
    name: 'Dust II',
    themeTint: 'rgba(220, 178, 108, 0.08)',
    cols: COLS,
    rows: ROWS,
    tileSize: TS,
    width: COLS * TS,
    height: ROWS * TS,
    floor,
    wall,
    prop,
    decal,
    zones,
    solid,
    callouts,
    playerSpawn: tSpawns[0],
    tSpawns,
    ctSpawns,
    sites: [
      {
        id: 'A',
        label: 'A Site (Dust II)',
        x: 47.5 * TS,
        y: 8.5 * TS,
        radius: 92,
      },
      {
        id: 'B',
        label: 'B Site (Dust II)',
        x: 9.5 * TS,
        y: 11.5 * TS,
        radius: 92,
      },
    ],
    // Routes used by T bots to attack A or B naturally
    attackRoutes: {
      A: [
        [
          { x: 40.5 * TS, y: 43.5 * TS },
          { x: 46.0 * TS, y: 36.5 * TS },
          { x: 49.5 * TS, y: 24.5 * TS },
          { x: 47.5 * TS, y: 8.5 * TS },
        ],
        [
          { x: 26.5 * TS, y: 33.0 * TS },
          { x: 34.5 * TS, y: 25.0 * TS },
          { x: 40.5 * TS, y: 15.0 * TS },
          { x: 47.5 * TS, y: 8.5 * TS },
        ],
      ],
      B: [
        [
          { x: 11.5 * TS, y: 43.0 * TS },
          { x: 7.5 * TS, y: 33.0 * TS },
          { x: 7.5 * TS, y: 21.5 * TS },
          { x: 9.5 * TS, y: 11.5 * TS },
        ],
      ],
    },
    ctPatrols: [
      [{ x: 47.5 * TS, y: 12.0 * TS }, { x: 49.5 * TS, y: 22.0 * TS }, { x: 44.5 * TS, y: 10.0 * TS }],
      [{ x: 41.0 * TS, y: 14.0 * TS }, { x: 40.0 * TS, y: 22.0 * TS }, { x: 46.0 * TS, y: 11.0 * TS }],
      [{ x: 24.5 * TS, y: 15.0 * TS }, { x: 26.5 * TS, y: 17.5 * TS }, { x: 21.5 * TS, y: 14.0 * TS }],
      [{ x: 11.5 * TS, y: 14.0 * TS }, { x: 7.5 * TS, y: 16.5 * TS }, { x: 14.0 * TS, y: 10.0 * TS }],
      [{ x: 8.5 * TS, y: 8.5 * TS }, { x: 15.0 * TS, y: 13.5 * TS }, { x: 6.5 * TS, y: 14.0 * TS }],
    ],
    tPatrols: [
      [{ x: 44.0 * TS, y: 38.0 * TS }, { x: 49.0 * TS, y: 26.0 * TS }, { x: 47.5 * TS, y: 10.0 * TS }],
      [{ x: 26.5 * TS, y: 31.0 * TS }, { x: 35.0 * TS, y: 25.0 * TS }, { x: 40.5 * TS, y: 14.0 * TS }],
      [{ x: 26.0 * TS, y: 25.0 * TS }, { x: 17.0 * TS, y: 29.0 * TS }, { x: 25.5 * TS, y: 19.5 * TS }],
      [{ x: 8.0 * TS, y: 36.0 * TS }, { x: 7.5 * TS, y: 22.0 * TS }, { x: 9.5 * TS, y: 12.0 * TS }],
      [{ x: 10.0 * TS, y: 42.0 * TS }, { x: 7.5 * TS, y: 27.0 * TS }, { x: 12.5 * TS, y: 15.0 * TS }],
    ],
  };
}

export const MAP_DUST2 = buildDust2Map();
