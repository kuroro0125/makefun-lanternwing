// main.js — boot, fixed-timestep loop, screen state machine, save wiring, ?shot= / ?selftest= staging.
import { W, H, makeCamera, roundRect } from './render/project.js';
import { drawMinimap } from './ui/minimap.js';
import { drawSky } from './render/sky.js';
import { drawTerrain, terrainH } from './render/terrain-view.js';
import { drawPlane } from './render/plane-view.js';
import { drawRings } from './render/rings-view.js';
import { drawRunway } from './render/runway-view.js';
import { drawParticles, spawnRingBurst } from './render/particles.js';
import { drawHud, objectiveOf } from './ui/hud.js';
import {
  drawTitle, drawMap, drawBrief, drawPaused, drawDone, drawCrash, drawLog, drawHelp,
  drawSelftest, titleButtons, mapButtons, briefButtons, pausedButtons, doneButtons,
  crashButtons, backButton, routes, aircraftList, totalStars,
} from './ui/screens.js';
import { InputHandler } from './ui/input.js';
import { AudioEngine } from './ui/audio.js';
import * as Engine from './systems/engine.js';
import * as Autopilot from './systems/autopilot.js';
import * as SaveSys from './systems/save.js';
import * as Routes from './data/routes.js';
import * as Selftest from './systems/selftest.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
document.getElementById('fallback')?.remove();

function fitCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
}
fitCanvas();
window.addEventListener('resize', fitCanvas);

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const selftestMode = params.get('selftest') === '1';

let save = loadSaveSafe();
const ui = { selected: 0, routeIdx: 0, aircraftIdx: 0, hasNext: false, nextLabel: 'Next contract →', newAchievements: [] };
{
  const idx = aircraftList().findIndex(a => a.id === save.aircraftId);
  if (idx >= 0) ui.aircraftIdx = idx;
}
let mode = 'title';           // title|map|brief|fly|paused|chart|done|crash|log|help|selftest
let briefReturn = 'map';
let logReturn = 'title';
let currentRoute = routes()[0] || null;
let game = null;
let recorded = false;
let eventsSeen = 0;
let selftestResults = null;
let crashDelayUntil = 0;   // brief shake/fade before the crash panel
const audio = new AudioEngine();

function loadSaveSafe() {
  try { if (typeof SaveSys.loadSave === 'function') return SaveSys.loadSave(); } catch { /* fresh below */ }
  return { stars: {}, best: {}, totals: { flights: 0, rings: 0, landings: 0, crashes: 0, score: 0 },
    grades: { GREASED: 0, GOOD: 0, FIRM: 0, ROUGH: 0 }, achievements: [], aircraftId: null,
    seedHistory: [], dailyBest: null };
}
const aircraft = () => aircraftList()[ui.aircraftIdx] || aircraftList()[0];
const aircraftUnlocked = () => totalStars(save) >= (aircraft()?.unlockStars || 0);

function newGame(route, attract = false) {
  game = Engine.createGame(route, aircraft(), { attract });
  currentRoute = route;
  recorded = false;
  eventsSeen = 0;
  ui.newAchievements = [];
  return game;
}
function attractRoute() {
  return routes().find(r => r.palette === 'dusk') || routes()[4] || routes()[0];
}
newGame(attractRoute(), true);

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function dailyRouteObj() {
  return typeof Routes.dailyRoute === 'function' ? Routes.dailyRoute(todayStr()) : routes()[0];
}
function freeRouteObj() {
  const seed = `free-${todayStr()}-${(save.totals?.flights || 0) + 1}`;
  return typeof Routes.freeRoute === 'function' ? Routes.freeRoute(seed) : routes()[0];
}

function openBrief(route, from) {
  currentRoute = route;
  briefReturn = from;
  ui.selected = 0;
  mode = 'brief';
}
function startFlight(route) {
  if (!aircraftUnlocked()) { mode = 'map'; return; }
  audio.ensure();
  newGame(route, false);
  mode = 'fly';
}
function nextRoute() {
  const list = routes();
  const i = list.findIndex(r => r.id === currentRoute?.id);
  if (i < 0 || i + 1 >= list.length) return null;
  const nxt = list[i + 1];
  return totalStars(save) >= (nxt.unlockStars || 0) ? nxt : null;
}
function refreshDoneUi() {
  const nxt = nextRoute();
  ui.hasNext = !!nxt;
  ui.nextLabel = nxt ? `Next: ${nxt.name} →` : 'No next contract';
}

