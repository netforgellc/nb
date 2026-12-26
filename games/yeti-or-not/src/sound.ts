// Placeholder sound, made from filtered noise: wind, carving, thumps and heavy footsteps.
export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private wind!: { gain: GainNode; tone: BiquadFilterNode };
  private carve!: { gain: GainNode; tone: BiquadFilterNode };
  private stepAt = 0;
  muted = false;

  /** Browsers only allow sound after a press. */
  start(): void {
    if (this.ctx) return void this.ctx.resume();
    const c = (this.ctx = new AudioContext());
    this.out = c.createGain();
    this.out.gain.value = this.muted ? 0 : 0.8;
    this.out.connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.wind = this.loop('lowpass', 300);
    this.carve = this.loop('bandpass', 1800);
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
    src.connect(tone).connect(gain).connect(this.out);
    src.start(0, Math.random());
    return { gain, tone };
  }

  mute(on: boolean): void {
    this.muted = on;
    if (this.ctx) this.out.gain.value = on ? 0 : 0.8;
  }

  /** Called every frame. `near` is 0 to 1: how close the yeti is. */
  update(speed: number, slide: number, near: number): void {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime;
    this.wind.gain.gain.setTargetAtTime(0.015 + (speed / 22) ** 2 * 0.13, t, 0.15);
    this.wind.tone.frequency.setTargetAtTime(180 + (speed / 22) ** 2 * 750, t, 0.15);
    this.carve.gain.gain.setTargetAtTime(Math.min(0.2, slide * 0.045), t, 0.04);
    if (near > 0 && t > this.stepAt) {
      this.stepAt = t + 0.24;
      this.thump(0.12 + near * 0.6, 75);
    }
  }

  /** Something big, far away: a slow swell of very low noise. */
  rumble(): void {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 95;
    const g = c.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(1.1, t + 0.7);
    g.gain.exponentialRampToValueAtTime(0.001, t + 2.6);
    src.connect(f).connect(g).connect(this.out);
    src.start(t);
    src.stop(t + 2.7);
  }

  thump(power: number, freq = 110): void {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(freq * 5, t);
    f.frequency.exponentialRampToValueAtTime(freq, t + 0.12);
    const g = c.createGain();
    g.gain.setValueAtTime(power * 1.4, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    src.connect(f).connect(g).connect(this.out);
    src.start(t, Math.random(), 0.3);
  }
}
