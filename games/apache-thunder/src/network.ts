// What joins the enemy together: roads with traffic, radars that guide missiles, fuel, power, radio, alarms, and how
// hard it looks for you. Generated maps have one; the step 1 mission does not.
import { Line, rounded } from './land';
import type { Topic } from './lines';
import { RoadNet } from './paths';
import { flies, SPECS, type Foe, type Kind, type Sim } from './sim';
import { clamp, ease, flat, mix, rng, towards, turn, type Spot } from './util';
import type { Site } from './zone';

export type Role = 'radar' | 'fuel' | 'power' | 'mast' | 'command' | 'barracks' | 'bridge' | 'sam';
/** A part that something else depends on. */
export interface Part {
  role: Role;
  name: string;
  /** What it does for them, for the list of targets. */
  does: string;
  x: number;
  z: number;
  site: number;
  foes: Foe[];
  down: boolean;
}
type Job = 'convoy' | 'supply' | 'patrol' | 'help' | 'civil' | 'raid' | 'run' | 'escape';
export interface Trip {
  job: Job;
  /** Road places it goes to, one after another. */
  stops: number[];
  at: number;
  rest: number;
  v: number;
  patience: number;
  /** Left its rounds to come after you. */
  chase: boolean;
  think: number;
  /** Seconds of fuel left, once there is no more. */
  fuel: number;
  stuck: boolean;
  /** Has reached the end of a one-way trip. */
  done?: boolean;
  /** Drives this much faster. */
  haste?: number;
}
interface Watch {
  heat: number;
  on: boolean;
  quiet: number;
  /** When it last called for help, and when it will. */
  called: number;
  call: number;
}
export const LEVELS = ['', 'Routine', 'On guard', 'Searching', 'Hunting you'];
/** Parts knocked out before each alert level. */
const RISE = [0, 0, 1, 3, 5];
/** Nobody hunts you this soon after leaving base. */
export const GRACE = 60;
const HUNT_GAP = 95;

/** Flies a helicopter one step towards a spot, over whatever is in the way, with its nose to `face` or else ahead. */
export function helm(land: Sim['land'], f: Foe, to: Spot, fast: number, push: number, face: Spot | null, dt: number): void {
  const [vx, vz] = [f.vx ?? 0, f.vz ?? 0];
  const d = flat(to, f) || 1;
  const v = Math.min(fast, d * 0.9);
  const [dx, dz] = [((to.x - f.x) / d) * v - vx, ((to.z - f.z) / d) * v - vz];
  const need = Math.hypot(dx, dz) || 1;
  const a = Math.min(need * 2, push) / need;
  [f.vx, f.vz] = [vx + dx * a * dt, vz + dz * a * dt];
  f.x += f.vx * dt;
  f.z += f.vz * dt;
  let want = land.top(f.x, f.z) + 14;
  for (let i = 1; i <= 7; i++) want = Math.max(want, land.top(f.x + f.vx * i * 0.28, f.z + f.vz * i * 0.28) + 14 - Math.max(0, i * 0.28 - 0.5) * 12);
  f.y = Math.max(land.top(f.x, f.z) + 3, f.y + clamp((want - f.y) * 2.2, -9, 22) * dt);
  f.yaw = towards(f.yaw, face ? Math.atan2(face.x - f.x, face.z - f.z) : Math.atan2(f.vx, f.vz), 2.1 * dt);
  f.moving = Math.hypot(f.vx, f.vz) / SPECS[f.kind].speed;
}

export class Network {
  readonly net: RoadNet;
  readonly parts: Part[] = [];
  /** Which radar guides which missile site, as places in `parts`. */
  readonly guides = new Map<number, Part>();
  readonly watch: Watch[];
  level = 1;
  power = true;
  fuel = true;
  radio = true;
  /** Seconds since leaving base. */
  aloft = 0;
  private hunt = HUNT_GAP;
  private r: () => number;
  /** For each road place, the bridge it is on, or -1. */
  private over: Int8Array;
  private trees = new Map<number, ReturnType<RoadNet['from']>>();
  private place: number[];
  /** Which power station feeds each site, as places in `parts`, or -1. */
  private feeds: number[] = [];
  private clock = 0;
  private spotted = false;
  readonly traffic: Foe[] = [];
  /** Enemies up to this number are part of the map and stay gone in a saved game. */
  private fixed = 0;

