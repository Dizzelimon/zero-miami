import { MATCH_CONFIG, SOLID_TILE_NAMES } from './config.js';

const COLS = 56;
const ROWS = 52;
const TS = MATCH_CONFIG.tileSize; // 32 -> 1792 x 1664

function createGrid(fill) {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(fill));
}

function carveRect(wall, floor, x1, y1, x2, y2, floorTile = 'sandstone_paving') {
  for (let y = y1; y <= y2; y += 1) {
    for (let x = x1; x <= x2; x += 1) {
      if (x <= 0 || y <= 0 || x >= COLS - 1 || y >= ROWS - 1) continue;
      wall[y][x] = null;
      floor[y][x] = floorTile;
    }
  }
}

function buildMirageMap() {
  const floor = createGrid('sandstone_paving');
  const wall = createGrid('stucco_wall');
  const prop = createGrid(null);
  const decal = createGrid(null);
  const zones = createGrid('sand');

  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      if (x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1) {
        wall[y][x] = 'limestone_wall';
      } else if ((x + y) % 6 === 0) {
        wall[y][x] = 'chipped_stucco';
      }
    }
  }

  // 1. T Spawn (East)
  carveRect(wall, floor, 44, 16, 53, 33, 'sandstone_paving');
  // 2. A Main / A Ramp (T Spawn -> South -> West into A Site)
  carveRect(wall, floor, 42, 33, 47, 41, 'limestone_slabs');
  carveRect(wall, floor, 30, 35, 44, 41, 'limestone_slabs'); // A Ramp
  // 3. Palace (South flank into A Site)
  carveRect(wall, floor, 43, 41, 47, 49, 'brick_paving');
  carveRect(wall, floor, 28, 44, 45, 49, 'brick_paving');
  // 4. A Site (South-West-Center)
  carveRect(wall, floor, 16, 33, 31, 47, 'sandstone_paving');
  // 5. CT Spawn (West) & Ticket Booth -> A Site
  carveRect(wall, floor, 4, 28, 15, 43, 'limestone_slabs');
  carveRect(wall, floor, 13, 38, 17, 43, 'limestone_slabs'); // Ticket to A
  // 6. Jungle & Stairs (A Site <-> Window/Mid) & Connector
  carveRect(wall, floor, 14, 24, 20, 34, 'plaster_floor'); // Jungle / Stairs
  carveRect(wall, floor, 23, 25, 27, 34, 'plaster_floor'); // Connector
  // 7. Top Mid & Mid
  carveRect(wall, floor, 36, 18, 45, 25, 'sandstone_paving'); // Top Mid
  carveRect(wall, floor, 22, 17, 37, 26, 'sandstone_paving'); // Mid
  // 8. Window (Sniper's Nest) between Mid (x=22) and Jungle (x=19)
  carveRect(wall, floor, 18, 20, 23, 23, 'plaster_floor');
  // 9. Catwalk / Short (Mid -> North -> West -> B Arches)
  carveRect(wall, floor, 25, 11, 29, 18, 'brick_paving');
  carveRect(wall, floor, 15, 11, 28, 15, 'brick_paving');
  // 10. Underpass (Mid North-East -> Underpass -> B Apartments)
  carveRect(wall, floor, 32, 9, 36, 19, 'plaster_floor');
  carveRect(wall, floor, 28, 6, 35, 10, 'plaster_floor');
  // 11. T Apartments -> B Apartments -> Van -> B Site
  carveRect(wall, floor, 43, 5, 49, 17, 'plaster_floor');
  carveRect(wall, floor, 16, 4, 46, 9, 'plaster_floor'); // B Apps
  carveRect(wall, floor, 13, 6, 17, 11, 'sandstone_paving'); // Van exit
  // 12. B Site (North-West) & Market/Kitchen -> CT Spawn
  carveRect(wall, floor, 4, 5, 16, 17, 'sandstone_paving');
  carveRect(wall, floor, 4, 17, 11, 29, 'plaster_floor'); // Market -> CT

  // Tactical Mirage cover props
  // A Site (Tetris, Triple, Firebox, Default)
  prop[38][30] = 'wood_crate';
  prop[39][22] = 'wood_crate';
  prop[40][22] = 'wood_crate';
  prop[44][20] = 'metal_crate';
  prop[41][15] = 'supply_case'; // Ticket booth cover
  // Mid boxes
  prop[21][31] = 'wood_crate';
  prop[23][26] = 'wood_crate';
  // B Site (Van, Pillar, Bench)
  prop[9][14] = 'metal_crate';
  prop[12][9] = 'wood_crate';
  prop[7][5] = 'sandbag_barrier';
  prop[19][8] = 'wood_crate'; // Market counter
  // T Spawn / Palace / Apps flavor
  prop[20][47] = 'clay_pot';
  prop[46][36] = 'wine_awning';
  prop[7][28] = 'teal_awning';

  // Decals
  decal[41][25] = 'site_a';
  decal[10][10] = 'site_b';
  decal[24][48] = 'spawn_t';
  decal[35][8] = 'spawn_ct';
  decal[37][38] = 'painted_arrow';
  decal[7][22] = 'painted_arrow';
  decal[21][38] = 'painted_arrow';

  const solid = createGrid(false);
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      if (wall[y][x] && SOLID_TILE_NAMES.has(wall[y][x])) solid[y][x] = true;
      if (prop[y][x] && SOLID_TILE_NAMES.has(prop[y][x])) solid[y][x] = true;
    }
  }

  const callouts = [
    { name: 'A Site', x1: 16, y1: 33, x2: 31, y2: 47 },
    { name: 'A Ramp', x1: 30, y1: 33, x2: 47, y2: 41 },
    { name: 'Palace', x1: 28, y1: 41, x2: 47, y2: 49 },
    { name: 'CT Spawn / Ticket', x1: 4, y1: 28, x2: 17, y2: 43 },
    { name: 'Jungle / Stairs', x1: 14, y1: 24, x2: 20, y2: 34 },
    { name: 'Connector', x1: 23, y1: 25, x2: 27, y2: 34 },
    { name: 'Window', x1: 18, y1: 20, x2: 23, y2: 23 },
    { name: 'Mid', x1: 22, y1: 17, x2: 37, y2: 26 },
    { name: 'Top Mid', x1: 36, y1: 18, x2: 45, y2: 25 },
    { name: 'Catwalk / Short', x1: 15, y1: 11, x2: 29, y2: 18 },
    { name: 'Underpass', x1: 28, y1: 9, x2: 36, y2: 19 },
    { name: 'B Apartments', x1: 16, y1: 4, x2: 49, y2: 17 },
    { name: 'B Site', x1: 4, y1: 5, x2: 16, y2: 17 },
    { name: 'Market / Kitchen', x1: 4, y1: 17, x2: 11, y2: 29 },
    { name: 'T Spawn', x1: 44, y1: 16, x2: 53, y2: 33 },
  ];

  const tSpawns = [
    { x: 48.5 * TS, y: 24.5 * TS, angle: Math.PI },
    { x: 49.5 * TS, y: 21.5 * TS, angle: Math.PI },
    { x: 49.5 * TS, y: 27.5 * TS, angle: Math.PI },
    { x: 47.0 * TS, y: 19.5 * TS, angle: Math.PI },
    { x: 47.0 * TS, y: 29.5 * TS, angle: Math.PI },
  ];

  const ctSpawns = [
    { x: 8.5 * TS, y: 35.5 * TS, angle: 0 },
    { x: 7.0 * TS, y: 32.5 * TS, angle: 0 },
    { x: 10.0 * TS, y: 38.5 * TS, angle: 0 },
    { x: 6.5 * TS, y: 30.0 * TS, angle: -Math.PI / 2 },
    { x: 11.5 * TS, y: 39.5 * TS, angle: 0 },
  ];

  return {
    id: 'de_mirage',
    name: 'Mirage',
    themeTint: 'rgba(218, 165, 118, 0.08)',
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
        label: 'A Site (Mirage)',
        x: 24.5 * TS,
        y: 41.0 * TS,
        radius: 92,
      },
      {
        id: 'B',
        label: 'B Site (Mirage)',
        x: 10.5 * TS,
        y: 10.5 * TS,
        radius: 92,
      },
    ],
    attackRoutes: {
      A: [
        [
          { x: 44.5 * TS, y: 37.5 * TS },
          { x: 33.5 * TS, y: 38.0 * TS },
          { x: 24.5 * TS, y: 41.0 * TS },
        ],
        [
          { x: 44.5 * TS, y: 46.5 * TS },
          { x: 33.0 * TS, y: 46.5 * TS },
          { x: 24.5 * TS, y: 41.0 * TS },
        ],
      ],
      B: [
        [
          { x: 45.5 * TS, y: 11.5 * TS },
          { x: 30.0 * TS, y: 6.5 * TS },
          { x: 15.0 * TS, y: 8.5 * TS },
          { x: 10.5 * TS, y: 10.5 * TS },
        ],
      ],
    },
    ctPatrols: [
      [{ x: 24.5 * TS, y: 36.5 * TS }, { x: 29.0 * TS, y: 38.0 * TS }, { x: 18.0 * TS, y: 40.0 * TS }],
      [{ x: 17.5 * TS, y: 30.0 * TS }, { x: 25.0 * TS, y: 29.0 * TS }, { x: 20.0 * TS, y: 35.0 * TS }],
      [{ x: 20.5 * TS, y: 21.5 * TS }, { x: 24.5 * TS, y: 16.0 * TS }, { x: 17.5 * TS, y: 24.0 * TS }],
      [{ x: 10.5 * TS, y: 13.5 * TS }, { x: 14.5 * TS, y: 11.5 * TS }, { x: 8.0 * TS, y: 20.0 * TS }],
      [{ x: 8.5 * TS, y: 8.5 * TS }, { x: 13.5 * TS, y: 8.5 * TS }, { x: 7.5 * TS, y: 15.0 * TS }],
    ],
    tPatrols: [
      [{ x: 41.0 * TS, y: 38.0 * TS }, { x: 31.0 * TS, y: 38.0 * TS }, { x: 24.5 * TS, y: 41.0 * TS }],
      [{ x: 44.5 * TS, y: 46.5 * TS }, { x: 33.0 * TS, y: 46.5 * TS }, { x: 25.5 * TS, y: 44.0 * TS }],
      [{ x: 36.0 * TS, y: 21.5 * TS }, { x: 27.0 * TS, y: 21.5 * TS }, { x: 25.0 * TS, y: 28.0 * TS }],
      [{ x: 33.0 * TS, y: 6.5 * TS }, { x: 19.0 * TS, y: 6.5 * TS }, { x: 10.5 * TS, y: 10.5 * TS }],
      [{ x: 38.0 * TS, y: 6.5 * TS }, { x: 26.0 * TS, y: 13.0 * TS }, { x: 14.0 * TS, y: 12.0 * TS }],
    ],
  };
}

export const MAP_MIRAGE = buildMirageMap();
