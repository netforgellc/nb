// Plays the whole zone with the real missions: sees late, aims a few meters off, goes home when low. Not clever, on purpose.
import { again, buy, fresh, gear, PRICES, type Save, type SlotItem, type UpgradeId } from '../src/campaign';
import type { Job } from '../src/missions';
import { IDLE, Sim, SPECS, STEP, type Command, type Foe } from '../src/sim';
import { Grid } from '../src/paths';
import { flat, rng, type Spot } from '../src/util';
import type { Zone } from '../src/zone';

export interface Log {
  jobs: Record<string, string>;
  crashes: string[];
  restarts: number;
  sorties: number;
  minutes: number;
  earned: number;
  over: string;
  stuck: string;
  bought: string[];
  /** Money left at the end. */
  cash: number;
  harm: Record<string, number>;
  /** Minutes spent on each job. */
  spent: Record<string, number>;
}
/** How good the player is. `all` plays every job before the last target. */
export interface Skill {
  late: number;
  off: number;
  /** The crosshair trails behind what moves by about this many seconds. Set so that a first fight with a hunter is as
   *  hard as the first person to play it found it. */
  lag: number;
  dodge: boolean;
  /** Share of the time spent hesitating: drifting, not shooting. */
  idle: number;
  all: boolean;
  shop: boolean;
  /** Hides from the launcher off the map. */
  duck: boolean;
}
export const SHARP: Skill = { late: 0.25, off: 3, lag: 0.45, dodge: true, idle: 0, all: false, shop: true, duck: true };
export const CLUMSY: Skill = { late: 0.4, off: 6, lag: 0.8, dodge: false, idle: 0.3, all: true, shop: true, duck: true };
const WISH: UpgradeId[] = [
  'armor', 'armor', 'flares', 'gun', 'gun', 'missiles', 'missiles', 'armor', 'armor', 'gun', 'gun', 'engines', 'engines', 'rockets', 'rockets', 'winch',
  'flares', 'armor', 'armor', 'rockets', 'rockets', 'gun', 'gun', 'missiles', 'missiles', 'engines', 'engines', 'flares', 'rockets', 'rockets', 'missiles', 'missiles', 'engines', 'engines', 'sensors', 'winch', 'winch', 'sensors', 'sensors',
];
/** What to hang on the wings for a job. */
const pack = (j: Job | undefined, hunters: boolean): SlotItem[] => {
  const l: SlotItem[] = ['rockets', 'missiles', j?.kind === 'rescue' ? 'cabin' : 'rockets', hunters ? 'air' : 'missiles'];
  return l;
};

