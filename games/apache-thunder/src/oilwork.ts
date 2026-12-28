// What is special about the oil fields: smoke to hide in, and four jobs of their own. Blow out a burning well with a charge from
// the winch, lift workers off a burning platform, steal a tanker truck, and fetch a spy without being seen in a searchlight.
import type { Job, Missions } from './missions';
import type { Thing } from './scenery';
import type { Airman, Cargo, Foe, Kind, Sim } from './sim';
import { turned } from './sites';
import { clamp, ease, flat, mix, rng, towards, turn, type Point, type Spot } from './util';

/** The wind blows towards +x, for the smoke too. */
const DRIFT = 25;
const LONG = 31;
const WIDE = 15;
/** Seconds that a burning platform stands once you are there. */
const STANDS = 180;
/** Seconds out of the light before the spy dares to come out. */
const SHY = 15;
/** How close to the flame the charge has to land. */
const CLOSE = 9;

export interface Bank extends Point {
  /** 1 is a burning well. */
  size: number;
  /** When it has burnt out, or never. */
  until: number;
}
interface Well extends Point {
  out: boolean;
}

export class Oil {
  readonly wells: Well[] = [];
  private fires: Bank[] = [];
  /** How deep in smoke you are, 0 to 1. */
  thick = 0;
  /** The platform on fire, and how long it has left. */
  platform: Thing | null = null;
  left = STANDS;
  private gone = 0;
  private spyAt = 0;
  private seen = 0;
  private darkFor = 99;
  private again = 0;
  private dump: Spot | null = null;

  constructor(private sim: Sim) {
    const at = sim.zone.props.wellhead ?? [];
    for (let i = 0; i < at.length; i += 5) this.wells.push({ x: at[i], y: at[i + 1], z: at[i + 2], out: false });
    // Boats watch the platforms, most of them the one that burns
    this.rigs.forEach((t, i) => (i ? (['gunboat'] as const) : (['gunboat', 'junk', 'gunboat'] as const)).forEach((kind, n, l) => this.launch(kind, t, (n / l.length) * 6.28 + 0.6)));
  }
  /** The platforms, the nearest to home first. */
  private get rigs(): Thing[] {
    const { land, home, zone } = this.sim;
    return land.things.things.filter((t) => t.name === 'platform').sort((a, b) => flat(a, home ?? zone.home) - flat(b, home ?? zone.home));
  }

