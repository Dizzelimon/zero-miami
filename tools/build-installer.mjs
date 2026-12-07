import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const LOCAL_APP_DATA = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
const DIST_DIR = path.join(ROOT, 'dist', 'ZeroChannel-win32-x64');
const OUT_FILE = path.join(ROOT, 'dist', 'ZeroMiami-Setup.exe');
const NSI_TEMPLATE = path.join(ROOT, 'tools', 'installer.nsi');
const ICON_FILE = path.join(ROOT, 'assets', 'icon.ico');
const SIDEBAR_BMP = path.join(ROOT, 'assets', 'installer-sidebar.bmp');
const HEADER_BMP = path.join(ROOT, 'assets', 'installer-header.bmp');

async function exists(p) {
  return fs.access(p).then(() => true).catch(() => false);
}

async function findMakeNsis() {
  const candidates = [
    path.join(LOCAL_APP_DATA, 'electron-builder', 'Cache', 'nsis', 'nsis-3.0.4.1', 'makensis.exe'),
    'C:\\Program Files (x86)\\NSIS\\makensis.exe',
    'C:\\Program Files\\NSIS\\makensis.exe',
  ];

  // Also scan electron-builder NSIS cache for any version folder
  const cacheNsisRoot = path.join(LOCAL_APP_DATA, 'electron-builder', 'Cache', 'nsis');
  try {
    const entries = await fs.readdir(cacheNsisRoot, { withFileTypes: true });
    for (const e of entries) {
      if (e.isDirectory() && e.name.startsWith('nsis-')) {
        candidates.unshift(path.join(cacheNsisRoot, e.name, 'makensis.exe'));
      }
    }
  } catch {
    // ignore
  }

  for (const c of candidates) {
    if (await exists(c)) return c;
  }
  return null;
}

async function main() {
  const pkg = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
  const appVersion = pkg.version || '3.0.0';

  const makensis = await findMakeNsis();
  if (!makensis) {
    throw new Error('NSIS makensis.exe not found in electron-builder cache or Program Files.');
  }
  if (!(await exists(path.join(DIST_DIR, 'ZeroChannel.exe')))) {
    throw new Error(`Built app not found at ${DIST_DIR}. Run npm run build:exe first.`);
  }
  for (const reqFile of [ICON_FILE, SIDEBAR_BMP, HEADER_BMP]) {
    if (!(await exists(reqFile))) {
      throw new Error(`Missing branding asset: ${reqFile}. Run npm run build:ico first.`);
    }
  }

  // Write a UTF-8 WITH BOM copy of installer.nsi into temp so NSIS 3.0.4 parses Cyrillic 100% cleanly
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zm-nsis-'));
  try {
    const rawNsi = await fs.readFile(NSI_TEMPLATE, 'utf8');
    const cleanNsi = rawNsi.replace(/^\uFEFF/, '');
    const bomNsiPath = path.join(tmpDir, 'installer.nsi');
    await fs.writeFile(bomNsiPath, `\uFEFF${cleanNsi}`, 'utf8');

    console.log(`1. Compiling installer via ${makensis}...`);
    console.log(`   Source: ${DIST_DIR}`);
    console.log(`   Output: ${OUT_FILE}`);
    console.log('   Compression: LZMA solid (this takes ~20-45 seconds)...');

    execFileSync(
      makensis,
      [
        '/V3',
        `/DAPP_VERSION=${appVersion}`,
        `/DDIST_DIR=${DIST_DIR}`,
        `/DOUT_FILE=${OUT_FILE}`,
        `/DICON_FILE=${ICON_FILE}`,
        `/DSIDEBAR_BMP=${SIDEBAR_BMP}`,
        `/DHEADER_BMP=${HEADER_BMP}`,
        bomNsiPath,
      ],
      { stdio: 'inherit' }
    );

    const st = await fs.stat(OUT_FILE);
    const mb = (st.size / (1024 * 1024)).toFixed(2);
    console.log(`\nBuilt standalone Windows installer: ${OUT_FILE} (${mb} MB)`);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
