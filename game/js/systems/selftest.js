// selftest.js — pure-logic verification suite: runSelfTests() -> [{name, ok, detail}].
import { hashSeed, makeRng } from './rng.js';
import { terrainHeight, isWater, islandCentres } from './terrain.js';
import { genCourse, ringCrossing } from './course.js';
import { stepPlane, targetSpeed, CONSTS } from './physics.js';
import { evalLanding, glideDeviation, papiState } from './landing.js';
import { compassTicks, bearingTo, relBearing, formatHeading } from './instruments.js';
import { createGame, stepGame, objective } from './engine.js';
import { autopilotInput } from './autopilot.js';
import { loadSave, storeSave, recordResult, totalStars } from './save.js';
import { ROUTES, dailyRoute, freeRoute } from '../data/routes.js';
import { AIRCRAFT } from '../data/aircraft.js';

// A standard-difficulty route (contract reference: deltaMax 1.0, legMin 420)
// built inline so the suite does not depend on any particular contract.
function standardRoute(seed) {
  return {
    id: 'selftest-standard',
    n: 0,
    chapter: 2,
    name: 'Selftest Standard',
    from: 'Testport',
    to: 'Checkhaven',
    seed,
    rings: 9,
    deltaMax: 1.0,
    legMin: 420,
    radiusFrom: 32,
    radiusTo: 24,
    windKmh: 10,
    windDirDeg: 140,
    palette: 'dusk',
    weather: 'breeze',
    parTime: 140,
    targetScore: 1500,
    landing: true,
    brief: 'Verification route.',
    unlockStars: 0,
  };
}

function flyAutopilot(route, aircraft, maxSeconds) {
  const state = createGame(route, aircraft);
  const dt = 1 / 60;
  let steps = 0;
  const limit = Math.floor((maxSeconds || 260) / dt);
  while (!state.result && steps < limit) {
    stepGame(state, autopilotInput(state), dt);
    steps += 1;
  }
  return state;
}

