// Boats out at sea, on the desert coast and at the oil fields: gunboats and armed longboats that wander about, fishermen who mean
// no harm, and at the oil platforms a pair that circles. The river delta's boats follow channels instead, see boats.ts.
import type { Foe, Kind, Sim } from './sim';
import { ease, flat, mix, rng, towards, turn, type Spot } from './util';

const ROAM: Kind[] = ['gunboat', 'junk', 'fisher', 'junk', 'gunboat', 'fisher', 'junk', 'fisher', 'fisher'];
const FAST: Partial<Record<Kind, number>> = { gunboat: 10, junk: 9, fisher: 3.5 };

export class Sea {
  readonly fleet: Foe[] = [];
  private goals = new Map<Foe, Spot>();
  private r: () => number;
  /** Deep places to sail to. */
  private water: Spot[] = [];

  constructor(private sim: Sim) {
    this.r = rng(sim.zone.seed ^ 0x5ea);
  }
  private deep(p: Spot, less = 0): boolean {
    return this.sim.land.height(p.x, p.z) < -1.4 + less && Math.max(Math.abs(p.x), Math.abs(p.z)) < this.sim.land.edge - 12;
  }
  /** Deep water all the way, on a straight line. */
  private open(a: Spot, b: Spot): boolean {
    const n = Math.ceil(flat(a, b) / 14);
    for (let i = 0; i <= n; i++) if (!this.deep({ x: mix(a.x, b.x, i / n), z: mix(a.z, b.z, i / n) })) return false;
    return true;
  }
  private launch(kind: Kind, p: Spot, yaw: number, lap?: Spot): Foe {
    const { sim } = this;
    const f = sim.foe(kind, p.x, p.z, yaw, { y: sim.land.water(p.x, p.z), vx: 0, vz: 0, afloat: true, ...(lap ? { lap } : {}) });
    const big = kind === 'gunboat';
    f.block = { x: p.x, z: p.z, w: big ? 2.6 : 1.4, d: big ? 9.8 : 6.2, yaw, top: f.y + 2 };
    this.fleet.push(f);
    return f;
  }
  /** One that circles a platform. */
  guard(kind: Kind, c: Spot, a: number): void {
    for (let k = 0; k < 24; k++) {
      const [b, d] = [a + k * 0.53, 46 - (k >> 3) * 8];
      const p = { x: c.x + Math.sin(b) * d, z: c.z + Math.cos(b) * d };
      if (this.deep(p) && !this.fleet.some((o) => flat(o, p) < 24)) return void this.launch(kind, p, b + 1.57, { x: c.x, z: c.z });
    }
  }
  /** Sends out those that wander, far apart from each other and from your base. */
  roam(): void {
    const { sim } = this;
    const m = sim.land.edge - 30;
    for (let i = 0; i < 1500 && this.water.length < 90; i++) {
      const p = { x: (this.r() * 2 - 1) * m, z: (this.r() * 2 - 1) * m };
      if (sim.land.height(p.x, p.z) < -2.5) this.water.push(p);
    }
    for (const kind of ROAM) {
      const free = this.water.filter((p) => flat(p, sim.home) > (kind === 'fisher' ? 120 : 380) && this.fleet.every((o) => flat(o, p) > 45));
      // The one furthest from the others, out of a few
      const p = Array.from({ length: 6 }, () => free[(this.r() * free.length) | 0]).filter((q) => q).sort((a, b) => this.alone(b) - this.alone(a))[0];
      if (p) this.launch(kind, p, this.r() * 6.28);
    }
  }
  private alone(p: Spot): number {
    return Math.min(999, ...this.fleet.map((o) => flat(o, p)));
  }

  step(dt: number): void {
    for (const f of this.fleet) if (f.alive) this.sail(f, dt);
  }
  /** Round its platform or on its way, or round you when it has seen you, and never aground. */
  private sail(f: Foe, dt: number): void {
    const { sim } = this;
    const c = f.lap;
    const hot = f.kind !== 'fisher' && f.mode !== 'calm' && f.forget > 0;
    let to: Spot;
    if (c || hot) {
      const mid = hot && (!c || flat(f.last, c) < 120) ? f.last : (c ?? f.last);
      const a = Math.atan2(f.x - mid.x, f.z - mid.z) + 0.6;
      to = { x: mid.x + Math.sin(a) * 45, z: mid.z + Math.cos(a) * 45 };
    } else {
      const old = this.goals.get(f);
      if (old && flat(old, f) > 25) to = old;
      else {
        const far = f.kind === 'fisher' ? 240 : 700;
        const l = this.water.filter((p) => flat(p, f) > 60 && flat(p, f) < far && flat(p, sim.home) > 200);
        let next: Spot = f;
        for (let i = 0; i < 6 && l.length && next === f; i++) {
          const p = l[(this.r() * l.length) | 0];
          if (this.open(f, p)) next = p;
        }
        this.goals.set(f, (to = { x: next.x, z: next.z }));
      }
    }
    const want = Math.atan2(to.x - f.x, to.z - f.z);
    const ahead = (yaw: number, d: number) => ({ x: f.x + Math.sin(yaw) * d, z: f.z + Math.cos(yaw) * d });
    const near = this.fleet.filter((o) => o !== f && o.alive && flat(o, f) < 40);
    const { ship } = sim;
    const free = (yaw: number) => [11, 22].every((d) => {
      const p = ahead(yaw, d);
      return this.deep(p) && (!c || flat(p, c) > 23) && !near.some((o) => flat(o, p) < 13) && !(ship && flat(ship, p) < 60);
    });
    const way = [0, 0.4, -0.4, 0.9, -0.9, 1.5, -1.5, 2.2, -2.2, 3.1].map((o) => want + o).find(free);
    // Nowhere to go: another goal next time
    if (way === undefined || Math.abs(turn(want, way)) > 1.4) this.goals.delete(f);
    f.yaw = towards(f.yaw, way ?? want, 0.95 * dt);
    const fast = way === undefined || (!c && !hot && flat(to, f) < 12) ? 0 : FAST[f.kind]! * (hot ? 1 : f.kind === 'fisher' ? 0.6 : 0.5) * (Math.abs(turn(f.yaw, way)) > 0.9 ? 0.4 : 1);
    const v = mix(Math.hypot(f.vx ?? 0, f.vz ?? 0), fast, ease(0.8, dt));
    const p = ahead(f.yaw, v * dt);
    if (this.deep(p, 0.5) && (!c || flat(p, c) > 18)) [f.x, f.z, f.vx, f.vz] = [p.x, p.z, Math.sin(f.yaw) * v, Math.cos(f.yaw) * v];
    else [f.vx, f.vz] = [0, 0];
    f.y = sim.land.water(f.x, f.z);
    f.home = { x: f.x, z: f.z };
    Object.assign(f.block!, { x: f.x, z: f.z, yaw: f.yaw, top: f.y + 2 });
  }
}
