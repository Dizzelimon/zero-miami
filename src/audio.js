import { raycastWalls } from './sim/geometry.js';

const RELOAD_PROFILE_MAP = {
  ak47: 'ak',
  galil: 'ak',
  m4a4: 'm4',
  m4a1s: 'm4',
  famas: 'm4',
  aug: 'm4',
  sg553: 'm4',
  awp: 'sniper',
  ssg08: 'sniper',
  g3sg1: 'sniper',
  scar20: 'sniper',
  deagle: 'deagle',
  r8: 'deagle',
  mac10: 'smg',
  mp9: 'smg',
  mp7: 'smg',
  mp5sd: 'smg',
  ump45: 'smg',
  p90: 'smg',
  bizon: 'smg',
  nova: 'shotgun',
  xm1014: 'shotgun',
  mag7: 'lmg',
  sawedoff: 'shotgun',
  m249: 'lmg',
  negev: 'lmg',
};

function getReloadProfile(weaponId) {
  return RELOAD_PROFILE_MAP[weaponId] || 'pistol';
}

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.buffers = new Map();
    this.loadingStarted = false;
    this.listenerX = 0;
    this.listenerY = 0;
    this.listenerLayer = 0;
    this.listenerMap = null;
    this.listenerDynWorld = null;
    this.spatialAudio = true;
    this.sfxVolume = 0.85;
    this.footstepVolume = 0.72;
    this.lastStepAtByActor = new Map();
    this.stepVariantIdx = 0;
    this.activePlayerReloadSources = [];
    this.activeStinger = null;
    this.activeStingerGain = null;

    // Single exclusive Hotline Miami synthwave player with Web Audio low-pass bus + AnalyserNode
    this.musicAudio = null;
    this.musicSourceNode = null;
    this.musicFilterNode = null;
    this.musicGainNode = null;
    this.musicAnalyser = null;
    this.musicFreqData = null;
    this.musicEnabled = true;
    this.musicVolume = 0.28;
    this.musicTrack = 'auto';
    this.activeMusicFile = null;
    this.musicMuffled = true;
    this.duckUntil = 0;
    this.playerSide = 'T';
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.muted) {
      this.stopActiveStinger();
      this.cancelPlayerReload();
    }
    this.refreshMusicState();
  }

  setListener(x, y, layer = 0, map = null, dynWorld = null) {
    this.listenerX = x;
    this.listenerY = y;
    this.listenerLayer = layer || 0;
    this.listenerMap = map;
    this.listenerDynWorld = dynWorld;
  }

  syncAudioSettings(settings) {
    if (!settings) return;
    if (typeof settings.spatialAudio === 'boolean') this.spatialAudio = settings.spatialAudio;
    if (typeof settings.sfxVolume === 'number') this.sfxVolume = Math.max(0, Math.min(1, settings.sfxVolume));
    if (typeof settings.footstepVolume === 'number') this.footstepVolume = Math.max(0, Math.min(1, settings.footstepVolume));
  }

  setPlayerSide(side) {
    this.playerSide = side === 'CT' ? 'CT' : 'T';
  }

  // Hotline Miami signature: muffled low-pass synth during menu/buy/pause, crisp wide synth during combat
  setMusicContext(phase, paused) {
    const muffled = paused || phase === 'title' || phase === 'buy' || phase === 'round_end' || phase === 'match_end';
    if (muffled !== this.musicMuffled) {
      this.musicMuffled = muffled;
      this.applyMusicFilterAndGain();
    }
  }

  unlock() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx && !this.loadingStarted) {
      this.loadingStarted = true;
      this.preloadCs2Sounds().catch(() => {});
    }
    this.refreshMusicState();
  }

  async preloadCs2Sounds() {
    const res = await fetch('assets/cs2-sounds/manifest.json');
    if (!res.ok) return;
    const manifest = await res.json();
    const entries = Object.entries(manifest);

    await Promise.all(
      entries.map(async ([id, meta]) => {
        try {
          const soundRes = await fetch(`assets/cs2-sounds/${meta.file}`);
          if (!soundRes.ok) return;
          const arr = await soundRes.arrayBuffer();
          const audioBuf = await this.ctx.decodeAudioData(arr);
          this.buffers.set(id, audioBuf);
        } catch {
          // Graceful DSP fallback
        }
      })
    );
  }

  ensureCtx() {
    if (this.muted) return null;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  playBuffer(id, { volume = 0.5, x = null, y = null, layer = null, maxDist = 900, delay = 0, trackReload = false, playbackRate = 1.0, ignoreSfxScale = false } = {}) {
    const ctx = this.ensureCtx();
    if (!ctx) return false;
    const buf = this.buffers.get(id);
    if (!buf) return false;

    let gainVal = volume * (ignoreSfxScale ? 1.0 : this.sfxVolume);
    let panVal = 0;
    let muffleHz = 0;

    if (x !== null && y !== null) {
      const dx = x - this.listenerX;
      const dy = y - this.listenerY;
      const dist = Math.hypot(dx, dy);
      if (dist > maxDist) return true;
      const att = Math.max(0.06, Math.pow(1 - dist / maxDist, 1.35));
      gainVal *= att;

      if (this.spatialAudio) {
        panVal = Math.max(-0.88, Math.min(0.88, dx / 420));
        if (layer !== null && layer !== this.listenerLayer) {
          muffleHz = 720;
          gainVal *= 0.52;
        } else if (this.listenerMap && dist > 48) {
          const wallHit = raycastWalls(
            this.listenerMap,
            this.listenerX,
            this.listenerY,
            x,
            y,
            10,
            this.listenerLayer,
            this.listenerDynWorld,
            { opaqueOnly: true }
          );
          if (wallHit.hit) {
            muffleHz = 1480;
            gainVal *= 0.72;
          }
        }
      }
    }

    if (gainVal <= 0.003) return true;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    if (playbackRate !== 1.0) {
      src.playbackRate.setValueAtTime(playbackRate, ctx.currentTime);
    }

    let tail = src;
    if (muffleHz > 0) {
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(muffleHz, ctx.currentTime);
      tail.connect(filt);
      tail = filt;
    }

    const g = ctx.createGain();
    const startAt = ctx.currentTime + Math.max(0, delay);
    g.gain.setValueAtTime(gainVal, startAt);
    tail.connect(g);
    tail = g;

    if (this.spatialAudio && Math.abs(panVal) > 0.02 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(panVal, startAt);
      tail.connect(panner);
      tail = panner;
    }

    tail.connect(ctx.destination);
    src.start(startAt);

    if (trackReload) {
      this.activePlayerReloadSources.push(src);
      src.onended = () => {
        const idx = this.activePlayerReloadSources.indexOf(src);
        if (idx >= 0) this.activePlayerReloadSources.splice(idx, 1);
      };
    }
    return true;
  }

  playFlashTinnitus(duration = 2.0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = Math.max(0.8, Math.min(3.0, duration));
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(3450, now);
    osc.frequency.exponentialRampToValueAtTime(3100, now + dur);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.08 * this.sfxVolume, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0005, now + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playVhsRewind() {
    this.playTone({ freqStart: 1200, freqEnd: 260, duration: 0.14, type: 'sawtooth', gain: 0.08 * this.sfxVolume });
    this.playTone({ freqStart: 320, freqEnd: 1150, duration: 0.12, type: 'triangle', gain: 0.06 * this.sfxVolume, delay: 0.11 });
  }

  // Exclusive stinger channel — NEVER lets two stingers stack on top of each other!
  stopActiveStinger() {
    if (this.activeStinger) {
      try {
        if (this.activeStingerGain && this.ctx) {
          this.activeStingerGain.gain.cancelScheduledValues(this.ctx.currentTime);
          this.activeStingerGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
        }
        this.activeStinger.stop();
      } catch {
        // Ignore stopped node
      }
      this.activeStinger = null;
      this.activeStingerGain = null;
    }
  }

  playExclusiveStinger(id, { volume = 0.28, delay = 0, maxDurationSec = 2.6 } = {}) {
    if (this.muted || !this.musicEnabled) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const buf = this.buffers.get(id);
    if (!buf) return;

    this.stopActiveStinger();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    const startAt = ctx.currentTime + Math.max(0, delay);
    const playLen = Math.min(buf.duration, maxDurationSec);
    const fadeStart = startAt + Math.max(0.2, playLen - 0.55);

    g.gain.setValueAtTime(volume, startAt);
    g.gain.setValueAtTime(volume, fadeStart);
    g.gain.exponentialRampToValueAtTime(0.0008, startAt + playLen);

    src.connect(g);
    g.connect(ctx.destination);
    src.start(startAt);
    src.stop(startAt + playLen + 0.04);

    this.activeStinger = src;
    this.activeStingerGain = g;
    src.onended = () => {
      if (this.activeStinger === src) {
        this.activeStinger = null;
        this.activeStingerGain = null;
      }
    };
  }

  // Visceral Hotline Miami sub-bass impact thud on kills/headshots
  playKillPunch(headshot = false) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = headshot ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(headshot ? 140 : 105, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.095);
    g.gain.setValueAtTime(headshot ? 0.26 : 0.19, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  cancelPlayerReload() {
    for (const src of this.activePlayerReloadSources) {
      try {
        src.stop();
      } catch {
        // Ignore already finished sources
      }
    }
    this.activePlayerReloadSources.length = 0;
  }

  playReloadSequence(weaponId, reloadTime = 2.0, { isPlayer = false, x = null, y = null } = {}) {
    const profile = getReloadProfile(weaponId);
    const dur = Math.max(1.0, reloadTime || 2.0);
    const baseOpts = {
      volume: isPlayer ? 0.52 : 0.24,
      x: isPlayer ? null : x,
      y: isPlayer ? null : y,
      maxDist: 560,
      trackReload: isPlayer,
    };
    if (isPlayer) {
      this.cancelPlayerReload();
    }

    if (profile === 'shotgun') {
      this.playBuffer('reload_shotgun_shell', { ...baseOpts, delay: 0.08 });
      this.playBuffer('reload_shotgun_shell', { ...baseOpts, delay: dur * 0.36 });
      if (dur >= 1.8) {
        this.playBuffer('reload_shotgun_shell', { ...baseOpts, delay: dur * 0.62 });
      }
      this.playBuffer('reload_shotgun_pump', { ...baseOpts, delay: dur * 0.82 });
      return;
    }

    const stages = {
      ak: ['reload_ak_out', 'reload_ak_in', 'reload_ak_bolt'],
      m4: ['reload_m4_out', 'reload_m4_in', 'reload_m4_bolt'],
      sniper: ['reload_awp_out', 'reload_awp_in', 'reload_awp_boltback'],
      deagle: ['reload_deagle_out', 'reload_deagle_in', 'reload_deagle_slide'],
      smg: ['reload_smg_out', 'reload_smg_in', 'reload_smg_bolt'],
      lmg: ['reload_lmg_out', 'reload_lmg_in', 'reload_lmg_bolt'],
      pistol: ['reload_pistol_out', 'reload_pistol_in', 'reload_pistol_slide'],
    }[profile];

    this.playBuffer(stages[0], { ...baseOpts, delay: 0.03 });
    this.playBuffer(stages[1], { ...baseOpts, delay: dur * 0.44 });
    this.playBuffer(stages[2], { ...baseOpts, delay: dur * 0.78 });
  }

  duckMusic(durationSec = 2.0) {
    this.duckUntil = Math.max(this.duckUntil, performance.now() + durationSec * 1000);
    this.applyMusicFilterAndGain();
    setTimeout(() => this.applyMusicFilterAndGain(), durationSec * 1000 + 80);
  }

  syncMusicSettings(settings, mapDefaultTrack) {
    this.musicEnabled = settings?.musicEnabled !== false;
    this.musicVolume = typeof settings?.musicVolume === 'number' ? settings.musicVolume : 0.28;
    const requested = settings?.musicTrack && settings.musicTrack !== 'auto'
      ? settings.musicTrack
      : (mapDefaultTrack || 'Hydrogen.ogg');
    this.musicTrack = requested;
    if (!this.musicEnabled) {
      this.stopActiveStinger();
    }
    this.refreshMusicState();
  }

  connectMusicWebAudioBus() {
    if (!this.ctx || !this.musicAudio || this.musicSourceNode) return;
    try {
      this.musicSourceNode = this.ctx.createMediaElementSource(this.musicAudio);
      this.musicFilterNode = this.ctx.createBiquadFilter();
      this.musicFilterNode.type = 'lowpass';
      this.musicFilterNode.Q.value = 1.2;
      this.musicGainNode = this.ctx.createGain();
      this.musicAnalyser = this.ctx.createAnalyser();
      this.musicAnalyser.fftSize = 128;
      this.musicAnalyser.smoothingTimeConstant = 0.72;
      this.musicFreqData = new Uint8Array(this.musicAnalyser.frequencyBinCount);

      this.musicSourceNode.connect(this.musicFilterNode);
      this.musicFilterNode.connect(this.musicGainNode);
      this.musicGainNode.connect(this.musicAnalyser);
      this.musicAnalyser.connect(this.ctx.destination);
      this.musicAudio.volume = 1.0;
    } catch {
      this.musicSourceNode = null;
    }
  }

  getBassLevel() {
    if (!this.musicAnalyser || !this.musicFreqData || this.muted || !this.musicEnabled) return 0;
    if (!this.musicAudio || this.musicAudio.paused) return 0;
    this.musicAnalyser.getByteFrequencyData(this.musicFreqData);
    let sum = 0;
    for (let i = 0; i < 6; i += 1) sum += this.musicFreqData[i];
    return Math.min(1, sum / (6 * 220));
  }

  applyMusicFilterAndGain() {
    const isDucked = performance.now() < this.duckUntil;
    const baseVol = Math.max(0, Math.min(1, this.musicVolume));
    const targetVol = baseVol * (this.musicMuffled ? 0.56 : 1.0) * (isDucked ? 0.30 : 1.0);

    if (this.musicFilterNode && this.musicGainNode && this.ctx) {
      const now = this.ctx.currentTime;
      const targetFreq = this.musicMuffled ? 580 : 18500;
      this.musicFilterNode.frequency.setTargetAtTime(targetFreq, now, 0.09);
      this.musicGainNode.gain.setTargetAtTime(targetVol, now, 0.07);
    } else if (this.musicAudio) {
      this.musicAudio.volume = targetVol;
    }
  }

  refreshMusicState() {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
    const shouldPlay = !this.muted && this.musicEnabled && this.musicVolume > 0.01 && Boolean(this.musicTrack);
    if (!shouldPlay) {
      if (this.musicAudio && !this.musicAudio.paused) {
        this.musicAudio.pause();
      }
      return;
    }

    const srcPath = `assets/hm-music/${this.musicTrack}`;
    if (!this.musicAudio) {
      this.musicAudio = new Audio(srcPath);
      this.musicAudio.loop = true;
      this.activeMusicFile = this.musicTrack;
    } else if (this.activeMusicFile !== this.musicTrack) {
      this.musicAudio.pause();
      this.musicAudio.src = srcPath;
      this.musicAudio.currentTime = 0;
      this.activeMusicFile = this.musicTrack;
    }

    if (this.ctx) {
      this.connectMusicWebAudioBus();
      this.applyMusicFilterAndGain();
      if (this.musicAudio.paused) {
        this.musicAudio.play().catch(() => {});
      }
    }
  }

  playTone({ freqStart, freqEnd, duration, type = 'triangle', gain = 0.14, delay = 0 }) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), now + duration);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  handleEvents(events) {
    if (this.muted || !events || events.length === 0) return;
    for (const ev of events) {
      switch (ev.type) {
        case 'match_started':
        case 'next_round':
        case 'training_retry':
          this.stopActiveStinger();
          this.cancelPlayerReload();
          break;
        case 'weapon_fire': {
          const soundId = ev.weaponId === 'knife' ? 'knife_slash' : (ev.soundId || ev.weaponId);
          const vol = ev.isPlayer ? 0.56 : 0.36;
          if (!this.playBuffer(soundId, { volume: vol, x: ev.isPlayer ? null : ev.x, y: ev.isPlayer ? null : ev.y, layer: ev.layer ?? 0 })) {
            this.playTone({ freqStart: 320, freqEnd: 95, duration: 0.08, type: 'sawtooth', gain: 0.14 });
          }
          if (ev.isPlayer && (ev.weaponId === 'awp' || ev.weaponId === 'ssg08')) {
            this.playBuffer('reload_awp_boltback', { volume: 0.36, delay: 0.22 });
            this.playBuffer('reload_awp_boltforward', { volume: 0.34, delay: 0.48 });
          } else if (ev.isPlayer && (ev.weaponId === 'nova' || ev.weaponId === 'sawedoff' || ev.weaponId === 'mag7')) {
            this.playBuffer('reload_shotgun_pump', { volume: 0.36, delay: 0.22 });
          }
          break;
        }
        case 'silencer_toggle':
          this.playBuffer('silencer_toggle', { volume: 0.42, x: ev.isPlayer ? null : ev.x, y: ev.isPlayer ? null : ev.y, layer: ev.layer ?? 0 });
          break;
        case 'burst_toggle':
          this.playTone({ freqStart: 760, freqEnd: 920, duration: 0.04, type: 'square', gain: 0.06 * this.sfxVolume });
          break;
        case 'knife_hit':
          this.playBuffer(ev.heavy ? 'knife_heavy_hit' : 'knife_hit', { volume: ev.heavy ? 0.75 : 0.65, x: ev.x, y: ev.y, layer: ev.layer ?? 0 });
          this.playKillPunch(Boolean(ev.heavy));
          break;
        case 'execution_finish':
          this.playBuffer('knife_heavy_hit', { volume: 0.82 });
          this.playKillPunch(true);
          break;
        case 'scope_toggle':
          if (ev.isPlayer) {
            this.playBuffer(ev.scoped ? 'zoom_in' : 'zoom_out', { volume: 0.42 });
          }
          break;
        case 'footstep': {
          const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
          const aKey = ev.actorId || (ev.isPlayer ? 'player' : 'bot');
          const lastMs = this.lastStepAtByActor.get(aKey) || 0;
          if (nowMs - lastMs < 180) break;
          this.lastStepAtByActor.set(aKey, nowMs);
          const surf = ev.surface || 'concrete';
          const variants = [`step_${surf}`, `step_${surf}_2`, `step_${surf}_3`];
          this.stepVariantIdx = (this.stepVariantIdx + 1) % variants.length;
          const bufId = this.buffers.has(variants[this.stepVariantIdx]) ? variants[this.stepVariantIdx] : `step_${surf}`;
          const baseVol = ev.isPlayer ? 0.26 : 0.30;
          const rate = 0.94 + Math.random() * 0.12;
          this.playBuffer(bufId, {
            volume: baseVol * this.footstepVolume,
            x: ev.isPlayer ? null : ev.x,
            y: ev.isPlayer ? null : ev.y,
            layer: ev.layer ?? 0,
            maxDist: 440,
            playbackRate: rate,
          });
          break;
        }
        case 'flash_blind':
          this.playFlashTinnitus(ev.duration || 2.0);
          break;
        case 'glass_break':
          if (!this.playBuffer('glass_break', { volume: 0.58, x: ev.x, y: ev.y, layer: ev.layer ?? 0, maxDist: 680 })) {
            this.playTone({ freqStart: 1800, freqEnd: 420, duration: 0.16, type: 'sawtooth', gain: 0.12 });
          }
          break;
        case 'vent_break':
          if (!this.playBuffer('vent_break', { volume: 0.56, x: ev.x, y: ev.y, layer: ev.layer ?? 0, maxDist: 680 })) {
            this.playTone({ freqStart: 640, freqEnd: 140, duration: 0.18, type: 'square', gain: 0.12 });
          }
          break;
        case 'door_toggle':
          this.playBuffer(ev.material === 'metal' ? 'door_open' : 'door_wood', { volume: ev.kicked ? 0.62 : 0.42, x: ev.x, y: ev.y, layer: ev.layer ?? 0, maxDist: 620 });
          if (ev.kicked) this.playKillPunch(false);
          break;
        case 'grenade_bounce':
          if (!this.playBuffer('grenade_bounce', { volume: 0.34, x: ev.x, y: ev.y, layer: ev.layer ?? 0, maxDist: 520, playbackRate: 0.92 + Math.random() * 0.16 })) {
            this.playTone({ freqStart: 920, freqEnd: 540, duration: 0.055, type: 'triangle', gain: 0.07 });
          }
          break;
        case 'radio_command': {
          this.playBuffer('vo_radio_click', { volume: 0.34 });
          const voMap = {
            FOLLOW: 'vo_follow_me',
            HOLD: 'vo_site_clear',
            GO_A: 'vo_lets_go',
            GO_B: 'vo_lets_go',
            DROP_WEAPON: 'vo_need_backup',
          };
          const voId = voMap[ev.radio] || 'vo_affirmative';
          this.playBuffer(this.buffers.has(voId) ? voId : 'vo_affirmative', { volume: 0.48, delay: 0.13 });
          break;
        }
        case 'c4_ten_sec':
          if (!this.playExclusiveStinger('music_hm_tensec', { volume: 0.22, maxDurationSec: 9.5 })) {
            this.playTone({ freqStart: 780, freqEnd: 520, duration: 0.14, type: 'sawtooth', gain: 0.12 });
          }
          break;
        case 'halftime':
        case 'overtime':
          this.playBuffer('vo_radio_click', { volume: 0.4 });
          this.playTone({ freqStart: 440, freqEnd: 660, duration: 0.22, type: 'triangle', gain: 0.12, delay: 0.1 });
          break;
        case 'hit':
          if (ev.headshot) {
            this.playBuffer('hit_headshot', { volume: 0.72, x: ev.x, y: ev.y });
          } else {
            this.playBuffer('hit_kevlar', { volume: ev.targetType === 'player' ? 0.55 : 0.35, x: ev.x, y: ev.y });
          }
          break;
        case 'combo_kill':
          this.playKillPunch(Boolean(ev.headshot));
          if (ev.count >= 2 || ev.headshot) {
            this.playBuffer('vo_radio_click', { volume: 0.24, delay: 0.08 });
            this.playBuffer('vo_enemy_down', { volume: 0.36, delay: 0.18 });
          }
          break;
        case 'empty_click': {
          const cid = ev.slot === 'secondary' ? 'clipempty_pistol' : 'clipempty_rifle';
          if (!this.playBuffer(cid, { volume: 0.45 })) {
            this.playTone({ freqStart: 920, freqEnd: 460, duration: 0.035, type: 'square', gain: 0.09 });
          }
          break;
        }
        case 'reload_start':
          this.playReloadSequence(ev.weaponId, ev.reloadTime || 2.0, {
            isPlayer: Boolean(ev.isPlayer),
            x: ev.x,
            y: ev.y,
          });
          break;
        case 'reload_cancel':
          this.cancelPlayerReload();
          break;
        case 'grenade_thrown': {
          this.playBuffer('grenade_throw', { volume: 0.45, x: ev.x, y: ev.y });
          const voKey =
            ev.grenadeType === 'flashbang'
              ? 'vo_throw_flash'
              : ev.grenadeType === 'smoke'
              ? 'vo_throw_smoke'
              : ev.grenadeType === 'he'
              ? 'vo_throw_he'
              : (ev.grenadeType === 'molotov' || ev.grenadeType === 'incendiary')
              ? 'vo_throw_molotov'
              : null;
          if (voKey) {
            this.playBuffer('vo_radio_click', { volume: 0.26, x: ev.x, y: ev.y, maxDist: 700, delay: 0.05 });
            this.playBuffer(voKey, { volume: 0.42, x: ev.x, y: ev.y, maxDist: 750, delay: 0.12 });
          }
          break;
        }
        case 'smoke_detonated':
          this.playBuffer('smoke_emit', { volume: 0.45, x: ev.x, y: ev.y });
          break;
        case 'flash_detonated':
          this.playBuffer('flash_explode', { volume: 0.55, x: ev.x, y: ev.y });
          break;
        case 'he_detonated':
          this.playBuffer('he_explode', { volume: 0.68, x: ev.x, y: ev.y, maxDist: 1200 });
          break;
        case 'fire_detonated':
          this.playBuffer(ev.grenadeType === 'incendiary' ? 'inc_explode' : 'molotov_explode', {
            volume: 0.52,
            x: ev.x,
            y: ev.y,
          });
          break;
        case 'c4_beep':
          this.playBuffer('c4_beep', { volume: 0.48, x: ev.x, y: ev.y, maxDist: 1100 });
          break;
        case 'c4_plant_start':
          if (ev.isPlayer) {
            this.playBuffer('vo_radio_click', { volume: 0.26 });
            this.playBuffer('vo_planting', { volume: 0.44, delay: 0.08 });
          }
          break;
        case 'c4_planted':
          this.duckMusic(2.0);
          this.playBuffer('c4_plant', { volume: 0.6 });
          this.playBuffer('vo_bomb_planted', { volume: 0.74, delay: 0.22 });
          break;
        case 'c4_defuse_start':
          this.playBuffer('c4_defuse_start', { volume: 0.55, x: ev.x, y: ev.y });
          this.playBuffer('vo_defusing', { volume: 0.42, x: ev.x, y: ev.y, delay: 0.14 });
          break;
        case 'c4_defuse_finish':
          this.duckMusic(2.4);
          this.playBuffer('c4_defuse_finish', { volume: 0.65 });
          this.playBuffer('vo_bomb_defused', { volume: 0.74, delay: 0.18 });
          break;
        case 'c4_explode':
          this.duckMusic(2.4);
          this.playBuffer('c4_explode', { volume: 0.78 });
          break;
        case 'hostage_pickup':
          this.playBuffer('vo_radio_click', { volume: 0.30 });
          this.playBuffer('vo_affirmative', { volume: 0.46, delay: 0.08 });
          break;
        case 'hostage_rescued':
          this.duckMusic(2.4);
          this.playBuffer('vo_hostage_rescued', { volume: 0.76 });
          break;
        case 'round_live':
          this.stopActiveStinger();
          this.playBuffer('vo_radio_click', { volume: 0.22 });
          break;
        case 'round_end': {
          this.duckMusic(2.8);
          const voDelay = (ev.reason === 'C4_DEFUSED' || ev.reason === 'HOSTAGE_RESCUED') ? 1.3 : 0.15;
          const voKey = ev.winner === 'CT' ? 'vo_ct_win' : 'vo_t_win';
          this.playBuffer(voKey, { volume: 0.76, delay: voDelay });
          const stinger = ev.winner === this.playerSide ? 'music_hm_wonround' : 'music_hm_lostround';
          this.playExclusiveStinger(stinger, { volume: 0.24, delay: 0.35, maxDurationSec: 2.3 });
          break;
        }
        case 'team_ping':
          this.playBuffer('vo_radio_click', { volume: 0.34 });
          this.playBuffer('vo_affirmative', { volume: 0.40, delay: 0.09 });
          break;
        case 'lock_target':
          this.playBuffer('vo_radio_click', { volume: 0.30 });
          break;
        case 'buy_success':
        case 'item_pickup':
          this.playBuffer('buy_pickup', { volume: 0.45 });
          break;
        case 'item_dropped':
        case 'c4_dropped':
          this.playTone({ freqStart: 240, freqEnd: 135, duration: 0.06, type: 'triangle', gain: 0.09 });
          break;
        case 'crate_hit':
          this.playTone({ freqStart: ev.penetrated ? 360 : 210, freqEnd: 95, duration: 0.055, type: 'sawtooth', gain: 0.08 });
          break;
        case 'bot_takeover':
          this.playBuffer('vo_radio_click', { volume: 0.34 });
          this.playBuffer('vo_affirmative', { volume: 0.48, delay: 0.08 });
          break;
        case 'buy_rejected':
          this.playTone({ freqStart: 180, freqEnd: 120, duration: 0.09, type: 'sawtooth', gain: 0.09 });
          break;
        default:
          break;
      }
    }
  }
}
