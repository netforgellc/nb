// The things to do in a zone. Every one looks at the world as it is, not at single events, so none can get stuck:
// a target that is already gone counts as done, and one that can't be won any more ends in failure.
import { briefing, word, WORDS, type Order } from './actual';
import { FUEL, type JobSave, type Save } from './campaign';
import type { Topic } from './lines';
import { compass, type Part } from './network';
import { civil, SPECS, type Airman, type Cargo, type Foe, type Kind, type Sim } from './sim';
import { turned } from './sites';
import { clamp, flat, rng, type Point, type Spot } from './util';
import type { Site, SiteKind } from './zone';

export type JobKind = 'destroy' | 'rescue' | 'hunt' | 'protect' | 'capture' | 'escort' | 'special' | 'final';
export interface Job {
  id: string;
  kind: JobKind;
  name: string;
  main: boolean;
  state: 'open' | 'done' | 'failed';
  /** Under way: a clock is running. */
  on: boolean;
  pay: number;
  /** Why it is worth doing, for the list. */
  why: string;
  spot: Spot;
  part?: Part;
  people: Airman[];
  /** The pen is open. */
  freed: boolean;
  pen?: Foe;
  cargo?: Cargo;
  /** Vehicles that matter: a convoy, a prison truck, attackers. */
  foes: Foe[];
  /** Protect: what is left of the town, and which attack is next. */
  hp: number;
  wave: number;
  next: number;
  /** Where the next attack comes from. */
  from: string;
  told: Set<string>;
}
/** Main objectives before the last one opens. */
export const NEED = 4;
const PAY: Record<JobKind, number> = { destroy: 700, rescue: 1000, hunt: 900, protect: 1000, capture: 900, escort: 1200, special: 1200, final: 2000 };
export const BOUNTY: Partial<Record<Kind, number>> = { tank: 80, pickup: 25, trooper: 5, flak: 50, sam: 120, radar: 100, command: 150, barracks: 80, fuel: 20, power: 100, mast: 80, warehouse: 40, bridge: 50, lorry: 15, tanker: 35, hind: 400, viper: 500, tower: 10, light: 20, staff: 50, naval: 150, stack: 100, hatch: 200, loco: 250, wagon: 60, coach: 120, gunboat: 120, junk: 40, sluice: 100 };
export const FINE = 400;
/** A camel costs less than a man, but not little. */
export const CAMEL = 150;
const WAVES: Kind[][] = [['pickup', 'pickup'], ['pickup', 'pickup', 'lorry'], ['pickup', 'tank', 'pickup']];

export class Missions {
  readonly jobs: Job[] = [];
  tracked = '';
  cash: number;
  private clock = 0;
  private r: () => number;
  private luck: () => number;
  /** Something worth saving has happened. */
  dirty = false;

  private readonly base: Save;

