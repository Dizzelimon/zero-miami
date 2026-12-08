import crypto from 'node:crypto';
import dgram from 'node:dgram';
import http from 'node:http';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import {
  consumeEvents,
  createCompactNetSnapshot,
  createEmptyInput,
  createGameState,
  dispatchCommand,
  stepSimulation,
} from './src/sim/simulation.js';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const TICK_HZ = 30;
const TICK_DT = 1 / TICK_HZ;
export const LAN_DISCOVERY_PORT = 4175;

export function getLocalLanAddresses() {
  let ifaces;
  try {
    ifaces = os.networkInterfaces();
  } catch {
    // Interface enumeration can be disabled even when loopback connections work.
    return [];
  }
  const out = [];
  for (const entries of Object.values(ifaces)) {
    for (const info of (entries || [])) {
      if (info.family === 'IPv4' && !info.internal) {
        out.push(info.address);
      }
    }
  }
  return out;
}

function encodeWsFrame(payloadText, opcode = 0x1) {
  const data = Buffer.from(payloadText, 'utf8');
  const len = data.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, data]);
}

function attachWsClient(socket, onMessage, onClose) {
  let recvBuf = Buffer.alloc(0);
  let closed = false;

  const client = {
    send(obj) {
      if (closed || socket.destroyed) return;
      try {
        socket.write(encodeWsFrame(JSON.stringify(obj), 0x1));
      } catch {
        // Ignore broken pipe
      }
    },
    close() {
      if (closed) return;
      closed = true;
      try {
        socket.write(Buffer.from([0x88, 0x00]));
        socket.end();
      } catch {
        socket.destroy();
      }
    },
  };

  socket.on('data', (chunk) => {
    recvBuf = Buffer.concat([recvBuf, chunk]);
    while (recvBuf.length >= 2) {
      const b0 = recvBuf[0];
      const b1 = recvBuf[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (recvBuf.length < 4) return;
        payloadLen = recvBuf.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (recvBuf.length < 10) return;
        payloadLen = Number(recvBuf.readBigUInt64BE(2));
        offset = 10;
      }

      const maskLen = masked ? 4 : 0;
      if (recvBuf.length < offset + maskLen + payloadLen) return;

      let payload = recvBuf.subarray(offset + maskLen, offset + maskLen + payloadLen);
      if (masked) {
        const mask = recvBuf.subarray(offset, offset + 4);
        const unmasked = Buffer.allocUnsafe(payloadLen);
        for (let i = 0; i < payloadLen; i += 1) {
          unmasked[i] = payload[i] ^ mask[i & 3];
        }
        payload = unmasked;
      }

      recvBuf = recvBuf.subarray(offset + maskLen + payloadLen);

      if (opcode === 0x8) {
        closed = true;
        socket.end();
        onClose();
        return;
      }
      if (opcode === 0x9) {
        try {
          socket.write(encodeWsFrame(payload.toString('utf8'), 0xa));
        } catch {
          // Ignore
        }
        continue;
      }
      if (opcode === 0x1) {
        try {
          const msg = JSON.parse(payload.toString('utf8'));
          onMessage(msg);
        } catch {
          // Ignore malformed JSON
        }
      }
    }
  });

  socket.on('close', () => {
    if (!closed) {
      closed = true;
      onClose();
    }
  });
  socket.on('error', () => {
    if (!closed) {
      closed = true;
      onClose();
    }
  });

  return client;
}

