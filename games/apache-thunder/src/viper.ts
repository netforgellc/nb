// Viper, the ace of the oil fields. He turns up up to three times while you work, says something unpleasant, and breaks off when
// you have hurt him enough. In the end he defends the refinery. Guns always work on him, only slowly; a tank that you blow up
// beside him counts for much more. The refinery burns down in stages behind the duel, and then the sun comes up.
import type { Topic } from './lines';
import { helm } from './network';
import type { Thing } from './scenery';
import type { Stage } from './ship';
import type { Foe, Sim } from './sim';
import type { Site } from './zone';
import { clamp, flat, rng, type Spot } from './util';

/** What he takes in the duel, and at each visit before he has had enough. */
const TOUGH = 1100;
const ENOUGH = [220, 270, 320];
const REWARD = 250;
/** He gets bored after this many seconds. */
const BORED = 75;
/** Harm from a tank that goes up next to him, and how near that is. */
const BLAST = 170;
const NEAR = 25;
/** He doesn't follow you further from the refinery than this. */
const LEASH = 250;
/** What burns at each stage, and at the end. */
const FIRES = [['ref_furnace', 'fuel_tank'], ['ref_sphere', 'pipe_rack'], ['ref_columns'], ['oil_tank', 'ref_sphere', 'ref_furnace', 'ref_columns', 'fuel_tank', 'pipe_rack', 'flare_stack']];

export class Viper {
  readonly x: number;
  readonly z: number;
  readonly yaw = 0;
  readonly v = 0;
  readonly escaped = 0;
  /** 0 not yet, 1 the duel, 4 he is down. */
  stage: Stage = 0;
  readonly parts: Foe[];
  /** Seconds since he went down. */
  t = 0;
  /** On a visit now, and on his way out. */
  out = false;
  leaving = false;
  /** The tank he is next to: shoot that. */
  bait: Thing | null = null;
  /** Visits so far. A saved game has as many behind it as jobs done. */
  private met = -1;
  private since = 0;
  private wait = 0;
  private burnt = 0;
  private next = 0;
  private perch: Spot | null = null;
  private salvo = 6;
  private queue: { at: number; t: Thing }[] = [];
  private stock: Thing[];
  private r: () => number;

  constructor(private sim: Sim, ref: Site) {
    [this.x, this.z] = [ref.x, ref.z];
    this.r = rng(sim.zone.seed ^ 0x71be);
    this.stock = sim.land.things.things.filter((t) => FIRES[3].includes(t.name) && flat(t, ref) < Math.hypot(ref.w, ref.d));
    this.parts = [sim.foe('viper', ref.x, ref.z, 0, { asleep: true, away: true, alive: false, vx: 0, vz: 0 })];
  }
  private get f(): Foe {
    return this.parts[0];
  }
  get targets(): Foe[] {
    return this.stage === 1 && this.f.alive ? this.parts : [];
  }
  /** Share of his strength that is gone, for the saved game. */
  get s(): number {
    return this.stage ? clamp(1 - this.f.hp / this.f.full!) : 0;
  }
  /** How far the night is over. */
  get dawn(): number {
    return this.stage === 4 ? clamp((this.t - 3) / 45) : 0;
  }

  private enter(p: Spot, hp: number): void {
    const { f, sim } = this;
    Object.assign(f, { x: p.x, z: p.z, y: sim.land.top(p.x, p.z) + 18, vx: 0, vz: 0, hp, full: hp, alive: true, away: false, asleep: false, spared: false, hurt: 99, sure: 0, sees: false, flares: 2, flared: 0, wait: 1.5, mode: 'search', last: { x: sim.me.x, z: sim.me.z }, forget: 20 });
    f.yaw = f.aim = Math.atan2(sim.me.x - p.x, sim.me.z - p.z);
  }
  private leave(): void {
    Object.assign(this.f, { alive: false, away: true, asleep: true, spared: false, mode: 'calm', sees: false });
    [this.out, this.leaving] = [false, false];
  }
  /** The duel is on. */
  wake(): void {
    if (this.stage) return;
    if (this.out) this.leave();
    this.stage = 1;
    this.enter(this, TOUGH);
    this.f.forget = 0;
    // He wants you for himself
    for (const o of this.sim.foes) if (o.rounds && o.alive) this.sim.net!.leave(o);
  }
  restore(_gone: number[], at: number): void {
    this.wake();
    this.f.hp = Math.max(1, this.f.full! * (1 - at));
    while (this.burnt < 3 && this.s >= 0.25 * (this.burnt + 1)) this.burnt++;
  }

