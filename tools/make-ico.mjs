import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const BRANDING_DIR = path.join(ROOT, 'assets', 'branding');
const ICON_SVG = path.join(BRANDING_DIR, 'icon.svg');
const SIDEBAR_SVG = path.join(BRANDING_DIR, 'installer-sidebar.svg');
const HEADER_SVG = path.join(BRANDING_DIR, 'installer-header.svg');

const OUT_ICO = path.join(ROOT, 'assets', 'icon.ico');
const OUT_PNG = path.join(ROOT, 'assets', 'icon.png');
const OUT_SIDEBAR_BMP = path.join(ROOT, 'assets', 'installer-sidebar.bmp');
const OUT_HEADER_BMP = path.join(ROOT, 'assets', 'installer-header.bmp');
const OUT_PREVIEW = path.join(ROOT, 'assets', 'branding', '_preview.png');

const ICO_SIZES = [16, 32, 48, 64, 128, 256];

const BROWSER_CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
];

async function findBrowser() {
  for (const p of BROWSER_CANDIDATES) {
    try {
      await fs.access(p);
      return p;
    } catch {
      // keep looking
    }
  }
  return null;
}

async function renderSvgViaBrowser(browserPath, svgPath, width, height, outPngPath, tmpDir) {
  const svgContent = await fs.readFile(svgPath, 'utf8');
  const htmlPath = path.join(tmpDir, `${path.basename(svgPath, '.svg')}_${width}x${height}.html`);
  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body { margin: 0; padding: 0; width: ${width}px; height: ${height}px; overflow: hidden; background: transparent; }
  svg { display: block; width: ${width}px; height: ${height}px; }
</style>
</head>
<body>${svgContent}</body>
</html>`;
  await fs.writeFile(htmlPath, html, 'utf8');

  const profileDir = path.join(tmpDir, `prof_${path.basename(svgPath, '.svg')}_${width}`);
  const fileUrl = pathToFileURL(htmlPath).href;

  execFileSync(
    browserPath,
    [
      '--headless',
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--default-background-color=00000000',
      `--user-data-dir=${profileDir}`,
      `--window-size=${width},${height}`,
      `--screenshot=${outPngPath}`,
      fileUrl,
    ],
    { stdio: 'pipe', timeout: 30000 }
  );
}

/**
 * Encode a 32-bit BGRA BITMAPINFOHEADER + XOR pixel payload + 1-bit AND mask for Windows ICO.
 * Compatible with every Windows Explorer, NSIS 3.x, rcedit, and Electron version.
 */
function buildIcoDibEntry(width, height, bgraTopDown) {
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0); // biSize
  header.writeInt32LE(width, 4); // biWidth
  header.writeInt32LE(height * 2, 8); // biHeight (XOR + AND)
  header.writeUInt16LE(1, 12); // biPlanes
  header.writeUInt16LE(32, 14); // biBitCount
  header.writeUInt32LE(0, 16); // BI_RGB
  const xorSize = width * height * 4;
  const andRowStride = Math.ceil(width / 32) * 4;
  const andSize = andRowStride * height;
  header.writeUInt32LE(xorSize + andSize, 20); // biSizeImage

  const xorBuf = Buffer.alloc(xorSize);
  const andBuf = Buffer.alloc(andSize, 0);

  for (let y = 0; y < height; y += 1) {
    const dstY = height - 1 - y; // BMP is bottom-up
    const srcRow = y * width * 4;
    const dstRow = dstY * width * 4;
    bgraTopDown.copy(xorBuf, dstRow, srcRow, srcRow + width * 4);

    for (let x = 0; x < width; x += 1) {
      const alpha = bgraTopDown[srcRow + x * 4 + 3];
      if (alpha < 128) {
        const byteIdx = dstY * andRowStride + (x >> 3);
        andBuf[byteIdx] |= 0x80 >> (x & 7);
      }
    }
  }

  return Buffer.concat([header, xorBuf, andBuf]);
}

function packMultiSizeIco(entries) {
  const dirHeader = Buffer.alloc(6);
  dirHeader.writeUInt16LE(0, 0); // reserved
  dirHeader.writeUInt16LE(1, 2); // type = 1 (ICO)
  dirHeader.writeUInt16LE(entries.length, 4);

  const dirEntries = Buffer.alloc(16 * entries.length);
  let offset = 6 + dirEntries.length;

  entries.forEach((entry, i) => {
    const base = i * 16;
    dirEntries[base + 0] = entry.size >= 256 ? 0 : entry.size;
    dirEntries[base + 1] = entry.size >= 256 ? 0 : entry.size;
    dirEntries[base + 2] = 0;
    dirEntries[base + 3] = 0;
    dirEntries.writeUInt16LE(1, base + 4); // planes
    dirEntries.writeUInt16LE(32, base + 6); // bpp
    dirEntries.writeUInt32LE(entry.data.length, base + 8);
    dirEntries.writeUInt32LE(offset, base + 12);
    offset += entry.data.length;
  });

  return Buffer.concat([dirHeader, dirEntries, ...entries.map((e) => e.data)]);
}

function runDotNetProcessing(masterIconPng, rawSidebarPng, rawHeaderPng, tmpDir, makePreview) {
  const psScriptPath = path.join(tmpDir, 'process_branding.ps1');
  const esc = (s) => s.replace(/'/g, "''");

  const psCode = `
Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'

function Resize-HighQuality([System.Drawing.Bitmap]$src, [int]$w, [int]$h, [bool]$opaqueBg) {
  $fmt = if ($opaqueBg) { [System.Drawing.Imaging.PixelFormat]::Format24bppRgb } else { [System.Drawing.Imaging.PixelFormat]::Format32bppArgb }
  $dst = New-Object System.Drawing.Bitmap($w, $h, $fmt)
  $g = [System.Drawing.Graphics]::FromImage($dst)
  $g.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  if ($opaqueBg) {
    $g.Clear([System.Drawing.Color]::FromArgb(11, 6, 20))
    $g.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceOver
  }
  $attr = New-Object System.Drawing.Imaging.ImageAttributes
  $attr.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::TileFlipXY)
  $rect = New-Object System.Drawing.Rectangle(0, 0, $w, $h)
  $g.DrawImage($src, $rect, 0, 0, $src.Width, $src.Height, [System.Drawing.GraphicsUnit]::Pixel, $attr)
  $attr.Dispose()
  $g.Dispose()
  return $dst
}

