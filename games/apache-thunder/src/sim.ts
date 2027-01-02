// The rules. Runs without a screen, in steps of 1/60 second, and always the same way for the same inputs.
// It never touches the drawing: it lists what happened in `events`, and the picture and sound react to that.
import { FUEL, PLAIN, TIERS, type Gear, type Save } from './campaign';
import { Land, Line } from './land';
import { CREW, LINES, ONCE, type Topic } from './lines';
import { Missions } from './missions';
import { Ship, type Mount } from './ship';
import { Boats, type Sail } from './boats';
import { Dam } from './dam';
import { Train } from './train';
import { Lights } from './lights';
import { Oil } from './oilwork';
import { Viper } from './viper';
import { Sea } from './sea';
import { Camp } from './camp';
import { Nomads, type Folk } from './nomads';
import { Network, type Trip } from './network';
import { turned } from './sites';
import { clamp, ease, flat, mix, rng, smooth, towards, turn, type Point, type Spot } from './util';
import type { Thing } from './scenery';
import { launcher, type Block, type Zone } from './zone';

export const STEP = 1 / 60;
export const TOP_SPEED = 40;
const CRUISE = 13;
// Player shots should survive through the cockpit's 535 m fog line.
const PLAYER_SHOT_RANGE = 550;
/** What hangs on the winch: rope length, how fast it swings, and how much of its pull reaches the helicopter. */
const ROPE = 8.5;
const GRAVITY = 16;
const WEIGHT = 0.42;
export const GUN_ROUNDS = 700;

/** What the player wants, this step. */
export interface Command {
  /** Direction to fly, up to length 1. */
  x: number;
  z: number;
  /** Where the crosshair is on the ground (mouse). */
  at: Point | null;
  /** Which way the thumb points (touch), as a heading. */
  way: number | null;
  /** Buttons only: the helicopter picks targets in front of it. */
  auto: boolean;
  gun: boolean;
  rocket: boolean;
  /** Held: locks on, then fires. */
  missile: boolean;
  /** Desktop: aim to acquire, a fresh trigger press launches. */
  missileSelect?: boolean;
  missileRay?: { from: Point; way: Point };
  flare: boolean;
  /** Lets go of what hangs on the winch. */
  drop: boolean;
  boost: boolean;
  /** Desktop: climb above automatic terrain clearance. */
  rise?: boolean;
  /** Desktop cannon traverse, independent of the rocket pods. */
  wide?: boolean;
  /** Cockpit center ray in world radians. Zero looks down +Z; positive pitch looks up. */
  sight?: { yaw: number; pitch: number; nose?: number };
}
export const IDLE: Command = { x: 0, z: 0, at: null, way: null, auto: false, gun: false, rocket: false, missile: false, flare: false, drop: false, boost: false };

export type Kind = 'tank' | 'pickup' | 'trooper' | 'flak' | 'sam' | 'radar' | 'command' | 'barracks' | 'fuel' | 'tower' | 'tent' | 'lorry' | 'power' | 'mast' | 'warehouse' | 'tanker' | 'car' | 'bridge' | 'hind' | 'staff' | 'cage' | 'naval' | 'stack' | 'hatch' | 'loco' | 'wagon' | 'coach' | 'gunboat' | 'junk' | 'fisher' | 'sluice' | 'floodgate' | 'light' | 'viper' | 'nomad' | 'camel';
/** Not to be shot at. */
export const civil = (f: { kind: Kind }): boolean => f.kind === 'car' || f.kind === 'fisher' || f.kind === 'nomad' || f.kind === 'camel';
export type Mode = 'calm' | 'fight' | 'search';

interface Spec {
  hp: number;
  /** Hit radius and height. */
  r: number;
  tall: number;
  /** How much of a gun round gets through the armor. */
  soft: number;
  /** How far it sees, and how far it shoots. */
  sees: number;
  range: number;
  eye: number;
  speed: number;
  boom: number;
}
/** How much harder guns hit in a campaign than in the step 1 mission. Gun trucks come in fours, so they get less of it. */
const TOUGH = 1.6;
const thing = (hp: number, r: number, tall: number, soft: number, boom: number): Spec => ({ hp, r, tall, soft, sees: 0, range: 0, eye: 0, speed: 0, boom });
export const SPECS: Record<Kind, Spec> = {
  tank: { hp: 150, r: 3.4, tall: 2.6, soft: 0.3, sees: 130, range: 115, eye: 2.6, speed: 7, boom: 1.5 },
  pickup: { hp: 34, r: 2.7, tall: 2.3, soft: 1, sees: 115, range: 95, eye: 2.4, speed: 14, boom: 1 },
  trooper: { hp: 5, r: 1.1, tall: 2, soft: 1, sees: 85, range: 70, eye: 1.8, speed: 4, boom: 0 },
  flak: { hp: 60, r: 2.2, tall: 2.2, soft: 0.8, sees: 150, range: 135, eye: 2, speed: 0, boom: 1 },
  sam: { hp: 75, r: 3.4, tall: 4, soft: 0.6, sees: 190, range: 185, eye: 4, speed: 0, boom: 1.6 },
  radar: thing(130, 4.6, 10, 0.5, 2),
  command: thing(420, 8, 7.5, 0.35, 2.8),
  barracks: thing(130, 6.5, 4, 0.5, 1.8),
  fuel: thing(45, 3.2, 5, 0.9, 2.6),
  power: thing(220, 7.5, 6, 0.4, 2.6),
  mast: thing(60, 2.6, 14, 0.7, 1.6),
  warehouse: thing(150, 9, 5.6, 0.6, 2.2),
  tower: thing(26, 1.8, 7.5, 1, 0.7),
  tent: thing(16, 3, 2.7, 1, 0.5),
  light: thing(14, 1.6, 5.8, 1, 0.5),
  lorry: { ...thing(40, 3.2, 3, 1, 1.2), speed: 12 },
  tanker: { ...thing(36, 3.4, 3.4, 1, 2.3), speed: 11 },
  car: { ...thing(18, 2.3, 1.5, 1, 0.9), speed: 13 },
  staff: { ...thing(55, 2.5, 1.9, 1, 1.2), speed: 13 },
  cage: thing(25, 5, 2.4, 1, 0.5),
  naval: { hp: 260, r: 2.7, tall: 3, soft: 0.4, sees: 185, range: 165, eye: 2.4, speed: 0, boom: 1.6 },
  stack: thing(260, 2.6, 4.4, 0.4, 2),
  hatch: thing(620, 4.4, 1.6, 0.4, 3),
  loco: thing(700, 4, 4.4, 0.35, 2.6),
  wagon: thing(160, 4, 4.2, 0.7, 2.8),
  coach: thing(320, 4, 4.4, 0.45, 2.2),
  gunboat: { hp: 170, r: 4.6, tall: 4, soft: 0.5, sees: 165, range: 135, eye: 3.4, speed: 11, boom: 1.8 },
  junk: { hp: 45, r: 3, tall: 2.4, soft: 1, sees: 120, range: 95, eye: 2, speed: 9, boom: 1.2 },
  fisher: { ...thing(24, 3, 2.2, 1, 0.8), speed: 3.5 },
  nomad: thing(5, 1, 1.9, 1, 0),
  camel: thing(26, 1.5, 2.3, 1, 0),
  sluice: thing(340, 6.8, 7.2, 0.35, 2.4),
  floodgate: thing(999, 6, 12, 0, 0),
  bridge: thing(260, 6, 0.9, 0.12, 2.4),
  hind: { hp: 120, r: 3.8, tall: 3, soft: 0.7, sees: 165, range: 105, eye: 0, speed: 34, boom: 1.8 },
  viper: { hp: 1100, r: 3.6, tall: 3, soft: 0.6, sees: 215, range: 110, eye: 0, speed: 38, boom: 1.8 },
};
/** Helicopters. */
export const flies = (k: Kind): boolean => k === 'hind' || k === 'viper';

export interface Foe extends Point {
  id: number;
  /** A Bedouin or a camel: what the picture needs to know. */
  folk?: Folk;
  kind: Kind;
  yaw: number;
  /** Where its gun points: heading and tilt. */
  aim: number;
  tilt: number;
  hp: number;
  alive: boolean;
  /** Seconds since it was destroyed. */
  gone: number;
  mode: Mode;
  /** 0 to 1: how sure it is that it sees you. */
  sure: number;
  sees: boolean;
  last: Spot;
  forget: number;
  wait: number;
  burst: number;
  /** The SAM's grip on you, 0 to 1. */
  lock: number;
  /** Where `mercy` applies: 0 shoots wide, 1 has found its aim. */
  aimed?: number;
  moving: number;
  home: Spot;
  /** Vehicles: the line they follow, how far along they are, and the stretch they patrol. */
  line?: Line;
  s: number;
  lane: number;
  beat: [number, number];
  dir: number;
  block?: Block;
  /** Seconds since you last hurt it, for its marker. */
  hurt: number;
  /** Which of the zone's sites it guards, or -1. */
  site: number;
  /** Where it is driving. */
  trip?: Trip;
  /** Helicopters: speed, and whether the wreck has come down. */
  vx?: number;
  vz?: number;
  down?: boolean;
  /** Patrol helicopters: the places they fly to in turn, and which one is next. */
  rounds?: Spot[];
  leg?: number;
  /** Shot to a standstill, with friends on board: nothing hurts it any more. */
  spared?: boolean;
  /** Hunters: flares left, and when the next one may go. */
  flares?: number;
  flared?: number;
  /** On the ship: which mount it is, and how strong it was. */
  mount?: Mount;
  full?: number;
  /** Covered up: doesn't see, shoot or take harm. */
  asleep?: boolean;
  /** Looks like a fishing boat, or like reeds, until it opens fire. */
  hidden?: boolean;
  /** Boats at the platforms: what they circle. */
  lap?: Spot;
  /** Sails the open sea. */
  afloat?: boolean;
  /** Helicopters: keeps away from your base until then. */
  scared?: number;
  /** Boats: where they are going. */
  sail?: Sail;
  /** Behind closed armor: shots bounce off. */
  tough?: boolean;
  /** On the train: which car, from the front. */
  car?: number;
  /** Left the map. Not destroyed, just not here. */
  away?: boolean;
}
export type ShotKind = 'gun' | 'mg' | 'shell' | 'rocket' | 'sam' | 'guided' | 'air';
export interface Shot extends Point {
  kind: ShotKind;
  mine: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  harm: number;
  age: number;
  from: Kind | 'me' | 'long';
  /** Guided: what it is after, and whether it dives from above. */
  to?: Foe;
  high?: boolean;
  /** From your own base: looks real, hurts nobody. */
  show?: boolean;
  /** Chasing a flare instead of you. */
  fooled?: boolean;
  /** From the launcher off the map. Flares don't fool it, only cover does. */
  long?: boolean;
  /** Fired at somebody: it finds its way past low walls. */
  past?: boolean;
  /** The last thing it went through. */
  through?: number;
}
/** Something the winch can lift. Fuel and ammunition are pulled in; the rest hangs underneath. */
export interface Cargo extends Point {
  id: string;
  kind: 'codes' | 'cache' | 'fuel' | 'ammo' | 'truck' | 'skiff' | 'charge' | 'tanker' | 'repair';
  state: 'ground' | 'hook' | 'slung' | 'fall' | 'home' | 'gone';
  hp: number;
  t: number;
  vx: number;
  vy: number;
  vz: number;
  /** Seconds before it can be hooked again. */
  rest: number;
}
/** Armor in a repair crate. */
export const PATCH = 60;
/** How far off a gun shoots when it first sees you, in meters. */
const WIDE = 15;
/** Seconds out of its sight until it has to start over. */
const LOSES = 3;
/** Two loose rows between the tents and the path at your base, on the layout's own map, the middle first. */
const YARD: [number, number][] = [0, 1].flatMap((row) => [3, 4, 2, 5, 1, 6, 0, 7].map((i): [number, number] => [1.5 + i * 2.3 + row * 1.15 + Math.sin(i * 4 + row) * 0.3, -19.3 + row * 1.7 + Math.cos(i * 5 + row) * 0.25]));
/** Seconds after which those brought home are out of sight, once you have left. */
export const STAY = 14;
export type Airman = Point & { state: 'held' | 'riding' | 'wait' | 'run' | 'lift' | 'aboard' | 'home' | 'lost'; t: number; yaw: number; moving: number; deck?: Point; /** Where he lines up at the base. */ slot?: number };
export type Happening =
  | { k: 'boom'; x: number; y: number; z: number; size: number; what?: Kind | 'me' | 'rocket' | 'shell' | 'sam' }
  /** Something that only stood there is gone. */
  | { k: 'crumble'; x: number; y: number; z: number; t: Thing }
  | { k: 'cash'; n: number; why: string }
  | { k: 'flare'; x: number; y: number; z: number }
  | { k: 'spark'; x: number; y: number; z: number; mine: boolean; hard: boolean }
  | { k: 'puff'; x: number; y: number; z: number; wet: boolean; cannon?: boolean; bullet?: boolean }
  | { k: 'fire'; x: number; y: number; z: number; yaw: number; what: ShotKind; mine: boolean }
  | { k: 'ouch'; harm: number; x: number; z: number }
  | { k: 'say'; words: string; keep: number; now: boolean; who?: string; wait?: boolean }
  | { k: 'cut'; title: string; words: string }
  /** The base commander, line by line. */
  | { k: 'orders'; lines: string[] }
  | { k: 'railcut'; x: number; z: number }
  | { k: 'slide'; x: number; y: number; z: number; to: Spot }
  | { k: 'bump'; x: number; y: number; z: number }
  | { k: 'alarm'; x: number; z: number }
  | { k: 'horn' | 'creak'; x: number; z: number }
  | { k: 'level' | 'hunt' | 'lit' }
  | { k: 'lock' | 'launch' | 'aboard' | 'home' | 'landed' | 'lift' | 'fall' | 'fresh' | 'empty' | 'end' | 'hooked' | 'dropped' | 'locked' | 'boost' | 'saved' };

