import {
  BOT_DIFFICULTIES,
  COMBAT_CONFIG,
  DEFAULT_GAME_SETTINGS,
  ECONOMY_CONFIG,
  HOTLINE_MASKS,
  MATCH_CONFIG,
  TIMERS_CONFIG,
  createDefaultLoadout,
  getLoadoutWeaponIds,
  normalizeLoadout,
} from '../data/config.js';
import { getCalloutAt, getMapById, getSurfaceAt } from '../data/maps.js';
import {
  CS2_EQUIPMENT,
  CS2_GRENADES,
  CS2_WEAPONS,
  EQUIPMENT_LIST,
  GRENADE_LIST,
  WEAPON_LIST,
} from '../data/weaponsCS2.js';
import {
  angleDiff,
  circleHitsSolid,
  findGridPath,
  findNearbyCoverPoint,
  findNearestWalkablePoint,
  getTileKind,
  hasAdjacentCover,
  hasLineOfSight,
  isSolidTile,
  moveCircleWithCollisions,
  passageFrom,
  raycastWalls,
  segmentIntersectsCircle,
  tileKey,
} from './geometry.js';

const T_NAMES = ['Phoenix', 'Viper', 'Kobra', 'Ashen', 'Sable'];
const CT_NAMES = ['Echo', 'Vanguard', 'Rook', 'Atlas', 'Kestrel'];
const STARTER_PISTOLS = new Set(['glock18', 'usps', 'p2000']);

function normalizePlayerName(name) {
  const clean = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 16);
  return clean || 'PLAYER';
}

function createWeaponInstance(weaponId) {
  const cfg = CS2_WEAPONS[weaponId];
  return {
    id: cfg.id,
    ammo: cfg.magSize,
    reserve: cfg.reserveMax,
    magSize: cfg.magSize,
    reloading: false,
    reloadTimer: 0,
    cooldown: 0,
    silenced: Boolean(cfg.silenced),
    burstMode: false,
  };
}

export function createEmptyInput() {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    walk: false,
    fire: false,
    interact: false,
    reload: false,
    shiftLook: false,
    aimX: 0,
    aimY: 0,
  };
}

function createEmptyGrenades() {
  return {
    smoke: 0,
    flashbang: 0,
    he: 0,
    molotov: 0,
    incendiary: 0,
    decoy: 0,
  };
}

function getDefaultPistolId(team, loadout = null) {
  if (team === 'T') return 'glock18';
  const ctStart = loadout?.CT?.starter;
  return ctStart === 'p2000' ? 'p2000' : 'usps';
}

export function getOwnedGrenadeTypes(actor) {
  if (!actor || !actor.grenades) return [];
  const order = ['he', 'flashbang', 'smoke', 'molotov', 'incendiary', 'decoy'];
  return order.filter((k) => (actor.grenades[k] || 0) > 0);
}

function canWeaponWallbangCrate(cfg) {
  if (!cfg) return false;
  return cfg.category === 'rifles' || cfg.modelStyle?.kind === 'rifle' || cfg.modelStyle?.kind === 'sniper';
}

function computeSprayRecoilOffset(cfg, shotIndex, inst = null) {
  if (!cfg || shotIndex <= 0) return 0;
  const kind = cfg.modelStyle?.kind || 'rifle';
  if (kind === 'sniper' || kind === 'shotgun' || kind === 'knife' || kind === 'zeus') {
    return 0;
  }
  const isSilenced = inst && typeof inst.silenced === 'boolean' ? inst.silenced : Boolean(cfg.silenced);
  if (Array.isArray(cfg.sprayPattern) && cfg.sprayPattern.length > 0) {
    const idx = Math.min(cfg.sprayPattern.length - 1, shotIndex);
    const val = cfg.sprayPattern[idx];
    return val * (isSilenced ? 0.82 : 1.0);
  }
  const baseKick =
    kind === 'pistol' || kind === 'revolver'
      ? Math.min(0.05, shotIndex * 0.011)
      : kind === 'smg'
      ? Math.min(0.11, shotIndex * 0.014)
      : kind === 'lmg'
      ? Math.min(0.12, shotIndex * 0.012)
      : Math.min(0.105, shotIndex * 0.015);
  if (shotIndex <= 3) {
    return (shotIndex % 2 === 0 ? 1 : -1) * baseKick * 0.55;
  }
  const sway = Math.sin((shotIndex - 2) * 0.78);
  const silencedFactor = isSilenced ? 0.76 : 1.0;
  return sway * baseKick * silencedFactor;
}

function ensureScoreboardEntry(state, actor) {
  if (!state.scoreboardStats[actor.id]) {
    state.scoreboardStats[actor.id] = {
      id: actor.id,
      name: actor.name,
      team: actor.team,
      isPlayer: Boolean(actor.isPlayer),
      kills: 0,
      deaths: 0,
      assists: 0,
    };
  } else {
    state.scoreboardStats[actor.id].name = actor.name;
    state.scoreboardStats[actor.id].team = actor.team;
  }
  return state.scoreboardStats[actor.id];
}

function createActor({ id, name, team, isPlayer, spawn, economy, loadout = null, rng }) {
  const defaultPistol = getDefaultPistolId(team, loadout);
  const secId = economy?.secondary || defaultPistol;
  const primId = economy?.primary || null;
  const variant =
    team === 'T'
      ? (rng() < 0.5 ? 't_ember' : 't_saffron')
      : (rng() < 0.5 ? 'ct_tide' : 'ct_ion');

  return {
    id,
    name,
    team,
    isPlayer,
    isHumanControlled: Boolean(isPlayer),
    variant,
    x: spawn.x,
    y: spawn.y,
    layer: spawn.layer || 0,
    stunTimer: 0,
    downedTimer: 0,
    corpseVx: 0,
    corpseVy: 0,
    scoped: false,
    stepAccum: 0,
    maskId: null,
    vx: 0,
    vy: 0,
    angle: spawn.angle || 0,
    hp: COMBAT_CONFIG.maxHp,
    maxHp: COMBAT_CONFIG.maxHp,
    armor: economy?.armor || 0,
    maxArmor: COMBAT_CONFIG.maxArmor,
    helmet: Boolean(economy?.helmet),
    defuseKit: Boolean(economy?.defuseKit),
    radius: isPlayer ? COMBAT_CONFIG.playerRadius : COMBAT_CONFIG.botRadius,
    alive: true,
    activeSlot: primId ? 'primary' : 'secondary',
    weapons: {
      primary: primId ? createWeaponInstance(primId) : null,
      secondary: createWeaponInstance(secId),
      melee: createWeaponInstance('knife'),
      zeus: economy?.zeus ? createWeaponInstance('zeus') : null,
    },
    grenades: economy?.grenades ? { ...economy.grenades } : createEmptyGrenades(),
    activeGrenadeType: null,
    triggerReleased: true,
    gaitPhase: 0,
    gaitSpeed: 0,
    moveHeading: 0,
    animState: 'idle',
    animTime: 0,
    fireAnimTimer: 0,
    hitFlashTimer: 0,
    recoilKick: 0,
    spreadBloom: 0,
    sprayShots: 0,
    sprayIdleTime: 1.0,
    recoilAngleOffset: 0,
    noiseTimer: 0,
    noiseX: spawn.x,
    noiseY: spawn.y,
    damageByAttacker: {},
    // AI fields
    aiState: 'patrol',
    patrol: [],
    patrolIndex: 0,
    alertTimer: 0,
    blindTimer: 0,
    fireCooldown: 0.25,
    utilityCooldown: 1.6 + rng() * 2.2,
    investigateTarget: null,
    investigateTimer: 0,
    flankTarget: null,
    flankTimer: 0,
    coverTarget: null,
    coverTimer: 0,
    postPlantSpot: null,
    postPlantAngle: 0,
    strafeDir: rng() < 0.5 ? -1 : 1,
    strafeTimer: 0.7 + rng() * 0.8,
    radarRevealTimer: 0,
    path: [],
    pathIndex: 0,
    pathRecalcTimer: rng() * 0.4,
    lastNavX: spawn.x,
    lastNavY: spawn.y,
    stuckTimer: 0,
    stuckCount: 0,
    targetSiteId: null,
    attackRoute: null,
    attackWaypointIdx: 0,
    radioOrder: null,
    tradeTarget: null,
    tradeTimer: 0,
    rallyTimer: 0,
  };
}

function createC4State() {
  return {
    carrierId: null,
    planted: false,
    siteId: null,
    x: 0,
    y: 0,
    timer: TIMERS_CONFIG.c4Timer,
    beepAccum: 0,
    plantProgress: 0,
    plantingActorId: null,
    defuseProgress: 0,
    defusingActorId: null,
    plantBonusPaid: false,
    tenSecTriggered: false,
  };
}

function createHostagesForMap(map) {
  if (!map || map.modeType !== 'hostage' || !Array.isArray(map.hostageSpawns)) {
    return [];
  }
  return map.hostageSpawns.map((h) => ({
    id: h.id,
    name: h.name,
    x: h.x,
    y: h.y,
    rescued: false,
    carrierId: null,
    pickupActorId: null,
    pickupProgress: 0,
  }));
}