function Save-RawBgra([System.Drawing.Bitmap]$bmp, [string]$outFile) {
  $rect = New-Object System.Drawing.Rectangle(0, 0, $bmp.Width, $bmp.Height)
  $data = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  try {
    $len = [Math]::Abs($data.Stride) * $bmp.Height
    $bytes = New-Object byte[] $len
    [System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $bytes, 0, $len)
    [System.IO.File]::WriteAllBytes($outFile, $bytes)
  } finally {
    $bmp.UnlockBits($data)
  }
}

$master = New-Object System.Drawing.Bitmap('${esc(masterIconPng)}')
$bitmaps = @{}
foreach ($sz in @(256, 128, 64, 48, 32, 16)) {
  $bmp = Resize-HighQuality $master $sz $sz $false
  $bitmaps[$sz] = $bmp
  $pngOut = Join-Path '${esc(tmpDir)}' ("icon_" + $sz + ".png")
  $bmp.Save($pngOut, [System.Drawing.Imaging.ImageFormat]::Png)
  $rawOut = Join-Path '${esc(tmpDir)}' ("icon_" + $sz + ".bgra")
  Save-RawBgra $bmp $rawOut
}
$bitmaps[256].Save('${esc(OUT_PNG)}', [System.Drawing.Imaging.ImageFormat]::Png)

$sbSrc = New-Object System.Drawing.Bitmap('${esc(rawSidebarPng)}')
$sbBmp = Resize-HighQuality $sbSrc 164 314 $true
$sbBmp.Save('${esc(OUT_SIDEBAR_BMP)}', [System.Drawing.Imaging.ImageFormat]::Bmp)

$hdSrc = New-Object System.Drawing.Bitmap('${esc(rawHeaderPng)}')
$hdBmp = Resize-HighQuality $hdSrc 150 57 $true
$hdBmp.Save('${esc(OUT_HEADER_BMP)}', [System.Drawing.Imaging.ImageFormat]::Bmp)

