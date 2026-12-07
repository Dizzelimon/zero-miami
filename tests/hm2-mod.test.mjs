import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const PROJECT_LEVELS = [
  { dir: path.join(ROOT, 'hm2-mod', 'single', 'zero-channel-relay-07'), floors: 2, title: 'ZERO CHANNEL RELAY 07' },
  { dir: path.join(ROOT, 'hm2-mod', 'single', 'zero-channel-substation-09'), floors: 1, title: 'ZERO CHANNEL SUB 09' },
];

const STEAM_MY_GAMES = path.join(
  process.env.USERPROFILE || os.homedir(),
  'Documents',
  'My Games',
  'HotlineMiami2',
  'Levels',
  'single'
);

async function validateLevelDir(levelDir, expectedFloors, expectedTitle) {
  const hlmRaw = await fs.readFile(path.join(levelDir, 'level.hlm'), 'utf8');
  const hlmLines = hlmRaw.trimEnd().split(/\r?\n/);
  assert.equal(hlmLines.length, 23, `Expected 23 lines in ${levelDir}/level.hlm`);
  assert.equal(hlmLines[0], expectedTitle);
  assert.equal(Number(hlmLines[1]), expectedFloors - 1);

  // Bounds must be multiples of 16
  for (let i = 9; i <= 12; i += 1) {
    assert.equal(Number(hlmLines[i]) % 16, 0, `Bound line ${i} must be divisible by 16`);
  }

  // Cover PNG signature check
  const pngBuf = await fs.readFile(path.join(levelDir, 'level.png'));
  assert.deepEqual(Array.from(pngBuf.subarray(0, 4)), [137, 80, 78, 71]);

  for (let f = 0; f < expectedFloors; f += 1) {
    for (const ext of ['obj', 'wll', 'tls', 'play', 'npc', 'itm', 'csf']) {
      const stat = await fs.stat(path.join(levelDir, `level${f}.${ext}`));
      assert.ok(stat.size > 0, `level${f}.${ext} must be non-empty`);
    }

    const wllLines = (await fs.readFile(path.join(levelDir, `level${f}.wll`), 'utf8')).trimEnd().split(/\r?\n/);
    assert.equal(wllLines.length % 5, 0, `level${f}.wll must have 5 lines per wall`);

    const tlsLines = (await fs.readFile(path.join(levelDir, `level${f}.tls`), 'utf8')).trimEnd().split(/\r?\n/);
    assert.equal(tlsLines.length % 6, 0, `level${f}.tls must have 6 lines per tile`);

    const objRaw = await fs.readFile(path.join(levelDir, `level${f}.obj`), 'utf8');
    if (f === 0) {
      assert.ok(objRaw.includes('1582'), 'Floor 0 must contain player object parent 1582');
      assert.ok(objRaw.includes('2412'), 'Floor 0 must contain EntrySprite 2412');
      assert.ok(objRaw.includes('2401'), 'Floor 0 must contain starter weapons 2401');
    }
    assert.ok(/^10$/m.test(objRaw), `Floor ${f} must contain enemy objects`);
  }
}

test('HM2 mod levels exist and match format specification in both project and My Games', async () => {
  for (const lvl of PROJECT_LEVELS) {
    await validateLevelDir(lvl.dir, lvl.floors, lvl.title);
    const installedDir = path.join(STEAM_MY_GAMES, path.basename(lvl.dir));
    await validateLevelDir(installedDir, lvl.floors, lvl.title);
  }
});
