// The mountain: a pure function of its seed. Nothing here knows about drawing.
// x runs across the slope (right on the screen), y runs downhill, both in metres.

export type Kind =
  | 'tree' | 'sapling' | 'rock' // everywhere
  | 'house' | 'fence' | 'lamp' | 'flag' | 'snowman' // village
  | 'hut' | 'block' | 'column' | 'wall' // ice
  | 'spire'; // ridge

export interface Obstacle {
  id: string;
  kind: Kind;
  x: number;
  y: number;
  /** How close you can get before you hit it. */
  r: number;
  /** Half its length, for things that stretch across the slope. */
  half: number;
  /** Jump higher than this to clear it. */
  h: number;
  /** Drawing size and turn. */
  size: number;
  turn: number;
}

/** Radius, height, half length, and whether hitting it only makes you wobble. */
export const KINDS: Record<Kind, { r: number; h: number; half?: number; soft?: true }> = {
  tree: { r: 0.5, h: 3.4 },
  sapling: { r: 0.4, h: 1.0, soft: true },
  rock: { r: 0.8, h: 0.75 },
  house: { r: 2.3, h: 9 },
  fence: { r: 0.2, h: 0.9, half: 1.5 },
  lamp: { r: 0.18, h: 9 },
  flag: { r: 0.15, h: 9, soft: true },
  snowman: { r: 0.5, h: 1.8, soft: true },
  hut: { r: 1.25, h: 2.4 },
  block: { r: 0.8, h: 0.85 },
  column: { r: 0.85, h: 9 },
  wall: { r: 2.2, h: 99 },
  spire: { r: 1.0, h: 9 },
};

/** Something to take off from. `y` is its lip. A drop runs right across the slope. */
export interface Ramp {
  kind: 'kicker' | 'roof' | 'drop';
  x: number;
  y: number;
  half: number;
  length: number;
  /** Height at the lip. */
  rise: number;
}

/** Raise this whenever the mountain or the rules change, so that old challenge links say so. */
export const WORLD = 2;

export const CELL = 40;
/** Length of a zone. They come in this order, then start again, harder. */
export const ZONE = 1800;
export const ZONES = ['Pine forest', 'Ski village', 'Frozen lake', 'Night ridge'] as const;
const [FOREST, VILLAGE, ICE, RIDGE] = [0, 1, 2, 3];
/** How far into the ice zone the lake ends and the cave begins. */
export const CAVE = 760;
/** Half the width of the lane that is always free of obstacles. */
export const CLEAR = 2.4;
const START = 28;

/** Small seeded random number generator (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function mix(...n: number[]): number {
  let h = 2166136261;
  for (const v of n) {
    h = Math.imul(h ^ (v | 0), 16777619);
    h ^= h >>> 13;
  }
  return h >>> 0;
}

/** Counts zones from the top: 0, 1, 2, ... */
export const level = (y: number) => Math.max(0, Math.floor(y / ZONE));
const placeAt = (y: number) => level(y) % 4;
export const inCave = (y: number) => placeAt(y) === ICE && y % ZONE > CAVE;
const ramp01 = (v: number) => Math.max(0, Math.min(1, v));

/** 1 on ice, 0 on snow, with a short stretch between. */
export function ice(y: number): number {
  if (placeAt(y) !== ICE) return 0;
  const into = y % ZONE;
  return ramp01((into - 20) / 12) * ramp01((ZONE - 20 - into) / 12);
}

/** What stands where: how full the run is, how wide it is, and what to pick from, inside and outside it. */
type Mix = [Kind, number][];
const FILL: { run: number; half: number; fade: number; full: number; inside: Mix; outside: Mix }[] = [
  { run: 0.26, half: 17, fade: 18, full: 1, inside: [['tree', 0.62], ['sapling', 0.18], ['rock', 0.2]], outside: [['tree', 1]] },
  { run: 0.2, half: 15, fade: 8, full: 0.75, inside: [['fence', 0.24], ['flag', 0.2], ['snowman', 0.12], ['lamp', 0.12], ['tree', 0.2], ['sapling', 0.12]], outside: [['house', 0.42], ['tree', 0.45], ['lamp', 0.13]] },
  { run: 0.17, half: 20, fade: 10, full: 0.9, inside: [['block', 0.5], ['hut', 0.2], ['snowman', 0.12], ['rock', 0.18]], outside: [['tree', 0.8], ['rock', 0.2]] },
  { run: 0.24, half: 12, fade: 6, full: 0.9, inside: [['rock', 0.42], ['sapling', 0.18], ['spire', 0.24], ['lamp', 0.16]], outside: [['tree', 0.6], ['spire', 0.4]] },
];
const CAVERN = { run: 0.22, half: 15, fade: 2, full: 0.5, inside: [['column', 0.5], ['block', 0.5]] as Mix, outside: [['wall', 1]] as Mix };

