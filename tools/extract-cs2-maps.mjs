import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const CSGO_DIR = 'E:/SteamLibrary/steamapps/common/Counter-Strike Global Offensive/game/csgo';
const VPK_DIR_PATH = path.join(CSGO_DIR, 'pak01_dir.vpk');

const OUT_MAPS_DIR = path.join(ROOT, 'assets', 'cs2-maps');
const OUT_ICONS_DIR = path.join(ROOT, 'assets', 'cs2-icons');
const OUT_DATA_JS = path.join(ROOT, 'src', 'data', 'cs2MapsData.js');

const GRID = 128;
const TILE_SIZE = 16;

// Helper to double 64-grid coordinates cleanly to 128-grid
const p2 = (c, r) => [c * 2, r * 2];

// Tile encoding:
// 0 = floor ('.')
// 1 = solid wall ('#')
// 2 = solid wooden crate / cover ('C') - rifles wallbang 0.45x, grenades fly OVER
// 3 = interactive door ('D') - openable/kickable, penetrable
// 4 = breakable glass ('G') - transparent to LOS, shatters on hit
// 5 = breakable vent/grate ('V') - shatters into metal shortcut
// 6 = walkable stairs / ramp ('S')

const MAP_SPECS = [
  {
    id: 'de_mirage',
    name: 'Mirage',
    modeType: 'defuse',
    surface: 'sand',
    defaultTrack: 'Hydrogen.ogg',
    crateLum: 118,
    maxSat: 24,
    accentColor: '#ffbe0b',
    wallRimColor: '#ff2e97',
    crateColor: '#c48f47',
    themeTint: 'rgba(255, 190, 90, 0.06)',
    tOrigin: p2(55, 22),
    ctOrigin: p2(18, 45),
    wingmanSite: 'A',
    sites: [
      { id: 'A', col: 70, row: 97, radius: 74, layer: 0 },
      { id: 'B', col: 28, row: 34, radius: 72, layer: 0 },
    ],
    // Strict CS2 wall seals (prevent clipping over Mid/Catwalk wall, Window frame, Palace pillars)
    extraWalls: [
      [58, 55, 20, 1], // Catwalk / Mid separation wall (must use Connector, Window or Underpass!)
      [89, 97, 2, 2],  // Palace Pillar 1
      [95, 97, 2, 2],  // Palace Pillar 2
      [101, 97, 2, 2], // Palace Pillar 3
      [91, 90, 14, 1], // A Ramp / Palace masonry wall
    ],
    // Explicit walkable clears for thin CS2 doorways that strict wall-seal might clip
    carveFloor: [
      [55, 29, 3, 3], // Top of Underpass entry from B Apps
      [55, 56, 3, 3], // Bottom of Underpass exit into Mid
      [50, 46, 3, 3], // Window / Ladder vent approach
      [52, 57, 3, 2], // Window drop into Mid
      [64, 65, 3, 4], // Connector doorway
      [39, 64, 3, 4], // Market doorway
    ],
    stairsRects: [
      [81, 86, 86, 94], // A Ramp slope
      [63, 79, 68, 86], // A Stairs / Connector stairs
      [75, 53, 84, 59], // Mid slope
      [54, 31, 58, 35], // Underpass top stairs
      [54, 52, 58, 56], // Underpass mid exit ramp
      [42, 100, 52, 105], // CT Stairs to A
    ],
    extraCrates: [
      [66, 94, 3, 3], // Mirage A Triple Box
      [73, 95, 3, 3], // Mirage A Firebox
      [74, 100, 3, 3], // Mirage A Default Box
      [80, 91, 3, 3], // Mirage A Tetris
      [25, 31, 4, 4], // Mirage B Site Pillar/Box
      [30, 36, 3, 3], // Mirage B Default Box
      [86, 55, 3, 3], // Mid Top Boxes
      [45, 76, 2, 3], // Ticket Booth cover
    ],
    // Interactive doors, glass, vents
    doors: [
      { col: 41, row: 65, orientation: 'h', material: 'wood', layer: 0, label: 'Market' },
    ],
    glassTiles: [],
    ventTiles: [
      { col: 51, row: 46, layer: 0, label: 'Window Vent' },
      { col: 52, row: 46, layer: 0, label: 'Window Vent' },
    ],
    // Authentic Mirage Underpass (layer 1 tunnel running underneath B Short / Catwalk from B Apps to Mid!)
    underpassSpec: {
      tunnelRects: [
        [54, 29, 57, 57], // Underpass tunnel running North-South under Catwalk
        [52, 46, 54, 49], // Small recessed cubby inside Underpass
      ],
      stairsRects: [
        [54, 30, 57, 34],
        [54, 53, 57, 57],
      ],
      portals: [
        { id: 'under_apps', name: 'Underpass (B Apps)', col: 56, row: 31, fromLayer: 0, toLayer: 1, destCol: 56, destRow: 33 },
        { id: 'under_mid', name: 'Underpass (Mid)', col: 56, row: 56, fromLayer: 1, toLayer: 0, destCol: 56, destRow: 58 },
      ],
    },
    routes: {
      A: [
        [p2(55, 22), p2(53, 35), p2(47, 46), p2(42, 46), [70, 97]],
        [p2(55, 22), p2(53, 39), p2(46, 51), p2(40, 51), [70, 97]],
        [p2(55, 22), p2(46, 20), p2(42, 29), p2(32, 31), p2(32, 40), [70, 97]],
      ],
      B: [
        [p2(55, 22), p2(43, 12), p2(29, 13), p2(19, 14), [28, 34]],
        [p2(55, 22), p2(44, 24), p2(32, 28), p2(26, 20), p2(18, 18), [28, 34]],
      ],
    },
    ctPatrols: [
      [p2(18, 45), p2(27, 49), [70, 97], p2(32, 41), p2(27, 45)],
      [p2(18, 45), p2(22, 36), p2(28, 30), p2(28, 38)],
      [p2(18, 45), p2(16, 30), p2(18, 22), [28, 34], p2(17, 27)],
      [p2(18, 45), p2(32, 41), p2(39, 44), [70, 97]],
    ],
    tPatrols: [
      [p2(55, 22), p2(48, 45), p2(41, 48), p2(49, 41)],
      [p2(55, 22), p2(44, 24), p2(36, 29), p2(42, 20)],
      [p2(55, 22), p2(43, 12), p2(26, 13), p2(18, 15)],
      [p2(55, 22), p2(53, 38), p2(45, 51), p2(42, 49)],
    ],
    callouts: [
      { name: 'T Spawn', x1: 104, y1: 36, x2: 120, y2: 60 },
      { name: 'A Ramp', x1: 84, y1: 70, x2: 112, y2: 94 },
      { name: 'Palace', x1: 78, y1: 96, x2: 110, y2: 110 },
      { name: 'A Site', x1: 62, y1: 88, x2: 82, y2: 106 },
      { name: 'CT Spawn', x1: 28, y1: 82, x2: 52, y2: 104 },
      { name: 'Jungle', x1: 54, y1: 70, x2: 70, y2: 86 },
      { name: 'Window', x1: 48, y1: 54, x2: 60, y2: 68 },
      { name: 'Underpass', x1: 52, y1: 30, x2: 59, y2: 57, layer: 1 },
      { name: 'Mid', x1: 60, y1: 46, x2: 92, y2: 66 },
      { name: 'Catwalk', x1: 46, y1: 34, x2: 62, y2: 54 },
      { name: 'B Apartments', x1: 40, y1: 20, x2: 92, y2: 32 },
      { name: 'B Site', x1: 16, y1: 24, x2: 40, y2: 48 },
      { name: 'Market', x1: 20, y1: 50, x2: 40, y2: 78 },
    ],
  },
  {
    id: 'de_dust2',
    name: 'Dust II',
    modeType: 'defuse',
    surface: 'sand',
    defaultTrack: 'Paris2.ogg',
    crateLum: 120,
    maxSat: 26,
    accentColor: '#f5b841',
    wallRimColor: '#ff7b00',
    crateColor: '#c7974f',
    themeTint: 'rgba(245, 190, 95, 0.06)',
    tOrigin: p2(25, 57),
    ctOrigin: p2(38, 13),
    wingmanSite: 'A',
    sites: [
      { id: 'A', col: 100, row: 20, radius: 74, layer: 0 },
      { id: 'B', col: 26, row: 18, radius: 72, layer: 0 },
    ],
    extraWalls: [
      [56, 36, 1, 8], // Mid-to-B divider reinforcement
    ],
    carveFloor: [
      [56, 44, 5, 4], // Mid double doors opening
      [31, 27, 4, 5], // B double doors opening
      [86, 70, 5, 4], // Long A doors upper
      [86, 82, 5, 4], // Long A doors lower
      [21, 66, 4, 8], // Upper tunnels entry
    ],
    stairsRects: [
      [78, 43, 86, 52], // Catwalk stairs
      [104, 34, 114, 42], // A Ramp
      [104, 58, 114, 68], // Pit slope
      [40, 48, 48, 56], // Lower Tunnels stairs
    ],
    extraCrates: [
      [58, 50, 3, 3], // Mid Xbox
      [98, 22, 3, 3], // A Site Default Box
      [104, 18, 3, 3], // A Site Goose/Barrels
      [25, 19, 4, 3], // B Site Double Stack
      [21, 12, 3, 3], // B Site Back Plat Box
      [99, 48, 3, 3], // Long A Blue/Corner Crate
    ],
    doors: [
      { col: 58, row: 46, orientation: 'h', material: 'wood', layer: 0, label: 'Mid Doors' },
      { col: 33, row: 29, orientation: 'v', material: 'wood', layer: 0, label: 'B Doors' },
      { col: 88, row: 71, orientation: 'h', material: 'wood', layer: 0, label: 'Long Doors' },
    ],
    glassTiles: [],
    ventTiles: [],
    routes: {
      A: [
        [p2(25, 57), p2(46, 52), p2(49, 39), p2(52, 22), [100, 20]],
        [p2(25, 57), p2(28, 39), p2(38, 25), p2(42, 16), [100, 20]],
        [p2(25, 57), p2(28, 39), p2(31, 20), p2(38, 13), p2(46, 12), [100, 20]],
      ],
      B: [
        [p2(25, 57), p2(11, 51), p2(11, 37), p2(10, 24), [26, 18]],
        [p2(25, 57), p2(28, 39), p2(28, 25), p2(22, 18), [26, 18]],
      ],
    },
    ctPatrols: [
      [p2(38, 13), p2(46, 11), p2(52, 15), p2(50, 26), p2(47, 13)],
      [p2(38, 13), p2(38, 20), p2(31, 22), p2(32, 16)],
      [p2(38, 13), p2(27, 13), p2(19, 12), [26, 18], p2(21, 14)],
      [p2(38, 13), p2(43, 18), p2(41, 27), p2(38, 20)],
    ],
    tPatrols: [
      [p2(25, 57), p2(45, 52), p2(49, 41), p2(49, 25)],
      [p2(25, 57), p2(28, 39), p2(29, 27), p2(37, 25)],
      [p2(25, 57), p2(12, 51), p2(11, 35), p2(10, 23)],
      [p2(25, 57), p2(18, 49), p2(25, 42), p2(29, 34)],
    ],
    callouts: [
      { name: 'T Spawn', x1: 30, y1: 104, x2: 78, y2: 124 },
      { name: 'Outside Long', x1: 76, y1: 78, x2: 106, y2: 110 },
      { name: 'Long A / Pit', x1: 92, y1: 36, x2: 116, y2: 78 },
      { name: 'A Site', x1: 88, y1: 10, x2: 114, y2: 34 },
      { name: 'CT Spawn', x1: 60, y1: 16, x2: 86, y2: 40 },
      { name: 'Catwalk', x1: 70, y1: 38, x2: 90, y2: 60 },
      { name: 'Mid', x1: 46, y1: 46, x2: 68, y2: 90 },
      { name: 'Upper Tunnels', x1: 10, y1: 52, x2: 36, y2: 98 },
      { name: 'Lower Tunnels', x1: 38, y1: 44, x2: 52, y2: 64 },
      { name: 'B Site', x1: 12, y1: 8, x2: 44, y2: 34 },
    ],
  },
  {
    id: 'de_inferno',
    name: 'Inferno',
    modeType: 'defuse',
    surface: 'tile',
    defaultTrack: 'Miami2.ogg',
    crateLum: 102,
    maxSat: 28,
    accentColor: '#ff5e5b',
    wallRimColor: '#ff2e97',
    crateColor: '#b8764b',
    themeTint: 'rgba(255, 130, 80, 0.06)',
    tOrigin: p2(8, 44),
    ctOrigin: p2(56, 22),
    wingmanSite: 'A',
    sites: [
      { id: 'A', col: 102, row: 84, radius: 72, layer: 0 },
      { id: 'B', col: 62, row: 28, radius: 74, layer: 0 },
    ],
    extraWalls: [],
    carveFloor: [
      [81, 77, 4, 4], // Boiler doorway
      [84, 96, 4, 4], // Apartments door
      [97, 56, 4, 5], // Library arch
    ],
    stairsRects: [
      [34, 72, 44, 80], // T Ramp
      [50, 48, 58, 60], // Banana slope
      [82, 74, 90, 80], // Boiler stairs
      [106, 92, 114, 100], // Pit ramp
    ],
    extraCrates: [
      [57, 41, 3, 3], // Banana Car / Half-wall
      [63, 25, 3, 3], // B Site Fountain
      [67, 29, 3, 3], // B Site First/Second Oranges
      [56, 22, 3, 3], // B Site Coffins
      [100, 85, 3, 3], // A Site Default Crate
      [106, 82, 3, 3], // A Site Graveyard Cover
    ],
    doors: [
      { col: 83, row: 78, orientation: 'v', material: 'wood', layer: 0, label: 'Boiler' },
      { col: 86, row: 97, orientation: 'v', material: 'wood', layer: 0, label: 'Apartments' },
    ],
    glassTiles: [],
    ventTiles: [],
    routes: {
      A: [
        [p2(8, 44), p2(22, 48), p2(38, 44), p2(46, 46), [102, 84]],
        [p2(8, 44), p2(21, 42), p2(35, 39), p2(46, 36), [102, 84]],
      ],
      B: [
        [p2(8, 44), p2(21, 36), p2(28, 25), p2(30, 19), [62, 28]],
        [p2(8, 44), p2(24, 41), p2(37, 36), p2(42, 24), p2(35, 16), [62, 28]],
      ],
    },
    ctPatrols: [
      [p2(56, 22), p2(44, 22), p2(35, 16), [62, 28]],
      [p2(56, 22), p2(45, 29), p2(38, 37), p2(44, 41)],
      [p2(56, 22), p2(54, 34), [102, 84], p2(46, 47)],
      [p2(56, 22), p2(51, 28), p2(46, 36), p2(50, 40)],
    ],
    tPatrols: [
      [p2(8, 44), p2(19, 38), p2(26, 28), p2(29, 20)],
      [p2(8, 44), p2(22, 48), p2(33, 50), p2(45, 50)],
      [p2(8, 44), p2(21, 42), p2(33, 40), p2(42, 39)],
      [p2(8, 44), p2(14, 42), p2(22, 43), p2(27, 35)],
    ],
    callouts: [
      { name: 'T Spawn', x1: 6, y1: 78, x2: 32, y2: 106 },
      { name: 'Banana', x1: 46, y1: 38, x2: 66, y2: 72 },
      { name: 'B Site', x1: 52, y1: 12, x2: 78, y2: 36 },
      { name: 'CT Spawn', x1: 84, y1: 24, x2: 120, y2: 54 },
      { name: 'Arch / Library', x1: 80, y1: 54, x2: 116, y2: 76 },
      { name: 'Mid', x1: 38, y1: 72, x2: 80, y2: 90 },
      { name: 'Apartments', x1: 36, y1: 92, x2: 100, y2: 116 },
      { name: 'A Site / Pit', x1: 92, y1: 76, x2: 118, y2: 102 },
    ],
  },
  {
    id: 'de_anubis',
    name: 'Anubis',
    modeType: 'defuse',
    surface: 'sand',
    defaultTrack: 'Perturbator.ogg',
    crateLum: 164,
    maxSat: 38,
    accentColor: '#00f5d4',
    wallRimColor: '#ffbe0b',
    crateColor: '#d4ab6a',
    themeTint: 'rgba(30, 210, 200, 0.06)',
    tOrigin: p2(37, 57),
    ctOrigin: p2(38, 11),
    wingmanSite: 'A',
    sites: [
      { id: 'A', col: 94, row: 34, radius: 74, layer: 0 },
      { id: 'B', col: 42, row: 62, radius: 72, layer: 0 },
    ],
    extraWalls: [],
    carveFloor: [
      [58, 70, 5, 5], // Mid to Connector
      [62, 48, 5, 4], // Mid double doors
    ],
    stairsRects: [
      [54, 72, 62, 80], // Connector stairs
      [88, 60, 96, 68], // A Main stairs
      [68, 52, 76, 60], // Mid Bridge steps
      [38, 72, 46, 80], // B Main steps
    ],
    extraCrates: [
      [94, 37, 3, 3], // A Site Pillar
      [100, 33, 3, 3], // A Site Fountain Block
      [41, 61, 3, 3], // B Site Center Pillar
      [36, 65, 3, 3], // B Site Back Box
      [71, 64, 3, 3], // Mid Cover Box
    ],
    doors: [
      { col: 64, row: 50, orientation: 'h', material: 'wood', layer: 0, label: 'Mid Door' },
    ],
    glassTiles: [],
    ventTiles: [],
    routes: {
      A: [
        [p2(37, 57), p2(46, 48), p2(46, 36), p2(49, 27), [94, 34]],
        [p2(37, 57), p2(36, 43), p2(36, 29), p2(41, 22), [94, 34]],
      ],
      B: [
        [p2(37, 57), p2(22, 52), p2(18, 41), p2(20, 35), [42, 62]],
        [p2(37, 57), p2(34, 43), p2(28, 37), p2(24, 34), [42, 62]],
      ],
    },
    ctPatrols: [
      [p2(38, 11), p2(45, 13), [94, 34], p2(44, 23)],
      [p2(38, 11), p2(27, 13), p2(22, 22), [42, 62]],
      [p2(38, 11), p2(36, 24), p2(35, 32), p2(38, 22)],
      [p2(38, 11), p2(41, 21), p2(48, 26), [94, 34]],
    ],
    tPatrols: [
      [p2(37, 57), p2(46, 49), p2(46, 36), p2(49, 25)],
      [p2(37, 57), p2(24, 52), p2(19, 41), p2(20, 35)],
      [p2(37, 57), p2(35, 45), p2(35, 34), p2(29, 36)],
      [p2(37, 57), p2(39, 48), p2(45, 41), p2(37, 36)],
    ],
    callouts: [
      { name: 'T Spawn', x1: 56, y1: 104, x2: 90, y2: 122 },
      { name: 'Canal / Water', x1: 36, y1: 84, x2: 68, y2: 108 },
      { name: 'A Main', x1: 82, y1: 60, x2: 106, y2: 100 },
      { name: 'A Site', x1: 84, y1: 24, x2: 112, y2: 52 },
      { name: 'CT Spawn', x1: 48, y1: 8, x2: 88, y2: 36 },
      { name: 'Mid', x1: 62, y1: 44, x2: 82, y2: 86 },
      { name: 'Connector', x1: 50, y1: 68, x2: 66, y2: 84 },
      { name: 'B Site', x1: 28, y1: 50, x2: 52, y2: 78 },
      { name: 'Palace', x1: 28, y1: 24, x2: 54, y2: 48 },
    ],
  },
  {
    id: 'cs_office',
    name: 'Office',
    modeType: 'hostage',
    surface: 'tile',
    defaultTrack: 'Crystals.ogg',
    crateLum: 106,
    maxSat: 24,
    accentColor: '#38bdf8',
    wallRimColor: '#00f5d4',
    crateColor: '#7a8ea3',
    themeTint: 'rgba(130, 200, 255, 0.06)',
    tOrigin: p2(49, 19),
    ctOrigin: p2(10, 56),
    wingmanSite: 'A',
    sites: [
      { id: 'A', col: 108, row: 36, radius: 66, layer: 0 },
      { id: 'B', col: 108, row: 60, radius: 66, layer: 0 },
    ],
    hostageSpawns: [
      { id: 'H1', name: 'Projector', col: 108, row: 36, layer: 0 },
      { id: 'H2', name: 'Paper', col: 108, row: 60, layer: 0 },
    ],
    rescueZone: { col: 22, row: 110, radius: 92, layer: 0 },
    extraWalls: [],
    carveFloor: [
      [46, 70, 6, 4], // Main entrance doorway
      [81, 56, 4, 5], // Main hall -> Back office
      [96, 44, 5, 4], // Conference doorway
      [96, 60, 5, 4], // Paper room doorway
      [62, 102, 5, 5], // Garage connector
    ],
    stairsRects: [
      [34, 82, 42, 92], // Main entrance stairs
      [78, 86, 88, 94], // Garage ramp
      [96, 48, 102, 56], // Back office steps
    ],
    extraCrates: [
      [32, 98, 4, 3], // Courtyard Dumpster
      [62, 106, 4, 3], // Garage Van
      [68, 66, 3, 3], // Main Hall Desk
      [92, 60, 3, 3], // Paper Room Desks
      [96, 36, 3, 3], // Projector Table
    ],
    doors: [
      { col: 49, row: 72, orientation: 'v', material: 'wood', layer: 0, label: 'Main Hall' },
      { col: 98, row: 46, orientation: 'v', material: 'wood', layer: 0, label: 'Conference' },
      { col: 98, row: 62, orientation: 'v', material: 'wood', layer: 0, label: 'Paper' },
    ],
    glassTiles: [
      { col: 48, row: 56, layer: 0 },
      { col: 48, row: 57, layer: 0 },
      { col: 48, row: 58, layer: 0 },
      { col: 103, row: 34, layer: 0 },
      { col: 103, row: 35, layer: 0 },
    ],
    ventTiles: [
      { col: 74, row: 52, layer: 0, label: 'Office Vent' },
    ],
    routes: {
      A: [
        [p2(10, 56), p2(19, 44), p2(25, 36), p2(42, 31), [108, 36]],
        [p2(10, 56), p2(33, 55), p2(46, 46), p2(53, 33), [108, 36]],
      ],
      B: [
        [p2(10, 56), p2(33, 55), p2(46, 46), [108, 60]],
        [p2(10, 56), p2(18, 32), p2(29, 28), p2(46, 27), [108, 60]],
      ],
    },
    ctPatrols: [
      [p2(10, 56), p2(16, 42), p2(25, 35), p2(42, 30)],
      [p2(10, 56), p2(32, 55), p2(46, 45), p2(52, 34)],
      [p2(10, 56), p2(14, 32), p2(16, 18), p2(26, 20)],
      [p2(10, 56), p2(23, 49), p2(38, 41), p2(46, 30)],
    ],
    tPatrols: [
      [p2(49, 19), p2(54, 24), p2(54, 32), p2(44, 30)],
      [p2(49, 19), p2(46, 14), p2(43, 24), p2(46, 31)],
      [p2(49, 19), p2(48, 39), p2(39, 43), p2(46, 30)],
      [p2(49, 19), p2(32, 29), p2(23, 33), p2(42, 28)],
    ],
    callouts: [
      { name: 'Rescue Zone', x1: 8, y1: 96, x2: 48, y2: 120 },
      { name: 'Garage', x1: 48, y1: 90, x2: 104, y2: 118 },
      { name: 'Courtyard', x1: 10, y1: 24, x2: 46, y2: 92 },
      { name: 'Main Hall', x1: 48, y1: 52, x2: 90, y2: 88 },
      { name: 'Conference', x1: 84, y1: 24, x2: 114, y2: 52 },
      { name: 'Projector', x1: 100, y1: 28, x2: 120, y2: 50 },
      { name: 'Paper Room', x1: 96, y1: 52, x2: 120, y2: 76 },
    ],
  },
  {
    id: 'de_ancient',
    name: 'Ancient',
    modeType: 'defuse',
    surface: 'concrete',
    defaultTrack: 'Hydrogen.ogg',
    crateLum: 98,
    maxSat: 26,
    accentColor: '#7ae582',
    wallRimColor: '#00f5d4',
    crateColor: '#7c9674',
    themeTint: 'rgba(80, 220, 140, 0.06)',
    tOrigin: p2(31, 55),
    ctOrigin: p2(32, 11),
    wingmanSite: 'A',
    sites: [
      { id: 'A', col: 40, row: 32, radius: 74, layer: 0 },
      { id: 'B', col: 98, row: 52, radius: 74, layer: 0 },
    ],
    extraWalls: [],
    carveFloor: [
      [51, 36, 4, 4], // Donut to A
      [78, 56, 5, 4], // Cave doorway
    ],
    stairsRects: [
      [58, 74, 68, 84], // Mid stairs
      [88, 66, 98, 76], // B Ramp
      [30, 56, 38, 66], // A Main steps
    ],
    extraCrates: [
      [41, 31, 3, 3], // A Site Center Stone Block
      [35, 34, 3, 3], // A Site Big Box
      [97, 51, 3, 3], // B Site Pillar
      [103, 55, 3, 3], // B Site Back Cover
      [64, 58, 3, 3], // Mid Ruin Cover
    ],
    doors: [
      { col: 80, row: 58, orientation: 'v', material: 'wood', layer: 0, label: 'Cave' },
    ],
    glassTiles: [],
    ventTiles: [],
    routes: {
      A: [
        [p2(31, 55), p2(16, 37), p2(15, 25), [40, 32]],
        [p2(31, 55), p2(32, 34), p2(30, 22), [40, 32]],
      ],
      B: [
        [p2(31, 55), p2(47, 41), p2(49, 32), [98, 52]],
        [p2(31, 55), p2(33, 35), p2(43, 30), [98, 52]],
      ],
    },
    ctPatrols: [
      [p2(32, 11), p2(23, 13), [40, 32], p2(25, 20)],
      [p2(32, 11), p2(44, 15), p2(49, 22), [98, 52]],
      [p2(32, 11), p2(32, 22), p2(32, 32), p2(38, 28)],
      [p2(32, 11), p2(27, 17), p2(16, 23), [40, 32]],
    ],
    tPatrols: [
      [p2(31, 55), p2(17, 40), p2(15, 29), p2(18, 22)],
      [p2(31, 55), p2(32, 41), p2(32, 31), p2(39, 34)],
      [p2(31, 55), p2(46, 44), p2(49, 35), p2(47, 29)],
      [p2(31, 55), p2(25, 45), p2(29, 34), p2(25, 24)],
    ],
    callouts: [
      { name: 'T Spawn', x1: 48, y1: 96, x2: 80, y2: 118 },
      { name: 'A Main', x1: 16, y1: 44, x2: 42, y2: 86 },
      { name: 'A Site', x1: 24, y1: 20, x2: 52, y2: 42 },
      { name: 'CT Spawn', x1: 44, y1: 8, x2: 84, y2: 36 },
      { name: 'Mid / Donut', x1: 54, y1: 40, x2: 78, y2: 78 },
      { name: 'Cave', x1: 78, y1: 50, x2: 94, y2: 70 },
      { name: 'B Ramp', x1: 84, y1: 68, x2: 114, y2: 96 },
      { name: 'B Site', x1: 88, y1: 38, x2: 114, y2: 64 },
    ],
  },
  // === NEW CS2 MAP 7: DE_NUKE (TRUE 2 FLOORS: UPPER + LOWER) ===
  {
    id: 'de_nuke',
    name: 'Nuke',
    modeType: 'defuse',
    surface: 'metal',
    defaultTrack: 'Perturbator.ogg',
    lowerRadarName: 'de_nuke_lower',
    crateLum: 160,
    maxSat: 22,
    accentColor: '#38bdf8',
    wallRimColor: '#ffbe0b',
    crateColor: '#5c7a96',
    themeTint: 'rgba(60, 175, 255, 0.06)',
    tOrigin: [24, 70],
    tOriginLayer: 0,
    ctOrigin: [104, 60],
    ctOriginLayer: 0,
    wingmanSite: 'A',
    sites: [
      { id: 'A', col: 73, row: 64, radius: 70, layer: 0 },
      { id: 'B', col: 73, row: 68, radius: 70, layer: 1 },
    ],
    extraWalls: [
      [66, 56, 1, 14], // Lobby -> A Hut separator wall (leaving Squeaky & Hut door!)
      [79, 56, 1, 14], // A Site -> Mini/Outside separator wall
    ],
    carveFloor: [
      [65, 67, 4, 3], // Squeaky door corridor
      [65, 62, 4, 3], // Hut exit into A Site
      [77, 74, 4, 5], // Main (Mini) into A Site
      [72, 54, 4, 4], // Ramp doorway
      [85, 86, 6, 8], // Outside Secret stairs approach
      [50, 68, 6, 6], // T Spawn -> Lobby corridor
    ],
    lowerCarveFloor: [
      [71, 48, 5, 10], // Ramp Bottom -> B Site
      [80, 66, 4, 8],  // Secret Hall -> B Site
      [64, 74, 6, 6],  // Decon -> B Site
      [75, 72, 5, 5],  // Vents Bottom -> B Site
      [86, 84, 5, 10], // Secret stairs bottom
    ],
    stairsRects: [
      [70, 44, 76, 51], // Upper Ramp
      [86, 90, 90, 95], // Outside Secret Stairs
    ],
    extraCrates: [
      [72, 62, 2, 2], // A Site Silo 1
      [75, 62, 2, 2], // A Site Silo 2
      [71, 90, 4, 2], // Outside Red Container
      [84, 78, 2, 3], // Outside Garage Box
    ],
    lowerExtraCrates: [
      [71, 69, 3, 3], // B Site Reactor
      [75, 65, 2, 2], // B Site Dark Box
    ],
    doors: [
      { col: 66, row: 68, orientation: 'v', material: 'metal', layer: 0, label: 'Squeaky' },
      { col: 66, row: 76, orientation: 'v', material: 'metal', layer: 1, label: 'Decon' },
    ],
    glassTiles: [
      { col: 79, row: 66, layer: 1 },
      { col: 79, row: 67, layer: 1 },
    ],
    ventTiles: [
      { col: 76, row: 71, layer: 0, label: 'A-B Vent' },
    ],
    floorPortals: [
      { id: 'nuke_ramp', name: 'Ramp (Upper <-> Lower)', col: 73, row: 46, fromLayer: 0, toLayer: 1, destCol: 73, destRow: 50 },
      { id: 'nuke_secret', name: 'Secret Stairs', col: 88, row: 92, fromLayer: 0, toLayer: 1, destCol: 88, destRow: 88 },
      { id: 'nuke_vent', name: 'Vents Drop (A <-> B)', col: 76, row: 72, fromLayer: 0, toLayer: 1, destCol: 76, destRow: 74 },
    ],
    routes: {
      A: [
        [[24, 70], [48, 70], [62, 68], [73, 64]],
        [[24, 70], [56, 86], [76, 82], [73, 64]],
      ],
      B: [
        [[24, 70], [54, 62], [73, 46], [73, 68]],
        [[24, 70], [58, 88], [88, 92], [73, 68]],
      ],
    },
    ctPatrols: [
      [[104, 60], [84, 64], [73, 64], [78, 76]],
      [[104, 60], [88, 78], [74, 86], [88, 92]],
      [[104, 60], [84, 58], [73, 46], [78, 56]],
      [[104, 60], [80, 62], [73, 64], [68, 66]],
    ],
    tPatrols: [
      [[24, 70], [50, 70], [62, 66], [73, 64]],
      [[24, 70], [56, 84], [74, 88], [88, 92]],
      [[24, 70], [56, 62], [73, 48], [62, 66]],
      [[24, 70], [48, 76], [66, 82], [78, 78]],
    ],
    callouts: [
      { name: 'T Spawn', x1: 8, y1: 60, x2: 38, y2: 78 },
      { name: 'Lobby / Radio', x1: 52, y1: 54, x2: 67, y2: 78 },
      { name: 'A Site (Upper)', x1: 66, y1: 55, x2: 80, y2: 76, layer: 0 },
      { name: 'B Site (Lower)', x1: 65, y1: 55, x2: 80, y2: 78, layer: 1 },
      { name: 'Ramp', x1: 66, y1: 36, x2: 80, y2: 54 },
      { name: 'Outside / Secret', x1: 54, y1: 76, x2: 100, y2: 98 },
      { name: 'CT Spawn', x1: 92, y1: 54, x2: 124, y2: 70 },
    ],
  },
  // === NEW CS2 MAP 8: DE_OVERPASS ===
  {
    id: 'de_overpass',
    name: 'Overpass',
    modeType: 'defuse',
    surface: 'concrete',
    defaultTrack: 'Miami2.ogg',
    crateLum: 158,
    maxSat: 16,
    accentColor: '#f59e0b',
    wallRimColor: '#00f5d4',
    crateColor: '#9c7c54',
    themeTint: 'rgba(180, 160, 110, 0.06)',
    tOrigin: [84, 116],
    ctOrigin: [60, 26],
    wingmanSite: 'B',
    sites: [
      { id: 'A', col: 62, row: 25, radius: 74, layer: 0 },
      { id: 'B', col: 90, row: 40, radius: 72, layer: 0 },
    ],
    extraWalls: [],
    carveFloor: [
      [68, 70, 5, 6], // Connector doorway
      [62, 54, 5, 5], // Toilets passage
      [100, 62, 5, 6], // Monster tunnel into B
      [75, 92, 6, 5], // T stairs -> Fountain/Water
      [54, 40, 5, 6], // A Short stairs
    ],
    stairsRects: [
      [69, 68, 74, 75], // Connector stairs
      [88, 92, 95, 99], // Water stairs
      [50, 32, 58, 39], // A Stairs
      [38, 36, 44, 42], // Long A slope
    ],
    extraCrates: [
      [63, 27, 3, 3], // A Site Truck/Dice
      [56, 25, 3, 2], // A Site Van/Box
      [93, 40, 3, 3], // B Site Pillar
      [87, 38, 2, 3], // B Site Barrels
      [54, 88, 3, 3], // Fountain Center
    ],
    doors: [
      { col: 71, row: 72, orientation: 'h', material: 'wood', layer: 0, label: 'Connector' },
    ],
    glassTiles: [
      { col: 62, row: 18, layer: 0 },
      { col: 63, row: 18, layer: 0 },
    ],
    ventTiles: [],
    routes: {
      A: [
        [[84, 116], [62, 92], [30, 68], [38, 42], [62, 25]],
        [[84, 116], [62, 92], [58, 58], [56, 36], [62, 25]],
      ],
      B: [
        [[84, 116], [100, 82], [104, 58], [90, 40]],
        [[84, 116], [78, 92], [72, 72], [78, 52], [90, 40]],
      ],
    },
    ctPatrols: [
      [[60, 26], [56, 40], [58, 56], [62, 25]],
      [[60, 26], [76, 36], [90, 40], [82, 52]],
      [[60, 26], [42, 38], [32, 54], [52, 32]],
      [[60, 26], [74, 34], [90, 40], [100, 50]],
    ],
    tPatrols: [
      [[84, 116], [66, 94], [52, 74], [58, 54]],
      [[84, 116], [98, 86], [104, 62], [90, 44]],
      [[84, 116], [60, 94], [30, 74], [30, 52]],
      [[84, 116], [76, 92], [72, 72], [80, 56]],
    ],
    callouts: [
      { name: 'T Spawn', x1: 70, y1: 102, x2: 100, y2: 126 },
      { name: 'Fountain / Playground', x1: 42, y1: 82, x2: 74, y2: 114 },
      { name: 'Long A', x1: 20, y1: 38, x2: 42, y2: 100 },
      { name: 'Toilets / Mid', x1: 44, y1: 44, x2: 68, y2: 80 },
      { name: 'Connector', x1: 66, y1: 64, x2: 78, y2: 92 },
      { name: 'Monster / Water', x1: 78, y1: 58, x2: 114, y2: 98 },
      { name: 'A Site', x1: 44, y1: 12, x2: 76, y2: 38 },
      { name: 'B Site', x1: 76, y1: 30, x2: 110, y2: 58 },
    ],
  },
  // === NEW CS2 MAP 9: DE_VERTIGO (TRUE 2 FLOORS: UPPER + LOWER) ===
  {
    id: 'de_vertigo',
    name: 'Vertigo',
    modeType: 'defuse',
    surface: 'concrete',
    defaultTrack: 'Crystals.ogg',
    lowerRadarName: 'de_vertigo_lower',
    crateLum: 138,
    maxSat: 24,
    accentColor: '#fbbf24',
    wallRimColor: '#ff2e97',
    crateColor: '#94a3b8',
    themeTint: 'rgba(250, 210, 100, 0.06)',
    tOrigin: [48, 94],
    tOriginLayer: 1,
    ctOrigin: [70, 32],
    ctOriginLayer: 0,
    wingmanSite: 'A',
    sites: [
      { id: 'A', col: 90, row: 74, radius: 70, layer: 0 },
      { id: 'B', col: 28, row: 32, radius: 70, layer: 0 },
    ],
    extraWalls: [],
    carveFloor: [
      [78, 82, 8, 6], // A Ramp top arrival
      [50, 66, 6, 6], // Mid stairs top
      [24, 52, 6, 6], // B Stairs top
      [62, 40, 6, 6], // CT -> Mid
      [70, 56, 6, 6], // CT -> A Elevator
    ],
    lowerCarveFloor: [
      [78, 82, 8, 6], // A Ramp bottom
      [50, 66, 6, 6], // Mid stairs bottom
      [24, 52, 6, 6], // B Stairs bottom
      [58, 90, 12, 6], // T Spawn -> Lower A Ramp
      [34, 86, 12, 6], // T Spawn -> Lower B Stairs
      [48, 72, 6, 14], // T Spawn -> Lower Mid
    ],
    stairsRects: [
      [78, 82, 84, 88], // A Ramp Upper
      [23, 52, 29, 60], // B Stairs Upper
      [48, 66, 54, 72], // Mid Stairs
    ],
    extraCrates: [
      [87, 74, 3, 3], // A Site Crane/Box
      [92, 72, 2, 3], // A Site Default
      [27, 32, 3, 3], // B Site Quad Box
      [39, 32, 3, 3], // B Site Generator
      [47, 52, 3, 3], // Mid Sandbags
    ],
    lowerExtraCrates: [
      [68, 64, 3, 3], // Lower Mid Box
      [34, 62, 3, 3], // Lower B Box
    ],
    doors: [
      { col: 52, row: 68, orientation: 'h', material: 'metal', layer: 0, label: 'Mid Door' },
    ],
    glassTiles: [],
    ventTiles: [],
    floorPortals: [
      { id: 'vert_a_ramp', name: 'A Ramp (Lower <-> Upper)', col: 82, row: 84, fromLayer: 1, toLayer: 0, destCol: 82, destRow: 80 },
      { id: 'vert_mid', name: 'Mid Stairs', col: 51, row: 68, fromLayer: 1, toLayer: 0, destCol: 51, destRow: 64 },
      { id: 'vert_b_stairs', name: 'B Stairs', col: 26, row: 55, fromLayer: 1, toLayer: 0, destCol: 26, destRow: 50 },
    ],
    routes: {
      A: [
        [[48, 94], [72, 92], [82, 84], [90, 74]],
        [[48, 94], [51, 68], [68, 66], [90, 74]],
      ],
      B: [
        [[48, 94], [32, 86], [26, 55], [28, 32]],
        [[48, 94], [51, 68], [46, 48], [28, 32]],
      ],
    },
    ctPatrols: [
      [[70, 32], [74, 56], [90, 74], [82, 80]],
      [[70, 32], [52, 36], [28, 32], [26, 48]],
      [[70, 32], [62, 48], [51, 62], [66, 54]],
      [[70, 32], [80, 62], [90, 74], [74, 72]],
    ],
    tPatrols: [
      [[48, 94], [70, 92], [82, 84], [90, 74]],
      [[48, 94], [34, 84], [26, 55], [28, 32]],
      [[48, 94], [51, 74], [51, 68], [52, 52]],
      [[48, 94], [64, 88], [82, 84], [86, 76]],
    ],
    callouts: [
      { name: 'T Spawn (Lower)', x1: 36, y1: 82, x2: 66, y2: 106, layer: 1 },
      { name: 'A Ramp', x1: 68, y1: 78, x2: 96, y2: 102 },
      { name: 'A Site', x1: 74, y1: 58, x2: 102, y2: 82, layer: 0 },
      { name: 'Mid', x1: 42, y1: 44, x2: 68, y2: 72 },
      { name: 'B Stairs', x1: 18, y1: 48, x2: 36, y2: 74 },
      { name: 'B Site', x1: 16, y1: 20, x2: 46, y2: 46, layer: 0 },
      { name: 'CT Spawn', x1: 58, y1: 20, x2: 82, y2: 44, layer: 0 },
    ],
  },
];