if (${makePreview ? '$true' : '$false'}) {
  $prev = New-Object System.Drawing.Bitmap(920, 420, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $pg = [System.Drawing.Graphics]::FromImage($prev)
  $pg.Clear([System.Drawing.Color]::FromArgb(18, 12, 30))
  $pg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  # Dark panel (left-top) and light Windows Explorer panel (left-bottom)
  $darkBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(20, 22, 30))
  $lightBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(243, 245, 250))
  $pg.FillRectangle($darkBrush, 20, 20, 620, 185)
  $pg.FillRectangle($lightBrush, 20, 215, 620, 185)
  $x = 34
  foreach ($sz in @(128, 64, 48, 32, 16)) {
    $b = $bitmaps[$sz]
    $pg.DrawImage($b, $x, [int](20 + (185 - $sz) / 2), $sz, $sz)
    $pg.DrawImage($b, $x, [int](215 + (185 - $sz) / 2), $sz, $sz)
    $x += $sz + 24
  }
  # Large 256 preview not squeezed — show sidebar + header on right!
  $pg.DrawImage($sbBmp, 668, 20, 164, 314)
  $pg.DrawImage($hdBmp, 668, 344, 150, 57)
  $pg.Dispose()
  $darkBrush.Dispose()
  $lightBrush.Dispose()
  $prev.Save('${esc(OUT_PREVIEW)}', [System.Drawing.Imaging.ImageFormat]::Png)
  $prev.Dispose()
}

foreach ($b in $bitmaps.Values) { $b.Dispose() }
$master.Dispose()
$sbSrc.Dispose()
$sbBmp.Dispose()
$hdSrc.Dispose()
$hdBmp.Dispose()
`;
  return { psScriptPath, psCode };
}

async function main() {
  const makePreview = process.argv.includes('--preview');
  const browserPath = await findBrowser();
  if (!browserPath) {
    // Fallback check: if assets/icon.ico already exists, keep it
    try {
      const st = await fs.stat(OUT_ICO);
      if (st.size > 1024) {
        console.log(`Browser not found; reusing existing ${OUT_ICO} (${st.size} bytes)`);
        return;
      }
    } catch {
      // fall through
    }
    throw new Error('Microsoft Edge or Google Chrome is required to rasterize SVG branding assets.');
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zm-brand-'));
  try {
    const masterIconPng = path.join(tmpDir, 'icon_1024.png');
    const rawSidebarPng = path.join(tmpDir, 'sidebar_raw.png');
    const rawHeaderPng = path.join(tmpDir, 'header_raw.png');

    await renderSvgViaBrowser(browserPath, ICON_SVG, 1024, 1024, masterIconPng, tmpDir);
    await renderSvgViaBrowser(browserPath, SIDEBAR_SVG, 656, 1256, rawSidebarPng, tmpDir);
    await renderSvgViaBrowser(browserPath, HEADER_SVG, 600, 228, rawHeaderPng, tmpDir);

    const { psScriptPath, psCode } = runDotNetProcessing(
      masterIconPng,
      rawSidebarPng,
      rawHeaderPng,
      tmpDir,
      makePreview
    );
    await fs.writeFile(psScriptPath, psCode, 'utf8');
    execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psScriptPath], {
      stdio: 'inherit',
    });

    const entries = [];
    for (const sz of ICO_SIZES) {
      if (sz === 256) {
        const pngData = await fs.readFile(path.join(tmpDir, `icon_${sz}.png`));
        entries.push({ size: sz, data: pngData });
      } else {
        const bgra = await fs.readFile(path.join(tmpDir, `icon_${sz}.bgra`));
        entries.push({ size: sz, data: buildIcoDibEntry(sz, sz, bgra) });
      }
    }

    const icoBuf = packMultiSizeIco(entries);
    await fs.writeFile(OUT_ICO, icoBuf);

    const [sbStat, hdStat, pngStat] = await Promise.all([
      fs.stat(OUT_SIDEBAR_BMP),
      fs.stat(OUT_HEADER_BMP),
      fs.stat(OUT_PNG),
    ]);

    console.log(
      `Generated multi-size icon: ${OUT_ICO} (${ICO_SIZES.join('/')}px, ${icoBuf.length} bytes)`
    );
    console.log(`Generated PNG icon: ${OUT_PNG} (256x256, ${pngStat.size} bytes)`);
    console.log(`Generated NSIS sidebar BMP: ${OUT_SIDEBAR_BMP} (164x314, ${sbStat.size} bytes)`);
    console.log(`Generated NSIS header BMP: ${OUT_HEADER_BMP} (150x57, ${hdStat.size} bytes)`);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