function cloneSnapshot(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function emitEvent(state, type, payload = {}) {
  state.events.push({ ...payload, type });
}

export function consumeEvents(state) {
  if (state.events.length === 0) return [];
  const out = state.events.slice();
  state.events.length = 0;
  return out;
}

export function getControlledActor(state) {
  if (state.controlledActorId && state.controlledActorId !== 'player') {
    const controlled = state.actors.find((a) => a.id === state.controlledActorId && a.alive);
    if (controlled) return controlled;
  }
  return state.player;
}

export function getSpectateTarget(state) {
  const controlled = getControlledActor(state);
  if (controlled && controlled.alive) return controlled;
  if (state.spectateActorId) {
    const spec = state.actors.find((a) => a.id === state.spectateActorId && a.alive && a.team === state.playerSide);
    if (spec) return spec;
  }
  const ally = state.actors.find((a) => a.alive && a.team === state.playerSide);
  if (ally) {
    state.spectateActorId = ally.id;
    return ally;
  }
  const anyAlive = state.actors.find((a) => a.alive);
  return anyAlive || state.player;
}

export function getActorWeaponInstance(actor) {
  if (!actor) return null;
  if (actor.activeSlot === 'c4') return actor.weapons.melee;
  return actor.weapons[actor.activeSlot] || actor.weapons.primary || actor.weapons.secondary || actor.weapons.melee;
}

export function getActiveWeaponState(state) {
  return getActorWeaponInstance(getControlledActor(state));
}

export function getActiveWeaponConfig(state) {
  const inst = getActorWeaponInstance(getControlledActor(state));
  return CS2_WEAPONS[inst.id];
}

export function getTotalGrenades(grenades) {
  return (
    (grenades.smoke || 0) +
    (grenades.flashbang || 0) +
    (grenades.he || 0) +
    (grenades.molotov || 0) +
    (grenades.incendiary || 0) +
    (grenades.decoy || 0)
  );
}

function getActorCredits(state, actor) {
  if (typeof actor.netCredits === 'number') return actor.netCredits;
  if (actor.id === 'player') return state.economy.credits;
  const econ = findBotEconomy(state, actor);
  return econ ? econ.credits : 0;
}

export function getScoreboardSnapshot(state) {
  const makeTeamRows = (team) => {
    const list = state.actors
      .filter((a) => a.team === team)
      .map((a) => {
        const st = ensureScoreboardEntry(state, a);
        const wInst = getActorWeaponInstance(a);
        const wCfg = wInst ? CS2_WEAPONS[wInst.id] : null;
        return {
          id: a.id,
          name: a.name,
          team: a.team,
          isPlayer: a.id === 'player',
          isHuman: Boolean(a.isHumanControlled),
          isBot: !a.isPlayer && !a.isHumanControlled,
          isControlled: a.id === state.controlledActorId,
          alive: a.alive,
          hp: a.hp,
          kills: st.kills,
          deaths: st.deaths,
          assists: st.assists,
          credits: getActorCredits(state, a),
          hasC4: state.map.modeType !== 'hostage' && !state.c4.planted && state.c4.carrierId === a.id,
          hasDefuseKit: Boolean(a.defuseKit),
          weapon: wCfg ? wCfg.shortName : '',
          ping: a.isHumanControlled ? (state.netPingMs ?? 8) : 0,
        };
      });
    list.sort((a, b) => (b.kills - a.kills) || (b.assists - a.assists) || (a.deaths - b.deaths));
    return list;
  };

  return {
    mapName: state.map.name,
    mapId: state.map.id,
    roundNumber: state.roundNumber,
    score: { ...state.score },
    T: makeTeamRows('T'),
    CT: makeTeamRows('CT'),
  };
}

function initRoundActors(state) {
  const map = state.map;
  const playerSide = state.playerSide;
  const enemySide = playerSide === 'T' ? 'CT' : 'T';
  const tSpawns = map.tSpawns;
  const ctSpawns = map.ctSpawns;

  const pSpawns = playerSide === 'T' ? tSpawns : ctSpawns;
  const eSpawns = enemySide === 'T' ? tSpawns : ctSpawns;

  const player = createActor({
    id: 'player',
    name: normalizePlayerName(state.playerName),
    team: playerSide,
    isPlayer: true,
    spawn: pSpawns[0],
    economy: state.economy,
    loadout: state.loadout,
    rng: state.rng,
  });
  player.variant = playerSide === 'T' ? 't_ember' : 'ct_tide';
  if (state.mode === 'hotline') {
    player.maskId = state.hotlineMask || 'richard';
  }

  const isWingman = state.mode === 'wingman';
  const teamCap = isWingman ? MATCH_CONFIG.wingmanTeamSize : MATCH_CONFIG.teamSize;

  const allies = [];
  if (state.mode === 'competitive' || state.mode === 'wingman' || state.mode === 'hotline') {
    for (let i = 1; i < teamCap; i += 1) {
      const botEcon = state.botEconomies[playerSide][i];
      const ally = createActor({
        id: `ally_${i}`,
        name: (playerSide === 'T' ? T_NAMES[i] : CT_NAMES[i]) || `Ally ${i}`,
        team: playerSide,
        isPlayer: false,
        spawn: pSpawns[i % pSpawns.length],
        economy: botEcon,
        rng: state.rng,
      });
      const patrols = playerSide === 'T' ? map.tPatrols : map.ctPatrols;
      ally.patrol = (patrols[i % patrols.length] || [pSpawns[i]]).map((pt) => ({ ...pt }));
      ally.patrolIndex = Math.min(ally.patrol.length - 1, 1);
      allies.push(ally);
    }
  }

  const enemyCount = isWingman ? MATCH_CONFIG.wingmanTeamSize : (state.mode === 'solo' || state.mode === 'practice' ? 4 : MATCH_CONFIG.teamSize);
  const enemies = [];
  for (let i = 0; i < enemyCount; i += 1) {
    const botEcon = state.botEconomies[enemySide][i];
    const enemy = createActor({
      id: `enemy_${i}`,
      name: (enemySide === 'T' ? T_NAMES[i] : CT_NAMES[i]) || `Bot ${i + 1}`,
      team: enemySide,
      isPlayer: false,
      spawn: eSpawns[i % eSpawns.length],
      economy: botEcon,
      rng: state.rng,
    });
    const patrols = enemySide === 'T' ? map.tPatrols : map.ctPatrols;
    enemy.patrol = (patrols[i % patrols.length] || [eSpawns[i]]).map((pt) => ({ ...pt }));
    enemy.patrolIndex = Math.min(enemy.patrol.length - 1, 1);
    enemies.push(enemy);
  }

  state.player = player;
  state.controlledActorId = 'player';
  state.spectateActorId = null;
  state.actors = [player, ...allies, ...enemies];
  state.bots = [...allies, ...enemies];

  // Reset dynamic doors & destructibles for the new round
  state.dynWorld = {
    openDoors: new Set(),
    brokenTiles: new Set(),
  };
  state.doors = (map.doors || []).map((d) => ({
    ...d,
    open: false,
    kickCooldown: 0,
  }));
  state.soundRipples = [];

  for (const a of state.actors) {
    ensureScoreboardEntry(state, a);
    if (state.remotePlayers && state.remotePlayers[a.id]) {
      a.isHumanControlled = true;
      a.name = normalizePlayerName(state.remotePlayers[a.id].name || a.name);
      ensureScoreboardEntry(state, a);
    }
  }

  // Wingman restricts active bombsite to the map's designated Wingman site
  state.activeWingmanSiteId = isWingman && map.modeType !== 'hostage' ? (map.wingmanSite || 'A') : null;

  // Assign T bot attack routes and C4 carrier
  const tActors = state.actors.filter((a) => a.team === 'T');
  const chosenSiteId = state.activeWingmanSiteId || (state.rng() < 0.52 ? 'A' : 'B');
  const routes = map.attackRoutes[chosenSiteId] || [];
  tActors.forEach((tActor, idx) => {
    if (!tActor.isHumanControlled && routes.length > 0) {
      tActor.targetSiteId = chosenSiteId;
      tActor.attackRoute = routes[idx % routes.length].map((p) => ({ ...p }));
      tActor.attackWaypointIdx = Math.min(tActor.attackRoute.length - 1, 1);
      tActor.rallyTimer = state.mode === 'competitive' ? 1.4 : 0;
    }
  });

  state.c4 = createC4State();
  state.droppedItems = [];
  state.hostages = createHostagesForMap(map);
  state.lockTargetId = null;
  state.teamPing = null;
  state.playerRoundKills = 0;
  state.playerRoundDamage = 0;
  state.playerRoundHeadshots = 0;
  state.damageGiven = {};
  state.damageTaken = {};
  state.playerMultiKill = { count: 0, timer: 0 };
  state.hotlineScore = 0;
  state.hotlineMaxCombo = 0;
  state.hotlineDamageTaken = 0;
  state.hotlineRank = null;

  if (map.modeType !== 'hostage') {
    if (playerSide === 'T') {
      state.c4.carrierId = player.id;
    } else if (tActors.length > 0) {
      state.c4.carrierId = tActors[0].id;
    }
  }

  planTeamEconomy(state);
  autoBuyForBots(state);
}

function planTeamEconomy(state) {
  state.teamBuyPlan = { T: 'full', CT: 'full' };
  const isPistolRound = state.roundNumber === 1 || (state.halftimeDone && state.roundNumber === MATCH_CONFIG.halftimeRound + 1);
  if (isPistolRound) {
    state.teamBuyPlan.T = 'pistol';
    state.teamBuyPlan.CT = 'pistol';
    return;
  }
  for (const team of ['T', 'CT']) {
    const teamActors = state.actors.filter((a) => a.team === team);
    if (teamActors.length === 0) continue;
    let sum = 0;
    for (const a of teamActors) sum += getActorCredits(state, a);
    const avg = sum / teamActors.length;
    if (avg < 2200 && state.lossStreak[team] < 3) {
      state.teamBuyPlan[team] = 'eco';
    } else if (avg < 3700) {
      state.teamBuyPlan[team] = 'force';
    } else {
      state.teamBuyPlan[team] = 'full';
    }
  }
}

function autoBuyForBots(state) {
  const diff = BOT_DIFFICULTIES[state.difficulty] || BOT_DIFFICULTIES.normal;
  for (const bot of state.bots) {
    if (bot.isHumanControlled) continue;
    const econ = findBotEconomy(state, bot);
    if (!econ) continue;
    const buyPlan = (state.teamBuyPlan && state.teamBuyPlan[bot.team]) || 'full';

    if (buyPlan === 'pistol') {
      if (econ.credits >= 650 && !econ.armor) {
        econ.credits -= 650;
        econ.armor = 100;
        bot.armor = 100;
      } else if (econ.credits >= 500) {
        if (state.rng() < 0.45 * diff.utilityMult && (econ.grenades.smoke || 0) < 1 && econ.credits >= 300) {
          econ.credits -= 300;
          econ.grenades.smoke = 1;
          bot.grenades.smoke = 1;
        }
        if (state.rng() < 0.5 * diff.utilityMult && (econ.grenades.flashbang || 0) < 1 && econ.credits >= 200) {
          econ.credits -= 200;
          econ.grenades.flashbang = 1;
          bot.grenades.flashbang = 1;
        }
      }
      continue;
    }

    // Coordinated Eco round: save money above $1800, only light pistol/armor
    if (buyPlan === 'eco') {
      if (econ.credits >= 2300 && !econ.primary && state.rng() < 0.4) {
        econ.credits -= 300;
        econ.secondary = 'p250';
        bot.weapons.secondary = createWeaponInstance('p250');
      }
      continue;
    }

    if (!econ.armor && econ.credits >= 1000) {
      econ.credits -= 1000;
      econ.armor = 100;
      econ.helmet = true;
      bot.armor = 100;
      bot.helmet = true;
    }

    if (!econ.primary) {
      const pool =
        bot.team === 'T'
          ? buyPlan === 'force'
            ? [
                { id: 'galil', price: 1800 },
                { id: 'mac10', price: 1050 },
                { id: 'mp7', price: 1500 },
              ]
            : [
                { id: 'ak47', price: 2700 },
                { id: 'galil', price: 1800 },
                { id: 'mac10', price: 1050 },
              ]
          : buyPlan === 'force'
          ? [
              { id: 'famas', price: 2050 },
              { id: 'mp9', price: 1250 },
              { id: 'ump45', price: 1200 },
            ]
          : [
              { id: 'm4a4', price: 3000 },
              { id: 'famas', price: 2050 },
              { id: 'mp9', price: 1250 },
            ];
      if (buyPlan === 'full' && econ.credits >= 4750 && state.rng() < 0.18) {
        econ.credits -= 4750;
        econ.primary = 'awp';
      } else {
        for (const item of pool) {
          if (econ.credits >= item.price) {
            econ.credits -= item.price;
            econ.primary = item.id;
            break;
          }
        }
      }
      if (econ.primary) {
        bot.weapons.primary = createWeaponInstance(econ.primary);
        bot.activeSlot = 'primary';
      }
    }

    if (bot.team === 'CT' && !econ.defuseKit && econ.credits >= 400 && state.rng() < 0.55) {
      econ.credits -= 400;
      econ.defuseKit = true;
      bot.defuseKit = true;
    }

    // Buy tactical grenades scaled by bot difficulty
    if ((bot.grenades.smoke || 0) < 1 && econ.credits >= 300 && getTotalGrenades(bot.grenades) < ECONOMY_CONFIG.maxGrenadesTotal && state.rng() < 0.8 * diff.utilityMult) {
      econ.credits -= 300;
      econ.grenades.smoke = 1;
      bot.grenades.smoke = 1;
    }
    if ((bot.grenades.flashbang || 0) < 1 && econ.credits >= 200 && getTotalGrenades(bot.grenades) < ECONOMY_CONFIG.maxGrenadesTotal && state.rng() < 0.85 * diff.utilityMult) {
      econ.credits -= 200;
      econ.grenades.flashbang = 1;
      bot.grenades.flashbang = 1;
    }
    const fireKey = bot.team === 'T' ? 'molotov' : 'incendiary';
    const firePrice = CS2_GRENADES[fireKey].price;
    if ((bot.grenades[fireKey] || 0) < 1 && econ.credits >= firePrice && getTotalGrenades(bot.grenades) < ECONOMY_CONFIG.maxGrenadesTotal && state.rng() < 0.65 * diff.utilityMult) {
      econ.credits -= firePrice;
      econ.grenades[fireKey] = 1;
      bot.grenades[fireKey] = 1;
    }
  }
}

function findBotEconomy(state, bot) {
  const list = state.botEconomies[bot.team];
  if (!list) return null;
  const idx = Number(bot.id.split('_')[1]);
  return Number.isFinite(idx) ? list[idx] : null;
}

function createInitialBotEconomies() {
  const makeTeam = () =>
    Array.from({ length: MATCH_CONFIG.teamSize }, () => ({
      credits: ECONOMY_CONFIG.startCredits,
      primary: null,
      secondary: null,
      armor: 0,
      helmet: false,
      defuseKit: false,
      zeus: false,
      grenades: createEmptyGrenades(),
    }));
  return { T: makeTeam(), CT: makeTeam() };
}

export function createGameState({
  map = null,
  mapId = 'de_dust2',
  playerSide = 'T',
  playerName = 'PLAYER',
  mode = 'competitive',
  difficulty = 'normal',
  hotlineMask = 'richard',
  loadout = null,
  rng = Math.random,
} = {}) {
  const resolvedMap = map || getMapById(mapId);
  const side = playerSide === 'CT' ? 'CT' : 'T';
  const resolvedLoadout = normalizeLoadout(loadout || createDefaultLoadout());
  const economy = {
    credits: mode === 'hotline' ? ECONOMY_CONFIG.hotlineStartCredits : ECONOMY_CONFIG.startCredits,
    primary: null,
    secondary: getDefaultPistolId(side, resolvedLoadout),
    armor: 0,
    helmet: false,
    defuseKit: false,
    zeus: false,
    grenades: createEmptyGrenades(),
  };

  const state = {
    mode,
    difficulty: BOT_DIFFICULTIES[difficulty] ? difficulty : 'normal',
    hotlineMask: HOTLINE_MASKS[hotlineMask] ? hotlineMask : 'richard',
    loadout: resolvedLoadout,
    lastBuyItems: [],
    playerSide: side,
    playerName: normalizePlayerName(playerName),
    phase: 'title',
    paused: false,
    roundNumber: 1,
    halftimeDone: false,
    overtime: false,
    winsTarget: MATCH_CONFIG.winsToWin,
    activeWingmanSiteId: null,
    score: { T: 0, CT: 0 },
    lossStreak: { T: 0, CT: 0 },
    buyTimer: TIMERS_CONFIG.buyDuration,
    roundTimer: TIMERS_CONFIG.roundDuration,
    elapsedTime: 0,
    lastRoundOutcome: null,
    roundRewardPaid: false,
    settings: { ...DEFAULT_GAME_SETTINGS },
    mapId: resolvedMap.id,
    map: resolvedMap,
    economy,
    botEconomies: createInitialBotEconomies(),
    teamBuyPlan: { T: 'pistol', CT: 'pistol' },
    scoreboardStats: {},
    damageGiven: {},
    damageTaken: {},
    remotePlayers: {},
    remoteInputs: {},
    netPingMs: 0,
    player: null,
    controlledActorId: 'player',
    spectateActorId: null,
    actors: [],
    bots: [],
    dynWorld: { openDoors: new Set(), brokenTiles: new Set() },
    doors: [],
    soundRipples: [],
    c4: createC4State(),
    droppedItems: [],
    hostages: [],
    lockTargetId: null,
    teamPing: null,
    playerRoundKills: 0,
    playerRoundDamage: 0,
    playerRoundHeadshots: 0,
    playerMultiKill: { count: 0, timer: 0 },
    hotlineScore: 0,
    hotlineMaxCombo: 0,
    hotlineDamageTaken: 0,
    hotlineRank: null,
    smokes: [],
    fires: [],
    thrownGrenades: [],
    decoys: [],
    bullets: [],
    killFeed: [],
    lastSharedContact: { T: null, CT: null },
    nextEntityId: 1,
    reverseSignal: {
      lastDetection: null,
      trainingEcho: null,
    },
    trainingSnapshot: null,
    input: createEmptyInput(),
    events: [],
    rng,
  };

  initRoundActors(state);
  return state;
}

function setupRound(state, { preserveTrainingEcho = false } = {}) {
  state.phase = 'buy';
  state.paused = false;
  state.buyTimer = state.mode === 'practice' ? 20 : (state.mode === 'wingman' ? 10 : TIMERS_CONFIG.buyDuration);
  state.roundTimer =
    state.mode === 'wingman'
      ? TIMERS_CONFIG.wingmanRoundDuration
      : state.mode === 'hotline'
      ? TIMERS_CONFIG.hotlineRoundDuration
      : TIMERS_CONFIG.roundDuration;
  state.roundRewardPaid = false;
  state.lastRoundOutcome = null;
  state.smokes = [];
  state.fires = [];
  state.thrownGrenades = [];
  state.decoys = [];
  state.bullets = [];
  state.droppedItems = [];
  state.soundRipples = [];
  state.lastSharedContact = { T: null, CT: null };
  initRoundActors(state);
  state.input = createEmptyInput();
  state.input.aimX = state.player.x + Math.cos(state.player.angle) * 140;
  state.input.aimY = state.player.y + Math.sin(state.player.angle) * 140;
  state.reverseSignal.lastDetection = null;
  if (!preserveTrainingEcho) {
    state.reverseSignal.trainingEcho = null;
  }
}

function beginLivePhase(state) {
  if (state.phase !== 'buy') return;
  state.phase = 'live';
  if (state.mode === 'practice') {
    state.trainingSnapshot = {
      economy: cloneSnapshot(state.economy),
      roundNumber: state.roundNumber,
    };
  }
  emitEvent(state, 'round_live', { roundNumber: state.roundNumber });
}

function spawnDroppedWeapon(state, actor, weaponInst, slot, { toss = true } = {}) {
  if (!weaponInst || slot === 'melee' || slot === 'zeus') return null;
  const speed = toss ? 175 : 55;
  const ang = toss ? actor.angle : (state.rng() * Math.PI * 2);
  const item = {
    id: state.nextEntityId++,
    kind: 'weapon',
    weaponId: weaponInst.id,
    slot,
    ammo: weaponInst.ammo,
    reserve: weaponInst.reserve,
    magSize: weaponInst.magSize,
    x: actor.x,
    y: actor.y,
    layer: actor.layer || 0,
    vx: Math.cos(ang) * speed,
    vy: Math.sin(ang) * speed,
    pickupLockTimer: toss ? 0.55 : 0.15,
    droppedById: actor.id,
  };
  state.droppedItems.push(item);
  return item;
}

function spawnDroppedC4(state, actor, { toss = true } = {}) {
  if (state.map.modeType === 'hostage' || state.c4.planted) return null;
  if (state.c4.carrierId !== actor.id) return null;
  state.c4.carrierId = null;
  if (state.c4.plantingActorId === actor.id) {
    state.c4.plantingActorId = null;
    state.c4.plantProgress = 0;
  }
  const speed = toss ? 160 : 40;
  const ang = toss ? actor.angle : (state.rng() * Math.PI * 2);
  const item = {
    id: state.nextEntityId++,
    kind: 'c4',
    weaponId: 'c4',
    slot: 'c4',
    ammo: 1,
    reserve: 0,
    magSize: 1,
    x: actor.x,
    y: actor.y,
    layer: actor.layer || 0,
    vx: Math.cos(ang) * speed,
    vy: Math.sin(ang) * speed,
    pickupLockTimer: toss ? 0.65 : 0.15,
    droppedById: actor.id,
  };
  state.droppedItems.push(item);
  emitEvent(state, 'c4_dropped', { x: actor.x, y: actor.y, actorId: actor.id });
  return item;
}

export function dropActiveItem(state, actor) {
  if (!actor || !actor.alive) return false;
  if (state.phase !== 'buy' && state.phase !== 'live' && state.phase !== 'planted') return false;

  // Drop C4 if C4 slot selected OR holding knife while carrying C4
  if (
    state.map.modeType !== 'hostage' &&
    !state.c4.planted &&
    state.c4.carrierId === actor.id &&
    (actor.activeSlot === 'c4' || (actor.activeSlot === 'melee' && !actor.weapons.primary))
  ) {
    spawnDroppedC4(state, actor, { toss: true });
    actor.activeSlot = actor.weapons.primary ? 'primary' : actor.weapons.secondary ? 'secondary' : 'melee';
    emitEvent(state, 'item_dropped', { kind: 'c4', weaponId: 'c4', actorId: actor.id, x: actor.x, y: actor.y });
    return true;
  }

  if (actor.activeSlot === 'primary' && actor.weapons.primary) {
    const oldW = actor.weapons.primary;
    if (oldW.reloading) {
      oldW.reloading = false;
      oldW.reloadTimer = 0;
      if (actor.id === state.controlledActorId) emitEvent(state, 'reload_cancel', { weaponId: oldW.id });
    }
    spawnDroppedWeapon(state, actor, oldW, 'primary', { toss: true });
    actor.weapons.primary = null;
    if (actor.id === 'player') state.economy.primary = null;
    actor.activeSlot = actor.weapons.secondary ? 'secondary' : 'melee';
    emitEvent(state, 'item_dropped', { kind: 'weapon', weaponId: oldW.id, actorId: actor.id, x: actor.x, y: actor.y });
    return true;
  }

  if (actor.activeSlot === 'secondary' && actor.weapons.secondary) {
    const oldW = actor.weapons.secondary;
    if (oldW.reloading) {
      oldW.reloading = false;
      oldW.reloadTimer = 0;
      if (actor.id === state.controlledActorId) emitEvent(state, 'reload_cancel', { weaponId: oldW.id });
    }
    spawnDroppedWeapon(state, actor, oldW, 'secondary', { toss: true });
    actor.weapons.secondary = null;
    if (actor.id === 'player') state.economy.secondary = null;
    actor.activeSlot = actor.weapons.primary ? 'primary' : 'melee';
    emitEvent(state, 'item_dropped', { kind: 'weapon', weaponId: oldW.id, actorId: actor.id, x: actor.x, y: actor.y });
    return true;
  }

  // Fallback: if holding knife & carrying C4, drop C4 even if player has a primary!
  if (
    state.map.modeType !== 'hostage' &&
    !state.c4.planted &&
    state.c4.carrierId === actor.id &&
    actor.activeSlot === 'melee'
  ) {
    spawnDroppedC4(state, actor, { toss: true });
    emitEvent(state, 'item_dropped', { kind: 'c4', weaponId: 'c4', actorId: actor.id, x: actor.x, y: actor.y });
    return true;
  }

  return false;
}

export function findNearestPickupItem(state, actor, maxDist = 46) {
  if (!actor || !actor.alive) return null;
  const layer = actor.layer || 0;
  let best = null;
  let bestDist = maxDist;
  for (const item of state.droppedItems) {
    if ((item.layer || 0) !== layer) continue;
    if (item.kind === 'c4' && actor.team !== 'T') continue;
    const d = Math.hypot(item.x - actor.x, item.y - actor.y);
    if (d <= bestDist) {
      bestDist = d;
      best = item;
    }
  }
  return best;
}

function equipGroundItem(state, actor, item, { allowSwap = false } = {}) {
  const idx = state.droppedItems.indexOf(item);
  if (idx < 0) return false;

  if (item.kind === 'c4') {
    if (actor.team !== 'T' || state.c4.planted || state.c4.carrierId) return false;
    state.droppedItems.splice(idx, 1);
    state.c4.carrierId = actor.id;
    emitEvent(state, 'item_pickup', { kind: 'c4', weaponId: 'c4', actorId: actor.id, x: actor.x, y: actor.y });
    return true;
  }

  const slot = item.slot === 'secondary' ? 'secondary' : 'primary';
  const existing = actor.weapons[slot];
  if (existing && !allowSwap) return false;

  state.droppedItems.splice(idx, 1);
  if (existing) {
    if (existing.reloading) {
      existing.reloading = false;
      existing.reloadTimer = 0;
      if (actor.id === state.controlledActorId) emitEvent(state, 'reload_cancel', { weaponId: existing.id });
    }
    spawnDroppedWeapon(state, actor, existing, slot, { toss: true });
  }

  const cfg = CS2_WEAPONS[item.weaponId];
  actor.weapons[slot] = {
    id: cfg.id,
    ammo: item.ammo,
    reserve: item.reserve,
    magSize: cfg.magSize,
    reloading: false,
    reloadTimer: 0,
    cooldown: 0.14,
  };
  if (actor.id === 'player') {
    state.economy[slot] = cfg.id;
  }
  if (slot === 'primary' || !actor.weapons.primary || allowSwap) {
    actor.activeSlot = slot;
  }
  emitEvent(state, 'item_pickup', { kind: 'weapon', weaponId: cfg.id, actorId: actor.id, x: actor.x, y: actor.y });
  return true;
}

function updateDroppedItems(state, dt) {
  for (let i = state.droppedItems.length - 1; i >= 0; i -= 1) {
    const item = state.droppedItems[i];
    if (item.pickupLockTimer > 0) {
      item.pickupLockTimer = Math.max(0, item.pickupLockTimer - dt);
    }
    const spd = Math.hypot(item.vx, item.vy);
    const iLayer = item.layer || 0;
    if (spd > 2) {
      const moved = moveCircleWithCollisions(state.map, item.x, item.y, item.vx * dt, item.vy * dt, 5.5, iLayer, state.dynWorld);
      if (Math.abs(moved.x - (item.x + item.vx * dt)) > 0.5) item.vx *= -0.35;
      if (Math.abs(moved.y - (item.y + item.vy * dt)) > 0.5) item.vy *= -0.35;
      item.x = moved.x;
      item.y = moved.y;
      const drag = Math.exp(-dt * 7.5);
      item.vx *= drag;
      item.vy *= drag;
    } else {
      item.vx = 0;
      item.vy = 0;
    }

    // Auto-pickup into empty matching slot (or C4 for T) on the same layer
    for (const actor of state.actors) {
      if (!actor.alive) continue;
      if ((actor.layer || 0) !== iLayer) continue;
      if (item.pickupLockTimer > 0 && item.droppedById === actor.id) continue;
      if (Math.hypot(actor.x - item.x, actor.y - item.y) <= 22) {
        if (equipGroundItem(state, actor, item, { allowSwap: false })) {
          break;
        }
      }
    }
  }
}

function attemptBuy(state, itemId, actorOverride = null, { dropToTeammate = false } = {}) {
  if (state.phase !== 'buy') {
    emitEvent(state, 'buy_rejected', { itemId, reason: 'NOT_BUY_PHASE' });
    return false;
  }
  const actor = actorOverride || state.player;
  const econ = actor.id === 'player' ? state.economy : findBotEconomy(state, actor);
  if (!econ) return false;
  const side = actor.team;

  const rememberBuy = () => {
    if (actor.id === 'player' && !dropToTeammate) {
      if (!state._currentRoundBuys) state._currentRoundBuys = [];
      state._currentRoundBuys.push(itemId);
      state.lastBuyItems = state._currentRoundBuys.slice();
    }
  };

  if (itemId === 'kevlar' || itemId === 'kevlar_helmet' || itemId === 'defuse_kit') {
    const eq = CS2_EQUIPMENT[itemId];
    if (eq.side !== 'BOTH' && eq.side !== side) {
      emitEvent(state, 'buy_rejected', { itemId, reason: 'WRONG_SIDE' });
      return false;
    }
    if (itemId === 'defuse_kit') {
      if (econ.defuseKit) {
        emitEvent(state, 'buy_rejected', { itemId, reason: 'ALREADY_OWNED' });
        return false;
      }
      if (econ.credits < eq.price) {
        emitEvent(state, 'buy_rejected', { itemId, reason: 'INSUFFICIENT_FUNDS' });
        return false;
      }
      econ.credits -= eq.price;
      econ.defuseKit = true;
      actor.defuseKit = true;
      rememberBuy();
      emitEvent(state, 'buy_success', { itemId, price: eq.price, credits: econ.credits, actorId: actor.id });
      return true;
    }

    if (itemId === 'kevlar') {
      if (econ.armor >= 100) {
        emitEvent(state, 'buy_rejected', { itemId, reason: 'ALREADY_OWNED' });
        return false;
      }
      if (econ.credits < eq.price) {
        emitEvent(state, 'buy_rejected', { itemId, reason: 'INSUFFICIENT_FUNDS' });
        return false;
      }
      econ.credits -= eq.price;
      econ.armor = 100;
      actor.armor = 100;
      rememberBuy();
      emitEvent(state, 'buy_success', { itemId, price: eq.price, credits: econ.credits, actorId: actor.id });
      return true;
    }

    if (itemId === 'kevlar_helmet') {
      if (econ.armor >= 100 && econ.helmet) {
        emitEvent(state, 'buy_rejected', { itemId, reason: 'ALREADY_OWNED' });
        return false;
      }
      const cost = econ.armor >= 100 ? eq.upgradePrice : eq.price;
      if (econ.credits < cost) {
        emitEvent(state, 'buy_rejected', { itemId, reason: 'INSUFFICIENT_FUNDS' });
        return false;
      }
      econ.credits -= cost;
      econ.armor = 100;
      econ.helmet = true;
      actor.armor = 100;
      actor.helmet = true;
      rememberBuy();
      emitEvent(state, 'buy_success', { itemId, price: cost, credits: econ.credits, actorId: actor.id });
      return true;
    }
  }

  const gCfg = CS2_GRENADES[itemId];
  if (gCfg) {
    if (gCfg.side !== 'BOTH' && gCfg.side !== side) {
      emitEvent(state, 'buy_rejected', { itemId, reason: 'WRONG_SIDE' });
      return false;
    }
    const curCount = econ.grenades[itemId] || 0;
    if (curCount >= gCfg.maxCarry || getTotalGrenades(econ.grenades) >= ECONOMY_CONFIG.maxGrenadesTotal) {
      emitEvent(state, 'buy_rejected', { itemId, reason: 'MAX_CHARGES' });
      return false;
    }
    if (econ.credits < gCfg.price) {
      emitEvent(state, 'buy_rejected', { itemId, reason: 'INSUFFICIENT_FUNDS' });
      return false;
    }
    econ.credits -= gCfg.price;
    econ.grenades[itemId] = curCount + 1;
    actor.grenades[itemId] = curCount + 1;
    rememberBuy();
    emitEvent(state, 'buy_success', { itemId, price: gCfg.price, credits: econ.credits, actorId: actor.id });
    return true;
  }

  const wCfg = CS2_WEAPONS[itemId];
  if (!wCfg || wCfg.slot === 'melee') {
    emitEvent(state, 'buy_rejected', { itemId, reason: 'INVALID_ITEM' });
    return false;
  }
  if (wCfg.side !== 'BOTH' && wCfg.side !== side) {
    emitEvent(state, 'buy_rejected', { itemId, reason: 'WRONG_SIDE' });
    return false;
  }
  // Enforce authentic CS2 team Loadout for human player
  if (actor.id === 'player' && wCfg.slot !== 'zeus' && state.loadout) {
    const allowed = getLoadoutWeaponIds(state.loadout, side);
    if (!allowed.includes(itemId)) {
      emitEvent(state, 'buy_rejected', { itemId, reason: 'NOT_IN_LOADOUT' });
      return false;
    }
  }
  if (!dropToTeammate) {
    if (wCfg.slot === 'zeus' && econ.zeus) {
      emitEvent(state, 'buy_rejected', { itemId, reason: 'ALREADY_OWNED' });
      return false;
    }
    if (wCfg.slot === 'primary' && econ.primary === itemId) {
      emitEvent(state, 'buy_rejected', { itemId, reason: 'ALREADY_OWNED' });
      return false;
    }
    if (wCfg.slot === 'secondary' && econ.secondary === itemId) {
      emitEvent(state, 'buy_rejected', { itemId, reason: 'ALREADY_OWNED' });
      return false;
    }
  }
  if (econ.credits < wCfg.price) {
    emitEvent(state, 'buy_rejected', { itemId, reason: 'INSUFFICIENT_FUNDS' });
    return false;
  }

  econ.credits -= wCfg.price;
  if (dropToTeammate && (wCfg.slot === 'primary' || wCfg.slot === 'secondary')) {
    const freshInst = createWeaponInstance(itemId);
    spawnDroppedWeapon(state, actor, freshInst, wCfg.slot, { toss: true });
    emitEvent(state, 'buy_success', { itemId, price: wCfg.price, credits: econ.credits, actorId: actor.id, dropped: true });
    return true;
  }

  if (wCfg.slot === 'zeus') {
    econ.zeus = true;
    actor.weapons.zeus = createWeaponInstance('zeus');
    actor.activeSlot = 'zeus';
  } else if (wCfg.slot === 'primary') {
    if (actor.weapons.primary) {
      spawnDroppedWeapon(state, actor, actor.weapons.primary, 'primary', { toss: true });
    }
    econ.primary = itemId;
    actor.weapons.primary = createWeaponInstance(itemId);
    actor.activeSlot = 'primary';
  } else if (wCfg.slot === 'secondary') {
    if (actor.weapons.secondary && !STARTER_PISTOLS.has(actor.weapons.secondary.id)) {
      spawnDroppedWeapon(state, actor, actor.weapons.secondary, 'secondary', { toss: true });
    }
    econ.secondary = itemId;
    actor.weapons.secondary = createWeaponInstance(itemId);
    actor.activeSlot = 'secondary';
  }

  rememberBuy();
  emitEvent(state, 'buy_success', { itemId, price: wCfg.price, credits: econ.credits, actorId: actor.id });
  return true;
}

function performAutobuy(state, actor) {
  if (state.phase !== 'buy' || !actor) return;
  const side = actor.team;
  const allowed = getLoadoutWeaponIds(state.loadout, side);
  const pickFirst = (cands) => cands.find((id) => allowed.includes(id));
  attemptBuy(state, 'kevlar_helmet', actor);
  if (side === 'CT') attemptBuy(state, 'defuse_kit', actor);
  const riflePref = side === 'T'
    ? ['ak47', 'sg553', 'galil', 'mac10', 'mp7', 'ump45']
    : ['m4a1s', 'm4a4', 'aug', 'famas', 'mp9', 'mp7', 'ump45'];
  const rifle = pickFirst(riflePref);
  if (rifle) attemptBuy(state, rifle, actor);
  attemptBuy(state, 'smoke', actor);
  attemptBuy(state, 'flashbang', actor);
  attemptBuy(state, 'he', actor);
  attemptBuy(state, side === 'T' ? 'molotov' : 'incendiary', actor);
}

function getLossBonus(streak) {
  const idx = Math.max(0, Math.min(4, streak - 1));
  return Math.min(ECONOMY_CONFIG.lossMax, ECONOMY_CONFIG.lossBase + idx * ECONOMY_CONFIG.lossStep);
}

export function finishRound(state, winnerTeam, reason) {
  if (state.roundRewardPaid) return;
  state.roundRewardPaid = true;

  const loserTeam = winnerTeam === 'T' ? 'CT' : 'T';
  state.score[winnerTeam] += 1;
  state.lossStreak[winnerTeam] = 0;
  state.lossStreak[loserTeam] += 1;

  const winAmount =
    reason === 'C4_EXPLODED' || reason === 'C4_DEFUSED' || reason === 'HOSTAGE_RESCUED'
      ? ECONOMY_CONFIG.winObjReward
      : ECONOMY_CONFIG.winReward;
  const lossAmount = getLossBonus(state.lossStreak[loserTeam]);

  const playerWon = winnerTeam === state.playerSide;
  const prevPlayerCredits = state.economy.credits;
  const playerDelta = playerWon ? winAmount : lossAmount;
  state.economy.credits = Math.min(ECONOMY_CONFIG.maxCredits, prevPlayerCredits + playerDelta);

  if (!state.player.alive) {
    state.economy.primary = null;
    state.economy.secondary = getDefaultPistolId(state.playerSide, state.loadout);
    state.economy.armor = 0;
    state.economy.helmet = false;
    state.economy.defuseKit = false;
    state.economy.zeus = false;
    state.economy.grenades = createEmptyGrenades();
  } else {
    state.economy.primary = state.player.weapons.primary ? state.player.weapons.primary.id : null;
    state.economy.secondary = state.player.weapons.secondary ? state.player.weapons.secondary.id : getDefaultPistolId(state.playerSide, state.loadout);
    state.economy.armor = state.player.armor;
    state.economy.helmet = state.player.helmet;
    state.economy.defuseKit = state.player.defuseKit;
    state.economy.zeus = Boolean(state.player.weapons.zeus && state.player.weapons.zeus.ammo > 0);
    state.economy.grenades = { ...state.player.grenades };
  }

  for (const team of ['T', 'CT']) {
    const teamReward = team === winnerTeam ? winAmount : lossAmount;
    const list = state.botEconomies[team];
    for (let i = 0; i < list.length; i += 1) {
      list[i].credits = Math.min(ECONOMY_CONFIG.maxCredits, list[i].credits + teamReward);
    }
  }
  for (const bot of state.bots) {
    const econ = findBotEconomy(state, bot);
    if (!econ) continue;
    if (!bot.alive) {
      econ.primary = null;
      econ.secondary = null;
      econ.armor = 0;
      econ.helmet = false;
      econ.defuseKit = false;
      econ.grenades = createEmptyGrenades();
    } else {
      econ.primary = bot.weapons.primary ? bot.weapons.primary.id : null;
      econ.secondary = bot.weapons.secondary ? bot.weapons.secondary.id : null;
      econ.armor = bot.armor;
      econ.helmet = bot.helmet;
      econ.defuseKit = bot.defuseKit;
      econ.grenades = { ...bot.grenades };
    }
  }

  // Compute Hotline Miami D -> S round rating
  let hotlineRank = null;
  if (state.mode === 'hotline') {
    const speedBonus = Math.round(state.roundTimer * 18);
    const noDmgBonus = state.hotlineDamageTaken === 0 && playerWon ? 1200 : 0;
    const totalPts = state.hotlineScore + speedBonus + noDmgBonus + (playerWon ? 800 : 0);
    state.hotlineScore = totalPts;
    hotlineRank =
      totalPts >= 5200 ? 'S'
        : totalPts >= 3900 ? 'A+'
        : totalPts >= 2900 ? 'A'
        : totalPts >= 2000 ? 'B'
        : totalPts >= 1200 ? 'C'
        : 'D';
    state.hotlineRank = hotlineRank;
  }

  // Pick round MVP from winning team
  const winnerActors = state.actors.filter((a) => a.team === winnerTeam);
  let mvpActor = winnerActors[0] || state.player;
  let mvpBest = -1;
  for (const a of winnerActors) {
    const st = state.scoreboardStats[a.id];
    const pts = (a.id === 'player' ? state.playerRoundKills * 3 : (st ? st.kills : 0)) + (a.alive ? 1 : 0);
    if (pts > mvpBest) {
      mvpBest = pts;
      mvpActor = a;
    }
  }
  const playerMvp = mvpActor && mvpActor.id === 'player' && playerWon;

  // Check Halftime & Overtime (Competitive & Wingman)
  let halftimeTriggered = false;
  let overtimeTriggered = false;
  const totalRoundsPlayed = state.score.T + state.score.CT;
  const halfAt = state.mode === 'wingman' ? 4 : MATCH_CONFIG.halftimeRound;
  if ((state.mode === 'competitive' || state.mode === 'wingman') && !state.halftimeDone && totalRoundsPlayed === halfAt) {
    state.halftimeDone = true;
    halftimeTriggered = true;
  }

  const baseGoal = state.mode === 'wingman' ? 5 : MATCH_CONFIG.winsToWin;
  if ((state.mode === 'competitive' || state.mode === 'wingman') && state.score.T === state.winsTarget - 1 && state.score.CT === state.winsTarget - 1) {
    state.overtime = true;
    state.winsTarget = Math.max(state.winsTarget, state.score.T + MATCH_CONFIG.overtimeStep);
    overtimeTriggered = true;
  }

  state.lastRoundOutcome = {
    winner: winnerTeam,
    playerWon,
    reason,
    reward: state.economy.credits - prevPlayerCredits,
    plantBonusPaid: state.c4.plantBonusPaid,
    siteId: state.c4.siteId,
    roundNumber: state.roundNumber,
    mvpName: mvpActor ? mvpActor.name : '',
    playerMvp,
    playerRoundKills: state.playerRoundKills,
    playerRoundDamage: state.playerRoundDamage,
    playerRoundHeadshots: state.playerRoundHeadshots,
    halftimeTriggered,
    overtimeTriggered,
    hotlineRank,
    hotlineScore: state.hotlineScore,
    hotlineMaxCombo: state.hotlineMaxCombo,
  };

  if (state.mode === 'practice' && state.reverseSignal.lastDetection) {
    state.reverseSignal.trainingEcho = {
      x: state.reverseSignal.lastDetection.x,
      y: state.reverseSignal.lastDetection.y,
      age: 0,
      maxAge: TIMERS_CONFIG.reverseSignalEchoFade,
    };
  }

  emitEvent(state, 'reload_cancel', {});
  dispatchCommand(state, { type: 'CLEAR_INPUT' });

  const winsGoal = state.mode === 'practice' ? 999 : (state.overtime ? state.winsTarget : baseGoal);
  const isMatchOver =
    state.mode !== 'practice' &&
    (state.score.T >= winsGoal || state.score.CT >= winsGoal);

  state.phase = isMatchOver ? 'match_end' : 'round_end';

  emitEvent(state, 'round_end', {
    winner: winnerTeam,
    reason,
    matchOver: isMatchOver,
    halftimeTriggered,
    overtimeTriggered,
    hotlineRank,
  });
}

function applyHalftimeSwap(state) {
  const prevT = state.score.T;
  state.score.T = state.score.CT;
  state.score.CT = prevT;
  state.lossStreak = { T: 0, CT: 0 };
  state.playerSide = state.playerSide === 'T' ? 'CT' : 'T';
  state.economy = {
    credits: ECONOMY_CONFIG.startCredits,
    primary: null,
    secondary: getDefaultPistolId(state.playerSide, state.loadout),
    armor: 0,
    helmet: false,
    defuseKit: false,
    zeus: false,
    grenades: createEmptyGrenades(),
  };
  state.botEconomies = createInitialBotEconomies();
  // Swap remote player sides if in LAN
  for (const meta of Object.values(state.remotePlayers || {})) {
    meta.team = meta.team === 'T' ? 'CT' : 'T';
  }
  emitEvent(state, 'halftime', { newPlayerSide: state.playerSide });
}

function resetMatchState(state, mode, options = {}) {
  state.mode = mode || state.mode;
  if (options.mapId) {
    state.mapId = options.mapId;
    state.map = getMapById(options.mapId);
  }
  if (options.playerSide === 'T' || options.playerSide === 'CT') {
    state.playerSide = options.playerSide;
  }
  if (typeof options.playerName === 'string') {
    state.playerName = normalizePlayerName(options.playerName);
  }
  if (options.difficulty && BOT_DIFFICULTIES[options.difficulty]) {
    state.difficulty = options.difficulty;
  }
  if (options.hotlineMask && HOTLINE_MASKS[options.hotlineMask]) {
    state.hotlineMask = options.hotlineMask;
  }
  if (options.loadout) {
    state.loadout = normalizeLoadout(options.loadout);
  }
  state._currentRoundBuys = [];
  state.roundNumber = 1;
  state.halftimeDone = false;
  state.overtime = false;
  state.winsTarget = state.mode === 'wingman' ? 5 : MATCH_CONFIG.winsToWin;
  state.score = { T: 0, CT: 0 };
  state.lossStreak = { T: 0, CT: 0 };
  state.killFeed = [];
  state.scoreboardStats = {};
  const startCreds =
    state.mode === 'practice'
      ? ECONOMY_CONFIG.maxCredits
      : state.mode === 'hotline'
      ? ECONOMY_CONFIG.hotlineStartCredits
      : ECONOMY_CONFIG.startCredits;
  state.economy = {
    credits: startCreds,
    primary: null,
    secondary: getDefaultPistolId(state.playerSide, state.loadout),
    armor: 0,
    helmet: false,
    defuseKit: false,
    zeus: false,
    grenades: createEmptyGrenades(),
  };
  state.botEconomies = createInitialBotEconomies();
  if (state.mode === 'hotline') {
    for (const team of ['T', 'CT']) {
      for (const e of state.botEconomies[team]) e.credits = ECONOMY_CONFIG.hotlineStartCredits;
    }
  }
  state.trainingSnapshot = null;
  setupRound(state, { preserveTrainingEcho: false });
}

function performTrainingRetry(state) {
  if (state.mode !== 'practice') return false;
  if (state.phase === 'title' || state.phase === 'match_end') return false;

  if (state.reverseSignal.lastDetection) {
    state.reverseSignal.trainingEcho = {
      x: state.reverseSignal.lastDetection.x,
      y: state.reverseSignal.lastDetection.y,
      age: 0,
      maxAge: TIMERS_CONFIG.reverseSignalEchoFade,
    };
  }

  if (state.trainingSnapshot) {
    state.economy = cloneSnapshot(state.trainingSnapshot.economy);
    state.roundNumber = state.trainingSnapshot.roundNumber;
  }

  setupRound(state, { preserveTrainingEcho: true });
  beginLivePhase(state);
  emitEvent(state, 'training_retry', {
    hasEcho: Boolean(state.reverseSignal.trainingEcho),
  });
  return true;
}

function getMaskConfig(state, actor) {
  if (!actor || state.mode !== 'hotline') return null;
  const id = actor.maskId || (actor.isPlayer ? state.hotlineMask : null);
  return id ? HOTLINE_MASKS[id] || null : null;
}

function addSoundRipple(state, x, y, layer, maxRadius = 64, kind = 'step', team = null) {
  if (!state.soundRipples) state.soundRipples = [];
  state.soundRipples.push({
    id: state.nextEntityId++,
    x,
    y,
    layer: layer || 0,
    age: 0,
    maxAge: kind === 'fire' ? 0.55 : 0.45,
    maxRadius,
    kind,
    team,
  });
  if (state.soundRipples.length > 28) {
    state.soundRipples.shift();
  }
}

export function breakDestructibleTile(state, tx, ty, layer, tileKind, hitX, hitY) {
  const key = tileKey(layer || 0, tx, ty);
  if (state.dynWorld.brokenTiles.has(key)) return false;
  state.dynWorld.brokenTiles.add(key);
  const ts = state.map.tileSize;
  const cx = hitX ?? (tx + 0.5) * ts;
  const cy = hitY ?? (ty + 0.5) * ts;
  if (tileKind === 4) {
    emitEvent(state, 'glass_break', { tx, ty, layer: layer || 0, x: cx, y: cy });
    addSoundRipple(state, cx, cy, layer || 0, 120, 'break', null);
  } else if (tileKind === 5) {
    emitEvent(state, 'vent_break', { tx, ty, layer: layer || 0, x: cx, y: cy });
    addSoundRipple(state, cx, cy, layer || 0, 130, 'break', null);
  }
  return true;
}

export function findNearestDoor(state, actor, maxDist = 42) {
  if (!actor || !actor.alive || !state.doors || state.doors.length === 0) return null;
  const layer = actor.layer || 0;
  let best = null;
  let bestDist = maxDist;
  for (const d of state.doors) {
    if ((d.layer || 0) !== layer) continue;
    const dist = Math.hypot(d.x - actor.x, d.y - actor.y);
    if (dist <= bestDist) {
      bestDist = dist;
      best = d;
    }
  }
  return best;
}

export function interactDoor(state, actor, door, { kick = false } = {}) {
  if (!actor || !actor.alive || !door) return false;
  if (door.kickCooldown > 0) return false;
  const key = tileKey(door.layer || 0, door.tx, door.ty);
  const opening = !door.open;
  door.open = opening;
  door.kickCooldown = 0.25;
  if (opening) {
    state.dynWorld.openDoors.add(key);
  } else {
    state.dynWorld.openDoors.delete(key);
  }

  let stunnedCount = 0;
  if (opening && kick) {
    const mask = getMaskConfig(state, actor);
    const kickRange = COMBAT_CONFIG.doorKickRange * (mask?.doorKickMult || 1.0);
    const stunDur = mask?.doorStunDuration || COMBAT_CONFIG.doorStunDuration;
    const doorDmg = mask?.doorDamage || 0;
    for (const other of state.actors) {
      if (!other.alive || other.team === actor.team) continue;
      if ((other.layer || 0) !== (door.layer || 0)) continue;
      const dist = Math.hypot(other.x - door.x, other.y - door.y);
      if (dist <= kickRange) {
        other.stunTimer = Math.max(other.stunTimer || 0, stunDur);
        if (!other.isHumanControlled) {
          other.aiState = 'blinded';
          other.blindTimer = Math.max(other.blindTimer || 0, stunDur);
        }
        stunnedCount += 1;
        if (doorDmg > 0) {
          applyDamage(state, other, doorDmg, {
            attackerId: actor.id,
            attackerTeam: actor.team,
            weaponId: 'knife',
            armorPen: 0.9,
            headshot: false,
            hitAngle: Math.atan2(other.y - door.y, other.x - door.x),
          });
        }
      }
    }
  }

  emitEvent(state, 'door_toggle', {
    doorId: door.id,
    open: door.open,
    kicked: Boolean(opening && kick),
    material: door.material || 'wood',
    stunnedCount,
    x: door.x,
    y: door.y,
    layer: door.layer || 0,
  });
  addSoundRipple(state, door.x, door.y, door.layer || 0, kick ? 115 : 75, 'door', actor.team);
  return true;
}

function checkFloorPortals(state, actor, prevX, prevY) {
  for (const p of state.map.floorPortals || []) {
    const side = passageFrom(p, actor.layer || 0);
    if (!side) continue;
    let x = actor.x, y = actor.y;
    if (p.direction) {
      const dx = side.destX - side.x, dy = side.destY - side.y;
      const length = Math.hypot(dx, dy);
      if (!length) continue;
      const midX = (side.x + side.destX) / 2, midY = (side.y + side.destY) / 2;
      const oldDepth = (prevX - midX) * dx + (prevY - midY) * dy;
      const depth = (x - midX) * dx + (y - midY) * dy;
      if (oldDepth > 0 || depth <= 0) continue;
      const fraction = -oldDepth / (depth - oldDepth);
      const crossX = prevX + (x - prevX) * fraction;
      const crossY = prevY + (y - prevY) * fraction;
      if (Math.abs((crossX - midX) * dy - (crossY - midY) * dx) > length * p.halfWidth) continue;
    } else {
      // V3 editor portals may connect distant coordinates. Trigger on entry only.
      const r = p.radius || 24;
      if (Math.hypot(x - side.x, y - side.y) > r || Math.hypot(prevX - side.x, prevY - side.y) <= r) continue;
      x = side.destX;
      y = side.destY;
    }
    if (circleHitsSolid(state.map, x, y, actor.radius, side.targetLayer, state.dynWorld)) continue;
    Object.assign(actor, { x, y, layer: side.targetLayer });
    emitEvent(state, 'layer_change', { actorId: actor.id, isPlayer: actor.id === state.controlledActorId,
      layer: actor.layer, portalName: p.name, x, y });
    return true;
  }
  return false;
}

function handleRadioCommand(state, actor, radio) {
  if (!actor || !actor.alive) return;
  const allies = state.bots.filter((b) => b.alive && !b.isHumanControlled && b.team === actor.team);
  let text = '';

  if (radio === 'FOLLOW') {
    text = 'За мной!';
    for (const b of allies) {
      b.radioOrder = { type: 'FOLLOW', targetActorId: actor.id, timer: 16 };
      b.path = [];
    }
  } else if (radio === 'HOLD') {
    text = 'Держать позицию!';
    for (const b of allies) {
      b.radioOrder = { type: 'HOLD', x: b.x, y: b.y, layer: b.layer || 0, timer: 18 };
      b.path = [];
    }
  } else if (radio === 'GO_A' || radio === 'GO_B') {
    const siteId = radio === 'GO_A' ? 'A' : 'B';
    text = `Идём на ${siteId}!`;
    const site = state.map.sites.find((s) => s.id === siteId) || state.map.sites[0];
    if (site) {
      for (const b of allies) {
        b.targetSiteId = site.id;
        b.radioOrder = { type: 'GO_SITE', siteId: site.id, x: site.x, y: site.y, layer: site.layer || 0, timer: 22 };
        b.path = [];
      }
    }
  } else if (radio === 'DROP_WEAPON') {
    text = 'Сбрось оружие!';
    let donor = null;
    let bestDist = Infinity;
    for (const b of allies) {
      const econ = findBotEconomy(state, b);
      const canBuyDrop = state.phase === 'buy' && econ && econ.credits >= 2700;
      const canGiveOwn = Boolean(b.weapons.primary);
      if (!canBuyDrop && !canGiveOwn) continue;
      const d = Math.hypot(b.x - actor.x, b.y - actor.y);
      if (d < bestDist) {
        bestDist = d;
        donor = b;
      }
    }
    if (donor) {
      const econ = findBotEconomy(state, donor);
      const rifleId = donor.team === 'T' ? 'ak47' : 'm4a4';
      const riflePrice = CS2_WEAPONS[rifleId].price;
      let droppedInst = null;
      if (state.phase === 'buy' && econ && econ.credits >= riflePrice) {
        econ.credits -= riflePrice;
        droppedInst = createWeaponInstance(rifleId);
      } else if (donor.weapons.primary) {
        droppedInst = donor.weapons.primary;
        donor.weapons.primary = null;
        if (econ) econ.primary = null;
        donor.activeSlot = donor.weapons.secondary ? 'secondary' : 'melee';
      }
      if (droppedInst) {
        const ang = Math.atan2(actor.y - donor.y, actor.x - donor.x);
        const item = {
          id: state.nextEntityId++,
          kind: 'weapon',
          weaponId: droppedInst.id,
          slot: 'primary',
          ammo: droppedInst.ammo,
          reserve: droppedInst.reserve,
          magSize: droppedInst.magSize,
          x: actor.x - Math.cos(ang) * 18,
          y: actor.y - Math.sin(ang) * 18,
          layer: actor.layer || 0,
          vx: Math.cos(ang) * 70,
          vy: Math.sin(ang) * 70,
          pickupLockTimer: 0.12,
          droppedById: donor.id,
        };
        state.droppedItems.push(item);
        emitEvent(state, 'item_dropped', { kind: 'weapon', weaponId: droppedInst.id, actorId: donor.id, x: item.x, y: item.y });
        text = `${donor.name} скинул ${CS2_WEAPONS[droppedInst.id].shortName}`;
      }
    }
  }

  emitEvent(state, 'radio_command', { radio, actorId: actor.id, actorName: actor.name, text });
}

function resolveCommandActor(state, cmd) {
  if (cmd.actorId) {
    const found = state.actors.find((a) => a.id === cmd.actorId);
    if (found) return found;
  }
  return getControlledActor(state);
}

export function dispatchCommand(state, cmd) {
  if (!cmd || !cmd.type) return state;

  switch (cmd.type) {
    case 'SET_LOADOUT_OPTIONS': {
      if (cmd.mapId) {
        state.mapId = cmd.mapId;
        state.map = getMapById(cmd.mapId);
      }
      if (cmd.playerSide === 'T' || cmd.playerSide === 'CT') {
        state.playerSide = cmd.playerSide;
        state.economy.secondary = getDefaultPistolId(state.playerSide, state.loadout);
      }
      if (typeof cmd.playerName === 'string') {
        state.playerName = normalizePlayerName(cmd.playerName);
        if (state.player) {
          state.player.name = state.playerName;
          ensureScoreboardEntry(state, state.player);
        }
      }
      if (cmd.difficulty && BOT_DIFFICULTIES[cmd.difficulty]) {
        state.difficulty = cmd.difficulty;
      }
      if (cmd.hotlineMask && HOTLINE_MASKS[cmd.hotlineMask]) {
        state.hotlineMask = cmd.hotlineMask;
      }
      if (cmd.loadout) {
        state.loadout = normalizeLoadout(cmd.loadout);
        if (state.phase === 'title') {
          state.economy.secondary = getDefaultPistolId(state.playerSide, state.loadout);
        }
      }
      if (state.phase === 'title') {
        initRoundActors(state);
      }
      break;
    }
    case 'START_MATCH': {
      resetMatchState(state, cmd.mode || 'competitive', cmd);
      emitEvent(state, 'match_started', { mode: state.mode });
      break;
    }
    case 'START_TRAINING': {
      resetMatchState(state, 'practice', cmd);
      emitEvent(state, 'match_started', { mode: 'practice' });
      break;
    }
    case 'RESTART_MATCH': {
      resetMatchState(state, state.mode, cmd);
      emitEvent(state, 'match_started', { mode: state.mode });
      break;
    }
    case 'BUY_ITEM': {
      const actor = cmd.actorId ? state.actors.find((a) => a.id === cmd.actorId) : state.player;
      attemptBuy(state, cmd.itemId, actor, { dropToTeammate: Boolean(cmd.dropToTeammate) });
      break;
    }
    case 'AUTOBUY': {
      const actor = cmd.actorId ? state.actors.find((a) => a.id === cmd.actorId) : state.player;
      performAutobuy(state, actor);
      break;
    }
    case 'REBUY': {
      const actor = cmd.actorId ? state.actors.find((a) => a.id === cmd.actorId) : state.player;
      const list = Array.isArray(state.lastBuyItems) ? state.lastBuyItems.slice() : [];
      for (const itemId of list) {
        attemptBuy(state, itemId, actor);
      }
      break;
    }
    case 'SKIP_BUY': {
      beginLivePhase(state);
      break;
    }
    case 'NEXT_ROUND': {
      if (state.phase === 'round_end') {
        const doHalf = Boolean(state.lastRoundOutcome && state.lastRoundOutcome.halftimeTriggered);
        const doOT = Boolean(state.lastRoundOutcome && state.lastRoundOutcome.overtimeTriggered);
        state.roundNumber += 1;
        state._currentRoundBuys = [];
        if (doHalf) {
          applyHalftimeSwap(state);
        }
        if (doOT || state.overtime) {
          state.economy.credits = Math.max(state.economy.credits, ECONOMY_CONFIG.overtimeCredits);
          for (const team of ['T', 'CT']) {
            for (const e of state.botEconomies[team]) {
              e.credits = Math.max(e.credits, ECONOMY_CONFIG.overtimeCredits);
            }
          }
        }
        setupRound(state, { preserveTrainingEcho: state.mode === 'practice' });
        emitEvent(state, 'next_round', { roundNumber: state.roundNumber, halftime: doHalf, overtime: state.overtime });
      }
      break;
    }
    case 'TRAINING_RETRY': {
      performTrainingRetry(state);
      break;
    }
    case 'SELECT_SLOT': {
      const p = resolveCommandActor(state, cmd);
      if (!p || !p.alive) break;
      const curW = getActorWeaponInstance(p);
      let switched = false;
      if (cmd.slot === 'primary' && p.weapons.primary && p.activeSlot !== 'primary') {
        p.activeSlot = 'primary';
        switched = true;
      } else if (cmd.slot === 'secondary' && p.weapons.secondary && p.activeSlot !== 'secondary') {
        p.activeSlot = 'secondary';
        switched = true;
      } else if (cmd.slot === 'melee' && p.activeSlot !== 'melee') {
        p.activeSlot = 'melee';
        switched = true;
      } else if (cmd.slot === 'zeus' && p.weapons.zeus && p.weapons.zeus.ammo > 0 && p.activeSlot !== 'zeus') {
        p.activeSlot = 'zeus';
        switched = true;
      } else if (cmd.slot === 'grenade') {
        const owned = getOwnedGrenadeTypes(p);
        if (owned.length > 0) {
          if (cmd.grenadeType && owned.includes(cmd.grenadeType)) {
            p.activeGrenadeType = cmd.grenadeType;
            p.activeSlot = 'grenade';
            switched = true;
          } else if (p.activeSlot !== 'grenade') {
            p.activeGrenadeType = owned.includes(p.activeGrenadeType) ? p.activeGrenadeType : owned[0];
            p.activeSlot = 'grenade';
            switched = true;
          } else {
            const idx = owned.indexOf(p.activeGrenadeType);
            p.activeGrenadeType = owned[(idx + 1) % owned.length];
            switched = true;
          }
        }
      } else if (
        cmd.slot === 'c4' &&
        state.map.modeType !== 'hostage' &&
        !state.c4.planted &&
        state.c4.carrierId === p.id &&
        p.activeSlot !== 'c4'
      ) {
        p.activeSlot = 'c4';
        switched = true;
      }
      if (switched) {
        p.scoped = false;
      }
      if (switched && curW && curW.reloading) {
        curW.reloading = false;
        curW.reloadTimer = 0;
        if (p.id === state.controlledActorId) {
          emitEvent(state, 'reload_cancel', { weaponId: curW.id });
        }
      }
      break;
    }
    case 'CYCLE_WEAPON': {
      const p = resolveCommandActor(state, cmd);
      if (!p || !p.alive) break;
      const items = [];
      if (p.weapons.primary) items.push({ slot: 'primary' });
      if (p.weapons.secondary) items.push({ slot: 'secondary' });
      items.push({ slot: 'melee' });
      if (p.weapons.zeus && p.weapons.zeus.ammo > 0) items.push({ slot: 'zeus' });
      for (const gType of getOwnedGrenadeTypes(p)) {
        items.push({ slot: 'grenade', grenadeType: gType });
      }
      if (state.map.modeType !== 'hostage' && !state.c4.planted && state.c4.carrierId === p.id) {
        items.push({ slot: 'c4' });
      }
      if (items.length <= 1) break;
      let curIdx = items.findIndex((it) =>
        it.slot === 'grenade'
          ? (p.activeSlot === 'grenade' && p.activeGrenadeType === it.grenadeType)
          : it.slot === p.activeSlot
      );
      if (curIdx < 0) curIdx = 0;
      const step = cmd.dir < 0 ? -1 : 1;
      const next = items[(curIdx + step + items.length) % items.length];
      dispatchCommand(state, { type: 'SELECT_SLOT', slot: next.slot, grenadeType: next.grenadeType, actorId: p.id });
      break;
    }
    case 'THROW_HELD_GRENADE': {
      if ((state.phase !== 'live' && state.phase !== 'planted') || state.paused) break;
      const p = resolveCommandActor(state, cmd);
      if (!p || !p.alive || p.activeSlot !== 'grenade') break;
      const owned = getOwnedGrenadeTypes(p);
      const gType = (p.activeGrenadeType && (p.grenades[p.activeGrenadeType] || 0) > 0) ? p.activeGrenadeType : owned[0];
      if (gType) {
        const target = cmd.x !== undefined && cmd.y !== undefined ? { x: cmd.x, y: cmd.y } : null;
        const ok = tryThrowGrenade(state, p, gType, target, { shortThrow: Boolean(cmd.shortThrow) });
        if (ok) {
          const rest = getOwnedGrenadeTypes(p);
          if (rest.length > 0 && (p.grenades[gType] || 0) > 0) {
            p.activeGrenadeType = gType;
          } else {
            p.activeSlot = p.weapons.primary ? 'primary' : p.weapons.secondary ? 'secondary' : 'melee';
            p.activeGrenadeType = rest[0] || null;
          }
        }
      }
      break;
    }
    case 'TOGGLE_ALT_FIRE': {
      const p = resolveCommandActor(state, cmd);
      if (!p || !p.alive) break;
      const w = getActorWeaponInstance(p);
      const cfg = w ? CS2_WEAPONS[w.id] : null;
      if (!cfg) break;
      if (cfg.canToggleSilencer) {
        w.silenced = !w.silenced;
        emitEvent(state, 'silencer_toggle', { weaponId: cfg.id, silenced: w.silenced, isPlayer: p.id === state.controlledActorId, x: p.x, y: p.y, layer: p.layer || 0 });
      } else if (cfg.canBurst) {
        w.burstMode = !w.burstMode;
        emitEvent(state, 'burst_toggle', { weaponId: cfg.id, burstMode: w.burstMode, isPlayer: p.id === state.controlledActorId });
      }
      break;
    }
    case 'EXECUTE_DOWNED': {
      if (state.phase !== 'live' && state.phase !== 'planted') break;
      const p = resolveCommandActor(state, cmd);
      if (!p || !p.alive) break;
      const pLayer = p.layer || 0;
      const downed = state.actors.find(
        (a) => a.alive && a.team !== p.team && (a.layer || 0) === pLayer && a.downedTimer > 0 && Math.hypot(a.x - p.x, a.y - p.y) <= 44
      );
      if (downed) {
        downed.downedTimer = 0;
        if (state.mode === 'hotline') {
          state.hotlineScore = (state.hotlineScore || 0) + 900;
        }
        applyDamage(state, downed, 999, {
          attackerId: p.id,
          attackerTeam: p.team,
          weaponId: 'knife',
          armorPen: 1.0,
          headshot: true,
          execution: true,
          hitAngle: Math.atan2(downed.y - p.y, downed.x - p.x),
        });
        emitEvent(state, 'execution_finish', { x: downed.x, y: downed.y, layer: pLayer, victimName: downed.name });
      }
      break;
    }
    case 'TOGGLE_SCOPE': {
      const p = resolveCommandActor(state, cmd);
      if (!p || !p.alive) break;
      const w = getActorWeaponInstance(p);
      const cfg = w ? CS2_WEAPONS[w.id] : null;
      if (cfg && cfg.hasScope && !w.reloading) {
        p.scoped = typeof cmd.scoped === 'boolean' ? cmd.scoped : !p.scoped;
        emitEvent(state, 'scope_toggle', {
          scoped: p.scoped,
          weaponId: cfg.id,
          isPlayer: p.id === state.controlledActorId,
          x: p.x,
          y: p.y,
        });
      } else {
        p.scoped = false;
      }
      break;
    }
    case 'KNIFE_HEAVY': {
      if (state.phase !== 'live' && state.phase !== 'planted') break;
      const p = resolveCommandActor(state, cmd);
      if (!p || !p.alive || p.activeSlot !== 'melee') break;
      const w = p.weapons.melee;
      if (w && w.cooldown <= 0) {
        fireActorWeapon(state, p, { heavy: true });
      }
      break;
    }
    case 'INTERACT_DOOR': {
      if (state.phase !== 'buy' && state.phase !== 'live' && state.phase !== 'planted') break;
      const p = resolveCommandActor(state, cmd);
      const door = findNearestDoor(state, p, 44);
      if (door) {
        interactDoor(state, p, door, { kick: Boolean(cmd.kick) || state.mode === 'hotline' });
      }
      break;
    }
    case 'RADIO_COMMAND': {
      if (state.phase !== 'buy' && state.phase !== 'live' && state.phase !== 'planted') break;
      const p = resolveCommandActor(state, cmd);
      handleRadioCommand(state, p, cmd.radio);
      break;
    }
    case 'DROP_ITEM': {
      const p = resolveCommandActor(state, cmd);
      dropActiveItem(state, p);
      break;
    }
    case 'PICKUP_ITEM': {
      const p = resolveCommandActor(state, cmd);
      if (p && p.alive && (state.phase === 'buy' || state.phase === 'live' || state.phase === 'planted')) {
        const near = findNearestPickupItem(state, p, 48);
        if (near) {
          equipGroundItem(state, p, near, { allowSwap: true });
        }
      }
      break;
    }
    case 'CYCLE_SPECTATE': {
      if ((state.phase === 'live' || state.phase === 'planted') && !getControlledActor(state).alive) {
        const allies = state.actors.filter((a) => a.alive && a.team === state.playerSide);
        if (allies.length > 0) {
          const curIdx = allies.findIndex((a) => a.id === state.spectateActorId);
          const next = allies[(curIdx + 1) % allies.length];
          state.spectateActorId = next.id;
        }
      }
      break;
    }
    case 'TAKE_CONTROL_BOT': {
      if (state.phase !== 'live' && state.phase !== 'planted') break;
      const cur = getControlledActor(state);
      if (cur && cur.alive) break;
      const targetId = cmd.botId || state.spectateActorId;
      let bot = targetId
        ? state.actors.find((a) => a.id === targetId && a.alive && a.team === state.playerSide && !a.isHumanControlled)
        : null;
      if (!bot) {
        bot = state.actors.find((a) => a.alive && a.team === state.playerSide && !a.isHumanControlled);
      }
      if (bot) {
        bot.isHumanControlled = true;
        bot.aiState = 'human';
        bot.path = [];
        bot.triggerReleased = true;
        state.controlledActorId = bot.id;
        state.spectateActorId = bot.id;
        state.input.aimX = bot.x + Math.cos(bot.angle) * 140;
        state.input.aimY = bot.y + Math.sin(bot.angle) * 140;
        emitEvent(state, 'bot_takeover', { botId: bot.id, botName: bot.name });
      }
      break;
    }
    case 'RELOAD': {
      if (state.phase === 'live' || state.phase === 'planted') {
        const p = resolveCommandActor(state, cmd);
        if (!p || !p.alive) break;
        const w = getActorWeaponInstance(p);
        const cfg = CS2_WEAPONS[w.id];
        if (!w.reloading && cfg.reloadTime > 0 && w.ammo < w.magSize && w.reserve > 0) {
          w.reloading = true;
          w.reloadTimer = cfg.reloadTime;
          p.animState = 'reload';
          p.animTime = 0;
          emitEvent(state, 'reload_start', {
            weaponId: w.id,
            reloadTime: cfg.reloadTime,
            isPlayer: p.id === state.controlledActorId,
            x: p.x,
            y: p.y,
          });
        }
      }
      break;
    }
    case 'LOCK_OR_PING': {
      const p = resolveCommandActor(state, cmd);
      if ((state.phase === 'live' || state.phase === 'planted') && p && p.alive) {
        handleLockOrPing(state, cmd.x, cmd.y, p);
      }
      break;
    }
    case 'THROW_GRENADE': {
      if ((state.phase === 'live' || state.phase === 'planted') && !state.paused) {
        const p = resolveCommandActor(state, cmd);
        const target = cmd.x !== undefined && cmd.y !== undefined ? { x: cmd.x, y: cmd.y } : null;
        tryThrowGrenade(state, p, cmd.grenadeType, target, { shortThrow: Boolean(cmd.shortThrow) });
      }
      break;
    }
    case 'TOGGLE_PAUSE': {
      if (state.phase === 'buy' || state.phase === 'live' || state.phase === 'planted') {
        state.paused = typeof cmd.paused === 'boolean' ? cmd.paused : !state.paused;
        if (state.paused) {
          dispatchCommand(state, { type: 'CLEAR_INPUT' });
        }
        emitEvent(state, 'pause_changed', { paused: state.paused });
      }
      break;
    }
    case 'SET_SETTINGS': {
      if (typeof cmd.muted === 'boolean') state.settings.muted = cmd.muted;
      if (typeof cmd.reducedEffects === 'boolean') {
        state.settings.reducedEffects = cmd.reducedEffects;
        if (cmd.reducedEffects && state.settings.visualMode !== 'clean') {
          state.settings.visualMode = 'clean';
        } else if (!cmd.reducedEffects && state.settings.visualMode === 'clean') {
          state.settings.visualMode = 'hotline';
        }
      }
      if (cmd.visualMode === 'hotline' || cmd.visualMode === 'acid' || cmd.visualMode === 'clean') {
        state.settings.visualMode = cmd.visualMode;
        state.settings.reducedEffects = cmd.visualMode === 'clean';
      }
      if (typeof cmd.fogOfWar === 'boolean') state.settings.fogOfWar = cmd.fogOfWar;
      if (typeof cmd.fogSoftness === 'number' && Number.isFinite(cmd.fogSoftness)) {
        state.settings.fogSoftness = Math.max(0, Math.min(1, cmd.fogSoftness));
      }
      if (typeof cmd.wallDepth3d === 'number' && Number.isFinite(cmd.wallDepth3d)) {
        state.settings.wallDepth3d = Math.max(0, Math.min(1, cmd.wallDepth3d));
      }
      if (typeof cmd.screenShake === 'number' && Number.isFinite(cmd.screenShake)) {
        state.settings.screenShake = Math.max(0, Math.min(1, cmd.screenShake));
      }
      if (typeof cmd.spatialAudio === 'boolean') state.settings.spatialAudio = cmd.spatialAudio;
      if (typeof cmd.sfxVolume === 'number' && Number.isFinite(cmd.sfxVolume)) {
        state.settings.sfxVolume = Math.max(0, Math.min(1, cmd.sfxVolume));
      }
      if (typeof cmd.footstepVolume === 'number' && Number.isFinite(cmd.footstepVolume)) {
        state.settings.footstepVolume = Math.max(0, Math.min(1, cmd.footstepVolume));
      }
      if (typeof cmd.showTrajectories === 'boolean') state.settings.showTrajectories = cmd.showTrajectories;
      if (typeof cmd.showDamageReport === 'boolean') state.settings.showDamageReport = cmd.showDamageReport;
      if (typeof cmd.musicEnabled === 'boolean') state.settings.musicEnabled = cmd.musicEnabled;
      if (typeof cmd.musicVolume === 'number' && Number.isFinite(cmd.musicVolume)) {
        state.settings.musicVolume = Math.max(0, Math.min(1, cmd.musicVolume));
      }
      if (typeof cmd.musicTrack === 'string' && cmd.musicTrack.length > 0) {
        state.settings.musicTrack = cmd.musicTrack;
      }
      emitEvent(state, 'settings_changed', { ...state.settings });
      break;
    }
    case 'CLEAR_INPUT': {
      state.input.up = false;
      state.input.down = false;
      state.input.left = false;
      state.input.right = false;
      state.input.walk = false;
      state.input.fire = false;
      state.input.interact = false;
      state.input.reload = false;
      state.input.shiftLook = false;
      const ctrl = getControlledActor(state);
      if (ctrl) ctrl.triggerReleased = true;
      break;
    }
    case 'INPUT_STATE': {
      if (cmd.actorId && cmd.actorId !== state.controlledActorId) {
        if (!state.remoteInputs[cmd.actorId]) state.remoteInputs[cmd.actorId] = createEmptyInput();
        Object.assign(state.remoteInputs[cmd.actorId], cmd.input);
      } else {
        Object.assign(state.input, cmd.input);
      }
      break;
    }
    default:
      break;
  }

  return state;
}

function computeThrowTarget(state, actor, maxRange, aimX, aimY) {
  const dx = aimX - actor.x;
  const dy = aimY - actor.y;
  const dist = Math.hypot(dx, dy);
  const throwDist = Math.min(maxRange, Math.max(44, dist));
  const ang = dist > 0.001 ? Math.atan2(dy, dx) : actor.angle;
  const rawX = actor.x + Math.cos(ang) * throwDist;
  const rawY = actor.y + Math.sin(ang) * throwDist;
  const hit = raycastWalls(state.map, actor.x, actor.y, rawX, rawY, 4);
  return {
    x: hit.hit ? hit.x - Math.cos(ang) * 14 : rawX,
    y: hit.hit ? hit.y - Math.sin(ang) * 14 : rawY,
  };
}

export function tryThrowGrenade(state, actor, grenadeType, targetOverride = null, { shortThrow = false } = {}) {
  if (!actor || !actor.alive) return false;
  let type = grenadeType;
  if (type === 'fire_nade') {
    type = (actor.grenades.molotov || 0) > 0 ? 'molotov' : 'incendiary';
  }
  const cfg = CS2_GRENADES[type];
  if (!cfg) return false;
  if ((actor.grenades[type] || 0) <= 0) return false;

  actor.grenades[type] -= 1;
  if (actor.id === 'player') {
    state.economy.grenades[type] = actor.grenades[type];
  }

  let aimX;
  let aimY;
  if (targetOverride) {
    aimX = targetOverride.x;
    aimY = targetOverride.y;
  } else if (actor.id === state.controlledActorId) {
    aimX = state.input.aimX;
    aimY = state.input.aimY;
  } else if (state.remoteInputs && state.remoteInputs[actor.id]) {
    aimX = state.remoteInputs[actor.id].aimX;
    aimY = state.remoteInputs[actor.id].aimY;
  } else {
    aimX = actor.x + Math.cos(actor.angle) * 180;
    aimY = actor.y + Math.sin(actor.angle) * 180;
  }

  const dx = aimX - actor.x;
  const dy = aimY - actor.y;
  const rawDist = Math.hypot(dx, dy);
  const ang = rawDist > 0.001 ? Math.atan2(dy, dx) : actor.angle;
  const maxDist = cfg.throwRange * (shortThrow ? 0.42 : 1.0);
  const desiredDist = Math.min(maxDist, Math.max(shortThrow ? 28 : 44, rawDist * (shortThrow ? 0.55 : 1.0)));
  // Initial horizontal velocity chosen so grenade reaches desiredDist over cfg.fuse (with air/floor friction)
  const speed = desiredDist / Math.max(0.35, cfg.fuse);

  state.thrownGrenades.push({
    id: state.nextEntityId++,
    type,
    ownerId: actor.id,
    ownerTeam: actor.team,
    layer: actor.layer || 0,
    startX: actor.x,
    startY: actor.y,
    x: actor.x,
    y: actor.y,
    vx: Math.cos(ang) * speed,
    vy: Math.sin(ang) * speed,
    z: shortThrow ? 10 : 14,
    vz: shortThrow ? 46 : 95,
    bounces: 0,
    shortThrow: Boolean(shortThrow),
    targetX: actor.x + Math.cos(ang) * desiredDist,
    targetY: actor.y + Math.sin(ang) * desiredDist,
    fuse: cfg.fuse,
    maxFuse: cfg.fuse,
  });

  emitEvent(state, 'grenade_thrown', { grenadeType: type, shortThrow: Boolean(shortThrow), x: actor.x, y: actor.y, layer: actor.layer || 0, ownerId: actor.id });
  return true;
}

function extinguishOverlappingFires(state, smokeX, smokeY, smokeRadius, layer = 0) {
  state.fires = state.fires.filter((f) => {
    if ((f.layer || 0) !== layer) return true;
    const dist = Math.hypot(f.x - smokeX, f.y - smokeY);
    return dist > smokeRadius + f.radius * 0.55;
  });
}

function updateGrenadesAndHazards(state, dt) {
  const flying = [];
  for (const g of state.thrownGrenades) {
    g.fuse -= dt;
    const gLayer = g.layer || 0;

    // Arc height physics: while airborne (z > 6), grenades FLY OVER wooden crates (tile === 2)!
    g.vz -= 210 * dt;
    g.z += g.vz * dt;
    if (g.z <= 0) {
      g.z = 0;
      if (Math.abs(g.vz) > 18) {
        g.vz = Math.abs(g.vz) * 0.34;
        g.vx *= 0.72;
        g.vy *= 0.72;
      } else {
        g.vz = 0;
        g.vx *= Math.exp(-dt * 4.5);
        g.vy *= Math.exp(-dt * 4.5);
      }
    }

    const nextX = g.x + g.vx * dt;
    const nextY = g.y + g.vy * dt;
    const hit = raycastWalls(state.map, g.x, g.y, nextX, nextY, 3, gLayer, state.dynWorld, {
      ignoreCrates: g.z > 5,
    });

    if (hit.hit) {
      if (hit.tileKind === 4) {
        // Shatter glass and keep flying!
        breakDestructibleTile(state, hit.tx, hit.ty, gLayer, 4, hit.x, hit.y);
        g.x = nextX;
        g.y = nextY;
      } else {
        // Authentic wall/door ricochet!
        g.x = hit.x;
        g.y = hit.y;
        const dot = g.vx * hit.nx + g.vy * hit.ny;
        if (dot < 0) {
          g.vx = (g.vx - 2 * dot * hit.nx) * 0.62;
          g.vy = (g.vy - 2 * dot * hit.ny) * 0.62;
        } else {
          g.vx *= -0.58;
          g.vy *= -0.58;
        }
        g.bounces = (g.bounces || 0) + 1;
        emitEvent(state, 'grenade_bounce', { grenadeType: g.type, x: g.x, y: g.y, layer: gLayer });
        addSoundRipple(state, g.x, g.y, gLayer, 70, 'bounce', g.ownerTeam);
      }
    } else {
      g.x = nextX;
      g.y = nextY;
    }

    if (g.fuse <= 0) {
      detonateGrenade(state, g);
    } else {
      flying.push(g);
    }
  }
  state.thrownGrenades = flying;

  state.smokes = state.smokes.filter((s) => {
    s.ttl -= dt;
    if (s.clearTimer > 0) {
      s.clearTimer = Math.max(0, s.clearTimer - dt);
    }
    if (s.bulletHoles && s.bulletHoles.length > 0) {
      s.bulletHoles = s.bulletHoles.filter((h) => {
        h.ttl -= dt;
        return h.ttl > 0;
      });
    }
    return s.ttl > 0;
  });

  const activeFires = [];
  for (const f of state.fires) {
    f.ttl -= dt;
    if (f.ttl <= 0) continue;

    const coveredBySmoke = state.smokes.some(
      (s) => Math.hypot(s.x - f.x, s.y - f.y) <= s.radius + f.radius * 0.55
    );
    if (coveredBySmoke) continue;

    f.burnTick += dt;
    if (f.burnTick >= 0.25) {
      const tickDmg = Math.round(f.dps * 0.25);
      f.burnTick -= 0.25;
      for (const actor of state.actors) {
        if (!actor.alive) continue;
        if (Math.hypot(actor.x - f.x, actor.y - f.y) <= f.radius) {
          applyDamage(state, actor, tickDmg, {
            attackerId: f.ownerId,
            attackerTeam: f.ownerTeam,
            weaponId: f.type,
            armorPen: 0.9,
            headshot: false,
          });
        }
      }
    }
    activeFires.push(f);
  }
  state.fires = activeFires;

  const activeDecoys = [];
  for (const d of state.decoys) {
    d.ttl -= dt;
    if (d.ttl <= 0) continue;
    d.pulseTimer -= dt;
    if (d.pulseTimer <= 0) {
      d.pulseTimer = 0.85;
      emitEvent(state, 'weapon_fire', {
        weaponId: d.team === 'T' ? 'ak47' : 'm4a4',
        x: d.x,
        y: d.y,
        angle: 0,
        isPlayer: false,
      });
      const safeDecoy = findNearestWalkablePoint(state.map, d.x, d.y, COMBAT_CONFIG.botRadius);
      for (const bot of state.bots) {
        if (!bot.alive || bot.isHumanControlled || bot.team === d.team) continue;
        if (Math.hypot(bot.x - d.x, bot.y - d.y) <= 460 && bot.aiState === 'patrol' && safeDecoy) {
          bot.aiState = 'investigate';
          bot.investigateTarget = { x: safeDecoy.x, y: safeDecoy.y };
          bot.investigateTimer = 3.0;
        }
      }
    }
    activeDecoys.push(d);
  }
  state.decoys = activeDecoys;

  state.killFeed = state.killFeed.filter((k) => {
    k.ttl -= dt;
    return k.ttl > 0;
  });

  if (state.reverseSignal.lastDetection) {
    state.reverseSignal.lastDetection.age += dt;
    if (state.reverseSignal.lastDetection.age >= state.reverseSignal.lastDetection.maxAge) {
      state.reverseSignal.lastDetection = null;
    }
  }
  if (state.reverseSignal.trainingEcho) {
    state.reverseSignal.trainingEcho.age += dt;
    if (state.reverseSignal.trainingEcho.age >= state.reverseSignal.trainingEcho.maxAge) {
      state.reverseSignal.trainingEcho = null;
    }
  }
}

function detonateGrenade(state, g) {
  const cfg = CS2_GRENADES[g.type];
  if (!cfg) return;
  const gLayer = g.layer || 0;

  if (g.type === 'smoke') {
    state.smokes.push({
      id: state.nextEntityId++,
      x: g.x,
      y: g.y,
      layer: gLayer,
      radius: cfg.radius,
      ttl: cfg.duration,
      maxTtl: cfg.duration,
      clearTimer: 0,
      bulletHoles: [],
    });
    extinguishOverlappingFires(state, g.x, g.y, cfg.radius, gLayer);
    emitEvent(state, 'smoke_detonated', { x: g.x, y: g.y, layer: gLayer });
    addSoundRipple(state, g.x, g.y, gLayer, 110, 'nade', g.ownerTeam);
  } else if (g.type === 'molotov' || g.type === 'incendiary') {
    const inSmoke = state.smokes.some((s) => (s.layer || 0) === gLayer && Math.hypot(s.x - g.x, s.y - g.y) <= s.radius);
    if (!inSmoke) {
      state.fires.push({
        id: state.nextEntityId++,
        type: g.type,
        ownerId: g.ownerId,
        ownerTeam: g.ownerTeam,
        x: g.x,
        y: g.y,
        layer: gLayer,
        radius: cfg.radius,
        ttl: cfg.duration,
        maxTtl: cfg.duration,
        dps: cfg.dps,
        burnTick: 0.25,
      });
    }
    emitEvent(state, 'fire_detonated', { grenadeType: g.type, x: g.x, y: g.y, layer: gLayer });
    addSoundRipple(state, g.x, g.y, gLayer, 125, 'nade', g.ownerTeam);
  } else if (g.type === 'flashbang') {
    let blinded = 0;
    for (const actor of state.actors) {
      if (!actor.alive || (actor.layer || 0) !== gLayer) continue;
      if (actor.team === g.ownerTeam && state.mode !== 'practice') continue;
      const dist = Math.hypot(actor.x - g.x, actor.y - g.y);
      if (dist <= cfg.radius && hasLineOfSight(state.map, [], g.x, g.y, actor.x, actor.y, gLayer, state.dynWorld)) {
        // Authentic CS2 flashbang facing-angle check: turning away reduces blind duration sharply!
        const angToFlash = Math.atan2(g.y - actor.y, g.x - actor.x);
        const lookDiff = angleDiff(actor.angle, angToFlash);
        const turnedAway = actor.isHumanControlled && lookDiff > 1.75;
        const baseDur = actor.isHumanControlled ? cfg.duration * 0.65 : cfg.duration;
        const dur = turnedAway ? 0.35 : baseDur * Math.max(0.45, 1 - (dist / cfg.radius) * 0.45);
        actor.blindTimer = Math.max(actor.blindTimer || 0, dur);
        if (actor.id === state.controlledActorId && dur >= 0.9) {
          emitEvent(state, 'flash_blind', { duration: dur });
        }
        if (!actor.isHumanControlled) {
          actor.aiState = 'blinded';
        }
        if (state.c4.defusingActorId === actor.id) {
          state.c4.defusingActorId = null;
          state.c4.defuseProgress = 0;
        }
        blinded += 1;
      }
    }
    emitEvent(state, 'flash_detonated', { x: g.x, y: g.y, layer: gLayer, blindedCount: blinded });
    addSoundRipple(state, g.x, g.y, gLayer, 150, 'nade', g.ownerTeam);
  } else if (g.type === 'he') {
    // CS2 Signature: HE blast temporarily clears/disperses overlapping smokes for 2.6s!
    let clearedSmoke = false;
    for (const sm of state.smokes) {
      if ((sm.layer || 0) !== gLayer) continue;
      if (Math.hypot(sm.x - g.x, sm.y - g.y) <= sm.radius + cfg.radius * 0.85) {
        sm.clearTimer = Math.max(sm.clearTimer || 0, TIMERS_CONFIG.smokeHeClearDuration);
        clearedSmoke = true;
      }
    }
    if (clearedSmoke) {
      emitEvent(state, 'smoke_cleared', { x: g.x, y: g.y, layer: gLayer });
    }
    // HE shatters nearby glass & vents in blast radius!
    const ts = state.map.tileSize;
    const radTiles = Math.ceil(cfg.radius / ts);
    const ctx = Math.floor(g.x / ts);
    const cty = Math.floor(g.y / ts);
    for (let dy = -radTiles; dy <= radTiles; dy += 1) {
      for (let dx = -radTiles; dx <= radTiles; dx += 1) {
        const tx = ctx + dx;
        const ty = cty + dy;
        const k = getTileKind(state.map, tx, ty, gLayer, state.dynWorld);
        if (k === 4 || k === 5) {
          if (Math.hypot((tx + 0.5) * ts - g.x, (ty + 0.5) * ts - g.y) <= cfg.radius) {
            breakDestructibleTile(state, tx, ty, gLayer, k);
          }
        }
      }
    }
    for (const actor of state.actors) {
      if (!actor.alive || (actor.layer || 0) !== gLayer) continue;
      const dist = Math.hypot(actor.x - g.x, actor.y - g.y);
      if (dist <= cfg.radius && hasLineOfSight(state.map, [], g.x, g.y, actor.x, actor.y, gLayer, state.dynWorld)) {
        const falloff = Math.max(0.2, 1 - dist / cfg.radius);
        const dmg = Math.round(cfg.maxDamage * falloff);
        applyDamage(state, actor, dmg, {
          attackerId: g.ownerId,
          attackerTeam: g.ownerTeam,
          weaponId: 'he',
          armorPen: 0.6,
          headshot: false,
        });
      }
    }
    emitEvent(state, 'he_detonated', { x: g.x, y: g.y, layer: gLayer });
    addSoundRipple(state, g.x, g.y, gLayer, 180, 'nade', g.ownerTeam);
  } else if (g.type === 'decoy') {
    state.decoys.push({
      id: state.nextEntityId++,
      team: g.ownerTeam,
      x: g.x,
      y: g.y,
      layer: gLayer,
      ttl: cfg.duration,
      pulseTimer: 0.2,
    });
  }
}

function applyDamage(state, target, rawDamage, meta) {
  if (!target.alive) return;

  let effectiveDmg = rawDamage;
  if (meta.headshot) {
    const hsMult = meta.headshotMult || 2.8;
    effectiveDmg = Math.round(rawDamage * hsMult);
  }

  let hpDmg = effectiveDmg;
  if (target.armor > 0) {
    const pen = meta.headshot && !target.helmet ? 1.0 : (meta.armorPen ?? 0.65);
    hpDmg = Math.max(1, Math.round(effectiveDmg * pen));
    const armorCost = Math.max(1, Math.round(effectiveDmg * (1 - pen) * 0.5));
    target.armor = Math.max(0, target.armor - armorCost);
  }

  target.hp = Math.max(0, target.hp - hpDmg);
  target.hitFlashTimer = 0.16;

  if (meta.attackerId && meta.attackerTeam !== target.team) {
    target.damageByAttacker[meta.attackerId] = (target.damageByAttacker[meta.attackerId] || 0) + hpDmg;
    if (meta.attackerId === state.controlledActorId || meta.attackerId === 'player') {
      state.playerRoundDamage = (state.playerRoundDamage || 0) + hpDmg;
      if (!state.damageGiven[target.id]) {
        state.damageGiven[target.id] = { name: target.name, damage: 0, hits: 0 };
      }
      state.damageGiven[target.id].damage += hpDmg;
      state.damageGiven[target.id].hits += 1;
    }
    if (target.id === 'player' || target.id === state.controlledActorId) {
      const att = state.actors.find((a) => a.id === meta.attackerId);
      const aName = att ? att.name : 'Enemy';
      if (!state.damageTaken[meta.attackerId]) {
        state.damageTaken[meta.attackerId] = { name: aName, damage: 0, hits: 0 };
      }
      state.damageTaken[meta.attackerId].damage += hpDmg;
      state.damageTaken[meta.attackerId].hits += 1;
    }
  }
  if (target.id === 'player') {
    state.hotlineDamageTaken = (state.hotlineDamageTaken || 0) + hpDmg;
  }

  // Hotline Miami mode: close non-lethal heavy hits can knock enemies down for brutal execution!
  if (
    state.mode === 'hotline' &&
    !meta.execution &&
    !target.isHumanControlled &&
    target.hp > 0 &&
    target.hp <= 28 &&
    !target.downedTimer &&
    (meta.weaponId === 'knife' || meta.doorKick || hpDmg >= 42)
  ) {
    target.downedTimer = 3.0;
    target.stunTimer = Math.max(target.stunTimer || 0, 3.0);
    target.aiState = 'blinded';
  }

  emitEvent(state, 'hit', {
    targetType: target.id === state.controlledActorId ? 'player' : 'bot',
    targetId: target.id,
    attackerId: meta.attackerId || null,
    x: target.x,
    y: target.y,
    layer: target.layer || 0,
    hitAngle: meta.hitAngle ?? 0,
    damage: hpDmg,
    headshot: Boolean(meta.headshot),
    wallbang: Boolean(meta.wallbang),
    armored: target.armor > 0,
  });

  if (target.hp <= 0) {
    target.alive = false;
    target.downedTimer = 0;
    target.animState = 'down';
    target.radarRevealTimer = 0;

    // Directional corpse knockback slide (shotgun / AWP / HE / heavy melee sends bodies skidding!)
    const kbAngle = meta.hitAngle ?? 0;
    const wKb = CS2_WEAPONS[meta.weaponId];
    const kbForce =
      meta.weaponId === 'awp' || meta.weaponId === 'he' || wKb?.pellets > 1
        ? 230
        : meta.headshot || meta.execution
        ? 145
        : 85;
    target.corpseVx = Math.cos(kbAngle) * kbForce;
    target.corpseVy = Math.sin(kbAngle) * kbForce;

    if (target.id === state.controlledActorId) {
      emitEvent(state, 'reload_cancel', {});
      state.controlledActorId = 'player';
      // Auto-select first living ally for spectating/bot takeover
      const nextAlly = state.actors.find((a) => a.alive && a.team === state.playerSide);
      state.spectateActorId = nextAlly ? nextAlly.id : null;
    }

    if (state.lockTargetId === target.id) {
      state.lockTargetId = null;
    }

    if (state.c4.plantingActorId === target.id) {
      state.c4.plantingActorId = null;
      state.c4.plantProgress = 0;
    }
    if (state.c4.defusingActorId === target.id) {
      state.c4.defusingActorId = null;
      state.c4.defuseProgress = 0;
    }

    // Drop primary weapon (or upgraded pistol) on death!
    if (target.weapons.primary) {
      spawnDroppedWeapon(state, target, target.weapons.primary, 'primary', { toss: false });
      target.weapons.primary = null;
    } else if (target.weapons.secondary && !STARTER_PISTOLS.has(target.weapons.secondary.id)) {
      spawnDroppedWeapon(state, target, target.weapons.secondary, 'secondary', { toss: false });
      target.weapons.secondary = null;
    }

    // Drop C4 on the ground when carrier dies before plant!
    if (state.map.modeType !== 'hostage' && !state.c4.planted && state.c4.carrierId === target.id) {
      spawnDroppedC4(state, target, { toss: false });
    }

    // Drop any hostage carried by dying CT
    for (const h of state.hostages) {
      if (h.carrierId === target.id) {
        h.carrierId = null;
        h.pickupActorId = null;
        h.pickupProgress = 0;
        h.x = target.x;
        h.y = target.y;
      }
    }

    // Update K/D/A scoreboard stats
    const victimStats = ensureScoreboardEntry(state, target);
    victimStats.deaths += 1;

    const attacker = state.actors.find((a) => a.id === meta.attackerId);
    if (attacker && attacker.team !== target.team) {
      const attStats = ensureScoreboardEntry(state, attacker);
      attStats.kills += 1;

      // Credit CS2 assist to teammates who dealt >= 40 damage to this victim
      for (const [helperId, dmgSum] of Object.entries(target.damageByAttacker)) {
        if (helperId === attacker.id || dmgSum < 40) continue;
        const helper = state.actors.find((a) => a.id === helperId);
        if (helper && helper.team === attacker.team) {
          ensureScoreboardEntry(state, helper).assists += 1;
        }
      }
    }

    let reward = 0;
    const isLocalKill = attacker && (attacker.id === state.controlledActorId || attacker.isPlayer) && attacker.team !== target.team;
    if (isLocalKill) {
      const wCfg = CS2_WEAPONS[meta.weaponId];
      reward = wCfg ? wCfg.killReward : 300;
      state.economy.credits = Math.min(ECONOMY_CONFIG.maxCredits, state.economy.credits + reward);
      state.playerRoundKills += 1;
      if (meta.headshot) state.playerRoundHeadshots = (state.playerRoundHeadshots || 0) + 1;
      const mask = getMaskConfig(state, attacker);
      state.playerMultiKill.count += 1;
      state.playerMultiKill.timer = 3.2 * (mask?.comboTimerMult || 1.0);
      if (state.mode === 'hotline') {
        const comboBonus = state.playerMultiKill.count * 450;
        const styleBonus = (meta.headshot ? 350 : 0) + (meta.weaponId === 'knife' ? 600 : 0) + (meta.wallbang ? 400 : 0);
        state.hotlineScore = (state.hotlineScore || 0) + 500 + comboBonus + styleBonus;
        state.hotlineMaxCombo = Math.max(state.hotlineMaxCombo || 0, state.playerMultiKill.count);
      }
      emitEvent(state, 'combo_kill', {
        count: state.playerMultiKill.count,
        roundKills: state.playerRoundKills,
        headshot: Boolean(meta.headshot),
        wallbang: Boolean(meta.wallbang),
        weaponId: meta.weaponId,
        reward,
        x: target.x,
        y: target.y,
        layer: target.layer || 0,
      });
    } else if (attacker && !attacker.isPlayer && attacker.team !== target.team) {
      const econ = findBotEconomy(state, attacker);
      const wCfg = CS2_WEAPONS[meta.weaponId];
      if (econ) {
        econ.credits = Math.min(ECONOMY_CONFIG.maxCredits, econ.credits + (wCfg ? wCfg.killReward : 300));
      }
    }

    // Trade-kill AI 2.0: nearest living teammate swings to trade the killer!
    if (attacker && attacker.alive && attacker.team !== target.team) {
      const diff = BOT_DIFFICULTIES[state.difficulty] || BOT_DIFFICULTIES.normal;
      if (state.rng() < diff.tradeChance) {
        let trader = null;
        let bestD = 360;
        for (const b of state.bots) {
          if (!b.alive || b.isHumanControlled || b.team !== target.team || b.id === target.id) continue;
          if ((b.layer || 0) !== (target.layer || 0)) continue;
          const d = Math.hypot(b.x - target.x, b.y - target.y);
          if (d < bestD) {
            bestD = d;
            trader = b;
          }
        }
        if (trader && trader.aiState !== 'engage' && trader.aiState !== 'blinded') {
          trader.aiState = 'trade';
          trader.tradeTarget = { x: attacker.x, y: attacker.y, layer: attacker.layer || 0 };
          trader.tradeTimer = 3.4;
          trader.path = [];
        }
      }
    }

    state.killFeed.unshift({
      id: state.nextEntityId++,
      killer: attacker ? attacker.name : 'Utility',
      killerTeam: meta.attackerTeam || 'T',
      killerIsPlayer: Boolean(attacker && (attacker.isPlayer || attacker.id === state.controlledActorId)),
      weaponId: meta.weaponId,
      victim: target.name,
      victimTeam: target.team,
      victimIsPlayer: Boolean(target.isPlayer || target.id === state.controlledActorId),
      headshot: Boolean(meta.headshot),
      wallbang: Boolean(meta.wallbang),
      throughSmoke: Boolean(meta.throughSmoke),
      attackerBlind: Boolean(attacker && attacker.blindTimer > 0.35),
      noscope: Boolean(meta.noscope),
      execution: Boolean(meta.execution),
      ttl: 6.0,
    });
    if (state.killFeed.length > 5) state.killFeed.length = 5;

    emitEvent(state, 'kill', {
      targetType: target.isPlayer ? 'player' : 'bot',
      targetId: target.id,
      attackerId: meta.attackerId || null,
      x: target.x,
      y: target.y,
      layer: target.layer || 0,
      hitAngle: meta.hitAngle ?? 0,
      headshot: Boolean(meta.headshot),
      wallbang: Boolean(meta.wallbang),
      throughSmoke: Boolean(meta.throughSmoke),
      noscope: Boolean(meta.noscope),
      execution: Boolean(meta.execution),
      weaponId: meta.weaponId,
    });
  } else if (!target.isHumanControlled && target.blindTimer <= 0) {
    const attacker = state.actors.find((a) => a.id === meta.attackerId);
    if (attacker) {
      const shouldTakeCover = (target.hp <= 60 || state.rng() < 0.38) && target.aiState !== 'take_cover';
      if (shouldTakeCover) {
        const cover = findNearbyCoverPoint(state.map, state.smokes, target.x, target.y, attacker.x, attacker.y, {
          minDist: 32,
          maxDist: 230,
          radius: target.radius,
        });
        if (cover) {
          target.aiState = 'take_cover';
          target.coverTarget = cover;
          target.coverTimer = 1.45;
          target.investigateTarget = { x: attacker.x, y: attacker.y };
          target.path = [];
        }
      }
      if (target.aiState === 'patrol' || target.aiState === 'investigate' || target.aiState === 'flank' || target.aiState === 'post_plant') {
        target.aiState = 'alert';
        target.alertTimer = COMBAT_CONFIG.botAlertDelay * 0.45;
        target.angle = Math.atan2(attacker.y - target.y, attacker.x - target.x);
      }
    }
  }
}

function fireActorWeapon(state, actor, { heavy = false } = {}) {
  const inst = getActorWeaponInstance(actor);
  const cfg = CS2_WEAPONS[inst.id];
  if (!cfg) return;
  const isLocalCtrl = actor.id === state.controlledActorId;
  const aLayer = actor.layer || 0;
  const mask = getMaskConfig(state, actor);

  if (cfg.slot === 'melee') {
    inst.cooldown = heavy ? (cfg.heavyInterval || 0.78) : cfg.fireInterval;
    actor.fireAnimTimer = heavy ? 0.24 : 0.16;
    actor.recoilKick = heavy ? 6.5 : 4;

    // Tony mask RMB lunge dash!
    if (heavy && mask && mask.knifeLunge) {
      const moved = moveCircleWithCollisions(
        state.map,
        actor.x,
        actor.y,
        Math.cos(actor.angle) * mask.knifeLunge,
        Math.sin(actor.angle) * mask.knifeLunge,
        actor.radius,
        aLayer,
        state.dynWorld
      );
      actor.x = moved.x;
      actor.y = moved.y;
    }

    emitEvent(state, 'weapon_fire', {
      weaponId: 'knife',
      heavy: Boolean(heavy),
      x: actor.x,
      y: actor.y,
      layer: aLayer,
      angle: actor.angle,
      isPlayer: isLocalCtrl,
    });

    // Shatter glass (tile === 4) or vent (tile === 5) directly in front of knife swing!
    const probeX = actor.x + Math.cos(actor.angle) * (cfg.range * 0.72);
    const probeY = actor.y + Math.sin(actor.angle) * (cfg.range * 0.72);
    const wallHit = raycastWalls(state.map, actor.x, actor.y, probeX, probeY, 3, aLayer, state.dynWorld);
    if (wallHit.hit && (wallHit.tileKind === 4 || wallHit.tileKind === 5)) {
      breakDestructibleTile(state, wallHit.tx, wallHit.ty, aLayer, wallHit.tileKind, wallHit.x, wallHit.y);
    }

    for (const target of state.actors) {
      if (!target.alive || target.team === actor.team) continue;
      if ((target.layer || 0) !== aLayer) continue;
      const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
      if (dist <= cfg.range + target.radius + (heavy ? 6 : 0)) {
        const angToTarget = Math.atan2(target.y - actor.y, target.x - actor.x);
        if (angleDiff(actor.angle, angToTarget) <= 0.98 && hasLineOfSight(state.map, [], actor.x, actor.y, target.x, target.y, aLayer, state.dynWorld)) {
          const isBackstab = angleDiff(target.angle, angToTarget) < 1.05;
          const baseDmg = isBackstab
            ? (heavy ? (cfg.backstabDamage || 155) : 110)
            : (heavy ? (cfg.heavyDamage || 65) : cfg.damage);
          const finalDmg = Math.round(baseDmg * (mask?.knifeDmgMult || 1.0));
          applyDamage(state, target, finalDmg, {
            attackerId: actor.id,
            attackerTeam: actor.team,
            weaponId: 'knife',
            armorPen: cfg.armorPen,
            headshot: false,
            hitAngle: angToTarget,
          });
          emitEvent(state, 'knife_hit', { x: target.x, y: target.y, layer: aLayer, heavy: Boolean(heavy || isBackstab) });
          break;
        }
      }
    }
    return;
  }

  if (inst.ammo <= 0) {
    inst.cooldown = 0.22;
    if (isLocalCtrl) {
      emitEvent(state, 'empty_click', { weaponId: cfg.id, slot: cfg.slot });
    }
    return;
  }

  const isBurst = Boolean(cfg.canBurst && inst.burstMode);
  const burstCount = isBurst ? Math.min(3, inst.ammo) : 1;
  inst.ammo -= burstCount;
  inst.cooldown = isBurst ? Math.max(0.36, cfg.fireInterval * 2.8) : cfg.fireInterval;
  actor.fireAnimTimer = 0.14;
  actor.recoilKick = cfg.slot === 'primary' ? 4.2 : 2.6;

  // Progressive spray recoil pattern + bloom
  const sprayWindow = Math.max(0.24, cfg.fireInterval * 2.4);
  if (actor.sprayIdleTime <= sprayWindow) {
    actor.sprayShots = Math.min(20, (actor.sprayShots || 0) + 1);
  } else {
    actor.sprayShots = 0;
  }
  actor.sprayIdleTime = 0;
  const patternOffset = computeSprayRecoilOffset(cfg, actor.sprayShots, inst);
  actor.recoilAngleOffset = patternOffset;
  actor.spreadBloom = Math.min(20, (actor.spreadBloom || 0) + cfg.spread * 64 + 2.0 + actor.sprayShots * 0.45);

  const isSilenced = typeof inst.silenced === 'boolean' ? inst.silenced : Boolean(cfg.silenced);
  if (!isSilenced) {
    actor.noiseTimer = 0.32;
    actor.noiseX = actor.x;
    actor.noiseY = actor.y;
    addSoundRipple(state, actor.x, actor.y, aLayer, 155, 'fire', actor.team);
  } else {
    addSoundRipple(state, actor.x, actor.y, aLayer, 48, 'fire', actor.team);
  }
  if (!actor.isHumanControlled) {
    const rasmusBoost = state.mode === 'hotline' && state.hotlineMask === 'rasmus' ? 2.5 : 1.0;
    actor.radarRevealTimer = TIMERS_CONFIG.radarRevealDuration * rasmusBoost;
  }

  const muzzleX = actor.x + Math.cos(actor.angle) * (actor.radius + 7);
  const muzzleY = actor.y + Math.sin(actor.angle) * (actor.radius + 7);
  const muzzleWall = raycastWalls(state.map, actor.x, actor.y, muzzleX, muzzleY, 2, aLayer, state.dynWorld);
  const sx = muzzleWall.hit ? muzzleWall.x : muzzleX;
  const sy = muzzleWall.hit ? muzzleWall.y : muzzleY;

  // Authentic CS2 accuracy: Sniper hipfire & moving inaccuracy vs pinpoint scoped/counter-strafed static shot!
  let baseSpread = cfg.spread * (cfg.canToggleSilencer && !isSilenced ? 1.32 : 1.0);
  const isNoscope = Boolean(cfg.hasScope && actor.isHumanControlled && !actor.scoped);
  if (isNoscope) {
    baseSpread = cfg.hipfireSpread || cfg.spread * 4;
  }
  const actorSpeed = Math.hypot(actor.vx || 0, actor.vy || 0);
  if (cfg.moveSpreadPenalty && actorSpeed > 45) {
    const speedFrac = Math.min(1, (actorSpeed - 45) / 140);
    baseSpread += cfg.moveSpreadPenalty * speedFrac;
  } else if (actorSpeed > 130 && cfg.category === 'rifles') {
    baseSpread += 0.028 * Math.min(1, (actorSpeed - 130) / 80);
  }

  let spreadMult = 1.0 + Math.min(0.65, actor.sprayShots * 0.045);
  if (!actor.isHumanControlled) {
    const diff = BOT_DIFFICULTIES[state.difficulty] || BOT_DIFFICULTIES.normal;
    spreadMult *= diff.spreadMult;
  }
  if (isLocalCtrl && state.lockTargetId) {
    const locked = state.actors.find((a) => a.id === state.lockTargetId && a.alive);
    if (locked) {
      const toLocked = Math.atan2(locked.y - actor.y, locked.x - actor.x);
      if (angleDiff(actor.angle, toLocked) <= 0.22) {
        spreadMult *= 0.78;
      }
    }
  }

  const pellets = (cfg.pellets || 1) * burstCount;
  const wallbangCapable = canWeaponWallbangCrate(cfg);
  const doorPenCapable = wallbangCapable || cfg.modelStyle?.kind === 'smg' || cfg.modelStyle?.kind === 'lmg';
  for (let i = 0; i < pellets; i += 1) {
    const burstFan = isBurst ? (i - 1) * 0.016 : 0;
    const spreadOffset = (state.rng() - 0.5) * 2 * baseSpread * spreadMult + burstFan;
    const finalAngle = actor.angle + patternOffset + spreadOffset;
    state.bullets.push({
      id: state.nextEntityId++,
      ownerId: actor.id,
      ownerTeam: actor.team,
      weaponId: cfg.id,
      layer: aLayer,
      x: sx,
      y: sy,
      vx: Math.cos(finalAngle) * cfg.bulletSpeed,
      vy: Math.sin(finalAngle) * cfg.bulletSpeed,
      angle: finalAngle,
      damage: cfg.damage,
      armorPen: cfg.armorPen,
      headshotMult: cfg.headshotMult,
      canWallbangCrate: wallbangCapable,
      canPenetrateDoor: doorPenCapable,
      wallbanged: false,
      passedSmoke: false,
      noscope: isNoscope,
      inCrate: false,
      cratePenDist: 0,
      maxCrateDepth: 42,
      distTraveled: 0,
      maxRange: cfg.range,
    });
  }

  // Bolt-action snipers unscope cleanly on shot
  if (actor.scoped && (cfg.id === 'awp' || cfg.id === 'ssg08')) {
    actor.scoped = false;
  }

  emitEvent(state, 'weapon_fire', {
    weaponId: cfg.id,
    soundId: !isSilenced && cfg.unsilencedSoundId ? cfg.unsilencedSoundId : cfg.soundId,
    silenced: isSilenced,
    x: sx,
    y: sy,
    layer: aLayer,
    angle: actor.angle,
    isPlayer: isLocalCtrl,
    sprayShots: actor.sprayShots,
  });

  if (inst.ammo === 0 && cfg.reloadTime > 0 && inst.reserve > 0) {
    const reloadMult = mask?.reloadMult || 1.0;
    inst.reloading = true;
    inst.reloadTimer = cfg.reloadTime * reloadMult;
    actor.scoped = false;
    emitEvent(state, 'reload_start', {
      weaponId: cfg.id,
      reloadTime: inst.reloadTimer,
      isPlayer: isLocalCtrl,
      x: actor.x,
      y: actor.y,
      layer: aLayer,
    });
  }
}

function tickActorWeapons(state, actor, dt) {
  if (actor.recoilKick > 0) actor.recoilKick = Math.max(0, actor.recoilKick - dt * 24);
  if (actor.spreadBloom > 0) actor.spreadBloom = Math.max(0, actor.spreadBloom - dt * 18);
  if (actor.fireAnimTimer > 0) actor.fireAnimTimer = Math.max(0, actor.fireAnimTimer - dt);
  if (actor.hitFlashTimer > 0) actor.hitFlashTimer = Math.max(0, actor.hitFlashTimer - dt);
  if (actor.noiseTimer > 0) actor.noiseTimer = Math.max(0, actor.noiseTimer - dt);
  if (actor.stunTimer > 0) actor.stunTimer = Math.max(0, actor.stunTimer - dt);
  if (actor.blindTimer > 0 && actor.isHumanControlled) {
    actor.blindTimer = Math.max(0, actor.blindTimer - dt);
  }

  // Smooth CS2 spray recoil recovery when letting off the trigger
  actor.sprayIdleTime = (actor.sprayIdleTime || 0) + dt;
  if (actor.sprayIdleTime > 0.14) {
    if (actor.sprayShots > 0) {
      actor.sprayShots = Math.max(0, actor.sprayShots - dt * 18);
      if (actor.sprayShots < 0.05) actor.sprayShots = 0;
    }
    if (Math.abs(actor.recoilAngleOffset) > 0.0005) {
      actor.recoilAngleOffset *= Math.exp(-dt * 12);
    } else {
      actor.recoilAngleOffset = 0;
    }
  }

  for (const key of ['primary', 'secondary', 'melee', 'zeus']) {
    const w = actor.weapons[key];
    if (!w) continue;
    if (w.cooldown > 0) w.cooldown = Math.max(0, w.cooldown - dt);
    if (w.reloading) {
      w.reloadTimer -= dt;
      if (w.reloadTimer <= 0) {
        w.reloading = false;
        w.reloadTimer = 0;
        const need = w.magSize - w.ammo;
        const take = Math.min(need, w.reserve);
        w.ammo += take;
        w.reserve -= take;
        if (actor.id === state.controlledActorId) {
          emitEvent(state, 'reload_complete', { weaponId: w.id });
        }
      }
    }
  }
}

function handleLockOrPing(state, worldX, worldY, p) {
  if (!p || !p.alive) return;

  let bestEnemy = null;
  let bestDist = 52;
  for (const actor of state.actors) {
    if (!actor.alive || actor.team === p.team) continue;
    const dCursor = Math.hypot(actor.x - worldX, actor.y - worldY);
    if (dCursor <= bestDist) {
      const dPlayer = Math.hypot(actor.x - p.x, actor.y - p.y);
      if (dPlayer <= 540 && hasLineOfSight(state.map, state.smokes, p.x, p.y, actor.x, actor.y)) {
        bestDist = dCursor;
        bestEnemy = actor;
      }
    }
  }

  if (bestEnemy) {
    if (state.lockTargetId === bestEnemy.id) {
      state.lockTargetId = null;
      emitEvent(state, 'lock_target', { targetId: null, x: bestEnemy.x, y: bestEnemy.y });
    } else {
      state.lockTargetId = bestEnemy.id;
      bestEnemy.radarRevealTimer = Math.max(bestEnemy.radarRevealTimer, 2.2);
      emitEvent(state, 'lock_target', { targetId: bestEnemy.id, x: bestEnemy.x, y: bestEnemy.y });
    }
    return;
  }

  const callout = getCalloutAt(state.map, worldX, worldY);
  state.teamPing = {
    x: worldX,
    y: worldY,
    callout,
    ttl: 6.0,
    maxTtl: 6.0,
  };

  const safePing = findNearestWalkablePoint(state.map, worldX, worldY, COMBAT_CONFIG.botRadius);
  if (safePing) {
    let sent = 0;
    for (const bot of state.bots) {
      if (!bot.alive || bot.isHumanControlled || bot.team !== p.team) continue;
      if (bot.aiState === 'patrol' || bot.aiState === 'attack_site' || bot.aiState === 'investigate') {
        bot.aiState = 'investigate';
        bot.investigateTarget = { x: safePing.x, y: safePing.y };
        bot.investigateTimer = 5.0;
        bot.path = [];
        sent += 1;
        if (sent >= 2) break;
      }
    }
  }

  emitEvent(state, 'team_ping', { x: worldX, y: worldY, callout });
}

// Stride follows displacement after collision resolution, including strafing and backing up.
function recordStride(actor, prevX, prevY, dt) {
  const dx = actor.x - prevX, dy = actor.y - prevY;
  const distance = Math.hypot(dx, dy);
  actor.gaitSpeed = Math.min(1, distance / (dt * COMBAT_CONFIG.playerBaseSpeed));
  if (distance < 0.01) return;
  actor.moveHeading = Math.atan2(dy, dx);
  actor.gaitPhase = ((actor.gaitPhase || 0) + distance * Math.PI / 30) % (Math.PI * 2);
}

function updateSingleHumanActor(state, p, inp, dt, isLocalCtrl) {
  if (!p || !p.alive) return;

  p.gaitSpeed = 0;
  tickActorWeapons(state, p, dt);
  const pLayer = p.layer || 0;

  if (p.stunTimer > 0) {
    p.vx = 0;
    p.vy = 0;
    p.animState = 'idle';
    p.animTime += dt;
    return;
  }

  if (isLocalCtrl && state.lockTargetId) {
    const locked = state.actors.find((a) => a.id === state.lockTargetId);
    if (
      !locked ||
      !locked.alive ||
      (locked.layer || 0) !== pLayer ||
      Math.hypot(locked.x - p.x, locked.y - p.y) > 580 ||
      !hasLineOfSight(state.map, state.smokes, p.x, p.y, locked.x, locked.y, pLayer, state.dynWorld)
    ) {
      state.lockTargetId = null;
    }
  }

  const aimDx = inp.aimX - p.x;
  const aimDy = inp.aimY - p.y;
  if (Math.hypot(aimDx, aimDy) > 1) {
    p.angle = Math.atan2(aimDy, aimDx);
  }

  let mx = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
  let my = (inp.down ? 1 : 0) - (inp.up ? 1 : 0);
  const mag = Math.hypot(mx, my);
  if (mag > 0) {
    mx /= mag;
    my /= mag;
  }

  const isCarryingHostage = state.hostages.some((h) => h.carrierId === p.id);
  const activeW = getActorWeaponInstance(p);
  const wCfg = CS2_WEAPONS[activeW.id];
  const mask = getMaskConfig(state, p);
  let maskSpeedMult = mask?.moveMult || 1.0;
  if (mask && mask.lightSpeedMult && (wCfg.category === 'pistols' || wCfg.modelStyle?.kind === 'smg')) {
    maskSpeedMult = Math.max(maskSpeedMult, mask.lightSpeedMult);
  }
  const walkMult = inp.walk ? COMBAT_CONFIG.walkSpeedMult : 1.0;
  const scopeMult = p.scoped ? COMBAT_CONFIG.scopeSpeedMult : 1.0;
  const speed = COMBAT_CONFIG.playerBaseSpeed * (wCfg.moveMult || 1.0) * walkMult * scopeMult * maskSpeedMult * (isCarryingHostage ? 0.88 : 1.0);
  p.vx = mx * speed;
  p.vy = my * speed;

  if (mag > 0) {
    const prevX = p.x;
    const prevY = p.y;
    const moved = moveCircleWithCollisions(state.map, p.x, p.y, p.vx * dt, p.vy * dt, p.radius, pLayer, state.dynWorld);
    p.x = moved.x;
    p.y = moved.y;
    const stepped = Math.hypot(p.x - prevX, p.y - prevY);

    // Running (not silent-walking) produces authentic CS2-cadence footsteps + sound wave ripples!
    const stride = COMBAT_CONFIG.footstepStridePx || 74;
    if (!inp.walk && stepped > 0.2) {
      p.stepAccum = (p.stepAccum || 0) + stepped;
      if (p.stepAccum >= stride) {
        p.stepAccum -= stride;
        const surface = getSurfaceAt(state.map, p.x, p.y, p.layer || 0);
        p.noiseTimer = Math.max(p.noiseTimer, 0.22);
        p.noiseX = p.x;
        p.noiseY = p.y;
        addSoundRipple(state, p.x, p.y, p.layer || 0, 74, 'step', p.team);
        emitEvent(state, 'footstep', {
          actorId: p.id,
          isPlayer: isLocalCtrl,
          surface,
          x: p.x,
          y: p.y,
          layer: p.layer || 0,
        });
      }
    }

    // Check multi-layer stairs / Underpass portals!
    recordStride(p, prevX, prevY, dt);
    checkFloorPortals(state, p, prevX, prevY);
  }

  if (inp.reload) {
    inp.reload = false;
    dispatchCommand(state, { type: 'RELOAD', actorId: p.id });
  }

  if (!inp.fire) {
    p.triggerReleased = true;
  } else if (p.activeSlot === 'grenade') {
    if (p.triggerReleased) {
      p.triggerReleased = false;
      dispatchCommand(state, { type: 'THROW_HELD_GRENADE', actorId: p.id, x: inp.aimX, y: inp.aimY, shortThrow: Boolean(inp.walk) });
    }
  } else if (p.activeSlot !== 'c4') {
    const canFireMode = (wCfg.auto && !activeW.burstMode) || p.triggerReleased;
    if (canFireMode && activeW.cooldown <= 0 && !activeW.reloading) {
      p.triggerReleased = false;
      fireActorWeapon(state, p);
    }
  }

  if (!p.alive) p.animState = 'down';
  else if (p.fireAnimTimer > 0) p.animState = 'fire';
  else if (activeW.reloading) p.animState = 'reload';
  else if (mag > 0) p.animState = 'walk';
  else p.animState = 'idle';
  p.animTime += dt;
}

function updateHumanActors(state, dt) {
  const localActor = getControlledActor(state);
  if (localActor && localActor.alive) {
    updateSingleHumanActor(state, localActor, state.input, dt, true);
  }

  // Support additional connected human actors (LAN/WebSocket multiplayer!)
  if (state.remoteInputs) {
    for (const [actorId, inp] of Object.entries(state.remoteInputs)) {
      if (actorId === state.controlledActorId) continue;
      const actor = state.actors.find((a) => a.id === actorId && a.alive && a.isHumanControlled);
      if (actor) {
        updateSingleHumanActor(state, actor, inp, dt, false);
      }
    }
  }
}

function getHumanInputForActor(state, actor) {
  if (actor.id === state.controlledActorId) return state.input;
  if (state.remoteInputs && state.remoteInputs[actor.id]) return state.remoteInputs[actor.id];
  return null;
}

function updateC4Objective(state, dt) {
  if (state.map.modeType === 'hostage') return;
  const c4 = state.c4;

  if (state.phase === 'live') {
    const carrier = c4.carrierId ? state.actors.find((a) => a.id === c4.carrierId && a.alive) : null;
    const carrierInput = carrier && carrier.isHumanControlled ? getHumanInputForActor(state, carrier) : null;

    if (carrier && carrier.team === 'T' && carrierInput && carrierInput.interact && state.roundTimer > 0) {
      const site = state.map.sites.find(
        (s) =>
          (!state.activeWingmanSiteId || s.id === state.activeWingmanSiteId) &&
          (s.layer || 0) === (carrier.layer || 0) &&
          Math.hypot(carrier.x - s.x, carrier.y - s.y) <= s.radius
      );
      if (site) {
        if (c4.plantingActorId !== carrier.id) {
          emitEvent(state, 'c4_plant_start', {
            isPlayer: carrier.id === state.controlledActorId,
            siteId: site.id,
            x: carrier.x,
            y: carrier.y,
          });
        }
        c4.plantingActorId = carrier.id;
        c4.siteId = site.id;
        c4.plantProgress += dt;
        if (c4.plantProgress >= TIMERS_CONFIG.plantDuration) {
          plantC4At(state, carrier, site);
          return;
        }
      } else if (c4.plantingActorId === carrier.id) {
        c4.plantingActorId = null;
        c4.plantProgress = 0;
      }
    } else if (carrier && carrier.isHumanControlled && c4.plantingActorId === carrier.id) {
      c4.plantingActorId = null;
      c4.plantProgress = 0;
    }
  } else if (state.phase === 'planted') {
    c4.timer = Math.max(0, c4.timer - dt);
    if (c4.timer <= 10.0 && !c4.tenSecTriggered) {
      c4.tenSecTriggered = true;
      emitEvent(state, 'c4_ten_sec', { timer: c4.timer });
    }
    const beepInterval = c4.timer <= 10 ? 0.35 : c4.timer <= 20 ? 0.65 : 1.0;
    c4.beepAccum += dt;
    if (c4.beepAccum >= beepInterval) {
      c4.beepAccum = 0;
      emitEvent(state, 'c4_beep', { x: c4.x, y: c4.y, timer: c4.timer });
    }

    // Any living human CT holding interact near C4 can defuse
    for (const actor of state.actors) {
      if (!actor.alive || !actor.isHumanControlled || actor.team !== 'CT') continue;
      const inp = getHumanInputForActor(state, actor);
      if (inp && inp.interact) {
        const d = Math.hypot(actor.x - c4.x, actor.y - c4.y);
        if (d <= COMBAT_CONFIG.c4DefuseRadius) {
          if (c4.defusingActorId !== actor.id) {
            c4.defusingActorId = actor.id;
            c4.defuseProgress = 0;
            emitEvent(state, 'c4_defuse_start', { x: c4.x, y: c4.y, layer: c4.layer || 0 });
            addSoundRipple(state, c4.x, c4.y, c4.layer || 0, 145, 'defuse', 'CT');
            // AI 3.0: Fake-defuse & real-defuse audio baits T bots to peek the bomb!
            for (const tb of state.bots) {
              if (!tb.alive || tb.isHumanControlled || tb.team !== 'T') continue;
              if ((tb.layer || 0) !== (c4.layer || 0)) continue;
              if (Math.hypot(tb.x - c4.x, tb.y - c4.y) <= 420 && tb.aiState !== 'engage' && tb.aiState !== 'blinded') {
                tb.aiState = 'investigate';
                tb.investigateTarget = { x: c4.x, y: c4.y };
                tb.investigateTimer = 3.5;
                tb.path = [];
              }
            }
          }
          c4.defuseProgress += dt;
          const needTime = actor.defuseKit ? TIMERS_CONFIG.defuseKitDuration : TIMERS_CONFIG.defuseDuration;
          if (c4.defuseProgress >= needTime) {
            c4.defuseProgress = needTime;
            if (actor.id === 'player' || actor.id === state.controlledActorId) {
              state.economy.credits = Math.min(ECONOMY_CONFIG.maxCredits, state.economy.credits + ECONOMY_CONFIG.defuseBonus);
            }
            emitEvent(state, 'c4_defuse_finish', { x: c4.x, y: c4.y });
            finishRound(state, 'CT', 'C4_DEFUSED');
            return;
          }
        } else if (c4.defusingActorId === actor.id) {
          c4.defusingActorId = null;
          c4.defuseProgress = 0;
        }
      } else if (c4.defusingActorId === actor.id) {
        c4.defusingActorId = null;
        c4.defuseProgress = 0;
      }
    }
  }
}

function assignPostPlantDefenseSpots(state) {
  const map = state.map;
  const c4 = state.c4;
  const ts = map.tileSize;
  const cx = Math.floor(c4.x / ts);
  const cy = Math.floor(c4.y / ts);
  const minD = 110;
  const maxD = 320;
  const radTiles = Math.ceil(maxD / ts);

  const candidates = [];
  for (let dy = -radTiles; dy <= radTiles; dy += 2) {
    for (let dx = -radTiles; dx <= radTiles; dx += 2) {
      const tx = cx + dx;
      const ty = cy + dy;
      if (tx < 2 || ty < 2 || tx >= map.cols - 2 || ty >= map.rows - 2) continue;
      if (isSolidTile(map, tx, ty)) continue;
      const coverKind = hasAdjacentCover(map, tx, ty);
      if (!coverKind) continue;

      const wx = (tx + 0.5) * ts;
      const wy = (ty + 0.5) * ts;
      const dist = Math.hypot(wx - c4.x, wy - c4.y);
      if (dist < minD || dist > maxD) continue;
      if (circleHitsSolid(map, wx, wy, COMBAT_CONFIG.botRadius)) continue;

      const seesBomb = hasLineOfSight(map, [], wx, wy, c4.x, c4.y);
      const score = (seesBomb ? 120 : 0) + (coverKind === 2 ? 55 : 20) - Math.abs(dist - 190) * 0.25;
      candidates.push({ x: wx, y: wy, score, seesBomb });
    }
  }
  candidates.sort((a, b) => b.score - a.score);

  const chosen = [];
  for (const cand of candidates) {
    if (chosen.some((p) => Math.hypot(p.x - cand.x, p.y - cand.y) < 96)) continue;
    chosen.push(cand);
    if (chosen.length >= 6) break;
  }

  const tBots = state.bots.filter((b) => b.alive && !b.isHumanControlled && b.team === 'T');
  tBots.forEach((bot, idx) => {
    const spot = chosen[idx % Math.max(1, chosen.length)];
    if (spot) {
      bot.postPlantSpot = { x: spot.x, y: spot.y };
      bot.postPlantAngle = Math.atan2(c4.y - spot.y, c4.x - spot.x);
      bot.aiState = 'post_plant';
      bot.path = [];
    }
  });
}

function plantC4At(state, actor, site) {
  const c4 = state.c4;
  c4.planted = true;
  c4.siteId = site.id;
  c4.x = actor.x;
  c4.y = actor.y;
  c4.layer = actor.layer || 0;
  c4.timer = TIMERS_CONFIG.c4Timer;
  c4.beepAccum = 0;
  c4.plantProgress = TIMERS_CONFIG.plantDuration;
  c4.plantingActorId = null;
  if (actor.activeSlot === 'c4') {
    actor.activeSlot = actor.weapons.primary ? 'primary' : actor.weapons.secondary ? 'secondary' : 'melee';
  }
  state.phase = 'planted';

  if (!c4.plantBonusPaid && (actor.id === 'player' || actor.id === state.controlledActorId)) {
    c4.plantBonusPaid = true;
    state.economy.credits = Math.min(ECONOMY_CONFIG.maxCredits, state.economy.credits + ECONOMY_CONFIG.plantBonus);
  }
  assignPostPlantDefenseSpots(state);
  emitEvent(state, 'c4_planted', { siteId: site.id, x: c4.x, y: c4.y });
}

function updateHostageObjective(state, dt) {
  if (state.map.modeType !== 'hostage' || state.phase !== 'live') return;
  const rescue = state.map.rescueZone;
  if (!rescue) return;

  for (const h of state.hostages) {
    if (h.rescued) continue;

    if (h.carrierId) {
      const carrier = state.actors.find((a) => a.id === h.carrierId && a.alive);
      if (!carrier) {
        h.carrierId = null;
        continue;
      }
      h.x = carrier.x;
      h.y = carrier.y;

      if (Math.hypot(h.x - rescue.x, h.y - rescue.y) <= rescue.radius) {
        h.rescued = true;
        h.carrierId = null;
        if (carrier.id === 'player' || carrier.id === state.controlledActorId) {
          state.economy.credits = Math.min(ECONOMY_CONFIG.maxCredits, state.economy.credits + 500);
        }
        emitEvent(state, 'hostage_rescued', { hostageId: h.id, x: h.x, y: h.y, carrierId: carrier.id });
        finishRound(state, 'CT', 'HOSTAGE_RESCUED');
        return;
      }
      continue;
    }

    for (const actor of state.actors) {
      if (!actor.alive || !actor.isHumanControlled || actor.team !== 'CT') continue;
      const inp = getHumanInputForActor(state, actor);
      const anyCarrying = state.hostages.some((other) => other.carrierId === actor.id);
      if (inp && inp.interact && !anyCarrying && Math.hypot(actor.x - h.x, actor.y - h.y) <= 56) {
        h.pickupActorId = actor.id;
        h.pickupProgress += dt;
        if (h.pickupProgress >= 2.0) {
          h.pickupProgress = 0;
          h.pickupActorId = null;
          h.carrierId = actor.id;
          emitEvent(state, 'hostage_pickup', { hostageId: h.id, carrierId: actor.id, x: h.x, y: h.y });
        }
        break;
      } else if (h.pickupActorId === actor.id) {
        h.pickupActorId = null;
        h.pickupProgress = 0;
      }
    }
  }
}

function moveBotTowardPoint(state, bot, tx, ty, speed, dt) {
  const dx = tx - bot.x;
  const dy = ty - bot.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 6) return true;
  const ux = dx / dist;
  const uy = dy / dist;
  bot.angle = Math.atan2(uy, ux);
  const bLayer = bot.layer || 0;

  // Automatically open/kick closed doors or smash intact glass/vents blocking bot's immediate path!
  const aheadX = bot.x + ux * (bot.radius + 12);
  const aheadY = bot.y + uy * (bot.radius + 12);
  const atx = Math.floor(aheadX / state.map.tileSize);
  const aty = Math.floor(aheadY / state.map.tileSize);
  const aheadKind = getTileKind(state.map, atx, aty, bLayer, state.dynWorld);
  if (aheadKind === 3) {
    const door = state.doors.find((d) => !d.open && (d.layer || 0) === bLayer && d.tx === atx && d.ty === aty);
    if (door) interactDoor(state, bot, door, { kick: true });
  } else if (aheadKind === 4 || aheadKind === 5) {
    breakDestructibleTile(state, atx, aty, bLayer, aheadKind, aheadX, aheadY);
  }

  const prevX = bot.x;
  const prevY = bot.y;
  const step = Math.min(dist, speed * dt);
  const moved = moveCircleWithCollisions(state.map, bot.x, bot.y, ux * step, uy * step, bot.radius, bLayer, state.dynWorld);
  bot.x = moved.x;
  bot.y = moved.y;
  const stepped = Math.hypot(bot.x - prevX, bot.y - prevY);
  if (stepped > 0.2) {
    bot.stepAccum = (bot.stepAccum || 0) + stepped;
    if (bot.stepAccum >= 78) {
      bot.stepAccum -= 78;
      const surface = getSurfaceAt(state.map, bot.x, bot.y, bLayer);
      addSoundRipple(state, bot.x, bot.y, bLayer, 70, 'step', bot.team);
      emitEvent(state, 'footstep', {
        actorId: bot.id,
        isPlayer: false,
        surface,
        x: bot.x,
        y: bot.y,
        layer: bLayer,
      });
    }
  }
  recordStride(bot, prevX, prevY, dt);
  checkFloorPortals(state, bot, prevX, prevY);
  return dist <= step + 5;
}

