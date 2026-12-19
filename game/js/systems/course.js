// course.js — seeded course generation: delivery rings, home runway, landmarks.
import { makeRng } from './rng.js';
import { LANDMARKS } from '../data/landmarks.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * genCourse(route) -> {rings, runway, start:{x,y,z,heading}, landmarks}
 *
 * Rings form a seeded chain: each leg is at least route.legMin long, the
 * heading change per leg is at most route.deltaMax, altitude stays in
 * 130..280 m stepping at most 45 m, and the ring radius tapers from
 * radiusFrom to radiusTo. The plane starts 420 m before ring 0 on its
 * heading at ring 0's altitude. The home runway threshold sits 1400 m past
 * the last ring along the final heading, elevation fixed at 12 m.
 * Landmarks are placed beside selected rings as scenery/navigation aids.
 */
export function genCourse(route) {
  const rng = makeRng(route.seed);
  const ringCount = Math.max(1, route.rings | 0);
  const rings = [];

  let heading = rng.range(0, Math.PI * 2);
  let x = 0;
  let z = 0;
  let alt = rng.range(175, 235);

  for (let i = 0; i < ringCount; i++) {
    if (i > 0) {
      heading += rng.range(-route.deltaMax, route.deltaMax);
      const leg = route.legMin + rng.range(0, 170);
      x += Math.sin(heading) * leg;
      z += -Math.cos(heading) * leg;
      alt = clamp(alt + rng.range(-45, 45), 130, 280);
    }
    const t = ringCount === 1 ? 0 : i / (ringCount - 1);
    rings.push({
      x,
      y: alt,
      z,
      r: route.radiusFrom + (route.radiusTo - route.radiusFrom) * t,
      heading,
      passed: false,
      missed: false,
      score: 0,
      express: false,
    });
  }

  // One golden EXPRESS ring mid-course: a tighter hoop worth triple score.
  // Seeded pick among the interior rings; radius shrinks to 70% but never
  // below 14 m, so a well-flown line (and the autopilot) still threads it.
  if (ringCount >= 3) {
    const expressRing = rings[rng.int(1, ringCount - 2)];
    expressRing.express = true;
    expressRing.r = Math.max(14, expressRing.r * 0.7);
  }

  const first = rings[0];
  const last = rings[rings.length - 1];
  const start = {
    x: first.x - Math.sin(first.heading) * 420,
    y: first.y,
    z: first.z + Math.cos(first.heading) * 420,
    heading: first.heading,
  };

  const runway = {
    x: last.x + Math.sin(last.heading) * 1400,
    z: last.z - Math.cos(last.heading) * 1400,
    heading: last.heading,
    length: 900,
    width: 30,
    elev: 12,
  };

  // Landmarks: a shuffled pick from the data table, set beside rings at a
  // respectful distance so they read as scenery, never as obstacles.
  const pool = LANDMARKS.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  const landmarkCount = Math.min(pool.length, Math.max(4, Math.min(8, ringCount)));
  const landmarks = [];
  for (let i = 0; i < landmarkCount; i++) {
    const ring = rings[Math.floor((i / landmarkCount) * ringCount)];
    const side = rng.chance(0.5) ? 1 : -1;
    const offset = rng.range(200, 460) * side;
    const along = rng.range(-120, 120);
    const def = pool[i];
    landmarks.push({
      kind: def.kind,
      name: def.name,
      glyph: def.glyph,
      x: ring.x + Math.cos(ring.heading) * offset + Math.sin(ring.heading) * along,
      z: ring.z + Math.sin(ring.heading) * offset - Math.cos(ring.heading) * along,
    });
  }

  return { rings, runway, start, landmarks };
}

/**
 * ringCrossing(prev, now, ring) -> null | {offset, inside}
 *
 * Tests the movement segment prev->now against the ring's plane (normal =
 * direction of travel through the ring). Returns null when the segment does
 * not cross the plane this step; otherwise offset is the distance from the
 * ring centre at the crossing point and inside says whether it was within
 * the ring radius. Either crossing direction counts (a loop back through
 * the hoop still threads it), but the plane must actually pass the plane.
 */
export function ringCrossing(prev, now, ring) {
  const nx = Math.sin(ring.heading);
  const nz = -Math.cos(ring.heading);
  const dPrev = (prev.x - ring.x) * nx + (prev.z - ring.z) * nz;
  const dNow = (now.x - ring.x) * nx + (now.z - ring.z) * nz;
  if ((dPrev < 0 && dNow < 0) || (dPrev > 0 && dNow > 0)) return null;
  if (dPrev === dNow) return null;
  const t = dPrev / (dPrev - dNow);
  const cx = prev.x + (now.x - prev.x) * t;
  const cy = prev.y + (now.y - prev.y) * t;
  const cz = prev.z + (now.z - prev.z) * t;
  const dx = cx - ring.x;
  const dy = cy - ring.y;
  const dz = cz - ring.z;
  const offset = Math.sqrt(dx * dx + dy * dy + dz * dz);
  return { offset, inside: offset <= ring.r };
}
