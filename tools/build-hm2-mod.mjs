import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const PROJECT_HM2_DIR = path.join(ROOT, 'hm2-mod', 'single');
const MY_GAMES_HM2_DIR = path.join(
  process.env.USERPROFILE || os.homedir(),
  'Documents',
  'My Games',
  'HotlineMiami2',
  'Levels',
  'single'
);

// CRC32 helper for minimal valid PNG cover generation
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function makeCoverPng(width, height, primaryRgb, accentRgb) {
  const rows = [];
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * 3);
    row[0] = 0; // filter none
    for (let x = 0; x < width; x += 1) {
      const border = x < 2 || y < 2 || x >= width - 2 || y >= height - 2;
      const stripe = ((x + y) % 8) < 2;
      const col = border ? accentRgb : stripe ? accentRgb : primaryRgb;
      const idx = 1 + x * 3;
      row[idx] = col[0];
      row[idx + 1] = col[1];
      row[idx + 2] = col[2];
    }
    rows.push(row);
  }
  const raw = Buffer.concat(rows);
  const idat = zlib.deflateSync(raw);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createFloorBuilder() {
  return {
    tiles: [],
    walls: [],
    doors: [],
    objects: [],
    entries: [],
    transitions: [],
  };
}

function fillFloorRect(floor, x1, y1, x2, y2, tileId = 2, tileX = 0, tileY = 0) {
  for (let y = y1; y < y2; y += 16) {
    for (let x = x1; x < x2; x += 16) {
      floor.tiles.push({ tileId, tileX, tileY, x, y, depth: 1001 });
    }
  }
}

function addHWallSegment(floor, x1, x2, y, gapXs = []) {
  for (let x = x1; x < x2; x += 32) {
    if (gapXs.includes(x)) continue;
    floor.walls.push({ objectId: 7, spriteId: 62, x, y });
  }
}

function addVWallSegment(floor, x, y1, y2, gapYs = []) {
  for (let y = y1; y < y2; y += 32) {
    if (gapYs.includes(y)) continue;
    floor.walls.push({ objectId: 8, spriteId: 63, x, y });
  }
}

function addDoor(floor, orientation, x, y, locked = 0) {
  if (orientation === 'V') {
    floor.doors.push({ objectId: 25, spriteId: 91, x, y, locked, cutscene: 0 });
  } else {
    floor.doors.push({ objectId: 26, spriteId: 92, x, y, locked, cutscene: 0 });
  }
}

function addPlayer(floor, { x, y, angle = 0, objectId = 2387, spriteId = 4162 }) {
  floor.objects.push({ parentId: 1582, x, y, spriteId, angle, objectId, frame: 0 });
}

function addWeapon(floor, { x, y, angle = 0, objectId, spriteId }) {
  floor.objects.push({ parentId: 2401, x, y, spriteId, angle, objectId, frame: 0 });
}

function addEnemy(floor, { x, y, angle = 180, objectId, spriteId }) {
  floor.objects.push({ parentId: 10, x, y, spriteId, angle, objectId, frame: 0 });
}

function addEntry(floor, { x, y, wTiles = 2, hTiles = 2, horDir = 1, verDir = 0 }) {
  floor.entries.push({ x, y, wTiles, hTiles, horDir, verDir });
}

function addTransition(floor, { cx, cy, wTiles = 2, hTiles = 2, horDir = 0, verDir = -1, targetFloor, offsetX = 0, offsetY = 0 }) {
  floor.transitions.push({ cx, cy, wTiles, hTiles, horDir, verDir, targetFloor, offsetX, offsetY });
}

