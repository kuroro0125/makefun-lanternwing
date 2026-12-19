// screens.js — title (over live attract flight), contract map, brief, pause, done, crash, flight log, help.
import { W, H, clamp, roundRect } from '../render/project.js';
import * as Routes from '../data/routes.js';
import * as AircraftData from '../data/aircraft.js';
import * as WeatherData from '../data/weather.js';
import * as AchData from '../data/achievements.js';
import * as Lines from '../data/lines.js';
import * as Ranks from '../data/ranks.js';
import * as SaveSys from '../systems/save.js';

const INK = '#fff3d6', AMBER = '#ffcf7d', DIM = 'rgba(255,240,214,0.72)';
export const routes = () => Routes.ROUTES || [];
export const aircraftList = () => AircraftData.AIRCRAFT || [];
export function totalStars(save) {
  try { if (typeof SaveSys.totalStars === 'function') return SaveSys.totalStars(save); } catch { /* fallback */ }
  return Object.values(save?.stars || {}).reduce((a, b) => a + (b || 0), 0);
}
export function rankTitle(save) {
  const stars = totalStars(save);
  const ranks = [...(Ranks.RANKS || [])].sort((a, b) => a.minStars - b.minStars);
  let cur = ranks[0]?.title || 'Apprentice Postie';
  for (const r of ranks) if (stars >= r.minStars) cur = r.title;
  return cur;
}
const weatherOf = route => (WeatherData.WEATHER_BY_ID || {})[route?.weather] || { name: route?.weather || 'Clear', glyph: '☀', desc: '' };
const fmtTime = s => `${Math.floor((s || 0) / 60)}:${String(Math.floor((s || 0) % 60)).padStart(2, '0')}`;

function text(ctx, s, x, y, size = 16, col = INK, align = 'left', weight = 600, font = 'Georgia, serif') {
  ctx.fillStyle = col;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(String(s ?? ''), x, y);
}
function fit(ctx, s, maxW, size, weight = 600) {
  ctx.font = `${weight} ${size}px Georgia, serif`;
  let out = String(s ?? '');
  if (ctx.measureText(out).width <= maxW) return out;
  while (out.length > 1 && ctx.measureText(out + '…').width > maxW) out = out.slice(0, -1);
  return out + '…';
}
function wrap(ctx, s, x, y, maxW, size = 16, col = INK, lh = 23, align = 'left', weight = 500) {
  ctx.font = `${weight} ${size}px Georgia, serif`;
  const words = String(s || '').split(/\s+/);
  let line = '', yy = y;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxW && line) {
      text(ctx, line, x, yy, size, col, align, weight); yy += lh; line = word;
    } else line = test;
  }
  if (line) { text(ctx, line, x, yy, size, col, align, weight); yy += lh; }
  return yy;
}
function card(ctx, x, y, w, h, fill = 'rgba(18,16,48,0.86)') {
  roundRect(ctx, x, y, w, h, 18);
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,130,0.65)'; ctx.lineWidth = 2; ctx.stroke();
  roundRect(ctx, x + 7, y + 7, w - 14, h - 14, 13);
  ctx.strokeStyle = 'rgba(255,205,130,0.22)'; ctx.lineWidth = 1.2; ctx.stroke();
}
function button(ctx, b, selected, t = 0) {
  ctx.save();
  if (b.disabled) ctx.globalAlpha = 0.45;
  roundRect(ctx, b.x, b.y, b.w, b.h, 13);
  const g = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
  if (selected) { g.addColorStop(0, 'rgba(255,190,90,0.96)'); g.addColorStop(1, 'rgba(230,130,60,0.96)'); }
  else { g.addColorStop(0, 'rgba(44,38,86,0.92)'); g.addColorStop(1, 'rgba(26,22,60,0.92)'); }
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = selected ? '#ffe9b0' : 'rgba(255,205,130,0.55)';
  ctx.lineWidth = selected ? 2.6 : 1.6; ctx.stroke();
  if (selected) {
    const bob = Math.sin(t * 5) * 3;
    text(ctx, '✈', b.x + 24 + bob, b.y + b.h / 2, 19, '#4a2a10', 'center', 700);
  }
  text(ctx, b.label, b.x + b.w / 2 + (selected ? 12 : 0), b.y + b.h / 2,
    b.fontSize || 19, selected ? '#3a2410' : INK, 'center', 700);
  if (b.sub) text(ctx, b.sub, b.x + b.w / 2, b.y + b.h - 13, 11.5, selected ? 'rgba(58,36,16,0.8)' : DIM, 'center', 600);
  ctx.restore();
}
export function starsRow(ctx, n, x, y, size = 20, align = 'left') {
  for (let i = 0; i < 3; i++) {
    const sx = align === 'center' ? x + (i - 1) * (size + 8) : x + i * (size + 5);
    text(ctx, i < n ? '★' : '☆', sx, y, size, i < n ? '#ffcf5c' : 'rgba(255,240,214,0.4)', 'center', 700);
  }
}