  // ---------- boats ----------
  readonly fleet: Foe[] = [];
  private deep(p: Spot, less = 0): boolean {
    return this.sim.land.height(p.x, p.z) < -1.4 + less && Math.max(Math.abs(p.x), Math.abs(p.z)) < this.sim.land.edge - 12;
  }
  private launch(kind: Kind, c: Spot, a: number): void {
    const { sim } = this;
    for (let k = 0; k < 24; k++) {
      const [b, d] = [a + k * 0.53, 46 - (k >> 3) * 8];
      const p = { x: c.x + Math.sin(b) * d, z: c.z + Math.cos(b) * d };
      if (!this.deep(p) || this.fleet.some((o) => flat(o, p) < 24)) continue;
      const f = sim.foe(kind, p.x, p.z, b + 1.57, { y: sim.land.water(p.x, p.z), lap: { x: c.x, z: c.z }, vx: 0, vz: 0 });
      f.block = { x: p.x, z: p.z, w: kind === 'gunboat' ? 2.6 : 1.4, d: kind === 'gunboat' ? 9.8 : 6.2, yaw: f.yaw, top: f.y + 2 };
      this.fleet.push(f);
      return;
    }
  }
  /** Round the platform, or round you when they have seen you, and never aground. */
  private sail(f: Foe, dt: number): void {
    const { sim } = this;
    const c = f.lap!;
    const hot = f.mode !== 'calm' && f.forget > 0;
    const mid = hot && flat(f.last, c) < 120 ? f.last : c;
    const a = Math.atan2(f.x - mid.x, f.z - mid.z) + 0.6;
    const to = { x: mid.x + Math.sin(a) * 45, z: mid.z + Math.cos(a) * 45 };
    const want = Math.atan2(to.x - f.x, to.z - f.z);
    const ahead = (yaw: number, d: number) => ({ x: f.x + Math.sin(yaw) * d, z: f.z + Math.cos(yaw) * d });
    const free = (yaw: number) => [11, 22].every((d) => {
      const p = ahead(yaw, d);
      return this.deep(p) && flat(p, c) > 23 && !this.fleet.some((o) => o !== f && o.alive && flat(o, p) < 13);
    });
    const way = [0, 0.4, -0.4, 0.9, -0.9, 1.5, -1.5, 2.2, -2.2, 3.1].map((o) => want + o).find(free);
    f.yaw = towards(f.yaw, way ?? want, 0.95 * dt);
    const fast = way === undefined ? 0 : (f.kind === 'gunboat' ? 10 : 9) * (hot ? 1 : 0.45) * (Math.abs(turn(f.yaw, way)) > 0.9 ? 0.4 : 1);
    const v = mix(Math.hypot(f.vx ?? 0, f.vz ?? 0), fast, ease(0.8, dt));
    const p = ahead(f.yaw, v * dt);
    if (this.deep(p, 0.5) && flat(p, c) > 18) [f.x, f.z, f.vx, f.vz] = [p.x, p.z, Math.sin(f.yaw) * v, Math.cos(f.yaw) * v];
    else [f.vx, f.vz] = [0, 0];
    f.y = sim.land.water(f.x, f.z);
    f.home = { x: f.x, z: f.z };
    Object.assign(f.block!, { x: f.x, z: f.z, yaw: f.yaw, top: f.y + 2 });
  }

  // ---------- smoke ----------
  /** Everything that smokes now. */
  get banks(): Bank[] {
    return [...this.wells.filter((w) => !w.out).map((w) => ({ x: w.x, y: w.y, z: w.z, size: 1, until: Infinity })), ...this.fires];
  }
  /** A tank went up: new cover, for a while. */
  burn(p: Point, size: number, long: number): void {
    this.fires.push({ x: p.x, y: p.y, z: p.z, size, until: this.sim.t + long });
    // In the duel at the refinery not everything may vanish in it
    if (this.fires.length > (this.sim.ace?.stage === 1 ? 4 : 10)) this.fires.shift();
  }
  /** How thick the smoke is at a spot, 0 to 1. */
  smoke(p: Spot): number {
    let k = 0;
    for (const b of [...this.wells, ...this.fires]) {
      if ('out' in b && b.out) continue;
      const size = 'size' in b ? b.size * clamp((b.until - this.sim.t) / 12) : 1;
      if (size <= 0) continue;
      const [x, z] = [(p.x - b.x - DRIFT * size) / (LONG * size), (p.z - b.z) / (WIDE * size)];
      k = Math.max(k, clamp((1 - Math.hypot(x, z)) * 3.5));
    }
    return k;
  }
  /** Nobody finds you in there, unless they are right beside you. */
  get hides(): boolean {
    return this.thick > 0.55;
  }

  step(dt: number): void {
    const { sim } = this;
    const { me } = sim;
    this.fires = this.fires.filter((f) => f.until > sim.t);
    for (const f of this.fleet) if (f.alive) this.sail(f, dt);
    const flying = me.state === 'flying';
    this.thick = flying ? this.smoke(me) : 0;
    if (this.hides) {
      sim.once('smoke', 4.5);
      // It eats at the engines, but never finishes you off
      if (me.hp > 12) me.hp -= 1.7 * dt;
      for (const s of sim.shots) if (s.kind === 'sam' && !s.fooled && !s.long && flat(s, me) > 14) [s.fooled, s.life] = [true, Math.min(s.life, 3)];
    }
    // Right over a burning well it is hot
    if (flying && me.hp > 5 && this.wells.some((w) => !w.out && flat(w, me) < 7)) {
      me.hp -= 6 * dt;
      sim.once('hot', 3);
    }
    const caught = sim.lights?.caught ?? 0;
    this.darkFor = caught > this.seen || (sim.lights?.lit ?? 0) > 0.3 ? 0 : this.darkFor + dt;
    this.seen = caught;
  }