export function runSelfTests() {
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok: !!ok, detail: String(detail) });
  const aircraft = AIRCRAFT[0];

  // --- RNG -----------------------------------------------------------------
  {
    const a = makeRng('lantern');
    const b = makeRng('lantern');
    const seqA = [a.next(), a.next(), a.int(1, 100), a.range(0, 10)];
    const seqB = [b.next(), b.next(), b.int(1, 100), b.range(0, 10)];
    check('rng determinism', seqA.every((v, i) => v === seqB[i]), seqA.map((v) => v.toFixed(4)).join(','));
    check('rng hash differs by seed', hashSeed('route-1') !== hashSeed('route-2'), 'hashSeed route-1 != route-2');
    const rng = makeRng(42);
    let inBounds = true;
    for (let i = 0; i < 500; i++) {
      const v = rng.int(3, 7);
      if (v < 3 || v > 7) inBounds = false;
      const r = rng.range(-2, 5);
      if (r < -2 || r >= 5) inBounds = false;
    }
    check('rng int/range bounds', inBounds, '500 draws inside bounds');
    check('rng pick/chance', ['a', 'b'].includes(makeRng('x').pick(['a', 'b'])), 'pick returns a member');
  }

  // --- Terrain --------------------------------------------------------------
  {
    const seed = hashSeed('terrain-check');
    const h1 = terrainHeight(seed, 300, -400);
    const h2 = terrainHeight(seed, 300, -400);
    check('terrain deterministic', h1 === h2, `height ${h1.toFixed(1)} m twice`);
    check('terrain open sea', isWater(seed, 30000, 30000) && terrainHeight(seed, 30000, 30000) === -8, 'far field is sea floor -8');
    const centres = islandCentres(seed);
    const peak = Math.max(...centres.map((c) => terrainHeight(seed, c.x, c.z)));
    check('terrain islands rise, capped', centres.length === 14 && peak > 15 && peak < 130, `14 islands, peak ${peak.toFixed(0)} m`);
  }

  // --- Course shape ---------------------------------------------------------
  {
    const route = standardRoute('shape-check');
    const course = genCourse(route);
    let legsOk = true;
    let altOk = true;
    for (let i = 1; i < course.rings.length; i++) {
      const a = course.rings[i - 1];
      const b = course.rings[i];
      const leg = Math.hypot(b.x - a.x, b.z - a.z);
      if (leg < route.legMin - 0.001) legsOk = false;
      if (Math.abs(b.y - a.y) > 45.001 || b.y < 130 || b.y > 280) altOk = false;
    }
    const startDist = Math.hypot(course.start.x - course.rings[0].x, course.start.z - course.rings[0].z);
    const last = course.rings[course.rings.length - 1];
    const runwayDist = Math.hypot(course.runway.x - last.x, course.runway.z - last.z);
    check('course legs/altitude', legsOk && altOk, `${course.rings.length} rings, legs >= ${route.legMin}, alt 130..280 step <= 45`);
    check(
      'course start/runway placement',
      Math.abs(startDist - 420) < 0.01 && Math.abs(runwayDist - 1400) < 0.01 && course.runway.elev === 12,
      `start 420 m before ring 0, threshold 1400 m past last ring, elev 12`,
    );
    check('course landmarks placed', course.landmarks.length >= 4, `${course.landmarks.length} landmarks`);
  }

  // --- Ring crossing ----------------------------------------------------------
  {
    const ring = { x: 0, y: 150, z: 0, r: 30, heading: 0, passed: false, missed: false, score: 0 };
    const inside = ringCrossing({ x: 5, y: 155, z: 10 }, { x: 5, y: 155, z: -10 }, ring);
    const outside = ringCrossing({ x: 80, y: 150, z: 10 }, { x: 80, y: 150, z: -10 }, ring);
    const noCross = ringCrossing({ x: 0, y: 150, z: 40 }, { x: 0, y: 150, z: 20 }, ring);
    check('ring crossing inside', inside && inside.inside && inside.offset < 8, `offset ${inside && inside.offset.toFixed(1)} m`);
    check('ring crossing outside', outside && !outside.inside, `offset ${outside && outside.offset.toFixed(0)} m > r`);
    check('ring crossing none', noCross === null, 'segment short of plane -> null');
  }

  // --- Flight model -----------------------------------------------------------
  {
    const plane = { x: 0, y: 200, z: 0, heading: 0, pitch: 0, roll: 0, speed: 62, throttle: (62 - 24) / 58, vy: 0, stalled: false };
    for (let i = 0; i < 300; i++) stepPlane(plane, { pitch: 0, turn: 0, throttleDelta: 0 }, 1 / 60, aircraft, { x: 0, z: 0 });
    check('level flight holds altitude', Math.abs(plane.y - 200) < 0.001 && Math.abs(plane.speed - 62) < 1.5, `y=${plane.y.toFixed(2)}, speed=${plane.speed.toFixed(1)}`);
    check(
      'target speed bounds',
      Math.abs(targetSpeed(0, { speedMul: 1 }) - 24) < 0.001 &&
        Math.abs(targetSpeed(1, { speedMul: 1 }) - 82) < 0.001 &&
        targetSpeed(1, { speedMul: 1 }, 0) === 30,
      '24..82 m/s, empty-tank cap 30',
    );
  }
  {
    // Stall cycle: slow below 28 -> stalled, nose drops; power + dive recovers.
    const plane = { x: 0, y: 300, z: 0, heading: 0, pitch: 0.3, roll: 0, speed: 27, throttle: 0, vy: 0, stalled: false };
    stepPlane(plane, { pitch: 1, turn: 0, throttleDelta: 0 }, 1 / 60, aircraft, { x: 0, z: 0 });
    const stalled = plane.stalled;
    for (let i = 0; i < 90; i++) stepPlane(plane, { pitch: 1, turn: 0, throttleDelta: 0 }, 1 / 60, aircraft, { x: 0, z: 0 });
    const noseDropped = plane.pitch < -0.1 && plane.vy < -5;
    plane.throttle = 1;
    let recovered = false;
    for (let i = 0; i < 600 && !recovered; i++) {
      stepPlane(plane, { pitch: -0.4, turn: 0, throttleDelta: 0 }, 1 / 60, aircraft, { x: 0, z: 0 });
      if (!plane.stalled && plane.speed > CONSTS.STALL_RECOVER) recovered = true;
    }
    check('stall cycle', stalled && noseDropped && recovered, `stalled=${stalled}, nose dropped=${noseDropped}, recovered=${recovered} at ${plane.speed.toFixed(0)} m/s`);
  }
  {
    // Wind drift: same flight, crosswind pushes the ground track sideways.
    const calm = { x: 0, y: 200, z: 0, heading: 0, pitch: 0, roll: 0, speed: 62, throttle: 0.66, vy: 0, stalled: false };
    const blown = { ...calm };
    for (let i = 0; i < 600; i++) {
      stepPlane(calm, { pitch: 0, turn: 0, throttleDelta: 0 }, 1 / 60, aircraft, { x: 0, z: 0 });
      stepPlane(blown, { pitch: 0, turn: 0, throttleDelta: 0 }, 1 / 60, aircraft, { x: 5, z: 0 });
    }
    check('wind drifts ground track', Math.abs(blown.x - calm.x - 50) < 0.5, `10 s of 5 m/s crosswind -> ${(blown.x - calm.x).toFixed(1)} m drift`);
  }

  // --- Instruments --------------------------------------------------------------
  {
    check('relBearing wrap', relBearing(350, 10) === 20 && relBearing(10, 350) === -20 && relBearing(0, 180) === -180, '350->10 = +20, 10->350 = -20');
    check('bearingTo cardinal', bearingTo({ x: 0, z: 0 }, { x: 0, z: -100 }) === 0 && bearingTo({ x: 0, z: 0 }, { x: 100, z: 0 }) === 90, 'north 0, east 90');
    const ticks = compassTicks(359);
    const north = ticks.find((t) => t.deg === 0);
    check('compass wrap at north', !!north && north.label === 'N' && Math.abs(north.rel - 1) < 0.001, `heading 359, N tick rel ${north && north.rel}`);
    check('formatHeading pads', formatHeading(47) === '047°' && formatHeading(360) === '000°', formatHeading(47));
  }

  // --- Landing ------------------------------------------------------------------
  {
    const runway = { x: 0, z: 0, heading: 0, length: 900, width: 30, elev: 12 };
    const textbook = evalLanding({ x: 0, y: 13, z: -250, heading: 0, pitch: -0.03, speed: 40, vy: -1.2 }, runway);
    const lateral = evalLanding({ x: 40, y: 13, z: -250, heading: 0, pitch: -0.03, speed: 40, vy: -1.2 }, runway);
    const wide = evalLanding({ x: 19, y: 13, z: -250, heading: 0, pitch: -0.03, speed: 40, vy: -1.2 }, runway);
    const tooWide = evalLanding({ x: 23, y: 13, z: -250, heading: 0, pitch: -0.03, speed: 40, vy: -1.2 }, runway);
    const sink = evalLanding({ x: 0, y: 13, z: -250, heading: 0, pitch: -0.2, speed: 45, vy: -8 }, runway);
    const short = evalLanding({ x: 0, y: 13, z: 30, heading: 0, pitch: -0.03, speed: 40, vy: -1.2 }, runway);
    check('landing textbook GREASED', textbook.ok && textbook.score >= 85 && textbook.grade === 'GREASED', `score ${textbook.score}`);
    check('landing lateral crash', !lateral.ok && /edge/.test(lateral.reason), lateral.reason);
    check(
      'landing 19 m lateral survives, scored down',
      wide.ok && wide.score < textbook.score,
      `19 m off centreline: ok=${wide.ok}, score ${wide.score} vs textbook ${textbook.score}`,
    );
    check('landing 23 m lateral crashes', !tooWide.ok && /edge/.test(tooWide.reason), tooWide.reason);
    check('landing sink crash', !sink.ok && /sink/.test(sink.reason), sink.reason);
    check('landing undershoot crash', !short.ok && /short/.test(short.reason), short.reason);
    const onPath = { x: 0, y: 12 + 950 * Math.tan((3 * Math.PI) / 180), z: 700, heading: 0, speed: 50, vy: -2.6 };
    const dev = glideDeviation(onPath, runway);
    check('glide deviation + PAPI', Math.abs(dev) < 0.05 && papiState(dev).state === 'on' && papiState(1.2).white === 4 && papiState(-1.2).red === 4, `dev ${dev.toFixed(2)} deg on path`);
  }

  // --- Engine: score, fuel -------------------------------------------------------
  {
    const state = createGame(standardRoute('score-check'), aircraft);
    const ring = state.rings[0];
    state.plane.x = ring.x - Math.sin(ring.heading) * 120;
    state.plane.z = ring.z + Math.cos(ring.heading) * 120;
    state.plane.y = ring.y;
    state.plane.heading = ring.heading;
    state.plane.speed = 62;
    state.fuel = 50;
    const scoreBefore = state.score;
    for (let i = 0; i < 300 && state.ringIndex === 0; i++) {
      stepGame(state, { pitch: 0, turn: 0, throttleDelta: 0 }, 1 / 60);
    }
    check(
      'score increments on ring pass',
      state.score > scoreBefore && state.combo === 1 && ring.passed,
      `score ${scoreBefore} -> ${state.score}, combo ${state.combo}`,
    );
    check('ring pass refills fuel', state.fuel > 50, `fuel 50 -> ${state.fuel.toFixed(1)} after ring (+4 minus drain)`);
    const fuelBefore = state.fuel;
    for (let i = 0; i < 120; i++) stepGame(state, { pitch: 0, turn: 0, throttleDelta: 1 }, 1 / 60);
    check('fuel drains with throttle', state.fuel < fuelBefore - 0.5, `fuel ${fuelBefore.toFixed(1)} -> ${state.fuel.toFixed(1)} in 2 s`);
    const obj = objective(state);
    check('objective points at next ring', obj.kind === 'ring' && obj.dist > 0, `kind ${obj.kind}, dist ${obj.dist.toFixed(0)} m`);
  }

  // --- Weather turbulence + visibility ------------------------------------------
  {
    const flyStraight = (weather) => {
      const route = { ...standardRoute('gust-check'), weather, windKmh: 0 };
      const state = createGame(route, aircraft);
      state.plane.y = 250;
      const headings = [];
      for (let i = 0; i < 60 * 20; i++) {
        stepGame(state, { pitch: 0, turn: 0, throttleDelta: 0 }, 1 / 60);
        let d = state.plane.heading - state.rings[0].heading;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        headings.push(d);
      }
      const mean = headings.reduce((a, b) => a + b, 0) / headings.length;
      const variance =
        headings.reduce((a, b) => a + (b - mean) * (b - mean), 0) / headings.length;
      return { state, variance, maxDev: Math.max(...headings.map(Math.abs)) };
    };
    const clear = flyStraight('clear');
    const squall = flyStraight('squall');
    check(
      'turbulence buffets heading (squall > clear)',
      squall.variance > clear.variance && squall.maxDev > 0.01 && clear.maxDev < 0.001,
      `heading variance squall ${squall.variance.toExponential(2)} vs clear ${clear.variance.toExponential(2)}, max dev ${(squall.maxDev * 57.3).toFixed(1)} deg`,
    );
    check(
      'visibility stored on state',
      clear.state.visibility === 1 && squall.state.visibility === 0.45 && squall.state.turbulence === 0.8,
      `clear vis ${clear.state.visibility}, squall vis ${squall.state.visibility}, turbulence ${squall.state.turbulence}`,
    );
  }

  // --- EXPRESS ring ---------------------------------------------------------------
  {
    const course = genCourse(standardRoute('express-check'));
    const expressIdx = course.rings.findIndex((r) => r.express);
    const expressCount = course.rings.filter((r) => r.express).length;
    check(
      'express ring exists mid-course',
      expressCount === 1 && expressIdx > 0 && expressIdx < course.rings.length - 1 &&
        course.rings[expressIdx].r >= 14,
      `1 express at index ${expressIdx}/${course.rings.length}, r=${course.rings[expressIdx] && course.rings[expressIdx].r.toFixed(1)} m`,
    );
    const state = createGame(standardRoute('express-check'), aircraft);
    const ring = state.rings[expressIdx];
    state.ringIndex = expressIdx;
    state.plane.x = ring.x - Math.sin(ring.heading) * 120;
    state.plane.z = ring.z + Math.cos(ring.heading) * 120;
    state.plane.y = ring.y;
    state.plane.heading = ring.heading;
    state.plane.speed = 62;
    for (let i = 0; i < 300 && state.ringIndex === expressIdx; i++) {
      stepGame(state, { pitch: 0, turn: 0, throttleDelta: 0 }, 1 / 60);
    }
    const ev = state.events[state.events.length - 1];
    check(
      'express ring scores triple',
      ring.passed && ring.score >= 300 && state.score === ring.score &&
        !!ev && /express/i.test(ev.text),
      `express score ${ring.score} (base >= 100 x3), event "${ev && ev.text}"`,
    );
  }

  // --- Fuel binds -------------------------------------------------------------------
  {
    const fresh = createGame(standardRoute('fuel-check'), aircraft);
    const flown = flyAutopilot(standardRoute('fuel-check'), aircraft);
    check(
      'fuel binds: start 72, autopilot lands < 60',
      fresh.fuel === 72 && flown.phase === 'done' && flown.fuel < 60 && flown.fuel > 0,
      `start ${fresh.fuel}, autopilot finish fuel ${flown.fuel.toFixed(1)}, phase ${flown.phase}`,
    );
  }

  // --- Autopilot: 12 standard seeds end to end ----------------------------------
  let totalPassed = 0;
  let totalRings = 0;
  for (let i = 0; i < 12; i++) {
    const route = standardRoute(`autopilot-seed-${i + 1}`);
    const state = flyAutopilot(route, aircraft);
    const passed = state.rings.filter((r) => r.passed).length;
    totalPassed += passed;
    totalRings += state.rings.length;
    check(
      `autopilot seed ${i + 1} clears + lands`,
      state.phase === 'done' && passed >= Math.ceil(state.rings.length * 0.9),
      `${passed}/${state.rings.length} rings, phase ${state.phase}, grade ${state.result ? state.result.grade : 'none'}, score ${state.score}, t=${state.time.toFixed(0)}s`,
    );
  }
  check('autopilot aggregate >= 90% rings', totalPassed / totalRings >= 0.9, `${totalPassed}/${totalRings} rings across 12 seeds`);

  // --- Daily / free route shapes --------------------------------------------------
  {
    const daily = dailyRoute('2026-12-19');
    const free = freeRoute('selftest-free');
    const shapeOk = (r) =>
      r && typeof r.id === 'string' && typeof r.seed === 'string' && r.rings >= 1 &&
      r.deltaMax > 0 && r.legMin >= 300 && r.radiusFrom > r.radiusTo && r.landing === true;
    let dailyCourse = null;
    let freeCourse = null;
    try {
      dailyCourse = genCourse(daily);
      freeCourse = genCourse(free);
    } catch (err) {
      // reported by the checks below
    }
    check('daily route shape', shapeOk(daily) && !!dailyCourse, `id ${daily && daily.id}, rings ${daily && daily.rings}`);
    check('free route shape', shapeOk(free) && !!freeCourse, `id ${free && free.id}, rings ${free && free.rings}`);
    const dailyState = flyAutopilot(daily, aircraft, 320);
    check('autopilot flies daily route', dailyState.phase === 'done', `phase ${dailyState.phase}, ${dailyState.rings.filter((r) => r.passed).length}/${dailyState.rings.length} rings`);
  }

  // --- Save -----------------------------------------------------------------------
  {
    const backing = {};
    const storage = {
      getItem: (k) => (k in backing ? backing[k] : null),
      setItem: (k, v) => { backing[k] = String(v); },
    };
    const save = loadSave(storage);
    check('save fresh defaults', save.totals.flights === 0 && totalStars(save) === 0, 'blank record from empty storage');

    const state = flyAutopilot(standardRoute('save-check'), aircraft);
    // Present the flight as the first contract's result to exercise the
    // stars/best bookkeeping against a real contract id.
    state.route = ROUTES[0];
    const { newAchievements } = recordResult(save, state);
    check(
      'save recordResult totals',
      save.totals.flights === 1 && save.totals.landings === (state.phase === 'done' ? 1 : 0) && save.totals.rings > 0,
      `flights ${save.totals.flights}, rings ${save.totals.rings}, achievements +${newAchievements.length}`,
    );
    check(
      'save recordResult stars',
      state.phase === 'done' &&
        save.stars[ROUTES[0].id] === state.result.stars &&
        totalStars(save) === state.result.stars &&
        save.best[ROUTES[0].id] &&
        save.best[ROUTES[0].id].score === state.result.totalScore,
      `stars ${save.stars[ROUTES[0].id]}, best ${save.best[ROUTES[0].id] && save.best[ROUTES[0].id].score}`,
    );
    const stored = storeSave(save, storage);
    const reloaded = loadSave(storage);
    check(
      'save store/load roundtrip',
      stored && reloaded.totals.flights === 1 && totalStars(reloaded) === totalStars(save),
      'record survives serialization',
    );
    const corrupt = loadSave({ getItem: () => '{broken', setItem: () => {} });
    check('save corrupt data guarded', corrupt.totals.flights === 0, 'broken JSON -> fresh save, no throw');
  }

  return results;
}
