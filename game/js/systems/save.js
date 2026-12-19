// save.js — persistent pilot record: stars, bests, totals, achievements. No DOM.
import { ROUTES } from '../data/routes.js';
import { AIRCRAFT } from '../data/aircraft.js';
import { ACHIEVEMENTS } from '../data/achievements.js';

export const SAVE_KEY = 'lanternwing-postal-save-v1';

/** freshSave() -> a blank Save record. */
export function freshSave() {
  return {
    stars: {},
    best: {},
    totals: { flights: 0, rings: 0, landings: 0, crashes: 0, score: 0 },
    grades: { GREASED: 0, GOOD: 0, FIRM: 0, ROUGH: 0 },
    achievements: [],
    aircraftId: AIRCRAFT.length ? AIRCRAFT[0].id : null,
    seedHistory: [],
    dailyBest: 0,
  };
}

function resolveStorage(storage) {
  if (storage) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch (err) {
    return null;
  }
}

/**
 * loadSave(storage?) -> Save. Reads from a localStorage-like object (or the
 * real localStorage), always returning a complete record: any missing or
 * corrupt fields fall back to fresh defaults. Never throws.
 */
export function loadSave(storage) {
  const save = freshSave();
  const store = resolveStorage(storage);
  if (!store) return save;
  try {
    const raw = store.getItem(SAVE_KEY);
    if (!raw) return save;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return save;
    if (data.stars && typeof data.stars === 'object') save.stars = data.stars;
    if (data.best && typeof data.best === 'object') save.best = data.best;
    if (data.totals && typeof data.totals === 'object') {
      for (const k of Object.keys(save.totals)) {
        if (typeof data.totals[k] === 'number') save.totals[k] = data.totals[k];
      }
    }
    if (data.grades && typeof data.grades === 'object') {
      for (const k of Object.keys(save.grades)) {
        if (typeof data.grades[k] === 'number') save.grades[k] = data.grades[k];
      }
    }
    if (Array.isArray(data.achievements)) save.achievements = data.achievements.slice();
    if (typeof data.aircraftId === 'string') save.aircraftId = data.aircraftId;
    if (Array.isArray(data.seedHistory)) save.seedHistory = data.seedHistory.slice(0, 20);
    if (typeof data.dailyBest === 'number') save.dailyBest = data.dailyBest;
    return save;
  } catch (err) {
    return freshSave();
  }
}

/** storeSave(save, storage?) -> true when written. Never throws. */
export function storeSave(save, storage) {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    store.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch (err) {
    return false;
  }
}

/** totalStars(save) -> stars earned across all contracts. */
export function totalStars(save) {
  let total = 0;
  for (const id of Object.keys(save.stars || {})) total += save.stars[id] || 0;
  return total;
}

/** isRouteUnlocked(save, route) -> star requirement met. */
export function isRouteUnlocked(save, route) {
  return totalStars(save) >= (route.unlockStars || 0);
}

/** unlockedRoutes(save) -> array of route objects currently flyable. */
export function unlockedRoutes(save) {
  return ROUTES.filter((route) => isRouteUnlocked(save, route));
}

/** isAircraftUnlocked(save, aircraft) -> star requirement met. */
export function isAircraftUnlocked(save, aircraft) {
  return totalStars(save) >= (aircraft.unlockStars || 0);
}

/** unlockedAircraft(save) -> array of aircraft objects currently available. */
export function unlockedAircraft(save) {
  return AIRCRAFT.filter((aircraft) => isAircraftUnlocked(save, aircraft));
}