function direction({ yaw, pitch }: NonNullable<Command['sight']>): Point {
  const horizontal = Math.cos(pitch);
  return { x: Math.sin(yaw) * horizontal, y: Math.sin(pitch), z: Math.cos(yaw) * horizontal };
}

function offNose({ me, aimAt }: Sim): number {
  return Math.abs(turn(me.yaw, Math.atan2(aimAt.x - me.x, aimAt.z - me.z)));
}

const ROCKET_ARC = 0.2;
export function rocketReady(sim: Sim): boolean {
  const { me } = sim;
  return !sim.gunOnly && me.state === 'flying' && me.rockets >= 1 && me.reload <= 0 && offNose(sim) < ROCKET_ARC;
}

export class Sim {
  gunOnly = false;
  missileSecond: Foe | null = null;
  missileDenied = -Infinity;
  private missileGrace = 0;
  readonly land: Land;
  private r = rng(7);
  t = 0;
  me = {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0.9, hp: 100,
    /** How it leans, from the way it speeds up. */
    ax: 0, az: 0,
    state: 'parked' as 'parked' | 'flying' | 'falling' | 'gone',
    clock: 0, spin: 0, gun: GUN_ROUNDS, rockets: 0, lives: 3, wait: 0, reload: 0, side: 1, salvo: 0, cable: 0, calm: 9, storm: 0,
    missiles: 0, air: 0, flares: 0, fuel: Infinity as number, dry: 0,
    /** Progress of a missile lock, and on whom. */
    hold: 0, on: null as Foe | null, again: 0, flared: 0,
    boost: 0, tired: 0,
    /** The one deadly hit that top armor takes. */
    luck: false,
  };
  cargo: Cargo[] = [];
  /** What the winch is busy with, so that the helicopter holds still above it. */
  private under: Spot | null = null;
  /** Includes the descent back to normal winching height. */
  private raised = false;
  private yawRate = 0;
  jobs: Missions | null = null;
  ship: Ship | null = null;
  train: Train | null = null;
  boats: Boats | null = null;
  dam: Dam | null = null;
  /** Searchlights, in a zone played at night. */
  lights: Lights | null = null;
  /** Smoke and burning wells, in the oil fields. */
  oil: Oil | null = null;
  /** Boats at sea, where there is one. */
  sea: Sea | null = null;
  /** The guards at your base. */
  camp: Camp | null = null;
  /** Bedouins, people at oases, and their camels. */
  nomads: Nomads | null = null;
  /** The pilot who defends the refinery. */
  ace: Viper | null = null;
  /** How badly the enemy sees in the delta's morning haze, from 1 down to 0 as jobs get done. The picture stays clear. */
  get mist(): number {
    if (!this.zone.lake) return 0;
    return this.jobs ? clamp(1 - this.jobs.done / 4) : 0.5;
  }
  /** The zone's last target, whichever it is. */
  get last(): Ship | Train | Dam | Viper | null {
    return this.ship ?? this.train ?? this.dam ?? this.ace;
  }
  foes: Foe[] = [];
  shots: Shot[] = [];
  crew: Airman[] = [];
  events: Happening[] = [];
  /** What the guns are on now, for the marker. */
  target: Foe | null = null;
  aimAt: Point = { x: 0, y: 0, z: 0 };
  /** How things stand. A goal that fails still lets the mission end. */
  goals = { radar: 'open', command: 'open', crew: 'open' } as Record<'radar' | 'command' | 'crew', 'open' | 'done' | 'lost'>;
  over: '' | 'won' | 'lost' = '';
  score = { civilians: 0, kills: 0, hits: 0, shots: 0, harm: {} as Record<string, number>, deaths: [] as string[] };
  private said = new Set<string>();
  private lastHarm: string = '';
  private dry = -99;
  /** Explosions still to come: things set each other off a moment later. */
  private fuses: { at: number; x: number; y: number; z: number; wide: number; harm: number; size: number; bang: boolean; mine: boolean }[] = [];
  /** With nobody to shoot at: something of theirs. */
  private mark: Thing | null = null;
  /** Or a piece of the railway, when the train has to be stopped. */
  private rails: Point | null = null;
  private scolded = -99;
  private bounced = -99;

  /** What ties the enemy together, on generated maps. */
  net: Network | null = null;
  readonly home: Spot;
  /** Nobody looks for you or shoots. */
  peace = false;

  constructor(readonly zone: Zone, public gear: Gear = PLAIN, save?: Save) {
    this.land = new Land(zone);
    this.home = zone.home;
    Object.assign(this.me, { ...zone.home, y: this.land.floor(zone.home.x, zone.home.z) + 1.6 });
    this.place();
    // Before the network, which counts who is part of the map
    if (zone.canals) this.boats = new Boats(this, zone.canals);
    if (zone.night) this.lights = new Lights(this);
    if (!zone.canals && !zone.rail && !zone.mission) this.sea = new Sea(this);
    if (zone.props.wellhead) this.oil = new Oil(this);
    if (!zone.mission) this.net = new Network(this);
    // After the network: these are new in every flight
    this.sea?.roam();
    const base = zone.sites.find((s) => s.kind === 'home');
    if (base && !zone.mission) this.camp = new Camp(this, base);
    if (zone.settled) this.nomads = new Nomads(this);
    if (zone.lake && zone.round && zone.floodgate) this.dam = new Dam(this, zone.lake, zone.round, zone.floodgate);
    const port = zone.sites.find((s) => s.kind === 'port');
    if (port && zone.anchorage && !zone.mission) this.ship = new Ship(this, port);
    if (zone.rail) this.train = new Train(this, zone.rail);
    const refinery = zone.sites.find((s) => s.kind === 'refinery');
    if (refinery && !zone.mission) this.ace = new Viper(this, refinery);
    this.far.way = launcher(zone.seed);
    this.stock();
    if (save) {
      this.me.lives = save.lives;
      this.jobs = new Missions(this, save);
      this.land.things.restore(save.felled ?? '');
    }
  }
  /** Full tanks and full racks. */
  stock(): void {
    const { me, gear: g } = this;
    Object.assign(me, { gun: GUN_ROUNDS, rockets: g.rockets, missiles: g.missiles, air: g.air, flares: g.flares, fuel: g.fuel, luck: g.ups.armor > 5 });
  }
  /** Another loadout or upgrade, while standing at base. */
  refit(g: Gear): void {
    this.gear = g;
    this.stock();
  }
  load(kind: Cargo['kind'], p: Spot, id: string): Cargo {
    const c: Cargo = { id, kind, x: p.x, z: p.z, y: this.land.floor(p.x, p.z), state: 'ground', hp: 100, t: 0, vx: 0, vy: 0, vz: 0, rest: 0 };
    this.cargo.push(c);
    return c;
  }
  /** Takes an enemy out without any fuss, as when a saved game is opened. */
  quiet(f: Foe): void {
    [f.alive, f.gone] = [false, 99];
    if (f.block) f.block.top = f.y + 1.4;
    if (f.kind === 'bridge') for (const b of this.land.bridges) if (flat(b, f) < 1) b.down = true;
  }

  // ---------- who is where ----------
  foe(kind: Kind, x: number, z: number, yaw = 0, more: Partial<Foe> = {}): Foe {
    const f: Foe = {
      id: this.foes.length, kind, x, z, y: this.land.floor(x, z), yaw, aim: yaw, tilt: 0, hp: SPECS[kind].hp, alive: true, gone: 0, mode: 'calm', sure: 0, sees: false, last: { x, z }, forget: 0,
      wait: this.r() * 2, burst: 0, lock: 0, moving: 0, home: { x, z }, s: 0, lane: 0, beat: [0, 0], dir: 1, hurt: 99, site: -1, ...more,
    };
    this.foes.push(f);
    return f;
  }
  private place(): void {
    const lines = this.zone.roads.map((q) => new Line(q.points));
    for (const u of this.zone.units) {
      const f = this.foe(u.kind, u.x, u.z, u.yaw, u.hidden ? { hidden: true } : {});
      if (u.solid) {
        const [w, d, tall] = u.solid;
        f.block = { x: f.x, z: f.z, w, d, yaw: f.yaw, top: f.y + tall };
        this.land.add(f.block);
      }
      if (u.patrol) {
        Object.assign(f, { line: lines[u.patrol.road], beat: [u.patrol.from, u.patrol.to], s: u.patrol.s });
        this.seat(f);
      }
    }
    for (const c of this.zone.crew) this.crew.push({ ...c, y: this.land.floor(c.x, c.z), state: 'wait', t: 0, yaw: 0.6, moving: 0 });
  }
  /** Puts a vehicle on its road, on the right-hand side. */
  seat(f: Foe): void {
    const p = f.line!.place(f.s);
    // Traffic turns smoothly, and swings across the road as it does
    const yaw = f.trip ? f.yaw : p.yaw;
    [f.x, f.z] = [p.x - Math.cos(yaw) * f.lane, p.z + Math.sin(yaw) * f.lane];
    f.y = this.land.floor(f.x, f.z);
  }

  /** The co-pilot's callsign, and whether he still has to introduce himself. */
  pal = '';
  greet = false;
  private wit = rng(Math.floor(Math.random() * 1e9));
  private left = new Map<Topic, string[]>();
  private seen = -99;
  private talked = 0;
  /** The co-pilot on a topic: another line every time. */
  radio(topic: Topic, keep = 4, now = false, fill: Record<string, string | number> = {}, wait = false): void {
    let l = this.left.get(topic);
    // Nobody jokes about sand in a swamp
    const words = this.zone.green ? LINES[topic].filter((w) => !/\bsand|desert/i.test(w)) : LINES[topic];
    // The plain line comes first, the rest in any order
    if (!l) this.left.set(topic, (l = topic === 'idle' ? this.mixed(words) : [words[0], ...this.mixed(words.slice(1))]));
    if (!l.length) {
      if (ONCE.includes(topic)) return;
      l.push(...this.mixed(words));
    }
    this.say(l.shift()!.replace(/{(\w+)}/g, (_, k: string) => String(fill[k] ?? '')), keep, false, now, wait);
  }
  /** Viper, on your frequency. */
  taunt(topic: Topic, keep: number): void {
    this.events.push({ k: 'say', words: LINES[topic][0], keep, now: true, who: 'Viper' });
    this.talked = Math.max(this.talked, this.t + keep);
  }
  once(topic: Topic, keep: number, wait = false): void {
    if (!this.left.has(topic)) this.radio(topic, keep, false, {}, wait);
  }
  private mixed(l: readonly string[]): string[] {
    return l.map((w) => [this.wit(), w] as const).sort((a, b) => a[0] - b[0]).map((q) => q[1]);
  }
  /** Something to say when nothing happens. */
  private idle(): void {
    if (this.t - this.talked < 50 || this.zone.mission || this.me.state !== 'flying' || this.me.hp < 50 || this.over) return;
    if (this.foes.some((f) => f.alive && f.mode !== 'calm' && flat(f, this.me) < 260) || this.shots.length || this.crew.some((a) => ['run', 'lift'].includes(a.state))) return;
    this.radio('idle', 4.5);
    this.talked = this.t + this.wit() * 35;
  }
  say(words: string, keep = 3.5, once = true, now = false, wait = false): void {
    if (once && this.said.has(words)) return;
    this.said.add(words);
    this.talked = Math.max(this.talked, this.t);
    this.events.push({ k: 'say', words, keep, now, ...(wait ? { wait } : {}) });
  }

  /** Up over the rim, where nothing hides you. Only canyon country has one. */
  get high(): boolean {
    return !!this.zone.rail && this.me.state === 'flying' && this.land.height(this.me.x, this.me.z) > 27;
  }
  /** How far a missile site reaches now. */
  reach(f: Foe): number {
    return this.blind(f) ? 70 : this.high ? 290 : SPECS.sam.range;
  }

  // ---------- the launcher off the map ----------
  /** Up on the plateau, a launcher nobody can reach locks on to you. `way` is where it stands, always somewhere north, so
   *  that its missiles come in from the top of the screen and the safe side of a rock is the side you see. */
  readonly far = { lock: 0, wait: 0, seen: false, lost: 0, way: 0 };
  /** Can it see this spot? Tall rocks and canyon walls are in the way. */
  exposed(p: Point): boolean {
    if (this.land.height(p.x, p.z) < 27) return false;
    const [x, z] = [Math.sin(this.far.way), Math.cos(this.far.way)];
    for (let d = 5; d < 90; d += 2.5) if (this.land.height(p.x + x * d, p.z + z * d) > p.y - 1 + d * 0.32) return false;
    return true;
  }
  private watch(dt: number): void {
    const { far, me } = this;
    if (((this.t * 60) | 0) % 6 === 0) far.seen = !this.peace && me.state === 'flying' && this.exposed(me);
    far.lost = far.seen ? 0 : far.lost + dt;
    far.wait -= dt;
    // Out of its sight for a moment, and the missile loses you too
    if (far.lost > 0.5) for (const s of this.shots) if (s.long && !s.fooled) {
      s.fooled = true;
      s.life = Math.min(s.life, 4);
      this.radio('longLost', 3, true);
    }
    if (me.state !== 'flying') far.lock = 0;
    const was = far.lock;
    far.lock = clamp(far.lock + (far.seen && far.wait <= 0 ? dt / 6 : -dt / 5));
    if (was < 0.25 && far.lock >= 0.25) {
      this.events.push({ k: 'lock' });
      this.radio('longLock', 3.5, true);
    }
    if (far.lock < 1) return;
    [far.lock, far.wait] = [0, 2.5];
    const [x, z] = [me.x + Math.sin(far.way) * 520, me.z + Math.cos(far.way) * 520];
    this.shots.push({ x, y: me.y + 175, z, kind: 'sam', mine: false, vx: -Math.sin(far.way) * 70, vy: -20, vz: -Math.cos(far.way) * 70, life: 22, harm: 70, age: 0, from: 'long', long: true });
    this.events.push({ k: 'launch' });
    this.radio('longShot', 3, true);
  }