// ---------- actions ----------
function activate(id) {
  audio.ensure(); audio.click();
  if (mode === 'title') {
    if (id === 'contracts') { mode = 'map'; }
    else if (id === 'daily') openBrief(dailyRouteObj(), 'title');
    else if (id === 'free') openBrief(freeRouteObj(), 'title');
    else if (id === 'log') { logReturn = 'title'; ui.selected = 0; mode = 'log'; }
    else if (id === 'help') { logReturn = 'title'; ui.selected = 0; mode = 'help'; }
  } else if (mode === 'map') {
    if (id.startsWith('route:')) {
      const i = routes().findIndex(r => 'route:' + r.id === id);
      if (i >= 0) {
        ui.routeIdx = i;
        const r = routes()[i];
        if (totalStars(save) >= (r.unlockStars || 0)) openBrief(r, 'map');
      }
    } else if (id === 'aircraft-prev' || id === 'aircraft-next') {
      const n = aircraftList().length || 1;
      ui.aircraftIdx = (ui.aircraftIdx + (id === 'aircraft-next' ? 1 : -1) + n) % n;
      if (aircraftUnlocked()) { save.aircraftId = aircraft().id; storeSaveSafe(); }
    } else if (id === 'daily') openBrief(dailyRouteObj(), 'map');
    else if (id === 'free') openBrief(freeRouteObj(), 'map');
    else if (id === 'back') { mode = 'title'; ui.selected = 0; }
  } else if (mode === 'brief') {
    if (id === 'start') startFlight(currentRoute);
    else if (id === 'back') mode = briefReturn;
  } else if (mode === 'paused') {
    if (id === 'resume') mode = 'fly';
    else if (id === 'retry') startFlight(currentRoute);
    else if (id === 'map') mode = 'map';
    else if (id === 'title') { newGame(attractRoute(), true); mode = 'title'; ui.selected = 0; }
  } else if (mode === 'done') {
    if (id === 'next' && ui.hasNext) { const nxt = nextRoute(); if (nxt) openBrief(nxt, 'map'); }
    else if (id === 'retry') startFlight(currentRoute);
    else if (id === 'map') mode = 'map';
  } else if (mode === 'crash') {
    if (id === 'retry') startFlight(currentRoute);
    else if (id === 'map') mode = 'map';
  } else if (mode === 'log' || mode === 'help') {
    if (id === 'back') mode = logReturn;
  }
}
function storeSaveSafe() {
  try { if (typeof SaveSys.storeSave === 'function') SaveSys.storeSave(save); } catch { /* save is best-effort */ }
}

const input = new InputHandler(canvas, (action, payload) => {
  if (action === 'pointer-down') { audio.ensure(); return; }
  if (action === 'mute') { audio.ensure(); audio.toggleMute(); return; }
  if (action === 'click') {
    const btns = buttonsForMode();
    const hit = btns.find(b => payload.x >= b.x && payload.x <= b.x + b.w &&
      payload.y >= b.y && payload.y <= b.y + b.h);
    if (hit && !hit.disabled) activate(hit.id);
    else if (hit?.id?.startsWith('route:')) activate(hit.id); // select locked route to view it
    return;
  }
  handleKeyAction(action);
});