// Minimal zero-dependency PNG encoder (CRC32 + Zlib)
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePngRgba(rgba, width, height) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function parseVpkDirectory(vpkDirPath, wantSet) {
  const buf = fs.readFileSync(vpkDirPath);
  const sig = buf.readUInt32LE(0);
  if (sig !== 0x55aa1234) throw new Error(`Invalid VPK signature 0x${sig.toString(16)}`);
  const ver = buf.readUInt32LE(4);
  const treeSize = buf.readUInt32LE(8);
  let pos = ver === 2 ? 28 : 12;
  const end = pos + treeSize;

  function readStr() {
    const s = pos;
    while (pos < end && buf[pos] !== 0) pos += 1;
    const out = buf.toString('utf8', s, pos);
    pos += 1;
    return out;
  }

  const out = new Map();
  while (pos < end) {
    const ext = readStr();
    if (!ext) break;
    while (pos < end) {
      const dir = readStr();
      if (!dir) break;
      while (pos < end) {
        const name = readStr();
        if (!name) break;
        pos += 4;
        const preloadLen = buf.readUInt16LE(pos); pos += 2;
        const archIdx = buf.readUInt16LE(pos); pos += 2;
        const entryOff = buf.readUInt32LE(pos); pos += 4;
        const entryLen = buf.readUInt32LE(pos); pos += 4;
        pos += 2;
        const preloadOffset = pos;
        pos += preloadLen;
        const full = `${dir === ' ' ? '' : `${dir}/`}${name}.${ext}`;
        if (wantSet.has(full)) {
          out.set(full, {
            archIdx,
            entryOff,
            entryLen,
            preload: preloadLen > 0 ? buf.subarray(preloadOffset, preloadOffset + preloadLen) : Buffer.alloc(0),
            treeSize,
          });
        }
      }
    }
  }
  return out;
}

