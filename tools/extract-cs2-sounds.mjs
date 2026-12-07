import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const CSGO_DIR = 'E:/SteamLibrary/steamapps/common/Counter-Strike Global Offensive/game/csgo';
const VPK_DIR_PATH = path.join(CSGO_DIR, 'pak01_dir.vpk');
const HM1_DIR = 'D:/SteamLibrary/steamapps/common/hotline_miami';

const OUT_DIR = path.join(ROOT, 'assets', 'cs2-sounds');
const OUT_HM_DIR = path.join(ROOT, 'assets', 'hm-music');

const DEFAULT_MAX_DUR = 1.6;
const FADE_OUT_SEC = 0.14;

const HM_MUSIC_TRACKS = [
  { id: 'Hydrogen.ogg', title: 'M|O|O|N — Hydrogen', file: 'Hydrogen.ogg' },
  { id: 'Paris2.ogg', title: 'M|O|O|N — Paris', file: 'Paris2.ogg' },
  { id: 'Miami2.ogg', title: 'Jasper Byrne — Miami', file: 'Miami2.ogg' },
  { id: 'Perturbator.ogg', title: 'Perturbator — Vengeance', file: 'Perturbator.ogg' },
  { id: 'Crystals.ogg', title: 'M|O|O|N — Crystals', file: 'Crystals.ogg' },
];

