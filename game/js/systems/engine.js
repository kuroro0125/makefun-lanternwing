// engine.js — game state creation and the fixed-step simulation loop. No DOM.
import { genCourse, ringCrossing } from './course.js';
import { stepPlane, CONSTS } from './physics.js';
import { evalLanding, runwayFrame } from './landing.js';
import { terrainHeight, isWater } from './terrain.js';
import { hashSeed } from './rng.js';
import { bearingTo, relBearing } from './instruments.js';
import { WEATHER_BY_ID } from '../data/weather.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Wind vector for a route: dirDeg is where the wind blows TOWARD. */
export function windVector(windKmh, windDirDeg) {
  const ms = (windKmh || 0) / 3.6;
  const rad = ((windDirDeg || 0) * Math.PI) / 180;
  return { x: Math.sin(rad) * ms, z: -Math.cos(rad) * ms, kmh: windKmh || 0, dirDeg: windDirDeg || 0 };
}

/**
 * pickTerrainSeed(route, runway) -> int terrain seed whose islands leave the
 * runway strip and its approach corridor clear (the strip elevation is a
 * fixed 12 m, so a hillside through the threshold would make landing
 * impossible). Deterministic search over derived seeds, preferring low,
 * near-shore ground under the strip. Exported for tests/tools.
 */
export function pickTerrainSeed(route, runway) {
  const dirX = Math.sin(runway.heading);
  const dirZ = -Math.cos(runway.heading);
  const sampleAlong = [-700, -450, -200, 0, 250, 500, 750, 900];
  let bestSeed = hashSeed(`${route.seed}:terrain:0`);
  let bestScore = Infinity;
  for (let n = 0; n < 240; n++) {
    const seed = hashSeed(`${route.seed}:terrain:${n}`);
    let maxH = -Infinity;
    let sumH = 0;
    for (const along of sampleAlong) {
      const h = terrainHeight(seed, runway.x + dirX * along, runway.z + dirZ * along);
      if (h > maxH) maxH = h;
      sumH += h;
    }
    const meanH = sumH / sampleAlong.length;
    // Hard penalty for ground poking through the strip; mild preference for
    // shoreline (mean near +2 m) over open sea or high ground.
    const score = Math.max(0, maxH - 8) * 12 + Math.abs(meanH - 2);
    if (score < bestScore) {
      bestScore = score;
      bestSeed = seed;
      if (maxH <= 8 && meanH >= 0 && meanH <= 6) break;
    }
  }
  return bestSeed;
}

/**
 * createGame(route, aircraft, opts?) -> State in phase 'fly' (or opts.phase).
 * opts.attract marks the title-screen autopilot flight.
 */
export function createGame(route, aircraft, opts) {
  const options = opts || {};
  const course = genCourse(route);
  const weather = WEATHER_BY_ID[route.weather] || WEATHER_BY_ID.clear;
  return {
    route,
    phase: options.phase || 'fly',
    plane: {
      x: course.start.x,
      y: course.start.y,
      z: course.start.z,
      heading: course.start.heading,
      pitch: 0,
      roll: 0,
      speed: CONSTS.CRUISE_SPEED,
      throttle: 0.66,
      vy: 0,
      stalled: false,
    },
    rings: course.rings,
    ringIndex: 0,
    score: 0,
    combo: 0,
    bestCombo: 0,
    time: 0,
    fuel: 72,
    weather,
    turbulence: weather.turbulence,
    visibility: weather.visibility,
    wind: windVector(route.windKmh, route.windDirDeg),
    runway: course.runway,
    terrainSeed: pickTerrainSeed(route, course.runway),
    landmarks: course.landmarks,
    events: [],
    result: null,
    attract: !!options.attract,
    aircraft,
    shake: 0,
    message: '',
    messageT: 0,
    _wasStalled: false,
    _gustSeed: hashSeed(`${route.seed}:gusts:${weather.id}`),
  };
}

function pushEvent(state, kind, text) {
  state.events.push({ kind, text, t: state.time });
  if (state.events.length > 40) state.events.shift();
}

function say(state, text, seconds) {
  state.message = text;
  state.messageT = seconds == null ? 1.8 : seconds;
}

