import { drawWeaponInHand } from './weaponArt.js';

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function getPalette(team, variant) {
  if (team === 'CT') {
    if (variant === 'ct_ion') {
      return {
        uniform: '#253545',
        uniformDark: '#17222d',
        vest: '#364a47',
        vestHi: '#4f6965',
        sleeve: '#293a4b',
        helmet: '#293836',
        helmetHi: '#4a615e',
        visor: '#5ec8ff',
        glove: '#1a1f27',
        boot: '#14171d',
        strap: '#1c262b',
        skin: '#d9b092',
      };
    }
    // Default SWAT / SAS Navy CT
    return {
      uniform: '#1e3552',
      uniformDark: '#132338',
      vest: '#232e3c',
      vestHi: '#3d5169',
      sleeve: '#244061',
      helmet: '#1f2c3b',
      helmetHi: '#3e5673',
      visor: '#38bdf8',
      glove: '#171c24',
      boot: '#12151b',
      strap: '#141c26',
      skin: '#dbb394',
    };
  }

  // Terrorists: Phoenix Connexion (t_ember) & Elite Crew (t_saffron)
  if (variant === 't_saffron') {
    return {
      uniform: '#7a6547',
      uniformDark: '#52432e',
      vest: '#2b2d34',
      vestHi: '#4a4e59',
      sleeve: '#8b7352',
      headWrap: '#c9a469',
      headBand: '#b8422b',
      headDark: '#5c462b',
      goggles: '#17181f',
      goggleGlint: '#ffbe0b',
      glove: '#332922',
      boot: '#261e18',
      strap: '#1b1d22',
      skin: '#d2a27c',
    };
  }

  return {
    uniform: '#3a3b36',
    uniformDark: '#232421',
    vest: '#785e3c',
    vestHi: '#9e7d52',
    sleeve: '#454740',
    headWrap: '#1f222a',
    headBand: '#c9382b',
    headDark: '#12141a',
    goggles: '#12141b',
    goggleGlint: '#ff7b00',
    glove: '#1d1f24',
    boot: '#16171b',
    strap: '#292219',
    skin: '#d8ab88',
  };
}

/**
 * Draws a crisp CS2-inspired top-down operator in strict Z-order:
 *   shadow -> boots/stride -> torso/plate carrier -> arms -> WEAPON -> gloved hands -> HEAD/HELMET ON TOP
 * Guarantees the weapon NEVER draws on top of the character's head/body!
 */
