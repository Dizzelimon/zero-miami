import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

test('All ES imports in src/main.js exist and every DOM ID matches index.html', async () => {
  const mainSrc = await fs.readFile(path.join(ROOT, 'src', 'main.js'), 'utf8');
  const html = await fs.readFile(path.join(ROOT, 'index.html'), 'utf8');

  const modExports = new Map();
  for (const m of mainSrc.matchAll(/import\s*\{([^}]+)\}\s*from\s*'([^']+)'/g)) {
    const syms = m[1].split(',').map((s) => s.trim()).filter(Boolean);
    const rel = m[2].replace(/^\.\//, '');
    const fullModUrl = new URL(`../src/${rel}`, import.meta.url).href;
    if (!modExports.has(fullModUrl)) {
      const ns = await import(fullModUrl);
      modExports.set(fullModUrl, Object.keys(ns));
    }
    const available = modExports.get(fullModUrl);
    for (const sym of syms) {
      assert.ok(available.includes(sym), `Missing export '${sym}' in src/${rel}`);
    }
  }

  for (const m of mainSrc.matchAll(/getElementById\('([^']+)'\)/g)) {
    const id = m[1];
    assert.ok(html.includes(`id="${id}"`), `Missing DOM element id="${id}" in index.html`);
  }
});

test('Server and Electron define audio/image MIME types (.wav, .mp3, .ogg, .svg, .png)', async () => {
  const serverSrc = await fs.readFile(path.join(ROOT, 'server.mjs'), 'utf8');
  const electronSrc = await fs.readFile(path.join(ROOT, 'electron', 'main.cjs'), 'utf8');

  for (const [name, src] of [['server.mjs', serverSrc], ['electron/main.cjs', electronSrc]]) {
    for (const ext of ['.wav', '.mp3', '.ogg', '.svg', '.png']) {
      assert.ok(src.includes(`'${ext}'`), `${name} missing ${ext} MIME`);
    }
  }
});

test('All 9 CS2 map radars, world PNGs, 2-floor lower textures, and SVG map badges exist', {
  skip: !process.env.ZERO_REQUIRE_STEAM && ['cs2-maps', 'cs2-icons'].every(dir => !existsSync(path.join(ROOT, 'assets', dir)))
    ? 'Optional local Steam exports are absent' : false,
}, async () => {
  const allMaps = [
    'de_mirage', 'de_dust2', 'de_inferno', 'de_anubis', 'cs_office',
    'de_ancient', 'de_nuke', 'de_overpass', 'de_vertigo',
  ];
  for (const id of allMaps) {
    const radar = await fs.stat(path.join(ROOT, 'assets', 'cs2-maps', `${id}_radar.png`));
    const world = await fs.stat(path.join(ROOT, 'assets', 'cs2-maps', `${id}_world.png`));
    const svg = await fs.readFile(path.join(ROOT, 'assets', 'cs2-icons', `${id}.svg`), 'utf8');
    assert.ok(radar.size > 5000, `${id}_radar.png too small`);
    assert.ok(world.size > 10000, `${id}_world.png too small`);
    assert.ok(svg.includes('<svg') && svg.includes('</svg>'), `${id}.svg invalid`);
  }
  for (const lowerId of ['de_nuke_lower', 'de_vertigo_lower']) {
    const radar = await fs.stat(path.join(ROOT, 'assets', 'cs2-maps', `${lowerId}_radar.png`));
    const world = await fs.stat(path.join(ROOT, 'assets', 'cs2-maps', `${lowerId}_world.png`));
    assert.ok(radar.size > 5000, `${lowerId}_radar.png too small`);
    assert.ok(world.size > 10000, `${lowerId}_world.png too small`);
  }
});