function serializeLevel(spec) {
  const hlmLines = [
    spec.name,
    String(spec.floors.length - 1),
    spec.author,
    '0',
    String(spec.sRank),
    String(spec.characterId),
    '1',
    String(spec.maskId),
    String(spec.musicId),
    String(spec.bounds.left),
    String(spec.bounds.top),
    String(spec.bounds.right),
    String(spec.bounds.bottom),
    String(spec.backgroundId),
    '0',
    spec.hour,
    spec.minute,
    spec.day,
    spec.month,
    spec.year,
    spec.city,
    spec.state,
    spec.address,
  ];

  const files = {
    'level.hlm': hlmLines.join('\r\n') + '\r\n',
    'level.png': makeCoverPng(34, 57, spec.coverPrimary, spec.coverAccent),
  };

  spec.floors.forEach((floor, idx) => {
    const objLines = [];
    const wllLines = [];
    const tlsLines = [];
    const playLines = [String(spec.characterId), String(spec.maskId)];

    for (const o of floor.objects) {
      objLines.push(
        String(o.parentId),
        String(o.x),
        String(o.y),
        String(o.spriteId),
        String(o.angle),
        String(o.objectId),
        String(o.frame)
      );
      playLines.push(
        String(o.objectId),
        String(o.x),
        String(o.y),
        String(o.spriteId),
        String(o.angle),
        String(o.frame)
      );
    }

    for (const d of floor.doors) {
      objLines.push(
        String(d.objectId),
        String(d.x),
        String(d.y),
        String(d.spriteId),
        '0',
        String(d.locked),
        String(d.cutscene)
      );
      playLines.push(
        String(d.objectId),
        String(d.x),
        String(d.y),
        String(d.spriteId),
        '0',
        String(d.locked),
        String(d.cutscene)
      );
    }

    for (const e of floor.entries) {
      const objObj = e.horDir !== 0 ? 4356 : 4355;
      const playObj = e.horDir !== 0 ? 302 : 303;
      objLines.push(
        '2412',
        String(e.x),
        String(e.y),
        String(e.wTiles),
        String(e.hTiles),
        String(objObj),
        String(e.horDir),
        String(e.verDir)
      );
      playLines.push(
        String(playObj),
        String(e.x),
        String(e.y),
        String(e.wTiles),
        String(e.hTiles),
        String(e.horDir + e.verDir)
      );
    }

    for (const t of floor.transitions) {
      objLines.push(
        '2297',
        String(t.cx),
        String(t.cy),
        String(t.wTiles),
        String(t.hTiles),
        String(t.horDir),
        String(t.verDir),
        String(t.targetFloor),
        String(t.offsetX),
        String(t.offsetY)
      );
      playLines.push(
        '124',
        String(t.cx),
        String(t.cy),
        String(t.wTiles),
        String(t.hTiles),
        String(t.horDir),
        String(t.verDir),
        String(t.targetFloor),
        String(t.offsetX),
        String(t.offsetY)
      );
    }

    const sortedWalls = [...floor.walls].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
    for (const w of sortedWalls) {
      wllLines.push(String(w.objectId), String(w.x), String(w.y), String(w.spriteId), '0');
      playLines.push(String(w.objectId), String(w.x), String(w.y), String(w.spriteId), '0', '0');
    }

    for (const tl of floor.tiles) {
      tlsLines.push(
        String(tl.tileId),
        String(tl.tileX),
        String(tl.tileY),
        String(tl.x),
        String(tl.y),
        String(tl.depth)
      );
    }

    files[`level${idx}.obj`] = objLines.join('\r\n') + (objLines.length ? '\r\n' : '');
    files[`level${idx}.wll`] = wllLines.join('\r\n') + (wllLines.length ? '\r\n' : '');
    files[`level${idx}.tls`] = tlsLines.join('\r\n') + (tlsLines.length ? '\r\n' : '');
    files[`level${idx}.play`] = playLines.join('\r\n') + '\r\n';
    files[`level${idx}.npc`] = '0\r\n';
    files[`level${idx}.itm`] = '0\r\n';
    files[`level${idx}.csf`] = '0\r\n-1\r\n0\r\n';
  });

  return files;
}

