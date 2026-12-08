import { loadPixelPackAssets } from './assets.js';
import { SoundEngine } from './audio.js';
import { drawCS2Character } from './characterArt.js';
import {
  CS2_LOADOUT_SLOTS,
  DEFAULT_CROSSHAIR,
  DEFAULT_GAME_SETTINGS,
  DEFAULT_KEYBINDS,
  HOTLINE_MASKS,
  WEAPON_SKINS,
  createDefaultLoadout,
  getLoadoutWeaponIds,
  normalizeLoadout,
} from './data/config.js';
import { MAP_LIST, getMapById, loadSavedMapOverrides } from './data/maps.js';
import { attachInputHandlers } from './input.js';
import { EDITOR_TOOLS, MapEditorController } from './mapEditor.js';
import { MpClient } from './net/mpClient.js';
import { GameRenderer } from './render.js';
import { tileKey } from './sim/geometry.js';
import {
  CS2_GRENADES,
  CS2_WEAPONS,
  ECONOMY_CONFIG,
  EQUIPMENT_LIST,
  GRENADE_LIST,
  MATCH_CONFIG,
  TIMERS_CONFIG,
  consumeEvents,
  createCompactNetSnapshot,
  createGameState,
  dispatchCommand,
  findNearestDoor,
  findNearestPickupItem,
  getActorWeaponInstance,
  getControlledActor,
  getScoreboardSnapshot,
  getSpectateTarget,
  getTotalGrenades,
  stepSimulation,
} from './sim/simulation.js';
import { getWeaponIconUrl } from './weaponArt.js';

const STORAGE_KEYS = {
  nick: 'zero_miami_nick',
  loadout: 'zero_miami_loadout_v3',
  skins: 'zero_miami_skins_v3',
  stattrak: 'zero_miami_stattrak_v3',
  crosshair: 'zero_miami_crosshair_v3',
  keybinds: 'zero_miami_keybinds_v3',
  settings: 'zero_miami_settings_v3',
  profile: 'zero_miami_profile_v3',
};

const REASON_LABELS = {
  C4_EXPLODED: 'Бомба C4 взорвалась.',
  C4_DEFUSED: 'Бомба C4 обезврежена.',
  HOSTAGE_RESCUED: 'Заложник спасён.',
  CT_ELIMINATED: 'Counter-Terrorists уничтожены.',
  T_ELIMINATED: 'Terrorists уничтожены.',
  TIMEOUT: 'Время вышло.',
};

const MODE_LABELS = {
  competitive: 'ИГРАТЬ 5v5',
  wingman: 'ИГРАТЬ 2v2',
  hotline: 'ИГРАТЬ HOTLINE',
};

const SHOWCASE_WEAPONS = ['ak47', 'awp', 'm4a1s', 'm4a4', 'deagle', 'r8', 'p90', 'usps', 'glock18'];
const XHAIR_PALETTE = ['#00f5d4', '#22c55e', '#ff2e97', '#ffbe0b', '#ffffff', '#38bdf8'];

const KEYBIND_LABELS = [
  ['up', 'Вперёд'],
  ['down', 'Назад'],
  ['left', 'Влево'],
  ['right', 'Вправо'],
  ['walk', 'Тихий шаг'],
  ['reload', 'Перезарядка'],
  ['interact', 'Действие / E'],
  ['drop', 'Сброс'],
  ['grenadeSlot', 'Гранаты (в руки)'],
  ['smoke', 'Быстрый дым'],
  ['flash', 'Быстрая флеш'],
  ['he', 'Быстрая HE'],
  ['fire', 'Быстрый молотов'],
  ['decoy', 'Быстрый декой'],
  ['radio', 'Радио'],
  ['scoreboard', 'Таблица'],
];

const REPLAY_FPS = 30;
const REPLAY_MAX_FRAMES = 180;
const FIXED_SIM_DT = 1 / (MATCH_CONFIG.fixedTickHz || 60);

function loadJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function saveJsonStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage errors
  }
}

function formatKeyCode(code) {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'ControlLeft' || code === 'ControlRight') return 'CTRL';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'SHIFT';
  if (code === 'AltLeft' || code === 'AltRight') return 'ALT';
  if (code === 'Space') return 'SPACE';
  return code.toUpperCase();
}

function computeRankName(profile) {
  const pts = (profile.wins || 0) * 35 + (profile.mvps || 0) * 14 + (profile.kills || 0) * 2;
  if (pts >= 650) return 'GLOBAL ELITE';
  if (pts >= 460) return 'SUPREME';
  if (pts >= 310) return 'LEGENDARY EAGLE';
  if (pts >= 190) return 'MASTER GUARDIAN';
  if (pts >= 100) return 'GOLD NOVA II';
  if (pts >= 40) return 'SILVER ELITE';
  return 'SILVER I';
}

function resizeCanvasViewport(stageWrap, canvasFrame) {
  const rect = stageWrap.getBoundingClientRect();
  const availW = Math.max(320, rect.width);
  const availH = Math.max(200, rect.height);
  const aspect = MATCH_CONFIG.viewportWidth / MATCH_CONFIG.viewportHeight;

  let drawW = availW;
  let drawH = drawW / aspect;
  if (drawH > availH) {
    drawH = availH;
    drawW = drawH * aspect;
  }

  canvasFrame.style.width = `${Math.floor(drawW)}px`;
  canvasFrame.style.height = `${Math.floor(drawH)}px`;
}

function formatClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function getShortMapKey(mapId) {
  return mapId.replace(/^(de_|cs_)/, '');
}

async function toggleFullscreenMode() {
  if (window.zeroDesktop && typeof window.zeroDesktop.toggleFullscreen === 'function') {
    await window.zeroDesktop.toggleFullscreen();
    return;
  }
  if (!document.fullscreenElement) {
    await document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    await document.exitFullscreen?.().catch(() => {});
  }
}

function loadSavedNick() {
  try {
    return (localStorage.getItem(STORAGE_KEYS.nick) || 'PLAYER').trim().slice(0, 16) || 'PLAYER';
  } catch {
    return 'PLAYER';
  }
}

function saveNick(nick) {
  try {
    localStorage.setItem(STORAGE_KEYS.nick, nick);
  } catch {
    // Ignore
  }
}

// Animated 3D Synthwave Perspective Horizon & Miami Particles behind Main Menu!
function createMenuBgRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const particles = Array.from({ length: 42 }, (_, i) => ({
    x: (i * 173.1) % canvas.width,
    y: (i * 97.7) % canvas.height,
    r: 1.2 + (i % 3) * 0.9,
    vy: -14 - (i % 5) * 6,
    color: i % 3 === 0 ? '#00f5d4' : i % 3 === 1 ? '#ff2e97' : '#ffbe0b',
    phase: i * 0.7,
  }));

  return function drawMenuBg(elapsedSec) {
    if (reducedMotion.matches) elapsedSec = 0;
    const w = canvas.width;
    const h = canvas.height;
    const horizonY = Math.round(h * 0.58);

    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, '#070312');
    skyGrad.addColorStop(0.55, '#190830');
    skyGrad.addColorStop(0.62, '#2a0d45');
    skyGrad.addColorStop(1, '#080312');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle Miami sunset disc + glow behind showcase
    const sunX = w * 0.28;
    const sunY = horizonY - 46;
    const sunR = 128;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 18, sunX, sunY, sunR * 2.3);
    sunGlow.addColorStop(0, 'rgba(255, 190, 11, 0.36)');
    sunGlow.addColorStop(0.45, 'rgba(255, 46, 151, 0.24)');
    sunGlow.addColorStop(1, 'rgba(255, 46, 151, 0)');
    ctx.fillStyle = sunGlow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR * 2.3, 0, Math.PI * 2);
    ctx.fill();

    // 3D perspective synthwave floor grid scrolling toward viewer
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, horizonY, w, h - horizonY);
    ctx.clip();

    ctx.strokeStyle = 'rgba(255, 46, 151, 0.34)';
    ctx.lineWidth = 1.2;
    const cx = w * 0.5;
    for (let i = -14; i <= 14; i += 1) {
      ctx.beginPath();
      ctx.moveTo(cx + i * 38, horizonY);
      ctx.lineTo(cx + i * 195, h);
      ctx.stroke();
    }

    const scroll = (elapsedSec * 0.55) % 1;
    ctx.strokeStyle = 'rgba(0, 245, 212, 0.30)';
    for (let j = 0; j < 12; j += 1) {
      const f = (j + scroll) / 12;
      const y = horizonY + Math.pow(f, 2.2) * (h - horizonY);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.restore();

    // Horizon neon laser bar
    ctx.strokeStyle = 'rgba(0, 245, 212, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(w, horizonY);
    ctx.stroke();

    // Floating neon embers
    for (const p of particles) {
      const py = ((p.y + elapsedSec * p.vy) % h + h) % h;
      const px = (p.x + Math.sin(elapsedSec * 0.9 + p.phase) * 14 + w) % w;
      ctx.globalAlpha = 0.25 + 0.2 * Math.sin(elapsedSec * 2.2 + p.phase);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px, py, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };
}

function hydrateReplayFrame(baseState, snap) {
  const openDoors = new Set();
  const doors = (snap.doors || []).map((d) => {
    if (d.open) openDoors.add(tileKey(d.layer || 0, d.tx, d.ty));
    return { ...d };
  });
  const actors = (snap.actors || []).map((a) => {
    const wCfg = CS2_WEAPONS[a.weaponId] || CS2_WEAPONS.knife;
    const wObj = {
      id: wCfg.id,
      ammo: a.ammo,
      reserve: a.reserve,
      magSize: wCfg.magSize,
      reloading: a.reloading,
      reloadTimer: a.reloadTimer,
      silenced: Boolean(a.silenced),
      burstMode: Boolean(a.burstMode),
      cooldown: 0,
    };
    const weapons = {
      primary: a.primaryId ? { id: a.primaryId, ammo: a.ammo, reserve: a.reserve, magSize: (CS2_WEAPONS[a.primaryId] || wCfg).magSize, reloading: false, reloadTimer: 0, cooldown: 0 } : null,
      secondary: a.secondaryId ? { id: a.secondaryId, ammo: a.ammo, reserve: a.reserve, magSize: (CS2_WEAPONS[a.secondaryId] || wCfg).magSize, reloading: false, reloadTimer: 0, cooldown: 0 } : null,
      melee: { id: 'knife', ammo: 1, reserve: 0, magSize: 1, reloading: false, reloadTimer: 0, cooldown: 0 },
      zeus: null,
    };
    if (a.activeSlot === 'primary') weapons.primary = wObj;
    else if (a.activeSlot === 'secondary') weapons.secondary = wObj;
    else if (a.activeSlot === 'zeus') weapons.zeus = wObj;
    return {
      ...a,
      radius: 7.5,
      maxHp: 100,
      maxArmor: 100,
      weapons,
      isPlayer: a.id === baseState.controlledActorId,
    };
  });
  const player = actors.find((a) => a.id === baseState.controlledActorId) || actors[0] || baseState.player;
  return {
    ...baseState,
    elapsedTime: (snap.t || 0) / 1000,
    phase: 'live',
    roundNumber: snap.roundNumber,
    roundTimer: snap.roundTimer,
    score: snap.score,
    c4: snap.c4,
    hostages: snap.hostages || [],
    doors,
    dynWorld: { openDoors, brokenTiles: new Set(snap.brokenTiles || []) },
    soundRipples: snap.soundRipples || [],
    droppedItems: snap.droppedItems || [],
    actors,
    player,
    bullets: snap.bullets || [],
    smokes: snap.smokes || [],
    fires: snap.fires || [],
    thrownGrenades: snap.thrownGrenades || [],
    killFeed: snap.killFeed || [],
    input: { shiftLook: false, aimX: player ? player.x : 0, aimY: player ? player.y : 0 },
    reverseSignal: { lastDetection: null, trainingEcho: null },
    teamPing: null,
    lockTargetId: null,
  };
}