  constructor(private sim: Sim) {
    const { zone, land, foes } = sim;
    this.r = rng(zone.seed ^ 0x51ed);
    this.net = new RoadNet(zone.roads.filter((r) => r.kind !== 'lane'));
    this.over = Int8Array.from(this.net.spots, (p) => {
      const b = land.onBridge(p.x, p.z, 5);
      return b ? land.bridges.indexOf(b as (typeof land.bridges)[0]) : -1;
    });
    this.place = zone.sites.map((s) => this.net.near(s));
    this.watch = zone.sites.map(() => ({ heat: 0, on: false, quiet: 0, called: -999, call: -1 }));
    // Who belongs where
    for (const f of foes) {
      let best = 1e9;
      if (f.sail || f.afloat) continue;
      zone.sites.forEach((s, i) => {
        const d = flat(s, f) - Math.max(s.w, s.d);
        if (d < best && d < 20 && s.kind !== 'landmark' && s.kind !== 'town') [best, f.site] = [d, i];
      });
    }
    // Further into the war they are on guard from the start
    this.level = 1 + (zone.hard ?? 0);
    this.findParts();
    this.fixed = foes.length;
    this.startTraffic();
  }

  private findParts(): void {
    const { zone, land } = this.sim;
    const at = (site: number, kind: Kind) => this.sim.foes.filter((f) => f.site === site && f.kind === kind);
    const add = (role: Role, name: string, does: string, site: number, foes: Foe[], p: Spot = zone.sites[site]) => {
      if (foes.length) this.parts.push({ role, name, does, x: p.x, z: p.z, site, foes, down: false });
    };
    const each = (kind: Site['kind'], f: (s: Site, i: number) => void) => zone.sites.forEach((s, i) => s.kind === kind && f(s, i));
    each('radar', (s, i) => add('radar', s.name, '', i, at(i, 'radar')));
    const radars = [...this.parts];
    each('sam', (s, i) => {
      for (const f of at(i, 'sam')) {
        const guide = [...radars].sort((a, b) => flat(a, f) - flat(b, f))[0];
        if (guide) this.guides.set(f.id, guide);
        const cover = zone.sites.filter((q) => ['base', 'port', 'depot', 'power', 'prison'].includes(q.kind)).sort((a, b) => flat(a, f) - flat(b, f))[0];
        add('sam', s.name, cover ? `Missiles that cover the ${cover.name.toLowerCase()}` : 'Missiles', i, [f]);
      }
    });
    // Every radar matters: one with nothing to guide takes over the site nearest to it
    for (const r of radars) {
      const by = (q: Part) => [...this.guides].filter(([, g]) => g === q);
      if (by(r).length) continue;
      const spare = [...this.guides].filter(([, g]) => by(g).length > 1).sort(([a], [b]) => flat(this.sim.foes[a], r) - flat(this.sim.foes[b], r))[0];
      if (spare) this.guides.set(spare[0], r);
    }
    for (const r of radars) {
      const mine = this.parts.filter((p) => p.role === 'sam' && this.guides.get(p.foes[0].id) === r).map((p) => p.name);
      r.does = mine.length ? `Guides ${list(mine)}` : 'Tells hunter helicopters where you are';
    }
    each('depot', (s, i) => add('fuel', s.name, 'Fuels every truck and tank on the roads', i, at(i, 'fuel')));
    each('power', (s, i) => add('power', s.name, 'Drives the big guns and speeds up missile locks', i, at(i, 'power')));
    const plants = this.parts.filter((p) => p.role === 'power');
    // Each place gets its power from the nearest station
    this.feeds = zone.sites.map((s) => (['town', 'home', 'landmark', 'crash', 'platform'].includes(s.kind) || !plants.length ? -1 : this.parts.indexOf([...plants].sort((a, b) => flat(a, s) - flat(b, s))[0])));
    if (plants.length > 1) for (const p of plants) p.does = `Lights and guns of ${list(this.fed(p)) || 'nobody'}`;
    each('mast', (s, i) => add('mast', s.name, 'Lets bases call for help', i, at(i, 'mast')));
    for (const kind of ['base', 'port'] as const) each(kind, (s, i) => add('command', `${s.name}, command post`, 'Sends hunter helicopters', i, at(i, 'command')));
    for (const kind of ['base', 'prison'] as const) each(kind, (s, i) => add('barracks', `${s.name}, barracks`, 'Sends patrols and help', i, at(i, 'barracks')));
    // Bridges can be shot at like anything else
    land.bridges.forEach((b, i) => {
      // The railway's belong to the train
      if (b.rail) return;
      const f = this.sim.foe('bridge', b.x, b.z, b.yaw, { y: b.y });
      f.block = { x: b.x, z: b.z, w: b.half, d: 4.6, yaw: b.yaw, top: b.y };
      const near = [...zone.sites].filter((s) => s.kind !== 'checkpoint' && s.kind !== 'landmark').sort((p, q) => flat(p, b) - flat(q, b))[0];
      const twin = land.bridges.slice(0, i).some((o) => flat(o, near) < 700 && this.parts.some((p) => p.role === 'bridge' && p.name === `Bridge near ${near.name}` && flat(p, o) < 1));
      add('bridge', twin ? `Second bridge near ${near.name}` : `Bridge near ${near.name}`, 'Carries traffic across the river', -1, [f], b);
    });
  }
  /** The names of the places a power station feeds. */
  private fed(p: Part): string[] {
    const k = this.parts.indexOf(p);
    return this.sim.zone.sites.filter((s, i) => this.feeds[i] === k && i !== p.site && !['sam', 'checkpoint'].includes(s.kind)).map((s) => s.name.toLowerCase());
  }
  /** Whether a place still has power. What belongs nowhere has it as long as anybody does. */
  powered(site: number): boolean {
    const k = this.feeds[site] ?? -1;
    return k < 0 ? this.power : !this.parts[k].down;
  }
  /** A searchlight has found you. */
  noticed(site: number): void {
    const w = this.watch[site];
    if (!w) return;
    [w.heat, w.quiet] = [1, 0];
    if (!w.on) this.raise(site, w);
  }
  /** Which of the map's enemies are gone, for saving. */
  fallen(): number[] {
    return this.sim.foes.slice(0, this.fixed).filter((f) => !f.alive).map((f) => f.id);
  }
  /** Sets the network back to how it was saved. */
  restore(dead: number[], level: number): void {
    for (const id of dead) if (id < this.fixed) this.sim.quiet(this.sim.foes[id]);
    this.trees.clear();
    for (const p of this.parts) p.down = !p.foes.some((f) => f.alive);
    const gone = (role: Role) => !this.has(role);
    [this.fuel, this.power, this.radio] = [!gone('fuel'), !gone('power'), !gone('mast')];
    this.level = clamp(Math.max(level, 1 + (this.sim.zone.hard ?? 0)), 1, 4);
    for (const f of this.traffic) {
      if (!f.trip) continue;
      if (!this.fuel && f.trip.job !== 'civil') f.trip.fuel = 0;
      // The road it was on may have lost its bridge
      if (this.sim.land.bridges.some((b) => b.down) && !this.plan(f, f.trip.stops[f.trip.at])) this.leave(f);
    }
  }
  placeOf(site: number): number {
    return this.place[site];
  }
  /** A place where a road leaves the map, a good drive from here. */
  border(from: number): number {
    const { far } = this.tree(from);
    const { half } = this.sim.zone;
    let [best, k] = [1e9, -1];
    this.net.spots.forEach((p, i) => {
      if (far[i] === Infinity || Math.max(Math.abs(p.x), Math.abs(p.z)) < half - 130) return;
      const miss = Math.abs(far[i] - 1700);
      if (miss < best) [best, k] = [miss, i];
    });
    if (k >= 0 && far[k] > 500) return k;
    // No way out: as far as the roads go
    far.forEach((d, i) => d !== Infinity && (k < 0 || d > far[k]) && (k = i));
    return k;
  }
  /** Several vehicles in a row, the first in the list in front. */
  column(kinds: Kind[], job: Job, from: number, to: number): Foe[] {
    const l = kinds.map((k) => this.send(k, job, [from, to], 0, 0)).filter((f) => !!f);
    l.forEach((f, n) => {
      f.s = Math.min((l.length - 1 - n) * 14, f.line!.length * 0.5);
      f.yaw = f.aim = f.line!.place(f.s).yaw;
      if (!this.fuel) f.trip!.fuel = 0;
      this.sim.seat(f);
    });
    return l;
  }
  /** Attackers on the road to a town, about 400 m out and out of your sight. They bring their own fuel. Null when no road leads there. */
  raid(kinds: Kind[], town: number, not: Spot[]): { foes: Foe[]; from: Spot } | null {
    const { me } = this.sim;
    const to = this.near(this.net.spots[this.place[town]]);
    const { far } = this.tree(to);
    const { spots } = this.net;
    const way = (p: Spot) => Math.atan2(p.x - spots[to].x, p.z - spots[to].z);
    for (const [low, high, off] of [[350, 480, 190], [260, 700, 170], [120, 1500, 120], [40, 3000, 0]]) {
      const l = spots.map((p, k) => ({ p, k })).filter(({ p, k }) => far[k] > low && far[k] < high && this.over[k] < 0 && flat(p, me) > off);
      // From another side than the last ones, if there is another road
      const fresh = not.length ? l.filter(({ p }) => not.every((o) => Math.abs(turn(way(o), way(p))) > 0.9)) : l;
      const pool = fresh.length ? fresh : l;
      if (!pool.length) continue;
      const { p, k } = pool[(this.r() * pool.length) | 0];
      const foes = this.column(kinds, 'raid', k, to);
      for (const f of foes) f.trip!.fuel = Infinity;
      if (foes.length) return { foes, from: { x: p.x, z: p.z } };
    }
    return null;
  }
  /** Something was taken: the whole place looks for you, and trucks come. */
  chase(site: number): void {
    const w = this.watch[site];
    w.called = -999;
    this.raise(site, w);
    if (this.level > 3) this.hunt = Math.max(this.hunt, HUNT_GAP - 12);
  }
  has(role: Role, site?: number): boolean {
    return this.parts.some((p) => p.role === role && !p.down && (site === undefined || p.site === site));
  }
  /** A missile site without its radar only sees what flies right up to it. */
  blind(f: Foe): boolean {
    return this.guides.get(f.id)?.down ?? false;
  }

