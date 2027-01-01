// The rooms: what stands where. Metres; x to the right, z towards the camera, y up. The middle of the floor is 0, 0.
export const SHELF_H = 2.1;
export const SHELF_L = 2.4;
export const SHELF_D = 0.5;
export const BOARDS = [0.15, 0.65, 1.15, 1.65];
export const TABLE_H = 0.85;
/** High shelves start here, out of reach of everything but a toss. */
export const HIGH_Y = 2.7;

export const KINDS = ['cup', 'plate', 'bowl', 'teapot', 'vase', 'jug', 'swan', 'piggy', 'cakestand', 'platter', 'tureen', 'bigpot', 'urn', 'bust', 'poodle', 'floorvase', 'teaset', 'caddy', 'samovar', 'cake', 'flamingo', 'gnome', 'throne', 'bath', 'elephant', 'egg', 'clock', 'lion', 'likeness', 'crate', 'barrel', 'chair', 'stool', 'pot', 'milk', 'can', 'dented', 'cereal', 'jam', 'milk1', 'soda', 'eggs', 'melon', 'orange', 'mints', 'tuba', 'music', 'bench'] as const;
export type Kind = (typeof KINDS)[number];
/** The big showpieces. */
export const GRAND: ReadonlySet<Kind> = new Set<Kind>(['platter', 'tureen', 'bigpot', 'urn', 'bust', 'poodle', 'floorvase', 'samovar', 'cake', 'flamingo', 'throne', 'bath', 'elephant', 'egg', 'clock', 'lion', 'likeness']);
/** Sturdy things to kick, throw and juggle. They never break. */
export const TOUGH: ReadonlySet<Kind> = new Set<Kind>(['stool', 'chair', 'barrel', 'mints', 'dented', 'tuba', 'music', 'bench']);
/** Only in the square with the bandstand. */
export const BAND: ReadonlySet<Kind> = new Set<Kind>(['tuba', 'music', 'bench']);
/** Only in the grocery store. Cans are never broken, only dented. */
export const GOODS: ReadonlySet<Kind> = new Set<Kind>(['can', 'dented', 'cereal', 'jam', 'milk1', 'soda', 'eggs', 'melon', 'orange', 'mints']);
/** Price in dollars, radius, height, and how many shards it makes. */
export const STUFF: Record<Kind, { price: number; r: number; h: number; bits: number }> = {
  cup: { price: 4, r: 0.11, h: 0.18, bits: 3 },
  plate: { price: 6, r: 0.15, h: 0.3, bits: 4 },
  bowl: { price: 9, r: 0.14, h: 0.16, bits: 4 },
  teapot: { price: 25, r: 0.17, h: 0.3, bits: 6 },
  vase: { price: 40, r: 0.14, h: 0.42, bits: 7 },
  jug: { price: 18, r: 0.13, h: 0.34, bits: 5 },
  swan: { price: 75, r: 0.16, h: 0.33, bits: 6 },
  piggy: { price: 30, r: 0.16, h: 0.25, bits: 6 },
  cakestand: { price: 90, r: 0.3, h: 0.45, bits: 8 },
  bust: { price: 400, r: 0.24, h: 0.62, bits: 12 },
  poodle: { price: 500, r: 0.34, h: 1.15, bits: 18 },
  floorvase: { price: 350, r: 0.32, h: 1.45, bits: 18 },
  platter: { price: 60, r: 0.42, h: 0.07, bits: 10 },
  tureen: { price: 180, r: 0.42, h: 0.6, bits: 14 },
  bigpot: { price: 250, r: 0.4, h: 0.62, bits: 14 },
  urn: { price: 220, r: 0.26, h: 0.78, bits: 12 },
  teaset: { price: 12, r: 0.16, h: 0.21, bits: 5 },
  caddy: { price: 35, r: 0.12, h: 0.32, bits: 6 },
  samovar: { price: 320, r: 0.28, h: 0.75, bits: 14 },
  cake: { price: 280, r: 0.33, h: 0.56, bits: 14 },
  flamingo: { price: 600, r: 0.32, h: 1.55, bits: 16 },
  gnome: { price: 28, r: 0.13, h: 0.38, bits: 6 },
  throne: { price: 260, r: 0.3, h: 0.8, bits: 14 },
  bath: { price: 700, r: 0.55, h: 0.7, bits: 20 },
  elephant: { price: 900, r: 0.48, h: 1.35, bits: 20 },
  egg: { price: 1200, r: 0.2, h: 0.62, bits: 10 },
  clock: { price: 800, r: 0.24, h: 0.6, bits: 12 },
  lion: { price: 950, r: 0.28, h: 0.66, bits: 14 },
  likeness: { price: 2500, r: 0.33, h: 0.72, bits: 16 },
  crate: { price: 40, r: 0.4, h: 0.76, bits: 3 },
  barrel: { price: 0, r: 0.29, h: 0.72, bits: 0 },
  chair: { price: 0, r: 0.25, h: 0.9, bits: 0 },
  stool: { price: 0, r: 0.2, h: 0.4, bits: 0 },
  // Out in the street. Nobody charges for these.
  pot: { price: 0, r: 0.24, h: 0.6, bits: 8 },
  milk: { price: 0, r: 0.3, h: 0.46, bits: 10 },
  can: { price: 18, r: 0.1, h: 0.23, bits: 0 },
  dented: { price: 0, r: 0.1, h: 0.23, bits: 0 },
  cereal: { price: 24, r: 0.13, h: 0.38, bits: 6 },
  jam: { price: 32, r: 0.1, h: 0.2, bits: 5 },
  milk1: { price: 22, r: 0.1, h: 0.36, bits: 5 },
  soda: { price: 28, r: 0.085, h: 0.36, bits: 4 },
  eggs: { price: 45, r: 0.17, h: 0.13, bits: 6 },
  melon: { price: 90, r: 0.21, h: 0.42, bits: 10 },
  orange: { price: 9, r: 0.09, h: 0.18, bits: 3 },
  mints: { price: 0, r: 0.16, h: 0.36, bits: 0 },
  tuba: { price: 0, r: 0.32, h: 1.05, bits: 0 },
  music: { price: 0, r: 0.18, h: 1.05, bits: 0 },
  bench: { price: 0, r: 0.6, h: 0.9, bits: 0 },
};