  constructor(private sim: Sim, readonly save: Save) {
    this.base = { ...save };
    this.cash = save.cash;
    this.r = rng(sim.zone.seed ^ 0x3a7);
    this.luck = rng((sim.zone.seed ^ 0x51d) + save.kills * 7);
    const { zone } = sim;
    sim.net!.restore(save.dead, save.level);
    zone.objectives.forEach((o, i) => {
      if (o.name === 'Bring back the downed crew') return;
      this.add(`m${i}`, o.job, o.name, true, o);
    });
    if (sim.crew.length) {
      const j = this.make('crew', 'rescue', 'Bring back the downed crew', false, sim.crew[0], 'Earns a spare helicopter');
      j.people = [...sim.crew];
      j.freed = true;
      j.pay = 500;
    }
    if (zone.moored) {
      const j = this.make('cache', 'capture', 'Steal a patrol boat', false, zone.moored, 'It is tied up at a landing. Lift it off the water and carry it home');
      j.pay = 1500;
      j.cargo = sim.load('skiff', zone.moored, 'cache');
    }
    if (sim.boats) this.make('boat', 'escort', 'Bring the hospital boat to the sea', false, sim.boats.hospital, 'It sets off when you get there. Gunboats will come for it');
    sim.oil?.begin(this);
    const old = zone.moored || sim.oil ? undefined : zone.sites.find((s) => s.kind === 'landmark' && s.name === 'Old fort') ?? zone.sites.find((s) => s.kind === 'landmark');
    const secret = old?.name === 'Slot canyon';
    if (old && secret) {
      const j = this.make('cache', 'capture', 'Steal the secret weapon', false, old, 'Hidden in a slot canyon. Carry it out between the walls');
      j.pay = 1500;
      j.cargo = sim.load('cache', old, 'cache');
    } else if (old) {
      const j = this.make('cache', 'capture', 'Lift out the smugglers\u2019 crate', false, old, 'Nobody guards it. Well, hardly');
      j.pay = 600;
      // In the old fort's yard, or beside whatever else it is
      const p = old.name === 'Old fort' ? turned(old, 3, 1) : turned(old, 0, old.d + 9);
      j.cargo = sim.load('cache', this.firm(p), 'cache');
    }
    // Fuel and ammunition for those who look around
    const spots = zone.sites.filter((s) => s.kind === 'town' || s.kind === 'crash');
    spots.forEach((s, i) => {
      const id = `s${i}`;
      if (save.used.includes(id)) return;
      const a = this.r() * 6.28;
      const d = s.kind === 'town' ? s.w + 26 : 24;
      sim.load(i % 2 ? 'ammo' : 'fuel', this.firm({ x: s.x + Math.sin(a) * d, z: s.z + Math.cos(a) * d }), id);
    });
    for (const q of save.jobs) this.recall(q);
    if (zone.mercy) {
      // Saved before there were repair crates: nothing for what was cleared back then
      const old = !save.left && save.dead.length > 0;
      zone.sites.forEach((_, i) => (old ? this.empty(i) && save.used.push(`sr${i}`) : this.cleared(i)));
      const { left = [] } = save;
      for (let i = 0; i + 1 < left.length; i += 2) sim.load('repair', { x: left[i], z: left[i + 1] }, 'r');
    }
    this.tracked = this.jobs.some((j) => j.id === save.tracked && j.state === 'open') ? save.tracked : '';
    // The last target is all that is left to do
    if (!this.tracked && this.get('final')?.state === 'open') this.tracked = 'final';
    this.dirty = false;
  }
  /** One of the oil fields' own jobs. */
  special(id: string, name: string, spot: Spot, why: string, pay: number): Job {
    const j = this.make(id, 'special', name, false, spot, why);
    j.pay = pay;
    return j;
  }
  /** Level, dry ground close to a spot. */
  firm(p: Spot): Spot {
    const { land } = this.sim;
    for (let r = 0; r < 60; r += 4)
      for (let k = 0; k < (r ? 10 : 1); k++) {
        const q = { x: p.x + Math.sin(k * 0.628) * r, z: p.z + Math.cos(k * 0.628) * r };
        const s = land.slope(q.x, q.z);
        if (Math.hypot(s.x, s.z) < 0.3 && land.height(q.x, q.z) > 1.5 && land.top(q.x, q.z) - land.height(q.x, q.z) < 0.4 && Math.max(Math.abs(q.x), Math.abs(q.z)) < land.edge - 30) return q;
      }
    return p;
  }
  private make(id: string, kind: JobKind, name: string, main: boolean, spot: Spot, why: string): Job {
    const j: Job = { id, kind, name, main, state: 'open', on: false, pay: PAY[kind], why, spot: { x: spot.x, z: spot.z }, people: [], freed: false, foes: [], hp: 100, wave: 0, next: 0, from: '', told: new Set() };
    this.jobs.push(j);
    return j;
  }
  private site(kind: SiteKind, p?: Spot): Site | undefined {
    const l = this.sim.zone.sites.filter((s) => s.kind === kind);
    return p ? l.sort((a, b) => flat(a, p) - flat(b, p))[0] : l[0];
  }
  private add(id: string, kind: JobKind, name: string, main: boolean, at: Spot): void {
    const { sim } = this;
    const net = sim.net!;
    if (kind === 'destroy') {
      const part = [...net.parts].filter((p) => p.role !== 'bridge').sort((a, b) => flat(a, at) - flat(b, at))[0];
      this.make(id, kind, name, main, part, part.does).part = part;
    } else if (kind === 'rescue') {
      const s = this.site('prison', at)!;
      const j = this.make(id, kind, name, main, turned(s, -9, 15), 'Four of ours are in the pen');
      const [x, z] = [j.spot.x, j.spot.z];
      j.pen = sim.foe('cage', x, z, s.yaw, { site: sim.zone.sites.indexOf(s) });
      for (let i = 0; i < 4; i++) {
        const p = turned({ ...j.spot, yaw: s.yaw }, -3 + i * 2, -1 + (i % 2) * 2);
        const a: Airman = { ...p, y: sim.land.floor(p.x, p.z), state: 'held', t: 0, yaw: s.yaw, moving: 0 };
        sim.crew.push(a);
        j.people.push(a);
      }
    } else if (kind === 'capture') {
      const s = this.site('mast', at)!;
      const j = this.make(id, kind, name, main, turned(s, 5, 8), 'Their codes tell us where the last target is weak');
      j.cargo = sim.load('codes', j.spot, 'codes');
    } else if (kind === 'hunt') {
      const s = this.site('base') ?? this.site('port')!;
      this.make(id, kind, 'Stop the commander\u2019s convoy', main, s, sim.zone.slides?.length ? 'It sets off when you do. Boulders over the road can stop it' : 'It sets off when you do');
    } else if (kind === 'protect') {
      const s = sim.zone.sites.filter((q) => q.kind === 'town').sort((a, b) => flat(a, at) - flat(b, at))[0];
      const j = this.make(id, kind, `Defend ${s.name}`, main, s, 'Three attacks by road. They start when you get there');
      j.spot = { x: s.x, z: s.z };
    }
  }
  private recall(q: JobSave): void {
    let j = this.jobs.find((k) => k.id === q.id);
    if (!j && /^f\d+$/.test(q.id) && this.sim.net!.parts[+q.id.slice(1)]) j = this.substitute(this.sim.net!.parts[+q.id.slice(1)]);
    if (!j && q.id === 'final') j = this.open();
    if (!j) return;
    j.state = q.state;
    if (j.kind === 'final' && q.gone) this.sim.last!.restore(q.gone, q.at ?? 0);
    j.freed ||= q.freed;
    if (j.freed && j.pen?.alive) this.sim.quiet(j.pen);
    // Whoever is not home or lost waits where they were
    j.people.forEach((a, i) => (a.state = i < q.home ? 'home' : i < q.home + q.lost ? 'lost' : j.freed ? 'wait' : a.state));
    j.people.forEach((a) => a.state === 'home' && (a.t = 99));
    if (j.cargo && q.state !== 'open') j.cargo.state = 'gone';
    if (j.kind === 'special') this.sim.oil?.recall(j, q.at);
    if (j.kind === 'escort' && q.state !== 'open') this.sim.boats!.hospital.state = q.state === 'done' ? 'safe' : 'sunk';
  }
  /** Safe to save: standing at base with everybody out, and no clock running that a reload would turn back. */
  get settled(): boolean {
    const { sim } = this;
    return sim.me.state === 'parked' && !sim.over && sim.last?.stage !== 4 && !sim.crew.some((a) => ['aboard', 'run', 'lift', 'riding'].includes(a.state)) && !this.jobs.some((j) => j.on && j.state === 'open');
  }
  /** Everything needed to carry on later. */
  store(): Save {
    const { sim, save } = this;
    const { base } = this;
    const { score } = sim;
    return Object.assign(save, {
      time: base.time + sim.t, kills: base.kills + score.kills, civilians: base.civilians + score.civilians, crashes: base.crashes + score.deaths.length, won: sim.over === 'won',
      cash: this.cash, lives: sim.me.lives, dead: sim.net!.fallen(), level: sim.net!.level, tracked: this.tracked, when: Date.now(),
      used: [...new Set([...save.used, ...sim.cargo.filter((c) => c.state === 'gone' && c.id[0] === 's').map((c) => c.id)])],
      left: sim.cargo.filter((c) => c.id === 'r' && c.state === 'ground').flatMap((c) => [Math.round(c.x), Math.round(c.z)]),
      felled: sim.land.things.store(),
      jobs: this.jobs.map((j) => ({ ...(j.kind === 'final' ? { gone: sim.last!.parts.flatMap((f, i) => (f.alive ? [] : [i])), at: sim.last!.s } : j.id === 'well' && j.state === 'done' ? { at: sim.oil!.blown } : {}), id: j.id, state: j.state, freed: j.freed, home: j.people.filter((a) => a.state === 'home').length, lost: j.people.filter((a) => a.state === 'lost').length })),
    });
  }

