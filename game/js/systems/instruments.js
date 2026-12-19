// instruments.js — pure maths behind the HUD: compass, bearings, formatting. No DOM.

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/** Normalize degrees into [0, 360). */
export function normDeg(deg) {
  return ((deg % 360) + 360) % 360;
}

/** relBearing(headingDeg, targetDeg) -> signed -180..180 (positive = right). */
export function relBearing(headingDeg, targetDeg) {
  return ((targetDeg - headingDeg + 540) % 360) - 180;
}

/**
 * bearingTo(from, to) -> compass bearing in degrees from one {x,z} point to
 * another (0 = north/-z, clockwise, matching the flight model).
 */
export function bearingTo(from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  return normDeg((Math.atan2(dx, -dz) * 180) / Math.PI);
}

/**
 * compassTicks(headingDeg) -> [{deg, label, rel}] for a compass tape:
 * ticks every 15° within ±75° of the current heading. rel is the signed
 * offset from centre (positive = right). Cardinal/intercardinal ticks get
 * letter labels, the rest show their degrees.
 */
export function compassTicks(headingDeg) {
  const ticks = [];
  const centre = Math.round(headingDeg / 15) * 15;
  for (let offset = -75; offset <= 75; offset += 15) {
    const deg = normDeg(centre + offset);
    const label = deg % 45 === 0 ? CARDINALS[deg / 45] : String(deg);
    ticks.push({ deg, label, rel: relBearing(headingDeg, deg) });
  }
  return ticks;
}

/**
 * horizonShift(pitchDeg, pxPerDeg) -> pixel offset of the horizon line in
 * an artificial horizon / chase view. Screen y grows downward, so pitching
 * up (+pitchDeg) moves the horizon down (+pixels).
 */
export function horizonShift(pitchDeg, pxPerDeg) {
  return pitchDeg * pxPerDeg;
}

/** formatSpeed(speedMs) -> "223 km/h" style airspeed readout. */
export function formatSpeed(speedMs) {
  return `${Math.round(speedMs * 3.6)} km/h`;
}

/** formatAlt(metres) -> "214 m" altitude readout. */
export function formatAlt(metres) {
  return `${Math.round(metres)} m`;
}

/** formatHeading(deg) -> zero-padded three-digit heading, e.g. "047°". */
export function formatHeading(deg) {
  return `${String(Math.round(normDeg(deg)) % 360).padStart(3, '0')}°`;
}

/**
 * windArrow(wind, headingDeg) -> {relDeg, kmh, dirDeg}: how to draw the
 * wind arrow relative to the nose. dirDeg is the compass direction the
 * wind blows TOWARD; relDeg is that direction relative to heading
 * (0 = tailwind pushing you forward, ±180 = headwind).
 */
export function windArrow(wind, headingDeg) {
  const dirDeg = wind ? normDeg(wind.dirDeg || 0) : 0;
  return {
    relDeg: relBearing(headingDeg, dirDeg),
    kmh: wind ? Math.round(wind.kmh || 0) : 0,
    dirDeg,
  };
}
