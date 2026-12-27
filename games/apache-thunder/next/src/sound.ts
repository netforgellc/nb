// Every sound is made here, from noise and simple waves. Recordings may replace some later.
import { clamp } from './util';

export class Sound {
  private c: AudioContext | null = null;
  private out!: GainNode;
  private hiss!: AudioBuffer;
  private rotor!: { thump: GainNode; whine: OscillatorNode; whineGain: GainNode; beat: OscillatorNode; wash: GainNode };
  private winch!: GainNode;
  private wail!: { gain: GainNode; pitch: OscillatorNode };
  private lockAt = 0;
  volume = 0.8;

  /** Must be called from a press or tap. */
  start(): void {
    if (this.c) {
      void this.c.resume();
      return;
    }
    const c = (this.c = new AudioContext());
    this.out = c.createGain();
    this.out.gain.value = this.volume;
    const press = c.createDynamicsCompressor();
    press.threshold.value = -16;
    press.ratio.value = 7;
    const soft = c.createWaveShaper();
    soft.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(((i - 512) / 512) * 1.5) / Math.tanh(1.5));
    this.out.connect(press).connect(soft).connect(c.destination);
    this.hiss = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // Rotor: low noise chopped by the blades, over a turbine's whine
    const n = this.loop();
    const low = this.filter('lowpass', 210);
    const thump = c.createGain();
    thump.gain.value = 0;
    const chop = c.createGain();
    chop.gain.value = 0.35;
    const beat = c.createOscillator();
    beat.type = 'sawtooth';
    beat.frequency.value = 9;
    const deep = c.createGain();
    deep.gain.value = 0.65;
    beat.connect(deep).connect(chop.gain);
    n.connect(low).connect(chop).connect(thump).connect(this.out);
    const wash = c.createGain();
    wash.gain.value = 0;
    this.loop().connect(this.filter('bandpass', 700, 0.5)).connect(wash).connect(this.out);
    const whine = c.createOscillator();
    whine.type = 'triangle';
    whine.frequency.value = 620;
    const whineGain = c.createGain();
    whineGain.gain.value = 0;
    whine.connect(whineGain).connect(this.out);
    beat.start();
    whine.start();
    this.rotor = { thump, whine, whineGain, beat, wash };
    const motor = c.createOscillator();
    motor.type = 'sawtooth';
    motor.frequency.value = 145;
    this.winch = c.createGain();
    this.winch.gain.value = 0;
    motor.connect(this.filter('bandpass', 900, 1.2)).connect(this.winch).connect(this.out);
    motor.start();
    // An alarm siren: a horn that winds up and down
    const pitch = c.createOscillator();
    pitch.type = 'sawtooth';
    pitch.frequency.value = 480;
    const sway = c.createOscillator();
    sway.frequency.value = 0.21;
    const deep2 = c.createGain();
    deep2.gain.value = 130;
    sway.connect(deep2).connect(pitch.frequency);
    const gain = c.createGain();
    gain.gain.value = 0;
    pitch.connect(this.filter('bandpass', 850, 1.4)).connect(gain).connect(this.out);
    pitch.start();
    sway.start();
    this.wail = { gain, pitch };
  }
  private loop(): AudioBufferSourceNode {
    const s = this.c!.createBufferSource();
    s.buffer = this.hiss;
    s.loop = true;
    s.start(0, Math.random() * 2);
    return s;
  }
  private filter(type: BiquadFilterType, f: number, q = 0.8): BiquadFilterNode {
    const b = this.c!.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  }
  /** A burst of filtered noise that dies away. */
  private burst(type: BiquadFilterType, from: number, to: number, loud: number, long: number, pan = 0, attack = 0.002, after = 0): void {
    const c = this.c;
    if (!c || loud < 0.004) return;
    const t = c.currentTime + after;
    const s = c.createBufferSource();
    s.buffer = this.hiss;
    const f = this.filter(type, from);
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + long);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(loud, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0008, t + long);
    const p = c.createStereoPanner();
    p.pan.value = clamp(pan, -0.8, 0.8);
    s.connect(f).connect(g).connect(p).connect(this.out);
    s.start(t, Math.random(), long + 0.05);
  }
  private tone(type: OscillatorType, from: number, to: number, loud: number, long: number, after = 0): void {
    const c = this.c;
    if (!c) return;
    const t = c.currentTime + after;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + long);
    const g = c.createGain();
    g.gain.setValueAtTime(loud, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + long);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + long + 0.02);
  }

  /** `far` in meters, `pan` from -1 (left) to 1. */
  boom(size: number, far: number, pan: number): void {
    const near = clamp(1.1 - far / 210) ** 1.6;
    const s = Math.min(1.5, Math.sqrt(size));
    this.burst('lowpass', 2600 * near + 200, 60, 1.15 * near * s, 0.7 + size * 0.5, pan);
    this.burst('lowpass', 420, 45, 0.75 * near * s, 1.3 + size * 0.7, pan, 0.05, 0.05);
    this.tone('sine', 95, 28, 0.85 * near * s, 0.5 + size * 0.2);
    if (size > 0.9) for (let i = 0; i < 5; i++) this.burst('bandpass', 1200 + Math.random() * 1500, 600, 0.1 * near, 0.09, pan, 0.001, 0.35 + Math.random() * 0.9);
  }
  gun(mine: boolean, far: number, pan: number): void {
    const near = mine ? 1 : clamp(1 - far / 170) * 0.55;
    this.burst('bandpass', mine ? 1500 : 1000, 320, 0.5 * near, 0.075, pan, 0.001);
    this.burst('lowpass', 420, 90, 0.55 * near, 0.09, pan, 0.001);
  }
  rocket(far: number, pan: number): void {
    const near = clamp(1 - far / 200);
    this.burst('bandpass', 2600, 420, 0.5 * near, 0.75, pan, 0.02);
    this.burst('lowpass', 500, 90, 0.5 * near, 0.25, pan);
  }
  cannon(far: number, pan: number): void {
    const near = clamp(1 - far / 200);
    this.burst('lowpass', 1500, 70, 0.8 * near, 0.4, pan);
    this.tone('sine', 130, 40, 0.5 * near, 0.25);
  }
  hit(harm: number): void {
    this.burst('bandpass', 2300 + Math.random() * 900, 700, clamp(0.14 + harm * 0.02, 0, 0.6), 0.12);
    this.tone('triangle', 300 + Math.random() * 180, 130, clamp(0.1 + harm * 0.012, 0, 0.45), 0.13);
  }
  ping(up: boolean): void {
    this.tone('sine', up ? 660 : 880, up ? 990 : 560, 0.16, 0.18);
    this.tone('sine', up ? 990 : 560, up ? 1320 : 440, 0.14, 0.25, 0.14);
  }
  /** The radio opens: two short bits of static. */
  crackle(): void {
    this.burst('bandpass', 1900, 1500, 0.09, 0.05);
    this.burst('bandpass', 2600, 2000, 0.05, 0.03, 0, 0.002, 0.07);
  }
  /** The ship's horn. */
  horn(): void {
    for (const f of [98, 147, 196]) this.tone('sawtooth', f, f * 0.985, 0.07, 2.6);
  }
  click(): void {
    this.burst('highpass', 2500, 2500, 0.16, 0.03);
  }

  /** Every frame. `lock` is how close a missile site is to firing, `chased` when one is in the air. */
  steady(run: { on: number; speed: number; push: number; lock: number; chased: boolean; winch: boolean; hp: number; siren: number }): void {
    const c = this.c;
    if (!c) return;
    const t = c.currentTime;
    const r = this.rotor;
    const hurt = run.hp < 35 ? 1 + Math.sin(t * 11) * 0.06 : 1;
    r.thump.gain.setTargetAtTime(0.42 * run.on, t, 0.25);
    r.beat.frequency.setTargetAtTime((8.5 + run.push * 1.6 + run.speed * 0.02) * (0.4 + 0.6 * run.on) * hurt, t, 0.18);
    r.whine.frequency.setTargetAtTime((560 + run.push * 90) * (0.4 + 0.6 * run.on) * hurt, t, 0.3);
    r.whineGain.gain.setTargetAtTime(0.011 * run.on, t, 0.3);
    r.wash.gain.setTargetAtTime((0.018 + run.speed * 0.0011) * run.on, t, 0.2);
    this.wail.gain.gain.setTargetAtTime(0.05 * clamp(1.05 - run.siren / 260) ** 1.5, t, 0.5);
    this.winch.gain.setTargetAtTime(run.winch ? 0.06 : 0, t, 0.05);
    // The warning beeps faster as the lock closes in, and turns into a steady trill when one is coming
    if ((run.chased || run.lock > 0.02) && t > this.lockAt) {
      this.lockAt = t + (run.chased ? 0.1 : 0.42 - run.lock * 0.28);
      this.tone('square', run.chased ? 1350 : 900, run.chased ? 1350 : 900, 0.075, run.chased ? 0.055 : 0.08);
    }
  }
  setVolume(v: number): void {
    this.volume = v;
    if (this.c) this.out.gain.value = v;
  }
}
