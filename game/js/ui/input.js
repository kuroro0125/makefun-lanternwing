// input.js — keyboard / mouse (click + drag-steer) / touch input producing contract Input + UI actions.
import { W, H, clamp } from '../render/project.js';

export class InputHandler {
  constructor(canvas, onAction) {
    this.canvas = canvas;
    this.onAction = onAction || (() => {});
    this.keys = new Set();
    this.drag = null;
    this.touch = false;
    this.touchHeld = new Set();
    this._bind();
  }
  _pos(e) {
    const r = this.canvas.getBoundingClientRect();
    const cx = (e.touches ? e.touches[0].clientX : e.clientX);
    const cy = (e.touches ? e.touches[0].clientY : e.clientY);
    return { x: (cx - r.left) / r.width * W, y: (cy - r.top) / r.height * H };
  }
  _bind() {
    window.addEventListener('keydown', e => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(k);
      const acts = {
        enter: 'confirm', ' ': 'confirm-space', p: 'pause', escape: 'back',
        m: 'map', '0': 'mute', arrowup: 'nav-up', w: 'nav-up',
        arrowdown: 'nav-down', s: 'nav-down', arrowleft: 'nav-left', a: 'nav-left',
        arrowright: 'nav-right', d: 'nav-right', tab: 'nav-next',
        n: 'next', r: 'retry', h: 'help', l: 'log',
      };
      // Flight keys double as nav only outside flight; main decides by mode,
      // but space must stay boost in flight, so it is tagged separately.
      if (acts[k]) this.onAction(acts[k], e);
      if (k === 'tab') e.preventDefault();
    });
    window.addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => { this.keys.clear(); this.drag = null; this.touchHeld.clear(); });

    this.canvas.addEventListener('mousedown', e => {
      const p = this._pos(e);
      this.drag = { startX: p.x, startY: p.y, x: p.x, y: p.y, moved: false };
      this.onAction('pointer-down', p);
    });
    window.addEventListener('mousemove', e => {
      if (!this.drag) return;
      const p = this._pos(e);
      this.drag.x = p.x; this.drag.y = p.y;
      if (Math.hypot(p.x - this.drag.startX, p.y - this.drag.startY) > 14) this.drag.moved = true;
    });
    window.addEventListener('mouseup', e => {
      if (!this.drag) return;
      const wasDrag = this.drag.moved;
      const p = this._pos(e);
      this.drag = null;
      if (!wasDrag) this.onAction('click', p);
    });
    this.canvas.addEventListener('touchstart', e => {
      e.preventDefault();
      this.touch = true;
      for (const t of e.changedTouches) {
        const p = this._pos({ touches: [t] });
        this.onAction('click', p);
        this.touchHeld.add(zoneOf(p));
      }
    }, { passive: false });
    this.canvas.addEventListener('touchend', e => {
      e.preventDefault();
      this.touchHeld.clear();
      for (const t of e.touches) this.touchHeld.add(zoneOf(this._pos({ touches: [t] })));
    }, { passive: false });
  }
  // Contract Input: pitch +climb, turn +right, throttleDelta, boost.
  sample() {
    const k = this.keys;
    let pitch = 0, turn = 0, throttleDelta = 0;
    if (k.has('arrowup') || k.has('w')) pitch += 1;
    if (k.has('arrowdown') || k.has('s')) pitch -= 1;
    if (k.has('arrowright') || k.has('d')) turn += 1;
    if (k.has('arrowleft') || k.has('a')) turn -= 1;
    if (k.has('r') || k.has('shift')) throttleDelta += 1;
    if (k.has('f') || k.has('control')) throttleDelta -= 1;
    if (this.touchHeld.has('left')) turn -= 1;
    if (this.touchHeld.has('right')) turn += 1;
    if (this.touchHeld.has('climb')) pitch += 1;
    if (this.touchHeld.has('sink')) pitch -= 1;
    if (this.drag?.moved) {
      turn += clamp((this.drag.x - this.drag.startX) / 190, -1, 1);
      pitch += clamp((this.drag.startY - this.drag.y) / 170, -1, 1);
    }
    return {
      pitch: clamp(pitch, -1, 1),
      turn: clamp(turn, -1, 1),
      throttleDelta: clamp(throttleDelta, -1, 1),
      boost: k.has(' '),
    };
  }
}

function zoneOf(p) {
  if (p.x < 130 && p.y > 280 && p.y < 480) return 'left';
  if (p.x > W - 130 && p.y > 280 && p.y < 480) return 'right';
  if (p.y > H - 190 && p.x > W / 2 - 210 && p.x < W / 2 - 40) return 'climb';
  if (p.y > H - 190 && p.x > W / 2 + 40 && p.x < W / 2 + 210) return 'sink';
  return 'none';
}
