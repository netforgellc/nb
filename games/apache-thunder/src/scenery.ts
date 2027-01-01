// Everything that only stands there: walls, houses, crates, trees. What it takes to level each, and what is already gone.
// Rocks can't be broken, and neither can anything at home.
import { clamp, type Point, type Spot } from './util';
import type { Block, Zone } from './zone';

/** What is left: nothing, a heap, the thing itself lying on its side, or a wreck of its own. */
type Rest = 'none' | 'heap' | 'tip' | 'pickup_wreck' | 'lorry_wreck' | 'fuel_wreck' | 'ref_columns_wreck' | 'ref_furnace_wreck' | 'ref_sphere_wreck' | 'oil_tank_wreck' | 'platform_wreck';
export type Stuff = 'adobe' | 'concrete' | 'wood' | 'metal' | 'cloth' | 'leaf';
export interface Make {
  hp: number;
  /** Half width, half depth and height, and where its middle is. */
  w: number;
  d: number;
  tall: number;
  mx?: number;
  mz?: number;
  /** How much of a gun round counts. */
  soft: number;
  /** Shots go on through it. */
  light?: boolean;
  rest: Rest;
  stuff: Stuff;
  /** Goes up with a bang this big, and hurts what is around. */
  bang?: number;
  /** What it is worth at an enemy site, and what it costs you in a town. */
  pay?: number;
  fine?: number;
}
const make = (hp: number, w: number, d: number, tall: number, stuff: Stuff, rest: Rest, more: Partial<Make> = {}): Make => ({ hp, w, d, tall, stuff, rest, soft: 1, ...more });
const plant = (hp: number, w: number, tall: number, rest: Rest): Make => make(hp, w, w, tall, 'leaf', rest, { light: true });
export const MAKES: Record<string, Make> = {
  bush_0: plant(4, 0.8, 0.8, 'none'), bush_1: plant(4, 0.9, 0.8, 'none'),
  palm_0: plant(20, 0.6, 6.4, 'tip'), palm_1: plant(20, 0.6, 7.8, 'tip'), palm_2: plant(18, 0.6, 5.2, 'tip'),
  tree_0: plant(45, 0.8, 7.5, 'tip'), tree_1: plant(55, 0.8, 10.5, 'tip'), reeds: plant(8, 1.6, 2, 'none'),
  pole: make(22, 0.35, 0.35, 8, 'wood', 'tip', { light: true, pay: 5 }),
  lamp_post: make(20, 0.35, 0.35, 6.2, 'metal', 'tip', { light: true, pay: 5 }),
  boulders: make(36, 3.6, 3.6, 3.2, 'adobe', 'none', { pay: 25 }),
  crates: make(24, 1.6, 1.5, 2.4, 'wood', 'none', { mx: 0.65, mz: 0.75, pay: 15 }),
  barrels: make(12, 1.2, 0.8, 1, 'metal', 'none', { mx: 0.25, mz: 0.4, bang: 1.5, pay: 15 }),
  tent: make(16, 2.6, 3.2, 2.7, 'cloth', 'none', { pay: 15 }),
  stall: make(14, 1.8, 1.4, 2.6, 'cloth', 'none', { fine: 25 }),
  sandbags: make(45, 2.7, 1.1, 1, 'adobe', 'none', { mz: 1.5, pay: 5 }),
  barrier: make(60, 1.4, 1.4, 5, 'wood', 'heap', { pay: 25 }),
  wall: make(80, 3.1, 0.45, 3, 'concrete', 'heap', { soft: 0.8, pay: 5 }),
  yard_wall: make(45, 2.5, 0.35, 1.5, 'adobe', 'heap', { fine: 10 }),
  gate: make(110, 5.9, 0.7, 6.5, 'concrete', 'heap', { soft: 0.8, pay: 25 }),
  car: make(26, 1, 2.1, 1.5, 'metal', 'pickup_wreck', { bang: 0.9, fine: 60 }),
  lorry: make(40, 1.3, 3.6, 3.1, 'metal', 'lorry_wreck', { bang: 1.2, pay: 15 }),
  boat: make(40, 1.3, 4.2, 2, 'wood', 'none', { fine: 60 }),
  house_0: make(230, 4.1, 3.3, 3.7, 'adobe', 'heap', { soft: 0.7, fine: 150 }), house_1: make(280, 4.8, 3.7, 5.6, 'adobe', 'heap', { soft: 0.7, fine: 150 }),
  house_2: make(280, 5.8, 4.8, 3.4, 'adobe', 'heap', { soft: 0.7, mx: 0.3, fine: 150 }), house_3: make(200, 3.1, 3, 3.4, 'adobe', 'heap', { soft: 0.7, fine: 150 }),
  hut_0: make(130, 4.1, 3.1, 6, 'wood', 'heap', { fine: 150 }), hut_1: make(160, 5.1, 4.2, 7, 'wood', 'heap', { fine: 150 }),
  hut_2: make(170, 5.8, 4.2, 6, 'wood', 'heap', { fine: 150 }), hut_3: make(110, 3, 2.7, 5.6, 'wood', 'heap', { fine: 150 }),
  barracks: make(130, 6.4, 3.1, 4, 'concrete', 'heap', { soft: 0.5, pay: 60 }),
  containers: make(200, 6.6, 2.5, 4.4, 'metal', 'heap', { soft: 0.5, mx: 3.6, mz: 1.3, pay: 40 }),
  fuel_tank: make(45, 3.3, 3.3, 4.7, 'metal', 'fuel_wreck', { bang: 2.6, pay: 20 }),
  // Your own camp. It can't be broken, like everything at home
  big_tent: make(60, 5.5, 3.1, 3.4, 'cloth', 'none'), camo_net: make(20, 5, 4, 3.5, 'cloth', 'none'), nest: make(120, 2.4, 2.4, 1.2, 'adobe', 'none'), hesco: make(200, 3, 0.6, 1.5, 'adobe', 'none'),
  ammo_rack: make(40, 3.4, 1.3, 1.4, 'metal', 'none'), fuel_bladder: make(40, 4.9, 3, 1, 'cloth', 'none'), antenna: make(30, 0.5, 0.5, 11, 'metal', 'none', { light: true }), generator: make(50, 1.4, 0.8, 1.8, 'metal', 'none'),
  windsock: make(10, 0.3, 0.3, 6, 'metal', 'none', { light: true }), jeep: make(40, 0.9, 1.9, 1.7, 'metal', 'none'), camp_truck: make(50, 1.3, 3.6, 3.1, 'metal', 'none'), aa_base: make(150, 2, 2, 1.3, 'metal', 'none'),
  // The oil fields
  ref_columns: make(700, 8.2, 4.8, 20, 'metal', 'ref_columns_wreck', { soft: 0.5, bang: 3, pay: 150 }), ref_furnace: make(600, 6.8, 4.4, 15, 'metal', 'ref_furnace_wreck', { soft: 0.5, bang: 2.6, pay: 120 }),
  ref_sphere: make(260, 4.5, 4.5, 10.4, 'metal', 'ref_sphere_wreck', { soft: 0.6, bang: 3.4, pay: 100 }), oil_tank: make(220, 8.1, 8.1, 9, 'metal', 'oil_tank_wreck', { soft: 0.6, bang: 3.6, pay: 100 }),
  pipe_rack: make(130, 6, 2, 5.8, 'metal', 'heap', { soft: 0.7, light: true, pay: 20 }), pipeline: make(60, 4, 1.1, 0.6, 'metal', 'none', { bang: 1, light: true }),
  pipe_span: make(70, 4, 1.1, 0.6, 'metal', 'none', { bang: 1.2, light: true }), pipe_stand: make(80, 0.4, 1.3, 0.1, 'concrete', 'none', { light: true }),
  pipe_tower: make(90, 0.9, 1.7, 5, 'metal', 'none', { light: true }), pipe_mouth: make(160, 1.5, 1.6, 0.9, 'concrete', 'heap', { light: true }),
  pipe_y_a: make(90, 2.6, 1.6, 1, 'metal', 'none', { bang: 1.5, light: true }), pipe_y_b: make(90, 2.6, 1.6, 1, 'metal', 'none', { bang: 1.5, light: true }),
  flare_stack: make(220, 1.7, 1.7, 24, 'metal', 'tip', { soft: 0.6, light: true, pay: 40 }), derrick: make(280, 3.6, 3.6, 21, 'metal', 'tip', { soft: 0.6, pay: 60 }),
  pumpjack: make(110, 1.4, 5.4, 6.8, 'metal', 'heap', { soft: 0.7, mz: -0.4, light: true, pay: 30 }), wellhead: make(1e9, 0.6, 0.6, 2.2, 'metal', 'none', { light: true }),
  platform: make(1600, 13.4, 9.9, 10, 'metal', 'platform_wreck', { soft: 0.4, bang: 3, pay: 150 }),
  water_tower: make(130, 2.3, 2.3, 11, 'metal', 'tip', { soft: 0.7, pay: 40, fine: 100 }),
  crane: make(380, 2.8, 4, 17, 'metal', 'tip', { soft: 0.4, pay: 120 }),
  lighthouse: make(520, 3, 3, 18, 'concrete', 'heap', { soft: 0.4, fine: 150 }),
  ruin: make(700, 13.4, 11.4, 5, 'adobe', 'heap', { soft: 0.4 }),
  shipwreck: make(600, 5, 21, 8, 'metal', 'heap', { soft: 0.4, mx: -1.5, mz: 1 }),
  pier: make(150, 1.7, 6, 0.8, 'wood', 'none', { soft: 0.7, fine: 40 }),
  quay: make(520, 6, 4.6, 1, 'concrete', 'none', { soft: 0.3, pay: 60 }),
  // The desert's own people
  nomad_tent: make(18, 5.2, 2.5, 2.3, 'cloth', 'none', { fine: 100 }), rug: make(6, 1.2, 1.8, 0.1, 'cloth', 'none', { light: true }), campfire: make(10, 0.8, 0.8, 0.4, 'adobe', 'none', { light: true }), well: make(160, 1.3, 1.3, 2.1, 'adobe', 'heap', { soft: 0.6, fine: 100 }),
  tomb: make(420, 2.6, 2.6, 4.8, 'adobe', 'heap', { soft: 0.5, fine: 200 }), old_truck: make(70, 1.2, 3.4, 2, 'metal', 'heap', { soft: 0.7 }),
  goat_0: make(4, 0.4, 0.6, 1, 'leaf', 'none', { light: true, fine: 20 }), goat_1: make(4, 0.4, 0.6, 1, 'leaf', 'none', { light: true, fine: 20 }),
  downed: make(90, 3, 6.5, 2.5, 'metal', 'heap', { soft: 0.7, mz: -2.5 }),
};
const SQUARE = 16;
const key = (i: number, j: number) => i * 4096 + j;

