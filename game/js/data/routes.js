// All 16 contracts plus chapter index and seeded daily/free routes.
import { ROUTES_A } from './routes-a.js';
import { ROUTES_B } from './routes-b.js';

export const ROUTES = [...ROUTES_A, ...ROUTES_B];
export const ROUTE_BY_ID = Object.fromEntries(ROUTES.map((r) => [r.id, r]));

export const CHAPTERS = [
  { n: 1, name: 'First Rounds', sub: 'Calm water, kind winds, the basics of the post', routeNs: [1, 2, 3, 4] },
  { n: 2, name: 'The Evening Post', sub: 'Dusk runs, harbour bells and the first real gusts', routeNs: [5, 6, 7, 8] },
  { n: 3, name: 'Storm Letters', sub: 'Rain, squalls and moonlit charts over dark channels', routeNs: [9, 10, 11, 12] },
  { n: 4, name: 'The Grand Circuit', sub: 'Night mail and aurora skies on the road home', routeNs: [13, 14, 15, 16] },
];

// Deterministic string hash (FNV-1a) so daily/free routes are stable.
function hashStr(s) {
  let h = 2166136261;
  const str = String(s);
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const PLACES = ['Emberwick', 'Gullrest', 'Tidemarket', 'Pale Shoal', 'Windmill Cay', 'Bellharbour', 'Shrine Isle', 'Longbridge', 'Murkfen', 'Cindervale', 'Starwatch', 'Breakwater', 'Nocturne', 'Aurora Point', 'Galehaven', 'Ferryman\'s Rest'];
const SKIES = [
  { palette: 'dawn', weather: 'clear' }, { palette: 'day', weather: 'breeze' },
  { palette: 'dusk', weather: 'haze' }, { palette: 'day', weather: 'gusts' },
  { palette: 'storm', weather: 'rain' }, { palette: 'night', weather: 'moonlit' },
  { palette: 'aurora', weather: 'aurora' }, { palette: 'dusk', weather: 'breeze' },
];

function seededRoute(id, name, seed, brief) {
  const h = hashStr(seed);
  const rings = 8 + (h % 4); // 8..11
  const sky = SKIES[(h >>> 5) % SKIES.length];
  const from = PLACES[h % PLACES.length];
  let to = PLACES[(h >>> 9) % PLACES.length];
  if (to === from) to = PLACES[(h % PLACES.length + 1) % PLACES.length];
  return {
    id, n: 0, chapter: 0, name, from, to, seed,
    rings,
    deltaMax: 0.85 + ((h >>> 13) % 31) / 100, // 0.85..1.15
    legMin: 420 + ((h >>> 18) % 3) * 15, // 420/435/450
    radiusFrom: 32, radiusTo: 23,
    windKmh: (h >>> 21) % 19, // 0..18
    windDirDeg: (h >>> 3) % 360,
    palette: sky.palette, weather: sky.weather,
    parTime: rings * 12 + 35,
    targetScore: rings * 230,
    landing: true, brief, unlockStars: 0,
  };
}

export function dailyRoute(dateStr) {
  const d = String(dateStr);
  return seededRoute('daily-' + d, 'Daily Post ' + d, 'daily:' + d,
    'Today\'s seeded contract, the same for every pilot. One sky, one set of rings, bragging rights until midnight.');
}

export function freeRoute(seedStr) {
  const s = String(seedStr || 'free-flight');
  return seededRoute('free-' + s, 'Free Flight: ' + s, 'free:' + s,
    'An open contract from your own seed. Same seed, same sky — share it and race a friend\'s score.');
}