  get(id: string): Job | undefined {
    return this.jobs.find((j) => j.id === id);
  }
  get current(): Job | undefined {
    return this.jobs.find((j) => j.id === this.tracked && j.state === 'open');
  }
  track(id: string): void {
    if (this.jobs.some((j) => j.id === id && j.state === 'open')) this.tracked = id;
  }
  /** Takes a job on: the commander says what he wants. */
  accept(id: string): void {
    const same = this.tracked === id;
    this.track(id);
    const j = this.current;
    if (j && !same) this.sim.events.push({ k: 'orders', lines: this.brief(j) });
    this.idle = 0;
  }
  brief(j: Job): string[] {
    const { sim } = this;
    const last: Order = sim.train ? 'finalTrain' : sim.dam ? 'finalDam' : sim.ace ? 'finalViper' : 'finalShip';
    const own: Record<string, Order> = { crew: 'crew', boat: 'boat', well: 'well', platform: 'platform', tanker: 'tanker', spy: 'spy', final: last };
    const what: Order = own[j.id] ?? (j.id === 'cache' ? (j.cargo?.kind === 'skiff' ? 'skiff' : j.pay > 1000 ? 'secret' : 'crate') : j.part ? j.part.role : j.kind === 'capture' ? 'codes' : (j.kind as 'rescue' | 'hunt' | 'protect'));
    return briefing(what, this.save.zone, j.part?.foes.filter((f) => f.alive).length, j.name.replace(/^Defend /, ''));
  }
  private spoken = new Map<string, number>();
  /** The commander's next word on something. */
  private word(k: keyof typeof WORDS, job = ''): string {
    const n = this.spoken.get(k) ?? 0;
    this.spoken.set(k, n + 1);
    return word(WORDS[k][n % WORDS[k].length], job);
  }
  /** Seconds in the air without a job. */
  private idle = 0;
  private nudge(dt: number): void {
    const { me } = this.sim;
    if (this.current || this.sim.over || this.sim.last?.stage === 4 || me.state !== 'flying') return;
    this.idle += dt;
    if (this.idle < 30) return;
    this.idle = -45;
    this.sim.events.push({ k: 'orders', lines: [this.word('nudge')] });
  }
  /** What makes sense next: the last target first, then the nearest that doesn't start a clock. */
  suggest(): Job | undefined {
    if (this.sim.last?.stage === 4) return undefined;
    const { me } = this.sim;
    return this.jobs.filter((j) => j.state === 'open').sort((a, b) => this.rank(a) - this.rank(b) || flat(a.spot, me) - flat(b.spot, me))[0];
  }
  private rank(j: Job): number {
    return j.kind === 'final' ? 0 : j.main ? (j.kind === 'hunt' || j.kind === 'protect' || j.kind === 'escort' ? 2 : 1) : 3;
  }
  get done(): number {
    return this.jobs.filter((j) => j.main && j.kind !== 'final' && j.state === 'done').length;
  }

