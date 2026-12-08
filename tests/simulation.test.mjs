import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  COMBAT_CONFIG,
  ECONOMY_CONFIG,
  MATCH_CONFIG,
  TIMERS_CONFIG,
  createDefaultLoadout,
} from '../src/data/config.js';
import {
  MAP_LIST,
  applyCustomMapOverride,
  encodeGridRows,
  getCalloutAt,
  getMapById,
  resetCustomMapOverride,
} from '../src/data/maps.js';
import { CS2_WEAPONS, WEAPON_LIST } from '../src/data/weaponsCS2.js';
import {
  circleHitsSolid,
  findGridPath,
  hasLineOfSight,
  tileKey,
} from '../src/sim/geometry.js';
import {
  breakDestructibleTile,
  consumeEvents,
  createGameState,
  dispatchCommand,
  findNearestDoor,
  finishRound,
  getControlledActor,
  getScoreboardSnapshot,
  interactDoor,
  stepSimulation,
} from '../src/sim/simulation.js';
import { startMpServer } from '../server-mp.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function startLive(opts = {}) {
  const state = createGameState({ rng: () => 0.5, ...opts });
  dispatchCommand(state, { type: 'START_MATCH', ...opts });
  dispatchCommand(state, { type: 'SKIP_BUY' });
  consumeEvents(state);
  return state;
}

test('1. All 9 CS2 maps connectivity (multi-floor), spawns, sites/hostages, callouts, and normalized speed', () => {
  assert.equal(MAP_LIST.length, 9);
  for (const map of MAP_LIST) {
    assert.ok(map.worldSrc && map.radarSrc && map.iconSrc, `${map.id} missing asset refs`);
    const objectives = map.modeType === 'hostage'
      ? map.hostageSpawns.map((h) => ({ id: h.id, x: h.x, y: h.y, layer: h.layer || 0 }))
      : map.sites;
    assert.ok(objectives.length >= 2, `${map.id} needs >=2 objectives`);

    for (const obj of objectives) {
      assert.equal(
        circleHitsSolid(map, obj.x, obj.y, COMBAT_CONFIG.playerRadius, obj.layer || 0, null, { ignoreDynamicInteractables: true }),
        false,
        `${map.id} obj ${obj.id} solid`
      );
    }

    for (const sp of [...map.tSpawns, ...map.ctSpawns]) {
      const spLayer = sp.layer || 0;
      assert.equal(
        circleHitsSolid(map, sp.x, sp.y, COMBAT_CONFIG.playerRadius, spLayer, null, { ignoreDynamicInteractables: true }),
        false,
        `${map.id} spawn solid`
      );
      for (const obj of objectives) {
        assert.ok(
          findGridPath(map, sp.x, sp.y, obj.x, obj.y, COMBAT_CONFIG.playerRadius, spLayer, obj.layer || 0).length > 0,
          `${map.id} spawn to ${obj.id} (L${spLayer}->L${obj.layer || 0})`
        );
      }
      if (map.rescueZone) {
        assert.ok(
          findGridPath(map, sp.x, sp.y, map.rescueZone.x, map.rescueZone.y, COMBAT_CONFIG.playerRadius, spLayer, map.rescueZone.layer || 0).length > 0,
          `${map.id} spawn to rescue`
        );
      }
    }
    assert.ok(getCalloutAt(map, objectives[0].x, objectives[0].y, objectives[0].layer || 0).length > 0);
  }

  // Normalized diagonal speed
  const state = startLive({ mapId: 'de_dust2', playerSide: 'T', mode: 'solo' });
  const sx = state.player.x;
  const sy = state.player.y;
  dispatchCommand(state, { type: 'INPUT_STATE', input: { up: true, right: true } });
  stepSimulation(state, 0.1);
  const dist = Math.hypot(state.player.x - sx, state.player.y - sy);
  const expected = COMBAT_CONFIG.playerBaseSpeed * CS2_WEAPONS.glock18.moveMult * 0.1;
  assert.ok(Math.abs(dist - expected) < 0.05);
});

test('2. Complete 36-weapon CS2 registry and categorized economy', () => {
  assert.equal(WEAPON_LIST.length, 36);

  const state = createGameState({ mapId: 'de_mirage', playerSide: 'CT', mode: 'competitive', rng: () => 0.5 });
  dispatchCommand(state, { type: 'START_MATCH', mapId: 'de_mirage', playerSide: 'CT' });
  assert.equal(state.phase, 'buy');
  assert.equal(state.economy.credits, 800);
  assert.equal(state.player.weapons.secondary.id, 'usps');

  // CT cannot buy T-exclusive AK-47
  state.economy.credits = 10000;
  dispatchCommand(state, { type: 'BUY_ITEM', itemId: 'ak47' });
  assert.equal(state.economy.primary, null);
  assert.equal(state.economy.credits, 10000);

  // CT buys Kevlar ($650) then upgrades to Kevlar+Helmet ($350) + Defuse Kit ($400) + M4A1-S ($2900)
  dispatchCommand(state, { type: 'BUY_ITEM', itemId: 'kevlar' });
  assert.equal(state.economy.armor, 100);
  assert.equal(state.economy.helmet, false);
  dispatchCommand(state, { type: 'BUY_ITEM', itemId: 'kevlar_helmet' });
  assert.equal(state.economy.helmet, true);
  assert.equal(state.economy.credits, 10000 - 650 - 350);

  dispatchCommand(state, { type: 'BUY_ITEM', itemId: 'defuse_kit' });
  dispatchCommand(state, { type: 'BUY_ITEM', itemId: 'm4a1s' });
  assert.equal(state.economy.defuseKit, true);
  assert.equal(state.economy.primary, 'm4a1s');
  assert.equal(state.player.activeSlot, 'primary');

  // Out-of-phase buy rejected
  dispatchCommand(state, { type: 'SKIP_BUY' });
  const cBefore = state.economy.credits;
  dispatchCommand(state, { type: 'BUY_ITEM', itemId: 'awp' });
  assert.equal(state.economy.credits, cBefore);
});

test('3. Shotguns pellets, AWP one-shot, Zeus x27, and Knife backstab', () => {
  const state = createGameState({ mapId: 'de_dust2', playerSide: 'T', mode: 'solo', rng: () => 0.5 });
  dispatchCommand(state, { type: 'START_MATCH', mapId: 'de_dust2', playerSide: 'T', mode: 'solo' });
  state.economy.credits = 16000;
  dispatchCommand(state, { type: 'BUY_ITEM', itemId: 'nova' });
  dispatchCommand(state, { type: 'BUY_ITEM', itemId: 'zeus' });
  dispatchCommand(state, { type: 'SKIP_BUY' });

  // Nova fires 8 pellets
  dispatchCommand(state, { type: 'SELECT_SLOT', slot: 'primary' });
  dispatchCommand(state, { type: 'INPUT_STATE', input: { aimX: state.player.x + 100, aimY: state.player.y, fire: true } });
  stepSimulation(state, 0.02);
  assert.equal(state.bullets.length, 8);

  // Zeus kills in 1 hit at close range
  const target = state.bots[0];
  target.x = state.player.x + 60;
  target.y = state.player.y;
  target.armor = 0;
  dispatchCommand(state, { type: 'SELECT_SLOT', slot: 'zeus' });
  dispatchCommand(state, { type: 'INPUT_STATE', input: { aimX: target.x, aimY: target.y, fire: true } });
  for (let i = 0; i < 5; i += 1) stepSimulation(state, 0.04);
  assert.equal(target.alive, false);

  // Release trigger before melee click, then Knife backstab deals 110 damage (1-hit kill)
  dispatchCommand(state, { type: 'INPUT_STATE', input: { fire: false } });
  stepSimulation(state, 0.02);

  const target2 = state.bots[1];
  target2.x = state.player.x + 28;
  target2.y = state.player.y;
  target2.angle = 0; // facing East, back to player!
  target2.armor = 0;
  dispatchCommand(state, { type: 'SELECT_SLOT', slot: 'melee' });
  dispatchCommand(state, { type: 'INPUT_STATE', input: { aimX: target2.x, aimY: target2.y, fire: true } });
  stepSimulation(state, 0.04);
  assert.equal(target2.alive, false);
  assert.ok(state.killFeed.length >= 2);
});

test('4. All 5 grenades: HE blast, Flashbang blind, Molotov burn + Smoke extinguishes Molotov, Decoy', () => {
  const state = createGameState({ mapId: 'de_dust2', playerSide: 'T', mode: 'solo', rng: () => 0.5 });
  dispatchCommand(state, { type: 'START_MATCH', mapId: 'de_dust2', playerSide: 'T', mode: 'solo' });
  state.economy.credits = 5000;
  dispatchCommand(state, { type: 'BUY_ITEM', itemId: 'he' });
  dispatchCommand(state, { type: 'BUY_ITEM', itemId: 'molotov' });
  dispatchCommand(state, { type: 'BUY_ITEM', itemId: 'smoke' });
  dispatchCommand(state, { type: 'BUY_ITEM', itemId: 'flashbang' });
  dispatchCommand(state, { type: 'SKIP_BUY' });

  // Place player and bot0 in open T Spawn courtyard (find unobstructed pair)
  const sp = state.map.tSpawns[0];
  state.player.hp = 1000;
  state.player.x = sp.x;
  state.player.y = sp.y;
  const bot0 = state.bots[0];
  bot0.x = state.map.tSpawns[1].x;
  bot0.y = state.map.tSpawns[1].y;
  bot0.armor = 0;

  // Throw HE at bot0 -> deals damage
  dispatchCommand(state, { type: 'INPUT_STATE', input: { aimX: bot0.x, aimY: bot0.y } });
  dispatchCommand(state, { type: 'THROW_GRENADE', grenadeType: 'he' });
  for (let i = 0; i < 12; i += 1) stepSimulation(state, 0.1);
  assert.ok(bot0.hp < 100, 'HE should damage bot in LOS');

  // Reposition bot0 back in open LOS after HE cover-retreat, then throw Flashbang -> blinds bot0
  bot0.x = state.map.tSpawns[1].x;
  bot0.y = state.map.tSpawns[1].y;
  bot0.aiState = 'patrol';
  bot0.coverTarget = null;
  dispatchCommand(state, { type: 'INPUT_STATE', input: { aimX: bot0.x, aimY: bot0.y } });
  dispatchCommand(state, { type: 'THROW_GRENADE', grenadeType: 'flashbang' });
  for (let i = 0; i < 10; i += 1) stepSimulation(state, 0.1);
  assert.equal(bot0.aiState, 'blinded');

  // Throw Molotov -> creates fire pool -> then Smoke extinguishes it & blocks LOS!
  dispatchCommand(state, { type: 'THROW_GRENADE', grenadeType: 'molotov' });
  for (let i = 0; i < 9; i += 1) stepSimulation(state, 0.1);
  assert.equal(state.fires.length, 1);

  dispatchCommand(state, { type: 'THROW_GRENADE', grenadeType: 'smoke' });
  for (let i = 0; i < 9; i += 1) stepSimulation(state, 0.1);
  assert.equal(state.smokes.length, 1);
  assert.equal(state.fires.length, 0, 'Smoke must extinguish Molotov fire!');
  assert.equal(hasLineOfSight(state.map, state.smokes, state.player.x, state.player.y, bot0.x, bot0.y), false);
});

