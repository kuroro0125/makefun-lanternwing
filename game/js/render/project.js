// project.js — chase camera + world-to-screen projection helpers shared by all renderers.
export const W = 1280, H = 720;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const TAU = Math.PI * 2;
export function wrapAngle(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
// Heading convention (contract): 0 = north = -z, clockwise seen from above.
export const dirOf = h => ({ x: Math.sin(h), z: -Math.cos(h) });
export const rightOf = h => ({ x: Math.cos(h), z: Math.sin(h) });

// Deterministic 0..1 hash for decoration placement (never used by the sim).
export function hash01(n) {
  let x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function makeCamera(plane, opts = {}) {
  const heading = plane.heading;
  const pitch = clamp(plane.pitch * 0.42 - 0.10 + (opts.pitchBias || 0), -0.55, 0.30);
  const d = dirOf(heading);
  const back = opts.back ?? 42, up = opts.up ?? 14.5;
  const cam = {
    x: plane.x - d.x * back,
    y: plane.y + up - Math.sin(plane.pitch) * 10,
    z: plane.z - d.z * back,
    heading, pitch,
    focal: opts.focal ?? 575,
    cx: W / 2, cy: opts.cy ?? 318,
  };
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  cam.fwd = { x: d.x * cp, y: sp, z: d.z * cp };
  cam.right = { x: Math.cos(heading), y: 0, z: Math.sin(heading) };
  // up = right x fwd  (right-handed, y-up)
  cam.upv = {
    x: cam.right.y * cam.fwd.z - cam.right.z * cam.fwd.y,
    y: cam.right.z * cam.fwd.x - cam.right.x * cam.fwd.z,
    z: cam.right.x * cam.fwd.y - cam.right.y * cam.fwd.x,
  };
  return cam;
}

// Project a world point. Returns null when behind/too close to the camera.
export function project(cam, x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const f = dx * cam.fwd.x + dy * cam.fwd.y + dz * cam.fwd.z;
  if (f < 2.5) return null;
  const r = dx * cam.right.x + dy * cam.right.y + dz * cam.right.z;
  const u = dx * cam.upv.x + dy * cam.upv.y + dz * cam.upv.z;
  const s = cam.focal / f;
  return { x: cam.cx + r * s, y: cam.cy - u * s, depth: f, scale: s };
}

// Project allowing points slightly behind (for edge-clamped markers): returns
// screen pos clamped into the frame plus an `off` flag and bearing side.
export function projectClamped(cam, x, y, z, margin = 54) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const f = dx * cam.fwd.x + dy * cam.fwd.y + dz * cam.fwd.z;
  const r = dx * cam.right.x + dy * cam.right.y + dz * cam.right.z;
  const u = dx * cam.upv.x + dy * cam.upv.y + dz * cam.upv.z;
  const ff = Math.max(f, 6);
  let sx = cam.cx + (r / ff) * cam.focal;
  let sy = cam.cy - (u / ff) * cam.focal;
  if (f <= 0) { sx = cam.cx + (r >= 0 ? 1 : -1) * (W / 2); sy = H - margin; }
  const off = sx < margin || sx > W - margin || sy < margin || sy > H - margin || f <= 0;
  return {
    x: clamp(sx, margin, W - margin),
    y: clamp(sy, margin, H - margin),
    depth: Math.hypot(dx, dy, dz), off, behind: f <= 0,
  };
}

export function poly(ctx, pts, fill) {
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

// Mix two [r,g,b] colours; t=0 -> a, t=1 -> b. Returns css rgb().
export function mix(a, b, t) {
  t = clamp(t, 0, 1);
  return `rgb(${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))})`;
}
export function rgba(c, a) { return `rgba(${c[0]},${c[1]},${c[2]},${a})`; }

export const PALETTES = {
  dawn:   { top:[58,64,122],  mid:[196,120,130], hor:[255,196,140], fog:[238,178,150], sea:[38,84,110], sun:[255,214,150], sunEl:0.10, amb:0.82, stars:0.25, cloud:[255,220,200] },
  day:    { top:[64,138,206], mid:[140,196,232], hor:[214,238,246], fog:[196,226,238], sea:[30,110,150], sun:[255,246,214], sunEl:0.62, amb:1.0,  stars:0,    cloud:[255,255,255] },
  dusk:   { top:[44,36,96],   mid:[158,76,110],  hor:[255,158,92],  fog:[214,140,116], sea:[34,66,104],  sun:[255,176,96],  sunEl:0.05, amb:0.74, stars:0.45, cloud:[255,196,168] },
  night:  { top:[8,12,40],    mid:[22,30,72],    hor:[52,64,110],   fog:[40,50,88],    sea:[14,34,64],   sun:[232,238,255], sunEl:0.48, amb:0.5,  stars:1,    cloud:[70,80,120] },
  storm:  { top:[40,48,66],   mid:[84,96,112],   hor:[150,160,168], fog:[128,140,150], sea:[30,62,78],   sun:[210,216,220], sunEl:0.3,  amb:0.62, stars:0,    cloud:[96,106,120] },
  aurora: { top:[6,20,38],    mid:[16,52,66],    hor:[46,104,96],   fog:[36,80,84],    sea:[12,44,62],   sun:[220,240,230], sunEl:0.4,  amb:0.56, stars:1,    cloud:[60,96,100] },
};
export const paletteOf = route => PALETTES[route?.palette] || PALETTES.dusk;