export interface Thing extends Point {
  id: number;
  name: string;
  make: Make;
  yaw: number;
  size: number;
  /** Whose it is. */
  owner: 'foe' | 'town' | '';
}
/** What a map is made of never changes, so it is worked out once. */
interface Plan {
  things: Thing[];
  squares: Map<number, Thing[]>;
  /** For each model, the thing at each of its places, or -1. */
  ids: Record<string, Int32Array>;
}
const plans = new WeakMap<Zone['props'], Plan>();
/** A map that is still being made has none. */
const NONE: Zone['props'] = {};
function plan(zone: Zone): Plan {
  const props = zone.props ?? NONE;
  const old = plans.get(props);
  if (old) return old;
  const things: Thing[] = [];
  const squares = new Map<number, Thing[]>();
  const ids: Record<string, Int32Array> = {};
  const within = (p: Spot, s: Zone['sites'][0], more: number) => {
    const [dx, dz, c, q] = [p.x - s.x, p.z - s.z, Math.cos(s.yaw), Math.sin(s.yaw)];
    return Math.abs(dx * c - dz * q) < s.w + more && Math.abs(dx * q + dz * c) < s.d + more;
  };
  for (const [name, at] of Object.entries(props)) {
    const make = MAKES[name];
    if (!make) continue;
    const l = (ids[name] = new Int32Array(at.length / 5).fill(-1));
    for (let i = 0; i < l.length; i++) {
      const [x, y, z, yaw, size] = at.subarray(i * 5, i * 5 + 5);
      const p = { x, z };
      if (zone.sites.some((s) => s.kind === 'home' && within(p, s, 4))) continue;
      const foe = make.pay && zone.sites.some((s) => !['home', 'town', 'crash', 'landmark'].includes(s.kind) && within(p, s, 14));
      const t: Thing = { id: things.length, name, make, x, y, z, yaw, size, owner: foe || name === 'boulders' ? 'foe' : make.fine && make.stuff !== 'leaf' ? 'town' : '' };
      l[i] = t.id;
      things.push(t);
      const m = middle(t);
      const r = Math.hypot(make.w, make.d) * size;
      for (let b = Math.floor((m.z - r) / SQUARE); b <= Math.floor((m.z + r) / SQUARE); b++)
        for (let a = Math.floor((m.x - r) / SQUARE); a <= Math.floor((m.x + r) / SQUARE); a++) {
          const s = squares.get(key(a, b));
          if (s) s.push(t);
          else squares.set(key(a, b), [t]);
        }
    }
  }
  const made = { things, squares, ids };
  plans.set(props, made);
  return made;
}
function middle(t: Thing): Spot {
  const { mx = 0, mz = 0 } = t.make;
  const [c, s] = [Math.cos(t.yaw) * t.size, Math.sin(t.yaw) * t.size];
  return { x: t.x + mx * c + mz * s, z: t.z - mx * s + mz * c };
}
/** Which way something tips over. The same every time, so that it lies there again when a game is opened. */
export const tips = (t: Thing): number => (t.id * 2.399) % 6.283;

