// Everything you hear besides the music. Made here from pulse waves and noise, except for the visitors: they bring
// recordings from their own games (see assets/sounds/CREDITS.md).
import type { Kind } from './sim';
import type { Rule } from './glitch';
import type { Who } from './visitors';
import { file } from './files';
import { Music, pulse, type Mood } from './music';
import { rising } from './tune';

const CLIPS = ['roar_0', 'roar_1', 'munch', 'burp', 'bark_0', 'bark_1', 'rotor', 'gun', 'boom'] as const;
type Clip = (typeof CLIPS)[number];
type Wave = 'half' | 'quarter' | 'eighth' | 'triangle';
interface Tone { to?: number; wait?: number; long?: number; loud?: number; wave?: Wave; pan?: number }
/** Where something is, seen from the robot. */
export interface Place { x: number; y: number }

export interface Scene extends Mood {
  /** The robot's speed, 0 when not playing. */
  speed: number;
  /** The nearest bug that is hunting, and the helicopter. */
  hunter: Place | null;
  heli: Place | null;
}

/** Noise as old consoles made it: steps instead of a smooth hiss. */
function grit(c: BaseAudioContext): AudioBuffer {
  const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = b.getChannelData(0);
  const hold = Math.round(c.sampleRate / 14000);
  let v = 0;
  for (let i = 0; i < d.length; i++) {
    if (i % hold === 0) v = Math.random() < 0.5 ? -0.7 : 0.7;
    d[i] = v;
  }
  return b;
}
/** Fewer steps in time and loudness, like a sample on a cartridge. */
function coarse(b: AudioBuffer): void {
  const hold = Math.max(1, Math.round(b.sampleRate / 16000));
  for (let ch = 0; ch < b.numberOfChannels; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < d.length; i++) d[i] = i % hold ? d[i - 1] : Math.round(d[i] * 90) / 90;
  }
}

export class Sound {
  private c: BaseAudioContext | null = null;
  private fx!: GainNode;
  private band!: GainNode;
  private noise!: AudioBuffer;
  private waves!: Record<Exclude<Wave, 'triangle'>, PeriodicWave>;
  private clips = new Map<Clip, AudioBuffer>();
  private treads!: { gain: GainNode; tone: BiquadFilterNode };
  private rotor: GainNode | null = null;
  private chitterAt = 0;
  private alertAt = 0;
  private hunted = false;
  /** When the next note of a fast row may sound. */
  private rowAt = 0;
  music!: Music;

  constructor(private effects: number, private tunes: number) {}

