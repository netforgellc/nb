// The people of the desert and their camels: at oases, at Bedouin camps, and on the way between them. They mean no harm and are
// never a target. They wave when you come by, and run when there is shooting.
import { Line } from './land';
import type { Foe, Sim } from './sim';
import { clamp, flat, mix, rng, towards, type Spot } from './util';

export type Habit = 'stand' | 'walk' | 'sit' | 'graze' | 'drink' | 'rest';
/** Where somebody lives, and what he is busy with. */
export interface Home extends Spot {
  yaw: number;
  habit: Habit;
}
export interface Settled extends Spot {
  kind: 'oasis' | 'camp';
  men: Home[];
  camels: Home[];
  fire: Spot;
}
/** What the picture needs to know about one of them. */
export interface Folk {
  habit: Habit;
  /** One of three ways to dress. */
  look: number;
  /** Meters walked, for the legs. */
  walked: number;
  /** From 0 to 1: how far his arm is up. */
  wave: number;
  /** Carries a caravan's load. */
  pack: boolean;
}
/** Meters between two in the caravan, and how fast it goes. */
const GAP = 5;
const PACE = 1.25;
/** They are only awake when you are this close. */
const NEAR = 250;
/** How close you have to come before somebody waves, and before a camel steps aside. */
const HELLO = 62;
const SHY = 17;

interface Soul {
  f: Foe;
  place: Settled | null;
  goal: Spot | null;
  wait: number;
}

export class Nomads {
  readonly souls: Soul[] = [];
  readonly caravan: Foe[] = [];
  private trail: Line | null = null;
  private s = 0;
  private dir = 1;
  private rest = 0;
  private fear = new Map<Settled | null, number>();
  private r: () => number;

  constructor(private sim: Sim) {
    const { zone } = sim;
    const r = (this.r = rng(zone.seed ^ 0xca5e1));
    for (const p of zone.settled ?? []) {
      for (const m of p.men) this.souls.push({ f: this.add('nomad', m, m.habit), place: p, goal: null, wait: r() * 9 });
      for (const c of p.camels) this.souls.push({ f: this.add('camel', c, c.habit), place: p, goal: null, wait: r() * 20 });
    }
    if (zone.trail) {
      this.trail = new Line(zone.trail);
      // A man in front, one behind, and the camels on one rope between them
      const n = Math.min(7, Math.floor(this.trail.length / GAP / 3));
      this.s = (this.trail.length - n * GAP) * r();
      for (let i = 0; i < n; i++) {
        const man = i === 0 || i === n - 1;
        const f = this.add(man ? 'nomad' : 'camel', { ...this.trail.place(this.s + i * GAP) }, 'walk');
        f.folk!.pack = !man;
        this.caravan.push(f);
      }
    }
  }
  private add(kind: 'nomad' | 'camel', p: Spot & { yaw: number }, habit: Habit): Foe {
    return this.sim.foe(kind, p.x, p.z, p.yaw, { folk: { habit, look: Math.floor(this.r() * 3), walked: this.r() * 2, wave: 0, pack: false } });
  }

