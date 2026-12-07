import {
  applyCustomMapOverride,
  encodeGridRows,
  getMapById,
  resetCustomMapOverride,
  serializeMapOverride,
} from './data/maps.js';

export const EDITOR_TOOLS = [
  { id: 'wall', tile: 1, label: 'Стена', color: '#8b5cf6' },
  { id: 'crate', tile: 2, label: 'Ящик', color: '#b45309' },
  { id: 'lowcover', tile: 7, label: 'Укрытие', color: '#f59e0b' },
  { id: 'door', tile: 3, label: 'Дверь', color: '#d97706' },
  { id: 'glass', tile: 4, label: 'Стекло', color: '#38bdf8' },
  { id: 'vent', tile: 5, label: 'Вент.', color: '#64748b' },
  { id: 'stairs', tile: 6, label: 'Подъём', color: '#e2e8f0' },
  { id: 'floor', tile: 0, label: 'Пол', color: '#22c55e' },
  { id: 'spawn_t', tile: -1, label: 'Спавн T', color: '#ffbe0b' },
  { id: 'spawn_ct', tile: -1, label: 'Спавн CT', color: '#5ec8ff' },
  { id: 'site_a', tile: -1, label: 'Плент A', color: '#ff2e97' },
  { id: 'site_b', tile: -1, label: 'Плент B', color: '#00f5d4' },
];

const TILE_COLORS = {
  0: 'rgba(0, 0, 0, 0)',
  1: 'rgba(139, 92, 246, 0.52)',
  2: 'rgba(180, 83, 9, 0.72)',
  3: 'rgba(217, 119, 6, 0.85)',
  4: 'rgba(56, 189, 248, 0.62)',
  5: 'rgba(100, 116, 139, 0.85)',
  6: 'rgba(226, 232, 240, 0.36)',
  7: 'rgba(245, 158, 11, 0.66)',
};

export class MapEditorController {
  constructor({ canvas, assets, onStatus, onMapSaved }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.assets = assets;
    this.onStatus = onStatus;
    this.onMapSaved = onMapSaved;

    this.mapId = 'de_mirage';
    this.layer = 0;
    this.toolId = 'wall';
    this.brushSize = 1;
    this.showRadarBg = true;
    this.showGrid = true;

    this.tiles = null;
    this.lowerTiles = null;
    this.tSpawns = [];
    this.ctSpawns = [];
    this.sites = [];
    this.undoStack = [];

    this.zoom = 1.0;
    this.panX = 0;
    this.panY = 0;
    this.painting = false;
    this.erasing = false;
    this.panning = false;
    this.lastPanX = 0;
    this.lastPanY = 0;
    this.hoverTile = null;
    this.dirty = false;

    this.bindEvents();
    this.loadMap('de_mirage');
  }

  loadMap(mapId) {
    const m = getMapById(mapId);
    this.mapId = m.id;
    this.layer = 0;
    this.tiles = m.tiles.map((row) => row.slice());
    this.lowerTiles = m.lowerTiles ? m.lowerTiles.map((row) => row.slice()) : null;
    this.tSpawns = (m.tSpawns || []).map((p) => ({ ...p }));
    this.ctSpawns = (m.ctSpawns || []).map((p) => ({ ...p }));
    this.sites = (m.sites || []).map((s) => ({ ...s }));
    this.undoStack = [];
    this.dirty = false;
    this.resetView();
    this.render();
    this.onStatus?.(`Загружена карта ${m.name} (${m.cols}×${m.rows})`);
  }

  resetView() {
    this.zoom = 1.0;
    this.panX = 0;
    this.panY = 0;
  }

  setLayer(layer) {
    const m = getMapById(this.mapId);
    if (layer === 1 && !this.lowerTiles) {
      this.lowerTiles = Array.from({ length: m.rows }, () => Array(m.cols).fill(1));
    }
    this.layer = layer === 1 ? 1 : 0;
    this.render();
  }