  // ---------- one step ----------
  step(c: Command): void {
    const dt = STEP;
    this.t += dt;
    this.fly(c, dt);
    if (this.me.state === 'flying') {
      this.shoot(c, dt);
      this.guide(c, dt);
    }
    this.winch(c, dt);
    for (let i = 0; i < this.foes.length; i++) this.think(this.foes[i], dt);
    this.net?.step(dt);
    this.lights?.step(dt);
    this.oil?.step(dt);
    this.sea?.step(dt);
    this.camp?.step(dt);
    this.nomads?.step(dt);
    this.ship?.step(dt);
    this.train?.step(dt);
    this.boats?.step(dt);
    this.dam?.step(dt);
    this.ace?.step(dt);
    if (this.zone.rail) this.watch(dt);
    if (((this.t * 60) | 0) % 60 === 0) {
      this.idle();
      if (this.high && !this.peace && this.foes.some((f) => f.kind === 'sam' && f.alive && !f.asleep && flat(f, this.me) < 330 && !this.blind(f))) this.once('high', 5);
    }
    this.jobs?.step(dt);
    this.move(dt);
    this.chain();
    if (this.rocks.length) this.crush();
    this.judge();
  }

  private fly(c: Command, dt: number): void {
    const me = this.me;
    const land = this.land;
    me.clock += dt;
    me.calm += dt;
    const push = Math.hypot(c.x, c.z);
    if (me.state === 'gone') {
      if (me.clock > 2.6 && !this.over) this.fresh();
      return;
    }
    if (me.state === 'falling') {
      me.vy -= 9 * dt;
      me.yaw += me.spin * dt;
      me.vx *= 1 - 0.5 * dt;
      me.vz *= 1 - 0.5 * dt;
      me.x += me.vx * dt;
      me.y += me.vy * dt;
      me.z += me.vz * dt;
      if (me.y < land.top(me.x, me.z) + 1.2) {
        me.state = 'gone';
        me.clock = 0;
        this.boom(me.x, me.y, me.z, 2.2, 'me');
        this.splash(me.x, me.y, me.z, 9, 40, undefined, false);
        if (me.lives <= 0 && (this.zone.mission || this.jobs)) this.finish('lost');
      }
      return;
    }
    const home = flat(me, this.home) < 10;
    if (me.state === 'parked') {
      this.yawRate = 0;
      me.vx = me.vz = 0;
      me.y = mix(me.y, land.floor(me.x, me.z) + 1.6, ease(5, dt));
      if (push > 0.2 || c.rise) {
        me.state = 'flying';
        this.events.push({ k: 'lift' });
      } else {
        me.hp = Math.min(100, me.hp + 22 * dt);
        const g = this.gear;
        me.gun = Math.min(GUN_ROUNDS, me.gun + 260 * dt);
        me.rockets = Math.min(g.rockets, me.rockets + 12 * dt);
        me.missiles = Math.min(g.missiles, me.missiles + 4 * dt);
        me.air = Math.min(g.air, me.air + 4 * dt);
        me.flares = Math.min(g.flares, me.flares + 4 * dt);
        me.fuel = Math.min(g.fuel, me.fuel + 130 * dt);
        me.luck = g.ups.armor > 5;
        me.dry = 0;
        for (const a of this.crew)
          if (a.state === 'aboard') {
            const l = this.crew.filter((q) => q.state === 'home' && q.slot !== undefined && q.t <= STAY);
            const free = YARD.findIndex((_, i) => !l.some((q) => q.slot === i));
            // They step out one after another: below zero he is still inside
            const t = Math.min(0, ...l.map((q) => q.t)) - (l.some((q) => q.t < 0) ? 0.85 : 0.01);
            Object.assign(a, { state: 'home', x: me.x, z: me.z, t, slot: free < 0 ? l.length % YARD.length : free });
            this.events.push({ k: 'home' });
          }
        return;
      }
    }
    this.burn(c, push, dt);
    // Weight: speed is gained and lost at a limited rate, so it drifts through turns
    const k = push > 1 ? 1 / push : 1;
    const slung = this.cargo.some((q) => q.state === 'slung');
    const heavy = slung && this.gear.ups.winch < 2;
    const top = this.gear.speed * (heavy ? 0.78 : slung ? 0.92 : 1) * (me.boost > 0 ? 1.45 : 1) * (me.fuel <= 0 ? 0.5 : 1);
    let [wx, wz] = [c.x * k * top, c.z * k * top];
    // The storm at the edge
    const out = Math.max(Math.abs(me.x), Math.abs(me.z)) - this.land.edge;
    me.storm = clamp((out + 25) / 45);
    if (out > 0) {
      const s = clamp(out / 30) * 60;
      if (Math.abs(me.x) > this.land.edge) wx -= Math.sign(me.x) * s;
      if (Math.abs(me.z) > this.land.edge) wz -= Math.sign(me.z) * s;
      this.radio(land.wet(me.x, me.z) ? 'edgeSea' : 'edge', 3);
    }
    const lifting = c.rise ? null : this.under;
    if (push < 0.1) {
      // Hands off: it settles into a hover, over the person it is winching if there is one
      const pull = lifting ?? (home ? this.home : null);
      if (pull && flat(me, pull) < 13) {
        wx = clamp((pull.x - me.x) * 1.2, -5, 5);
        wz = clamp((pull.z - me.z) * 1.2, -5, 5);
      }
    }
    const [dx, dz] = [wx - me.vx, wz - me.vz];
    const need = Math.hypot(dx, dz);
    const most = push < 0.1 ? 15 : (heavy ? 20 : this.gear.accel) * (me.boost > 0 ? 1.5 : 1);
    const a = Math.min(need * 2.6, most) / (need || 1);
    const [ax, az] = [dx * a, dz * a];
    // What hangs below pulls back
    const [px, pz] = slung ? [this.tug.x, this.tug.z] : [0, 0];
    me.vx += (ax + px) * dt;
    me.vz += (az + pz) * dt;
    me.x += me.vx * dt;
    me.z += me.vz * dt;
    me.ax = mix(me.ax, ax + px + me.vx * 0.22, ease(5, dt));
    me.az = mix(me.az, az + pz + me.vz * 0.22, ease(5, dt));
    // Height looks after itself: it climbs only as early as it has to, so it stays low behind cover
    const speed = Math.hypot(me.vx, me.vz);
    // With a load underneath it flies higher
    const clear = lifting ? 9.5 : slung ? CRUISE + 5 : CRUISE;
    let want = land.top(me.x, me.z) + clear;
    for (let i = 1; i <= 8; i++) {
      const s = i * 0.24;
      want = Math.max(want, land.top(me.x + me.vx * s, me.z + me.vz * s) + clear - Math.max(0, s - 0.35) * 17);
    }
    for (let i = 0; i < 4; i++) want = Math.max(want, land.top(me.x + [6, -6, 0, 0][i], me.z + [0, 0, 6, -6][i]) + 7);
    if (c.rise) want += 24;
    this.raised = !!c.rise || (this.raised && me.y > land.top(me.x, me.z) + clear + 3);
    const landing = !this.raised && home && push < 0.1 && speed < 7 && flat(me, this.home) < 8;
    if (landing) want = land.floor(me.x, me.z) + 1.5;
    const climb = want - me.y;
    let rise = clamp(climb * 2.6, landing ? -5 : -11, 24);
    // A rope can't push the load back down. Ease out of a loaded climb before
    // reaching the target, with room for the vertical controller's lag.
    const brake = GRAVITY * 0.72;
    if (slung && rise > 0) {
      const lag = brake / 7;
      rise = Math.min(rise, Math.sqrt(lag * lag + 2 * brake * climb) - lag);
    }
    const vy = mix(me.vy, rise, ease(7, dt));
    // Even if Shift is released suddenly, slow the climb more gently than free fall.
    me.vy = slung && me.vy > 0 ? Math.max(vy, me.vy - brake * dt) : vy;
    me.y = Math.max(me.y + me.vy * dt, land.top(me.x, me.z) + 1.5);
    if (landing && me.y < land.floor(me.x, me.z) + 1.9 && flat(me, this.home) < 3) {
      me.state = 'parked';
      me.vy = 0;
      this.events.push({ k: 'landed' });
      if (this.jobs) this.once('refitHint', 6, true);
    }
    // The nose follows the crosshair or the thumb. With buttons only, it follows the way you fly, or the target
    let face = me.yaw;
    if (c.sight) face = c.sight.yaw;
    else if (c.at && flat(c.at, me) > 4) face = Math.atan2(c.at.x - me.x, c.at.z - me.z);
    else if (c.way !== null) face = c.way;
    else if (c.auto && this.target && (c.gun || c.rocket)) face = Math.atan2(this.target.x - me.x, this.target.z - me.z);
    else if (push > 0.1) face = Math.atan2(c.x, c.z);
    if (!c.wide) {
      this.yawRate = 0;
      me.yaw = towards(me.yaw, face, 4.4 * dt);
      return;
    }
    // Swing slowly out of a full reversal, but still respond quickly to broadside targets.
    // A sustained 24-degree cockpit lead holds the steady sweep rate, not the broadside burst.
    const error = turn(me.yaw, face);
    const gap = Math.abs(error);
    const sweep = mix(2.45, 4.4, smooth(0.42, 0.75, gap));
    const limit = mix(sweep, 1.67, smooth(1.3, 2.2, gap));
    // Leave enough angle to brake at 12 rad/s². Catch even a suddenly closer sight exactly.
    const rate = Math.sign(error) * Math.min(limit, Math.sqrt(2 * 12 * gap));
    this.yawRate += clamp(rate - this.yawRate, -28 * dt, 28 * dt);
    if (Math.abs(this.yawRate * dt) >= gap && this.yawRate * error >= 0) {
      me.yaw += error;
      this.yawRate = 0;
    } else me.yaw += this.yawRate * dt;
  }

  /** Fuel and boost. */
  private burn(c: Command, push: number, dt: number): void {
    const me = this.me;
    me.tired = Math.max(0, me.tired - dt);
    me.boost = Math.max(0, me.boost - dt);
    if (c.boost && TIERS.boost[this.gear.ups.engines] && !me.tired && push > 0.3) {
      [me.boost, me.tired] = [TIERS.boost[this.gear.ups.engines], TIERS.tired[this.gear.ups.engines]];
      this.events.push({ k: 'boost' });
    }
    if (me.fuel === Infinity || this.peace) return;
    const was = me.fuel;
    me.fuel = Math.max(0, me.fuel - dt * (me.boost > 0 ? 2.5 : 1));
    const low = this.gear.fuel * 0.25;
    if (was > low && me.fuel <= low) this.radio('lowFuel', 4, true);
    if (was > 45 && me.fuel <= 45) this.radio('lastFuel', 4, true);
    if (me.fuel > 0) return;
    if (!me.dry) this.radio('dry', 4, true);
    me.dry += dt;
    if (me.dry > 25) this.crash('fuel');
  }

  private fresh(): void {
    const me = this.me;
    Object.assign(me, { x: this.home.x, y: this.land.floor(this.home.x, this.home.z) + 1.6, z: this.home.z, vx: 0, vy: 0, vz: 0, ax: 0, az: 0, hp: 100, yaw: 0.9, state: 'parked', clock: 0, cable: 0, calm: 9, boost: 0, dry: 0, hold: 0, on: null });
    this.stock();
    for (const f of this.foes) [f.mode, f.sure, f.lock] = ['calm', 0, 0];
    this.net?.calm();
    this.events.push({ k: 'fresh' });
    if (this.jobs) this.radio(me.lives > 1 ? 'respawn' : 'lastHeli', 4, false, { n: me.lives });
    else if (!this.zone.mission) this.say('New helicopter. Same war.', 3.5, false);
    else this.say(me.lives === 2 ? 'New helicopter. Try to bring this one back.' : 'Last one. The army is asking about the other two.', 4);
  }

  // ---------- your weapons ----------
  /** Light aim assist: which target the crosshair, thumb or nose is close enough to. */
  private pick(c: Command): Foe | null {
    const me = this.me;
    let [best, found]: [number, Foe | null] = [1, null];
    for (const f of this.foes) {
      // Never civilians
      if (!f.alive || civil(f) || f.hidden || f.spared || f.asleep || f.tough) continue;
      const far = flat(f, me);
      if (far > 135) continue;
      let miss: number;
      if (c.at) miss = Math.max(0, flat(f, c.at) - SPECS[f.kind].r) / 4.5;
      else {
        const off = Math.abs(turn(c.way ?? me.yaw, Math.atan2(f.x - me.x, f.z - me.z)));
        miss = off / (c.way !== null ? 0.3 : 0.95) + far / 400;
        if (c.way !== null || c.auto) miss *= SPECS[f.kind].range ? 0.8 : 1;
        if (far > 115) continue;
      }
      if (!c.wide && f === this.target) miss *= 0.75;
      if (miss < best && this.land.clear(me, { x: f.x, y: f.y + SPECS[f.kind].tall * 0.7, z: f.z })) [best, found] = [miss, f];
    }
    return found;
  }

