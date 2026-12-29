// The dam: the river delta's last target. 1. Sink the gunboats on its lake; 2. shut the flood gate above the town, by
// hovering over it while the co-pilot pulls the brake; 3. blow its three gates. Then the lake comes down the valley, takes the
// enemy's main base with it, and the low land stays under water. With the flood gate open it takes the town too.
import { FRONT, Line } from './land';
import type { Stage } from './ship';
import type { Foe, Sim } from './sim';
import { clamp, flat, mix, rng, towards, type Spot } from './util';
import type { Zone } from './zone';

const BOATS = 3;
/** Seconds to pull the brake. */
const PULL = 2.6;
/** How fast the flood comes, in m/s. */
const SURGE = 44;
/** What drowning the town costs. */
export const DROWNED = 1500;
const JUNK = ['longboat', 'boat', 'crates', 'barrels', 'stall', 'car', 'tent', 'pickup_wreck'];

export class Dam {
  readonly x: number;
  readonly z: number;
  readonly yaw = 0;
  readonly v = 0;
  readonly s = 0;
  readonly escaped = 0;
  /** 0 asleep, 1 its turn has come, 4 it has broken. */
  stage: Stage = 0;
  /** Three gunboats, the dam's three gates, and the town's flood gate, which counts as gone when it is shut. */
  readonly parts: Foe[];
  /** How far the brake has been pulled, and how far the doors are down. */
  pull = 0;
  door = 0;
  /** Seconds since it broke. */
  t = 0;
  /** What drifts about afterwards. */
  readonly wrecks: (Spot & { yaw: number; name: string })[] = [];
  private round: Line;
  private at: number[] = [];

  constructor(private sim: Sim, lake: NonNullable<Zone['lake']>, round: Spot[], private gate: NonNullable<Zone['floodgate']>) {
    [this.x, this.z] = [lake.x, lake.z];
    this.round = new Line([...round, round[0]]);
    const boats = Array.from({ length: BOATS }, (_, i) => {
      this.at.push((i / BOATS) * this.round.length);
      const f = sim.foe('gunboat', 0, 0, 0, { asleep: true, hp: 240, full: 240, vx: 0, vz: 0 });
      f.block = { x: 0, z: 0, w: 2.6, d: 9.8, yaw: 0, top: 0 };
      return f;
    });
    const gates = [-16, 0, 16].map((x) => {
      const f = sim.foe('sluice', this.x + x, this.z + 10.5, 0, { y: 11.5, asleep: true });
      f.block = { x: this.x + x, z: this.z + 6, w: 6.8, d: 5.5, yaw: 0, top: 18.7 };
      return f;
    });
    const town = sim.foe('floodgate', gate.x, gate.z, gate.yaw, { y: 0, asleep: true });
    this.parts = [...boats, ...gates, town];
    this.sail(0);
    const r = rng(sim.zone.seed ^ 0xda4);
    for (let i = 0; i < 4000 && this.wrecks.length < 60; i++) {
      const p = { x: (r() - 0.5) * 2000, z: -450 + r() * 1300 };
      const h = sim.land.height(p.x, p.z);
      if (h > 0.4 && h < lake.flood - 1.2 && !this.wrecks.some((q) => flat(q, p) < 55)) this.wrecks.push({ ...p, yaw: r() * 6.28, name: JUNK[(r() * JUNK.length) | 0] });
    }
  }
  private get fleet(): Foe[] {
    return this.parts.slice(0, BOATS).filter((f) => f.alive);
  }
  get sluices(): Foe[] {
    return this.parts.slice(BOATS, BOATS + 3).filter((f) => f.alive);
  }
  /** The town's gate is down. */
  get shut(): boolean {
    return !this.parts[BOATS + 3].alive;
  }
  /** What to shoot now. */
  get targets(): Foe[] {
    if (this.stage !== 1) return [];
    return this.fleet.length ? this.fleet : this.sluices;
  }
  /** The flood gate, while somebody still has to shut it. */
  get brake(): (Spot & { y: number }) | null {
    return this.stage === 1 && !this.shut ? { x: this.gate.x, z: this.gate.z, y: 13 } : null;
  }
  wake(): void {
    if (this.stage) return;
    this.stage = 1;
    for (const f of this.parts.slice(0, BOATS + 3)) f.asleep = false;
  }
  restore(gone: number[]): void {
    this.wake();
    for (const i of gone) {
      const f = this.parts[i];
      if (!f) continue;
      this.sim.quiet(f);
      if (i >= BOATS && i < BOATS + 3) this.sim.land.open[i - BOATS] = true;
    }
    if (this.shut) this.door = 1;
  }

