import { WEAPON_SKINS } from './data/config.js';

const iconCache = new Map();
const killIconCache = new Map();

function getSkin(skinId) {
  if (!skinId || skinId === 'default') return null;
  return WEAPON_SKINS.find((s) => s.id === skinId) || null;
}

function makeSkinFill(ctx, skin, x1, y1, x2, y2, fallback) {
  if (!skin || !skin.primary) return fallback;
  if (skin.id === 'fade') {
    const g = ctx.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, '#f59e0b');
    g.addColorStop(0.5, '#ec4899');
    g.addColorStop(1, '#7c3aed');
    return g;
  }
  return skin.primary;
}

function rectOutlined(ctx, x, y, w, h, fill, stroke = '#0b0e14') {
  ctx.fillStyle = stroke;
  ctx.fillRect(x - 0.7, y - 0.7, w + 1.4, h + 1.4);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
}

// Detailed top-down CS2 weapon sprites held by operators (with procedural skins!)
export function drawWeaponInHand(ctx, weaponCfg, recoilKick = 0, skinId = 'default') {
  if (!weaponCfg || !weaponCfg.modelStyle) return;
  const id = weaponCfg.id;
  const st = weaponCfg.modelStyle;
  const skin = getSkin(skinId);
  const x = 9.5 - Math.min(3.8, recoilKick);

  ctx.save();

  if (id === 'dual_berettas' || st.kind === 'dual') {
    for (const yOff of [-6.5, 6.5]) {
      rectOutlined(ctx, x, yOff - 1.8, 11, 3.6, '#38414f');
      ctx.fillStyle = '#aeb8c6';
      ctx.fillRect(x + 2, yOff - 1, 7, 1.4);
      ctx.fillStyle = '#181c24';
      ctx.fillRect(x + 10, yOff - 0.8, 2, 1.6);
    }
    ctx.restore();
    return;
  }

  if (id === 'knife' || st.kind === 'knife') {
    rectOutlined(ctx, x - 1, -1.6, 5, 3.2, '#3d3028');
    ctx.fillStyle = '#0b0e14';
    ctx.beginPath();
    ctx.moveTo(x + 3.5, -2.8);
    ctx.lineTo(x + 15.5, -0.4);
    ctx.lineTo(x + 13, 1.8);
    ctx.lineTo(x + 3.5, 2.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#d9e3f0';
    ctx.beginPath();
    ctx.moveTo(x + 4, -2.0);
    ctx.lineTo(x + 14.2, -0.2);
    ctx.lineTo(x + 12.2, 1.1);
    ctx.lineTo(x + 4, 1.6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 6, -1.2, 6, 0.8);
    ctx.restore();
    return;
  }

  if (id === 'zeus' || st.kind === 'zeus') {
    rectOutlined(ctx, x, -2.8, 10, 5.6, '#f5c431');
    ctx.fillStyle = '#1a1f28';
    ctx.fillRect(x + 2, -2.2, 5, 4.4);
    ctx.fillStyle = '#00f5d4';
    ctx.fillRect(x + 10, -2.2, 3, 1.4);
    ctx.fillRect(x + 10, 0.8, 3, 1.4);
    ctx.restore();
    return;
  }

  if (st.kind === 'pistol' || st.kind === 'revolver') {
    const isDeagle = id === 'deagle';
    const isR8 = id === 'r8';
    const bodyLen = isDeagle ? 13 : isR8 ? 12 : 10;
    const thick = isDeagle ? 4.0 : 3.2;
    const slideCol = skin
      ? makeSkinFill(ctx, skin, x, 0, x + bodyLen, 0, st.body || '#2b323d')
      : (isDeagle ? '#d4dee8' : isR8 ? '#9ba7b5' : (st.body || '#2b323d'));
    const hiCol = skin ? (skin.stripe || '#ffffff') : (isDeagle ? '#ffffff' : '#6f7c8e');

    rectOutlined(ctx, x, -thick / 2, bodyLen, thick, slideCol);
    // Slide top specular highlight + ejection port
    ctx.fillStyle = hiCol;
    ctx.fillRect(x + 1.5, -thick / 2 + 0.5, bodyLen - 3, 1.0);
    if (skin && skin.accent) {
      ctx.fillStyle = skin.accent;
      ctx.fillRect(x + 1.5, thick / 2 - 1.2, bodyLen * 0.45, 0.9);
    }
    ctx.fillStyle = '#141820';
    ctx.fillRect(x + 4, -0.8, 3, 1.6);
    if (isR8) {
      // Fluted revolver cylinder bulge
      rectOutlined(ctx, x + 2.5, -2.8, 4.2, 5.6, '#7f8c9b');
    }
    if (st.silencer) {
      rectOutlined(ctx, x + bodyLen, -1.5, 7.5, 3.0, '#1e232c');
      ctx.fillStyle = '#4a5566';
      ctx.fillRect(x + bodyLen + 1, -1.0, 5.5, 0.8);
    }
    ctx.restore();
    return;
  }

  // Long arms: Rifles, Snipers, SMGs, Shotguns, LMGs
  const isAk = id === 'ak47' || id === 'galil';
  const isM4 = id === 'm4a4' || id === 'm4a1s' || id === 'famas';
  const isAwp = id === 'awp' || id === 'ssg08';
  const isP90 = id === 'p90';
  const isLmg = st.kind === 'lmg';
  const isShotgun = st.kind === 'shotgun';

  const len = Math.max(12, Math.min(24, (st.len || 16) + 2));
  const thick = isLmg ? 5.6 : isP90 ? 5.0 : isAwp ? 4.4 : 4.2;

  // Rear stock
  if (st.kind !== 'smg' || isP90 || id === 'ump45' || id === 'mp5sd') {
    const stockCol = skin ? (skin.accent || skin.primary) : (isAk ? '#8f5228' : isAwp ? '#4f6d3a' : (st.accent || '#323945'));
    rectOutlined(ctx, x - 5, -thick / 2 + 0.4, 6, thick - 0.8, stockCol);
  }

  // Main receiver
  const baseRec = isAwp ? '#567540' : isAk ? '#2b3038' : isM4 ? '#2d3440' : (st.body || '#323945');
  const recCol = skin ? makeSkinFill(ctx, skin, x, -2, x + len * 0.85, 2, baseRec) : baseRec;
  rectOutlined(ctx, x, -thick / 2, len * 0.62, thick, recCol);

  // Handguard + Barrel
  const guardCol = skin ? (skin.accent || skin.primary) : (isAk ? '#9c5b2e' : isShotgun ? '#7c4e29' : isLmg ? '#3b444f' : '#252b34');
  rectOutlined(ctx, x + len * 0.56, -thick * 0.36, len * 0.30, thick * 0.72, guardCol);
  rectOutlined(ctx, x + len * 0.82, -1.2, len * 0.28, 2.4, '#1b2029');

  // Metallic top highlight / Skin racing stripe / Picatinny rail notches
  ctx.fillStyle = skin && skin.stripe ? skin.stripe : (isM4 || isLmg ? '#6e7c91' : '#8d99aa');
  ctx.fillRect(x + 2, -thick / 2 + 0.7, len * 0.55, skin ? 1.2 : 0.9);
  if (isM4 || id === 'mp7' || id === 'ump45' || id === 'scar20') {
    ctx.fillStyle = '#141820';
    for (let rx = x + 3; rx < x + len * 0.75; rx += 2.5) {
      ctx.fillRect(rx, -1, 1, 2);
    }
  }

  // Weapon-specific iconic silhouettes
  if (isAk) {
    // Curved side-peeking banana mag + steel muzzle compensator
    ctx.fillStyle = '#191d24';
    ctx.fillRect(x + 8, 1.8, 4.5, 3.6);
    ctx.fillStyle = '#a66537';
    ctx.fillRect(x + len * 0.6, -1.2, 4, 2.4);
  } else if (isP90) {
    // Translucent top amber magazine
    ctx.fillStyle = '#d69738';
    ctx.fillRect(x + 2, -1.6, 10, 3.2);
    ctx.fillStyle = '#ffd57a';
    ctx.fillRect(x + 3, -1.0, 8, 1.0);
  } else if (isLmg) {
    // Side green ammo box + golden brass bullet belt!
    rectOutlined(ctx, x + 5, 2.2, 6, 4.5, '#3b5439');
    ctx.fillStyle = '#ffbe0b';
    ctx.fillRect(x + 6, 1.2, 4, 1.5);
  } else if (isShotgun) {
    // Red shotgun shells along side saddle
    ctx.fillStyle = '#e6223c';
    ctx.fillRect(x + 3, 1.8, 1.6, 1.8);
    ctx.fillRect(x + 5.2, 1.8, 1.6, 1.8);
    ctx.fillRect(x + 7.4, 1.8, 1.6, 1.8);
  }

  // Elevated optical scope (AWP / SSG08 / AUG / SG553 / G3SG1 / SCAR-20)
  if (st.scope) {
    rectOutlined(ctx, x + 3, -2.2, 9.5, 3.4, '#181d25');
    ctx.fillStyle = '#536275';
    ctx.fillRect(x + 4, -1.6, 7.5, 1.0);
    ctx.fillStyle = '#00f5d4';
    ctx.fillRect(x + 11.4, -1.4, 1.4, 1.8);
  }

  // Silencer (M4A1-S, MP5-SD)
  if (st.silencer) {
    rectOutlined(ctx, x + len * 1.02, -1.7, 8, 3.4, '#1a1f28');
    ctx.fillStyle = '#4c5769';
    ctx.fillRect(x + len * 1.05, -1.1, 6.8, 0.9);
  }

  ctx.restore();
}

// High-detail 84x32 side-profile CS2 pixel weapon/gear drawing (supports procedural skins!)
function renderSideProfile(ctx, item, w, h, monochrome = false, skinId = 'default') {
  const skin = monochrome ? null : getSkin(skinId);
  const col = (c, mono = '#f3effa') => (monochrome ? mono : c);
  const dark = (c) => (monochrome ? '#b8bfd0' : c);
  const id = item.id;
  const st = item.modelStyle;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  if (!st) {
    // Equipment & Grenades
    const cx = Math.round(w * 0.5);
    const cy = Math.round(h * 0.52);
    if (id === 'kevlar' || id === 'kevlar_helmet') {
      // Tactical plate carrier vest
      ctx.fillStyle = col('#2b4560');
      ctx.fillRect(cx - 10, cy - 8, 20, 17);
      ctx.fillStyle = col('#4c749c');
      ctx.fillRect(cx - 7, cy - 4, 14, 10);
      ctx.fillStyle = '#0d0618';
      ctx.fillRect(cx - 4, cy - 9, 8, 4);
      if (id === 'kevlar_helmet') {
        // Helmet beside vest
        ctx.fillStyle = col('#385775');
        ctx.beginPath();
        ctx.arc(cx + 15, cy - 2, 7, Math.PI, 0);
        ctx.fill();
        ctx.fillRect(cx + 8, cy - 2, 14, 4);
        ctx.fillStyle = col('#00f5d4');
        ctx.fillRect(cx + 14, cy - 1, 7, 2);
      }
    } else if (id === 'defuse_kit') {
      // Wire cutters & green tactical pouch
      ctx.fillStyle = col('#3c6e47');
      ctx.fillRect(cx - 10, cy - 6, 16, 13);
      ctx.fillStyle = col('#b8c6d8');
      ctx.fillRect(cx + 2, cy - 8, 3, 14);
      ctx.fillRect(cx + 6, cy - 6, 3, 12);
      ctx.fillStyle = col('#ff3b5c');
      ctx.fillRect(cx - 7, cy - 2, 7, 3);
    } else if (id === 'smoke') {
      ctx.fillStyle = col('#6f8594');
      ctx.fillRect(cx - 6, cy - 9, 12, 19);
      ctx.fillStyle = col('#dcebf2');
      ctx.fillRect(cx - 6, cy - 2, 12, 5);
      ctx.fillStyle = col('#252d36');
      ctx.fillRect(cx - 3, cy - 12, 6, 3);
    } else if (id === 'flashbang') {
      ctx.fillStyle = col('#8999a8');
      ctx.fillRect(cx - 5, cy - 9, 10, 19);
      ctx.fillStyle = col('#38bdf8');
      ctx.fillRect(cx - 5, cy - 4, 10, 3);
      ctx.fillRect(cx - 5, cy + 3, 10, 3);
      ctx.fillStyle = col('#222831');
      ctx.fillRect(cx - 3, cy - 12, 6, 3);
    } else if (id === 'he') {
      ctx.fillStyle = col('#4c6b3c');
      ctx.beginPath();
      ctx.arc(cx, cy + 1, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col('#ffbe0b');
      ctx.fillRect(cx - 7, cy - 1, 14, 2.5);
      ctx.fillStyle = col('#1f262e');
      ctx.fillRect(cx - 3, cy - 11, 6, 4);
    } else if (id === 'molotov') {
      ctx.fillStyle = col('#8c5b2b');
      ctx.fillRect(cx - 5, cy - 3, 10, 13);
      ctx.fillRect(cx - 2.5, cy - 9, 5, 6);
      ctx.fillStyle = col('#ff6b2b');
      ctx.fillRect(cx - 4, cy + 2, 8, 7);
      ctx.fillStyle = col('#ffd166');
      ctx.fillRect(cx - 2, cy - 13, 5, 4);
    } else if (id === 'incendiary') {
      ctx.fillStyle = col('#b84426');
      ctx.fillRect(cx - 6, cy - 9, 12, 19);
      ctx.fillStyle = col('#ffbe0b');
      ctx.fillRect(cx - 6, cy - 3, 12, 4);
      ctx.fillStyle = col('#1e242c');
      ctx.fillRect(cx - 3, cy - 12, 6, 3);
    } else {
      // Decoy
      ctx.fillStyle = col('#3d4654');
      ctx.fillRect(cx - 5, cy - 9, 10, 19);
      ctx.fillStyle = col('#ff2e97');
      ctx.fillRect(cx - 5, cy - 2, 10, 3);
      ctx.fillStyle = col('#1c222a');
      ctx.fillRect(cx - 3, cy - 12, 6, 3);
    }
    ctx.restore();
    return;
  }

  // Weapons side profile
  if (id === 'knife' || st.kind === 'knife') {
    ctx.fillStyle = col('#3d322c');
    ctx.fillRect(14, 14, 15, 5);
    ctx.fillStyle = col('#738296');
    ctx.fillRect(28, 12, 3, 9);
    ctx.fillStyle = col('#cfd9e6');
    ctx.beginPath();
    ctx.moveTo(31, 12);
    ctx.lineTo(68, 14);
    ctx.lineTo(58, 19);
    ctx.lineTo(31, 19);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = col('#ffffff');
    ctx.fillRect(33, 13, 28, 1.5);
    ctx.restore();
    return;
  }

  if (id === 'zeus' || st.kind === 'zeus') {
    ctx.fillStyle = col('#f5c431');
    ctx.fillRect(24, 8, 28, 10);
    ctx.fillStyle = col('#222833');
    ctx.fillRect(24, 17, 9, 10);
    ctx.fillRect(32, 10, 12, 5);
    ctx.fillStyle = col('#00f5d4');
    ctx.fillRect(52, 9, 8, 2.5);
    ctx.fillRect(52, 14, 8, 2.5);
    ctx.restore();
    return;
  }

  if (st.kind === 'pistol' || st.kind === 'revolver' || st.kind === 'dual') {
    const isDeagle = id === 'deagle';
    const isR8 = id === 'r8';
    const isDual = st.kind === 'dual';
    const x0 = st.silencer ? 18 : 24;
    const slideW = isDeagle ? 30 : isR8 ? 28 : 23;
    const slideH = isDeagle ? 8 : 6.5;
    const bodyCol = skin
      ? makeSkinFill(ctx, skin, x0, 8, x0 + slideW, 14, st.body || '#3a4250')
      : (isDeagle ? col('#cfd8e3') : isR8 ? col('#94a2b3') : col(st.body || '#3a4250'));
    const gripCol = skin ? (skin.accent || '#252a33') : col(st.accent || '#252a33');

    // Grip angled
    ctx.fillStyle = gripCol;
    ctx.beginPath();
    ctx.moveTo(x0, 14);
    ctx.lineTo(x0 + 8, 14);
    ctx.lineTo(x0 + 5, 27);
    ctx.lineTo(x0 - 3, 27);
    ctx.closePath();
    ctx.fill();

    // Trigger guard
    ctx.strokeStyle = dark('#4c5666');
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x0 + 7, 15, 7, 5);

    // Slide & barrel
    ctx.fillStyle = bodyCol;
    ctx.fillRect(x0, 8, slideW, slideH);
    ctx.fillStyle = col('#ffffff', '#ffffff');
    ctx.globalAlpha = 0.28;
    ctx.fillRect(x0 + 2, 9, slideW - 4, 1.5);
    ctx.globalAlpha = 1;

    if (isR8) {
      ctx.fillStyle = col('#6d7a8a');
      ctx.fillRect(x0 + 8, 10, 8, 7);
    }
    if (st.extMag || id === 'cz75' || id === 'tec9') {
      ctx.fillStyle = dark('#1c2129');
      ctx.fillRect(x0 + 14, 15, 4, 12);
    }
    if (st.silencer) {
      ctx.fillStyle = dark('#1d222b');
      ctx.fillRect(x0 + slideW, 9, 17, 4.5);
      ctx.fillStyle = col('#525f73');
      ctx.fillRect(x0 + slideW + 2, 10, 13, 1.2);
    }
    if (isDual) {
      ctx.fillStyle = col('#596475');
      ctx.fillRect(x0 + 7, 4, slideW - 2, 4);
    }
    ctx.restore();
    return;
  }

  // Rifles, Snipers, SMGs, Shotguns, LMGs
  const isAk = id === 'ak47' || id === 'galil';
  const isM4 = id === 'm4a4' || id === 'm4a1s';
  const isAwp = id === 'awp' || id === 'ssg08';
  const isBullpup = id === 'aug' || id === 'sg553' || id === 'famas' || id === 'p90';
  const isShotgun = st.kind === 'shotgun';
  const isLmg = st.kind === 'lmg';

  const stockCol = skin ? (skin.accent || skin.primary) : (isAk ? col('#a65e2e') : isAwp ? col('#56783e') : col(st.accent || '#39414f'));
  const baseRecCol = isAwp ? col('#56783e') : isM4 ? col('#333b48') : col(st.body || '#3a4250');
  const recCol = skin ? makeSkinFill(ctx, skin, 20, 10, 62, 18, baseRecCol) : baseRecCol;
  const barrelCol = dark('#1f252e');

  // Buttstock
  ctx.fillStyle = stockCol;
  if (id === 'mac10' || id === 'mp9') {
    ctx.fillRect(16, 11, 8, 3);
  } else if (isAwp) {
    ctx.fillRect(5, 11, 18, 9);
    ctx.fillStyle = '#0d0618';
    ctx.fillRect(10, 14, 8, 4); // thumbhole cutout!
  } else {
    ctx.beginPath();
    ctx.moveTo(6, 11);
    ctx.lineTo(22, 11);
    ctx.lineTo(22, 18);
    ctx.lineTo(6, 21);
    ctx.closePath();
    ctx.fill();
  }

  // Receiver
  const rx = 20;
  const rw = isBullpup ? 32 : isLmg ? 30 : 26;
  ctx.fillStyle = recCol;
  ctx.fillRect(rx, 10, rw, 8);
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.22;
  ctx.fillRect(rx + 2, 11, rw - 4, 1.5);
  ctx.globalAlpha = 1;

  // Pistol grip
  ctx.fillStyle = dark('#252b34');
  ctx.fillRect(rx + 4, 18, 5, 9);

  // Handguard + Barrel
  const hx = rx + rw;
  const hw = isAwp ? 12 : isShotgun ? 18 : 14;
  ctx.fillStyle = skin ? (skin.stripe || skin.accent) : (isAk ? col('#b36835') : isShotgun ? col('#8c5830') : dark('#2c3340'));
  ctx.fillRect(hx, 11, hw, 6);
  if (skin && skin.stripe) {
    ctx.fillStyle = skin.stripe;
    ctx.fillRect(rx + 4, 13.5, rw - 8, 2);
  }

  // Steel barrel + muzzle brake
  const bx = hx + hw;
  const blen = st.silencer ? 4 : isAwp ? 17 : isShotgun ? 11 : 10;
  ctx.fillStyle = barrelCol;
  ctx.fillRect(bx, 12, blen, 3);
  if (isShotgun) {
    ctx.fillStyle = dark('#475263');
    ctx.fillRect(hx + 2, 15.5, hw + 5, 2.5); // underbarrel tube
  }

  // Magazine
  if (id === 'p90') {
    ctx.fillStyle = col('#d99b34');
    ctx.fillRect(rx + 4, 7.5, 24, 3);
  } else if (id === 'bizon') {
    ctx.fillStyle = dark('#2a313d');
    ctx.fillRect(rx + 18, 16, 22, 5);
  } else if (isLmg) {
    ctx.fillStyle = col('#3f5c3c');
    ctx.fillRect(rx + 13, 18, 14, 10);
    ctx.fillStyle = col('#ffbe0b');
    ctx.fillRect(rx + 15, 16, 10, 2.5); // brass ammo belt
  } else if (st.curvedMag || isAk) {
    ctx.fillStyle = dark('#222730');
    ctx.beginPath();
    ctx.moveTo(rx + 15, 18);
    ctx.lineTo(rx + 21, 18);
    ctx.lineTo(rx + 25, 29);
    ctx.lineTo(rx + 18, 29);
    ctx.closePath();
    ctx.fill();
  } else if (!isShotgun) {
    ctx.fillStyle = dark('#242a33');
    ctx.fillRect(isBullpup ? rx - 2 : rx + 14, 18, 6, 10);
  }

  // Scope
  if (st.scope) {
    ctx.fillStyle = dark('#1a2029');
    ctx.fillRect(rx + 6, 4, 20, 4.5);
    ctx.fillRect(rx + 9, 8, 2, 2);
    ctx.fillRect(rx + 20, 8, 2, 2);
    ctx.fillStyle = col('#00f5d4');
    ctx.fillRect(rx + 25, 5, 2, 3);
  } else if (isM4) {
    // Iron sight & carry rail
    ctx.fillStyle = dark('#1d232c');
    ctx.fillRect(rx + 6, 7.5, 14, 2.5);
    ctx.fillRect(hx + hw - 2, 8, 2.5, 3.5);
  } else if (isAk) {
    // AK gas tube + front sight
    ctx.fillStyle = dark('#343c47');
    ctx.fillRect(rx + 24, 9.5, 14, 2);
    ctx.fillRect(bx + blen - 2, 8.5, 2, 4);
  }

  // Silencer
  if (st.silencer) {
    ctx.fillStyle = dark('#1b2029');
    ctx.fillRect(bx + blen, 11, 14, 5);
    ctx.fillStyle = col('#525f73');
    ctx.fillRect(bx + blen + 2, 12, 10, 1.2);
  }

  ctx.restore();
}

export function getWeaponIconUrl(item, skinId = 'default') {
  const key = `${item.id}:${skinId || 'default'}`;
  if (iconCache.has(key)) return iconCache.get(key);

  const canvas = document.createElement('canvas');
  canvas.width = 84;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  renderSideProfile(ctx, item, 84, 32, false, skinId);

  const url = canvas.toDataURL();
  iconCache.set(key, url);
  return url;
}

export function getKillFeedIconCanvas(item) {
  if (!item) return null;
  const key = item.id;
  if (killIconCache.has(key)) return killIconCache.get(key);

  const canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 18;
  const ctx = canvas.getContext('2d');
  ctx.scale(48 / 84, 18 / 32);
  renderSideProfile(ctx, item, 84, 32, true);

  killIconCache.set(key, canvas);
  return canvas;
}
