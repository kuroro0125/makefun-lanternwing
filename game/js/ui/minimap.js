// minimap.js — course minimap: islands, ring chain, runway, plane heading wedge, north mark.
import { clamp, roundRect, dirOf } from '../render/project.js';
import * as Terrain from '../systems/terrain.js';

export function drawMinimap(ctx, state, x, y, w, h) {
  ctx.save();
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = 'rgba(14,20,44,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,130,0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.clip();

  // World bounds from course + runway + plane, padded.
  const pts = [...(state.rings || []), state.plane];
  if (state.runway) pts.push({ x: state.runway.x, z: state.runway.z });
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  }
  const pad = 420;
  minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;
  const scale = Math.min(w / (maxX - minX), h / (maxZ - minZ));
  const ox = x + (w - (maxX - minX) * scale) / 2;
  const oy = y + (h - (maxZ - minZ) * scale) / 2;
  const mx = wx => ox + (wx - minX) * scale;
  const mz = wz => oy + (wz - minZ) * scale; // north (-z) is up

  // Sea wash + graticule.
  ctx.fillStyle = 'rgba(26,64,96,0.55)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(160,200,235,0.13)';
  ctx.lineWidth = 1;
  for (let gx = Math.floor(minX / 1000) * 1000; gx < maxX; gx += 1000) {
    ctx.beginPath(); ctx.moveTo(mx(gx), y); ctx.lineTo(mx(gx), y + h); ctx.stroke();
  }
  for (let gz = Math.floor(minZ / 1000) * 1000; gz < maxZ; gz += 1000) {
    ctx.beginPath(); ctx.moveTo(x, mz(gz)); ctx.lineTo(x + w, mz(gz)); ctx.stroke();
  }
  // Islands.
  try {
    const centres = typeof Terrain.islandCentres === 'function'
      ? Terrain.islandCentres(state.terrainSeed ?? 1) : [];
    for (const c of centres || []) {
      const r = Math.max((c.r || 300) * scale * 0.52, 2.5);
      const g = ctx.createRadialGradient(mx(c.x), mz(c.z), 1, mx(c.x), mz(c.z), r);
      g.addColorStop(0, 'rgba(140,190,120,0.72)');
      g.addColorStop(0.75, 'rgba(96,150,96,0.62)');
      g.addColorStop(1, 'rgba(232,204,150,0.5)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(mx(c.x), mz(c.z), r, 0, Math.PI * 2); ctx.fill();
    }
  } catch { /* islands optional on minimap */ }
  // Landmarks.
  ctx.fillStyle = 'rgba(255,220,160,0.9)';
  ctx.font = '10px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const lm of state.landmarks || []) {
    ctx.fillText(lm.glyph || '✦', mx(lm.x), mz(lm.z));
  }
  // Course chain.
  const rings = state.rings || [];
  // Dark casing first so the route reads over island blobs.
  ctx.strokeStyle = 'rgba(8,12,32,0.85)';
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  rings.forEach((r, i) => i === 0 ? ctx.moveTo(mx(r.x), mz(r.z)) : ctx.lineTo(mx(r.x), mz(r.z)));
  if (state.runway) ctx.lineTo(mx(state.runway.x), mz(state.runway.z));
  ctx.stroke();
  ctx.strokeStyle = 'rgba(160,232,255,0.95)';
  ctx.lineWidth = 2.2;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  rings.forEach((r, i) => i === 0 ? ctx.moveTo(mx(r.x), mz(r.z)) : ctx.lineTo(mx(r.x), mz(r.z)));
  if (state.runway) ctx.lineTo(mx(state.runway.x), mz(state.runway.z));
  ctx.stroke();
  ctx.setLineDash([]);
  rings.forEach((r, i) => {
    const isNext = i === state.ringIndex && !r.passed && !r.missed;
    ctx.beginPath();
    ctx.arc(mx(r.x), mz(r.z), isNext ? 6.5 : 4.2, 0, Math.PI * 2);
    ctx.fillStyle = r.passed ? '#7dffb0' : r.missed ? '#ff7a7a' : isNext ? '#ffcf5c' : '#8fe3ff';
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,16,38,0.8)'; ctx.lineWidth = 1.2; ctx.stroke();
    if (isNext) {
      ctx.beginPath(); ctx.arc(mx(r.x), mz(r.z), 10, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,207,92,0.8)'; ctx.stroke();
    }
  });
  // Runway bar.
  if (state.runway) {
    const rw = state.runway, d = dirOf(rw.heading);
    const len = (rw.length || 900) * scale;
    ctx.strokeStyle = '#ffe9b0';
    ctx.lineWidth = Math.max(3, (rw.width || 30) * scale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(mx(rw.x), mz(rw.z));
    ctx.lineTo(mx(rw.x) + d.x * len, mz(rw.z) + d.z * len);
    ctx.stroke();
    ctx.fillStyle = '#ffe9b0';
    ctx.font = '700 10px Georgia, serif';
    // Keep HOME inside the chart and clear of the CHART / N frame labels.
    const homeX = clamp(mx(rw.x) + d.x * len * 0.5, x + 26, x + w - 26);
    const homeY = clamp(mz(rw.z) + d.z * len * 0.5 - 10, y + 30, y + h - 12);
    ctx.fillText('HOME', homeX, homeY);
  }
  // Plane wedge.
  const p = state.plane, d = dirOf(p.heading);
  const px = mx(p.x), pz = mz(p.z);
  ctx.save();
  ctx.translate(px, pz);
  ctx.rotate(Math.atan2(d.x, -d.z));
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(6.5, 7); ctx.lineTo(0, 3.4); ctx.lineTo(-6.5, 7);
  ctx.closePath();
  ctx.fillStyle = '#fff3d6'; ctx.fill();
  ctx.strokeStyle = '#8a5a20'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.restore();
  // Wind arrow (direction wind blows toward).
  if (state.wind && state.wind.kmh > 0) {
    const a = Math.atan2(state.wind.x, -state.wind.z);
    const cx = x + w - 24, cy = y + h - 24;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(a);
    ctx.strokeStyle = 'rgba(170,225,255,0.95)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(0, -10);
    ctx.moveTo(-4.5, -4); ctx.lineTo(0, -11); ctx.lineTo(4.5, -4); ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
  // Frame labels (outside clip).
  ctx.save();
  ctx.fillStyle = 'rgba(255,233,196,0.95)';
  ctx.font = '700 11px Georgia, serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('CHART', x + 10, y + 13);
  ctx.textAlign = 'right';
  ctx.fillText('N ↑', x + w - 10, y + 13);
  ctx.restore();
  void clamp;
}