  // ---------- money ----------
  earn(n: number, why: string): void {
    this.cash = Math.max(0, this.cash + n);
    this.sim.events.push({ k: 'cash', n, why });
  }
  killed(f: Foe): void {
    if (civil(f)) this.earn(-(f.kind === 'camel' ? CAMEL : FINE), f.kind === 'camel' ? 'camel hit' : 'civilian hit');
    else this.earn(BOUNTY[f.kind] ?? 0, '');
    const { sim } = this;
    if (!sim.zone.mercy) return;
    if (f.site >= 0) this.cleared(f.site);
    // One truck in ten carried something useful
    const { land } = sim;
    if (['lorry', 'tanker', 'pickup'].includes(f.kind) && this.luck() < 0.1 && !land.wet(f.x, f.z)) sim.load('repair', this.firm(f), 'r');
  }
  /** An outpost that had at least two guns, and has none left. Most have one, and a crate at each was far too many. */
  private empty(i: number): boolean {
    const guns = this.sim.foes.filter((f) => f.site === i && SPECS[f.kind].range && f.kind !== 'trooper' && !f.mount && f.car === undefined);
    return guns.length > 1 && !guns.some((f) => f.alive);
  }
  /** It has a repair crate for you, once. */
  private cleared(i: number): void {
    const { sim } = this;
    const id = `sr${i}`;
    if (this.save.used.includes(id) || sim.cargo.some((c) => c.id === id)) return;
    if (this.empty(i)) sim.load('repair', this.firm(sim.zone.sites[i]), id);
  }

  // ---------- every step ----------
  step(dt: number): void {
    this.clock -= dt;
    for (const j of this.jobs) if (j.state === 'open' && j.kind === 'protect' && j.on) this.shelling(j, dt);
    if (this.clock > 0) return;
    this.clock = 0.25;
    for (const j of [...this.jobs]) {
      if (j.state !== 'open') continue;
      if (j.kind === 'destroy' && j.part!.down) this.end(j, true);
      else if (j.kind === 'rescue') this.rescue(j);
      else if (j.kind === 'capture') this.capture(j);
      else if (j.kind === 'hunt') this.hunt(j);
      else if (j.kind === 'protect') this.protect(j);
      else if (j.kind === 'escort') this.escort(j);
      else if (j.kind === 'special') {
        const won = this.sim.oil!.run(j, this);
        if (won !== null) this.end(j, won);
      } else if (j.kind === 'final') {
        const ship = this.sim.last!;
        j.spot = { x: ship.x, z: ship.z };
        // No saving while a clock runs
        const on = ship.stage === 2 || ship.stage === 4;
        if (j.on !== on) [j.on, this.dirty] = [on, true];
        if (this.sim.over === 'won' || ship.stage === 4) this.paid(j);
      }
    }
    if (!this.current) this.tracked = '';
    this.nudge(0.25);
  }

  /** The ship is lost to them: pay up, while it still burns. */
  private paid(j: Job): void {
    const ship = this.sim.last!;
    if (ship.escaped) j.pay = PAY.final / 2;
    this.end(j, true);
  }

  tell(j: Job, topic: Topic, keep = 4, now = false): void {
    if (j.told.has(topic)) return;
    j.told.add(topic);
    this.sim.radio(topic, keep, now);
  }