function moveBotAlongPath(state, bot, gx, gy, speed, dt, goalLayer = bot.layer || 0) {
  const bLayer = bot.layer || 0;
  bot.pathRecalcTimer -= dt;
  if (bot.path.length === 0 || (bot.pathRecalcTimer <= 0 && !bot.path[bot.pathIndex]?.portalId)) {
    bot.path = findGridPath(state.map, bot.x, bot.y, gx, gy, bot.radius, bLayer, goalLayer);
    bot.pathIndex = 0;
    bot.pathRecalcTimer = 0.72 + state.rng() * 0.25;
  }
  if (bot.path.length === 0) return false;

  const wp = bot.path[bot.pathIndex];
  const crossing = wp.portalId && bLayer === wp.layer;
  const prevX = bot.x;
  const prevY = bot.y;
  const reached = moveBotTowardPoint(state, bot, crossing ? wp.destX : wp.x, crossing ? wp.destY : wp.y, speed, dt);
  if (bot.layer !== bLayer) {
    bot.path = [];
    bot.pathIndex = 0;
    return false;
  }

  // Stuck detection & automatic unstick recovery
  const movedFrame = Math.hypot(bot.x - prevX, bot.y - prevY);
  if (movedFrame < speed * dt * 0.18) {
    bot.stuckTimer += dt;
    if (bot.stuckTimer >= 0.42) {
      bot.stuckTimer = 0;
      bot.stuckCount += 1;
      const safe = findNearestWalkablePoint(state.map, bot.x, bot.y, bot.radius, { preferOpen: true, layer: bot.layer || 0, dynWorld: state.dynWorld });
      if (safe) {
        const pull = moveCircleWithCollisions(
          state.map,
          bot.x,
          bot.y,
          (safe.x - bot.x) * 0.45,
          (safe.y - bot.y) * 0.45,
          bot.radius,
          bot.layer || 0,
          state.dynWorld
        );
        bot.x = pull.x;
        bot.y = pull.y;
      }
      bot.path = findGridPath(state.map, bot.x, bot.y, gx, gy, bot.radius, bot.layer || 0, goalLayer);
      bot.pathIndex = 0;
      bot.pathRecalcTimer = 0.55;
      if (bot.stuckCount >= 3) {
        bot.stuckCount = 0;
        return true;
      }
    }
  } else {
    bot.stuckTimer = Math.max(0, bot.stuckTimer - dt * 2);
    bot.stuckCount = 0;
  }

  if (reached && bot.pathIndex < bot.path.length - 1) {
    bot.pathIndex += 1;
  }
  return bot.pathIndex === bot.path.length - 1 && reached;
}

