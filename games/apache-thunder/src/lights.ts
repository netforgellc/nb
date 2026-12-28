// Searchlights, on their stands and under patrol helicopters. A beam sweeps its base until it finds you, then hangs on to you.
// While it has you, every gun around aims better. Speed, cover, distance, a shot at the lamp or a power cut get you out of it.
import type { Foe, Sim } from './sim';
import { clamp, ease, flat, type Point, type Spot } from './util';

/** How high the lamp turns, on its stand and under a helicopter. */
export const LAMP = 4.85;
const BELLY = -1.1;
/** How far it reaches, and how fast its spot can run after you. You are faster in a straight line. */
const REACH = 112;
const CHASE = 25;
const NEAR = 340;

export interface Beam {
  f: Foe;
  from: Point;
  /** Where it lights the ground, and how wide. */
  spot: Spot;
  wide: number;
  on: boolean;
  /** 0 to 1: how firmly it has you. At 1 the guns know. */
  hold: number;
}

export class Lights {
  readonly beams: Beam[] = [];
  /** 0 to 1: how well lit you are. */
  lit = 0;
  /** Times you were caught. */
  caught = 0;
  private said = -99;

  constructor(private sim: Sim) {
    for (const f of sim.foes) if (f.kind === 'light') this.add(f);
  }
  add(f: Foe): void {
    this.beams.push({ f, from: { x: f.x, y: f.y, z: f.z }, spot: { x: f.x, z: f.z }, wide: 8, on: false, hold: 0 });
  }
  /** The beam that has you, if one does. */
  get holder(): Beam | null {
    return this.beams.reduce<Beam | null>((a, b) => (b.hold >= 1 && (!a || flat(b.from, this.sim.me) < flat(a.from, this.sim.me)) ? b : a), null);
  }

  step(dt: number): void {
    const { sim } = this;
    const { me, t } = sim;
    for (let i = this.beams.length - 1; i >= 0; i--) if (!this.beams[i].f.alive && this.beams[i].f.kind === 'hind') this.beams.splice(i, 1);
    let held = false;
    for (const b of this.beams) {
      const { f } = b;
      const air = f.kind === 'hind';
      b.on = f.alive && !f.away && (air || !!sim.net?.powered(f.site));
      if (!b.on || flat(f, me) > NEAR) {
        b.hold = 0;
        // Its light goes along with it, also while nobody looks
        if (air) b.spot = { x: f.x + Math.sin(f.yaw) * 19, z: f.z + Math.cos(f.yaw) * 19 };
        continue;
      }
      const [s, c] = [Math.sin(f.yaw), Math.cos(f.yaw)];
      b.from = air ? { x: f.x + s * 3.2, y: f.y + BELLY, z: f.z + c * 3.2 } : { x: f.x, y: f.y + LAMP, z: f.z };
      const far = flat(b.from, me);
      b.wide = air ? 9 : 7 + Math.min(far, REACH) * 0.035;
      const open = !sim.peace && me.state === 'flying' && far < REACH && !sim.oil?.hides && sim.land.clear(b.from, me);
      const inside = open && flat(b.spot, me) < b.wide + 1.5;
      const had = b.hold >= 1;
      b.hold = clamp(b.hold + (inside ? dt / 0.45 : -dt / (had ? 0.7 : 0.4)));
      let to: Spot;
      let fast = 13;
      if (open && b.hold > 0) {
        [to, fast] = [{ x: me.x + me.vx * 0.15, z: me.z + me.vz * 0.15 }, CHASE];
      } else if (f.mode !== 'calm' && f.forget > 0) {
        // Looks round where you were last
        const a = t * 1.1 + f.id;
        [to, fast] = [{ x: f.last.x + Math.sin(a) * 20, z: f.last.z + Math.cos(a * 0.8) * 20 }, 20];
      } else if (air) to = { x: f.x + s * 19 + Math.cos(t * 0.8) * c * 12, z: f.z + c * 19 - Math.cos(t * 0.8) * s * 12 };
      else {
        const a = f.yaw + Math.sin(t * 0.26 + f.id * 2.1) * 1.35;
        const d = 42 + Math.sin(t * 0.17 + f.id) * 20;
        to = { x: f.x + Math.sin(a) * d, z: f.z + Math.cos(a) * d };
      }
      if (air) fast = Math.max(fast, Math.hypot(f.vx ?? 0, f.vz ?? 0) + 10);
      const d = flat(to, b.spot);
      const k = d ? Math.min(1, (fast * dt) / d) : 0;
      b.spot = { x: b.spot.x + (to.x - b.spot.x) * k, z: b.spot.z + (to.z - b.spot.z) * k };
      // The beam can't be longer than it is
      const out = flat(b.spot, b.from);
      if (out > REACH) b.spot = { x: b.from.x + ((b.spot.x - b.from.x) * REACH) / out, z: b.from.z + ((b.spot.z - b.from.z) * REACH) / out };
      f.forget -= air ? 0 : dt;
      if (!air) [f.aim, f.mode] = [Math.atan2(b.spot.x - f.x, b.spot.z - f.z), f.forget > 0 ? 'search' : 'calm'];
      if (b.hold < 1) continue;
      held = true;
      [f.last, f.forget] = [{ x: me.x, z: me.z }, Math.max(f.forget, 8)];
      if (had) continue;
      this.caught++;
      sim.net?.noticed(f.site);
      sim.events.push({ k: 'lit' });
      if (t - this.said > 25) {
        this.said = t;
        sim.radio('lit', 3.5, true);
      }
    }
    this.lit += ((held ? 1 : 0) - this.lit) * ease(held ? 8 : 3, dt);
  }
}