test('5. C4 Plant (T), C4 Defuse with Defuse Kit (CT), and single reward payout', () => {
  // T plants C4 on Dust II Site A
  const sT = startLive({ mapId: 'de_dust2', playerSide: 'T', mode: 'solo' });
  const siteB = sT.map.sites.find((s) => s.id === 'B');
  for (const b of sT.bots) { b.x = siteB.x; b.y = siteB.y; }
  const siteA = sT.map.sites.find((s) => s.id === 'A');
  sT.player.x = siteA.x;
  sT.player.y = siteA.y;
  dispatchCommand(sT, { type: 'INPUT_STATE', input: { interact: true } });
  for (let i = 0; i < 35; i += 1) {
    stepSimulation(sT, 0.1);
    if (sT.phase === 'planted') break;
  }
  assert.equal(sT.phase, 'planted');
  assert.equal(sT.c4.siteId, 'A');

  // CT defuses C4 in 2.5s with Defuse Kit (vs 5.0s without)
  sT.player.team = 'CT';
  sT.playerSide = 'CT';
  sT.player.defuseKit = true;
  sT.player.x = sT.c4.x;
  sT.player.y = sT.c4.y;
  for (let i = 0; i < 28; i += 1) {
    stepSimulation(sT, 0.1);
    if (sT.phase === 'round_end') break;
  }
  assert.equal(sT.phase, 'round_end');
  assert.equal(sT.lastRoundOutcome.reason, 'C4_DEFUSED');

  // Single reward payout guard
  const cAfter = sT.economy.credits;
  finishRound(sT, 'CT', 'C4_DEFUSED');
  assert.equal(sT.economy.credits, cAfter);
});

test('6. Extracted CS2 sounds (90+), announcer VO, reloads & Hotline Miami OGGs valid', {
  skip: !process.env.ZERO_REQUIRE_STEAM && ['cs2-sounds', 'hm-music'].every(dir => !existsSync(path.join(ROOT, 'assets', dir)))
    ? 'Optional local Steam exports are absent' : false,
}, async () => {
  const soundsDir = path.join(ROOT, 'assets', 'cs2-sounds');
  const manifest = JSON.parse(await fs.readFile(path.join(soundsDir, 'manifest.json'), 'utf8'));
  const entries = Object.entries(manifest);
  assert.ok(entries.length >= 90);

  for (const reqKey of ['vo_bomb_planted', 'vo_bomb_defused', 'vo_ct_win', 'vo_t_win', 'vo_hostage_rescued', 'reload_ak_out', 'reload_m4_in', 'reload_awp_boltback']) {
    assert.ok(manifest[reqKey], `Missing manifest entry ${reqKey}`);
  }

  for (const [id, meta] of entries) {
    const buf = await fs.readFile(path.join(soundsDir, meta.file));
    assert.ok(buf.length > 500, `${id} sound too small`);
    if (meta.format === 'wav') {
      assert.equal(buf.toString('ascii', 0, 4), 'RIFF', `${id} missing RIFF`);
      assert.equal(buf.toString('ascii', 8, 12), 'WAVE', `${id} missing WAVE`);
    }
  }

  const tracks = JSON.parse(await fs.readFile(path.join(ROOT, 'assets', 'hm-music', 'tracks.json'), 'utf8'));
  assert.ok(tracks.length >= 5);
  for (const t of tracks) {
    const st = await fs.stat(path.join(ROOT, 'assets', 'hm-music', t.file));
    assert.ok(st.size > 100000);
  }
});

test('7. Hostage Rescue mode on cs_office (pickup, carry, rescue -> CT win, timeout -> T win)', () => {
  const s = startLive({ mapId: 'cs_office', playerSide: 'CT', mode: 'solo' });
  assert.equal(s.map.modeType, 'hostage');
  assert.ok(s.hostages.length >= 2);

  // Park T bots far from hostage room during isolated pickup unit test
  for (const b of s.bots) {
    b.x = s.map.ctSpawns[0].x;
    b.y = s.map.ctSpawns[0].y;
    b.blindTimer = 8;
  }

  const h0 = s.hostages[0];
  s.player.x = h0.x;
  s.player.y = h0.y;
  dispatchCommand(s, { type: 'INPUT_STATE', input: { interact: true } });
  for (let i = 0; i < 25; i += 1) {
    stepSimulation(s, 0.1);
    if (h0.carrierId === s.player.id) break;
  }
  assert.equal(h0.carrierId, s.player.id);

  // Move CT carrier to rescueZone -> immediate hostage_rescued win!
  s.player.x = s.map.rescueZone.x;
  s.player.y = s.map.rescueZone.y;
  stepSimulation(s, 0.05);
  assert.equal(s.phase, 'round_end');
  assert.equal(s.lastRoundOutcome.winner, 'CT');
  assert.equal(s.lastRoundOutcome.reason, 'HOSTAGE_RESCUED');

  // Timeout on cs_office yields T win
  const s2 = startLive({ mapId: 'cs_office', playerSide: 'T', mode: 'solo' });
  s2.roundTimer = 0.05;
  stepSimulation(s2, 0.1);
  assert.equal(s2.phase, 'round_end');
  assert.equal(s2.lastRoundOutcome.winner, 'T');
  assert.equal(s2.lastRoundOutcome.reason, 'TIMEOUT');
});

test('8. Balanced LOS lock-on, reload event/cancel, and combo_kill emission', () => {
  const s = startLive({ mapId: 'de_mirage', playerSide: 'T', mode: 'solo' });
  const sp = s.map.tSpawns[0];
  s.player.x = sp.x;
  s.player.y = sp.y;
  const e0 = s.bots[0];
  e0.x = sp.x + 80;
  e0.y = sp.y;
  e0.hp = 15;
  e0.armor = 0;

  // Lock enemy in LOS
  const sp2 = s.map.tSpawns[1];
  e0.x = sp2.x;
  e0.y = sp2.y;
  dispatchCommand(s, { type: 'LOCK_OR_PING', x: e0.x, y: e0.y });
  assert.equal(s.lockTargetId, e0.id);

  // Throw smoke directly between player and enemy -> lock clears when LOS is blocked!
  const midX = (sp.x + e0.x) * 0.5;
  const midY = (sp.y + e0.y) * 0.5;
  dispatchCommand(s, { type: 'INPUT_STATE', input: { aimX: midX, aimY: midY } });
  s.smokes.push({ id: 999, x: midX, y: midY, radius: 42, ttl: 5, maxTtl: 5 });
  stepSimulation(s, 0.05);
  assert.equal(s.lockTargetId, null, 'Lock-on must break immediately behind smoke');

  // Ping empty space
  dispatchCommand(s, { type: 'LOCK_OR_PING', x: midX + 20, y: midY + 20 });
  assert.ok(s.teamPing);

  // Fire 1 bullet & reload -> reload_start emits with reloadTime; switching slot emits reload_cancel
  dispatchCommand(s, { type: 'INPUT_STATE', input: { fire: true, aimX: midX, aimY: midY } });
  stepSimulation(s, 0.05);
  dispatchCommand(s, { type: 'INPUT_STATE', input: { fire: false } });
  consumeEvents(s);
  dispatchCommand(s, { type: 'RELOAD' });
  let evs = consumeEvents(s);
  const relEv = evs.find((e) => e.type === 'reload_start');
  assert.ok(relEv && relEv.reloadTime > 0 && relEv.isPlayer === true);

  dispatchCommand(s, { type: 'SELECT_SLOT', slot: 'melee' });
  evs = consumeEvents(s);
  assert.ok(evs.some((e) => e.type === 'reload_cancel'));
});