async function bootstrap() {
  loadSavedMapOverrides();

  const canvas = document.getElementById('game-canvas');
  const stageWrap = document.getElementById('stage-wrap');
  const canvasFrame = document.getElementById('canvas-frame');
  const menuBgCanvas = document.getElementById('menu-bg-canvas');
  const drawMenuBg = createMenuBgRenderer(menuBgCanvas);

  const els = {
    ingameHud: document.getElementById('ingame-hud'),
    scoreT: document.getElementById('hud-score-t'),
    scoreCT: document.getElementById('hud-score-ct'),
    timer: document.getElementById('hud-timer'),
    context: document.getElementById('hud-context'),
    damageReport: document.getElementById('damage-report'),
    radioBar: document.getElementById('radio-bar'),
    chatBox: document.getElementById('chat-box'),
    chatMessages: document.getElementById('chat-messages'),
    chatForm: document.getElementById('chat-form'),
    chatScopeLbl: document.getElementById('chat-scope-lbl'),
    chatInput: document.getElementById('chat-input'),
    hpFill: document.getElementById('hud-hp-fill'),
    hpText: document.getElementById('hud-hp-text'),
    armorLabel: document.getElementById('hud-armor-label'),
    armor: document.getElementById('hud-armor'),
    credits: document.getElementById('hud-credits'),
    weaponName: document.getElementById('hud-weapon-name'),
    ammo: document.getElementById('hud-ammo'),
    chipSmoke: document.getElementById('chip-smoke'),
    chipFlash: document.getElementById('chip-flash'),
    chipHe: document.getElementById('chip-he'),
    chipFire: document.getElementById('chip-fire'),
    chipDecoy: document.getElementById('chip-decoy'),
    nadeSmoke: document.getElementById('nade-smoke'),
    nadeFlash: document.getElementById('nade-flash'),
    nadeHe: document.getElementById('nade-he'),
    nadeFire: document.getElementById('nade-fire'),
    nadeDecoy: document.getElementById('nade-decoy'),

    // Top Nav (5 clean tabs, Fullscreen moved into Settings!)
    tabPlay: document.getElementById('tab-play'),
    tabLoadout: document.getElementById('tab-loadout'),
    tabNetwork: document.getElementById('tab-network'),
    tabEditor: document.getElementById('tab-editor'),
    tabSettings: document.getElementById('tab-settings'),
    topRankPill: document.getElementById('top-rank-pill'),
    panePlay: document.getElementById('pane-play'),
    paneLoadout: document.getElementById('pane-loadout'),
    paneNetwork: document.getElementById('pane-network'),
    paneEditor: document.getElementById('pane-editor'),
    paneSettings: document.getElementById('pane-settings'),

    // Play Tab
    showcaseCanvas: document.getElementById('showcase-canvas'),
    showcaseSideBadge: document.getElementById('showcase-side-badge'),
    showcaseMapBadge: document.getElementById('showcase-map-badge'),
    showcaseMapIcon: document.getElementById('showcase-map-icon'),
    showcaseWeaponName: document.getElementById('showcase-weapon-name'),
    showcaseWeaponStats: document.getElementById('showcase-weapon-stats'),
    btnShowcasePrev: document.getElementById('btn-showcase-prev'),
    btnShowcaseNext: document.getElementById('btn-showcase-next'),
    inputNick: document.getElementById('input-player-nick'),
    selectDifficulty: document.getElementById('select-difficulty'),
    btnModeComp: document.getElementById('btn-mode-comp'),
    btnModeWingman: document.getElementById('btn-mode-wingman'),
    btnModeHotline: document.getElementById('btn-mode-hotline'),
    maskPickerRow: document.getElementById('mask-picker-row'),
    btnEditSelectedMap: document.getElementById('btn-edit-selected-map'),
    lobbyMapPreviewImg: document.getElementById('lobby-map-preview-img'),
    lobbyMapGrid: document.getElementById('lobby-map-grid'),
    btnSideT: document.getElementById('btn-side-t'),
    btnSideCT: document.getElementById('btn-side-ct'),
    btnStartComp: document.getElementById('btn-start-comp'),
    btnGoLabel: document.getElementById('btn-go-label'),

    // Loadout / Inventory Tab
    btnLoadoutT: document.getElementById('btn-loadout-t'),
    btnLoadoutCT: document.getElementById('btn-loadout-ct'),
    loadoutSelName: document.getElementById('loadout-sel-name'),
    loadoutPreview: document.getElementById('loadout-preview'),
    loadoutSkinStrip: document.getElementById('loadout-skin-strip'),
    btnLoadoutStattrak: document.getElementById('btn-loadout-stattrak'),
    btnLoadoutSound: document.getElementById('btn-loadout-sound'),
    loadoutColumns: document.getElementById('loadout-columns'),

    // Dedicated Network Tab
    netRoomName: document.getElementById('net-room-name'),
    netPort: document.getElementById('net-port'),
    netTickrate: document.getElementById('net-tickrate'),
    netMapSelect: document.getElementById('net-map-select'),
    netModeSelect: document.getElementById('net-mode-select'),
    netDiffSelect: document.getElementById('net-diff-select'),
    btnNetLobbyMode: document.getElementById('btn-net-lobby-mode'),
    btnLanHost: document.getElementById('btn-lan-host'),
    btnNetCopyIp: document.getElementById('btn-net-copy-ip'),
    lanStatus: document.getElementById('lan-status'),
    btnLanScan: document.getElementById('btn-lan-scan'),
    inputLanAddr: document.getElementById('input-lan-addr'),
    btnLanConnect: document.getElementById('btn-lan-connect'),
    lanRooms: document.getElementById('lan-rooms'),
    netLobbyBox: document.getElementById('net-lobby-box'),
    netLobbyTitle: document.getElementById('net-lobby-title'),
    netLobbyMeta: document.getElementById('net-lobby-meta'),
    netLobbyPlayers: document.getElementById('net-lobby-players'),
    btnLobbyT: document.getElementById('btn-lobby-t'),
    btnLobbyCT: document.getElementById('btn-lobby-ct'),
    btnLobbySpec: document.getElementById('btn-lobby-spec'),
    btnLobbyReady: document.getElementById('btn-lobby-ready'),
    btnLobbyStart: document.getElementById('btn-lobby-start'),

    // Map Editor Tab
    editorMapSelect: document.getElementById('editor-map-select'),
    btnEditorLayer: document.getElementById('btn-editor-layer'),
    editorBrushSize: document.getElementById('editor-brush-size'),
    btnEditorBg: document.getElementById('btn-editor-bg'),
    btnEditorUndo: document.getElementById('btn-editor-undo'),
    btnEditorSave: document.getElementById('btn-editor-save'),
    btnEditorReset: document.getElementById('btn-editor-reset'),
    btnEditorExport: document.getElementById('btn-editor-export'),
    btnEditorImport: document.getElementById('btn-editor-import'),
    editorImportFile: document.getElementById('editor-import-file'),
    editorPalette: document.getElementById('editor-palette'),
    editorCanvas: document.getElementById('editor-canvas'),
    editorStatus: document.getElementById('editor-status'),

    // Expanded Settings Tab
    btnSettingsFullscreen: document.getElementById('btn-settings-fullscreen'),
    btnSettingsFx: document.getElementById('btn-settings-fx'),
    btnSettingsFog: document.getElementById('btn-settings-fog'),
    btnSettingsTraj: document.getElementById('btn-settings-traj'),
    sliderFogSoft: document.getElementById('slider-fog-soft'),
    fogSoftVal: document.getElementById('fog-soft-val'),
    sliderDepth3d: document.getElementById('slider-depth-3d'),
    depth3dVal: document.getElementById('depth-3d-val'),
    sliderShake: document.getElementById('slider-shake'),
    shakeVal: document.getElementById('shake-val'),
    btnSettingsMute: document.getElementById('btn-settings-mute'),
    btnSettingsMusic: document.getElementById('btn-settings-music'),
    btnSettingsSpatial: document.getElementById('btn-settings-spatial'),
    selectMusicTrack: document.getElementById('select-music-track'),
    sliderMusicVol: document.getElementById('slider-music-vol'),
    musicVolLabel: document.getElementById('music-vol-label'),
    sliderSfxVol: document.getElementById('slider-sfx-vol'),
    sfxVolLabel: document.getElementById('sfx-vol-label'),
    sliderStepVol: document.getElementById('slider-step-vol'),
    stepVolLabel: document.getElementById('step-vol-label'),
    xhairPreview: document.getElementById('xhair-preview'),
    xhairColors: document.getElementById('xhair-colors'),
    sliderXhairSize: document.getElementById('slider-xhair-size'),
    xhairSizeVal: document.getElementById('xhair-size-val'),
    sliderXhairGap: document.getElementById('slider-xhair-gap'),
    xhairGapVal: document.getElementById('xhair-gap-val'),
    btnXhairDot: document.getElementById('btn-xhair-dot'),
    btnXhairDyn: document.getElementById('btn-xhair-dyn'),
    keybindGrid: document.getElementById('keybind-grid'),
    keybindHint: document.getElementById('keybind-hint'),
    btnResetBinds: document.getElementById('btn-reset-binds'),
    profileRank: document.getElementById('profile-rank'),
    profileMvps: document.getElementById('profile-mvps'),
    profileStatsGrid: document.getElementById('profile-stats-grid'),
    btnResetStats: document.getElementById('btn-reset-stats'),

    // Overlays
    titleOverlay: document.getElementById('title-overlay'),
    buyOverlay: document.getElementById('buy-overlay'),
    buyColumns: document.getElementById('cs2-buy-columns'),
    buyTitle: document.getElementById('buy-title'),
    buyTimer: document.getElementById('buy-timer'),
    buyBalance: document.getElementById('buy-balance'),
    buyFeedback: document.getElementById('buy-feedback'),
    btnAutobuy: document.getElementById('btn-autobuy'),
    btnRebuy: document.getElementById('btn-rebuy'),
    btnCloseBuy: document.getElementById('btn-close-buy'),
    btnSkipBuy: document.getElementById('btn-skip-buy'),
    outcomeOverlay: document.getElementById('outcome-overlay'),
    outcomeTitle: document.getElementById('outcome-title'),
    outcomeReason: document.getElementById('outcome-reason'),
    outcomeStats: document.getElementById('outcome-stats'),
    btnNextRound: document.getElementById('btn-next-round'),
    btnReplayMvp: document.getElementById('btn-replay-mvp'),
    btnRestartMatch: document.getElementById('btn-restart-match'),
    btnOutcomeMenu: document.getElementById('btn-outcome-menu'),
    pauseOverlay: document.getElementById('pause-overlay'),
    btnPauseMusic: document.getElementById('btn-pause-music'),
    btnPauseMute: document.getElementById('btn-pause-mute'),
    btnPauseFx: document.getElementById('btn-pause-fx'),
    btnPauseFog: document.getElementById('btn-pause-fog'),
    btnPauseFullscreen: document.getElementById('btn-pause-fullscreen'),
    pauseLanTeams: document.getElementById('pause-lan-teams'),
    btnLanTeamT: document.getElementById('btn-lan-team-t'),
    btnLanTeamCT: document.getElementById('btn-lan-team-ct'),
    btnLanTeamSpec: document.getElementById('btn-lan-team-spec'),
    btnResume: document.getElementById('btn-resume'),
    btnPauseRestart: document.getElementById('btn-pause-restart'),
    btnToTitle: document.getElementById('btn-to-title'),
    scoreboardOverlay: document.getElementById('scoreboard-overlay'),
    sbMapName: document.getElementById('sb-map-name'),
    sbScoreT: document.getElementById('sb-score-t'),
    sbScoreCT: document.getElementById('sb-score-ct'),
    sbRoundNum: document.getElementById('sb-round-num'),
    sbRowsT: document.getElementById('sb-rows-t'),
    sbRowsCT: document.getElementById('sb-rows-ct'),
  };

  const assets = await loadPixelPackAssets();
  assets.preloadMaps(MAP_LIST);

  let playerNick = loadSavedNick();
  els.inputNick.value = playerNick;

  const loadout = normalizeLoadout(loadJsonStorage(STORAGE_KEYS.loadout, createDefaultLoadout()));
  const weaponSkins = { _global: 'default', ...loadJsonStorage(STORAGE_KEYS.skins, {}) };
  const statTrak = { enabled: {}, kills: {}, ...loadJsonStorage(STORAGE_KEYS.stattrak, {}) };
  const crosshairCfg = { ...DEFAULT_CROSSHAIR, ...loadJsonStorage(STORAGE_KEYS.crosshair, {}) };
  const keybinds = { ...DEFAULT_KEYBINDS, ...loadJsonStorage(STORAGE_KEYS.keybinds, {}) };
  const savedSettings = { ...DEFAULT_GAME_SETTINGS, ...loadJsonStorage(STORAGE_KEYS.settings, {}) };
  const profile = {
    kills: 0,
    deaths: 0,
    headshots: 0,
    damage: 0,
    rounds: 0,
    matches: 0,
    wins: 0,
    mvps: 0,
    ...loadJsonStorage(STORAGE_KEYS.profile, {}),
  };

  const state = createGameState({
    mode: 'competitive',
    mapId: 'de_mirage',
    playerSide: 'T',
    playerName: playerNick,
    difficulty: 'normal',
    hotlineMask: 'richard',
    loadout,
  });
  Object.assign(state.settings, savedSettings);

  const audio = new SoundEngine();
  audio.syncAudioSettings(state.settings);
  const renderer = new GameRenderer(canvas, assets);

  let selectedMode = 'competitive';
  let selectedMapId = 'de_mirage';
  let selectedSide = 'T';
  let selectedDifficulty = 'normal';
  let selectedMask = 'richard';
  let activeMenuTab = 'play';
  let loadoutSide = 'T';
  let loadoutSelectedWeaponId = 'ak47';
  let showcaseIdx = 0;
  let buyMenuOpen = true;
  let scoreboardVisible = false;
  let radioOpen = false;
  let chatInputOpen = false;
  let chatScope = 'all';
  let chatHideTimer = null;
  let isHostingLan = false;
  let hostStartInLobby = true;
  let lastHostedShareAddr = '127.0.0.1:4174';
  let listeningBindAction = null;
  let lastRecordedRoundKey = null;
  let buyFeedbackText = '';
  let buyFeedbackKind = '';
  let renderedBuyKey = null;

  // 6-second VHS MVP Replay ring buffer
  let replayBuffer = [];
  let replaySampleAccum = 0;
  let replayActive = false;
  let replayCursor = 0;

  const buyButtons = new Map();
  const lobbyMapButtons = new Map();

  function persistSettings() {
    saveJsonStorage(STORAGE_KEYS.settings, state.settings);
    audio.setMuted(state.settings.muted);
    audio.syncAudioSettings(state.settings);
    audio.syncMusicSettings(state.settings, state.map.defaultTrack);
  }

  function setLanStatus(text, isErr = false) {
    els.lanStatus.textContent = text;
    els.lanStatus.className = `lan-status ${isErr ? 'err' : ''} ${text ? '' : 'hidden'}`.trim();
  }

  function appendChatLine(msg) {
    const line = document.createElement('div');
    line.className = `chat-line ${msg.scope === 'team' ? 'team' : ''}`.trim();
    const prefix = msg.scope === 'team' ? `[${msg.team || 'TEAM'}] ` : '';
    const sender = document.createElement('strong');
    sender.textContent = `${prefix}${msg.from || 'SYS'}: `;
    const body = document.createElement('span');
    body.textContent = String(msg.text || '');
    line.appendChild(sender);
    line.appendChild(body);
    els.chatMessages.appendChild(line);
    while (els.chatMessages.children.length > 7) {
      els.chatMessages.removeChild(els.chatMessages.firstChild);
    }
    els.chatBox.classList.remove('hidden');
    if (chatHideTimer) clearTimeout(chatHideTimer);
    chatHideTimer = setTimeout(() => {
      if (!chatInputOpen) els.chatBox.classList.add('hidden');
    }, 6500);
  }

  function openChatInput(scope = 'all') {
    chatScope = scope === 'team' ? 'team' : 'all';
    chatInputOpen = true;
    els.chatScopeLbl.textContent = chatScope === 'team' ? 'TEAM' : 'ALL';
    els.chatBox.classList.remove('hidden');
    els.chatForm.classList.remove('hidden');
    els.chatInput.value = '';
    els.chatInput.focus();
  }

  function closeChatInput() {
    chatInputOpen = false;
    els.chatForm.classList.add('hidden');
    els.chatInput.blur();
    if (els.chatMessages.children.length === 0) {
      els.chatBox.classList.add('hidden');
    }
  }

  function setRadioOpen(next) {
    radioOpen = typeof next === 'boolean' ? next : !radioOpen;
    els.radioBar.classList.toggle('hidden', !radioOpen || state.phase === 'title' || state.paused);
  }

  function startReplay() {
    if (replayBuffer.length < 6) return false;
    replayActive = true;
    replayCursor = 0;
    audio.playVhsRewind();
    setRadioOpen(false);
    setScoreboardVisible(false);
    updateUI();
    return true;
  }

  function stopReplay() {
    if (!replayActive) return;
    replayActive = false;
    replayCursor = 0;
    updateUI();
  }

  function renderNetworkLobby(lobby) {
    if (!mpClient.connected || !lobby || !lobby.inLobby) {
      els.netLobbyBox.classList.add('hidden');
      return;
    }
    els.netLobbyBox.classList.remove('hidden');
    els.netLobbyTitle.textContent = lobby.roomName || 'ЛОББИ';
    els.netLobbyMeta.textContent = `${(lobby.mapName || lobby.mapId).toUpperCase()} · ${(lobby.mode || '5v5').toUpperCase()} · ${lobby.tickHz || 30} Гц`;
    els.btnLobbyStart.classList.toggle('hidden', !mpClient.isHost);
    els.netLobbyPlayers.innerHTML = '';
    for (const pl of (lobby.players || [])) {
      const row = document.createElement('div');
      row.className = 'net-player-row';
      const left = document.createElement('span');
      left.textContent = `${pl.isHost ? '★ ' : ''}${pl.name}`;
      const right = document.createElement('div');
      right.className = 'loadout-slot-meta';
      const tm = document.createElement('span');
      tm.className = `net-player-team ${(pl.team || 'spec').toLowerCase()}`;
      tm.textContent = pl.team || 'SPEC';
      const rdy = document.createElement('span');
      rdy.className = 'mono';
      rdy.style.color = pl.ready ? '#00f5d4' : '#94a3b8';
      rdy.textContent = pl.ready ? '✓' : '…';
      const png = document.createElement('span');
      png.className = 'mono';
      png.style.color = '#94a3b8';
      png.textContent = `${pl.pingMs || 0}ms`;
      right.appendChild(tm);
      right.appendChild(rdy);
      right.appendChild(png);
      row.appendChild(left);
      row.appendChild(right);
      els.netLobbyPlayers.appendChild(row);
    }
  }

  const mpClient = new MpClient({
    onStatusChange(status, msg) {
      setLanStatus(msg, status === 'error');
      els.btnLanConnect.textContent = status === 'connected' ? 'Отключиться' : 'Подключиться';
      if (status !== 'connected') {
        els.netLobbyBox.classList.add('hidden');
      }
    },
    onWelcome(msg) {
      selectedMapId = msg.mapId || selectedMapId;
      selectedMode = msg.mode || selectedMode;
      selectedSide = msg.team === 'CT' ? 'CT' : 'T';
      buyMenuOpen = true;
      replayBuffer = [];
      replayActive = false;
      if (msg.inLobby) {
        state.phase = 'title';
        setMenuTab('network');
      } else {
        els.netLobbyBox.classList.add('hidden');
        audio.syncMusicSettings(state.settings, getMapById(selectedMapId).defaultTrack);
      }
      updateUI();
    },
    onLobbyState(lobby) {
      renderNetworkLobby(lobby);
      if (lobby && !lobby.inLobby && state.phase === 'title') {
        els.netLobbyBox.classList.add('hidden');
      }
    },
    onEvents(events) {
      handleEngineEvents(events);
    },
    onChat(msg) {
      appendChatLine(msg);
    },
    onActorRebound(msg) {
      if (msg.botName) {
        appendChatLine({ from: 'SYS', text: `Управление ботом ${msg.botName}`, scope: 'team', team: msg.team || state.playerSide });
      }
      updateUI();
    },
  });

  function sendGameCommand(cmd) {
    if (mpClient.connected) {
      mpClient.sendCommand(cmd);
    } else {
      dispatchCommand(state, cmd);
    }
  }

  function setScoreboardVisible(vis) {
    scoreboardVisible = Boolean(vis) && state.phase !== 'title' && !replayActive;
    els.scoreboardOverlay.classList.toggle('hidden', !scoreboardVisible);
    if (scoreboardVisible) renderScoreboard();
  }

  function setSelectedMode(mode) {
    if (!MODE_LABELS[mode]) return;
    selectedMode = mode;
    dispatchCommand(state, {
      type: 'SET_LOADOUT_OPTIONS',
      mapId: selectedMapId,
      playerSide: selectedSide,
      playerName: playerNick,
      difficulty: selectedDifficulty,
      hotlineMask: selectedMask,
      loadout,
    });
    syncTitleSelectors();
    updateUI();
  }

  function setWeaponSkin(weaponId, skinId) {
    if (!weaponId) weaponSkins._global = skinId || 'default';
    else weaponSkins[weaponId] = skinId || 'default';
    saveJsonStorage(STORAGE_KEYS.skins, weaponSkins);
    renderLoadoutTab();
    renderedBuyKey = null;
    if (state.phase === 'buy') buildBuyMenuDom();
  }

  function setGlobalSkin(skinId) {
    weaponSkins._global = skinId || 'default';
    saveJsonStorage(STORAGE_KEYS.skins, weaponSkins);
    renderLoadoutTab();
    renderedBuyKey = null;
  }

  // Interactive Map Editor Controller
  const mapEditor = new MapEditorController({
    canvas: els.editorCanvas,
    assets,
    onStatus(msg, isErr) {
      els.editorStatus.textContent = msg;
      els.editorStatus.style.color = isErr ? '#ff3b5c' : '#00f5d4';
    },
    onMapSaved() {
      renderer.cachedEditVer = -1;
      syncTitleSelectors();
    },
  });

  if (typeof window !== 'undefined') {
    window.__ZERO_CHANNEL__ = {
      state,
      dispatchCommand,
      renderer,
      audio,
      mpClient,
      mapEditor,
      setScoreboardVisible,
      startReplay,
      stopReplay,
      setSelectedMode,
      setGlobalSkin,
      setWeaponSkin,
      loadout,
      crosshairCfg,
      keybinds,
      profile,
    };
  }

  function setMenuTab(tab) {
    activeMenuTab = tab;
    listeningBindAction = null;
    els.tabPlay.classList.toggle('active', tab === 'play');
    els.tabLoadout.classList.toggle('active', tab === 'loadout');
    els.tabNetwork.classList.toggle('active', tab === 'network');
    els.tabEditor.classList.toggle('active', tab === 'editor');
    els.tabSettings.classList.toggle('active', tab === 'settings');
    els.panePlay.classList.toggle('hidden', tab !== 'play');
    els.paneLoadout.classList.toggle('hidden', tab !== 'loadout');
    els.paneNetwork.classList.toggle('hidden', tab !== 'network');
    els.paneEditor.classList.toggle('hidden', tab !== 'editor');
    els.paneSettings.classList.toggle('hidden', tab !== 'settings');
    if (tab === 'loadout') renderLoadoutTab();
    if (tab === 'editor') mapEditor.render();
    if (tab === 'settings') {
      renderProfileStats();
      renderKeybindGrid();
      drawCrosshairPreview();
    }
  }

  function renderMaskPicker() {
    els.maskPickerRow.innerHTML = '';
    for (const m of Object.values(HOTLINE_MASKS)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mask-pill ${selectedMask === m.id ? 'selected' : ''}`.trim();
      btn.id = `btn-mask-${m.id}`;
      btn.style.setProperty('--mask-accent', m.color);
      btn.title = m.perk;
      btn.textContent = m.name;
      btn.addEventListener('click', () => {
        selectedMask = m.id;
        dispatchCommand(state, { type: 'SET_LOADOUT_OPTIONS', hotlineMask: selectedMask });
        renderMaskPicker();
      });
      els.maskPickerRow.appendChild(btn);
    }
  }

  function renderMapSelectors() {
    els.lobbyMapGrid.innerHTML = '';
    els.netMapSelect.innerHTML = '';
    els.editorMapSelect.innerHTML = '';
    lobbyMapButtons.clear();

    for (const m of MAP_LIST) {
      const shortKey = getShortMapKey(m.id);
      const isTwoFloor = m.hasLowerLayer;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-btn map-pick-btn';
      btn.id = `btn-map-${shortKey}`;

      const badge = document.createElement('img');
      badge.className = 'hm-map-badge-sm';
      badge.onerror = () => { badge.hidden = true; };
      badge.src = m.iconSrc;
      badge.alt = m.name;

      const textCol = document.createElement('div');
      textCol.className = 'map-pick-text';
      const title = document.createElement('strong');
      title.textContent = m.name;
      const modeTag = document.createElement('span');
      modeTag.textContent = m.modeType === 'hostage' ? 'ЗАЛОЖНИКИ' : isTwoFloor ? '2 ур. · C4' : 'C4';
      textCol.appendChild(title);
      textCol.appendChild(modeTag);

      btn.appendChild(badge);
      btn.appendChild(textCol);
      btn.addEventListener('click', () => {
        audio.unlock();
        selectMap(m.id);
      });
      els.lobbyMapGrid.appendChild(btn);
      lobbyMapButtons.set(m.id, btn);

      // Populate Network & Editor map selects
      const optNet = document.createElement('option');
      optNet.value = m.id;
      optNet.textContent = `${m.name} (${m.modeType === 'hostage' ? 'Hostage' : 'C4'})`;
      els.netMapSelect.appendChild(optNet);

      const optEd = document.createElement('option');
      optEd.value = m.id;
      optEd.textContent = m.name;
      els.editorMapSelect.appendChild(optEd);
    }
    els.netMapSelect.value = selectedMapId;
    els.editorMapSelect.value = selectedMapId;
  }

  // CS2 Inventory / Loadout Tab (replaces Arsenal!)
  function renderLoadoutTab() {
    els.btnLoadoutT.classList.toggle('selected', loadoutSide === 'T');
    els.btnLoadoutCT.classList.toggle('selected', loadoutSide === 'CT');

    const selCfg = CS2_WEAPONS[loadoutSelectedWeaponId] || CS2_WEAPONS.ak47;
    const activeSkin = weaponSkins[selCfg.id] || weaponSkins._global || 'default';
    const stOn = Boolean(statTrak.enabled[selCfg.id]);
    const stKills = statTrak.kills[selCfg.id] || 0;
    els.loadoutSelName.value = selCfg.id;
    els.loadoutPreview.src = getWeaponIconUrl(selCfg, activeSkin);
    els.btnLoadoutStattrak.textContent = stOn ? `StatTrak: ВКЛ (${stKills})` : 'StatTrak: ВЫКЛ';

    // Skin chips for currently inspected weapon
    els.loadoutSkinStrip.innerHTML = '';
    for (const sk of WEAPON_SKINS) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `skin-chip ${activeSkin === sk.id ? 'active' : ''}`.trim();
      chip.id = `btn-skin-${sk.id}`;
      const sw = document.createElement('span');
      sw.className = 'skin-swatch';
      sw.style.background = sk.accent
        ? `linear-gradient(135deg, ${sk.primary}, ${sk.accent})`
        : 'linear-gradient(135deg, #4b5563, #1f2937)';
      const lb = document.createElement('span');
      lb.textContent = sk.name;
      chip.appendChild(sw);
      chip.appendChild(lb);
      chip.addEventListener('click', () => {
        setWeaponSkin(selCfg.id, sk.id);
      });
      els.loadoutSkinStrip.appendChild(chip);
    }

    // 3 authentic CS2 Loadout Columns: Pistols, Mid-Tier, Rifles
    els.loadoutColumns.innerHTML = '';
    const groups = [
      ['pistols', 'ПИСТОЛЕТЫ'],
      ['mid', 'ПРОМЕЖУТОЧНОЕ'],
      ['rifles', 'ВИНТОВКИ'],
    ];
    for (const [groupKey, groupTitle] of groups) {
      const col = document.createElement('div');
      col.className = 'loadout-col';
      const head = document.createElement('div');
      head.className = 'loadout-col-title';
      head.textContent = groupTitle;
      col.appendChild(head);

      const slots = CS2_LOADOUT_SLOTS[loadoutSide][groupKey] || [];
      for (const slot of slots) {
        const equippedId = loadout[loadoutSide][slot.key] || slot.defaultId;
        const wCfg = CS2_WEAPONS[equippedId] || CS2_WEAPONS[slot.defaultId];
        const wSkin = weaponSkins[wCfg.id] || weaponSkins._global || 'default';
        const hasSt = Boolean(statTrak.enabled[wCfg.id]);

        const card = document.createElement('div');
        card.className = `loadout-slot-card ${loadoutSelectedWeaponId === wCfg.id ? 'selected' : ''}`.trim();
        card.dataset.slotKey = slot.key;
        card.addEventListener('click', () => {
          loadoutSelectedWeaponId = wCfg.id;
          renderLoadoutTab();
        });

        const top = document.createElement('div');
        top.className = 'loadout-slot-head';
        const nm = document.createElement('strong');
        nm.textContent = wCfg.name;
        const meta = document.createElement('div');
        meta.className = 'loadout-slot-meta';
        if (hasSt) {
          const st = document.createElement('span');
          st.className = 'stattrak-tag';
          st.textContent = `ST ${statTrak.kills[wCfg.id] || 0}`;
          meta.appendChild(st);
        }
        const pr = document.createElement('span');
        pr.className = 'arsenal-price';
        pr.textContent = `$${wCfg.price}`;
        meta.appendChild(pr);
        top.appendChild(nm);
        top.appendChild(meta);

        const body = document.createElement('div');
        body.className = 'loadout-slot-body';
        const img = document.createElement('img');
        img.src = getWeaponIconUrl(wCfg, wSkin);
        img.alt = wCfg.name;
        body.appendChild(img);

        if (slot.options.length > 1) {
          const pills = document.createElement('div');
          pills.className = 'loadout-swap-pills';
          for (const optId of slot.options) {
            const optCfg = CS2_WEAPONS[optId];
            if (!optCfg) continue;
            const b = document.createElement('button');
            b.type = 'button';
            b.className = `loadout-swap-btn ${equippedId === optId ? 'active' : ''}`.trim();
            b.id = `btn-equip-${loadoutSide.toLowerCase()}-${slot.key}-${optId}`;
            b.textContent = optCfg.shortName;
            b.addEventListener('click', (ev) => {
              ev.stopPropagation();
              loadout[loadoutSide][slot.key] = optId;
              loadoutSelectedWeaponId = optId;
              saveJsonStorage(STORAGE_KEYS.loadout, loadout);
              dispatchCommand(state, { type: 'SET_LOADOUT_OPTIONS', loadout });
              renderedBuyKey = null;
              renderLoadoutTab();
            });
            pills.appendChild(b);
          }
          body.appendChild(pills);
        }

        card.appendChild(top);
        card.appendChild(body);
        col.appendChild(card);
      }
      els.loadoutColumns.appendChild(col);
    }
  }

  function renderEditorPalette() {
    els.editorPalette.innerHTML = '';
    for (const t of EDITOR_TOOLS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `editor-tool-btn ${mapEditor.toolId === t.id ? 'active' : ''}`.trim();
      btn.id = `btn-ed-tool-${t.id}`;
      const dot = document.createElement('span');
      dot.className = 'editor-tool-dot';
      dot.style.background = t.color;
      const lbl = document.createElement('span');
      lbl.textContent = t.label;
      btn.appendChild(dot);
      btn.appendChild(lbl);
      btn.addEventListener('click', () => {
        mapEditor.setTool(t.id);
        renderEditorPalette();
      });
      els.editorPalette.appendChild(btn);
    }
  }

  function drawCrosshairPreview() {
    const c = els.xhairPreview;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#0e081c';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = 'rgba(255, 46, 151, 0.14)';
    ctx.beginPath();
    ctx.moveTo(0, c.height * 0.5); ctx.lineTo(c.width, c.height * 0.5);
    ctx.moveTo(c.width * 0.5, 0); ctx.lineTo(c.width * 0.5, c.height);
    ctx.stroke();

    const cx = Math.round(c.width * 0.5);
    const cy = Math.round(c.height * 0.5);
    const gap = Math.round(crosshairCfg.gap ?? 3);
    const len = Math.round(crosshairCfg.size ?? 7);
    ctx.strokeStyle = crosshairCfg.color || '#00f5d4';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - gap - len, cy); ctx.lineTo(cx - gap, cy);
    ctx.moveTo(cx + gap, cy); ctx.lineTo(cx + gap + len, cy);
    ctx.moveTo(cx, cy - gap - len); ctx.lineTo(cx, cy - gap);
    ctx.moveTo(cx, cy + gap); ctx.lineTo(cx, cy + gap + len);
    ctx.stroke();
    if (crosshairCfg.dot !== false) {
      ctx.fillStyle = crosshairCfg.color || '#00f5d4';
      ctx.fillRect(cx - 1, cy - 1, 2, 2);
    }
  }

  function renderCrosshairControls() {
    els.xhairColors.innerHTML = '';
    for (const col of XHAIR_PALETTE) {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = `xhair-swatch ${crosshairCfg.color === col ? 'active' : ''}`.trim();
      sw.style.background = col;
      sw.addEventListener('click', () => {
        crosshairCfg.color = col;
        saveJsonStorage(STORAGE_KEYS.crosshair, crosshairCfg);
        renderCrosshairControls();
      });
      els.xhairColors.appendChild(sw);
    }
    els.sliderXhairSize.value = String(crosshairCfg.size);
    els.xhairSizeVal.textContent = String(crosshairCfg.size);
    els.sliderXhairGap.value = String(crosshairCfg.gap);
    els.xhairGapVal.textContent = String(crosshairCfg.gap);
    els.btnXhairDot.textContent = crosshairCfg.dot ? 'Точка: ВКЛ' : 'Точка: ВЫКЛ';
    els.btnXhairDyn.textContent = crosshairCfg.dynamic ? 'Динамика: ВКЛ' : 'Динамика: ВЫКЛ';
    drawCrosshairPreview();
  }

  function renderKeybindGrid() {
    els.keybindGrid.innerHTML = '';
    for (const [action, label] of KEYBIND_LABELS) {
      const row = document.createElement('div');
      row.className = 'keybind-item';
      const span = document.createElement('span');
      span.textContent = label;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `keybind-btn ${listeningBindAction === action ? 'listening' : ''}`.trim();
      btn.textContent = listeningBindAction === action ? '...' : formatKeyCode(keybinds[action]);
      btn.addEventListener('click', () => {
        listeningBindAction = listeningBindAction === action ? null : action;
        els.keybindHint.textContent = listeningBindAction
          ? `Нажми новую клавишу для «${label}» (Esc — отмена)`
          : '4: Гранаты · Колесо: сменить оружие · ПКМ: Зум / Глушитель / Burst / Короткий бросок';
        renderKeybindGrid();
      });
      row.appendChild(span);
      row.appendChild(btn);
      els.keybindGrid.appendChild(row);
    }
  }

  function renderProfileStats() {
    const kd = profile.deaths > 0 ? (profile.kills / profile.deaths).toFixed(2) : profile.kills.toFixed(2);
    const adr = profile.rounds > 0 ? Math.round(profile.damage / profile.rounds) : 0;
    const hsPct = profile.kills > 0 ? Math.round((profile.headshots / profile.kills) * 100) : 0;
    const rank = computeRankName(profile);
    els.profileRank.textContent = rank;
    els.topRankPill.textContent = rank;
    els.profileMvps.textContent = `★ ${profile.mvps || 0} MVP`;
    els.profileStatsGrid.innerHTML = `
      <div class="stat-tile"><span>K/D</span><strong>${kd}</strong></div>
      <div class="stat-tile"><span>ADR</span><strong>${adr}</strong></div>
      <div class="stat-tile"><span>HS%</span><strong>${hsPct}%</strong></div>
      <div class="stat-tile"><span>ПОБЕДЫ</span><strong>${profile.wins || 0}</strong></div>
      <div class="stat-tile"><span>УБИЙСТВА</span><strong>${profile.kills || 0}</strong></div>
      <div class="stat-tile"><span>РАУНДЫ</span><strong>${profile.rounds || 0}</strong></div>
    `;
  }

  function recordRoundProfileStats() {
    const o = state.lastRoundOutcome;
    if (!o) return;
    const key = `${state.mapId}:${state.roundNumber}:${state.score.T}:${state.score.CT}:${state.phase}`;
    if (key === lastRecordedRoundKey) return;
    lastRecordedRoundKey = key;

    profile.rounds = (profile.rounds || 0) + 1;
    profile.kills = (profile.kills || 0) + (o.playerRoundKills || 0);
    profile.headshots = (profile.headshots || 0) + (o.playerRoundHeadshots || 0);
    profile.damage = (profile.damage || 0) + Math.round(o.playerRoundDamage || 0);
    if (state.player && !state.player.alive) profile.deaths = (profile.deaths || 0) + 1;
    if (o.playerMvp) profile.mvps = (profile.mvps || 0) + 1;
    if (state.phase === 'match_end') {
      profile.matches = (profile.matches || 0) + 1;
      if (o.playerWon) profile.wins = (profile.wins || 0) + 1;
    }
    saveJsonStorage(STORAGE_KEYS.profile, profile);
    renderProfileStats();
  }

  function drawShowcase(elapsedSec) {
    if (state.phase !== 'title' || activeMenuTab !== 'play') return;
    const sc = els.showcaseCanvas;
    const ctx = sc.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, sc.width, sc.height);

    const variant = selectedSide === 'T' ? 't_ember' : 'ct_tide';
    const wCfg = CS2_WEAPONS[SHOWCASE_WEAPONS[showcaseIdx]] || CS2_WEAPONS.ak47;
    const skinId = weaponSkins[wCfg.id] || weaponSkins._global || 'default';

    ctx.save();
    ctx.translate(sc.width * 0.5 - 16, sc.height * 0.5 + 4);
    ctx.scale(4.4, 4.4);
    ctx.rotate(Math.sin(elapsedSec * 1.1) * 0.16 - 0.12);
    drawCS2Character(ctx, {
      team: selectedSide,
      variant,
      alive: true,
      animState: 'walk',
      animTime: elapsedSec * 0.6,
      weaponCfg: wCfg,
      weaponSkin: skinId,
      maskId: selectedMode === 'hotline' ? selectedMask : null,
      recoilKick: 0,
      hasC4: selectedSide === 'T',
      hasDefuseKit: selectedSide === 'CT',
      hasHelmet: true,
    });
    ctx.restore();
  }

  function syncTitleSelectors() {
    for (const [id, btn] of lobbyMapButtons.entries()) {
      btn.classList.toggle('selected', id === selectedMapId);
    }
    els.btnSideT.classList.toggle('selected', selectedSide === 'T');
    els.btnSideCT.classList.toggle('selected', selectedSide === 'CT');

    els.btnModeComp.classList.toggle('selected', selectedMode === 'competitive');
    els.btnModeWingman.classList.toggle('selected', selectedMode === 'wingman');
    els.btnModeHotline.classList.toggle('selected', selectedMode === 'hotline');
    els.maskPickerRow.classList.toggle('hidden', selectedMode !== 'hotline');
    els.btnGoLabel.textContent = MODE_LABELS[selectedMode] || 'ИГРАТЬ';

    const mapObj = getMapById(selectedMapId);
    els.showcaseSideBadge.textContent = selectedSide === 'T' ? 'ТЕРРОРИСТЫ' : 'СПЕЦНАЗ';
    els.showcaseSideBadge.classList.toggle('ct', selectedSide === 'CT');
    els.showcaseMapBadge.textContent = mapObj.id.toUpperCase();
    if (els.showcaseMapIcon.dataset.map !== mapObj.id) {
      els.showcaseMapIcon.dataset.map = mapObj.id;
      els.showcaseMapIcon.hidden = false;
      els.showcaseMapIcon.onerror = () => { els.showcaseMapIcon.hidden = true; };
      els.showcaseMapIcon.src = mapObj.iconSrc;
      els.lobbyMapPreviewImg.onerror = () => {
        els.lobbyMapPreviewImg.onerror = null;
        els.lobbyMapPreviewImg.src = assets.getRadarCanvas(mapObj).toDataURL();
      };
      els.lobbyMapPreviewImg.src = mapObj.radarSrc;
    }

    const wCfg = CS2_WEAPONS[SHOWCASE_WEAPONS[showcaseIdx]] || CS2_WEAPONS.ak47;
    els.showcaseWeaponName.textContent = wCfg.name;
    els.showcaseWeaponStats.textContent = `$${wCfg.price} · ${wCfg.magSize}/${wCfg.reserveMax}`;
  }

  // Strictly Team-Authentic + Equipped CS2 Loadout Buy Menu!
  function buildBuyMenuDom() {
    const side = state.playerSide;
    const key = `${side}:${JSON.stringify(loadout[side])}:${JSON.stringify(weaponSkins)}`;
    if (renderedBuyKey === key) return;
    renderedBuyKey = key;
    els.buyColumns.innerHTML = '';
    buyButtons.clear();

    const isSideOk = (item) => item && (item.side === 'BOTH' || item.side === side);
    const pickCategory = (cat) =>
      getLoadoutWeaponIds(loadout, side, cat)
        .map((id) => CS2_WEAPONS[id])
        .filter(isSideOk);

    const columns = [
      {
        title: 'Снаряжение',
        items: [
          ...EQUIPMENT_LIST.filter(isSideOk).map((eq) => ({ ...eq, kind: 'equipment' })),
          CS2_WEAPONS.zeus,
        ],
      },
      { title: 'Пистолеты', items: pickCategory('pistols') },
      { title: 'ПП / Дробовики', items: pickCategory('mid') },
      { title: 'Винтовки', items: pickCategory('rifles') },
      { title: 'Гранаты', items: GRENADE_LIST.filter(isSideOk) },
    ];

    for (const col of columns) {
      const colEl = document.createElement('div');
      colEl.className = 'buy-col';
      const titleEl = document.createElement('div');
      titleEl.className = 'buy-col-title';
      titleEl.textContent = col.title;
      colEl.appendChild(titleEl);

      for (const item of col.items) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'buy-item-btn';
        btn.dataset.buyId = item.id;

        const img = document.createElement('img');
        img.className = 'buy-item-icon';
        img.src = getWeaponIconUrl(item, weaponSkins[item.id] || weaponSkins._global || 'default');
        img.alt = item.name;

        const meta = document.createElement('div');
        meta.className = 'buy-item-meta';
        const nameEl = document.createElement('div');
        nameEl.className = 'buy-item-name';
        nameEl.textContent = item.name;
        const priceEl = document.createElement('div');
        priceEl.className = 'buy-item-price';
        priceEl.textContent = `$${item.price}`;
        meta.appendChild(nameEl);
        meta.appendChild(priceEl);

        btn.appendChild(img);
        btn.appendChild(meta);

        btn.addEventListener('click', () => {
          audio.unlock();
          sendGameCommand({ type: 'BUY_ITEM', itemId: item.id });
          processEvents();
          updateUI();
        });
        // RMB in Buy Menu: Buy & Drop straight to teammate like CS2!
        btn.addEventListener('contextmenu', (ev) => {
          ev.preventDefault();
          audio.unlock();
          if (CS2_WEAPONS[item.id] && (CS2_WEAPONS[item.id].slot === 'primary' || CS2_WEAPONS[item.id].slot === 'secondary')) {
            sendGameCommand({ type: 'BUY_ITEM', itemId: item.id, dropToTeammate: true });
            processEvents();
            updateUI();
          }
        });

        colEl.appendChild(btn);
        buyButtons.set(item.id, { btn, priceEl, item });
      }
      els.buyColumns.appendChild(colEl);
    }
  }

  function updateBuyButtonsState() {
    const econ = state.economy;
    for (const [id, entry] of buyButtons.entries()) {
      const { btn, priceEl, item } = entry;
      let owned = false;
      let disabled = false;
      let labelPrice = `$${item.price}`;

      if (id === 'kevlar') {
        owned = econ.armor >= 100;
        disabled = owned || econ.credits < item.price;
      } else if (id === 'kevlar_helmet') {
        owned = econ.armor >= 100 && econ.helmet;
        const cost = econ.armor >= 100 ? item.upgradePrice : item.price;
        labelPrice = owned ? 'КУПЛЕНО' : `$${cost}`;
        disabled = owned || econ.credits < cost;
      } else if (id === 'defuse_kit') {
        owned = econ.defuseKit;
        disabled = owned || econ.credits < item.price;
      } else if (CS2_GRENADES[id]) {
        const count = econ.grenades[id] || 0;
        const fullTotal = getTotalGrenades(econ.grenades) >= ECONOMY_CONFIG.maxGrenadesTotal;
        owned = count >= item.maxCarry;
        labelPrice = count > 0 ? `$${item.price} (${count}/${item.maxCarry})` : `$${item.price}`;
        disabled = owned || fullTotal || econ.credits < item.price;
      } else if (CS2_WEAPONS[id]) {
        const w = CS2_WEAPONS[id];
        if (w.slot === 'primary') owned = econ.primary === id;
        else if (w.slot === 'secondary') owned = econ.secondary === id;
        else if (w.slot === 'zeus') owned = econ.zeus;
        disabled = owned || econ.credits < w.price;
      }

      btn.classList.toggle('owned', owned);
      btn.disabled = disabled;
      priceEl.textContent = owned && !CS2_GRENADES[id] ? 'ЕСТЬ' : labelPrice;
    }
  }

  function renderScoreboard() {
    const snap = getScoreboardSnapshot(state);
    const modeTag = state.mode === 'wingman' ? ' · 2v2' : state.mode === 'hotline' ? ' · HOTLINE' : '';
    els.sbMapName.textContent = `${snap.mapName.toUpperCase()}${modeTag}`;
    els.sbScoreT.textContent = String(snap.score.T);
    els.sbScoreCT.textContent = String(snap.score.CT);
    els.sbRoundNum.textContent = state.overtime ? `OT R${snap.roundNumber}` : `R${snap.roundNumber}`;

    const fillRows = (container, rows, team) => {
      container.innerHTML = '';
      for (const r of rows) {
        const row = document.createElement('div');
        row.className = `sb-row ${r.alive ? '' : 'dead'} ${r.isPlayer || r.isControlled ? 'me' : ''}`.trim();

        const nameCell = document.createElement('div');
        nameCell.className = 'sb-name-cell';
        const dot = document.createElement('span');
        dot.className = `sb-life-dot ${r.alive ? (team === 'T' ? 'alive-t' : 'alive-ct') : 'dead'}`;
        nameCell.appendChild(dot);

        const nm = document.createElement('span');
        nm.textContent = r.name;
        nameCell.appendChild(nm);

        if (r.isBot) {
          const b = document.createElement('span');
          b.className = 'sb-badge sb-badge-bot';
          b.textContent = 'BOT';
          nameCell.appendChild(b);
        }
        if (r.hasC4) {
          const c = document.createElement('span');
          c.className = 'sb-badge sb-badge-c4';
          c.textContent = 'C4';
          nameCell.appendChild(c);
        }
        if (r.hasDefuseKit) {
          const k = document.createElement('span');
          k.className = 'sb-badge sb-badge-kit';
          k.textContent = 'KIT';
          nameCell.appendChild(k);
        }

        const kEl = document.createElement('span'); kEl.textContent = String(r.kills);
        const dEl = document.createElement('span'); dEl.textContent = String(r.deaths);
        const aEl = document.createElement('span'); aEl.textContent = String(r.assists);
        const mEl = document.createElement('span'); mEl.className = 'sb-money'; mEl.textContent = `$${r.credits}`;
        const pEl = document.createElement('span'); pEl.textContent = r.isBot ? '—' : `${r.ping}`;

        row.appendChild(nameCell);
        row.appendChild(kEl);
        row.appendChild(dEl);
        row.appendChild(aEl);
        row.appendChild(mEl);
        row.appendChild(pEl);
        container.appendChild(row);
      }
    };

    fillRows(els.sbRowsT, snap.T, 'T');
    fillRows(els.sbRowsCT, snap.CT, 'CT');
  }

  function renderDamageReport(show) {
    if (!show || !state.settings.showDamageReport) {
      els.damageReport.classList.add('hidden');
      return;
    }
    const given = Object.values(state.damageGiven || {});
    const taken = Object.values(state.damageTaken || {});
    if (given.length === 0 && taken.length === 0) {
      els.damageReport.classList.add('hidden');
      return;
    }
    const rows = [];
    for (const g of given.slice(0, 3)) {
      rows.push(`<div class="dmg-row given"><span>→ ${g.name}</span><b>-${g.damage} (${g.hits})</b></div>`);
    }
    for (const t of taken.slice(0, 2)) {
      rows.push(`<div class="dmg-row taken"><span>← ${t.name}</span><b>-${t.damage} (${t.hits})</b></div>`);
    }
    els.damageReport.innerHTML = rows.join('');
    els.damageReport.classList.remove('hidden');
  }

  function updateUI() {
    const ctrl = getControlledActor(state);
    const viewActor = ctrl && ctrl.alive ? ctrl : getSpectateTarget(state);
    const wState = getActorWeaponInstance(viewActor);
    const wCfg = CS2_WEAPONS[wState.id] || CS2_WEAPONS.knife;

    audio.setMusicContext(state.phase, state.paused);

    const inMatch = state.phase !== 'title';
    els.ingameHud.classList.toggle('hidden', !inMatch || replayActive);

    if (inMatch) {
      els.scoreT.textContent = String(state.score.T);
      els.scoreCT.textContent = String(state.score.CT);

      if (state.phase === 'buy') els.timer.textContent = `${state.buyTimer.toFixed(0)}с`;
      else if (state.phase === 'planted') els.timer.textContent = `${state.c4.timer.toFixed(1)}с`;
      else els.timer.textContent = formatClock(state.roundTimer);

      const hpPct = Math.max(0, Math.min(100, (viewActor.hp / viewActor.maxHp) * 100));
      els.hpFill.style.width = `${hpPct}%`;
      els.hpFill.style.background = hpPct > 45 ? '#00f5d4' : hpPct > 20 ? '#ffbe0b' : '#ff3b5c';
      els.hpText.textContent = `${viewActor.hp}`;

      els.armorLabel.textContent = viewActor.helmet ? 'AP+' : 'AP';
      els.armor.textContent = `${viewActor.armor}`;
      els.credits.textContent = `$${state.economy.credits}`;

      const heldG = viewActor.activeSlot === 'grenade' ? viewActor.activeGrenadeType : null;
      if (heldG && CS2_GRENADES[heldG]) {
        els.weaponName.textContent = `${CS2_GRENADES[heldG].shortName.toUpperCase()} [ЛКМ/ПКМ]`;
        els.ammo.textContent = `×${viewActor.grenades[heldG] || 0}`;
      } else if (viewActor.activeSlot === 'c4') {
        els.weaponName.textContent = 'C4';
        els.ammo.textContent = '—';
      } else {
        const modTag = viewActor.scoped
          ? ' [ZOOM]'
          : wState.burstMode
          ? ' [BURST]'
          : wCfg.canToggleSilencer && !wState.silenced
          ? ' [UNSIL]'
          : '';
        els.weaponName.textContent = `${wCfg.name}${modTag}`;
        if (wCfg.slot === 'melee') els.ammo.textContent = '—';
        else if (wState.reloading) els.ammo.textContent = `RLD ${wState.reloadTimer.toFixed(1)}с`;
        else els.ammo.textContent = `${wState.ammo} / ${wState.reserve}`;
      }

      els.nadeSmoke.textContent = String(viewActor.grenades.smoke || 0);
      els.nadeFlash.textContent = String(viewActor.grenades.flashbang || 0);
      els.nadeHe.textContent = String(viewActor.grenades.he || 0);
      els.nadeFire.textContent = String((viewActor.grenades.molotov || 0) + (viewActor.grenades.incendiary || 0));
      els.nadeDecoy.textContent = String(viewActor.grenades.decoy || 0);

      els.chipSmoke.classList.toggle('active-held', heldG === 'smoke');
      els.chipFlash.classList.toggle('active-held', heldG === 'flashbang');
      els.chipHe.classList.toggle('active-held', heldG === 'he');
      els.chipFire.classList.toggle('active-held', heldG === 'molotov' || heldG === 'incendiary');
      els.chipDecoy.classList.toggle('active-held', heldG === 'decoy');

      let ctxMsg = '';
      let ctxClass = '';
      const canTakeBot =
        (state.phase === 'live' || state.phase === 'planted') &&
        ctrl &&
        !ctrl.alive &&
        state.actors.some((a) => a.alive && a.team === state.playerSide && !a.isHumanControlled);

      if (canTakeBot) {
        const specBot = getSpectateTarget(state);
        ctxMsg = `[ЛКМ] Камера · [E] Играть за ${specBot.name}`;
        ctxClass = 'planted';
      } else if (state.phase === 'buy' && !buyMenuOpen) {
        ctxMsg = '[B] ЗАКУПКА · [F1] АВТО · [Space] В БОЙ';
      } else if (state.phase === 'planted') {
        if (state.c4.defusingActorId) {
          ctxMsg = `РАЗМИНИРОВАНИЕ ${state.c4.defuseProgress.toFixed(1)}с`;
          ctxClass = 'alert';
        } else {
          ctxMsg = `C4 НА ${state.c4.siteId} · ${state.c4.timer.toFixed(1)}с`;
          ctxClass = 'planted';
        }
      } else if (state.phase === 'live') {
        if (state.map.modeType === 'hostage') {
          const picking = state.hostages.find((h) => h.pickupActorId === ctrl.id);
          const carried = state.hostages.find((h) => h.carrierId);
          if (picking) {
            ctxMsg = `СПАСЕНИЕ ${picking.pickupProgress.toFixed(1)} / 2.0с`;
            ctxClass = 'planted';
          } else if (carried) {
            ctxMsg = 'ЗАЛОЖНИК В ДВИЖЕНИИ';
            ctxClass = 'alert';
          }
        } else if (state.c4.plantingActorId === ctrl.id) {
          ctxMsg = `УСТАНОВКА C4 ${state.c4.plantProgress.toFixed(1)} / ${TIMERS_CONFIG.plantDuration}с`;
          ctxClass = 'planted';
        } else if (ctrl && ctrl.alive) {
          const nearDoor = findNearestDoor(state, ctrl, 44);
          if (nearDoor) {
            ctxMsg = nearDoor.open ? '[E] Закрыть дверь' : '[E] Выбить / открыть дверь';
          } else {
            const nearDrop = findNearestPickupItem(state, ctrl, 48);
            if (nearDrop && nearDrop.kind === 'weapon' && CS2_WEAPONS[nearDrop.weaponId]) {
              ctxMsg = `[E] ${CS2_WEAPONS[nearDrop.weaponId].name}`;
            } else if (ctrl.id !== 'player' && !mpClient.connected) {
              ctxMsg = `БОТ: ${ctrl.name}`;
            } else if (state.mode === 'hotline' && state.hotlineScore > 0) {
              ctxMsg = `PTS ${state.hotlineScore}`;
            }
          }
        }
      }
      els.context.textContent = ctxMsg;
      els.context.className = `hud-context ${ctxClass} ${ctxMsg ? '' : 'hidden'}`.trim();

      renderDamageReport(ctrl && !ctrl.alive && (state.phase === 'live' || state.phase === 'planted'));

      if (scoreboardVisible) renderScoreboard();
    } else if (scoreboardVisible) {
      setScoreboardVisible(false);
    }

    // Sync settings labels
    const muteTxt = state.settings.muted ? 'Звук: ВЫКЛ' : 'Звук: ВКЛ';
    const vMode = (state.settings.visualMode || 'hotline').toUpperCase();
    const fxTxt = `Стиль: ${vMode}`;
    const musTxt = state.settings.musicEnabled ? 'Музыка: ВКЛ' : 'Музыка: ВЫКЛ';
    const fogTxt = state.settings.fogOfWar ? 'Туман: ВКЛ' : 'Туман: ВЫКЛ';

    els.btnSettingsMute.textContent = muteTxt;
    els.btnPauseMute.textContent = muteTxt;
    els.btnSettingsFx.textContent = fxTxt;
    els.btnPauseFx.textContent = fxTxt;
    els.btnSettingsMusic.textContent = musTxt;
    els.btnPauseMusic.textContent = musTxt;
    els.btnSettingsFog.textContent = fogTxt;
    els.btnPauseFog.textContent = fogTxt;
    els.btnSettingsSpatial.textContent = state.settings.spatialAudio !== false ? '3D-Звук: ВКЛ' : '3D-Звук: ВЫКЛ';
    els.btnSettingsTraj.textContent = state.settings.showTrajectories !== false ? 'Траектория: ВКЛ' : 'Траектория: ВЫКЛ';
    els.fogSoftVal.textContent = `${Math.round((state.settings.fogSoftness ?? 0.78) * 100)}%`;
    els.depth3dVal.textContent = `${Math.round((state.settings.wallDepth3d ?? 0.85) * 100)}%`;
    els.shakeVal.textContent = `${Math.round((state.settings.screenShake ?? 0.85) * 100)}%`;
    els.musicVolLabel.textContent = `${Math.round((state.settings.musicVolume ?? 0.28) * 100)}%`;
    els.sfxVolLabel.textContent = `${Math.round((state.settings.sfxVolume ?? 0.85) * 100)}%`;
    els.stepVolLabel.textContent = `${Math.round((state.settings.footstepVolume ?? 0.72) * 100)}%`;

    els.titleOverlay.classList.toggle('hidden', state.phase !== 'title');
    els.buyOverlay.classList.toggle('hidden', state.phase !== 'buy' || !buyMenuOpen || state.paused || replayActive);
    els.pauseOverlay.classList.toggle('hidden', !state.paused);
    els.pauseLanTeams.classList.toggle('hidden', !mpClient.connected);
    els.radioBar.classList.toggle('hidden', !radioOpen || state.phase === 'title' || state.paused || replayActive);
    els.outcomeOverlay.classList.toggle(
      'hidden',
      replayActive || (state.phase !== 'round_end' && state.phase !== 'match_end') || state.paused
    );

    if (state.phase === 'buy') {
      buildBuyMenuDom();
      updateBuyButtonsState();
      const modeLbl = state.mode === 'wingman' ? '2v2' : state.mode === 'hotline' ? 'HOTLINE' : '5v5';
      els.buyTitle.textContent = `ЗАКУПКА (${state.playerSide} · ${modeLbl}) — ${state.map.name.toUpperCase()}`;
      els.buyTimer.textContent = `${state.buyTimer.toFixed(1)}с`;
      els.buyBalance.textContent = `$${state.economy.credits}`;
      els.buyFeedback.textContent = buyFeedbackText;
      els.buyFeedback.className = `buy-feedback ${buyFeedbackKind}`.trim();
    }

    if (state.phase === 'round_end' || state.phase === 'match_end') {
      const o = state.lastRoundOutcome;
      if (o) {
        const isMatch = state.phase === 'match_end';
        els.outcomeTitle.textContent = isMatch
          ? (o.playerWon ? 'ПОБЕДА В МАТЧЕ' : 'ПОРАЖЕНИЕ')
          : o.halftimeTriggered
          ? 'СМЕНА СТОРОН'
          : `ПОБЕДА ${o.winner}`;
        els.outcomeTitle.style.color = o.winner === 'T' ? '#ffbe0b' : '#5ec8ff';
        els.outcomeReason.textContent = REASON_LABELS[o.reason] || o.reason;

        const extraRows = [];
        if (o.mvpName) extraRows.push(`<div>MVP: <strong>★ ${o.mvpName}</strong></div>`);
        if (o.hotlineRank) extraRows.push(`<div>HOTLINE: <strong style="color:#ff2e97;">${o.hotlineRank}</strong> · ${o.hotlineScore} PTS</div>`);
        if (o.overtimeTriggered) extraRows.push(`<div style="color:#ffbe0b;"><strong>OVERTIME ($10000)</strong></div>`);
        const dmgSum = Object.values(state.damageGiven || {}).reduce((s, r) => s + r.damage, 0);
        if (dmgSum > 0) extraRows.push(`<div>Урон за раунд: <strong>${dmgSum}</strong></div>`);
        els.outcomeStats.innerHTML = `
          <div>Счёт: <strong>T ${state.score.T} : ${state.score.CT} CT</strong></div>
          <div>Награда: <strong>+$${o.reward}</strong> · Баланс: <strong>$${state.economy.credits}</strong></div>
          ${extraRows.join('')}
        `;
      }
      els.btnNextRound.classList.toggle('hidden', state.phase === 'match_end');
      els.btnReplayMvp.classList.toggle('hidden', replayBuffer.length < 6);
    }
  }

  function handleEngineEvents(events) {
    if (!events || events.length === 0) return;

    const listener = getSpectateTarget(state);
    audio.setPlayerSide(state.playerSide);
    audio.setListener(listener.x, listener.y, listener.layer || 0, state.map, state.dynWorld);
    audio.handleEvents(events);
    renderer.ingestEvents(state, events);

    for (const ev of events) {
      if (ev.type === 'buy_success') {
        if (!mpClient.connected || !ev.actorId || ev.actorId === mpClient.actorId) {
          buyFeedbackText = ev.dropped ? `Сброшено тиммейту · $${ev.credits}` : `Куплено · $${ev.credits}`;
          buyFeedbackKind = 'ok';
        }
      } else if (ev.type === 'buy_rejected') {
        if (!mpClient.connected || !ev.actorId || ev.actorId === mpClient.actorId) {
          buyFeedbackText = ev.reason === 'INSUFFICIENT_FUNDS' ? 'Недостаточно средств' : ev.reason === 'NOT_IN_LOADOUT' ? 'Нет в инвентаре' : 'Недоступно';
          buyFeedbackKind = 'err';
        }
      } else if (ev.type === 'combo_kill' && ev.weaponId && statTrak.enabled[ev.weaponId]) {
        statTrak.kills[ev.weaponId] = (statTrak.kills[ev.weaponId] || 0) + 1;
        saveJsonStorage(STORAGE_KEYS.stattrak, statTrak);
      } else if (ev.type === 'match_started' || ev.type === 'next_round') {
        buyMenuOpen = true;
        buyFeedbackText = '';
        buyFeedbackKind = '';
        replayBuffer = [];
        replaySampleAccum = 0;
        replayActive = false;
        setRadioOpen(false);
        if (ev.halftime) renderedBuyKey = null;
      } else if (ev.type === 'round_end') {
        setRadioOpen(false);
        recordRoundProfileStats();
      } else if (ev.type === 'radio_command' && ev.text) {
        appendChatLine({ from: ev.actorName || 'RADIO', text: ev.text, scope: 'team', team: ev.team || state.playerSide });
      } else if (ev.type === 'settings_changed') {
        persistSettings();
      }
    }
  }

  function processEvents() {
    const events = consumeEvents(state);
    handleEngineEvents(events);
  }

  // Intercept keybinding rebind listener before game input
  window.addEventListener('keydown', (ev) => {
    if (!listeningBindAction) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.code !== 'Escape') {
      keybinds[listeningBindAction] = ev.code;
      saveJsonStorage(STORAGE_KEYS.keybinds, keybinds);
    }
    listeningBindAction = null;
    els.keybindHint.textContent = '4: Гранаты · Колесо: сменить оружие · ПКМ: Зум / Глушитель / Burst / Короткий бросок';
    renderKeybindGrid();
  }, true);

  const inputController = attachInputHandlers({
    canvas,
    getState: () => state,
    getCamera: () => renderer.getCamera(),
    getKeybinds: () => keybinds,
    sendCommand: sendGameCommand,
    onToggleBuyMenu: () => { buyMenuOpen = !buyMenuOpen; updateUI(); },
    onScoreboardToggle: (vis) => setScoreboardVisible(vis),
    onRadioToggle: (next) => setRadioOpen(next),
    isRadioOpen: () => radioOpen,
    onOpenChat: (scope) => openChatInput(scope),
    onToggleReplay: (force) => {
      if (force === false || replayActive) stopReplay();
      else startReplay();
    },
    isReplaying: () => replayActive,
    onAfterCommand: () => {
      audio.unlock();
      persistSettings();
      processEvents();
      updateUI();
    },
  });

  // Radio buttons
  for (const btn of els.radioBar.querySelectorAll('.radio-btn')) {
    btn.addEventListener('click', () => {
      const radio = btn.dataset.radio;
      if (radio) {
        sendGameCommand({ type: 'RADIO_COMMAND', radio });
        setRadioOpen(false);
        processEvents();
        updateUI();
      }
    });
  }

  // LAN Chat form
  els.chatForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const txt = els.chatInput.value.trim();
    if (txt) {
      if (mpClient.connected) mpClient.sendChat(txt, chatScope);
      else appendChatLine({ from: playerNick, text: txt, scope: chatScope, team: state.playerSide });
    }
    closeChatInput();
  });
  els.chatInput.addEventListener('keydown', (ev) => {
    if (ev.code === 'Escape') {
      ev.preventDefault();
      closeChatInput();
    }
  });

  // Top nav 5 tabs
  els.tabPlay.addEventListener('click', () => setMenuTab('play'));
  els.tabLoadout.addEventListener('click', () => setMenuTab('loadout'));
  els.tabNetwork.addEventListener('click', () => setMenuTab('network'));
  els.tabEditor.addEventListener('click', () => setMenuTab('editor'));
  els.tabSettings.addEventListener('click', () => setMenuTab('settings'));

  // Play tab controls
  els.inputNick.addEventListener('input', () => {
    playerNick = els.inputNick.value.trim().slice(0, 16) || 'PLAYER';
    saveNick(playerNick);
    dispatchCommand(state, { type: 'SET_LOADOUT_OPTIONS', playerName: playerNick });
  });
  els.selectDifficulty.addEventListener('change', () => {
    selectedDifficulty = els.selectDifficulty.value || 'normal';
    dispatchCommand(state, { type: 'SET_LOADOUT_OPTIONS', difficulty: selectedDifficulty });
  });
  els.btnModeComp.addEventListener('click', () => setSelectedMode('competitive'));
  els.btnModeWingman.addEventListener('click', () => setSelectedMode('wingman'));
  els.btnModeHotline.addEventListener('click', () => setSelectedMode('hotline'));
  els.btnShowcasePrev.addEventListener('click', () => {
    showcaseIdx = (showcaseIdx - 1 + SHOWCASE_WEAPONS.length) % SHOWCASE_WEAPONS.length;
    syncTitleSelectors();
  });
  els.btnShowcaseNext.addEventListener('click', () => {
    showcaseIdx = (showcaseIdx + 1) % SHOWCASE_WEAPONS.length;
    syncTitleSelectors();
  });
  els.btnEditSelectedMap.addEventListener('click', () => {
    els.editorMapSelect.value = selectedMapId;
    mapEditor.loadMap(selectedMapId);
    setMenuTab('editor');
  });

  function selectMap(mapId) {
    selectedMapId = mapId;
    dispatchCommand(state, {
      type: 'SET_LOADOUT_OPTIONS',
      mapId: selectedMapId,
      playerSide: selectedSide,
      playerName: playerNick,
      difficulty: selectedDifficulty,
      hotlineMask: selectedMask,
      loadout,
    });
    syncTitleSelectors();
    audio.syncMusicSettings(state.settings, state.map.defaultTrack);
    updateUI();
  }

  els.btnSideT.addEventListener('click', () => {
    selectedSide = 'T';
    syncTitleSelectors();
    dispatchCommand(state, { type: 'SET_LOADOUT_OPTIONS', mapId: selectedMapId, playerSide: selectedSide, playerName: playerNick, loadout });
    updateUI();
  });
  els.btnSideCT.addEventListener('click', () => {
    selectedSide = 'CT';
    syncTitleSelectors();
    dispatchCommand(state, { type: 'SET_LOADOUT_OPTIONS', mapId: selectedMapId, playerSide: selectedSide, playerName: playerNick, loadout });
    updateUI();
  });

  els.btnStartComp.addEventListener('click', () => {
    mpClient.disconnect();
    audio.unlock();
    replayBuffer = [];
    replayActive = false;
    renderedBuyKey = null;
    dispatchCommand(state, {
      type: 'START_MATCH',
      mode: selectedMode,
      mapId: selectedMapId,
      playerSide: selectedSide,
      playerName: playerNick,
      difficulty: selectedDifficulty,
      hotlineMask: selectedMask,
      loadout,
    });
    audio.syncMusicSettings(state.settings, state.map.defaultTrack);
    processEvents();
    updateUI();
  });

  // Loadout / Inventory tab listeners
  els.btnLoadoutT.addEventListener('click', () => {
    loadoutSide = 'T';
    loadoutSelectedWeaponId = loadout.T.rifle2 || 'ak47';
    renderLoadoutTab();
  });
  els.btnLoadoutCT.addEventListener('click', () => {
    loadoutSide = 'CT';
    loadoutSelectedWeaponId = loadout.CT.rifle2 || 'm4a1s';
    renderLoadoutTab();
  });
  els.btnLoadoutStattrak.addEventListener('click', () => {
    statTrak.enabled[loadoutSelectedWeaponId] = !statTrak.enabled[loadoutSelectedWeaponId];
    saveJsonStorage(STORAGE_KEYS.stattrak, statTrak);
    renderLoadoutTab();
  });
  for (const weapon of Object.values(CS2_WEAPONS)) {
    els.loadoutSelName.add(new Option(weapon.name, weapon.id));
  }
  els.loadoutSelName.addEventListener('change', () => {
    loadoutSelectedWeaponId = els.loadoutSelName.value;
    renderLoadoutTab();
  });
  els.btnLoadoutSound.addEventListener('click', () => {
    audio.unlock();
    const w = CS2_WEAPONS[loadoutSelectedWeaponId];
    if (w) audio.playBuffer(w.soundId || w.id, { volume: 0.55 });
  });

  // Dedicated Network tab listeners
  els.btnNetLobbyMode.addEventListener('click', () => {
    hostStartInLobby = !hostStartInLobby;
    els.btnNetLobbyMode.textContent = hostStartInLobby ? 'Ждать игроков: ВКЛ' : 'Ждать игроков: ВЫКЛ';
  });
  els.btnNetCopyIp.addEventListener('click', () => {
    const val = (lastHostedShareAddr || els.inputLanAddr.value || '127.0.0.1:4174').trim();
    navigator.clipboard?.writeText(val).catch(() => {});
    setLanStatus(`Скопировано: ${val}`, false);
  });
  els.btnLanConnect.addEventListener('click', () => {
    audio.unlock();
    if (mpClient.connected) {
      mpClient.disconnect();
      state.phase = 'title';
      updateUI();
      return;
    }
    const addr = (els.inputLanAddr.value || '127.0.0.1:4174').trim();
    mpClient.connect(addr, {
      name: playerNick,
      team: selectedSide,
      mapId: els.netMapSelect.value || selectedMapId,
      mode: els.netModeSelect.value || selectedMode,
      difficulty: els.netDiffSelect.value || selectedDifficulty,
      getInput: () => ({ ...state.input }),
    });
  });
  els.btnLanHost.addEventListener('click', async () => {
    audio.unlock();
    if (!window.zeroDesktop || typeof window.zeroDesktop.hostLanServer !== 'function') {
      setLanStatus('В браузере запустите: node server-mp.mjs', false);
      return;
    }
    if (isHostingLan) {
      await window.zeroDesktop.stopLanServer();
      mpClient.disconnect();
      isHostingLan = false;
      els.btnLanHost.textContent = 'Запустить сервер';
      setLanStatus('Сервер остановлен', false);
      state.phase = 'title';
      updateUI();
      return;
    }
    setLanStatus('Запуск сервера...', false);
    const res = await window.zeroDesktop.hostLanServer({
      port: Number(els.netPort.value) || 4174,
      tickHz: Number(els.netTickrate.value) || 30,
      mapId: els.netMapSelect.value || selectedMapId,
      mode: els.netModeSelect.value || selectedMode,
      difficulty: els.netDiffSelect.value || selectedDifficulty,
      hotlineMask: selectedMask,
      startInLobby: hostStartInLobby,
      roomName: (els.netRoomName.value || `${playerNick} LAN`).trim(),
    });
    if (!res || !res.ok) {
      setLanStatus(`Ошибка: ${res?.error || 'порт занят'}`, true);
      return;
    }
    isHostingLan = true;
    els.btnLanHost.textContent = 'Остановить сервер';
    lastHostedShareAddr = `${res.ip}:${res.port}`;
    els.inputLanAddr.value = lastHostedShareAddr;
    navigator.clipboard?.writeText(lastHostedShareAddr).catch(() => {});
    setLanStatus(`Сервер запущен: ${lastHostedShareAddr} (скопировано)`, false);

    mpClient.connect(`127.0.0.1:${res.port}`, {
      name: playerNick,
      team: selectedSide,
      mapId: res.mapId,
      mode: res.mode,
      difficulty: els.netDiffSelect.value || selectedDifficulty,
      getInput: () => ({ ...state.input }),
    });
  });
  els.btnLanScan.addEventListener('click', async () => {
    if (!window.zeroDesktop || typeof window.zeroDesktop.discoverLanServers !== 'function') {
      setLanStatus('Автопоиск доступен в ZeroChannel.exe', false);
      return;
    }
    setLanStatus('Поиск LAN-комнат...', false);
    const rooms = await window.zeroDesktop.discoverLanServers();
    els.lanRooms.innerHTML = '';
    if (!rooms || rooms.length === 0) {
      els.lanRooms.classList.add('hidden');
      setLanStatus('Комнаты в локальной сети не найдены', false);
      return;
    }
    els.lanRooms.classList.remove('hidden');
    setLanStatus(`Найдено комнат: ${rooms.length}`, false);
    for (const room of rooms) {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'lan-room-pill';
      pill.textContent = `${room.mapName} · ${room.mode} · ${room.players}/${room.maxPlayers} · ${room.address}`;
      pill.addEventListener('click', () => {
        els.inputLanAddr.value = room.address;
        mpClient.connect(room.address, {
          name: playerNick,
          team: selectedSide,
          mapId: room.mapId || selectedMapId,
          mode: room.mode || selectedMode,
          difficulty: selectedDifficulty,
          getInput: () => ({ ...state.input }),
        });
      });
      els.lanRooms.appendChild(pill);
    }
  });
  els.btnLobbyT.addEventListener('click', () => mpClient.switchTeam('T'));
  els.btnLobbyCT.addEventListener('click', () => mpClient.switchTeam('CT'));
  els.btnLobbySpec.addEventListener('click', () => mpClient.switchTeam('SPEC'));
  els.btnLobbyReady.addEventListener('click', () => mpClient.toggleReady());
  els.btnLobbyStart.addEventListener('click', () => mpClient.hostStartMatch());

  // Map Editor listeners
  els.editorMapSelect.addEventListener('change', () => {
    mapEditor.loadMap(els.editorMapSelect.value);
    els.btnEditorLayer.textContent = 'Основной уровень';
  });
  els.btnEditorLayer.addEventListener('click', () => {
    const next = mapEditor.layer === 0 ? 1 : 0;
    mapEditor.setLayer(next);
    els.btnEditorLayer.textContent = next === 1 ? 'Второй уровень' : 'Основной уровень';
  });
  els.editorBrushSize.addEventListener('change', () => {
    mapEditor.setBrushSize(Number(els.editorBrushSize.value));
  });
  els.btnEditorBg.addEventListener('click', () => {
    mapEditor.showRadarBg = !mapEditor.showRadarBg;
    els.btnEditorBg.textContent = mapEditor.showRadarBg ? 'Радар: ВКЛ' : 'Радар: ВЫКЛ';
    mapEditor.render();
  });
  els.btnEditorUndo.addEventListener('click', () => mapEditor.undo());
  els.btnEditorSave.addEventListener('click', () => mapEditor.saveToGame());
  els.btnEditorReset.addEventListener('click', () => mapEditor.resetOriginal());
  els.btnEditorExport.addEventListener('click', () => {
    const json = mapEditor.exportJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${mapEditor.mapId}_custom.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  els.btnEditorImport.addEventListener('click', () => els.editorImportFile.click());
  els.editorImportFile.addEventListener('change', async () => {
    const f = els.editorImportFile.files?.[0];
    if (!f) return;
    const text = await f.text();
    mapEditor.importJson(text);
    els.editorImportFile.value = '';
  });

  // Pause LAN team switches
  els.btnLanTeamT.addEventListener('click', () => { mpClient.switchTeam('T'); dispatchCommand(state, { type: 'TOGGLE_PAUSE', paused: false }); updateUI(); });
  els.btnLanTeamCT.addEventListener('click', () => { mpClient.switchTeam('CT'); dispatchCommand(state, { type: 'TOGGLE_PAUSE', paused: false }); updateUI(); });
  els.btnLanTeamSpec.addEventListener('click', () => { mpClient.switchTeam('SPEC'); dispatchCommand(state, { type: 'TOGGLE_PAUSE', paused: false }); updateUI(); });

  // Buy Menu & Round/Match End buttons
  els.btnAutobuy.addEventListener('click', () => { audio.unlock(); sendGameCommand({ type: 'AUTOBUY' }); processEvents(); updateUI(); });
  els.btnRebuy.addEventListener('click', () => { audio.unlock(); sendGameCommand({ type: 'REBUY' }); processEvents(); updateUI(); });
  els.btnCloseBuy.addEventListener('click', () => { buyMenuOpen = false; updateUI(); });
  els.btnSkipBuy.addEventListener('click', () => { audio.unlock(); sendGameCommand({ type: 'SKIP_BUY' }); processEvents(); updateUI(); });
  els.btnNextRound.addEventListener('click', () => { stopReplay(); sendGameCommand({ type: 'NEXT_ROUND' }); inputController.clearAll(); processEvents(); updateUI(); });
  els.btnReplayMvp.addEventListener('click', () => startReplay());
  els.btnRestartMatch.addEventListener('click', () => {
    stopReplay();
    dispatchCommand(state, {
      type: 'RESTART_MATCH',
      mapId: selectedMapId,
      playerSide: selectedSide,
      playerName: playerNick,
      difficulty: selectedDifficulty,
      hotlineMask: selectedMask,
      loadout,
    });
    inputController.clearAll();
    processEvents();
    updateUI();
  });

  function returnToTitleMenu() {
    stopReplay();
    mpClient.disconnect();
    state.phase = 'title';
    state.paused = false;
    setScoreboardVisible(false);
    setRadioOpen(false);
    closeChatInput();
    audio.stopActiveStinger();
    audio.cancelPlayerReload();
    setMenuTab('play');
    inputController.clearAll();
    updateUI();
  }
  els.btnOutcomeMenu.addEventListener('click', returnToTitleMenu);
  els.btnToTitle.addEventListener('click', returnToTitleMenu);
  els.btnResume.addEventListener('click', () => { dispatchCommand(state, { type: 'TOGGLE_PAUSE', paused: false }); processEvents(); updateUI(); });
  els.btnPauseRestart.addEventListener('click', () => {
    stopReplay();
    mpClient.disconnect();
    dispatchCommand(state, {
      type: 'RESTART_MATCH',
      mapId: selectedMapId,
      playerSide: selectedSide,
      playerName: playerNick,
      difficulty: selectedDifficulty,
      hotlineMask: selectedMask,
      loadout,
    });
    inputController.clearAll();
    processEvents();
    updateUI();
  });

  // Expanded Settings listeners
  function toggleMute() {
    dispatchCommand(state, { type: 'SET_SETTINGS', muted: !state.settings.muted });
    if (!state.settings.muted) audio.unlock();
    persistSettings();
    updateUI();
  }
  function cycleVisualMode() {
    const order = ['hotline', 'acid', 'clean'];
    const cur = state.settings.visualMode || 'hotline';
    dispatchCommand(state, { type: 'SET_SETTINGS', visualMode: order[(order.indexOf(cur) + 1) % order.length] });
    persistSettings();
    updateUI();
  }
  function toggleMusic() {
    audio.unlock();
    dispatchCommand(state, { type: 'SET_SETTINGS', musicEnabled: !state.settings.musicEnabled });
    persistSettings();
    updateUI();
  }
  function toggleFog() {
    dispatchCommand(state, { type: 'SET_SETTINGS', fogOfWar: !state.settings.fogOfWar });
    persistSettings();
    updateUI();
  }

  els.btnSettingsMute.addEventListener('click', toggleMute);
  els.btnPauseMute.addEventListener('click', toggleMute);
  els.btnSettingsFx.addEventListener('click', cycleVisualMode);
  els.btnPauseFx.addEventListener('click', cycleVisualMode);
  els.btnSettingsMusic.addEventListener('click', toggleMusic);
  els.btnPauseMusic.addEventListener('click', toggleMusic);
  els.btnSettingsFog.addEventListener('click', toggleFog);
  els.btnPauseFog.addEventListener('click', toggleFog);
  els.btnSettingsSpatial.addEventListener('click', () => {
    dispatchCommand(state, { type: 'SET_SETTINGS', spatialAudio: !(state.settings.spatialAudio !== false) });
    persistSettings();
    updateUI();
  });
  els.btnSettingsTraj.addEventListener('click', () => {
    dispatchCommand(state, { type: 'SET_SETTINGS', showTrajectories: !(state.settings.showTrajectories !== false) });
    persistSettings();
    updateUI();
  });
  els.btnSettingsFullscreen.addEventListener('click', () => toggleFullscreenMode());
  els.btnPauseFullscreen.addEventListener('click', () => toggleFullscreenMode());

  els.sliderFogSoft.value = String(Math.round((state.settings.fogSoftness ?? 0.78) * 100));
  els.sliderDepth3d.value = String(Math.round((state.settings.wallDepth3d ?? 0.85) * 100));
  els.sliderShake.value = String(Math.round((state.settings.screenShake ?? 0.85) * 100));
  els.sliderMusicVol.value = String(Math.round((state.settings.musicVolume ?? 0.28) * 100));
  els.sliderSfxVol.value = String(Math.round((state.settings.sfxVolume ?? 0.85) * 100));
  els.sliderStepVol.value = String(Math.round((state.settings.footstepVolume ?? 0.72) * 100));
  els.selectMusicTrack.value = state.settings.musicTrack || 'auto';

  els.sliderFogSoft.addEventListener('input', () => {
    dispatchCommand(state, { type: 'SET_SETTINGS', fogSoftness: Number(els.sliderFogSoft.value) / 100 });
    persistSettings(); updateUI();
  });
  els.sliderDepth3d.addEventListener('input', () => {
    dispatchCommand(state, { type: 'SET_SETTINGS', wallDepth3d: Number(els.sliderDepth3d.value) / 100 });
    persistSettings(); updateUI();
  });
  els.sliderShake.addEventListener('input', () => {
    dispatchCommand(state, { type: 'SET_SETTINGS', screenShake: Number(els.sliderShake.value) / 100 });
    persistSettings(); updateUI();
  });
  els.selectMusicTrack.addEventListener('change', () => {
    audio.unlock();
    dispatchCommand(state, { type: 'SET_SETTINGS', musicTrack: els.selectMusicTrack.value });
    persistSettings();
  });
  els.sliderMusicVol.addEventListener('input', () => {
    dispatchCommand(state, { type: 'SET_SETTINGS', musicVolume: Number(els.sliderMusicVol.value) / 100 });
    persistSettings(); updateUI();
  });
  els.sliderSfxVol.addEventListener('input', () => {
    dispatchCommand(state, { type: 'SET_SETTINGS', sfxVolume: Number(els.sliderSfxVol.value) / 100 });
    persistSettings(); updateUI();
  });
  els.sliderStepVol.addEventListener('input', () => {
    dispatchCommand(state, { type: 'SET_SETTINGS', footstepVolume: Number(els.sliderStepVol.value) / 100 });
    persistSettings(); updateUI();
  });

  // Crosshair controls
  els.sliderXhairSize.addEventListener('input', () => {
    crosshairCfg.size = Number(els.sliderXhairSize.value);
    els.xhairSizeVal.textContent = String(crosshairCfg.size);
    saveJsonStorage(STORAGE_KEYS.crosshair, crosshairCfg);
    drawCrosshairPreview();
  });
  els.sliderXhairGap.addEventListener('input', () => {
    crosshairCfg.gap = Number(els.sliderXhairGap.value);
    els.xhairGapVal.textContent = String(crosshairCfg.gap);
    saveJsonStorage(STORAGE_KEYS.crosshair, crosshairCfg);
    drawCrosshairPreview();
  });
  els.btnXhairDot.addEventListener('click', () => {
    crosshairCfg.dot = !crosshairCfg.dot;
    saveJsonStorage(STORAGE_KEYS.crosshair, crosshairCfg);
    renderCrosshairControls();
  });
  els.btnXhairDyn.addEventListener('click', () => {
    crosshairCfg.dynamic = !crosshairCfg.dynamic;
    saveJsonStorage(STORAGE_KEYS.crosshair, crosshairCfg);
    renderCrosshairControls();
  });
  els.btnResetBinds.addEventListener('click', () => {
    Object.assign(keybinds, DEFAULT_KEYBINDS);
    listeningBindAction = null;
    saveJsonStorage(STORAGE_KEYS.keybinds, keybinds);
    renderKeybindGrid();
  });
  els.btnResetStats.addEventListener('click', () => {
    Object.assign(profile, { kills: 0, deaths: 0, headshots: 0, damage: 0, rounds: 0, matches: 0, wins: 0, mvps: 0 });
    saveJsonStorage(STORAGE_KEYS.profile, profile);
    renderProfileStats();
  });

  window.addEventListener('resize', () => resizeCanvasViewport(stageWrap, canvasFrame));
  resizeCanvasViewport(stageWrap, canvasFrame);

  renderMaskPicker();
  renderMapSelectors();
  renderLoadoutTab();
  renderEditorPalette();
  renderCrosshairControls();
  renderKeybindGrid();
  renderProfileStats();
  syncTitleSelectors();
  setMenuTab('play');
  updateUI();

  // Fixed 60 Hz Physics Accumulator Loop (identical physics across 60Hz, 144Hz & 240Hz monitors!)
  let lastTs = performance.now();
  let simAccum = 0;

  function loop(now) {
    const frameDt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;

    if (replayActive) {
      const slowFactor = replayCursor > replayBuffer.length - 45 ? 0.55 : 1.0;
      replayCursor += frameDt * REPLAY_FPS * slowFactor;
      const idx = Math.floor(replayCursor);
      if (idx >= replayBuffer.length) {
        stopReplay();
      } else {
        const replayState = hydrateReplayFrame(state, replayBuffer[idx]);
        renderer.stepEffects(replayState, frameDt);
        renderer.render(replayState, frameDt, {
          audioBass: audio.getBassLevel(),
          crosshairCfg,
          weaponSkins,
          replayMode: true,
        });
      }
      requestAnimationFrame(loop);
      return;
    }

    if (mpClient.connected && !mpClient.inLobby) {
      state.elapsedTime += frameDt;
      mpClient.applyInterpolatedSnapshot(state, now, frameDt);
    } else if (!mpClient.connected) {
      if (renderer.hitstopTimer > 0) {
        renderer.hitstopTimer = Math.max(0, renderer.hitstopTimer - frameDt);
      } else {
        simAccum += frameDt;
        let steps = 0;
        while (simAccum >= FIXED_SIM_DT && steps < 4) {
          stepSimulation(state, FIXED_SIM_DT);
          processEvents();
          simAccum -= FIXED_SIM_DT;
          steps += 1;
        }
      }
    }

    if (!state.paused && (state.phase === 'live' || state.phase === 'planted')) {
      replaySampleAccum += frameDt;
      if (replaySampleAccum >= 1 / REPLAY_FPS) {
        replaySampleAccum = 0;
        replayBuffer.push(createCompactNetSnapshot(state));
        if (replayBuffer.length > REPLAY_MAX_FRAMES) replayBuffer.shift();
      }
    }

    inputController.refreshAimWorld();
    renderer.stepEffects(state, frameDt);
    renderer.render(state, frameDt, {
      audioBass: audio.getBassLevel(),
      crosshairCfg,
      weaponSkins,
      replayMode: false,
    });
    if (state.phase === 'title') {
      drawMenuBg(now / 1000);
      drawShowcase(now / 1000);
    }
    updateUI();

    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
}

bootstrap().catch((err) => {
  console.error(err);
});