  /** How high to aim: low, or at what shows above the edge of a cliff. */
  private showing(f: Foe, from: Point): number {
    const { tall } = SPECS[f.kind];
    const low = Math.min(1.4, tall * 0.5);
    for (const h of [low, tall * 0.35, tall * 0.55, tall * 0.75]) if (h >= low && this.sharp(from, { x: f.x, y: f.y + h, z: f.z })) return f.y + h;
    return f.y + Math.max(low, tall * 0.92);
  }
  /** Like `land.clear`, but for shots: closely spaced, and right up to the target. */
  private sharp(a: Point, b: Point): boolean {
    const far = flat(a, b);
    for (let d = 5; d < far - 4; d += 1.5) {
      const t = d / far;
      if (this.land.top(mix(a.x, b.x, t), mix(a.z, b.z, t)) > mix(a.y - 0.9, b.y, t) - 0.4) return false;
    }
    return true;
  }

  /** The overhead picker starts 20 m out and puts a miss on the floor. Here even
   * very close ground matters, and a clear ray must keep going into the sky. */
  private sight(ray: Point): void {
    const { me, land } = this;
    const { x, y, z } = ray;
    const at = (d: number) => ({ x: me.x + x * d, y: me.y + y * d, z: me.z + z * d });
    const solid = (d: number) => land.top(me.x + x * d, me.z + z * d) >= me.y + y * d;
    let end = PLAYER_SHOT_RANGE;
    for (let d = 1; d <= end; d++) {
      if (!solid(d)) continue;
      end = d;
      for (let step = 0.5; step >= 1 / 64; step /= 2) if (solid(end - step)) end -= step;
      break;
    }
    const obstacle = land.things.along(me, at(end)).find(q => !q.t.make.light);
    if (obstacle) end *= obstacle.at;
    this.aimAt = at(end);
    this.mark = null;
    this.rails = null;
    const hit = this.sighted(ray, end);
    this.target = hit?.foe ?? null;
    if (hit) this.aimAt = hit.at;
  }

  /** Prefer direct hits, then near misses within 2.6 degrees and 4.5 m.
   * Only the current ray counts. Top-tier missiles can look through cover. */
  private sighted(ray: Point, end: number, over = false): { foe: Foe; at: Point } | null {
    const { me, land } = this;
    let best = Infinity;
    let found = null;
    for (const f of this.foes) {
      if (!f.alive || civil(f) || f.hidden || f.spared || f.asleep || f.tough) continue;
      if (over && (flies(f.kind) || f.kind === 'trooper')) continue;
      const { tall } = SPECS[f.kind];
      const dx = f.x - me.x, dy = f.y + tall / 2 - me.y, dz = f.z - me.z;
      const rangeSq = dx * dx + dy * dy + dz * dz;
      if (rangeSq > (over ? 150 : 135) ** 2) continue;
      const along = dx * ray.x + dy * ray.y + dz * ray.z;
      if (along <= 0) continue;
      const d = Math.min(along, end);
      const on = { x: me.x + d * ray.x, y: me.y + d * ray.y, z: me.z + d * ray.z };
      const direct = on.y >= f.y && on.y <= f.y + tall && this.inside(f, on);
      const gap = Math.sqrt(Math.max(0, rangeSq - along * along));
      const assist = gap <= Math.min(4.5, along * 0.045);
      if (!direct && !assist) continue;
      const score = direct ? d : 200 + gap / along;
      if (score >= best) continue;
      // A direct hit can be the face of a building, or the exposed top of a
      // target behind cover. Don't drag it down or across to a hidden center.
      const center = { x: f.x, y: me.y + dy, z: f.z };
      const clear = assist && (over || (along <= end && land.clear(me, center) && !land.things.along(me, center).some(q => !q.t.make.light)));
      if (!direct && !clear) continue;
      best = score;
      found = { foe: f, at: clear ? center : on };
    }
    return found;
  }

  private aim(c: Command): void {
    this.gunOnly = c.sight?.nose !== undefined && Math.abs(c.sight.pitch - c.sight.nose) >= ROCKET_ARC;
    if (c.sight) return this.sight(direction(c.sight));
    const me = this.me;
    if (c.wide || ((this.t * 60) | 0) % 6 === 0 || !this.target?.alive) {
      this.target = this.pick(c);
      const free = !this.target && !c.at && (c.gun || c.rocket);
      this.rails = (free && c.rocket && this.train?.mark(me, c.way ?? me.yaw)) || null;
      this.mark = free && !this.rails ? this.land.things.pick(me, c.way ?? me.yaw) : null;
    }
    const f = this.target;
    const { things } = this.land;
    if (f) this.aimAt = { x: f.x, y: this.showing(f, me), z: f.z };
    else if (c.at) this.aimAt = { ...c.at };
    else if (this.rails) this.aimAt = { ...this.rails };
    else if (this.mark && things.stands(this.mark.id)) this.aimAt = things.aim(this.mark);
    else {
      const w = c.way ?? me.yaw;
      const [x, z] = [me.x + Math.sin(w) * 55, me.z + Math.cos(w) * 55];
      this.aimAt = { x, z, y: this.land.top(x, z) };
    }
  }

  private shoot(c: Command, dt: number): void {
    this.aim(c);
    const { me, target: f } = this;
    const { things } = this.land;
    me.wait -= dt;
    me.reload -= dt;
    const near = f?.kind === 'viper' && !c.at && !c.sight ? this.ace!.bait : null;
    const fire = (kind: 'gun' | 'rocket', fast: number, side: number, fwd: number, spread: number, harm: number) => {
      const [s, k] = [Math.sin(me.yaw), Math.cos(me.yaw)];
      const o = c.sight && kind === 'gun' ? { x: me.x, y: me.y, z: me.z } : { x: me.x + s * fwd + k * side, y: me.y - 0.9, z: me.z + k * fwd - s * side };
      // By thumb, rockets go for the tank next to Viper
      const tank = kind === 'rocket' && near ? things.aim(near) : null;
      const at = tank ?? this.aimAt;
      const f = tank ? null : this.target;
      let far = Math.hypot(at.x - o.x, at.y - o.y, at.z - o.z) || 1;
      // Moving targets are led for you
      const t = far / fast;
      const lead = f && f.moving ? f.moving * SPECS[f.kind].speed * t : 0;
      const [tx, tz] = f?.vx !== undefined ? [at.x + f.vx * t, at.z + (f.vz ?? 0) * t] : [at.x + Math.sin(f?.yaw ?? 0) * lead, at.z + Math.cos(f?.yaw ?? 0) * lead];
      far = Math.hypot(tx - o.x, at.y - o.y, tz - o.z) || 1;
      const j = () => (this.r() - 0.5) * 2 * spread;
      const [x, y, z] = [(tx - o.x) / far + j(), (at.y - o.y) / far + j() * 0.6, (tz - o.z) / far + j()];
      this.shots.push({ ...o, kind, mine: true, vx: x * fast, vy: y * fast, vz: z * fast, life: PLAYER_SHOT_RANGE / fast + 0.15, harm, age: 0, from: 'me', past: !!f });
      this.events.push({ k: 'fire', ...o, yaw: me.yaw, what: kind, mine: true });
    };
    const off = offNose(this);
    if (c.gun && off < (c.wide ? 1.9 : 0.6) && me.wait <= 0) {
      if (me.gun >= 1) {
        me.gun--;
        // What is left over counts for the next round, or there would be nothing between 4 and 5 steps
        me.wait = Math.max(me.wait, -STEP) + (TIERS.gun[this.gear.ups.gun] - 0.01) * STEP;
        this.score.shots++;
        fire('gun', 230, 0, 5.6, 0.013, 5);
      } else {
        me.wait = 0.4;
        this.events.push({ k: 'empty' });
      }
    }
    if (c.rocket && !this.gunOnly && off < (c.wide || c.sight ? ROCKET_ARC : 0.6) && me.reload <= 0) {
      if (me.rockets >= 1) {
        me.rockets--;
        me.side = -me.side;
        // Upgraded, they leave in fours with a short pause
        const n = this.gear.ups.rockets;
        me.salvo = n > 1 ? (me.salvo + 1) % 4 : 0;
        me.reload = n < 2 ? (n ? 0.17 : 0.21) : me.salvo ? 0.07 : 0.32;
        fire('rocket', 95, me.side * 1.6, 1.5, 0.014, 34);
      } else {
        me.reload = 0.5;
        this.events.push({ k: 'empty' });
        if (this.t - this.dry > 25) this.radio('noRockets', 3);
        this.dry = this.t;
      }
    }
  }

  /** Guided weapons and flares. One button: hunters get the air-to-air missiles, everything else the others. */
  private guide(c: Command, dt: number): void {
    const { me, gear: g } = this;
    const { ups } = g;
    me.again -= dt;
    me.flared -= dt;
    // Flares: by hand, or by themselves with buttons only and at the top level
    const near = this.shots.filter((s) => s.kind === 'sam' && !s.fooled && !s.long && Math.hypot(s.x - me.x, s.y - me.y, s.z - me.z) < 130);
    const close = near.some((s) => Math.hypot(s.x - me.x, s.z - me.z) < 55);
    if (me.flares >= 1 && me.flared <= 0 && (c.flare || (close && (c.auto || ups.flares > 2)))) {
      me.flares--;
      me.flared = 1.1;
      for (const s of near) s.fooled = true;
      this.events.push({ k: 'flare', x: me.x, y: me.y, z: me.z });
    }
    this.missileSecond = null;
    const sees = (f: Foe) => this.land.clear(me, { x: f.x, y: f.y + SPECS[f.kind].tall * 0.7, z: f.z });
    if (c.missileSelect) return this.manualMissile(c, dt);
    this.missileGrace = 0;
    if (this.gunOnly || !c.missile || me.again > 0) {
      [me.hold, me.on] = [0, null];
      return;
    }
    const hunter = me.air >= 1 ? this.foes.filter((f) => flies(f.kind) && f.alive && !f.spared && flat(f, me) < 200 && sees(f)).sort((a, b) => flat(a, me) - flat(b, me))[0] : undefined;
    const over = ups.missiles > 5;
    let to = hunter ?? null;
    if (!to && me.missiles >= 1) {
      const ok = (f: Foe | null) => !!f && f.alive && !f.spared && f.kind !== 'trooper' && !flies(f.kind) && flat(f, me) < 150;
      to = ok(me.on) && (over || sees(me.on!)) ? me.on : ok(this.target) ? this.target : over ? this.behind(c) : null;
    }
    if (!to) {
      if (me.hold === 0 && me.missiles < 1 && me.air < 1) this.events.push({ k: 'empty' });
      [me.hold, me.on, me.again] = [0, null, me.missiles < 1 && me.air < 1 ? 0.5 : 0];
      return;
    }
    if (to !== me.on) [me.on, me.hold] = [to, 0];
    me.hold = Math.min(1, me.hold + dt / TIERS.lock[ups.missiles]);
    if (me.hold < 1) return;
    this.events.push({ k: 'locked' });
    this.launchMissiles(to, this.secondMissile(to, sees, over));
  }

  private secondMissile(to: Foe, sees: (f: Foe) => boolean, over: boolean): Foe | null {
    const { me, gear } = this, air = flies(to.kind);
    if (gear.ups.missiles < 4 || (air ? me.air : me.missiles) < 2) return null;
    return this.foes.filter((f) => f !== to && f.alive && !f.spared && !f.asleep && !f.tough && !f.hidden && !civil(f) && f.kind !== 'trooper' && flies(f.kind) === air && flat(f, to) < 60 && flat(f, me) < 150 && (over || sees(f))).sort((a, b) => +!SPECS[a.kind].range - +!SPECS[b.kind].range || flat(a, to) - flat(b, to))[0] ?? null;
  }

  private manualMissile(c: Command, dt: number): void {
    const { me, land } = this;
    const visible = (from: Point, to: Point) => land.clear(from, to) && !land.things.along(from, to).some(q => !q.t.make.light);
    const center = (f: Foe) => ({ x: f.x, y: f.y + SPECS[f.kind].tall * .6, z: f.z });
    const valid = (f: Foe) => {
      const air = flies(f.kind);
      return f.alive && !f.away && !f.hidden && !f.spared && !f.asleep && !f.tough && !civil(f) && f.kind !== 'trooper' && (air ? me.air > 0 : me.missiles > 0) && flat(f, me) < (air ? 200 : 150) && visible(me, center(f));
    };
    const ray = c.sight ? { from: me, way: direction(c.sight) } : c.missileRay;
    const readyBefore = me.hold === 1 ? me.on : null;
    let under: Foe | null = null, best = Infinity;
    if (ray && !this.gunOnly && me.again <= 0) {
      for (const f of this.foes) {
        const p = center(f), dx = p.x - ray.from.x, dy = p.y - ray.from.y, dz = p.z - ray.from.z;
        const d = dx * ray.way.x + dy * ray.way.y + dz * ray.way.z;
        if (d <= 0 || d >= best || Math.hypot(dx - d * ray.way.x, dy - d * ray.way.y, dz - d * ray.way.z) > SPECS[f.kind].r + .5 || !valid(f) || (!c.sight && !visible(ray.from, p))) continue;
        under = f;
        best = d;
      }
    }
    if (this.gunOnly || me.again > 0) [me.on, me.hold, this.missileGrace] = [null, 0, 0];
    else if (readyBefore && valid(readyBefore) && (under === readyBefore || this.missileGrace > dt)) {
      this.missileGrace = under === readyBefore ? .35 : this.missileGrace - dt;
    } else if (under) {
      if (me.on !== under || readyBefore) [me.on, me.hold] = [under, 0];
      const next = me.hold + dt / TIERS.lock[this.gear.ups.missiles];
      if (next >= 1 - 1e-8) {
        me.hold = 1;
        this.missileGrace = .35;
        this.events.push({ k: 'locked' });
      } else me.hold = next;
    } else [me.on, me.hold, this.missileGrace] = [null, 0, 0];
    if (me.on) this.missileSecond = this.secondMissile(me.on, f => visible(me, center(f)) && (!!c.sight || !ray || visible(ray.from, center(f))), false);
    if (c.missile) {
      if (readyBefore && readyBefore === me.on && me.hold === 1) this.launchMissiles(readyBefore, this.missileSecond);
      else this.missileDenied = this.t;
    }
  }

