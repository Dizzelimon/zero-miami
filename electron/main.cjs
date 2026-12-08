const { app, BrowserWindow, ipcMain } = require('electron');
const dgram = require('node:dgram');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const APP_ROOT = path.resolve(__dirname, '..');
const IS_SMOKE_TEST = process.argv.includes('--smoke-test');
const CAPTURE_ARG = process.argv.find((a) => a.startsWith('--capture-shots='));
const CAPTURE_DIR = CAPTURE_ARG ? CAPTURE_ARG.slice('--capture-shots='.length) : null;

if (process.platform === 'win32') {
  app.setAppUserModelId('com.zeromiami.zerochannel');
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
};

let localServer = null;
let hostedLanServer = null;

async function startHostedLan(opts = {}) {
  if (hostedLanServer) {
    await hostedLanServer.close();
    hostedLanServer = null;
  }
  const modUrl = pathToFileURL(path.join(APP_ROOT, 'server-mp.mjs')).href;
  const { startMpServer } = await import(modUrl);
  const srv = await startMpServer({
    port: Number(opts.port) || 4174,
    host: '0.0.0.0',
    mapId: opts.mapId || 'de_mirage',
    mode: opts.mode || 'competitive',
    difficulty: opts.difficulty || 'normal',
    hotlineMask: opts.hotlineMask || 'richard',
    tickHz: Number(opts.tickHz) === 60 ? 60 : 30,
    startInLobby: Boolean(opts.startInLobby),
    roomName: opts.roomName || 'ZERO MIAMI LAN',
    advertiseLan: true,
    quiet: true,
  });
  hostedLanServer = srv;
  return {
    ok: true,
    port: srv.port,
    ip: srv.ip,
    addresses: srv.addresses,
    mapId: srv.state.mapId,
    mode: srv.state.mode,
  };
}

async function stopHostedLan() {
  if (hostedLanServer) {
    await hostedLanServer.close();
    hostedLanServer = null;
  }
  return { ok: true };
}

function discoverLanRooms(timeoutMs = 1100) {
  return new Promise((resolve) => {
    const rooms = new Map();
    let sock = null;
    try {
      sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      sock.on('message', (msg, rinfo) => {
        try {
          const data = JSON.parse(msg.toString('utf8'));
          if (data && data.type === 'zero_lan_room' && data.port) {
            const ip = data.ip || rinfo.address;
            rooms.set(`${ip}:${data.port}`, {
              address: `${ip}:${data.port}`,
              name: data.name || 'LAN Room',
              mapId: data.mapId || 'de_mirage',
              mapName: data.mapName || 'Mirage',
              mode: data.mode || 'competitive',
              players: data.players || 0,
              maxPlayers: data.maxPlayers || 10,
            });
          }
        } catch {
          // Ignore malformed packet
        }
      });
      sock.on('error', () => {});
      sock.bind(4175, () => {});
    } catch {
      resolve([]);
      return;
    }
    setTimeout(() => {
      try { sock.close(); } catch { /* ignore */ }
      resolve(Array.from(rooms.values()));
    }, timeoutMs);
  });
}

function startEmbeddedServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const cleanUrl = decodeURIComponent((req.url || '/').split('?')[0]);
        const rel = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
        const resolved = path.resolve(APP_ROOT, rel);
        if (resolved !== APP_ROOT && !resolved.startsWith(APP_ROOT + path.sep)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }
        if (!fs.existsSync(resolved)) {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        const stat = fs.statSync(resolved);
        const target = stat.isDirectory() ? path.join(resolved, 'index.html') : resolved;
        const ext = path.extname(target).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'no-cache',
        });
        fs.createReadStream(target).pipe(res);
      } catch (err) {
        res.writeHead(500);
        res.end(err.message);
      }
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      localServer = server;
      resolve(`http://127.0.0.1:${addr.port}/`);
    });
  });
}

async function saveShot(win, fileName) {
  if (!CAPTURE_DIR) return;
  await win.webContents.executeJavaScript(`
    (async () => {
      const z = window.__ZERO_CHANNEL__;
      if (z && z.state && z.renderer && z.renderer.assets) {
        const deadline = performance.now() + 1500;
        while (performance.now() < deadline) {
          const tex = z.renderer.assets.getMapTextures(z.state.map);
          if (tex && tex.worldReady && tex.radarReady) break;
          await new Promise((r) => setTimeout(r, 40));
        }
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    })();
  `);
  fs.mkdirSync(CAPTURE_DIR, { recursive: true });
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(CAPTURE_DIR, fileName), img.toPNG());
}

