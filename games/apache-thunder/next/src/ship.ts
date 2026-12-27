// The warship: the coast's last target. It lies at the port's quay from the start with its guns covered. Once it is time:
// 1. strip its guns, launcher and radar while the hull shrugs everything off; 2. it casts off, and both engine stacks must
// go before it reaches open sea; 3. dead in the water it opens its missile hatches, and those are the way to sink it.
import type { Block } from './zone';
import { Line, rounded } from './land';
import { turned } from './sites';
import { clamp, ease, flat, mix, towards, type Spot } from './util';
import type { Foe, Kind, Sim } from './sim';

export type Mount = 'gun' | 'aa' | 'sam' | 'radar' | 'stack' | 'hatch';
/** Mount, kind, across, up, along, strength. */
const MOUNTS: [Mount, Kind, number, number, number, number][] = [
  ['gun', 'naval', 0, 5.2, 27, 260], ['aa', 'flak', 0, 11.4, 10, 110], ['aa', 'flak', 0, 8.9, -24, 110], ['sam', 'sam', 0, 8.4, 1, 130], ['radar', 'radar', 0, 18.9, 6, 90],
  ['stack', 'stack', 0, 7.5, -5.5, 260], ['stack', 'stack', 0, 7.5, -15, 260], ['hatch', 'hatch', 0, 4.7, 19.5, 620],
];
const SPEED = 3.6;
/** Hull and houses, for sight and shots: along, half width, half length, top. */
const SOLID: [number, number, number, number][] = [[0, 5.9, 42, 4.6], [7, 4.6, 8, 8.4], [8, 4.2, 5, 11.3], [-11, 4.5, 10, 7.4], [-25, 4.2, 4, 8.8]];
export type Stage = 0 | 1 | 2 | 3 | 4;

export class Ship {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  roll = 0;
  pitch = 0;
  v = 0;
  /** 0 asleep, 1 at the quay, 2 running, 3 dead in the water, 4 sinking. */
  stage: Stage = 0;
  s = 0;
  /** Turned back at the open sea, this many times. */
  escaped = 0;
  readonly parts: Foe[];
  readonly line: Line;
  private back = false;
  /** From its course to the quay, and how much of that is left. */
  private off: Spot = { x: 0, z: 0 };
  private side = 1;
  private sunk = 0;
  private salvo = 5;
  private blocks: Block[];

