export const MATCH_CONFIG = {
  winsToWin: 7,
  halftimeRound: 6,
  overtimeStep: 2,
  teamSize: 5,
  wingmanTeamSize: 2,
  tileSize: 32,
  viewportWidth: 1280,
  viewportHeight: 720,
  fixedTickHz: 60,
};

export const TIMERS_CONFIG = {
  buyDuration: 15,
  roundDuration: 115,
  wingmanRoundDuration: 45,
  hotlineRoundDuration: 95,
  plantDuration: 3.2,
  c4Timer: 40,
  defuseDuration: 5.0,
  defuseKitDuration: 2.5,
  smokeDuration: 11.0,
  smokeHeClearDuration: 2.6,
  molotovDuration: 6.0,
  flashFuse: 0.7,
  flashBlindDuration: 3.2,
  heFuse: 1.0,
  decoyDuration: 8.0,
  radarRevealDuration: 1.6,
  reverseSignalLiveFade: 4.5,
  reverseSignalEchoFade: 14.0,
};

export const ECONOMY_CONFIG = {
  startCredits: 800,
  overtimeCredits: 10000,
  hotlineStartCredits: 4500,
  maxCredits: 16000,
  winReward: 3250,
  winObjReward: 3500,
  lossBase: 1400,
  lossStep: 500,
  lossMax: 3400,
  plantBonus: 300,
  defuseBonus: 300,
  maxGrenadesTotal: 4,
};

export const COMBAT_CONFIG = {
  maxHp: 100,
  maxArmor: 100,
  playerBaseSpeed: 210,
  walkSpeedMult: 0.54,
  scopeSpeedMult: 0.56,
  playerRadius: 7.5,
  botRadius: 7.5,
  botPatrolSpeed: 132,
  botCombatSpeed: 168,
  botFlankSpeed: 182,
  botAlertDelay: 0.30,
  botSightRange: 450,
  botFovRad: 1.68,
  botHearingRange: 430,
  sitePlantRadius: 72,
  c4DefuseRadius: 68,
  fogVisionRange: 560,
  doorKickRange: 44,
  doorStunDuration: 1.25,
  footstepStridePx: 74,
};

export const BOT_DIFFICULTIES = {
  easy: {
    id: 'easy',
    label: 'Лёгкие',
    alertMult: 1.55,
    spreadMult: 1.75,
    fireRateMult: 1.55,
    utilityMult: 0.45,
    tradeChance: 0.25,
  },
  normal: {
    id: 'normal',
    label: 'Средние',
    alertMult: 1.0,
    spreadMult: 1.0,
    fireRateMult: 1.0,
    utilityMult: 1.0,
    tradeChance: 0.65,
  },
  hard: {
    id: 'hard',
    label: 'Сложные',
    alertMult: 0.68,
    spreadMult: 0.62,
    fireRateMult: 0.78,
    utilityMult: 1.35,
    tradeChance: 0.88,
  },
  global: {
    id: 'global',
    label: 'Global',
    alertMult: 0.45,
    spreadMult: 0.36,
    fireRateMult: 0.62,
    utilityMult: 1.65,
    tradeChance: 1.0,
  },
};

export const HOTLINE_MASKS = {
  richard: {
    id: 'richard',
    name: 'Richard',
    perk: '+10% скорость · комбо ×1.25',
    color: '#ffbe0b',
    moveMult: 1.1,
    comboTimerMult: 1.25,
  },
  tony: {
    id: 'tony',
    name: 'Tony',
    perk: 'Нож +60% · рывок на ПКМ',
    color: '#ff5e1a',
    knifeDmgMult: 1.6,
    knifeLunge: 46,
    doorKickMult: 1.35,
  },
  graham: {
    id: 'graham',
    name: 'Graham',
    perk: '+22% скорость с пистолетом/ПП',
    color: '#c084fc',
    lightSpeedMult: 1.22,
    reloadMult: 0.78,
  },
  rasmus: {
    id: 'rasmus',
    name: 'Rasmus',
    perk: '+35% обзор · долгий радар',
    color: '#38bdf8',
    visionMult: 1.35,
    radarMult: 2.5,
  },
  donjuan: {
    id: 'donjuan',
    name: 'Don Juan',
    perk: 'Выбивание двери: 65 ур. + стан',
    color: '#ff2e97',
    doorDamage: 65,
    doorStunDuration: 2.8,
  },
};

