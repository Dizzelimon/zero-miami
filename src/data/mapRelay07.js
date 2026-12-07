import { MATCH_CONFIG, SOLID_TILE_NAMES } from './config.js';

const COLS = MATCH_CONFIG.mapCols; // 36
const ROWS = MATCH_CONFIG.mapRows; // 22
const TS = MATCH_CONFIG.tileSize;  // 32

function createEmptyGrid(fillValue) {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(fillValue));
}

function buildRelay07Map() {
  const floor = createEmptyGrid('concrete_floor');
  const wall = createEmptyGrid(null);
  const prop = createEmptyGrid(null);
  const decal = createEmptyGrid(null);
  const zones = createEmptyGrid('control');

  // 1. Zone lighting & themed floor tiles
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      if (x >= 10 && y <= 7) {
        zones[y][x] = 'north';
        floor[y][x] = (x + y) % 5 === 0 ? 'concrete_floor' : 'limestone_slabs';
      } else if (x >= 10 && y >= 14) {
        zones[y][x] = 'south';
        floor[y][x] = (x % 3 === 0 && y % 2 === 0) ? 'drain' : 'metal_floor';
      } else {
        zones[y][x] = 'control';
        floor[y][x] = x <= 8 ? 'concrete_floor' : 'metal_floor';
      }
    }
  }

  // 2. Outer perimeter walls
  for (let x = 0; x < COLS; x += 1) {
    wall[0][x] = 'concrete_wall';
    wall[ROWS - 1][x] = 'dark_stone_wall';
  }
  for (let y = 0; y < ROWS; y += 1) {
    wall[y][0] = 'concrete_wall';
    wall[y][COLS - 1] = 'concrete_wall';
  }

  // 3. West Control Room bulkhead (x = 9) with 3 wide doorways
  // North exit: y = 3..5, Mid exit: y = 9..12, South exit: y = 16..18
  for (let y = 1; y < ROWS - 1; y += 1) {
    const isDoor =
      (y >= 3 && y <= 5) ||
      (y >= 9 && y <= 12) ||
      (y >= 16 && y <= 18);
    if (!isDoor) {
      wall[y][9] = y >= 14 ? 'dark_stone_wall' : 'concrete_wall';
    }
  }

  // 4. North Gallery separator (y = 7, x = 10..34)
  // Openings to Mid/East: x = 16..18, x = 25..27, x = 32..33
  for (let x = 10; x < COLS - 1; x += 1) {
    const isOpen =
      (x >= 16 && x <= 18) ||
      (x >= 25 && x <= 27) ||
      (x >= 32 && x <= 33);
    if (!isOpen) {
      wall[7][x] = 'concrete_wall';
    }
  }

  // 5. South Technical Channel separator (y = 14, x = 10..34)
  // Openings to Mid/East: x = 16..18, x = 25..27, x = 32..33
  for (let x = 10; x < COLS - 1; x += 1) {
    const isOpen =
      (x >= 16 && x <= 18) ||
      (x >= 25 && x <= 27) ||
      (x >= 32 && x <= 33);
    if (!isOpen) {
      wall[14][x] = 'dark_stone_wall';
    }
  }

  // 6. East Guard Post separator (x = 28, y = 8..13) with wide doorway at y = 10..12
  for (let y = 8; y <= 13; y += 1) {
    if (y < 10 || y > 12) {
      wall[y][28] = 'sheet_metal';
    }
  }

  // 7. South Technical Channel tactical baffles (min 2 tiles clearance everywhere)
  wall[17][13] = 'sheet_metal';
  wall[18][13] = 'sheet_metal';
  wall[17][20] = 'sheet_metal';
  wall[18][20] = 'sheet_metal';

  // 8. Tactical solid props & cover
  // West Control Room
  prop[8][5] = 'supply_case';
  prop[13][5] = 'supply_case';

  // North Gallery (light cover, open sightlines)
  prop[3][15] = 'metal_crate';
  prop[5][22] = 'metal_crate';
  prop[2][28] = 'blue_barrel';
  prop[2][33] = 'switch_box';

  // Mid Connector (tactical rotation cover)
  prop[10][14] = 'metal_crate';
  prop[11][14] = 'metal_crate';
  prop[10][21] = 'wood_crate';

  // East Guard Post
  prop[10][31] = 'supply_case';

  // South Technical Channel (dense close-quarters cover)
  prop[19][16] = 'red_barrel';
  prop[16][23] = 'wood_crate';
  prop[19][26] = 'sandbag_barrier';
  prop[19][33] = 'switch_box';

  // 9. Non-solid floor decals & environmental storytelling
  decal[11][3] = 'spawn_t';
  decal[10][31] = null;
  decal[11][32] = 'spawn_ct';
  decal[4][30] = 'site_a';
  decal[17][30] = 'site_b';
  decal[4][10] = 'painted_arrow';
  decal[17][10] = 'painted_arrow';
  decal[10][11] = 'coiled_cable';
  decal[12][18] = 'coiled_cable';
  decal[16][15] = 'paper_scraps';
  decal[3][20] = 'ground_crack';
  decal[19][22] = 'loose_rubble';

  // Build unified solid boolean grid
  const solid = createEmptyGrid(false);
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      if (wall[y][x] && SOLID_TILE_NAMES.has(wall[y][x])) {
        solid[y][x] = true;
      }
      if (prop[y][x] && SOLID_TILE_NAMES.has(prop[y][x])) {
        solid[y][x] = true;
      }
    }
  }

  return {
    id: 'relay_07',
    name: 'Ретранслятор 07',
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
    playerSpawn: {
      x: 3.5 * TS,
      y: 11.0 * TS,
      angle: 0,
    },
    sites: [
      {
        id: 'A',
        label: 'Узел A (Северная галерея)',
        x: 30.5 * TS,
        y: 4.0 * TS,
        radius: 68,
        zone: 'north',
      },
      {
        id: 'B',
        label: 'Узел B (Техканал)',
        x: 30.5 * TS,
        y: 17.5 * TS,
        radius: 68,
        zone: 'south',
      },
    ],
    botSpawns: [
      {
        id: 'bot_a',
        role: 'Дозор A',
        variant: 'ct_tide',
        x: 27.5 * TS,
        y: 4.0 * TS,
        angle: Math.PI,
        patrol: [
          { x: 27.5 * TS, y: 4.0 * TS },
          { x: 19.5 * TS, y: 3.5 * TS },
          { x: 31.5 * TS, y: 4.5 * TS },
        ],
      },
      {
        id: 'bot_mid',
        role: 'Центр Mid',
        variant: 'ct_ion',
        x: 18.5 * TS,
        y: 10.5 * TS,
        angle: Math.PI,
        patrol: [
          { x: 18.5 * TS, y: 10.5 * TS },
          { x: 12.5 * TS, y: 10.5 * TS },
          { x: 22.5 * TS, y: 11.5 * TS },
        ],
      },
      {
        id: 'bot_b',
        role: 'Дозор B',
        variant: 'ct_tide',
        x: 27.5 * TS,
        y: 17.5 * TS,
        angle: Math.PI,
        patrol: [
          { x: 27.5 * TS, y: 17.5 * TS },
          { x: 21.5 * TS, y: 19.5 * TS },
          { x: 31.5 * TS, y: 16.5 * TS },
        ],
      },
      {
        id: 'bot_east',
        role: 'Резерв Восток',
        variant: 'ct_ion',
        x: 31.5 * TS,
        y: 11.5 * TS,
        angle: Math.PI,
        patrol: [
          { x: 31.5 * TS, y: 11.5 * TS },
          { x: 32.5 * TS, y: 5.5 * TS },
          { x: 32.5 * TS, y: 16.5 * TS },
        ],
      },
    ],
  };
}

export const MAP_RELAY_07 = buildRelay07Map();
