import { MATCH_CONFIG, SOLID_TILE_NAMES } from './config.js';

const COLS = MATCH_CONFIG.mapCols; // 36
const ROWS = MATCH_CONFIG.mapRows; // 22
const TS = MATCH_CONFIG.tileSize;  // 32

function createEmptyGrid(fillValue) {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(fillValue));
}

function buildSubstation09Map() {
  const floor = createEmptyGrid('concrete_floor');
  const wall = createEmptyGrid(null);
  const prop = createEmptyGrid(null);
  const decal = createEmptyGrid(null);
  const zones = createEmptyGrid('control');

  // 1. Zones & themed floor tiles
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      if (x >= 9 && y <= 7) {
        zones[y][x] = 'north';
        floor[y][x] = (x + y) % 4 === 0 ? 'metal_floor' : 'sandstone_paving';
      } else if (x >= 9 && y >= 14) {
        zones[y][x] = 'south';
        floor[y][x] = (x % 2 === 0 && y % 3 === 0) ? 'drain' : 'brick_paving';
      } else {
        zones[y][x] = 'control';
        floor[y][x] = x <= 7 ? 'concrete_floor' : 'metal_floor';
      }
    }
  }

  // 2. Outer perimeter walls
  for (let x = 0; x < COLS; x += 1) {
    wall[0][x] = 'dark_stone_wall';
    wall[ROWS - 1][x] = 'dark_stone_wall';
  }
  for (let y = 0; y < ROWS; y += 1) {
    wall[y][0] = 'dark_stone_wall';
    wall[y][COLS - 1] = 'dark_stone_wall';
  }

  // 3. West Vestibule bulkhead (x = 8) with North (y=2..4), Mid (y=9..12), South (y=17..19)
  for (let y = 1; y < ROWS - 1; y += 1) {
    const isOpen = (y >= 2 && y <= 4) || (y >= 9 && y <= 12) || (y >= 17 && y <= 19);
    if (!isOpen) {
      wall[y][8] = 'sheet_metal';
    }
  }

  // 4. North Turbine Hall separator (y = 7, x = 9..34)
  // Openings: x = 13..15, x = 21..23, x = 31..33
  for (let x = 9; x < COLS - 1; x += 1) {
    const isOpen =
      (x >= 13 && x <= 15) ||
      (x >= 21 && x <= 23) ||
      (x >= 31 && x <= 33);
    if (!isOpen) {
      wall[7][x] = 'concrete_wall';
    }
  }

  // 5. South Cable Collector separator (y = 14, x = 9..34)
  // Openings: x = 13..15, x = 21..23, x = 31..33
  for (let x = 9; x < COLS - 1; x += 1) {
    const isOpen =
      (x >= 13 && x <= 15) ||
      (x >= 21 && x <= 23) ||
      (x >= 31 && x <= 33);
    if (!isOpen) {
      wall[14][x] = 'concrete_wall';
    }
  }

  // 6. Central Transformer Pillars in Mid (y=10..11 at x=18 and x=26) -> double lane Mid!
  wall[10][18] = 'flat_metal';
  wall[11][18] = 'flat_metal';
  wall[10][26] = 'flat_metal';
  wall[11][26] = 'flat_metal';

  // 7. North Turbine Hall cover & sightline breakers (fast sniper/carbine duel)
  prop[3][17] = 'metal_crate';
  prop[4][24] = 'blue_barrel';
  prop[2][29] = 'switch_box';

  // 8. South Cable Collector cover (tight flanking angles)
  wall[17][17] = 'sheet_metal';
  wall[18][17] = 'sheet_metal';
  prop[16][24] = 'red_barrel';
  prop[19][24] = 'wood_crate';
  prop[19][29] = 'sandbag_barrier';

  // 9. West Vestibule & East Transformer Yard props
  prop[8][4] = 'supply_case';
  prop[13][4] = 'supply_case';
  prop[10][31] = 'metal_crate';

  // 10. Decals
  decal[11][3] = 'spawn_t';
  decal[11][32] = 'spawn_ct';
  decal[4][29] = 'site_a';
  decal[17][29] = 'site_b';
  decal[3][9] = 'painted_arrow';
  decal[18][9] = 'painted_arrow';
  decal[9][14] = 'coiled_cable';
  decal[12][22] = 'coiled_cable';
  decal[16][13] = 'paper_scraps';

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
    id: 'substation_09',
    name: 'Подстанция 09',
    zoneLabels: {
      control: 'РАСПРЕДЩИТ',
      mid: 'ТРАНСФОРМАТОРЫ MID',
      north: 'ТУРБИННЫЙ ЗАЛ // A',
      south: 'КАБЕЛЬНЫЙ КОЛЛЕКТОР // B',
    },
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
        label: 'Узел A (Турбинный зал)',
        x: 29.5 * TS,
        y: 4.0 * TS,
        radius: 68,
        zone: 'north',
      },
      {
        id: 'B',
        label: 'Узел B (Кабельный коллектор)',
        x: 29.5 * TS,
        y: 17.5 * TS,
        radius: 68,
        zone: 'south',
      },
    ],
    botSpawns: [
      {
        id: 'sub_bot_a',
        role: 'Охрана A',
        variant: 'ct_tide',
        x: 26.5 * TS,
        y: 3.5 * TS,
        angle: Math.PI,
        patrol: [
          { x: 26.5 * TS, y: 3.5 * TS },
          { x: 19.5 * TS, y: 4.5 * TS },
          { x: 31.5 * TS, y: 4.5 * TS },
        ],
      },
      {
        id: 'sub_bot_mid',
        role: 'Патруль Mid',
        variant: 'ct_ion',
        x: 22.0 * TS,
        y: 10.5 * TS,
        angle: Math.PI,
        patrol: [
          { x: 22.0 * TS, y: 10.5 * TS },
          { x: 14.0 * TS, y: 10.5 * TS },
          { x: 22.0 * TS, y: 12.5 * TS },
        ],
      },
      {
        id: 'sub_bot_b',
        role: 'Охрана B',
        variant: 'ct_tide',
        x: 26.5 * TS,
        y: 17.5 * TS,
        angle: Math.PI,
        patrol: [
          { x: 26.5 * TS, y: 17.5 * TS },
          { x: 20.5 * TS, y: 16.5 * TS },
          { x: 31.5 * TS, y: 17.5 * TS },
        ],
      },
      {
        id: 'sub_bot_east',
        role: 'Фланг Восток',
        variant: 'ct_ion',
        x: 32.5 * TS,
        y: 11.5 * TS,
        angle: Math.PI,
        patrol: [
          { x: 32.5 * TS, y: 11.5 * TS },
          { x: 32.5 * TS, y: 5.5 * TS },
          { x: 32.5 * TS, y: 16.5 * TS },
        ],
      },
    ],
  };
}

export const MAP_SUBSTATION_09 = buildSubstation09Map();
