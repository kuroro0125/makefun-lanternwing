// runway-view.js — home runway: strip, threshold piano keys, centreline, edge lanterns, PAPI, approach lights.
import { clamp, project, poly, dirOf, rightOf } from './project.js';
import * as Landing from '../systems/landing.js';

export function runwayCorners(rw) {
  const d = dirOf(rw.heading), r = rightOf(rw.heading);
  const hw = (rw.width || 30) / 2, len = rw.length || 900, e = rw.elev ?? 12;
  const pt = (along, lat) => ({
    x: rw.x + d.x * along + r.x * lat,
    y: e,
    z: rw.z + d.z * along + r.z * lat,
  });
  return { pt, d, r, hw, len, e };
}

export function drawRunway(ctx, state, cam, t) {
  const rw = state.runway;
  if (!rw) return;
  const { pt, hw, len } = runwayCorners(rw);
  const dist = Math.hypot(rw.x - cam.x, rw.z - cam.z);
  if (dist > 5200) return;
  const P = (a, l) => project(cam, pt(a, l).x, pt(a, l).y, pt(a, l).z);
  const corners = [P(0, -hw), P(0, hw), P(len, hw), P(len, -hw)];
  if (corners.some(c => !c)) return;

  // Apron / cleared ground pad.
  const pad = [P(-46, -hw - 20), P(-46, hw + 20), P(len + 46, hw + 20), P(len + 46, -hw - 20)];
  if (pad.every(Boolean)) {
    poly(ctx, pad, 'rgba(92,102,82,0.94)');
    ctx.strokeStyle = 'rgba(90,76,52,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); pad.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y));
    ctx.closePath(); ctx.stroke();
  }
  // Asphalt.
  poly(ctx, corners, '#262a31');
  // Bright apron edge so the strip pops against grass/sand at 1 km.
  ctx.strokeStyle = 'rgba(255,248,230,0.95)';
  ctx.lineWidth = clamp(3.4 * corners[0].scale * 10, 1.4, 5);
  ctx.beginPath(); corners.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y));
  ctx.closePath(); ctx.stroke();
  // Asphalt shading stripe down the middle.
  const mid = [P(0, -hw * 0.55), P(0, hw * 0.55), P(len, hw * 0.55), P(len, -hw * 0.55)];
  if (mid.every(Boolean)) poly(ctx, mid, 'rgba(255,255,255,0.05)');
  // Edge lines.
  ctx.strokeStyle = 'rgba(255,246,225,0.9)';
  ctx.lineWidth = clamp(3 * corners[0].scale * 10, 1.2, 5);
  for (const lat of [-hw + 1.2, hw - 1.2]) {
    const a = P(0, lat), b = P(len, lat);
    if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  }
  // Threshold piano keys.
  ctx.fillStyle = 'rgba(255,250,238,0.96)';
  for (let k = 0; k < 6; k++) {
    const lat = -hw + 2.2 + k * ((hw * 2 - 4.4) / 6);
    const quad = [P(5, lat), P(5, lat + 3.1), P(64, lat + 3.1), P(64, lat)];
    if (quad.every(Boolean)) poly(ctx, quad, 'rgba(255,250,238,0.96)');
  }
  // Threshold bar (green) + heading designator painted on the strip.
  const thr = [P(-3, -hw), P(-3, hw), P(2, hw), P(2, -hw)];
  if (thr.every(Boolean)) poly(ctx, thr, 'rgba(90,255,170,0.95)');
  const numPt = P(112, 0), numPt2 = P(150, 0);
  if (numPt && numPt2 && numPt.depth < 2600) {
    const headingDeg = ((rw.heading * 180 / Math.PI) % 360 + 360) % 360;
    const desig = String(Math.round(headingDeg / 10) || 36).padStart(2, '0');
    ctx.save();
    ctx.translate(numPt.x, numPt.y);
    ctx.rotate(Math.atan2(numPt2.y - numPt.y, numPt2.x - numPt.x) + Math.PI / 2);
    ctx.font = `700 ${clamp(680 * numPt.scale, 7, 30)}px Georgia, serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,250,238,0.88)';
    ctx.fillText(desig, 0, 0);
    ctx.restore();
  }
  // Touchdown zone bars (ideal 150–350 m).
  for (const along of [170, 240, 310]) {
    for (const lat of [-7, 3.4]) {
      const quad = [P(along, lat), P(along, lat + 3.6), P(along + 34, lat + 3.6), P(along + 34, lat)];
      if (quad.every(Boolean)) poly(ctx, quad, 'rgba(255,226,150,0.9)');
    }
  }
  // Centreline dashes.
  for (let along = 150; along < len - 40; along += 62) {
    const quad = [P(along, -1.15), P(along, 1.15), P(along + 36, 1.15), P(along + 36, -1.15)];
    if (quad.every(Boolean)) poly(ctx, quad, 'rgba(255,250,238,0.92)');
  }
  // Far-end chevrons.
  ctx.strokeStyle = 'rgba(255,210,110,0.9)';
  ctx.lineWidth = clamp(3 * corners[2].scale * 10, 1, 5);
  for (let k = 0; k < 3; k++) {
    const a = P(len - 26 - k * 22, -hw + 4), b = P(len - 8 - k * 22, 0), c = P(len - 26 - k * 22, hw - 4);
    if (a && b && c) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.stroke(); }
  }
  // Edge lanterns.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let along = 0; along <= len; along += 60) {
    for (const lat of [-hw - 3, hw + 3]) {
      const q = P(along, lat);
      if (!q) continue;
      const r = clamp(13 * q.scale, 1.6, 6) * (0.88 + 0.12 * Math.sin(t * 3 + along));
      const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r * 2.6);
      g.addColorStop(0, 'rgba(255,205,120,0.55)');
      g.addColorStop(1, 'rgba(255,160,60,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(q.x, q.y, r * 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,248,226,0.98)';
      ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(r * 0.34, 1.2), 0, Math.PI * 2); ctx.fill();
    }
  }
  // Approach light bar extending before threshold (sequenced flash).
  for (let k = 1; k <= 8; k++) {
    const q = P(-k * 52, 0);
    if (!q) continue;
    const on = (Math.floor(t * 3.2) % 8) === (8 - k);
    const r = clamp(11 * q.scale, 1.4, 5.5) * (on ? 1.7 : 1);
    const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r * 2.2);
    g.addColorStop(0, on ? 'rgba(255,255,240,0.7)' : 'rgba(255,226,170,0.4)');
    g.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(q.x, q.y, r * 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fffdf2';
    ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(r * 0.42, 1.4), 0, Math.PI * 2); ctx.fill();
  }
  // Crossbar 150 m out.
  for (const lat of [-16, -8, 8, 16]) {
    const q = P(-150, lat);
    if (!q) continue;
    const r = clamp(12 * q.scale, 1.5, 6);
    ctx.fillStyle = 'rgba(255,240,210,0.95)';
    ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  drawPapi(ctx, state, cam, P, hw);
  // Home beacon tower beside threshold (real-metre proportions).
  const towerBase = P(30, -hw - 34), towerTopRaw = pt(30, -hw - 34);
  const towerTop = project(cam, towerTopRaw.x, towerTopRaw.y + 34, towerTopRaw.z);
  if (towerBase && towerTop) {
    const ts = towerBase.scale;
    ctx.fillStyle = '#4a4258';
    ctx.beginPath();
    ctx.moveTo(towerBase.x - 6 * ts, towerBase.y);
    ctx.lineTo(towerTop.x - 3.6 * ts, towerTop.y);
    ctx.lineTo(towerTop.x + 3.6 * ts, towerTop.y);
    ctx.lineTo(towerBase.x + 6 * ts, towerBase.y);
    ctx.closePath(); ctx.fill();
    // Lit cab.
    ctx.fillStyle = 'rgba(255,214,140,0.95)';
    ctx.fillRect(towerTop.x - 5.5 * ts, towerTop.y - 5 * ts, 11 * ts, 5 * ts);
    ctx.fillStyle = '#38304a';
    ctx.beginPath();
    ctx.moveTo(towerTop.x - 6.5 * ts, towerTop.y - 5 * ts);
    ctx.lineTo(towerTop.x, towerTop.y - 9 * ts);
    ctx.lineTo(towerTop.x + 6.5 * ts, towerTop.y - 5 * ts);
    ctx.closePath(); ctx.fill();
    if ((t % 1.6) < 0.25) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(140,255,190,0.9)';
      ctx.beginPath();
      ctx.arc(towerTop.x, towerTop.y - 11 * ts, clamp(13 * ts, 1.8, 8), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

export function papiCounts(state) {
  try {
    if (typeof Landing.glideDeviation === 'function' && typeof Landing.papiState === 'function') {
      const dev = Landing.glideDeviation(state.plane, state.runway);
      const s = Landing.papiState(dev);
      if (s && typeof s === 'object') return { white: s.white ?? 2, red: s.red ?? 2, dev };
      if (s === 'high') return { white: 4, red: 0, dev };
      if (s === 'low') return { white: 0, red: 4, dev };
      return { white: 2, red: 2, dev };
    }
  } catch { /* fall through to local estimate */ }
  // Local 3-degree glide estimate to a 250 m aiming point.
  const rw = state.runway, p = state.plane;
  const { pt } = runwayCorners(rw);
  const aim = pt(250, 0);
  const dist = Math.max(Math.hypot(p.x - aim.x, p.z - aim.z), 1);
  const ideal = (rw.elev ?? 12) + Math.tan(3 * Math.PI / 180) * dist;
  const dev = Math.atan2(p.y - ideal, dist) * 180 / Math.PI;
  if (dev > 0.9) return { white: 4, red: 0, dev };
  if (dev > 0.3) return { white: 3, red: 1, dev };
  if (dev > -0.3) return { white: 2, red: 2, dev };
  if (dev > -0.9) return { white: 1, red: 3, dev };
  return { white: 0, red: 4, dev };
}

function drawPapi(ctx, state, cam, P, hw) {
  const { white } = papiCounts(state);
  for (let k = 0; k < 4; k++) {
    const q = P(240, -hw - 9 - k * 4.5);
    if (!q) continue;
    const r = clamp(11 * q.scale, 1.8, 6.5);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = k < white ? 'rgba(255,252,240,0.98)' : 'rgba(255,64,64,0.98)';
    ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = k < white ? 'rgba(255,250,220,0.35)' : 'rgba(255,60,60,0.35)';
    ctx.beginPath(); ctx.arc(q.x, q.y, r * 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  void cam;
}