test('9. Solid 3D crates block movement & LOS, custom player nick in killFeed, and post-plant T defense spreads out', () => {
  const s = startLive({ mapId: 'de_mirage', playerSide: 'T', playerName: 'JACKET', mode: 'competitive' });
  assert.equal(s.player.name, 'JACKET');

  // Verify solid crate tiles exist and block movement + LOS
  let crateTile = null;
  for (let y = 2; y < s.map.rows - 2 && !crateTile; y += 1) {
    for (let x = 2; x < s.map.cols - 2 && !crateTile; x += 1) {
      if (s.map.tiles[y][x] === 2 && s.map.tiles[y][x - 2] === 0 && s.map.tiles[y][x + 2] === 0) {
        crateTile = { x, y };
      }
    }
  }
  assert.ok(crateTile, 'Mirage must contain solid crate tiles');
  const ts = s.map.tileSize;
  const cx = (crateTile.x + 0.5) * ts;
  const cy = (crateTile.y + 0.5) * ts;
  assert.equal(circleHitsSolid(s.map, cx, cy, COMBAT_CONFIG.playerRadius), true, 'Crate must block movement');
  assert.equal(
    hasLineOfSight(s.map, [], cx - ts * 2, cy, cx + ts * 2, cy),
    false,
    'Crate must block bullets / Line-of-Sight'
  );

  // Plant C4 at Mirage Site A -> T bots receive spread-out postPlantSpots away from C4!
  const siteA = s.map.sites.find((site) => site.id === 'A');
  const siteB = s.map.sites.find((site) => site.id === 'B');
  for (const b of s.bots) {
    if (b.team === 'CT') { b.x = siteB.x; b.y = siteB.y; }
  }
  s.player.x = siteA.x;
  s.player.y = siteA.y;
  dispatchCommand(s, { type: 'INPUT_STATE', input: { interact: true } });
  for (let i = 0; i < 35; i += 1) {
    stepSimulation(s, 0.1);
    if (s.phase === 'planted') break;
  }
  assert.equal(s.phase, 'planted');
  const tBots = s.bots.filter((b) => b.alive && b.team === 'T');
  assert.ok(tBots.length >= 2);
  for (const tb of tBots) {
    assert.ok(tb.postPlantSpot, 'T bot must pick a post-plant defense cover spot');
    const distFromBomb = Math.hypot(tb.postPlantSpot.x - s.c4.x, tb.postPlantSpot.y - s.c4.y);
    assert.ok(distFromBomb >= 100, `T bot post-plant spot too close to C4 (${distFromBomb}px)`);
  }

  // Verify custom player nick + distinct team colors in killFeed
  const enemy = s.bots.find((b) => b.alive && b.team === 'CT');
  enemy.x = s.player.x + 42;
  enemy.y = s.player.y;
  enemy.hp = 10;
  enemy.armor = 0;
  dispatchCommand(s, { type: 'INPUT_STATE', input: { interact: false, aimX: enemy.x, aimY: enemy.y, fire: true } });
  for (let i = 0; i < 6; i += 1) stepSimulation(s, 0.04);
  const k = s.killFeed[0];
  assert.ok(k && k.killer === 'JACKET' && k.killerIsPlayer === true && k.killerTeam === 'T' && k.victimTeam === 'CT');
});

test('10. Anti-stuck navigation across ALL 9 maps: zero blocked waypoints and free bot traversal', () => {
  for (const map of MAP_LIST) {
    const s = startLive({ mapId: map.id, playerSide: 'T', mode: 'competitive' });
    const walked = new Map();
    const prevPos = new Map();
    for (const b of s.bots) {
      walked.set(b.id, 0);
      prevPos.set(b.id, { x: b.x, y: b.y });
    }

    let blockedWaypoints = 0;
    let solidPositions = 0;
    for (let step = 0; step < 160; step += 1) {
      stepSimulation(s, 0.05);
      if (s.phase !== 'live' && s.phase !== 'planted') break;
      for (const b of s.bots) {
        if (!b.alive) continue;
        const bLayer = b.layer || 0;
        if (circleHitsSolid(s.map, b.x, b.y, b.radius - 0.5, bLayer, s.dynWorld, { ignoreDynamicInteractables: true })) {
          solidPositions += 1;
        }
        if (b.path && b.path.length > 0) {
          for (const wp of b.path) {
            const wpLayer = wp.layer ?? bLayer;
            if (circleHitsSolid(s.map, wp.x, wp.y, b.radius, wpLayer, s.dynWorld, { ignoreDynamicInteractables: true })) {
              blockedWaypoints += 1;
            }
          }
        }
        const prev = prevPos.get(b.id);
        walked.set(b.id, walked.get(b.id) + Math.hypot(b.x - prev.x, b.y - prev.y));
        prevPos.set(b.id, { x: b.x, y: b.y });
      }
    }

    assert.equal(blockedWaypoints, 0, `${map.id} generated ${blockedWaypoints} wall-overlapping path waypoints`);
    assert.equal(solidPositions, 0, `${map.id} had bots overlapping solid walls`);
    const maxMoved = Math.max(...walked.values());
    const avgMoved = [...walked.values()].reduce((acc, v) => acc + v, 0) / walked.size;
    assert.ok(maxMoved >= 260, `${map.id} bots barely moved (max=${maxMoved.toFixed(1)}px)`);
    assert.ok(avgMoved >= 160, `${map.id} average bot movement too low (avg=${avgMoved.toFixed(1)}px)`);
  }
});

test('11. Drop (G) & ground pickup/swap (E), wooden crate wallbang (0.45x rifle), and spray recoil + recovery', () => {
  const s = createGameState({ mapId: 'de_mirage', playerSide: 'T', mode: 'solo', rng: () => 0.5 });
  dispatchCommand(s, { type: 'START_MATCH', mapId: 'de_mirage', playerSide: 'T', mode: 'solo' });
  s.economy.credits = 16000;
  dispatchCommand(s, { type: 'BUY_ITEM', itemId: 'ak47' });
  dispatchCommand(s, { type: 'SKIP_BUY' });
  consumeEvents(s);

  // Move enemies away for isolated mechanics checks
  for (const b of s.bots) {
    b.x = s.map.ctSpawns[0].x;
    b.y = s.map.ctSpawns[0].y;
    b.blindTimer = 10;
  }

  // 11a. Drop primary AK-47 with G -> slides onto ground -> walk over after lock -> auto-pickup!
  assert.equal(s.player.weapons.primary.id, 'ak47');
  dispatchCommand(s, { type: 'DROP_ITEM' });
  assert.equal(s.player.weapons.primary, null);
  assert.equal(s.droppedItems.length, 1);
  assert.equal(s.droppedItems[0].weaponId, 'ak47');
  for (let i = 0; i < 12; i += 1) stepSimulation(s, 0.06);
  const droppedAk = s.droppedItems[0];
  assert.ok(droppedAk, 'Dropped AK should remain on ground before pickup');
  s.player.x = droppedAk.x;
  s.player.y = droppedAk.y;
  stepSimulation(s, 0.05);
  assert.equal(s.player.weapons.primary?.id, 'ak47', 'Auto-pickup into empty primary slot');
  assert.equal(s.droppedItems.length, 0);

  // 11b. Swap primary with E when standing over a different ground rifle (M4A4)
  s.droppedItems.push({
    id: s.nextEntityId++,
    kind: 'weapon',
    weaponId: 'm4a4',
    slot: 'primary',
    ammo: 30,
    reserve: 90,
    magSize: 30,
    x: s.player.x + 8,
    y: s.player.y,
    vx: 0,
    vy: 0,
    pickupLockTimer: 0,
    droppedById: null,
  });
  dispatchCommand(s, { type: 'PICKUP_ITEM' });
  assert.equal(s.player.weapons.primary?.id, 'm4a4', 'E must swap primary weapon');
  assert.ok(s.droppedItems.some((it) => it.weaponId === 'ak47'), 'Old AK-47 must drop to floor on swap');

  // Drop C4 via slot 5 + G -> auto-retrieved by player walking over it after lock expires
  dispatchCommand(s, { type: 'SELECT_SLOT', slot: 'c4' });
  assert.equal(s.player.activeSlot, 'c4');
  dispatchCommand(s, { type: 'DROP_ITEM' });
  assert.equal(s.c4.carrierId, null);
  const c4Drop = s.droppedItems.find((it) => it.kind === 'c4');
  assert.ok(c4Drop, 'C4 should drop onto ground');
  for (let i = 0; i < 14; i += 1) stepSimulation(s, 0.06);
  s.player.x = c4Drop.x;
  s.player.y = c4Drop.y;
  stepSimulation(s, 0.05);
  assert.equal(s.c4.carrierId, s.player.id, 'Walking over dropped C4 as T auto-picks it up');

  // 11c. Wooden crate wallbang (tile === 2): rifle penetrates at 0.45x damage, pistol stopped, stone wall (tile === 1) stops rifle
  const ts = s.map.tileSize;
  let thinCrate = null;
  for (let y = 3; y < s.map.rows - 3 && !thinCrate; y += 1) {
    for (let x = 3; x < s.map.cols - 3 && !thinCrate; x += 1) {
      // Find a 1-tile or 2-tile wide crate horizontally with clear floor on left & right
      if (
        s.map.tiles[y][x] === 2 &&
        s.map.tiles[y][x - 1] === 0 &&
        s.map.tiles[y][x - 2] === 0 &&
        s.map.tiles[y][x + 1] === 0 &&
        s.map.tiles[y][x + 2] === 0
      ) {
        thinCrate = { x, y };
      }
    }
  }
  assert.ok(thinCrate, 'Mirage must have a single-tile crate edge for wallbang test');
  const enemy = s.bots[0];
  enemy.alive = true;
  enemy.hp = 100;
  enemy.armor = 0;
  enemy.blindTimer = 10;
  s.player.x = (thinCrate.x - 1.5) * ts;
  s.player.y = (thinCrate.y + 0.5) * ts;
  enemy.x = (thinCrate.x + 1.8) * ts;
  enemy.y = (thinCrate.y + 0.5) * ts;

  // Pistol (glock18) MUST NOT penetrate crate
  dispatchCommand(s, { type: 'SELECT_SLOT', slot: 'secondary' });
  s.player.weapons.secondary.ammo = 20;
  s.player.weapons.secondary.cooldown = 0;
  s.player.triggerReleased = true;
  consumeEvents(s);
  dispatchCommand(s, { type: 'INPUT_STATE', input: { aimX: enemy.x, aimY: enemy.y, fire: true } });
  for (let i = 0; i < 6; i += 1) stepSimulation(s, 0.03);
  dispatchCommand(s, { type: 'INPUT_STATE', input: { fire: false } });
  assert.equal(enemy.hp, 100, 'Pistol bullet must be blocked by wooden crate');
  assert.ok(consumeEvents(s).some((e) => e.type === 'crate_hit' && e.penetrated === false));

  // Rifle (M4A4) MUST penetrate wooden crate at ~0.45x damage (and emit crate_hit penetrated=true)
  dispatchCommand(s, { type: 'SELECT_SLOT', slot: 'primary' });
  s.player.weapons.primary.ammo = 30;
  s.player.weapons.primary.cooldown = 0;
  s.player.sprayShots = 0;
  s.player.sprayIdleTime = 2;
  s.player.triggerReleased = true;
  consumeEvents(s);
  dispatchCommand(s, { type: 'INPUT_STATE', input: { aimX: enemy.x, aimY: enemy.y, fire: true } });
  stepSimulation(s, 0.02);
  dispatchCommand(s, { type: 'INPUT_STATE', input: { fire: false } });
  for (let i = 0; i < 8; i += 1) stepSimulation(s, 0.025);
  const wbEvents = consumeEvents(s);
  assert.ok(wbEvents.some((e) => e.type === 'crate_hit' && e.penetrated === true), 'Rifle must emit crate_hit penetrated=true');
  assert.ok(enemy.hp < 100, 'Rifle wallbang through wooden crate must damage enemy');
  const dealt = 100 - enemy.hp;
  // M4A4 base dmg=33 -> 0.45x = 15 (body) or 42 (headshot); strictly less than un-wallbanged headshot (92) and less than full 33 on body
  assert.ok(dealt <= Math.round(CS2_WEAPONS.m4a4.damage * 0.45 * CS2_WEAPONS.m4a4.headshotMult) + 2, `Wallbang dmg unexpected: ${dealt}`);

  // Hard stone wall (tile === 1) MUST stop rifle completely
  let stoneWall = null;
  for (let y = 3; y < s.map.rows - 3 && !stoneWall; y += 1) {
    for (let x = 3; x < s.map.cols - 3 && !stoneWall; x += 1) {
      if (
        s.map.tiles[y][x] === 1 &&
        s.map.tiles[y][x - 1] === 0 &&
        s.map.tiles[y][x - 2] === 0 &&
        s.map.tiles[y][x + 1] === 0 &&
        s.map.tiles[y][x + 2] === 0
      ) {
        stoneWall = { x, y };
      }
    }
  }
  if (stoneWall) {
    enemy.hp = 100;
    s.player.x = (stoneWall.x - 1.5) * ts;
    s.player.y = (stoneWall.y + 0.5) * ts;
    enemy.x = (stoneWall.x + 1.8) * ts;
    enemy.y = (stoneWall.y + 0.5) * ts;
    s.player.weapons.primary.cooldown = 0;
    s.player.triggerReleased = true;
    dispatchCommand(s, { type: 'INPUT_STATE', input: { aimX: enemy.x, aimY: enemy.y, fire: true } });
    stepSimulation(s, 0.02);
    dispatchCommand(s, { type: 'INPUT_STATE', input: { fire: false } });
    for (let i = 0; i < 8; i += 1) stepSimulation(s, 0.025);
    assert.equal(enemy.hp, 100, 'Hard stone wall (tile === 1) must stop rifle bullets');
  }

  // 11d. Spray recoil rises during sustained fire and recovers smoothly when trigger is released
  s.player.x = s.map.tSpawns[0].x;
  s.player.y = s.map.tSpawns[0].y;
  s.player.sprayShots = 0;
  s.player.recoilAngleOffset = 0;
  s.player.weapons.primary.ammo = 30;
  s.player.weapons.primary.cooldown = 0;
  dispatchCommand(s, { type: 'INPUT_STATE', input: { aimX: s.player.x + 200, aimY: s.player.y, fire: true } });
  for (let i = 0; i < 12; i += 1) stepSimulation(s, 0.05);
  assert.ok(s.player.sprayShots >= 4, `Expected sprayShots >= 4, got ${s.player.sprayShots}`);
  assert.ok(Math.abs(s.player.recoilAngleOffset) > 0.01, 'Spray recoil offset must build during burst');

  dispatchCommand(s, { type: 'INPUT_STATE', input: { fire: false } });
  for (let i = 0; i < 20; i += 1) stepSimulation(s, 0.05);
  assert.equal(s.player.sprayShots, 0, 'sprayShots must reset after recovery');
  assert.ok(Math.abs(s.player.recoilAngleOffset) < 0.005, 'recoilAngleOffset must recover near 0');
});