// Soft actor-to-actor separation so bots never stack onto the exact same coordinate!
function applyActorSeparation(state, dt) {
  const alive = state.actors.filter((a) => a.alive);
  const minSep = COMBAT_CONFIG.botRadius * 2.25;
  for (let i = 0; i < alive.length; i += 1) {
    const a = alive[i];
    if (a.isHumanControlled) continue;
    let pushX = 0;
    let pushY = 0;
    for (let j = 0; j < alive.length; j += 1) {
      if (i === j) continue;
      const b = alive[j];
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const d = Math.hypot(dx, dy);
      if (d < minSep) {
        const overlap = (minSep - d) / minSep;
        if (d > 0.01) {
          pushX += (dx / d) * overlap;
          pushY += (dy / d) * overlap;
        } else {
          const ang = (i * 1.7 + j * 0.9) % (Math.PI * 2);
          pushX += Math.cos(ang) * 0.5;
          pushY += Math.sin(ang) * 0.5;
        }
      }
    }
    if (pushX !== 0 || pushY !== 0) {
      const mag = Math.hypot(pushX, pushY);
      const step = Math.min(48 * dt, mag * 28 * dt);
      const moved = moveCircleWithCollisions(
        state.map,
        a.x,
        a.y,
        (pushX / mag) * step,
        (pushY / mag) * step,
        a.radius,
        a.layer || 0,
        state.dynWorld
      );
      a.x = moved.x;
      a.y = moved.y;
    }
  }
}

