import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const LOCAL_APP_DATA = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
const ELECTRON_ZIP = path.join(LOCAL_APP_DATA, 'electron', 'Cache', 'electron-v33.4.11-win32-x64.zip');
const OUT_DIR = path.join(ROOT, 'dist', 'ZeroChannel-win32-x64');
const APP_DIR = path.join(OUT_DIR, 'resources', 'app');
const RCEDIT_EXE = path.join(ROOT, 'node_modules', 'rcedit', 'bin', 'rcedit-x64.exe');
const ICON_PATH = path.join(ROOT, 'assets', 'icon.ico');

async function exists(p) {
  return fs.access(p).then(() => true).catch(() => false);
}

async function main() {
  if (!(await exists(ELECTRON_ZIP))) {
    throw new Error(`Electron cache zip not found: ${ELECTRON_ZIP}`);
  }

  console.log('1. Preparing dist directory...');
  await fs.rm(OUT_DIR, { recursive: true, force: true });
  await fs.mkdir(OUT_DIR, { recursive: true });

  console.log('2. Extracting cached Electron 33.4.11...');
  execFileSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Expand-Archive -LiteralPath '${ELECTRON_ZIP.replace(/'/g, "''")}' -DestinationPath '${OUT_DIR.replace(/'/g, "''")}' -Force`,
    ],
    { stdio: 'inherit' }
  );

  const defaultAsar = path.join(OUT_DIR, 'resources', 'default_app.asar');
  if (await exists(defaultAsar)) {
    await fs.rm(defaultAsar, { force: true });
  }

  // Keep only English + Russian Electron locales to trim ~38 MB of unused language packs
  const localesDir = path.join(OUT_DIR, 'locales');
  if (await exists(localesDir)) {
    const keep = new Set(['en-US.pak', 'ru.pak']);
    for (const file of await fs.readdir(localesDir)) {
      if (!keep.has(file)) {
        await fs.rm(path.join(localesDir, file), { force: true });
      }
    }
  }

  console.log('3. Copying Zero Channel app files...');
  await fs.mkdir(APP_DIR, { recursive: true });
  for (const item of ['index.html', 'styles.css', 'package.json', 'server-mp.mjs', 'electron', 'src', 'assets']) {
    const srcPath = path.join(ROOT, item);
    const destPath = path.join(APP_DIR, item);
    await fs.cp(srcPath, destPath, {
      recursive: true,
      filter: (p) => {
        const rel = path.relative(ROOT, p).replace(/\\/g, '/');
        if (rel.startsWith('assets/branding')) return false;
        if (rel === 'assets/installer-sidebar.bmp' || rel === 'assets/installer-header.bmp') return false;
        return true;
      },
    });
  }

  console.log('4. Renaming executable and patching icon...');
  const rawExe = path.join(OUT_DIR, 'electron.exe');
  const targetExe = path.join(OUT_DIR, 'ZeroChannel.exe');
  await fs.rename(rawExe, targetExe);

  if (await exists(RCEDIT_EXE)) {
    execFileSync(
      RCEDIT_EXE,
      [
        targetExe,
        '--set-icon',
        ICON_PATH,
        '--set-version-string',
        'ProductName',
        'ZERO MIAMI',
        '--set-version-string',
        'FileDescription',
        'ZERO MIAMI — CS2 x Hotline Miami',
        '--set-version-string',
        'CompanyName',
        'ZERO MIAMI',
        '--set-file-version',
        '3.0.0',
        '--set-product-version',
        '3.0.0',
      ],
      { stdio: 'inherit' }
    );
  }

  console.log(`Built executable: ${targetExe}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