  setTool(toolId) {
    this.toolId = toolId;
    this.render();
  }

  setBrushSize(sz) {
    this.brushSize = Math.max(1, Math.min(3, Number(sz) || 1));
    this.render();
  }

  getActiveGrid() {
    return this.layer === 1 && this.lowerTiles ? this.lowerTiles : this.tiles;
  }

  pushUndo() {
    this.undoStack.push({
      layer: this.layer,
      tiles: this.tiles.map((r) => r.slice()),
      lowerTiles: this.lowerTiles ? this.lowerTiles.map((r) => r.slice()) : null,
      tSpawns: this.tSpawns.map((p) => ({ ...p })),
      ctSpawns: this.ctSpawns.map((p) => ({ ...p })),
      sites: this.sites.map((s) => ({ ...s })),
    });
    if (this.undoStack.length > 25) this.undoStack.shift();
  }

  undo() {
    const snap = this.undoStack.pop();
    if (!snap) return;
    this.tiles = snap.tiles;
    this.lowerTiles = snap.lowerTiles;
    this.tSpawns = snap.tSpawns;
    this.ctSpawns = snap.ctSpawns;
    this.sites = snap.sites;
    this.dirty = true;
    this.render();
    this.onStatus?.('Отмена последнего действия');
  }

  saveToGame() {
    const ok = applyCustomMapOverride(this.mapId, {
      gridRows: encodeGridRows(this.tiles),
      lowerGridRows: this.lowerTiles ? encodeGridRows(this.lowerTiles) : null,
      tSpawns: this.tSpawns,
      ctSpawns: this.ctSpawns,
      sites: this.sites,
    });
    if (ok) {
      this.dirty = false;
      this.onStatus?.(`Сохранено! Изменения применены к ${getMapById(this.mapId).name}`);
      this.onMapSaved?.(this.mapId);
    }
    return ok;
  }

  resetOriginal() {
    resetCustomMapOverride(this.mapId);
    this.loadMap(this.mapId);
    this.onStatus?.(`Карта ${getMapById(this.mapId).name} сброшена к оригиналу CS2`);
    this.onMapSaved?.(this.mapId);
  }

  exportJson() {
    this.saveToGame();
    const data = serializeMapOverride(getMapById(this.mapId));
    return JSON.stringify(data, null, 2);
  }

  importJson(text) {
    try {
      const parsed = JSON.parse(text);
      const targetId = parsed.id || this.mapId;
      const ok = applyCustomMapOverride(targetId, parsed);
      if (ok) {
        this.loadMap(targetId);
        this.onStatus?.(`Импортирована кастомная карта ${targetId}`);
        this.onMapSaved?.(targetId);
      }
      return ok;
    } catch (err) {
      this.onStatus?.(`Ошибка JSON: ${err.message}`, true);
      return false;
    }
  }

  screenToTile(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const cx = ((clientX - rect.left) / rect.width) * this.canvas.width;
    const cy = ((clientY - rect.top) / rect.height) * this.canvas.height;
    const m = getMapById(this.mapId);
    const baseSize = Math.min(this.canvas.width, this.canvas.height);
    const drawSize = baseSize * this.zoom;
    const offX = (this.canvas.width - drawSize) * 0.5 + this.panX;
    const offY = (this.canvas.height - drawSize) * 0.5 + this.panY;
    const nx = (cx - offX) / drawSize;
    const ny = (cy - offY) / drawSize;
    if (nx < 0 || ny < 0 || nx >= 1 || ny >= 1) return null;
    const tx = Math.floor(nx * m.cols);
    const ty = Math.floor(ny * m.rows);
    return { tx, ty };
  }

