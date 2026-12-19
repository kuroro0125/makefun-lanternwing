// terrain.js — deterministic island terrain: seeded gaussian hills over a sea floor.
import { makeRng } from './rng.js';

export const SEA_FLOOR = -8; // metres; open water height
const ISLAND_COUNT = 14;
const ISLAND_FIELD_RADIUS = 2600; // centres scattered within this of origin
const HEIGHT_CAP = 100; // soft cap so hills stay below the lowest ring band

// Small cache: terrainHeight is called every sim step and per render vertex.
const centreCache = new Map();

/**
 * islandCentres(seed) -> [{x, z, r, h}] — the fixed set of island hills for
 * a terrain seed (integer). Deterministic; same seed, same archipelago.
 */
export function islandCentres(seed) {
  const key = seed >>> 0;
  let centres = centreCache.get(key);
  if (centres) return centres;
  const rng = makeRng(key ^ 0x51ab3);
  centres = [];
  for (let i = 0; i < ISLAND_COUNT; i++) {
    // sqrt distribution keeps density even across the disc; keep one island
    // near the origin so the course start usually has land in view.
    const ang = rng.range(0, Math.PI * 2);
    const dist = i === 0 ? rng.range(150, 500) : Math.sqrt(rng.next()) * ISLAND_FIELD_RADIUS;
    centres.push({
      x: Math.sin(ang) * dist,
      z: -Math.cos(ang) * dist,
      r: rng.range(380, 920),
      h: rng.range(28, 96),
    });
  }
  if (centreCache.size > 8) centreCache.clear();
  centreCache.set(key, centres);
  return centres;
}

/**
 * terrainHeight(seed, x, z) -> metres above sea level.
 * Sum of gaussian hills over the sea floor, soft-capped. Cheap: 14 exp()
 * calls worst case, with a distance cut-off for far hills.
 */
export function terrainHeight(seed, x, z) {
  let lift = 0;
  const centres = islandCentres(seed);
  for (let i = 0; i < centres.length; i++) {
    const c = centres[i];
    const dx = x - c.x;
    const dz = z - c.z;
    const d2 = dx * dx + dz * dz;
    const reach = c.r * 2.6;
    if (d2 > reach * reach) continue;
    lift += c.h * Math.exp(-d2 / (c.r * c.r));
  }
  if (lift <= 0) return SEA_FLOOR;
  // Soft cap: overlapping hills plateau instead of stacking past ring height.
  return SEA_FLOOR + HEIGHT_CAP * Math.tanh(lift / HEIGHT_CAP);
}

/** isWater(seed, x, z) -> true where the terrain is at/below sea level. */
export function isWater(seed, x, z) {
  return terrainHeight(seed, x, z) <= 0;
}

/** aglHeight(seed, x, y, z) -> height above the terrain directly below. */
export function aglHeight(seed, x, y, z) {
  return y - Math.max(0, terrainHeight(seed, x, z));
}
