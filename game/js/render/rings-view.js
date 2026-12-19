// rings-view.js — glowing delivery hoops: next-ring highlight, numbers, pass/miss states, light pillars.
import { clamp, project, rightOf } from './project.js';

export function drawRings(ctx, state, cam, t) {
  const rings = state.rings || [];
  const order = rings.map((r, i) => ({ r, i, d: Math.hypot(r.x - cam.x, r.y - cam.y, r.z - cam.z) }))
    .sort((a, b) => b.d - a.d);
  for (const { r, i } of order) drawRing(ctx, state, cam, t, r, i);
}

function ringPoints(cam, r) {
  const right = rightOf(r.heading);
  const pts = [];
  const N = 36;
  for (let k = 0; k <= N; k++) {
    const a = (k / N) * Math.PI * 2;
    const ox = Math.cos(a) * r.r, oy = Math.sin(a) * r.r;
    pts.push(project(cam, r.x + right.x * ox, r.y + oy, r.z + right.z * ox));
  }
  return pts;
}

function drawRing(ctx, state, cam, t, r, i) {
  const isNext = i === state.ringIndex && !r.passed && !r.missed;
  const centre = project(cam, r.x, r.y, r.z);
  const pts = ringPoints(cam, r);
  if (pts.some(p => !p)) {
    // Partially behind camera: draw a rim arc hint only for the next ring.
    if (isNext && centre) drawCentreMark(ctx, centre, r, i, isNext, t);
    return;
  }
  if (centre && centre.depth > 4200) return;
  const depth = centre ? centre.depth : 999;
  let fogA = clamp(1.15 - depth / 3600, 0.25, 1);
  if (r.passed || r.missed) {
    if (depth < 42) return;                       // just threaded: gone
    fogA *= clamp((depth - 42) / 150, 0, 1);      // fade out behind the plane
  }

  let col, glow, width;
  if (r.passed) { col = 'rgba(120,255,170,'; glow = 'rgba(80,255,160,'; width = 5; }
  else if (r.missed) { col = 'rgba(255,110,110,'; glow = 'rgba(255,90,90,'; width = 4; }
  else if (isNext) { col = 'rgba(255,205,92,'; glow = 'rgba(255,170,60,'; width = 8; }
  else { col = 'rgba(120,230,255,'; glow = 'rgba(80,200,255,'; width = 5; }
  const pulse = isNext ? 0.82 + 0.18 * Math.sin(t * 4.2) : 1;
  const wpx = clamp(width * (centre ? centre.scale * 22 : 1), 2, 15);

  ctx.save();
  ctx.lineJoin = 'round';
  // Light pillar for the next ring (findable from afar).
  if (isNext) {
    const foot = project(cam, r.x, Math.max(r.y - 240, 0), r.z);
    if (foot && centre) {
      const g = ctx.createLinearGradient(centre.x, centre.y, foot.x, foot.y);
      g.addColorStop(0, 'rgba(255,190,90,0.30)');
      g.addColorStop(1, 'rgba(255,190,90,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = clamp(30 * centre.scale, 3, 26);
      ctx.beginPath(); ctx.moveTo(centre.x, centre.y); ctx.lineTo(foot.x, foot.y); ctx.stroke();
    }
  }
  // Outer glow pass, then core.
  for (const [mult, alpha] of [[3.1, 0.16], [1.8, 0.30], [1, 0.95]]) {
    ctx.beginPath();
    pts.forEach((p, k) => k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.strokeStyle = (mult === 1 ? col : glow) + (alpha * fogA * pulse).toFixed(3) + ')';
    ctx.lineWidth = wpx * mult;
    ctx.stroke();
  }
  // Lantern beads around the hoop.
  const beadEvery = isNext ? 3 : 6;
  for (let k = 0; k < pts.length - 1; k += beadEvery) {
    const p = pts[k];
    const br = clamp(wpx * 0.85, 1.6, 8);
    ctx.beginPath(); ctx.arc(p.x, p.y, br, 0, Math.PI * 2);
    ctx.fillStyle = col + (0.95 * fogA).toFixed(3) + ')';
    ctx.fill();
    ctx.beginPath(); ctx.arc(p.x - br * 0.3, p.y - br * 0.3, br * 0.38, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fill();
  }
  // Passed: check tick. Missed: cross.
  if ((r.passed || r.missed) && centre && depth < 1600) {
    const s = clamp(26 * centre.scale, 8, 34);
    ctx.strokeStyle = r.passed ? 'rgba(160,255,200,0.95)' : 'rgba(255,140,140,0.9)';
    ctx.lineWidth = clamp(s * 0.22, 2.5, 7);
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (r.passed) {
      ctx.moveTo(centre.x - s, centre.y);
      ctx.lineTo(centre.x - s * 0.3, centre.y + s * 0.75);
      ctx.lineTo(centre.x + s, centre.y - s * 0.8);
    } else {
      ctx.moveTo(centre.x - s * 0.7, centre.y - s * 0.7);
      ctx.lineTo(centre.x + s * 0.7, centre.y + s * 0.7);
      ctx.moveTo(centre.x + s * 0.7, centre.y - s * 0.7);
      ctx.lineTo(centre.x - s * 0.7, centre.y + s * 0.7);
    }
    ctx.stroke();
  }
  if (centre) drawCentreMark(ctx, centre, r, i, isNext, t, fogA);
  ctx.restore();
}

function drawCentreMark(ctx, centre, r, i, isNext, t, fogA = 1) {
  if (centre.depth > 3000) return;
  ctx.save();
  // Number badge at top of hoop.
  const badgeY = centre.y - clamp(r.r * centre.scale, 10, 300) - 16;
  const label = String(i + 1);
  ctx.font = `700 ${isNext ? 17 : 13}px Georgia, serif`;
  const tw = ctx.measureText(label).width + 16;
  ctx.beginPath();
  ctx.arc(centre.x, badgeY, Math.max(tw / 2, 13), 0, Math.PI * 2);
  ctx.fillStyle = isNext ? 'rgba(255,190,80,0.95)' : 'rgba(20,24,52,0.75)';
  ctx.globalAlpha = fogA;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,220,160,0.9)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = isNext ? '#3a2410' : '#ffe9c4';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, centre.x, badgeY + 1);
  // Centre reticle for the next ring.
  if (isNext) {
    const s = 13 + Math.sin(t * 4.2) * 2.5;
    ctx.strokeStyle = 'rgba(255,220,150,0.95)'; ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(centre.x - s, centre.y); ctx.lineTo(centre.x - s * 0.35, centre.y);
    ctx.moveTo(centre.x + s * 0.35, centre.y); ctx.lineTo(centre.x + s, centre.y);
    ctx.moveTo(centre.x, centre.y - s); ctx.lineTo(centre.x, centre.y - s * 0.35);
    ctx.moveTo(centre.x, centre.y + s * 0.35); ctx.lineTo(centre.x, centre.y + s);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(centre.x, centre.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe9b0'; ctx.fill();
  }
  ctx.restore();
}