/** Height of the swells, how far out the side of the mountain begins, how steep it is, and how common drops are. */
const SHAPE = [
  { roll: 0.75, edge: 23, steep: 0.42, drops: 0.2, fall: [1.1, 0.8] },
  { roll: 0.55, edge: 27, steep: 0.42, drops: 0.18, fall: [1.1, 0.7] },
  { roll: 0, edge: 60, steep: 0, drops: 0, fall: [0, 0] },
  { roll: 0.5, edge: 17, steep: 0.8, drops: 0.6, fall: [2.6, 1.8] },
];

/** Trail signs near the top, in metres down, standing beside the lane. The last is just before the first hunt. */
export const SIGNS = [30, 85, 150, 225, 1090];
export const SIGN_SIDE = 6.4;

function choose(from: Mix, k: number): Kind {
  for (const [kind, share] of from) if ((k -= share) < 0) return kind;
  return from[0][0];
}

export class Mountain {
  private cells = new Map<string, Obstacle[]>();
  private ramps = new Map<number, Ramp | null>();
  private p1: number;
  private p2: number;

  constructor(readonly seed: number) {
    const r = rng(mix(seed, 77));
    this.p1 = r() * 6.28;
    this.p2 = r() * 6.28;
  }

  /** Middle of the ski run. */
  centre(y: number): number {
    return 9 * (Math.sin(y * 0.021 + this.p1) - Math.sin(this.p1));
  }

  /** The lane that is always clear, weaving inside the run. */
  route(y: number): number {
    return this.centre(y) + 5 * (Math.sin(y * 0.047 + this.p2) - Math.sin(this.p2));
  }

  /**
   * Height of the snow. Jumps are measured from the surface, so gentle bumps are only for looks. Before a drop
   * the ground climbs slowly, and at the lip it falls back.
   */
  height(x: number, y: number): number {
    const icy = 1 - 0.85 * ice(y);
    const place = placeAt(y);
    const into = ((y % ZONE) + ZONE) % ZONE;
    const inside = ramp01((into - 10) / 60) * ramp01((ZONE - into - 10) / 60); // flat at the gates and the lodge
    let h = icy * (0.45 * Math.sin(x * 0.11 + 1.3) * Math.sin(y * 0.09) + 0.22 * Math.sin(x * 0.23 + y * 0.17));
    // Long swells, like the back of a real hill
    h += inside * icy * SHAPE[place].roll * (Math.sin(y * 0.052 + x * 0.018 + this.p2) + 0.6 * Math.sin(y * 0.031 - x * 0.03));
    const r = this.ramp(Math.floor(y / CELL));
    if (r?.kind === 'drop' && y <= r.y) {
      const t = ramp01(1 - (r.y - y) / r.length);
      h += r.rise * t * t * (3 - 2 * t);
    }
    // The mountain falls away on both sides.
    h -= inside * Math.max(0, Math.abs(x - this.centre(y)) - SHAPE[place].edge) * SHAPE[place].steep;
    return h;
  }

  /** At most one ramp in each 40 m of slope. */
  ramp(row: number): Ramp | null {
    let r = this.ramps.get(row);
    if (r === undefined) {
      if (this.ramps.size > 300) this.ramps.clear();
      this.ramps.set(row, (r = this.makeRamp(row)));
    }
    return r;
  }

  private makeRamp(row: number): Ramp | null {
    const top = row * CELL;
    const into = ((top % ZONE) + ZONE) % ZONE;
    if (row < 1 || into < CELL || into > ZONE - 2 * CELL) return null; // room for the gates
    const r = rng(mix(this.seed, row, 5));
    const place = placeAt(top);
    if (r() > 0.75) return null;
    const y = top + (0.2 + r() * 0.6) * CELL;
    const x = r() < 0.5 ? this.route(y) : this.centre(y) + (r() - 0.5) * (place === RIDGE ? 16 : 26);
    const kind = r();
    const { drops, fall } = SHAPE[place];
    if (kind < drops && (place === RIDGE || into > 200)) return { kind: 'drop', x: 0, y: top + 30 + 2 * Math.floor(r() * 4), half: 1e9, length: 26, rise: fall[0] + r() * fall[1] };
    if (place === VILLAGE && kind < 0.6) return { kind: 'roof', x, y: Math.max(y, top + 7.5), half: 2.4, length: 6.4, rise: 2.3 };
    return { kind: 'kicker', x, y, half: 1.7, length: 3.4, rise: 1.08 };
  }

  /** How high above the snow a ramp is at a point. */
  onRamp(x: number, y: number): { ramp: Ramp; up: number } | null {
    const r = this.ramp(Math.floor(y / CELL));
    if (!r || r.kind === 'drop' || Math.abs(x - r.x) > r.half || y > r.y + 0.6 || y < r.y - r.length) return null;
    return { ramp: r, up: r.rise * Math.min(1, (y - r.y + r.length) / r.length) ** (r.kind === 'roof' ? 1.25 : 1.55) };
  }