  // ---------- traffic ----------
  private startTraffic(): void {
    const { zone } = this.sim;
    const find = (...kinds: Site['kind'][]) => zone.sites.flatMap((s, i) => (kinds.includes(s.kind) ? [this.place[i]] : []));
    const [depot, port, base, prison, power] = (['depot', 'port', 'base', 'prison', 'power'] as const).map((k) => find(k)[0]);
    const convoy = (stops: number[], kinds: Kind[], along: number) => {
      const s = stops.filter((q) => q !== undefined);
      if (s.length > 1) kinds.forEach((k, i) => this.send(k, 'convoy', s, along, i));
    };
    convoy([port, depot], ['pickup', 'lorry', 'tanker', 'lorry'], 0.3);
    convoy([base, port], ['pickup', 'lorry', 'lorry', 'pickup'], 0.65);
    convoy([depot, prison ?? base, power], ['tanker'], 0.5);
    convoy([depot, base], ['lorry'], 0.4);
    // And as many again the other way round
    convoy([depot, port, base], ['pickup', 'lorry', 'lorry', 'tanker'], 0.7);
    convoy([power, base, prison], ['pickup', 'lorry', 'lorry'], 0.35);
    convoy([prison ?? depot, depot, port], ['lorry', 'tanker'], 0.15);
    for (let i = 0; i < 6; i++) this.patrol(0.1 + i * 0.15);
    if (zone.night) this.rounds();
    const towns = find('town');
    if (towns.length > 1) for (let i = 0; i < 12; i++) this.send('car', 'civil', [towns[i % towns.length], towns[(i + 1 + (i >> 2)) % towns.length], ...(i > 5 ? [towns[(i + 2) % towns.length]] : [])].filter((v, k, l) => l.indexOf(v) === k), this.r(), 0);
  }
  /** A helicopter that flies from base to base by night, looking down with a searchlight. */
  private rounds(): void {
    const { zone, land } = this.sim;
    const l = zone.sites.filter((s) => ['base', 'refinery', 'port', 'field', 'depot', 'power', 'radar'].includes(s.kind));
    if (l.length < 4 || !this.has('command')) return;
    const mid = { x: l.reduce((a, s) => a + s.x, 0) / l.length, z: l.reduce((a, s) => a + s.z, 0) / l.length };
    l.sort((a, b) => Math.atan2(a.x - mid.x, a.z - mid.z) - Math.atan2(b.x - mid.x, b.z - mid.z));
    // It starts at the place furthest from you
    const k = l.reduce((a, s, i) => (flat(s, zone.home) > flat(l[a], zone.home) ? i : a), 0);
    const beat = l.map((_, i) => l[(k + i) % l.length]).map(({ x, z }) => ({ x, z }));
    const at = beat[0];
    this.sim.lights?.add(this.sim.foe('hind', at.x, at.z, 0, { y: land.top(at.x, at.z) + 24, vx: 0, vz: 0, rounds: beat, leg: 1 }));
  }
  private patrol(along: number): Foe | null {
    const { zone } = this.sim;
    const all = zone.sites.flatMap((s, i) => (['town', 'base', 'port', 'depot', 'power', 'prison', 'checkpoint'].includes(s.kind) ? [this.place[i]] : []));
    const stops: number[] = [];
    while (stops.length < 3 && all.length) stops.push(...all.splice((this.r() * all.length) | 0, 1));
    return this.send('pickup', 'patrol', stops, along, 0);
  }
  /** Puts a vehicle on the road, part of the way to its next stop. */
  private send(kind: Kind, job: Job, stops: number[], along: number, nth: number): Foe | null {
    if (stops.length < 2) return null;
    const p = this.net.spots[stops[0]];
    const trip: Trip = { job, stops, at: 1, rest: 0, v: 0, patience: 0, chase: false, think: 0, fuel: Infinity, stuck: false };
    const f = this.sim.foe(kind, p.x, p.z, 0, { trip });
    if (!this.plan(f, stops[1])) {
      [f.alive, f.away, f.trip] = [false, true, undefined];
      return null;
    }
    f.s = clamp(along * f.line!.length - nth * 15, 0, f.line!.length);
    f.lane = 1.9;
    f.yaw = f.aim = f.line!.place(f.s).yaw;
    this.sim.seat(f);
    this.traffic.push(f);
    return f;
  }
  private shut = (k: number): boolean => this.over[k] >= 0 && this.sim.land.bridges[this.over[k]].down;
  private near(p: Spot): number {
    let [best, k] = [1e9, 0];
    this.net.spots.forEach((q, i) => {
      const d = flat(p, q);
      if (d < best && !this.shut(i)) [best, k] = [d, i];
    });
    return k;
  }
  private tree(goal: number): ReturnType<RoadNet['from']> {
    let t = this.trees.get(goal);
    if (!t) {
      if (this.trees.size > 40) this.trees.clear();
      this.trees.set(goal, (t = this.net.from(goal, this.shut)));
    }
    return t;
  }
  /** Finds the way by road. False if there is none. */
  private plan(f: Foe, goal: number): boolean {
    const here = f.line ? f.line.place(f.s) : { x: f.x, z: f.z, yaw: f.yaw };
    const { far, back } = this.tree(goal);
    let k = this.near(here);
    if (far[k] === Infinity) return false;
    const { spots } = this.net;
    // Not back to a place it has just passed
    if (back[k] >= 0 && flat(here, spots[back[k]]) < flat(spots[k], spots[back[k]])) k = back[k];
    const way: Spot[] = [{ x: here.x, z: here.z }];
    for (let q = k; q >= 0; q = back[q]) if (flat(spots[q], way[way.length - 1]) > 0.5) way.push(spots[q]);
    if (way.length < 2) way.push({ x: here.x + Math.sin(here.yaw), z: here.z + Math.cos(here.yaw) });
    const line = new Line(rounded(way, 1));
    [f.line, f.s] = [line, 0];
    return true;
  }