// Level 1: ZERO CHANNEL: RELAY 07 (2 floors: ground relay wings A/B + upper core)
function buildRelay07Hm2Spec() {
  const f0 = createFloorBuilder();
  fillFloorRect(f0, 64, 64, 1088, 640, 2, 0, 0);

  // Outer perimeter (64..1088, 64..640)
  addHWallSegment(f0, 64, 1088, 64);
  addHWallSegment(f0, 64, 1088, 640);
  addVWallSegment(f0, 64, 64, 640, [320, 352]); // West entry door gap
  addVWallSegment(f0, 1088, 64, 640);

  // West Control Room divider at x=320 with 3 passages (North y=128, Mid y=320..352, South y=512)
  addVWallSegment(f0, 320, 64, 640, [128, 320, 352, 512]);
  addDoor(f0, 'V', 320, 128);
  addDoor(f0, 'V', 320, 512);

  // North Gallery divider at y=224 (x=320..1088), passages at x=544, 800, 992
  addHWallSegment(f0, 320, 1088, 224, [544, 800, 992]);
  addDoor(f0, 'H', 544, 224);

  // South Tech Channel divider at y=448 (x=320..1088), passages at x=544, 800, 992
  addHWallSegment(f0, 320, 1088, 448, [544, 800, 992]);
  addDoor(f0, 'H', 544, 448);

  // East Guard Post divider at x=896 (y=224..448), doorway at y=320
  addVWallSegment(f0, 896, 224, 448, [320]);
  addDoor(f0, 'V', 896, 320);

  // South Tech Channel tactical baffles
  addVWallSegment(f0, 480, 512, 576);
  addVWallSegment(f0, 672, 480, 544);

  // Entry & Player (Hammer)
  addEntry(f0, { x: 64, y: 320, wTiles: 2, hTiles: 4, horDir: 1, verDir: 0 });
  addPlayer(f0, { x: 128, y: 352, angle: 0, objectId: 2387, spriteId: 4162 });

  // Starter loadout rack in Control Room (CS2-inspired weapon choice!)
  addWeapon(f0, { x: 208, y: 272, angle: 0, objectId: 880, spriteId: 1458 });  // Silencer
  addWeapon(f0, { x: 208, y: 312, angle: 0, objectId: 178, spriteId: 303 });   // Uzi (Impulse)
  addWeapon(f0, { x: 208, y: 392, angle: 0, objectId: 724, spriteId: 1194 });  // M16 (Carbine)
  addWeapon(f0, { x: 208, y: 432, angle: 0, objectId: 177, spriteId: 304 });   // Shotgun

  // Transition to Floor 1 (Core Room in East Guard Post)
  addTransition(f0, { cx: 1024, cy: 336, wTiles: 2, hTiles: 4, horDir: 1, verDir: 0, targetFloor: 1, offsetX: 0, offsetY: 0 });

  // 8 Guards across Site A, Mid, Site B, East
  addEnemy(f0, { x: 520, y: 144, angle: 180, objectId: 1534, spriteId: 2680 }); // North Patrol
  addEnemy(f0, { x: 860, y: 120, angle: 180, objectId: 1533, spriteId: 2679 }); // Site A Guard 1
  addEnemy(f0, { x: 980, y: 168, angle: 180, objectId: 1533, spriteId: 2680 }); // Site A Guard 2
  addEnemy(f0, { x: 560, y: 336, angle: 180, objectId: 1534, spriteId: 2679 }); // Mid Patrol
  addEnemy(f0, { x: 740, y: 336, angle: 180, objectId: 1531, spriteId: 2681 }); // Mid Melee
  addEnemy(f0, { x: 560, y: 544, angle: 180, objectId: 1534, spriteId: 2680 }); // South Patrol
  addEnemy(f0, { x: 920, y: 560, angle: 180, objectId: 1533, spriteId: 2679 }); // Site B Guard
  addEnemy(f0, { x: 960, y: 336, angle: 180, objectId: 1533, spriteId: 2680 }); // East Post Guard

  // Floor 1: Relay Core Upper Deck
  const f1 = createFloorBuilder();
  fillFloorRect(f1, 256, 128, 1088, 576, 2, 0, 0);
  addHWallSegment(f1, 256, 1088, 128);
  addHWallSegment(f1, 256, 1088, 576);
  addVWallSegment(f1, 256, 128, 576);
  addVWallSegment(f1, 1088, 128, 576);

  // Core room interior dividers
  addVWallSegment(f1, 768, 128, 576, [224, 448]);
  addDoor(f1, 'V', 768, 224);
  addDoor(f1, 'V', 768, 448);
  addHWallSegment(f1, 256, 768, 352, [480]);
  addDoor(f1, 'H', 480, 352);

  addTransition(f1, { cx: 1024, cy: 336, wTiles: 2, hTiles: 4, horDir: 1, verDir: 0, targetFloor: 0, offsetX: 0, offsetY: 0 });
  addEnemy(f1, { x: 840, y: 240, angle: 0, objectId: 1533, spriteId: 2679 });
  addEnemy(f1, { x: 840, y: 460, angle: 0, objectId: 1533, spriteId: 2680 });
  addEnemy(f1, { x: 560, y: 224, angle: 0, objectId: 1534, spriteId: 2680 });
  addEnemy(f1, { x: 400, y: 224, angle: 0, objectId: 1533, spriteId: 2679 });
  addEnemy(f1, { x: 560, y: 480, angle: 0, objectId: 1534, spriteId: 2680 });
  addEnemy(f1, { x: 360, y: 480, angle: 0, objectId: 1531, spriteId: 2681 });

  return {
    folderName: 'zero-channel-relay-07',
    name: 'ZERO CHANNEL RELAY 07',
    author: 'ZERO CHANNEL',
    sRank: 22000,
    characterId: 9, // Hammer
    maskId: -1,
    musicId: 7, // Technoir
    backgroundId: 974, // Cyan
    bounds: { left: 0, top: 0, right: 1152, bottom: 704 },
    hour: '23',
    minute: '40',
    day: '06',
    month: '12',
    year: '1991',
    city: 'RELAY 07',
    state: 'ZERO',
    address: 'NODE A/B',
    coverPrimary: [10, 36, 48],
    coverAccent: [37, 240, 216],
    floors: [f0, f1],
  };
}