function readVpkEntry(entry) {
  let body = Buffer.alloc(0);
  if (entry.entryLen > 0) {
    const pakPath = entry.archIdx === 0x7fff
      ? VPK_DIR_PATH
      : path.join(CSGO_DIR, `pak01_${String(entry.archIdx).padStart(3, '0')}.vpk`);
    const fd = fs.openSync(pakPath, 'r');
    body = Buffer.alloc(entry.entryLen);
    fs.readSync(fd, body, 0, entry.entryLen, entry.archIdx === 0x7fff ? 28 + entry.treeSize + entry.entryOff : entry.entryOff);
    fs.closeSync(fd);
  }
  return Buffer.concat([entry.preload, body]);
}

function lz4Decode(inp, maxOut) {
  const out = Buffer.alloc(maxOut);
  let ip = 0;
  let op = 0;
  while (ip < inp.length) {
    const token = inp[ip++];
    let litLen = token >> 4;
    if (litLen === 15) {
      let s;
      do { s = inp[ip++]; litLen += s; } while (s === 255);
    }
    inp.copy(out, op, ip, ip + litLen);
    ip += litLen;
    op += litLen;
    if (ip >= inp.length) break;
    const offset = inp[ip] | (inp[ip + 1] << 8);
    ip += 2;
    let matchLen = (token & 0x0f) + 4;
    if ((token & 0x0f) === 15) {
      let s;
      do { s = inp[ip++]; matchLen += s; } while (s === 255);
    }
    let ref = op - offset;
    for (let k = 0; k < matchLen; k += 1) {
      out[op++] = out[ref++];
    }
  }
  return out.subarray(0, op);
}