// ---------- button layouts (shared by drawing + main click handling) ----------
export const titleButtons = () => [
  { id: 'contracts', label: '✉  Fly contracts', x: 84, y: 336, w: 356, h: 54 },
  { id: 'daily', label: '☀  Daily route', x: 84, y: 400, w: 356, h: 54 },
  { id: 'free', label: '🕊  Free flight', x: 84, y: 464, w: 356, h: 54 },
  { id: 'log', label: '📖  Flight log', x: 84, y: 528, w: 356, h: 54 },
  { id: 'help', label: '❓  How to fly', x: 84, y: 592, w: 356, h: 54 },
];
export function mapButtons(save) {
  const stars = totalStars(save);
  const btns = [];
  routes().forEach((r, i) => {
    const col = (r.chapter || Math.floor(i / 4) + 1) - 1;
    const row = i % 4;
    btns.push({
      id: 'route:' + r.id, route: r, index: i,
      x: 36 + col * 304, y: 158 + row * 104, w: 292, h: 94,
      disabled: stars < (r.unlockStars || 0),
    });
  });
  btns.push(
    { id: 'aircraft-prev', label: '◀', x: 36, y: 592, w: 52, h: 58 },
    { id: 'aircraft-next', label: '▶', x: 452, y: 592, w: 52, h: 58 },
    { id: 'daily', label: '☀ Daily', x: 536, y: 592, w: 190, h: 58 },
    { id: 'free', label: '🕊 Free flight', x: 742, y: 592, w: 210, h: 58 },
    { id: 'back', label: '← Title', x: 968, y: 592, w: 170, h: 58 },
  );
  return btns;
}
export const briefButtons = () => [
  { id: 'start', label: '✈  Take off', x: W / 2 - 250, y: 596, w: 240, h: 58 },
  { id: 'back', label: '← Contracts', x: W / 2 + 10, y: 596, w: 240, h: 58 },
];
export const pausedButtons = () => [
  { id: 'resume', label: '▶ Resume', x: W / 2 - 150, y: 300, w: 300, h: 54 },
  { id: 'retry', label: '↻ Restart route', x: W / 2 - 150, y: 366, w: 300, h: 54 },
  { id: 'map', label: '✉ Contracts', x: W / 2 - 150, y: 432, w: 300, h: 54 },
  { id: 'title', label: '⌂ Title', x: W / 2 - 150, y: 498, w: 300, h: 54 },
];
export const doneButtons = ui => [
  { id: 'next', label: ui?.nextLabel || 'Next contract →', x: W / 2 - 372, y: 596, w: 240, h: 58, fontSize: 16.5, disabled: !ui?.hasNext },
  { id: 'retry', label: '↻ Fly again', x: W / 2 - 120, y: 596, w: 240, h: 58 },
  { id: 'map', label: '✉ Contracts', x: W / 2 + 132, y: 596, w: 240, h: 58 },
];
export const crashButtons = () => [
  { id: 'retry', label: '↻ Try again', x: W / 2 - 252, y: 596, w: 240, h: 58 },
  { id: 'map', label: '✉ Contracts', x: W / 2 + 12, y: 596, w: 240, h: 58 },
];
export const backButton = () => [{ id: 'back', label: '← Back', x: 36, y: 640, w: 170, h: 54 }];