// Values may be a string VPK path or { path, maxDur }
const SOUND_MAP = {
  // Pistols
  glock18: 'sounds/weapons/glock18/glock_01.vsnd_c',
  usps: 'sounds/weapons/usp/usp_01.vsnd_c',
  p2000: 'sounds/weapons/hkp2000/hkp2000_01.vsnd_c',
  p250: 'sounds/weapons/p250/p250_01.vsnd_c',
  dual_berettas: 'sounds/weapons/elite/elites_01.vsnd_c',
  fiveseven: 'sounds/weapons/fiveseven/fiveseven_01.vsnd_c',
  tec9: 'sounds/weapons/tec9/tec9_02.vsnd_c',
  cz75: 'sounds/weapons/cz75a/cz75_01.vsnd_c',
  deagle: 'sounds/weapons/deagle/deagle_01.vsnd_c',
  r8: 'sounds/weapons/revolver/revolver-1_01.vsnd_c',

  // Mid-Tier (SMGs, Shotguns, LMGs)
  mac10: 'sounds/weapons/mac10/mac10_01.vsnd_c',
  mp9: 'sounds/weapons/mp9/mp9_01.vsnd_c',
  mp7: 'sounds/weapons/mp7/mp7_01.vsnd_c',
  mp5sd: 'sounds/weapons/mp5/mp5_01.vsnd_c',
  ump45: 'sounds/weapons/ump45/ump45_02.vsnd_c',
  p90: 'sounds/weapons/p90/p90_01.vsnd_c',
  bizon: 'sounds/weapons/bizon/bizon_01.vsnd_c',
  nova: 'sounds/weapons/nova/nova-1.vsnd_c',
  xm1014: 'sounds/weapons/xm1014/xm1014-1.vsnd_c',
  mag7: 'sounds/weapons/mag7/mag7_01.vsnd_c',
  sawedoff: 'sounds/weapons/sawedoff/sawedoff-1.vsnd_c',
  m249: 'sounds/weapons/m249/m249_01.vsnd_c',
  negev: 'sounds/weapons/negev/negev_01.vsnd_c',

  // Rifles & Snipers
  galil: 'sounds/weapons/galilar/galil_01.vsnd_c',
  famas: 'sounds/weapons/famas/famas_01.vsnd_c',
  ak47: 'sounds/weapons/ak47/ak47_01.vsnd_c',
  m4a4: 'sounds/weapons/m4a1/m4a1_us_01.vsnd_c',
  m4a1s: 'sounds/weapons/m4a1/m4a1_silencer_01.vsnd_c',
  ssg08: 'sounds/weapons/ssg08/ssg08_01.vsnd_c',
  sg553: 'sounds/weapons/sg556/sg556_01.vsnd_c',
  aug: 'sounds/weapons/aug/aug_01.vsnd_c',
  awp: 'sounds/weapons/awp/awp_01.vsnd_c',
  g3sg1: 'sounds/weapons/g3sg1/g3sg1_01.vsnd_c',
  scar20: 'sounds/weapons/scar20/scar20_01.vsnd_c',

  // Melee & Special
  zeus: 'sounds/weapons/taser/taser_shoot.vsnd_c',
  knife_slash: 'sounds/weapons/knife/knife_swish_light_01.vsnd_c',
  knife_hit: 'sounds/weapons/knife/knife_hit1.vsnd_c',
  knife_heavy_hit: 'sounds/weapons/knife/heavy_hit_flesh_01.vsnd_c',
  zoom_in: { path: 'sounds/weapons/awp/zoom.vsnd_c', maxDur: 0.5 },
  zoom_out: { path: 'sounds/weapons/awp/awp_zoom_out.vsnd_c', maxDur: 0.5 },

  // Surface Footsteps (3 authentic CS2 variations per surface!) & Interactive World SFX
  step_sand: { path: 'sounds/player/footsteps/sand_01.vsnd_c', maxDur: 0.36 },
  step_sand_2: { path: 'sounds/player/footsteps/sand_02.vsnd_c', maxDur: 0.36 },
  step_sand_3: { path: 'sounds/player/footsteps/sand_03.vsnd_c', maxDur: 0.36 },
  step_tile: { path: 'sounds/player/footsteps/tile_01.vsnd_c', maxDur: 0.36 },
  step_tile_2: { path: 'sounds/player/footsteps/tile_02.vsnd_c', maxDur: 0.36 },
  step_tile_3: { path: 'sounds/player/footsteps/tile_03.vsnd_c', maxDur: 0.36 },
  step_wood: { path: 'sounds/player/footsteps/wood_01.vsnd_c', maxDur: 0.36 },
  step_wood_2: { path: 'sounds/player/footsteps/wood_02.vsnd_c', maxDur: 0.36 },
  step_wood_3: { path: 'sounds/player/footsteps/wood_03.vsnd_c', maxDur: 0.36 },
  step_concrete: { path: 'sounds/player/footsteps/concrete_ct_01.vsnd_c', maxDur: 0.36 },
  step_concrete_2: { path: 'sounds/player/footsteps/concrete_ct_02.vsnd_c', maxDur: 0.36 },
  step_concrete_3: { path: 'sounds/player/footsteps/concrete_ct_03.vsnd_c', maxDur: 0.36 },
  step_metal: { path: 'sounds/player/footsteps/metal_solid_35.vsnd_c', maxDur: 0.36 },
  step_metal_2: { path: 'sounds/player/footsteps/metal_solid_36.vsnd_c', maxDur: 0.36 },
  step_metal_3: { path: 'sounds/player/footsteps/metal_solid_37.vsnd_c', maxDur: 0.36 },
  grenade_bounce: { path: 'sounds/physics/weapons/weapon_flashbang_impact_01.vsnd_c', maxDur: 0.45 },
  usps_unsil: 'sounds/weapons/usp/usp_unsilenced_01.vsnd_c',
  silencer_toggle: { path: 'sounds/weapons/m4a1/m4a1_silencer_screw_on_start.vsnd_c', maxDur: 0.45 },
  glass_break: { path: 'sounds/physics/glass/glass_largesheet_break1.vsnd_c', maxDur: 1.2 },
  door_open: { path: 'sounds/doors/door_metal_thin_open1.vsnd_c', maxDur: 1.0 },
  door_wood: { path: 'sounds/doors/door_wood_full_close_01.vsnd_c', maxDur: 0.9 },
  vent_break: { path: 'sounds/physics/metal/metal_box_break1.vsnd_c', maxDur: 1.1 },

  // Grenades
  grenade_throw: 'sounds/weapons/hegrenade/grenade_throw.vsnd_c',
  he_explode: 'sounds/weapons/hegrenade/hegrenade_detonate_02.vsnd_c',
  flash_explode: 'sounds/weapons/flashbang/flashbang_explode1.vsnd_c',
  smoke_emit: 'sounds/weapons/smokegrenade/smoke_emit.vsnd_c',
  molotov_explode: 'sounds/weapons/molotov/molotov_detonate_1.vsnd_c',
  inc_explode: 'sounds/weapons/incgrenade/inc_grenade_detonate_1.vsnd_c',

  // C4 & Gameplay SFX
  c4_beep: 'sounds/weapons/c4/c4_beep2.vsnd_c',
  c4_plant: 'sounds/weapons/c4/c4_plant.vsnd_c',
  c4_defuse_start: 'sounds/weapons/c4/c4_disarmstart.vsnd_c',
  c4_defuse_finish: 'sounds/weapons/c4/c4_disarmfinish.vsnd_c',
  c4_explode: { path: 'sounds/weapons/c4/c4_explode1.vsnd_c', maxDur: 3.0 },
  clipempty_rifle: 'sounds/weapons/clipempty_rifle.vsnd_c',
  clipempty_pistol: 'sounds/weapons/clipempty_pistol.vsnd_c',
  reload_bolt: 'sounds/weapons/ak47/ak47_boltpull.vsnd_c',
  hit_headshot: 'sounds/player/headshot_armor_01.vsnd_c',
  hit_kevlar: 'sounds/player/kevlar_01.vsnd_c',
  buy_pickup: 'sounds/items/pickup_weapon_01.vsnd_c',

  // Per-class CS2 Weapon Reload Sequences
  reload_ak_out: { path: 'sounds/weapons/ak47/ak47_clipout_01.vsnd_c', maxDur: 1.8 },
  reload_ak_in: { path: 'sounds/weapons/galilar/galil_clipin.vsnd_c', maxDur: 1.8 },
  reload_ak_bolt: { path: 'sounds/weapons/ak47/ak47_boltpull.vsnd_c', maxDur: 1.8 },

  reload_m4_out: { path: 'sounds/weapons/m4a1/m4a1_clipout.vsnd_c', maxDur: 1.8 },
  reload_m4_in: { path: 'sounds/weapons/m4a1/m4a1_clipin.vsnd_c', maxDur: 1.8 },
  reload_m4_bolt: { path: 'sounds/weapons/m4a1/m4a1_boltforward.vsnd_c', maxDur: 1.8 },

  reload_awp_out: { path: 'sounds/weapons/awp/awp_clipout.vsnd_c', maxDur: 1.8 },
  reload_awp_in: { path: 'sounds/weapons/awp/awp_clipin.vsnd_c', maxDur: 1.8 },
  reload_awp_boltback: { path: 'sounds/weapons/awp/awp_boltback.vsnd_c', maxDur: 1.8 },
  reload_awp_boltforward: { path: 'sounds/weapons/awp/awp_boltforward.vsnd_c', maxDur: 1.8 },

  reload_pistol_out: { path: 'sounds/weapons/glock18/glock_clipout.vsnd_c', maxDur: 1.8 },
  reload_pistol_in: { path: 'sounds/weapons/glock18/glock_clipin.vsnd_c', maxDur: 1.8 },
  reload_pistol_slide: { path: 'sounds/weapons/glock18/glock_slideback.vsnd_c', maxDur: 1.8 },

  reload_deagle_out: { path: 'sounds/weapons/deagle/de_clipout.vsnd_c', maxDur: 1.8 },
  reload_deagle_in: { path: 'sounds/weapons/deagle/de_clipin.vsnd_c', maxDur: 1.8 },
  reload_deagle_slide: { path: 'sounds/weapons/deagle/de_slideback.vsnd_c', maxDur: 1.8 },

  reload_smg_out: { path: 'sounds/weapons/mp9/mp9_clipout.vsnd_c', maxDur: 1.8 },
  reload_smg_in: { path: 'sounds/weapons/mp9/mp9_clipin.vsnd_c', maxDur: 1.8 },
  reload_smg_bolt: { path: 'sounds/weapons/mp9/mp9_boltforward.vsnd_c', maxDur: 1.8 },

  reload_shotgun_shell: { path: 'sounds/weapons/nova/nova_insertshell_01.vsnd_c', maxDur: 1.2 },
  reload_shotgun_pump: { path: 'sounds/weapons/nova/nova_pump.vsnd_c', maxDur: 1.2 },

  reload_lmg_out: { path: 'sounds/weapons/m249/m249_boxout.vsnd_c', maxDur: 1.8 },
  reload_lmg_in: { path: 'sounds/weapons/m249/m249_boxin.vsnd_c', maxDur: 1.8 },
  reload_lmg_bolt: { path: 'sounds/weapons/m249/m249_pump.vsnd_c', maxDur: 1.8 },

  // Classic CS2 Announcer VO
  vo_bomb_planted: { path: 'sounds/vo/announcer/cs2_classic/bombpl.vsnd_c', maxDur: 5.0 },
  vo_bomb_defused: { path: 'sounds/vo/announcer/cs2_classic/bombdef.vsnd_c', maxDur: 5.0 },
  vo_ct_win: { path: 'sounds/vo/announcer/cs2_classic/ctwin.vsnd_c', maxDur: 5.0 },
  vo_t_win: { path: 'sounds/vo/announcer/cs2_classic/terwin.vsnd_c', maxDur: 5.0 },
  vo_hostage_rescued: { path: 'sounds/vo/announcer/cs2_classic/rescued.vsnd_c', maxDur: 5.0 },
  vo_round_draw: { path: 'sounds/vo/announcer/cs2_classic/rounddraw.vsnd_c', maxDur: 5.0 },
  vo_radio_click: { path: 'sounds/vo/announcer/cs2_classic/radio_cutoff_01.vsnd_c', maxDur: 0.24 },

  // Agent Tactical Radio Callouts
  vo_throw_flash: { path: 'sounds/vo/agents/seal/ct_flashbang01.vsnd_c', maxDur: 3.5 },
  vo_throw_he: { path: 'sounds/vo/agents/seal/ct_grenade01.vsnd_c', maxDur: 3.5 },
  vo_throw_smoke: { path: 'sounds/vo/agents/seal/ct_smoke01.vsnd_c', maxDur: 3.5 },
  vo_throw_molotov: { path: 'sounds/vo/agents/seal/ct_molotov01.vsnd_c', maxDur: 3.5 },
  vo_defusing: { path: 'sounds/vo/agents/seal/defusingbomb01.vsnd_c', maxDur: 3.5 },
  vo_planting: { path: 'sounds/vo/agents/phoenix/plantingbomb01.vsnd_c', maxDur: 3.5 },
  vo_enemy_down: { path: 'sounds/vo/agents/seal/enemydown01.vsnd_c', maxDur: 3.0 },
  vo_affirmative: { path: 'sounds/vo/agents/seal/affirmative01.vsnd_c', maxDur: 2.5 },
  vo_follow_me: { path: 'sounds/vo/agents/seal/radio_followme01.vsnd_c', maxDur: 2.5 },
  vo_lets_go: { path: 'sounds/vo/agents/seal/radio_letsgo01.vsnd_c', maxDur: 2.5 },
  vo_enemy_spotted: { path: 'sounds/vo/agents/seal/radio_enemyspotted01.vsnd_c', maxDur: 2.5 },
  vo_site_clear: { path: 'sounds/vo/agents/seal/bombsiteclear01.vsnd_c', maxDur: 2.5 },
  vo_need_backup: { path: 'sounds/vo/agents/seal/radio_needbackup01.vsnd_c', maxDur: 2.5 },

  // CS2 Official Hotline Miami Music Kit Stingers (MP3)
  music_hm_startaction: { path: 'sounds/music/hotlinemiami_01/startaction_01.vsnd_c', maxDur: 0 },
  music_hm_bombplanted: { path: 'sounds/music/hotlinemiami_01/bombplanted.vsnd_c', maxDur: 0 },
  music_hm_tensec: { path: 'sounds/music/hotlinemiami_01/bombtenseccount.vsnd_c', maxDur: 0 },
  music_hm_wonround: { path: 'sounds/music/hotlinemiami_01/wonround.vsnd_c', maxDur: 0 },
  music_hm_lostround: { path: 'sounds/music/hotlinemiami_01/lostround.vsnd_c', maxDur: 0 },
};

