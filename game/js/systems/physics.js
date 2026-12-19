// physics.js — arcade flight model: speed/pitch/stall/turn, wind drift. No DOM.

export const CONSTS = {
  CRUISE_SPEED: 62, // m/s
  MAX_TURN: 0.55, // rad/s at turnMul 1
  PITCH_CLAMP: 0.6, // rad, ±
  STALL_SPEED: 28, // m/s; below this the wing stalls
  STALL_RECOVER: 33, // m/s; stall clears above this (hysteresis)
  STALL_PITCH: -0.25, // rad; nose forced down while stalled
  STALL_SINK: 7, // m/s extra sink while stalled
  STALL_TURN_AUTHORITY: 0.25,
  GRAVITY: 9.81,
  THROTTLE_RATE: 0.55, // throttle units per second at full deflection
  FUEL_EMPTY_SPEED_CAP: 30, // m/s target-speed cap with empty tanks
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * targetSpeed(throttle, aircraft, fuel?) -> m/s the plane accelerates toward.
 * 24..82 m/s scaled by aircraft.speedMul; capped at 30 with empty fuel.
 */
export function targetSpeed(throttle, aircraft, fuel) {
  const speedMul = aircraft && aircraft.speedMul ? aircraft.speedMul : 1;
  let target = (24 + clamp(throttle, 0, 1) * 58) * speedMul;
  if (fuel != null && fuel <= 0) target = Math.min(target, CONSTS.FUEL_EMPTY_SPEED_CAP);
  return target;
}

/**
 * stepPlane(plane, input, dt, aircraft, wind, opts?) — advance the plane one
 * step, mutating it in place. Heading 0 = north (-z), clockwise positive.
 * opts.fuel (0..100) enables the empty-tank speed cap. opts.gust
 * {pitch, roll, headingRate} adds weather turbulence: pitch/roll are attitude
 * offsets (rad), headingRate is a yaw disturbance (rad/s).
 * Returns {stalled, turnRate} for HUD/audio cues.
 */
export function stepPlane(plane, input, dt, aircraft, wind, opts) {
  const turnMul = aircraft && aircraft.turnMul ? aircraft.turnMul : 1;
  const inp = input || {};
  const pitchIn = clamp(inp.pitch || 0, -1, 1);
  const turnIn = clamp(inp.turn || 0, -1, 1);
  const throttleDelta = clamp(inp.throttleDelta || 0, -1, 1);

  // Throttle: boost slams it toward full, otherwise slew by input.
  if (inp.boost) {
    plane.throttle = clamp(plane.throttle + dt * 1.4, 0, 1);
  } else if (throttleDelta !== 0) {
    plane.throttle = clamp(plane.throttle + throttleDelta * CONSTS.THROTTLE_RATE * dt, 0, 1);
  }

  // Stall state with hysteresis.
  if (!plane.stalled && plane.speed < CONSTS.STALL_SPEED) plane.stalled = true;
  else if (plane.stalled && plane.speed > CONSTS.STALL_RECOVER) plane.stalled = false;

  // Pitch: input commands an attitude; the nose eases toward it. A stall
  // overrides the pilot and drops the nose until speed recovers.
  const gust = opts && opts.gust ? opts.gust : null;
  const pitchGoal =
    (plane.stalled ? CONSTS.STALL_PITCH : pitchIn * CONSTS.PITCH_CLAMP) +
    (gust ? gust.pitch || 0 : 0);
  const pitchRate = plane.stalled ? 3.0 : 2.2;
  plane.pitch += (pitchGoal - plane.pitch) * Math.min(1, dt * pitchRate);
  plane.pitch = clamp(plane.pitch, -CONSTS.PITCH_CLAMP, CONSTS.PITCH_CLAMP);

  // Turn: banked turn at up to MAX_TURN; a stalled wing barely answers.
  const authority = plane.stalled ? CONSTS.STALL_TURN_AUTHORITY : 1;
  const turnRate =
    turnIn * CONSTS.MAX_TURN * turnMul * authority + (gust ? gust.headingRate || 0 : 0);
  plane.heading = (plane.heading + turnRate * dt) % (Math.PI * 2);
  if (plane.heading < 0) plane.heading += Math.PI * 2;

  // Roll is visual: bank into the turn, wings level when not turning.
  const rollGoal = turnIn * 0.95 * authority + (gust ? gust.roll || 0 : 0);
  plane.roll += (rollGoal - plane.roll) * Math.min(1, dt * 3.2);

  // Airspeed: engine pulls toward target, gravity trades height for speed.
  const fuel = opts ? opts.fuel : undefined;
  const dv =
    (targetSpeed(plane.throttle, aircraft, fuel) - plane.speed) * 0.35 -
    CONSTS.GRAVITY * Math.sin(plane.pitch) * 0.55;
  plane.speed = Math.max(8, plane.speed + dv * dt);

  // Velocity: level flight (pitch 0) holds altitude exactly; wind drifts
  // the ground track without touching airspeed.
  plane.vy = plane.speed * Math.sin(plane.pitch) - (plane.stalled ? CONSTS.STALL_SINK : 0);
  const horizontal = plane.speed * Math.cos(plane.pitch);
  const windX = wind ? wind.x || 0 : 0;
  const windZ = wind ? wind.z || 0 : 0;
  plane.x += (Math.sin(plane.heading) * horizontal + windX) * dt;
  plane.z += (-Math.cos(plane.heading) * horizontal + windZ) * dt;
  plane.y += plane.vy * dt;

  return { stalled: plane.stalled, turnRate };
}