// Level 2: ZERO CHANNEL: SUBSTATION 09 (1 high-intensity tactical floor)
function buildSubstation09Hm2Spec() {
  const f0 = createFloorBuilder();
  fillFloorRect(f0, 64, 64, 1088, 640, 2, 0, 0);

  // Outer perimeter
  addHWallSegment(f0, 64, 1088, 64);
  addHWallSegment(f0, 64, 1088, 640);
  addVWallSegment(f0, 64, 64, 640, [320, 352]);
  addVWallSegment(f0, 1088, 64, 640);

  // Inner transformer hall layout
  addVWallSegment(f0, 288, 64, 640, [160, 320, 480]);
  addDoor(f0, 'V', 288, 160);
  addDoor(f0, 'V', 288, 480);

  // North Turbine Hall (Site A) & South Cable Duct (Site B)
  addHWallSegment(f0, 288, 1088, 256, [448, 704, 960]);
  addHWallSegment(f0, 288, 1088, 448, [448, 704, 960]);
  addDoor(f0, 'H', 448, 256);
  addDoor(f0, 'H', 704, 448);

  // Mid Central Transformer Pillars
  addVWallSegment(f0, 576, 320, 384);
  addVWallSegment(f0, 832, 320, 384);

  addEntry(f0, { x: 64, y: 320, wTiles: 2, hTiles: 4, horDir: 1, verDir: 0 });
  addPlayer(f0, { x: 128, y: 352, angle: 0, objectId: 763, spriteId: 1243 }); // Cop

  // Arsenal in Spawn Vestibule
  addWeapon(f0, { x: 208, y: 288, angle: 0, objectId: 882, spriteId: 1459 }); // MP5
  addWeapon(f0, { x: 208, y: 352, angle: 0, objectId: 724, spriteId: 1194 }); // M16
  addWeapon(f0, { x: 208, y: 416, angle: 0, objectId: 177, spriteId: 304 });  // Shotgun

  // 10 Police Guards
  addEnemy(f0, { x: 480, y: 160, angle: 180, objectId: 933, spriteId: 1558 });
  addEnemy(f0, { x: 760, y: 140, angle: 180, objectId: 934, spriteId: 1551 });
  addEnemy(f0, { x: 980, y: 160, angle: 180, objectId: 934, spriteId: 1558 });
  addEnemy(f0, { x: 460, y: 352, angle: 180, objectId: 939, spriteId: 1553 });
  addEnemy(f0, { x: 680, y: 352, angle: 180, objectId: 933, spriteId: 1551 });
  addEnemy(f0, { x: 960, y: 352, angle: 180, objectId: 934, spriteId: 1558 });
  addEnemy(f0, { x: 480, y: 544, angle: 180, objectId: 933, spriteId: 1558 });
  addEnemy(f0, { x: 760, y: 544, angle: 180, objectId: 934, spriteId: 1551 });
  addEnemy(f0, { x: 960, y: 544, angle: 180, objectId: 934, spriteId: 1558 });
  addEnemy(f0, { x: 640, y: 520, angle: 90, objectId: 939, spriteId: 1553 });

  return {
    folderName: 'zero-channel-substation-09',
    name: 'ZERO CHANNEL SUB 09',
    author: 'ZERO CHANNEL',
    sRank: 18000,
    characterId: 1, // Cop
    maskId: -1,
    musicId: 28, // Roller Mobster
    backgroundId: 1498, // Red
    bounds: { left: 0, top: 0, right: 1152, bottom: 704 },
    hour: '01',
    minute: '15',
    day: '06',
    month: '12',
    year: '1991',
    city: 'SUB 09',
    state: 'ZERO',
    address: 'TURBINE BAY',
    coverPrimary: [48, 14, 24],
    coverAccent: [255, 77, 109],
    floors: [f0],
  };
}

async function writeLevelToDir(baseDir, spec, files) {
  const targetDir = path.join(baseDir, spec.folderName);
  await fs.mkdir(targetDir, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    await fs.writeFile(path.join(targetDir, name), content);
  }
  return targetDir;
}

export async function buildLevels(projectDir = PROJECT_HM2_DIR, installDir = MY_GAMES_HM2_DIR) {
  const specs = [buildRelay07Hm2Spec(), buildSubstation09Hm2Spec()];
  for (const spec of specs) {
    const files = serializeLevel(spec);
    const projOut = await writeLevelToDir(projectDir, spec, files);
    const steamOut = await writeLevelToDir(installDir, spec, files);
    console.log(`Built HM2 level '${spec.name}':`);
    console.log(`  Project copy: ${projOut}`);
    console.log(`  HM2 Steam folder: ${steamOut}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) buildLevels().catch((err) => {
  console.error(err);
  process.exit(1);
});