export class Scenery {
  readonly things: Thing[];
  readonly ids: Record<string, Int32Array>;
  private squares: Map<number, Thing[]>;
  private hp: Float32Array;
  private gone: Uint8Array;
  /** Solid ones also block sight, until they fall. */
  private blocks = new Map<string, Block>();

  constructor(zone: Zone, blocks: Block[]) {
    ({ things: this.things, squares: this.squares, ids: this.ids } = plan(zone));
    this.hp = Float32Array.from(this.things, (t) => t.make.hp * Math.max(0.6, t.size));
    this.gone = new Uint8Array(this.things.length);
    for (const b of blocks) this.blocks.set(this.spot(b), b);
  }
  private spot(p: Spot): string {
    return `${p.x.toFixed(1)},${p.z.toFixed(1)}`;
  }
  stands(id: number): boolean {
    return !this.gone[id];
  }
  private *around(x: number, z: number, r: number): Generator<Thing> {
    const seen = r > 1 ? new Set<number>() : null;
    for (let j = Math.floor((z - r) / SQUARE); j <= Math.floor((z + r) / SQUARE); j++)
      for (let i = Math.floor((x - r) / SQUARE); i <= Math.floor((x + r) / SQUARE); i++)
        for (const t of this.squares.get(key(i, j)) ?? []) {
          if (this.gone[t.id] || seen?.has(t.id)) continue;
          seen?.add(t.id);
          yield t;
        }
  }
  /** What a straight line runs into, nearest first, with the share of the way there. */
  along(a: Point, b: Point): { t: Thing; at: number }[] {
    const hits: { t: Thing; at: number }[] = [];
    const [mx, mz] = [(a.x + b.x) / 2, (a.z + b.z) / 2];
    for (const t of this.around(mx, mz, Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z)) / 2 + 0.01)) {
      const { make, size, y } = t;
      const top = y + make.tall * size;
      if (Math.min(a.y, b.y) > top) continue;
      const m = middle(t);
      const [c, s] = [Math.cos(t.yaw), Math.sin(t.yaw)];
      const [ax, az, dx, dz] = [a.x - m.x, a.z - m.z, b.x - a.x, b.z - a.z];
      let [from, to] = [0, 1];
      for (const [p, v, lo, hi] of [
        [ax * c - az * s, dx * c - dz * s, -make.w * size, make.w * size],
        [ax * s + az * c, dx * s + dz * c, -make.d * size, make.d * size],
        [a.y, b.y - a.y, y - 0.6, top],
      ]) {
        if (Math.abs(v) < 1e-9) {
          if (p < lo || p > hi) to = -1;
          continue;
        }
        const [u, w] = [(lo - p) / v, (hi - p) / v];
        from = Math.max(from, Math.min(u, w));
        to = Math.min(to, Math.max(u, w));
      }
      if (from <= to) hits.push({ t, at: from });
    }
    return hits.sort((p, q) => p.at - q.at);
  }
  /** How far a spot is from the side of something. */
  private gap(t: Thing, p: Spot): number {
    const m = middle(t);
    const [c, s] = [Math.cos(t.yaw), Math.sin(t.yaw)];
    const [dx, dz] = [p.x - m.x, p.z - m.z];
    return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - t.make.w * t.size), Math.max(0, Math.abs(dx * s + dz * c) - t.make.d * t.size));
  }
  /** Everything within reach of an explosion. */
  near(p: Point, wide: number): { t: Thing; gap: number }[] {
    const l: { t: Thing; gap: number }[] = [];
    for (const t of this.around(p.x, p.z, wide)) {
      const gap = this.gap(t, p);
      if (gap < wide && p.y < t.y + t.make.tall * t.size + 5 && p.y > t.y - 6) l.push({ t, gap });
    }
    return l;
  }
  /** The top of the walls and other firm things here, for what swings into them. */
  top(x: number, z: number): number {
    let y = -99;
    for (const t of this.around(x, z, 0.5)) if (!t.make.light && this.gap(t, { x, z }) < 0.8) y = Math.max(y, t.y + t.make.tall * t.size);
    return y;
  }
  /** Something of the enemy's to shoot at in a direction, when nobody is there to shoot at. */
  pick(from: Point, way: number): Thing | null {
    let [best, found]: [number, Thing | null] = [0.16, null];
    for (const t of this.around(from.x, from.z, 95)) {
      if (t.make.light || t.owner !== 'foe') continue;
      const m = middle(t);
      const far = Math.hypot(m.x - from.x, m.z - from.z);
      if (far < 10 || far > 95) continue;
      const off = Math.abs(Math.atan2(Math.sin(Math.atan2(m.x - from.x, m.z - from.z) - way), Math.cos(Math.atan2(m.x - from.x, m.z - from.z) - way))) + far / 900;
      if (off < best) [best, found] = [off, t];
    }
    return found;
  }
  aim(t: Thing): Point {
    return { ...middle(t), y: t.y + t.make.tall * t.size * 0.45 };
  }
  /** True when this was the end of it. */
  harm(t: Thing, n: number): boolean {
    if (this.gone[t.id]) return false;
    this.hp[t.id] -= n;
    if (this.hp[t.id] > 0) return false;
    this.fell(t);
    return true;
  }
  private fell(t: Thing): void {
    this.gone[t.id] = 1;
    const b = this.blocks.get(this.spot(t));
    if (b) b.top = t.name === 'quay' ? -9 : t.y + (t.make.rest === 'heap' ? Math.min(1.2, t.make.tall * 0.2) : 0);
  }

  // ---------- the saved game ----------
  /** What is gone, as the steps from one number to the next, 0 to z. */
  store(): string {
    const l: string[] = [];
    let last = -1;
    this.gone.forEach((g, i) => {
      if (!g) return;
      l.push((i - last).toString(36));
      last = i;
    });
    return l.join(' ');
  }
  restore(text: string): void {
    let at = -1;
    for (const w of text ? text.split(' ') : []) {
      const n = parseInt(w, 36);
      if (!(n > 0)) return;
      at += n;
      const t = this.things[at];
      if (!t) return;
      if (!this.gone[at]) this.fell(t);
    }
  }
  get lost(): number {
    return this.gone.reduce((a, g) => a + g, 0);
  }
  /** How big a heap it leaves: across, up and deep, for a heap of about 9.8 by 3 by 7.1 meters. */
  static heap(t: Thing): [number, number, number] {
    const { w, d, tall } = t.make;
    return [((w * 2) / 9.4) * t.size, clamp(tall * 0.09, 0.22, 1.1) * t.size, Math.max(0.14, (d * 2) / 6.8) * t.size];
  }
  static middle = middle;
}