export interface Mem {
  side: number;
  home: boolean;
  duck?: boolean;
  /** The way there through the canyons, where to, and when it was worked out. */
  way?: { to: Spot; at: number; l: Spot[] };
  /** Where the crosshair is. */
  x?: number;
  z?: number;
}
const maps = new WeakMap<Zone, { g: Grid; cost: Float32Array }>();
/** The next bend on the way there, staying down in the canyons where that isn't much longer. */
function through(sim: Sim, mem: Mem, to: Spot): Spot {
  let m = maps.get(sim.zone);
  if (!m) {
    const g = new Grid(1080, 24);
    m = { g, cost: Float32Array.from({ length: g.size }, (_, k) => (sim.land.height(g.spot(k).x, g.spot(k).z) > 24 ? 3.5 : 1)) };
    maps.set(sim.zone, m);
  }
  const { g, cost } = m;
  if (!mem.way || flat(mem.way.to, to) > 50 || sim.t - mem.way.at > 6) {
    const end = g.at(to);
    mem.way = { to: { x: to.x, z: to.z }, at: sim.t, l: (g.route([g.at(sim.me)], (k) => k === end, cost)?.nodes ?? []).map((k) => g.spot(k)) };
  }
  const { l } = mem.way;
  let near = 0;
  l.forEach((p, i) => flat(p, sim.me) < flat(l[near], sim.me) && (near = i));
  return l[Math.min(l.length - 1, near + 3)] ?? to;
}
/** What the pilot would press now. Called ten times a second. */
export function decide(sim: Sim, r: () => number, mem: Mem, skill = SHARP): Command {
  const { me } = sim;
  const m = sim.jobs!;
  // Nobody picks the next job for you
  if (!m.current) m.track(m.suggest()?.id ?? '');
  const j = m.current;
  const { home } = sim;
  const slung = sim.cargo.some((q) => q.state === 'slung');
  const aboard = sim.crew.filter((a) => a.state === 'aboard').length;
  const far = flat(me, home);
  const dry = me.fuel < far / 26 + 50;
  const low = me.hp < 40 || (me.rockets < 3 && me.missiles < 1) || me.gun < 60 || dry;
  if (me.state === 'parked') mem.home = me.hp < 99 || me.fuel < sim.gear.fuel * 0.98 || me.rockets < sim.gear.rockets - 0.5 || me.missiles < sim.gear.missiles - 0.5;
  else if (low || sim.last?.stage === 4) mem.home = true;
  const go = (goal: Spot, k = 1): Command => {
    const to = skill.duck && sim.zone.rail && flat(goal, me) > 130 ? through(sim, mem, goal) : goal;
    const d = flat(to, me) || 1;
    let [x, z] = [(to.x - me.x) / d, (to.z - me.z) / d];
    // Bends round missile sites that can still see
    for (const f of sim.foes) {
      if (f.kind !== 'sam' || !f.alive || sim.blind(f) || flat(f, to) < 190) continue;
      const q = flat(f, me);
      if (q > 270 || (f.x - me.x) * x + (f.z - me.z) * z < 0) continue;
      const w = (1 - q / 270) * 2.2;
      const s = (f.x - me.x) * z - (f.z - me.z) * x > 0 ? -1 : 1;
      [x, z] = [x + z * s * w, z - x * s * w];
    }
    const n = Math.hypot(x, z) || 1;
    return { ...IDLE, x: (x / n) * k, z: (z / n) * k };
  };
  const threats = sim.foes.filter((f) => f.alive && SPECS[f.kind].range && flat(f, me) < 110);
  const open = (f: Foe) => sim.land.clear(me, { x: f.x, y: f.y + SPECS[f.kind].tall * 0.7, z: f.z });
  const near = (l: Foe[]): Foe | undefined => l.sort((a, b) => flat(a, me) - flat(b, me))[0];
  const truck = j?.kind === 'rescue' && j.foes[0]?.alive && !j.foes[0].spared ? j.foes[0] : undefined;
  const goals: Foe[] = !j ? [] : j.kind === 'destroy' ? j.part!.foes : j.kind === 'rescue' ? (truck ? [truck] : !j.freed && j.pen ? [j.pen] : []) : j.kind === 'capture' ? [] : j.kind === 'final' ? sim.last!.targets : j.foes;
  const goal = near(goals.filter((f) => f.alive && !f.spared));
  let c: Command;
  const waiting = j && (j.kind === 'rescue' && j.freed && !truck) ? j.people.filter((a) => ['wait', 'run', 'lift'].includes(a.state)) : [];
  // The town's flood gate, before the dam's
  const brake = j?.kind === 'final' && sim.dam?.brake && sim.dam.targets[0]?.kind !== 'gunboat' ? sim.dam.brake : undefined;
  const lift: Spot | undefined = brake ?? (aboard < sim.gear.seats ? (waiting.sort((a, b) => flat(a, me) - flat(b, me))[0] ?? (j?.kind === 'capture' && !slung ? j.cargo : undefined)) : undefined);
  const guards = threats.filter((f) => f.kind !== 'trooper' || flat(f, me) < 50);
  // Hurt, with a repair crate close by and nobody shooting
  const kit = me.hp < 60 && !slung && !threats.length ? sim.cargo.filter((q) => q.kind === 'repair' && q.state !== 'gone' && flat(q, me) < Math.min(260, flat(home, me))).sort((a, b) => flat(a, me) - flat(b, me))[0] : undefined;
  if (kit && !dry) {
    mem.home = false;
    c = flat(kit, me) < 3 ? { ...IDLE } : go(kit, Math.min(1, flat(kit, me) / 40));
  } else if (mem.home || slung || (aboard && !lift) || !j) c = far < 7 ? { ...IDLE } : go(home, Math.min(1, far / 45));
  else if (lift && (flat(lift, me) > 110 || !guards.length)) c = flat(lift, me) < 5 ? { ...IDLE } : go(lift, Math.min(1, flat(lift, me) / 40));
  else {
    const to: Spot & Partial<Foe> = (goal && flat(goal, me) < 130 ? goal : undefined) ?? (near(guards) && flat(m.aim(j), me) < 160 ? near(guards)! : (goal ?? m.aim(j)));
    const d = flat(to, me);
    const sees = 'kind' in to && open(to as Foe);
    c = go(to, d > 78 || !sees ? 0.95 : d < 48 ? -0.8 : 0);
    if (d < 130) {
      const [ux, uz] = [(to.x - me.x) / (d || 1), (to.z - me.z) / (d || 1)];
      const side = Math.sin(sim.t * 0.5 + mem.side) > 0 ? 1 : -1;
      c.x += -uz * 0.7 * side;
      c.z += ux * 0.7 * side;
    }
  }
  const want = goal && flat(goal, me) < 100 && open(goal) ? goal : undefined;
  const shot = near(threats.filter((f) => open(f) && !f.spared && f !== truck)) ?? want;
  if (shot) {
    const k = 1 - Math.exp(-0.1 / skill.lag);
    mem.x = (mem.x ?? me.x) + (shot.x - (mem.x ?? me.x)) * k;
    mem.z = (mem.z ?? me.z) + (shot.z - (mem.z ?? me.z)) * k;
    const w = sim.t + mem.side;
    c.at = { x: mem.x + Math.sin(w * 2.3) * skill.off + (r() - 0.5) * 2, y: shot.y + 1, z: mem.z + Math.cos(w * 1.7) * skill.off + (r() - 0.5) * 2 };
    c.gun = Math.hypot(c.at.x - shot.x, c.at.z - shot.z) < 14;
    c.rocket = c.gun && !['trooper', 'tower', 'light', 'hind', 'viper'].includes(shot.kind) && shot !== truck && flat(shot, me) < 90;
    c.missile = ['tank', 'sam', 'naval', 'stack', 'hatch', 'loco', 'wagon', 'coach', 'command', 'power', 'radar', 'hind', 'viper', 'staff', 'flak', 'gunboat', 'sluice'].includes(shot.kind) && me.again <= 0;
  }
  // Viper beside a tank: rockets into the tank
  const bait = sim.ace?.bait;
  if (bait && !mem.home && flat(bait, me) < 95 && me.rockets >= 1) {
    const w = sim.t + mem.side;
    Object.assign(c, { at: { x: bait.x + Math.sin(w * 2.3) * skill.off * 0.8, y: bait.y + 4, z: bait.z + Math.cos(w * 1.7) * skill.off * 0.8 }, gun: false, rocket: true });
  }
  // A rolling train: rockets on the rails in front of it
  const { train } = sim;
  if (j?.kind === 'final' && train?.stage === 1 && !train.halted && !train.cuts.length && !mem.home) {
    const p = train.weak;
    if (flat(p, me) < 85 && sim.land.clear(me, { ...p, y: p.y + 1 })) {
      const w = sim.t + mem.side;
      Object.assign(c, { at: { x: p.x + Math.sin(w * 2.3) * skill.off * 0.6, y: p.y, z: p.z + Math.cos(w * 1.7) * skill.off * 0.6 }, gun: false, rocket: true });
    }
  }
  const sam = sim.shots.find((s) => s.kind === 'sam' && !s.fooled && flat(s, me) < 150);
  if (sam && !skill.dodge) c.flare = flat(sam, me) < 45 && !sam.long;
  else if (sam) {
    const d = flat(sam, me) || 1;
    [c.x, c.z] = [-(sam.z - me.z) / d, (sam.x - me.x) / d];
    c.flare = d < 60 && !sam.long;
  }
  // Locked from far away: down into the nearest canyon, or behind the nearest rock
  const long = sim.shots.some((s) => s.long && !s.fooled);
  // Not when the hook is nearly on it
  const busy = !!lift && !mem.home && flat(lift, me) < 45 && me.hp > 55;
  if (skill.duck && !busy && (long || sim.far.lock > 0.45 || (mem.duck && sim.far.lock > 0.05))) {
    mem.duck = true;
    let best: Spot | null = sim.far.seen ? null : me;
    for (let d = 8; d < 170 && !best; d += 9)
      for (let a = 0; a < 16 && !best; a++) {
        const p = { x: me.x + Math.sin(a * 0.3927) * d, z: me.z + Math.cos(a * 0.3927) * d };
        if (!sim.exposed({ ...p, y: sim.land.top(p.x, p.z) + 13 })) best = p;
      }
    if (best) [c.x, c.z] = best === me ? [0, 0] : [(best.x - me.x) / (flat(best, me) || 1), (best.z - me.z) / (flat(best, me) || 1)];
  } else mem.duck = false;
  // Moments of not knowing what to do, in the middle of a fight too
  if (!mem.home && Math.sin(sim.t * 0.9 + mem.side * 3) > 1 - skill.idle * 2) [c.x, c.z, c.gun, c.rocket, c.missile] = [c.x * 0.3, c.z * 0.3, false, false, false];
  return c;
}