function tryBotUseUtility(state, bot, visibleEnemy, assignedDefuserId) {
  if (bot.utilityCooldown > 0) return false;
  const c4 = state.c4;

  // 1. T Molotov onto planted C4 when CT is defusing or near bomb!
  const fireType = (bot.grenades.molotov || 0) > 0 ? 'molotov' : (bot.grenades.incendiary || 0) > 0 ? 'incendiary' : null;
  if (fireType) {
    if (state.phase === 'planted' && bot.team === 'T' && (c4.defusingActorId || state.lastSharedContact.T)) {
      const dC4 = Math.hypot(bot.x - c4.x, bot.y - c4.y);
      const fireOnBomb = state.fires.some((f) => Math.hypot(f.x - c4.x, f.y - c4.y) <= f.radius);
      if (!fireOnBomb && dC4 <= 255 && hasLineOfSight(state.map, [], bot.x, bot.y, c4.x, c4.y)) {
        bot.angle = Math.atan2(c4.y - bot.y, c4.x - bot.x);
        if (tryThrowGrenade(state, bot, fireType, { x: c4.x, y: c4.y })) {
          bot.utilityCooldown = 4.2;
          return true;
        }
      }
    } else if (visibleEnemy && Math.hypot(visibleEnemy.x - bot.x, visibleEnemy.y - bot.y) <= 235) {
      const fireNear = state.fires.some((f) => Math.hypot(f.x - visibleEnemy.x, f.y - visibleEnemy.y) <= f.radius);
      if (!fireNear && state.rng() < 0.25) {
        if (tryThrowGrenade(state, bot, fireType, { x: visibleEnemy.x, y: visibleEnemy.y })) {
          bot.utilityCooldown = 4.5;
          return true;
        }
      }
    }
  }

  // 2. Smoke: CT defuser smokes the bomb before defusing; T/CT smokes bombsite/choke under contact
  if ((bot.grenades.smoke || 0) > 0) {
    if (state.phase === 'planted' && bot.team === 'CT' && bot.id === assignedDefuserId) {
      const dC4 = Math.hypot(bot.x - c4.x, bot.y - c4.y);
      const smokeOnBomb = state.smokes.some((s) => Math.hypot(s.x - c4.x, s.y - c4.y) <= s.radius);
      if (!smokeOnBomb && dC4 >= 45 && dC4 <= 220 && hasLineOfSight(state.map, [], bot.x, bot.y, c4.x, c4.y)) {
        bot.angle = Math.atan2(c4.y - bot.y, c4.x - bot.x);
        if (tryThrowGrenade(state, bot, 'smoke', { x: c4.x, y: c4.y })) {
          bot.utilityCooldown = 4.0;
          return true;
        }
      }
    } else if (bot.team === 'T' && state.phase === 'live' && bot.targetSiteId) {
      const site = state.map.sites.find((s) => s.id === bot.targetSiteId);
      if (site) {
        const dSite = Math.hypot(bot.x - site.x, bot.y - site.y);
        const smokeNearSite = state.smokes.some((s) => Math.hypot(s.x - site.x, s.y - site.y) <= 130);
        if (!smokeNearSite && dSite >= 110 && dSite <= 250 && hasLineOfSight(state.map, [], bot.x, bot.y, site.x, site.y)) {
          bot.angle = Math.atan2(site.y - bot.y, site.x - bot.x);
          if (tryThrowGrenade(state, bot, 'smoke', { x: site.x, y: site.y })) {
            bot.utilityCooldown = 4.5;
            return true;
          }
        }
      }
    }
  }

  // 3. Flashbang: throw before peeking/pushing an enemy contact!
  if ((bot.grenades.flashbang || 0) > 0) {
    const contact = visibleEnemy
      ? { x: visibleEnemy.x, y: visibleEnemy.y }
      : bot.investigateTarget || state.lastSharedContact[bot.team];
    if (contact) {
      const dContact = Math.hypot(contact.x - bot.x, contact.y - bot.y);
      if (dContact >= 125 && dContact <= 265 && hasLineOfSight(state.map, [], bot.x, bot.y, contact.x, contact.y)) {
        const midX = bot.x + (contact.x - bot.x) * 0.78;
        const midY = bot.y + (contact.y - bot.y) * 0.78;
        bot.angle = Math.atan2(contact.y - bot.y, contact.x - bot.x);
        if (tryThrowGrenade(state, bot, 'flashbang', { x: midX, y: midY })) {
          bot.utilityCooldown = 3.6;
          return true;
        }
      }
    }
  }

  return false;
}