  /** A chairlift crossing overhead, or null. */
  lift(row: number): { y: number; way: 1 | -1 } | null {
    const top = row * CELL;
    const place = placeAt(top);
    const into = top % ZONE;
    if (into < 80 || into > ZONE - 120 || (place !== VILLAGE && place !== FOREST)) return null;
    const r = rng(mix(this.seed, row, 23));
    // Never two close together.
    if (row % 3 || r() > (place === VILLAGE ? 0.6 : 0.22)) return null;
    return { y: top + 20, way: r() < 0.5 ? 1 : -1 };
  }

  cell(cx: number, cy: number): Obstacle[] {
    const key = cx + ',' + cy;
    let list = this.cells.get(key);
    if (!list) {
      if (this.cells.size > 400) this.cells.clear();
      this.cells.set(key, (list = this.build(cx, cy, key)));
    }
    return list;
  }

  private build(cx: number, cy: number, key: string): Obstacle[] {
    const r = rng(mix(this.seed, cx, cy, 11));
    const ramps = [cy - 1, cy, cy + 1].map((n) => this.ramp(n)).filter((n) => n !== null);
    const lift = this.lift(cy);
    const out: Obstacle[] = [];
    const add = (kind: Kind, x: number, y: number, size: number, turn: number) => {
      const k = KINDS[kind];
      const [rad, half] = [k.r * size, (k.half ?? 0) * size];
      if (Math.abs(x - this.route(y)) < CLEAR + 0.4 + rad + half) return;
      if (ramps.some((p) => (p.kind === 'drop' ? Math.abs(y - p.y - 2) < 4 + rad : Math.abs(x - p.x) < p.half + 0.8 + rad + half && y > p.y - p.length - 6.6 && y < p.y + 26))) return;
      if (y < ZONE && SIGNS.some((at) => Math.abs(y - at - 2) < 5 + rad && Math.abs(x - this.route(at) - SIGN_SIDE) < 2.6 + rad)) return;
      if (out.some((o) => Math.hypot(o.x - x, o.y - y) < 2.2 + o.r + o.half + rad + half)) return;
      out.push({ id: key + ':' + out.length, kind, x, y, r: rad, half, h: k.h * size, size, turn });
    };
    // The cave needs unbroken walls, and the ridge a marked edge.
    const top = cy * CELL;
    const place = placeAt(top);
    if (place === ICE || place === RIDGE)
      for (let i = 0; i < 8; i++)
        for (const s of [-1, 1]) {
          const y = top + (i + 0.5) * 5;
          const x = this.centre(y) + s * ((inCave(y) ? 17.5 : 15) + r() * 2);
          const [size, turn, skip] = [0.85 + r() * 0.3, r() * 6.28, r()];
          if (Math.floor(x / CELL) !== cx || (place === ICE ? !inCave(y) : skip < 0.35)) continue;
          add(place === ICE ? 'wall' : 'spire', x, y, size, turn);
        }
    const lap = Math.floor(level(top) / 4);
    for (let i = 0; i < 52; i++) {
      const x = (cx + r()) * CELL;
      const y = (cy + r()) * CELL;
      const chance = r();
      const pick = r();
      const size = 0.8 + r() * 0.4;
      const turn = r() * 6.28;
      if (y < START && Math.abs(x) < 14) continue;
      const into = ((y % ZONE) + ZONE) % ZONE;
      if (y > ZONE / 2 && (into < 14 || into > ZONE - 8) && Math.abs(x - this.route(y)) < 9) continue; // gates
      if (lift && Math.abs(y - lift.y) < 2) continue;
      const f = inCave(y) ? CAVERN : FILL[placeAt(y)];
      const off = Math.abs(x - this.centre(y));
      const run = f.run * (1 + 0.45 * ramp01(into / ZONE) + 0.3 * Math.min(lap, 3));
      if (chance > run + (f.full - run) * ramp01((off - f.half) / f.fade)) continue;
      const kind = choose(off > f.half + f.fade * 0.4 ? f.outside : f.inside, pick);
      if (kind === 'flag') {
        // A pair to ski between
        add('flag', x - 1.7, y, 1, 0);
        add('flag', x + 1.7, y, 1, 1);
        continue;
      }
      const straight = kind === 'house' || kind === 'fence' || kind === 'hut' || kind === 'snowman';
      add(kind, x, y, kind === 'tree' || kind === 'sapling' || kind === 'rock' ? size : 0.9 + (size - 0.8) * 0.5, straight ? (turn - 3.14) * (kind === 'fence' ? 0.03 : 0.1) : turn);
    }
    return out;
  }

  /** Calls `fn` for every obstacle in the cells that touch a square around a point. */
  around(x: number, y: number, reach: number, fn: (o: Obstacle) => void): void {
    for (let cx = Math.floor((x - reach) / CELL); cx <= Math.floor((x + reach) / CELL); cx++)
      for (let cy = Math.floor((y - reach) / CELL); cy <= Math.floor((y + reach) / CELL); cy++)
        for (const o of this.cell(cx, cy)) fn(o);
  }
}

/** Space between a point and the middle line of an obstacle. */
export const apart = (o: Obstacle, x: number, y: number) => Math.hypot(Math.max(0, Math.abs(o.x - x) - o.half), o.y - y);