// ---------- screens ----------
export function drawTitle(ctx, state, save, ui, t) {
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, 'rgba(14,10,40,0.78)');
  g.addColorStop(0.46, 'rgba(14,10,40,0.34)');
  g.addColorStop(0.75, 'rgba(14,10,40,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  text(ctx, '✉  THE LANTERN ARCHIPELAGO POSTAL SERVICE', 86, 74, 15, AMBER, 'left', 700);
  ctx.save();
  ctx.shadowColor = 'rgba(255,150,60,0.65)'; ctx.shadowBlur = 26;
  text(ctx, 'LANTERNWING', 82, 138, 76, '#fff3d6', 'left', 700);
  text(ctx, 'POSTAL', 82, 208, 76, '#ffcf7d', 'left', 700);
  ctx.restore();
  // Backdrop so attract-flight rings/terrain never obscure the tagline.
  roundRect(ctx, 72, 238, 512, 66, 14);
  ctx.fillStyle = 'rgba(14,10,40,0.62)'; ctx.fill();
  wrap(ctx, Lines.TITLE_TAGLINE || 'Thread the glowing rings, mind the stall and the wind, and bring the dusk mail home.',
    86, 258, 470, 19, 'rgba(255,243,214,0.94)', 27);
  titleButtons().forEach((b, i) => button(ctx, b, ui.selected === i, t));
  // Save summary, bottom right.
  const stars = totalStars(save);
  card(ctx, W - 372, H - 148, 336, 112, 'rgba(16,14,44,0.72)');
  text(ctx, `${rankTitle(save)}`, W - 204, H - 116, 19, AMBER, 'center', 700);
  text(ctx, `★ ${stars}   ·   ${save?.totals?.landings || 0} landings   ·   ${save?.totals?.rings || 0} rings`,
    W - 204, H - 84, 16.5, INK, 'center', 600);
  text(ctx, '↑/W climb · ←→ turn · R/F throttle · SPACE boost', W - 204, H - 54, 13.5, DIM, 'center', 600);
  text(ctx, 'live attract flight — the mail never sleeps', W - 36, 40, 13, 'rgba(255,240,214,0.66)', 'right', 600);
  void state;
}

