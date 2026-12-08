// Side elevations in an 84 × 32 artboard. Each closed contour describes the
// complete outer silhouette; inner subpaths cut out guards, handles and stocks.
const profiles = {
  glock18: 'M24 6h32v6l-3 2H42l-2 6h-9l-2 7h-9l5-16h-2z M33 14l-1 4h7l1-4z',
  usps: 'M15 7h32v2h18v5H47v1h-9l-2 6h-9l-2 7H15l5-16h-5z M29 15l-1 4h7l1-4z',
  p2000: 'M25 7l3-2h23l4 2v6l-3 2H41l-2 6h-8l-2 6h-9l5-14h-2z M33 15l-1 4h6l1-4z',
  dual_berettas: 'M14 9l4-3h8v2h13V6h7v7l-10 1-3 6h-8l-2 7h-9l5-15h-5z M26 14l-1 4h6l2-4z',
  p250: 'M24 8l4-2h22l3 2v5l-3 2H40l-2 6h-7l-1 5-9 1 4-14h-2z M32 15l-1 4h6l1-4z',
  tec9: 'M18 9h11V6h30v8H43v13h-6V15h-4l-2 5h-7l-2 7h-8l6-14h-2z M26 15l-1 3h5l1-3z',
  fiveseven: 'M21 7l5-2h29l2 3-2 6h-9l-3 6-10 1-2 7h-9l5-16-6-1z M35 15l-1 4 8-1 2-4z',
  cz75: 'M21 9l3-3h28l3 2v5l-5 1-2 13h-6l2-12h-5l-3 6h-8l-3 7h-9l6-16h-3z M30 15l-1 4h6l2-4z',
  deagle: 'M18 8l4-3h21l4 2h13v7l-18 1-3 7h-9l-2 6-11-1 6-14-5-1z M32 15l-2 5h8l2-5z',
  r8: 'M18 9l4-4 8 1 2 2h27v6l-20 1-4 6h-9l-2 6-9-1 6-14z M28 15l-1 4h7l2-4z',
  mac10: 'M12 12h12V8h23v3h9v4h-9v3h-7v11h-6V18h-6l-2-4H14v6h-3z',
  mp9: 'M9 10h19l4-3h16v3h12v5H50v8l-5-2v-6h-5v13h-6V16h-5l-3-3H13v8l-4 1z',
  bizon: 'M5 12h17l3-3h25l4 2h12v2h8v3H58v5H36l-2-4h-5l-3 8-5-2 3-8H10l-6 6z',
  ump45: 'M6 11h14l5-3h25l6 2v2h9v3H52l-2 3h-8l-1 11-6-1 1-11h-7l-4 9-6-2 3-9H12l-6 7z M9 14v4l8-5z',
  mp7: 'M9 12h13v-2h7V7h17l4 3h8v2h8v3H51v8l-4 1-2-8h-7l-1 13h-6l1-13H20l-8 4H9z',
  mp5sd: 'M4 12l13-2h10l3-3h12l3 3h7V9h23v7H50l-5 1-1 6 3 4-5 2-4-7 1-5h-9l-4 8-6-2 2-8H12l-9 6z',
  p90: 'M7 11l6-3h10V6h31v3h7l2 3h7v4h-9l-4 6h-8l-4-6h-7l-10 8H12l-6-4z M18 14l-4 5 9 1 6-6z M49 14l3 5h3l3-5z',
  nova: 'M4 15l17-5h45V8h10v4H63v4H36l-3 3h-8l-5-3-13 8-4-1z M26 14v3h6l2-3z',
  sawedoff: 'M12 15l13-6h39v4h-5v3H36l-4 4h-8l-8 4-5-3 10-8z M27 14l-1 4h4l3-4z',
  mag7: 'M14 10h23V7h11l4 3h15v4H51v4H38v10h-9V17H16l-4-3z',
  xm1014: 'M4 11h13l4-2h52v4h-7v3H38l-5 3h-7l-2 7-6-2 3-9h-8l-9 6z M28 14l-1 3h5l3-3z',
  negev: 'M4 12h15l4-3h12V6h8v3h13l3 2h12v-2h3v3h6v3H60l-4 3h-6v9H34V17h-5l-4 8-6-2 3-8h-9l-8 6z',
  m249: 'M3 11h18l4-3h15l2-3h7l2 4h11v2h14v3H61l-5 4h-6v10H35V17h-6l-3 8-7-2 4-9H12l-8 6z M43 9h5l-1-2h-3z',
  galil: 'M3 12l17-3h16l3-2 4 2h17v2h12V9h3v3h5v3H60l-4 2H43l3 10-6 1-5-12h-7l-4 9-6-2 4-9H12l-7 7z',
  famas: 'M4 11l10-2h9l8-5h19l6 5h5v2h11v3H57l-5 4h-5l-3 7-7-2 3-8H26v3l2 8-7 1-3-11H9l-4 5z M29 9h22l-3-3H33z',
  ak47: 'M3 12l15-3 7 1 3-2h13l3 2h14l2-2h6v3h6V7h2l1 5h5v3H59l-5 2H43q2 6 10 9l-5 4q-9-4-12-14h-9l-4 10-6-3 5-9-9 1-8 7z',
  m4a4: 'M4 10h11v2h9V9h9V6h13v3h13v2h8l3-5 2 6h7v3H61l-3 2H43l2 10-7 1-3-12h-7l-4 9-6-3 4-8h-9l-8 7z M36 9h7V8h-7z',
  m4a1s: 'M3 10h10v2h8V9h8V6h13v3h13v2h5l2-4 2 5h3V9h15v7H67v-2H55l-3 3H39l2 10-6 1-4-12h-6l-4 9-6-3 4-8h-7l-7 6z M32 9h7V8h-7z',
  ssg08: 'M3 13l10-4h10v2h7V8h-5V5h4V4h14v2h6v4h-6v2h17v-1h21v3H59l-5 3H39v5h-7v-5h-8l-5 6-6-2 4-7-12 8z',
  sg553: 'M4 12h17l5-3h8V7h-4V4h14v4h-5v2h17l4 2h10V8h2v4h7v3H60l-6 2H42l4 10-6 1-5-12h-7l-4 9-6-2 4-9H12l-7 7z M8 14v4l8-5z',
  aug: 'M5 12l9-3h11l6 1h6l4-4h-5V3h17v4h-6l-3 4h12v2h22v3H57l-2 7-4-1-1-6h-7l-6 8h-5l1-8h-6l-2 11-6-1 2-10H9l-4 4z M36 16l-1 5 5-5z',
  awp: 'M3 12l11-4h10v3h7V8h-7V4h5V3h12v2h8V3h5v6H42v3h14l3-2h21v3H61l-5 4H41v6H30v-6h-5l-6 7-8-2 2-6-9 5z M15 15l-2 5h4l5-6z',
  g3sg1: 'M3 11h17l4-2h6V7h-5V4h5V3h11v2h7v4H37v2h17l5 1h18v3H58l-6 3H40l1 9h-7l-2-11h-6l-5 9-6-2 4-9H12l-8 6z',
  scar20: 'M3 10l13-2 5 2h9V7h-6V4h5V3h12v2h8v4H38v1h20l4 2h17v3H59l-5 3H41v10h-8V16h-6l-4 9-6-2 4-9h-8l-8 6z',
  knife: 'M9 16l4-3 17-1 1-5 3 1v4l20-1 18-5q-7 14-23 15H34l-1 4-4-1v-5l-16 3-4-2z',
  zeus: 'M18 10l6-4h24l6 3h8v3h-7v3h7v3h-9l-4 2H38l-6 8-9-1 3-11h-8z',
};