// Authentic CS2 Loadout Slot Schema (T & CT strictly separated, mutual choices like Deagle/R8, USP-S/P2000, M4A4/M4A1-S, CZ75/Five-SeveN/Tec-9, MP5-SD/MP7)
export const CS2_LOADOUT_SLOTS = {
  T: {
    pistols: [
      { key: 'starter', label: 'Стартовый', defaultId: 'glock18', options: ['glock18'] },
      { key: 'pistol1', label: 'Пистолет 1', defaultId: 'dual_berettas', options: ['dual_berettas', 'p250'] },
      { key: 'pistol2', label: 'Пистолет 2', defaultId: 'p250', options: ['p250', 'dual_berettas'] },
      { key: 'pistol3', label: 'Пистолет 3', defaultId: 'tec9', options: ['tec9', 'cz75'] },
      { key: 'pistol4', label: 'Пистолет 4', defaultId: 'deagle', options: ['deagle', 'r8'] },
    ],
    mid: [
      { key: 'mid1', label: 'ПП 1', defaultId: 'mac10', options: ['mac10', 'bizon'] },
      { key: 'mid2', label: 'ПП 2', defaultId: 'mp7', options: ['mp7', 'mp5sd'] },
      { key: 'mid3', label: 'ПП 3', defaultId: 'ump45', options: ['ump45', 'p90', 'bizon'] },
      { key: 'mid4', label: 'Дробовик', defaultId: 'sawedoff', options: ['sawedoff', 'xm1014', 'nova'] },
      { key: 'mid5', label: 'Тяжёлое', defaultId: 'nova', options: ['nova', 'p90', 'xm1014', 'negev', 'm249'] },
    ],
    rifles: [
      { key: 'rifle1', label: 'Винтовка 1', defaultId: 'galil', options: ['galil'] },
      { key: 'rifle2', label: 'Винтовка 2', defaultId: 'ak47', options: ['ak47'] },
      { key: 'rifle3', label: 'Винтовка 3', defaultId: 'ssg08', options: ['ssg08', 'sg553'] },
      { key: 'rifle4', label: 'Винтовка 4', defaultId: 'sg553', options: ['sg553', 'g3sg1'] },
      { key: 'rifle5', label: 'Снайперская', defaultId: 'awp', options: ['awp', 'g3sg1'] },
    ],
  },
  CT: {
    pistols: [
      { key: 'starter', label: 'Стартовый', defaultId: 'usps', options: ['usps', 'p2000'] },
      { key: 'pistol1', label: 'Пистолет 1', defaultId: 'dual_berettas', options: ['dual_berettas', 'p250'] },
      { key: 'pistol2', label: 'Пистолет 2', defaultId: 'p250', options: ['p250', 'dual_berettas'] },
      { key: 'pistol3', label: 'Пистолет 3', defaultId: 'fiveseven', options: ['fiveseven', 'cz75'] },
      { key: 'pistol4', label: 'Пистолет 4', defaultId: 'deagle', options: ['deagle', 'r8'] },
    ],
    mid: [
      { key: 'mid1', label: 'ПП 1', defaultId: 'mp9', options: ['mp9', 'bizon'] },
      { key: 'mid2', label: 'ПП 2', defaultId: 'mp7', options: ['mp7', 'mp5sd'] },
      { key: 'mid3', label: 'ПП 3', defaultId: 'ump45', options: ['ump45', 'p90', 'bizon'] },
      { key: 'mid4', label: 'Дробовик', defaultId: 'mag7', options: ['mag7', 'xm1014', 'nova'] },
      { key: 'mid5', label: 'Тяжёлое', defaultId: 'nova', options: ['nova', 'p90', 'xm1014', 'negev', 'm249'] },
    ],
    rifles: [
      { key: 'rifle1', label: 'Винтовка 1', defaultId: 'famas', options: ['famas'] },
      { key: 'rifle2', label: 'Винтовка 2', defaultId: 'm4a1s', options: ['m4a1s', 'm4a4'] },
      { key: 'rifle3', label: 'Винтовка 3', defaultId: 'm4a4', options: ['m4a4', 'aug', 'm4a1s'] },
      { key: 'rifle4', label: 'Винтовка 4', defaultId: 'ssg08', options: ['ssg08', 'aug', 'scar20'] },
      { key: 'rifle5', label: 'Снайперская', defaultId: 'awp', options: ['awp', 'scar20'] },
    ],
  },
};

