import { COMBAT_CONFIG } from '../data/config.js';
import { getMapById } from '../data/maps.js';
import { CS2_WEAPONS } from '../data/weaponsCS2.js';
import { moveCircleWithCollisions, tileKey } from '../sim/geometry.js';

function lerpAngle(a, b, t) {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class MpClient {
  constructor({ onStatusChange, onEvents, onWelcome, onChat, onActorRebound, onLobbyState } = {}) {
    this.ws = null;
    this.connected = false;
    this.isHost = false;
    this.inLobby = false;
    this.lobbyState = null;
    this.actorId = null;
    this.team = 'T';
    this.tickHz = 30;
    this.pingMs = 0;
    this.prevSnap = null;
    this.currSnap = null;
    this.prevTime = 0;
    this.currTime = 0;
    this.inputTimer = null;
    this.pingTimer = null;

    // Client-Side Prediction & Reconciliation state
    this.inputSeq = 0;
    this.lastAckSeq = 0;
    this.pendingInputs = [];
    this.predX = null;
    this.predY = null;
    this.predLayer = 0;

    this.onStatusChange = onStatusChange;
    this.onEvents = onEvents;
    this.onWelcome = onWelcome;
    this.onChat = onChat;
    this.onActorRebound = onActorRebound;
    this.onLobbyState = onLobbyState;
  }

  connect(address, { name = 'PLAYER', team = 'T', mapId = 'de_mirage', mode = 'competitive', difficulty = 'normal', getInput } = {}) {
    this.disconnect();
    const trimmed = String(address || '127.0.0.1:4174').trim();
    const url = /^wss?:\/\//i.test(trimmed) ? trimmed : `ws://${trimmed}`;

    this.onStatusChange?.('connecting', `Подключение к ${trimmed}...`);
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({ type: 'join', name, team, mapId, mode, difficulty }));
      this.inputTimer = setInterval(() => {
        if (!this.connected || ws.readyState !== WebSocket.OPEN) return;
        const inp = getInput ? getInput() : null;
        if (inp) {
          this.inputSeq += 1;
          this.pendingInputs.push({ seq: this.inputSeq, input: { ...inp }, dt: 0.033 });
          if (this.pendingInputs.length > 36) this.pendingInputs.shift();
          ws.send(JSON.stringify({ type: 'input', seq: this.inputSeq, input: inp }));
        }
      }, 33);
      this.pingTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping', ts: performance.now(), rtt: this.pingMs }));
        }
      }, 2000);
    });

    ws.addEventListener('message', (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg.type === 'pong') {
        this.pingMs = Math.max(1, Math.round(performance.now() - msg.ts));
      } else if (msg.type === 'lobby_state') {
        this.inLobby = Boolean(msg.inLobby);
        this.lobbyState = msg;
        this.onLobbyState?.(msg);
      } else if (msg.type === 'chat') {
        this.onChat?.(msg);
      } else if (msg.type === 'actor_rebound') {
        this.actorId = msg.actorId;
        if (msg.team) this.team = msg.team;
        this.predX = null;
        this.predY = null;
        this.pendingInputs = [];
        this.onActorRebound?.(msg);
      } else if (msg.type === 'welcome') {
        this.connected = true;
        this.isHost = Boolean(msg.isHost);
        this.inLobby = Boolean(msg.inLobby);
        this.actorId = msg.actorId;
        this.team = msg.team;
        this.tickHz = msg.tickHz || 30;
        this.prevSnap = msg.snapshot;
        this.currSnap = msg.snapshot;
        this.prevTime = performance.now();
        this.currTime = performance.now();
        this.predX = null;
        this.predY = null;
        this.pendingInputs = [];
        this.onStatusChange?.('connected', `LAN: ${trimmed} (${this.team})`);
        this.onWelcome?.(msg);
      } else if (msg.type === 'state' && msg.snapshot) {
        this.prevSnap = this.currSnap || msg.snapshot;
        this.prevTime = this.currTime || performance.now();
        this.currSnap = msg.snapshot;
        this.currTime = performance.now();
        if (typeof msg.ackSeq === 'number') {
          this.lastAckSeq = msg.ackSeq;
          this.pendingInputs = this.pendingInputs.filter((p) => p.seq > msg.ackSeq);
        }
        if (msg.events && msg.events.length > 0) {
          this.onEvents?.(msg.events);
        }
      } else if (msg.type === 'error') {
        this.onStatusChange?.('error', `Ошибка: ${msg.reason || 'отключено'}`);
      }
    });

    ws.addEventListener('close', () => {
      const wasConnected = this.connected;
      this.cleanup();
      this.onStatusChange?.('disconnected', wasConnected ? 'Соединение закрыто' : 'Сервер недоступен');
    });

    ws.addEventListener('error', () => {
      this.onStatusChange?.('error', `Не удалось подключиться к ${trimmed}`);
    });
  }

  sendCommand(cmd) {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ type: 'cmd', cmd }));
    return true;
  }

  sendChat(text, scope = 'all') {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ type: 'chat', scope, text }));
    return true;
  }

  switchTeam(team) {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ type: 'switch_team', team }));
    return true;
  }

  sendHostConfig(cfg) {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ type: 'host_config', ...cfg }));
    return true;
  }

  toggleReady() {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ type: 'toggle_ready' }));
    return true;
  }

  hostStartMatch() {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ type: 'host_start_match' }));
    return true;
  }

  cleanup() {
    this.connected = false;
    this.isHost = false;
    if (this.inputTimer) clearInterval(this.inputTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.inputTimer = null;
    this.pingTimer = null;
    this.ws = null;
    this.pendingInputs = [];
    this.predX = null;
    this.predY = null;
  }

  disconnect() {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
    }
    this.cleanup();
    this.prevSnap = null;
    this.currSnap = null;
  }

  /**
   * Client-Side Prediction + Server Reconciliation for crisp movement at 60-100ms ping,
   * combined with smooth 60-144 FPS snapshot interpolation for all other actors & bullets.
   */
  applyInterpolatedSnapshot(state, nowMs, dt = 0.016) {
    if (!this.connected || !this.currSnap) return false;
    const curr = this.currSnap;
    const prev = this.prevSnap || curr;
    const interval = Math.max(16, Math.min(120, this.currTime - this.prevTime || (1000 / this.tickHz)));
    const alpha = Math.max(0, Math.min(1.15, (nowMs - this.currTime) / interval + 0.5));
    const t = Math.min(1, alpha);

    if (state.mapId !== curr.mapId) {
      state.mapId = curr.mapId;
      state.map = getMapById(curr.mapId);
    }

    state.mode = curr.mode || state.mode;
    state.difficulty = curr.difficulty || state.difficulty;
    state.hotlineMask = curr.hotlineMask || state.hotlineMask;
    state.hotlineScore = curr.hotlineScore || 0;
    state.hotlineRank = curr.hotlineRank || null;
    state.activeWingmanSiteId = curr.activeWingmanSiteId || null;
    state.halftimeDone = Boolean(curr.halftimeDone);
    state.overtime = Boolean(curr.overtime);

    state.phase = curr.phase;
    state.roundNumber = curr.roundNumber;
    state.buyTimer = curr.buyTimer;
    state.roundTimer = curr.roundTimer;
    state.score = { ...curr.score };
    state.lastRoundOutcome = curr.lastRoundOutcome;
    state.c4 = { ...curr.c4 };
    state.hostages = curr.hostages || [];
    state.droppedItems = curr.droppedItems || [];
    state.smokes = curr.smokes || [];
    state.fires = curr.fires || [];
    state.thrownGrenades = curr.thrownGrenades || [];
    state.soundRipples = curr.soundRipples || [];
    state.killFeed = curr.killFeed || [];
    state.scoreboardStats = curr.scoreboardStats || {};
    state.playerSide = this.team === 'CT' ? 'CT' : 'T';
    state.controlledActorId = this.actorId;
    state.netPingMs = this.pingMs;

    // Reconstruct dynamic doors & broken glass/vents
    const openDoors = new Set();
    state.doors = (curr.doors || []).map((d) => {
      if (d.open) openDoors.add(tileKey(d.layer || 0, d.tx, d.ty));
      return { ...d };
    });
    state.dynWorld = {
      openDoors,
      brokenTiles: new Set(curr.brokenTiles || []),
    };

    const prevActorsById = new Map((prev.actors || []).map((a) => [a.id, a]));
    const existingById = new Map(state.actors.map((a) => [a.id, a]));

    const nextActors = [];
    for (const ca of curr.actors) {
      const pa = prevActorsById.get(ca.id) || ca;
      const isLocal = ca.id === this.actorId;
      const jump = Math.hypot(ca.x - pa.x, ca.y - pa.y) > 140 || (ca.layer || 0) !== (pa.layer || 0);
      let ix = jump ? ca.x : pa.x + (ca.x - pa.x) * t;
      let iy = jump ? ca.y : pa.y + (ca.y - pa.y) * t;
      let iAng = jump ? ca.angle : lerpAngle(pa.angle, ca.angle, t);

      // Client-side prediction + reconciliation for local controlled player!
      if (isLocal && ca.alive && (state.phase === 'live' || state.phase === 'planted')) {
        const wCfg = CS2_WEAPONS[ca.weaponId] || CS2_WEAPONS.glock18;
        const speedBase = COMBAT_CONFIG.playerBaseSpeed * (wCfg.moveMult || 1.0) * (ca.scoped ? COMBAT_CONFIG.scopeSpeedMult : 1.0);
        // Reconcile server position with unacknowledged inputs
        let rx = ca.x;
        let ry = ca.y;
        const rLayer = ca.layer || 0;
        for (const p of this.pendingInputs) {
          const inp = p.input;
          let mx = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
          let my = (inp.down ? 1 : 0) - (inp.up ? 1 : 0);
          const mag = Math.hypot(mx, my);
          if (mag > 0) {
            mx /= mag;
            my /= mag;
            const sp = speedBase * (inp.walk ? COMBAT_CONFIG.walkSpeedMult : 1.0);
            const moved = moveCircleWithCollisions(state.map, rx, ry, mx * sp * p.dt, my * sp * p.dt, COMBAT_CONFIG.playerRadius, rLayer, state.dynWorld);
            rx = moved.x;
            ry = moved.y;
          }
        }
        if (this.predX === null || this.predLayer !== rLayer || Math.hypot(rx - this.predX, ry - this.predY) > 95) {
          this.predX = rx;
          this.predY = ry;
          this.predLayer = rLayer;
        } else {
          // Step live frame input immediately + smoothly blend reconciliation delta
          const inp = state.input;
          let mx = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
          let my = (inp.down ? 1 : 0) - (inp.up ? 1 : 0);
          const mag = Math.hypot(mx, my);
          if (mag > 0) {
            mx /= mag;
            my /= mag;
            const sp = speedBase * (inp.walk ? COMBAT_CONFIG.walkSpeedMult : 1.0);
            const moved = moveCircleWithCollisions(state.map, this.predX, this.predY, mx * sp * dt, my * sp * dt, COMBAT_CONFIG.playerRadius, rLayer, state.dynWorld);
            this.predX = moved.x;
            this.predY = moved.y;
          }
          const blend = Math.min(1, dt * 12);
          this.predX += (rx - this.predX) * blend;
          this.predY += (ry - this.predY) * blend;
        }
        ix = this.predX;
        iy = this.predY;
        const aimDx = state.input.aimX - ix;
        const aimDy = state.input.aimY - iy;
        if (Math.hypot(aimDx, aimDy) > 1) {
          iAng = Math.atan2(aimDy, aimDx);
        }
      }

      let target = existingById.get(ca.id);
      if (!target) {
        target = {
          id: ca.id,
          radius: 7.5,
          maxHp: 100,
          maxArmor: 100,
          weapons: { primary: null, secondary: null, melee: { id: 'knife', ammo: 1, reserve: 0, magSize: 1, reloading: false, reloadTimer: 0, cooldown: 0 }, zeus: null },
        };
      }
      target.name = ca.name;
      target.team = ca.team;
      target.variant = ca.variant;
      target.maskId = ca.maskId || null;
      target.isPlayer = isLocal;
      target.isHumanControlled = ca.isHumanControlled;
      target.layer = ca.layer || 0;
      target.scoped = Boolean(ca.scoped);
      target.stunTimer = ca.stunTimer || 0;
      target.x = ix;
      target.y = iy;
      target.vx = ca.vx;
      target.vy = ca.vy;
      target.angle = iAng;
      target.hp = ca.hp;
      target.armor = ca.armor;
      target.helmet = ca.helmet;
      target.defuseKit = ca.defuseKit;
      target.alive = ca.alive;
      target.activeSlot = ca.activeSlot;
      target.activeGrenadeType = ca.activeGrenadeType || null;
      target.downedTimer = ca.downedTimer || 0;
      target.grenades = { ...ca.grenades };
      target.animState = ca.animState;
      target.animTime = ca.animTime;
      target.gaitPhase = ca.gaitPhase === undefined || jump ? ca.gaitPhase :
        lerpAngle(pa.gaitPhase ?? ca.gaitPhase, ca.gaitPhase, t);
      target.gaitSpeed = ca.gaitSpeed;
      target.moveHeading = ca.moveHeading;
      target.recoilKick = ca.recoilKick;
      target.spreadBloom = ca.spreadBloom;
      target.hitFlashTimer = ca.hitFlashTimer;
      target.blindTimer = ca.blindTimer || 0;
      target.aiState = ca.aiState;
      target.radarRevealTimer = ca.radarRevealTimer || 0;
      target.netCredits = ca.credits;

      if (!ca.primaryId) {
        target.weapons.primary = null;
      } else if (!target.weapons.primary || target.weapons.primary.id !== ca.primaryId) {
        const pCfg = CS2_WEAPONS[ca.primaryId];
        if (pCfg) {
          target.weapons.primary = { id: pCfg.id, ammo: pCfg.magSize, reserve: pCfg.reserveMax, magSize: pCfg.magSize, reloading: false, reloadTimer: 0, cooldown: 0 };
        }
      }
      if (!ca.secondaryId) {
        target.weapons.secondary = null;
      } else if (!target.weapons.secondary || target.weapons.secondary.id !== ca.secondaryId) {
        const sCfg = CS2_WEAPONS[ca.secondaryId];
        if (sCfg) {
          target.weapons.secondary = { id: sCfg.id, ammo: sCfg.magSize, reserve: sCfg.reserveMax, magSize: sCfg.magSize, reloading: false, reloadTimer: 0, cooldown: 0 };
        }
      }

      const wCfg = CS2_WEAPONS[ca.weaponId] || CS2_WEAPONS.knife;
      const wObj = {
        id: wCfg.id,
        ammo: ca.ammo,
        reserve: ca.reserve,
        magSize: wCfg.magSize,
        reloading: ca.reloading,
        reloadTimer: ca.reloadTimer,
        silenced: Boolean(ca.silenced),
        burstMode: Boolean(ca.burstMode),
        cooldown: 0,
      };
      if (ca.activeSlot === 'primary') target.weapons.primary = wObj;
      else if (ca.activeSlot === 'secondary') target.weapons.secondary = wObj;
      else if (ca.activeSlot === 'zeus') target.weapons.zeus = wObj;

      if (isLocal) {
        state.player = target;
        state.economy.credits = ca.credits;
        state.economy.armor = ca.armor;
        state.economy.helmet = ca.helmet;
        state.economy.defuseKit = ca.defuseKit;
        state.economy.grenades = { ...ca.grenades };
        state.economy.primary = ca.primaryId || null;
        state.economy.secondary = ca.secondaryId || null;
      }

      nextActors.push(target);
    }
    state.actors = nextActors;

    const prevBulletsById = new Map((prev.bullets || []).map((b) => [b.id, b]));
    state.bullets = (curr.bullets || []).map((cb) => {
      const pb = prevBulletsById.get(cb.id);
      if (!pb) return { ...cb };
      return {
        ...cb,
        x: pb.x + (cb.x - pb.x) * t,
        y: pb.y + (cb.y - pb.y) * t,
      };
    });

    return true;
  }
}