  applyToolAt(tx, ty, forceErase = false) {
    const m = getMapById(this.mapId);
    const grid = this.getActiveGrid();
    if (!grid) return;
    const tool = forceErase
      ? EDITOR_TOOLS.find((t) => t.id === 'floor')
      : EDITOR_TOOLS.find((t) => t.id === this.toolId);
    if (!tool) return;

    if (tool.tile >= 0) {
      const half = Math.floor(this.brushSize / 2);
      for (let dy = -half; dy <= half; dy += 1) {
        for (let dx = -half; dx <= half; dx += 1) {
          const x = tx + dx;
          const y = ty + dy;
          if (x <= 0 || y <= 0 || x >= m.cols - 1 || y >= m.rows - 1) continue;
          grid[y][x] = tool.tile;
        }
      }
      this.dirty = true;
    } else {
      const wx = (tx + 0.5) * m.tileSize;
      const wy = (ty + 0.5) * m.tileSize;
      if (tool.id === 'spawn_t') {
        if (this.tSpawns.length >= 5) this.tSpawns.shift();
        this.tSpawns.push({ x: wx, y: wy, layer: this.layer });
        grid[ty][tx] = 0;
        this.dirty = true;
      } else if (tool.id === 'spawn_ct') {
        if (this.ctSpawns.length >= 5) this.ctSpawns.shift();
        this.ctSpawns.push({ x: wx, y: wy, layer: this.layer });
        grid[ty][tx] = 0;
        this.dirty = true;
      } else if (tool.id === 'site_a' || tool.id === 'site_b') {
        const sid = tool.id === 'site_a' ? 'A' : 'B';
        const existing = this.sites.find((s) => s.id === sid);
        if (existing) {
          existing.x = wx;
          existing.y = wy;
          existing.layer = this.layer;
        } else {
          this.sites.push({ id: sid, name: `Site ${sid}`, x: wx, y: wy, radius: 72, layer: this.layer });
        }
        grid[ty][tx] = 0;
        this.dirty = true;
      }
    }
    this.render();
  }