function parseVpkDirectory(vpkDirPath) {
  const buf = fs.readFileSync(vpkDirPath);
  const sig = buf.readUInt32LE(0);
  if (sig !== 0x55aa1234) {
    throw new Error(`Invalid VPK signature: 0x${sig.toString(16)}`);
  }
  const ver = buf.readUInt32LE(4);
  const treeSize = buf.readUInt32LE(8);
  let pos = ver === 2 ? 28 : 12;
  const end = pos + treeSize;

  function readStr() {
    const start = pos;
    while (pos < end && buf[pos] !== 0) pos += 1;
    const out = buf.toString('utf8', start, pos);
    pos += 1;
    return out;
  }

  const index = new Map();
  while (pos < end) {
    const ext = readStr();
    if (!ext) break;
    while (pos < end) {
      const dir = readStr();
      if (!dir) break;
      while (pos < end) {
        const name = readStr();
        if (!name) break;
        pos += 4;
        const preloadLen = buf.readUInt16LE(pos); pos += 2;
        const archIdx = buf.readUInt16LE(pos); pos += 2;
        const entryOff = buf.readUInt32LE(pos); pos += 4;
        const entryLen = buf.readUInt32LE(pos); pos += 4;
        pos += 2;
        const preloadOffset = pos;
        pos += preloadLen;

        if (ext === 'vsnd_c') {
          index.set(`${dir}/${name}.${ext}`, {
            archIdx,
            entryOff,
            entryLen,
            preload: preloadLen > 0 ? buf.subarray(preloadOffset, preloadOffset + preloadLen) : null,
            treeSize,
          });
        }
      }
    }
  }
  return index;
}

