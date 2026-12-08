// Offline input: unpack navs.zip and map_data.json from awpy-data release 2000951.
// Run: node tools/refine-cs2-navigation.mjs /path/to/extracted-files
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CS2_MAPS_RAW } from '../src/data/cs2MapsData.js';

const directory = process.argv[2];
if (!directory) throw new Error('Expected a directory containing map_data.json and CS2 .nav files');
const transforms = JSON.parse(await readFile(path.join(directory, 'map_data.json'), 'utf8'));

// This build uses Source 2 NAV v36 with a KV3 v5 metadata header followed by indexed polygons.
function* readPolygons(bytes, transform) {
  if (bytes.readUInt32LE(0) !== 0xfeedface || bytes.readUInt32LE(4) !== 36 ||
      bytes.readUInt32LE(16) !== 0x4b563305 || bytes.readUInt32LE(72) || bytes.readUInt32LE(76)) {
    throw new Error('Unsupported NAV header');
  }
  const compressed = bytes.readUInt32LE(36) !== 0;
  let offset = 136 + bytes.readUInt32LE(84) + bytes.readUInt32LE(compressed ? 92 : 88) + bytes.readUInt32LE(compressed ? 100 : 96);
  function uint() {
    const value = bytes.readUInt32LE(offset);
    offset += 4;
    return value;
  }
  const corners = Array.from({ length: uint() }, () => {
    const x = (bytes.readFloatLE(offset) - transform.pos_x) / (8 * transform.scale);
    const y = (transform.pos_y - bytes.readFloatLE(offset + 4)) / (8 * transform.scale);
    const z = bytes.readFloatLE(offset + 8);
    offset += 12;
    return { x, y, z };
  });
  const count = uint();
  for (let i = 0; i < count; i++) {
    const polygon = Array.from({ length: bytes[offset++] }, () => corners[uint()]);
    offset += 4;
    yield polygon;
  }
}

// Sample polygon interiors at four samples per tile axis. Rasterise each height separately
// so the floor underneath a balcony can coexist at exactly the same screen coordinate.
const samples = 4;
function rasterize(map, data, transform) {
  const width = map.cols * samples;
  const height = map.rows * samples;
  const masks = [new Uint8Array(width * height), new Uint8Array(width * height)];
  const inclines = [new Uint8Array(map.cols * map.rows), new Uint8Array(map.cols * map.rows)];
  for (const poly of readPolygons(data, transform)) {
    const z = poly.reduce((sum, p) => sum + p.z, 0) / poly.length;
    // Surface normal from non-collinear corners, in radar XY and Source height units.
    let heading = 0;
    for (let i = 2; i < poly.length; i++) {
      const [a, b] = poly, c = poly[i];
      const bx = b.x - a.x, by = b.y - a.y, cx = c.x - a.x, cy = c.y - a.y;
      const det = bx * cy - by * cx;
      if (Math.abs(det) < 0.0001) continue;
      const riseX = ((b.z - a.z) * cy - (c.z - a.z) * by) / det;
      const riseY = (bx * (c.z - a.z) - cx * (b.z - a.z)) / det;
      const grade = Math.hypot(riseX, riseY) / (8 * transform.scale);
      if (grade >= 0.1 && grade <= 1) heading = 1 + (Math.round(Math.atan2(riseY, riseX) * 4 / Math.PI) + 8) % 8;
      break;
    }
    const minY = Math.max(0, Math.ceil(Math.min(...poly.map(p => p.y)) * samples - 0.5));
    const maxY = Math.min(height - 1, Math.floor(Math.max(...poly.map(p => p.y)) * samples - 0.5));
    for (let row = minY; row <= maxY; row++) {
      const y = (row + 0.5) / samples;
      const hits = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        if ((a.y > y) !== (b.y > y)) hits.push(a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y));
      }
      hits.sort((a, b) => a - b);
      for (let i = 0; i + 1 < hits.length; i += 2) {
        for (let col = Math.max(0, Math.ceil(hits[i] * samples - 0.5)); col < Math.min(width, hits[i + 1] * samples - 0.5); col++) {
          const x = (col + 0.5) / samples;
          const palace = map.id === 'de_mirage' && x >= 78.9 && x < 109 && y >= 83 && y < 104 && z > -128;
          const tunnel = map.id === 'de_mirage' && x >= 52 && x < 72 && y >= 28 && y < 59 && z < -248;
          const apartments = map.id === 'de_inferno' && x >= 74 && x < 108 && y >= 89 && y < 116 && z > 185;
          const lower = transform.verticalsections && z < Number(transform.verticalsections.lower.AltitudeMax);
          const layer = palace || tunnel || apartments || lower ? 1 : 0;
          masks[layer][row * width + col] = 1;
          if (heading && (row % samples === 2) && (col % samples === 2)) {
            inclines[layer][Math.floor(row / samples) * map.cols + Math.floor(col / samples)] = heading;
          }
        }
      }
    }
  }
  const coverageByLayer = masks.map(mask => {
    const coverage = new Uint8Array(map.cols * map.rows);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) coverage[(y >> 2) * map.cols + (x >> 2)] += mask[y * width + x];
    }
    return coverage;
  });
  return { coverageByLayer, inclines };
}