async function runSmokeClicks(win, consoleErrors) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const evalJs = (code) => win.webContents.executeJavaScript(code);

  const boot = await evalJs(`
    (async () => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      for (let i = 0; i < 40 && !window.__ZERO_CHANNEL__; i++) await wait(100);
      return Boolean(window.__ZERO_CHANNEL__);
    })();
  `);
  if (!boot) {
    console.error('SMOKE TEST FAILED: bootstrap did not initialize');
    app.exit(1);
    return;
  }

  await wait(320);
  await saveShot(win, '01_menu_3d.png');

  // Switch to CS2 Loadout / Inventory tab (replaces Arsenal!), select CT, swap Deagle -> R8 Revolver, apply Neon Rider + StatTrak!
  await evalJs(`
    document.getElementById('tab-loadout').click();
    document.getElementById('btn-loadout-ct').click();
    const eqR8 = document.getElementById('btn-equip-ct-pistol4-r8');
    if (eqR8) eqR8.click();
    const sk = document.getElementById('btn-skin-neon_rider');
    if (sk) sk.click();
    document.getElementById('btn-loadout-stattrak').click();
  `);
  await wait(240);
  await saveShot(win, '02_loadout_cs2.png');

  // Open Dedicated Network Tab
  await evalJs(`document.getElementById('tab-network').click();`);
  await wait(220);
  await saveShot(win, '03_network_tab.png');

  // Open Interactive Map Editor Tab
  await evalJs(`document.getElementById('tab-editor').click();`);
  await wait(260);
  await saveShot(win, '04_map_editor.png');

  // Open Expanded Settings Tab (Fullscreen button, Soft Fog, 2.5D Depth, 3D Audio, Live Crosshair Preview, Keybinds, Profile)
  await evalJs(`document.getElementById('tab-settings').click();`);
  await wait(220);
  await saveShot(win, '05_settings_expanded.png');

  // Return to Play, launch 5v5 Mirage CT, verify strict CT Loadout Buy Menu (has R8, NO AK-47, NO Deagle!)
  await evalJs(`
    document.getElementById('tab-play').click();
    const nickEl = document.getElementById('input-player-nick');
    nickEl.value = 'JACKET';
    nickEl.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('btn-map-mirage').click();
    document.getElementById('btn-side-ct').click();
    document.getElementById('btn-start-comp').click();
  `);
  await wait(240);
  await saveShot(win, '06_buy_menu_team.png');

  const buyRes = await evalJs(`
    (() => {
      const s = window.__ZERO_CHANNEL__.state;
      const hasAkBtn = Boolean(document.querySelector('[data-buy-id="ak47"]'));
      const hasR8Btn = Boolean(document.querySelector('[data-buy-id="r8"]'));
      const hasDeagleBtn = Boolean(document.querySelector('[data-buy-id="deagle"]'));
      const kev = document.querySelector('[data-buy-id="kevlar"]');
      kev.click();
      return { credits: s.economy.credits, mapId: s.mapId, side: s.playerSide, phase: s.phase, nick: s.player.name, hasAkBtn, hasR8Btn, hasDeagleBtn };
    })();
  `);
  if (buyRes.credits !== 150 || buyRes.hasAkBtn || !buyRes.hasR8Btn || buyRes.hasDeagleBtn || buyRes.nick !== 'JACKET') {
    console.error('SMOKE TEST FAILED on CT loadout buy:', buyRes);
    app.exit(1);
    return;
  }

  // Enter live Mirage gameplay near Bombsite A to inspect 2.5D extruded walls/crates, soft smooth Fog of War, Key 4 held grenade + bounce trajectory preview, and realistic blood!
  await evalJs(`
    (() => {
      document.getElementById('btn-skip-buy').click();
      const { state, dispatchCommand } = window.__ZERO_CHANNEL__;
      const siteA = state.map.sites.find((s) => s.id === 'A');
      state.player.x = siteA.x - 16;
      state.player.y = siteA.y + 8;
      state.player.grenades.he = 1;
      state.player.grenades.smoke = 1;
      const e = state.bots.find((b) => b.team !== state.playerSide);
      if (e) {
        e.x = state.player.x + 56;
        e.y = state.player.y;
        e.hp = 10;
        e.armor = 0;
        dispatchCommand(state, { type: 'INPUT_STATE', input: { aimX: e.x, aimY: e.y, fire: true } });
      }
    })();
  `);
  await wait(300);

  // Pull out held grenade with Key 4 (SELECT_SLOT grenade) to visually inspect grenade in hand + bounce trajectory arc!
  await evalJs(`
    (() => {
      const { state, dispatchCommand } = window.__ZERO_CHANNEL__;
      dispatchCommand(state, { type: 'INPUT_STATE', input: { fire: false, aimX: state.player.x + 170, aimY: state.player.y - 75 } });
      dispatchCommand(state, { type: 'SELECT_SLOT', slot: 'grenade' });
    })();
  `);
  await wait(240);
  await saveShot(win, '07_mirage_25d_softfog_nade.png');

  const finalCheck = await evalJs(`
    (() => ({
      loadoutCards: document.querySelectorAll('#loadout-columns .loadout-slot-card').length,
      editorTools: document.querySelectorAll('#editor-palette .editor-tool-btn').length,
      lobbyMaps: document.querySelectorAll('#lobby-map-grid .map-pick-btn').length,
      activeSlot: window.__ZERO_CHANNEL__.state.player.activeSlot,
      activeGrenade: window.__ZERO_CHANNEL__.state.player.activeGrenadeType,
    }))();
  `);

  if (consoleErrors.length > 0 || finalCheck.loadoutCards !== 15 || finalCheck.editorTools !== 12 || finalCheck.lobbyMaps !== 9 || finalCheck.activeSlot !== 'grenade') {
    console.error('SMOKE TEST FAILED:', { finalCheck, consoleErrors });
    app.exit(1);
    return;
  }
  console.log('SMOKE TEST PASSED:', JSON.stringify({ ...buyRes, ...finalCheck }));
  if (localServer) localServer.close();
  app.exit(0);
}