  // ---------- the jobs ----------
  begin(m: Missions): void {
    const { sim } = this;
    const { zone, land, home } = sim;
    const r = rng(zone.seed ^ 0x0b1);
    const lone = this.wells.filter((w) => zone.sites.every((s) => s.kind === 'landmark' || flat(s, w) > Math.max(s.w, s.d) + 30));
    const well = (lone.length ? lone : [...this.wells]).sort((a, b) => flat(a, home) - flat(b, home))[0];
    if (well) {
      m.special('well', 'Blow out a burning well', well, 'Drop the big charge right on the flame. It waits beside your pad', 1200);
      this.dump = m.firm(turned({ ...home, yaw: 0 }, 27, 4));
    }

    this.platform = this.rigs[0] ?? null;
    if (this.platform) {
      const t = this.platform;
      const j = m.special('platform', 'Save the platform workers', t, 'Four of them on a burning platform, with armed boats around it. It won\u2019t stand long once you get there', 1300);
      const pad = turned(t, 8.2, 4.6);
      for (let i = 0; i < 4; i++) {
        const p = turned({ ...pad, yaw: t.yaw }, i % 2 ? 1.9 : -1.9, i > 1 ? 1.7 : -1.7);
        j.people.push({ ...p, y: t.y + 12.56, deck: { ...pad, y: t.y + 12.56 }, state: 'wait', t: 0, yaw: t.yaw, moving: 0 });
      }
      sim.crew.push(...j.people);
    }

    const yard = zone.sites.filter((s) => s.kind === 'field').sort((a, b) => flat(a, home) - flat(b, home))[1] ?? zone.sites.find((s) => s.kind === 'depot');
    if (yard) {
      let at: Spot | null = null;
      for (let k = 0; k < 200 && !at; k++) {
        const p = turned(yard, (r() * 2 - 1) * (yard.w - 9), (r() * 2 - 1) * (yard.d - 9));
        if (land.top(p.x, p.z) - land.floor(p.x, p.z) < 0.3 && !land.things.near({ ...p, y: land.floor(p.x, p.z) + 1 }, 5).length && !sim.foes.some((f) => f.kind !== 'trooper' && flat(f, p) < 9)) at = p;
      }
      if (at) {
        const j = m.special('tanker', 'Steal a tanker truck', at, `Full of fuel, parked at the ${yard.name.toLowerCase()}. One good hit and it blows`, 1400);
        j.cargo = sim.load('tanker', at, 'tanker');
        j.cargo.hp = 45;
      }
    }

    const base = zone.sites.find((s) => s.kind === 'base');
    if (base) {
      // As well hidden from their lamps as it gets, but close to them
      const lamps = sim.foes.filter((f) => f.kind === 'light' && f.alive);
      let [best, at]: [number, Spot | null] = [1e9, null];
      for (let k = 0; k < 90; k++) {
        const [a, d] = [k * 0.42, Math.max(base.w, base.d) + 48 + (k % 5) * 13];
        const p = { x: base.x + Math.sin(a) * d, z: base.z + Math.cos(a) * d };
        const s = land.slope(p.x, p.z);
        if (Math.hypot(s.x, s.z) > 0.3 || land.height(p.x, p.z) < 1.5 || land.top(p.x, p.z) - land.height(p.x, p.z) > 0.4 || Math.max(Math.abs(p.x), Math.abs(p.z)) > land.edge - 40) continue;
        if (zone.sites.some((q) => q !== base && flat(q, p) < Math.max(q.w, q.d) + 25) || land.things.near({ ...p, y: land.height(p.x, p.z) + 1 }, 4).length) continue;
        const up = { ...p, y: land.height(p.x, p.z) + 13 };
        const v = lamps.filter((f) => flat(f, p) < 112 && land.clear({ x: f.x, y: f.y + 5, z: f.z }, up)).length * 10 + r() * 4;
        if (v < best) [best, at] = [v, p];
      }
      if (at) {
        const j = m.special('spy', 'Fetch the spy, unseen', at, 'He hides near their main base. If a searchlight catches you with him aboard, his cover is blown', 1600);
        const a: Airman = { ...at, y: land.floor(at.x, at.z), state: 'wait', t: 0, yaw: 0, moving: 0 };
        j.people.push(a);
        sim.crew.push(a);
      }
    }
  }
  /** A finished job in a saved game. */
  recall(j: Job, at: number | undefined): void {
    if (j.state === 'open') return;
    if (j.id === 'well' && at !== undefined && this.wells[at]) this.wells[at].out = true;
    if (j.id === 'platform' && this.platform && this.sim.land.things.stands(this.platform.id)) this.sim.land.things.harm(this.platform, 1e9);
    for (const a of j.people) if (a.state === 'wait') a.state = 'lost';
  }
  /** Which well was blown out, for the saved game. */
  get blown(): number {
    return this.wells.findIndex((w) => w.out);
  }