function buttonsForMode() {
  switch (mode) {
    case 'title': return titleButtons();
    case 'map': return mapButtons(save);
    case 'brief': return briefButtons();
    case 'paused': return pausedButtons();
    case 'done': return doneButtons(ui);
    case 'crash': return crashButtons();
    case 'log': case 'help': return backButton();
    default: return [];
  }
}
function handleKeyAction(action) {
  const confirm = action === 'confirm' || (action === 'confirm-space' && mode !== 'fly');
  if (mode === 'fly') {
    if (action === 'pause' || action === 'back') { mode = 'paused'; ui.selected = 0; }
    else if (action === 'map') mode = 'chart'; // paused chart overlay; run stays intact
    return;
  }
  if (mode === 'chart') {
    if (action === 'map' || action === 'back' || action === 'pause' || confirm) mode = 'fly';
    return;
  }
  if (mode === 'paused' && action === 'map') { mode = 'chart'; return; }
  if (mode === 'map') {
    const n = routes().length;
    if (action === 'nav-up') ui.routeIdx = Math.max(0, ui.routeIdx - 1);
    else if (action === 'nav-down') ui.routeIdx = Math.min(n - 1, ui.routeIdx + 1);
    else if (action === 'nav-left') ui.routeIdx = Math.max(0, ui.routeIdx - 4);
    else if (action === 'nav-right') ui.routeIdx = Math.min(n - 1, ui.routeIdx + 4);
    else if (confirm) { const r = routes()[ui.routeIdx]; if (r) activate('route:' + r.id); }
    else if (action === 'back') activate('back');
    return;
  }
  const btns = buttonsForMode();
  if (!btns.length) return;
  const stepSel = dir => {
    for (let k = 0; k < btns.length; k++) {
      ui.selected = (ui.selected + dir + btns.length) % btns.length;
      if (!btns[ui.selected].disabled) break;
    }
  };
  if (action === 'nav-up' || action === 'nav-left') stepSel(-1);
  else if (action === 'nav-down' || action === 'nav-right' || action === 'nav-next') stepSel(1);
  else if (confirm) { const b = btns[ui.selected]; if (b && !b.disabled) activate(b.id); }
  else if (action === 'back') {
    if (mode === 'paused') mode = 'fly';
    else if (mode === 'brief') mode = briefReturn;
    else if (mode === 'log' || mode === 'help') mode = logReturn;
    else if (mode === 'done' || mode === 'crash') mode = 'map';
  } else if (action === 'pause' && mode === 'paused') mode = 'fly';
  else if (action === 'retry' && (mode === 'done' || mode === 'crash' || mode === 'paused')) activate('retry');
  else if (action === 'next' && mode === 'done') activate('next');
  else if (action === 'map' && (mode === 'done' || mode === 'crash')) activate('map');
}

// ---------- simulation ----------
function processEvents() {
  const evs = game.events || [];
  for (; eventsSeen < evs.length; eventsSeen++) {
    const kind = String(evs[eventsSeen].kind || '');
    if (/ring|pass/.test(kind) && !/miss/.test(kind)) audio.chime(game.combo || 0);
    else if (/miss/.test(kind)) audio.miss();
  }
}
function recordOnce(store = true) {
  if (recorded) return;
  recorded = true;
  try {
    if (typeof SaveSys.recordResult === 'function') {
      const out = SaveSys.recordResult(save, game);
      ui.newAchievements = out?.newAchievements || [];
    }
  } catch { /* recording best-effort */ }
  if (store) storeSaveSafe();
}
function finishFlightIfNeeded() {
  if (mode !== 'fly') return;
  if (game.phase !== 'done' && game.phase !== 'crash') return;
  if (game.phase === 'crash' && !shot) {
    // Hold on the wreck for a beat: shake + red fade, then the panel.
    if (!crashDelayUntil) {
      crashDelayUntil = performance.now() + 950;
      game.shake = 1;
      audio.crash();
      return;
    }
    if (performance.now() < crashDelayUntil) {
      game.shake = Math.max(0, (crashDelayUntil - performance.now()) / 950);
      return;
    }
    crashDelayUntil = 0;
  }
  mode = game.phase;
  recordOnce();          // stars first, so a first clear unlocks the next contract
  refreshDoneUi();
  // Default selection lands on an enabled button (Next if open, else Fly again).
  ui.selected = game.phase === 'done' ? (ui.hasNext ? 0 : 1) : 0;
  if (game.phase === 'done') audio.thud((game.result?.landingScore ?? 100) < 45);
}
const autopilot = () => (typeof Autopilot.autopilotInput === 'function'
  ? Autopilot.autopilotInput(game) : { pitch: 0, turn: 0, throttleDelta: 0, boost: false });

