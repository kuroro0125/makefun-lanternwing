// audio.js — procedural WebAudio: engine hum, wind, ring chime, stall beep, thud, UI click. Key 0 mutes.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastStall = 0;
    this.comboStep = 0;
  }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC();
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(ctx.destination);
      // Engine: two detuned saws through a lowpass, gain by throttle.
      this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
      const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 420;
      this.osc1 = ctx.createOscillator(); this.osc1.type = 'sawtooth'; this.osc1.frequency.value = 72;
      this.osc2 = ctx.createOscillator(); this.osc2.type = 'square'; this.osc2.frequency.value = 36;
      const g2 = ctx.createGain(); g2.gain.value = 0.5;
      this.osc1.connect(filt); this.osc2.connect(g2); g2.connect(filt);
      filt.connect(this.engineGain); this.engineGain.connect(this.master);
      this.osc1.start(); this.osc2.start();
      this.engineFilt = filt;
      // Wind: looping filtered noise.
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.04 * w) / 1.04; data[i] = last * 3.2; }
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 640; bp.Q.value = 0.55;
      this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
      src.connect(bp); bp.connect(this.windGain); this.windGain.connect(this.master);
      src.start();
    } catch { this.ctx = null; }
  }
  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }
  setFlight(speed, throttle, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 58 + throttle * 74 + speed * 0.22;
    this.osc1.frequency.setTargetAtTime(rpm, t, 0.09);
    this.osc2.frequency.setTargetAtTime(rpm / 2, t, 0.09);
    this.engineFilt.frequency.setTargetAtTime(300 + throttle * 620, t, 0.12);
    this.engineGain.gain.setTargetAtTime(flying ? 0.028 + throttle * 0.045 : 0, t, 0.15);
    this.windGain.gain.setTargetAtTime(flying ? Math.min(0.11, speed / 900) : 0, t, 0.25);
  }
  tone(freq, dur = 0.18, type = 'sine', gain = 0.16, when = 0, slideTo = null) {
    if (!this.ctx || this.muted) return;
    try {
      const t0 = this.ctx.currentTime + when;
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
      o.connect(g); g.connect(this.master);
      o.start(t0); o.stop(t0 + dur + 0.05);
    } catch { /* audio is garnish */ }
  }
  chime(combo = 0) {
    const base = 659.25 * Math.pow(2, Math.min(combo, 10) / 12);
    [1, 1.25, 1.5, 2].forEach((m, i) => this.tone(base * m, 0.34, 'sine', 0.15, i * 0.065));
    this.tone(base * 2, 0.5, 'triangle', 0.07, 0.2);
  }
  miss() { this.tone(320, 0.28, 'triangle', 0.11, 0, 210); }
  click() { this.tone(880, 0.07, 'triangle', 0.09); this.tone(1320, 0.09, 'sine', 0.05, 0.03); }
  stallBeep(now) {
    if (now - this.lastStall < 0.62) return;
    this.lastStall = now;
    this.tone(1175, 0.13, 'square', 0.055);
  }
  thud(hard = false) {
    this.tone(hard ? 62 : 84, 0.4, 'sine', 0.3, 0, 38);
    this.tone(150, 0.16, 'triangle', 0.12, 0.02, 70);
    if (!hard) [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.4, 'sine', 0.13, 0.14 + i * 0.1));
  }
  crash() {
    this.tone(110, 0.7, 'sawtooth', 0.2, 0, 34);
    this.tone(52, 0.9, 'sine', 0.34, 0, 28);
  }
}