function recordPlayerDetection(state, bot, reason) {
  const ctrl = getControlledActor(state);
  state.reverseSignal.lastDetection = {
    x: ctrl.x,
    y: ctrl.y,
    age: 0,
    maxAge: TIMERS_CONFIG.reverseSignalLiveFade,
    botId: bot.id,
    reason,
  };
}

function updateBots(state, dt) {
  const p = getControlledActor(state);
  const c4 = state.c4;

  for (const team of ['T', 'CT']) {
    if (state.lastSharedContact[team]) {
      state.lastSharedContact[team].age += dt;
      if (state.lastSharedContact[team].age > 5.0) {
        state.lastSharedContact[team] = null;
      }
    }
  }

  // Pick 1 CT defuser bot when planted
  let assignedDefuserId = null;
  if (state.phase === 'planted') {
    const existing = c4.defusingActorId ? state.actors.find((a) => a.id === c4.defusingActorId) : null;
    if (existing && existing.alive && !existing.isHumanControlled && existing.team === 'CT' && existing.aiState !== 'engage' && existing.aiState !== 'blinded') {
      assignedDefuserId = existing.id;
    } else if (!c4.defusingActorId) {
      let bestDist = Infinity;
      for (const bot of state.bots) {
        if (!bot.alive || bot.isHumanControlled || bot.team !== 'CT' || bot.aiState === 'engage' || bot.aiState === 'blinded') continue;
        const d = Math.hypot(bot.x - c4.x, bot.y - c4.y);
        if (d < bestDist) {
          bestDist = d;
          assignedDefuserId = bot.id;
        }
      }
    }
  }

  // Pick 1 T bot to retrieve dropped C4 if nobody carries it
  let droppedC4Item = null;
  let assignedC4RetrieverId = null;
  if (state.map.modeType !== 'hostage' && state.phase === 'live' && !c4.planted && !c4.carrierId) {
    droppedC4Item = state.droppedItems.find((it) => it.kind === 'c4') || null;
    if (droppedC4Item) {
      let bestDist = Infinity;
      for (const bot of state.bots) {
        if (!bot.alive || bot.isHumanControlled || bot.team !== 'T') continue;
        const d = Math.hypot(bot.x - droppedC4Item.x, bot.y - droppedC4Item.y);
        if (d < bestDist) {
          bestDist = d;
          assignedC4RetrieverId = bot.id;
        }
      }
    }
  }

  // Pick 1 flanker per team if ally engaging (snapped strictly to walkable tile!)
  for (const team of ['T', 'CT']) {
    const teamEngaging = state.bots.some((b) => b.alive && !b.isHumanControlled && b.team === team && (b.aiState === 'engage' || b.aiState === 'alert'));
    const hasFlanker = state.bots.some((b) => b.alive && !b.isHumanControlled && b.team === team && b.aiState === 'flank');
    const contact = state.lastSharedContact[team];
    if (teamEngaging && contact && !hasFlanker) {
      const cand = state.bots.find(
        (b) =>
          b.alive &&
          !b.isHumanControlled &&
          b.team === team &&
          (b.aiState === 'patrol' || b.aiState === 'investigate' || b.aiState === 'attack_site') &&
          b.id !== assignedDefuserId
      );
      if (cand) {
        const rawFlankX = state.map.width * 0.5;
        const rawFlankY = contact.y < state.map.height * 0.5 ? state.map.height * 0.65 : state.map.height * 0.35;
        const safeFlank = findNearestWalkablePoint(state.map, rawFlankX, rawFlankY, cand.radius, { preferOpen: true });
        if (safeFlank) {
          cand.aiState = 'flank';
          cand.flankTarget = { x: safeFlank.x, y: safeFlank.y };
          cand.flankTimer = 4.5;
          cand.path = [];
        }
      }
    }
  }

  for (const bot of state.bots) {
    if (bot.isHumanControlled) continue;

    if (!bot.alive) {
      bot.animState = 'down';
      bot.radarRevealTimer = 0;
      continue;
    }

    bot.gaitSpeed = 0;
    tickActorWeapons(state, bot, dt);
    if (bot.radarRevealTimer > 0) bot.radarRevealTimer = Math.max(0, bot.radarRevealTimer - dt);
    if (bot.utilityCooldown > 0) bot.utilityCooldown = Math.max(0, bot.utilityCooldown - dt);

    if (bot.team !== state.playerSide) {
      for (const friend of state.actors) {
        if (!friend.alive || friend.team !== state.playerSide) continue;
        if (
          Math.hypot(bot.x - friend.x, bot.y - friend.y) <= 460 &&
          hasLineOfSight(state.map, state.smokes, friend.x, friend.y, bot.x, bot.y)
        ) {
          bot.radarRevealTimer = TIMERS_CONFIG.radarRevealDuration;
          break;
        }
      }
    }

    if (bot.blindTimer > 0 || bot.stunTimer > 0) {
      if (bot.blindTimer > 0) bot.blindTimer = Math.max(0, bot.blindTimer - dt);
      bot.aiState = 'blinded';
      bot.animState = 'idle';
      bot.animTime += dt;
      if (bot.blindTimer <= 0 && bot.stunTimer <= 0) {
        bot.aiState = 'patrol';
      }
      continue;
    }

    const diff = BOT_DIFFICULTIES[state.difficulty] || BOT_DIFFICULTIES.normal;
    const bLayer = bot.layer || 0;
    if (bot.radioOrder) {
      bot.radioOrder.timer -= dt;
      if (bot.radioOrder.timer <= 0) bot.radioOrder = null;
    }
    if (bot.rallyTimer > 0) bot.rallyTimer = Math.max(0, bot.rallyTimer - dt);

    // Find closest visible enemy on same floor layer
    let visibleEnemy = null;
    let bestEnemyDist = Infinity;
    for (const other of state.actors) {
      if (!other.alive || other.team === bot.team) continue;
      if ((other.layer || 0) !== bLayer) continue;
      const dist = Math.hypot(other.x - bot.x, other.y - bot.y);
      if (dist > COMBAT_CONFIG.botSightRange) continue;
      const ang = Math.atan2(other.y - bot.y, other.x - bot.x);
      const inFov =
        bot.aiState === 'alert' ||
        bot.aiState === 'engage' ||
        bot.aiState === 'trade' ||
        angleDiff(bot.angle, ang) <= COMBAT_CONFIG.botFovRad * 0.5 ||
        dist < 70;
      if (!inFov) continue;
      if (hasLineOfSight(state.map, state.smokes, bot.x, bot.y, other.x, other.y, bLayer, state.dynWorld) && dist < bestEnemyDist) {
        bestEnemyDist = dist;
        visibleEnemy = other;
      }
    }

    // Smart close-range pistol switch when primary mag hits 0 under fire!
    if (
      visibleEnemy &&
      bestEnemyDist <= 250 &&
      bot.activeSlot === 'primary' &&
      bot.weapons.primary &&
      bot.weapons.primary.ammo === 0 &&
      bot.weapons.secondary &&
      bot.weapons.secondary.ammo > 0
    ) {
      bot.weapons.primary.reloading = false;
      bot.weapons.primary.reloadTimer = 0;
      bot.activeSlot = 'secondary';
    } else if (
      !visibleEnemy &&
      bot.activeSlot === 'secondary' &&
      bot.weapons.primary &&
      (bot.weapons.primary.ammo > 0 || bot.weapons.primary.reserve > 0)
    ) {
      bot.activeSlot = 'primary';
      if (bot.weapons.primary.ammo === 0 && !bot.weapons.primary.reloading && bot.weapons.primary.reserve > 0) {
        const pCfg = CS2_WEAPONS[bot.weapons.primary.id];
        bot.weapons.primary.reloading = true;
        bot.weapons.primary.reloadTimer = pCfg.reloadTime;
      }
    }

    // Tactical bot grenade throws (smoke / flash / molotov)
    tryBotUseUtility(state, bot, visibleEnemy, assignedDefuserId);

    let isMoving = false;
    const activeInst = getActorWeaponInstance(bot);
    const activeCfg = CS2_WEAPONS[activeInst.id];

    if (visibleEnemy) {
      const ang = Math.atan2(visibleEnemy.y - bot.y, visibleEnemy.x - bot.x);
      if (bot.aiState !== 'alert' && bot.aiState !== 'engage' && bot.aiState !== 'take_cover') {
        if (c4.defusingActorId === bot.id) {
          c4.defusingActorId = null;
          c4.defuseProgress = 0;
        }
        bot.aiState = 'alert';
        bot.alertTimer = 0;
        bot.investigateTarget = { x: visibleEnemy.x, y: visibleEnemy.y };
        state.lastSharedContact[bot.team] = { x: visibleEnemy.x, y: visibleEnemy.y, age: 0 };
        if (visibleEnemy.id === p.id) {
          recordPlayerDetection(state, bot, 'sight');
          emitEvent(state, 'bot_alert', { botId: bot.id, x: bot.x, y: bot.y });
        }
      } else if (bot.aiState === 'alert') {
        bot.angle = ang;
        bot.alertTimer += dt;
        bot.investigateTarget = { x: visibleEnemy.x, y: visibleEnemy.y };
        if (bot.alertTimer >= COMBAT_CONFIG.botAlertDelay * diff.alertMult) {
          bot.aiState = 'engage';
        }
      } else if (bot.aiState === 'engage') {
        bot.angle = ang;
        bot.investigateTarget = { x: visibleEnemy.x, y: visibleEnemy.y };
        state.lastSharedContact[bot.team] = { x: visibleEnemy.x, y: visibleEnemy.y, age: 0 };

        if (activeInst.reloading) {
          const cover = findNearbyCoverPoint(state.map, state.smokes, bot.x, bot.y, visibleEnemy.x, visibleEnemy.y, {
            minDist: 28,
            maxDist: 220,
            radius: bot.radius,
            layer: bLayer,
            dynWorld: state.dynWorld,
          });
          if (cover) {
            bot.aiState = 'take_cover';
            bot.coverTarget = cover;
            bot.coverTimer = Math.max(1.2, activeInst.reloadTimer + 0.2);
            bot.path = [];
          }
        }

        bot.strafeTimer -= dt;
        if (bot.strafeTimer <= 0) {
          bot.strafeDir *= -1;
          bot.strafeTimer = 0.65 + state.rng() * 0.85;
        }
        const strafeAng = ang + Math.PI * 0.5 * bot.strafeDir;
        let moveX = Math.cos(strafeAng) * COMBAT_CONFIG.botCombatSpeed * 0.42;
        let moveY = Math.sin(strafeAng) * COMBAT_CONFIG.botCombatSpeed * 0.42;
        if (bestEnemyDist > 210) {
          moveX += Math.cos(ang) * COMBAT_CONFIG.botCombatSpeed * 0.35;
          moveY += Math.sin(ang) * COMBAT_CONFIG.botCombatSpeed * 0.35;
        } else if (bestEnemyDist < 95) {
          moveX -= Math.cos(ang) * COMBAT_CONFIG.botCombatSpeed * 0.35;
          moveY -= Math.sin(ang) * COMBAT_CONFIG.botCombatSpeed * 0.35;
        }
        const moved = moveCircleWithCollisions(state.map, bot.x, bot.y, moveX * dt, moveY * dt, bot.radius, bLayer, state.dynWorld);
        if (Math.hypot(moved.x - bot.x, moved.y - bot.y) < 0.25) {
          bot.strafeDir *= -1;
        }
        bot.x = moved.x;
        bot.y = moved.y;
        isMoving = true;

        if (activeInst.cooldown <= 0 && !activeInst.reloading) {
          fireActorWeapon(state, bot);
          activeInst.cooldown = Math.max(activeInst.cooldown, activeCfg.fireInterval * 1.45 * diff.fireRateMult);
          // Re-check immediate pistol switch if that last shot emptied primary in close range!
          if (
            bot.activeSlot === 'primary' &&
            bot.weapons.primary &&
            bot.weapons.primary.ammo === 0 &&
            bestEnemyDist <= 250 &&
            bot.weapons.secondary &&
            bot.weapons.secondary.ammo > 0
          ) {
            bot.weapons.primary.reloading = false;
            bot.weapons.primary.reloadTimer = 0;
            bot.activeSlot = 'secondary';
          }
        }
      } else if (bot.aiState === 'take_cover' && bot.coverTarget) {
        bot.coverTimer -= dt;
        const reached = moveBotAlongPath(state, bot, bot.coverTarget.x, bot.coverTarget.y, COMBAT_CONFIG.botFlankSpeed, dt);
        isMoving = !reached;
        bot.angle = ang;
        if (activeInst.cooldown <= 0 && !activeInst.reloading) {
          fireActorWeapon(state, bot);
          activeInst.cooldown = Math.max(activeInst.cooldown, activeCfg.fireInterval * 1.75);
        }
        if (bot.coverTimer <= 0 && !activeInst.reloading) {
          bot.aiState = 'engage';
          bot.coverTarget = null;
        }
      }
    } else {
      if (bot.aiState === 'alert' || bot.aiState === 'engage') {
        bot.aiState = state.phase === 'planted' && bot.team === 'T' && bot.postPlantSpot ? 'post_plant' : 'investigate';
        bot.investigateTimer = 3.0;
        bot.path = [];
      }

      if (bot.aiState === 'trade' && bot.tradeTarget) {
        bot.tradeTimer -= dt;
        const reached = moveBotAlongPath(
          state,
          bot,
          bot.tradeTarget.x,
          bot.tradeTarget.y,
          COMBAT_CONFIG.botFlankSpeed,
          dt,
          bot.tradeTarget.layer || 0
        );
        isMoving = !reached;
        if (reached || bot.tradeTimer <= 0) {
          bot.aiState = 'patrol';
          bot.tradeTarget = null;
          bot.path = [];
        }
      } else if (bot.radioOrder && bot.radioOrder.type === 'HOLD') {
        isMoving = false;
        bot.angle += Math.sin(state.elapsedTime * 1.5 + bot.id.length) * dt * 0.5;
      } else if (bot.radioOrder && bot.radioOrder.type === 'FOLLOW') {
        const leader = state.actors.find((a) => a.id === bot.radioOrder.targetActorId && a.alive);
        if (leader) {
          const dL = Math.hypot(bot.x - leader.x, bot.y - leader.y);
          if (dL > 68 || (bot.layer || 0) !== (leader.layer || 0)) {
            const reached = moveBotAlongPath(state, bot, leader.x, leader.y, COMBAT_CONFIG.botCombatSpeed, dt, leader.layer || 0);
            isMoving = !reached;
          }
        } else {
          bot.radioOrder = null;
        }
      } else if (bot.radioOrder && bot.radioOrder.type === 'GO_SITE') {
        const reached = moveBotAlongPath(state, bot, bot.radioOrder.x, bot.radioOrder.y, COMBAT_CONFIG.botCombatSpeed, dt, bot.radioOrder.layer || 0);
        isMoving = !reached;
        if (reached) bot.radioOrder = null;
      } else if (bot.aiState === 'take_cover' && bot.coverTarget) {
        bot.coverTimer -= dt;
        const reached = moveBotAlongPath(state, bot, bot.coverTarget.x, bot.coverTarget.y, COMBAT_CONFIG.botFlankSpeed, dt);
        isMoving = !reached;
        if (reached && bot.investigateTarget) {
          bot.angle = Math.atan2(bot.investigateTarget.y - bot.y, bot.investigateTarget.x - bot.x);
        }
        if (bot.coverTimer <= 0 && !activeInst.reloading) {
          bot.aiState = state.phase === 'planted' && bot.team === 'T' && bot.postPlantSpot ? 'post_plant' : 'investigate';
          bot.coverTarget = null;
          bot.path = [];
        }
      } else if (droppedC4Item && bot.id === assignedC4RetrieverId) {
        moveBotAlongPath(state, bot, droppedC4Item.x, droppedC4Item.y, COMBAT_CONFIG.botCombatSpeed, dt);
        isMoving = true;
      } else if (state.map.modeType === 'hostage') {
        const carriedByThisBot = state.hostages.find((h) => h.carrierId === bot.id && !h.rescued);
        if (carriedByThisBot && state.map.rescueZone) {
          moveBotAlongPath(state, bot, state.map.rescueZone.x, state.map.rescueZone.y, COMBAT_CONFIG.botCombatSpeed * 0.88, dt);
          isMoving = true;
        } else if (bot.team === 'CT') {
          const carriedElsewhere = state.hostages.find((h) => h.carrierId && !h.rescued);
          const looseHostage = state.hostages.find((h) => !h.carrierId && !h.rescued);
          const firstCtBot = state.bots.find((b) => b.alive && !b.isHumanControlled && b.team === 'CT');
          if (!carriedElsewhere && looseHostage && firstCtBot && bot.id === firstCtBot.id) {
            const dH = Math.hypot(bot.x - looseHostage.x, bot.y - looseHostage.y);
            if (dH <= 42) {
              looseHostage.pickupActorId = bot.id;
              looseHostage.pickupProgress += dt;
              if (looseHostage.pickupProgress >= 2.0) {
                looseHostage.pickupProgress = 0;
                looseHostage.pickupActorId = null;
                looseHostage.carrierId = bot.id;
                emitEvent(state, 'hostage_pickup', { hostageId: looseHostage.id, carrierId: bot.id, x: looseHostage.x, y: looseHostage.y });
              }
            } else {
              moveBotAlongPath(state, bot, looseHostage.x, looseHostage.y, COMBAT_CONFIG.botCombatSpeed, dt);
              isMoving = true;
            }
          } else if (bot.patrol && bot.patrol.length > 0) {
            const wp = bot.patrol[bot.patrolIndex];
            const reached = moveBotAlongPath(state, bot, wp.x, wp.y, COMBAT_CONFIG.botPatrolSpeed, dt);
            isMoving = !reached;
            if (reached) bot.patrolIndex = (bot.patrolIndex + 1) % bot.patrol.length;
          }
        } else if (bot.team === 'T') {
          const carriedHostage = state.hostages.find((h) => h.carrierId && !h.rescued);
          if (carriedHostage) {
            moveBotAlongPath(state, bot, carriedHostage.x, carriedHostage.y, COMBAT_CONFIG.botCombatSpeed, dt);
            isMoving = true;
          } else if (bot.patrol && bot.patrol.length > 0) {
            const wp = bot.patrol[bot.patrolIndex];
            const reached = moveBotAlongPath(state, bot, wp.x, wp.y, COMBAT_CONFIG.botPatrolSpeed, dt);
            isMoving = !reached;
            if (reached) bot.patrolIndex = (bot.patrolIndex + 1) % bot.patrol.length;
          }
        }
      } else if (state.phase === 'planted' && bot.team === 'CT' && bot.id === assignedDefuserId) {
        bot.aiState = 'defuse';
        const c4Layer = c4.layer || 0;
        const dC4 = Math.hypot(bot.x - c4.x, bot.y - c4.y);
        if ((bot.layer || 0) === c4Layer && dC4 <= COMBAT_CONFIG.c4DefuseRadius) {
          if (!c4.defusingActorId || c4.defusingActorId === bot.id) {
            if (c4.defusingActorId !== bot.id) {
              emitEvent(state, 'c4_defuse_start', { x: c4.x, y: c4.y });
            }
            c4.defusingActorId = bot.id;
            c4.defuseProgress += dt;
            bot.angle = Math.atan2(c4.y - bot.y, c4.x - bot.x);
            const need = bot.defuseKit ? TIMERS_CONFIG.defuseKitDuration : TIMERS_CONFIG.defuseDuration;
            if (c4.defuseProgress >= need) {
              c4.defuseProgress = need;
              emitEvent(state, 'c4_defuse_finish', { x: c4.x, y: c4.y });
              finishRound(state, 'CT', 'C4_DEFUSED');
              return;
            }
          }
        } else {
          moveBotAlongPath(state, bot, c4.x, c4.y, COMBAT_CONFIG.botCombatSpeed, dt, c4Layer);
          isMoving = true;
        }
      } else if (state.phase === 'live' && bot.team === 'T' && c4.carrierId === bot.id && bot.targetSiteId) {
        const site = state.map.sites.find((s) => s.id === bot.targetSiteId) || state.map.sites[0];
        const sLayer = site.layer || 0;
        const dSite = Math.hypot(bot.x - site.x, bot.y - site.y);
        if ((bot.layer || 0) === sLayer && dSite <= site.radius * 0.65) {
          bot.aiState = 'plant';
          c4.plantingActorId = bot.id;
          c4.siteId = site.id;
          c4.plantProgress += dt;
          if (c4.plantProgress >= TIMERS_CONFIG.plantDuration) {
            plantC4At(state, bot, site);
          }
        } else {
          bot.aiState = 'attack_site';
          moveBotAlongPath(state, bot, site.x, site.y, COMBAT_CONFIG.botCombatSpeed, dt, sLayer);
          isMoving = true;
        }
      } else if (bot.aiState === 'flank' && bot.flankTarget) {
        bot.flankTimer -= dt;
        const reached = moveBotAlongPath(state, bot, bot.flankTarget.x, bot.flankTarget.y, COMBAT_CONFIG.botFlankSpeed, dt);
        isMoving = !reached;
        if (reached || bot.flankTimer <= 0) {
          bot.aiState = 'patrol';
          bot.flankTarget = null;
          bot.path = [];
        }
      } else if (bot.aiState === 'investigate' && bot.investigateTarget) {
        bot.investigateTimer -= dt;
        const reached = moveBotAlongPath(
          state,
          bot,
          bot.investigateTarget.x,
          bot.investigateTarget.y,
          COMBAT_CONFIG.botCombatSpeed * 0.9,
          dt
        );
        isMoving = !reached;
        if (reached || bot.investigateTimer <= 0) {
          bot.aiState = 'patrol';
          bot.investigateTarget = null;
          bot.path = [];
        }
      } else if (state.phase === 'planted') {
        if (bot.team === 'T') {
          if (c4.defusingActorId) {
            const reached = moveBotAlongPath(state, bot, c4.x, c4.y, COMBAT_CONFIG.botFlankSpeed, dt);
            isMoving = !reached;
          } else {
            if (!bot.postPlantSpot) {
              assignPostPlantDefenseSpots(state);
            }
            if (bot.postPlantSpot) {
              const dSpot = Math.hypot(bot.x - bot.postPlantSpot.x, bot.y - bot.postPlantSpot.y);
              if (dSpot > 20) {
                const reached = moveBotAlongPath(state, bot, bot.postPlantSpot.x, bot.postPlantSpot.y, COMBAT_CONFIG.botCombatSpeed, dt);
                isMoving = !reached;
              } else {
                isMoving = false;
                bot.angle = bot.postPlantAngle + Math.sin(state.elapsedTime * 1.4 + bot.id.length) * 0.42;
              }
            }
          }
        } else {
          const dC4 = Math.hypot(bot.x - c4.x, bot.y - c4.y);
          if (dC4 > 140) {
            const reached = moveBotAlongPath(state, bot, c4.x, c4.y, COMBAT_CONFIG.botCombatSpeed * 0.92, dt);
            isMoving = !reached;
          } else {
            bot.angle = Math.atan2(c4.y - bot.y, c4.x - bot.x) + Math.sin(state.elapsedTime * 2) * 0.6;
          }
        }
      } else if (bot.team === 'T' && bot.attackRoute && bot.attackRoute.length > 0) {
        const wp = bot.attackRoute[bot.attackWaypointIdx];
        const reached = moveBotAlongPath(state, bot, wp.x, wp.y, COMBAT_CONFIG.botPatrolSpeed, dt);
        isMoving = !reached;
        if (reached && bot.attackWaypointIdx < bot.attackRoute.length - 1) {
          bot.attackWaypointIdx += 1;
        }
      } else if (bot.patrol && bot.patrol.length > 0) {
        const wp = bot.patrol[bot.patrolIndex];
        const reached = moveBotAlongPath(state, bot, wp.x, wp.y, COMBAT_CONFIG.botPatrolSpeed, dt);
        isMoving = !reached;
        if (reached) {
          bot.patrolIndex = (bot.patrolIndex + 1) % bot.patrol.length;
        }
      }
    }

    if (!bot.alive) bot.animState = 'down';
    else if (bot.fireAnimTimer > 0) bot.animState = 'fire';
    else if (activeInst.reloading) bot.animState = 'reload';
    else if (isMoving) bot.animState = 'walk';
    else bot.animState = 'idle';
    bot.animTime += dt;
  }

  applyActorSeparation(state, dt);
}

