// The music, played note by note in code. Quiet and roomy while skiing, almost nothing when something is near,
// and drums, bass and a faster beat in a hunt. Each zone has its own sound.
import { rng } from './mountain';

export type Tune = 'calm' | 'near' | 'hunt';

/** Notes in half steps from C. One bar each. */
const CALM = [[0, 4, 7, 11], [9, 12, 16, 19], [5, 9, 12, 16], [7, 11, 14, 17]];
const HUNT = [[9, 12, 16], [5, 9, 12], [2, 5, 9], [4, 8, 11]];
/** For each zone: key, speed, length of the plucked notes, how many are played, and how high they are. */
const ZONES = [
  { key: 0, beat: 92, ring: 0.55, busy: 0.55, high: 12 },
  { key: 5, beat: 104, ring: 0.35, busy: 0.7, high: 12 },
  { key: 2, beat: 80, ring: 1.6, busy: 0.4, high: 24 },
  { key: -3, beat: 72, ring: 1.1, busy: 0.32, high: 12 },
];
const hertz = (n: number) => 130.81 * 2 ** (n / 12);

export class Music {
  private at = 0;
  private beat = 0;
  private bar = 0;
  private random = rng(7);
  private tune: Tune = 'calm';
  private drums: GainNode;
  private soft: GainNode;

  constructor(
    private c: BaseAudioContext,
    out: AudioNode,
    private noise: AudioBuffer,
  ) {
    this.drums = c.createGain();
    this.drums.connect(out);
    // A little echo for everything that isn't a drum
    this.soft = c.createGain();
    const echo = c.createDelay(1);
    echo.delayTime.value = 0.33;
    const back = c.createGain();
    back.gain.value = 0.28;
    this.soft.connect(out);
    this.soft.connect(echo).connect(back).connect(echo);
    back.connect(out);
  }

  /** Plans the notes for the next moments. Call often. `near` (0 to 1) drives the hunt harder. */
  plan(until: number, want: Tune, zone: number, near = 0): void {
    if (this.at < this.c.currentTime) this.at = this.c.currentTime + 0.05;
    while (this.at < until) {
      if (want !== this.tune && (this.beat % 2 === 0 || want === 'hunt')) {
        this.tune = want;
        this.beat = 0;
      }
      const z = ZONES[zone % 4];
      const half = 30 / (this.tune === 'hunt' ? 138 + near * 14 : z.beat); // length of half a beat
      if (this.tune === 'hunt') this.hunt(this.at, half, z.key, near);
      else this.calm(this.at, half, z, this.tune === 'near');
      this.at += half;
      this.beat++;
      if (this.beat % 8 === 0) this.bar++;
    }
  }

  private calm(t: number, half: number, z: (typeof ZONES)[number], hush: boolean): void {
    const step = this.beat % 8;
    const chord = CALM[this.bar % 4];
    if (step === 0) {
      if (hush) return this.pad(t, half * 8.5, [z.key - 12, z.key - 5], 0.05);
      this.pad(t, half * 8.5, chord.slice(0, 3).map((n) => n + z.key), 0.022);
      this.note(t, chord[0] + z.key - 12, 0.13, half * 5, 'triangle');
    }
    if (hush) return;
    if (step === 4) this.note(t, chord[2] + z.key - 24, 0.09, half * 3, 'triangle');
    // Notes on the beat come more often than those between.
    if (this.random() < z.busy * (step % 2 ? 0.6 : 1.15)) {
      const n = chord[Math.floor(this.random() * chord.length)] + z.key + z.high;
      this.note(t, n, 0.075, z.ring, 'sine');
      this.note(t, n + 12, 0.018, z.ring * 0.5, 'sine');
    }
    if (z.busy === 0.7 && step % 2 === 0) this.hiss(t, 0.016, 7800, 0.05); // sleigh bells for the village
  }

  private hunt(t: number, half: number, key: number, near: number): void {
    const step = this.beat % 8;
    const chord = HUNT[this.bar % 4];
    const push = 0.75 + near * 0.35;
    if (step % 4 === 0 || (step === 3 && near > 0.4)) this.kick(t, 0.42 * push);
    if (step === 2 || step === 6) this.hiss(t, 0.16 * push, 1700, 0.13);
    this.hiss(t, (step % 2 ? 0.035 : 0.055) * push, 8500, 0.03);
    this.note(t, chord[0] + key - 24 + (step === 3 || step === 7 ? 12 : 0), 0.15 * push, half * 0.9, 'sawtooth', 420 + near * 500);
    if (step === 0) this.pad(t, half * 8, chord.map((n) => n + key), 0.026);
    // A short figure that climbs a step when he is close
    if ([0, 3, 5, 6].includes(step)) this.note(t, chord[(step + this.bar) % 3] + key + (near > 0.55 ? 24 : 12), 0.05 * push, 0.22, 'square', 1500);
  }

  private note(t: number, n: number, loud: number, long: number, shape: OscillatorType, tone = 0): void {
    const o = this.c.createOscillator();
    o.type = shape;
    o.frequency.value = hertz(n);
    const g = this.c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(loud, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + long);
    if (tone) {
      const f = this.c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = tone;
      o.connect(f).connect(g);
    } else o.connect(g);
    g.connect(this.soft);
    o.start(t);
    o.stop(t + long + 0.05);
  }

  private pad(t: number, long: number, notes: number[], loud: number): void {
    const f = this.c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 850;
    const g = this.c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(loud, t + long * 0.3);
    g.gain.linearRampToValueAtTime(0, t + long);
    f.connect(g).connect(this.soft);
    for (const n of notes)
      for (const off of [-4, 4]) {
        const o = this.c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = hertz(n);
        o.detune.value = off;
        o.connect(f);
        o.start(t);
        o.stop(t + long + 0.05);
      }
  }

  private kick(t: number, loud: number): void {
    const o = this.c.createOscillator();
    o.frequency.setValueAtTime(135, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = this.c.createGain();
    g.gain.setValueAtTime(loud, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    o.connect(g).connect(this.drums);
    o.start(t);
    o.stop(t + 0.26);
  }

  private hiss(t: number, loud: number, tone: number, long: number): void {
    const s = this.c.createBufferSource();
    s.buffer = this.noise;
    const f = this.c.createBiquadFilter();
    f.type = tone > 4000 ? 'highpass' : 'bandpass';
    f.frequency.value = tone;
    f.Q.value = 0.7;
    const g = this.c.createGain();
    g.gain.setValueAtTime(loud, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + long);
    s.connect(f).connect(g).connect(this.drums);
    s.start(t, this.random() * 1.5, long + 0.02);
  }
}
