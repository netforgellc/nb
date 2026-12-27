// Everything you hear. The yeti, the dogs and the burp are recordings (see public/sounds/CREDITS.md). Wind, skis,
// thumps and music are made here, from noise and simple waves.
import { Music, type Tune } from './music';

const CLIPS = ['roar_0', 'roar_1', 'roar_2', 'far', 'bark_0', 'bark_1', 'munch', 'burp', 'grumble', 'squirrel', 'crowd', 'cheer', 'gasp', 'bells'] as const;
export type Clip = (typeof CLIPS)[number];
export interface Scene {
  playing: boolean;
  speed: number;
  /** How hard the skis are sliding sideways, and whether on ice. */
  slide: number;
  ice: number;
  /** 0 to 1: how close the yeti is. */
  near: number;
  tune: Tune;
  zone: number;
  /** 0 to 1: how loud the people watching are. */
  crowd?: number;
}

export function noiseOf(c: BaseAudioContext): AudioBuffer {
  const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

export class Sound {
  private ctx: AudioContext | null = null;
  private fx!: GainNode;
  private band!: GainNode;
  private noise!: AudioBuffer;
  private wind!: { gain: GainNode; tone: BiquadFilterNode };
  private carve!: { gain: GainNode; tone: BiquadFilterNode };
  private music!: Music;
  private clips = new Map<Clip, AudioBuffer>();
  private people: GainNode | null = null;
  private stepAt = 0;
  private effects = 0.8;
  private tunes = 0.6;

  /** Browsers only allow sound after a press. */
  start(): void {
    if (this.ctx) return void this.ctx.resume();
    const c = (this.ctx = new AudioContext());
    // Many sounds at once would crackle, so everything ends in a limiter.
    const end = c.createDynamicsCompressor();
    end.threshold.value = -10;
    end.ratio.value = 12;
    end.connect(c.destination);
    this.fx = c.createGain();
    this.band = c.createGain();
    this.fx.connect(end);
    this.band.connect(end);
    this.volume(this.effects, this.tunes);
    this.noise = noiseOf(c);
    this.wind = this.loop('lowpass', 300);
    this.carve = this.loop('bandpass', 1800);
    this.music = new Music(c, this.band, this.noise);
    for (const name of CLIPS)
      fetch(`${import.meta.env.BASE_URL}sounds/${name}.mp3`)
        .then((r) => r.arrayBuffer())
        .then((b) => c.decodeAudioData(b))
        .then((b) => this.clips.set(name, b))
        .catch(() => {}); // the game is fine without
  }

  /** From 0 to 1. */
  volume(effects: number, music: number): void {
    this.effects = effects;
    this.tunes = music;
    if (!this.ctx) return;
    this.fx.gain.value = effects;
    this.band.gain.value = music;
  }

  /** Stops everything when the page is put away. */
  rest(): void {
    void this.ctx?.suspend();
  }

  play(clip: Clip, loud = 1, pitch = 1, wait = 0): void {
    const b = this.clips.get(clip);
    if (!this.ctx || !b) return;
    const s = this.ctx.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = pitch * (0.95 + Math.random() * 0.1);
    const g = this.ctx.createGain();
    g.gain.value = loud;
    s.connect(g).connect(this.fx);
    s.start(this.ctx.currentTime + wait);
  }
  roar(loud = 0.8): void {
    this.play((['roar_0', 'roar_1', 'roar_2'] as const)[Math.floor(Math.random() * 3)], loud, 0.85);
  }
  bark(loud = 0.5): void {
    this.play('bark_0', loud, 1.15);
    this.play('bark_1', loud, 1.15, 0.32);
  }

  private loop(type: BiquadFilterType, freq: number) {
    const c = this.ctx!;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const tone = c.createBiquadFilter();
    tone.type = type;
    tone.frequency.value = freq;
    const gain = c.createGain();
    gain.gain.value = 0;
    src.connect(tone).connect(gain).connect(this.fx);
    src.start(0, Math.random());
    return { gain, tone };
  }

  /** Called every frame. */
  update(s: Scene): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const t = c.currentTime;
    const speed = s.playing ? s.speed : 0;
    this.wind.gain.gain.setTargetAtTime(0.015 + (speed / 22) ** 2 * 0.13, t, 0.15);
    this.wind.tone.frequency.setTargetAtTime(180 + (speed / 22) ** 2 * 750, t, 0.15);
    this.carve.gain.gain.setTargetAtTime(s.playing ? Math.min(0.2, s.slide * 0.045) : 0, t, 0.04);
    this.carve.tone.frequency.setTargetAtTime(1800 + s.ice * 2200, t, 0.1); // ice hisses higher
    if (s.playing && s.near > 0 && t > this.stepAt) {
      this.stepAt = t + 0.24;
      this.thump(0.12 + s.near * 0.6, 75);
    }
    if (s.crowd && !this.people && this.clips.has('crowd')) {
      const src = c.createBufferSource();
      src.buffer = this.clips.get('crowd')!;
      src.loop = true;
      // The recording repeats after 9 seconds, and starts again at the end, so that the join can't be heard.
      src.loopStart = 0.5;
      src.loopEnd = 9.5;
      this.people = c.createGain();
      this.people.gain.value = 0;
      src.connect(this.people).connect(this.fx);
      src.start(0, 0.5);
    }
    this.people?.gain.setTargetAtTime(s.playing ? (s.crowd ?? 0) : 0, t, 0.25);
    this.music.plan(t + 0.25, s.tune, s.zone, s.near);
  }

  /** A few rising notes: something good happened. */
  chime(notes = [12, 16, 19, 24]): void {
    const c = this.ctx;
    if (!c) return;
    notes.forEach((n, i) => {
      const o = c.createOscillator();
      const g = c.createGain();
      const t = c.currentTime + i * 0.08;
      o.type = 'triangle';
      o.frequency.value = 261.6 * 2 ** (n / 12);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
      o.connect(g).connect(this.fx);
      o.start(t);
      o.stop(t + 0.45);
    });
  }

  /** A lamp post, struck like a bell. */
  clang(loud: number): void {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime;
    [310, 742, 1190, 1873].forEach((f, i) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime((loud * 0.22) / (i + 1), t);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 1.1 - i * 0.2);
      o.connect(g).connect(this.fx);
      o.start(t);
      o.stop(t + 1.2);
    });
  }

  thump(power: number, freq = 110, wait = 0): void {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + wait;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(freq * 5, t);
    f.frequency.exponentialRampToValueAtTime(freq, t + 0.12);
    const g = c.createGain();
    g.gain.setValueAtTime(power * 1.4, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    src.connect(f).connect(g).connect(this.fx);
    src.start(t, Math.random(), 0.3);
  }
}