  step(dt: number): void {
    const { sim } = this;
    const { me } = sim;
    this.travel(dt);
    for (const q of this.souls) {
      const { f, place } = q;
      const far = flat(f, me);
      if (!f.alive || far > NEAR) continue;
      if (f.hurt < 0.2) this.scare(place, f);
      const afraid = (this.fear.get(place) ?? -99) > sim.t;
      if (f.kind === 'nomad') this.man(q, far, afraid, dt);
      else this.camel(q, far, afraid, dt);
    }
    // A remark when you find them
    if (me.state === 'flying' && ((sim.t * 60) | 0) % 30 === 0) {
      for (const p of sim.zone.settled ?? []) if (flat(p, me) < 58) sim.once(p.kind, 4.5);
      if (this.caravan.some((f) => f.alive && flat(f, me) < 45)) sim.once('caravan', 4.5);
    }
  }
  /** Somebody was hit, or something blew up close by. */
  scare(place: Settled | null, from: Spot): void {
    for (const p of new Set(this.souls.map((q) => q.place))) if (p === place || (p && flat(p, from) < 70)) this.fear.set(p, this.sim.t + 14);
    if (this.caravan.some((f) => flat(f, from) < 60)) this.rest = Math.max(this.rest, 12);
  }
  private man(q: Soul, far: number, afraid: boolean, dt: number): void {
    const { f } = q;
    const { me } = this.sim;
    const folk = f.folk!;
    f.moving = 0;
    if (afraid) {
      // Away from you, but not out into the desert
      const a = Math.atan2(f.x - me.x, f.z - me.z) + Math.sin(f.id) * 0.7;
      folk.wave = Math.max(0, folk.wave - dt * 4);
      if (flat(f, f.home) < 34) this.go(f, { x: f.x + Math.sin(a) * 9, z: f.z + Math.cos(a) * 9 }, 4.4, dt);
      return;
    }
    const hello = this.sim.me.state === 'flying' && far < HELLO && f.id % 3 !== 2;
    folk.wave = clamp(folk.wave + (hello ? 2.2 : -1.6) * dt);
    if (hello) {
      f.yaw = towards(f.yaw, Math.atan2(me.x - f.x, me.z - f.z), 3 * dt);
      return;
    }
    q.wait -= dt;
    if (!q.goal && q.wait < 0) {
      q.goal = folk.habit === 'walk' ? this.near(f.home, 11) : flat(f, f.home) > 1 ? f.home : null;
      q.wait = 6 + this.r() * 12;
    }
    if (q.goal && !this.go(f, q.goal, 1.15, dt)) q.goal = null;
  }
  private camel(q: Soul, far: number, afraid: boolean, dt: number): void {
    const { f } = q;
    const { me } = this.sim;
    f.moving = 0;
    // One that lies down stays there
    if (f.folk!.habit === 'rest' && !afraid) return;
    const shy = me.state === 'flying' && far < SHY;
    if (shy || afraid) {
      const a = Math.atan2(f.x - me.x, f.z - me.z);
      f.folk!.habit = f.folk!.habit === 'rest' ? 'stand' : f.folk!.habit;
      if (flat(f, f.home) < 26) this.go(f, { x: f.x + Math.sin(a) * 8, z: f.z + Math.cos(a) * 8 }, afraid ? 4.2 : 1.9, dt);
      return;
    }
    q.wait -= dt;
    if (!q.goal && q.wait < 0) {
      q.goal = f.folk!.habit === 'drink' ? (flat(f, f.home) > 1 ? f.home : null) : this.near(f.home, 9);
      q.wait = 12 + this.r() * 25;
    }
    if (q.goal && !this.go(f, q.goal, 0.85, dt)) q.goal = null;
  }
  private near(p: Spot, d: number): Spot {
    const a = this.r() * 6.283;
    return { x: p.x + Math.sin(a) * d * this.r(), z: p.z + Math.cos(a) * d * this.r() };
  }
  /** One step on the way. False when he is there, or can't go on. */
  private go(f: Foe, to: Spot, speed: number, dt: number): boolean {
    if (flat(f, to) < 0.7) return false;
    f.yaw = towards(f.yaw, Math.atan2(to.x - f.x, to.z - f.z), (speed > 3 ? 6 : 1.9) * dt);
    const p = { x: f.x + Math.sin(f.yaw) * speed * dt, z: f.z + Math.cos(f.yaw) * speed * dt };
    const { land } = this.sim;
    const y = land.floor(p.x, p.z);
    // Not into the water, a wall or a cliff
    if (y < 0.3 || land.top(p.x, p.z) > y + 1.2 || Math.abs(y - f.y) > 0.25 + speed * dt) return false;
    [f.x, f.z, f.y, f.moving] = [p.x, p.z, y, speed];
    f.folk!.walked += speed * dt;
    return true;
  }
  /** There and back again. At either end they rest, then everybody turns round and the last becomes the first. */
  private travel(dt: number): void {
    const { trail, caravan, sim } = this;
    if (!trail || !caravan.length) return;
    const most = trail.length - (caravan.length - 1) * GAP;
    const shot = caravan.some((f) => f.hurt < 0.2);
    if (shot) this.rest = 25;
    this.rest -= dt;
    const go = this.rest <= 0 && caravan.every((f) => f.alive);
    if (go) {
      this.s += this.dir * PACE * dt;
      if (this.s < 0 || this.s > most) [this.s, this.dir, this.rest] = [clamp(this.s, 0, most), -this.dir, 30];
    }
    const close = caravan.some((f) => flat(f, sim.me) < NEAR);
    caravan.forEach((f, i) => {
      if (!f.alive) return;
      const at = trail.place(this.s + i * GAP);
      const yaw = at.yaw + (this.dir < 0 ? Math.PI : 0);
      f.moving = go ? PACE : 0;
      if (!close) return void ([f.x, f.z, f.yaw] = [at.x, at.z, yaw]);
      // They drift a little, each his own way
      const side = Math.sin(this.s * 0.07 + i * 1.9) * 0.6;
      [f.x, f.z] = [at.x + Math.cos(at.yaw) * side, at.z - Math.sin(at.yaw) * side];
      f.y = sim.land.floor(f.x, f.z);
      f.yaw = towards(f.yaw, yaw, 1.1 * dt);
      f.folk!.walked += f.moving * dt;
      const hello = f.kind === 'nomad' && sim.me.state === 'flying' && flat(f, sim.me) < HELLO;
      f.folk!.wave = mix(f.folk!.wave, hello ? 1 : 0, 1 - Math.exp(-dt * 3));
    });
  }
}