function finishCrash(state, reason) {
  state.phase = 'crash';
  state.shake = 1;
  state.result = {
    grade: 'CRASH',
    landingScore: 0,
    totalScore: state.score,
    stars: 0,
    reason,
  };
  pushEvent(state, 'crash', reason);
  say(state, reason, 4);
}

function finishLanding(state, landing) {
  const totalScore = state.score + landing.score * 5;
  let stars = 1;
  if (totalScore >= state.route.targetScore) stars = 2;
  if (totalScore >= state.route.targetScore * 1.35 && state.time <= state.route.parTime) stars = 3;
  state.phase = 'done';
  state.result = {
    grade: landing.grade,
    landingScore: landing.score,
    totalScore,
    stars,
    reason: landing.reason,
  };
  pushEvent(state, 'landing', `${landing.grade} landing +${landing.score * 5}`);
  say(state, `${landing.grade} landing!`, 4);
}

// Smoothed deterministic gust noise: two seeded sine layers per axis, so
// turbulence feels like rolling air rather than white-noise jitter. Zero
// when turbulence is zero (clear skies fly exactly as before).
function gustAt(state) {
  const t = state.turbulence || 0;
  if (t <= 0) return null;
  const seed = state._gustSeed || 0;
  const phase = (shift) => (((seed >>> shift) & 0xff) / 255) * Math.PI * 2;
  const wave = (f1, f2, ph) =>
    (Math.sin(state.time * f1 + ph) + 0.6 * Math.sin(state.time * f2 + ph * 1.7)) / 1.6;
  return {
    pitch: wave(1.9, 3.7, phase(0)) * 0.05 * t,
    roll: wave(1.4, 2.9, phase(8)) * 0.28 * t,
    headingRate: wave(0.9, 2.1, phase(16)) * 0.075 * t,
  };
}