export function drawMap(ctx, save, ui, t) {
  ctx.fillStyle = 'rgba(12,10,38,0.82)'; ctx.fillRect(0, 0, W, H);
  text(ctx, '✉  POSTAL CONTRACTS', 36, 52, 38, INK, 'left', 700);
  const stars = totalStars(save);
  text(ctx, `★ ${stars} · ${rankTitle(save)}`, W - 36, 52, 20, AMBER, 'right', 700);
  text(ctx, 'Pick a contract. Stars unlock later routes and new mail planes.', 36, 92, 16.5, DIM);
  const chapters = Routes.CHAPTERS || [];
  for (let c = 0; c < 4; c++) {
    const ch = chapters[c] || { name: `Chapter ${c + 1}`, sub: '' };
    const x = 36 + c * 304;
    text(ctx, `${c + 1}. ${ch.name || ''}`, x + 146, 126, 17.5, AMBER, 'center', 700);
    if (ch.sub) text(ctx, ch.sub, x + 146, 146, 12, DIM, 'center', 600);
  }
  for (const b of mapButtons(save)) {
    if (!b.route) continue;
    const r = b.route, selected = ui.routeIdx === b.index;
    ctx.save();
    if (b.disabled) ctx.globalAlpha = 0.52;
    roundRect(ctx, b.x, b.y, b.w, b.h, 14);
    const g = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    g.addColorStop(0, selected ? 'rgba(120,74,44,0.97)' : 'rgba(38,34,80,0.95)');
    g.addColorStop(1, selected ? 'rgba(84,46,40,0.97)' : 'rgba(24,22,56,0.95)');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = selected ? '#ffcf7d' : 'rgba(255,205,130,0.4)';
    ctx.lineWidth = selected ? 3 : 1.5; ctx.stroke();
    text(ctx, `${r.n}. ${r.name}`, b.x + 16, b.y + 24, 17.5, INK, 'left', 700);
    text(ctx, `${r.from} → ${r.to}`, b.x + 16, b.y + 48, 13.5, DIM);
    const w = weatherOf(r);
    text(ctx, `${r.rings} rings · ${w.glyph || ''} ${w.name} · wind ${r.windKmh} · ${r.palette}`,
      b.x + 16, b.y + 72, 12.5, 'rgba(190,226,255,0.9)');
    starsRow(ctx, save?.stars?.[r.id] || 0, b.x + b.w - 74, b.y + 24, 17);
    if (b.disabled) text(ctx, `🔒 ★${r.unlockStars}`, b.x + b.w - 16, b.y + 70, 14, '#ffb09a', 'right', 700);
    else if (save?.best?.[r.id]) text(ctx, `best ${save.best[r.id].score}`, b.x + b.w - 16, b.y + 70, 12.5, DIM, 'right', 600);
    ctx.restore();
  }
  // Aircraft selector.
  const ac = aircraftList()[ui.aircraftIdx] || {};
  const acLocked = stars < (ac.unlockStars || 0);
  card(ctx, 96, 592, 348, 58, 'rgba(24,20,58,0.92)');
  if (ac.paint) {
    ctx.fillStyle = ac.paint.body || '#c8433c';
    roundRect(ctx, 112, 608, 34, 26, 7); ctx.fill();
    ctx.fillStyle = ac.paint.wing || '#f2d492'; ctx.fillRect(112, 618, 34, 6);
    ctx.fillStyle = ac.paint.trim || '#31456e'; ctx.fillRect(126, 608, 6, 26);
  }
  text(ctx, acLocked ? `🔒 ${ac.name || 'Plane'} · ★${ac.unlockStars}` : `✈ ${ac.name || 'Mail plane'}`,
    158, 612, 16.5, acLocked ? '#ffb09a' : INK, 'left', 700);
  text(ctx, ac.desc || '', 158, 634, 11.5, DIM);
  for (const b of mapButtons(save)) if (!b.route) button(ctx, b, false, t);
}

export function drawBrief(ctx, route, aircraft, save, ui, t) {
  ctx.fillStyle = 'rgba(12,10,38,0.66)'; ctx.fillRect(0, 0, W, H);
  card(ctx, W / 2 - 410, 74, 820, 500);
  const w = weatherOf(route);
  text(ctx, `CONTRACT ${route.n || '·'} · CHAPTER ${route.chapter || '·'}`, W / 2, 116, 14, AMBER, 'center', 700);
  text(ctx, route.name || 'Postal route', W / 2, 156, 40, INK, 'center', 700);
  text(ctx, `${route.from || ''}  →  ${route.to || ''}`, W / 2, 196, 20, '#aee2ff', 'center', 600);
  wrap(ctx, route.brief || '', W / 2, 234, 700, 17, 'rgba(255,243,214,0.94)', 25, 'center');
  const note = (Lines.POSTAL_NOTES || {})[route.id];
  if (note) wrap(ctx, `“${note}”`, W / 2, 292, 680, 15.5, 'rgba(255,207,125,0.9)', 22, 'center', 500);
  const rows = [
    ['Rings', `${route.rings}`], ['Weather', `${w.glyph || ''} ${w.name}`],
    ['Wind', `${route.windKmh} km/h from ${route.windDirDeg}°`], ['Light', route.palette],
    ['Par time', fmtTime(route.parTime)], ['Target score', `${route.targetScore}`],
    ['Plane', aircraft?.name || '—'], ['Your best', save?.best?.[route.id] ? `${save.best[route.id].score} (${save.best[route.id].grade || ''})` : '—'],
  ];
  rows.forEach(([k, v], i) => {
    const col = i % 4, row = Math.floor(i / 4);
    const x = W / 2 - 360 + col * 185, y = 356 + row * 74;
    text(ctx, k.toUpperCase(), x + 80, y, 11.5, DIM, 'center', 700);
    text(ctx, v, x + 80, y + 26, 18, INK, 'center', 700);
  });
  text(ctx, 'Thread every ring you can — each one tops up fuel. Then land gently between the gold bars.',
    W / 2, 530, 15.5, DIM, 'center', 600);
  briefButtons().forEach((b, i) => button(ctx, b, ui.selected === i, t));
}