export interface ShelfSpot { x: number; z: number; /** Behind the counter, and shorter. */ caged?: boolean; /** Long side along z, so it can tip over sideways. */ free: boolean }
export interface Room {
  id: 'front' | 'tea' | 'store' | 'hall' | 'yard' | 'street' | 'square' | 'grocery';
  name: string;
  /** Half the width and half the depth. */
  w: number; d: number;
  start: { x: number; z: number; a: number };
  tower: { x: number; z: number; r: number; h: number; base: number };
  /** The tower from the foot up: how many, how far from the middle, what, at which height, and what size. It goes wide and narrow in turns, so that it reads as a stack. */
  tiers: [n: number, r: number, kind: Kind, y: number, size: number][];
  /** Round tables, and small stands with a few pieces each. r is the radius of the top. Some have a loose cloth that can be caught. */
  tables: { x: number; z: number; r: number; cloth?: boolean }[];
  /** Solid boxes: x, z, half width, half depth, height. Together they close off the corner that only kicks and throws reach. */
  counters: { x: number; z: number; hw: number; hd: number; h: number }[];
  /** High shelves: along x at the back, along z at the left. */
  highs: { x: number; y: number; z: number; len: number; alongX: boolean }[];
  shelves: ShelfSpot[];
  /** Too big for any shelf: they stand on the floor. */
  floor: [kind: Kind, x: number, z: number][];
  /** Stools and chairs. The angle is where a chair faces. */
  sturdy: [kind: Kind, x: number, z: number, face?: number][];
  /** Stacks of crates, and how many are in each. */
  stacks?: [x: number, z: number, n: number][];
  /** What fills the shelves: each kind up to its share, counted from 0 to 1. */
  mix: [kind: Kind, upTo: number][];
  high: Kind[];
  /** What is on the tables: round the edge by turns, further in, and in the middle. */
  big: { edge: [Kind, Kind]; inner: Kind[]; middle: Kind[] };
  small: { /** Left out: one treasure to a stand. */ edge?: [Kind, Kind]; middle: Kind[] };
  /** The window the owner looks in through: middle and size. */
  window: { x: number; y: number; w: number; h: number };
  /** The secret of this room. A ladder on rails, at one end of the high shelves on the back wall, or a ceiling fan. */
  ladder?: { x: number; z: number; r: number; to: number; h: number };
  fan?: { x: number; y: number; z: number; r: number };
  /** Or a conveyor belt along the back wall that ends at x, with a lever beside it. */
  belt?: { x: number; z: number; len: number; h: number; lever: { x: number; z: number } };
  /** A parked forklift, and where it points. */
  lift?: { x: number; z: number; a: number };
  /** A stage against the back wall, with a ramp at each end. Middle, half sizes, height, and how long a ramp is. */
  stage?: { x: number; z: number; hw: number; hd: number; h: number; ramp: number };
  /** The gong on the stage: its disc hangs at height y. */
  gong?: { x: number; y: number; z: number; r: number };
  /** Endless deliveries: the gate in the back wall they come through, and the bell beside it. There is no tower. */
  yard?: { gate: { x: number; hw: number }; bell: { x: number; z: number } };
  /** Shopping carts: where they stand and which way they point. */
  carts?: [x: number, z: number, a: number][];
  /** The street in front of the shops: see street.ts. */
  street?: boolean;
  /** The combo for the first star, and what the second one asks for. */
  combo: number;
  feat: string;
  /** What to look for when the tower is ready, and the hint about this room's trick. */
  need: string;
  hint?: string;
}

