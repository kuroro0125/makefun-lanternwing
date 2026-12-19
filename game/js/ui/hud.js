// hud.js — live flight instruments: speed/stall tape, altitude, compass, VSI, horizon, fuel, score, wind, objective, PAPI.
import { W, H, clamp, lerp, roundRect, projectClamped, wrapAngle } from '../render/project.js';
import { drawMinimap } from './minimap.js';
import { papiCounts } from '../render/runway-view.js';
import { terrainH } from '../render/terrain-view.js';
import * as Instruments from '../systems/instruments.js';
import * as Engine from '../systems/engine.js';

const INK = '#ffe9c4', AMBER = '#ffcf7d', DIM = 'rgba(255,233,196,0.66)';
const PANEL = 'rgba(16,20,46,0.66)', EDGE = 'rgba(255,205,130,0.5)';

export function objectiveOf(state) {
  try {
    if (typeof Engine.objective === 'function') {
      const o = Engine.objective(state);
      if (o && Number.isFinite(o.x)) return o;
    }
  } catch { /* local fallback below */ }
  const p = state.plane;
  const ring = (state.rings || [])[state.ringIndex];
  const tgt = ring && !ring.passed && !ring.missed
    ? { kind: 'ring', x: ring.x, y: ring.y, z: ring.z }
    : { kind: 'runway', x: state.runway?.x ?? p.x, y: (state.runway?.elev ?? 12) + 30, z: state.runway?.z ?? p.z };
  const dist = Math.hypot(tgt.x - p.x, tgt.y - p.y, tgt.z - p.z);
  const bearingDeg = (Math.atan2(tgt.x - p.x, -(tgt.z - p.z)) * 180 / Math.PI + 360) % 360;
  const headingDeg = (p.heading * 180 / Math.PI % 360 + 360) % 360;
  let relDeg = bearingDeg - headingDeg;
  while (relDeg > 180) relDeg -= 360;
  while (relDeg < -180) relDeg += 360;
  return { ...tgt, dist, bearingDeg, relDeg };
}