function refine(map, rows, coverage, layer, otherCoverage) {
  const anchors = [...map.tSpawns, ...map.ctSpawns, ...map.sites, ...map.hostageSpawns, ...map.doors, map.rescueZone]
    .filter(p => p && (p.layer || 0) === layer);
  for (const p of map.floorPortals) {
    anchors.push(p.fromLayer === layer ? p : { x: p.destX, y: p.destY });
  }
  return rows.map((row, y) => Array.from(row, (tile, x) => {
    if (!x || !y || x === map.cols - 1 || y === map.rows - 1) return '#';
    const i = y * map.cols + x;

    if (layer && (map.isUnderpassOnly || map.id === 'de_inferno')) return coverage[i] >= 2 ? '.' : '#';
    // On a single-image radar the interior of an upstairs room can appear open
    // at ground level. Keep genuine lower surfaces underneath its balcony.
    const upstairs = (map.id === 'de_mirage' && x >= 79 && y >= 83) ||
      (map.id === 'de_inferno' && x >= 74 && y >= 89);
    if (!layer && upstairs && !coverage[i] && otherCoverage[i] >= 4) return '#';
    if ('DGVCH'.includes(tile)) return tile;
    if (coverage[i] >= 9) return tile === '#' ? '.' : tile;
    if (anchors.some(p => Math.abs(p.x / map.tileSize - x - 0.5) <= 2 && Math.abs(p.y / map.tileSize - y - 0.5) <= 2)) return tile;
    // NAV is inset from physical walls. Retain the radar edge within one tile of
    // a sampled surface; seal unsupported radar-only space beyond that margin.
    let near = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) near += coverage[i + dy * map.cols + dx];
    return near ? tile : '#';
  }).join(''));
}

// Store only corrections to the extracted radar, leaving Steam art out of the repository.
const corrections = {};
const slopes = {};
for (const map of CS2_MAPS_RAW) {
  const { coverageByLayer, inclines } = rasterize(map, await readFile(path.join(directory, map.id + '.nav')), transforms[map.id]);
  slopes[map.id] = inclines.map(grid => {
    const runs = [];
    for (let y = 0; y < map.rows; y++) {
      for (let x = 0; x < map.cols;) {
        if (!grid[y * map.cols + x]) { x++; continue; }
        const start = x;
        while (x < map.cols && grid[y * map.cols + x]) x++;
        runs.push([start, y, grid.slice(y * map.cols + start, y * map.cols + x).join('')]);
      }
    }
    return runs;
  });
  corrections[map.id] = [map.gridRows, map.lowerGridRows].map((rows, layer) => {
    if (!rows && map.id === 'de_inferno') rows = Array(map.rows).fill('#'.repeat(map.cols));
    if (!rows) return [];
    const corrected = refine(map, rows, coverageByLayer[layer], layer, coverageByLayer[1 - layer]);
    const spans = [];
    for (let y = 0; y < rows.length; y++) {
      for (let x = 0; x < rows[y].length;) {
        if (rows[y][x] === corrected[y][x]) { x++; continue; }
        const start = x++;
        while (x < rows[y].length && rows[y][x] !== corrected[y][x]) x++;
        spans.push([start, y, corrected[y].slice(start, x)]);
      }
    }
    return spans;
  });
}
function encodeTable(name, table) {
  const lines = Object.entries(table).map(([id, layers]) => '  ' + id + ': ' + JSON.stringify(layers));
  return 'export const ' + name + ' = {\n' + lines.join(',\n') + '\n};\n';
}

await writeFile(new URL('../src/data/cs2Navigation.js', import.meta.url),
  '// Generated from CS2 build 2000951 by tools/refine-cs2-navigation.mjs\n' +
  encodeTable('NAV_EDITS', corrections) + encodeTable('NAV_SLOPES', slopes));