function readVpkEntryBytes(entry) {
  const chunkBuf = entry.entryLen > 0 ? Buffer.alloc(entry.entryLen) : Buffer.alloc(0);
  if (entry.entryLen > 0) {
    const pakPath = entry.archIdx === 0x7fff
      ? VPK_DIR_PATH
      : path.join(CSGO_DIR, `pak01_${String(entry.archIdx).padStart(3, '0')}.vpk`);
    const fd = fs.openSync(pakPath, 'r');
    fs.readSync(fd, chunkBuf, 0, entry.entryLen, entry.archIdx === 0x7fff ? 28 + entry.treeSize + entry.entryOff : entry.entryOff);
    fs.closeSync(fd);
  }
  return entry.preload ? Buffer.concat([entry.preload, chunkBuf]) : chunkBuf;
}

function parseDataBlockHeader(rawBuf, resSize) {
  if (resSize < 24 || rawBuf.length < 24) return null;
  const blockOff = rawBuf.readUInt32LE(8);
  const blockCnt = rawBuf.readUInt32LE(12);
  for (let i = 0; i < blockCnt; i += 1) {
    const bo = 8 + blockOff + i * 12;
    if (bo + 12 > resSize) break;
    if (rawBuf.subarray(bo, bo + 4).toString('ascii') === 'DATA') {
      const doff = bo + 4 + rawBuf.readUInt32LE(bo + 4);
      const dsz = rawBuf.readUInt32LE(bo + 8);
      if (doff + 16 <= resSize && dsz >= 16) {
        return {
          u0: rawBuf.readUInt32LE(doff),
          u1: rawBuf.readUInt32LE(doff + 4),
          sampleCount: rawBuf.readUInt32LE(doff + 8),
        };
      }
    }
  }
  return null;
}