  private rescue(j: Job): void {
    const { sim } = this;
    const { me } = sim;
    if (!j.freed && j.pen && !j.pen.alive) {
      j.freed = true;
      this.dirty = true;
      const net = sim.net!;
      const s = sim.zone.sites[j.pen.site];
      // In some zones two of them are already on their way out
      const truck = this.r() < 0.6 ? this.convoy(['lorry'], 'escape', s, this.site('base') ?? this.site('port')!)[0] : undefined;
      if (truck && truck.trip && !truck.trip.stuck && net.fuel) {
        j.foes = [truck];
        j.people.slice(2).forEach((a) => (a.state = 'riding'));
        this.tell(j, 'truck', 5, true);
      } else this.tell(j, 'pen', 4);
      for (const a of j.people) if (a.state === 'held') a.state = 'wait';
    }
    const truck = j.foes[0];
    const riding = j.people.filter((a) => a.state === 'riding');
    if (truck && riding.length) {
      j.spot = { x: truck.x, z: truck.z };
      const stop = truck.spared || (truck.alive && truck.trip && (truck.trip.stuck || truck.trip.fuel <= 0));
      if (stop) {
        riding.forEach((a, i) => {
          const p = this.firm(turned(truck, i ? 4.5 : -4.5, -3 - i));
          Object.assign(a, { ...p, y: sim.land.floor(p.x, p.z), state: 'wait', t: 0 });
        });
        truck.spared = true;
        this.tell(j, 'truckStopped', 4, true);
      } else if (!truck.alive || truck.trip?.done) {
        riding.forEach((a) => (a.state = 'lost'));
        this.tell(j, truck.alive ? 'truckAway' : 'truckBurnt', 4.5, true);
        this.dirty = true;
      }
    }
    const near = j.people.filter((a) => a.state === 'wait' || a.state === 'run' || a.state === 'lift').sort((a, b) => flat(a, me) - flat(b, me))[0];
    if (near && !riding.length) j.spot = { x: near.x, z: near.z };
    if (j.people.some((a) => !['home', 'lost'].includes(a.state))) return;
    this.end(j, j.people.some((a) => a.state === 'home'));
  }

  private capture(j: Job): void {
    const c = j.cargo!;
    const { sim } = this;
    if (c.state === 'home') return this.end(j, true);
    if (c.state === 'gone') return this.end(j, false);
    j.spot = { x: c.x, z: c.z };
    if (c.state === 'slung' && c.kind === 'skiff') this.tell(j, 'skiff', 4);
    if (c.state === 'slung' && j.main && !j.told.has('up')) {
      j.told.add('up');
      // They want it back
      this.tell(j, 'codes', 4.5, true);
      const s = this.site('mast');
      if (s) sim.net!.chase(sim.zone.sites.indexOf(s));
    }
  }

  private hunt(j: Job): void {
    const { sim } = this;
    const { me } = sim;
    if (!j.on) {
      if (this.tracked !== j.id || me.state !== 'flying' || flat(me, sim.home) < 60) return;
      const from = this.site('base') ?? this.site('port')!;
      const kinds: Kind[] = sim.net!.level > 2 ? ['pickup', 'staff', 'tank', 'pickup'] : ['pickup', 'staff', 'pickup'];
      const l = this.convoy(kinds, 'run', from, null);
      if (!l.some((f) => f.kind === 'staff')) return;
      j.foes = l;
      j.on = true;
      this.tell(j, sim.net!.fuel ? 'hunt' : 'huntDry', 5);
    }
    const car = j.foes.find((f) => f.kind === 'staff')!;
    j.spot = { x: car.x, z: car.z };
    if (!car.alive) this.end(j, true);
    else if (car.trip?.done) {
      for (const f of j.foes) if (f.alive) sim.net!.leave(f);
      this.tell(j, 'huntLost', 3.5);
      this.end(j, false);
    } else if (car.trip && car.trip.v >= 0 && j.foes.some((f) => f.hurt < 1)) {
      if (!car.trip.haste) this.tell(j, 'huntRun', 3, true);
      car.trip.haste = 1.35;
    }
  }
  /** Seconds until the commander is gone. */
  eta(j: Job): number {
    const car = j.foes.find((f) => f.kind === 'staff');
    if (!car?.alive || !car.trip || !car.line || car.trip.stuck || car.trip.fuel <= 0) return Infinity;
    return (car.line.length - car.s) / Math.max(4, car.trip.v || 9);
  }