  bindEvents() {
    this.canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
    this.canvas.addEventListener('mousedown', (ev) => {
      if (ev.button === 1 || (ev.button === 0 && ev.shiftKey)) {
        this.panning = true;
        this.lastPanX = ev.clientX;
        this.lastPanY = ev.clientY;
        return;
      }
      const hit = this.screenToTile(ev.clientX, ev.clientY);
      if (!hit) return;
      this.pushUndo();
      if (ev.button === 2) {
        this.erasing = true;
        this.applyToolAt(hit.tx, hit.ty, true);
      } else if (ev.button === 0) {
        this.painting = true;
        this.applyToolAt(hit.tx, hit.ty, false);
      }
    });

    window.addEventListener('mousemove', (ev) => {
      if (this.panning) {
        this.panX += (ev.clientX - this.lastPanX) * 1.1;
        this.panY += (ev.clientY - this.lastPanY) * 1.1;
        this.lastPanX = ev.clientX;
        this.lastPanY = ev.clientY;
        this.render();
        return;
      }
      const hit = this.screenToTile(ev.clientX, ev.clientY);
      this.hoverTile = hit;
      if (hit && (this.painting || this.erasing)) {
        const tool = EDITOR_TOOLS.find((t) => t.id === this.toolId);
        if (this.erasing || (tool && tool.tile >= 0)) {
          this.applyToolAt(hit.tx, hit.ty, this.erasing);
        }
      } else if (hit) {
        this.render();
      }
    });

    window.addEventListener('mouseup', () => {
      this.painting = false;
      this.erasing = false;
      this.panning = false;
    });

    this.canvas.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      const factor = ev.deltaY < 0 ? 1.14 : 0.88;
      this.zoom = Math.max(0.85, Math.min(4.2, this.zoom * factor));
      this.render();
    }, { passive: false });
  }

  render() {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const m = getMapById(this.mapId);
    const grid = this.getActiveGrid();

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#090514';
    ctx.fillRect(0, 0, w, h);

    const baseSize = Math.min(w, h);
    const drawSize = baseSize * this.zoom;
    const offX = (w - drawSize) * 0.5 + this.panX;
    const offY = (h - drawSize) * 0.5 + this.panY;
    const cellW = drawSize / m.cols;
    const cellH = drawSize / m.rows;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();

    // 1. Official CS2 map image underneath so user aligns walls with real CS2 architecture!
    if (this.showRadarBg && this.assets?.getMapTextures) {
      const tex = this.assets.getMapTextures(m);
      const bgImg = this.layer === 1 && tex?.lowerWorldImg ? tex.lowerWorldImg : (tex?.worldImg || tex?.radarImg);
      if (bgImg) {
        ctx.globalAlpha = 0.85;
        ctx.drawImage(bgImg, offX, offY, drawSize, drawSize);
        ctx.globalAlpha = 1;
      }
    }

    // 2. Collision & interactive tile overlay
    if (grid) {
      for (let y = 0; y < m.rows; y += 1) {
        for (let x = 0; x < m.cols; x += 1) {
          const k = grid[y][x];
          if (k === 0) continue;
          ctx.fillStyle = TILE_COLORS[k] || TILE_COLORS[1];
          ctx.fillRect(offX + x * cellW, offY + y * cellH, cellW, cellH);
        }
      }
    }

    // 3. Subtle grid lines
    if (this.showGrid) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (let x = 0; x <= m.cols; x += 1) {
        const px = offX + x * cellW;
        ctx.moveTo(px, offY);
        ctx.lineTo(px, offY + drawSize);
      }
      for (let y = 0; y <= m.rows; y += 1) {
        const py = offY + y * cellH;
        ctx.moveTo(offX, py);
        ctx.lineTo(offX + drawSize, py);
      }
      ctx.stroke();
    }

    // 4. Spawns & Bombsites
    const toScreenX = (wx) => offX + (wx / m.width) * drawSize;
    const toScreenY = (wy) => offY + (wy / m.height) * drawSize;

    for (const s of this.sites) {
      if ((s.layer || 0) !== this.layer) continue;
      const sx = toScreenX(s.x);
      const sy = toScreenY(s.y);
      ctx.beginPath();
      ctx.arc(sx, sy, (s.radius / m.width) * drawSize, 0, Math.PI * 2);
      ctx.fillStyle = s.id === 'A' ? 'rgba(255, 46, 151, 0.22)' : 'rgba(0, 245, 212, 0.22)';
      ctx.fill();
      ctx.strokeStyle = s.id === 'A' ? '#ff2e97' : '#00f5d4';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = 'bold 12px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`SITE ${s.id}`, sx, sy + 4);
    }

    for (const sp of this.tSpawns) {
      if ((sp.layer || 0) !== this.layer) continue;
      ctx.beginPath();
      ctx.arc(toScreenX(sp.x), toScreenY(sp.y), 5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffbe0b';
      ctx.fill();
      ctx.strokeStyle = '#090512';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    for (const sp of this.ctSpawns) {
      if ((sp.layer || 0) !== this.layer) continue;
      ctx.beginPath();
      ctx.arc(toScreenX(sp.x), toScreenY(sp.y), 5, 0, Math.PI * 2);
      ctx.fillStyle = '#5ec8ff';
      ctx.fill();
      ctx.strokeStyle = '#090512';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // 5. Brush hover cursor
    if (this.hoverTile) {
      const tool = EDITOR_TOOLS.find((t) => t.id === this.toolId);
      const half = tool && tool.tile >= 0 ? Math.floor(this.brushSize / 2) : 0;
      const hx = offX + (this.hoverTile.tx - half) * cellW;
      const hy = offY + (this.hoverTile.ty - half) * cellH;
      const span = tool && tool.tile >= 0 ? this.brushSize : 1;
      ctx.strokeStyle = tool ? tool.color : '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(hx, hy, span * cellW, span * cellH);
    }

    ctx.restore();
  }
}