function bgraToRgbaRadarAndWorld(bgraBuf) {
  const radar = Buffer.alloc(512 * 512 * 4);
  const world = Buffer.alloc(1024 * 1024 * 4);

  for (let i = 0; i < 1024 * 1024 * 4; i += 4) {
    const b = bgraBuf[i];
    const g = bgraBuf[i + 1];
    const r = bgraBuf[i + 2];
    const a = bgraBuf[i + 3];
    if (a < 32) {
      world[i] = 10;
      world[i + 1] = 8;
      world[i + 2] = 20;
      world[i + 3] = 255;
    } else {
      const f = a / 255;
      const lum = (r + g + b) / 3;
      const boost = lum > 130 ? 1.12 : 1.04;
      world[i] = Math.min(255, Math.round((r * boost * f) + 12 * (1 - f)));
      world[i + 1] = Math.min(255, Math.round((g * boost * f) + 10 * (1 - f)));
      world[i + 2] = Math.min(255, Math.round((b * boost * f) + 22 * (1 - f)));
      world[i + 3] = 255;
    }
  }

  for (let y = 0; y < 512; y += 1) {
    for (let x = 0; x < 512; x += 1) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let dy = 0; dy < 2; dy += 1) {
        for (let dx = 0; dx < 2; dx += 1) {
          const si = ((y * 2 + dy) * 1024 + (x * 2 + dx)) * 4;
          sb += bgraBuf[si];
          sg += bgraBuf[si + 1];
          sr += bgraBuf[si + 2];
          sa += bgraBuf[si + 3];
        }
      }
      const di = (y * 512 + x) * 4;
      radar[di] = Math.round(sr / 4);
      radar[di + 1] = Math.round(sg / 4);
      radar[di + 2] = Math.round(sb / 4);
      radar[di + 3] = Math.round(sa / 4);
    }
  }

  return { radar, world };
}