  constructor(private sim: Sim, port: Spot & { yaw: number; d: number }) {
    this.line = this.course(port);
    this.blocks = SOLID.map(([, w, d, top]) => ({ x: 0, z: 0, w, d, yaw: 0, top }));
    sim.land.moving = this.blocks;
    this.parts = MOUNTS.map(([mount, kind, , , , hp]) => sim.foe(kind, 0, 0, 0, { mount, hp, full: hp, asleep: true }));
    this.place(0);
  }
  /** Along the quay, out, and then down the longer side of the coast in deep water. */
  private course(port: Spot & { yaw: number; d: number }): Line {
    const { land } = this.sim;
    const quay = -port.d - 9 - 8;
    const ways = [1, -1].map((dir) => {
      const outs: number[] = [];
      let out = quay - 34;
      for (let a = 78; a < 1000; a += 13) {
        // As close to the shore as the depth allows
        const deep = (b: number) => [-24, -12, 0, 12, 24].every((o) => [-20, 0, 20].every((q) => {
          const p = turned(port, dir * a + q, b + o);
          return land.height(p.x, p.z) < -0.7;
        }));
        let b = Math.min(out + 9, quay - 34);
        while (!deep(b) && b > -420) b -= 4;
        const p = turned(port, dir * a, b);
        if (b <= -420 || Math.max(Math.abs(p.x), Math.abs(p.z)) > land.edge + 45 || Math.abs(b - out) > 40) break;
        outs.push((out = b));
      }
      // Gentle bends, it is a big ship: the furthest out of the neighbours, then their mean. That never cuts a corner
      const wide = (v: number[], f: (l: number[]) => number) => v.map((_, i) => f(v.slice(Math.max(0, i - 5), i + 6)));
      const soft = wide(wide(outs, (q) => Math.min(...q)), (q) => q.reduce((x, y) => x + y) / q.length);
      return [...[0, 26, 52].map((a) => turned(port, dir * a, soft[0] ?? quay)), ...soft.map((b, i) => turned(port, dir * (78 + i * 13), b))];
    });
    const best = ways.sort((p, q) => q.length - p.length)[0];
    const lies = turned(port, 0, quay);
    this.off = { x: lies.x - best[0].x, z: lies.z - best[0].z };
    return new Line(rounded(best.slice(0, 62), 2));
  }
  private place(dt: number): void {
    const p = this.line.place(clamp(this.s, 0, this.line.length - 0.1));
    const k = this.side * this.side * (3 - 2 * this.side);
    [this.x, this.z] = [p.x + this.off.x * k, p.z + this.off.z * k];
    const want = this.back ? p.yaw + Math.PI : p.yaw;
    this.yaw = dt ? towards(this.yaw, want, 0.09 * dt) : want;
    const [c, s] = [Math.cos(this.yaw), Math.sin(this.yaw)];
    this.parts.forEach((f, i) => {
      const [, , x, y, z] = MOUNTS[i];
      const was = f.yaw;
      Object.assign(f, { x: this.x + x * c + z * s, y: this.y + y, z: this.z - x * s + z * c, yaw: this.yaw });
      f.home = { x: f.x, z: f.z };
      f.aim += this.yaw - was;
      // For leading your shots
      f.vx = this.v * s;
      f.vz = this.v * c;
    });
    SOLID.forEach(([z, , , top], i) => Object.assign(this.blocks[i], { x: this.x + z * s, z: this.z + z * c, yaw: this.yaw, top: this.y + top }));
  }
  /** Which mounts are still there, of the ones that matter now. */
  left(...m: Mount[]): Foe[] {
    return this.parts.filter((f) => f.alive && m.includes(f.mount!));
  }
  get targets(): Foe[] {
    return this.stage <= 1 ? this.left('gun', 'aa', 'sam', 'radar') : this.stage === 2 ? this.left('stack') : this.stage === 3 ? this.left('hatch') : [];
  }
  /** Seconds until it is out of reach. */
  get eta(): number {
    return this.back ? Infinity : this.side * 14 + (this.line.length - this.s) / Math.max(SPEED * 0.6, this.v);
  }
  wake(): void {
    if (!this.stage) this.go(1);
  }
  private go(stage: Stage): void {
    this.stage = stage;
    for (const f of this.parts) {
      const at = f.mount === 'stack' ? 2 : f.mount === 'hatch' ? 3 : 1;
      f.asleep = stage < at || stage > 3;
    }
  }
  /** Back to how it was saved. */
  restore(gone: number[], s: number): void {
    this.s = s;
    this.side = s > 0 ? 0 : 1;
    for (const i of gone) if (this.parts[i]) this.sim.quiet(this.parts[i]);
    this.go(this.left('gun', 'aa', 'sam', 'radar').length ? 1 : this.left('stack').length ? 2 : 3);
    this.place(0);
  }
  step(dt: number): void {
    const { sim } = this;
    if (!this.stage) return;
    if (this.stage === 1 && !this.targets.length) {
      this.go(2);
      sim.events.push({ k: 'horn', x: this.x, z: this.z }, { k: 'cut', title: 'It is casting off', words: 'Hit both engine stacks before it reaches open sea' });
      sim.say('Guns are gone, and she is running for it. Hit the funnels. No funnels, no engines.', 5, false, true);
    } else if (this.stage === 2 && !this.targets.length) {
      this.go(3);
      this.salvo = 6;
      sim.events.push({ k: 'cut', title: 'Dead in the water', words: 'Its missile hatches are opening. Put everything into them' });
      sim.say('She is dead in the water. Hatches opening on the front deck. That is the ammunition. Shoot that.', 5, false, true);
    } else if (this.stage === 3 && !this.targets.length) {
      this.go(4);
      sim.events.push({ k: 'horn', x: this.x, z: this.z });
      sim.say('That was the magazine! Get clear, get clear!', 4, false, true);
    }
    // Pushed off the quay first, then ahead
    if (this.stage >= 2) this.side = Math.max(0, this.side - dt / 16);
    const run = this.stage === 2 && this.side < 0.12 ? SPEED * (this.left('stack').length === 2 ? 1 : 0.6) : 0;
    this.v = mix(this.v, run, ease(this.stage === 2 ? 0.22 : 0.3, dt));
    if (this.stage === 2) {
      if (!this.back && this.s >= this.line.length - 3) {
        this.escaped++;
        this.back = true;
        sim.events.push({ k: 'cut', title: 'It reached open sea', words: 'Our own ships turned it back. The bonus is gone, the target is not' });
        sim.say('She got out, and ran into our navy. She is coming back. We get a second go.', 5, false, true);
      } else if (this.back && this.s <= 60) this.back = false;
    }
    this.s = clamp(this.s + this.v * dt * (this.back ? -1 : 1), 0, this.line.length);
    this.roll = Math.sin(sim.t * 0.7) * 0.006 * (1 + this.v * 0.3);
    if (this.stage === 3) this.open(dt);
    if (this.stage === 4) this.sink(dt);
    this.place(dt);
  }
  /** Missiles straight out of the deck, with a warning first. */
  private open(dt: number): void {
    const { sim } = this;
    const { me } = sim;
    const f = this.left('hatch')[0];
    const near = !!f && !sim.peace && me.state === 'flying' && flat(me, f) < 210;
    this.salvo -= near ? dt : 0;
    if (!f) return;
    f.lock = near ? clamp(1 - this.salvo / 2.4) : 0;
    if (this.salvo > 0) return;
    this.salvo = 7.5;
    f.lock = 0;
    const d = flat(me, f) || 1;
    for (const k of [-1, 1]) {
      const [x, z] = [f.x + Math.cos(this.yaw) * k, f.z - Math.sin(this.yaw) * k];
      sim.shots.push({ x, y: f.y + 1.5, z, kind: 'sam', mine: false, vx: ((me.x - f.x) / d) * 9 + k * 5, vy: 26, vz: ((me.z - f.z) / d) * 9, life: 7, harm: 34, age: k > 0 ? 0 : -0.35, from: 'sam' });
      sim.events.push({ k: 'fire', x, y: f.y + 1, z, yaw: this.yaw, what: 'sam', mine: false });
    }
    sim.events.push({ k: 'launch' });
    sim.say('Two missiles! Turn hard, or put the ship between us!', 2.5, false, true);
  }
  private sink(dt: number): void {
    const { sim } = this;
    const was = this.sunk;
    this.sunk += dt;
    const t = this.sunk;
    // Explosions walk along it, then it goes down by the bow
    for (let k = 0; k < 11; k++) {
      const at = 0.15 + k * 0.62;
      if (was < at && t >= at) {
        const z = [19, 8, 30, -6, 22, -18, 12, -28, 2, 26, -12][k];
        sim.events.push({ k: 'boom', x: this.x + Math.sin(this.yaw) * z, y: Math.max(0.5, this.y + 6), z: this.z + Math.cos(this.yaw) * z, size: k === 0 ? 2.3 : k === 7 ? 1.8 : 0.8 + (k % 3) * 0.3 });
      }
    }
    if (was < 3 && t >= 3) sim.events.push({ k: 'creak', x: this.x, z: this.z });
    if (was < 0.15 && t >= 0.15) sim.blast(this.x + Math.sin(this.yaw) * 19, this.y + 5, this.z + Math.cos(this.yaw) * 19, 26, 34);
    const k = clamp((t - 1.2) / 9);
    this.pitch = 0.3 * k * k;
    this.roll = 0.28 * k * k;
    this.y = -11 * k * k;
    if (t > 8.5) sim.finish('won');
  }
}