export const FRONT: Room = {
  id: 'front', name: 'Front shop', w: 10, d: 6.5,
  start: { x: -4.4, z: 3.8, a: 0 },
  tower: { x: 0.6, z: -1.2, r: 0.85, h: 3.9, base: 0.36 },
  tiers: [
    [1, 0, 'tureen', 0.36, 1.25], [7, 0.7, 'cup', 0.36, 1.2],
    [1, 0, 'platter', 1.13, 1.15], [1, 0, 'bigpot', 1.2, 0.95], [6, 0.37, 'cup', 1.2, 0.95],
    [1, 0, 'platter', 1.82, 1.75], [9, 0.56, 'teapot', 1.89, 1], [3, 0.2, 'bowl', 1.89, 1.6],
    [1, 0, 'platter', 2.24, 2.35], [12, 0.8, 'bowl', 2.33, 1.15], [1, 0, 'tureen', 2.33, 0.85], [7, 0.5, 'cup', 2.33, 1.05],
    [1, 0, 'platter', 2.87, 1.15], [1, 0, 'urn', 2.93, 0.95], [6, 0.36, 'cup', 2.93, 1],
    [1, 0, 'platter', 3.67, 1], [5, 0.29, 'cup', 3.73, 0.95], [1, 0, 'teapot', 3.73, 1.6],
  ],
  tables: [
    { x: -4.4, z: 0.8, r: 0.9 }, { x: 7.8, z: 0.1, r: 0.9 }, { x: 3.9, z: 0.1, r: 0.75 },
    ...[[-9.2, 5.8], [-7.1, 5.7], [-2.2, 5.8], [-9.2, 3.3], [-6.9, 1.6], [-1.7, 0.9], [2.5, -3.7], [0.5, -4.7], [-8.8, 0.1], [9.4, 1.9], [5.2, 5.9], [9.3, 5.9]].map(([x, z]) => ({ x: x!, z: z!, r: 0.36 })),
  ],
  counters: [{ x: 7.6, z: -3.3, hw: 2.4, hd: 0.3, h: 1 }, { x: 5.4, z: -5.05, hw: 0.2, hd: 1.45, h: 1 }],
  highs: [
    { x: -3.1, y: 2.7, z: -6.25, len: 13, alongX: true },
    { x: -3.1, y: 3.3, z: -6.25, len: 13, alongX: true },
    { x: -9.75, y: 2.7, z: 0.3, len: 8.8, alongX: false },
  ],
  shelves: [
    ...[0.2, 1.7, 3.2, 4.7, 6.2, 7.7].map((x) => ({ x, z: 3.7, free: true })),
    ...[-8, -6.5, -5, -3.5].map((x) => ({ x, z: -2.6, free: true })),
    ...[-8.4, -5.7, -3, -0.3].map((x) => ({ x, z: -6.2, free: false })),
    ...[6.8, 8.6].map((x) => ({ x, z: -6.2, free: false, caged: true })),
  ],
  floor: [['poodle', 5.6, -2.2], ['poodle', 9.4, -2.2], ['floorvase', -9.4, -4.9], ['floorvase', 9.4, 3.6], ['floorvase', -5.2, 5.9]],
  sturdy: [[-5.8, 4.7], [-2, 2.4], [-0.6, 5.4], [2.3, 1.6], [5.8, -0.8], [5.8, 1.2], [-9.2, 1.6], [-1.5, -4.7], [2, -5], [9.3, 4.7], [-5.3, -4.7], [-1.1, -0.4]].map(([x, z]) => ['stool', x!, z!]),
  mix: [['cup', 0.25], ['plate', 0.46], ['bowl', 0.6], ['teapot', 0.72], ['vase', 0.8], ['jug', 0.89], ['piggy', 0.95], ['swan', 1]],
  high: ['vase', 'teapot', 'jug', 'swan'],
  big: { edge: ['plate', 'cup'], inner: ['plate', 'cup'], middle: ['bigpot', 'cakestand', 'tureen'] },
  small: { edge: ['bowl', 'cup'], middle: ['urn', 'bust', 'cakestand'] },
  window: { x: 7.4, y: 3.05, w: 2.3, h: 1.5 },
  ladder: { x: 4.2, z: -5.7, r: 0.28, to: -9.2, h: 3.7 },
  combo: 250,
  feat: 'Bring the tower down with a flying stool',
  need: 'a stool',
};