export function startMpServer({
  port = 4174,
  host = '0.0.0.0',
  mapId = 'de_mirage',
  mode = 'competitive',
  difficulty = 'normal',
  hotlineMask = 'richard',
  tickHz = TICK_HZ,
  startInLobby = false,
  advertiseLan = false,
  roomName = 'ZERO MIAMI LAN',
  quiet = false,
} = {}) {
  const effectiveTickHz = tickHz === 60 ? 60 : 30;
  const effectiveTickDt = 1 / effectiveTickHz;
  let inLobby = Boolean(startInLobby);
  const validMode = mode === 'wingman' || mode === 'hotline' ? mode : 'competitive';
  const state = createGameState({
    mapId,
    playerSide: 'T',
    playerName: 'BOT_Alpha',
    mode: validMode,
    difficulty,
    hotlineMask,
  });
  dispatchCommand(state, {
    type: 'START_MATCH',
    mode: validMode,
    mapId,
    playerSide: 'T',
    playerName: 'BOT_Alpha',
    difficulty,
    hotlineMask,
  });

  const clients = new Map(); // cid -> { cid, client, actorId, originalActorId, name, team, isHost, ready, rttMs, lastInputSeq }
  const positionHistory = []; // 15-frame lag-compensation actor position ring buffer
  let nextClientId = 1;
  let seq = 0;
  let roundEndWait = 0;

  function buildLobbyPayload() {
    return {
      type: 'lobby_state',
      inLobby,
      roomName,
      mapId: state.mapId,
      mapName: state.map.name,
      mode: state.mode,
      difficulty: state.difficulty,
      hotlineMask: state.hotlineMask,
      tickHz: effectiveTickHz,
      players: Array.from(clients.values()).map((c) => ({
        cid: c.cid,
        name: c.name,
        team: c.team,
        isHost: c.isHost,
        ready: Boolean(c.ready),
        pingMs: c.rttMs || 0,
      })),
    };
  }

  function broadcastLobby() {
    const payload = buildLobbyPayload();
    for (const c of clients.values()) {
      c.client.send(payload);
    }
  }

  function syncDedicatedPlayerBotFlag() {
    state.controlledActorId = null;
    for (const [actorId, meta] of Object.entries(state.remotePlayers)) {
      const a = state.actors.find((act) => act.id === actorId);
      if (a) {
        a.isHumanControlled = true;
        a.name = meta.name;
        if (state.scoreboardStats[a.id]) {
          state.scoreboardStats[a.id].name = meta.name;
        }
      }
    }
    if (!state.remotePlayers.player) {
      state.player.isHumanControlled = false;
      state.player.isPlayer = false;
      if (!state.bots.includes(state.player)) {
        state.bots.unshift(state.player);
      }
    }
  }
  syncDedicatedPlayerBotFlag();

  function claimActorSlot(name, preferredTeam) {
    if (preferredTeam === 'SPEC') return null;
    const wantTeam = preferredTeam === 'CT' ? 'CT' : 'T';
    const findFree = (team) => state.actors.find((a) => a.team === team && !state.remotePlayers[a.id]);
    const actor = findFree(wantTeam) || findFree(wantTeam === 'T' ? 'CT' : 'T');
    if (!actor) return null;

    actor.isHumanControlled = true;
    actor.name = String(name || 'PLAYER').trim().slice(0, 16) || 'PLAYER';
    state.remotePlayers[actor.id] = { name: actor.name, team: actor.team };
    state.remoteInputs[actor.id] = createEmptyInput();
    state.remoteInputs[actor.id].aimX = actor.x + Math.cos(actor.angle) * 140;
    state.remoteInputs[actor.id].aimY = actor.y + Math.sin(actor.angle) * 140;
    if (state.scoreboardStats[actor.id]) {
      state.scoreboardStats[actor.id].name = actor.name;
    }
    return actor;
  }

  function releaseActorSlot(actorId) {
    if (!actorId) return;
    delete state.remotePlayers[actorId];
    delete state.remoteInputs[actorId];
    const actor = state.actors.find((a) => a.id === actorId);
    if (actor) {
      actor.isHumanControlled = false;
      actor.aiState = 'patrol';
      actor.path = [];
    }
  }

  function broadcastChat(from, team, scope, text) {
    const clean = String(text || '').trim().slice(0, 120);
    if (!clean) return;
    const msg = { type: 'chat', from, team, scope: scope === 'team' ? 'team' : 'all', text: clean, ts: Date.now() };
    for (const c of clients.values()) {
      if (msg.scope === 'team' && c.team !== team && c.team !== 'SPEC') continue;
      c.client.send(msg);
    }
  }

  function handleNetworkBotTakeover(entry) {
    if (state.phase !== 'live' && state.phase !== 'planted') return;
    if (!entry.actorId || entry.team === 'SPEC') return;
    const cur = state.actors.find((a) => a.id === entry.actorId);
    if (cur && cur.alive) return;

    const bot = state.actors.find(
      (a) => a.alive && a.team === entry.team && !a.isHumanControlled && !state.remotePlayers[a.id]
    );
    if (!bot) return;

    // Transfer remote human control to the alive ally bot!
    delete state.remotePlayers[entry.actorId];
    delete state.remoteInputs[entry.actorId];
    entry.actorId = bot.id;
    bot.isHumanControlled = true;
    bot.aiState = 'human';
    bot.path = [];
    bot.triggerReleased = true;
    state.remotePlayers[bot.id] = { name: bot.name, team: bot.team };
    state.remoteInputs[bot.id] = createEmptyInput();
    state.remoteInputs[bot.id].aimX = bot.x + Math.cos(bot.angle) * 140;
    state.remoteInputs[bot.id].aimY = bot.y + Math.sin(bot.angle) * 140;

    entry.client.send({
      type: 'actor_rebound',
      actorId: bot.id,
      team: bot.team,
      botName: bot.name,
    });
  }

  const server = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'ok',
          tickHz: effectiveTickHz,
          inLobby,
          mapId: state.mapId,
          mode: state.mode,
          difficulty: state.difficulty,
          phase: state.phase,
          players: Object.keys(state.remotePlayers).length,
          spectators: Array.from(clients.values()).filter((c) => c.team === 'SPEC').length,
        })
      );
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('ZERO MIAMI LAN/WebSocket Server (30 Hz). Connect from the game menu.');
  });

  server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }
    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );

    const cid = nextClientId++;
    const isHost = clients.size === 0;
    const entry = {
      cid,
      client: null,
      actorId: null,
      originalActorId: null,
      name: 'PLAYER',
      team: 'T',
      isHost,
      ready: isHost,
      rttMs: 0,
      lastInputSeq: 0,
    };

    const client = attachWsClient(
      socket,
      (msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'ping') {
          if (typeof msg.rtt === 'number' && Number.isFinite(msg.rtt)) {
            entry.rttMs = Math.max(0, Math.min(400, Math.round(msg.rtt)));
          }
          client.send({ type: 'pong', ts: msg.ts });
          return;
        }
        if (msg.type === 'chat') {
          broadcastChat(entry.name, entry.team, msg.scope, msg.text);
          return;
        }
        if (msg.type === 'toggle_ready') {
          entry.ready = !entry.ready;
          broadcastLobby();
          return;
        }
        if (msg.type === 'host_start_match' && entry.isHost) {
          inLobby = false;
          dispatchCommand(state, {
            type: 'START_MATCH',
            mode: state.mode,
            mapId: state.mapId,
            playerSide: 'T',
            difficulty: state.difficulty,
            hotlineMask: state.hotlineMask,
          });
          state.remotePlayers = {};
          state.remoteInputs = {};
          for (const c of clients.values()) {
            const act = claimActorSlot(c.name, c.team);
            c.actorId = act ? act.id : null;
            c.originalActorId = c.actorId;
            c.team = act ? act.team : 'SPEC';
            c.client.send({
              type: 'welcome',
              actorId: c.actorId,
              team: c.team,
              isHost: c.isHost,
              inLobby: false,
              mapId: state.mapId,
              mode: state.mode,
              tickHz: effectiveTickHz,
              snapshot: createCompactNetSnapshot(state),
            });
          }
          syncDedicatedPlayerBotFlag();
          broadcastLobby();
          return;
        }
        if (msg.type === 'host_config' && entry.isHost) {
          const nextMap = msg.mapId || state.mapId;
          const nextMode = msg.mode === 'wingman' || msg.mode === 'hotline' ? msg.mode : 'competitive';
          const nextDiff = msg.difficulty || state.difficulty;
          const nextMask = msg.hotlineMask || state.hotlineMask;
          dispatchCommand(state, {
            type: 'START_MATCH',
            mode: nextMode,
            mapId: nextMap,
            playerSide: 'T',
            difficulty: nextDiff,
            hotlineMask: nextMask,
          });
          // Re-seat all connected clients cleanly
          state.remotePlayers = {};
          state.remoteInputs = {};
          for (const c of clients.values()) {
            const act = claimActorSlot(c.name, c.team);
            c.actorId = act ? act.id : null;
            c.originalActorId = c.actorId;
            c.team = act ? act.team : 'SPEC';
            c.client.send({
              type: 'welcome',
              actorId: c.actorId,
              team: c.team,
              isHost: c.isHost,
              inLobby,
              mapId: state.mapId,
              mode: state.mode,
              tickHz: effectiveTickHz,
              snapshot: createCompactNetSnapshot(state),
            });
          }
          syncDedicatedPlayerBotFlag();
          broadcastLobby();
          broadcastChat('SERVER', 'SPEC', 'all', `Карта: ${state.map.name} (${state.mode.toUpperCase()})`);
          return;
        }
        if (msg.type === 'switch_team') {
          const want = msg.team === 'CT' || msg.team === 'SPEC' ? msg.team : 'T';
          if (entry.actorId) releaseActorSlot(entry.actorId);
          if (want === 'SPEC') {
            entry.actorId = null;
            entry.originalActorId = null;
            entry.team = 'SPEC';
          } else {
            const actor = claimActorSlot(entry.name, want);
            entry.actorId = actor ? actor.id : null;
            entry.originalActorId = entry.actorId;
            entry.team = actor ? actor.team : 'SPEC';
          }
          syncDedicatedPlayerBotFlag();
          client.send({
            type: 'actor_rebound',
            actorId: entry.actorId,
            team: entry.team,
          });
          broadcastLobby();
          broadcastChat('SERVER', entry.team, 'all', `${entry.name} -> ${entry.team}`);
          return;
        }
        if (msg.type === 'join') {
          if (entry.actorId) releaseActorSlot(entry.actorId);
          entry.name = String(msg.name || 'PLAYER').trim().slice(0, 16) || 'PLAYER';
          const wantTeam = msg.team === 'CT' || msg.team === 'SPEC' ? msg.team : 'T';

          if (clients.size === 1 && (msg.mapId || msg.mode)) {
            const nextMap = msg.mapId || state.mapId;
            const nextMode = msg.mode === 'wingman' || msg.mode === 'hotline' ? msg.mode : state.mode;
            if (nextMap !== state.mapId || nextMode !== state.mode) {
              dispatchCommand(state, {
                type: 'START_MATCH',
                mode: nextMode,
                mapId: nextMap,
                playerSide: 'T',
                difficulty: msg.difficulty || state.difficulty,
              });
              syncDedicatedPlayerBotFlag();
            }
          }

          if (wantTeam === 'SPEC') {
            entry.actorId = null;
            entry.originalActorId = null;
            entry.team = 'SPEC';
          } else {
            const actor = claimActorSlot(entry.name, wantTeam);
            if (!actor) {
              entry.actorId = null;
              entry.originalActorId = null;
              entry.team = 'SPEC';
            } else {
              entry.actorId = actor.id;
              entry.originalActorId = actor.id;
              entry.team = actor.team;
            }
          }
          syncDedicatedPlayerBotFlag();

          client.send({
            type: 'welcome',
            actorId: entry.actorId,
            team: entry.team,
            isHost: entry.isHost,
            inLobby,
            mapId: state.mapId,
            mode: state.mode,
            tickHz: effectiveTickHz,
            snapshot: createCompactNetSnapshot(state),
          });
          broadcastLobby();
          broadcastChat('SERVER', entry.team, 'all', `${entry.name} подключился (${entry.team})`);
          return;
        }
        if (!entry.actorId) return;

        if (msg.type === 'input' && msg.input) {
          if (typeof msg.seq === 'number') entry.lastInputSeq = msg.seq;
          dispatchCommand(state, { type: 'INPUT_STATE', actorId: entry.actorId, input: msg.input });
        } else if (msg.type === 'cmd' && msg.cmd && msg.cmd.type) {
          if (msg.cmd.type === 'TAKE_CONTROL_BOT') {
            handleNetworkBotTakeover(entry);
            return;
          }
          const allowed = new Set([
            'BUY_ITEM',
            'AUTOBUY',
            'REBUY',
            'SKIP_BUY',
            'SELECT_SLOT',
            'CYCLE_WEAPON',
            'THROW_HELD_GRENADE',
            'TOGGLE_ALT_FIRE',
            'EXECUTE_DOWNED',
            'RELOAD',
            'THROW_GRENADE',
            'DROP_ITEM',
            'PICKUP_ITEM',
            'LOCK_OR_PING',
            'NEXT_ROUND',
            'TOGGLE_SCOPE',
            'KNIFE_HEAVY',
            'INTERACT_DOOR',
            'RADIO_COMMAND',
          ]);
          if (allowed.has(msg.cmd.type)) {
            dispatchCommand(state, { ...msg.cmd, actorId: entry.actorId });
          }
        }
      },
      () => {
        releaseActorSlot(entry.actorId);
        clients.delete(cid);
        if (entry.isHost && clients.size > 0) {
          const nextHost = clients.values().next().value;
          if (nextHost) nextHost.isHost = true;
        }
        broadcastLobby();
      }
    );

    entry.client = client;
    clients.set(cid, entry);
  });

  let udpBeacon = null;
  let beaconTimer = null;

  const tickTimer = setInterval(() => {
    if (clients.size === 0 || inLobby) return;

    // Record compact actor positions for lag-compensation history (15 frames ~500ms)
    positionHistory.push({
      t: state.elapsedTime,
      pos: state.actors.map((a) => ({ id: a.id, x: a.x, y: a.y, layer: a.layer || 0, alive: a.alive })),
    });
    if (positionHistory.length > 15) positionHistory.shift();

    for (let substep = 0; substep < 60 / effectiveTickHz; substep++) {
      stepSimulation(state, 1 / 60);
    }
    const events = consumeEvents(state);

    if (state.phase === 'round_end' || state.phase === 'match_end') {
      roundEndWait += effectiveTickDt;
      const delay = state.phase === 'match_end' ? 5.5 : 3.5;
      if (roundEndWait >= delay) {
        roundEndWait = 0;
        if (state.phase === 'match_end') {
          dispatchCommand(state, { type: 'RESTART_MATCH', mapId: state.mapId });
        } else {
          dispatchCommand(state, { type: 'NEXT_ROUND' });
        }
        // Re-bind all clients to their team cleanly on new round
        state.remotePlayers = {};
        state.remoteInputs = {};
        for (const c of clients.values()) {
          if (c.team === 'SPEC') continue;
          const act = claimActorSlot(c.name, c.team);
          c.actorId = act ? act.id : null;
          c.originalActorId = c.actorId;
          c.team = act ? act.team : 'SPEC';
          c.client.send({ type: 'actor_rebound', actorId: c.actorId, team: c.team });
        }
        syncDedicatedPlayerBotFlag();
      }
    } else {
      roundEndWait = 0;
    }

    seq += 1;
    const snap = createCompactNetSnapshot(state);
    for (const c of clients.values()) {
      c.client.send({
        type: 'state',
        seq,
        ackSeq: c.lastInputSeq,
        snapshot: snap,
        events,
      });
    }
  }, Math.round(1000 / effectiveTickHz));

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, host, () => {
      const addr = server.address();
      const addresses = getLocalLanAddresses();
      const primaryIp = addresses[0] || '127.0.0.1';

      if (advertiseLan) {
        try {
          udpBeacon = dgram.createSocket({ type: 'udp4', reuseAddr: true });
          udpBeacon.bind(() => {
            try {
              udpBeacon.setBroadcast(true);
            } catch {
              // Ignore broadcast capability errors
            }
          });
          beaconTimer = setInterval(() => {
            if (!udpBeacon) return;
            const payload = Buffer.from(
              JSON.stringify({
                type: 'zero_lan_room',
                name: roomName,
                ip: primaryIp,
                port: addr.port,
                mapId: state.mapId,
                mapName: state.map.name,
                mode: state.mode,
                players: Object.keys(state.remotePlayers).length,
                maxPlayers: state.mode === 'wingman' ? 4 : 10,
              }),
              'utf8'
            );
            udpBeacon.send(payload, 0, payload.length, LAN_DISCOVERY_PORT, '255.255.255.255', () => {});
          }, 1400);
        } catch {
          udpBeacon = null;
        }
      }

      if (!quiet) {
        console.log(`[ZERO MIAMI MP] WebSocket server listening on ws://${primaryIp}:${addr.port} (map=${state.mapId}, mode=${state.mode}, ${TICK_HZ} Hz)`);
      }
      resolve({
        server,
        port: addr.port,
        ip: primaryIp,
        addresses,
        state,
        close() {
          clearInterval(tickTimer);
          if (beaconTimer) clearInterval(beaconTimer);
          if (udpBeacon) {
            try { udpBeacon.close(); } catch { /* ignore */ }
            udpBeacon = null;
          }
          for (const { client } of clients.values()) client.close();
          clients.clear();
          return new Promise((res) => server.close(() => res()));
        },
      });
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const portArg = process.argv.find((a) => a.startsWith('--port='));
  const mapArg = process.argv.find((a) => a.startsWith('--map='));
  const modeArg = process.argv.find((a) => a.startsWith('--mode='));
  const port = portArg ? Number(portArg.slice(7)) : Number(process.env.MP_PORT || 4174);
  const mapId = mapArg ? mapArg.slice(6) : (process.env.MP_MAP || 'de_mirage');
  const mode = modeArg ? modeArg.slice(7) : (process.env.MP_MODE || 'competitive');
  startMpServer({ port, mapId, mode, advertiseLan: true }).catch((err) => {
    console.error('[ZERO MIAMI MP] Failed to start:', err);
    process.exit(1);
  });
}
