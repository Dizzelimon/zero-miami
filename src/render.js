import { drawCS2Character } from './characterArt.js';
import { COMBAT_CONFIG, DEFAULT_CROSSHAIR, HOTLINE_MASKS, TIMERS_CONFIG } from './data/config.js';
import { getCalloutAt } from './data/maps.js';
import { CS2_GRENADES, CS2_WEAPONS } from './data/weaponsCS2.js';
import {
  computeVisibilityPolygon,
  getLayerTiles,
  hasLineOfSight,
  raycastWalls,
  tileKey,
} from './sim/geometry.js';
import {
  findNearestPickupItem,
  getActorWeaponInstance,
  getControlledActor,
  getSpectateTarget,
} from './sim/simulation.js';
import { drawWeaponInHand, getKillFeedIconCanvas } from './weaponArt.js';

// Realistic deep arterial crimson palette (dark coagulated cores -> rich wet blood -> fine mist)
const BLOOD_CORE_COLORS = ['#2b0308', '#3c040c', '#4d0610'];
const BLOOD_MID_COLORS = ['#680816', '#7d0a1a', '#8c0d1f', '#5a0713'];
const BLOOD_SPRAY_COLORS = ['#7a0a18', '#940e20', '#540610', '#a61224'];

function drawOrganicBlob(ctx, cx, cy, baseRad, lobes = 9, seed = 1) {
  ctx.beginPath();
  for (let i = 0; i <= lobes; i += 1) {
    const a = (i / lobes) * Math.PI * 2;
    const jitter = 0.72 + 0.34 * Math.sin(a * 3 + seed * 4.7) + 0.16 * Math.cos(a * 5 - seed * 2.3);
    const r = baseRad * jitter;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export class GameRenderer {
  constructor(canvas, assets) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.assets = assets;
    this.mapBuffers = [null, null];
    this.cachedMapId = null;
    this.cachedTexVer = -1;
    this.cachedEditVer = -1;
    this.decalCanvases = [null, null];
    this.decalCtxs = [null, null];
    this.decalMapId = null;
    this.fogCanvas = null;
    this.fogCtx = null;
    this.prevFogPoly = null;
    this.prevFogLayer = -1;
    this.ambientMotes = Array.from({ length: 34 }, (_, i) => ({
      x: (i * 197.3) % 1280,
      y: (i * 113.7) % 720,
      r: 1.0 + (i % 3) * 0.7,
      vx: 7 + (i % 5) * 3.5,
      vy: 4 + (i % 4) * 2.5,
      phase: i * 0.9,
    }));

    this.camera = { x: 0, y: 0 };
    this.camInitialized = false;
    this.vfx = [];
    this.zeusBolts = [];
    this.casings = [];
    this.mags = [];
    this.splinters = [];
    this.barrelSmoke = [];
    this.papers = [];
    this.lights = [];
    this.bloodPools = [];
    this.popups = [];
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.screenFlashAlpha = 0;
    this.screenFlashColor = '#ff5a5f';
    this.chromaticTimer = 0;
    this.hitstopTimer = 0;
    this.hitmarkerTimer = 0;
    this.hitmarkerKill = false;
  }

  getCamera() {
    return this.camera;
  }

  ensureDecalLayer(map, layer = 0) {
    const idx = layer === 1 ? 1 : 0;
    if (this.decalMapId !== map.id) {
      this.clearDecals();
      this.decalMapId = map.id;
    }
    if (!this.decalCanvases[idx] || this.decalCanvases[idx].width !== map.width || this.decalCanvases[idx].height !== map.height) {
      const c = document.createElement('canvas');
      c.width = map.width;
      c.height = map.height;
      this.decalCanvases[idx] = c;
      this.decalCtxs[idx] = c.getContext('2d');
    }
    return this.decalCtxs[idx];
  }

  clearDecals() {
    for (let i = 0; i < 2; i += 1) {
      if (this.decalCtxs[i] && this.decalCanvases[i]) {
        this.decalCtxs[i].clearRect(0, 0, this.decalCanvases[i].width, this.decalCanvases[i].height);
      }
    }
    this.casings.length = 0;
    this.mags.length = 0;
    this.barrelSmoke.length = 0;
    this.papers.length = 0;
    this.lights.length = 0;
    this.bloodPools.length = 0;
  }

  // Cinematic, realistic multi-layered arterial blood (less cartoony, rich dark depth + wall streaks + bootprints!)
  paintBloodSplatter(map, x, y, angle, { count = 14, spread = 0.65, maxDist = 42, poolRadius = 0, headshot = false, layer = 0, dynWorld = null } = {}) {
    const dctx = this.ensureDecalLayer(map, layer);
    if (!dctx) return;

    dctx.save();
    if (poolRadius > 0) {
      const seedBase = (x * 0.13 + y * 0.27) % 100;
      // Outer damp crimson rim
      for (let i = 0; i < 3; i += 1) {
        const ox = (Math.random() - 0.5) * poolRadius * 0.45;
        const oy = (Math.random() - 0.5) * poolRadius * 0.45;
        const rad = poolRadius * (0.62 + Math.random() * 0.42);
        const grad = dctx.createRadialGradient(x + ox, y + oy, rad * 0.15, x + ox, y + oy, rad);
        grad.addColorStop(0, 'rgba(43, 3, 8, 0.92)');
        grad.addColorStop(0.45, 'rgba(104, 8, 22, 0.85)');
        grad.addColorStop(0.82, 'rgba(138, 12, 28, 0.52)');
        grad.addColorStop(1, 'rgba(70, 5, 14, 0)');
        dctx.fillStyle = grad;
        drawOrganicBlob(dctx, x + ox, y + oy, rad, 11, seedBase + i * 3.1);
        dctx.fill();
      }
      // Coagulated dark center clot
      dctx.fillStyle = BLOOD_CORE_COLORS[Math.floor(Math.random() * BLOOD_CORE_COLORS.length)];
      dctx.globalAlpha = 0.72;
      drawOrganicBlob(dctx, x, y, poolRadius * 0.42, 8, seedBase + 9.4);
      dctx.fill();

      // Subtle glossy wet specular streak
      dctx.fillStyle = 'rgba(215, 70, 88, 0.18)';
      dctx.beginPath();
      dctx.ellipse(x - poolRadius * 0.18, y - poolRadius * 0.15, poolRadius * 0.22, poolRadius * 0.09, -0.5, 0, Math.PI * 2);
      dctx.fill();

      // Register fresh blood pool for bloody bootprints!
      this.bloodPools.push({ x, y, layer, radius: poolRadius * 0.9 });
      if (this.bloodPools.length > 40) this.bloodPools.shift();
    }

    // Directional high-velocity arterial streaks & micro-droplets
    const total = headshot ? Math.round(count * 1.9) : Math.round(count * 1.25);
    for (let i = 0; i < total; i += 1) {
      const tight = i < total * 0.45;
      const a = angle + (Math.random() - 0.5) * spread * (tight ? 1.15 : 2.2);
      const d = 3 + Math.pow(Math.random(), tight ? 0.55 : 0.8) * maxDist * (headshot ? 1.35 : 1.0);
      const bx = x + Math.cos(a) * d;
      const by = y + Math.sin(a) * d;
      const isMicro = Math.random() < 0.48;
      const sz = isMicro ? (0.7 + Math.random() * 1.4) : (headshot ? (1.6 + Math.random() * 3.2) : (1.2 + Math.random() * 2.5));
      dctx.fillStyle = tight
        ? BLOOD_MID_COLORS[i % BLOOD_MID_COLORS.length]
        : BLOOD_SPRAY_COLORS[i % BLOOD_SPRAY_COLORS.length];
      dctx.globalAlpha = isMicro ? (0.55 + Math.random() * 0.35) : (0.75 + Math.random() * 0.22);
      dctx.beginPath();
      const stretch = isMicro ? 1.6 : (1.5 + (d / Math.max(12, maxDist)) * 1.4);
      dctx.ellipse(bx, by, sz * stretch, sz * 0.55, a, 0, Math.PI * 2);
      dctx.fill();
    }

    // Arterial wall / crate splatter streak if a solid obstacle sits directly behind target
    const wallHit = raycastWalls(
      map,
      x,
      y,
      x + Math.cos(angle) * 54,
      y + Math.sin(angle) * 54,
      3,
      layer,
      dynWorld
    );
    if (wallHit.hit && (wallHit.tileKind === 1 || wallHit.tileKind === 2 || wallHit.tileKind === 3)) {
      const perp = angle + Math.PI * 0.5;
      for (let k = 0; k < (headshot ? 9 : 6); k += 1) {
        const off = (Math.random() - 0.5) * 20;
        const wx = wallHit.x + Math.cos(perp) * off;
        const wy = wallHit.y + Math.sin(perp) * off;
        dctx.fillStyle = k % 2 === 0 ? '#4d0610' : '#850b1c';
        dctx.globalAlpha = 0.78 + Math.random() * 0.2;
        dctx.beginPath();
        dctx.ellipse(wx, wy, 2.5 + Math.random() * 4.0, 1.2 + Math.random() * 2.2, perp, 0, Math.PI * 2);
        dctx.fill();
      }
    }
    dctx.restore();
  }

  stampBootprint(map, x, y, angle, layer, intensity, sideSign) {
    const dctx = this.ensureDecalLayer(map, layer);
    if (!dctx) return;
    dctx.save();
    dctx.translate(x, y);
    dctx.rotate(angle);
    dctx.globalAlpha = Math.max(0.12, intensity * 0.58);
    dctx.fillStyle = '#4f0611';
    const oy = sideSign * 3.8;
    // Sole + heel realistic boot tread print
    dctx.fillRect(-3.2, oy - 1.4, 2.4, 2.6);
    dctx.fillRect(0.2, oy - 1.5, 3.6, 2.8);
    dctx.restore();
  }

  paintCrateBulletHole(map, x, y, layer) {
    const dctx = this.ensureDecalLayer(map, layer);
    if (!dctx) return;
    dctx.save();
    dctx.fillStyle = 'rgba(20, 12, 8, 0.85)';
    dctx.beginPath();
    dctx.arc(x, y, 2.2, 0, Math.PI * 2);
    dctx.fill();
    dctx.strokeStyle = 'rgba(190, 140, 82, 0.55)';
    dctx.lineWidth = 0.9;
    dctx.stroke();
    dctx.restore();
  }

  paintExplosionScorch(map, x, y, radius, layer = 0) {
    const dctx = this.ensureDecalLayer(map, layer);
    if (!dctx) return;
    dctx.save();
    const grad = dctx.createRadialGradient(x, y, 4, x, y, radius);
    grad.addColorStop(0, 'rgba(10, 6, 12, 0.76)');
    grad.addColorStop(0.55, 'rgba(32, 16, 22, 0.38)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    dctx.fillStyle = grad;
    dctx.beginPath();
    dctx.arc(x, y, radius, 0, Math.PI * 2);
    dctx.fill();
    dctx.restore();
  }

  updateCamera(state, dt = 0.016) {
    const map = state.map;
    const vw = this.canvas.width;
    const vh = this.canvas.height;
    const target = getSpectateTarget(state);

    const isShift = Boolean(state.input.shiftLook) && (state.phase === 'live' || state.phase === 'planted');
    const inst = getActorWeaponInstance(target);
    const wCfg = inst ? CS2_WEAPONS[inst.id] : null;
    const isScoped = Boolean(target.scoped && wCfg && wCfg.hasScope);

    const lookMult = isShift ? 0.56 : isScoped ? 0.46 : 0.24;
    const maxDx = isShift ? 400 : isScoped ? (wCfg.scopeLookahead || 165) + 140 : 190;
    const maxDy = isShift ? 250 : isScoped ? (wCfg.scopeLookahead || 165) + 60 : 130;

    const dx = Math.max(-maxDx, Math.min(maxDx, (state.input.aimX - target.x) * lookMult));
    const dy = Math.max(-maxDy, Math.min(maxDy, (state.input.aimY - target.y) * lookMult));

    const maxX = Math.max(0, map.width - vw);
    const maxY = Math.max(0, map.height - vh);
    const goalX = Math.max(0, Math.min(maxX, target.x + dx - vw * 0.5));
    const goalY = Math.max(0, Math.min(maxY, target.y + dy - vh * 0.5));

    if (!this.camInitialized || state.phase === 'title') {
      this.camera.x = Math.round(goalX);
      this.camera.y = Math.round(goalY);
      this.camInitialized = true;
    } else {
      const smooth = 1 - Math.exp(-Math.max(0.001, dt) * 12);
      this.camera.x = Math.round(this.camera.x + (goalX - this.camera.x) * smooth);
      this.camera.y = Math.round(this.camera.y + (goalY - this.camera.y) * smooth);
    }
  }

  buildStaticMapLayer(map, layer = 0) {
    const idx = layer === 1 && map.lowerTiles ? 1 : 0;
    const off = document.createElement('canvas');
    off.width = map.width;
    off.height = map.height;
    const octx = off.getContext('2d');

    octx.fillStyle = '#090512';
    octx.fillRect(0, 0, map.width, map.height);
    octx.strokeStyle = 'rgba(130, 56, 200, 0.10)';
    octx.lineWidth = 1;
    const ts = map.tileSize;
    for (let x = 0; x <= map.cols; x += 1) {
      octx.beginPath();
      octx.moveTo(x * ts + 0.5, 0);
      octx.lineTo(x * ts + 0.5, map.height);
      octx.stroke();
    }
    for (let y = 0; y <= map.rows; y += 1) {
      octx.beginPath();
      octx.moveTo(0, y * ts + 0.5);
      octx.lineTo(map.width, y * ts + 0.5);
      octx.stroke();
    }

    const tex = this.assets.getMapTextures ? this.assets.getMapTextures(map) : null;
    const worldImg = idx === 1 ? tex?.lowerWorldImg : tex?.worldImg;
    const tiles = getLayerTiles(map, idx);

    if (worldImg) {
      octx.imageSmoothingEnabled = true;
      octx.drawImage(worldImg, 0, 0, map.width, map.height);
      octx.imageSmoothingEnabled = false;
      if (map.themeTint) {
        octx.fillStyle = map.themeTint;
        octx.fillRect(0, 0, map.width, map.height);
      }
    } else {
      const materials = {
        sand: ['#776650', '#796951', '#74634e'],
        metal: ['#49545b', '#455157', '#50585e'],
        tile: ['#63605b', '#69635d', '#605d59'],
        concrete: ['#55555a', '#58595b', '#525458'],
      };
      const palette = materials[map.surface] || materials.concrete;
      for (let y = 0; y < map.rows; y += 1) {
        for (let x = 0; x < map.cols; x += 1) {
          octx.fillStyle = tiles[y][x] === 1 ? '#120e1a' : palette[(x * 17 + y * 11 + (x ^ y)) % palette.length];
          octx.fillRect(x * ts, y * ts, ts, ts);
        }
      }
    }

    // Baked NAV slopes supply the uphill direction even on single-level radar maps.
    // Paint the contour and its shadow once per static layer.
    for (const [start, y, headings] of map.slopes?.[idx] || []) {
      for (let i = 0; i < headings.length; i++) {
        const x = start + i;
        if (tiles[y][x] !== 0) continue;
        const px = x * ts, py = y * ts;
        octx.save();
        octx.beginPath();
        octx.rect(px, py, ts, ts);
        octx.clip();
        octx.translate(px + ts / 2, py + ts / 2);
        octx.rotate((Number(headings[i]) - 1) * Math.PI / 4);
        octx.fillStyle = 'rgba(16,19,25,0.16)';
        octx.fillRect(-ts / 2, -ts, 1.5, ts * 2);
        octx.fillStyle = 'rgba(255,228,181,0.14)';
        octx.fillRect(-ts / 2 + 1.5, -ts, 1, ts * 2);
        octx.restore();
      }
    }

    // 1. Walkable Stairs / Ramps (tile === 6) & Half-Cover Barricades (tile === 7)
    octx.save();
    for (let y = 0; y < map.rows; y += 1) {
      for (let x = 0; x < map.cols; x += 1) {
        const k = tiles[y][x];
        if (k === 6) {
          const px = x * ts;
          const py = y * ts;
          octx.fillStyle = 'rgba(255, 236, 195, 0.12)';
          octx.fillRect(px, py, ts, ts);
          octx.fillStyle = 'rgba(0, 0, 0, 0.30)';
          for (let sy = 2; sy < ts; sy += 4) {
            octx.fillRect(px + 1, py + sy, ts - 2, 1.5);
          }
          octx.fillStyle = 'rgba(255, 255, 255, 0.16)';
          for (let sy = 1; sy < ts; sy += 4) {
            octx.fillRect(px + 1, py + sy, ts - 2, 1);
          }
        } else if (k === 7) {
          // Half-cover / low barricade: blocks movement, bullets & LOS shoot right OVER!
          const px = x * ts;
          const py = y * ts;
          octx.fillStyle = 'rgba(0, 0, 0, 0.35)';
          octx.fillRect(px + 3, py + 4, ts - 2, ts - 2);
          octx.fillStyle = '#4b5563';
          octx.fillRect(px + 2, py + 2, ts - 4, ts - 4);
          octx.fillStyle = '#64748b';
          octx.fillRect(px + 4, py + 4, ts - 8, ts - 10);
          octx.fillStyle = '#f59e0b';
          octx.fillRect(px + 4, py + ts - 6, ts - 8, 2.5);
          octx.strokeStyle = '#111827';
          octx.lineWidth = 1.2;
          octx.strokeRect(px + 2, py + 2, ts - 4, ts - 4);
        }
      }
    }
    octx.restore();

    // 2. Volumetric 3D Extruded Walls (tile === 1)
    octx.save();
    for (let y = 0; y < map.rows; y += 1) {
      for (let x = 0; x < map.cols; x += 1) {
        if (tiles[y][x] !== 1) continue;
        const px = x * ts;
        const py = y * ts;
        octx.fillStyle = '#0e081a';
        octx.fillRect(px, py, ts, ts);
        const openS = y + 1 < map.rows && tiles[y + 1][x] !== 1;
        const openN = y - 1 >= 0 && tiles[y - 1][x] !== 1;
        const openE = x + 1 < map.cols && tiles[y][x + 1] !== 1;
        const openW = x - 1 >= 0 && tiles[y][x - 1] !== 1;
        if (openS || openN || openE || openW) {
          octx.fillStyle = '#1c1130';
          octx.fillRect(px + 1, py + 1, ts - 2, ts - 2);
        }
        if (openS) {
          octx.fillStyle = '#291742';
          octx.fillRect(px, py + ts - 4, ts, 4);
          octx.fillStyle = 'rgba(0, 0, 0, 0.44)';
          octx.fillRect(px, py + ts, ts, 7);
        }
        if (openE) {
          octx.fillStyle = 'rgba(0, 0, 0, 0.30)';
          octx.fillRect(px + ts, py, 5, ts);
        }
      }
    }
    octx.restore();

    // 3. Solid 3D Volumetric Crates (tile === 2)
    const crateTop = map.crateColor || '#c48f47';
    octx.save();
    for (let y = 0; y < map.rows; y += 1) {
      for (let x = 0; x < map.cols; x += 1) {
        if (tiles[y][x] !== 2) continue;
        const px = x * ts;
        const py = y * ts;
        const openS = y + 1 < map.rows && tiles[y + 1][x] !== 2;
        const openN = y - 1 >= 0 && tiles[y - 1][x] !== 2;
        const openE = x + 1 < map.cols && tiles[y][x + 1] !== 2;
        const openW = x - 1 >= 0 && tiles[y][x - 1] !== 2;

        if (openS && y + 1 < map.rows && (tiles[y + 1][x] === 0 || tiles[y + 1][x] === 6)) {
          octx.fillStyle = 'rgba(0, 0, 0, 0.48)';
          octx.fillRect(px + 2, py + ts, ts, 6);
        }
        if (openE && x + 1 < map.cols && (tiles[y][x + 1] === 0 || tiles[y][x + 1] === 6)) {
          octx.fillStyle = 'rgba(0, 0, 0, 0.34)';
          octx.fillRect(px + ts, py + 2, 5, ts);
        }

        octx.fillStyle = crateTop;
        octx.fillRect(px, py, ts, ts);
        octx.fillStyle = 'rgba(18, 12, 24, 0.22)';
        octx.fillRect(px + 2, py + 2, ts - 4, ts - 4);
        octx.strokeStyle = 'rgba(255, 240, 210, 0.22)';
        octx.lineWidth = 1;
        octx.beginPath();
        octx.moveTo(px + 2, py + 2);
        octx.lineTo(px + ts - 2, py + ts - 2);
        octx.stroke();

        if (openN) {
          octx.fillStyle = 'rgba(255, 250, 235, 0.36)';
          octx.fillRect(px, py, ts, 2);
        }
        if (openS) {
          octx.fillStyle = 'rgba(14, 9, 22, 0.62)';
          octx.fillRect(px, py + ts - 4, ts, 4);
        }
        octx.fillStyle = '#0d0816';
        if (openN) octx.fillRect(px, py, ts, 1);
        if (openS) octx.fillRect(px, py + ts - 1, ts, 1);
        if (openW) octx.fillRect(px, py, 1, ts);
        if (openE) octx.fillRect(px + ts - 1, py, 1, ts);
      }
    }
    octx.restore();

    // 4. Crisp Hotline Miami neon wall rim strokes
    const rimColor = idx === 1 ? '#00f5d4' : (map.wallRimColor || '#ff2e97');
    octx.save();
    octx.strokeStyle = rimColor;
    octx.lineWidth = 2;
    octx.shadowColor = rimColor;
    octx.shadowBlur = 6;

    for (let y = 0; y < map.rows; y += 1) {
      for (let x = 0; x < map.cols; x += 1) {
        if (tiles[y][x] !== 1) continue;
        const px = x * ts;
        const py = y * ts;
        if (y + 1 < map.rows && tiles[y + 1][x] !== 1) {
          octx.beginPath(); octx.moveTo(px, py + ts); octx.lineTo(px + ts, py + ts); octx.stroke();
        }
        if (y - 1 >= 0 && tiles[y - 1][x] !== 1) {
          octx.beginPath(); octx.moveTo(px, py); octx.lineTo(px + ts, py); octx.stroke();
        }
        if (x + 1 < map.cols && tiles[y][x + 1] !== 1) {
          octx.beginPath(); octx.moveTo(px + ts, py); octx.lineTo(px + ts, py + ts); octx.stroke();
        }
        if (x - 1 >= 0 && tiles[y][x - 1] !== 1) {
          octx.beginPath(); octx.moveTo(px, py); octx.lineTo(px, py + ts); octx.stroke();
        }
      }
    }
    octx.restore();

    // Floor callouts for matching layer
    if (map.callouts) {
      octx.save();
      octx.font = 'bold 11px Consolas, monospace';
      octx.textAlign = 'center';
      octx.fillStyle = 'rgba(255, 240, 210, 0.52)';
      octx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      octx.shadowBlur = 4;
      for (const c of map.callouts) {
        if ((c.layer ?? 0) !== idx && (idx !== 1 || !map.lowerWorldSrc || c.layer !== undefined)) continue;
        if (/^Bombsite [AB]$/i.test(c.name)) continue;
        const cx = ((c.x1 + c.x2 + 1) * 0.5) * ts;
        const cy = ((c.y1 + c.y2 + 1) * 0.5) * ts;
        octx.fillText(c.name.toUpperCase(), cx, cy);
      }
      octx.restore();
    }

    this.mapBuffers[idx] = off;
    this.cachedMapId = map.id;
    this.cachedTexVer = tex ? tex.version : 0;
  }

  ingestEvents(state, events) {
    if (!events || events.length === 0) return;
    const mode = state.settings.visualMode || (state.settings.reducedEffects ? 'clean' : 'hotline');
    const fxOff = mode === 'clean';
    const isAcid = mode === 'acid';

    for (const ev of events) {
      const evLayer = ev.layer || 0;
      if (ev.type === 'match_started' || ev.type === 'next_round' || ev.type === 'training_retry') {
        this.clearDecals();
        this.popups.length = 0;
        this.vfx.length = 0;
        this.zeusBolts.length = 0;
        this.splinters.length = 0;
        this.camInitialized = false;
      } else if (ev.type === 'crate_hit') {
        this.paintCrateBulletHole(state.map, ev.x, ev.y, evLayer);
        const baseAng = ev.exit ? ev.angle : ev.angle + Math.PI;
        const count = ev.penetrated ? 10 : 7;
        for (let k = 0; k < count; k += 1) {
          const a = baseAng + (Math.random() - 0.5) * 1.15;
          const spd = 70 + Math.random() * 145;
          const isSpark = k < 3;
          this.splinters.push({
            x: ev.x, y: ev.y, layer: evLayer,
            vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            rot: a, vrot: (Math.random() - 0.5) * 18,
            len: isSpark ? 3.5 : (4 + Math.random() * 4.5),
            thick: isSpark ? 1.4 : 1.8,
            color: isSpark ? '#ffd166' : (k % 2 === 0 ? '#d9a05b' : '#8c5a2b'),
            age: 0, maxAge: isSpark ? 0.16 : 0.34,
          });
        }
        this.vfx.push({ kind: 'impact', x: ev.x, y: ev.y, layer: evLayer, scale: 0.8, age: 0, maxAge: 0.14 });
      } else if (ev.type === 'corpse_smear') {
        this.paintBloodSplatter(state.map, ev.x, ev.y, ev.angle || 0, {
          count: 4,
          spread: 0.35,
          maxDist: 16,
          poolRadius: 4.5,
          layer: evLayer,
          dynWorld: state.dynWorld,
        });
      } else if (ev.type === 'execution_finish') {
        this.paintBloodSplatter(state.map, ev.x, ev.y, Math.random() * Math.PI * 2, {
          count: 26,
          spread: Math.PI,
          maxDist: 56,
          poolRadius: 19,
          headshot: true,
          layer: evLayer,
          dynWorld: state.dynWorld,
        });
        this.popups.push({ x: ev.x, y: ev.y - 24, layer: evLayer, text: 'КАЗНЬ +900', color: '#ff2e97', age: 0, maxAge: 1.5 });
        if (!fxOff) {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.08);
          this.shakeTime = Math.max(this.shakeTime, 0.24);
          this.shakeMag = Math.max(this.shakeMag, 8.5);
          this.chromaticTimer = Math.max(this.chromaticTimer, 0.28);
        }
      } else if (ev.type === 'smoke_cleared') {
        this.popups.push({ x: ev.x, y: ev.y - 18, layer: evLayer, text: 'ДЫМ РАЗВЕЯН', color: '#9db4c0', age: 0, maxAge: 1.1 });
      } else if (ev.type === 'glass_break') {
        for (let k = 0; k < 14; k += 1) {
          const a = Math.random() * Math.PI * 2;
          const spd = 55 + Math.random() * 140;
          this.splinters.push({
            x: ev.x, y: ev.y, layer: evLayer,
            vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            rot: a, vrot: (Math.random() - 0.5) * 24,
            len: 3 + Math.random() * 4, thick: 2.0,
            color: k % 2 === 0 ? '#bae6fd' : '#e0f2fe',
            age: 0, maxAge: 0.45,
          });
        }
      } else if (ev.type === 'vent_break') {
        for (let k = 0; k < 12; k += 1) {
          const a = Math.random() * Math.PI * 2;
          const spd = 65 + Math.random() * 130;
          this.splinters.push({
            x: ev.x, y: ev.y, layer: evLayer,
            vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            rot: a, vrot: (Math.random() - 0.5) * 20,
            len: 4.5 + Math.random() * 4, thick: 1.8,
            color: k < 4 ? '#ffd166' : '#94a3b8',
            age: 0, maxAge: 0.42,
          });
        }
      } else if (ev.type === 'reload_start') {
        // Eject empty magazine to the floor!
        const a = Math.random() * Math.PI * 2;
        this.mags.push({
          x: ev.x, y: ev.y, layer: evLayer,
          vx: Math.cos(a) * (35 + Math.random() * 35),
          vy: Math.sin(a) * (35 + Math.random() * 35),
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 14,
          age: 0, maxAge: 0.34,
        });
      } else if (ev.type === 'radio_command' && ev.text) {
        const ctrl = getControlledActor(state);
        this.popups.push({
          x: ctrl.x, y: ctrl.y - 28, layer: ctrl.layer || 0,
          text: ev.text, color: '#00f5d4', age: 0, maxAge: 1.5,
        });
      } else if (ev.type === 'layer_change' && ev.isPlayer) {
        this.popups.push({
          x: ev.x, y: ev.y - 24, layer: ev.layer,
          text: ev.portalName || (ev.layer === 1 ? 'НИЖНИЙ ЭТАЖ' : 'ВЕРХНИЙ ЭТАЖ'),
          color: '#ffbe0b', age: 0, maxAge: 1.3,
        });
      } else if (ev.type === 'bot_takeover') {
        const ctrl = getControlledActor(state);
        this.popups.push({
          x: ctrl.x, y: ctrl.y - 26, layer: ctrl.layer || 0,
          text: `КОНТРОЛЬ: ${ev.botName}`, color: '#00f5d4', age: 0, maxAge: 1.4,
        });
      } else if (ev.type === 'weapon_fire') {
        if (ev.weaponId === 'zeus') {
          this.zeusBolts.push({
            x1: ev.x, y1: ev.y, layer: evLayer,
            x2: ev.x + Math.cos(ev.angle) * 120, y2: ev.y + Math.sin(ev.angle) * 120,
            age: 0, maxAge: 0.16,
          });
          this.lights.push({ x: ev.x, y: ev.y, layer: evLayer, radius: 130, color: 'rgba(0, 245, 212, 0.5)', age: 0, maxAge: 0.14 });
        } else if (ev.weaponId !== 'knife') {
          this.vfx.push({
            kind: 'flash', x: ev.x, y: ev.y, layer: evLayer,
            angle: ev.angle, scale: isAcid ? 1.35 : 1.0, age: 0, maxAge: 0.14,
          });
          // Dynamic 2D muzzle flash light
          this.lights.push({ x: ev.x, y: ev.y, layer: evLayer, radius: 115, color: 'rgba(255, 200, 95, 0.42)', age: 0, maxAge: 0.08 });
          // Barrel smoke wisps during sustained spray
          if ((ev.sprayShots || 0) >= 3) {
            this.barrelSmoke.push({
              x: ev.x, y: ev.y, layer: evLayer,
              vx: Math.cos(ev.angle) * 14 + (Math.random() - 0.5) * 12,
              vy: Math.sin(ev.angle) * 14 - 16,
              r: 2.5 + Math.random() * 2,
              age: 0, maxAge: 0.55,
            });
          }
          // Fluttering office papers on cs_office gunshots!
          if (state.map.id === 'cs_office' && Math.random() < 0.35) {
            for (let k = 0; k < 2; k += 1) {
              const pa = Math.random() * Math.PI * 2;
              this.papers.push({
                x: ev.x + (Math.random() - 0.5) * 16, y: ev.y + (Math.random() - 0.5) * 16, layer: evLayer,
                vx: Math.cos(pa) * (35 + Math.random() * 50), vy: Math.sin(pa) * (35 + Math.random() * 50),
                rot: Math.random() * Math.PI, vrot: (Math.random() - 0.5) * 9,
                age: 0, maxAge: 1.1,
              });
            }
          }
          const ejectAng = ev.angle + Math.PI * 0.5 + (Math.random() - 0.5) * 0.6;
          const speed = 55 + Math.random() * 55;
          const isShotgun = ev.weaponId === 'nova' || ev.weaponId === 'xm1014' || ev.weaponId === 'mag7' || ev.weaponId === 'sawedoff';
          this.casings.push({
            x: ev.x - Math.cos(ev.angle) * 8, y: ev.y - Math.sin(ev.angle) * 8, layer: evLayer,
            vx: Math.cos(ejectAng) * speed, vy: Math.sin(ejectAng) * speed,
            rot: Math.random() * Math.PI, vrot: (Math.random() - 0.5) * 24,
            color: isShotgun ? '#ff2a4b' : '#f5b841', age: 0, maxAge: 0.22,
          });
        }
        if (!fxOff && ev.isPlayer) {
          this.shakeTime = Math.max(this.shakeTime, 0.08);
          this.shakeMag = Math.max(this.shakeMag, ev.weaponId === 'awp' ? 6.0 : (isAcid ? 3.5 : 2.5));
        }
      } else if (ev.type === 'he_detonated') {
        this.vfx.push({ kind: 'flash', x: ev.x, y: ev.y, layer: evLayer, scale: 3.4, age: 0, maxAge: 0.35 });
        this.lights.push({ x: ev.x, y: ev.y, layer: evLayer, radius: 220, color: 'rgba(255, 165, 65, 0.72)', age: 0, maxAge: 0.26 });
        this.paintExplosionScorch(state.map, ev.x, ev.y, 72, evLayer);
        if (state.map.id === 'cs_office') {
          for (let k = 0; k < 10; k += 1) {
            const pa = Math.random() * Math.PI * 2;
            this.papers.push({
              x: ev.x, y: ev.y, layer: evLayer,
              vx: Math.cos(pa) * (70 + Math.random() * 90), vy: Math.sin(pa) * (70 + Math.random() * 90),
              rot: Math.random() * Math.PI, vrot: (Math.random() - 0.5) * 14,
              age: 0, maxAge: 1.5,
            });
          }
        }
        if (!fxOff) {
          this.shakeTime = Math.max(this.shakeTime, 0.25);
          this.shakeMag = Math.max(this.shakeMag, 7.5);
        }
      } else if (ev.type === 'flash_detonated') {
        this.vfx.push({ kind: 'flash', x: ev.x, y: ev.y, layer: evLayer, scale: 2.8, age: 0, maxAge: 0.28 });
        this.lights.push({ x: ev.x, y: ev.y, layer: evLayer, radius: 240, color: 'rgba(235, 248, 255, 0.8)', age: 0, maxAge: 0.22 });
        if (!fxOff) {
          this.screenFlashAlpha = 0.22;
          this.screenFlashColor = '#eef8ff';
        }
      } else if (ev.type === 'hit') {
        this.vfx.push({ kind: 'impact', x: ev.x, y: ev.y, layer: evLayer, age: 0, maxAge: 0.18 });
        this.paintBloodSplatter(state.map, ev.x, ev.y, ev.hitAngle ?? 0, {
          count: ev.headshot ? 20 : 12,
          spread: ev.headshot ? 0.75 : 0.55,
          maxDist: ev.headshot ? 56 : 36,
          headshot: ev.headshot,
          layer: evLayer,
          dynWorld: state.dynWorld,
        });
        if (ev.attackerId === state.controlledActorId || ev.attackerId === 'player') {
          this.hitmarkerTimer = 0.14;
          this.hitmarkerKill = false;
        }
        if (!fxOff && ev.targetType === 'player') {
          this.shakeTime = Math.max(this.shakeTime, 0.14);
          this.shakeMag = Math.max(this.shakeMag, 4.5);
          this.screenFlashAlpha = 0.24;
          this.screenFlashColor = '#a80820';
        }
      } else if (ev.type === 'kill') {
        this.paintBloodSplatter(state.map, ev.x, ev.y, ev.hitAngle ?? 0, {
          count: ev.headshot ? 28 : 20,
          spread: 1.25,
          maxDist: 62,
          poolRadius: ev.headshot ? 30 : 23,
          headshot: ev.headshot,
          layer: evLayer,
          dynWorld: state.dynWorld,
        });
        if (ev.attackerId === state.controlledActorId || ev.attackerId === 'player') {
          this.hitmarkerTimer = 0.24;
          this.hitmarkerKill = true;
          if (!fxOff) {
            const heavy = ev.headshot || ev.weaponId === 'awp' || ev.weaponId === 'knife' || ev.weaponId === 'zeus';
            this.hitstopTimer = Math.max(this.hitstopTimer, heavy ? 0.052 : 0.032);
            this.chromaticTimer = Math.max(this.chromaticTimer, isAcid ? 0.28 : 0.16);
            this.shakeTime = Math.max(this.shakeTime, 0.18);
            this.shakeMag = Math.max(this.shakeMag, isAcid ? 6.5 : 4.5);
          }
        }
      } else if (ev.type === 'combo_kill') {
        const labels = {
          1: ev.headshot ? 'HEADSHOT!' : 'KILL',
          2: 'DOUBLE KILL!',
          3: 'TRIPLE KILL!',
          4: 'QUADRA KILL!',
          5: 'ACE!!',
        };
        const title = labels[Math.min(5, ev.count)] || `${ev.count}x KILL!`;
        const color = ev.count >= 3 ? '#ff2e97' : (ev.headshot ? '#ff3b5c' : '#00f5d4');
        this.popups.push({
          x: ev.x, y: ev.y - 26, layer: evLayer,
          text: `${title} +$${ev.reward}`, color, age: 0, maxAge: 1.25,
        });
      } else if (ev.type === 'bullet_wall') {
        this.vfx.push({ kind: 'impact', x: ev.x, y: ev.y, layer: evLayer, age: 0, maxAge: 0.14 });
      } else if (ev.type === 'c4_explode') {
        this.vfx.push({ kind: 'flash', x: ev.x, y: ev.y, layer: evLayer, scale: 5.5, age: 0, maxAge: 0.55 });
        this.lights.push({ x: ev.x, y: ev.y, layer: evLayer, radius: 340, color: 'rgba(255, 175, 65, 0.9)', age: 0, maxAge: 0.5 });
        this.paintExplosionScorch(state.map, ev.x, ev.y, 145, evLayer);
        if (!fxOff) {
          this.shakeTime = Math.max(this.shakeTime, 0.5);
          this.shakeMag = Math.max(this.shakeMag, 10.0);
          this.screenFlashAlpha = 0.48;
          this.screenFlashColor = '#ffae42';
          this.chromaticTimer = 0.35;
        }
      }
    }
  }

  stepEffects(state, dt) {
    this.vfx = this.vfx.filter((fx) => { fx.age += dt; return fx.age < fx.maxAge; });
    this.zeusBolts = this.zeusBolts.filter((z) => { z.age += dt; return z.age < z.maxAge; });
    this.lights = this.lights.filter((l) => { l.age += dt; return l.age < l.maxAge; });
    this.popups = this.popups.filter((p) => { p.age += dt; p.y -= dt * 28; return p.age < p.maxAge; });
    this.barrelSmoke = this.barrelSmoke.filter((sm) => {
      sm.age += dt;
      sm.x += sm.vx * dt;
      sm.y += sm.vy * dt;
      sm.r += dt * 7;
      return sm.age < sm.maxAge;
    });
    this.papers = this.papers.filter((pp) => {
      pp.age += dt;
      pp.x += pp.vx * dt;
      pp.y += pp.vy * dt;
      pp.vx *= 0.93;
      pp.vy *= 0.93;
      pp.rot += pp.vrot * dt;
      return pp.age < pp.maxAge;
    });

    const nextCasings = [];
    for (const c of this.casings) {
      c.age += dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vx *= 0.86;
      c.vy *= 0.86;
      c.rot += c.vrot * dt;
      if (c.age >= c.maxAge) {
        const dctx = this.ensureDecalLayer(state.map, c.layer || 0);
        if (dctx) {
          dctx.save();
          dctx.translate(c.x, c.y);
          dctx.rotate(c.rot);
          dctx.fillStyle = c.color;
          dctx.globalAlpha = 0.72;
          dctx.fillRect(-2, -1, 4, 2);
          dctx.restore();
        }
      } else {
        nextCasings.push(c);
      }
    }
    this.casings = nextCasings;

    // Ejected magazines settling onto decal layer
    const nextMags = [];
    for (const m of this.mags) {
      m.age += dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.vx *= 0.84;
      m.vy *= 0.84;
      m.rot += m.vrot * dt;
      if (m.age >= m.maxAge) {
        const dctx = this.ensureDecalLayer(state.map, m.layer || 0);
        if (dctx) {
          dctx.save();
          dctx.translate(m.x, m.y);
          dctx.rotate(m.rot);
          dctx.fillStyle = '#1d222b';
          dctx.globalAlpha = 0.85;
          dctx.fillRect(-3.5, -1.5, 7, 3);
          dctx.restore();
        }
      } else {
        nextMags.push(m);
      }
    }
    this.mags = nextMags;

    this.splinters = this.splinters.filter((sp) => {
      sp.age += dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= 0.85;
      sp.vy *= 0.85;
      sp.rot += sp.vrot * dt;
      return sp.age < sp.maxAge;
    });

    // Bloody bootprints when actors step through fresh blood pools!
    if (this.bloodPools.length > 0 && (state.phase === 'live' || state.phase === 'planted')) {
      for (const actor of state.actors) {
        if (!actor.alive) continue;
        const aLayer = actor.layer || 0;
        for (const pool of this.bloodPools) {
          if (pool.layer === aLayer && Math.hypot(actor.x - pool.x, actor.y - pool.y) <= pool.radius) {
            actor._bloodySteps = 6;
            actor._lastBootX = actor.x;
            actor._lastBootY = actor.y;
            break;
          }
        }
        if ((actor._bloodySteps || 0) > 0) {
          const moved = Math.hypot(actor.x - (actor._lastBootX ?? actor.x), actor.y - (actor._lastBootY ?? actor.y));
          if (moved >= 18) {
            const ang = Math.atan2(actor.y - actor._lastBootY, actor.x - actor._lastBootX);
            this.stampBootprint(state.map, actor.x, actor.y, ang, aLayer, actor._bloodySteps / 6, actor._bloodySteps % 2 === 0 ? 1 : -1);
            actor._bloodySteps -= 1;
            actor._lastBootX = actor.x;
            actor._lastBootY = actor.y;
          }
        }
      }
    }

    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
    if (this.screenFlashAlpha > 0) this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - dt * 1.6);
    if (this.chromaticTimer > 0) this.chromaticTimer = Math.max(0, this.chromaticTimer - dt);
    if (this.hitmarkerTimer > 0) this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - dt);
  }

  render(state, dt = 0.016, opts = {}) {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    const audioBass = opts.audioBass || 0;
    const crosshairCfg = opts.crosshairCfg || DEFAULT_CROSSHAIR;
    const weaponSkins = opts.weaponSkins || {};
    const replayMode = Boolean(opts.replayMode);

    const viewActor = getSpectateTarget(state);
    const viewLayer = (viewActor && state.map.hasLowerLayer ? (viewActor.layer || 0) : 0);

    const tex = this.assets.getMapTextures ? this.assets.getMapTextures(state.map) : null;
    const texVer = tex ? tex.version : 0;
    const editVer = state.map.editVersion || 0;
    if (this.cachedMapId !== state.map.id || this.cachedTexVer !== texVer || this.cachedEditVer !== editVer) {
      this.mapBuffers = [null, null];
      this.cachedEditVer = editVer;
      this.prevFogPoly = null;
      this.buildStaticMapLayer(state.map, 0);
      if (state.map.hasLowerLayer) this.buildStaticMapLayer(state.map, 1);
    } else if (!this.mapBuffers[viewLayer]) {
      this.buildStaticMapLayer(state.map, viewLayer);
    }

    this.ensureDecalLayer(state.map, viewLayer);
    this.updateCamera(state, dt);

    const mode = state.settings.visualMode || (state.settings.reducedEffects ? 'clean' : 'hotline');
    const isAcid = mode === 'acid';
    const fxOff = mode === 'clean';
    const shakeScale = state.settings.screenShake ?? 0.85;
    const fogActive =
      Boolean(state.settings.fogOfWar) &&
      !replayMode &&
      (state.phase === 'live' || state.phase === 'planted') &&
      viewActor &&
      viewActor.alive;

    let visionRange = COMBAT_CONFIG.fogVisionRange;
    if (state.mode === 'hotline' && state.hotlineMask === 'rasmus') {
      visionRange = Math.round(visionRange * (HOTLINE_MASKS.rasmus.visionMult || 1.35));
    }
    if (viewActor && viewActor.scoped) visionRange += 220;

    ctx.save();
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    let shakeX = 0;
    let shakeY = 0;
    if (!fxOff && this.shakeTime > 0 && shakeScale > 0.01) {
      shakeX = Math.round((Math.random() - 0.5) * 2 * this.shakeMag * shakeScale);
      shakeY = Math.round((Math.random() - 0.5) * 2 * this.shakeMag * shakeScale);
    }

    ctx.translate(-this.camera.x + shakeX, -this.camera.y + shakeY);

    // 1. Static map for active layer + 2. Persistent Blood, Bootprints, Bullet Holes & Casings
    const mapBuf = this.mapBuffers[viewLayer] || this.mapBuffers[0];
    if (mapBuf) ctx.drawImage(mapBuf, 0, 0);
    if (this.decalCanvases[viewLayer]) {
      ctx.drawImage(this.decalCanvases[viewLayer], 0, 0);
    }

    // 3. Interactive doors, breakable glass, breakable vents & multi-floor stair portals
    this.drawInteractablesAndPortals(ctx, state, viewLayer);

    if (state.map.modeType === 'hostage') {
      this.drawHostageMode(ctx, state, viewLayer);
    } else {
      this.drawSitesAndC4(ctx, state, viewLayer);
    }

    this.drawFires(ctx, state, viewLayer);
    this.drawDroppedItems(ctx, state, viewLayer, fogActive, viewActor, visionRange);
    this.drawReverseSignals(ctx, state);
    this.drawTeamPingAndLock(ctx, state, viewLayer);
    this.drawSniperLasers(ctx, state, viewLayer, fogActive, viewActor);

    // Actors on current floor layer (enemies hidden by Fog of War when out of LOS!)
    const canSeePoint = (x, y) => {
      if (!fogActive) return true;
      if (Math.hypot(x - viewActor.x, y - viewActor.y) > visionRange + 16) return false;
      return hasLineOfSight(state.map, state.smokes, viewActor.x, viewActor.y, x, y, viewLayer, state.dynWorld);
    };

    for (const actor of state.actors) {
      if (!actor.alive && (actor.layer || 0) === viewLayer) {
        this.drawActor(ctx, state, actor, weaponSkins);
      }
    }
    for (const actor of state.actors) {
      if (!actor.alive || (actor.layer || 0) !== viewLayer) continue;
      if (fogActive && actor.team !== state.playerSide && !canSeePoint(actor.x, actor.y)) {
        continue;
      }
      this.drawActor(ctx, state, actor, weaponSkins);
    }

    this.drawCasingsAndMags(ctx, viewLayer);
    this.drawSplintersAndPapers(ctx, viewLayer);
    this.drawThrownGrenades(ctx, state, viewLayer);
    this.drawBullets(ctx, state, isAcid, viewLayer, fogActive, canSeePoint);
    this.drawZeusBolts(ctx, viewLayer);
    this.drawVfx(ctx, viewLayer);
    this.drawBarrelSmoke(ctx, viewLayer);

    // 3b. True 2.5D Volumetric Parallax Extrusion for walls & wooden crates!
    const depth3d = state.settings.wallDepth3d ?? 0.85;
    if (depth3d > 0.04) {
      this.draw25DVolumeLayer(ctx, state.map, viewLayer, depth3d);
    }

    this.drawSmokes(ctx, state, viewLayer);

    // 3c. Tactical grenade throw bounce preview arc when holding a grenade!
    if (!replayMode && state.settings.showTrajectories !== false && (state.phase === 'live' || state.phase === 'planted')) {
      this.drawGrenadeTrajectory(ctx, state, viewLayer);
    }

    // 4. Dynamic 2D additive lighting (muzzle flashes, fires, pulsing C4 LED, Zeus)
    if (!fxOff) {
      this.drawDynamicLights(ctx, state, viewLayer);
    }

    // 5. Soft, smooth 2D Raycast Fog of War + Sound Wave Ripples visible THROUGH walls!
    if (fogActive) {
      this.drawFogOfWar(ctx, state, viewActor, visionRange, viewLayer, dt);
    }
    this.drawSoundRipples(ctx, state, viewLayer, fogActive);

    this.drawPopups(ctx, viewLayer);

    if (!replayMode && (state.phase === 'live' || state.phase === 'planted' || state.phase === 'buy')) {
      this.drawCrosshair(ctx, state, crosshairCfg);
    }

    ctx.restore();

    if (!fxOff) {
      this.drawAmbientAtmosphere(ctx, state, dt, isAcid);
    }

    // Screen-space Sniper Scope Vignette
    const ctrlActor = getControlledActor(state);
    if (!replayMode && ctrlActor && ctrlActor.alive && ctrlActor.scoped) {
      this.drawScopeOverlay(ctx, state);
    }

    // Screen-space Acid beat-reactive neon & chromatic flash
    if (!fxOff) {
      this.drawAcidAndVignette(ctx, state, isAcid, audioBass);
    }

    if (state.phase === 'live' || state.phase === 'planted' || state.phase === 'buy' || replayMode) {
      this.drawRadar(ctx, state, viewLayer);
      this.drawKillFeed(ctx, state);
      if (state.input.shiftLook && !replayMode) {
        this.drawShiftLookBadge(ctx);
      }
    }

    if (replayMode) {
      this.drawReplayBadge(ctx);
    }

    if (!fxOff && this.screenFlashAlpha > 0.01) {
      ctx.save();
      ctx.fillStyle = this.screenFlashColor;
      ctx.globalAlpha = this.screenFlashAlpha;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.restore();
    }

    if (!replayMode && ctrlActor && ctrlActor.alive && ctrlActor.blindTimer > 0) {
      const blindAlpha = Math.min(0.88, (ctrlActor.blindTimer / 1.8) * 0.88);
      ctx.save();
      ctx.fillStyle = '#f4faff';
      ctx.globalAlpha = blindAlpha;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.restore();
    }
  }

  drawInteractablesAndPortals(ctx, state, viewLayer) {
    const map = state.map;
    const ts = map.tileSize;
    const tiles = getLayerTiles(map, viewLayer);
    const broken = state.dynWorld ? state.dynWorld.brokenTiles : null;

    ctx.save();
    // Breakable Glass (tile === 4) & Breakable Vents (tile === 5)
    for (let y = 0; y < map.rows; y += 1) {
      for (let x = 0; x < map.cols; x += 1) {
        const k = tiles[y][x];
        if (k !== 4 && k !== 5) continue;
        if (broken && broken.has(tileKey(viewLayer, x, y))) continue;
        const px = x * ts;
        const py = y * ts;
        if (k === 4) {
          // Translucent CS2 glass pane with blue specular glint
          ctx.fillStyle = 'rgba(125, 211, 252, 0.36)';
          ctx.fillRect(px + 2, py + 2, ts - 4, ts - 4);
          ctx.strokeStyle = '#7dd3fc';
          ctx.lineWidth = 1.4;
          ctx.strokeRect(px + 2, py + 2, ts - 4, ts - 4);
          ctx.beginPath();
          ctx.moveTo(px + 4, py + ts - 4);
          ctx.lineTo(px + ts - 4, py + 4);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
          ctx.lineWidth = 1.1;
          ctx.stroke();
        } else if (k === 5) {
          // Metallic slotted vent grate
          ctx.fillStyle = '#334155';
          ctx.fillRect(px + 1, py + 1, ts - 2, ts - 2);
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(px + 1, py + 1, ts - 2, ts - 2);
          ctx.fillStyle = '#0f172a';
          for (let sy = 4; sy < ts - 3; sy += 3) {
            ctx.fillRect(px + 3, py + sy, ts - 6, 1.4);
          }
        }
      }
    }

    // Interactive Doors (tile === 3)
    for (const d of (state.doors || [])) {
      if ((d.layer || 0) !== viewLayer) continue;
      const px = d.tx * ts;
      const py = d.ty * ts;
      const isMetal = d.material === 'metal';
      ctx.save();
      if (d.open) {
        // Swung open neatly along doorframe edge
        ctx.fillStyle = isMetal ? '#475569' : '#784624';
        ctx.strokeStyle = '#0b0e14';
        ctx.lineWidth = 1;
        if (d.orientation === 'v') {
          ctx.fillRect(px, py - ts + 3, 5, ts);
          ctx.strokeRect(px, py - ts + 3, 5, ts);
        } else {
          ctx.fillRect(px - ts + 3, py, ts, 5);
          ctx.strokeRect(px - ts + 3, py, ts, 5);
        }
      } else {
        ctx.fillStyle = isMetal ? '#64748b' : '#9c5d32';
        ctx.strokeStyle = '#0b0e14';
        ctx.lineWidth = 1.4;
        if (d.orientation === 'v') {
          ctx.fillRect(px + 4, py, 8, ts);
          ctx.strokeRect(px + 4, py, 8, ts);
        } else {
          ctx.fillRect(px, py + 4, ts, 8);
          ctx.strokeRect(px, py + 4, ts, 8);
        }
        // Subtle neon door handle dot
        ctx.fillStyle = '#ffbe0b';
        ctx.fillRect(d.x - 1.5, d.y - 1.5, 3, 3);
      }
      ctx.restore();
    }

    // Multi-Layer Floor Portals (Mirage Underpass, Nuke Ramp/Secret/Vent, Vertigo Stairs)
    for (const fp of (map.floorPortals || [])) {
      const showEntry = fp.fromLayer === viewLayer;
      const showExit = fp.toLayer === viewLayer;
      if (!showEntry && !showExit) continue;
      const px = showEntry ? fp.x : fp.destX;
      const py = showEntry ? fp.y : fp.destY;
      if (!showEntry && fp.direction === 'drop') continue;
      const down = fp.direction ? (showEntry ? fp.direction !== 'up' : fp.direction === 'up') : viewLayer === 0;
      const color = down ? '#8be4d3' : '#ffd48a';
      ctx.save();
      if (fp.direction) {
        const dir = showEntry ? 1 : -1;
        const angle = Math.atan2((fp.destY - fp.y) * dir, (fp.destX - fp.x) * dir);
        const length = Math.hypot(fp.destX - fp.x, fp.destY - fp.y) / 2;
        ctx.translate(px, py);
        ctx.save();
        ctx.rotate(angle);
        const width = fp.halfWidth - 2;
        const shade = ctx.createLinearGradient(0, 0, length, 0);
        shade.addColorStop(0, down ? '#767e7e' : '#41454b');
        shade.addColorStop(1, down ? '#41454b' : '#767e7e');
        ctx.fillStyle = shade;
        ctx.fillRect(0, -width, length, width * 2);
        ctx.fillStyle = 'rgba(20,26,34,0.65)';
        if (fp.direction !== 'drop') {
          for (let i = 3; i < length; i += 7) ctx.fillRect(i, -width, 1.6, width * 2);
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(length / 2 - 4, -4); ctx.lineTo(length / 2 + 2, 0); ctx.lineTo(length / 2 - 4, 4);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.translate(px, py);
      }
      ctx.fillStyle = color;
      ctx.font = 'bold 9px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(down ? '▼ ВНИЗ' : '▲ ВВЕРХ', 0, -(fp.halfWidth || 12) - 3);
      ctx.restore();
    }

    ctx.restore();
  }

  drawDynamicLights(ctx, state, viewLayer) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const l of this.lights) {
      if ((l.layer || 0) !== viewLayer) continue;
      const alpha = Math.max(0, 1 - l.age / l.maxAge);
      ctx.globalAlpha = alpha;
      const grad = ctx.createRadialGradient(l.x, l.y, 4, l.x, l.y, l.radius);
      grad.addColorStop(0, l.color);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(l.x, l.y, l.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    // Molotov fire glow
    for (const f of state.fires) {
      if ((f.layer || 0) !== viewLayer) continue;
      const pulse = 0.78 + 0.22 * Math.sin(state.elapsedTime * 14 + f.id);
      ctx.globalAlpha = 0.35 * pulse;
      const r = f.radius * 2.1;
      const grad = ctx.createRadialGradient(f.x, f.y, 6, f.x, f.y, r);
      grad.addColorStop(0, 'rgba(255, 140, 40, 0.8)');
      grad.addColorStop(1, 'rgba(255, 60, 10, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Pulsing C4 red LED ambient light
    if (state.c4.planted && (state.c4.layer || 0) === viewLayer) {
      const p = 0.5 + 0.5 * Math.sin(state.elapsedTime * (state.c4.timer <= 10 ? 18 : 8));
      if (p > 0.35) {
        ctx.globalAlpha = 0.36 * p;
        const grad = ctx.createRadialGradient(state.c4.x, state.c4.y, 2, state.c4.x, state.c4.y, 78);
        grad.addColorStop(0, 'rgba(255, 12, 56, 0.9)');
        grad.addColorStop(1, 'rgba(255, 12, 56, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(state.c4.x, state.c4.y, 78, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // True 2.5D Volumetric Parallax Wall & Crate Extrusion (Hotline Miami / Darkwood depth!)
  draw25DVolumeLayer(ctx, map, viewLayer, depthScale = 0.85) {
    const tiles = getLayerTiles(map, viewLayer);
    if (!tiles) return;
    const ts = map.tileSize;
    const vw = this.canvas.width;
    const vh = this.canvas.height;
    const camCx = this.camera.x + vw * 0.5;
    const camCy = this.camera.y + vh * 0.5;

    const minTx = Math.max(0, Math.floor(this.camera.x / ts) - 1);
    const maxTx = Math.min(map.cols - 1, Math.ceil((this.camera.x + vw) / ts) + 1);
    const minTy = Math.max(0, Math.floor(this.camera.y / ts) - 1);
    const maxTy = Math.min(map.rows - 1, Math.ceil((this.camera.y + vh) / ts) + 1);

    const wallK = 0.042 * depthScale;
    const crateK = 0.025 * depthScale;
    const rimCol = viewLayer === 1 ? '#00f5d4' : (map.wallRimColor || '#ff2e97');

    ctx.save();
    // Pass 1: 3D Extruded Wooden Crates (tile === 2)
    for (let y = minTy; y <= maxTy; y += 1) {
      const row = tiles[y];
      for (let x = minTx; x <= maxTx; x += 1) {
        if (row[x] !== 2) continue;
        const px = x * ts;
        const py = y * ts;
        const ox = Math.max(-10, Math.min(10, (px + ts * 0.5 - camCx) * crateK));
        const oy = Math.max(-10, Math.min(10, (py + ts * 0.5 - camCy) * crateK));

        // Side faces connecting base to extruded crate top
        ctx.fillStyle = '#3b2415';
        if (ox > 0.5) {
          ctx.beginPath();
          ctx.moveTo(px, py); ctx.lineTo(px + ox, py + oy);
          ctx.lineTo(px + ox, py + ts + oy); ctx.lineTo(px, py + ts);
          ctx.closePath(); ctx.fill();
        } else if (ox < -0.5) {
          ctx.beginPath();
          ctx.moveTo(px + ts, py); ctx.lineTo(px + ts + ox, py + oy);
          ctx.lineTo(px + ts + ox, py + ts + oy); ctx.lineTo(px + ts, py + ts);
          ctx.closePath(); ctx.fill();
        }
        ctx.fillStyle = '#4d2f1b';
        if (oy > 0.5) {
          ctx.beginPath();
          ctx.moveTo(px, py); ctx.lineTo(px + ts, py);
          ctx.lineTo(px + ts + ox, py + oy); ctx.lineTo(px + ox, py + oy);
          ctx.closePath(); ctx.fill();
        } else if (oy < -0.5) {
          ctx.beginPath();
          ctx.moveTo(px, py + ts); ctx.lineTo(px + ts, py + ts);
          ctx.lineTo(px + ts + ox, py + ts + oy); ctx.lineTo(px + ox, py + ts + oy);
          ctx.closePath(); ctx.fill();
        }

        // Extruded crate top surface with crisp wooden planks & edge bevel
        const tx2 = px + ox;
        const ty2 = py + oy;
        ctx.fillStyle = '#6f472b';
        ctx.fillRect(tx2, ty2, ts, ts);
        ctx.fillStyle = '#875736';
        ctx.fillRect(tx2 + 2, ty2 + 2, ts - 4, ts - 4);
        ctx.strokeStyle = '#3f2614';
        ctx.lineWidth = 1;
        ctx.strokeRect(tx2 + 2.5, ty2 + 2.5, ts - 5, ts - 5);
        ctx.beginPath();
        ctx.moveTo(tx2 + 3, ty2 + ts * 0.5); ctx.lineTo(tx2 + ts - 3, ty2 + ts * 0.5);
        ctx.moveTo(tx2 + 3, ty2 + 3); ctx.lineTo(tx2 + ts - 3, ty2 + ts - 3);
        ctx.strokeStyle = 'rgba(35, 18, 8, 0.45)';
        ctx.stroke();
      }
    }

    // Pass 2: 3D Extruded Border Walls (only wall tiles touching walkable space for crisp architectural silhouette!)
    for (let y = minTy; y <= maxTy; y += 1) {
      const row = tiles[y];
      for (let x = minTx; x <= maxTx; x += 1) {
        if (row[x] !== 1) continue;
        const openN = y > 0 && tiles[y - 1][x] !== 1;
        const openS = y + 1 < map.rows && tiles[y + 1][x] !== 1;
        const openW = x > 0 && row[x - 1] !== 1;
        const openE = x + 1 < map.cols && row[x + 1] !== 1;
        if (!openN && !openS && !openW && !openE) continue;

        const px = x * ts;
        const py = y * ts;
        const ox = Math.max(-18, Math.min(18, (px + ts * 0.5 - camCx) * wallK));
        const oy = Math.max(-18, Math.min(18, (py + ts * 0.5 - camCy) * wallK));

        // Vertical wall masonry side faces visible toward camera
        ctx.fillStyle = '#25173c';
        if (openW && ox > 0.5) {
          ctx.beginPath();
          ctx.moveTo(px, py); ctx.lineTo(px + ox, py + oy);
          ctx.lineTo(px + ox, py + ts + oy); ctx.lineTo(px, py + ts);
          ctx.closePath(); ctx.fill();
        }
        if (openE && ox < -0.5) {
          ctx.beginPath();
          ctx.moveTo(px + ts, py); ctx.lineTo(px + ts + ox, py + oy);
          ctx.lineTo(px + ts + ox, py + ts + oy); ctx.lineTo(px + ts, py + ts);
          ctx.closePath(); ctx.fill();
        }
        ctx.fillStyle = '#2f1d4d';
        if (openN && oy > 0.5) {
          ctx.beginPath();
          ctx.moveTo(px, py); ctx.lineTo(px + ts, py);
          ctx.lineTo(px + ts + ox, py + oy); ctx.lineTo(px + ox, py + oy);
          ctx.closePath(); ctx.fill();
        }
        if (openS && oy < -0.5) {
          ctx.beginPath();
          ctx.moveTo(px, py + ts); ctx.lineTo(px + ts, py + ts);
          ctx.lineTo(px + ts + ox, py + ts + oy); ctx.lineTo(px + ox, py + ts + oy);
          ctx.closePath(); ctx.fill();
        }

        // Raised wall rooftop cap
        const rx = px + ox;
        const ry = py + oy;
        ctx.fillStyle = '#140c24';
        ctx.fillRect(rx, ry, ts, ts);

        // Crisp Hotline Miami neon roofline rim along exposed edges
        ctx.strokeStyle = rimCol;
        ctx.globalAlpha = 0.62;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        if (openN) { ctx.moveTo(rx, ry + 0.5); ctx.lineTo(rx + ts, ry + 0.5); }
        if (openS) { ctx.moveTo(rx, ry + ts - 0.5); ctx.lineTo(rx + ts, ry + ts - 0.5); }
        if (openW) { ctx.moveTo(rx + 0.5, ry); ctx.lineTo(rx + 0.5, ry + ts); }
        if (openE) { ctx.moveTo(rx + ts - 0.5, ry); ctx.lineTo(rx + ts - 0.5, ry + ts); }
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
  }

  // Tactical dotted throw-arc preview with wall ricochet when holding a grenade (Key 4)!
  drawGrenadeTrajectory(ctx, state, viewLayer) {
    const ctrl = getControlledActor(state);
    if (!ctrl || !ctrl.alive || ctrl.activeSlot !== 'grenade' || (ctrl.layer || 0) !== viewLayer) return;
    const gType = ctrl.activeGrenadeType;
    const cfg = gType ? CS2_GRENADES[gType] : null;
    if (!cfg) return;

    const shortThrow = Boolean(state.input.walk || state.input.shiftLook);
    const dx = state.input.aimX - ctrl.x;
    const dy = state.input.aimY - ctrl.y;
    const ang = Math.atan2(dy, dx);
    const rawDist = Math.hypot(dx, dy);
    const maxDist = cfg.throwRange * (shortThrow ? 0.42 : 1.0);
    const desiredDist = Math.min(maxDist, Math.max(shortThrow ? 28 : 44, rawDist * (shortThrow ? 0.55 : 1.0)));

    const endX = ctrl.x + Math.cos(ang) * desiredDist;
    const endY = ctrl.y + Math.sin(ang) * desiredDist;
    const hit = raycastWalls(state.map, ctrl.x, ctrl.y, endX, endY, 4, viewLayer, state.dynWorld, { ignoreCrates: true });

    const color = shortThrow ? '#ffbe0b' : '#00f5d4';
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 5]);
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(ctrl.x, ctrl.y);

    let landX = endX;
    let landY = endY;
    if (hit.hit && hit.tileKind !== 4) {
      ctx.lineTo(hit.x, hit.y);
      const rem = Math.max(0, desiredDist - hit.dist) * 0.58;
      const ux = Math.cos(ang);
      const uy = Math.sin(ang);
      const dot = ux * hit.nx + uy * hit.ny;
      const rx = dot < 0 ? ux - 2 * dot * hit.nx : -ux;
      const ry = dot < 0 ? uy - 2 * dot * hit.ny : -uy;
      const bEndX = hit.x + rx * rem;
      const bEndY = hit.y + ry * rem;
      const hit2 = raycastWalls(state.map, hit.x, hit.y, bEndX, bEndY, 4, viewLayer, state.dynWorld, { ignoreCrates: true });
      landX = hit2.hit ? hit2.x : bEndX;
      landY = hit2.hit ? hit2.y : bEndY;
      ctx.lineTo(landX, landY);
      ctx.stroke();

      // Wall bounce marker
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(hit.x, hit.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ff2e97';
      ctx.fill();
    } else {
      ctx.lineTo(landX, landY);
      ctx.stroke();
    }

    // Landing blast/effect preview ring
    ctx.setLineDash([3, 3]);
    ctx.globalAlpha = 0.42;
    ctx.beginPath();
    ctx.arc(landX, landY, 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Soft, smooth, feathered 2D Raycast Fog of War (no harsh jagged black cutoff!)
  drawFogOfWar(ctx, state, viewActor, visionRange, viewLayer, dt = 0.016) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    if (!this.fogCanvas || this.fogCanvas.width !== w || this.fogCanvas.height !== h) {
      this.fogCanvas = document.createElement('canvas');
      this.fogCanvas.width = w;
      this.fogCanvas.height = h;
      this.fogCtx = this.fogCanvas.getContext('2d');
    }
    const fctx = this.fogCtx;
    const rawPoly = computeVisibilityPolygon(state.map, state.smokes, viewActor.x, viewActor.y, visionRange, viewLayer, state.dynWorld, 216);
    if (rawPoly.length < 3) return;

    // Smoothly interpolate ray endpoints across frames so Fog of War glides like silk!
    let poly = rawPoly;
    if (this.prevFogPoly && this.prevFogPoly.length === rawPoly.length && this.prevFogLayer === viewLayer) {
      const blend = 1 - Math.exp(-Math.max(0.001, dt) * 20);
      poly = rawPoly.map((pt, i) => {
        const prev = this.prevFogPoly[i];
        const jump = Math.hypot(pt.x - prev.x, pt.y - prev.y) > 220;
        return jump
          ? pt
          : { x: prev.x + (pt.x - prev.x) * blend, y: prev.y + (pt.y - prev.y) * blend };
      });
    }
    this.prevFogPoly = poly;
    this.prevFogLayer = viewLayer;

    const softness = Math.max(0, Math.min(1, state.settings.fogSoftness ?? 0.78));
    const blurPx = Math.round(softness * 16);
    const vx = viewActor.x - this.camera.x;
    const vy = viewActor.y - this.camera.y;

    fctx.save();
    fctx.clearRect(0, 0, w, h);
    // Gentler dark violet-navy shadow fog instead of harsh pitch black
    fctx.fillStyle = `rgba(8, 5, 19, ${(0.76 - softness * 0.16).toFixed(2)})`;
    fctx.fillRect(0, 0, w, h);

    fctx.globalCompositeOperation = 'destination-out';
    if (blurPx > 0) {
      fctx.filter = `blur(${blurPx}px)`;
    }
    // Soft radial falloff near max vision distance for smooth edge fade
    const radGrad = fctx.createRadialGradient(vx, vy, visionRange * 0.2, vx, vy, visionRange * 1.04);
    radGrad.addColorStop(0, 'rgba(0, 0, 0, 1)');
    radGrad.addColorStop(0.72, 'rgba(0, 0, 0, 0.96)');
    radGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    fctx.fillStyle = radGrad;

    fctx.beginPath();
    for (let i = 0; i < poly.length; i += 1) {
      const sx = poly[i].x - this.camera.x;
      const sy = poly[i].y - this.camera.y;
      if (i === 0) fctx.moveTo(sx, sy);
      else fctx.lineTo(sx, sy);
    }
    fctx.closePath();
    fctx.fill();
    fctx.filter = 'none';
    fctx.restore();

    ctx.save();
    ctx.drawImage(this.fogCanvas, this.camera.x, this.camera.y);
    ctx.restore();
  }

  drawAmbientAtmosphere(ctx, state, dt, isAcid) {
    if (state.phase === 'title') return;
    const mapId = state.mapId;
    const isIndustrial = mapId === 'de_nuke' || mapId === 'de_vertigo';
    const isDesert = mapId === 'de_mirage' || mapId === 'de_dust2' || mapId === 'de_anubis';
    const color = isAcid
      ? '#ff2e97'
      : isIndustrial
      ? '#38bdf8'
      : isDesert
      ? '#ffd89b'
      : '#cbd5e1';

    ctx.save();
    for (const m of this.ambientMotes) {
      m.x = (m.x + m.vx * dt) % this.canvas.width;
      m.y = (m.y + m.vy * dt + Math.sin(state.elapsedTime * 1.4 + m.phase) * 0.25 + this.canvas.height) % this.canvas.height;
      ctx.globalAlpha = isAcid ? 0.22 : 0.12;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawSoundRipples(ctx, state, viewLayer, fogActive) {
    if (!state.soundRipples || state.soundRipples.length === 0) return;
    ctx.save();
    for (const r of state.soundRipples) {
      if ((r.layer || 0) !== viewLayer) continue;
      // Show subtle sound ripples for enemy/unseen actions (especially impactful through Fog of War!)
      if (!fogActive && r.kind === 'step') continue;
      if (r.team && r.team === state.playerSide && r.kind === 'step') continue;
      const frac = Math.min(1, r.age / r.maxAge);
      const rad = 6 + frac * r.maxRadius * 0.55;
      ctx.globalAlpha = (1 - frac) * (r.kind === 'fire' ? 0.65 : 0.48);
      ctx.strokeStyle =
        r.kind === 'fire' || r.kind === 'nade'
          ? '#ff2e97'
          : r.kind === 'break' || r.kind === 'door'
          ? '#ffbe0b'
          : '#00f5d4';
      ctx.lineWidth = r.kind === 'fire' ? 2.0 : 1.4;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawScopeOverlay(ctx, state) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const sx = state.input.aimX - this.camera.x;
    const sy = state.input.aimY - this.camera.y;
    const r = Math.min(w, h) * 0.34;

    ctx.save();
    const grad = ctx.createRadialGradient(sx, sy, r * 0.78, sx, sy, r * 1.45);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(0.75, 'rgba(5, 3, 12, 0.52)');
    grad.addColorStop(1, 'rgba(4, 2, 10, 0.88)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(0, 245, 212, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(0, 245, 212, 0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sx - r, sy); ctx.lineTo(sx + r, sy);
    ctx.moveTo(sx, sy - r); ctx.lineTo(sx, sy + r);
    ctx.stroke();
    ctx.restore();
  }

  drawAcidAndVignette(ctx, state, isAcid, audioBass = 0) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const t = state.elapsedTime;

    if (isAcid) {
      const hue = (t * 85) % 360;
      const pulse = 0.24 + 0.08 * Math.sin(t * 4.5) + audioBass * 0.24;
      ctx.save();
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, h * 0.30, w * 0.5, h * 0.5, w * 0.62);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(0.68, `hsla(${hue}, 100%, 56%, ${pulse * 0.42})`);
      grad.addColorStop(1, `hsla(${(hue + 140) % 360}, 100%, 52%, ${pulse})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = `hsla(${(hue + 210) % 360}, 100%, 60%, ${0.035 + audioBass * 0.04})`;
      const offsetY = Math.floor(t * 90) % 6;
      for (let y = offsetY; y < h; y += 6) {
        ctx.fillRect(0, y, w, 1);
      }
      ctx.restore();
    }

    if (this.chromaticTimer > 0) {
      const k = Math.min(1, this.chromaticTimer / 0.24);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.strokeStyle = `rgba(255, 0, 128, ${0.42 * k})`;
      ctx.lineWidth = isAcid ? 10 : 6;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.strokeStyle = `rgba(0, 245, 212, ${0.38 * k})`;
      ctx.lineWidth = 4;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.restore();
    }
  }

  drawShiftLookBadge(ctx) {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 245, 212, 0.16)';
    ctx.strokeStyle = '#00f5d4';
    ctx.lineWidth = 1.5;
    const bw = 176;
    const x = Math.round(this.canvas.width * 0.5 - bw * 0.5);
    const y = 14;
    ctx.fillRect(x, y, bw, 22);
    ctx.strokeRect(x, y, bw, 22);
    ctx.font = 'bold 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#00f5d4';
    ctx.fillText('ДАЛЬНИЙ ОБЗОР [SHIFT]', x + bw * 0.5, y + 15);
    ctx.restore();
  }

  drawReplayBadge(ctx) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.save();
    // Retro Hotline Miami VHS scanlines & tracking bar during F9 MVP Replay!
    ctx.fillStyle = 'rgba(18, 6, 36, 0.14)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1);
    }
    const trackY = Math.floor((performance.now() * 0.18) % h);
    ctx.fillStyle = 'rgba(0, 245, 212, 0.10)';
    ctx.fillRect(0, trackY, w, 3);

    const bw = 236;
    const x = Math.round(w * 0.5 - bw * 0.5);
    const y = 52;
    ctx.fillStyle = 'rgba(255, 8, 56, 0.26)';
    ctx.strokeStyle = '#ff2e97';
    ctx.lineWidth = 1.6;
    ctx.fillRect(x, y, bw, 24);
    ctx.strokeRect(x, y, bw, 24);
    ctx.font = 'bold 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffbe0b';
    ctx.fillText('▶ VHS MVP ПОВТОР [ESC — СТОП]', x + bw * 0.5, y + 16);
    ctx.restore();
  }

  drawHostageMode(ctx, state, viewLayer) {
    if (viewLayer !== 0) return;
    const rescue = state.map.rescueZone;
    if (rescue) {
      const pulse = 0.55 + 0.45 * Math.sin(state.elapsedTime * 4);
      ctx.save();
      ctx.beginPath();
      ctx.arc(rescue.x, rescue.y, rescue.radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(0, 245, 212, ${0.09 * pulse})`;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 5]);
      ctx.strokeStyle = '#00f5d4';
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#00f5d4';
      ctx.fillText('ЗОНА ЭВАКУАЦИИ', rescue.x, rescue.y - rescue.radius - 7);
      ctx.restore();
    }

    for (const h of state.hostages) {
      if (h.rescued) continue;
      ctx.save();
      const carried = Boolean(h.carrierId);
      const hy = carried ? h.y - 16 : h.y;
      ctx.beginPath();
      ctx.arc(h.x, hy, 10, 0, Math.PI * 2);
      ctx.fillStyle = carried ? '#00f5d4' : '#ffbe0b';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#090512';
      ctx.stroke();
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(carried ? 'ЭВАК.' : 'ЗАЛ. [E]', h.x, hy - 14);

      if (h.pickupActorId && h.pickupProgress > 0) {
        const frac = Math.min(1, h.pickupProgress / 2.0);
        ctx.beginPath();
        ctx.arc(h.x, h.y, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#00f5d4';
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawTeamPingAndLock(ctx, state, viewLayer) {
    if (state.teamPing && state.teamPing.ttl > 0) {
      const ping = state.teamPing;
      const frac = ping.ttl / ping.maxTtl;
      const pulse = (state.elapsedTime * 3) % 1;
      ctx.save();
      ctx.globalAlpha = Math.min(1, frac * 1.4);
      ctx.beginPath();
      ctx.arc(ping.x, ping.y, 10 + pulse * 18, 0, Math.PI * 2);
      ctx.strokeStyle = '#00f5d4';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ping.x, ping.y - 18);
      ctx.lineTo(ping.x - 6, ping.y - 26);
      ctx.lineTo(ping.x + 6, ping.y - 26);
      ctx.closePath();
      ctx.fillStyle = '#00f5d4';
      ctx.fill();
      ctx.font = 'bold 10px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#00f5d4';
      ctx.fillText(`PING: ${ping.callout.toUpperCase()}`, ping.x, ping.y - 31);
      ctx.restore();
    }

    const ctrl = getControlledActor(state);
    if (state.lockTargetId && ctrl && ctrl.alive) {
      const target = state.actors.find((a) => a.id === state.lockTargetId && a.alive && (a.layer || 0) === viewLayer);
      if (target) {
        const rot = state.elapsedTime * 3.5;
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 46, 151, 0.28)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(ctrl.x, ctrl.y);
        ctx.lineTo(target.x, target.y);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.translate(target.x, target.y);
        ctx.rotate(rot);
        ctx.strokeStyle = '#ff2e97';
        ctx.lineWidth = 2;
        const r = 18 + Math.sin(state.elapsedTime * 8) * 2;
        for (let k = 0; k < 4; k += 1) {
          const a = (k * Math.PI) / 2;
          ctx.beginPath();
          ctx.arc(0, 0, r, a - 0.35, a + 0.35);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  drawCasingsAndMags(ctx, viewLayer) {
    for (const c of this.casings) {
      if ((c.layer || 0) !== viewLayer) continue;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.color;
      ctx.fillRect(-2, -1, 4, 2);
      ctx.restore();
    }
    for (const m of this.mags) {
      if ((m.layer || 0) !== viewLayer) continue;
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.rot);
      ctx.fillStyle = '#1f2530';
      ctx.fillRect(-3.5, -1.5, 7, 3);
      ctx.restore();
    }
  }

  drawSplintersAndPapers(ctx, viewLayer) {
    for (const sp of this.splinters) {
      if ((sp.layer || 0) !== viewLayer) continue;
      const alpha = Math.max(0, 1 - sp.age / sp.maxAge);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(sp.x, sp.y);
      ctx.rotate(sp.rot);
      ctx.fillStyle = sp.color;
      ctx.fillRect(-sp.len * 0.5, -sp.thick * 0.5, sp.len, sp.thick);
      ctx.restore();
    }
    for (const pp of this.papers) {
      if ((pp.layer || 0) !== viewLayer) continue;
      const alpha = Math.max(0, 1 - pp.age / pp.maxAge);
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.translate(pp.x, pp.y);
      ctx.rotate(pp.rot);
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(-3, -2, 6, 4);
      ctx.restore();
    }
  }

  drawBarrelSmoke(ctx, viewLayer) {
    for (const sm of this.barrelSmoke) {
      if ((sm.layer || 0) !== viewLayer) continue;
      const alpha = Math.max(0, 1 - sm.age / sm.maxAge) * 0.28;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(sm.x, sm.y, sm.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawDroppedItems(ctx, state, viewLayer, fogActive, viewActor, visionRange) {
    if (!state.droppedItems || state.droppedItems.length === 0) return;
    const ctrl = getControlledActor(state);
    const nearest = ctrl && ctrl.alive ? findNearestPickupItem(state, ctrl, 48) : null;

    for (const item of state.droppedItems) {
      if ((item.layer || 0) !== viewLayer) continue;
      if (fogActive && Math.hypot(item.x - viewActor.x, item.y - viewActor.y) > visionRange) continue;
      const isNear = nearest && nearest.id === item.id;
      ctx.save();
      ctx.translate(item.x, item.y);

      if (item.kind === 'c4') {
        const pulse = 0.5 + 0.5 * Math.sin(state.elapsedTime * 9);
        ctx.beginPath();
        ctx.arc(0, 0, 12 + pulse * 3, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255, 8, 56, 0.72)';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        ctx.fillStyle = '#27303b';
        ctx.strokeStyle = '#090b10';
        ctx.lineWidth = 1.2;
        ctx.fillRect(-7, -5, 14, 10);
        ctx.strokeRect(-7, -5, 14, 10);
        ctx.fillStyle = pulse > 0.5 ? '#ff0838' : '#7a1222';
        ctx.fillRect(-2, -2, 4, 4);

        ctx.font = 'bold 9px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ff3b5c';
        ctx.fillText('C4', 0, -13);
      } else {
        const wCfg = CS2_WEAPONS[item.weaponId];
        ctx.beginPath();
        ctx.ellipse(0, 1, 14, 7, 0, 0, Math.PI * 2);
        ctx.fillStyle = isNear ? 'rgba(0, 245, 212, 0.22)' : 'rgba(0, 0, 0, 0.34)';
        ctx.fill();
        if (isNear) {
          ctx.strokeStyle = '#00f5d4';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
        if (wCfg) {
          ctx.save();
          ctx.rotate(-0.28);
          ctx.translate(-14, 0);
          drawWeaponInHand(ctx, wCfg, 0);
          ctx.restore();
        }
      }
      ctx.restore();
    }
  }

  drawPopups(ctx, viewLayer) {
    ctx.save();
    ctx.font = '900 13px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.5;
    for (const p of this.popups) {
      if ((p.layer || 0) !== viewLayer) continue;
      const alpha = Math.max(0, 1 - Math.pow(p.age / p.maxAge, 1.4));
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#090512';
      ctx.strokeText(p.text, p.x, p.y);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.restore();
  }

  drawSitesAndC4(ctx, state, viewLayer) {
    const c4 = state.c4;
    for (const site of state.map.sites) {
      if ((site.layer || 0) !== viewLayer) continue;
      if (state.activeWingmanSiteId && site.id !== state.activeWingmanSiteId) continue;
      const plantedHere = c4.planted && c4.siteId === site.id;
      const color = plantedHere ? '#ff0838' : (site.id === 'A' ? '#ffbe0b' : '#38bdf8');

      ctx.save();
      ctx.beginPath();
      ctx.arc(site.x, site.y, site.radius, 0, Math.PI * 2);
      ctx.fillStyle = plantedHere ? 'rgba(255, 8, 56, 0.16)' : 'rgba(255, 255, 255, 0.04)';
      ctx.fill();
      ctx.lineWidth = plantedHere ? 2.5 : 1.5;
      ctx.setLineDash(plantedHere ? [] : [7, 5]);
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = color;
      ctx.fillText(`BOMBSITE ${site.id}`, site.x, site.y - site.radius - 6);
      ctx.restore();
    }

    if (c4.plantingActorId && c4.plantProgress > 0) {
      const planter = state.actors.find((a) => a.id === c4.plantingActorId && (a.layer || 0) === viewLayer);
      if (planter) {
        const frac = Math.min(1, c4.plantProgress / TIMERS_CONFIG.plantDuration);
        ctx.save();
        ctx.beginPath();
        ctx.arc(planter.x, planter.y, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#ffbe0b';
        ctx.stroke();
        ctx.restore();
      }
    }

    if (c4.planted && (c4.layer || 0) === viewLayer) {
      const pulse = 0.5 + 0.5 * Math.sin(state.elapsedTime * (c4.timer <= 10 ? 18 : 8));
      ctx.save();
      ctx.fillStyle = '#28303b';
      ctx.fillRect(Math.round(c4.x - 8), Math.round(c4.y - 6), 16, 12);
      ctx.fillStyle = pulse > 0.5 ? '#ff0838' : '#7a1222';
      ctx.fillRect(Math.round(c4.x - 2), Math.round(c4.y - 2), 4, 4);

      ctx.beginPath();
      ctx.arc(c4.x, c4.y, 16 + pulse * 6, 0, Math.PI * 2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255, 8, 56, 0.78)';
      ctx.stroke();

      if (c4.defusingActorId && c4.defuseProgress > 0) {
        const defuser = state.actors.find((a) => a.id === c4.defusingActorId);
        const need = defuser && defuser.defuseKit ? TIMERS_CONFIG.defuseKitDuration : TIMERS_CONFIG.defuseDuration;
        const frac = Math.min(1, c4.defuseProgress / need);
        ctx.beginPath();
        ctx.arc(c4.x, c4.y, 28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#38bdf8';
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawFires(ctx, state, viewLayer) {
    for (const f of state.fires) {
      if ((f.layer || 0) !== viewLayer) continue;
      const pulse = 0.75 + 0.25 * Math.sin(state.elapsedTime * 15 + f.id);
      ctx.save();
      const grad = ctx.createRadialGradient(f.x, f.y, 8, f.x, f.y, f.radius);
      grad.addColorStop(0, `rgba(255, 220, 90, ${0.78 * pulse})`);
      grad.addColorStop(0.55, `rgba(255, 95, 24, ${0.68 * pulse})`);
      grad.addColorStop(1, 'rgba(180, 20, 10, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawReverseSignals(ctx, state) {
    const signals = [
      { data: state.reverseSignal.lastDetection, label: 'ОБНАРУЖЕН', color: '#ffae42' },
      { data: state.reverseSignal.trainingEcho, label: 'ОБРАТНЫЙ СИГНАЛ', color: '#38f2dc' },
    ];
    for (const s of signals) {
      if (!s.data) continue;
      const alpha = Math.max(0, 1 - s.data.age / s.data.maxAge);
      if (alpha <= 0.02) continue;
      ctx.save();
      ctx.globalAlpha = alpha * 0.88;
      ctx.beginPath();
      ctx.arc(s.data.x, s.data.y, 14, 0, Math.PI * 2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = s.color;
      ctx.stroke();
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = s.color;
      ctx.fillText(s.label, s.data.x, s.data.y - 18);
      ctx.restore();
    }
  }

  drawSniperLasers(ctx, state, viewLayer, fogActive, viewActor) {
    for (const actor of state.actors) {
      if (!actor.alive || (actor.layer || 0) !== viewLayer) continue;
      if (fogActive && actor.team !== state.playerSide && !hasLineOfSight(state.map, state.smokes, viewActor.x, viewActor.y, actor.x, actor.y, viewLayer, state.dynWorld)) continue;
      const wInst = getActorWeaponInstance(actor);
      const wCfg = CS2_WEAPONS[wInst.id];
      if (!wCfg || (!wCfg.laser && !actor.scoped)) continue;
      if (!actor.isHumanControlled && actor.aiState !== 'engage') continue;

      const endX = actor.x + Math.cos(actor.angle) * wCfg.range;
      const endY = actor.y + Math.sin(actor.angle) * wCfg.range;
      const hit = raycastWalls(state.map, actor.x, actor.y, endX, endY, 4, viewLayer, state.dynWorld, { opaqueOnly: true });

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(actor.x, actor.y);
      ctx.lineTo(hit.x, hit.y);
      ctx.strokeStyle = actor.scoped
        ? 'rgba(0, 245, 212, 0.52)'
        : (actor.team === 'T' ? 'rgba(245, 169, 76, 0.42)' : 'rgba(56, 189, 248, 0.42)');
      ctx.lineWidth = actor.scoped ? 1.8 : 1.4;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawActor(ctx, state, actor, weaponSkins = {}) {
    const isLocalCtrl = actor.id === state.controlledActorId;
    const isSpec = !isLocalCtrl && actor.id === state.spectateActorId && !getControlledActor(state).alive;
    const inst = getActorWeaponInstance(actor);
    const wCfg = inst ? CS2_WEAPONS[inst.id] : null;
    const hasC4 = state.map.modeType !== 'hostage' && !state.c4.planted && state.c4.carrierId === actor.id;
    const skinId = isLocalCtrl && wCfg ? (weaponSkins[wCfg.id] || weaponSkins._global || 'default') : 'default';

    ctx.save();
    if (actor.alive) {
      ctx.beginPath();
      ctx.arc(actor.x, actor.y, actor.radius + 4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fill();
      ctx.lineWidth = isLocalCtrl ? 2.2 : isSpec ? 2.0 : 1.5;
      ctx.strokeStyle = isLocalCtrl
        ? '#00f5d4'
        : isSpec
        ? '#ff2e97'
        : (actor.team === 'T' ? '#ffbe0b' : '#38bdf8');
      ctx.stroke();
    } else {
      ctx.globalAlpha = 0.78;
    }

    ctx.save();
    ctx.translate(actor.x, actor.y);
    ctx.rotate(actor.angle);
    drawCS2Character(ctx, {
      team: actor.team,
      variant: actor.variant,
      alive: actor.alive,
      animState: actor.animState,
      animTime: actor.animTime,
      gaitPhase: actor.gaitPhase,
      gaitSpeed: actor.gaitSpeed,
      strideAngle: (actor.moveHeading ?? actor.angle) - actor.angle,
      weaponCfg: wCfg,
      weaponSkin: skinId,
      maskId: actor.maskId || null,
      recoilKick: actor.recoilKick,
      hasC4,
      hasDefuseKit: Boolean(actor.defuseKit),
      hasHelmet: Boolean(actor.helmet),
      isC4Active: actor.activeSlot === 'c4',
      activeGrenadeType: actor.activeSlot === 'grenade' ? (actor.activeGrenadeType || 'he') : null,
    });
    ctx.restore();

    if (actor.hitFlashTimer > 0 && actor.alive) {
      ctx.beginPath();
      ctx.arc(actor.x, actor.y, actor.radius + 3, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.fill();
    }

    if (!isLocalCtrl && actor.alive) {
      if (actor.downedTimer > 0 && actor.team !== state.playerSide) {
        ctx.font = 'bold 10px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ff2e97';
        ctx.fillText('[E] ДОБИТЬ!', actor.x, actor.y - 22);
      } else if (actor.stunTimer > 0) {
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffbe0b';
        ctx.fillText('ОГЛУШЁН', actor.x, actor.y - 21);
      } else if (actor.aiState === 'blinded') {
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#eef8ff';
        ctx.fillText('ОСЛЕПЛЁН', actor.x, actor.y - 21);
      } else if (actor.team !== state.playerSide && actor.aiState === 'alert') {
        const frac = Math.min(1, actor.alertTimer / COMBAT_CONFIG.botAlertDelay);
        ctx.font = 'bold 13px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ff2e97';
        ctx.fillText('!', actor.x, actor.y - 22);
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(actor.x - 10, actor.y - 18, 20, 3);
        ctx.fillStyle = '#ff2e97';
        ctx.fillRect(actor.x - 10, actor.y - 18, 20 * frac, 3);
      } else if (actor.team === state.playerSide) {
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = isSpec ? '#ff2e97' : '#b4e7ff';
        ctx.fillText(actor.name, actor.x, actor.y - 20);
      }
    }

    ctx.restore();
  }

  drawThrownGrenades(ctx, state, viewLayer) {
    for (const g of state.thrownGrenades) {
      if ((g.layer || 0) !== viewLayer) continue;
      const elev = Math.max(0, g.z || 0);
      ctx.save();
      // Ground shadow showing height over crates!
      ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      ctx.beginPath();
      ctx.ellipse(g.x, g.y + 3, 4.2, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();

      const scale = 1 + Math.min(0.45, elev * 0.014);
      ctx.beginPath();
      ctx.arc(g.x, g.y - elev * 0.35, 4.3 * scale, 0, Math.PI * 2);
      ctx.fillStyle = g.type === 'flashbang' ? '#eef8ff' : g.type === 'smoke' ? '#9db4c0' : g.type === 'he' ? '#8ab863' : '#ff7828';
      ctx.fill();
      ctx.strokeStyle = '#11161e';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
  }

  drawBullets(ctx, state, isAcid, viewLayer, fogActive, canSeePoint) {
    ctx.save();
    for (const b of state.bullets) {
      if ((b.layer || 0) !== viewLayer) continue;
      if (fogActive && b.ownerTeam !== state.playerSide && !canSeePoint(b.x, b.y)) continue;
      const ang = Math.atan2(b.vy, b.vx);
      const tailLen = isAcid ? 20 : 14;
      const tailX = b.x - Math.cos(ang) * tailLen;
      const tailY = b.y - Math.sin(ang) * tailLen;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(b.x, b.y);
      ctx.lineWidth = isAcid ? 2.6 : 2.0;
      const col = b.ownerTeam === 'T' ? '#ffbe0b' : '#38bdf8';
      ctx.strokeStyle = col;
      if (isAcid) {
        ctx.shadowColor = col;
        ctx.shadowBlur = 8;
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  drawZeusBolts(ctx, viewLayer) {
    for (const z of this.zeusBolts) {
      if ((z.layer || 0) !== viewLayer) continue;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(z.x1, z.y1);
      ctx.lineTo((z.x1 + z.x2) * 0.5 + (Math.random() - 0.5) * 14, (z.y1 + z.y2) * 0.5 + (Math.random() - 0.5) * 14);
      ctx.lineTo(z.x2, z.y2);
      ctx.strokeStyle = '#00f5d4';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  drawVfx(ctx, viewLayer) {
    const { atlas, itemsFxImg } = this.assets;
    for (const fx of this.vfx) {
      if ((fx.layer || 0) !== viewLayer) continue;
      const def = atlas.effects[fx.kind];
      if (!def || !itemsFxImg) continue;
      const idx = Math.min(def.frames.length - 1, Math.floor((fx.age / fx.maxAge) * def.frames.length));
      const entry = atlas.items.entries[def.frames[idx]];
      if (!entry) continue;
      const [sx, sy, sw, sh] = entry.rect;
      const sz = Math.round(32 * (fx.scale || 1));
      ctx.save();
      ctx.translate(Math.round(fx.x), Math.round(fx.y));
      if (fx.angle) ctx.rotate(fx.angle);
      ctx.drawImage(itemsFxImg, sx, sy, sw, sh, -sz / 2, -sz / 2, sz, sz);
      ctx.restore();
    }
  }

  drawSmokes(ctx, state, viewLayer) {
    const { atlas, itemsFxImg } = this.assets;
    const smokeFrames = atlas.effects.smoke.frames;
    for (const s of state.smokes) {
      if ((s.layer || 0) !== viewLayer) continue;
      const fade = Math.min(1, s.ttl / 1.4);
      const isCleared = (s.clearTimer || 0) > 0;
      ctx.save();
      ctx.globalAlpha = (isCleared ? 0.20 : 0.88) * fade;

      const grad = ctx.createRadialGradient(s.x, s.y, isCleared ? s.radius * 0.55 : 12, s.x, s.y, s.radius);
      grad.addColorStop(0, isCleared ? 'rgba(195, 215, 225, 0.12)' : 'rgba(195, 215, 225, 0.94)');
      grad.addColorStop(0.72, 'rgba(130, 152, 166, 0.82)');
      grad.addColorStop(1, 'rgba(72, 96, 110, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();

      if (!isCleared && itemsFxImg) {
        const frameName = smokeFrames[Math.floor(state.elapsedTime * 6) % smokeFrames.length];
        const entry = atlas.items.entries[frameName];
        if (entry) {
          const [sx, sy, sw, sh] = entry.rect;
          for (const [ox, oy] of [[0, 0], [-30, -20], [28, -16], [-20, 28], [26, 24]]) {
            ctx.drawImage(itemsFxImg, sx, sy, sw, sh, Math.round(s.x + ox - 24), Math.round(s.y + oy - 24), 48, 48);
          }
        }
      }

      // Draw brief CS2 rifle bullet peepholes inside intact smoke!
      if (!isCleared && s.bulletHoles && s.bulletHoles.length > 0) {
        for (const h of s.bulletHoles) {
          ctx.beginPath();
          ctx.arc(h.x, h.y, h.r * 0.72, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(18, 24, 34, 0.55)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(220, 238, 250, 0.45)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  drawRadar(ctx, state, viewLayer = 0) {
    const map = state.map;
    const rw = 204;
    const rh = 204;
    const rx = 10;
    const ry = 10;
    const sx = rw / map.width;
    const sy = rh / map.height;

    ctx.save();
    ctx.fillStyle = 'rgba(10, 6, 18, 0.88)';
    ctx.fillRect(rx, ry, rw, rh + 18);

    const tex = this.assets.getMapTextures ? this.assets.getMapTextures(map) : null;
    const radarImg = (viewLayer === 1 ? tex?.lowerRadarImg : tex?.radarImg) || this.assets.getRadarCanvas(map, viewLayer);
    if (radarImg) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(radarImg, rx, ry, rw, rh);
      ctx.imageSmoothingEnabled = false;
    }

    ctx.strokeStyle = viewLayer === 1 ? '#00f5d4' : (map.wallRimColor || '#ff2e97');
    ctx.lineWidth = 1.5;
    ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh + 17);

    if (map.modeType === 'hostage') {
      if (map.rescueZone) {
        ctx.strokeStyle = '#00f5d4';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(rx + map.rescueZone.x * sx, ry + map.rescueZone.y * sy, 7, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (const h of state.hostages) {
        if (h.rescued) continue;
        ctx.fillStyle = '#ffbe0b';
        ctx.fillRect(rx + h.x * sx - 3, ry + h.y * sy - 3, 6, 6);
      }
    } else {
      for (const site of map.sites) {
        if (state.activeWingmanSiteId && site.id !== state.activeWingmanSiteId) continue;
        ctx.fillStyle = state.c4.planted && state.c4.siteId === site.id ? '#ff0838' : '#ffbe0b';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.globalAlpha = (site.layer || 0) === viewLayer ? 1 : 0.45;
        ctx.fillText(site.id, rx + site.x * sx, ry + site.y * sy + 4);
      }
      ctx.globalAlpha = 1;
    }

    ctx.fillStyle = 'rgba(200, 220, 232, 0.55)';
    for (const sm of state.smokes) {
      if ((sm.layer || 0) !== viewLayer) continue;
      ctx.beginPath();
      ctx.arc(rx + sm.x * sx, ry + sm.y * sy, sm.radius * sx, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255, 115, 30, 0.65)';
    for (const f of state.fires) {
      if ((f.layer || 0) !== viewLayer) continue;
      ctx.beginPath();
      ctx.arc(rx + f.x * sx, ry + f.y * sy, f.radius * sx, 0, Math.PI * 2);
      ctx.fill();
    }

    if (state.teamPing) {
      ctx.strokeStyle = '#00f5d4';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(rx + state.teamPing.x * sx, ry + state.teamPing.y * sy, 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    const viewActor = getSpectateTarget(state);
    if (viewActor && viewActor.alive) {
      const px = rx + viewActor.x * sx;
      const py = ry + viewActor.y * sy;
      ctx.fillStyle = 'rgba(0, 245, 212, 0.16)';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.arc(px, py, 24, viewActor.angle - 0.55, viewActor.angle + 0.55);
      ctx.closePath();
      ctx.fill();
    }

    for (const actor of state.actors) {
      if (!actor.alive) continue;
      if (actor.team !== state.playerSide && actor.radarRevealTimer <= 0) continue;
      const ax = rx + actor.x * sx;
      const ay = ry + actor.y * sy;
      const isCtrl = actor.id === state.controlledActorId;
      ctx.globalAlpha = (actor.layer || 0) === viewLayer ? 1 : 0.48;
      ctx.beginPath();
      ctx.arc(ax, ay, isCtrl ? 3.5 : 3.0, 0, Math.PI * 2);
      ctx.fillStyle = isCtrl
        ? '#00f5d4'
        : actor.team === state.playerSide
        ? (actor.team === 'T' ? '#ffbe0b' : '#38bdf8')
        : '#ff0838';
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (!state.c4.planted && !state.c4.carrierId && state.droppedItems) {
      const dropC4 = state.droppedItems.find((it) => it.kind === 'c4');
      if (dropC4) {
        ctx.fillStyle = '#ffbe0b';
        ctx.fillRect(rx + dropC4.x * sx - 3, ry + dropC4.y * sy - 3, 6, 6);
        ctx.strokeStyle = '#ff0838';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(rx + dropC4.x * sx - 3, ry + dropC4.y * sy - 3, 6, 6);
      }
    }

    if (state.c4.planted) {
      ctx.fillStyle = '#ff0838';
      ctx.fillRect(rx + state.c4.x * sx - 3, ry + state.c4.y * sy - 3, 6, 6);
    }

    const callout = getCalloutAt(map, viewActor.x, viewActor.y, viewLayer);
    ctx.fillStyle = '#0d0618';
    ctx.fillRect(rx + 1, ry + rh, rw - 2, 17);
    ctx.font = 'bold 11px Segoe UI, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f3effa';
    ctx.fillText(callout, rx + 7, ry + rh + 12);

    if (map.hasLowerLayer) {
      ctx.textAlign = 'right';
      ctx.fillStyle = viewLayer === 1 ? '#00f5d4' : '#ffbe0b';
      ctx.fillText(viewLayer === 1 && (map.id === 'de_inferno' || (map.id === 'de_mirage' && viewActor.x >= 78 * map.tileSize)) ? 'ВЕРХ' : viewLayer === 1 ? 'НИЗ' : 'ОСН.', rx + rw - 6, ry + rh + 12);
    }
    ctx.restore();
  }

  drawKillFeed(ctx, state) {
    if (!state.killFeed || state.killFeed.length === 0) return;
    ctx.save();
    ctx.font = '700 12px Segoe UI, sans-serif';
    const rightX = this.canvas.width - 14;
    let y = 14;

    const teamColor = (team) => (team === 'T' ? '#f5b841' : '#5ec8ff');

    for (const k of state.killFeed) {
      const wCfg = CS2_WEAPONS[k.weaponId] || { id: k.weaponId, shortName: String(k.weaponId || '').toUpperCase() };
      const iconCanvas = getKillFeedIconCanvas(wCfg);
      const killerW = ctx.measureText(k.killer).width;
      const victimW = ctx.measureText(k.victim).width;
      const iconW = iconCanvas ? 42 : Math.max(24, ctx.measureText(wCfg.shortName || '').width);
      const smkW = k.throughSmoke ? 16 : 0;
      const bldW = k.attackerBlind ? 15 : 0;
      const nscW = k.noscope ? 16 : 0;
      const wbW = k.wallbang ? 18 : 0;
      const hsW = k.headshot ? 18 : 0;
      const padX = 10;
      const gap = 8;
      const badgeTotal =
        (smkW ? smkW + 3 : 0) +
        (bldW ? bldW + 3 : 0) +
        (nscW ? nscW + 3 : 0) +
        (wbW ? wbW + 3 : 0) +
        (hsW ? hsW + 4 : 0);
      const rowW = Math.ceil(padX * 2 + killerW + gap + iconW + badgeTotal + gap + victimW);
      const rowH = 24;
      const rx = rightX - rowW;

      const involvesPlayer = Boolean(k.killerIsPlayer || k.victimIsPlayer);
      ctx.fillStyle = involvesPlayer ? 'rgba(24, 10, 34, 0.90)' : 'rgba(9, 6, 18, 0.78)';
      ctx.fillRect(rx, y, rowW, rowH);

      ctx.fillStyle = teamColor(k.killerTeam);
      ctx.fillRect(rx, y, 2.5, rowH);
      ctx.strokeStyle = k.killerIsPlayer
        ? '#ff2e97'
        : k.victimIsPlayer
        ? '#ff0838'
        : 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = involvesPlayer ? 1.5 : 1;
      ctx.strokeRect(rx + 0.5, y + 0.5, rowW - 1, rowH - 1);

      let cursorX = rx + padX;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const midY = y + rowH * 0.5 + 0.5;

      ctx.fillStyle = teamColor(k.killerTeam);
      ctx.fillText(k.killer, cursorX, midY);
      cursorX += killerW + gap;

      if (iconCanvas) {
        ctx.drawImage(iconCanvas, Math.round(cursorX), Math.round(y + 4), 40, 15);
      } else {
        ctx.fillStyle = '#e2eef8';
        ctx.fillText(wCfg.shortName || '', cursorX, midY);
      }
      cursorX += iconW;

      if (k.throughSmoke) {
        cursorX += 3;
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath();
        ctx.arc(cursorX + 5, midY + 1, 3.5, 0, Math.PI * 2);
        ctx.arc(cursorX + 9, midY - 1, 4, 0, Math.PI * 2);
        ctx.arc(cursorX + 12, midY + 1, 3, 0, Math.PI * 2);
        ctx.fill();
        cursorX += smkW;
      }

      if (k.attackerBlind) {
        cursorX += 3;
        ctx.fillStyle = '#fef08a';
        ctx.font = 'bold 12px monospace';
        ctx.fillText('☀', cursorX, midY);
        ctx.font = '700 12px Segoe UI, sans-serif';
        cursorX += bldW;
      }

      if (k.noscope) {
        cursorX += 3;
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(cursorX + 7, midY, 4.5, 0, Math.PI * 2);
        ctx.moveTo(cursorX + 2, midY + 5); ctx.lineTo(cursorX + 12, midY - 5);
        ctx.stroke();
        cursorX += nscW;
      }

      if (k.wallbang) {
        cursorX += 3;
        ctx.strokeStyle = '#ffbe0b';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(Math.round(cursorX + 2), Math.round(midY - 5), 11, 10);
        ctx.beginPath();
        ctx.moveTo(cursorX, midY);
        ctx.lineTo(cursorX + 15, midY);
        ctx.stroke();
        cursorX += wbW;
      }

      if (k.headshot) {
        cursorX += 4;
        const hx = Math.round(cursorX + 7);
        const hy = Math.round(midY);
        ctx.strokeStyle = '#ff0838';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(hx, hy, 5, 0, Math.PI * 2);
        ctx.moveTo(hx - 7, hy); ctx.lineTo(hx - 3, hy);
        ctx.moveTo(hx + 3, hy); ctx.lineTo(hx + 7, hy);
        ctx.moveTo(hx, hy - 7); ctx.lineTo(hx, hy - 3);
        ctx.moveTo(hx, hy + 3); ctx.lineTo(hx, hy + 7);
        ctx.stroke();
        cursorX += hsW;
      }

      cursorX += gap;
      ctx.fillStyle = teamColor(k.victimTeam);
      ctx.fillText(k.victim, cursorX, midY);

      y += rowH + 5;
    }
    ctx.restore();
  }

  drawCrosshair(ctx, state, cfg = DEFAULT_CROSSHAIR) {
    const p = getControlledActor(state);
    const cx = Math.round(state.input.aimX);
    const cy = Math.round(state.input.aimY);
    const dyn = cfg.dynamic !== false;
    const speedFactor = dyn ? Math.hypot(p.vx || 0, p.vy || 0) * 0.02 : 0;
    const sprayFactor = dyn ? (p.sprayShots || 0) * 0.75 : 0;
    const bloomFactor = dyn ? (p.spreadBloom || 0) * 0.65 : 0;
    const gap = Math.round((cfg.gap ?? 3) + bloomFactor + speedFactor + sprayFactor);
    const len = Math.max(3, Math.min(16, cfg.size ?? 7));
    const hasLock = Boolean(state.lockTargetId);

    ctx.save();
    ctx.strokeStyle = hasLock ? '#ff2e97' : (cfg.color || '#00f5d4');
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx - gap - len, cy);
    ctx.lineTo(cx - gap, cy);
    ctx.moveTo(cx + gap, cy);
    ctx.lineTo(cx + gap + len, cy);
    ctx.moveTo(cx, cy - gap - len);
    ctx.lineTo(cx, cy - gap);
    ctx.moveTo(cx, cy + gap);
    ctx.lineTo(cx, cy + gap + len);
    ctx.stroke();

    if (cfg.dot !== false) {
      ctx.fillStyle = hasLock ? '#ffbe0b' : (cfg.color || '#ff2e97');
      ctx.fillRect(cx - 1, cy - 1, 2, 2);
    }

    if (this.hitmarkerTimer > 0) {
      ctx.strokeStyle = this.hitmarkerKill ? '#ff0838' : '#ff2e97';
      ctx.lineWidth = this.hitmarkerKill ? 2.4 : 1.8;
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy - 10); ctx.lineTo(cx - 4, cy - 4);
      ctx.moveTo(cx + 4, cy + 4); ctx.lineTo(cx + 10, cy + 10);
      ctx.moveTo(cx + 10, cy - 10); ctx.lineTo(cx + 4, cy - 4);
      ctx.moveTo(cx - 4, cy + 4); ctx.lineTo(cx - 10, cy + 10);
      ctx.stroke();
    }
    ctx.restore();
  }
}