export function drawPaused(ctx, ui, t) {
  ctx.fillStyle = 'rgba(10,8,32,0.62)'; ctx.fillRect(0, 0, W, H);
  card(ctx, W / 2 - 220, 196, 440, 392);
  text(ctx, '⏸  PAUSED', W / 2, 248, 36, INK, 'center', 700);
  pausedButtons().forEach((b, i) => button(ctx, b, ui.selected === i, t));
}

function resultCard(ctx, title, col) {
  ctx.fillStyle = 'rgba(12,10,38,0.58)'; ctx.fillRect(0, 0, W, H);
  card(ctx, W / 2 - 420, 70, 840, 506);
  text(ctx, title, W / 2, 122, 42, col, 'center', 700);
}

export function drawDone(ctx, state, save, ui, t) {
  const res = state.result || {};
  resultCard(ctx, '✉  MAIL DELIVERED', '#ffe9b0');
  // Grade seal.
  ctx.save();
  ctx.translate(W / 2 - 268, 268);
  ctx.rotate(-0.1);
  ctx.beginPath(); ctx.arc(0, 0, 86, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,190,90,0.16)'; ctx.fill();
  ctx.strokeStyle = '#ffcf5c'; ctx.lineWidth = 4; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 72, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,207,92,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, res.grade || 'GOOD', 0, -12, 30, '#ffcf5c', 'center', 700);
  text(ctx, `landing ${res.landingScore ?? 0}/100`, 0, 24, 15, DIM, 'center', 600);
  ctx.restore();
  starsRow(ctx, res.stars || 0, W / 2 - 268, 392, 38, 'center');
  const gradeInfo = (Ranks.GRADE_INFO || {})[res.grade];
  if (gradeInfo?.desc) wrap(ctx, gradeInfo.desc, W / 2 - 268, 438, 300, 14.5, DIM, 20, 'center');
  const rows = [
    ['Ring score', `${Math.round(state.score || 0)}`],
    ['Landing bonus', `+${(res.landingScore || 0) * 5}`],
    ['TOTAL', `${res.totalScore ?? Math.round(state.score || 0)}`],
    ['Rings threaded', `${(state.rings || []).filter(r => r.passed).length} / ${(state.rings || []).length}`],
    ['Best combo', `×${state.bestCombo || 0}`],
    ['Time', `${fmtTime(state.time)}  (par ${fmtTime(state.route?.parTime)})`],
    ['Target', `${state.route?.targetScore ?? '—'}`],
  ];
  rows.forEach(([k, v], i) => {
    const y = 196 + i * 44;
    const big = k === 'TOTAL';
    text(ctx, k, W / 2 - 60, y, big ? 21 : 17, big ? AMBER : DIM, 'left', big ? 700 : 600);
    text(ctx, v, W / 2 + 360, y, big ? 30 : 19, big ? '#ffe9b0' : INK, 'right', 700);
    if (big) { ctx.strokeStyle = 'rgba(255,205,130,0.4)'; ctx.beginPath(); ctx.moveTo(W / 2 - 60, y + 24); ctx.lineTo(W / 2 + 360, y + 24); ctx.stroke(); }
  });
  const lines = Lines.WIN_LINES || [];
  if (lines.length) text(ctx, lines[Math.abs(Math.round(state.score || 0)) % lines.length], W / 2, 548, 16.5, 'rgba(255,207,125,0.92)', 'center', 600);
  if (ui.newAchievements?.length) {
    const names = ui.newAchievements.map(id =>
      (AchData.ACHIEVEMENTS || []).find(a => a.id === id)?.name || id).join(' · ');
    text(ctx, `🏅 New: ${names}`, W / 2, 90, 15, '#7dffb0', 'center', 700);
  }
  doneButtons(ui).forEach((b, i) => button(ctx, b, ui.selected === i && !b.disabled, t));
  void save;
}