  private protect(j: Job): void {
    const { sim } = this;
    if (!j.on) {
      if (this.tracked !== j.id || sim.me.state !== 'flying' || flat(sim.me, j.spot) > 260) return;
      j.on = true;
      j.next = sim.t + 6;
      this.tell(j, 'town', 5);
    }
    j.foes = j.foes.filter((f) => f.alive && !f.away && f.trip && !f.trip.stuck && f.trip.fuel > 0);
    if (j.wave < 3 && (sim.t > j.next || (j.wave > 0 && !j.foes.length && sim.t > j.next - 60))) {
      const kinds = WAVES[j.wave++];
      j.next = sim.t + 80;
      // The last one comes from two sides if it can
      const groups = j.wave === 3 ? [kinds.slice(0, 2), kinds.slice(2)] : [kinds];
      const came: string[] = [];
      const town = sim.zone.sites.indexOf(this.town(j));
      for (const g of groups) {
        const l = sim.net!.raid(g, town, this.roads);
        if (!l) continue;
        this.roads = [l.from, ...this.roads].slice(0, 1);
        j.foes.push(...l.foes);
        came.push(compass(l.from, j.spot));
      }
      j.from = [...new Set(came)].join(' and ');
      if (came.length) sim.radio('group', 4.5, true, { n: j.wave, way: j.from });
      else if (j.wave === 3 && !j.foes.length) this.tell(j, 'noGroups', 5);
    }
    if (j.hp <= 0) this.end(j, false);
    else if (j.wave >= 3 && !j.foes.length) this.end(j, true);
  }
  /** The hospital boat goes down to the sea. Boats come for it three times. */
  private escort(j: Job): void {
    const { sim } = this;
    const b = sim.boats!;
    const h = b.hospital;
    j.spot = { x: h.x, z: h.z };
    j.hp = h.hp;
    if (h.state === 'safe' || h.state === 'sunk') {
      sim.radio(h.state === 'safe' ? 'boatSafe' : 'boatSunk', 4.5, true);
      return this.end(j, h.state === 'safe');
    }
    if (!j.on) {
      if (this.tracked !== j.id || sim.me.state !== 'flying' || flat(sim.me, h) > 210) return;
      j.on = true;
      h.state = 'sail';
      this.tell(j, 'escort', 5);
    }
    j.foes = j.foes.filter((f) => f.alive);
    if (j.wave < 3 && b.way > [0.12, 0.4, 0.68][j.wave]) {
      const l = b.raiders(++j.wave === 2 ? 1 : 2, j.wave === 2 ? 'gunboat' : 'junk');
      j.foes.push(...l);
      if (l.length) sim.radio('raiders', 4, true, { way: compass(l[0], h) });
    }
    if (h.hp < 50) this.tell(j, 'boatHurt', 3.5, true);
  }
  private town(j: Job): Site {
    return this.sim.zone.sites.filter((s) => s.kind === 'town').sort((a, b) => flat(a, j.spot) - flat(b, j.spot))[0];
  }
  /** Where the last attackers came from. */
  private roads: Spot[] = [];
  private shelling(j: Job, dt: number): void {
    const { sim } = this;
    for (const f of j.foes) {
      if (!f.alive || flat(f, j.spot) > 85) continue;
      j.hp = Math.max(0, j.hp - (f.kind === 'tank' ? 2 : 0.9) * dt);
      if (this.r() < dt * 0.5) {
        const [a, d] = [this.r() * 6.28, 12 + this.r() * 40];
        const [x, z] = [j.spot.x + Math.sin(a) * d, j.spot.z + Math.cos(a) * d];
        sim.shell(x, z);
      }
    }
    if (j.hp < 50) this.tell(j, 'townHurt', 3.5, true);
  }
  /** A column on the road, leader first. Without a goal it heads out of the country. */
  private convoy(kinds: Kind[], job: 'run' | 'raid' | 'escape', from: Site, to: Site | null): Foe[] {
    const net = this.sim.net!;
    const { sites } = this.sim.zone;
    const a = net.placeOf(sites.indexOf(from));
    const b = to ? net.placeOf(sites.indexOf(to)) : net.border(a);
    return net.column(kinds, job, a, b);
  }

