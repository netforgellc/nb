'use strict';
// Synthesized sound effects - no audio assets needed.
const Sound = {
  ctx: null, master: null, muted: false, noiseBuf: null,

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.ctx.resume();
  },

  toggle() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  },

  noise(dur, o = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = o.type || 'lowpass';
    f.frequency.setValueAtTime(o.f0 || 400, t0);
    if (o.f1 !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t0 + dur);
    f.Q.value = o.q || 0.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.min(0.9, o.gain || 0.2), t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t0); src.stop(t0 + dur + 0.02);
  },

  tone(dur, o = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f0 || 220, t0);
    if (o.f1 !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(o.gain || 0.15, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  },

  blast(scale = 1) {
    this.noise(0.4 + 0.45 * scale, { f0: 420 + 420 * scale, f1: 45, gain: 0.28 + 0.3 * scale });
    this.tone(0.2 + 0.4 * scale, { f0: 95, f1: 34, gain: 0.3 + 0.25 * scale });
  },
  shoot() { this.noise(0.13, { f0: 1600, f1: 320, gain: 0.2, type: 'bandpass', q: 1.4 }); },
  pellet() { this.noise(0.06, { f0: 260, f1: 90, gain: 0.09 }); },
  crackle() { this.noise(0.22, { f0: 950, f1: 480, gain: 0.055, type: 'highpass' }); },
  hit() { this.tone(0.09, { type: 'square', f0: 480, f1: 170, gain: 0.07 }); },
  tick() { this.tone(0.045, { type: 'triangle', f0: 760, gain: 0.05 }); },
  falling() { this.noise(0.16, { f0: 320, f1: 100, gain: 0.11 }); },
  win() { [392, 523, 659, 784].forEach((f, i) => setTimeout(() => this.tone(0.24, { f0: f, gain: 0.1 }), i * 140)); },
  lose() { [330, 262, 208].forEach((f, i) => setTimeout(() => this.tone(0.3, { f0: f, f1: f * 0.9, gain: 0.09 }), i * 200)); }
};
