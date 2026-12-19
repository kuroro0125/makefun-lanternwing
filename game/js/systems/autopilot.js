// autopilot.js — a competent mail pilot: threads rings, flies the approach, flares.
import { CONSTS } from './physics.js';
import { runwayFrame, headingVectors } from './landing.js';
import { bearingTo, relBearing } from './instruments.js';
import { terrainHeight } from './terrain.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const DEG = Math.PI / 180;

/**
 * autopilotInput(state) -> Input {pitch, turn, throttleDelta, boost}.
 *
 * Rings: pure pursuit of the ring centre, switching to an aim-through point
 * 90 m beyond the centre once within 160 m so the plane crosses aligned
 * with the hoop instead of cutting the corner. After the last ring it joins
 * the approach 700 m before the threshold, then rides a descent profile to
 * the touchdown zone. The last ring can be 280 m up with only 1400 m to the
 * threshold, so the early approach is deliberately steep, tapering through
 * a flare in the last metres. On final, steering is a centreline tracker
 * with wind crab correction rather than point pursuit, so crosswind drift
 * cannot walk the plane off the strip. Pitch is flown as a desired vertical
 * speed; throttle holds a target airspeed per phase. Stateless, seeded-sim
 * safe (no clocks, no randomness).
 */
export function autopilotInput(state) {
  const plane = state.plane;
  const aircraft = state.aircraft || {};
  const turnMul = aircraft.turnMul || 1;
  const speedMul = aircraft.speedMul || 1;
  const headingDeg = plane.heading / DEG;

  let aimX;
  let aimZ;
  let desiredAlt;
  let desiredSpeed = 62;
  let maxSink = 7;
  let maxClimb = 7;
  let finalHeading = null; // radians; set on final approach

  if (state.ringIndex < state.rings.length) {
    const ring = state.rings[state.ringIndex];
    const dx = ring.x - plane.x;
    const dz = ring.z - plane.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist < 160) {
      aimX = ring.x + Math.sin(ring.heading) * 90;
      aimZ = ring.z - Math.cos(ring.heading) * 90;
    } else {
      aimX = ring.x;
      aimZ = ring.z;
    }
    desiredAlt = ring.y;
  } else {
    const runway = state.runway;
    const v = headingVectors(runway.heading);
    const frame = runwayFrame(plane, runway);
    const beforeThreshold = -frame.along; // positive while approaching
    const heightAbove = plane.y - runway.elev;

    // Sink allowance tapers with height: steep high on approach, a gentle
    // flare at the bottom. Touchdown sink ends up near 1.1-1.4 m/s.
    if (heightAbove > 70) maxSink = 11;
    else if (heightAbove > 35) maxSink = 8.5;
    else if (heightAbove > 18) maxSink = 5.5;
    else if (heightAbove > 8) maxSink = 3.2;
    else maxSink = clamp(heightAbove * 0.22, 1.1, 2.2);
    maxClimb = 2.5;

    if (frame.along > runway.length + 40 && heightAbove > 25) {
      // Overshot high: go around and rejoin the approach.
      aimX = runway.x - v.dirX * 700;
      aimZ = runway.z - v.dirZ * 700;
      desiredAlt = runway.elev + 90;
      desiredSpeed = 56;
      maxClimb = 6;
    } else {
      // Descent profile to a touchdown 250 m past the threshold. Aiming the
      // profile slightly below strip elevation guarantees the plane settles
      // through touchdown height instead of floating level above it.
      const distToTouchdown = Math.max(0, 250 - frame.along);
      desiredAlt = runway.elev - 2 + distToTouchdown * 0.075;
      // Stay clear of island hillsides until properly on final.
      if (beforeThreshold > 300) {
        const ground = terrainHeight(state.terrainSeed, plane.x, plane.z);
        desiredAlt = Math.max(desiredAlt, ground + 32);
      }
      desiredSpeed = beforeThreshold > 700 ? 56 : beforeThreshold > 250 ? 48 : 42;
      if (heightAbove < 30) desiredSpeed = 40;

      // Centreline tracking: desired ground track bends back toward the
      // strip centreline; heading additionally crabs into the crosswind.
      const crossWind = state.wind.x * v.rightX + state.wind.z * v.rightZ;
      const trackCorrection = Math.atan2(frame.lateral, 170);
      const crab = Math.asin(clamp(crossWind / Math.max(25, plane.speed), -0.3, 0.3));
      finalHeading = runway.heading - trackCorrection - crab;
      aimX = plane.x; // unused while finalHeading is set
      aimZ = plane.z;
    }
  }

  // --- Steering ------------------------------------------------------------
  let relRad;
  if (finalHeading != null) {
    relRad = relBearing(headingDeg, finalHeading / DEG) * DEG;
  } else {
    const targetBearing = bearingTo(plane, { x: aimX, z: aimZ });
    relRad = relBearing(headingDeg, targetBearing) * DEG;
  }
  const maxTurn = CONSTS.MAX_TURN * turnMul;
  const desiredTurnRate = clamp(relRad * 1.05, -maxTurn, maxTurn);
  const turn = clamp(desiredTurnRate / maxTurn, -1, 1);

  // --- Pitch: desired vertical speed toward the target altitude ----------
  let desiredVy = clamp((desiredAlt - plane.y) * 0.35, -maxSink, maxClimb);
  // Never let a climb bleed the speed toward the stall.
  if (plane.speed < 44) desiredVy = Math.min(desiredVy, 1.5);
  if (plane.speed < 37) desiredVy = Math.min(desiredVy, -2.5);
  const desiredPitch = Math.asin(clamp(desiredVy / Math.max(20, plane.speed), -0.5, 0.5));
  const pitch = clamp(desiredPitch / CONSTS.PITCH_CLAMP, -1, 1);

  // --- Throttle: hold the phase target speed ------------------------------
  const desiredThrottle = clamp((desiredSpeed / speedMul - 24) / 58, 0, 1);
  const throttleDelta = clamp((desiredThrottle - plane.throttle) * 3, -1, 1);

  return { pitch, turn, throttleDelta, boost: false };
}