  drive(f: Foe, far: number, dt: number): void {
    const [t, sim, spec] = [f.trip!, this.sim, SPECS[f.kind]];
    let speed = spec.speed * (f.mode === 'calm' && f.hurt > 6 ? 0.75 : 1) * (t.haste ?? 1);
    const steady = t.job === 'convoy' || t.job === 'raid' || t.job === 'run' || t.job === 'escape';
    if (f.spared) t.stuck = true;
    // Escorts stay with their trucks. Others come after you
    if (spec.range && !steady && f.mode !== 'calm') {
      if (f.mode === 'fight' && far < spec.range * 0.75) speed = 0;
      else if (sim.t > t.think && t.fuel > 0) {
        t.think = sim.t + 3;
        const k = this.near(f.last);
        if (flat(f, f.last) < 280 && flat(this.net.spots[k], f.last) < 140 && this.plan(f, k)) t.chase = true;
      }
    } else if (t.chase) {
      t.chase = false;
      t.stuck = !this.plan(f, t.stops[t.at]);
    }
    let line = f.line!;
    const left = line.length - f.s;
    if (left < 3 || (t.patience > 6 && left < 45)) {
      speed = 0;
      if (!t.chase && !t.stuck) this.arrived(f, t, far, dt);
      if (!f.trip) return;
    }
    line = f.line!;
    if (t.fuel <= 0 || t.stuck) speed = 0;
    else if (t.fuel < Infinity && t.v > 1) {
      t.fuel -= dt;
      if (t.fuel <= 0) sim.radio('dryTruck', 4);
    }
    const p = line.place(f.s);
    // Round what stands still, behind what moves
    let lane = t.fuel <= 0 ? 3 : 1.9;
    let waits = false;
    for (const o of sim.foes) {
      if (o === f || o.away || Math.abs(o.x - f.x) > 15 || Math.abs(o.z - f.z) > 15 || !(o.trip || o.kind === 'lorry' || o.kind === 'tank' || o.kind === 'pickup')) continue;
      const d = flat(o, f);
      if (d > 13 || Math.abs(turn(p.yaw, Math.atan2(o.x - f.x, o.z - f.z))) > 0.8) continue;
      const still = !o.alive || !o.trip || o.trip.fuel <= 0 || o.trip.stuck;
      if (still || t.patience > 4) lane = -2.4;
      else if (Math.abs(turn(f.yaw, o.yaw)) < 1.2) waits = true;
    }
    if (waits) speed = 0;
    t.patience = waits || (speed > 0 && t.v < 0.3) ? t.patience + dt : Math.max(0, t.patience - dt * 0.5);
    const off = Math.abs(turn(f.yaw, p.yaw));
    // Swings round slowly
    if (off > 0.9) speed = Math.min(speed, 2.5);
    t.v += clamp(speed - t.v, -9 * dt, 5 * dt);
    f.lane = mix(f.lane, lane, ease(1.3, dt) * (t.v > 0.5 ? 1 : 0));
    f.yaw = towards(f.yaw, p.yaw, (t.v > 0.2 ? 1.9 : 0) * dt);
    f.s = Math.min(line.length, f.s + t.v * dt);
    f.moving = t.v / spec.speed;
    sim.seat(f);
    if (!spec.range) f.aim = f.yaw;
  }
  private arrived(f: Foe, t: Trip, far: number, dt: number): void {
    if (t.job === 'raid' || t.job === 'run' || t.job === 'escape') {
      t.done = true;
      return;
    }
    t.rest += dt;
    if (t.job === 'help' && t.at === t.stops.length - 1) {
      // Back in the garrison: it drives out of sight
      if (far > 200) this.leave(f);
      return;
    }
    if (t.rest < (t.job === 'civil' ? 8 : t.job === 'help' ? 40 : 18)) return;
    t.rest = t.patience = 0;
    for (let k = 1; k <= t.stops.length; k++) {
      t.at = (t.at + 1) % t.stops.length;
      if (this.net.spots[t.stops[t.at]] && this.tree(t.stops[t.at]).far[this.near(f)] > 20 && this.plan(f, t.stops[t.at])) return;
    }
    t.stuck = true;
  }
  /** Drives off the map. */
  leave(f: Foe): void {
    [f.alive, f.away, f.trip, f.line, f.moving] = [false, true, undefined, undefined, 0];
    const i = this.traffic.indexOf(f);
    if (i >= 0) this.traffic.splice(i, 1);
  }