export function createDefaultLoadout() {
  const out = { T: {}, CT: {} };
  for (const side of ['T', 'CT']) {
    for (const group of Object.values(CS2_LOADOUT_SLOTS[side])) {
      for (const slot of group) {
        out[side][slot.key] = slot.defaultId;
      }
    }
  }
  return out;
}

export function normalizeLoadout(raw) {
  const def = createDefaultLoadout();
  if (!raw || typeof raw !== 'object') return def;
  for (const side of ['T', 'CT']) {
    const src = raw[side] || {};
    for (const group of Object.values(CS2_LOADOUT_SLOTS[side])) {
      for (const slot of group) {
        const picked = src[slot.key];
        def[side][slot.key] = slot.options.includes(picked) ? picked : slot.defaultId;
      }
    }
  }
  return def;
}

export function getLoadoutWeaponIds(loadout, side, category = null) {
  const safe = normalizeLoadout(loadout);
  const s = side === 'CT' ? 'CT' : 'T';
  const groups = category ? [CS2_LOADOUT_SLOTS[s][category] || []] : Object.values(CS2_LOADOUT_SLOTS[s]);
  const ids = [];
  const seen = new Set();
  for (const group of groups) {
    for (const slot of group) {
      const id = safe[s][slot.key] || slot.defaultId;
      if (!seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }
  }
  return ids;
}

export const WEAPON_SKINS = [
  { id: 'default', name: 'Factory', primary: null, accent: null, stripe: null },
  { id: 'neon_rider', name: 'Neon Rider', primary: '#1d1135', accent: '#ff2e97', stripe: '#00f5d4' },
  { id: 'asiimov', name: 'Asiimov', primary: '#f1f5f9', accent: '#ff6b00', stripe: '#181c24' },
  { id: 'hyper_beast', name: 'Hyper Beast', primary: '#0f2d38', accent: '#00f5d4', stripe: '#e11d48' },
  { id: 'fade', name: 'Fade', primary: '#f59e0b', accent: '#ec4899', stripe: '#7c3aed' },
  { id: 'printstream', name: 'Printstream', primary: '#f8fafc', accent: '#1e293b', stripe: '#cbd5e1' },
  { id: 'hotline_pink', name: 'Hotline Pink', primary: '#ff2e97', accent: '#ffbe0b', stripe: '#00f5d4' },
];

export const DEFAULT_CROSSHAIR = {
  color: '#00f5d4',
  size: 7,
  gap: 3,
  thickness: 2,
  dot: true,
  dynamic: true,
  outline: true,
};

export const DEFAULT_KEYBINDS = {
  up: 'KeyW',
  down: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  walk: 'ControlLeft',
  reload: 'KeyR',
  interact: 'KeyE',
  drop: 'KeyG',
  grenadeSlot: 'Digit4',
  smoke: 'KeyQ',
  flash: 'KeyT',
  he: 'KeyF',
  fire: 'KeyV',
  decoy: 'KeyC',
  radio: 'KeyZ',
  scoreboard: 'Tab',
};

export const DEFAULT_GAME_SETTINGS = {
  muted: false,
  reducedEffects: false,
  visualMode: 'hotline',
  fogOfWar: true,
  fogSoftness: 0.78,
  wallDepth3d: 0.85,
  screenShake: 0.85,
  spatialAudio: true,
  sfxVolume: 0.85,
  footstepVolume: 0.72,
  showTrajectories: true,
  showDamageReport: true,
  musicEnabled: true,
  musicVolume: 0.28,
  musicTrack: 'auto',
};

export const SOLID_TILE_NAMES = new Set([
  'limestone_wall',
  'dark_stone_wall',
  'stucco_wall',
  'chipped_stucco',
  'adobe_wall',
  'stacked_sandstone',
  'concrete_wall',
  'rock_wall',
  'wall_cap',
  'barred_window',
  'arched_window',
  'wall_vent',
  'wood_panel',
  'sheet_metal',
  'flat_metal',
  'stone_ledge',
  'wood_crate',
  'metal_crate',
  'supply_case',
  'red_barrel',
  'blue_barrel',
  'sandbag_barrier',
  'wood_door_closed',
  'metal_door_closed',
  'clay_pot',
]);