function updateBullets(state, dt) {
  const remaining = [];
  const ts = state.map.tileSize;

  for (let i = 0; i < state.bullets.length; i += 1) {
    const b = state.bullets[i];
    const oldX = b.x;
    const oldY = b.y;
    const stepX = b.vx * dt;
    const stepY = b.vy * dt;
    const stepLen = Math.hypot(stepX, stepY);
    const subStep = 3;
    const steps = Math.max(1, Math.ceil(stepLen / subStep));
    const ux = stepLen > 0.0001 ? stepX / stepLen : Math.cos(b.angle);
    const uy = stepLen > 0.0001 ? stepY / stepLen : Math.sin(b.angle);

    let stopped = false;
    let segEndX = oldX + stepX;
    let segEndY = oldY + stepY;
    let prevX = oldX;
    let prevY = oldY;

    const bLayer = b.layer || 0;
    for (let s = 1; s <= steps; s += 1) {
      const d = Math.min(stepLen, s * subStep);
      const px = oldX + ux * d;
      const py = oldY + uy * d;
      const tx = Math.floor(px / ts);
      const ty = Math.floor(py / ts);
      const kind = getTileKind(state.map, tx, ty, bLayer, state.dynWorld);

      if (kind === 1) {
        // Hard concrete/brick wall ALWAYS stops bullets
        stopped = true;
        segEndX = prevX;
        segEndY = prevY;
        emitEvent(state, 'bullet_wall', { x: prevX, y: prevY, layer: bLayer, material: 'stone' });
        break;
      } else if (kind === 4) {
        // Breakable glass shatters on contact and lets bullet fly straight through!
        breakDestructibleTile(state, tx, ty, bLayer, 4, px, py);
      } else if (kind === 5) {
        // Breakable metal vent shatters and reduces bullet slightly (0.75x)
        breakDestructibleTile(state, tx, ty, bLayer, 5, px, py);
        if (!b.wallbanged) {
          b.wallbanged = true;
          b.damage = Math.max(1, Math.round(b.damage * 0.75));
        }
      } else if (kind === 3) {
        // Closed interactive door: rifles/SMGs penetrate wood doors at 0.65x, metal at 0.45x
        const door = state.doors.find((dr) => !dr.open && (dr.layer || 0) === bLayer && dr.tx === tx && dr.ty === ty);
        const isMetal = door && door.material === 'metal';
        const canPen = isMetal ? b.canWallbangCrate : b.canPenetrateDoor;
        if (!canPen) {
          stopped = true;
          segEndX = prevX;
          segEndY = prevY;
          emitEvent(state, 'crate_hit', { x: prevX, y: prevY, layer: bLayer, angle: b.angle, penetrated: false, exit: false });
          break;
        }
        if (!b.wallbanged) {
          b.wallbanged = true;
          b.damage = Math.max(1, Math.round(b.damage * (isMetal ? 0.45 : 0.65)));
          emitEvent(state, 'crate_hit', { x: prevX, y: prevY, layer: bLayer, angle: b.angle, penetrated: true, exit: false });
        }
      } else if (kind === 2) {
        // Wooden crate: rifles & snipers penetrate up to maxCrateDepth at 0.45x damage with wood splinters!
        if (!b.canWallbangCrate) {
          stopped = true;
          segEndX = prevX;
          segEndY = prevY;
          emitEvent(state, 'crate_hit', { x: prevX, y: prevY, layer: bLayer, angle: b.angle, penetrated: false, exit: false });
          break;
        }
        if (!b.inCrate) {
          b.inCrate = true;
          if (!b.wallbanged) {
            b.wallbanged = true;
            b.damage = Math.max(1, Math.round(b.damage * 0.45));
          }
          emitEvent(state, 'crate_hit', { x: prevX, y: prevY, layer: bLayer, angle: b.angle, penetrated: true, exit: false });
        }
        b.cratePenDist += subStep;
        if (b.cratePenDist > (b.maxCrateDepth || 42)) {
          stopped = true;
          segEndX = prevX;
          segEndY = prevY;
          emitEvent(state, 'crate_hit', { x: prevX, y: prevY, layer: bLayer, angle: b.angle, penetrated: false, exit: false });
          break;
        }
      } else if (b.inCrate) {
        b.inCrate = false;
        emitEvent(state, 'crate_hit', { x: px, y: py, layer: bLayer, angle: b.angle, penetrated: true, exit: true });
      }
      prevX = px;
      prevY = py;
    }

    // CS2 Reactive Smoke: bullets passing through smoke punch temporary vision peepholes!
    for (const sm of state.smokes) {
      if ((sm.layer || 0) !== bLayer || sm.ttl <= 0 || (sm.clearTimer || 0) > 0) continue;
      if (segmentIntersectsCircle(oldX, oldY, segEndX, segEndY, sm.x, sm.y, sm.radius)) {
        b.passedSmoke = true;
        if (b.canWallbangCrate) {
          if (!sm.bulletHoles) sm.bulletHoles = [];
          if (sm.bulletHoles.length < 14) {
            sm.bulletHoles.push({ x: (oldX + segEndX) * 0.5, y: (oldY + segEndY) * 0.5, r: 17, ttl: 0.95 });
          }
        }
      }
    }

    let hitSomething = false;
    for (const actor of state.actors) {
      if (!actor.alive || actor.team === b.ownerTeam) continue;
      if ((actor.layer || 0) !== bLayer) continue;
      if (segmentIntersectsCircle(oldX, oldY, segEndX, segEndY, actor.x, actor.y, actor.radius + 2.5)) {
        const isHeadshot =
          b.headshotMult > 1.0 &&
          segmentIntersectsCircle(oldX, oldY, segEndX, segEndY, actor.x, actor.y, actor.radius * 0.42);

        applyDamage(state, actor, b.damage, {
          attackerId: b.ownerId,
          attackerTeam: b.ownerTeam,
          weaponId: b.weaponId,
          armorPen: b.armorPen,
          headshot: isHeadshot,
          headshotMult: b.headshotMult,
          wallbang: Boolean(b.wallbanged),
          throughSmoke: Boolean(b.passedSmoke),
          noscope: Boolean(b.noscope),
          hitAngle: b.angle ?? Math.atan2(b.vy, b.vx),
        });
        hitSomething = true;
        break;
      }
    }

    if (hitSomething || stopped) continue;

    b.x = segEndX;
    b.y = segEndY;
    b.distTraveled += stepLen;
    if (b.distTraveled < b.maxRange) {
      remaining.push(b);
    }
  }

  state.bullets = remaining;
}

