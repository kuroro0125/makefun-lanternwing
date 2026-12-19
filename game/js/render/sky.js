// sky.js — palette sky: gradient, sun/moon, stars, clouds, aurora, rain, sea horizon.
import { W, H, clamp, lerp, hash01, mix, rgba, paletteOf, project, wrapAngle } from './project.js';

export function drawSky(ctx, state, cam, t) {
  const pal = paletteOf(state.route);
  const horizonY = clamp(cam.cy + Math.tan(cam.pitch) * cam.focal, 90, 620);
  const g = ctx.createLinearGradient(0, 0, 0, horizonY + 130);
  g.addColorStop(0, mix(pal.top, pal.top, 0));
  g.addColorStop(0.55, mix(pal.mid, pal.mid, 0));
  g.addColorStop(1, mix(pal.hor, pal.hor, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  drawStars(ctx, pal, cam, t);
  if (state.route?.palette === 'aurora') drawAurora(ctx, t);
  drawSunMoon(ctx, state, pal, cam, horizonY);
  drawClouds(ctx, state, pal, cam, t);
  // Sea to the horizon (terrain grid draws over the near field).
  const sg = ctx.createLinearGradient(0, horizonY, 0, H);
  sg.addColorStop(0, mix(pal.sea, pal.fog, 0.55));
  sg.addColorStop(0.25, mix(pal.sea, pal.fog, 0.18));
  sg.addColorStop(1, mix(pal.sea, [6, 18, 34], 0.35));
  ctx.fillStyle = sg;
  ctx.fillRect(0, horizonY, W, H - horizonY);
  // Distance-fog band hugging the horizon line.
  const fg2 = ctx.createLinearGradient(0, horizonY - 46, 0, horizonY + 54);
  fg2.addColorStop(0, rgba(pal.fog, 0));
  fg2.addColorStop(0.46, rgba(pal.fog, 0.5));
  fg2.addColorStop(1, rgba(pal.fog, 0));
  ctx.fillStyle = fg2;
  ctx.fillRect(0, horizonY - 46, W, 100);
  // Sun glitter path on the water.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 46; i++) {
    const yy = horizonY + 6 + Math.pow(hash01(i * 3.7), 1.6) * (H - horizonY - 30);
    const spread = 30 + (yy - horizonY) * 0.55;
    const xx = W / 2 + (hash01(i * 9.1 + Math.floor(t * 2)) - 0.5) * spread * 2;
    ctx.fillStyle = rgba(pal.sun, 0.05 + 0.10 * hash01(i * 5.3));
    ctx.fillRect(xx, yy, 14 + hash01(i) * 42, 2);
  }
  ctx.restore();
  const weather = state.route?.weather;
  if (weather === 'rain' || weather === 'squall') drawRain(ctx, t, weather === 'squall' ? 1 : 0.6);
  return horizonY;
}

function drawStars(ctx, pal, cam, t) {
  if (!pal.stars) return;
  ctx.save();
  for (let i = 0; i < 210; i++) {
    const az = hash01(i * 1.31) * Math.PI * 2;
    const rel = wrapAngle(az - cam.heading);
    if (Math.abs(rel) > 1.15) continue;
    const el = 0.06 + hash01(i * 2.17) * 0.85;
    const x = W / 2 + Math.tan(rel) * cam.focal;
    const y = cam.cy - Math.tan(el - cam.pitch) * cam.focal * 0.72;
    if (y < 0 || y > H * 0.72) continue;
    const tw = 0.55 + 0.45 * Math.sin(t * (1 + hash01(i) * 2) + i);
    ctx.fillStyle = `rgba(235,242,255,${(pal.stars * tw * (0.35 + hash01(i * 7) * 0.65)).toFixed(3)})`;
    const s = hash01(i * 3) > 0.92 ? 2.4 : 1.4;
    ctx.fillRect(x, y, s, s);
  }
  ctx.restore();
}

function drawSunMoon(ctx, state, pal, cam, horizonY) {
  const night = state.route?.palette === 'night' || state.route?.palette === 'aurora';
  // Sun sits toward the west-ish fixed bearing so turns swing it across frame.
  const sunAz = 4.35; // rad
  const rel = wrapAngle(sunAz - cam.heading);
  if (Math.abs(rel) > 1.35) return;
  const x = W / 2 + Math.tan(rel) * cam.focal;
  const y = horizonY - pal.sunEl * 330;
  ctx.save();
  const glow = ctx.createRadialGradient(x, y, 4, x, y, night ? 90 : 240);
  glow.addColorStop(0, rgba(pal.sun, night ? 0.5 : 0.85));
  glow.addColorStop(0.25, rgba(pal.sun, night ? 0.16 : 0.34));
  glow.addColorStop(1, rgba(pal.sun, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(x - 260, y - 260, 520, 520);
  ctx.beginPath();
  ctx.arc(x, y, night ? 26 : 34, 0, Math.PI * 2);
  ctx.fillStyle = mix(pal.sun, [255, 255, 255], 0.35);
  ctx.fill();
  if (night) { // crescent shadow + craters
    ctx.beginPath(); ctx.arc(x + 13, y - 7, 23, 0, Math.PI * 2);
    ctx.fillStyle = mix(pal.top, pal.mid, 0.4); ctx.fill();
  }
  ctx.restore();
}

function drawClouds(ctx, state, pal, cam, t) {
  const p = state.plane;
  ctx.save();
  for (let i = 0; i < 34; i++) {
    // Clouds live in a wrapping box around the plane (visual only).
    const span = 4200;
    let cx = (hash01(i * 13.7) * span + t * 3) % span;
    let cz = hash01(i * 7.9) * span;
    cx = p.x + ((cx - p.x) % span + span * 1.5) % span - span / 2;
    cz = p.z + ((cz - p.z) % span + span * 1.5) % span - span / 2;
    const cy = 330 + hash01(i * 4.3) * 260;
    const pt = project(cam, cx, cy, cz);
    if (!pt || pt.depth > 3800) continue;
    const wpx = clamp(340 * pt.scale, 24, 420);
    const alpha = clamp(1.15 - pt.depth / 3400, 0.12, 0.8) * (state.route?.palette === 'storm' ? 0.95 : 0.72);
    ctx.fillStyle = rgba(pal.cloud, alpha * 0.34);
    for (let k = 0; k < 5; k++) {
      const ox = (k - 2) * wpx * 0.24, oy = Math.sin(k * 2.1 + i) * wpx * 0.045;
      ctx.beginPath();
      ctx.ellipse(pt.x + ox, pt.y + oy, wpx * (0.30 - Math.abs(k - 2) * 0.045), wpx * 0.085, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = rgba(pal.cloud, alpha * 0.2);
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y + wpx * 0.05, wpx * 0.52, wpx * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawAurora(ctx, t) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const bands = [[80, 255, 190], [90, 200, 255], [190, 120, 255]];
  bands.forEach((col, b) => {
    ctx.beginPath();
    for (let x = -40; x <= W + 40; x += 32) {
      const y = 60 + b * 52 + Math.sin(x * 0.004 + t * 0.35 + b * 1.7) * 34
        + Math.sin(x * 0.011 - t * 0.2) * 12;
      x === -40 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    for (let x = W + 40; x >= -40; x -= 32) {
      const y = 60 + b * 52 + Math.sin(x * 0.004 + t * 0.35 + b * 1.7) * 34 + 74 + b * 18;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    const g = ctx.createLinearGradient(0, 30 + b * 50, 0, 230 + b * 60);
    g.addColorStop(0, rgba(col, 0));
    g.addColorStop(0.35, rgba(col, 0.20));
    g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g;
    ctx.fill();
  });
  ctx.restore();
}

function drawRain(ctx, t, strength) {
  ctx.save();
  ctx.strokeStyle = 'rgba(200,222,240,0.4)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  const n = Math.floor(150 * strength);
  for (let i = 0; i < n; i++) {
    const speed = 900 + hash01(i * 3.1) * 500;
    const x = ((hash01(i * 7.7) * (W + 300) + t * 190) % (W + 300)) - 150;
    const y = ((hash01(i * 5.9) * H + t * speed) % (H + 60)) - 30;
    ctx.moveTo(x, y);
    ctx.lineTo(x - 9, y + 30);
  }
  ctx.stroke();
  ctx.restore();
}