function isWalkableCell(v) {
  return v === 0 || v === 6 || v === 3 || v === 4 || v === 5;
}

function isFreeFloorCell(v) {
  return v === 0 || v === 6;
}

function has3x3Clear(grid, col, row) {
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const x = col + dx;
      const y = row + dy;
      if (x < 1 || y < 1 || x >= GRID - 1 || y >= GRID - 1) return false;
      if (!isFreeFloorCell(grid[y][x])) return false;
    }
  }
  return true;
}

function nearestWalkable(grid, col, row, { require3x3 = false } = {}) {
  for (let rad = 0; rad <= 18; rad += 1) {
    for (let dy = -rad; dy <= rad; dy += 1) {
      for (let dx = -rad; dx <= rad; dx += 1) {
        const x = col + dx;
        const y = row + dy;
        if (x < 2 || y < 2 || x >= GRID - 2 || y >= GRID - 2) continue;
        if (!isFreeFloorCell(grid[y][x])) continue;
        if (require3x3 && !has3x3Clear(grid, x, y)) continue;
        return { col: x, row: y };
      }
    }
  }
  return null;
}

function bfsDist(grid, a, b) {
  const vis = Array.from({ length: GRID }, () => new Uint8Array(GRID));
  const q = [[a.col, a.row, 0]];
  vis[a.row][a.col] = 1;
  for (let h = 0; h < q.length; h += 1) {
    const [x, y, d] = q[h];
    if (x === b.col && y === b.row) return d;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < GRID && ny < GRID && isWalkableCell(grid[ny][nx]) && !vis[ny][nx]) {
        vis[ny][nx] = 1;
        q.push([nx, ny, d + 1]);
      }
    }
  }
  return -1;
}