  /** Browsers only allow sound after a press. Tests hand in a context of their own. */
  start(own?: BaseAudioContext): Promise<unknown> {
    if (this.c) {
      if (this.c instanceof AudioContext && this.c.state !== 'running') this.c.resume().catch(() => {});
      return Promise.resolve();
    }
    const c = (this.c = own ?? new AudioContext());
    // Many sounds at once would crackle, so everything ends in a limiter and then a soft ceiling.
    const end = c.createDynamicsCompressor();
    end.threshold.value = -12;
    end.ratio.value = 8;
    const ceiling = c.createWaveShaper();
    ceiling.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 1.2) / 1.2);
    end.connect(ceiling).connect(c.destination);
    this.fx = c.createGain();
    this.band = c.createGain();
    this.fx.connect(end);
    this.band.connect(end);
    this.volume(this.effects, this.tunes);
    this.noise = grit(c);
    this.waves = { half: pulse(c, 0.5), quarter: pulse(c, 0.25), eighth: pulse(c, 0.125) };
    this.music = new Music(c, this.band, this.noise);
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.playbackRate.value = 0.12;
    const [tone, gain] = [c.createBiquadFilter(), c.createGain()];
    tone.type = 'lowpass';
    tone.frequency.value = 200;
    gain.gain.value = 0;
    src.connect(tone).connect(gain).connect(this.fx);
    src.start();
    this.treads = { gain, tone };
    return Promise.all(CLIPS.map((name) =>
      fetch(file(`sounds/${name}.mp3`))
        .then((r) => r.arrayBuffer())
        .then((b) => c.decodeAudioData(b))
        .then((b) => {
          coarse(b);
          this.clips.set(name, b);
        })
        .catch(() => {}))); // the game is fine without
  }

  /** From 0 to 1. */
  volume(effects: number, music: number): void {
    [this.effects, this.tunes] = [effects, music];
    if (!this.c) return;
    this.fx.gain.value = effects ** 1.5 * 2;
    this.band.gain.value = music ** 1.5 * 0.8;
  }

  /** Stops everything while the page is put away. */
  rest(): void {
    if (this.c instanceof AudioContext) this.c.suspend().catch(() => {});
  }
  private get on(): boolean {
    return !!this.c && (this.c.state === 'running' || !(this.c instanceof AudioContext));
  }

  // ---------- what sounds are made of ----------
  private out(at: number, end: number, loud: number, pan = 0): GainNode {
    const g = this.c!.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(loud, at + 0.003);
    // Held for a while and then let go, or short sounds would have no body.
    g.gain.linearRampToValueAtTime(loud * 0.7, at + (end - at) * 0.45);
    g.gain.exponentialRampToValueAtTime(loud * 0.02, end);
    g.gain.linearRampToValueAtTime(0, end + 0.008);
    if (pan) {
      const p = this.c!.createStereoPanner();
      p.pan.value = Math.max(-0.7, Math.min(0.7, pan));
      g.connect(p).connect(this.fx);
    } else g.connect(this.fx);
    return g;
  }
  private tone(hz: number, { to = hz, wait = 0, long = 0.1, loud = 0.12, wave = 'quarter', pan = 0 }: Tone = {}): void {
    // Too far away to hear. Fading from nothing is also an error.
    if (!this.on || loud < 0.002) return;
    const at = this.c!.currentTime + wait;
    const o = this.c!.createOscillator();
    if (wave === 'triangle') o.type = wave;
    else o.setPeriodicWave(this.waves[wave]);
    o.frequency.setValueAtTime(hz, at);
    if (to !== hz) o.frequency.exponentialRampToValueAtTime(to, at + long);
    o.connect(this.out(at, at + long, loud, pan));
    o.start(at);
    o.stop(at + long + 0.01);
  }
  /** `rate` is how fine the noise is: 1 hisses and 0.1 rumbles. */
  private hiss(rate: number, { to = rate, wait = 0, long = 0.1, loud = 0.12, pan = 0 }: Tone = {}): void {
    // Too far away to hear. Fading from nothing is also an error.
    if (!this.on || loud < 0.002) return;
    const at = this.c!.currentTime + wait;
    const s = this.c!.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    s.playbackRate.setValueAtTime(rate, at);
    s.playbackRate.exponentialRampToValueAtTime(to, at + long);
    s.connect(this.out(at, at + long, loud, pan));
    s.start(at, Math.random());
    s.stop(at + long + 0.01);
  }
  private row(notes: number[], gap: number, o: Tone = {}): void {
    notes.forEach((hz, i) => this.tone(hz, { ...o, wait: (o.wait ?? 0) + i * gap }));
  }
  private clip(name: Clip, loud: number, pitch = 1, wait = 0, pan = 0): void {
    const b = this.clips.get(name);
    if (!this.on || !b || loud < 0.002) return;
    const c = this.c!;
    const [s, g, p] = [c.createBufferSource(), c.createGain(), c.createStereoPanner()];
    s.buffer = b;
    s.playbackRate.value = pitch * (0.96 + Math.random() * 0.08);
    g.gain.value = loud;
    p.pan.value = Math.max(-0.7, Math.min(0.7, pan));
    s.connect(g).connect(p).connect(this.fx);
    s.start(c.currentTime + wait);
  }
  /** Several at once become a quick run instead of one loud note. */
  private queue(gap: number): number {
    const now = this.c?.currentTime ?? 0;
    const at = Math.max(now, this.rowAt);
    // Never far behind what is seen
    if (at - now > 0.3) return -1;
    this.rowAt = at + gap;
    return at - now;
  }
  private far = (p: Place) => Math.max(0, 1 - Math.hypot(p.x, p.y) / 26);
  private side = (p: Place) => p.x / 16;

  // ---------- the robot ----------
  pick(n: number, kind: Kind): void {
    const wait = this.queue(0.05);
    if (wait < 0) return;
    // Up the scale, and round its top end for long lines
    const hz = rising(n <= 13 ? n - 1 : 8 + ((n - 9) % 5));
    this.tone(hz, { wait, long: 0.09, loud: 0.11 });
    this.tone(hz * 2, { wait: wait + 0.035, long: 0.07, loud: 0.05, wave: 'eighth' });
    if (kind === 'crown') this.row([12, 14, 15, 17].map(rising), 0.055, { wait: wait + 0.05, long: 0.16, loud: 0.09, wave: 'eighth' });
  }
  throw(): void {
    this.tone(330, { to: 990, long: 0.09, loud: 0.11 });
    this.hiss(0.9, { to: 0.35, long: 0.1, loud: 0.06 });
  }
  empty(): void {
    this.row([150, 120], 0.07, { long: 0.06, loud: 0.09, wave: 'half' });
  }
  splat(at: Place): void {
    const loud = this.far(at);
    this.hiss(0.3, { to: 0.12, long: 0.1, loud: 0.09 * loud, pan: this.side(at) });
    this.tone(260, { to: 90, long: 0.08, loud: 0.07 * loud, wave: 'triangle', pan: this.side(at) });
  }
  cut(): void {
    this.hiss(0.8, { to: 0.4, long: 0.06, loud: 0.16 });
    this.row([622, 466, 311], 0.07, { long: 0.09, loud: 0.13, wave: 'half' });
  }
  hit(): void {
    this.hiss(0.3, { to: 0.05, long: 0.45, loud: 0.26 });
    this.tone(320, { to: 55, long: 0.42, loud: 0.2, wave: 'half' });
  }
  feed(i: number): void {
    const wait = this.queue(0.03);
    if (wait < 0) return;
    this.tone(rising(i <= 14 ? i : 10 + (i % 5)), { wait, long: 0.12, loud: 0.13, wave: 'half' });
    this.hiss(0.22, { wait, long: 0.05, loud: 0.06 });
  }
  /** Grander for a longer line. */
  deliver(n: number): void {
    const notes = [0, 2, 3, 5, 7, 8, 10].slice(0, Math.min(7, 3 + Math.floor(n / 5))).map(rising);
    this.row(notes, 0.06, { wait: 0.04, long: 0.16, loud: 0.19 });
    for (const k of [0, 2, 3]) this.tone(notes[notes.length - 1] * [1, 1, 0.75, 0.5][k], { wait: 0.04 + notes.length * 0.06, long: 0.55, loud: 0.12, wave: 'eighth' });
  }
  saved(): void {
    this.row([784, 1175], 0.05, { long: 0.1, loud: 0.11, wave: 'eighth' });
  }
  refund(): void {
    this.row([988, 1319], 0.06, { long: 0.09, loud: 0.09 });
  }

  // ---------- bugs ----------
  smash(at: Place, fake: boolean): void {
    const [loud, pan] = [0.4 + 0.6 * this.far(at), this.side(at)];
    this.hiss(0.7, { to: 0.12, long: 0.22, loud: 0.24 * loud, pan });
    this.tone(420, { to: 70, long: 0.16, loud: 0.16 * loud, wave: 'half', pan });
    // Blocks scattering
    for (let i = 0; i < 4; i++) this.tone(500 + Math.random() * 900, { wait: 0.08 + i * 0.045, long: 0.03, loud: 0.05 * loud, wave: 'eighth', pan });
    if (fake) this.row([7, 9, 10, 12].map(rising), 0.07, { wait: 0.15, long: 0.18, loud: 0.11, wave: 'eighth' });
  }
  fake(at: Place): void {
    const pan = this.side(at);
    this.tone(180, { to: 900, long: 0.28, loud: 0.16, wave: 'half', pan });
    for (const i of [0, 1, 2]) this.hiss(0.5, { wait: 0.34 + i * 0.13, long: 0.04, loud: 0.16, pan });
  }

  // ---------- glitches ----------
  tear(): void {
    for (let i = 0; i < 6; i++) this.hiss(0.15 + Math.random() * 0.9, { wait: i * 0.05 + Math.random() * 0.02, long: 0.035, loud: 0.11 });
    this.tone(200, { to: 90, long: 0.3, loud: 0.09, wave: 'half' });
  }
  /** Each has its own call, so you know which one is coming. */
  warn(rule: Rule): void {
    if (rule === 'ice') this.row([2093, 1568, 2093, 1568, 2637], 0.09, { long: 0.2, loud: 0.17, wave: 'eighth' });
    if (rule === 'wrap') this.row([440, 659, 440, 659, 440, 659], 0.11, { long: 0.1, loud: 0.12 });
    if (rule === 'dark') [660, 550, 440, 330].forEach((hz, i) => this.tone(hz, { to: hz * 0.8, wait: i * 0.16, long: 0.17, loud: 0.13, wave: 'half' }));
    if (rule === 'tilt') [0, 1].forEach((i) => this.tone(i ? 880 : 300, { to: i ? 300 : 880, wait: i * 0.34, long: 0.33, loud: 0.12 }));
  }
  glitch(): void {
    for (let i = 0; i < 5; i++) this.hiss([1, 0.2, 0.6, 0.1, 0.4][i], { wait: i * 0.045, long: 0.045, loud: 0.17 });
    this.tone(70, { to: 560, long: 0.24, loud: 0.13, wave: 'half' });
  }
  calm(): void {
    this.row([523, 784, 1047], 0.08, { long: 0.16, loud: 0.09 });
  }
  tip(): void {
    this.tone(170, { to: 75, long: 0.5, loud: 0.13, wave: 'half' });
    this.hiss(0.09, { to: 0.05, long: 0.4, loud: 0.1 });
  }
  warp(): void {
    this.row([392, 523, 659, 784, 1047, 1319], 0.028, { long: 0.07, loud: 0.12, wave: 'eighth' });
  }

  // ---------- visitors ----------
  visitor(who: Who): void {
    if (who === 'yeti') this.clip(Math.random() < 0.5 ? 'roar_0' : 'roar_1', 0.75, 0.85);
    if (who === 'snake') this.bark(0.5);
    if (who === 'fireworks') this.row([523, 659, 784, 1047, 784, 1047], 0.09, { long: 0.12, loud: 0.12 });
    if (who === 'heli') this.row([330, 330, 330], 0.14, { long: 0.08, loud: 0.13, wave: 'half' });
  }
  private bark(loud: number, pitch = 1.3): void {
    this.clip('bark_0', loud, pitch);
    this.clip('bark_1', loud, pitch, 0.28);
  }
  /** The yeti chews. The dog only snaps something up. */
  munch(at: Place, dog: boolean): void {
    this.clip('munch', (dog ? 0.35 : 0.7) * (0.3 + 0.7 * this.far(at)), dog ? 1.35 : 0.95, 0, this.side(at));
  }
  full = () => this.clip('burp', 0.8, 0.9);
  drop(at: Place): void {
    this.clip('bark_1', 0.45, 1.55, 0, this.side(at));
    this.row([784, 659, 523, 392], 0.05, { wait: 0.1, long: 0.07, loud: 0.09 });
  }
  strafe(at: Place): void {
    for (let i = 0; i < 12; i++) this.clip('gun', (0.16 + Math.random() * 0.06) * (0.5 + 0.5 * this.far(at)), 0.95 + Math.random() * 0.1, i * 0.105, this.side(at));
  }
  /** A shell on its way down. */
  shell(at: Place, long: number): void {
    this.tone(2100, { to: 620, long, loud: 0.045 * (0.3 + 0.7 * this.far(at)), wave: 'triangle', pan: this.side(at) });
  }
  burst(at: Place): void {
    const [loud, pan] = [0.35 + 0.65 * this.far(at), this.side(at)];
    this.clip('boom', 0.6 * loud, 1.15, 0, pan);
    for (let i = 0; i < 9; i++) this.hiss(1.2, { wait: 0.15 + i * 0.05 + Math.random() * 0.04, long: 0.025, loud: 0.06 * loud, pan: pan + (Math.random() - 0.5) * 0.6 });
  }

  // ---------- the screen ----------
  tick(last: boolean): void {
    this.tone(last ? 1319 : 988, { long: 0.06, loud: 0.13, wave: 'half' });
  }
  /** Copper, silver or gold. */
  offer(tier: number): void {
    this.row([[0, 2, 3, 5], [0, 2, 3, 5, 7], [0, 2, 3, 5, 7, 8, 10]][tier].map(rising), 0.075, { long: 0.2, loud: 0.12 });
  }
  /** A chip clicks into its socket and powers up. */
  plug(): void {
    this.hiss(0.6, { long: 0.03, loud: 0.15 });
    this.hiss(0.3, { wait: 0.3, long: 0.05, loud: 0.17 });
    this.row([523, 784, 1047], 0.05, { wait: 0.36, long: 0.18, loud: 0.11 });
  }
  press(): void {
    this.tone(660, { long: 0.04, loud: 0.07 });
  }
  over(why: 'clock' | 'bug'): void {
    if (why === 'bug') this.hit();
    [523, 494, 440, 392, 330].forEach((hz, i) => this.tone(hz, { to: hz * 0.94, wait: 0.15 + i * 0.17, long: i === 4 ? 0.7 : 0.17, loud: 0.13 }));
    this.tone(165, { to: 82, wait: 0.83, long: 0.7, loud: 0.13, wave: 'triangle' });
  }

  /** Called every frame. */
  update(s: Scene, dt: number): void {
    if (!this.on) return;
    const t = this.c!.currentTime;
    this.music.update(s, dt);
    const fast = Math.min(1, s.speed / 9);
    this.treads.gain.gain.setTargetAtTime(fast * 0.05, t, 0.06);
    this.treads.tone.frequency.setTargetAtTime(160 + fast * 260, t, 0.08);
    // The nearest hunter chitters, faster and louder as it gets close.
    const gap = s.hunter ? Math.hypot(s.hunter.x, s.hunter.y) : 99;
    if (s.hunter && gap < 12) {
      const near = 1 - gap / 12;
      if (!this.hunted && t > this.alertAt) {
        this.row([1175, 1568], 0.06, { long: 0.07, loud: 0.08, wave: 'eighth', pan: this.side(s.hunter) });
        this.alertAt = t + 4;
      }
      if (t > this.chitterAt) {
        this.chitterAt = t + 0.3 - near * 0.17;
        for (const i of [0, 1, 2]) this.tone(1500 + i * 260, { wait: i * 0.022, long: 0.016, loud: 0.02 + near * 0.05, wave: 'eighth', pan: this.side(s.hunter) });
      }
    }
    this.hunted = !!s.hunter;
    if (s.heli && !this.rotor && this.clips.has('rotor')) {
      const src = this.c!.createBufferSource();
      src.buffer = this.clips.get('rotor')!;
      src.loop = true;
      // The recording starts again at its end, so that the join can't be heard.
      [src.loopStart, src.loopEnd] = [0.5, 6.5571];
      this.rotor = this.c!.createGain();
      this.rotor.gain.value = 0;
      src.connect(this.rotor).connect(this.fx);
      src.start(0, src.loopStart);
    }
    this.rotor?.gain.setTargetAtTime(s.heli ? 0.12 + 0.4 * this.far(s.heli) : 0, t, 0.25);
  }
}