  private launchMissiles(to: Foe, second: Foe | null): void {
    const { me, gear: { ups } } = this, air = flies(to.kind), over = ups.missiles > 5;
    const list = second ? [to, second] : [to];
    list.forEach((f, i) => {
      if (air) me.air--;
      else me.missiles--;
      const side = i ? 2.4 : -2.4;
      const [s, k] = [Math.sin(me.yaw), Math.cos(me.yaw)];
      const o = { x: me.x + k * side, y: me.y - 0.9, z: me.z - s * side };
      this.shots.push({ ...o, kind: air ? 'air' : 'guided', mine: true, vx: s * 30 + me.vx * 0.5, vy: over && !air ? 26 : 3, vz: k * 30 + me.vz * 0.5, life: 5, harm: (air ? 75 : 170) * TIERS.warhead[ups.missiles], age: 0, from: 'me', to: f, high: over && !air });
      this.events.push({ k: 'fire', ...o, yaw: me.yaw, what: air ? 'air' : 'guided', mine: true });
    });
    [me.hold, me.on, me.again] = [0, null, 0.45];
    this.missileSecond = null;
  }
  /** What the crosshair would be on if hills were made of glass. */
  private behind(c: Command): Foe | null {
    if (c.sight) return this.sighted(direction(c.sight), 150, true)?.foe ?? null;
    const me = this.me;
    const l = this.foes.filter((f) => f.alive && !f.spared && !f.asleep && !f.tough && !f.hidden && !civil(f) && f.kind !== 'trooper' && !flies(f.kind) && flat(f, me) < 150);
    const miss = (f: Foe) => (c.at ? flat(f, c.at) : 30 * Math.abs(turn(c.way ?? me.yaw, Math.atan2(f.x - me.x, f.z - me.z))) + flat(f, me) * 0.05) - SPECS[f.kind].r;
    const best = l.sort((a, b) => miss(a) - miss(b))[0];
    return best && miss(best) < 14 ? best : null;
  }

  // ---------- the winch ----------
  private winch(c: Command, dt: number): void {
    const me = this.me;
    const speed = Math.hypot(me.vx, me.vz);
    const { gear } = this;
    const quick = gear.ups.winch ? 1.0 : 1.6;
    const held = this.cargo.some((q) => q.state === 'slung' || q.state === 'hook');
    let seats = gear.seats - this.crew.filter((a) => a.state === 'aboard' || a.state === 'run' || a.state === 'lift').length;
    if (this.zone.mission) seats = 9;
    this.under = null;
    let busy = held || this.crew.some((a) => a.state === 'run' || a.state === 'lift');
    const flying = me.state === 'flying';
    const low = flying && !this.raised;
    let down = false;
    for (const a of this.crew) {
      a.moving = 0;
      a.t += dt;
      // Some stand on a deck high above the water
      const ground = a.deck && a.state !== 'home' ? a.deck.y : this.land.floor(a.x, a.z);
      if (a.state === 'home') {
        if (a.t >= 0 && a.slot !== undefined) this.ashore(a, dt);
        a.y = this.land.floor(a.x, a.z);
        continue;
      }
      if (a.state === 'held' || a.state === 'riding') continue;
      if (a.state === 'aboard' && !flying && me.state !== 'parked') {
        a.state = 'lost';
        this.radio('lostCrew', 4);
      }
      if (a.state === 'wait') {
        a.y = Math.max(ground, a.y - 12 * dt);
        // One at a time
        if (low && !busy && speed < 9 && flat(a, me) < 15) {
          if (seats > 0) [a.state, busy] = ['run', true];
          else if (this.t - this.full > 20) {
            this.full = this.t;
            this.radio('noSeats', 3.5);
          }
        }
      }
      if (a.state !== 'run' && a.state !== 'lift') continue;
      if (!low || speed > 11 || flat(a, me) > 20 || (me.calm < 0.05 && a.state === 'lift' && gear.ups.winch < 3)) {
        a.state = 'wait';
        a.t = 0;
        continue;
      }
      down = true;
      this.under = a;
      const spot = { x: me.x, z: me.z };
      if (a.state === 'run') {
        a.y = ground;
        if (flat(a, spot) > 1.3 && a.deck) this.pace(a, spot, dt);
        else if (flat(a, spot) > 1.3) this.walk(a, spot, 5.5, dt);
        else if (me.cable > 0.97) [a.state, a.t] = ['lift', 0];
      } else {
        a.x = mix(a.x, me.x, ease(6, dt));
        a.z = mix(a.z, me.z, ease(6, dt));
        a.y = mix(ground, me.y - 1.6, clamp(a.t / quick));
        if (a.t >= quick) {
          a.state = 'aboard';
          this.events.push({ k: 'aboard' });
          const left = this.crew.filter((q) => q.state === 'wait' && flat(q, me) < 60).length;
          const on = this.crew.filter((q) => q.state === 'aboard').length;
          this.radio(left && (this.zone.mission || on < gear.seats) ? (['one', 'two', 'three'] as const)[Math.min(2, on - 1)] : on >= gear.seats && left ? 'full' : 'all', 3);
        }
      }
    }
    if (this.haul(c, flying, speed, busy && !held, dt)) down = true;
    if (!down && this.dam?.work(low && speed < 9, dt)) [down, this.under] = [true, this.dam.brake];
    const lifting = this.crew.some((a) => a.state === 'lift');
    me.cable = clamp(me.cable + (down ? (lifting ? 0 : dt / 0.9) : -dt / 0.6));
  }
  private full = -99;
  /** How the load pulls at the helicopter, sideways. */
  private tug: Spot = { x: 0, z: 0 };
  /** Crates and trucks. True while the cable is needed. */
  private haul(c: Command, flying: boolean, speed: number, busy: boolean, dt: number): boolean {
    const { me, land, gear } = this;
    const low = flying && !this.raised;
    let down = false;
    let taken = busy || this.cargo.some((q) => q.state === 'slung' || q.state === 'hook');
    // A strong winch takes trucks that nobody drives any more
    if (!taken && low && gear.ups.winch > 1 && speed < 5) {
      const f = this.foes.find((q) => q.alive && !q.spared && (q.kind === 'lorry' || q.kind === 'tanker') && flat(q, me) < 6 && (!q.trip || q.trip.fuel <= 0 || q.trip.stuck));
      if (f && !this.shots.some((s) => !s.mine)) {
        this.load('truck', f, `t${f.id}`);
        if (f.trip) this.net!.leave(f);
        else [f.alive, f.away] = [false, true];
      }
    }
    for (const q of this.cargo) {
      q.rest -= dt;
      const ground = land.floor(q.x, q.z);
      if (q.state === 'ground') {
        q.y = ground;
        if (taken || !low || speed > 8 || q.rest > 0 || flat(q, me) > 11 || (q.kind === 'repair' && me.hp > 95)) continue;
        [q.state, q.t, taken] = ['hook', 0, true];
      }
      if (q.state === 'hook') {
        if (!low || speed > 9 || flat(q, me) > 13) {
          q.state = 'ground';
          continue;
        }
        down = true;
        this.under = q;
        const hit = me.calm < 0.05 && gear.ups.winch < 3;
        q.t = hit ? 0 : me.cable > 0.97 && flat(q, me) < 4 ? q.t + dt : q.t;
        if (q.t < (gear.ups.winch ? 0.6 : 1.1)) continue;
        if (q.kind === 'fuel' || q.kind === 'ammo' || q.kind === 'repair') {
          q.state = 'gone';
          if (q.kind === 'repair') {
            me.hp = Math.min(100, me.hp + PATCH);
            this.radio('patched', 3);
          } else if (q.kind === 'fuel') {
            me.fuel = Math.min(gear.fuel, me.fuel + FUEL * 0.6);
            this.radio('refuel', 3);
          } else {
            Object.assign(me, { gun: GUN_ROUNDS, rockets: gear.rockets, missiles: gear.missiles, air: gear.air, flares: gear.flares });
            this.radio('rearm', 3);
          }
          this.events.push({ k: 'aboard' });
          continue;
        }
        Object.assign(q, { state: 'slung', vx: me.vx, vy: 0, vz: me.vz });
        this.events.push({ k: 'hooked' });
      }
      if (q.state === 'slung') {
        this.swing(q, dt);
        const home = flat(me, this.home) < 16;
        if (home && !this.raised && speed < 9 && q.kind !== 'charge') {
          // Set down beside the pad
          Object.assign(q, { state: 'home', x: this.home.x - 13, z: this.home.z + 9 + (this.cargo.filter((k) => k.state === 'home').length % 3) * 4, t: 0 });
          q.y = land.floor(q.x, q.z);
          this.events.push({ k: 'home' });
          if (q.kind === 'truck') this.jobs?.earn(350, 'truck taken');
          continue;
        }
        const jolted = me.calm < dt * 1.5 && gear.ups.winch < 3 && this.r() < 0.5;
        if (c.drop || jolted || !flying) {
          // It keeps the way it was swinging
          Object.assign(q, { state: 'fall', rest: 3 });
          this.events.push({ k: 'dropped' });
          if (jolted) this.radio('lostLoad', 3.5, true);
        }
      }
      if (q.state === 'fall') {
        q.vy -= 14 * dt;
        q.x += q.vx * dt;
        q.z += q.vz * dt;
        q.y += q.vy * dt;
        const m = land.edge - 25;
        [q.x, q.z] = [clamp(q.x, -m, m), clamp(q.z, -m, m)];
        const top = land.top(q.x, q.z);
        if (q.y > top) continue;
        // The patrol boat floats, of course
        if (q.kind !== 'skiff' && land.wet(q.x, q.z) && top <= land.water(q.x, q.z) + 0.01) {
          q.state = 'gone';
          this.events.push({ k: 'puff', x: q.x, y: top, z: q.z, wet: true });
          this.radio('sunkLoad', 3.5);
          continue;
        }
        q.y = top;
        if (q.kind === 'charge') {
          this.oil!.blow(q);
          continue;
        }
        this.batter(q, Math.max(0, -q.vy - 9) * 3);
        if (q.state === 'fall') q.state = 'ground';
        this.events.push({ k: 'puff', x: q.x, y: top, z: q.z, wet: false });
      }
    }
    return down;
  }
  /** A weight on a rope. It swings by itself, trails in the wind, and pulls at whoever carries it. */
  private swing(q: Cargo, dt: number): void {
    const { me, land } = this;
    const top = { x: me.x, y: me.y - 1.5, z: me.z };
    const was = { x: q.x, z: q.z };
    // Falling, with some drag from the air and a little from the rope
    q.vy -= GRAVITY * dt;
    q.vx -= (q.vx * 0.1 + (q.vx - me.vx) * 0.26) * dt;
    q.vz -= (q.vz * 0.1 + (q.vz - me.vz) * 0.26) * dt;
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    q.z += q.vz * dt;
    // The rope only pulls. What it takes to keep the load on it is what the helicopter feels
    const [dx, dy, dz] = [q.x - top.x, q.y - top.y, q.z - top.z];
    const far = Math.hypot(dx, dy, dz) || 1;
    let [tx, tz] = [0, 0];
    if (far > ROPE) {
      const [nx, ny, nz] = [dx / far, dy / far, dz / far];
      const out = (q.vx - me.vx) * nx + (q.vy - me.vy) * ny + (q.vz - me.vz) * nz;
      if (out > 0) [q.vx, q.vy, q.vz] = [q.vx - nx * out, q.vy - ny * out, q.vz - nz * out];
      // Drawn in over a few steps, so that hooking on doesn't jerk
      const k = Math.max(ROPE, far - 9 * dt) / far;
      [q.x, q.y, q.z] = [top.x + dx * k, top.y + dy * k, top.z + dz * k];
      const pull = Math.min(34, Math.max(0, out) / dt) * WEIGHT;
      [tx, tz] = [nx * pull, nz * pull];
    }
    this.tug = { x: mix(this.tug.x, tx, ease(14, dt)), z: mix(this.tug.z, tz, ease(14, dt)) };
    // Bumps off what it runs into, and slides over what is low
    const floor = Math.max(land.top(q.x, q.z), land.things.top(q.x, q.z));
    if (q.y >= floor) return;
    if (floor - q.y > 0.9 && floor > Math.max(land.top(was.x, was.z), land.things.top(was.x, was.z)) + 0.5) {
      [q.x, q.z, q.vx, q.vz] = [was.x, was.z, me.vx - (q.vx - me.vx) * 0.45, me.vz - (q.vz - me.vz) * 0.45];
      this.events.push({ k: 'bump', x: q.x, y: q.y + 1, z: q.z });
    } else {
      q.y = floor;
      if (q.vy < -5) this.events.push({ k: 'bump', x: q.x, y: floor, z: q.z });
      q.vy = Math.max(0, q.vy);
    }
  }
  private batter(q: Cargo, harm: number): void {
    if (q.state === 'home' || q.state === 'gone') return;
    q.hp -= harm;
    if (q.hp > 0) return;
    if (q.kind === 'charge') return this.oil!.blow(q);
    q.state = 'gone';
    this.fuse(q.x, q.y + 0.5, q.z, q.kind === 'tanker' ? 2.3 : q.kind === 'fuel' ? 1.8 : q.kind === 'ammo' ? 1.5 : 0.8, true);
  }
  /** Across a deck, never over its edge. */
  private pace(a: Airman, to: Spot, dt: number): void {
    const d = flat(a, to) || 1;
    a.yaw = Math.atan2(to.x - a.x, to.z - a.z);
    const p = { x: a.x + ((to.x - a.x) / d) * 4 * dt, z: a.z + ((to.z - a.z) / d) * 4 * dt };
    if (flat(p, a.deck!) < 3.9) [a.x, a.z, a.moving] = [p.x, p.z, 1];
  }
  /** Out of the door, over to his own spot in front of the tents, and there he stays until you have gone. */
  private ashore(a: Airman, dt: number): void {
    const { me } = this;
    const [x, z] = YARD[a.slot!];
    const to = turned(this.zone.sites.find((s) => s.kind === 'home') ?? { ...this.home, yaw: 0 }, x, z);
    if (a.t < dt) {
      const [sx, sz] = [Math.cos(me.yaw), -Math.sin(me.yaw)];
      const side = (to.x - me.x) * sx + (to.z - me.z) * sz < 0 ? -2.4 : 2.4;
      [a.x, a.z, a.yaw] = [me.x + sx * side, me.z + sz * side, Math.atan2(sx * side, sz * side)];
    }
    if (flat(a, to) > 0.5) this.walk(a, to, 3.5, dt);
    else a.yaw = towards(a.yaw, Math.atan2(this.home.x - a.x, this.home.z - a.z) + Math.sin(a.slot! * 2.6) * 0.5, 4 * dt);
    if (a.t > STAY && a.t - dt <= STAY && flat(me, this.home) < 110) a.t = STAY;
  }
  private walk(a: Spot & { yaw: number; moving: number }, to: Spot, speed: number, dt: number): boolean {
    const w = Math.atan2(to.x - a.x, to.z - a.z);
    a.yaw = towards(a.yaw, w, 8 * dt);
    const [x, z] = [a.x + Math.sin(a.yaw) * speed * dt, a.z + Math.cos(a.yaw) * speed * dt];
    const land = this.land;
    const [ax, az] = [a.x + Math.sin(a.yaw) * 1.5, a.z + Math.cos(a.yaw) * 1.5];
    if (land.height(ax, az) < 0.6 || Math.abs(land.top(ax, az) - land.floor(a.x, a.z)) > 1.7) return false;
    [a.x, a.z, a.moving] = [x, z, 1];
    return true;
  }