  // ---------- when something is destroyed ----------
  lost(f: Foe): void {
    const { sim } = this;
    if (f.kind === 'bridge') this.collapse(f);
    const p = this.parts.find((q) => !q.down && q.foes.includes(f));
    if (!p || p.foes.some((q) => q.alive)) return;
    p.down = true;
    const cut = (title: string, words: string, line: Topic) => {
      sim.events.push({ k: 'cut', title, words });
      sim.radio(line, 4.5);
    };
    if (p.role === 'radar') {
      const mine = this.parts.filter((q) => q.role === 'sam' && !q.down && this.guides.get(q.foes[0].id) === p).map((q) => q.name);
      cut(`${p.name} down`, mine.length ? `${list(mine)}: only dangerous up close now` : 'Hunters lose their eyes here', mine.length ? 'radar' : 'spareRadar');
    } else if (p.role === 'fuel') {
      this.fuel = false;
      for (const v of this.traffic) if (v.alive && v.trip && v.trip.job !== 'civil' && v.trip.job !== 'raid') v.trip.fuel = 35 + this.r() * 100;
      cut('Fuel depot gone', 'Trucks and tanks run dry within minutes, and no more are sent', 'fuelOut');
    } else if (p.role === 'power') {
      this.power = this.has('power');
      const night = !!sim.zone.night;
      const names = this.fed(p);
      if (this.parts.filter((q) => q.role === 'power').length > 1) cut('Blackout', `${names.length ? list(names).replace(/^./, (c) => c.toUpperCase()) : p.name}: no lights, slow guns`, night ? 'blackout' : 'power');
      else cut('Power out', night ? 'No lights anywhere. Big guns are cranked by hand' : 'Big guns are cranked by hand: slower and wilder. Missiles lock slowly', 'power');
    } else if (p.role === 'mast') {
      this.radio = false;
      cut('Radio mast down', 'Bases can no longer call for help', 'mast');
    } else if (p.role === 'command') {
      const more = this.has('command');
      cut(`${p.name} gone`, more ? 'One more command post can still send hunters' : 'No more hunter helicopters', more ? 'postMore' : 'postLast');
    } else if (p.role === 'barracks') cut(`${p.name} gone`, this.has('barracks') ? 'No more patrols or help from here' : 'No more patrols or help at all', 'barracks');
    else if (p.role === 'bridge') {
      const turned = this.traffic.filter((v) => v.alive && v.trip && v.trip.job !== 'civil').length;
      cut('Bridge down', turned ? 'Traffic has to find another way' : 'Nothing drives across here again', 'bridge');
    } else cut(`${p.name} destroyed`, 'This stretch of sky is yours', 'sam');
    this.rise();
  }
  private collapse(f: Foe): void {
    const { traffic } = this;
    const { land, foes } = this.sim;
    const i = land.bridges.findIndex((b) => flat(b, f) < 1);
    if (i < 0) return;
    const b = land.bridges[i];
    // Whatever was on it goes with it
    for (const o of foes) if (o.alive && o !== f && land.onBridge(o.x, o.z) === b) this.sim.strike(o, 1e6);
    b.down = true;
    if (b.rail) return;
    this.trees.clear();
    for (const v of traffic) {
      if (!v.alive || !v.trip || !v.line) continue;
      const cut = v.line.points.some((p) => flat(p, b) < b.half) && v.line.near(b) > v.s - b.half;
      if (!cut) continue;
      const t = v.trip;
      t.chase = false;
      let ok = this.plan(v, t.stops[t.at]);
      for (let k = 1; k < t.stops.length && !ok; k++) {
        t.at = (t.at + 1) % t.stops.length;
        ok = this.plan(v, t.stops[t.at]);
      }
      t.stuck = !ok;
    }
  }
  private rise(): void {
    if (this.sim.peace) return;
    const n = this.parts.filter((p) => p.down).length;
    let to = this.level;
    while (to < 4 && n >= RISE[to + 1]) to++;
    if (to === this.level) return;
    for (let l = this.level + 1; l <= to; l++) {
      this.reinforce();
      if (l === 3) for (const stops of new Set(this.traffic.filter((f) => f.alive && f.trip?.job === 'convoy' && f.kind !== 'tanker').map((f) => f.trip!.stops))) if (this.fuel) this.send('tank', 'convoy', stops, 0, 0);
    }
    this.level = to;
    this.sim.events.push({ k: 'level' });
    this.sim.radio(to === 2 ? 'level2' : to === 3 ? 'level3' : this.has('command') ? 'level4' : 'level4None', 5);
  }
  /** One more patrol, from a place with barracks that you are not looking at. */
  private reinforce(): void {
    const from = this.garrison(this.sim.me, 220);
    if (from < 0 || !this.fuel) return;
    const f = this.patrol(0);
    if (!f?.trip) return;
    const p = this.net.spots[this.place[from]];
    Object.assign(f, { x: p.x, z: p.z, line: undefined, s: 0 });
    if (this.plan(f, f.trip.stops[f.trip.at])) this.sim.seat(f);
    else this.leave(f);
  }
  /** The closest site with barracks standing, at least `away` from you. */
  private garrison(to: Spot, away: number, not = -1): number {
    const { me, zone } = this.sim;
    const l = this.parts.filter((p) => p.role === 'barracks' && !p.down && p.site !== not && flat(p, me) > away).sort((a, b) => flat(a, to) - flat(b, to));
    return l.length && zone.sites[l[0].site] ? l[0].site : -1;
  }