  /** Four times a second: won, lost, or neither yet. */
  run(j: Job, m: Missions): boolean | null {
    return j.id === 'well' ? this.well(j, m) : j.id === 'platform' ? this.rescue(j, m) : j.id === 'tanker' ? this.tanker(j, m) : this.spy(j, m);
  }
  private well(j: Job, m: Missions): boolean | null {
    const { sim } = this;
    if (this.blown >= 0) return true;
    const c = j.cargo;
    // There is always another one
    if (!c || c.state === 'gone') {
      if (!c || sim.t > this.again) {
        const old = c ? sim.cargo.indexOf(c) : -1;
        if (old >= 0) sim.cargo.splice(old, 1);
        j.cargo = sim.load('charge', this.dump!, 'charge');
        j.cargo.hp = 30;
      }
    } else if (c.state === 'slung') m.tell(j, 'charge', 4.5);
    return null;
  }
  /** The charge has come down, or was hit. */
  blow(c: Cargo): void {
    const { sim } = this;
    c.state = 'gone';
    this.again = sim.t + 4;
    sim.fuse(c.x, c.y + 0.8, c.z, 2.4, true);
    const w = this.wells.find((q) => !q.out && flat(q, c) < CLOSE);
    if (w) {
      w.out = true;
      sim.radio('wellOut', 4.5, true);
    } else sim.radio('wellMiss', 4, true);
  }

  private rescue(j: Job, m: Missions): boolean | null {
    const { sim } = this;
    const t = this.platform!;
    const stands = sim.land.things.stands(t.id);
    const waiting = j.people.filter((a) => ['wait', 'run', 'lift'].includes(a.state));
    if (stands && !j.on && sim.me.state === 'flying' && waiting.length && flat(t, sim.me) < (m.tracked === j.id ? 190 : 70)) {
      j.on = true;
      m.tell(j, 'platform', 5, true);
    }
    if (j.on && stands) {
      this.left -= 0.25;
      if (this.left < 45 && waiting.length) m.tell(j, 'platformLast', 4, true);
      // Everybody is off: it goes a moment later, when you are clear of it
      this.gone = waiting.length ? 0 : this.gone + 0.25;
      if (this.left <= 0 || (this.gone > 5 && flat(t, sim.me) > 45)) {
        sim.wreck(t, 1e9, false);
        for (const [x, z] of [[-8, -4], [7, 5], [0, 0]]) {
          const p = turned(t, x, z);
          sim.fuse(p.x, 9, p.z, 1.9, false);
        }
      }
    }
    if (!sim.land.things.stands(t.id)) for (const a of j.people) if (['wait', 'run', 'lift'].includes(a.state)) a.state = 'lost';
    if (j.people.some((a) => !['home', 'lost'].includes(a.state))) return null;
    return j.people.some((a) => a.state === 'home');
  }