  step(dt: number): void {
    const { sim, f } = this;
    const { me } = sim;
    if (this.met < 0) this.met = Math.min(ENOUGH.length, sim.jobs?.done ?? 0);
    this.collapse();
    if (this.stage === 4) {
      this.t += dt;
      if (this.t > 9) sim.once('dawn', 5);
      if ((me.state === 'parked' && this.t > 12) || this.t > 200) sim.finish('won');
      return;
    }
    if (this.stage === 1) {
      if (!f.alive) return this.beaten();
      this.bait = this.stock.filter((t) => t.make.bang! > 2.5 && flat(t, f) < 17 && sim.land.things.stands(t.id)).sort((a, b) => flat(a, f) - flat(b, f))[0] ?? null;
      if (f.sees && flat(f, me) < 120) {
        sim.once('viperDuel', 5);
        if (this.bait) sim.once('viperTank', 4);
      }
      return;
    }
    if (this.out) {
      this.since += dt;
      if (this.leaving) {
        if (flat(f, me) > 300 || this.since > BORED + 40) this.leave();
      } else if (me.state !== 'flying' || sim.peace || this.since > BORED) this.go(me.state === 'falling' || me.state === 'gone' ? 'viperWon' : 'viperBored');
      return;
    }
    const m = sim.jobs;
    const busy = !m || sim.peace || me.state !== 'flying' || me.hp < 60 || this.met >= ENOUGH.length || m.done <= this.met || !!m.get('final') || sim.net!.aloft < 25 || flat(me, sim.home) < 280
      || m.jobs.some((j) => j.on && j.state === 'open') || sim.cargo.some((c) => c.state === 'slung') || sim.crew.some((a) => ['aboard', 'run', 'lift'].includes(a.state)) || sim.foes.some((o) => o.kind === 'hind' && o.alive && o.mode !== 'calm');
    this.wait = busy ? 0 : this.wait + dt;
    if (this.wait > 6) this.visit();
  }
  /** He comes looking for you, from the refinery's side. */
  visit(): void {
    const { sim } = this;
    this.met = Math.max(0, this.met);
    const { me } = sim;
    const a = Math.atan2(this.x - me.x, this.z - me.z);
    [this.out, this.leaving, this.since, this.wait, this.salvo] = [true, false, 0, 0, 7];
    this.enter({ x: me.x + Math.sin(a) * 260, z: me.z + Math.cos(a) * 260 }, ENOUGH[this.met] + 1);
    this.met++;
    sim.taunt((['viper1', 'viper2', 'viper3'] as const)[this.met - 1], 5.5);
    if (this.met === 1) sim.radio('viperWho', 5);
  }
  /** Breaks off. */
  private go(line: Topic): void {
    this.leaving = this.f.spared = true;
    this.f.mode = 'calm';
    this.sim.taunt(line, 4.5);
  }

  /** Your base has fired at him. */
  shooed(): void {
    if (this.out && !this.leaving) this.go('viperShooed');
  }
  /** He has been hit. True when he lives through it. */
  struck(): boolean {
    const { f, sim } = this;
    if (this.stage === 1) {
      while (this.burnt < 3 && f.hp < f.full! * (0.75 - 0.25 * this.burnt)) {
        this.ablaze(this.burnt++);
        f.flares = 2;
        [this.next, this.perch] = [4, null];
        if (f.hp > 0) sim.taunt((['viperA', 'viperB', 'viperC'] as const)[this.burnt - 1], 4.5);
      }
      return f.hp > 0;
    }
    if (f.hp <= 1 && !this.leaving) {
      sim.jobs?.earn(REWARD, 'Viper driven off');
      sim.events.push({ k: 'cut', title: 'Viper breaks off', words: 'Smoking, but still flying. He will be back' });
      this.go('viperHurt');
    }
    f.hp = Math.max(1, f.hp);
    return true;
  }
  /** Something big of theirs went up because of you. */
  near(p: Spot): void {
    const { f, sim } = this;
    if (this.stage !== 1 || !f.alive || flat(f, p) > NEAR) return;
    sim.events.push({ k: 'cut', title: 'Caught in the blast', words: 'That tank took a big piece out of Viper' });
    sim.strike(f, BLAST);
  }
  private beaten(): void {
    const { sim } = this;
    [this.stage, this.bait] = [4, null];
    this.ablaze(3);
    sim.events.push({ k: 'cut', title: 'Viper is down', words: 'The refinery goes with him. Fly home' });
    sim.radio('viperDown', 5, true);
  }