  // ---------- alarms, help and hunters ----------
  step(dt: number): void {
    const { sim } = this;
    this.aloft = sim.me.state === 'flying' ? this.aloft + dt : 0;
    this.clock -= dt;
    if (this.clock > 0) return;
    this.clock = 0.25;
    if (sim.peace) {
      for (const w of this.watch) [w.on, w.heat, w.call] = [false, 0, -1];
      return;
    }
    const fighting = new Set<number>();
    for (const f of sim.foes) if (f.alive && f.mode === 'fight' && f.site >= 0) fighting.add(f.site);
    this.watch.forEach((w, i) => {
      const seen = fighting.has(i);
      w.heat = clamp(w.heat + (seen ? 0.25 / 1.5 : -0.25 / 6));
      if (seen) w.quiet = 0;
      else w.quiet += 0.25;
      if (!w.on && w.heat >= 1) this.raise(i, w);
      if (w.on && w.quiet > 22) w.on = false;
      if (w.call > 0 && sim.t > w.call) {
        w.call = -1;
        this.help(i);
      }
    });
    this.hunters();
  }
  private raise(i: number, w: Watch): void {
    const { sim } = this;
    const s = sim.zone.sites[i];
    w.on = true;
    for (const f of sim.foes) if (f.alive && f.site === i && f.mode === 'calm') [f.mode, f.last, f.forget] = ['search', { x: sim.me.x, z: sim.me.z }, 14];
    sim.events.push({ k: 'alarm', x: s.x, z: s.z });
    if (sim.t - w.called < 90) return;
    w.called = sim.t;
    if (this.radio) w.call = sim.t + 5;
    else sim.radio('silentAlarm', 3.5);
  }
  /** Trucks from the nearest barracks drive over. */
  private help(i: number): void {
    const { sim } = this;
    if (!this.radio || !this.fuel) return;
    const out = this.traffic.filter((f) => f.alive && f.trip?.job === 'help').length;
    const site = sim.zone.sites[i];
    const from = this.garrison(site, 190, i);
    if (from < 0 || out > 3) return;
    const stops = [this.place[from], this.place[i], this.place[from]];
    const kinds: Kind[] = this.level >= 3 ? ['pickup', 'pickup', 'tank'] : ['pickup', 'pickup'];
    const sent = kinds.map((k, n) => this.send(k, 'help', stops, 0, n)).filter((f) => !!f);
    sent.forEach((f, n) => {
      f.s = (sent.length - 1 - n) * 14;
      f.yaw = f.aim = f.line!.place(f.s).yaw;
      sim.seat(f);
    });
    if (sent.length) sim.radio('help', 4.5, false, { place: sim.zone.sites[from].name.toLowerCase(), way: compass(sim.zone.sites[from], sim.me) });
  }