  private tanker(j: Job, m: Missions): boolean | null {
    const c = j.cargo!;
    if (c.state === 'home') return true;
    if (c.state === 'gone') return false;
    j.spot = { x: c.x, z: c.z };
    if (c.state === 'slung' && !j.told.has('tanker')) {
      m.tell(j, 'tanker', 4.5, true);
      const i = this.sim.zone.sites.findIndex((s) => flat(s, c) < Math.hypot(s.w, s.d) + 12);
      if (i >= 0) this.sim.net!.chase(i);
    }
    return null;
  }

  private spy(j: Job, m: Missions): boolean | null {
    const { sim } = this;
    const a = j.people[0];
    if (a.state === 'home') return true;
    if (a.state === 'lost') return false;
    if (a.state === 'aboard') {
      if (!j.on) {
        [j.on, this.spyAt] = [true, sim.lights?.caught ?? 0];
        m.tell(j, 'spyIn', 4.5, true);
      }
      if ((sim.lights?.caught ?? 0) > this.spyAt) {
        sim.radio('spyBlown', 4.5, true);
        return false;
      }
      return null;
    }
    // He stays down while the lights are on you
    const shy = this.darkFor < SHY;
    if (shy && a.state !== 'lift') {
      if (a.state !== 'held' && flat(a, sim.me) < 160) sim.radio('spyShy', 4);
      a.state = 'held';
    } else if (!shy && a.state === 'held') a.state = 'wait';
    return null;
  }

  // ---------- what to do now ----------
  note(j: Job): string {
    const { sim } = this;
    const [a] = j.people;
    if (j.id === 'well') return j.cargo?.state === 'slung' ? 'Drop the charge on the flame' : 'Hook the charge beside your pad';
    if (j.id === 'tanker') return j.cargo!.state === 'slung' ? 'Carry it home. Don\u2019t let it get hit' : 'Hover over the tanker to hook on';
    if (j.id === 'spy') return a.state === 'aboard' ? 'Home, and stay out of the lights' : a.state === 'held' ? `He\u2019s hiding. Stay dark for ${Math.ceil(SHY - this.darkFor)} s` : 'Winch up the spy';
    const wait = j.people.filter((q) => ['wait', 'run', 'lift'].includes(q.state)).length;
    const on = j.people.filter((q) => q.state === 'aboard').length;
    if (!wait) return `Fly ${on} home`;
    if (sim.crew.filter((q) => q.state === 'aboard').length >= sim.gear.seats) return `Full. Fly ${on} home and come back`;
    const s = Math.max(0, Math.ceil(this.left));
    return j.on ? `Winch up ${wait}: ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} left` : 'Fly to the burning platform';
  }
  aim(j: Job): Point | null {
    const { sim } = this;
    const c = j.cargo;
    const flatten = (p: Spot, y = 3): Point => ({ x: p.x, z: p.z, y: sim.land.floor(p.x, p.z) + y });
    if (j.id === 'well') return c && c.state !== 'slung' && c.state !== 'fall' ? flatten(c) : flatten(j.spot, 6);
    if (j.id === 'tanker') return flatten(c!.state === 'slung' ? sim.home : c!);
    const next = j.people.filter((a) => !['home', 'lost', 'aboard'].includes(a.state)).sort((a, b) => flat(a, sim.me) - flat(b, sim.me))[0];
    return next ? { x: next.x, y: next.y + 2, z: next.z } : flatten(sim.home);
  }
}