/**
 * Strict CS2 radar-to-grid builder:
 * - Detects razor-thin black walls cutting across an 8x8 pixel block (prevents walking through walls!)
 * - Rejects dark shadow/roof pixels as solid walls
 * - Applies explicit CS2 walls, crates, stairs, doors, glass, and breakable vents
 */
function buildVolumetricGrid(bgraBuf, spec, { isLower = false } = {}) {
  const grid = Array.from({ length: GRID }, () => new Uint8Array(GRID).fill(1));
  for (let ty = 0; ty < GRID; ty += 1) {
    for (let tx = 0; tx < GRID; tx += 1) {
      let ok = 0;
      let darkWallPx = 0;
      let cratePx = 0;
      let maxDarkRunRow = 0;
      let maxDarkRunCol = 0;
      const colDark = new Uint8Array(8);

      for (let ly = 0; ly < 8; ly += 1) {
        const py = ty * 8 + ly;
        let rowDark = 0;
        for (let lx = 0; lx < 8; lx += 1) {
          const px = tx * 8 + lx;
          const i = (py * 1024 + px) * 4;
          const b = bgraBuf[i];
          const g = bgraBuf[i + 1];
          const r = bgraBuf[i + 2];
          const a = bgraBuf[i + 3];
          const lum = (r + g + b) / 3;
          const sat = Math.max(r, g, b) - Math.min(r, g, b);
          const isDarkWall = a < 105 || lum < 27;
          if (isDarkWall) {
            darkWallPx += 1;
            rowDark += 1;
            colDark[lx] += 1;
          } else {
            ok += 1;
            if (lum >= spec.crateLum && sat <= spec.maxSat) {
              cratePx += 1;
            }
          }
        }
        if (rowDark > maxDarkRunRow) maxDarkRunRow = rowDark;
      }
      for (let lx = 0; lx < 8; lx += 1) {
        if (colDark[lx] > maxDarkRunCol) maxDarkRunCol = colDark[lx];
      }

      // Strict thin-wall veto: if a dark wall bar slices across the tile (>=6/8 px) or >24 dark px -> WALL (1)
      const hasThinWallBar = maxDarkRunRow >= 6 || maxDarkRunCol >= 6;
      if (ok >= 38 && darkWallPx <= 24 && !hasThinWallBar) {
        grid[ty][tx] = cratePx >= 24 ? 2 : 0;
      }
    }
  }

  // Apply explicit wall seals (pillar/divider enforcement)
  const walls = isLower ? (spec.lowerExtraWalls || []) : (spec.extraWalls || []);
  for (const [wx, wy, ww, wh] of walls) {
    for (let dy = 0; dy < wh; dy += 1) {
      for (let dx = 0; dx < ww; dx += 1) {
        const x = wx + dx;
        const y = wy + dy;
        if (x > 0 && y > 0 && x < GRID - 1 && y < GRID - 1) {
          grid[y][x] = 1;
        }
      }
    }
  }

  // Carve verified CS2 doorways/corridors so thin doors never get accidentally closed by strict wall detection
  const carves = isLower ? (spec.lowerCarveFloor || []) : (spec.carveFloor || []);
  for (const [cx, cy, cw, ch] of carves) {
    for (let dy = 0; dy < ch; dy += 1) {
      for (let dx = 0; dx < cw; dx += 1) {
        const x = cx + dx;
        const y = cy + dy;
        if (x > 1 && y > 1 && x < GRID - 2 && y < GRID - 2) {
          grid[y][x] = 0;
        }
      }
    }
  }

  // Paint verified iconic CS2 solid crates onto floor tiles
  const crates = isLower ? (spec.lowerExtraCrates || []) : (spec.extraCrates || []);
  for (const [cx, cy, cw, ch] of crates) {
    for (let dy = 0; dy < ch; dy += 1) {
      for (let dx = 0; dx < cw; dx += 1) {
        const x = cx + dx;
        const y = cy + dy;
        if (x > 1 && y > 1 && x < GRID - 2 && y < GRID - 2 && grid[y][x] === 0) {
          grid[y][x] = 2;
        }
      }
    }
  }

  // Paint walkable stairs / ramps (tile === 6)
  if (!isLower && spec.stairsRects) {
    for (const [x1, y1, x2, y2] of spec.stairsRects) {
      for (let y = y1; y <= y2; y += 1) {
        for (let x = x1; x <= x2; x += 1) {
          if (x > 1 && y > 1 && x < GRID - 2 && y < GRID - 2 && grid[y][x] === 0) {
            grid[y][x] = 6;
          }
        }
      }
    }
  }

  // Keep spawns, site centers, and portal landings unobstructed
  const keepOpen = [];
  if (!isLower || spec.tOriginLayer === 1) keepOpen.push(spec.tOrigin);
  if (!isLower || spec.ctOriginLayer === 1) keepOpen.push(spec.ctOrigin);
  for (const s of spec.sites) {
    if ((s.layer || 0) === (isLower ? 1 : 0)) keepOpen.push([s.col, s.row]);
  }
  if (!isLower && spec.hostageSpawns) {
    for (const h of spec.hostageSpawns) keepOpen.push([h.col, h.row]);
  }
  if (spec.floorPortals) {
    for (const fp of spec.floorPortals) {
      if ((fp.fromLayer || 0) === (isLower ? 1 : 0)) keepOpen.push([fp.col, fp.row]);
      if ((fp.toLayer || 0) === (isLower ? 1 : 0)) keepOpen.push([fp.destCol, fp.destRow]);
    }
  }
  for (const [ox, oy] of keepOpen) {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const x = ox + dx;
        const y = oy + dy;
        if (x > 1 && y > 1 && x < GRID - 2 && y < GRID - 2 && grid[y][x] === 2) {
          grid[y][x] = 0;
        }
      }
    }
  }

  // Place interactive doors (tile = 3), breakable glass (tile = 4), breakable vents (tile = 5)
  const layerId = isLower ? 1 : 0;
  for (const d of (spec.doors || [])) {
    if ((d.layer || 0) !== layerId) continue;
    if (d.col > 1 && d.row > 1 && d.col < GRID - 2 && d.row < GRID - 2) {
      grid[d.row][d.col] = 3;
    }
  }
  for (const g of (spec.glassTiles || [])) {
    if ((g.layer || 0) !== layerId) continue;
    if (g.col > 1 && g.row > 1 && g.col < GRID - 2 && g.row < GRID - 2) {
      grid[g.row][g.col] = 4;
    }
  }
  for (const v of (spec.ventTiles || [])) {
    if ((v.layer || 0) !== layerId) continue;
    if (v.col > 1 && v.row > 1 && v.col < GRID - 2 && v.row < GRID - 2) {
      grid[v.row][v.col] = 5;
    }
  }

  // Keep only main connected walkable component containing anchor point
  let anchorSeed = null;
  if (isLower) {
    if (spec.tOriginLayer === 1) anchorSeed = spec.tOrigin;
    else if (spec.sites.some((s) => s.layer === 1)) {
      const ls = spec.sites.find((s) => s.layer === 1);
      anchorSeed = [ls.col, ls.row];
    } else if (spec.floorPortals && spec.floorPortals[0]) {
      anchorSeed = [spec.floorPortals[0].destCol, spec.floorPortals[0].destRow];
    }
  } else {
    anchorSeed = spec.tOriginLayer === 1 ? spec.ctOrigin : spec.tOrigin;
  }

  const start = nearestWalkable(grid, anchorSeed[0], anchorSeed[1]);
  if (!start) throw new Error(`${spec.id} (layer=${layerId}): no walkable anchor`);
  const vis = Array.from({ length: GRID }, () => new Uint8Array(GRID));
  const q = [[start.col, start.row]];
  vis[start.row][start.col] = 1;
  for (let h = 0; h < q.length; h += 1) {
    const [cx, cy] = q[h];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx >= 0 && ny >= 0 && nx < GRID && ny < GRID && isWalkableCell(grid[ny][nx]) && !vis[ny][nx]) {
        vis[ny][nx] = 1;
        q.push([nx, ny]);
      }
    }
  }
  for (let y = 0; y < GRID; y += 1) {
    for (let x = 0; x < GRID; x += 1) {
      if (isWalkableCell(grid[y][x]) && !vis[y][x]) {
        grid[y][x] = 1;
      }
    }
  }

  return grid;
}