function stepSim(dt) {
  if (shot && mode === 'fly') return;   // staged cover frames stay composed
  if (mode === 'title') {
    Engine.stepGame(game, autopilot(), dt);
    if (game.phase === 'done' || game.phase === 'crash') newGame(attractRoute(), true);
  } else if (mode === 'fly') {
    const inp = shot && shot !== 'crash' ? autopilot() : input.sample();
    if (inp.boost) inp.throttleDelta = 1;
    if (game.phase === 'fly' || !crashDelayUntil) Engine.stepGame(game, inp, dt);
    processEvents();
    if (game.plane.stalled) audio.stallBeep(performance.now() / 1000);
    finishFlightIfNeeded();
  }
}

// ---------- ?shot= staging (real game driven into staged states) ----------
function stepAuto(maxSteps, until) {
  for (let i = 0; i < maxSteps; i++) {
    Engine.stepGame(game, autopilot(), 1 / 60);
    if (until && until(i)) return true;
    if (game.phase === 'done' || game.phase === 'crash') return false;
  }
  return false;
}
function demoSave() {
  const demo = loadSaveSafe();
  if (totalStars(demo) >= 12) return demo;
  routes().slice(0, 9).forEach((r, i) => {
    demo.stars[r.id] = i < 5 ? 3 : 2;
    demo.best[r.id] = { score: 900 + i * 160, time: 80 + i * 6, grade: i % 3 ? 'GOOD' : 'GREASED' };
  });
  demo.totals = { flights: 21, rings: 132, landings: 14, crashes: 3, score: 18450 };
  demo.grades = { GREASED: 5, GOOD: 6, FIRM: 2, ROUGH: 1 };
  demo.achievements = ['first-ring', 'first-landing', 'greased', 'rings-50', 'chapter-1', 'combo-8', 'three-stars', 'landings-10']
    .filter(id => true);
  demo.seedHistory = ['dusk-417', 'free-2026-12-18-3', 'harbor-lights'];
  demo.dailyBest = { score: 1420 };
  return demo;
}
function stageShot(name) {
  if (name === 'title') {
    newGame(attractRoute(), true);
    stepAuto(60 * 7);
    mode = 'title';
  } else if (name === 'play' || name === 'dusk') {
    // Cover frame: dusk, banked turn just after threading a ring (sparks +
    // floating score in frame), next ring ahead unobstructed, score > 0.
    // Search candidate dusk routes frame-by-frame; keep the best composition.
    const candidates = routes().filter(r => r.palette === 'dusk');
    const pool = candidates.length ? candidates : [attractRoute()];
    let best = null;
    for (const route of pool) {
      newGame(route, false);
      let lastRing = 0;
      for (let i = 0; i < 60 * 150 && game.phase === 'fly'; i++) {
        Engine.stepGame(game, autopilot(), 1 / 60);
        if (game.ringIndex > lastRing) {
          lastRing = game.ringIndex;
          if (game.score <= 0 || game.ringIndex < 2 || game.ringIndex >= game.rings.length) continue;
          // Let the burst bloom for ~0.35 s, then judge the composition.
          for (let k = 0; k < 21 && game.phase === 'fly'; k++) Engine.stepGame(game, autopilot(), 1 / 60);
          const obj = objectiveOf(game);
          const roll = Math.abs(game.plane.roll);
          let score = 0;
          score -= Math.abs(obj.dist - 340) / 14;              // next ring mid-frame size
          score -= Math.abs(obj.relDeg) * 1.6;                 // ring near centre
          score -= Math.abs(roll - 0.38) * 90;                 // clearly banked, not knife-edge
          score += Math.min(game.combo, 6) * 2;
          if (obj.dist < 200 || obj.dist > 620 || Math.abs(obj.relDeg) > 30) score -= 200;
          if (!best || score > best.score) {
            best = { score, snap: structuredClone(game), route,
              passed: structuredClone(game.rings[game.ringIndex - 1]),
              gained: (game.events.filter(e => e.kind === 'ring').pop()?.text || '')
                .match(/\+\d+/)?.[0] || '' };
          }
        }
      }
      if (best && best.score > -12) break;
    }
    if (best) {
      game = best.snap; currentRoute = best.route;
      eventsSeen = game.events.length;
      spawnRingBurst(game, best.passed, best.gained, 0.35);
    } else {
      newGame(pool[0], false);
      stepAuto(60 * 90, () => game.score > 0 && game.ringIndex >= 2);
    }
    mode = 'fly';
  } else if (name === 'landing') {
    // Fly the route for real (score/combo earned), then stage the plane on a
    // stabilised final: ~540 m out, on centreline, on the 3° glide (PAPI 2/2),
    // approach speed and sink sane, runway clearly ahead.
    const pool = [...routes().filter(r => r.palette === 'dusk'), ...routes().slice(0, 3)];
    let staged = false;
    for (const route of pool) {
      newGame(route, false);
      stepAuto(60 * 300, () => game.ringIndex >= game.rings.length);
      if (game.phase !== 'fly' || game.score <= 0) continue;
      const rw = game.runway;
      const d = { x: Math.sin(rw.heading), z: -Math.cos(rw.heading) };
      // Approach corridor should be low ground/water, not a hillside.
      let corridorMax = -99;
      for (let a = -560; a <= 0; a += 70)
        corridorMax = Math.max(corridorMax,
          terrainH(game.terrainSeed ?? 1, rw.x + d.x * a, rw.z + d.z * a));
      if (corridorMax > 34) continue;
      const out = 455;
      game.plane.x = rw.x - d.x * out;
      game.plane.z = rw.z - d.z * out;
      game.plane.y = (rw.elev ?? 12) + Math.tan(3 * Math.PI / 180) * (out + 250);
      game.plane.heading = rw.heading;
      game.plane.pitch = -0.045;
      game.plane.roll = 0.03;
      game.plane.speed = 52;
      game.plane.throttle = 0.42;
      game.plane.vy = -2.7;
      game.plane.stalled = false;
      game.message = ''; game.messageT = 0;
      eventsSeen = game.events.length;
      staged = true;
      break;
    }
    if (!staged) {
      newGame(routes()[2] || routes()[0], false);
      stepAuto(60 * 240, () =>
        game.ringIndex >= (game.rings?.length || 0) && objectiveOf(game).dist < 1050);
    }
    mode = game.phase === 'done' ? 'done' : 'fly';
    if (mode === 'done') {
      save = structuredClone(save); recordOnce(false);
      refreshDoneUi(); ui.selected = ui.hasNext ? 0 : 1;
    }
  } else if (name === 'map') {
    save = demoSave(); ui.routeIdx = 5; mode = 'map';
  } else if (name === 'log') {
    save = demoSave(); mode = 'log';
  } else if (name === 'win') {
    for (const route of [routes()[0], routes()[1], routes()[2]].filter(Boolean)) {
      newGame(route, false);
      stepAuto(60 * 300, () => game.phase === 'done');
      if (game.phase === 'done' && game.score > 0) break;
    }
    mode = 'done';
    save = structuredClone(save); recordOnce(false); // staged clear earns its stars
    refreshDoneUi();
    ui.selected = ui.hasNext ? 0 : 1;
  } else if (name === 'crash') {
    newGame(routes()[0], false);
    stepAuto(60 * 12, () => game.ringIndex >= 1);
    game.plane.pitch = -0.5;
    for (let i = 0; i < 60 * 25 && game.phase !== 'crash' && game.phase !== 'done'; i++) {
      Engine.stepGame(game, { pitch: -1, turn: 0.4, throttleDelta: -1, boost: false }, 1 / 60);
    }
    if (game.phase !== 'crash') { // staged final state fallback
      game.phase = 'crash';
      game.result = { grade: null, landingScore: 0, totalScore: Math.round(game.score),
        stars: 0, reason: 'Terrain impact — the hillside arrived first.' };
    }
    mode = 'crash';
  }
}
if (selftestMode) {
  try {
    selftestResults = typeof Selftest.runSelfTests === 'function' ? Selftest.runSelfTests() : [];
  } catch (err) {
    selftestResults = [{ name: 'runSelfTests threw', ok: false, detail: String(err?.message || err) }];
  }
  const pass = selftestResults.filter(r => r.ok).length;
  window.__selftest = { pass, fail: selftestResults.length - pass, results: selftestResults };
  document.title = `selftest ${pass}/${selftestResults.length}`;
  mode = 'selftest';
} else if (shot) {
  try { stageShot(shot); } catch (err) { console.error('shot staging', err); }
}
window.__lanternwing = { getState: () => game, getMode: () => mode, getSave: () => save };