function evaluateRoundEnd(state) {
  const aliveT = state.actors.filter((a) => a.team === 'T' && a.alive).length;
  const aliveCT = state.actors.filter((a) => a.team === 'CT' && a.alive).length;

  if (state.phase === 'planted' && state.c4.timer <= 0) {
    emitEvent(state, 'c4_explode', { x: state.c4.x, y: state.c4.y });
    finishRound(state, 'T', 'C4_EXPLODED');
    return;
  }

  if (aliveCT === 0) {
    finishRound(state, 'T', 'CT_ELIMINATED');
    return;
  }

  if (aliveT === 0 && state.phase !== 'planted') {
    finishRound(state, 'CT', 'T_ELIMINATED');
    return;
  }

  if (state.phase === 'live' && state.roundTimer <= 0) {
    finishRound(state, state.map.modeType === 'hostage' ? 'T' : 'CT', 'TIMEOUT');
  }
}

export function stepSimulation(state, dt) {
  if (state.paused || dt <= 0) return state;

  state.elapsedTime += dt;

  if (state.phase === 'buy') {
    updateDroppedItems(state, dt);
    state.buyTimer = Math.max(0, state.buyTimer - dt);
    if (state.buyTimer <= 0) {
      beginLivePhase(state);
    }
    return state;
  }

  if (state.phase !== 'live' && state.phase !== 'planted') {
    return state;
  }

  if (state.phase === 'live') {
    state.roundTimer = Math.max(0, state.roundTimer - dt);
  }

  if (state.playerMultiKill && state.playerMultiKill.timer > 0) {
    state.playerMultiKill.timer = Math.max(0, state.playerMultiKill.timer - dt);
    if (state.playerMultiKill.timer <= 0) state.playerMultiKill.count = 0;
  }
  if (state.teamPing) {
    state.teamPing.ttl -= dt;
    if (state.teamPing.ttl <= 0) state.teamPing = null;
  }
  for (const d of (state.doors || [])) {
    if (d.kickCooldown > 0) d.kickCooldown = Math.max(0, d.kickCooldown - dt);
  }
  if (state.soundRipples && state.soundRipples.length > 0) {
    state.soundRipples = state.soundRipples.filter((r) => {
      r.age += dt;
      return r.age < r.maxAge;
    });
  }

  for (const a of state.actors) {
    if (a.downedTimer > 0) {
      a.downedTimer = Math.max(0, a.downedTimer - dt);
    }
    if (!a.alive && (Math.abs(a.corpseVx || 0) > 4 || Math.abs(a.corpseVy || 0) > 4)) {
      const aLayer = a.layer || 0;
      const moved = moveCircleWithCollisions(state.map, a.x, a.y, a.corpseVx * dt, a.corpseVy * dt, a.radius, aLayer, state.dynWorld);
      if (Math.hypot(moved.x - a.x, moved.y - a.y) > 1.5) {
        emitEvent(state, 'corpse_smear', { x: moved.x, y: moved.y, layer: aLayer, angle: Math.atan2(a.corpseVy, a.corpseVx) });
      }
      a.x = moved.x;
      a.y = moved.y;
      const drag = Math.exp(-dt * 8.2);
      a.corpseVx *= drag;
      a.corpseVy *= drag;
    }
  }

  updateGrenadesAndHazards(state, dt);
  updateDroppedItems(state, dt);
  updateHumanActors(state, dt);
  updateC4Objective(state, dt);
  updateHostageObjective(state, dt);
  updateBots(state, dt);
  updateBullets(state, dt);
  evaluateRoundEnd(state);

  return state;
}

export function createCompactNetSnapshot(state) {
  return {
    t: Math.round(state.elapsedTime * 1000),
    mapId: state.mapId,
    mode: state.mode,
    difficulty: state.difficulty,
    hotlineMask: state.hotlineMask,
    hotlineScore: state.hotlineScore || 0,
    hotlineRank: state.hotlineRank || null,
    activeWingmanSiteId: state.activeWingmanSiteId || null,
    halftimeDone: Boolean(state.halftimeDone),
    overtime: Boolean(state.overtime),
    phase: state.phase,
    roundNumber: state.roundNumber,
    buyTimer: Number(state.buyTimer.toFixed(2)),
    roundTimer: Number(state.roundTimer.toFixed(2)),
    score: { ...state.score },
    lastRoundOutcome: state.lastRoundOutcome,
    c4: { ...state.c4 },
    hostages: state.hostages.map((h) => ({ ...h })),
    doors: (state.doors || []).map((d) => ({ id: d.id, tx: d.tx, ty: d.ty, x: d.x, y: d.y, layer: d.layer || 0, orientation: d.orientation, material: d.material, open: d.open })),
    brokenTiles: state.dynWorld ? Array.from(state.dynWorld.brokenTiles) : [],
    soundRipples: (state.soundRipples || []).map((r) => ({ id: r.id, x: Math.round(r.x), y: Math.round(r.y), layer: r.layer || 0, age: Number(r.age.toFixed(2)), maxAge: r.maxAge, maxRadius: r.maxRadius, kind: r.kind })),
    droppedItems: state.droppedItems.map((it) => ({
      id: it.id,
      kind: it.kind,
      weaponId: it.weaponId,
      slot: it.slot,
      ammo: it.ammo,
      reserve: it.reserve,
      layer: it.layer || 0,
      x: Math.round(it.x * 10) / 10,
      y: Math.round(it.y * 10) / 10,
    })),
    actors: state.actors.map((a) => {
      const w = getActorWeaponInstance(a);
      return {
        id: a.id,
        name: a.name,
        team: a.team,
        variant: a.variant,
        maskId: a.maskId || null,
        isHumanControlled: a.isHumanControlled,
        layer: a.layer || 0,
        scoped: Boolean(a.scoped),
        stunTimer: Number((a.stunTimer || 0).toFixed(2)),
        x: Math.round(a.x * 10) / 10,
        y: Math.round(a.y * 10) / 10,
        vx: Math.round(a.vx),
        vy: Math.round(a.vy),
        angle: Math.round(a.angle * 1000) / 1000,
        hp: a.hp,
        armor: a.armor,
        helmet: a.helmet,
        defuseKit: a.defuseKit,
        alive: a.alive,
        activeSlot: a.activeSlot,
        activeGrenadeType: a.activeGrenadeType || null,
        primaryId: a.weapons.primary ? a.weapons.primary.id : null,
        secondaryId: a.weapons.secondary ? a.weapons.secondary.id : null,
        weaponId: w ? w.id : 'knife',
        ammo: w ? w.ammo : 0,
        reserve: w ? w.reserve : 0,
        reloading: w ? w.reloading : false,
        reloadTimer: w ? Number(w.reloadTimer.toFixed(2)) : 0,
        silenced: w ? Boolean(w.silenced) : false,
        burstMode: w ? Boolean(w.burstMode) : false,
        downedTimer: Number((a.downedTimer || 0).toFixed(2)),
        grenades: { ...a.grenades },
        gaitPhase: Number(a.gaitPhase.toFixed(2)),
        gaitSpeed: Number(a.gaitSpeed.toFixed(2)),
        moveHeading: Number(a.moveHeading.toFixed(2)),
        animState: a.animState,
        animTime: Number(a.animTime.toFixed(2)),
        recoilKick: Number(a.recoilKick.toFixed(2)),
        spreadBloom: Number(a.spreadBloom.toFixed(2)),
        hitFlashTimer: Number(a.hitFlashTimer.toFixed(2)),
        blindTimer: Number((a.blindTimer || 0).toFixed(2)),
        aiState: a.aiState,
        radarRevealTimer: Number((a.radarRevealTimer || 0).toFixed(2)),
        credits: getActorCredits(state, a),
      };
    }),
    bullets: state.bullets.map((b) => ({
      id: b.id,
      ownerTeam: b.ownerTeam,
      layer: b.layer || 0,
      x: Math.round(b.x),
      y: Math.round(b.y),
      vx: Math.round(b.vx),
      vy: Math.round(b.vy),
    })),
    smokes: state.smokes.map((s) => ({
      id: s.id,
      x: Math.round(s.x),
      y: Math.round(s.y),
      layer: s.layer || 0,
      radius: s.radius,
      ttl: Number(s.ttl.toFixed(2)),
      clearTimer: Number((s.clearTimer || 0).toFixed(2)),
      bulletHoles: (s.bulletHoles || []).map((h) => ({ x: Math.round(h.x), y: Math.round(h.y), r: h.r, ttl: Number(h.ttl.toFixed(2)) })),
    })),
    fires: state.fires.map((f) => ({ id: f.id, x: Math.round(f.x), y: Math.round(f.y), layer: f.layer || 0, radius: f.radius, ttl: Number(f.ttl.toFixed(2)) })),
    thrownGrenades: state.thrownGrenades.map((g) => ({ id: g.id, type: g.type, layer: g.layer || 0, x: Math.round(g.x), y: Math.round(g.y), z: Math.round(g.z || 0) })),
    killFeed: state.killFeed.slice(0, 5),
    scoreboardStats: state.scoreboardStats,
  };
}

export {
  MATCH_CONFIG,
  TIMERS_CONFIG,
  ECONOMY_CONFIG,
  COMBAT_CONFIG,
  BOT_DIFFICULTIES,
  HOTLINE_MASKS,
  CS2_WEAPONS,
  CS2_GRENADES,
  CS2_EQUIPMENT,
  WEAPON_LIST,
  GRENADE_LIST,
  EQUIPMENT_LIST,
};