function buildUnderpassGrid(underpassSpec) {
  const grid = Array.from({ length: GRID }, () => new Uint8Array(GRID).fill(1));
  for (const [x1, y1, x2, y2] of underpassSpec.tunnelRects) {
    for (let y = y1; y <= y2; y += 1) {
      for (let x = x1; x <= x2; x += 1) {
        if (x > 1 && y > 1 && x < GRID - 2 && y < GRID - 2) {
          grid[y][x] = 0;
        }
      }
    }
  }
  for (const [x1, y1, x2, y2] of (underpassSpec.stairsRects || [])) {
    for (let y = y1; y <= y2; y += 1) {
      for (let x = x1; x <= x2; x += 1) {
        if (x > 1 && y > 1 && x < GRID - 2 && y < GRID - 2 && grid[y][x] === 0) {
          grid[y][x] = 6;
        }
      }
    }
  }
  return grid;
}

function pickFiveSpawns(grid, originCol, originRow, angleRad, layer = 0) {
  const anchor = nearestWalkable(grid, originCol, originRow, { require3x3: true })
    || nearestWalkable(grid, originCol, originRow);
  const chosen = [];
  for (let rad = 0; rad <= 12 && chosen.length < 5; rad += 1) {
    for (let dy = -rad; dy <= rad && chosen.length < 5; dy += 1) {
      for (let dx = -rad; dx <= rad && chosen.length < 5; dx += 1) {
        const c = anchor.col + dx;
        const r = anchor.row + dy;
        if (!has3x3Clear(grid, c, r)) continue;
        if (chosen.some((p) => Math.hypot(p.col - c, p.row - r) < 2.6)) continue;
        chosen.push({ col: c, row: r });
      }
    }
  }
  while (chosen.length < 5) {
    chosen.push({ col: anchor.col, row: anchor.row });
  }
  return chosen.map((p) => ({
    x: (p.col + 0.5) * TILE_SIZE,
    y: (p.row + 0.5) * TILE_SIZE,
    angle: angleRad,
    layer,
  }));
}

function snapWaypoints(grid, listOfPaths, fallbackGrid = null) {
  return listOfPaths.map((wpList) =>
    wpList.map(([c, r]) => {
      const w = nearestWalkable(grid, c, r, { require3x3: true })
        || nearestWalkable(grid, c, r)
        || (fallbackGrid ? nearestWalkable(fallbackGrid, c, r) : null);
      return {
        x: (w.col + 0.5) * TILE_SIZE,
        y: (w.row + 0.5) * TILE_SIZE,
      };
    })
  );
}

const CHAR_FROM_TILE = ['.', '#', 'C', 'D', 'G', 'V', 'S'];

function gridToRows(grid) {
  let crates = 0;
  let stairs = 0;
  let doors = 0;
  let glass = 0;
  let vents = 0;
  const rows = grid.map((row) =>
    Array.from(row, (v) => {
      if (v === 2) crates += 1;
      else if (v === 3) doors += 1;
      else if (v === 4) glass += 1;
      else if (v === 5) vents += 1;
      else if (v === 6) stairs += 1;
      return CHAR_FROM_TILE[v] || '#';
    }).join('')
  );
  return { rows, stats: { crates, stairs, doors, glass, vents } };
}

