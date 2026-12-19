// rng.js — deterministic seeded RNG (string hash + mulberry32) for the sim.

/**
 * Hash a string seed to a uint32. FNV-1a with a final avalanche mix so
 * similar seeds ("route-1", "route-2") diverge immediately.
 */
export function hashSeed(str) {
  const s = String(str == null ? '' : str);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  // Avalanche: spread low-bit differences across the whole word.
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * makeRng(seed) — seed may be a string or a number.
 * Returns {next, int, pick, chance, range}:
 *   next()          -> float in [0, 1)
 *   range(a, b)     -> float in [a, b)
 *   int(a, b)       -> integer in [a, b] inclusive
 *   pick(array)     -> one element (undefined for an empty array)
 *   chance(p)       -> true with probability p
 */
export function makeRng(seed) {
  let state = (typeof seed === 'number' ? seed >>> 0 : hashSeed(seed)) || 0x9e3779b9;

  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  return {
    next,
    range(a, b) {
      return a + next() * (b - a);
    },
    int(a, b) {
      const lo = Math.ceil(Math.min(a, b));
      const hi = Math.floor(Math.max(a, b));
      return lo + Math.floor(next() * (hi - lo + 1));
    },
    pick(arr) {
      if (!arr || arr.length === 0) return undefined;
      return arr[Math.floor(next() * arr.length)];
    },
    chance(p) {
      return next() < p;
    },
  };
}