/** Tables with cloths that hang low. Wide lanes to swing a table through. */
const LAID: [x: number, z: number][] = [[-6.8, 4.2], [-3.3, 4.5], [0.3, 4.2], [3.9, 4.6], [7.6, 4.5], [-9.6, 0.7], [-5.3, 0.9], [3.7, 0.9], [-7.6, -3], [-3.8, -3], [3.3, -3.6]];
export const TEA: Room = {
  id: 'tea', name: 'Tea room', w: 12, d: 7,
  start: { x: -10.2, z: 4.2, a: 0 },
  tower: { x: 0, z: -0.8, r: 1, h: 4.5, base: 0.36 },
  tiers: [
    [1, 0, 'tureen', 0.36, 1.3], [8, 0.76, 'teaset', 0.36, 1.1],
    [1, 0, 'platter', 1.14, 1.8], [1, 0, 'cakestand', 1.26, 1.35], [9, 0.58, 'teaset', 1.26, 1],
    [1, 0, 'platter', 1.88, 2.6], [1, 0, 'samovar', 2.06, 0.8], [5, 0.62, 'cakestand', 2.06, 0.95], [13, 0.98, 'cup', 2.06, 1.05],
    [1, 0, 'platter', 2.66, 1.3], [1, 0, 'cakestand', 2.75, 1.5], [7, 0.46, 'caddy', 2.75, 0.95],
    [1, 0, 'platter', 3.43, 2], [1, 0, 'cake', 3.57, 1.25], [9, 0.7, 'teaset', 3.57, 1.1],
    [1, 0, 'bigpot', 4.27, 0.75],
  ],
  tables: [
    ...LAID.map(([x, z]) => ({ x, z, r: 0.95, cloth: true })),
    ...[[-11.2, 2.7], [-11.1, 6.2], [-5, 6.3], [-1.5, 6.2], [2.1, 6.3], [5.8, 6.3], [11.1, 6.1], [-7.5, -0.9], [-1.5, -4.7], [5.7, -1.7], [1.3, -4.9]].map(([x, z]) => ({ x: x!, z: z!, r: 0.36 })),
  ],
  counters: [{ x: 9.3, z: -3.5, hw: 2.7, hd: 0.3, h: 1 }, { x: 6.8, z: -5.3, hw: 0.2, hd: 1.7, h: 1 }],
  highs: [
    { x: -2.9, y: 2.7, z: -6.75, len: 17.4, alongX: true },
    { x: -2.9, y: 3.3, z: -6.75, len: 17.4, alongX: true },
    { x: -11.75, y: 2.7, z: 0.2, len: 9.4, alongX: false },
  ],
  shelves: [
    ...[6.3, 7.7, 9.1, 10.5].map((x) => ({ x, z: 1.2, free: true })),
    ...[-10.2, -7.5, -4.8, -2.1, 0.6, 4.6].map((x) => ({ x, z: -6.7, free: false })),
    ...[8.4, 10.3].map((x) => ({ x, z: -6.7, free: false, caged: true })),
  ],
  floor: [['flamingo', -11.3, -4.6], ['flamingo', 6.2, -3], ['flamingo', 11.2, 3.6], ['floorvase', -8.9, 6.4], ['floorvase', 11.3, -1.9], ['poodle', 9.7, 6.3], ['samovar', 5.4, 2.8]],
  sturdy: [
    // Two chairs to a table, turned towards it.
    ...LAID.flatMap(([x, z], i) => [0.9, 3.6].map((a): [Kind, number, number, number] => { const q = a + i * 0.7; return ['chair', x + Math.cos(q) * 1.45, z + Math.sin(q) * 1.45, q + Math.PI]; })),
    ['stool', -10.6, -2], ['stool', 1.9, 2.4], ['stool', 5.3, -4.8], ['stool', -1.8, 1.8], ['stool', 9.3, 3.2],
  ],
  mix: [['teaset', 0.3], ['plate', 0.45], ['cup', 0.58], ['caddy', 0.72], ['teapot', 0.85], ['jug', 0.93], ['swan', 0.97], ['bowl', 1]],
  high: ['teapot', 'caddy', 'teaset', 'vase'],
  big: { edge: ['teaset', 'plate'], inner: ['teapot', 'caddy', 'jug'], middle: ['cakestand', 'cake', 'samovar', 'cakestand'] },
  small: { edge: ['teaset', 'cup'], middle: ['cakestand', 'urn', 'cake'] },
  window: { x: 9.3, y: 3.05, w: 2.3, h: 1.5 },
  fan: { x: -7.4, y: 3.35, z: 0.9, r: 1.3 },
  combo: 250,
  feat: 'Sling a table into the tower by its cloth',
  need: 'a tablecloth',
  hint: 'Charge a table with a cloth on it',
};
/** The loading bay behind the tea room. Little is unpacked: most of the china is still in its crates. */
export const STORE: Room = {
  id: 'store', name: 'Warehouse', w: 13, d: 7.5,
  start: { x: -11, z: 4.7, a: 0 },
  tower: { x: 0.8, z: -0.9, r: 1.05, h: 4.6, base: 0.36 },
  tiers: [
    [1, 0, 'crate', 0.36, 1.35], [6, 0.86, 'gnome', 0.36, 1],
    [1, 0, 'platter', 1.39, 1.8], [1, 0, 'tureen', 1.5, 1.35], [8, 0.62, 'bowl', 1.5, 1.2],
    [4, 0.62, 'crate', 2.31, 1.05], [1, 0, 'crate', 2.31, 0.5],
    [5, 0.72, 'tureen', 3.11, 0.8], [1, 0, 'crate', 3.11, 0.95],
    [1, 0, 'platter', 3.84, 2.1], [1, 0, 'throne', 3.98, 1], [8, 0.68, 'gnome', 3.98, 1.05],
  ],
  tables: [
    ...[[-4.4, 1.7], [9.4, 1.6], [4.9, -4.4], [-10.6, -3.6], [-3.6, -4.2]].map(([x, z]) => ({ x: x!, z: z!, r: 0.9 })),
    ...[[-7.8, 1.6], [-1.4, 2.2], [3.2, 1.9], [12.2, -1.2], [-12.4, 6.9], [9.2, 5], [2.4, -4.6], [-8.8, 6.9], [6.7, -1.4]].map(([x, z]) => ({ x: x!, z: z!, r: 0.36 })),
  ],
  counters: [{ x: 10.3, z: -3.9, hw: 2.7, hd: 0.3, h: 1 }, { x: 7.8, z: -5.85, hw: 0.2, hd: 1.65, h: 1 }],
  highs: [
    { x: -3, y: 2.7, z: -7.25, len: 19.4, alongX: true },
    { x: -3, y: 3.3, z: -7.25, len: 19.4, alongX: true },
  ],
  shelves: [
    ...[-3.4, -1.9, -0.4, 1.1, 2.6, 4.1].map((x) => ({ x, z: 4.9, free: true })),
    ...[-9, -7.5, -6].map((x) => ({ x, z: -1.6, free: true })),
    ...[-1.9, 0.7, 3.3, 5.9].map((x) => ({ x, z: -7.2, free: false })),
    ...[9.4, 11.3].map((x) => ({ x, z: -7.2, free: false, caged: true })),
  ],
  floor: [['elephant', -12.3, -0.4], ['elephant', 9, -2.6], ['bath', 6.6, 1], ['bath', -0.4, -4.7], ['throne', 12.4, 1], ['throne', 11.6, 1.2], ['throne', -12.5, 2.2]],
  stacks: [[6.2, 6.2, 3], [7.2, 6.4, 4], [8.2, 6.2, 3], [6.8, 5.2, 2], [11.8, 6.8, 4], [12.5, 5.9, 3], [11.4, 5.8, 2], [4.4, 0.4, 3], [4.7, 1.4, 4], [-5.6, 6.9, 3], [-4.6, 7, 2], [-10.4, 0.6, 3], [-10.2, 1.6, 2], [11.8, 3.4, 3], [-3.3, -1.8, 3], [-2.4, -2.3, 2]],
  sturdy: [[-10.6, 6.5], [-9.4, 2.9], [-5.9, 3], [-2.6, 0.2], [7.7, 3.2], [10.4, 4], [1.2, -5.2], [3.4, -2.4], [-6.6, -4.2], [5.6, -2.8], [1, 2.5], [-0.8, 7]].map(([x, z]) => ['barrel', x!, z!]),
  mix: [['bowl', 0.2], ['cup', 0.38], ['plate', 0.52], ['gnome', 0.68], ['teapot', 0.79], ['jug', 0.88], ['vase', 0.95], ['piggy', 1]],
  high: ['gnome', 'vase', 'teapot', 'jug'],
  big: { edge: ['bowl', 'plate'], inner: ['teapot', 'gnome', 'jug'], middle: ['throne', 'tureen', 'bigpot'] },
  small: { edge: ['cup', 'bowl'], middle: ['tureen', 'urn', 'bust'] },
  window: { x: 10.3, y: 3.05, w: 2.3, h: 1.5 },
  belt: { x: -5.2, z: -6.7, len: 7.6, h: 0.8, lever: { x: -4.75, z: -6.2 } },
  lift: { x: -7.4, z: 4.7, a: 0 },
  combo: 350,
  feat: 'Bring the tower down with the forklift',
  need: 'a forklift',
  hint: 'Charge the forklift',
};
/** Rows of chairs in front of a stage, and everything worth having on a plinth of its own. */
const SEATS: [x: number, z: number][] = [-9.6, -8.8, -8, -7.2, -6.4, 2.4, 3.2, 4, 4.8, 5.6].flatMap((x) => [-2.3, -1.2, -0.1].map((z): [number, number] => [x, z]));
export const HALL: Room = {
  id: 'hall', name: 'Auction hall', w: 14, d: 8,
  start: { x: -12.6, z: 4.9, a: 0 },
  tower: { x: -2, z: 0.7, r: 1.05, h: 4.7, base: 0.36 },
  tiers: [
    [1, 0, 'tureen', 0.36, 1.45], [8, 0.8, 'vase', 0.36, 1.15],
    [1, 0, 'platter', 1.28, 1.9], [1, 0, 'bigpot', 1.41, 1.2], [9, 0.62, 'jug', 1.41, 1.05],
    [1, 0, 'platter', 2.2, 2.6], [1, 0, 'urn', 2.38, 1], [4, 0.72, 'egg', 2.38, 1.05], [12, 1, 'cup', 2.38, 1.1],
    [1, 0, 'platter', 3.16, 1.5], [1, 0, 'floorvase', 3.26, 0.62], [8, 0.5, 'vase', 3.26, 0.95],
    [1, 0, 'platter', 4.16, 1.7], [1, 0, 'likeness', 4.28, 1.1], [7, 0.58, 'cup', 4.28, 1.2],
  ],
  tables: [
    ...[[-11.4, 1.5], [3.1, 2], [11.4, 5.6], [10.2, 0.1]].map(([x, z]) => ({ x: x!, z: z!, r: 0.9 })),
    // On the stage, clear of the way down it.
    ...[[-6, -7.4], [-4.7, -7.4], [0.7, -7.4], [2, -7.4], [-6, -4.7], [2, -4.7]].map(([x, z]) => ({ x: x!, z: z!, r: 0.36 })),
    ...[[-13.2, 2], [-13.1, -1], [-12, -3.6], [-11.4, -0.6], [-10.4, -5], [-4.6, 2.8], [-4.7, -1.4], [0.8, -1.4], [1.2, 2.4], [7.3, -2.2], [7, -4.8], [10.4, -2.2], [12.9, -2.6], [13.2, 0.2], [11.2, 1.6], [13.1, 2.8], [7.7, -0.3], [0.2, 6.9], [-1, 4.4], [-13.1, 7.2]].map(([x, z]) => ({ x: x!, z: z!, r: 0.36 })),
  ],
  counters: [{ x: 11.2, z: -4.3, hw: 2.8, hd: 0.3, h: 1 }, { x: 8.6, z: -6.3, hw: 0.2, hd: 1.7, h: 1 }],
  highs: [
    { x: -11.6, y: 2.7, z: -7.75, len: 4.6, alongX: true },
    { x: -11.6, y: 3.3, z: -7.75, len: 4.6, alongX: true },
    { x: -13.75, y: 2.7, z: 0.4, len: 13, alongX: false },
    { x: -13.75, y: 3.3, z: 0.4, len: 13, alongX: false },
  ],
  shelves: [
    ...[-9.6, -8.1, -6.6, -5.1, -3.6].map((x) => ({ x, z: 4.9, free: true })),
    ...[2, 3.5, 5, 6.5, 8].map((x) => ({ x, z: 5.1, free: true })),
    ...[-9, -7.5, -6, 5.3, 6.8, 8.3].map((x) => ({ x, z: 1.95, free: true })),
    ...[-12.7, -10.3, 6.4].map((x) => ({ x, z: -7.7, free: false })),
    ...[10, 12].map((x) => ({ x, z: -7.7, free: false, caged: true })),
  ],
  floor: [['floorvase', -13.3, -5.6], ['floorvase', 9.6, 3.4], ['poodle', -1, 7.2], ['elephant', 13.2, 7], ['flamingo', 9.4, 7.2], ['samovar', 0.4, 5.4], ['likeness', -11.6, 6.9]],
  sturdy: [...SEATS.map(([x, z]): [Kind, number, number, number] => ['chair', x, z, -Math.PI / 2]), ['stool', -12, 3.6], ['stool', 9.6, -0.9], ['stool', -2.6, 6.6], ['stool', 5.7, 7], ['stool', -7.4, 7]],
  mix: [['plate', 0.2], ['cup', 0.34], ['vase', 0.52], ['teapot', 0.66], ['jug', 0.78], ['swan', 0.9], ['caddy', 1]],
  high: ['vase', 'swan', 'jug', 'teapot'],
  big: { edge: ['plate', 'cup'], inner: ['vase', 'swan', 'teapot'], middle: ['bigpot', 'cakestand', 'samovar', 'tureen'] },
  small: { middle: ['egg', 'lion', 'clock', 'urn', 'likeness', 'egg', 'bust', 'lion', 'clock'] },
  window: { x: 11.2, y: 3.05, w: 2.3, h: 1.5 },
  stage: { x: -2, z: -6, hw: 4.7, hd: 2, h: 0.9, ramp: 2.4 },
  gong: { x: -2, y: 2.15, z: -7.35, r: 0.72 },
  combo: 450,
  feat: 'Bring the tower down with a belly flop',
  need: 'the stage',
  hint: 'Up the ramp, then charge off the stage',
};
/** Behind the building. Everything in it comes through the gate: see yard.ts. */
export const YARD: Room = {
  id: 'yard', name: 'Endless deliveries', w: 12, d: 7.5,
  start: { x: 0, z: 2.6, a: -Math.PI / 2 },
  // There is none. It is only far away, so that nothing ever meets it.
  tower: { x: 0, z: -60, r: 0.01, h: 1, base: 0 }, tiers: [],
  // Furniture is used again for each delivery, so that the yard never holds more than this.
  tables: [...Array.from({ length: 5 }, () => ({ x: 0, z: -60, r: 0.9 })), ...Array.from({ length: 12 }, () => ({ x: 0, z: -60, r: 0.36 }))],
  shelves: Array.from({ length: 10 }, () => ({ x: 0, z: -60, free: true })),
  counters: [], highs: [], floor: [], sturdy: [],
  mix: [['cup', 1]], high: [], big: { edge: ['plate', 'cup'], inner: ['plate', 'cup'], middle: ['bigpot'] }, small: { edge: ['bowl', 'cup'], middle: ['urn'] },
  window: { x: 7.4, y: 3.05, w: 2.3, h: 1.5 },
  yard: { gate: { x: 0, hw: 1.7 }, bell: { x: 3, z: -6.9 } },
  combo: 0, feat: '', need: '',
};
/** A pyramid of soup cans: how many layers, and the size of a can. */
const LAYERS = 9, CAN = 1.9;
/** Around the corner. Hardly any china, and much of it rolls: see grocery.ts. */
export const GROCERY: Room = {
  id: 'grocery', name: 'Fine Foods', w: 13, d: 7.5,
  start: { x: -11, z: 3.6, a: 0 },
  tower: { x: 0.8, z: -0.9, r: 1.5, h: 4.1, base: 0.36 },
  tiers: [
    // Rings of cans, each a bit narrower, and a full layer on top.
    ...Array.from({ length: LAYERS }, (_, k): Room['tiers'][number] => { const r = 1.3 * (1 - k / LAYERS) + 0.02; return [Math.max(1, Math.floor((r * 6.283) / (0.2 * CAN + 0.01))), r, 'can', 0.36 + k * STUFF.can.h * CAN, CAN]; }),
    [1, 0, 'melon', 0.36 + LAYERS * STUFF.can.h * CAN, 1.5],
  ],
  tables: [
    // Fruit stands.
    ...[[-8.4, 1], [-3.9, 3.9], [-3.3, -3.4], [10, 1], [4.6, -4.4], [-0.6, 5.6]].map(([x, z]) => ({ x: x!, z: z!, r: 0.95 })),
    ...[[-12.2, 0.4], [-6.2, 2.6], [-1.5, 2.6], [12.2, -1.2], [9, 4.8], [6.9, -1.6], [-9.6, 6.9], [3.4, 6.9], [12.3, 3.4]].map(([x, z]) => ({ x: x!, z: z!, r: 0.36 })),
  ],
  counters: [{ x: 10.3, z: -3.9, hw: 2.7, hd: 0.3, h: 1 }, { x: 7.8, z: -5.85, hw: 0.2, hd: 1.65, h: 1 }, { x: -12.2, z: -6.7, hw: 0.8, hd: 0.8, h: 1.9 }],
  highs: [{ x: -1.4, y: 2.7, z: -7.25, len: 16.4, alongX: true }, { x: -1.4, y: 3.3, z: -7.25, len: 16.4, alongX: true }],
  shelves: [
    ...[3.2, 4.8, 6.4].flatMap((x) => [1.5, 4].map((z) => ({ x, z, free: true }))),
    ...[-8.2, -6.6, -5].map((x) => ({ x, z: -2.2, free: true })),
    ...[-8, -5.4, -2.8, -0.2, 2.4, 5].map((x) => ({ x, z: -7.2, free: false })),
    ...[9.4, 11.3].map((x) => ({ x, z: -7.2, free: false, caged: true })),
  ],
  floor: [],
  // The mints stand round the soda.
  sturdy: [...[[-10.2, -6.3], [-9.9, -4.9], [-11.2, -4.4], [-12.3, -4], [-10.4, -2.6]].map(([x, z]): [Kind, number, number] => ['mints', x!, z!]), ...[[-5.9, 5.6], [1.9, 3], [8.4, 2.9], [5.6, -2.4], [-1.4, -5], [11.8, 6.6]].map(([x, z]): [Kind, number, number] => ['barrel', x!, z!])],
  mix: [['can', 0.2], ['cereal', 0.42], ['jam', 0.6], ['milk1', 0.76], ['soda', 0.9], ['eggs', 1]],
  high: ['cereal', 'soda', 'jam', 'can'],
  big: { edge: ['orange', 'orange'], inner: ['melon', 'orange'], middle: ['melon'] },
  small: { edge: ['jam', 'eggs'], middle: ['melon', 'milk1', 'soda'] },
  window: { x: 10.3, y: 3.05, w: 2.3, h: 1.5 },
  carts: [[-8.6, 4.4, 0], [-11.6, 6.3, 0], [-10.4, 6.3, 0], [-2.6, 0.6, 0], [8.4, -0.4, 3.1], [11.4, 5.2, 3.1], [1, 4.3, 0]],
  combo: 400,
  feat: 'Ride a shopping cart into the pyramid',
  need: 'a shopping cart',
  hint: 'Charge into a shopping cart to ride it',
};
/** The rooms of the first street, in order, and all there are. */
export type First = 'front' | 'tea' | 'store' | 'hall';
export type Level = First | 'grocery';
export const ROOMS: Record<First, Room> = { front: FRONT, tea: TEA, store: STORE, hall: HALL };