async function main() {
  if (!fs.existsSync(VPK_DIR_PATH)) {
    throw new Error(`CS2 VPK not found at ${VPK_DIR_PATH}`);
  }

  await fsp.mkdir(OUT_MAPS_DIR, { recursive: true });
  await fsp.mkdir(OUT_ICONS_DIR, { recursive: true });

  const want = new Set();
  for (const spec of MAP_SPECS) {
    want.add(`panorama/images/overheadmaps/${spec.id}_radar_psd.vtex_c`);
    want.add(`panorama/images/map_icons/map_icon_${spec.id}.vsvg_c`);
    if (spec.lowerRadarName) {
      want.add(`panorama/images/overheadmaps/${spec.lowerRadarName}_radar_psd.vtex_c`);
    }
  }

  const vpkIndex = parseVpkDirectory(VPK_DIR_PATH, want);
  const compiledMaps = [];

  for (const spec of MAP_SPECS) {
    const radarEntry = vpkIndex.get(`panorama/images/overheadmaps/${spec.id}_radar_psd.vtex_c`);
    const iconEntry = vpkIndex.get(`panorama/images/map_icons/map_icon_${spec.id}.vsvg_c`);
    if (!radarEntry || !iconEntry) throw new Error(`Missing VPK assets for ${spec.id}`);

    // 1. SVG badge
    const iconRaw = readVpkEntry(iconEntry);
    const svgStart = iconRaw.indexOf('<svg');
    const svgEnd = iconRaw.lastIndexOf('</svg>');
    const svgStr = iconRaw.subarray(svgStart, svgEnd + 6).toString('utf8');
    await fsp.writeFile(path.join(OUT_ICONS_DIR, `${spec.id}.svg`), svgStr, 'utf8');

    // 2. Decode 1024x1024 BGRA primary radar
    const vtexRaw = readVpkEntry(radarEntry);
    const bgra = lz4Decode(vtexRaw.subarray(vtexRaw.readUInt32LE(0)), 1024 * 1024 * 4 + 65536);
    const { radar, world } = bgraToRgbaRadarAndWorld(bgra);
    await fsp.writeFile(path.join(OUT_MAPS_DIR, `${spec.id}_radar.png`), encodePngRgba(radar, 512, 512));
    await fsp.writeFile(path.join(OUT_MAPS_DIR, `${spec.id}_world.png`), encodePngRgba(world, 1024, 1024));

    // 3. Build primary (layer 0) 128x128 grid
    const grid = buildVolumetricGrid(bgra, spec, { isLower: false });
    const primaryConv = gridToRows(grid);

    // 4. Optional lower layer (layer 1): either official CS2 lower radar (Nuke / Vertigo) OR Underpass (Mirage)
    let lowerGrid = null;
    let lowerGridRows = null;
    let lowerWorldSrc = null;
    let lowerRadarSrc = null;
    let floorPortals = [];

    if (spec.lowerRadarName) {
      const lowerEntry = vpkIndex.get(`panorama/images/overheadmaps/${spec.lowerRadarName}_radar_psd.vtex_c`);
      if (!lowerEntry) throw new Error(`Missing lower VPK radar for ${spec.id}`);
      const lvtex = readVpkEntry(lowerEntry);
      const lbgra = lz4Decode(lvtex.subarray(lvtex.readUInt32LE(0)), 1024 * 1024 * 4 + 65536);
      const limgs = bgraToRgbaRadarAndWorld(lbgra);
      await fsp.writeFile(path.join(OUT_MAPS_DIR, `${spec.lowerRadarName}_radar.png`), encodePngRgba(limgs.radar, 512, 512));
      await fsp.writeFile(path.join(OUT_MAPS_DIR, `${spec.lowerRadarName}_world.png`), encodePngRgba(limgs.world, 1024, 1024));
      lowerWorldSrc = `assets/cs2-maps/${spec.lowerRadarName}_world.png`;
      lowerRadarSrc = `assets/cs2-maps/${spec.lowerRadarName}_radar.png`;
      lowerGrid = buildVolumetricGrid(lbgra, spec, { isLower: true });
      lowerGridRows = gridToRows(lowerGrid).rows;
      floorPortals = (spec.floorPortals || []).map((fp) => {
        const gFrom = fp.fromLayer === 1 ? lowerGrid : grid;
        const gTo = fp.toLayer === 1 ? lowerGrid : grid;
        const pA = nearestWalkable(gFrom, fp.col, fp.row) || { col: fp.col, row: fp.row };
        const pB = nearestWalkable(gTo, fp.destCol, fp.destRow) || { col: fp.destCol, row: fp.destRow };
        return {
          id: fp.id,
          name: fp.name,
          x: (pA.col + 0.5) * TILE_SIZE,
          y: (pA.row + 0.5) * TILE_SIZE,
          fromLayer: fp.fromLayer,
          toLayer: fp.toLayer,
          destX: (pB.col + 0.5) * TILE_SIZE,
          destY: (pB.row + 0.5) * TILE_SIZE,
          radius: 26,
        };
      });
    } else if (spec.underpassSpec) {
      lowerGrid = buildUnderpassGrid(spec.underpassSpec);
      lowerGridRows = gridToRows(lowerGrid).rows;
      floorPortals = spec.underpassSpec.portals.map((fp) => {
        const gFrom = fp.fromLayer === 1 ? lowerGrid : grid;
        const gTo = fp.toLayer === 1 ? lowerGrid : grid;
        const pA = nearestWalkable(gFrom, fp.col, fp.row) || { col: fp.col, row: fp.row };
        const pB = nearestWalkable(gTo, fp.destCol, fp.destRow) || { col: fp.destCol, row: fp.destRow };
        return {
          id: fp.id,
          name: fp.name,
          x: (pA.col + 0.5) * TILE_SIZE,
          y: (pA.row + 0.5) * TILE_SIZE,
          fromLayer: fp.fromLayer,
          toLayer: fp.toLayer,
          destX: (pB.col + 0.5) * TILE_SIZE,
          destY: (pB.row + 0.5) * TILE_SIZE,
          radius: 24,
        };
      });
    }

    const tLayer = spec.tOriginLayer || 0;
    const ctLayer = spec.ctOriginLayer || 0;
    const tGrid = tLayer === 1 && lowerGrid ? lowerGrid : grid;
    const ctGrid = ctLayer === 1 && lowerGrid ? lowerGrid : grid;

    const tPt = nearestWalkable(tGrid, spec.tOrigin[0], spec.tOrigin[1], { require3x3: true }) || nearestWalkable(tGrid, spec.tOrigin[0], spec.tOrigin[1]);
    const ctPt = nearestWalkable(ctGrid, spec.ctOrigin[0], spec.ctOrigin[1], { require3x3: true }) || nearestWalkable(ctGrid, spec.ctOrigin[0], spec.ctOrigin[1]);
    const tAngle = Math.atan2(ctPt.row - tPt.row, ctPt.col - tPt.col);
    const ctAngle = Math.atan2(tPt.row - ctPt.row, tPt.col - ctPt.col);

    const tSpawns = pickFiveSpawns(tGrid, tPt.col, tPt.row, tAngle, tLayer);
    const ctSpawns = pickFiveSpawns(ctGrid, ctPt.col, ctPt.row, ctAngle, ctLayer);

    const snappedSites = spec.sites.map((s) => {
      const sLayer = s.layer || 0;
      const sGrid = sLayer === 1 && lowerGrid ? lowerGrid : grid;
      const w = nearestWalkable(sGrid, s.col, s.row, { require3x3: true }) || nearestWalkable(sGrid, s.col, s.row);
      const dT = sLayer === tLayer ? bfsDist(sGrid, tPt, w) : 1;
      const dCT = sLayer === ctLayer ? bfsDist(sGrid, ctPt, w) : 1;
      if (dT < 0 || dCT < 0) throw new Error(`${spec.id} site ${s.id} unreachable (dT=${dT}, dCT=${dCT})`);
      return { id: s.id, x: (w.col + 0.5) * TILE_SIZE, y: (w.row + 0.5) * TILE_SIZE, radius: s.radius, layer: sLayer, dT, dCT };
    });

    const hostageSpawns = spec.hostageSpawns
      ? spec.hostageSpawns.map((h) => {
          const w = nearestWalkable(grid, h.col, h.row, { require3x3: true }) || nearestWalkable(grid, h.col, h.row);
          return { id: h.id, name: h.name, x: (w.col + 0.5) * TILE_SIZE, y: (w.row + 0.5) * TILE_SIZE, layer: h.layer || 0 };
        })
      : [];

    const rescueZone = spec.rescueZone
      ? (() => {
          const w = nearestWalkable(grid, spec.rescueZone.col, spec.rescueZone.row, { require3x3: true }) || nearestWalkable(grid, spec.rescueZone.col, spec.rescueZone.row);
          return { x: (w.col + 0.5) * TILE_SIZE, y: (w.row + 0.5) * TILE_SIZE, radius: spec.rescueZone.radius, layer: 0 };
        })()
      : null;

    // Verify same-layer T->CT connectivity (or portal connectivity for multi-floor Vertigo)
    if (tLayer === ctLayer) {
      const dTeams = bfsDist(grid, tPt, ctPt);
      if (dTeams < 0) throw new Error(`${spec.id}: T cannot reach CT on layer ${tLayer}`);
    } else {
      // Multi-floor spawn connectivity: T must reach >=1 portal on tLayer and CT must reach its paired destination on ctLayer
      let connectedPortals = 0;
      for (const fp of floorPortals) {
        const aPt = { col: Math.floor(fp.x / TILE_SIZE), row: Math.floor(fp.y / TILE_SIZE) };
        const bPt = { col: Math.floor(fp.destX / TILE_SIZE), row: Math.floor(fp.destY / TILE_SIZE) };
        const fromT = fp.fromLayer === tLayer ? bfsDist(tGrid, tPt, aPt) : bfsDist(tGrid, tPt, bPt);
        const toCT = fp.toLayer === ctLayer ? bfsDist(ctGrid, ctPt, bPt) : bfsDist(ctGrid, ctPt, aPt);
        if (fromT >= 0 && toCT >= 0) connectedPortals += 1;
      }
      if (connectedPortals === 0) throw new Error(`${spec.id}: no portal connects T (layer ${tLayer}) and CT (layer ${ctLayer})`);
    }

    // Verify lower-layer portals reach any lower bombsite (e.g., Nuke B Site)
    if (lowerGrid && floorPortals.length > 0) {
      for (const s of snappedSites) {
        if (s.layer !== 1) continue;
        const sPt = { col: Math.floor(s.x / TILE_SIZE), row: Math.floor(s.y / TILE_SIZE) };
        let ok = false;
        for (const fp of floorPortals) {
          const lp = fp.toLayer === 1
            ? { col: Math.floor(fp.destX / TILE_SIZE), row: Math.floor(fp.destY / TILE_SIZE) }
            : { col: Math.floor(fp.x / TILE_SIZE), row: Math.floor(fp.y / TILE_SIZE) };
          if (bfsDist(lowerGrid, lp, sPt) >= 0) ok = true;
        }
        if (!ok) throw new Error(`${spec.id}: lower site ${s.id} unreachable from floor portals`);
      }
    }

    // Collect interactive door definitions with pixel coords
    const doors = (spec.doors || []).map((d, i) => ({
      id: `${spec.id}_door_${i}`,
      tx: d.col,
      ty: d.row,
      x: (d.col + 0.5) * TILE_SIZE,
      y: (d.row + 0.5) * TILE_SIZE,
      orientation: d.orientation || 'h',
      material: d.material || 'wood',
      layer: d.layer || 0,
      label: d.label || 'Door',
    }));

    compiledMaps.push({
      id: spec.id,
      name: spec.name,
      modeType: spec.modeType,
      surface: spec.surface || 'concrete',
      wingmanSite: spec.wingmanSite || 'A',
      hasLowerLayer: Boolean(lowerGridRows),
      isUnderpassOnly: Boolean(spec.underpassSpec && !spec.lowerRadarName),
      defaultTrack: spec.defaultTrack,
      accentColor: spec.accentColor,
      wallRimColor: spec.wallRimColor,
      crateColor: spec.crateColor,
      themeTint: spec.themeTint,
      tileSize: TILE_SIZE,
      cols: GRID,
      rows: GRID,
      width: GRID * TILE_SIZE,
      height: GRID * TILE_SIZE,
      worldSrc: `assets/cs2-maps/${spec.id}_world.png`,
      radarSrc: `assets/cs2-maps/${spec.id}_radar.png`,
      lowerWorldSrc,
      lowerRadarSrc,
      iconSrc: `assets/cs2-icons/${spec.id}.svg`,
      sites: snappedSites.map(({ id, x, y, radius, layer }) => ({ id, x, y, radius, layer })),
      hostageSpawns,
      rescueZone,
      tSpawns,
      ctSpawns,
      doors,
      floorPortals,
      attackRoutes: {
        A: snapWaypoints(grid, spec.routes.A, lowerGrid),
        B: snapWaypoints(grid, spec.routes.B, lowerGrid),
      },
      ctPatrols: snapWaypoints(ctGrid, spec.ctPatrols, grid),
      tPatrols: snapWaypoints(tGrid, spec.tPatrols, grid),
      callouts: spec.callouts,
      gridRows: primaryConv.rows,
      lowerGridRows,
    });

    console.log(
      `[OK] ${spec.id} (128x128${lowerGridRows ? '+LOWER' : ''}) | crates:${primaryConv.stats.crates} doors:${primaryConv.stats.doors} glass:${primaryConv.stats.glass} vents:${primaryConv.stats.vents} portals:${floorPortals.length}`
    );
  }

  await fsp.writeFile(
    OUT_DATA_JS,
    `// Auto-generated by tools/extract-cs2-maps.mjs (128x128 strict volumetric CS2 maps + 2-floor layers)\nexport const CS2_MAPS_RAW = ${JSON.stringify(compiledMaps, null, 2)};\n`,
    'utf8'
  );
  console.log(`Wrote ${compiledMaps.length} maps to ${OUT_DATA_JS}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