  /** The co-pilot works the winch over the gate. True while the cable is needed. */
  work(steady: boolean, dt: number): boolean {
    const b = this.brake;
    const { me } = this.sim;
    if (!b || !steady || flat(me, b) > 14) {
      this.pull = Math.max(0, this.pull - dt);
      return false;
    }
    if (me.cable > 0.97) this.pull += dt / PULL;
    if (this.pull < 1) return true;
    this.sim.quiet(this.parts[BOATS + 3]);
    const { events } = this.sim;
    events.push({ k: 'creak', x: b.x, z: b.z }, { k: 'cut', title: 'Flood gate shut', words: this.fleet.length ? 'The town is safe. Sink the gunboats on the lake' : 'The town is safe. Now blow the dam' });
    this.sim.radio('gateShut', 4, true);
    return false;
  }

  step(dt: number): void {
    const { sim } = this;
    if (this.shut) this.door = Math.min(1, this.door + dt / 2.2);
    if (this.stage === 4) return this.flood(dt);
    this.sail(dt);
    if (!this.stage) return;
    const open = this.sluices;
    // Nothing touches the gates while boats guard them
    const guarded = this.fleet.length > 0;
    for (const f of open) f.tough = guarded;
    if (!guarded) {
      sim.once(this.shut ? 'damOpen' : 'gateFirst', 5);
      if (!this.shut && open.some((f) => f.hurt < 1)) sim.once('gateWarn', 6);
    }
    this.parts.slice(BOATS, BOATS + 3).forEach((f, i) => {
      if (f.alive || sim.land.open[i]) return;
      sim.land.open[i] = true;
      if (open.length) sim.radio('sluice', 3.5, true);
    });
    if (!open.length) this.burst();
  }
  private sail(dt: number): void {
    const { land, me } = this.sim;
    this.parts.slice(0, BOATS).forEach((f, i) => {
      if (!f.alive) return;
      const fast = this.stage ? (f.mode === 'calm' ? 5 : 9) : 3;
      this.at[i] = (this.at[i] + fast * dt) % this.round.length;
      const p = this.round.place(this.at[i]);
      f.yaw = dt ? towards(f.yaw, p.yaw, 1.4 * dt) : p.yaw;
      Object.assign(f, { x: p.x, z: p.z, y: land.water(p.x, p.z), vx: Math.sin(p.yaw) * fast, vz: Math.cos(p.yaw) * fast, home: { x: p.x, z: p.z } });
      Object.assign(f.block!, { x: f.x, z: f.z, yaw: f.yaw, top: f.y + 2 });
      if (this.stage && flat(f, me) < 200 && f.mode === 'calm') [f.mode, f.last, f.forget] = ['search', { x: me.x, z: me.z }, 9];
    });
  }

  /** It gives way. */
  private burst(): void {
    const { sim } = this;
    this.stage = 4;
    sim.land.breach();
    for (let i = 0; i < 7; i++) sim.events.push({ k: 'boom', x: this.x + (i - 3) * 10, y: 6 + (i % 3) * 5, z: this.z + 10 + (i % 2) * 6, size: 1.4 + (i % 3) * 0.5 });
    sim.events.push({ k: 'creak', x: this.x, z: this.z }, { k: 'horn', x: this.x, z: this.z });
    if (this.shut) {
      sim.events.push({ k: 'cut', title: 'The dam is gone', words: 'The water is on its way to their base. Fly home over it' });
      sim.radio('damBlows', 5, true);
      return;
    }
    const { town } = this.gate;
    sim.land.town = { ...town, up: 4 };
    sim.jobs?.earn(-DROWNED, 'town flooded');
    sim.events.push({ k: 'cut', title: 'The town is flooded', words: 'Its gate was still open. Fly home over the water' });
    sim.radio('townDrowned', 6, true);
  }
  private flood(dt: number): void {
    const { sim } = this;
    const { land } = sim;
    this.t += dt;
    land.surge = Math.min(2600, 30 + this.t * SURGE);
    land.lake = mix(sim.zone.lake!.y, 11.2, clamp(this.t / 30) ** 0.7);
    if (((this.t * 60) | 0) % 5 === 0) {
      // Whatever stands low goes under as the water gets there, a few at a time
      let n = 0;
      for (const f of sim.foes) {
        if (!f.alive || n > 2 || ['hind', 'bridge', 'gunboat', 'junk', 'fisher', 'sluice', 'floodgate'].includes(f.kind)) continue;
        if (Math.hypot(f.x - this.x, f.z - this.z) > land.surge - FRONT * 0.6 || land.water(f.x, f.z) - land.height(f.x, f.z) < 0.6 || land.onBridge(f.x, f.z)) continue;
        if (f.kind === 'car') {
          [f.alive, f.away] = [false, true];
          continue;
        }
        Object.assign(f, { asleep: false, tough: false, spared: false });
        sim.strike(f, 1e5, false);
        n++;
      }
    }
    // Home, or as good as: whoever is lost on the way has still won
    if ((sim.me.state === 'parked' && this.t > 12) || this.t > 200) sim.finish('won');
  }
}