async function createMainWindow() {
  const url = await startEmbeddedServer();
  const consoleErrors = [];

  const win = new BrowserWindow({
    width: 1280,
    height: 780,
    minWidth: 960,
    minHeight: 600,
    show: !IS_SMOKE_TEST,
    title: 'CS2 // ZERO MIAMI',
    backgroundColor: '#0b0614',
    autoHideMenuBar: true,
    icon: path.join(APP_ROOT, 'assets', 'icon.ico'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  ipcMain.removeHandler('toggle-fullscreen');
  ipcMain.handle('toggle-fullscreen', () => {
    const next = !win.isFullScreen();
    win.setFullScreen(next);
    return next;
  });
  ipcMain.removeHandler('is-fullscreen');
  ipcMain.handle('is-fullscreen', () => win.isFullScreen());
  ipcMain.removeHandler('host-lan-server');
  ipcMain.handle('host-lan-server', async (_e, opts) => {
    try {
      return await startHostedLan(opts);
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.removeHandler('stop-lan-server');
  ipcMain.handle('stop-lan-server', async () => stopHostedLan());
  ipcMain.removeHandler('get-lan-host-status');
  ipcMain.handle('get-lan-host-status', () => {
    if (!hostedLanServer) return { hosting: false };
    return {
      hosting: true,
      ip: hostedLanServer.ip,
      port: hostedLanServer.port,
      addresses: hostedLanServer.addresses,
      mapId: hostedLanServer.state.mapId,
      mode: hostedLanServer.state.mode,
    };
  });
  ipcMain.removeHandler('discover-lan-servers');
  ipcMain.handle('discover-lan-servers', async () => discoverLanRooms(1100));

  win.setMenuBarVisibility(false);

  win.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    if (level >= 3) {
      consoleErrors.push({ message, line, sourceId });
    }
  });
  win.webContents.on('did-fail-load', (_e, code, desc) => {
    consoleErrors.push({ code, desc });
  });

  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && (input.key === 'F11' || (input.alt && input.key === 'Enter'))) {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });

  await win.loadURL(url);

  if (IS_SMOKE_TEST) {
    await runSmokeClicks(win, consoleErrors);
  }
}

app.whenReady().then(createMainWindow);

app.on('window-all-closed', () => {
  if (hostedLanServer) {
    hostedLanServer.close().catch(() => {});
    hostedLanServer = null;
  }
  if (localServer) {
    localServer.close();
    localServer = null;
  }
  app.quit();
});
