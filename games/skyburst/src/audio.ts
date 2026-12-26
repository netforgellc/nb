// Every sound is made from noise and simple waves, so there is nothing to download.
type Ctx = AudioContext;

export class Sound {
  private ctx: Ctx | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private hiss: GainNode | null = null;
  /** Where the next sound goes: straight out, or out and off the hills as well. */
  private to!: AudioNode;
  private hills!: GainNode;
  private claps!: AudioBuffer;
  /** 0 up by the shed, 1 at the water's edge. Set every frame. */
  shore = 0;

  /** Browsers only allow sound after a tap or key press, so call this from one. */
  start(): void {
    if (this.ctx) return void this.ctx.resume();
    try {
      this.ctx = new AudioContext();
    } catch {
      return;
    }
    const c = this.ctx;
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -14;
    limit.ratio.value = 8;
    this.out = c.createGain();
    this.out.gain.value = 0.8;
    // Round off whatever still gets past the limiter, so a big finale is loud but never crackly
    const less = c.createGain();
    const round = c.createWaveShaper();
    less.gain.value = 0.25;
    round.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh(((i - 1024) / 1024) * 4 * 1.1) * 0.95);
    this.out.connect(limit).connect(less).connect(round).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.to = this.out;
    this.echo();
    this.clapping();
    this.lake();
    this.laps();
    this.crickets();
    this.owl();
  }
  /** Loud sounds roll back off the hills across the lake for a few seconds. */
  private echo(): void {
    const c = this.ctx!;
    const len = Math.floor(c.sampleRate * 4);
    const ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < len; i++) {
        const t = i / c.sampleRate;
        // Three ridges answer one after another, each softer and duller than the last
        let v = 0;
        for (const [late, much, long] of [[0.55, 1, 0.5], [1.25 + ch * 0.12, 0.7, 0.7], [2.1 - ch * 0.15, 0.42, 0.9]]) if (t > late) v += much * Math.min(1, (t - late) * 14) * Math.exp(-(t - late) / long * 2.4);
        low += ((Math.random() * 2 - 1) * v - low) * (0.22 / (1 + t));
        d[i] = low;
      }
    }
    const far = c.createConvolver();
    far.buffer = ir;
    const back = c.createGain();
    back.gain.value = 0.55;
    this.hills = c.createGain();
    this.hills.connect(this.out);
    this.hills.connect(far).connect(back).connect(this.out);
  }
  /** Play everything `f` makes through the hills. */
  private outdoors(f: () => void): void {
    this.to = this.hills;
    f();
    this.to = this.out;
  }
  /** Three seconds of a few hundred people clapping. */
  private clapping(): void {
    const c = this.ctx!;
    const len = c.sampleRate * 3;
    this.claps = c.createBuffer(1, len, c.sampleRate);
    const d = this.claps.getChannelData(0);
    for (let person = 0; person < 46; person++) {
      const every = 0.19 + Math.random() * 0.12;
      const loud = 0.03 + Math.random() * 0.09;
      const tone = 700 + Math.random() * 1100;
      for (let t = Math.random() * every; t < 3; t += every * (0.9 + Math.random() * 0.2)) {
        const from = Math.floor(t * c.sampleRate);
        for (let i = 0; i < c.sampleRate * 0.02; i++) d[(from + i) % len] += (Math.random() * 2 - 1) * loud * Math.exp(-i / (c.sampleRate * 0.004)) * (0.4 + 0.6 * Math.sin((i / c.sampleRate) * tone * 6.283));
      }
    }
  }
  /** The crowd across the lake. Strength is 0 to 1. */
  crowd(kind: 'ooh' | 'cheer' | 'aww' | 'applause', strength: number): void {
    if (!this.ctx) return;
    const c = this.ctx;
    const at = c.currentTime + 1.05; // they are 360 metres away
    const bus = c.createGain();
    const air = c.createBiquadFilter();
    air.type = 'lowpass';
    air.frequency.value = 2300;
    bus.gain.value = 0.11 + 0.13 * strength;
    bus.connect(air).connect(this.out);
    const long = { ooh: 1.7, cheer: 2.6, aww: 1.6, applause: 0 }[kind];
    // Many voices, each a buzzy note shaped by two mouth sounds
    const people = kind === 'applause' ? 0 : kind === 'cheer' ? 18 : 13;
    for (let i = 0; i < people; i++) {
      const o = c.createOscillator();
      const g = c.createGain();
      const from = at + Math.random() * (kind === 'cheer' ? 0.9 : 0.28);
      const len = long * (0.7 + Math.random() * 0.4);
      const hz = (i % 3 ? 210 : 120) * (0.85 + Math.random() * 0.45);
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(hz, from);
      o.frequency.linearRampToValueAtTime(hz * { ooh: 1.22, cheer: 1.35, aww: 1.04, applause: 1 }[kind], from + len * 0.3);
      o.frequency.linearRampToValueAtTime(hz * { ooh: 0.92, cheer: 1.1, aww: 0.68, applause: 1 }[kind], from + len);
      g.gain.setValueAtTime(0.0001, from);
      g.gain.linearRampToValueAtTime(0.22 + Math.random() * 0.12, from + 0.16);
      g.gain.linearRampToValueAtTime(0.0001, from + len);
      for (const [f, much] of kind === 'ooh' ? [[340, 1], [820, 0.35]] : [[730, 1], [1180, 0.7]]) {
        const mouth = c.createBiquadFilter();
        const m = c.createGain();
        mouth.type = 'bandpass';
        mouth.Q.value = 4.5;
        mouth.frequency.value = f * (0.92 + Math.random() * 0.16);
        m.gain.value = much;
        o.connect(mouth).connect(m).connect(g);
      }
      g.connect(bus);
      o.start(from);
      o.stop(from + len + 0.05);
    }
    if (kind !== 'cheer' && kind !== 'applause') return;
    const s = c.createBufferSource();
    const g = c.createGain();
    const last = kind === 'cheer' ? 2.4 : 2.2 + 4.5 * strength;
    s.buffer = this.claps;
    s.loop = true;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(kind === 'cheer' ? 4 : 9, at + 0.7);
    g.gain.setTargetAtTime(0, at + last, 0.55);
    s.connect(g).connect(bus);
    s.start(at, Math.random() * 2);
    s.stop(at + last + 3);
  }
  /** A boat sounding its horn, once or twice. */
  horn(distance: number): void {
    if (!this.ctx) return;
    const c = this.ctx;
    const first = c.currentTime + distance / 343 + 0.6 + Math.random();
    const hz = 185 + Math.random() * 70;
    for (const [late, long] of Math.random() < 0.5 ? [[0, 0.9]] : [[0, 0.35], [0.5, 0.8]])
      for (const k of [1, 1.26]) {
        const o = c.createOscillator();
        const f = c.createBiquadFilter();
        const g = c.createGain();
        const at = first + late;
        o.type = 'sawtooth';
        o.frequency.value = hz * k;
        f.type = 'lowpass';
        f.frequency.value = 850;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(0.05, at + 0.06);
        g.gain.setValueAtTime(0.05, at + long - 0.1);
        g.gain.linearRampToValueAtTime(0.0001, at + long);
        o.connect(f).connect(g).connect(this.hills);
        o.start(at);
        o.stop(at + long + 0.02);
      }
  }
  /** Small waves turning over on the stones, louder when you stand near them. */
  private laps(): void {
    const lap = () => {
      if (this.ctx?.state === 'running') {
        const at = this.ctx.currentTime;
        const vol = 0.012 + 0.07 * this.shore * (0.5 + Math.random() * 0.5);
        this.rush(at, 1.1, vol, 'bandpass', 500, 1300, 0.45);
        this.rush(at + 0.6, 1.3, vol * 0.6, 'bandpass', 2600, 1500, 0.25);
      }
      setTimeout(lap, 1700 + Math.random() * 2300);
    };
    lap();
  }
  private owl(): void {
    const hoot = () => {
      if (this.ctx?.state === 'running') {
        const c = this.ctx;
        for (const [late, long] of [[0, 0.22], [0.5, 0.16], [0.72, 0.5]]) {
          const o = c.createOscillator();
          const g = c.createGain();
          const at = c.currentTime + late;
          o.frequency.setValueAtTime(370, at);
          o.frequency.linearRampToValueAtTime(330, at + long);
          g.gain.setValueAtTime(0.0001, at);
          g.gain.linearRampToValueAtTime(0.02, at + 0.05);
          g.gain.linearRampToValueAtTime(0.0001, at + long);
          o.connect(g).connect(this.hills);
          o.start(at);
          o.stop(at + long + 0.02);
        }
      }
      setTimeout(hoot, 35000 + Math.random() * 60000);
    };
    setTimeout(hoot, 14000);
  }
  pause(on: boolean): void {
    if (on) void this.ctx?.suspend();
    else void this.ctx?.resume();
  }

  private rush(at: number, dur: number, vol: number, type: BiquadFilterType, from: number, to: number, attack = 0.004): void {
    const c = this.ctx!;
    const s = c.createBufferSource();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    s.buffer = this.noise;
    f.type = type;
    f.frequency.setValueAtTime(from, at);
    f.frequency.exponentialRampToValueAtTime(to, at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    s.connect(f).connect(g).connect(this.to);
    s.start(at, Math.random() * 1.5);
    s.stop(at + dur);
  }
  private thud(at: number, dur: number, vol: number, from: number, to: number): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + dur * 0.6);
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(this.to);
    o.start(at);
    o.stop(at + dur);
  }

  private lake(): void {
    const c = this.ctx!;
    const s = c.createBufferSource();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    const lfo = c.createOscillator();
    const depth = c.createGain();
    s.buffer = this.noise;
    s.loop = true;
    f.type = 'lowpass';
    f.frequency.value = 420;
    g.gain.value = 0.02;
    lfo.frequency.value = 0.23;
    depth.gain.value = 0.013;
    lfo.connect(depth).connect(g.gain);
    s.connect(f).connect(g).connect(this.out);
    s.start();
    lfo.start();
  }
  private crickets(): void {
    const c = this.ctx!;
    for (const [hz, rate, pan] of [
      [4300, 0.9, -0.6],
      [4750, 1.25, 0.7],
    ]) {
      const chirp = () => {
        if (c.state === 'running') {
          for (let i = 0; i < 3; i++) {
            const at = c.currentTime + i * 0.055;
            const o = c.createOscillator();
            const g = c.createGain();
            const p = c.createStereoPanner();
            p.pan.value = pan;
            o.frequency.value = hz;
            g.gain.setValueAtTime(0, at);
            g.gain.linearRampToValueAtTime(0.007, at + 0.012);
            g.gain.linearRampToValueAtTime(0, at + 0.04);
            o.connect(g).connect(p).connect(this.out);
            o.start(at);
            o.stop(at + 0.05);
          }
        }
        setTimeout(chirp, (0.7 + Math.random() * 0.6) * rate * 1000);
      };
      chirp();
    }
  }

  fuse(on: boolean): void {
    if (!this.ctx) return;
    const c = this.ctx;
    this.hiss?.gain.setTargetAtTime(0, c.currentTime, 0.03);
    this.hiss = null;
    if (!on) return;
    const s = c.createBufferSource();
    const f = c.createBiquadFilter();
    const g = (this.hiss = c.createGain());
    s.buffer = this.noise;
    s.loop = true;
    f.type = 'highpass';
    f.frequency.value = 3800;
    g.gain.setValueAtTime(0, c.currentTime);
    g.gain.linearRampToValueAtTime(0.09, c.currentTime + 0.15);
    s.connect(f).connect(g).connect(this.out);
    s.start();
    s.stop(c.currentTime + 60);
  }
  /** A little clink for picking up and placing parts. */
  clink(up: boolean): void {
    if (!this.ctx) return;
    const at = this.ctx.currentTime;
    this.thud(at, 0.09, 0.1, up ? 1900 : 1250, up ? 2300 : 900);
    this.rush(at, 0.05, 0.12, 'bandpass', 4200, 2400);
  }
  /** A shell dropping onto grass, or a player doing the same. */
  thump(distance: number): void {
    if (!this.ctx) return;
    const at = this.ctx.currentTime + distance / 343;
    const near = 1 / (1 + distance * 0.04);
    this.thud(at, 0.22, 0.6 * near, 110, 45);
    this.rush(at, 0.12, 0.25 * near, 'lowpass', 900, 200);
  }
  /** Wood giving way as a tube falls over. */
  creak(distance: number): void {
    if (!this.ctx) return;
    const at = this.ctx.currentTime;
    for (let i = 0; i < 5; i++) this.thud(at + i * 0.1, 0.09, 0.16 / (1 + distance * 0.05), 320 - i * 25, 210);
  }
  quack(distance: number): void {
    if (!this.ctx) return;
    const c = this.ctx;
    const vol = 0.16 / (1 + distance * 0.05);
    for (let i = 0; i < 3; i++) {
      const at = c.currentTime + distance / 343 + 0.15 + i * 0.19;
      const o = c.createOscillator();
      const f = c.createBiquadFilter();
      const g = c.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(330 - i * 20, at);
      o.frequency.exponentialRampToValueAtTime(190, at + 0.14);
      f.type = 'bandpass';
      f.frequency.value = 1150;
      f.Q.value = 3;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(vol, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.15);
      o.connect(f).connect(g).connect(this.out);
      o.start(at);
      o.stop(at + 0.16);
    }
  }
  /** Everything goes quiet and your ears ring for a few seconds. */
  ring(): void {
    if (!this.ctx) return;
    const c = this.ctx;
    const at = c.currentTime + 0.12;
    this.out.gain.cancelScheduledValues(at);
    this.out.gain.setTargetAtTime(0.12, at, 0.05);
    this.out.gain.setTargetAtTime(0.8, at + 1.6, 0.9);
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.value = 3700;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.02, at + 0.1);
    g.gain.linearRampToValueAtTime(0, at + 3.6);
    o.connect(g).connect(c.destination);
    o.start(at);
    o.stop(at + 3.7);
  }
  /** The hollow "foomp" of a Roman candle's shot. */
  foomp(distance: number): void {
    if (!this.ctx) return;
    const at = this.ctx.currentTime + distance / 343;
    const near = 1 / (1 + distance * 0.04);
    this.thud(at, 0.2, 0.55 * near, 210, 70);
    this.rush(at, 0.16, 0.3 * near, 'bandpass', 1400, 400);
  }
  /** A rocket tearing off: a rising rush that fades as it goes. */
  whoosh(distance: number, seconds: number): void {
    if (!this.ctx) return;
    const at = this.ctx.currentTime + distance / 343;
    const near = 1 / (1 + distance * 0.04);
    this.rush(at, seconds, 0.6 * near, 'bandpass', 700, 3800, 0.06);
    this.rush(at, seconds * 1.5, 0.3 * near, 'lowpass', 1600, 300, 0.05);
    this.thud(at, 0.25, 0.35 * near, 160, 60);
  }
  /** A fountain's roar, for as long as each layer lasts. `power` is about 1 for an ordinary one. */
  roar(distance: number, layers: { start: number; burn: number; power: number; crackle: boolean }[]): void {
    if (!this.ctx) return;
    const c = this.ctx;
    const s = c.createBufferSource();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    const near = 1 / (1 + distance * 0.09);
    const from = c.currentTime + distance / 343;
    s.buffer = this.noise;
    s.loop = true;
    f.type = 'bandpass';
    f.Q.value = 0.4;
    g.gain.setValueAtTime(0, from);
    let end = from;
    for (const l of layers) {
      const at = from + l.start;
      f.frequency.setTargetAtTime(1500 + 900 * l.power, at, 0.15);
      g.gain.setTargetAtTime(0.16 * l.power * near, at, 0.12);
      if (l.crackle) for (let t = 0.6; t < l.burn; t += 0.05 + Math.random() * 0.09) this.rush(at + t, 0.025, (0.05 + Math.random() * 0.1) * near * 2, 'bandpass', 3000 + Math.random() * 2500, 1800, 0.002);
      end = at + l.burn;
    }
    g.gain.setTargetAtTime(0, end, 0.18);
    s.connect(f).connect(g).connect(this.out);
    s.start(from);
    s.stop(end + 1.2);
  }
  splash(distance: number): void {
    if (!this.ctx) return;
    const at = this.ctx.currentTime + distance / 343;
    this.rush(at, 0.7, 0.5, 'bandpass', 900, 300, 0.02);
    this.rush(at + 0.15, 1.8, 0.14, 'highpass', 3000, 5000, 0.1);
  }
  whistle(distance: number, seconds: number): void {
    if (!this.ctx) return;
    const c = this.ctx;
    const at = c.currentTime + distance / 343;
    const o = c.createOscillator();
    const g = c.createGain();
    const lfo = c.createOscillator();
    const wob = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(2900, at);
    o.frequency.linearRampToValueAtTime(1500, at + seconds);
    lfo.frequency.value = 17;
    wob.gain.value = 70;
    lfo.connect(wob).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.1, at + 0.15);
    g.gain.exponentialRampToValueAtTime(0.012, at + seconds);
    o.connect(g).connect(this.out);
    for (const x of [o, lfo]) {
      x.start(at);
      x.stop(at + seconds);
    }
  }
  lift(distance: number): void {
    if (!this.ctx) return;
    const at = this.ctx.currentTime + distance / 343;
    const near = 1 / (1 + distance * 0.03);
    this.outdoors(() => {
      this.thud(at, 0.35, 0.9 * near, 130, 38);
      this.rush(at, 0.4, 0.6 * near, 'lowpass', 1800, 120);
    });
    this.rush(at + 0.05, 1.6, 0.1 * near, 'bandpass', 2600, 700, 0.1);
  }
  /** Sound is slower than light, so the boom arrives after the flash and then rolls off the hills. */
  boom(distance: number, size: number): void {
    if (!this.ctx) return;
    const at = this.ctx.currentTime + distance / 343;
    const vol = size * Math.min(1, 95 / distance);
    this.outdoors(() => {
      this.thud(at, 0.9, vol, 95, 26);
      this.rush(at, 0.16, 0.5 * vol, 'lowpass', 5000, 900);
      this.rush(at, 1.5, 0.75 * vol, 'lowpass', 700, 60);
    });
  }
  crackle(distance: number, after: number): void {
    if (!this.ctx) return;
    const at = this.ctx.currentTime + distance / 343 + after;
    for (let i = 0; i < 70; i++)
      this.rush(at + Math.random() * 1.2, 0.03, 0.05 + Math.random() * 0.13, 'bandpass', 2500 + Math.random() * 3000, 1500, 0.002);
  }
}