const paths = new Map();
export function drawArmoryProfile(ctx, item, skin, mono = false) {
  const id = item.id;
  if (!profiles[id]) return false;
  if (!paths.has(id)) paths.set(id, new Path2D(profiles[id]));
  const path = paths.get(id);
  const st = item.modelStyle;
  const pistol = item.category === 'pistols';
  function paint() {
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0b101a';
    ctx.lineWidth = 1.3;
    ctx.stroke(path);
    ctx.clip(path, 'evenodd');
    const metal = ctx.createLinearGradient(0, 5, 0, 21);
    metal.addColorStop(0, mono ? '#fff' : (skin?.stripe || '#bdc8ce'));
    metal.addColorStop(0.30, mono ? '#eff1f4' : (skin?.primary || st.body));
    metal.addColorStop(0.61, mono ? '#c7ced3' : (skin?.accent || st.accent));
    metal.addColorStop(1, mono ? '#e7eaed' : '#242a32');
    ctx.fillStyle = metal;
    ctx.fillRect(0, 0, 84, 32);
    if (id === 'knife') {
      ctx.fillStyle = mono ? '#fff' : '#aab9c3';
      ctx.beginPath(); ctx.moveTo(34, 19); ctx.lineTo(70, 8); ctx.lineTo(55, 22); ctx.fill();
    }
    ctx.fillStyle = mono ? '#c0c8ce' : (skin?.accent || st.accent);
    ctx.fillRect(0, pistol ? 15 : 9, pistol ? 34 : 21, 23);
    if (skin?.id === 'fade') {
      const fade = ctx.createLinearGradient(14, 0, 64, 0);
      for (const [at, color] of [[0, '#ffaf33'], [0.48, '#e44292'], [1, '#7c3aed']]) fade.addColorStop(at, color);
      ctx.fillStyle = fade;
      ctx.fillRect(9, 9, 55, 5);
    }
    ctx.fillStyle = mono ? '#8f9aa3' : '#192430';
    for (let x = pistol ? 23 : 45; x < (pistol ? 29 : 56); x += 2) ctx.fillRect(x, pistol ? 8 : 11, 0.85, 3.6);
    for (let x = 16; x < 46; x += 2.7) ctx.fillRect(x, 20, 0.8, 9);
    ctx.fillRect(pistol ? 34 : 26, 10.2, pistol ? 7 : 9, 1.9);
    ctx.fillStyle = mono ? '#fff' : '#d0dce4';
    ctx.globalAlpha = 0.7;
    ctx.fillRect(pistol ? 24 : 22, 9.5, pistol ? 20 : 33, 0.45);
    ctx.fillRect(51, 12.1, 27, 0.55);
    ctx.fillRect(28, 13, 1, 1);
    ctx.fillRect(35, 14, 1, 1);
    ctx.restore();
  }
  if (id === 'dual_berettas') {
    ctx.save(); ctx.translate(16, -3); ctx.globalAlpha *= 0.75; paint(); ctx.restore();
  }
  paint();
  return true;
}
