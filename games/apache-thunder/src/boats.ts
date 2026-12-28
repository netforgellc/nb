// Everything that sails in the river delta. Gunboats patrol the middle channels and call each other over. On one side of
// the map armed longboats lie among the fishermen. A hospital boat wants to get to the sea.
import { Line } from './land';
import { relax, RoadNet } from './paths';
import type { Foe, Kind, Sim } from './sim';
import { clamp, ease, flat, mix, rng, towards, turn, type Spot } from './util';
import type { Canal } from './zone';

export interface Sail {
  line: Line | null;
  s: number;
  v: number;
  /** Where it cruises. */
  part: Canal['part'];
  think: number;
  /** Goes for the hospital boat. */
  raid: boolean;
}
const FAST: Partial<Record<Kind, number>> = { gunboat: 11, junk: 9, fisher: 3.5 };
const HOSPITAL = 8;
/** How far a gunboat's call for help carries. */
const CALL = 850;

export class Boats {
  readonly net: RoadNet;
  readonly all: Foe[] = [];
  /** The hospital boat, and how it is doing. */
  readonly hospital: { x: number; y: number; z: number; yaw: number; v: number; s: number; hp: number; state: 'wait' | 'sail' | 'safe' | 'sunk'; line: Line; t: number };
  private r: () => number;
  private spots: Record<Canal['part'], number[]> = { patrol: [], mixed: [], ambush: [] };
  /** The bridge over each place on the water, or -1. */
  private over: Int16Array;
  private called = -99;

  constructor(private sim: Sim, canals: Canal[]) {
    const { land, zone } = sim;
    this.r = rng(zone.seed ^ 0x2b0a7);
    this.net = new RoadNet(canals);
    this.net.spots.forEach((p, k) => {
      const c = canals.reduce((a, b) => (Math.min(...b.points.map((q) => flat(q, p))) < Math.min(...a.points.map((q) => flat(q, p))) ? b : a));
      this.spots[c.part].push(k);
    });
    this.over = Int16Array.from(this.net.spots, (p) => land.bridges.findIndex((b) => flat(b, p) < 9));
    const start = this.net.near(zone.floodgate?.town ?? zone.home);
    const { far, back } = this.net.from(start);
    // Down to the sea, by the river itself if that is far enough
    const mouths = canals.map((c) => this.net.near(c.points[c.points.length - 1])).filter((k) => far[k] < Infinity);
    const end = far[mouths[0]] > 700 ? mouths[0] : mouths.sort((a, b) => far[b] - far[a])[0];
    const line = this.path(back, end);
    this.hospital = { ...line.place(0), y: 0, v: 0, s: 0, hp: 100, state: 'wait', line, t: 0 };
    const spread = (part: Canal['part'], kind: Kind, n: number, hidden = false) => {
      const l = this.spots[part].filter((k) => flat(this.net.spots[k], sim.home) > (kind === 'fisher' ? 150 : 420));
      for (let i = 0; i < n && l.length; i++) this.launch(kind, l[Math.floor(((i + 0.2 + this.r() * 0.6) / n) * l.length)], part, hidden);
    };
    spread('patrol', 'gunboat', 4);
    spread('mixed', 'fisher', 7);
    spread('mixed', 'junk', 5, true);
    spread('patrol', 'fisher', 2);
  }
  /** Puts a boat on the water. */
  launch(kind: Kind, at: number, part: Canal['part'], hidden = false, raid = false): Foe {
    const p = this.net.spots[at];
    const big = kind === 'gunboat';
    const f = this.sim.foe(kind, p.x, p.z, this.r() * 6.28, { y: this.sim.land.water(p.x, p.z), hidden, sail: { line: null, s: 0, v: 0, part, think: this.r() * 2, raid }, vx: 0, vz: 0 });
    f.block = { x: p.x, z: p.z, w: big ? 2.6 : 1.4, d: big ? 9.8 : 6.2, yaw: f.yaw, top: 0 };
    this.all.push(f);
    return f;
  }
  private shut = (k: number): boolean => {
    const b = this.over[k];
    const { land, zone, dam } = this.sim;
    return (b >= 0 && land.bridges[b].down) || (!!dam?.shut && flat(zone.floodgate!, this.net.spots[k]) < 9);
  };
  private path(back: Int32Array, to: number, from?: Spot): Line {
    const l: Spot[] = [];
    for (let q = to; q >= 0; q = back[q]) l.unshift({ ...this.net.spots[q] });
    if (from) l.unshift({ x: from.x, z: from.z });
    if (l.length < 2) l.push({ x: l[0].x + 0.5, z: l[0].z });
    return new Line(relax(l, new Set([l[0], l[l.length - 1]]), 4));
  }
  /** Sets a course. False when a fallen bridge or a shut gate is in the way: then as close as it gets. */
  private head(f: Foe, to: number): boolean {
    const { far, back } = this.net.from(this.net.near(f), this.shut);
    let k = to;
    if (far[k] === Infinity) {
      let best = 1e9;
      const goal = this.net.spots[to];
      far.forEach((d, i) => {
        const miss = d < Infinity ? flat(this.net.spots[i], goal) : 1e9;
        if (miss < best) [best, k] = [miss, i];
      });
    }
    f.sail!.line = this.path(back, k, f);
    f.sail!.s = 0;
    return k === to;
  }