export function drawCrash(ctx, state, ui, t) {
  const res = state.result || {};
  resultCard(ctx, '💥  DOWN IN THE ARCHIPELAGO', '#ffb09a');
  text(ctx, res.reason || 'The mail plane came down hard.', W / 2, 190, 23, INK, 'center', 700);
  const lines = Lines.CRASH_LINES || [];
  if (lines.length) wrap(ctx, lines[Math.abs(Math.round(state.score || 0)) % lines.length],
    W / 2, 238, 680, 17, DIM, 24, 'center');
  const rows = [
    ['Score when down', `${Math.round(state.score || 0)}`],
    ['Rings threaded', `${(state.rings || []).filter(r => r.passed).length} / ${(state.rings || []).length}`],
    ['Best combo', `×${state.bestCombo || 0}`],
    ['Airborne', fmtTime(state.time)],
  ];
  rows.forEach(([k, v], i) => {
    const y = 322 + i * 46;
    text(ctx, k, W / 2 - 260, y, 17, DIM, 'left', 600);
    text(ctx, v, W / 2 + 260, y, 20, INK, 'right', 700);
  });
  text(ctx, 'Tip: below 100 km/h the wing stalls — nose down, throttle up, then climb.',
    W / 2, 530, 15.5, 'rgba(255,207,125,0.9)', 'center', 600);
  crashButtons().forEach((b, i) => button(ctx, b, ui.selected === i, t));
}

export function drawLog(ctx, save, ui, t) {
  ctx.fillStyle = 'rgba(12,10,38,0.88)'; ctx.fillRect(0, 0, W, H);
  text(ctx, '📖  FLIGHT LOG', 36, 50, 36, INK, 'left', 700);
  text(ctx, `${rankTitle(save)} · ★ ${totalStars(save)}`, W - 36, 50, 20, AMBER, 'right', 700);
  const tot = save?.totals || {};
  card(ctx, 36, 84, 330, 252, 'rgba(22,19,56,0.92)');
  text(ctx, 'TOTALS', 60, 112, 14, AMBER, 'left', 700);
  [['Flights', tot.flights], ['Rings threaded', tot.rings], ['Landings', tot.landings],
   ['Crashes', tot.crashes], ['Lifetime score', tot.score],
   ['Daily best', save?.dailyBest?.score ?? save?.dailyBest ?? '—'],
  ].forEach(([k, v], i) => {
    text(ctx, k, 60, 146 + i * 31, 15.5, DIM);
    text(ctx, v ?? 0, 342, 146 + i * 31, 16.5, INK, 'right', 700);
  });
  card(ctx, 36, 352, 330, 150, 'rgba(22,19,56,0.92)');
  text(ctx, 'LANDING GRADES', 60, 380, 14, AMBER, 'left', 700);
  ['GREASED', 'GOOD', 'FIRM', 'ROUGH'].forEach((gName, i) => {
    text(ctx, gName, 60, 412 + i * 24, 15, DIM);
    text(ctx, save?.grades?.[gName] || 0, 342, 412 + i * 24, 16, INK, 'right', 700);
  });
  text(ctx, 'SEED HISTORY', 60, 540, 14, AMBER, 'left', 700);
  const seeds = (save?.seedHistory || []).slice(-5).reverse();
  text(ctx, seeds.length ? seeds.join('  ·  ') : '— no free/daily seeds yet —', 60, 568, 13.5, DIM);
  // Per-route bests, two columns of eight.
  card(ctx, 386, 84, 470, 418, 'rgba(22,19,56,0.92)');
  text(ctx, 'CONTRACT BESTS', 410, 112, 14, AMBER, 'left', 700);
  routes().forEach((r, i) => {
    const col = Math.floor(i / 8), row = i % 8;
    const x = 410 + col * 228, y = 146 + row * 43;
    const best = save?.best?.[r.id];
    text(ctx, fit(ctx, `${r.n}. ${r.name}`, 206, 13, 600), x, y, 13, best ? INK : DIM, 'left', 600);
    starsRow(ctx, save?.stars?.[r.id] || 0, x + 4, y + 19, 12);
    text(ctx, best ? `${best.score} · ${best.grade || ''}` : '—', x + 208, y + 19, 12.5, DIM, 'right', 600);
  });
  // Achievements.
  card(ctx, 876, 84, 368, 418, 'rgba(22,19,56,0.92)');
  const achs = AchData.ACHIEVEMENTS || [];
  const owned = new Set(save?.achievements || []);
  text(ctx, `ACHIEVEMENTS ${owned.size}/${achs.length}`, 900, 112, 14, AMBER, 'left', 700);
  achs.slice(0, 16).forEach((a, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 900 + col * 178, y = 146 + row * 43;
    ctx.save();
    if (!owned.has(a.id)) ctx.globalAlpha = 0.38;
    text(ctx, a.glyph || '🏅', x + 12, y + 8, (a.glyph || '').length > 2 ? 11 : 19, '#ffcf5c', 'center');
    const colW = col === 0 ? 138 : 132;   // px available before next col / card edge
    text(ctx, fit(ctx, a.name, colW, 12, 700), x + 32, y, 12, INK, 'left', 700);
    text(ctx, fit(ctx, a.desc || '', colW, 10, 500), x + 32, y + 17, 10, DIM, 'left', 500);
    ctx.restore();
  });
  backButton().forEach(b => button(ctx, b, ui.selected === 0, t));
  text(ctx, 'Progress saves automatically on this device.', 228, 667, 14, DIM);
}