export function drawCS2Character(
  ctx,
  {
    team = 'T',
    variant = 't_ember',
    alive = true,
    animState = 'idle',
    animTime = 0,
    gaitPhase = animTime * 11.5,
    gaitSpeed = animState === 'walk' ? 0.8 : 0,
    strideAngle = 0,
    weaponCfg = null,
    weaponSkin = 'default',
    maskId = null,
    recoilKick = 0,
    hasC4 = false,
    hasDefuseKit = false,
    hasHelmet = false,
    isC4Active = false,
    activeGrenadeType = null,
  } = {}
) {
  const pal = getPalette(team, variant);
  const isHoldingGrenade = Boolean(activeGrenadeType) && !isC4Active;
  const wKind = isC4Active ? 'c4' : isHoldingGrenade ? 'grenade' : (weaponCfg?.modelStyle?.kind || 'pistol');
  const isTwoHandLong = wKind === 'rifle' || wKind === 'sniper' || wKind === 'smg' || wKind === 'shotgun' || wKind === 'lmg';
  const isDual = wKind === 'dual';
  const isKnife = wKind === 'knife';
  const stride = Math.sin(gaitPhase) * gaitSpeed;
  const reloadWave = alive && animState === 'reload' ? Math.sin(animTime * 9.5) * 3.2 : 0;
  const kick = Math.min(3.4, recoilKick || 0);

  ctx.save();

  if (!alive) {
    // Sprawled fallen operator pose (no weapon in hand; weapon drops onto floor!)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 1, 14, 9, 0.15, 0, Math.PI * 2);
    ctx.fill();

    // Splayed legs
    ctx.fillStyle = pal.uniformDark;
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 1.2;
    ctx.save();
    ctx.rotate(-0.22);
    drawRoundedRect(ctx, -14, -5.5, 11, 4, 1.5);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.rotate(0.28);
    drawRoundedRect(ctx, -14, 1.5, 11, 4, 1.5);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Torso & vest
    ctx.fillStyle = pal.vest;
    drawRoundedRect(ctx, -6, -7.5, 12, 15, 3);
    ctx.fill();
    ctx.stroke();

    // Fallen arms
    ctx.fillStyle = pal.sleeve;
    drawRoundedRect(ctx, -1, -11, 8, 3.6, 1.4);
    ctx.fill();
    ctx.stroke();
    drawRoundedRect(ctx, 1, 7.2, 8, 3.6, 1.4);
    ctx.fill();
    ctx.stroke();

    // Tilted head
    ctx.translate(6.5, 0.5);
    ctx.rotate(0.45);
    drawHead(ctx, team, variant, pal, hasHelmet, maskId);
    ctx.restore();
    return;
  }

  // 1. Ground contact shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.beginPath();
  ctx.ellipse(-0.5, 1.2, 10.5, 11.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Boots plant alternately. Kneepads follow the ankle through a shorter arc.
  for (const side of [-1, 1]) {
    const reach = side * stride * 6.8;
    const lift = Math.max(0, side * Math.cos(gaitPhase)) * gaitSpeed;
    const dx = Math.cos(strideAngle) * reach;
    const dy = Math.sin(strideAngle) * reach;
    ctx.save();
    ctx.translate(-2 + dx, side * 5.7 + dy * 0.66);
    ctx.rotate(side * (0.09 + lift * 0.18));
    ctx.fillStyle = pal.boot;
    ctx.strokeStyle = '#080a11';
    ctx.lineWidth = 1.1;
    drawRoundedRect(ctx, -4, -2.1, 8 + lift, 4.2, 1.7);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = pal.uniformDark;
    ctx.fillRect(0.5, -1.5, 1.3, 3);
    ctx.restore();
    ctx.fillStyle = pal.uniformDark;
    drawRoundedRect(ctx, -4.5 + dx * 0.45, side * 5.7 + dy * 0.32 - 2.2, 6.4, 4.4, 1.8);
    ctx.fill();
  }
  ctx.translate(-0.55 * Math.abs(stride), stride * 0.52);
  ctx.rotate(stride * 0.035);

  // 3. Back gear: CT radio/hydration pack or T C4 bomb pack
  if (hasC4) {
    ctx.fillStyle = '#333b45';
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 1.1;
    drawRoundedRect(ctx, -10.5, -4.5, 4.8, 9, 1.2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ff0838';
    ctx.fillRect(-9.2, -1.3, 2.2, 2.6);
  } else if (team === 'CT') {
    ctx.fillStyle = '#182430';
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 1.1;
    drawRoundedRect(ctx, -9.8, -5.2, 4.2, 10.4, 1.5);
    ctx.fill();
    ctx.stroke();
    if (hasDefuseKit) {
      ctx.fillStyle = '#3e7d4a';
      ctx.fillRect(-9.2, 2.2, 3.2, 3.6);
    }
  }

  // 4. Broad tactical shoulders & Kevlar plate carrier torso
  ctx.fillStyle = pal.uniform;
  ctx.strokeStyle = '#090b10';
  ctx.lineWidth = 1.25;
  drawRoundedRect(ctx, -6.4, -10.2, 11.8, 20.4, 4.5);
  ctx.fill();
  ctx.stroke();

  // Plate carrier / tactical rig over shoulders
  ctx.fillStyle = pal.vest;
  drawRoundedRect(ctx, -5.4, -8.2, 9.6, 16.4, 3);
  ctx.fill();
  ctx.stroke();

  // Shoulder pads + MOLLE strap accents
  ctx.fillStyle = pal.vestHi;
  ctx.fillRect(-3.6, -7.8, 5.2, 2.5);
  ctx.fillRect(-3.6, 5.3, 5.2, 2.5);
  ctx.fillStyle = pal.strap;
  ctx.fillRect(-4.6, -3.5, 1.6, 7);

  // 5. Arms extending forward BELOW the weapon
  ctx.strokeStyle = '#090b10';
  ctx.lineWidth = 1.1;
  ctx.fillStyle = pal.sleeve;

  if (isDual) {
    // Left & right arms parallel forward for Dual Berettas
    drawRoundedRect(ctx, 1.5, -8.4, 10.5 - kick * 0.6, 3.8, 1.6);
    ctx.fill();
    ctx.stroke();
    drawRoundedRect(ctx, 1.5, 4.6, 10.5 - kick * 0.6, 3.8, 1.6);
    ctx.fill();
    ctx.stroke();
  } else if (isTwoHandLong) {
    // Right trigger arm tucked along receiver
    ctx.save();
    ctx.translate(1, 6.2);
    ctx.rotate(-0.24);
    drawRoundedRect(ctx, 0, -2.1, 10.5 - kick * 0.7, 4.0, 1.8);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Left support arm reaching forward under handguard (animates during reload!)
    ctx.save();
    ctx.translate(1.5, -6.5);
    ctx.rotate(0.42 + reloadWave * 0.08);
    drawRoundedRect(ctx, 0, -2.0, 13.5 - kick * 0.6 + reloadWave * 0.4, 3.8, 1.7);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (isKnife) {
    // Forward knife slash arm + rear guard arm
    ctx.save();
    ctx.translate(2, 5.5);
    ctx.rotate(-0.32);
    drawRoundedRect(ctx, 0, -2.0, 9.5 + kick, 3.8, 1.6);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.translate(1, -6.2);
    ctx.rotate(0.28);
    drawRoundedRect(ctx, 0, -1.9, 7.2, 3.6, 1.6);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (isHoldingGrenade) {
    // Throwing stance: left pin-hand forward, right arm holding grenade canister
    drawRoundedRect(ctx, 2, -6.5, 9.2, 3.5, 1.5);
    ctx.fill();
    ctx.stroke();
    drawRoundedRect(ctx, 1, 3.2, 9.8, 3.6, 1.5);
    ctx.fill();
    ctx.stroke();
  } else if (isC4Active) {
    // Both arms holding C4 brick in front of chest
    drawRoundedRect(ctx, 2, -6.2, 8.5, 3.5, 1.5);
    ctx.fill();
    ctx.stroke();
    drawRoundedRect(ctx, 2, 2.7, 8.5, 3.5, 1.5);
    ctx.fill();
    ctx.stroke();
  } else {
    // Classic two-handed CS2 pistol/Zeus isosceles stance
    ctx.save();
    ctx.translate(1.5, -6.2);
    ctx.rotate(0.36 + reloadWave * 0.08);
    drawRoundedRect(ctx, 0, -1.9, 11.2 - kick * 0.6, 3.6, 1.6);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(1.5, 6.2);
    ctx.rotate(-0.36);
    drawRoundedRect(ctx, 0, -1.7, 11.2 - kick * 0.6, 3.6, 1.6);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 6. WEAPON OR GRENADE HELD IN FRONT (strictly UNDER the head!)
  if (isHoldingGrenade) {
    const gColor =
      activeGrenadeType === 'flashbang'
        ? '#e2f1ff'
        : activeGrenadeType === 'smoke'
        ? '#9db4c0'
        : activeGrenadeType === 'he'
        ? '#7da15b'
        : activeGrenadeType === 'molotov' || activeGrenadeType === 'incendiary'
        ? '#ff7828'
        : '#6b7785';
    ctx.save();
    ctx.fillStyle = gColor;
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.ellipse(12.2, 3.4, 3.4, 2.5, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = activeGrenadeType === 'molotov' || activeGrenadeType === 'incendiary' ? '#ffbe0b' : '#cbd5e1';
    ctx.beginPath();
    ctx.arc(14.8, 2.6, 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (isC4Active) {
    ctx.fillStyle = '#2d3642';
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 1;
    drawRoundedRect(ctx, 8.5, -4.5, 6.5, 9, 1.2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ff0838';
    ctx.fillRect(10.5, -1.5, 2.5, 3);
  } else if (weaponCfg) {
    ctx.save();
    // Slight natural right-handed offset for long guns so stock sits right into shoulder!
    const yHand = isTwoHandLong ? 1.8 : isKnife ? 3.2 : 0;
    ctx.translate(0, yHand);
    drawWeaponInHand(ctx, weaponCfg, recoilKick, weaponSkin);
    ctx.restore();
  }

  // 7. Gloved hands wrapping around the weapon grip / handguard
  ctx.fillStyle = pal.glove;
  ctx.strokeStyle = '#07080c';
  ctx.lineWidth = 0.9;
  if (isDual) {
    ctx.beginPath();
    ctx.arc(10.5 - kick * 0.6, -6.5, 2.2, 0, Math.PI * 2);
    ctx.arc(10.5 - kick * 0.6, 6.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (isTwoHandLong) {
    // Rear grip glove + front support glove on handguard
    ctx.beginPath();
    ctx.arc(9.8 - kick * 0.7, 3.2, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(15.2 - kick * 0.6 + reloadWave * 0.5, 0.2 + reloadWave * 0.6, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (isKnife) {
    ctx.beginPath();
    ctx.arc(10.5 + kick, 3.0, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (!isC4Active && !isHoldingGrenade) {
    ctx.beginPath();
    ctx.arc(10.5 - kick * 0.6, 0, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // 8. HEAD & HELMET / BALACLAVA / HOTLINE MASK DRAWN ON TOP (Z-ORDER FIX!)
  drawHead(ctx, team, variant, pal, hasHelmet, maskId);

  ctx.restore();
}

function drawHotlineMaskHead(ctx, maskId) {
  ctx.strokeStyle = '#07080c';
  ctx.lineWidth = 1.25;
  if (maskId === 'richard') {
    // Iconic Hotline Miami white rooster mask + red comb + yellow beak!
    ctx.fillStyle = '#f2ede4';
    ctx.beginPath();
    ctx.ellipse(0, 0, 6.2, 5.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Yellow beak pointing forward
    ctx.fillStyle = '#ffbe0b';
    ctx.beginPath();
    ctx.moveTo(5.2, -2.2);
    ctx.lineTo(9.4, 0);
    ctx.lineTo(5.2, 2.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Crimson rooster comb along crown
    ctx.fillStyle = '#e61938';
    ctx.fillRect(-4.5, -1.2, 7.5, 2.4);
  } else if (maskId === 'tony') {
    // Orange tiger mask with bold black stripes
    ctx.fillStyle = '#ff7b1a';
    ctx.beginPath();
    ctx.ellipse(0, 0, 6.4, 6.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#121318';
    ctx.fillRect(-3.8, -4.6, 1.5, 9.2);
    ctx.fillRect(0.2, -5.2, 1.5, 10.4);
    ctx.fillStyle = '#fff3d6';
    ctx.fillRect(3.6, -2.5, 2.6, 5.0);
  } else if (maskId === 'graham') {
    // Rabbit mask with long white/pink swept ears!
    ctx.fillStyle = '#e9e4f5';
    ctx.beginPath();
    ctx.ellipse(-5.5, -3.5, 4.5, 1.8, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-5.5, 3.5, 4.5, 1.8, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8f5ff';
    ctx.beginPath();
    ctx.ellipse(0.5, 0, 5.8, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ff2e97';
    ctx.fillRect(4.8, -1.1, 1.8, 2.2);
  } else if (maskId === 'rasmus') {
    // Owl mask with big cyan-ringed eyes
    ctx.fillStyle = '#6c5a4b';
    ctx.beginPath();
    ctx.ellipse(0, 0, 6.1, 6.0, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(3.6, -2.4, 1.7, 0, Math.PI * 2);
    ctx.arc(3.6, 2.4, 1.7, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Don Juan horse mask (warm brown + dark mane + pink neon eyes)
    ctx.fillStyle = '#8b5734';
    ctx.beginPath();
    ctx.ellipse(1.0, 0, 7.2, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1b1412';
    ctx.fillRect(-5.8, -1.5, 6.5, 3.0);
    ctx.fillStyle = '#ff2e97';
    ctx.fillRect(3.4, -3.4, 1.6, 1.6);
    ctx.fillRect(3.4, 1.8, 1.6, 1.6);
  }
}

function drawHead(ctx, team, variant, pal, hasHelmet, maskId = null) {
  ctx.save();
  ctx.translate(-0.6, 0);

  if (maskId) {
    drawHotlineMaskHead(ctx, maskId);
    ctx.restore();
    return;
  }

  if (team === 'CT') {
    // Comms tactical headset earcups sticking cleanly off helmet sides
    ctx.fillStyle = '#12161e';
    ctx.strokeStyle = '#07080c';
    ctx.lineWidth = 0.9;
    drawRoundedRect(ctx, -2.2, -7.6, 4.4, 2.2, 0.8);
    ctx.fill();
    ctx.stroke();
    drawRoundedRect(ctx, -2.2, 5.4, 4.4, 2.2, 0.8);
    ctx.fill();
    ctx.stroke();

    // Ops-Core / FAST ballistic helmet dome
    ctx.fillStyle = pal.helmet;
    ctx.strokeStyle = '#080a0f';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.ellipse(0, 0, 6.2, 6.0, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Specular crown curve + side rails
    ctx.fillStyle = pal.helmetHi;
    ctx.beginPath();
    ctx.ellipse(-1.4, -1.2, 3.2, 2.2, -0.3, 0, Math.PI * 2);
    ctx.fill();

    // Helmet NVG front shroud + tactical ballistic visor/goggles
    ctx.fillStyle = '#101620';
    ctx.fillRect(3.6, -4.4, 2.4, 8.8);
    ctx.fillStyle = hasHelmet ? '#00f5d4' : pal.visor;
    ctx.fillRect(4.3, -3.7, 1.5, 3.1);
    ctx.fillRect(4.3, 0.6, 1.5, 3.1);
    // Tiny nose bridge
    ctx.fillStyle = '#0d1118';
    ctx.fillRect(4.3, -0.6, 1.7, 1.2);
  } else if (variant === 't_saffron') {
    // CS2 Elite Crew: desert keffiyeh wrap + crimson headband + aviator shades
    ctx.fillStyle = pal.headWrap;
    ctx.strokeStyle = '#080a0f';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 5.9, 5.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Wrap folds
    ctx.strokeStyle = pal.headDark;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(-1, 0, 3.5, -1.1, 1.1);
    ctx.stroke();

    // Crimson/desert forehead band
    ctx.fillStyle = pal.headBand;
    ctx.fillRect(1.8, -5.1, 2.0, 10.2);

    // Exposed brow + dark aviator sunglasses
    ctx.fillStyle = pal.skin;
    ctx.fillRect(3.7, -3.8, 1.9, 7.6);
    ctx.fillStyle = pal.goggles;
    ctx.fillRect(4.3, -4.0, 1.7, 3.4);
    ctx.fillRect(4.3, 0.6, 1.7, 3.4);
    ctx.fillStyle = pal.goggleGlint;
    ctx.fillRect(4.7, -3.4, 0.8, 1.2);
    ctx.fillRect(4.7, 1.2, 0.8, 1.2);
  } else {
    // CS2 Phoenix Connexion: iconic dark tactical ski-mask balaclava + goggles + red seam
    ctx.fillStyle = pal.headWrap;
    ctx.strokeStyle = '#07080c';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.ellipse(0, 0, 6.0, 5.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Subtle fabric crown highlight + crimson Phoenix stripe
    ctx.fillStyle = '#333845';
    ctx.beginPath();
    ctx.ellipse(-1.4, -1.0, 2.8, 2.0, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.headBand;
    ctx.fillRect(-4.6, -0.9, 7.2, 1.8);

    // Eye opening + dark tactical goggles with warm orange glint
    ctx.fillStyle = pal.skin;
    ctx.fillRect(3.4, -3.6, 1.7, 7.2);
    ctx.fillStyle = pal.goggles;
    ctx.fillRect(4.1, -4.1, 1.9, 3.5);
    ctx.fillRect(4.1, 0.6, 1.9, 3.5);
    ctx.fillStyle = pal.goggleGlint;
    ctx.fillRect(4.6, -3.4, 0.9, 1.3);
    ctx.fillRect(4.6, 1.2, 0.9, 1.3);
  }

  ctx.restore();
}
