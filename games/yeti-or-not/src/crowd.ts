// Everyone else on the slope: dogs, beginners, snowboarders, and the snow that chairlift riders drop.
// Stepped with the rest of the rules, so the same mountain and the same skiing always meet the same crowd.
import { apart, CELL, level, mix, rng, type Mountain } from './mountain';
import type { Sim } from './sim';

export type Who = 'dog' | 'beginner' | 'boarder';
export interface Person {
  id: string;
  who: Who;
  x: number;
  y: number;
  /** Height of a hop. */
  z: number;
  vz: number;
  dir: number;
  speed: number;
  mood: 'calm' | 'chase' | 'scared' | 'down';
  /** Seconds in this mood, and a number that makes each one move differently. */
  time: number;
  own: number;
}
/** A lump of snow on its way down from a chairlift. */
export interface Lump {
  id: string;
  x: number;
  y: number;
  left: number;
  whole: number;
}

/** Chance of each in 40 m of slope, by zone. */
const CHANCE: Record<Who, number>[] = [
  { dog: 0.1, beginner: 0.12, boarder: 0.06 },
  { dog: 0.24, beginner: 0.28, boarder: 0.14 },
  { dog: 0.05, beginner: 0.12, boarder: 0.16 },
  { dog: 0.05, beginner: 0.04, boarder: 0.26 },
];
const AHEAD = 58;

export class Crowd {
  people: Person[] = [];
  lumps: Lump[] = [];
  private row: number;
  private lifts = new Set<number>();

  constructor(private m: Mountain, start: number) {
    this.row = Math.floor((start + AHEAD) / CELL) + 1;
  }

  step(sim: Sim, dt: number): void {
    while (this.row * CELL < sim.y + AHEAD) this.fill(this.row++, sim);
    const hunted = sim.yeti.state === 'hunt';
    for (const p of this.people) this.walk(p, sim, hunted, dt);
    this.people = this.people.filter((p) => p.y > sim.y - 40 && p.y < sim.y + 110);
    this.drop(sim, dt);
  }

  private fill(row: number, sim: Sim): void {
    if (row < 3) return;
    const r = rng(mix(this.m.seed, row, 41));
    const n = level(row * CELL);
    const more = 1 + 0.35 * Math.min(3, Math.floor(n / 4));
    for (const who of ['dog', 'beginner', 'boarder'] as const) {
      const [chance, y, side, own] = [r(), (row + r()) * CELL, r() < 0.5 ? -1 : 1, r() * 6.28];
      if (chance > CHANCE[n % 4][who] * more || y < sim.y + 30) continue;
      const x = this.m.route(y) + side * { dog: 1 + own, beginner: 1.6, boarder: 9 }[who];
      this.people.push({ id: row + who, who, x, y, z: 0, vz: 0, dir: who === 'boarder' ? -side : 0, speed: 0, mood: 'calm', time: 0, own });
    }
  }

  private walk(p: Person, sim: Sim, hunted: boolean, dt: number): void {
    p.time += dt;
    p.z = Math.max(0, p.z + p.vz * dt);
    p.vz = p.z ? p.vz - 13 * dt : 0;
    if (p.mood === 'down') {
      p.speed = Math.max(0, p.speed - 10 * dt);
      p.y += p.speed * dt;
      return;
    }
    if (hunted && p.mood !== 'scared') {
      p.mood = 'scared';
      p.time = 0;
    }
    let [vx, vy] = [0, 0];
    const lane = this.m.route(p.y + 4);
    if (p.who === 'dog') {
      const side = Math.sign(p.x - sim.x) || 1;
      if (p.mood === 'scared') [vx, vy] = [side * 9, 4];
      else if (p.mood === 'chase') {
        // Runs beside you, after the scarf, until out of breath
        const [dx, dy] = [sim.x + side * 1.9 - p.x, sim.y - 0.6 - p.y];
        const k = Math.min(17, Math.hypot(dx, dy) * 6) / Math.max(0.1, Math.hypot(dx, dy));
        [vx, vy] = [dx * k, dy * k];
        if (p.time > 3.5) p.mood = 'calm';
      } else if (sim.y > p.y - 1 && sim.y < p.y + 4 && Math.abs(sim.x - p.x) < 7 && p.time > 1 && sim.state === 'ski') {
        p.mood = 'chase';
        p.time = 0;
      } else if (Math.sin(p.time * 0.7 + p.own) > 0) vx = Math.cos(p.own) > 0 ? 1.7 : -1.7;
    } else if (p.who === 'beginner') {
      // Wobbles down the lane, slowly. With a yeti about, suddenly skis very well.
      vy = p.mood === 'scared' ? 16 : 4.5;
      vx = p.mood === 'scared' ? (lane - p.x) * 1.5 : (lane + 2.3 * Math.sin(p.time * 0.8 + p.own) - p.x) * 1.6;
    } else {
      // Cuts right across, then back
      vy = p.mood === 'scared' ? 19 : 11.5;
      if ((p.x - lane) * p.dir > 9) p.dir = -p.dir;
      vx = p.mood === 'scared' ? (lane - p.x) * 1.5 : p.dir * 7;
      if (!p.z && Math.sin(p.time * 1.3 + p.own) > 0.995) p.vz = 5;
      p.z = p.vz && !p.z ? 0.01 : p.z;
    }
    if (p.who !== 'dog' || vx || vy)
      this.m.around(p.x, p.y + 1.5, 3, (o) => {
        // Slide round whatever is in the way.
        const gap = apart(o, p.x, p.y + 1.5) - o.r;
        if (gap < 1.4) vx += (Math.sign(p.x - o.x) || 1) * (1.4 - gap) * (4 + vy * 0.8);
      });
    p.x += vx * dt;
    p.y += vy * dt;
    p.speed = Math.hypot(vx, vy);
    if (p.speed > 0.5) p.dir = p.who === 'boarder' ? p.dir : Math.atan2(vx, vy);
  }

  /** The riders time it so the snow lands about when you get there. */
  private drop(sim: Sim, dt: number): void {
    const row = Math.floor((sim.y + 34) / CELL);
    for (const n of [row, row - 1]) {
      const lift = this.m.lift(n);
      const far = lift ? lift.y - sim.y : -1;
      if (!lift || this.lifts.has(n) || far < 5 || far > Math.max(16, sim.speed * 1.5)) continue;
      this.lifts.add(n);
      const r = rng(mix(this.m.seed, n, 57));
      const whole = Math.max(0.9, far / Math.max(8, sim.speed));
      const x = sim.x + Math.sin(sim.going) * sim.speed * whole;
      for (const off of [-4.6, 0.3, 4.4]) this.lumps.push({ id: n + 'l' + off, x: x + off + (r() - 0.5) * 1.6, y: lift.y + (r() - 0.5) * 2, left: whole + (r() - 0.5) * 0.25, whole });
    }
    for (const l of this.lumps) {
      l.left -= dt;
      if (l.left <= 0 && l.left > -dt) sim.lumpLands(l);
    }
    this.lumps = this.lumps.filter((l) => l.left > -0.5);
  }
}