  // ---------- the refinery ----------
  private ablaze(n: number): void {
    let at = this.sim.t + 0.4;
    for (const t of this.stock) {
      if (!FIRES[n].includes(t.name) || !this.sim.land.things.stands(t.id) || this.queue.some((q) => q.t === t)) continue;
      this.queue.push({ at, t });
      at += (t.name === 'pipe_rack' ? 0.2 : 0.55) + this.r() * 0.5;
    }
  }
  private collapse(): void {
    if (!this.queue.length) return;
    const now = this.queue.filter((q) => q.at <= this.sim.t);
    if (!now.length) return;
    this.queue = this.queue.filter((q) => q.at > this.sim.t);
    for (const q of now) if (this.sim.land.things.stands(q.t.id)) this.sim.wreck(q.t, 1e9, false);
  }

  // ---------- how he flies ----------
  fly(f: Foe, dt: number): void {
    const { sim } = this;
    const { me, land } = sim;
    const far = flat(f, me) || 1;
    if (this.leaving) {
      [f.mode, f.sees] = ['calm', false];
      helm(land, f, { x: f.x + ((f.x - me.x) / far) * 90, z: f.z + ((f.z - me.z) / far) * 90 }, 46, 24, null, dt);
      return;
    }
    const on = me.state === 'flying' && !sim.peace && (this.stage !== 1 || flat(me, this) < LEASH);
    if (!on) {
      // Round and round over what he guards
      const a = sim.t * 0.3;
      f.forget = 0;
      helm(land, f, { x: this.x + Math.sin(a) * 34, z: this.z + Math.cos(a) * 34 }, 14, 12, null, dt);
      return;
    }
    // He knows where you are, except in smoke
    if (!sim.oil?.hides) [f.last, f.forget] = [{ x: me.x, z: me.z }, Math.max(f.forget, 8)];
    this.next -= dt;
    if (this.next <= 0) {
      const old = this.perch;
      this.perch = null;
      this.next = 5 + this.r() * 2;
      if (this.stage === 1 && !old) {
        // Between the tanks, where they are in your way. The camera sees further north, so he likes it there
        const l = this.stock.filter((t) => t.make.bang! > 2.5 && land.things.stands(t.id) && flat(t, me) > 22).sort((a, b) => flat(a, me) + (a.z - me.z) * 0.4 - flat(b, me) - (b.z - me.z) * 0.4).slice(0, 3);
        const t = l[(this.r() * l.length) | 0];
        if (t) {
          const a = (this.r() - 0.5) * 2.4;
          this.perch = { x: t.x + Math.sin(a) * 11, z: t.z - Math.cos(a) * 11 };
          this.next = 6 + this.r() * 2;
        }
      }
    }
    const a = sim.t * 0.5 + this.met;
    const to = this.perch ?? { x: f.last.x + Math.sin(a) * 44, z: f.last.z + Math.cos(a) * 44 - (f.sees ? 11 : 0) };
    helm(land, f, to, this.perch ? 32 : f.sees ? 29 : 38, 21, f.last, dt);
    // A handful of rockets now and then. They are slow enough to dodge
    this.salvo -= dt;
    if (this.salvo > 0 || !f.sees || f.sure < 1 || far > 95 || far < 20) return;
    this.salvo = this.stage === 1 ? 7 - this.burnt : 9;
    for (let i = 0; i < 4; i++) {
      const side = (i % 2 ? 1 : -1) * (1.6 + (i >> 1) * 0.5);
      const o = { x: f.x + Math.cos(f.yaw) * side + Math.sin(f.yaw) * 2, y: f.y - 0.4, z: f.z - Math.sin(f.yaw) * side + Math.cos(f.yaw) * 2 };
      const time = far / 72;
      const [dx, dy, dz] = [me.x + me.vx * time * 0.7 + (this.r() - 0.5) * 9 - o.x, me.y - o.y, me.z + me.vz * time * 0.7 + (this.r() - 0.5) * 9 - o.z];
      const d = Math.hypot(dx, dy, dz) || 1;
      sim.shots.push({ ...o, kind: 'shell', mine: false, vx: (dx / d) * 72, vy: (dy / d) * 72, vz: (dz / d) * 72, life: 2, harm: 13, age: 0, from: 'viper' });
      sim.events.push({ k: 'fire', ...o, yaw: f.yaw, what: 'rocket', mine: false });
    }
  }
}