  /** One boat, one step. */
  sail(f: Foe, far: number, dt: number): void {
    const { sim } = this;
    const { me, land } = sim;
    const q = f.sail!;
    q.think -= dt;
    const hot = f.mode !== 'calm' && !f.hidden && f.kind !== 'fisher';
    if (q.think <= 0) {
      q.think = 2 + this.r();
      const h = this.hospital;
      if (q.raid && h.state === 'sail') this.head(f, this.net.near(h));
      else if (hot) {
        // To where you will be, not where you are
        const t = Math.min(5, far / 30);
        this.head(f, this.net.near({ x: f.last.x + (f.sees ? me.vx * t : 0), z: f.last.z + (f.sees ? me.vz * t : 0) }));
        if (f.kind === 'gunboat' && f.mode === 'fight') this.call(f);
      } else if (!q.line || q.s > q.line.length - 6) {
        const l = this.spots[q.part];
        this.head(f, l[(this.r() * l.length) | 0]);
      }
    }
    const top = FAST[f.kind]! * (hot || q.raid ? 1 : 0.5);
    const l = q.line;
    let want = 0;
    if (l) {
      const p = l.place(q.s + 9);
      const way = Math.atan2(p.x - f.x, p.z - f.z);
      const left = l.length - q.s;
      if (left > 4) {
        f.yaw = towards(f.yaw, way, (f.kind === 'fisher' ? 0.7 : 1.1) * dt);
        // Broad on to you with all guns when close enough
        want = Math.abs(turn(f.yaw, way)) > 0.9 ? 0.6 : Math.min(top, left * 0.4) * (hot && f.sees && far < 60 ? 0.35 : 1);
      }
      for (const o of this.all) if (o !== f && o.alive && flat(o, f) < 21 && Math.abs(turn(f.yaw, Math.atan2(o.x - f.x, o.z - f.z))) < 0.7) want *= o.id < f.id ? 0.1 : 0.6;
    }
    q.v = mix(q.v, want, ease(0.7, dt));
    if (l) {
      q.s += q.v * dt;
      const p = l.place(q.s);
      const k = ease(1.6, dt);
      const [x, z] = [mix(f.x + Math.sin(f.yaw) * q.v * dt, p.x, k), mix(f.z + Math.cos(f.yaw) * q.v * dt, p.z, k)];
      [f.vx, f.vz] = [(x - f.x) / dt, (z - f.z) / dt];
      [f.x, f.z] = [x, z];
    }
    f.y = land.water(f.x, f.z);
    f.home = { x: f.x, z: f.z };
    Object.assign(f.block!, { x: f.x, z: f.z, yaw: f.yaw, top: f.y + 2 });
  }
  /** The others come to where you were seen. */
  private call(f: Foe): void {
    const { sim } = this;
    if (sim.t - this.called < 14) return;
    this.called = sim.t;
    let n = 0;
    for (const o of this.all) {
      if (o === f || !o.alive || o.kind !== 'gunboat' || o.mode === 'fight' || flat(o, f) > CALL) continue;
      Object.assign(o, { mode: 'search', last: { ...f.last }, forget: 26 });
      o.sail!.think = 0;
      n++;
    }
    if (n) sim.radio('boatsCall', 4);
  }

  // ---------- the hospital boat ----------
  /** How far it has come, from 0 to 1. */
  get way(): number {
    return clamp(this.hospital.s / this.hospital.line.length);
  }
  /** Raiders come for it, from somewhere you are not looking. */
  raiders(n: number, kind: Kind): Foe[] {
    const h = this.hospital;
    const { me } = this.sim;
    const l = this.net.spots.map((p, k) => ({ k, d: flat(p, h), me: flat(p, me) })).filter((q) => q.d > 210 && q.d < 460 && q.me > 170).sort((a, b) => a.d - b.d);
    return Array.from({ length: l.length ? n : 0 }, (_, i) => this.launch(kind, l[Math.floor(((i + this.r()) / n) * l.length)].k, 'patrol', false, true));
  }
  step(dt: number): void {
    const { sim } = this;
    const h = this.hospital;
    if (h.state === 'safe' || h.state === 'wait') return;
    if (h.state === 'sunk') {
      h.t += dt;
      return;
    }
    h.v = mix(h.v, HOSPITAL, ease(0.4, dt));
    h.s = Math.min(h.line.length, h.s + h.v * dt);
    const p = h.line.place(h.s);
    h.yaw = towards(h.yaw, h.line.place(h.s + 8).yaw, 0.7 * dt);
    Object.assign(h, { x: p.x, z: p.z, y: sim.land.water(p.x, p.z) });
    for (const f of this.all) {
      if (!f.alive || f.hidden || !['gunboat', 'junk'].includes(f.kind) || flat(f, h) > 95) continue;
      h.hp = Math.max(0, h.hp - (f.kind === 'gunboat' ? 2 : 1.2) * dt);
      if (this.r() < dt * 7) {
        const yaw = Math.atan2(h.x - f.x, h.z - f.z);
        sim.events.push({ k: 'fire', x: f.x, y: f.y + 2.8, z: f.z, yaw, what: 'mg', mine: false }, { k: 'puff', x: h.x + (this.r() - 0.5) * 14, y: h.y, z: h.z + (this.r() - 0.5) * 20, wet: true });
      }
    }
    if (h.hp <= 0) {
      [h.state, h.v] = ['sunk', 0];
      sim.events.push({ k: 'boom', x: h.x, y: h.y + 2, z: h.z, size: 1.6 });
    } else if (h.s >= h.line.length - 4) h.state = 'safe';
  }
}
