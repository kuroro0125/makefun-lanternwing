// terrain-view.js — island terrain (continuous height shading, coastline, fog),
// tree cones, village houses with lit windows, physical landmark structures.
import { W, H, clamp, lerp, hash01, mix, rgba, paletteOf, project, poly, dirOf } from './project.js';
import * as Terrain from '../systems/terrain.js';

export const terrainH = (seed, x, z) =>
  (typeof Terrain.terrainHeight === 'function' ? Terrain.terrainHeight(seed, x, z) : -8);

// Continuous height ramp: [height, rgb] stops, linearly interpolated so
// neighbouring cells never jump between flat colour bands.
const RAMP = [
  [-9, [16, 44, 78]], [-5, [24, 72, 108]], [-2.2, [38, 108, 138]],
  [-0.6, [74, 152, 158]], [0.15, [168, 196, 168]], [0.7, [238, 216, 164]],
  [2.2, [232, 204, 148]], [4.5, [178, 190, 120]], [9, [116, 168, 96]],
  [18, [82, 146, 84]], [32, [58, 122, 74]], [50, [76, 116, 80]],
  [68, [104, 112, 96]], [88, [128, 122, 116]], [112, [196, 198, 204]],
  [140, [232, 236, 242]],
];
function rampColor(h) {
  if (h <= RAMP[0][0]) return RAMP[0][1];
  for (let i = 1; i < RAMP.length; i++) {
    if (h <= RAMP[i][0]) {
      const [h0, c0] = RAMP[i - 1], [h1, c1] = RAMP[i];
      const t = (h - h0) / (h1 - h0);
      return [lerp(c0[0], c1[0], t), lerp(c0[1], c1[1], t), lerp(c0[2], c1[2], t)];
    }
  }
  return RAMP[RAMP.length - 1][1];
}

// Sun direction (world xz) shared by terrain + structure shading.
const SUN = { x: -0.62, z: 0.45 };

function groundColor(h, gx, gz, wx, wz, pal, fogT) {
  let c = rampColor(h);
  if (h < 0.4) {
    // Depth-graded water tinted toward the palette sea.
    const depthT = clamp(-h / 8, 0, 1);
    c = [lerp(c[0], pal.sea[0], 0.35 + depthT * 0.3),
         lerp(c[1], pal.sea[1], 0.35 + depthT * 0.3),
         lerp(c[2], pal.sea[2], 0.35 + depthT * 0.3)];
  }
  // Directional slope shading (sun-facing slopes lighter) — smooth, no checker.
  const facing = clamp((gx * SUN.x + gz * SUN.z) * 1.6, -0.34, 0.34);
  // Gentle large-scale tonal drift so big flats are not dead flat.
  const drift = 1 + 0.045 * Math.sin(wx * 0.004 + wz * 0.0027)
                  + 0.035 * Math.sin(wx * 0.0013 - wz * 0.0031);
  const shade = (1 + facing) * drift * (0.55 + pal.amb * 0.55);
  c = [c[0] * shade, c[1] * shade, c[2] * shade];
  return mix(c, pal.fog, fogT);
}

export function drawTerrain(ctx, state, cam, t, opts = {}) {
  const pal = paletteOf(state.route);
  const seed = state.terrainSeed ?? 1;
  // Fine near grid + coarse far grid; smaller cells + continuous shading
  // removes the checkerboard read of the old 100 m flat bands.
  drawGrid(ctx, state, cam, pal, seed, 1350, 64);
  drawGrid(ctx, state, cam, pal, seed, 3600, 185, 1280);
  drawVegetationAndHouses(ctx, state, cam, pal, seed, t);
  drawLandmarks(ctx, state, cam, pal, t, opts);
}