// Achievement predicates, matched against each achievement's id/name/desc so
// the data table owns the wording while the logic lives here. Ordered from
// most to least specific; each achievement takes its first matching rule.
const ACHIEVEMENT_RULES = [
  { pattern: /50\s*rings|rings?\D*50/, test: (c) => c.save.totals.rings >= 50 },
  { pattern: /30\s*stars|thirty\s*stars/, test: (c) => c.stars >= 30 },
  { pattern: /10\s*landings|ten\s*landings/, test: (c) => c.save.totals.landings >= 10 },
  { pattern: /all\s*16|every\s*contract|all\s*contracts|16\s*contracts/, test: (c) => c.contractsCleared >= 16 },
  { pattern: /chapter\s*1|first\s*chapter|ch\.?\s*1\b/, test: (c) => c.chapter1Cleared >= 4 },
  { pattern: /combo/, test: (c) => c.bestCombo >= 8 },
  { pattern: /no[-\s]?miss|perfect|flawless|every\s*ring|all\s*rings/, test: (c) => c.landed && c.missed === 0 && c.passed > 0 },
  { pattern: /greas/, test: (c) => c.grade === 'GREASED' },
  { pattern: /daily/, test: (c) => c.landed && c.isDaily },
  { pattern: /free/, test: (c) => c.landed && c.isFree && c.totalScore >= 3000 },
  { pattern: /night|moonlit/, test: (c) => c.landed && (c.route.palette === 'night' || c.route.weather === 'moonlit') },
  { pattern: /storm|squall/, test: (c) => c.landed && (c.route.palette === 'storm' || c.route.weather === 'squall') },
  { pattern: /3\s*stars|three\s*stars|three-star/, test: (c) => c.starsEarned >= 3 },
  { pattern: /aircraft|fleet|hangar/, test: (c) => unlockedAircraft(c.save).length >= AIRCRAFT.length },
  { pattern: /first\s*ring|ring\s*one|thread/, test: (c) => c.passed >= 1 || c.save.totals.rings >= 1 },
  { pattern: /first\s*landing|land\s*one|touchdown/, test: (c) => c.save.totals.landings >= 1 },
];

/**
 * recordResult(save, state) -> {newAchievements:[ids]}
 *
 * Folds a finished flight (state.result set, phase 'done' or 'crash') into
 * the save: totals, grade tally, per-route stars/best for contracts, daily
 * best, seed history, then evaluates achievement predicates. Mutates save;
 * call once per finished flight, then storeSave.
 */
export function recordResult(save, state) {
  const result = state && state.result;
  if (!result) return { newAchievements: [] };
  const route = state.route || {};
  const landed = state.phase === 'done';
  const passed = state.rings.filter((r) => r.passed).length;
  const missed = state.rings.filter((r) => r.missed).length;
  const totalScore = result.totalScore || 0;

  save.totals.flights += 1;
  save.totals.rings += passed;
  save.totals.score += totalScore;
  if (landed) {
    save.totals.landings += 1;
    if (save.grades[result.grade] != null) save.grades[result.grade] += 1;
  } else {
    save.totals.crashes += 1;
  }

  const isContract = ROUTES.some((r) => r.id === route.id);
  const isDaily = /daily/.test(String(route.id || ''));
  const isFree = /free/.test(String(route.id || ''));

  if (landed && isContract) {
    const prevStars = save.stars[route.id] || 0;
    if (result.stars > prevStars) save.stars[route.id] = result.stars;
  }
  if (landed && route.id) {
    const prevBest = save.best[route.id];
    if (!prevBest || totalScore > prevBest.score) {
      save.best[route.id] = { score: totalScore, time: Math.round(state.time), grade: result.grade };
    }
  }
  if (landed && isDaily && totalScore > (save.dailyBest || 0)) save.dailyBest = totalScore;
  if (route.seed && (isDaily || isFree)) {
    save.seedHistory = [route.seed, ...save.seedHistory.filter((s) => s !== route.seed)].slice(0, 20);
  }

  const ctx = {
    save,
    route,
    landed,
    passed,
    missed,
    bestCombo: state.bestCombo || 0,
    grade: result.grade,
    totalScore,
    starsEarned: result.stars || 0,
    stars: totalStars(save),
    isDaily,
    isFree,
    contractsCleared: ROUTES.filter((r) => (save.stars[r.id] || 0) > 0).length,
    chapter1Cleared: ROUTES.filter((r) => r.chapter === 1 && (save.stars[r.id] || 0) > 0).length,
  };

  const newAchievements = [];
  for (const achievement of ACHIEVEMENTS) {
    if (save.achievements.includes(achievement.id)) continue;
    const haystack = `${achievement.id} ${achievement.name} ${achievement.desc}`.toLowerCase();
    const rule = ACHIEVEMENT_RULES.find((r) => r.pattern.test(haystack));
    if (rule && rule.test(ctx)) {
      save.achievements.push(achievement.id);
      newAchievements.push(achievement.id);
    }
  }
  return { newAchievements };
}
