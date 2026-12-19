// plane-view.js — the mail plane itself: detailed vector chase view, paint, prop blur, lanterns.
import { W, clamp, lerp, paletteOf, rgba } from './project.js';

// Screen anchor of the plane (centre-low); HUD/horizon math shares this.
export const PLANE_X = W / 2, PLANE_Y = 508;

export function drawPlane(ctx, state, t, opts = {}) {
  const p = state.plane;
  const paint = state.aircraft?.paint || { body: '#c8433c', wing: '#f2d492', trim: '#31456e' };
  const pal = paletteOf(state.route);
  const shake = state.shake || 0;
  const sx = PLANE_X + (shake ? Math.sin(t * 47) * shake * 7 : 0);
  const sy = PLANE_Y + Math.sin(t * 2.1) * 2.2 - p.pitch * 46
    + (shake ? Math.cos(t * 53) * shake * 5 : 0);
  const bank = clamp(p.roll, -1.1, 1.1);
  const scale = opts.scale ?? 1;
  // Soft ground shadow (under the plane, offset away from the sun).
  if (opts.agl !== undefined && opts.agl < 170) {
    const k = clamp(1 - opts.agl / 170, 0, 1);
    const shX = PLANE_X + bank * 46 + 26, shY = PLANE_Y + 118 + opts.agl * 0.34;
    const shW = 150 * (0.45 + k * 0.75), shH = shW * 0.16;
    ctx.save();
    ctx.translate(shX, shY); ctx.rotate(bank * 0.55);
    const sg = ctx.createRadialGradient(0, 0, 2, 0, 0, shW);
    sg.addColorStop(0, `rgba(8,12,30,${(0.42 * k).toFixed(3)})`);
    sg.addColorStop(0.62, `rgba(8,12,30,${(0.22 * k).toFixed(3)})`);
    sg.addColorStop(1, 'rgba(8,12,30,0)');
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.ellipse(0, 0, shW, shH, 0, 0, Math.PI * 2); ctx.fill();
    // Wing-shaped darker core so it reads as this plane, not a blob.
    ctx.fillStyle = `rgba(8,12,30,${(0.20 * k).toFixed(3)})`;
    ctx.beginPath(); ctx.ellipse(0, 0, shW * 0.82, shH * 0.42, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, shH * 0.5, shW * 0.13, shH * 1.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(bank * 0.95);
  // Bank shear (nose swings into the turn) + pitch foreshortening.
  ctx.transform(1, 0, -bank * 0.10, 1, 0, 0);
  ctx.scale(scale * (1 - Math.abs(bank) * 0.05),
            scale * (1 - Math.abs(p.pitch) * 0.24 - Math.max(0, -p.pitch) * 0.06));

  const body = paint.body, wing = paint.wing, trim = paint.trim;
  const rgbOf = c => {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(c || ''));
    if (!m) return [200, 80, 70];
    const v = parseInt(m[1], 16);
    return [v >> 16 & 255, v >> 8 & 255, v & 255];
  };
  const tint = (c, f) => { const [r, g, b] = rgbOf(c);
    return `rgb(${Math.min(255, r * f) | 0},${Math.min(255, g * f) | 0},${Math.min(255, b * f) | 0})`; };

  // Wing lantern glow (under everything).
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const sgn of [-1, 1]) {
    const g = ctx.createRadialGradient(sgn * 168, 6, 2, sgn * 168, 6, 62);
    g.addColorStop(0, 'rgba(255,190,100,0.55)');
    g.addColorStop(1, 'rgba(255,140,50,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(sgn * 168, 6, 62, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  // Main wing (slight gull dihedral, tapered, rounded tips).
  wingShape(ctx, -178, 2, 178, 2, 30, wing, trim);
  wingBankShade(ctx, bank);
  // Aileron hinge lines + trim stripes.
  ctx.strokeStyle = 'rgba(40,30,50,0.35)'; ctx.lineWidth = 2;
  for (const sgn of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(sgn * 62, 16); ctx.lineTo(sgn * 168, 12); ctx.stroke();
    ctx.fillStyle = trim;
    ctx.fillRect(sgn > 0 ? 138 : -166, -8, 28, 20);
  }
  // Wing struts down to fuselage.
  ctx.strokeStyle = 'rgba(46,38,58,0.85)'; ctx.lineWidth = 4;
  for (const sgn of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(sgn * 84, 12); ctx.lineTo(sgn * 16, 44); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sgn * 128, 10); ctx.lineTo(sgn * 18, 46); ctx.stroke();
  }

  // Tailplane + fin (nearest camera, drawn over wing root).
  wingShape(ctx, -74, 74, 74, 74, 18, wing, trim);
  ctx.beginPath();
  ctx.moveTo(-7, 44); ctx.quadraticCurveTo(-9, 6, 0, -2);
  ctx.quadraticCurveTo(9, 6, 7, 44); ctx.closePath();
  ctx.fillStyle = trim; ctx.fill();
  ctx.fillStyle = wing;
  ctx.beginPath(); ctx.arc(0, 20, 6.5, 0, Math.PI * 2); ctx.fill(); // postal roundel

  // Fuselage: tapered body from nose (up-screen) to tail (down-screen).
  // Cylindrical shading: dark flanks, sunlit spine offset to the left,
  // and the banked side falls into shade.
  const fg = ctx.createLinearGradient(-30, 0, 30, 0);
  fg.addColorStop(0, tint(body, bank > 0 ? 0.52 : 0.78));
  fg.addColorStop(0.38, tint(body, 1.28));
  fg.addColorStop(0.62, tint(body, 1.0));
  fg.addColorStop(1, tint(body, bank < 0 ? 0.52 : 0.72));
  ctx.beginPath();
  ctx.moveTo(0, -118);                                   // spinner tip
  ctx.quadraticCurveTo(20, -104, 24, -66);               // cowl right
  ctx.quadraticCurveTo(27, -18, 20, 30);
  ctx.quadraticCurveTo(14, 66, 6, 84);
  ctx.lineTo(-6, 84);
  ctx.quadraticCurveTo(-14, 66, -20, 30);
  ctx.quadraticCurveTo(-27, -18, -24, -66);
  ctx.quadraticCurveTo(-20, -104, 0, -118);
  ctx.closePath();
  ctx.fillStyle = fg; ctx.fill();
  ctx.strokeStyle = 'rgba(40,26,40,0.45)'; ctx.lineWidth = 1.8; ctx.stroke();
  // Sun-side highlight spine.
  ctx.beginPath();
  ctx.moveTo(-3, -112); ctx.quadraticCurveTo(9, -60, 7, 20);
  ctx.quadraticCurveTo(5, 58, 1, 80); ctx.lineTo(-4, 80);
  ctx.quadraticCurveTo(-8, 10, -9, -60); ctx.quadraticCurveTo(-8, -100, -3, -112);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,244,220,0.28)'; ctx.fill();
  // Trim cheatline.
  ctx.strokeStyle = trim; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-23, -38); ctx.quadraticCurveTo(0, -30, 23, -38); ctx.stroke();

  // Cockpit canopy with pilot silhouette.
  ctx.beginPath();
  ctx.ellipse(0, -34, 15, 30, 0, 0, Math.PI * 2);
  const cg = ctx.createLinearGradient(-14, -60, 14, -8);
  cg.addColorStop(0, 'rgba(190,228,255,0.95)');
  cg.addColorStop(0.5, 'rgba(90,140,190,0.9)');
  cg.addColorStop(1, 'rgba(40,70,120,0.95)');
  ctx.fillStyle = cg; ctx.fill();
  ctx.strokeStyle = 'rgba(30,26,48,0.8)'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.fillStyle = 'rgba(38,30,52,0.9)';
  ctx.beginPath(); ctx.arc(0, -40, 7.5, 0, Math.PI * 2); ctx.fill();      // helmet
  ctx.beginPath(); ctx.ellipse(0, -24, 10, 9, 0, 0, Math.PI * 2); ctx.fill(); // shoulders
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-9, -56); ctx.quadraticCurveTo(-12, -38, -8, -22); ctx.stroke();

  // Mail satchel + letter emblem on the flank.
  ctx.fillStyle = '#8a5a33';
  roundish(ctx, -30, 6, 17, 24, 4); ctx.fill();
  roundish(ctx, 13, 6, 17, 24, 4); ctx.fill();
  ctx.fillStyle = '#fff6e0';
  ctx.fillRect(-26, 13, 9, 6); ctx.fillRect(17, 13, 9, 6);
  ctx.strokeStyle = '#c8433c'; ctx.lineWidth = 1.2;
  ctx.strokeRect(-26, 13, 9, 6); ctx.strokeRect(17, 13, 9, 6);

  // Exhaust stubs + heat shimmer hint.
  ctx.fillStyle = 'rgba(60,54,66,0.9)';
  ctx.fillRect(-27, -74, 6, 14); ctx.fillRect(21, -74, 6, 14);

  // Propeller blur disc at the nose + spinner.
  const propA = t * (26 + p.throttle * 60);
  ctx.save();
  ctx.translate(0, -112);
  ctx.scale(1, 0.30);
  const pg = ctx.createRadialGradient(0, 0, 4, 0, 0, 58);
  pg.addColorStop(0, 'rgba(240,240,245,0.05)');
  pg.addColorStop(0.8, 'rgba(230,232,240,0.10)');
  pg.addColorStop(1, 'rgba(230,232,240,0.02)');
  ctx.fillStyle = pg;
  ctx.beginPath(); ctx.arc(0, 0, 58, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(250,250,255,0.16)'; ctx.lineWidth = 3.4;
  for (let k = 0; k < 3; k++) {
    const a = propA + k * (Math.PI * 2 / 3);
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * 56, Math.sin(a) * 56); ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(0, -112, 8, 0, Math.PI * 2);
  ctx.fillStyle = trim; ctx.fill();
  ctx.beginPath(); ctx.arc(-2.5, -115, 2.6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill();

  // Wingtip lanterns (paper lantern ribs) + nav lights.
  for (const sgn of [-1, 1]) {
    ctx.save(); ctx.translate(sgn * 172, 4);
    ctx.beginPath(); ctx.ellipse(0, 0, 10, 13, 0, 0, Math.PI * 2);
    ctx.fillStyle = sgn < 0 ? '#ff9a7a' : '#ffd98f'; ctx.fill();
    ctx.strokeStyle = 'rgba(120,60,30,0.55)'; ctx.lineWidth = 1.2;
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath(); ctx.ellipse(0, 0, Math.abs(k) * 3.4 + 1.5, 13, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = '#5a3a22'; ctx.fillRect(-4, -16, 8, 4); ctx.fillRect(-4, 12, 8, 4);
    ctx.restore();
  }
  // Tail lantern.
  ctx.beginPath(); ctx.ellipse(0, 92, 7, 9, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#ffe2a8'; ctx.fill();
  ctx.strokeStyle = 'rgba(120,60,30,0.5)'; ctx.stroke();

  // Rim light from the palette sun on the upper edges.
  ctx.strokeStyle = rgba(pal.sun, 0.55); ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-176, -4); ctx.quadraticCurveTo(0, -20, 176, -4); ctx.stroke();

  ctx.restore();

  void lerp;
}

let lastWingPath = null;
function wingBankShade(ctx, bank) {
  if (!lastWingPath || Math.abs(bank) < 0.04) return;
  ctx.save();
  ctx.clip(lastWingPath);
  const wg = ctx.createLinearGradient(-178, 0, 178, 0);
  const dark = `rgba(30,24,60,${Math.min(0.32, Math.abs(bank) * 0.32).toFixed(3)})`;
  wg.addColorStop(0, bank > 0 ? 'rgba(255,240,210,0.10)' : dark);
  wg.addColorStop(0.5, 'rgba(0,0,0,0)');
  wg.addColorStop(1, bank > 0 ? dark : 'rgba(255,240,210,0.10)');
  ctx.fillStyle = wg;
  ctx.fillRect(-184, -26, 368, 56);
  ctx.restore();
}
function wingShape(ctx, x1, y1, x2, y2, chord, fill, trim) {
  const midY = (y1 + y2) / 2;
  const path = new Path2D();
  lastWingPath = path;
  path.moveTo(x1, y1 + 4);
  path.quadraticCurveTo(x1 + (x2 - x1) * 0.28, midY - chord * 0.62, 0, midY - chord * 0.55);
  path.quadraticCurveTo(x1 + (x2 - x1) * 0.72, midY - chord * 0.62, x2, y2 + 4);
  path.quadraticCurveTo(x2 - 6, y2 + chord * 0.55, x1 + (x2 - x1) * 0.72, midY + chord * 0.5);
  path.quadraticCurveTo(0, midY + chord * 0.58, x1 + (x2 - x1) * 0.28, midY + chord * 0.5);
  path.quadraticCurveTo(x1 + 6, y1 + chord * 0.55, x1, y1 + 4);
  path.closePath();
  ctx.fillStyle = fill; ctx.fill(path);
  ctx.strokeStyle = 'rgba(46,36,58,0.45)'; ctx.lineWidth = 2; ctx.stroke(path);
  // Rib stitching.
  ctx.strokeStyle = 'rgba(46,36,58,0.16)'; ctx.lineWidth = 1.4;
  for (let i = 1; i < 12; i++) {
    const x = lerp(x1, x2, i / 12);
    if (Math.abs(x) < 26) continue;
    ctx.beginPath(); ctx.moveTo(x, midY - chord * 0.5); ctx.lineTo(x, midY + chord * 0.48); ctx.stroke();
  }
  void trim;
}

function roundish(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
