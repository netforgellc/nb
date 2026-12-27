// Recordings (public/sounds, see CREDITS.md there), and a few warning tones made here. Without its files the game is just quieter.
import { clamp } from './util';

const LOOPS = {rotor: [0.5, 5.887], winch: [0.5, 3.0644], siren: [0.5, 15.1324], music_calm: [0.5, 77.2995], music_fight: [0.5, 58.1073]} as const;
type LoopName = keyof typeof LOOPS;
type Name = LoopName | 'gun' | 'mg' | 'cannon' | 'rocket' | 'missile' | 'boom_small' | 'boom_big' | 'boom_far' | 'hit' | 'radio' | 'horn' | 'creak';
const SHOTS: Name[] = ['gun', 'mg', 'cannon', 'rocket', 'missile', 'boom_small', 'boom_big', 'boom_far', 'hit', 'radio', 'horn', 'creak'];
/** How many of the same may sound at once. */
const MOST: Partial<Record<Name, number>> = { gun: 5, mg: 7, hit: 3, boom_small: 5, boom_big: 4, boom_far: 3 };
/** Seconds a fight goes on in the music after the last enemy has lost sight of you. */
const CALM_AFTER = 7;

interface Loop {
  gain: GainNode;
  source: AudioBufferSourceNode;
}
interface Run {
  on: number;
  speed: number;
  push: number;
  lock: number;
  chased: boolean;
  winch: boolean;
  hp: number;
  siren: number;
  playing: boolean;
  fight: boolean;
}

export class Sound {
  private c: AudioContext | null = null;
  private out!: GainNode;
  private tune!: GainNode;
  private files = new Map<Name, Promise<ArrayBuffer | null>>();
  private ready = new Map<Name, AudioBuffer>();
  private loops = new Map<LoopName, Loop>();
  private busy = new Map<Name, number>();
  private lockAt = 0;
  private fightTill = -1;
  private fighting = false;
  private struck = 0;
  volume = 0.8;
  music = 0.5;