export function drawHelp(ctx, ui, t) {
  ctx.fillStyle = 'rgba(12,10,38,0.88)'; ctx.fillRect(0, 0, W, H);
  text(ctx, '❓  HOW TO FLY THE MAIL', 36, 50, 36, INK, 'left', 700);
  card(ctx, 36, 84, 760, 532, 'rgba(22,19,56,0.92)');
  let y = 122;
  for (const line of (Lines.HOW_TO || []).slice(0, 8)) {
    text(ctx, '✦', 66, y + 2, 15, AMBER, 'center', 700);
    y = wrap(ctx, line, 92, y, 660, 16.5, 'rgba(255,243,214,0.95)', 23) + 13;
    if (y > 580) break;
  }
  card(ctx, 820, 84, 424, 532, 'rgba(22,19,56,0.92)');
  text(ctx, 'SCORING', 1032, 116, 17, AMBER, 'center', 700);
  let sy = 152;
  for (const row of (Ranks.SCORE_TABLE || [])) {
    const labelText = Array.isArray(row) ? row[0] : row.label || row.name || '';
    const value = Array.isArray(row) ? row[1] : row.value || row.points || '';
    text(ctx, labelText, 848, sy, 14.5, DIM);
    text(ctx, value, 1216, sy, 14.5, INK, 'right', 700);
    sy += 30;
    if (sy > 420) break;
  }
  text(ctx, 'LANDING GRADES', 1032, Math.max(sy + 16, 448), 17, AMBER, 'center', 700);
  let gy = Math.max(sy + 48, 480);
  for (const [name, info] of Object.entries(Ranks.GRADE_INFO || {})) {
    text(ctx, info.label || name, 848, gy, 14.5, '#ffcf5c', 'left', 700);
    text(ctx, (info.desc || '').slice(0, 34), 1216, gy, 12.5, DIM, 'right', 500);
    gy += 27;
    if (gy > 600) break;
  }
  backButton().forEach(b => button(ctx, b, ui.selected === 0, t));
}

export function drawSelftest(ctx, results) {
  ctx.fillStyle = 'rgba(8,10,30,0.94)'; ctx.fillRect(0, 0, W, H);
  const pass = results.filter(r => r.ok).length;
  text(ctx, `SELFTEST — ${pass}/${results.length} passed`, 48, 52, 34,
    pass === results.length ? '#7dffb0' : '#ffb09a', 'left', 700);
  results.slice(0, 30).forEach((r, i) => {
    const col = Math.floor(i / 15), row = i % 15;
    const x = 48 + col * 620, y = 104 + row * 39;
    text(ctx, r.ok ? '✓' : '✗', x + 12, y, 19, r.ok ? '#7dffb0' : '#ff8a7a', 'center', 700);
    text(ctx, r.name, x + 36, y - 8, 15, INK, 'left', 600);
    if (r.detail) text(ctx, String(r.detail).slice(0, 58), x + 36, y + 13, 12, DIM);
  });
  void clamp;
}