function parseVsndAudio(rawBuf, maxDurationSec = DEFAULT_MAX_DUR) {
  const resSize = rawBuf.readUInt32LE(0);
  if (resSize <= 16 || resSize >= rawBuf.length) {
    throw new Error(`Unexpected vsnd_c resource size ${resSize} / ${rawBuf.length}`);
  }
  const headerBuf = rawBuf.subarray(0, resSize);
  const streamBuf = rawBuf.subarray(resSize);

  const isMp3Sync =
    (streamBuf.length >= 2 && streamBuf[0] === 0xff && (streamBuf[1] & 0xe0) === 0xe0) ||
    (streamBuf.length >= 3 && streamBuf.subarray(0, 3).toString('ascii') === 'ID3');
  if (headerBuf.includes('MP3') || isMp3Sync) {
    return { format: 'mp3', raw: streamBuf };
  }
  for (const badFmt of ['ADPCM', 'OPUS']) {
    if (headerBuf.includes(badFmt)) {
      throw new Error(`Unsupported non-PCM format ${badFmt}`);
    }
  }

  let sampleRate = 44100;
  let channels = 2;
  let bitsPerSample = 16;

  const dataInfo = parseDataBlockHeader(rawBuf, resSize);
  if (dataInfo && dataInfo.u1 === 0xffffffff && dataInfo.sampleCount > 0) {
    const srCand = dataInfo.u0 & 0xffff;
    if (srCand === 22050 || srCand === 44100 || srCand === 48000 || srCand === 11025) {
      sampleRate = srCand;
    }
    const bytesPerFrame = Math.round(streamBuf.length / dataInfo.sampleCount);
    if (bytesPerFrame === 1) {
      bitsPerSample = 8;
      channels = 1;
    } else if (bytesPerFrame === 2) {
      bitsPerSample = 16;
      channels = 1;
    } else if (bytesPerFrame === 4) {
      bitsPerSample = 16;
      channels = 2;
    }
  } else {
    for (let i = 16; i + 4 <= headerBuf.length; i += 1) {
      const v = headerBuf.readUInt32LE(i);
      if (v === 44100 || v === 48000 || v === 22050) sampleRate = v;
      if (v > 0 && v * 2 === streamBuf.length) channels = 1;
      else if (v > 0 && v * 4 === streamBuf.length) channels = 2;
    }
  }

  // Convert unsigned 8-bit PCM to signed 16-bit PCM for reliable Web Audio decode everywhere
  let pcm;
  if (bitsPerSample === 8) {
    pcm = Buffer.alloc(streamBuf.length * 2);
    for (let i = 0; i < streamBuf.length; i += 1) {
      const s16 = (streamBuf[i] - 128) * 256;
      pcm.writeInt16LE(Math.max(-32768, Math.min(32767, s16)), i * 2);
    }
  } else {
    const blockAlign = channels * 2;
    pcm = streamBuf.subarray(0, Math.floor(streamBuf.length / blockAlign) * blockAlign);
  }

  const blockAlign = channels * 2;
  if (maxDurationSec > 0) {
    const maxBytes = Math.floor(sampleRate * maxDurationSec) * blockAlign;
    if (pcm.length > maxBytes) {
      pcm = Buffer.from(pcm.subarray(0, maxBytes));
      const fadeFrames = Math.floor(sampleRate * FADE_OUT_SEC);
      const totalFrames = pcm.length / blockAlign;
      const startFrame = Math.max(0, totalFrames - fadeFrames);
      for (let f = startFrame; f < totalFrames; f += 1) {
        const gain = 1 - (f - startFrame) / Math.max(1, fadeFrames);
        for (let c = 0; c < channels; c += 1) {
          const byteIdx = f * blockAlign + c * 2;
          const s = pcm.readInt16LE(byteIdx);
          pcm.writeInt16LE(Math.round(s * gain), byteIdx);
        }
      }
    }
  }

  return { format: 'wav', sampleRate, channels, pcm };
}