  // ---------- how one ends ----------
  private end(j: Job, won: boolean): void {
    const { sim } = this;
    j.state = won ? 'done' : 'failed';
    j.on = false;
    this.dirty = true;
    if (won) {
      const saved = j.people.length ? j.people.filter((a) => a.state === 'home').length / j.people.length : 1;
      const share = j.kind === 'protect' || j.kind === 'escort' ? 0.6 + 0.4 * clamp(j.hp / 100) : 0.4 + 0.6 * saved;
      this.earn(Math.round((j.pay * share) / 50) * 50, j.name);
      if (j.id === 'crew' && sim.me.lives < 3) {
        sim.me.lives++;
        sim.events.push({ k: 'cut', title: 'Spare helicopter', words: 'The crew you brought back has found one' });
      } else sim.events.push({ k: 'cut', title: j.main ? 'Objective done' : 'Side job done', words: j.name });
    } else {
      sim.events.push({ k: 'cut', title: j.main ? 'Objective failed' : 'Side job failed', words: j.name });
    }
    const words: string[] = [];
    const lost = j.people.length > 0 && !j.people.some((a) => a.state === 'home');
    if (won) words.push(this.word(j.kind === 'final' ? 'won' : j.people.length ? 'people' : 'done'));
    else words.push(this.word(lost ? 'lost' : 'failed'));
    if (!won && j.main && j.kind !== 'final') {
      const p = this.replace();
      if (p) words.push(this.word('swap', p.name));
    }
    if (j.id === this.tracked) this.tracked = '';
    this.idle = 0;
    const open = this.jobs.some((q) => q.main && q.state === 'open');
    if (j.kind !== 'final' && sim.last && !this.get('final') && (this.done >= NEED || !open)) {
      const last = this.open();
      this.tracked = 'final';
      words.push(...this.brief(last));
      if (sim.ace) sim.events.push({ k: 'cut', title: 'Viper is waiting', words: 'At the refinery. Your guns work on him, but a tank blowing up beside him works better' });
      if (sim.dam) sim.events.push({ k: 'cut', title: 'Break the dam', words: 'Sink the boats on its lake, shut the town\u2019s flood gate, then blow the three gates' });
      if (sim.train) sim.events.push({ k: 'cut', title: 'Break the track', words: 'Put rockets into the lit rails ahead of the train. It has to stop there' });
    }
    sim.events.push({ k: 'orders', lines: words });
  }
  /** A lost objective gives way to another way of hurting them. */
  private replace(): Job | undefined {
    const order = ['power', 'fuel', 'radar', 'command', 'barracks', 'sam', 'bridge'];
    const net = this.sim.net!;
    const p = [...net.parts].filter((q) => !q.down && order.includes(q.role) && !this.jobs.some((j) => j.part === q) && !(q.role === 'command' && this.sim.zone.sites[q.site].kind === 'port')).sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role))[0];
    return p && this.substitute(p);
  }
  private substitute(p: Part): Job {
    const what = p.role === 'bridge' ? `the ${p.name.charAt(0).toLowerCase()}${p.name.slice(1)}` : p.name.replace(/^SAM/, 'the SAM').replace(/^([A-Z])(?!AM)/, (c) => `the ${c.toLowerCase()}`);
    const j = this.make(`f${this.sim.net!.parts.indexOf(p)}`, 'destroy', `Destroy ${what}`, true, p, p.does);
    j.part = p;
    return j;
  }
  private open(): Job {
    const { sim } = this;
    const { train } = sim;
    if (train) {
      const j = this.make('final', 'final', 'Stop the armored train', true, train, 'Break the track ahead of it. Standing still, it can be hurt');
      j.foes = train.parts;
      train.wake();
      // The codes you stole tell where the engine is weak
      if (this.jobs.find((q) => q.kind === 'capture' && q.main)?.state === 'done') train.parts[0].hp = train.parts[0].full = 580;
      return j;
    }
    const { dam } = sim;
    if (dam) {
      const j = this.make('final', 'final', 'Break the dam', true, dam, 'The lake will take their main base with it. Shut the town\u2019s flood gate first');
      j.foes = dam.parts;
      dam.wake();
      // The codes you stole tell where the gates are weak
      if (this.jobs.find((q) => q.kind === 'capture' && q.main)?.state === 'done') for (const f of dam.sluices) f.hp = f.full = 240;
      return j;
    }
    const { ace } = sim;
    if (ace && !sim.ship) {
      const j = this.make('final', 'final', 'Shoot down Viper', true, ace, 'He defends the refinery. Blow up a tank while he is next to it');
      j.foes = ace.parts;
      ace.wake();
      // The codes you stole tell where he is weak
      if (this.jobs.find((q) => q.kind === 'capture' && q.main)?.state === 'done') for (const f of ace.parts) f.hp = f.full = 940;
      return j;
    }
    const s = this.site('port')!;
    const j = this.make('final', 'final', 'Sink the warship', true, s, 'At the naval port. Guns first, then the engines, then the ammunition');
    const ship = sim.ship!;
    j.foes = ship.parts;
    ship.wake();
    // The codes you stole tell where the hatches are weak
    const codes = this.jobs.find((q) => q.kind === 'capture' && q.main);
    if (codes?.state === 'done') for (const f of ship.left('hatch')) f.hp = f.full = Math.min(f.hp, 400);
    j.spot = { x: ship.x, z: ship.z };
    return j;
  }

  /** How far along it is: this many of that many. */
  count(j: Job): [number, number] | null {
    const { sim } = this;
    const gone = (l: Foe[]) => l.filter((f) => !f.alive).length;
    if (j.part) return j.part.foes.length > 1 ? [gone(j.part.foes), j.part.foes.length] : null;
    if (j.people.length > 1) return [j.people.filter((a) => a.state === 'home').length, j.people.length];
    if (j.kind === 'protect' || j.kind === 'escort') return [Math.max(0, j.wave - (j.foes.length ? 1 : 0)), 3];
    if (j.kind === 'final' && !sim.ace) return [gone(j.foes), j.foes.length];
    return null;
  }
  /** What to do now, in a few words. */
  note(j: Job): string {
    const { sim } = this;
    const aboard = sim.crew.filter((a) => a.state === 'aboard').length;
    if (j.state === 'done') return 'Done';
    if (j.state === 'failed') return 'Failed';
    switch (j.kind) {
      case 'destroy': {
        return j.part!.foes.length > 1 ? 'Destroy all of it' : 'Destroy it';
      }
      case 'rescue': {
        if (!j.freed) return 'Break open the pen';
        if (j.people.some((a) => a.state === 'riding')) return 'Stop the truck without blowing it up';
        const [wait, on, home] = [['wait', 'run', 'lift'], ['aboard'], ['home']].map((l) => j.people.filter((a) => l.includes(a.state)).length);
        if (wait && aboard >= sim.gear.seats) return `Full. Fly ${on} home and come back`;
        if (!wait) return `Fly ${on} home`;
        if (!on && !home) return `Winch up ${wait}`;
        return `${wait} left${on ? ` · ${on} aboard` : ''}${home ? ` · ${home} home` : ''}`;
      }
      case 'capture':
        return j.cargo!.state === 'slung' ? 'Carry it home' : 'Hover over it to hook on';
      case 'hunt': {
        if (!j.on) return sim.me.state === 'flying' ? 'Find the commander\u2019s convoy' : 'Take off to start the hunt';
        const t = this.eta(j);
        return t === Infinity ? 'Destroy the commander\u2019s car. It is going nowhere' : `Destroy the commander\u2019s car: ${clock(t)} left`;
      }
      case 'protect':
        return !j.on ? 'Fly to the town' : `Town ${Math.ceil(j.hp)}%, group ${Math.max(1, j.wave)} of 3${j.from ? ` from the ${j.from}` : ''}`;
      case 'special':
        return sim.oil!.note(j);
      case 'escort':
        return !j.on ? 'Fly to the boat' : `Boat ${Math.ceil(j.hp)}%, ${Math.round(sim.boats!.way * 100)}% of the way`;
      case 'final': {
        const { dam } = sim;
        if (dam) {
          if (dam.stage === 4) return 'Fly home';
          const n = dam.targets.length;
          const gate = dam.shut ? '' : dam.pull ? '. Pulling the brake' : '. Flood gate still open';
          if (dam.targets[0]?.kind === 'gunboat') return `Sink the gunboats on the lake: ${n} left${gate}`;
          return dam.shut ? `Blow the dam\u2019s gates: ${n} left` : 'Hover over the town\u2019s flood gate to shut it';
        }
        const { ace } = sim;
        if (ace) return ace.stage === 4 ? 'Fly home' : ace.bait ? 'He is next to a tank. Blow it up!' : `Shoot down Viper: ${Math.max(1, Math.ceil((1 - ace.s) * 100))}% left`;
        const { train } = sim;
        if (train) {
          const n = train.left().length;
          if (train.stage === 1 && !train.targets.length) return `Rockets on the lit track ahead of it. ${n} cars left`;
          return `Wreck it: ${n} cars left${train.mended > 0 ? `. Track ${Math.round(train.mended * 100)}% mended` : ''}`;
        }
        const ship = sim.ship!;
        const n = ship.targets.length;
        if (ship.stage < 2) return `Strip its guns, launcher and radar: ${n} left`;
        if (ship.stage === 2) return `Hit the engine stacks: ${n} left${ship.eta === Infinity ? '' : `, ${clock(ship.eta)} to open sea`}`;
        return 'Hit the open missile hatches';
      }
    }
  }
  /** Where the arrow points. */
  aim(j: Job): Point {
    const { sim } = this;
    let p = j.spot;
    if (j.kind === 'special') return sim.oil!.aim(j)!;
    const { dam } = sim;
    // Not the dam's gates while the town's is open, and that one is high up
    if (dam?.brake && j.kind === 'final' && (dam.targets[0]?.kind !== 'gunboat' || flat(sim.me, dam.brake) < 130)) return dam.brake;
    if (j.kind === 'final') p = [...sim.last!.targets].sort((a, b) => flat(a, sim.me) - flat(b, sim.me))[0] ?? (sim.train?.stage === 1 ? sim.train.weak : p);
    else if (j.kind === 'destroy') p = j.part!.foes.filter((f) => f.alive).sort((a, b) => flat(a, sim.me) - flat(b, sim.me))[0] ?? p;
    else if (j.kind === 'escort') p = j.foes.filter((f) => f.alive && flat(f, j.spot) < 170).sort((a, b) => flat(a, j.spot) - flat(b, j.spot))[0] ?? p;
    else if (j.kind === 'protect') p = j.foes.filter((f) => f.alive).sort((a, b) => flat(a, j.spot) - flat(b, j.spot))[0] ?? p;
    else if (j.kind === 'rescue' && !j.people.some((a) => ['wait', 'held', 'riding', 'run', 'lift'].includes(a.state))) p = sim.home;
    else if (j.kind === 'capture' && j.cargo!.state === 'slung') p = sim.home;
    return { x: p.x, z: p.z, y: sim.land.floor(p.x, p.z) + 3 };
  }
  /** What is wrong with this load for that job, if anything. */
  warn(j: Job | undefined, load: string[]): string {
    if (!j) return '';
    const has = (k: string) => load.includes(k);
    if (['destroy', 'final', 'hunt', 'protect', 'escort'].includes(j.kind) && !has('rockets') && !has('missiles')) return 'Only the gun can hurt anything with this load.';
    if (j.id === 'platform' && !has('cabin')) return 'Four people, two seats, and no time for a second trip. Take a rescue cabin.';
    if (j.kind === 'rescue') {
      const n = j.people.filter((a) => a.state !== 'home' && a.state !== 'lost').length;
      const seats = 2 + load.filter((k) => k === 'cabin').length * 4;
      if (n > seats) return `${n} people, ${seats} seats: that is ${Math.ceil(n / seats)} trips. A rescue cabin holds 4 more.`;
      if (!j.freed && !has('rockets') && !has('missiles')) return 'There are guards, and only the gun to deal with them.';
    }
    if (flat(j.spot, this.sim.home) > 1500 && !has('fuel')) return `It is far: a full tank lasts ${FUEL / 60} minutes.`;
    return '';
  }
}
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
export { SPECS };
