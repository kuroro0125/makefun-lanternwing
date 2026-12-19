// landing.js — touchdown evaluation, glide-path deviation and PAPI state. No DOM.

export const RUNWAY_LENGTH = 900;
export const RUNWAY_WIDTH = 30;
const IDEAL_ZONE = { from: 150, to: 350 }; // metres past threshold
const GLIDE_AIM_ALONG = 250; // 3° path aims at the middle of the ideal zone
const GLIDE_ANGLE_DEG = 3;
export const MAX_LATERAL = 22; // survivable touchdown offset from centreline (m)

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Unit vectors for a heading (0 = north/-z, clockwise): dir + right. */
export function headingVectors(heading) {
  return {
    dirX: Math.sin(heading),
    dirZ: -Math.cos(heading),
    rightX: Math.cos(heading),
    rightZ: Math.sin(heading),
  };
}

/**
 * runwayFrame(plane, runway) -> {along, lateral}: position in runway
 * coordinates. along = metres past the threshold along the centreline
 * (negative on approach), lateral = metres right of centreline.
 */
export function runwayFrame(plane, runway) {
  const v = headingVectors(runway.heading);
  const dx = plane.x - runway.x;
  const dz = plane.z - runway.z;
  return {
    along: dx * v.dirX + dz * v.dirZ,
    lateral: dx * v.rightX + dz * v.rightZ,
  };
}

/** Smallest signed angle a-b in degrees, -180..180. */
export function angleDiffDeg(a, b) {
  let d = (a - b) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

/**
 * evalLanding(plane, runway) -> {ok, score, grade, reason, lateral, along,
 * sink, headingErrDeg}. Crash conditions are checked first, each with its
 * own reason; a survivable touchdown scores 0..100 across touchdown zone,
 * centreline, sink rate, alignment and speed.
 */
export function evalLanding(plane, runway) {
  const { along, lateral } = runwayFrame(plane, runway);
  const sink = plane.vy != null ? -plane.vy : -plane.speed * Math.sin(plane.pitch || 0);
  const headingErrDeg = Math.abs(
    angleDiffDeg((plane.heading * 180) / Math.PI, (runway.heading * 180) / Math.PI),
  );
  const base = { lateral, along, sink, headingErrDeg };
  const crash = (reason) => ({ ok: false, score: 0, grade: 'CRASH', reason, ...base });

  if (along < 0) return crash('Undershot the runway — touched down short of the threshold.');
  if (along > RUNWAY_LENGTH) return crash('Overran the far end of the runway.');
  if (Math.abs(lateral) > MAX_LATERAL) {
    return crash(
      lateral > 0
        ? 'Touched down off the right edge of the runway.'
        : 'Touched down off the left edge of the runway.',
    );
  }
  if (sink > 6) return crash('Slammed in — sink rate far too high at touchdown.');
  if (headingErrDeg > 15) return crash('Touched down crabbed sideways across the runway.');
  if (plane.speed < 28) return crash('Stalled onto the runway — airspeed too low.');

  // Zone: full marks inside 150..350, tapering to the threshold and far end.
  let zone;
  if (along >= IDEAL_ZONE.from && along <= IDEAL_ZONE.to) zone = 30;
  else if (along < IDEAL_ZONE.from) zone = 30 * (0.35 + 0.65 * (along / IDEAL_ZONE.from));
  else zone = 30 * Math.max(0, 1 - (along - IDEAL_ZONE.to) / (RUNWAY_LENGTH - IDEAL_ZONE.to));
  // Centreline marks fall off across the whole survivable width: a touchdown
  // at the 22 m edge survives but earns nothing here.
  const centre = 25 * clamp(1 - Math.abs(lateral) / MAX_LATERAL, 0, 1);
  // Gentlest arrivals are around 1.2 m/s sink; floaty or firm both lose marks.
  const sinkScore = 20 * clamp(1 - Math.abs(sink - 1.2) / 4.8, 0, 1);
  const align = 15 * (1 - headingErrDeg / 15);
  // Ideal touchdown speed ~40 m/s; fast arrivals roll long and score less.
  const speedScore = 10 * clamp(1 - Math.abs(plane.speed - 40) / 42, 0, 1);

  const score = Math.round(clamp(zone + centre + sinkScore + align + speedScore, 0, 100));
  const grade = score >= 85 ? 'GREASED' : score >= 65 ? 'GOOD' : score >= 45 ? 'FIRM' : 'ROUGH';
  const reason =
    grade === 'GREASED'
      ? 'A greased landing — the lanterns barely flickered.'
      : grade === 'GOOD'
        ? 'A good landing, mail intact.'
        : grade === 'FIRM'
          ? 'A firm arrival, but the mail survived.'
          : 'A rough landing — the parcels felt that one.';
  return { ok: true, score, grade, reason, ...base };
}

/**
 * glideDeviation(plane, runway) -> degrees above (+) or below (-) the 3°
 * glide path to the ideal touchdown point (250 m past the threshold).
 */
export function glideDeviation(plane, runway) {
  const { along } = runwayFrame(plane, runway);
  const distToAim = Math.max(1, GLIDE_AIM_ALONG - along);
  const angleDeg = (Math.atan2(plane.y - runway.elev, distToAim) * 180) / Math.PI;
  return angleDeg - GLIDE_ANGLE_DEG;
}

/**
 * papiState(devDeg) -> {state:'high'|'on'|'low', white, red} for a 4-lamp
 * PAPI: two white / two red means on the glide path.
 */
export function papiState(devDeg) {
  let white;
  if (devDeg >= 0.9) white = 4;
  else if (devDeg >= 0.3) white = 3;
  else if (devDeg >= -0.3) white = 2;
  else if (devDeg >= -0.9) white = 1;
  else white = 0;
  const state = white >= 3 ? 'high' : white <= 1 ? 'low' : 'on';
  return { state, white, red: 4 - white };
}