function buildWavBuffer({ sampleRate, channels, pcm }) {
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * channels * 2;
  const blockAlign = channels * 2;

  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]);
}

async function copyHmSoundtrack() {
  await fsp.mkdir(OUT_HM_DIR, { recursive: true });
  const copied = [];
  for (const t of HM_MUSIC_TRACKS) {
    const src = path.join(HM1_DIR, t.file);
    if (!fs.existsSync(src)) {
      console.warn(`HM track missing (skip): ${src}`);
      continue;
    }
    const dest = path.join(OUT_HM_DIR, t.file);
    await fsp.copyFile(src, dest);
    copied.push(t);
  }
  await fsp.writeFile(path.join(OUT_HM_DIR, 'tracks.json'), JSON.stringify(copied, null, 2));
  console.log(`Copied ${copied.length} Hotline Miami 1 soundtrack tracks to ${OUT_HM_DIR}`);
}

async function main() {
  if (!fs.existsSync(VPK_DIR_PATH)) {
    throw new Error(`CS2 pak01_dir.vpk not found at ${VPK_DIR_PATH}`);
  }

  await fsp.mkdir(OUT_DIR, { recursive: true });
  const index = parseVpkDirectory(VPK_DIR_PATH);
  const manifest = {};
  let totalBytes = 0;

  for (const [id, spec] of Object.entries(SOUND_MAP)) {
    const vpkPath = typeof spec === 'string' ? spec : spec.path;
    const maxDur = typeof spec === 'string' ? DEFAULT_MAX_DUR : spec.maxDur;
    const entry = index.get(vpkPath);
    if (!entry) {
      throw new Error(`Missing CS2 VPK entry: ${vpkPath}`);
    }
    const raw = readVpkEntryBytes(entry);
    const audio = parseVsndAudio(raw, maxDur);
    const ext = audio.format === 'mp3' ? 'mp3' : 'wav';
    const outPayload = audio.format === 'mp3' ? audio.raw : buildWavBuffer(audio);
    const outFile = path.join(OUT_DIR, `${id}.${ext}`);
    await fsp.writeFile(outFile, outPayload);
    manifest[id] = {
      file: `${id}.${ext}`,
      format: audio.format,
      source: vpkPath,
      sampleRate: audio.sampleRate || 44100,
      channels: audio.channels || 2,
      bytes: outPayload.length,
    };
    totalBytes += outPayload.length;
  }

  await fsp.writeFile(
    path.join(OUT_DIR, 'manifest.json'),
    JSON.stringify(manifest, null, 2)
  );

  console.log(
    `Extracted ${Object.keys(manifest).length} CS2 sounds (${(totalBytes / (1024 * 1024)).toFixed(2)} MB) to ${OUT_DIR}`
  );

  await copyHmSoundtrack();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
