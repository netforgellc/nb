// The band: two pulse channels, a triangle for the bass and noise for the drums, like an old console.
import type { Rule } from './glitch';
import { Fullness, LAYERS, broken, stepOf, type Note } from './tune';

export interface Mood {
  /** Fruit in the line. */
  line: number;
  /** The whole-board glitch that is on. */
  rule: Rule | null;
  /** -1 to 1: how far the board tips. */
  slope: number;
  /** Time is nearly out. */
  hurry: boolean;
  /** `quiet` is behind a card and `off` is silence. */
  as: 'full' | 'quiet' | 'off';
}

/** A pulse wave that is high for this share of the time. Thin ones buzz, half is hollow. */
export function pulse(c: BaseAudioContext, share: number): PeriodicWave {
  const n = 40;
  const [a, b] = [new Float32Array(n), new Float32Array(n)];
  for (let k = 1; k < n; k++) {
    a[k] = (2 / (k * Math.PI)) * Math.sin(2 * Math.PI * k * share);
    b[k] = (2 / (k * Math.PI)) * (1 - Math.cos(2 * Math.PI * k * share));
  }
  return c.createPeriodicWave(a, b);
}

const AHEAD = 0.25;

export class Music {
  readonly full = new Fullness();
  private layers: GainNode[];
  private tone: BiquadFilterNode;
  private all: GainNode;
  /** Bends every channel at once, in hundredths of a half tone. */
  private bend: ConstantSourceNode;
  private echo: GainNode;
  private waves: Record<'half' | 'quarter' | 'eighth', PeriodicWave>;
  private step = 0;
  private next = 0;

  constructor(private c: BaseAudioContext, out: AudioNode, private noise: AudioBuffer) {
    this.waves = { half: pulse(c, 0.5), quarter: pulse(c, 0.25), eighth: pulse(c, 0.125) };
    this.all = c.createGain();
    this.all.gain.value = 0;
    this.tone = c.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 14000;
    this.tone.connect(this.all).connect(out);
    this.layers = Array.from({ length: LAYERS }, (_, i) => {
      const g = c.createGain();
      g.gain.value = i ? 0 : 1;
      g.connect(this.tone);
      return g;
    });
    this.bend = c.createConstantSource();
    this.bend.offset.value = 0;
    this.bend.start();
    const wait = c.createDelay(1);
    wait.delayTime.value = 0.34;
    this.echo = c.createGain();
    this.echo.gain.value = 0.22;
    this.layers[3].connect(wait).connect(this.echo).connect(this.tone);
    this.echo.connect(wait);
  }

  /** From the top, for a new run. */
  restart(): void {
    this.step = 0;
    this.next = this.c.currentTime + 0.05;
    this.full.level = 0;
  }

  update(m: Mood, dt: number): void {
    const { c } = this;
    const now = c.currentTime;
    const level = this.full.update(m.as === 'full' ? m.line : 0, m.as === 'full' ? dt : 0);
    this.layers.forEach((g, i) => {
      const on = i <= level && !(m.rule === 'dark' && i > 1);
      g.gain.setTargetAtTime(on ? 1 : 0, now, on ? 0.12 : 0.8);
    });
    this.all.gain.setTargetAtTime({ full: 1, quiet: 0.5, off: 0 }[m.as], now, m.as === 'off' ? 0.06 : 0.2);
    this.tone.frequency.setTargetAtTime(m.as === 'quiet' ? 1100 : m.rule === 'dark' ? 800 : 14000, now, 0.15);
    // A low battery sags. A tipping board bends the tune.
    this.bend.offset.setTargetAtTime(m.rule === 'dark' ? -100 : m.rule === 'tilt' ? m.slope * 90 : 0, now, 0.25);
    this.echo.gain.setTargetAtTime(m.rule === 'ice' ? 0.55 : 0.22, now, 0.2);
    if (m.as === 'off') return void (this.next = 0);
    // After a pause or a slow frame it carries on from now.
    if (this.next < now) this.next = now + 0.05;
    while (this.next < now + AHEAD) {
      this.play(broken(this.step, m.as === 'full' ? m.rule : null), this.next, m, level);
      this.step++;
      this.next += 60 / (m.rule === 'dark' ? 112 : m.hurry ? 156 : 134) / 4;
    }
  }

  private play(n: number, at: number, m: Mood, level: number): void {
    const s = stepOf(n);
    const one = 0.11;
    if (s.bass) this.voice(0, s.bass, at, 'triangle', 0.27, one * 0.95);
    // Chords: short stabs off the beat, until the running notes take over.
    if (level < 2 && n % 4 === 2) for (const k of [0, 1]) this.voice(0, { hz: stepOf(n - 2 + k).arp.hz, long: 1 }, at, 'eighth', 0.075, one);
    const icy = m.rule === 'ice';
    if (level >= 1) {
      if (s.kick) this.kick(at);
      if (s.snare && !icy) this.hit(at, 0.6, 0.13, 0.17);
      if (s.hat) this.hit(at, 1.6, 0.03, 0.055 * s.hat);
    }
    if (level >= 2) this.voice(2, icy ? { ...s.arp, hz: s.arp.hz * 2 } : s.arp, at, 'eighth', 0.085, one * 0.8);
    if (level >= 3 && s.lead) this.voice(3, s.lead, at, 'quarter', 0.17, one);
    if (level >= 4 && s.second) this.voice(4, s.second, at, 'half', 0.09, one);
  }

  private voice(layer: number, n: Note, at: number, wave: 'triangle' | 'half' | 'quarter' | 'eighth', loud: number, one: number): void {
    const { c } = this;
    const [o, g] = [c.createOscillator(), c.createGain()];
    if (wave === 'triangle') o.type = wave;
    else o.setPeriodicWave(this.waves[wave]);
    o.frequency.value = n.hz;
    this.bend.connect(o.detune);
    const end = at + n.long * one;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(loud, at + 0.004);
    g.gain.linearRampToValueAtTime(loud * 0.55, Math.max(at + 0.01, end - 0.01));
    g.gain.linearRampToValueAtTime(0, end + 0.012);
    o.connect(g).connect(this.layers[layer]);
    o.start(at);
    o.stop(end + 0.02);
    o.onended = () => this.bend.disconnect(o.detune);
  }
  private kick(at: number): void {
    const [o, g] = [this.c.createOscillator(), this.c.createGain()];
    o.type = 'triangle';
    o.frequency.setValueAtTime(210, at);
    o.frequency.exponentialRampToValueAtTime(48, at + 0.11);
    g.gain.setValueAtTime(0.35, at);
    g.gain.linearRampToValueAtTime(0, at + 0.14);
    o.connect(g).connect(this.layers[1]);
    o.start(at);
    o.stop(at + 0.15);
  }
  private hit(at: number, rate: number, long: number, loud: number): void {
    const [s, g] = [this.c.createBufferSource(), this.c.createGain()];
    s.buffer = this.noise;
    s.playbackRate.value = rate;
    g.gain.setValueAtTime(loud, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + long);
    s.connect(g).connect(this.layers[1]);
    s.start(at, Math.random(), long * 2);
    s.stop(at + long);
  }
}