  // ---------- the enemy ----------
  private think(f: Foe, dt: number): void {
    f.hurt += dt;
    if (f.asleep) return;
    if (!f.alive) {
      f.gone += dt;
      if (flies(f.kind) && !f.down && !f.away) this.drop(f, dt);
      return;
    }
    const spec = SPECS[f.kind];
    f.moving = 0;
    const me = this.me;
    if (!spec.range) {
      if (f.sail) this.boats!.sail(f, flat(f, me), dt);
      else if (f.trip) this.net!.drive(f, flat(f, me), dt);
      return;
    }
    // Without the radar, the missile site only sees what flies right up to it
    const blind = this.blind(f);
    const weak = !!this.net && !this.net.powered(f.site);
    const far = flat(f, me);
    if (((this.t * 60) | 0) % 9 === f.id % 9) {
      const sight = blind ? 70 : f.kind === 'sam' && this.high ? this.reach(f) + 5 : spec.sees * (1 - 0.25 * this.mist) * this.dark(f);
      f.sees = !this.peace && me.state === 'flying' && far < sight && !(this.oil?.hides && far > 24) && this.land.clear({ x: f.x, y: f.y + spec.eye, z: f.z }, me);
      if (f.sees) {
        f.last = { x: me.x, z: me.z };
        f.forget = flies(f.kind) ? 16 : 9;
        // Shouts to the others
        if (f.sure >= 1) for (const o of this.foes) if (o.alive && o.mode === 'calm' && flat(o, f) < 60) [o.mode, o.last, o.forget] = ['search', { ...f.last }, 9];
      }
    }
    // Shot at from your base: it wants to get away
    if ((f.scared ?? 0) > this.t) [f.sees, f.sure, f.forget] = [false, 0, 0];
    f.sure = clamp(f.sure + (f.sees ? dt / 0.6 : -dt / 1.6));
    f.forget -= dt;
    f.mode = f.sees && f.sure >= 1 ? 'fight' : f.forget > 0 ? 'search' : 'calm';
    if (f.mode === 'fight') {
      // Not again in every fight
      if (this.t - this.seen > 45) this.radio('spotted', 3.5, true);
      this.seen = this.t;
    }
    const want = f.mode === 'calm' ? (f.line || f.sail || f.kind === 'trooper' ? f.yaw : f.home === f ? f.yaw : f.aim + 0.25 * dt) : Math.atan2(f.last.x - f.x, f.last.z - f.z);
    f.aim = towards(f.aim, want, (f.kind === 'tank' ? 1.3 : weak && f.kind === 'flak' ? 0.7 : 2.4) * dt);
    f.tilt = mix(f.tilt, f.mode === 'fight' ? Math.atan2(me.y - f.y - 2, Math.max(8, far)) : f.kind === 'sam' ? 0.5 : 0.05, ease(4, dt));
    if (f.kind === 'hind') this.net!.fly(f, far, dt);
    else if (f.kind === 'viper') this.ace!.fly(f, dt);
    else if (f.sail) this.boats!.sail(f, far, dt);
    else if (f.trip) this.net!.drive(f, far, dt);
    else if (f.line) this.drive(f, far, dt);
    else if (f.kind === 'trooper') this.march(f, far, dt);
    this.attack(f, far, blind, dt);
  }

  /** How much further or less far someone sees you, by night: well in a searchlight, badly from a base without power. */
  private dark(f: Foe): number {
    if (!this.lights) return 1;
    return mix(this.net?.powered(f.site) === false ? 0.62 : 0.85, 1.25, this.lights.lit);
  }
  /** A missile site that has lost its radar. */
  blind(f: Foe): boolean {
    if (f.car !== undefined) return false;
    if (f.mount) return !this.ship?.parts.some((q) => q.mount === 'radar' && q.alive);
    return f.kind === 'sam' && (this.net ? this.net.blind(f) : this.goals.radar !== 'open');
  }
  /** A helicopter coming down. */
  private drop(f: Foe, dt: number): void {
    f.tilt -= 9 * dt;
    f.yaw += 4.5 * dt;
    f.x += (f.vx ?? 0) * dt;
    f.z += (f.vz ?? 0) * dt;
    f.y += f.tilt * dt;
    const floor = this.land.top(f.x, f.z);
    if (f.y > floor + 0.8) return;
    [f.y, f.down] = [floor, true];
    this.boom(f.x, f.y + 1, f.z, 1.9, 'hind');
    this.splash(f.x, f.y, f.z, 8, 40);
  }

  private drive(f: Foe, far: number, dt: number): void {
    const line = f.line!;
    const spec = SPECS[f.kind];
    let goal: number | null = null;
    if (f.mode === 'calm') {
      if (f.s >= f.beat[1] - 1) f.dir = -1;
      if (f.s <= f.beat[0] + 1) f.dir = 1;
      goal = f.dir > 0 ? f.beat[1] : f.beat[0];
    } else if (f.mode === 'search' || far > spec.range * 0.75) goal = clamp(line.near(f.last), f.beat[0] - 60, f.beat[1] + 60);
    let speed = 0;
    if (goal !== null && Math.abs(goal - f.s) > 4) {
      f.dir = Math.sign(goal - f.s);
      speed = spec.speed * (f.mode === 'calm' ? 0.6 : 1);
    }
    const p = line.place(f.s);
    const ahead = f.dir > 0 ? p.yaw : p.yaw + Math.PI;
    let lane = 1.9 * f.dir;
    for (const o of this.foes) {
      if (o === f || !(o.line || o.kind === 'lorry') || flat(o, f) > 13) continue;
      if (Math.abs(turn(ahead, Math.atan2(o.x - f.x, o.z - f.z))) > 0.9) continue;
      if (!o.alive) lane = -2.6 * f.dir;
      else if (o.dir === f.dir) speed = 0;
    }
    f.lane = mix(f.lane, lane, ease(1.2, dt));
    f.yaw = towards(f.yaw, ahead, 1.6 * dt);
    if (Math.abs(turn(f.yaw, ahead)) > 0.7) speed = 0;
    f.s += f.dir * speed * dt;
    f.moving = speed / spec.speed;
    this.seat(f);
  }

  private march(f: Foe, far: number, dt: number): void {
    if (f.mode === 'calm') {
      if (flat(f, f.home) > 6) this.walk(f, f.home, 2, dt);
      else if (((this.t + f.id * 1.7) % 9) < 3) this.walk(f, { x: f.home.x + Math.sin(f.id * 2 + Math.floor(this.t / 9)) * 9, z: f.home.z + Math.cos(f.id * 3 + Math.floor(this.t / 9)) * 9 }, 1.6, dt);
    } else if (flat(f, f.home) < 34 && (f.mode === 'search' ? flat(f, f.last) > 10 : far > 42)) this.walk(f, f.last, 4.2, dt);
    else f.yaw = towards(f.yaw, f.aim, 6 * dt);
    f.y = this.land.floor(f.x, f.z);
  }