function drawGrid(ctx, state, cam, pal, seed, radius, step, skipInner = 0) {
  const p = state.plane;
  const x0 = Math.round((p.x - radius) / step) * step;
  const z0 = Math.round((p.z - radius) / step) * step;
  const n = Math.ceil((radius * 2) / step);
  const hs = new Float32Array((n + 1) * (n + 1));
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++)
      hs[j * (n + 1) + i] = terrainH(seed, x0 + i * step, z0 + j * step);
  const cells = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const cx = x0 + (i + 0.5) * step, cz = z0 + (j + 0.5) * step;
      const distP = Math.hypot(cx - p.x, cz - p.z);
      if (distP > radius || distP < skipInner) continue;
      const h00 = hs[j * (n + 1) + i], h10 = hs[j * (n + 1) + i + 1];
      const h01 = hs[(j + 1) * (n + 1) + i], h11 = hs[(j + 1) * (n + 1) + i + 1];
      const hAvg = (h00 + h10 + h01 + h11) / 4;
      if (skipInner === 0 && hAvg < -5.5) continue; // sea plane covers deep water
      const pts = [
        project(cam, x0 + i * step, Math.max(h00, -0.9), z0 + j * step),
        project(cam, x0 + (i + 1) * step, Math.max(h10, -0.9), z0 + j * step),
        project(cam, x0 + (i + 1) * step, Math.max(h11, -0.9), z0 + (j + 1) * step),
        project(cam, x0 + i * step, Math.max(h01, -0.9), z0 + (j + 1) * step),
      ];
      if (pts.some(q => !q)) continue;
      const depth = (pts[0].depth + pts[2].depth) / 2;
      if (depth > 4400) continue;
      if (pts.every(q => q.x < -170) || pts.every(q => q.x > W + 170) ||
          pts.every(q => q.y < -170) || pts.every(q => q.y > H + 220)) continue;
      const gx = ((h10 + h11) - (h00 + h01)) / (2 * step);
      const gz = ((h01 + h11) - (h00 + h10)) / (2 * step);
      const fogT = clamp((depth - 420) / 2050, 0, 0.94);
      cells.push({ pts, depth, hAvg, col: groundColor(hAvg, gx, gz, cx, cz, pal, fogT), fogT });
    }
  }
  cells.sort((a, b) => b.depth - a.depth);
  for (const c of cells) {
    // Slight overdraw kills hairline seams between projected quads.
    poly(ctx, c.pts, c.col);
    ctx.strokeStyle = c.col; ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(c.pts[0].x, c.pts[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(c.pts[i].x, c.pts[i].y);
    ctx.closePath(); ctx.stroke();
    // Foam lace right at the waterline.
    if (c.hAvg > -0.85 && c.hAvg < 0.75 && c.depth < 1700) {
      ctx.strokeStyle = `rgba(255,252,240,${(0.5 * (1 - c.fogT)).toFixed(3)})`;
      ctx.lineWidth = clamp(46 * c.pts[0].scale, 0.8, 3.2);
      ctx.beginPath();
      ctx.moveTo(c.pts[0].x, c.pts[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(c.pts[i].x, c.pts[i].y);
      ctx.closePath(); ctx.stroke();
    }
  }
}

// ---------- trees + houses (deterministic scatter, depth sorted together) ----------
function drawVegetationAndHouses(ctx, state, cam, pal, seed, t) {
  const p = state.plane;
  const items = [];
  const lit = state.route?.palette !== 'day';
  // Tree cones on green slopes.
  const step = 58, R = 1150;
  const gx0 = Math.round(p.x / step), gz0 = Math.round(p.z / step);
  const span = Math.ceil(R / step);
  for (let j = -span; j <= span; j++) for (let i = -span; i <= span; i++) {
    const k = (gx0 + i) * 73856093 ^ (gz0 + j) * 19349663 ^ (seed * 2654435761);
    const hsh = hash01(k);
    if (hsh > 0.52) continue;
    const x = (gx0 + i) * step + (hash01(k * 3) - 0.5) * 44;
    const z = (gz0 + j) * step + (hash01(k * 5) - 0.5) * 44;
    if (Math.hypot(x - p.x, z - p.z) > R) continue;
    const h = terrainH(seed, x, z);
    if (h < 3.2 || h > 58) continue;
    const slope = Math.abs(terrainH(seed, x + 16, z) - h) + Math.abs(terrainH(seed, x, z + 16) - h);
    if (slope > 13) continue;
    const pt = project(cam, x, h, z);
    if (!pt || pt.depth > 1900 || pt.x < -60 || pt.x > W + 60 || pt.y > H + 60) continue;
    items.push({ kind: 'tree', pt, size: 11 + hash01(k * 7) * 9, tone: hash01(k * 11), fogT: clamp((pt.depth - 420) / 2050, 0, 0.94) });
  }
  // Houses: clusters hugging each landmark + sparse coastal cottages.
  const rw2 = state.runway;
  const addHouse = (x, z, k) => {
    if (rw2) {
      const d = dirOf(rw2.heading);
      const relx = x - rw2.x, relz = z - rw2.z;
      const along = relx * d.x + relz * d.z;
      const lat = Math.abs(relx * d.z - relz * d.x);
      if (along > -260 && along < (rw2.length || 900) + 80 && lat < 95) return;
    }
    const h = terrainH(seed, x, z);
    if (h < 1.4 || h > 34) return;
    const pt = project(cam, x, h, z);
    if (!pt || pt.depth > 1750 || pt.x < -70 || pt.x > W + 70 || pt.y > H + 70) return;
    items.push({ kind: 'house', pt, size: 13 + hash01(k * 7) * 7, tone: hash01(k * 13),
      fogT: clamp((pt.depth - 420) / 2050, 0, 0.94) });
  };
  for (const lm of state.landmarks || []) {
    if (Math.hypot(lm.x - p.x, lm.z - p.z) > 1500) continue;
    for (let m = 0; m < 14; m++) {
      const k = (Math.round(lm.x) * 31 + Math.round(lm.z) * 17 + m * 101) | 0;
      const ang = hash01(k) * Math.PI * 2, rad = 42 + hash01(k * 3) * 210;
      addHouse(lm.x + Math.cos(ang) * rad, lm.z + Math.sin(ang) * rad, k);
    }
  }
  const hstep = 150, hspan = Math.ceil(1200 / hstep);
  const hx0 = Math.round(p.x / hstep), hz0 = Math.round(p.z / hstep);
  for (let j = -hspan; j <= hspan; j++) for (let i = -hspan; i <= hspan; i++) {
    const k = (hx0 + i) * 83492791 ^ (hz0 + j) * 2971215073 ^ (seed * 40503);
    if (hash01(k) > 0.30) continue;
    const x = (hx0 + i) * hstep + (hash01(k * 3) - 0.5) * 90;
    const z = (hz0 + j) * hstep + (hash01(k * 5) - 0.5) * 90;
    const h = terrainH(seed, x, z);
    if (h < 1.6 || h > 20) continue; // coastal villages only
    addHouse(x, z, k);
    if (hash01(k * 9) > 0.45) addHouse(x + 26 + hash01(k) * 22, z + (hash01(k * 17) - 0.5) * 44, k + 7);
  }
  items.sort((a, b) => b.pt.depth - a.pt.depth);
  for (const it of items.slice(0, 420)) {
    if (it.kind === 'tree') drawTree(ctx, it, pal);
    else drawHouse(ctx, it, pal, lit, t);
  }
}

function drawTree(ctx, it, pal) {
  const s = it.pt.scale;
  const hgt = it.size * s, wid = hgt * 0.46;
  if (hgt < 2.2) return;
  const { x, y } = it.pt;
  const dark = mix([26 + it.tone * 22, 74 + it.tone * 30, 44], pal.fog, it.fogT);
  const lite = mix([52 + it.tone * 30, 118 + it.tone * 34, 62], pal.fog, it.fogT);
  ctx.fillStyle = mix([74, 54, 38], pal.fog, it.fogT);
  ctx.fillRect(x - Math.max(0.8, wid * 0.07), y - hgt * 0.22, Math.max(1.6, wid * 0.14), hgt * 0.22);
  // Two stacked cones, lit side toward the sun (left).
  for (const [fy, fw] of [[0.16, 1], [0.48, 0.68]]) {
    const baseY = y - hgt * fy, apexY = y - hgt * (fy + 0.52);
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(x - wid * fw, baseY); ctx.lineTo(x, apexY); ctx.lineTo(x + wid * fw, baseY);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = lite;
    ctx.beginPath();
    ctx.moveTo(x - wid * fw, baseY); ctx.lineTo(x, apexY); ctx.lineTo(x - wid * fw * 0.18, baseY);
    ctx.closePath(); ctx.fill();
  }
}

function drawHouse(ctx, it, pal, lit, t) {
  const s = it.pt.scale;
  const w = it.size * s, hgt = w * 0.62;
  if (w < 3) return;
  const { x, y } = it.pt;
  const wall = mix(it.tone > 0.5 ? [238, 226, 198] : [222, 196, 168], pal.fog, it.fogT);
  const wallShade = mix([176, 152, 128], pal.fog, it.fogT);
  const roof = mix(it.tone > 0.35 ? [150, 66, 52] : [92, 76, 104], pal.fog, it.fogT);
  // Side wall (fake depth) then front wall.
  ctx.fillStyle = wallShade;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.5, y - hgt); ctx.lineTo(x + w * 0.78, y - hgt * 1.22);
  ctx.lineTo(x + w * 0.78, y - hgt * 0.22); ctx.lineTo(x + w * 0.5, y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = wall;
  ctx.fillRect(x - w * 0.5, y - hgt, w, hgt);
  // Roof with overhang.
  ctx.fillStyle = roof;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.62, y - hgt); ctx.lineTo(x, y - hgt * 1.62);
  ctx.lineTo(x + w * 0.9, y - hgt * 1.22); ctx.lineTo(x + w * 0.62, y - hgt);
  ctx.closePath(); ctx.fill();
  // Lit windows + door lantern.
  if (w > 7) {
    const flick = lit ? 0.82 + 0.18 * Math.sin(t * 2.4 + it.tone * 40) : 0.35;
    ctx.fillStyle = lit ? `rgba(255,206,120,${flick.toFixed(3)})` : 'rgba(70,90,120,0.8)';
    const ww = Math.max(1.6, w * 0.16), wh = Math.max(2, hgt * 0.3);
    ctx.fillRect(x - w * 0.34, y - hgt * 0.72, ww, wh);
    ctx.fillRect(x + w * 0.16, y - hgt * 0.72, ww, wh);
    if (lit) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(x, y - hgt * 0.5, 0, x, y - hgt * 0.5, w * 0.85);
      g.addColorStop(0, 'rgba(255,190,105,0.30)'); g.addColorStop(1, 'rgba(255,150,60,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y - hgt * 0.5, w * 0.85, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }
}

// ---------- landmarks: bigger physical silhouettes + disciplined labels ----------
const GLYPHS = { lighthouse: '✦', windmill: '✳', shrine: '⛩', harbor: '⚓', volcano: '▲', bridge: '⌒', observatory: '◎', market: '✿' };
const LM_HEIGHT = { lighthouse: 66, windmill: 60, shrine: 44, harbor: 52, volcano: 96, bridge: 40, observatory: 50, market: 34 };

export function drawLandmarks(ctx, state, cam, pal, t, opts = {}) {
  const seed = state.terrainSeed ?? 1;
  // Next-ring screen centre: labels must never sit on it.
  const ring = (state.rings || [])[state.ringIndex];
  const ringPt = ring && !ring.passed && !ring.missed ? project(cam, ring.x, ring.y, ring.z) : null;
  const list = [...(state.landmarks || [])].sort((a, b) =>
    Math.hypot(b.x - state.plane.x, b.z - state.plane.z) -
    Math.hypot(a.x - state.plane.x, a.z - state.plane.z));
  const placedLabels = [];
  const rw = state.runway;
  for (const lm of list) {
    // Keep structures out of the runway corridor (they'd block the strip).
    if (rw) {
      const d = dirOf(rw.heading), len = rw.length || 900;
      const relx = lm.x - rw.x, relz = lm.z - rw.z;
      const along = relx * d.x + relz * d.z;
      const lat = Math.abs(relx * d.z - relz * d.x);
      if (along > -520 && along < len + 160 && lat < 250) continue;
    }
    const baseH = Math.max(terrainH(seed, lm.x, lm.z), 0);
    const height = LM_HEIGHT[lm.kind] || 44;
    const top = project(cam, lm.x, baseH + height, lm.z);
    const base = project(cam, lm.x, baseH, lm.z);
    if (!top || !base || top.depth > 3600) continue;
    if (base.x < -220 || base.x > W + 220) continue;
    const s = top.scale;                       // px per metre
    const fogT = clamp((top.depth - 420) / 2050, 0, 0.94);
    const ink = mix([54, 48, 76], pal.fog, fogT);
    const inkLite = mix([96, 84, 112], pal.fog, fogT);
    const bh = Math.max(base.y - top.y, 4);
    ctx.save();
    drawStructure(ctx, lm, base, top, s, bh, ink, inkLite, pal, fogT, t);
    ctx.restore();
    // Label: fades with distance, clamped inside the frame, kept off the
    // next ring and off other labels.
    if (!opts.hideLandmarkLabels && top.depth < 2300) {
      const alpha = clamp(1.25 - top.depth / 1900, 0, 1);
      if (alpha > 0.04) {
        const r = clamp(13 * s + 6, 8, 20);
        let lx = clamp(top.x, 64, W - 64);
        let ly = clamp(top.y - r - 26, 128, H - 90);
        const clash = (qx, qy, rad) => Math.hypot(lx - qx, ly - qy) < rad;
        if (ringPt && clash(ringPt.x, ringPt.y, 165)) {
          ly = ringPt.y - 185;                       // lift clear of the ring
          if (ly < 128) ly = ringPt.y + 185;
          ly = clamp(ly, 128, H - 90);
          if (clash(ringPt.x, ringPt.y, 150)) lx = clamp(ringPt.x + (lx >= ringPt.x ? 200 : -200), 64, W - 64);
        }
        for (const q of placedLabels) if (clash(q.x, q.y, 74)) ly = clamp(q.y + 76, 128, H - 90);
        placedLabels.push({ x: lx, y: ly });
        ctx.save();
        ctx.globalAlpha = alpha;
        // Leader tick from structure top to plate when displaced.
        if (Math.abs(lx - top.x) > 26 || Math.abs(ly - (top.y - r - 26)) > 26) {
          ctx.strokeStyle = 'rgba(255,210,150,0.55)'; ctx.lineWidth = 1.2;
          ctx.setLineDash([3, 4]);
          ctx.beginPath(); ctx.moveTo(top.x, top.y - 4); ctx.lineTo(lx, ly + r + 14); ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.beginPath(); ctx.arc(lx, ly, r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(24,18,48,0.78)'; ctx.fill();
        ctx.strokeStyle = 'rgba(255,196,110,0.9)'; ctx.lineWidth = 1.6; ctx.stroke();
        ctx.fillStyle = '#ffd98f';
        ctx.font = `${Math.round(r * 1.05)}px Georgia, serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(lm.glyph || GLYPHS[lm.kind] || '✦', lx, ly + 1);
        if (top.depth < 1500 && lm.name) {
          ctx.font = '600 13px Georgia, serif';
          const tw = ctx.measureText(lm.name).width;
          const nx = clamp(lx, tw / 2 + 10, W - tw / 2 - 10);
          ctx.fillStyle = 'rgba(255,240,214,0.96)';
          ctx.shadowColor = 'rgba(0,0,0,0.75)'; ctx.shadowBlur = 4;
          ctx.fillText(lm.name, nx, ly - r - 13);
          ctx.shadowBlur = 0;
        }
        ctx.restore();
      }
    }
  }
}

function drawStructure(ctx, lm, base, top, s, bh, ink, inkLite, pal, fogT, t) {
  const bw = 30 * s;
  const litWin = (x, y, w, h) => {
    ctx.fillStyle = `rgba(255,208,130,${(0.9 * (1 - fogT)).toFixed(3)})`;
    ctx.fillRect(x, y, Math.max(w, 1.4), Math.max(h, 1.8));
  };
  switch (lm.kind) {
    case 'lighthouse': {
      // Tapered striped tower on a rock plinth.
      ctx.fillStyle = inkLite;
      ctx.beginPath();
      ctx.moveTo(base.x - bw * 0.95, base.y); ctx.lineTo(base.x - bw * 0.55, base.y - bh * 0.14);
      ctx.lineTo(base.x + bw * 0.55, base.y - bh * 0.14); ctx.lineTo(base.x + bw * 0.95, base.y);
      ctx.closePath(); ctx.fill();
      const bands = 5;
      for (let i = 0; i < bands; i++) {
        const f0 = i / bands, f1 = (i + 1) / bands;
        const y0 = base.y - bh * 0.12 - (bh * 0.8) * f0, y1 = base.y - bh * 0.12 - (bh * 0.8) * f1;
        const w0 = bw * (0.52 - 0.2 * f0), w1 = bw * (0.52 - 0.2 * f1);
        ctx.fillStyle = i % 2 ? mix([196, 70, 58], pal.fog, fogT) : mix([240, 232, 214], pal.fog, fogT);
        ctx.beginPath();
        ctx.moveTo(base.x - w0, y0); ctx.lineTo(base.x - w1, y1);
        ctx.lineTo(base.x + w1, y1); ctx.lineTo(base.x + w0, y0);
        ctx.closePath(); ctx.fill();
        if (i % 2 === 0 && s > 0.16) litWin(base.x - 1.6 * s, (y0 + y1) / 2 - 2.4 * s, 3.2 * s, 4.8 * s);
      }
      // Lamp room + cap + rotating beam.
      const lampY = top.y + bh * 0.02;
      ctx.fillStyle = ink;
      ctx.fillRect(top.x - bw * 0.4, lampY - 3 * s, bw * 0.8, 4 * s);
      ctx.fillStyle = 'rgba(255,242,205,0.98)';
      ctx.fillRect(top.x - bw * 0.3, lampY - 11 * s, bw * 0.6, 8 * s);
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(top.x - bw * 0.42, lampY - 11 * s); ctx.lineTo(top.x, lampY - 20 * s);
      ctx.lineTo(top.x + bw * 0.42, lampY - 11 * s); ctx.closePath(); ctx.fill();
      const ang = t * 0.45 + lm.x * 0.001;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const beamLen = 340 * s;
      const bg = ctx.createLinearGradient(top.x, lampY - 7 * s, top.x + Math.cos(ang) * beamLen, lampY - 7 * s);
      bg.addColorStop(0, 'rgba(255,238,190,0.30)'); bg.addColorStop(1, 'rgba(255,238,190,0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(top.x, lampY - 7 * s);
      ctx.lineTo(top.x + Math.cos(ang) * beamLen, lampY - 7 * s + Math.sin(ang) * 46 * s - 30 * s);
      ctx.lineTo(top.x + Math.cos(ang) * beamLen, lampY - 7 * s + Math.sin(ang) * 46 * s + 30 * s);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      break;
    }
    case 'windmill': {
      // Tapered stone tower, cap, four lattice sails.
      ctx.fillStyle = mix([214, 196, 168], pal.fog, fogT);
      ctx.beginPath();
      ctx.moveTo(base.x - bw * 0.62, base.y); ctx.lineTo(top.x - bw * 0.34, top.y + bh * 0.16);
      ctx.lineTo(top.x + bw * 0.34, top.y + bh * 0.16); ctx.lineTo(base.x + bw * 0.62, base.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = inkLite;
      ctx.beginPath();
      ctx.moveTo(top.x - bw * 0.46, top.y + bh * 0.18); ctx.lineTo(top.x, top.y - bh * 0.04);
      ctx.lineTo(top.x + bw * 0.46, top.y + bh * 0.18); ctx.closePath(); ctx.fill();
      if (s > 0.14) { litWin(base.x - 2 * s, base.y - bh * 0.42, 4 * s, 6 * s); litWin(base.x - 2 * s, base.y - bh * 0.68, 4 * s, 6 * s); }
      const hubX = top.x, hubY = top.y + bh * 0.10, sail = 52 * s;
      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1.6, 3.4 * s); ctx.lineCap = 'round';
      ctx.fillStyle = mix([244, 236, 216], pal.fog, fogT);
      for (let k = 0; k < 4; k++) {
        const a = t * 0.55 + k * Math.PI / 2 + 0.4;
        const ex = hubX + Math.cos(a) * sail, ey = hubY + Math.sin(a) * sail;
        ctx.beginPath(); ctx.moveTo(hubX, hubY); ctx.lineTo(ex, ey); ctx.stroke();
        // Sail cloth offset from the spar.
        const px = -Math.sin(a), py = Math.cos(a);
        ctx.beginPath();
        ctx.moveTo(hubX + Math.cos(a) * sail * 0.3, hubY + Math.sin(a) * sail * 0.3);
        ctx.lineTo(ex, ey);
        ctx.lineTo(ex + px * sail * 0.26, ey + py * sail * 0.26);
        ctx.lineTo(hubX + Math.cos(a) * sail * 0.3 + px * sail * 0.26,
                   hubY + Math.sin(a) * sail * 0.3 + py * sail * 0.26);
        ctx.closePath(); ctx.globalAlpha = 0.92; ctx.fill(); ctx.globalAlpha = 1;
      }
      ctx.fillStyle = ink;
      ctx.beginPath(); ctx.arc(hubX, hubY, Math.max(2, 4.5 * s), 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'shrine': {
      // Great torii gate: two pillars, double lintel, slight upward sweep.
      const gw = 74 * s, gh = bh;
      ctx.fillStyle = mix([178, 52, 44], pal.fog, fogT);
      for (const sgn of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(base.x + sgn * gw * 0.36 - 4.5 * s, base.y);
        ctx.lineTo(base.x + sgn * gw * 0.33 - 3.6 * s, base.y - gh * 0.86);
        ctx.lineTo(base.x + sgn * gw * 0.33 + 3.6 * s, base.y - gh * 0.86);
        ctx.lineTo(base.x + sgn * gw * 0.36 + 4.5 * s, base.y);
        ctx.closePath(); ctx.fill();
      }
      ctx.beginPath(); // top lintel with swept ends
      ctx.moveTo(base.x - gw * 0.58, base.y - gh * 0.94);
      ctx.quadraticCurveTo(base.x, base.y - gh * 1.04, base.x + gw * 0.58, base.y - gh * 0.94);
      ctx.lineTo(base.x + gw * 0.58, base.y - gh * 0.84);
      ctx.quadraticCurveTo(base.x, base.y - gh * 0.93, base.x - gw * 0.58, base.y - gh * 0.84);
      ctx.closePath(); ctx.fill();
      ctx.fillRect(base.x - gw * 0.44, base.y - gh * 0.72, gw * 0.88, Math.max(2, 5 * s));
      ctx.fillRect(base.x - 2.6 * s, base.y - gh * 0.84, 5.2 * s, gh * 0.12);
      // Hanging lanterns under the lintel.
      if (s > 0.1) for (const f of [-0.3, 0, 0.3]) {
        const lx2 = base.x + gw * f, ly2 = base.y - gh * 0.66;
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(lx2, ly2, 0, lx2, ly2, 15 * s);
        g.addColorStop(0, 'rgba(255,196,110,0.9)'); g.addColorStop(1, 'rgba(255,150,60,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(lx2, ly2, 15 * s, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      break;
    }
    case 'harbor': {
      // Two portal cranes + warehouse row + moored hull silhouettes.
      ctx.fillStyle = ink;
      for (const off of [-52, 30]) {
        const cxp = base.x + off * s, cw2 = 34 * s, ch = bh * (off < 0 ? 1 : 0.82);
        ctx.fillRect(cxp - cw2 / 2, base.y - ch, Math.max(2, 4 * s), ch);
        ctx.fillRect(cxp + cw2 / 2 - Math.max(2, 4 * s), base.y - ch, Math.max(2, 4 * s), ch);
        ctx.fillRect(cxp - cw2 * 0.72, base.y - ch - 4 * s, cw2 * 1.44, Math.max(2.4, 5 * s));
        ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1.2, 2 * s);
        ctx.beginPath();
        ctx.moveTo(cxp - cw2 / 2, base.y); ctx.lineTo(cxp + cw2 / 2, base.y - ch);
        ctx.moveTo(cxp + cw2 / 2, base.y); ctx.lineTo(cxp - cw2 / 2, base.y - ch);
        ctx.stroke();
        // Hook line + crate.
        const hx = cxp + cw2 * 0.3, hy = base.y - ch * (0.45 + 0.1 * Math.sin(t * 0.7 + off));
        ctx.beginPath(); ctx.moveTo(hx, base.y - ch); ctx.lineTo(hx, hy); ctx.stroke();
        ctx.fillStyle = mix([150, 104, 62], pal.fog, fogT);
        ctx.fillRect(hx - 5 * s, hy, 10 * s, 8 * s);
        ctx.fillStyle = ink;
      }
      ctx.fillStyle = inkLite;
      ctx.fillRect(base.x - 78 * s, base.y - bh * 0.3, 156 * s, bh * 0.3);
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(base.x - 84 * s, base.y - bh * 0.3); ctx.lineTo(base.x, base.y - bh * 0.46);
      ctx.lineTo(base.x + 84 * s, base.y - bh * 0.3); ctx.closePath(); ctx.fill();
      if (s > 0.14) for (let i = 0; i < 6; i++) litWin(base.x + (-62 + i * 24) * s, base.y - bh * 0.2, 6 * s, 7 * s);
      break;
    }
    case 'volcano': {
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(base.x - 150 * s, base.y);
      ctx.quadraticCurveTo(base.x - 60 * s, base.y - bh * 0.72, top.x - 20 * s, top.y);
      ctx.lineTo(top.x + 20 * s, top.y);
      ctx.quadraticCurveTo(base.x + 60 * s, base.y - bh * 0.72, base.x + 150 * s, base.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,120,60,0.92)';
      ctx.beginPath(); ctx.ellipse(top.x, top.y, 19 * s, 5.5 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(top.x, top.y, 0, top.x, top.y, 60 * s);
      g.addColorStop(0, 'rgba(255,140,70,0.4)'); g.addColorStop(1, 'rgba(255,100,50,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(top.x, top.y, 60 * s, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      break;
    }
    case 'bridge': {
      const span = 190 * s;
      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(2, 5 * s); ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(base.x - span / 2, base.y - bh * 0.32);
      ctx.quadraticCurveTo(base.x, base.y - bh * 0.52, base.x + span / 2, base.y - bh * 0.32);
      ctx.stroke();
      ctx.fillStyle = ink;
      for (const f of [-0.32, 0.32]) ctx.fillRect(base.x + span * f - 4 * s, base.y - bh * 0.95, 8 * s, bh * 0.95);
      ctx.lineWidth = Math.max(1, 1.8 * s);
      for (let i = -4; i <= 4; i++) {
        const fx = base.x + span * i / 10;
        const deckY = base.y - bh * (0.32 + 0.2 * (1 - Math.pow(i / 5, 2)));
        ctx.beginPath(); ctx.moveTo(fx, deckY); ctx.lineTo(base.x + (i < 0 ? -span * 0.32 : span * 0.32), base.y - bh * 0.95); ctx.stroke();
      }
      if (s > 0.12) for (let i = -4; i <= 4; i++) {
        const fx = base.x + span * i / 10;
        litWin(fx - 1.5 * s, base.y - bh * (0.36 + 0.2 * (1 - Math.pow(i / 5, 2))), 3 * s, 3.4 * s);
      }
      break;
    }
    case 'observatory': {
      ctx.fillStyle = mix([226, 218, 200], pal.fog, fogT);
      ctx.fillRect(base.x - bw * 0.85, base.y - bh * 0.52, bw * 1.7, bh * 0.52);
      ctx.fillStyle = inkLite;
      ctx.beginPath(); ctx.arc(base.x, base.y - bh * 0.52, bw * 0.92, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = ink;
      ctx.save();
      ctx.translate(base.x, base.y - bh * 0.62); ctx.rotate(-0.62);
      ctx.fillRect(0, -3.4 * s, 46 * s, 6.8 * s);
      ctx.restore();
      if (s > 0.14) for (let i = 0; i < 4; i++) litWin(base.x + (-24 + i * 15) * s, base.y - bh * 0.34, 5 * s, 7 * s);
      break;
    }
    case 'market': {
      // Row of striped awning stalls with lantern strings.
      for (let i = 0; i < 4; i++) {
        const sx = base.x + (-66 + i * 44) * s, sw = 38 * s, sh = bh * (0.62 + (i % 2) * 0.16);
        ctx.fillStyle = inkLite;
        ctx.fillRect(sx - sw / 2, base.y - sh * 0.62, sw, sh * 0.62);
        for (let k = 0; k < 4; k++) {
          ctx.fillStyle = k % 2 ? mix([240, 232, 214], pal.fog, fogT) : mix([196, 70, 58], pal.fog, fogT);
          ctx.beginPath();
          ctx.moveTo(sx - sw * 0.58 + k * sw * 0.29, base.y - sh * 0.62);
          ctx.lineTo(sx, base.y - sh);
          ctx.lineTo(sx - sw * 0.58 + (k + 1) * sw * 0.29, base.y - sh * 0.62);
          ctx.closePath(); ctx.fill();
        }
        if (s > 0.14) litWin(sx - 4 * s, base.y - sh * 0.44, 8 * s, 9 * s);
      }
      break;
    }
    default: {
      ctx.fillStyle = ink;
      ctx.fillRect(base.x - bw, base.y - bh * 0.55, bw * 2, bh * 0.55);
      ctx.beginPath();
      ctx.moveTo(base.x - bw * 1.25, base.y - bh * 0.55);
      ctx.lineTo(base.x, top.y);
      ctx.lineTo(base.x + bw * 1.25, base.y - bh * 0.55);
      ctx.closePath(); ctx.fill();
      if (s > 0.14) for (let i = 0; i < 3; i++) litWin(base.x + (-16 + i * 14) * s, base.y - bh * 0.36, 6 * s, 8 * s);
    }
  }
  void dirOf; void rgba;
}