function panel(ctx, x, y, w, h, r = 12) {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = PANEL; ctx.fill();
  ctx.strokeStyle = EDGE; ctx.lineWidth = 1.5; ctx.stroke();
}
function label(ctx, text, x, y, size = 11, col = DIM, align = 'left', weight = 700) {
  ctx.fillStyle = col;
  ctx.font = `${weight} ${size}px Georgia, serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}
const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function drawHud(ctx, state, cam, t, opts = {}) {
  const p = state.plane;
  const obj = objectiveOf(state);
  drawCompass(ctx, state, obj);
  drawObjectivePanel(ctx, state, obj);
  drawScorePanel(ctx, state);
  drawSpeedTape(ctx, state, t);
  drawAltTape(ctx, state);
  drawHorizon(ctx, state);
  drawFuelWind(ctx, state);
  drawMinimap(ctx, state, 18, H - 186, 216, 168);
  drawObjectiveMarker(ctx, state, cam, obj, t);
  if (obj.kind === 'runway') drawGlidePapi(ctx, state);
  drawBanner(ctx, state, t);
  if (p.stalled) drawStall(ctx, t);
  if (opts.touch) drawTouchZones(ctx);
  // Controls hint in its own pill, fully inside frame, clear of fuel/minimap.
  const hint = 'W/S pitch · A/D turn · R/F throttle · SPACE boost · P pause · M chart · 0 mute';
  ctx.font = '600 12px Georgia, serif';
  const hw2 = ctx.measureText(hint).width + 30;
  roundRect(ctx, 792 - hw2 / 2, H - 30, hw2, 24, 12);
  ctx.fillStyle = 'rgba(16,20,46,0.62)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,130,0.35)'; ctx.lineWidth = 1.2; ctx.stroke();
  label(ctx, hint, 792, H - 17.5, 12, 'rgba(255,240,214,0.85)', 'center', 600);
}

function drawCompass(ctx, state, obj) {
  const x = W / 2 - 250, y = 16, w = 500, h = 44;
  panel(ctx, x, y, w, h);
  const headingDeg = ((state.plane.heading * 180 / Math.PI) % 360 + 360) % 360;
  ctx.save();
  roundRect(ctx, x + 4, y + 4, w - 8, h - 8, 9); ctx.clip();
  const pxPerDeg = 3.4;
  let ticks = null;
  try {
    if (typeof Instruments.compassTicks === 'function') ticks = Instruments.compassTicks(headingDeg);
  } catch { ticks = null; }
  if (!Array.isArray(ticks) || !ticks.length) {
    ticks = [];
    for (let d = -75; d <= 75; d += 15) {
      const deg = ((Math.round(headingDeg / 15) * 15 + d) % 360 + 360) % 360;
      ticks.push({ deg, rel: wrapAngle((deg - headingDeg) * Math.PI / 180) * 180 / Math.PI,
        label: { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[deg] || String(deg / 10) });
    }
  }
  for (const tick of ticks) {
    const rel = tick.rel ?? tick.relDeg ?? 0;
    if (Math.abs(rel) > 72) continue;
    const tx = W / 2 + rel * pxPerDeg;
    const major = (tick.deg % 45 === 0);
    ctx.strokeStyle = major ? AMBER : 'rgba(255,233,196,0.5)';
    ctx.lineWidth = major ? 2.4 : 1.4;
    ctx.beginPath(); ctx.moveTo(tx, y + h - 8); ctx.lineTo(tx, y + h - (major ? 20 : 15)); ctx.stroke();
    if (tick.label && Math.abs(rel) <= 68) label(ctx, tick.label, tx, y + 15, major ? 16 : 12, major ? INK : DIM, 'center');
  }
  // Objective bug on the tape.
  if (obj && Number.isFinite(obj.relDeg) && Math.abs(obj.relDeg) <= 74) {
    const bx = W / 2 + obj.relDeg * pxPerDeg;
    ctx.fillStyle = obj.kind === 'ring' ? '#ffcf5c' : '#8fe3ff';
    ctx.beginPath();
    ctx.moveTo(bx, y + h - 4); ctx.lineTo(bx - 7, y + h - 16); ctx.lineTo(bx + 7, y + h - 16);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // Centre lubber + digital heading.
  ctx.fillStyle = '#ff9a5c';
  ctx.beginPath();
  ctx.moveTo(W / 2, y + h + 2); ctx.lineTo(W / 2 - 8, y + h + 14); ctx.lineTo(W / 2 + 8, y + h + 14);
  ctx.closePath(); ctx.fill();
  label(ctx, `${String(Math.round(headingDeg)).padStart(3, '0')}°`, W / 2, y + h + 26, 15, INK, 'center');
}

function drawObjectivePanel(ctx, state, obj) {
  panel(ctx, 18, 16, 292, 92);
  const route = state.route || {};
  label(ctx, `✉ ${route.name || 'Postal route'}`, 32, 38, 16.5, INK);
  label(ctx, `${route.from || ''} → ${route.to || ''}`, 32, 60, 13, DIM);
  const total = (state.rings || []).length;
  const done = (state.rings || []).filter(r => r.passed).length;
  const text = obj.kind === 'ring'
    ? `RING ${Math.min(state.ringIndex + 1, total)} / ${total} · ${Math.round(obj.dist)} m`
    : `LAND HOME · ${Math.round(obj.dist)} m`;
  label(ctx, text, 32, 86, 15, obj.kind === 'ring' ? '#ffcf5c' : '#8fe3ff');
  // Ring pips.
  const pipGap = Math.min(15, 96 / Math.max(total, 1));
  (state.rings || []).forEach((r, i) => {
    const px = 202 + i * pipGap;
    ctx.beginPath(); ctx.arc(px, 86, 5, 0, Math.PI * 2);
    ctx.fillStyle = r.passed ? '#7dffb0' : r.missed ? '#ff7a7a' : i === state.ringIndex ? '#ffcf5c' : 'rgba(160,220,255,0.55)';
    ctx.fill();
  });
  void done;
}

function drawScorePanel(ctx, state) {
  panel(ctx, W - 310, 16, 292, 92);
  label(ctx, 'SCORE', W - 296, 36, 11.5, DIM);
  label(ctx, String(Math.round(state.score || 0)).padStart(6, '0'), W - 296, 62, 30, '#ffe9b0');
  const combo = state.combo || 0;
  label(ctx, combo > 1 ? `COMBO ×${combo}` : 'COMBO —', W - 32, 40, 16,
    combo > 1 ? '#ffcf5c' : DIM, 'right');
  label(ctx, `⏱ ${fmtTime(state.time || 0)}`, W - 32, 66, 16, INK, 'right');
  const route = state.route || {};
  if (route.targetScore) {
    const frac = clamp((state.score || 0) / route.targetScore, 0, 1);
    roundRect(ctx, W - 296, 88, 264, 9, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
    if (frac > 0) {
      roundRect(ctx, W - 296, 88, Math.max(9, 264 * frac), 9, 4);
      ctx.fillStyle = frac >= 1 ? '#7dffb0' : '#ffcf5c'; ctx.fill();
    }
    label(ctx, `target ${route.targetScore}`, W - 296, 80, 10.5, DIM);
  }
}

function tape(ctx, x, y, w, h, value, opts) {
  panel(ctx, x, y, w, h);
  ctx.save();
  roundRect(ctx, x + 3, y + 3, w - 6, h - 6, 9); ctx.clip();
  const { min, max, step, pxPer, format, stallBelow } = opts;
  const cy = y + h / 2;
  if (stallBelow !== undefined) {
    const topY = cy - (stallBelow - value) * pxPer;
    ctx.fillStyle = 'rgba(255,70,70,0.4)';
    ctx.fillRect(x, Math.max(topY, y), w, y + h - Math.max(topY, y));
    ctx.fillStyle = 'rgba(255,120,90,0.85)';
    ctx.fillRect(x, topY - 2, w, 3);
  }
  const lo = Math.max(min, Math.floor((value - h / 2 / pxPer) / step) * step);
  const hi = Math.min(max, value + h / 2 / pxPer + step);
  for (let v = lo; v <= hi; v += step) {
    const ty = cy - (v - value) * pxPer;
    if (ty < y + 8 || ty > y + h - 8) continue;
    ctx.strokeStyle = 'rgba(255,233,196,0.65)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x + w - 22, ty); ctx.lineTo(x + w - 8, ty); ctx.stroke();
    label(ctx, format(v), x + w - 27, ty, 12.5, INK, 'right', 600);
  }
  ctx.restore();
  // Centre readout box.
  roundRect(ctx, x - 6, cy - 21, w + 12, 42, 9);
  ctx.fillStyle = 'rgba(24,18,52,0.94)'; ctx.fill();
  ctx.strokeStyle = AMBER; ctx.lineWidth = 2; ctx.stroke();
  return cy;
}

function drawSpeedTape(ctx, state, t) {
  const p = state.plane;
  const kmh = p.speed * 3.6;
  label(ctx, 'AIRSPEED', 64, 196, 11.5, DIM, 'center');
  const cy = tape(ctx, 18, 208, 92, 252, kmh,
    { min: 0, max: 340, step: 20, pxPer: 2.5, format: v => String(v), stallBelow: 28 * 3.6 });
  label(ctx, String(Math.round(kmh)), 64, cy - 8, 25, p.stalled ? '#ff8a7a' : '#ffe9b0', 'center');
  label(ctx, `km/h · ${p.speed.toFixed(0)} m/s`, 64, cy + 13, 10.5, DIM, 'center', 600);
  if (p.speed < 36) label(ctx, 'STALL ↓', 64, 224, 12.5, (t % 0.7 < 0.42) ? '#ff8a7a' : DIM, 'center');
  // Throttle panel in the gap between tape and chart — nothing overlaps it.
  panel(ctx, 18, 468, 92, 54);
  label(ctx, 'THR', 30, 483, 11, DIM);
  label(ctx, `${Math.round(p.throttle * 100)}%`, 98, 483, 13, INK, 'right', 700);
  roundRect(ctx, 30, 494, 68, 13, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
  roundRect(ctx, 30, 494, Math.max(9, 68 * clamp(p.throttle, 0, 1)), 13, 6);
  ctx.fillStyle = p.throttle > 0.92 ? '#ffb05c' : '#8fe3ff'; ctx.fill();
}

function drawAltTape(ctx, state) {
  const p = state.plane;
  const ground = terrainH(state.terrainSeed ?? 1, p.x, p.z);
  const agl = Math.max(0, p.y - Math.max(ground, 0));
  label(ctx, 'ALTITUDE', W - 64, 196, 11.5, DIM, 'center');
  const cy = tape(ctx, W - 110, 208, 92, 252, p.y,
    { min: 0, max: 900, step: 50, pxPer: 1.05, format: v => String(v) });
  label(ctx, `${Math.round(p.y)} m`, W - 64, cy - 8, 22, '#ffe9b0', 'center');
  label(ctx, `AGL ${Math.round(agl)} m`, W - 64, cy + 13, 11, agl < 45 ? '#ffcf5c' : DIM, 'center', 600);
  // Vertical speed.
  const vy = p.vy || 0;
  panel(ctx, W - 110, 470, 92, 52);
  label(ctx, 'V/S', W - 98, 486, 10.5, DIM);
  label(ctx, `${vy >= 0 ? '▲' : '▼'} ${Math.abs(vy).toFixed(1)}`, W - 30, 486, 15,
    vy < -5 ? '#ff8a7a' : INK, 'right');
  label(ctx, 'm/s', W - 30, 508, 10.5, DIM, 'right', 600);
  // VSI needle bar.
  const frac = clamp(vy / 12, -1, 1);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(W - 98, 500, 56, 5);
  ctx.fillStyle = vy < -5 ? '#ff8a7a' : '#8fe3ff';
  const midX = W - 70;
  ctx.fillRect(Math.min(midX, midX + frac * 28), 500, Math.abs(frac * 28) || 2, 5);
}

function drawHorizon(ctx, state) {
  const p = state.plane;
  const cx = 168, cy = 316, r = 35;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-p.roll);
  const shift = clamp(p.pitch * 180 / Math.PI * 1.25, -32, 32);
  ctx.fillStyle = '#5d9fd6'; ctx.fillRect(-r - 8, -r - 8, (r + 8) * 2, r + 8 + shift);
  ctx.fillStyle = '#7a5c3d'; ctx.fillRect(-r - 8, shift, (r + 8) * 2, r + 8);
  ctx.strokeStyle = '#fff3d6'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r, shift); ctx.lineTo(r, shift); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,243,214,0.65)'; ctx.lineWidth = 1.4;
  for (const d of [-20, -10, 10, 20]) {
    const yy = shift - d * 1.25, ww = Math.abs(d) === 20 ? 11 : 18;
    ctx.beginPath(); ctx.moveTo(-ww, yy); ctx.lineTo(ww, yy); ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = EDGE; ctx.lineWidth = 2; ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = '#ffcf5c'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 23, cy); ctx.lineTo(cx - 9, cy); ctx.lineTo(cx - 9, cy + 6);
  ctx.moveTo(cx + 23, cy); ctx.lineTo(cx + 9, cy); ctx.lineTo(cx + 9, cy + 6);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.fillStyle = '#ffcf5c'; ctx.fill();
  label(ctx, 'HORIZON', cx, cy + r + 12, 9.5, DIM, 'center');
}

function drawFuelWind(ctx, state) {
  const x = 248, y = H - 96;
  panel(ctx, x, y, 238, 78);
  label(ctx, '⛽ FUEL', x + 14, y + 20, 12, DIM);
  label(ctx, `${Math.round(state.fuel)}%`, x + 224, y + 20, 16,
    state.fuel < 20 ? '#ff8a7a' : INK, 'right');
  roundRect(ctx, x + 14, y + 32, 210, 13, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
  const frac = clamp(state.fuel / 100, 0, 1);
  if (frac > 0) {
    roundRect(ctx, x + 14, y + 32, Math.max(10, 210 * frac), 13, 6);
    ctx.fillStyle = state.fuel < 20 ? '#ff7a6a' : state.fuel < 45 ? '#ffcf5c' : '#7ddba0';
    ctx.fill();
  }
  const wind = state.wind || { kmh: 0, dirDeg: 0 };
  label(ctx, `WIND ${Math.round(wind.kmh)} km/h`, x + 14, y + 62, 13, '#aee2ff');
  // Arrow relative to heading.
  let arrow = null;
  try { if (typeof Instruments.windArrow === 'function') arrow = Instruments.windArrow(wind, state.plane.heading * 180 / Math.PI); } catch { arrow = null; }
  const rel = (arrow && Number.isFinite(arrow.relDeg)) ? arrow.relDeg
    : ((wind.dirDeg ?? 0) - state.plane.heading * 180 / Math.PI);
  ctx.save();
  ctx.translate(x + 158, y + 62);
  ctx.rotate(rel * Math.PI / 180);
  ctx.strokeStyle = '#aee2ff'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 11); ctx.lineTo(0, -11);
  ctx.moveTo(-5, -4); ctx.lineTo(0, -12); ctx.lineTo(5, -4); ctx.stroke();
  ctx.restore();
  label(ctx, '+fuel / ring', x + 224, y + 62, 11, DIM, 'right', 600);
}

function drawObjectiveMarker(ctx, state, cam, obj, t) {
  const pt = projectClamped(cam, obj.x, obj.y, obj.z, 70);
  const col = obj.kind === 'ring' ? '#ffcf5c' : '#8fe3ff';
  ctx.save();
  ctx.translate(pt.x, pt.y);
  ctx.rotate(Math.PI / 4);
  const s = pt.off ? 13 : 10 + Math.sin(t * 4) * 1.6;
  ctx.strokeStyle = col; ctx.lineWidth = 2.8;
  ctx.strokeRect(-s, -s, s * 2, s * 2);
  ctx.restore();
  const lx = clamp(pt.x, 76, W - 76), ly = clamp(pt.y + 30, 40, H - 44);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 5;
  label(ctx, `${obj.kind === 'ring' ? '✉' : '⌂'} ${Math.round(obj.dist)}m`,
    lx, ly, 13.5, col, 'center');
  if (pt.behind) label(ctx, 'behind you — turn!', lx, ly + 19, 12, '#ffb09a', 'center', 600);
  ctx.restore();
}

function drawGlidePapi(ctx, state) {
  const { white, red, dev } = papiCounts(state);
  const x = W - 214, y = 112;
  panel(ctx, x, y, 196, 68); // bottom 180: clear of ALTITUDE label at 196
  label(ctx, 'PAPI · GLIDE', x + 98, y + 14, 11.5, DIM, 'center');
  for (let k = 0; k < 4; k++) {
    ctx.beginPath(); ctx.arc(x + 42 + k * 38, y + 37, 12, 0, Math.PI * 2);
    ctx.fillStyle = k < white ? '#fffdf2' : '#ff4040'; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 2; ctx.stroke();
  }
  const msg = white === 2 ? 'on glidepath' : white > 2 ? 'too high — descend' : 'too low — climb!';
  label(ctx, `${msg} (${dev >= 0 ? '+' : ''}${dev.toFixed(1)}°)`, x + 98, y + 58, 12.5,
    white === 2 ? '#7dffb0' : '#ffcf5c', 'center', 600);
  void red;
}

function drawBanner(ctx, state, t) {
  if (!state.message || (state.messageT ?? 0) <= 0) return;
  const a = clamp(state.messageT, 0, 1);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.font = '700 19px Georgia, serif';
  const w = Math.min(ctx.measureText(state.message).width + 44, 356);
  const slide = (1 - a) * 26;                 // drifts in from the left edge
  const x = 18 - slide, y = 118;
  roundRect(ctx, x, y, w, 42, 21);
  ctx.fillStyle = 'rgba(24,20,52,0.82)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,207,125,0.75)'; ctx.lineWidth = 1.6; ctx.stroke();
  label(ctx, state.message, x + w / 2, y + 21.5, 19, '#ffe9b0', 'center');
  ctx.restore();
  void t;
}

function drawStall(ctx, t) {
  if (t % 0.66 > 0.4) return;
  ctx.save();
  roundRect(ctx, W / 2 - 150, 104, 300, 42, 12);
  ctx.fillStyle = 'rgba(150,26,26,0.88)'; ctx.fill();
  ctx.strokeStyle = '#ffb09a'; ctx.lineWidth = 2.4; ctx.stroke();
  label(ctx, '⚠ STALL — nose down, add power', W / 2, 125.5, 16.5, '#fff0e6', 'center');
  ctx.restore();
}

function drawTouchZones(ctx) {
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.strokeStyle = 'rgba(255,220,170,0.4)';
  for (const [x, y, w, h, txt] of [
    [18, 300, 86, 150, '◀'], [W - 104, 300, 86, 150, '▶'],
    [W / 2 - 190, H - 170, 110, 64, '▲ climb'], [W / 2 + 80, H - 170, 110, 64, '▼ sink'],
  ]) {
    roundRect(ctx, x, y, w, h, 14); ctx.fill(); ctx.stroke();
    label(ctx, txt, x + w / 2, y + h / 2, 17, 'rgba(255,240,214,0.8)', 'center');
  }
  ctx.restore();
}
export { fmtTime, lerp };