// ---------- render ----------
function drawWorld(t, withHud) {
  // On final approach (or skimming low) tilt the chase camera down so the
  // runway strip reads as a strip, not a sliver on the horizon.
  const aglNow = Math.max(0, game.plane.y -
    Math.max(terrainH(game.terrainSeed ?? 1, game.plane.x, game.plane.z), 0));
  const onFinal = game.ringIndex >= (game.rings?.length || 0);
  const camOpts = onFinal && aglNow < 150
    ? { pitchBias: -0.10, cy: 345, back: 50, up: 20, focal: 840 }
    : aglNow < 55 ? { pitchBias: -0.07, cy: 306 } : {};
  const cam = makeCamera(game.plane, camOpts);
  drawSky(ctx, game, cam, t);
  drawTerrain(ctx, game, cam, t, { hideLandmarkLabels: mode === 'title' });
  drawRunway(ctx, game, cam, t);
  drawRings(ctx, game, cam, t);
  const agl = Math.max(0, game.plane.y - Math.max(terrainH(game.terrainSeed ?? 1, game.plane.x, game.plane.z), 0));
  drawPlane(ctx, game, t, { agl });
  drawParticles(ctx, game, cam, shot && mode === 'fly' ? 0 : t, agl); // frozen burst in staged shots
  if (crashDelayUntil && mode === 'fly') {
    const k = 1 - Math.max(0, crashDelayUntil - performance.now()) / 950;
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.24, W / 2, H / 2, H * 0.78);
    vg.addColorStop(0, 'rgba(120,20,16,0)');
    vg.addColorStop(1, `rgba(120,20,16,${(0.55 * k).toFixed(3)})`);
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }
  if (withHud) drawHud(ctx, game, cam, t, { touch: input.touch });
}
function draw(t) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (mode === 'selftest') { drawSelftest(ctx, selftestResults || []); return; }
  if (mode === 'chart') { drawWorld(t, false); drawChartOverlay(); return; }
  if (mode === 'map') { drawWorld(t, false); drawMap(ctx, save, ui, t); return; }
  if (mode === 'log') { drawWorld(t, false); drawLog(ctx, save, ui, t); return; }
  if (mode === 'help') { drawWorld(t, false); drawHelp(ctx, ui, t); return; }
  drawWorld(t, mode === 'fly' || mode === 'paused');
  if (mode === 'title') drawTitle(ctx, game, save, ui, t);
  else if (mode === 'brief') drawBrief(ctx, currentRoute, aircraft(), save, ui, t);
  else if (mode === 'paused') drawPaused(ctx, ui, t);
  else if (mode === 'done') drawDone(ctx, game, save, ui, t);
  else if (mode === 'crash') drawCrash(ctx, game, ui, t);
}

function drawChartOverlay() {
  ctx.fillStyle = 'rgba(10,8,32,0.66)'; ctx.fillRect(0, 0, W, H);
  drawMinimap(ctx, game, W / 2 - 400, 72, 800, 520);
  const hint = '⏸ Paused — M / Esc / Enter to resume flight';
  ctx.font = '700 17px Georgia, serif';
  const hw = ctx.measureText(hint).width + 44;
  roundRect(ctx, W / 2 - hw / 2, 612, hw, 40, 20);
  ctx.fillStyle = 'rgba(16,20,46,0.9)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,130,0.6)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = '#ffe9c4'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(hint, W / 2, 633);
}
let last = performance.now();
let acc = 0;
let tGlobal = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  tGlobal += dt;
  acc += dt;
  const step = 1 / 60;
  let guard = 0;
  while (acc >= step && guard < 6) { stepSim(step); acc -= step; guard++; }
  if (guard >= 6) acc = 0;
  audio.setFlight(game.plane.speed, game.plane.throttle, mode === 'fly' || mode === 'title');
  draw(tGlobal);
}
requestAnimationFrame(frame);