  private attack(f: Foe, far: number, blind: boolean, dt: number): void {
    const me = this.me;
    f.wait -= dt;
    const spec = SPECS[f.kind];
    const { mercy } = this.zone;
    if (f.kind === 'sam') {
      // You hear the lock build, and hiding breaks it
      const on = f.mode === 'fight' && far < this.reach(f) && f.wait <= 0;
      if (on && f.lock === 0) this.events.push({ k: 'lock' });
      f.lock = clamp(f.lock + (on ? dt / ((blind ? 3 : 1.9) * (mercy?.lock ?? 1) * (this.net && !this.net.powered(f.site) ? 1.8 : 1) * (1 - 0.25 * (this.lights?.lit ?? 0))) : -dt * 1.5));
      if (f.lock >= 1) {
        [f.lock, f.wait] = [0, 7];
        const [s, k] = [Math.sin(f.aim), Math.cos(f.aim)];
        this.shots.push({ x: f.x + s * 2, y: f.y + 4, z: f.z + k * 2, kind: 'sam', mine: false, vx: s * 22, vy: 17, vz: k * 22, life: 7, harm: 42, age: 0, from: 'sam' });
        this.events.push({ k: 'launch' }, { k: 'fire', x: f.x, y: f.y + 3, z: f.z, yaw: f.aim, what: 'sam', mine: false });
        this.radio('missile', 2.5, true);
      }
      return;
    }
    // It has to find its aim first, and loses it again when you hide. Hunters are as they are
    const learns = !!mercy && !flies(f.kind);
    if (learns) f.aimed = clamp((f.aimed ?? 0) + (!f.sees ? -dt / LOSES : f.mode === 'fight' && far <= spec.range ? dt / mercy.aim : 0));
    if (f.hidden) {
      // It waits until you are close
      if (f.mode !== 'fight' || far > (f.kind === 'junk' ? 72 : 88)) return;
      this.unmask(f);
    }
    const lined = Math.abs(turn(f.aim, Math.atan2(me.x - f.x, me.z - f.z))) < 0.14;
    if (f.mode !== 'fight' || far > spec.range || !lined || f.wait > 0) return;
    const gun = {
      naval: { kind: 'shell', fast: 105, harm: 20, off: 0.035, high: 1.7, fwd: 6.5, many: 2, gap: 0.45, rest: 3 },
      tank: { kind: 'shell', fast: 85, harm: 26, off: 0.045, high: 1.9, fwd: 4.5, many: 1, gap: 0, rest: 3.4 },
      pickup: { kind: 'mg', fast: 105, harm: 3, off: 0.055, high: 2, fwd: 1, many: 6, gap: 0.1, rest: 1.7 },
      flak: { kind: 'mg', fast: 135, harm: 4, off: 0.05, high: 1.5, fwd: 2.4, many: 9, gap: 0.075, rest: 1.5 },
      trooper: { kind: 'mg', fast: 110, harm: 1.3, off: 0.075, high: 1.3, fwd: 0.7, many: 2, gap: 0.13, rest: 1.5 },
      gunboat: { kind: 'mg', fast: 140, harm: 4.2, off: 0.05, high: 3.4, fwd: 6.5, many: 10, gap: 0.075, rest: 1.6 },
      junk: { kind: 'mg', fast: 110, harm: 3, off: 0.055, high: 2.2, fwd: 2, many: 7, gap: 0.09, rest: 1.7 },
      hind: { kind: 'mg', fast: 140, harm: 3.5, off: 0.05, high: -0.9, fwd: 6, many: 12, gap: 0.075, rest: 2.1 },
      viper: { kind: 'mg', fast: 150, harm: 3.4, off: 0.045, high: -0.9, fwd: 7, many: 12, gap: 0.07, rest: 1.9 },
    }[f.kind as 'viper' | 'hind' | 'gunboat' | 'junk' | 'naval' | 'tank' | 'pickup' | 'flak' | 'trooper'];
    // In a campaign they mean it, and more so with every alert level. Hunters are as they are
    const l = this.jobs && !flies(f.kind) ? this.net!.level : 0;
    if (l) Object.assign(gun, { harm: gun.harm * (f.kind === 'pickup' || f.kind === 'junk' ? 1.25 : TOUGH), off: gun.off * (1.05 - l * 0.09), rest: gun.rest * (1.05 - l * 0.11) });
    const hard = this.jobs && !flies(f.kind) ? (this.zone.hard ?? 0) : 0;
    // Gun trucks drive about in twice the numbers they used to, so each hits less hard
    const up = f.kind === 'pickup' ? Math.min(hard, 1) * 0.5 : hard && (this.zone.guns ?? Math.min(hard, 1.6));
    if (up) Object.assign(gun, { harm: gun.harm * (1 + 0.3 * up), off: gun.off * (1 - 0.2 * up) });
    // By night they shoot at a noise, unless a searchlight has you
    const lit = this.lights?.lit ?? 0;
    if (this.lights) gun.off *= 1.25 - 0.7 * lit;
    // Out of the reeds: the surprise is worth enough
    if (f.hidden === false) gun.harm *= 0.6;
    const o = { x: f.x + Math.sin(f.aim) * gun.fwd, y: f.y + gun.high, z: f.z + Math.cos(f.aim) * gun.fwd };
    const t = far / gun.fast;
    // They lead you, but not perfectly: speed and turns make them miss
    const lead = mix(0.7, 0.88, lit) + this.r() * mix(0.35, 0.2, lit);
    // Cranked by hand, the big guns are slow and wild
    const hand = f.kind === 'flak' && !!this.net && !this.net.powered(f.site);
    let [dx, dz] = [me.x + me.vx * t * lead - o.x, me.z + me.vz * t * lead - o.z];
    const dy = me.y + me.vy * t * 0.5 - o.y;
    // The first rounds go past you on one side, and walk closer
    if (learns) {
      const wide = (1 - f.aimed!) * Math.min(WIDE, far * 0.25) * (f.id % 2 ? 1 : -1);
      const level = Math.hypot(dx, dz) || 1;
      [dx, dz] = [dx + (dz / level) * wide, dz - (dx / level) * wide];
    }
    const d = Math.hypot(dx, dy, dz);
    const j = () => (this.r() - 0.5) * 2 * gun.off * (hand ? 2 : 1);
    this.shots.push({ ...o, kind: gun.kind as ShotKind, mine: false, vx: (dx / d + j()) * gun.fast, vy: (dy / d + j()) * gun.fast, vz: (dz / d + j()) * gun.fast, life: (spec.range * 1.25) / gun.fast, harm: gun.harm, age: 0, from: f.kind });
    this.events.push({ k: 'fire', ...o, yaw: f.aim, what: gun.kind as ShotKind, mine: false });
    f.burst++;
    f.wait = (f.burst % gun.many ? gun.gap : gun.rest * (0.8 + this.r() * 0.5)) * (hand ? 1.7 : 1);
  }

  /** The reeds, or the fishermen, turn out to be neither. */
  private unmask(f: Foe): void {
    [f.hidden, f.wait] = [false, 0.7];
    this.radio(f.kind === 'junk' ? 'junk' : 'ambush', 3, true);
  }