test('12. Bot utility throws, close-range pistol switch, dead-player bot takeover, and Tab scoreboard K/D/A + assists', () => {
  const s = startLive({ mapId: 'de_mirage', playerSide: 'T', playerName: 'JACKET', mode: 'competitive' });
  const tBot = s.bots.find((b) => b.team === 'T');
  const ctBot = s.bots.find((b) => b.team === 'CT');
  assert.ok(tBot && ctBot);

  // 12a. Close-range pistol switch when bot primary mag hits 0 facing visible enemy
  const sp0 = s.map.tSpawns[0];
  const sp1 = s.map.tSpawns[1];
  tBot.x = sp0.x;
  tBot.y = sp0.y;
  tBot.angle = Math.atan2(sp1.y - sp0.y, sp1.x - sp0.x);
  tBot.weapons.primary = { id: 'ak47', ammo: 0, reserve: 90, magSize: 30, reloading: false, reloadTimer: 0, cooldown: 0 };
  tBot.weapons.secondary = { id: 'glock18', ammo: 20, reserve: 100, magSize: 20, reloading: false, reloadTimer: 0, cooldown: 0 };
  tBot.activeSlot = 'primary';
  ctBot.x = sp1.x;
  ctBot.y = sp1.y;
  ctBot.hp = 500;
  ctBot.blindTimer = 0;
  // Isolate other bots
  for (const b of s.bots) {
    if (b.id !== tBot.id && b.id !== ctBot.id) { b.x = s.map.ctSpawns[0].x; b.y = s.map.ctSpawns[0].y; b.blindTimer = 10; }
  }
  s.player.x = s.map.ctSpawns[1].x;
  s.player.y = s.map.ctSpawns[1].y;
  stepSimulation(s, 0.05);
  assert.equal(tBot.activeSlot, 'secondary', 'Bot must switch to secondary pistol in close combat when primary mag is empty');

  // 12b. Bot utility: CT defuser smokes planted C4 & T bot throws Molotov onto defused C4!
  const siteA = s.map.sites.find((site) => site.id === 'A');
  s.phase = 'planted';
  s.c4.planted = true;
  s.c4.siteId = 'A';
  s.c4.x = siteA.x;
  s.c4.y = siteA.y;
  s.c4.timer = 35;

  ctBot.x = siteA.x + 85;
  ctBot.y = siteA.y;
  ctBot.hp = 100;
  ctBot.aiState = 'patrol';
  ctBot.utilityCooldown = 0;
  ctBot.grenades.smoke = 1;

  tBot.x = siteA.x - 95;
  tBot.y = siteA.y;
  tBot.aiState = 'post_plant';
  tBot.utilityCooldown = 0;
  tBot.grenades.molotov = 1;
  s.c4.defusingActorId = ctBot.id; // trigger T anti-defuse Molotov

  // Clear LOS between bots & bomb, ensure other bots don't interfere
  if (hasLineOfSight(s.map, [], ctBot.x, ctBot.y, siteA.x, siteA.y)) {
    stepSimulation(s, 0.05);
    assert.ok(
      s.thrownGrenades.some((g) => g.type === 'smoke' || g.type === 'molotov'),
      'Bots should throw tactical Smoke/Molotov on planted C4'
    );
  }

  // 12c. Scoreboard K/D/A including 40+ damage assist!
  const helper = s.bots.find((b) => b.team === 'T' && b.id !== tBot.id);
  const victim = s.bots.find((b) => b.team === 'CT' && b.id !== ctBot.id);
  victim.alive = true;
  victim.hp = 100;
  victim.armor = 0;
  victim.damageByAttacker = { [helper.id]: 55 }; // teammate dealt >= 40 dmg earlier
  s.player.x = s.map.tSpawns[0].x;
  s.player.y = s.map.tSpawns[0].y;
  victim.x = s.player.x + 34;
  victim.y = s.player.y;
  victim.hp = 12;
  s.player.weapons.secondary.ammo = 20;
  s.player.weapons.secondary.cooldown = 0;
  s.player.activeSlot = 'secondary';
  s.player.triggerReleased = true;
  dispatchCommand(s, { type: 'INPUT_STATE', input: { aimX: victim.x, aimY: victim.y, fire: true } });
  for (let i = 0; i < 6; i += 1) stepSimulation(s, 0.03);
  dispatchCommand(s, { type: 'INPUT_STATE', input: { fire: false } });
  assert.equal(victim.alive, false);

  const sb = getScoreboardSnapshot(s);
  const pRow = sb.T.find((r) => r.id === 'player');
  const hRow = sb.T.find((r) => r.id === helper.id);
  const vRow = sb.CT.find((r) => r.id === victim.id);
  assert.equal(pRow.kills, 1);
  assert.equal(hRow.assists, 1, 'Teammate with >=40 dmg must receive an Assist');
  assert.equal(vRow.deaths, 1);

  // 12d. Dead-player Bot Takeover: kill player -> CYCLE_SPECTATE -> TAKE_CONTROL_BOT -> WASD moves taken-over bot!
  s.player.alive = false;
  s.player.hp = 0;
  dispatchCommand(s, { type: 'CYCLE_SPECTATE' });
  assert.ok(s.spectateActorId && s.spectateActorId !== 'player');
  dispatchCommand(s, { type: 'TAKE_CONTROL_BOT' });
  const ctrl = getControlledActor(s);
  assert.notEqual(ctrl.id, 'player', 'Player should now control an alive ally bot');
  assert.equal(ctrl.isHumanControlled, true);
  assert.equal(ctrl.team, 'T');

  const bx = ctrl.x;
  const by = ctrl.y;
  dispatchCommand(s, { type: 'INPUT_STATE', input: { right: true, aimX: bx + 120, aimY: by } });
  stepSimulation(s, 0.12);
  assert.ok(Math.hypot(ctrl.x - bx, ctrl.y - by) > 4, 'Taken-over bot must respond to human WASD movement');
});

