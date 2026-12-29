// Your own base while you are away or parked: guards on their rounds and in the sandbag nests, and a launcher that sees off enemy
// helicopters. None of it can be hurt, and none of it hurts anybody: it only drives them away.
import { flies, type Foe, type Sim } from './sim';
import { CAMP, turned } from './sites';
import { flat, towards, type Point, type Spot } from './util';

/** An enemy helicopter closer to home than this gets a missile. */
const REACH = 240;
const RIFLE = 125;
/** Seconds that a helicopter stays away after one. */
const SCARED = 28;

export interface Guard extends Point {
  yaw: number;
  moving: number;
  /** The corners of its round, or none for those in the nests. */
  beat: Spot[];
  leg: number;
  wait: number;
  face: number;
}

export class Camp {
  readonly guards: Guard[] = [];
  /** The launcher: where it stands and points. */
  readonly aa: Point & { yaw: number; aim: number; wait: number };

  constructor(private sim: Sim, site: { x: number; z: number; yaw: number }) {
    const { land } = sim;
    const up = (p: Spot): Point => ({ ...p, y: land.floor(p.x, p.z) });
    for (const [x, z, yaw] of CAMP.nests) {
      const face = site.yaw + yaw;
      this.guards.push({ ...up(turned(site, x, z)), yaw: face, face, moving: 0, beat: [], leg: 0, wait: this.guards.length * 0.4 });
    }
    for (const beat of CAMP.beats) {
      const l = beat.map(([x, z]) => turned(site, x, z));
      // Two on the long round, across from each other
      for (let k = 0; k < (l.length > 2 ? 2 : 1); k++) {
        const leg = (k * l.length) >> 1;
        this.guards.push({ ...up(l[leg]), yaw: 0, face: 0, moving: 0, beat: l, leg: (leg + 1) % l.length, wait: 0 });
      }
    }
    const p = turned(site, CAMP.aa[0], CAMP.aa[1]);
    this.aa = { ...up(p), yaw: site.yaw, aim: site.yaw, wait: 0 };
  }

  step(dt: number): void {
    const { sim } = this;
    const air = sim.peace ? undefined : sim.foes.filter((f) => flies(f.kind) && f.alive && !f.away && !f.spared && flat(f, sim.home) < REACH).sort((a, b) => flat(a, sim.home) - flat(b, sim.home))[0];
    this.launcher(air, dt);
    if (flat(sim.me, sim.home) > 260) return;
    const near = sim.peace ? [] : sim.foes.filter((f) => f.alive && !f.away && !f.hidden && !f.asleep && f.kind !== 'car' && f.kind !== 'fisher' && f.kind !== 'bridge' && flat(f, sim.home) < RIFLE + 40);
    for (const g of this.guards) this.guard(g, near, dt);
  }
  private launcher(f: Foe | undefined, dt: number): void {
    const { aa, sim } = this;
    aa.wait -= dt;
    if (!f) {
      aa.aim += 0.12 * dt;
      return;
    }
    const want = Math.atan2(f.x - aa.x, f.z - aa.z);
    aa.aim = towards(aa.aim, want, 2.6 * dt);
    if (aa.wait > 0 || (f.scared ?? 0) > sim.t || Math.abs(Math.sin(aa.aim - want)) > 0.2 || Math.cos(aa.aim - want) < 0) return;
    aa.wait = 3;
    const [s, c] = [Math.sin(aa.aim), Math.cos(aa.aim)];
    const o = { x: aa.x + s * 2, y: aa.y + 3.4, z: aa.z + c * 2 };
    sim.shots.push({ ...o, kind: 'air', mine: true, show: true, vx: s * 30, vy: 22, vz: c * 30, life: 6, harm: 0, age: 0, from: 'me', to: f });
    sim.events.push({ k: 'fire', ...o, yaw: aa.aim, what: 'air', mine: true });
    f.scared = sim.t + SCARED;
    if (f.kind === 'viper') sim.ace!.shooed();
    else sim.radio('shooed', 4);
  }
  private guard(g: Guard, near: Foe[], dt: number): void {
    const { sim } = this;
    g.moving = 0;
    g.wait -= dt;
    const f = near.filter((q) => flat(q, g) < RIFLE).sort((a, b) => flat(a, g) - flat(b, g))[0];
    if (f) {
      const want = Math.atan2(f.x - g.x, f.z - g.z);
      g.yaw = towards(g.yaw, want, 5 * dt);
      if (g.wait > 0) return;
      const o = { x: g.x + Math.sin(want) * 1.2, y: g.y + 1.5, z: g.z + Math.cos(want) * 1.2 };
      // In bursts
      g.wait = Math.sin(sim.t * 2.4 + g.x) > 0 ? 0.12 : 0.7;
      const d = Math.hypot(f.x - o.x, f.y + 1.5 - o.y, f.z - o.z) || 1;
      const j = () => (Math.sin(sim.t * 91 + g.z * 7) * 0.5) * 0.06;
      sim.shots.push({ ...o, kind: 'gun', mine: true, show: true, vx: ((f.x - o.x) / d + j()) * 170, vy: ((f.y + 1.5 - o.y) / d + 0.01) * 170, vz: ((f.z - o.z) / d - j()) * 170, life: 0.7, harm: 0, age: 0, from: 'me' });
      sim.events.push({ k: 'fire', ...o, yaw: want, what: 'mg', mine: false });
      return;
    }
    if (!g.beat.length) {
      // Looks about
      g.yaw = towards(g.yaw, g.face + Math.sin(sim.t * 0.35 + g.x) * 0.7, 0.8 * dt);
      return;
    }
    if (g.wait > 0) return;
    const to = g.beat[g.leg];
    const d = flat(to, g);
    if (d < 0.6) {
      g.leg = (g.leg + 1) % g.beat.length;
      g.wait = 1.5;
      return;
    }
    g.yaw = towards(g.yaw, Math.atan2(to.x - g.x, to.z - g.z), 4 * dt);
    g.x += ((to.x - g.x) / d) * 1.5 * dt;
    g.z += ((to.z - g.z) / d) * 1.5 * dt;
    g.y = sim.land.floor(g.x, g.z);
    g.moving = 0.5;
  }
}