  // ---------- shots and damage ----------
  private move(dt: number): void {
    const me = this.me;
    for (const s of this.shots) {
      s.age += dt;
      s.life -= dt;
      if (s.to) this.steer(s, dt);
      else if (s.kind === 'sam' && s.fooled) {
        s.vy -= 16 * dt;
      } else if (s.kind === 'sam') {
        // It turns only so fast: a sharp turn or a hill beats it
        const fast = s.long ? 84 : Math.min(62, 28 + s.age * 26);
        // The big one from off the map aims ahead of you and turns hard: out in the open there is no dodging it
        const t = s.long ? Math.min(2.5, Math.hypot(me.x - s.x, me.z - s.z) / fast) : 0;
        const [dx, dy, dz] = [me.x + me.vx * t - s.x, me.y + me.vy * t * 0.5 - s.y, me.z + me.vz * t - s.z];
        const d = Math.hypot(dx, dy, dz) || 1;
        const v = Math.hypot(s.vx, s.vy, s.vz);
        const k = me.state === 'flying' && s.age > 0.35 ? ease(s.long ? 5 : 2.1, dt) : 0;
        const [nx, ny, nz] = [mix(s.vx / v, dx / d, k), mix(s.vy / v, dy / d, k), mix(s.vz / v, dz / d, k)];
        const n = Math.hypot(nx, ny, nz);
        [s.vx, s.vy, s.vz] = [(nx / n) * fast, (ny / n) * fast, (nz / n) * fast];
      }
      const was = { x: s.x, y: s.y, z: s.z };
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      if (s.show) {
        // Goes off behind its tail
        const close = s.to && Math.hypot(s.x - s.to.x, s.y - s.to.y, s.z - s.to.z) < 13;
        if (close) this.boom(s.x, s.y, s.z, 0.8, 'rocket');
        if (close || s.y < this.land.top(s.x, s.z)) s.life = 0;
        continue;
      }
      const big = !['gun', 'mg'].includes(s.kind);
      if (this.scenery(s, was, big)) continue;
      if (!s.mine) {
        // A tanker truck on the winch is easy to hit, and full
        const load = this.cargo.find((q) => q.kind === 'tanker' && q.state === 'slung' && Math.hypot(s.x - q.x, s.y - q.y - 1.5, s.z - q.z) < 3.2);
        if (load) {
          s.life = 0;
          this.events.push({ k: 'spark', x: s.x, y: s.y, z: s.z, mine: false, hard: true });
          this.batter(load, s.harm);
          continue;
        }
        const reach = s.kind === 'sam' ? 4 : 2.6;
        if (me.state === 'flying' && Math.hypot(s.x - me.x, (s.y - me.y) * 1.2, s.z - me.z) < reach) {
          s.life = 0;
          this.hurt(s.harm, s);
          if (big) this.boom(s.x, s.y, s.z, s.kind === 'sam' ? 1 : 0.6, s.kind as 'sam' | 'shell');
          else this.events.push({ k: 'spark', x: s.x, y: s.y, z: s.z, mine: false, hard: true });
          continue;
        }
      } else {
        const close = s.to?.alive && s.kind !== 'gun' && Math.hypot(s.x - s.to.x, s.y - s.to.y - 1.2, s.z - s.to.z) < (s.kind === 'air' ? 4.5 : 3);
        const f = close ? s.to : this.foes.find((q) => q.alive && this.inside(q, s));
        if (f) {
          s.life = 0;
          this.score.hits++;
          const ups = this.gear.ups;
          if (s.kind !== 'gun') {
            this.boom(s.x, s.y, s.z, s.kind === 'rocket' ? 0.75 : 1.1, 'rocket');
            this.strike(f, s.harm);
            this.burst(s, f);
          } else {
            this.events.push({ k: 'spark', x: s.x, y: s.y, z: s.z, mine: true, hard: SPECS[f.kind].soft < 0.7 || (SPECS[f.kind].speed > 0 && !['trooper', 'nomad', 'camel'].includes(f.kind)) });
            this.strike(f, s.harm * Math.min(1, SPECS[f.kind].soft + TIERS.pierce[ups.gun]));
            if (TIERS.shell[ups.gun]) this.splash(s.x, s.y, s.z, TIERS.shell[ups.gun], TIERS.shell[ups.gun], f);
          }
          continue;
        }
      }
      const floor = this.land.top(s.x, s.z);
      if (s.y <= floor && s.age > 0.04) {
        s.life = 0;
        const wet = this.land.wet(s.x, s.z) && floor <= this.land.water(s.x, s.z) + 0.01;
        if (big) {
          this.boom(s.x, floor + 0.3, s.z, s.kind === 'sam' ? 1 : 0.7, s.kind as 'rocket');
          if (s.mine) this.burst({ ...s, y: floor });
          else this.level(s.x, floor, s.z, 5, 30, false);
        } else if (s.mine && TIERS.shell[this.gear.ups.gun]) {
          this.splash(s.x, floor, s.z, TIERS.shell[this.gear.ups.gun], TIERS.shell[this.gear.ups.gun]);
          this.events.push({ k: 'spark', x: s.x, y: floor, z: s.z, mine: true, hard: true });
        } else this.events.push({ k: 'puff', x: s.x, y: floor, z: s.z, wet, cannon: s.mine && s.kind === 'gun', bullet: !s.mine && s.kind === 'mg' });
      } else if (s.life <= 0 && (s.kind === 'sam' || s.to)) this.boom(s.x, s.y, s.z, 0.6, 'sam');
    }
    this.shots = this.shots.filter((s) => s.life > 0);
  }
  /** What a shot does to walls, houses and trees on its way. True when that was the end of it. */
  private scenery(s: Shot, was: Point, big: boolean): boolean {
    // They don't shoot their own sandbags to pieces
    if (!s.mine && s.age < 0.14) return false;
    if (s.y > this.land.height(s.x, s.z) + 22 && was.y > s.y) return false;
    for (const { t, at } of this.land.things.along(was, s)) {
      const { make } = t;
      const on = make.light || s.past || s.to || (!s.mine && make.tall < 3.3);
      if (on) {
        if (s.through === t.id || (big && !make.light)) continue;
        s.through = t.id;
        if (this.wreck(t, big ? 99 : s.harm * make.soft, s.mine)) continue;
        if (!make.light) this.events.push({ k: 'spark', x: s.x, y: s.y, z: s.z, mine: s.mine, hard: make.stuff === 'metal' });
        continue;
      }
      const p = { x: mix(was.x, s.x, at), y: mix(was.y, s.y, at), z: mix(was.z, s.z, at) };
      s.life = 0;
      if (big) {
        this.boom(p.x, p.y, p.z, s.kind === 'sam' ? 1 : 0.75, s.kind as 'rocket');
        this.wreck(t, s.harm * 1.3, s.mine);
        if (s.mine) this.burst({ ...s, ...p });
        else this.level(p.x, p.y, p.z, 5, 30, false);
      } else {
        this.events.push({ k: 'spark', ...p, mine: s.mine, hard: make.stuff === 'metal' });
        this.wreck(t, s.harm * (s.mine && this.gear.ups.gun > 2 ? Math.min(1, make.soft + TIERS.pierce[this.gear.ups.gun]) : make.soft), s.mine);
        if (s.mine && TIERS.shell[this.gear.ups.gun]) this.splash(p.x, p.y, p.z, TIERS.shell[this.gear.ups.gun], TIERS.shell[this.gear.ups.gun]);
      }
      return true;
    }
    return false;
  }
  /** Harm to one thing. When it falls: money, a bang, a word from the back seat. */
  wreck(t: Thing, harm: number, mine: boolean): boolean {
    if (!this.land.things.harm(t, harm)) return false;
    const { make } = t;
    const m = this.land.things.aim(t);
    this.events.push({ k: 'crumble', ...m, t });
    if (t.name === 'boulders') this.tumble(t, mine);
    if (make.bang) this.fuse(m.x, t.y + 0.8, m.z, make.bang, mine);
    if ((make.bang ?? 0) > 2.5) this.oil?.burn({ x: m.x, y: t.y, z: m.z }, t.name === 'platform' ? 1.2 : 0.95, 90);
    // Ammunition
    else if (t.name === 'crates' && t.owner === 'foe') this.fuse(m.x, t.y + 0.8, m.z, 0.9, mine);
    if (mine && (make.bang ?? 0) > 2.5) this.ace?.near(m);
    // A pipe doesn't hang in the air without its trestle
    if (t.name === 'pipe_tower') for (const { t: o } of this.land.things.near({ x: t.x, y: t.y + 6, z: t.z }, 1.5)) if (/^pipe(line|_span)/.test(o.name)) this.wreck(o, 1e6, mine);
    if (!mine || !this.jobs) return true;
    if (t.owner === 'foe') this.jobs.earn(make.pay ?? 0, '');
    if (t.owner === 'town') {
      this.jobs.earn(-(make.fine ?? 0), 'property');
      if (this.t - this.scolded > 14) {
        this.scolded = this.t;
        this.radio('property', 4, true);
      }
    }
    return true;
  }
  /** Rocks on their way down to the road. */
  private rocks: { at: number; x: number; z: number; mine: boolean }[] = [];
  private tumble(t: Thing, mine: boolean): void {
    const s = this.zone.slides?.find((q) => flat(q, t) < 6);
    if (!s) return;
    this.rocks.push({ at: this.t + 0.9, x: s.to.x, z: s.to.z, mine });
    this.events.push({ k: 'slide', x: t.x, y: t.y, z: t.z, to: { ...s.to } });
    if (mine) this.radio('rocks', 3.5, true);
  }
  private crush(): void {
    for (const q of this.rocks) {
      if (this.t < q.at) continue;
      q.at = Infinity;
      for (const f of this.foes) if (f.alive && !flies(f.kind) && f.kind !== 'bridge' && f.car === undefined && flat(f, q) < 18) this.strike(f, 700, q.mine);
    }
    this.rocks = this.rocks.filter((q) => q.at < Infinity);
  }
  /** An explosion's harm to everything that only stands there. */
  private level(x: number, y: number, z: number, wide: number, harm: number, mine: boolean): void {
    for (const { t, gap } of this.land.things.near({ x, y, z }, wide)) this.wreck(t, harm * (1 - gap / wide) * (t.make.soft < 0.6 ? 0.8 : 1), mine);
  }
  /** Something blows up a moment from now, and takes along what is near. */
  fuse(x: number, y: number, z: number, size: number, mine: boolean, bang = true): void {
    this.fuses.push({ at: this.t + (bang ? 0.08 + this.r() * 0.22 : 0.05), x, y, z, size, wide: 4 + size * 5, harm: 12 + size * 25, bang, mine });
  }
  private chain(): void {
    if (!this.fuses.length) return;
    const now = this.fuses.filter((f) => f.at <= this.t);
    if (!now.length) return;
    this.fuses = this.fuses.filter((f) => f.at > this.t);
    for (const f of now) {
      if (f.bang) this.boom(f.x, f.y, f.z, f.size, undefined);
      this.splash(f.x, f.y, f.z, f.wide, f.harm, undefined, f.mine);
      // Fuel needs only a push
      for (const q of this.foes) if (q.alive && (q.kind === 'fuel' || q.kind === 'tanker') && flat(q, f) < f.wide) this.strike(q, f.harm * 0.8, f.mine);
      // Walls and crates get half as much again: one good hit should clear a corner
      this.level(f.x, f.y, f.z, f.wide, f.harm * 0.5, f.mine);
      if (f.size < 1.25) continue;
      // Low and close, you get your share
      const { me } = this;
      const wide = 9 + f.size * 4;
      const d = Math.hypot(me.x - f.x, me.y - f.y, me.z - f.z);
      if (me.state === 'flying' && d < wide) this.shove(f, 16 * f.size * (1 - d / wide));
    }
  }
  /** Hurt by an explosion, and pushed away from it. */
  private shove(p: Point, harm: number): void {
    const { me } = this;
    const d = Math.hypot(me.x - p.x, me.z - p.z) || 1;
    this.hurt(harm, { ...p, kind: 'shell', mine: false, vx: ((me.x - p.x) / d) * 60, vy: 0, vz: ((me.z - p.z) / d) * 60, life: 0, harm, age: 0, from: 'fuel' });
  }
  /** What a rocket or missile does around where it hits. */
  private burst(s: Shot, not?: Foe): void {
    this.train?.hit(s);
    const n = this.gear.ups.rockets;
    if (s.kind !== 'rocket') return this.splash(s.x, s.y, s.z, 6, 40, not);
    this.splash(s.x, s.y, s.z, TIERS.wide[n], TIERS.blast[n], not);
    for (let i = 0; i < TIERS.bombs[n]; i++) {
      const a = this.r() * 6.28;
      const [x, z] = [s.x + Math.sin(a) * 6.5, s.z + Math.cos(a) * 6.5];
      const y = this.land.top(x, z);
      this.boom(x, y + 0.3, z, 0.45, 'rocket');
      this.splash(x, y, z, 5, 13);
    }
  }
  /** Your guided missiles. */
  private steer(s: Shot, dt: number): void {
    const f = s.to!;
    if (!f.alive) {
      s.to = undefined;
      s.life = Math.min(s.life, 1);
      return;
    }
    // Hunters carry two flares. Each saves them from one missile, so it takes a whole rack or two at once
    if (s.kind === 'air' && !s.show && flies(f.kind) && (f.flares ?? 2) > 0 && this.t > (f.flared ?? 0) && Math.hypot(f.x - s.x, f.z - s.z) < 48) {
      [f.flares, f.flared] = [(f.flares ?? 2) - 1, this.t + 1];
      [s.to, s.life] = [undefined, Math.min(s.life, 1)];
      s.vy -= 26;
      this.events.push({ k: 'flare', x: f.x, y: f.y, z: f.z });
      this.radio('flares', 2.5, true);
      return;
    }
    const spec = SPECS[f.kind];
    const fast = Math.min(s.kind === 'air' ? 92 : 78, 34 + s.age * 60);
    const far = flat(f, s);
    const t = far / fast;
    const [vx, vz] = f.vx !== undefined ? [f.vx, f.vz ?? 0] : [Math.sin(f.yaw) * f.moving * spec.speed, Math.cos(f.yaw) * f.moving * spec.speed];
    // From above: over the hills first, then down
    const up = s.high && far > 22 ? Math.max(this.land.top(s.x + s.vx * 0.5, s.z + s.vz * 0.5) + 14, f.y + far * 0.75) : far > 12 ? this.showing(f, s) : f.y + Math.min(1.6, spec.tall * 0.6);
    const [dx, dy, dz] = [f.x + vx * t - s.x, up - s.y, f.z + vz * t - s.z];
    const d = Math.hypot(dx, dy, dz) || 1;
    const k = ease(s.age < 0.15 ? 2 : 7, dt);
    const v = Math.hypot(s.vx, s.vy, s.vz) || 1;
    const [nx, ny, nz] = [mix(s.vx / v, dx / d, k), mix(s.vy / v, dy / d, k), mix(s.vz / v, dz / d, k)];
    const n = Math.hypot(nx, ny, nz) || 1;
    [s.vx, s.vy, s.vz] = [(nx / n) * fast, (ny / n) * fast, (nz / n) * fast];
  }
  private inside(f: Foe, s: Point): boolean {
    if (f.asleep) return false;
    if (s.y > f.y + SPECS[f.kind].tall + 0.8 || s.y < f.y - 2) return false;
    if (f.block) {
      const b = f.block;
      const [dx, dz] = [s.x - b.x, s.z - b.z];
      const [c, n] = [Math.cos(b.yaw), Math.sin(b.yaw)];
      return Math.abs(dx * c - dz * n) < b.w + 0.5 && Math.abs(dx * n + dz * c) < b.d + 0.5;
    }
    return flat(f, s) < SPECS[f.kind].r;
  }
  /** One of theirs lands in a town. */
  shell(x: number, z: number): void {
    const y = this.land.top(x, z) + 0.5;
    this.boom(x, y, z, 0.6, 'shell');
    this.level(x, y, z, 7, 70, false);
  }
  /** An explosion that hurts you too. */
  blast(x: number, y: number, z: number, wide: number, harm: number): void {
    this.splash(x, y, z, wide, harm);
    const { me } = this;
    const d = Math.hypot(me.x - x, me.y - y, me.z - z);
    if (me.state === 'flying' && d < wide && this.gear.ups.armor < 6) this.shove({ x, y, z }, harm * (1 - d / wide));
  }
  private boom(x: number, y: number, z: number, size: number, what: Extract<Happening, { k: 'boom' }>['what']): void {
    this.events.push({ k: 'boom', x, y, z, size, what });
    this.nomads?.scare({ x, z });
  }
  private splash(x: number, y: number, z: number, wide: number, harm: number, not?: Foe, mine = true): void {
    this.level(x, y, z, wide, harm, mine);
    for (const q of this.cargo) {
      const d = flat(q, { x, z });
      if (d < wide && Math.abs(q.y - y) < 6) this.batter(q, harm * (1 - d / wide) * 0.6);
    }
    for (const f of this.foes) {
      if (!f.alive || f === not) continue;
      const d = Math.max(0, flat(f, { x, z }) - SPECS[f.kind].r * 0.7);
      if (d < wide && Math.abs(f.y - y) < 9) this.strike(f, harm * (1 - d / wide), mine);
    }
  }
  /** Hurts an enemy. Public so that tests can use it. */
  strike(f: Foe, harm: number, mine = true): void {
    if (!f.alive || f.spared || f.asleep) return;
    if (f.tough) {
      if (mine && this.t - this.bounced > 40) {
        this.bounced = this.t;
        this.radio(this.train?.stage ? 'trainTrack' : 'trainTough', 4, true);
      }
      return;
    }
    if (f.hidden && mine) this.unmask(f);
    f.hp -= harm;
    f.hurt = 0;
    if (f.folk) this.nomads?.scare(f);
    // The truck with prisoners stops before it burns, unless something very big hits it
    if (f.trip?.job === 'escape' && f.hp <= SPECS[f.kind].hp * 0.6 && f.hp > -60) {
      [f.spared, f.hp] = [true, 8];
      return;
    }
    if (f.mode === 'calm') [f.mode, f.last, f.forget] = ['search', { x: this.me.x, z: this.me.z }, 9];
    if (f.kind === 'viper' && this.ace!.struck()) return;
    if (f.hp > 0) return;
    f.alive = false;
    // A car that the enemy hit is not on you
    const theirs = civil(f) && !mine;
    if (!civil(f)) this.score.kills++;
    else if (mine) this.score.civilians++;
    if (!theirs) this.jobs?.killed(f);
    const spec = SPECS[f.kind];
    if (f.block) f.block.top = f.y + 1.4;
    const air = flies(f.kind);
    if (air) f.tilt = 2;
    if (spec.boom) this.boom(f.x, f.y + 1.2, f.z, air ? 0.9 : spec.boom, air ? undefined : f.kind);
    if (spec.boom > 0.8 && !air) this.fuse(f.x, f.y + 1.2, f.z, spec.boom, mine, false);
    if (civil(f) && mine) this.radio(f.kind === 'camel' ? 'camelHit' : f.folk ? 'nomadHit' : 'civilian', 4, true);
    if (f.kind === 'hind') this.radio('hind', 3.5);
    if (f.kind === 'fuel') this.radio('fuel', 3);
    if (f.kind === 'fuel') this.oil?.burn(f, 0.7, 55);
    if (f.kind === 'tank') this.radio('tank', 3);
    if (this.net) {
      this.net.lost(f);
      return;
    }
    if (f.kind === 'radar') {
      if (!this.foes.some((q) => q.kind === 'radar' && q.alive)) this.goals.radar = 'done';
      this.radio('radar', 4.5);
    }
    if (f.kind === 'command') {
      this.goals.command = 'done';
      this.radio('postMore', 4.5);
    }
    if (f.kind === 'sam') this.radio('sam', 3.5);
  }
  private hurt(raw: number, from: Shot): void {
    const me = this.me;
    const a = this.gear.ups.armor;
    const harm = raw * TIERS.harm[a] * (from.kind !== 'mg' ? 1 : from.from === 'trooper' ? TIERS.rifle[a] : TIERS.mg[a]);
    if (!harm) {
      this.events.push({ k: 'spark', x: from.x, y: from.y, z: from.z, mine: false, hard: true });
      return;
    }
    me.hp -= harm;
    if (harm >= 10) {
      me.calm = 0;
      [me.vx, me.vz] = [me.vx + from.vx * 0.12, me.vz + from.vz * 0.12];
    }
    this.lastHarm = from.from;
    this.score.harm[from.from] = (this.score.harm[from.from] ?? 0) + harm;
    this.events.push({ k: 'ouch', harm, x: from.x - from.vx, z: from.z - from.vz });
    if (me.hp < 35) this.radio('hurt', 4, true);
    if (me.hp > 0) return;
    if (me.luck) {
      [me.luck, me.hp] = [false, 20];
      this.events.push({ k: 'saved' });
      this.radio('saved', 4, true);
      return;
    }
    this.crash(this.lastHarm);
  }
  private crash(why: string): void {
    const me = this.me;
    me.hp = 0;
    if (this.zone.mission || this.jobs) me.lives--;
    me.state = 'falling';
    me.clock = 0;
    me.spin = (this.r() < 0.5 ? -1 : 1) * (4 + this.r() * 2);
    me.vy = 3;
    this.score.deaths.push(why);
    this.events.push({ k: 'fall' });
  }

  private judge(): void {
    const g = this.goals;
    if (!this.jobs) for (const a of this.crew) if (a.state === 'wait' && flat(this.me, a) < 60 && this.me.state === 'flying') this.radio('hover', 4);
    const ready = this.greet ? 8 : 1.5;
    if (this.greet && this.t > 1.2 && CREW[this.pal]) this.say(CREW[this.pal], 5, true, false, true);
    if (this.jobs) {
      if (this.t > ready && this.jobs.done === 0 && !this.jobs.current) this.once('start', 5);
      return;
    }
    if (!this.zone.mission) {
      if (this.t > ready) this.once(this.peace ? 'peace' : 'free', 5);
      return;
    }
    if (g.crew === 'open' && this.crew.every((a) => a.state === 'home' || a.state === 'lost')) g.crew = this.crew.some((a) => a.state === 'home') ? 'done' : 'lost';
    if (!this.over && g.command === 'done' && g.crew !== 'open' && this.me.state !== 'falling') this.finish('won');
    if (this.t > 1.5) this.say('Two of ours went down north-east. The base in the middle has to go too. Your call.', 6);
  }
  /** Puts the helicopter in the air above a spot. */
  jump(p: Spot): void {
    this.yawRate = 0;
    const m = this.land.edge - 5;
    const [x, z] = [clamp(p.x, -m, m), clamp(p.z, -m, m)];
    Object.assign(this.me, { x, z, y: this.land.top(x, z) + CRUISE, vx: 0, vy: 0, vz: 0, ax: 0, az: 0, state: 'flying', cable: 0, clock: 0 });
  }
  finish(how: 'won' | 'lost'): void {
    if (this.over) return;
    // Going down together with the last target still counts
    this.over = this.last?.stage === 4 ? 'won' : how;
    this.events.push({ k: 'end' });
  }
}