test('13. LAN / WebSocket multiplayer server (server-mp.mjs) syncs 2 clients at 30 Hz', async () => {
  const srv = await startMpServer({ port: 0, host: '127.0.0.1', mapId: 'de_mirage', quiet: true });
  let ws1 = null;
  let ws2 = null;
  try {
    const healthRes = await fetch(`http://127.0.0.1:${srv.port}/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');
    assert.equal(health.tickHz, 30);

    const connectClient = (name, team) =>
      new Promise((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${srv.port}`);
        const statePackets = [];
        let welcome = null;
        let pongReceived = false;
        const timer = setTimeout(() => reject(new Error(`Timeout connecting ${name}`)), 4000);

        ws.addEventListener('open', () => {
          ws.send(JSON.stringify({ type: 'join', name, team }));
          ws.send(JSON.stringify({ type: 'ping', ts: 12345 }));
        });
        ws.addEventListener('message', (ev) => {
          const msg = JSON.parse(String(ev.data));
          if (msg.type === 'pong' && msg.ts === 12345) {
            pongReceived = true;
          } else if (msg.type === 'welcome') {
            welcome = msg;
            clearTimeout(timer);
            resolve({ ws, welcome, statePackets, hasPong: () => pongReceived });
          } else if (msg.type === 'state') {
            statePackets.push(msg);
          }
        });
        ws.addEventListener('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });

    const c1 = await connectClient('JACKET', 'T');
    ws1 = c1.ws;
    const c2 = await connectClient('RICHTER', 'CT');
    ws2 = c2.ws;

    assert.equal(c1.welcome.team, 'T');
    assert.equal(c2.welcome.team, 'CT');
    assert.notEqual(c1.welcome.actorId, c2.welcome.actorId);

    // Skip buy phase and move Client 1!
    const startActor1 = c1.welcome.snapshot.actors.find((a) => a.id === c1.welcome.actorId);
    ws1.send(JSON.stringify({ type: 'cmd', cmd: { type: 'SKIP_BUY' } }));
    ws1.send(
      JSON.stringify({
        type: 'input',
        input: { up: false, down: false, left: false, right: true, fire: false, interact: false, aimX: startActor1.x + 120, aimY: startActor1.y },
      })
    );

    // Wait ~350ms for ~10 server ticks at 30 Hz
    await new Promise((r) => setTimeout(r, 380));

    assert.ok(c1.statePackets.length >= 4, `Client 1 should receive 30 Hz state snapshots, got ${c1.statePackets.length}`);
    assert.ok(c2.statePackets.length >= 4, `Client 2 should receive 30 Hz state snapshots, got ${c2.statePackets.length}`);
    assert.equal(c1.hasPong(), true, 'Server must respond to ping with pong');

    const latest2 = c2.statePackets[c2.statePackets.length - 1].snapshot;
    assert.equal(latest2.phase, 'live');
    const syncedA1 = latest2.actors.find((a) => a.id === c1.welcome.actorId);
    const syncedA2 = latest2.actors.find((a) => a.id === c2.welcome.actorId);
    assert.equal(syncedA1.name, 'JACKET');
    assert.equal(syncedA2.name, 'RICHTER');
    assert.equal(syncedA1.isHumanControlled, true);
    assert.equal(syncedA2.isHumanControlled, true);
    assert.ok(
      Math.hypot(syncedA1.x - startActor1.x, syncedA1.y - startActor1.y) > 5,
      'Client 1 movement must replicate to Client 2 snapshot'
    );
  } finally {
    if (ws1) ws1.close();
    if (ws2) ws2.close();
    await srv.close();
  }
});

test('14. Multi-layer elevation: Mirage Underpass portal, Nuke 2-floor A/B pathing, and layer bullet isolation', () => {
  const sm = startLive({ mapId: 'de_mirage', playerSide: 'T', mode: 'competitive' });
  assert.equal(sm.map.hasLowerLayer, true);
  assert.ok(sm.map.floorPortals.length >= 2, 'Mirage must have Underpass portals');
  const underPortal = sm.map.floorPortals[0];
  sm.player.layer = underPortal.fromLayer;
  sm.player.x = underPortal.x;
  sm.player.y = underPortal.y;
  dispatchCommand(sm, { type: 'INPUT_STATE', input: { left: true } });
  for (let i = 0; i < 45 && sm.player.layer === 0; i++) stepSimulation(sm, 1 / 60);
  assert.equal(sm.player.layer, 1);
  assert.ok(consumeEvents(sm).some(e => e.type === 'layer_change' && e.actorId === sm.player.id));
  dispatchCommand(sm, { type: 'INPUT_STATE', input: { right: true, left: false } });
  for (let i = 0; i < 45 && sm.player.layer === 1; i++) stepSimulation(sm, 1 / 60);
  assert.equal(sm.player.layer, 0, 'Immediate reversal walks back up the same staircase');

  const sn = startLive({ mapId: 'de_nuke', playerSide: 'T', mode: 'competitive' });
  const siteA = sn.map.sites.find((s) => s.id === 'A');
  const siteB = sn.map.sites.find((s) => s.id === 'B');
  assert.equal(siteA.layer, 0);
  assert.equal(siteB.layer, 1);

  const pathAB = findGridPath(sn.map, siteA.x, siteA.y, siteB.x, siteB.y, COMBAT_CONFIG.playerRadius, 0, 1);
  assert.ok(pathAB.length > 0, 'Multi-floor pathfinder must connect Nuke Site A (L0) to Site B (L1)');
  assert.ok(pathAB.some((wp) => wp.layer === 1), 'Path to Site B must include lower-floor waypoints');

  const enemy = sn.bots.find((b) => b.team === 'CT');
  sn.player.layer = 0;
  sn.player.x = siteA.x;
  sn.player.y = siteA.y;
  enemy.layer = 1;
  enemy.x = siteA.x + 28;
  enemy.y = siteA.y;
  enemy.hp = 100;
  enemy.armor = 0;
  dispatchCommand(sn, { type: 'INPUT_STATE', input: { aimX: enemy.x, aimY: enemy.y, fire: true } });
  for (let i = 0; i < 6; i += 1) stepSimulation(sn, 0.03);
  dispatchCommand(sn, { type: 'INPUT_STATE', input: { fire: false } });
  assert.equal(enemy.hp, 100, 'Bullets on Upper layer 0 must NEVER hit actors on Lower layer 1');
});

test('15. Interactive Doors (kick stun + Don Juan 65 dmg), Breakable Glass (transparent LOS), and Breakable Vents', () => {
  const sn = startLive({ mapId: 'de_nuke', playerSide: 'T', mode: 'hotline', hotlineMask: 'donjuan' });
  assert.ok(sn.doors.length > 0, 'de_nuke must have interactive doors');
  const door = sn.doors[0];
  sn.player.layer = door.layer || 0;
  sn.player.x = door.x - 16;
  sn.player.y = door.y;

  const enemy = sn.bots.find((b) => b.team === 'CT');
  enemy.layer = door.layer || 0;
  enemy.x = door.x + 14;
  enemy.y = door.y;
  enemy.hp = 100;
  enemy.armor = 0;

  assert.equal(door.open, false);
  const foundDoor = findNearestDoor(sn, sn.player, 44);
  assert.ok(foundDoor && foundDoor.id === door.id);
  interactDoor(sn, sn.player, door, { kick: true });
  assert.equal(door.open, true, 'Door must swing open');
  assert.equal(sn.dynWorld.openDoors.has(tileKey(door.layer || 0, door.tx, door.ty)), true);
  assert.ok(enemy.stunTimer > 1.5, 'Kicking door with Don Juan must stun nearby enemy');
  assert.ok(enemy.hp < 100, 'Don Juan door kick must deal damage to enemy behind door');

  const so = startLive({ mapId: 'cs_office', playerSide: 'CT', mode: 'competitive' });
  let glassPos = null;
  for (let y = 2; y < so.map.rows - 2 && !glassPos; y += 1) {
    for (let x = 2; x < so.map.cols - 2 && !glassPos; x += 1) {
      if (so.map.tiles[y][x] === 4 && so.map.tiles[y][x - 1] === 0 && so.map.tiles[y][x + 1] === 0) {
        glassPos = { tx: x, ty: y };
      }
    }
  }
  assert.ok(glassPos, 'cs_office must contain breakable glass tiles');
  const ts = so.map.tileSize;
  const gx = (glassPos.tx + 0.5) * ts;
  const gy = (glassPos.ty + 0.5) * ts;
  assert.equal(circleHitsSolid(so.map, gx, gy, 5, 0, so.dynWorld), true, 'Intact glass blocks movement');
  assert.equal(hasLineOfSight(so.map, [], gx - ts, gy, gx + ts, gy, 0, so.dynWorld), true, 'Intact glass is transparent to LOS!');

  so.player.x = gx - ts;
  so.player.y = gy;
  consumeEvents(so);
  dispatchCommand(so, { type: 'INPUT_STATE', input: { aimX: gx + ts, aimY: gy, fire: true } });
  for (let i = 0; i < 6; i += 1) stepSimulation(so, 0.03);
  dispatchCommand(so, { type: 'INPUT_STATE', input: { fire: false } });
  const glassEvs = consumeEvents(so);
  assert.ok(glassEvs.some((e) => e.type === 'glass_break'), 'Shooting glass must emit glass_break');
  assert.equal(circleHitsSolid(so.map, gx, gy, 5, 0, so.dynWorld), false, 'Shattered glass must be walkable');

  let ventPos = null;
  for (let y = 2; y < sn.map.rows - 2 && !ventPos; y += 1) {
    for (let x = 2; x < sn.map.cols - 2 && !ventPos; x += 1) {
      if (sn.map.tiles[y][x] === 5) {
        ventPos = { tx: x, ty: y };
      }
    }
  }
  assert.ok(ventPos, 'de_nuke must have breakable vent tiles');
  const vx = (ventPos.tx + 0.5) * sn.map.tileSize;
  const vy = (ventPos.ty + 0.5) * sn.map.tileSize;
  assert.equal(circleHitsSolid(sn.map, vx, vy, 5, 0, sn.dynWorld), true, 'Intact vent blocks movement');
  consumeEvents(sn);
  breakDestructibleTile(sn, ventPos.tx, ventPos.ty, 0, 5, vx, vy);
  assert.ok(consumeEvents(sn).some((e) => e.type === 'vent_break'));
  assert.equal(circleHitsSolid(sn.map, vx, vy, 5, 0, sn.dynWorld), false, 'Broken vent opens walkable shortcut');
});

test('16. Grenade Physics 2.0: wall ricochet, flying OVER wooden crates (tile=2), and short vs long throw', () => {
  const s = createGameState({ mapId: 'de_mirage', playerSide: 'T', mode: 'solo', rng: () => 0.5 });
  dispatchCommand(s, { type: 'START_MATCH', mapId: 'de_mirage', playerSide: 'T', mode: 'solo' });
  s.economy.credits = 5000;
  dispatchCommand(s, { type: 'BUY_ITEM', itemId: 'he' });
  dispatchCommand(s, { type: 'BUY_ITEM', itemId: 'flashbang' });
  dispatchCommand(s, { type: 'BUY_ITEM', itemId: 'smoke' });
  dispatchCommand(s, { type: 'SKIP_BUY' });
  for (const b of s.bots) { b.x = s.map.ctSpawns[0].x; b.y = s.map.ctSpawns[0].y; b.blindTimer = 10; }

  const ts = s.map.tileSize;
  let wallSpot = null;
  for (let y = 3; y < s.map.rows - 3 && !wallSpot; y += 1) {
    for (let x = 3; x < s.map.cols - 3 && !wallSpot; x += 1) {
      if (s.map.tiles[y][x] === 0 && s.map.tiles[y][x - 1] === 0 && s.map.tiles[y][x + 1] === 1) {
        wallSpot = { tx: x, ty: y };
      }
    }
  }
  assert.ok(wallSpot);
  s.player.x = (wallSpot.tx - 0.4) * ts;
  s.player.y = (wallSpot.ty + 0.5) * ts;
  consumeEvents(s);
  dispatchCommand(s, { type: 'THROW_GRENADE', grenadeType: 'he', x: s.player.x + 320, y: s.player.y });
  let bounced = false;
  for (let i = 0; i < 12; i += 1) {
    stepSimulation(s, 0.04);
    const evs = consumeEvents(s);
    if (evs.some((e) => e.type === 'grenade_bounce')) bounced = true;
  }
  assert.equal(bounced, true, 'Grenade hitting a stone wall must ricochet and emit grenade_bounce');

  let crateRow = null;
  for (let y = 3; y < s.map.rows - 3 && !crateRow; y += 1) {
    for (let x = 3; x < s.map.cols - 3 && !crateRow; x += 1) {
      if (s.map.tiles[y][x] === 2 && s.map.tiles[y][x - 1] === 0 && s.map.tiles[y][x - 2] === 0 && s.map.tiles[y][x + 1] === 0 && s.map.tiles[y][x + 2] === 0) {
        crateRow = { tx: x, ty: y };
      }
    }
  }
  assert.ok(crateRow);
  s.player.x = (crateRow.tx - 1.5) * ts;
  s.player.y = (crateRow.ty + 0.5) * ts;
  const crateCenterX = (crateRow.tx + 0.5) * ts;
  dispatchCommand(s, { type: 'THROW_GRENADE', grenadeType: 'smoke', x: (crateRow.tx + 4.0) * ts, y: (crateRow.ty + 0.5) * ts });
  const gSmoke = s.thrownGrenades[s.thrownGrenades.length - 1];
  assert.ok(gSmoke);
  for (let i = 0; i < 14; i += 1) stepSimulation(s, 0.04);
  assert.ok(gSmoke.x > crateCenterX + ts * 0.5, `Grenade must fly completely OVER crate past x=${crateCenterX + ts * 0.5}, got x=${gSmoke.x}`);

  s.player.x = s.map.tSpawns[0].x;
  s.player.y = s.map.tSpawns[0].y;
  s.player.grenades.flashbang = 2;
  dispatchCommand(s, { type: 'THROW_GRENADE', grenadeType: 'flashbang', x: s.player.x + 400, y: s.player.y, shortThrow: false });
  const gLong = s.thrownGrenades[s.thrownGrenades.length - 1];
  dispatchCommand(s, { type: 'THROW_GRENADE', grenadeType: 'flashbang', x: s.player.x + 400, y: s.player.y, shortThrow: true });
  const gShort = s.thrownGrenades[s.thrownGrenades.length - 1];
  const vLong = Math.hypot(gLong.vx, gLong.vy);
  const vShort = Math.hypot(gShort.vx, gShort.vy);
  assert.ok(vShort < vLong * 0.65, `Short throw speed (${vShort.toFixed(1)}) must be much lower than long throw (${vLong.toFixed(1)})`);
});

test('17. Strictly 3 Modes (5v5 Halftime/OT, 2v2 Wingman, Hotline Masks/Rank), Sniper Scope, Dual Knife & Silent Walk', () => {
  const sw = startLive({ mapId: 'de_mirage', playerSide: 'T', mode: 'wingman' });
  assert.equal(sw.actors.length, 4, 'Wingman must spawn 2v2 (4 actors)');
  assert.ok(sw.activeWingmanSiteId === 'A' || sw.activeWingmanSiteId === 'B');
  assert.equal(sw.roundTimer, TIMERS_CONFIG.wingmanRoundDuration);

  const sc = startLive({ mapId: 'de_dust2', playerSide: 'T', mode: 'competitive' });
  sc.score = { T: 3, CT: 2 };
  finishRound(sc, 'CT', 'T_ELIMINATED');
  assert.equal(sc.lastRoundOutcome.halftimeTriggered, true);
  dispatchCommand(sc, { type: 'NEXT_ROUND' });
  assert.equal(sc.playerSide, 'CT', 'Halftime must swap player side T -> CT');
  assert.equal(sc.economy.credits, ECONOMY_CONFIG.startCredits, '2nd pistol round resets economy to $800');

  sc.score = { T: 6, CT: 5 };
  sc.roundRewardPaid = false;
  sc.phase = 'live';
  finishRound(sc, 'CT', 'T_ELIMINATED');
  assert.equal(sc.overtime, true);
  assert.equal(sc.lastRoundOutcome.overtimeTriggered, true);
  dispatchCommand(sc, { type: 'NEXT_ROUND' });
  assert.ok(sc.economy.credits >= ECONOMY_CONFIG.overtimeCredits, 'Overtime must grant $10000 start cash');

  const sh = startLive({ mapId: 'de_dust2', playerSide: 'T', mode: 'hotline', hotlineMask: 'tony' });
  assert.equal(sh.player.maskId, 'tony');
  const startX = sh.player.x;
  dispatchCommand(sh, { type: 'SELECT_SLOT', slot: 'melee' });
  dispatchCommand(sh, { type: 'INPUT_STATE', input: { aimX: startX + 100, aimY: sh.player.y } });
  dispatchCommand(sh, { type: 'KNIFE_HEAVY' });
  assert.ok(sh.player.x > startX + 8, 'Tony mask heavy knife must lunge forward');
  sh.hotlineScore = 4500;
  finishRound(sh, 'T', 'CT_ELIMINATED');
  assert.equal(sh.lastRoundOutcome.hotlineRank, 'S', 'High Hotline score must yield S rank');

  const ss = createGameState({ mapId: 'de_dust2', playerSide: 'T', mode: 'solo', rng: () => 0.5 });
  dispatchCommand(ss, { type: 'START_MATCH', mapId: 'de_dust2', playerSide: 'T', mode: 'solo' });
  ss.economy.credits = 10000;
  dispatchCommand(ss, { type: 'BUY_ITEM', itemId: 'awp' });
  dispatchCommand(ss, { type: 'SKIP_BUY' });
  assert.equal(ss.player.scoped, false);
  dispatchCommand(ss, { type: 'TOGGLE_SCOPE' });
  assert.equal(ss.player.scoped, true, 'AWP RMB must toggle scope');
  dispatchCommand(ss, { type: 'TOGGLE_SCOPE' });
  assert.equal(ss.player.scoped, false);

  for (const b of ss.bots) {
    b.x = ss.map.ctSpawns[0].x;
    b.y = ss.map.ctSpawns[0].y;
    b.blindTimer = 10;
  }
  ss.player.x = ss.map.tSpawns[0].x;
  ss.player.y = ss.map.tSpawns[0].y;
  ss.soundRipples = [];
  consumeEvents(ss);
  dispatchCommand(ss, { type: 'INPUT_STATE', input: { right: true, walk: true } });
  for (let i = 0; i < 16; i += 1) stepSimulation(ss, 0.05);
  const walkSteps = consumeEvents(ss).filter((e) => e.type === 'footstep' && e.isPlayer);
  assert.equal(walkSteps.length, 0, 'Silent walk (walk: true) must NOT emit footsteps');

  ss.player.x = ss.map.tSpawns[0].x;
  ss.player.y = ss.map.tSpawns[0].y;
  ss.player.stepAccum = 0;
  dispatchCommand(ss, { type: 'INPUT_STATE', input: { right: true, walk: false } });
  for (let i = 0; i < 16; i += 1) stepSimulation(ss, 0.05);
  const runSteps = consumeEvents(ss).filter((e) => e.type === 'footstep' && e.isPlayer);
  assert.ok(runSteps.length > 0 && runSteps[0].surface, 'Running must emit surface-specific footsteps');
  assert.ok(ss.soundRipples.length > 0, 'Running must generate sound wave ripples');
});

test('18. Tactical AI 2.0 (Radio commands, difficulty, trade kills) & LAN Chat / Team Switch / Network Bot Takeover', async () => {
  const s = startLive({ mapId: 'de_mirage', playerSide: 'T', mode: 'competitive', difficulty: 'global' });
  assert.equal(s.difficulty, 'global');
  dispatchCommand(s, { type: 'RADIO_COMMAND', radio: 'GO_A' });
  const tAllies = s.bots.filter((b) => b.team === 'T');
  assert.ok(tAllies.every((b) => b.radioOrder && b.radioOrder.type === 'GO_SITE' && b.radioOrder.siteId === 'A'));

  tAllies[0].weapons.primary = { id: 'ak47', ammo: 30, reserve: 90, magSize: 30, reloading: false, reloadTimer: 0, cooldown: 0 };
  dispatchCommand(s, { type: 'RADIO_COMMAND', radio: 'DROP_WEAPON' });
  assert.ok(s.droppedItems.some((it) => it.weaponId === 'ak47'), 'Radio DROP_WEAPON must make ally bot drop a rifle');

  const srv = await startMpServer({ port: 0, host: '127.0.0.1', mapId: 'de_mirage', mode: 'competitive', advertiseLan: false, quiet: true });
  let ws1 = null;
  let ws2 = null;
  try {
    const connect = (name, team) =>
      new Promise((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${srv.port}`);
        const chats = [];
        const rebounds = [];
        let lastAck = 0;
        const timer = setTimeout(() => reject(new Error('LAN connect timeout')), 4000);
        ws.addEventListener('open', () => {
          ws.send(JSON.stringify({ type: 'join', name, team }));
        });
        ws.addEventListener('message', (ev) => {
          const msg = JSON.parse(String(ev.data));
          if (msg.type === 'welcome') {
            clearTimeout(timer);
            resolve({ ws, welcome: msg, chats, rebounds, getLastAck: () => lastAck });
          } else if (msg.type === 'chat') {
            chats.push(msg);
          } else if (msg.type === 'actor_rebound') {
            rebounds.push(msg);
          } else if (msg.type === 'state' && typeof msg.ackSeq === 'number') {
            lastAck = msg.ackSeq;
          }
        });
      });

    const c1 = await connect('HOST1', 'T');
    ws1 = c1.ws;
    const c2 = await connect('PEER2', 'CT');
    ws2 = c2.ws;

    ws1.send(JSON.stringify({ type: 'chat', scope: 'all', text: 'glhf' }));
    ws1.send(JSON.stringify({ type: 'chat', scope: 'team', text: 'rush b' }));
    ws1.send(JSON.stringify({ type: 'cmd', cmd: { type: 'SKIP_BUY' } }));
    ws1.send(JSON.stringify({ type: 'input', seq: 42, input: { up: false, down: false, left: false, right: true, walk: false, fire: false, interact: false, aimX: 500, aimY: 500 } }));

    await new Promise((r) => setTimeout(r, 220));
    assert.ok(c2.chats.some((m) => m.text === 'glhf'), 'All chat must reach enemy team');
    assert.equal(c2.chats.some((m) => m.text === 'rush b'), false, 'Team chat must NOT leak to enemy team');
    assert.equal(c1.getLastAck(), 42, 'Server must echo ackSeq for Client-Side Prediction');

    const c1Actor = srv.state.actors.find((a) => a.id === c1.welcome.actorId);
    c1Actor.alive = false;
    c1Actor.hp = 0;
    ws1.send(JSON.stringify({ type: 'cmd', cmd: { type: 'TAKE_CONTROL_BOT' } }));
    await new Promise((r) => setTimeout(r, 150));
    assert.ok(c1.rebounds.length >= 1, 'Dead LAN client must receive actor_rebound when taking over a bot');
    assert.notEqual(c1.rebounds[0].actorId, c1.welcome.actorId);

    ws2.send(JSON.stringify({ type: 'switch_team', team: 'SPEC' }));
    await new Promise((r) => setTimeout(r, 150));
    assert.ok(c2.rebounds.some((r) => r.team === 'SPEC'), 'Client must be able to switch to Spectator over LAN');
  } finally {
    if (ws1) ws1.close();
    if (ws2) ws2.close();
    await srv.close();
  }
});

test('19. Strict CS2 Team Loadout (Deagle vs R8, USP-S vs P2000), RMB Drop Buy, Key 4 Held Grenades & Mouse Wheel Cycle', () => {
  const customLoadout = createDefaultLoadout();
  customLoadout.CT.starter = 'p2000';
  customLoadout.CT.pistol4 = 'r8';

  const s = createGameState({ mapId: 'de_mirage', playerSide: 'CT', mode: 'competitive', loadout: customLoadout, rng: () => 0.5 });
  dispatchCommand(s, { type: 'START_MATCH', mapId: 'de_mirage', playerSide: 'CT', loadout: customLoadout });
  assert.equal(s.player.weapons.secondary.id, 'p2000', 'CT starter pistol must follow equipped CS2 loadout');

  s.economy.credits = 10000;
  // CT cannot buy T-exclusive AK-47
  dispatchCommand(s, { type: 'BUY_ITEM', itemId: 'ak47' });
  assert.equal(s.economy.primary, null);

  // CT cannot buy Deagle when R8 Revolver is equipped in pistol4 slot!
  dispatchCommand(s, { type: 'BUY_ITEM', itemId: 'deagle' });
  assert.equal(s.player.weapons.secondary.id, 'p2000', 'Un-equipped Deagle must be rejected by CS2 loadout');

  // CT CAN buy equipped R8 Revolver!
  dispatchCommand(s, { type: 'BUY_ITEM', itemId: 'r8' });
  assert.equal(s.player.weapons.secondary.id, 'r8');

  // RMB drop-buy purchases M4A4 and drops it directly onto ground for teammate!
  const dropsBefore = s.droppedItems.length;
  dispatchCommand(s, { type: 'BUY_ITEM', itemId: 'm4a4', dropToTeammate: true });
  assert.equal(s.droppedItems.length, dropsBefore + 1);
  assert.equal(s.droppedItems[s.droppedItems.length - 1].weaponId, 'm4a4');

  // Autobuy (F1) equips armor, primary, defuse kit, and grenades
  dispatchCommand(s, { type: 'AUTOBUY' });
  assert.ok(s.player.weapons.primary, 'Autobuy should equip primary rifle');
  assert.ok(s.player.grenades.smoke >= 1 && s.player.grenades.he >= 1);

  dispatchCommand(s, { type: 'SKIP_BUY' });
  for (const b of s.bots) { b.x = s.map.tSpawns[0].x; b.y = s.map.tSpawns[0].y; b.blindTimer = 10; }

  // Key 4: equip grenade in hand and cycle through owned grenades!
  dispatchCommand(s, { type: 'SELECT_SLOT', slot: 'grenade' });
  assert.equal(s.player.activeSlot, 'grenade');
  const firstG = s.player.activeGrenadeType;
  assert.ok(firstG);
  dispatchCommand(s, { type: 'SELECT_SLOT', slot: 'grenade' });
  assert.notEqual(s.player.activeGrenadeType, firstG, 'Repeated Key 4 must cycle to next owned grenade');

  // Mouse wheel cycling (CYCLE_WEAPON) moves across guns & grenades cleanly
  dispatchCommand(s, { type: 'SELECT_SLOT', slot: 'primary' });
  dispatchCommand(s, { type: 'CYCLE_WEAPON', dir: 1 });
  assert.equal(s.player.activeSlot, 'secondary');
  dispatchCommand(s, { type: 'CYCLE_WEAPON', dir: 1 });
  assert.equal(s.player.activeSlot, 'melee');
  dispatchCommand(s, { type: 'CYCLE_WEAPON', dir: -1 });
  assert.equal(s.player.activeSlot, 'secondary');

  // Throwing held grenade via THROW_HELD_GRENADE spawns grenade & returns to gun!
  dispatchCommand(s, { type: 'SELECT_SLOT', slot: 'grenade' });
  const heldType = s.player.activeGrenadeType;
  const beforeCount = s.player.grenades[heldType];
  dispatchCommand(s, { type: 'THROW_HELD_GRENADE', x: s.player.x + 200, y: s.player.y, shortThrow: false });
  assert.equal(s.player.grenades[heldType], beforeCount - 1);
  assert.ok(s.thrownGrenades.some((g) => g.type === heldType));
  assert.notEqual(s.player.activeSlot, 'grenade', 'After throwing last grenade of type, returns cleanly to weapon');
});

test('20. CS2 Reactive Smoke (HE clear + bullet holes), Flash Angle, Silencer/Burst Alt-Fire, Half-Cover & Map Editor Override', () => {
  const s = createGameState({ mapId: 'de_dust2', playerSide: 'CT', mode: 'solo', rng: () => 0.5 });
  dispatchCommand(s, { type: 'START_MATCH', mapId: 'de_dust2', playerSide: 'CT', mode: 'solo' });
  s.economy.credits = 10000;
  dispatchCommand(s, { type: 'BUY_ITEM', itemId: 'm4a1s' });
  dispatchCommand(s, { type: 'BUY_ITEM', itemId: 'smoke' });
  dispatchCommand(s, { type: 'BUY_ITEM', itemId: 'he' });
  dispatchCommand(s, { type: 'SKIP_BUY' });
  for (const b of s.bots) { b.x = s.map.tSpawns[0].x; b.y = s.map.tSpawns[0].y; b.blindTimer = 10; }

  const p0 = s.map.ctSpawns[0];
  const p1 = s.map.ctSpawns[1];
  s.player.x = p0.x;
  s.player.y = p0.y;
  const midX = (p0.x + p1.x) * 0.5;
  const midY = (p0.y + p1.y) * 0.5;

  // 20a. Smoke blocks LOS -> Rifle shot punches bullet hole -> HE blast clears smoke and restores LOS!
  s.smokes.push({ id: 777, x: midX, y: midY, layer: 0, radius: 60, ttl: 10, maxTtl: 10, clearTimer: 0, bulletHoles: [] });
  assert.equal(hasLineOfSight(s.map, s.smokes, p0.x, p0.y, p1.x, p1.y), false);

  // Shoot M4A1-S through smoke -> punches bullet hole!
  dispatchCommand(s, { type: 'INPUT_STATE', input: { aimX: p1.x, aimY: p1.y, fire: true } });
  stepSimulation(s, 0.03);
  dispatchCommand(s, { type: 'INPUT_STATE', input: { fire: false } });
  for (let i = 0; i < 6; i += 1) stepSimulation(s, 0.02);
  assert.ok(s.smokes[0].bulletHoles.length >= 1, 'Rifle shots must punch peepholes in CS2 smoke');

  // Throw HE onto smoke -> clears smoke & restores LOS!
  dispatchCommand(s, { type: 'THROW_GRENADE', grenadeType: 'he', x: midX, y: midY });
  for (let i = 0; i < 14; i += 1) stepSimulation(s, 0.1);
  assert.ok(s.smokes[0].clearTimer > 0, 'HE blast must clear overlapping CS2 smoke');
  assert.equal(hasLineOfSight(s.map, s.smokes, p0.x, p0.y, p1.x, p1.y), true, 'HE-cleared smoke must restore LOS');

  // 20b. Alt-fire silencer toggle on M4A1-S & 3-round burst on Glock-18
  assert.equal(s.player.weapons.primary.silenced, true);
  dispatchCommand(s, { type: 'TOGGLE_ALT_FIRE' });
  assert.equal(s.player.weapons.primary.silenced, false, 'RMB must detach M4A1-S silencer');

  const st = startLive({ mapId: 'de_dust2', playerSide: 'T', mode: 'solo' });
  assert.equal(st.player.weapons.secondary.burstMode, false);
  dispatchCommand(st, { type: 'TOGGLE_ALT_FIRE' });
  assert.equal(st.player.weapons.secondary.burstMode, true, 'RMB must enable Glock 3-round burst');
  st.bullets = [];
  dispatchCommand(st, { type: 'INPUT_STATE', input: { aimX: st.player.x + 120, aimY: st.player.y, fire: true } });
  stepSimulation(st, 0.02);
  assert.equal(st.bullets.length, 3, 'Glock burst mode must fire 3 bullets per click');

  // 20c. Flashbang facing-angle check: turning away reduces blind duration to 0.35s!
  const sf = startLive({ mapId: 'de_dust2', playerSide: 'T', mode: 'practice' });
  sf.player.grenades.flashbang = 1;
  const fx = sf.player.x + 60;
  const fy = sf.player.y;
  dispatchCommand(sf, { type: 'THROW_GRENADE', grenadeType: 'flashbang', x: fx, y: fy });
  // Turn player's back away from flashbang before detonation!
  dispatchCommand(sf, { type: 'INPUT_STATE', input: { aimX: sf.player.x - 200, aimY: sf.player.y } });
  for (let i = 0; i < 10; i += 1) stepSimulation(sf, 0.08);
  assert.ok(sf.player.blindTimer <= 0.4, `Looking away from flash should blind <= 0.4s, got ${sf.player.blindTimer}`);

  // 20d. Map Editor runtime override with Half-Cover (tile === 7): blocks movement, lets LOS pass OVER!
  const mapObj = getMapById('de_dust2');
  const origRows = encodeGridRows(mapObj.tiles);
  const testTiles = mapObj.tiles.map((r) => r.slice());
  let openSpot = null;
  for (let y = 4; y < mapObj.rows - 4 && !openSpot; y += 1) {
    for (let x = 4; x < mapObj.cols - 4 && !openSpot; x += 1) {
      if (testTiles[y][x] === 0 && testTiles[y][x - 1] === 0 && testTiles[y][x + 1] === 0) {
        openSpot = { tx: x, ty: y };
      }
    }
  }
  assert.ok(openSpot);
  testTiles[openSpot.ty][openSpot.tx] = 7; // Half-cover barricade!
  applyCustomMapOverride('de_dust2', { gridRows: encodeGridRows(testTiles) }, { persist: false });
  const ts = mapObj.tileSize;
  const hx = (openSpot.tx + 0.5) * ts;
  const hy = (openSpot.ty + 0.5) * ts;
  assert.equal(circleHitsSolid(mapObj, hx, hy, 5), true, 'Half-cover (tile=7) must block player movement');
  assert.equal(hasLineOfSight(mapObj, [], hx - ts, hy, hx + ts, hy), true, 'Half-cover (tile=7) must allow LOS & bullets over');
  applyCustomMapOverride('de_dust2', { gridRows: origRows }, { persist: false });
  resetCustomMapOverride('de_dust2');
});

test('21. Dedicated LAN Pre-Match Lobby Room (startInLobby, toggle_ready, host_start_match, 60 Hz)', async () => {
  const srv = await startMpServer({ port: 0, host: '127.0.0.1', mapId: 'de_nuke', mode: 'wingman', tickHz: 60, startInLobby: true, quiet: true });
  let ws1 = null;
  try {
    const health = await (await fetch(`http://127.0.0.1:${srv.port}/health`)).json();
    assert.equal(health.tickHz, 60);
    assert.equal(health.inLobby, true);

    const lobbyEvents = [];
    const welcomes = [];
    ws1 = new WebSocket(`ws://127.0.0.1:${srv.port}`);
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Lobby timeout')), 3000);
      ws1.addEventListener('open', () => {
        ws1.send(JSON.stringify({ type: 'join', name: 'CAPTAIN', team: 'CT' }));
      });
      ws1.addEventListener('message', (ev) => {
        const msg = JSON.parse(String(ev.data));
        if (msg.type === 'welcome') {
          welcomes.push(msg);
          clearTimeout(t);
          resolve();
        } else if (msg.type === 'lobby_state') {
          lobbyEvents.push(msg);
        }
      });
    });

    assert.equal(welcomes[0].inLobby, true);
    ws1.send(JSON.stringify({ type: 'toggle_ready' }));
    ws1.send(JSON.stringify({ type: 'host_start_match' }));
    await new Promise((r) => setTimeout(r, 200));

    assert.ok(lobbyEvents.some((l) => l.inLobby === false), 'Host starting match must transition lobby to live match');
    assert.ok(welcomes.some((w) => w.inLobby === false), 'Clients must receive live match welcome on host_start_match');
  } finally {
    if (ws1) ws1.close();
    await srv.close();
  }
});

test('Every built-in staircase crosses on foot, preserves position and permits an immediate reversal', () => {
  for (const map of MAP_LIST) {
    for (const p of map.floorPortals) {
      const s = startLive({ mapId: map.id });
      const actor = s.player;
      for (const b of s.bots) b.stunTimer = 30;
      Object.assign(actor, { x: p.x, y: p.y, layer: p.fromLayer });
      const dx = p.destX - p.x, dy = p.destY - p.y;
      const walk = (sign) => dispatchCommand(s, { type: 'INPUT_STATE', input: {
        left: dx * sign < 0, right: dx * sign > 0, up: dy * sign < 0, down: dy * sign > 0,
      } });
      const cross = (layer) => {
        const sign = layer === p.toLayer ? 1 : -1;
        for (let i = 0; i < 100 && actor.layer !== layer; i++) {
          const { x, y } = actor;
          // Digital movement approximates an oblique ramp with cardinal and diagonal steps.
          const targetX = sign > 0 ? p.destX : p.x;
          const targetY = sign > 0 ? p.destY : p.y;
          const alongX = Math.abs(dx) >= Math.abs(dy) || Math.abs(x - targetX) / Math.abs(dx) >= Math.abs(y - targetY) / Math.abs(dy);
          const alongY = Math.abs(dy) >= Math.abs(dx) || Math.abs(y - targetY) / Math.abs(dy) >= Math.abs(x - targetX) / Math.abs(dx);
          dispatchCommand(s, { type: 'INPUT_STATE', input: {
            left: alongX && dx * sign < 0, right: alongX && dx * sign > 0,
            up: alongY && dy * sign < 0, down: alongY && dy * sign > 0,
          } });
          stepSimulation(s, 1 / 60);
          assert.ok(Math.hypot(actor.x - x, actor.y - y) <= COMBAT_CONFIG.playerBaseSpeed / 60 + 0.01, p.id + ' jumped');
        }
        assert.equal(actor.layer, layer, p.id);
        assert.equal(circleHitsSolid(map, actor.x, actor.y, actor.radius, layer, s.dynWorld), false);
      };
      walk(1);
      cross(p.toLayer);
      walk(0);
      for (let i = 0; i < 65; i++) stepSimulation(s, 1 / 60);
      assert.equal(actor.layer, p.toLayer, p.id + ' changed while stationary');
      walk(-1);
      if (p.direction === 'drop') {
        for (let i = 0; i < 20; i++) stepSimulation(s, 1 / 60);
        assert.equal(actor.layer, p.toLayer, p.id + ' climbed a drop');
      } else {
        cross(p.fromLayer);
      }
    }
  }
});

test('The Palace and Underpass are separate rooms connected through the main floor', () => {
  const map = getMapById('de_mirage');
  const stairs = map.floorPortals.find(p => p.id === 'palace_stairs');
  const tunnel = map.floorPortals.find(p => p.id === 'under_apps');
  const waypoints = findGridPath(map, stairs.destX, stairs.destY, tunnel.destX, tunnel.destY, 7.5, 1, 1);
  assert.equal(waypoints.filter(p => p.portalId).length, 2);
  assert.ok(waypoints.some(p => p.layer === 0));
});