  private hunters(): void {
    const { sim } = this;
    const { me } = sim;
    const out = sim.foes.find((f) => flies(f.kind) && f.alive && !(f.rounds && f.mode === 'calm'));
    if (out) {
      this.hunt = 0;
      // A radar that sees you tells them where you are
      this.spotted = me.state === 'flying' && this.parts.some((p) => p.role === 'radar' && !p.down && flat(p, me) < 430 && sim.land.clear({ x: p.x, y: p.foes[0].y + 9, z: p.z }, me));
      return;
    }
    if (this.level < 4 || me.state !== 'flying') return;
    this.hunt += 0.25;
    if (this.hunt < HUNT_GAP || this.aloft < GRACE) return;
    const from = this.parts.filter((p) => p.role === 'command' && !p.down).sort((a, b) => flat(b, me) - flat(a, me))[0];
    if (!from) return;
    const d = flat(from, me) || 1;
    const far = Math.max(300, Math.min(520, d));
    const p = { x: me.x + ((from.x - me.x) / d) * far, z: me.z + ((from.z - me.z) / d) * far };
    const way = Math.atan2(me.x - p.x, me.z - p.z);
    const f = sim.foe('hind', p.x, p.z, way, { y: sim.land.top(p.x, p.z) + 15, vx: 0, vz: 0, mode: 'search', last: { x: me.x, z: me.z }, forget: 30 });
    void f;
    this.hunt = 0;
    sim.events.push({ k: 'hunt' });
    sim.radio('hunter', 5, true, { way: compass(p, me) });
  }
  /** Flies a hunter: straight at you while it knows where you are, round your last place when it doesn't, then home. */
  fly(f: Foe, far: number, dt: number): void {
    const { me, land } = this.sim;
    if (this.spotted && !this.sim.peace) [f.last, f.forget] = [{ x: me.x, z: me.z }, Math.max(f.forget, 8)];
    if (this.sim.peace || me.state === 'gone' || me.state === 'parked') f.forget = Math.min(f.forget, 0);
    let to: Spot;
    let fast = SPECS.hind.speed;
    if (f.forget > 0) {
      const a = this.sim.t * 0.35 + f.id;
      const wide = 45;
      // The camera sees further north than south, so it fights up there
      to = { x: f.last.x + Math.sin(a) * wide, z: f.last.z + Math.cos(a) * wide - (f.sees ? 11 : 0) };
      fast = f.sees ? 24 : fast;
    } else if (f.rounds && this.has('command')) {
      // Back to its rounds, not in a hurry
      to = f.rounds[f.leg!];
      if (flat(to, f) < 45) f.leg = (f.leg! + 1) % f.rounds.length;
      fast = 15;
    } else {
      // It has lost you
      const home = this.parts.find((p) => p.role === 'command' && !p.down) ?? { x: Math.sign(f.x || 1) * 1500, z: f.z };
      const d = flat(home, f) || 1;
      if (far > 260 && (d < 60 || far > 420)) {
        this.leave(f);
        return;
      }
      // Not over your head on the way back
      to = d < 60 ? { x: f.x + (f.x - me.x), z: f.z + (f.z - me.z) } : home;
    }
    helm(land, f, to, fast, 15, f.sees || (f.forget > 0 && flat(f, f.last) < 90) ? f.last : null, dt);
  }
  /** You crashed: the hunters go home and the sirens stop. */
  calm(): void {
    for (const w of this.watch) [w.on, w.heat, w.call] = [false, 0, -1];
    for (const f of this.sim.foes) if (f.kind === 'hind' && f.alive) f.forget = 0;
    this.hunt = 0;
  }
  /** The nearest ringing alarm, in meters. */
  siren(): number {
    return this.watch.reduce((a, w, i) => (w.on ? Math.min(a, flat(this.sim.zone.sites[i], this.sim.me)) : a), 9999);
  }
}

const list = (l: string[]): string => (l.length < 2 ? (l[0] ?? '') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
/** Which way one place lies from another. */
export function compass(p: Spot, from: Spot): string {
  return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round((Math.atan2(p.x - from.x, -(p.z - from.z)) / 6.2832 + 1) * 8) % 8];
}