  /** Downloads can start before the first tap; playing can't. */
  constructor() {
    const get = (n: Name) => this.files.set(n, fetch(`${import.meta.env.BASE_URL}sounds/${n}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null));
    for (const n of [...SHOTS, 'rotor', 'winch', 'siren'] as Name[]) get(n);
    // The music is bigger and waits for the rest
    void Promise.all(this.files.values()).then(() => {
      for (const n of ['music_calm', 'music_fight'] as Name[]) get(n);
      if (this.c) this.decode();
    });
  }
  /** Must be called from a press or tap. */
  start(): void {
    if (this.c) {
      void this.c.resume();
      return;
    }
    const c = (this.c = new AudioContext());
    this.out = c.createGain();
    this.out.gain.value = this.volume;
    this.tune = c.createGain();
    this.tune.gain.value = this.music;
    const press = c.createDynamicsCompressor();
    press.threshold.value = -16;
    press.ratio.value = 7;
    const soft = c.createWaveShaper();
    soft.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(((i - 512) / 512) * 1.5) / Math.tanh(1.5));
    this.out.connect(press).connect(soft).connect(c.destination);
    // Past the compressor, or every explosion would push the music down
    this.tune.connect(soft);
    this.decode();
  }
  private decode(): void {
    const c = this.c!;
    for (const [n, file] of this.files) {
      if (this.ready.has(n)) continue;
      void file.then(async (b) => {
        if (!b || this.ready.has(n) || b.byteLength === 0) return;
        try {
          const a = await c.decodeAudioData(b);
          this.ready.set(n, a);
          if (n in LOOPS && !n.startsWith('music')) this.loop(n as LoopName);
        } catch {
          // A sound this browser can't read stays silent
        }
      });
    }
  }
  /** Starts a loop, silent at first. */
  private loop(n: LoopName): Loop | null {
    const [c, b] = [this.c!, this.ready.get(n)];
    if (!b) return null;
    const source = c.createBufferSource();
    source.buffer = b;
    source.loop = true;
    [source.loopStart, source.loopEnd] = LOOPS[n];
    const gain = c.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(n.startsWith('music') ? this.tune : this.out);
    source.start(0, LOOPS[n][0]);
    const l = { gain, source };
    this.loops.set(n, l);
    return l;
  }
  private play(n: Name, loud: number, pan = 0, rate = 1, after = 0): void {
    const [c, b] = [this.c, this.ready.get(n)];
    if (!c || !b || loud < 0.012 || c.state !== 'running') return;
    const now = this.busy.get(n) ?? 0;
    if (now >= (MOST[n] ?? 4)) return;
    this.busy.set(n, now + 1);
    const s = c.createBufferSource();
    s.buffer = b;
    // Never twice quite the same
    s.playbackRate.value = rate * (0.95 + Math.random() * 0.1);
    const g = c.createGain();
    g.gain.value = loud;
    const p = c.createStereoPanner();
    p.pan.value = clamp(pan, -0.8, 0.8);
    s.connect(g).connect(p).connect(this.out);
    s.onended = () => this.busy.set(n, (this.busy.get(n) ?? 1) - 1);
    s.start(c.currentTime + after);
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
    // Close by it cracks, further off only the rumble is left, and it takes a moment to arrive
    const near = clamp(1.05 - far / 170) ** 1.4;
    const away = clamp(far / 110) * clamp(1.4 - far / 330);
    const late = Math.min(0.5, far / 340);
    if (size < 0.85) this.play('boom_small', 0.75 * near * (0.6 + size * 0.5), pan, 1.15 - size * 0.2, late);
    else this.play('boom_big', Math.min(1.1, 0.62 + size * 0.17) * near, pan, clamp(1.14 - size * 0.12, 0.72, 1.1), late);
    if (size > 0.5) this.play('boom_far', 0.55 * away * Math.min(1, size), pan, 1, late);
  }
  gun(mine: boolean, far: number, pan: number): void {
    if (mine) this.play('gun', 0.46, pan);
    else this.play('mg', 0.6 * clamp(1.05 - far / 170), pan, 1, Math.min(0.4, far / 340));
  }
  rocket(far: number, pan: number): void {
    this.play('rocket', 0.5 * clamp(1.05 - far / 200), pan);
  }
  missile(far: number, pan: number): void {
    this.play('missile', 0.7 * clamp(1.1 - far / 230), pan);
  }
  cannon(far: number, pan: number): void {
    this.play('cannon', 0.75 * clamp(1.05 - far / 210), pan, 1.05, Math.min(0.4, far / 340));
  }
  /** Flares and boost: a short, light version of a launch. */
  puff(): void {
    this.play('rocket', 0.26, 0, 1.55);
  }
  /** Every hit at another pitch, at least two half tones from the last one. Heavy ones are deeper. */
  hit(harm: number): void {
    let step = Math.random() * 11 - 5.5;
    if (Math.abs(step - this.struck) < 2) step += step > 0 ? -4 : 4;
    this.struck = step;
    this.play('hit', clamp(0.3 + harm * 0.025, 0, 0.8), (Math.random() - 0.5) * 0.5, 2 ** (step / 12) * (harm > 12 ? 0.74 : 1));
  }
  /** The radio opens. */
  crackle(): void {
    this.play('radio', 0.24);
  }
  /** The ship's horn, and its hull giving way. */
  horn(far: number, pan: number): void {
    this.play('horn', 0.7 * clamp(1.25 - far / 420, 0.15), pan);
  }
  creak(far: number, pan: number): void {
    this.play('creak', 0.8 * clamp(1.2 - far / 300, 0.15), pan, 0.85);
  }
  ping(up: boolean): void {
    this.tone('sine', up ? 660 : 880, up ? 990 : 560, 0.16, 0.18);
    this.tone('sine', up ? 990 : 560, up ? 1320 : 440, 0.14, 0.25, 0.14);
  }
  click(): void {
    this.tone('square', 1900, 900, 0.05, 0.025);
  }

  /** Every frame. `lock` is how close a missile site is to firing, `chased` when one is in the air. */
  steady(run: Run): void {
    const c = this.c;
    if (!c) return;
    const t = c.currentTime;
    const set = (n: LoopName, loud: number, soft: number, rate = 1) => {
      const l = this.loops.get(n);
      if (!l) return;
      l.gain.gain.setTargetAtTime(loud, t, soft);
      l.source.playbackRate.setTargetAtTime(rate, t, 0.25);
    };
    const hurt = run.hp < 35 ? 1 + Math.sin(t * 11) * 0.02 : 1;
    set('rotor', 0.62 * run.on * (0.85 + run.push * 0.15), 0.25, (0.93 + run.push * 0.06 + run.speed * 0.0012) * (0.72 + 0.28 * run.on) * hurt);
    set('winch', run.winch ? 0.2 : 0, 0.06);
    set('siren', 0.3 * clamp(1.05 - run.siren / 260) ** 1.5, 0.5);
    this.score(run, t);
    // The warning beeps faster as the lock closes in, and turns into a steady trill when one is coming
    if ((run.chased || run.lock > 0.02) && t > this.lockAt) {
      this.lockAt = t + (run.chased ? 0.1 : 0.42 - run.lock * 0.28);
      this.tone('square', run.chased ? 1350 : 900, run.chased ? 1350 : 900, 0.075, run.chased ? 0.055 : 0.08);
    }
  }
  /** Calm music in the air, the driving part from its start when a fight breaks out, and back some seconds after. */
  private score(run: Run, t: number): void {
    const calm = this.loops.get('music_calm') ?? (run.playing ? this.loop('music_calm') : null);
    if (run.fight && run.playing) this.fightTill = t + CALM_AFTER;
    const now = t < this.fightTill;
    if (now && !this.fighting) {
      const was = this.loops.get('music_fight');
      if (was) {
        was.gain.gain.setTargetAtTime(0, t, 0.05);
        was.source.stop(t + 0.4);
      }
      this.loop('music_fight');
    }
    this.fighting = now;
    const level = run.playing ? 1 : 0.35;
    calm?.gain.gain.setTargetAtTime(now ? 0 : level * 0.8, t, now ? 0.5 : 2.2);
    this.loops.get('music_fight')?.gain.gain.setTargetAtTime(now ? level * 1.35 : 0, t, now ? 0.35 : 2.2);
  }
  setVolume(v: number, music: number): void {
    [this.volume, this.music] = [v, music];
    if (!this.c) return;
    this.out.gain.value = v;
    this.tune.gain.value = music;
  }
  /** Quiet while the page is out of sight. */
  hush(away: boolean): void {
    if (away) void this.c?.suspend();
    else if (this.c?.state !== 'running') void this.c?.resume();
  }
}