/** One player, one zone, until it is won or time is up. Goes through the saved game at every visit home, as the page does. */
export function campaign(zone: Zone, seed: number, skill = SHARP, limit = 120, own: Partial<Save> = {}): Log {
  const r = rng(seed * 77 + 5);
  const log: Log = { jobs: {}, crashes: [], restarts: 0, sorties: 0, minutes: 0, earned: 0, over: '', stuck: '', bought: [], cash: 0, harm: {}, spent: {} };
  let save: Save = { ...fresh(String(zone.seed), zone.rail ? 'canyon' : zone.lake ? 'delta' : zone.night ? 'oil' : 'coast'), ...structuredClone(own) };
  let sim = new Sim(zone, gear(save.slots, save.ups), save);
  const mem: Mem = { side: seed, home: false };
  const late: Command[] = [];
  let want: Command = IDLE;
  let i = 0;
  let landed = 0;
  let mark = 0;
  let last = '';
  const tally = () => {
    log.crashes.push(...sim.score.deaths);
    for (const [k, v] of Object.entries(sim.score.harm)) log.harm[k] = Math.round((log.harm[k] ?? 0) + (v as number));
  };
  while (sim.jobs) {
    if (i++ % 6 === 0) want = decide(sim, r, mem, skill);
    if (skill.all && sim.jobs.current?.kind === 'final') {
      const j = sim.jobs.jobs.find((q) => q.state === 'open' && q.kind !== 'final');
      if (j) sim.jobs.track(j.id);
    }
    late.push(want);
    sim.step(late.length > skill.late / STEP ? late.shift()! : IDLE);
    log.minutes += STEP / 60;
    const on = sim.jobs.current?.id ?? '-';
    log.spent[on] = (log.spent[on] ?? 0) + STEP / 60;
    for (const e of sim.events.splice(0)) if (e.k === 'cash' && e.n > 0) log.earned += e.n;
    // Progress of any kind resets the clock on being stuck
    const now = `${sim.jobs.jobs.map((j) => j.state + j.people.map((a) => a.state)).join()}${sim.score.kills}`;
    if (now !== last) [last, mark] = [now, log.minutes];
    if (log.minutes - mark > 9) {
      const j = sim.jobs.current;
      log.stuck = `${j?.id} ${j?.name}: ${j ? sim.jobs.note(j) : ''} at ${Math.round(sim.me.x)},${Math.round(sim.me.z)} ${sim.me.state} hp ${Math.round(sim.me.hp)} home ${mem.home}`;
      break;
    }
    if (sim.over || log.minutes > limit) {
      tally();
      for (const j of sim.jobs.jobs) log.jobs[j.id] = `${j.kind} ${j.state}`;
      if (sim.over === 'won' || log.minutes > limit) {
        log.over = sim.over || 'time';
        break;
      }
      save = again(sim.jobs.store());
      log.restarts++;
      if (log.restarts > 5) {
        log.over = 'gave up';
        break;
      }
      sim = new Sim(zone, gear(save.slots, save.ups), save);
      landed = 0;
      continue;
    }
    if (sim.me.state !== 'parked') landed = 0;
    else if (landed++ === 60) {
      log.sorties++;
      // Another rhythm on every trip, or it makes the same mistake at the same second for ever
      mem.side = r() * 100;
      const m = sim.jobs;
      save = m.store();
      for (const [i, id] of WISH.entries()) {
        const nth = WISH.slice(0, i + 1).filter((w) => w === id).length;
        if (save.ups[id] < nth && skill.shop && buy(save, id)) log.bought.push(id);
      }
      m.cash = save.cash;
      save.slots = pack(m.current, sim.net!.level > 3);
      // Through the saved game if it is safe, as when the page is opened again
      if (m.settled) {
        tally();
        save = JSON.parse(JSON.stringify(m.store())) as Save;
        sim = new Sim(zone, gear(save.slots, save.ups), save);
        late.length = 0;
        landed = 61;
      } else sim.refit(gear(save.slots, save.ups));
    }
  }
  log.cash = sim.jobs?.cash ?? 0;
  return log;
}
export { PRICES };