function stepOnce(state, input, dt) {
  const plane = state.plane;
  const prev = { x: plane.x, y: plane.y, z: plane.z };

  stepPlane(plane, input, dt, state.aircraft, state.wind, {
    fuel: state.fuel,
    gust: gustAt(state),
  });
  if (state.turbulence > 0) {
    state.shake = Math.max(state.shake, state.turbulence * 0.12);
  }
  state.time += dt;

  // Fuel: drains hard with throttle; each ring splashes a little back
  // (below). A clean flight lands with a modest reserve; full-throttle
  // wandering can genuinely run the tank dry.
  state.fuel = Math.max(0, state.fuel - (0.3 + 0.78 * plane.throttle) * dt);
  if (state.messageT > 0) state.messageT = Math.max(0, state.messageT - dt);
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 1.6);

  if (plane.stalled && !state._wasStalled) {
    pushEvent(state, 'stall', 'Stall!');
    say(state, 'STALL — nose down, add power!', 1.6);
    state.shake = Math.max(state.shake, 0.45);
  }
  state._wasStalled = plane.stalled;

  // --- Delivery rings -----------------------------------------------------
  if (state.ringIndex < state.rings.length) {
    const ring = state.rings[state.ringIndex];
    const crossing = ringCrossing(prev, plane, ring);
    let missed = false;
    if (crossing && crossing.inside) {
      const centreBonus = Math.round(50 * clamp(1 - crossing.offset / ring.r, 0, 1));
      const base = 100 + state.combo * 25 + centreBonus;
      const gained = ring.express ? base * 3 : base;
      ring.passed = true;
      ring.score = gained;
      state.score += gained;
      state.combo += 1;
      state.bestCombo = Math.max(state.bestCombo, state.combo);
      state.fuel = Math.min(100, state.fuel + 4);
      const label = ring.express
        ? `EXPRESS ring ${state.ringIndex + 1}`
        : `Ring ${state.ringIndex + 1}`;
      pushEvent(state, 'ring', `${label} +${gained}${ring.express ? ' (express x3)' : ''}`);
      say(
        state,
        state.combo >= 3
          ? `${label} +${gained} — combo x${state.combo}!`
          : `${label} +${gained}`,
      );
      state.ringIndex += 1;
    } else if (crossing && !crossing.inside) {
      missed = true;
    } else {
      // Flew well past the hoop without crossing its plane: count it missed
      // so the course always continues.
      const beyond =
        (plane.x - ring.x) * Math.sin(ring.heading) +
        (plane.z - ring.z) * -Math.cos(ring.heading);
      if (beyond > 260) missed = true;
    }
    if (missed) {
      ring.missed = true;
      ring.score = 0;
      state.combo = 0;
      pushEvent(state, 'miss', `Ring ${state.ringIndex + 1} missed`);
      say(state, `Ring ${state.ringIndex + 1} missed`);
      state.ringIndex += 1;
      if (state.ringIndex >= state.rings.length) {
        say(state, 'All rings done — bring her home to the runway.', 3);
      }
    } else if (state.ringIndex >= state.rings.length && crossing && crossing.inside) {
      say(state, 'All rings delivered — bring her home to the runway.', 3);
    }
  }

  // --- Touchdown / terrain ------------------------------------------------
  const runway = state.runway;
  const frame = runwayFrame(plane, runway);
  const nearRunway =
    frame.along >= -60 && frame.along <= runway.length + 60 && Math.abs(frame.lateral) <= 60;
  const descending = plane.vy < 1;

  if (nearRunway && descending && plane.y <= runway.elev + 1.2) {
    if (state.ringIndex < state.rings.length) {
      finishCrash(state, 'Landed before finishing the delivery route.');
    } else {
      const landing = evalLanding(plane, runway);
      if (landing.ok) finishLanding(state, landing);
      else finishCrash(state, landing.reason);
    }
    return;
  }

  const ground = terrainHeight(state.terrainSeed, plane.x, plane.z);
  if (plane.y <= ground + 1) {
    if (state.ringIndex >= state.rings.length && nearRunway) {
      // Ground contact in the runway area but above strip elevation
      // (a hillside beside the strip): judge it as a landing attempt.
      const landing = evalLanding(plane, runway);
      if (landing.ok && plane.y <= runway.elev + 1.2) finishLanding(state, landing);
      else finishCrash(state, landing.ok ? 'Struck the ground beside the runway.' : landing.reason);
    } else if (isWater(state.terrainSeed, plane.x, plane.z)) {
      finishCrash(state, 'Ditched in the sea — the mail is getting wet.');
    } else {
      finishCrash(state, 'Struck the island terrain.');
    }
  }
}

/**
 * stepGame(state, input, dt) — advance the simulation. Splits large dt into
 * fixed substeps of at most 1/60 s so ring crossings and touchdown checks
 * stay reliable at any frame rate. No-ops outside flight (the attract flight
 * steps even on the title phase). Returns the state.
 */
export function stepGame(state, input, dt) {
  if (!state || state.result) return state;
  if (state.phase !== 'fly' && !state.attract) return state;
  if (state.phase === 'paused' || state.phase === 'done' || state.phase === 'crash') return state;
  let remaining = Math.min(dt || 0, 0.25);
  while (remaining > 0 && !state.result) {
    const step = Math.min(remaining, 1 / 60);
    stepOnce(state, input || {}, step);
    remaining -= step;
  }
  return state;
}

/**
 * objective(state) -> {kind:'ring'|'runway', x, y, z, dist, bearingDeg,
 * relDeg}: the current target — next ring centre, else the runway threshold.
 */
export function objective(state) {
  const plane = state.plane;
  let kind;
  let target;
  if (state.ringIndex < state.rings.length) {
    kind = 'ring';
    target = state.rings[state.ringIndex];
  } else {
    kind = 'runway';
    target = { x: state.runway.x, y: state.runway.elev, z: state.runway.z };
  }
  const dx = target.x - plane.x;
  const dy = target.y - plane.y;
  const dz = target.z - plane.z;
  const bearingDeg = bearingTo(plane, target);
  const headingDeg = (plane.heading * 180) / Math.PI;
  return {
    kind,
    x: target.x,
    y: target.y,
    z: target.z,
    dist: Math.sqrt(dx * dx + dy * dy + dz * dz),
    bearingDeg,
    relDeg: relBearing(headingDeg, bearingDeg),
  };
}
