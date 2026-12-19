// particles.js — render-side juice: lantern-spark ring bursts, floating score,
// touchdown dust, crash debris. Driven by state.events; never touches the sim.
import { W, clamp, hash01, project } from './project.js';

const seenByState = new WeakMap();   // state -> events already consumed
let parts = [];                      // world-space sparks / dust
let floats = [];                     // floating score texts (world anchored)
let clock = 0, lastT = null;
let dustAcc = 0;

function burst(x, y, z, n, colA, colB, speed, life, grav, size, seedBase) {
  for (let i = 0; i < n; i++) {
    const a = hash01(seedBase + i * 1.7) * Math.PI * 2;
    const el = (hash01(seedBase + i * 3.1) - 0.5) * 1.5;
    const sp = speed * (0.35 + hash01(seedBase + i * 5.3) * 0.85);
    parts.push({
      x, y, z,
      vx: Math.cos(a) * Math.cos(el) * sp,
      vy: Math.sin(el) * sp + speed * 0.22,
      vz: Math.sin(a) * Math.cos(el) * sp,
      born: clock, life: life * (0.6 + hash01(seedBase + i * 7.9) * 0.7),
      col: hash01(seedBase + i * 9.4) > 0.45 ? colA : colB,
      grav, size: size * (0.6 + hash01(seedBase + i * 11.3) * 0.9),
    });
  }
  if (parts.length > 900) parts = parts.slice(parts.length - 900);
}

// Force a ring-pass burst + floating score (used by ?shot= staging so the
// cover frame shows the juice mid-flight). age = seconds already elapsed.
export function spawnRingBurst(state, ring, scoreText, age = 0) {
  if (!ring) return;
  const born = clock - age;
  burst(ring.x, ring.y, ring.z, 52, '255,214,130', '255,160,80', 15, 0.95, -5, 2.2, ring.x * 0.01 + ring.z);
  for (const p of parts) if (p.born === clock) p.born = born;
  // Advance newborns to where they'd be after `age` seconds.
  for (const p of parts) {
    if (p.born !== born) continue;
    p.x += p.vx * age; p.z += p.vz * age;
    p.y += p.vy * age + 0.5 * p.grav * age * age;
    p.vy += p.grav * age;
  }
  if (scoreText) floats.push({ x: ring.x, y: ring.y + 6, z: ring.z, text: scoreText, born });
}

function consumeEvents(state) {
  const evs = state.events || [];
  let seen = seenByState.get(state);
  if (seen === undefined) { seen = evs.length; seenByState.set(state, seen); return; }
  for (; seen < evs.length; seen++) {
    const ev = evs[seen];
    const kind = String(ev.kind || '');
    if (kind === 'ring') {
      const ring = (state.rings || [])[state.ringIndex - 1] ||
        (state.rings || []).filter(r => r.passed).pop();
      const m = /\+\s*(\d+)/.exec(ev.text || '');
      if (ring) spawnRingBurst(state, ring, m ? `+${m[1]}` : '+score', 0);
    } else if (kind === 'miss') {
      const ring = (state.rings || [])[state.ringIndex - 1];
      if (ring) floats.push({ x: ring.x, y: ring.y + 6, z: ring.z, text: 'missed', born: clock, dim: true });
    } else if (kind === 'landing') {
      const p = state.plane;
      burst(p.x, p.y + 1, p.z, 42, '232,214,180', '196,178,150', 15, 1.5, -2.5, 5.2, p.x + p.z);
      floats.push({ x: p.x, y: p.y + 14, z: p.z, text: ev.text || 'landed', born: clock });
    } else if (kind === 'crash') {
      const p = state.plane;
      burst(p.x, p.y + 2, p.z, 60, '255,170,100', '120,110,120', 30, 1.6, -14, 4.6, p.x * 3 + p.z);
    }
  }
  seenByState.set(state, seen);
}

export function drawParticles(ctx, state, cam, t, agl) {
  if (lastT === null) lastT = t;
  const dt = clamp(t - lastT, 0, 0.05);
  lastT = t;
  clock += dt;
  consumeEvents(state);

  // Rolling dust when skimming the ground on final / touchdown roll.
  const p = state.plane;
  if (state.phase === 'fly' && agl !== undefined && agl < 7 && p.speed > 22) {
    dustAcc += dt;
    if (dustAcc > 0.05) {
      dustAcc = 0;
      burst(p.x, p.y - agl + 1.2, p.z, 3, '226,208,176', '200,184,156', 7, 1.1, -1.5, 4.6, clock * 997);
    }
  }

  // Integrate + draw sparks (additive lantern glow).
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const alive = [];
  for (const q of parts) {
    const age = clock - q.born;
    if (age > q.life) continue;
    alive.push(q);
    q.vy += q.grav * dt;
    q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
    const pt = project(cam, q.x, q.y, q.z);
    if (!pt) continue;
    const fade = 1 - age / q.life;
    const r = clamp(q.size * pt.scale * 1.15, 0.7, 4.6) * (0.5 + fade * 0.7);
    ctx.fillStyle = `rgba(${q.col},${(0.75 * fade).toFixed(3)})`;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(255,246,224,${(0.8 * fade).toFixed(3)})`;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, r * 0.4, 0, Math.PI * 2); ctx.fill();
  }
  parts = alive;
  ctx.restore();

  // Floating score texts rise and fade above where they were earned.
  floats = floats.filter(f => clock - f.born < 1.7);
  for (const f of floats) {
    const age = clock - f.born;
    const pt = project(cam, f.x, f.y + age * 13, f.z);
    if (!pt) continue;
    const a = clamp(1.25 - age / 1.7, 0, 1);
    const size = clamp(30 * pt.scale * 2.4, 15, 34);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `700 ${Math.round(size)}px Georgia, serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(60,30,0,0.85)'; ctx.shadowBlur = 6;
    ctx.fillStyle = f.dim ? '#ffb09a' : '#ffe29a';
    ctx.fillText(f.text, clamp(pt.x, 70, W - 70), pt.y);
    ctx.restore();
  }
}
