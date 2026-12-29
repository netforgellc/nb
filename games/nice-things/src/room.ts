// The rooms: what stands where. Metres; x to the right, z towards the camera, y up. The middle of the floor is 0, 0.
export const SHELF_H = 2.1;
export const SHELF_L = 2.4;
export const SHELF_D = 0.5;
export const BOARDS = [0.15, 0.65, 1.15, 1.65];
export const TABLE_H = 0.85;
/** High shelves start here, out of reach of everything but a toss. */
export const HIGH_Y = 2.7;

export const KINDS = ['cup', 'plate', 'bowl', 'teapot', 'vase', 'jug', 'swan', 'piggy', 'cakestand', 'platter', 'tureen', 'bigpot', 'urn', 'bust', 'poodle', 'floorvase', 'teaset', 'caddy', 'samovar', 'cake', 'flamingo', 'chair', 'stool'] as const;
export type Kind = (typeof KINDS)[number];
/** The big showpieces. */
export const GRAND: ReadonlySet<Kind> = new Set<Kind>(['platter', 'tureen', 'bigpot', 'urn', 'bust', 'poodle', 'floorvase', 'samovar', 'cake', 'flamingo']);
/** Sturdy things to kick, throw and juggle. They never break. */
export const TOUGH: ReadonlySet<Kind> = new Set<Kind>(['stool', 'chair']);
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
  chair: { price: 0, r: 0.25, h: 0.9, bits: 0 },
  stool: { price: 0, r: 0.2, h: 0.4, bits: 0 },
};

export interface ShelfSpot { x: number; z: number; /** Behind the counter, and shorter. */ caged?: boolean; /** Long side along z, so it can tip over sideways. */ free: boolean }
export interface Room {
  id: 'front' | 'tea';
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
  /** What fills the shelves: each kind up to its share, counted from 0 to 1. */
  mix: [kind: Kind, upTo: number][];
  high: Kind[];
  /** What is on the tables: round the edge by turns, further in, and in the middle. */
  big: { edge: [Kind, Kind]; inner: Kind[]; middle: Kind[] };
  small: { edge: [Kind, Kind]; middle: Kind[] };
  /** The window the owner looks in through: middle and size. */
  window: { x: number; y: number; w: number; h: number };
  /** The secret of this room. A ladder on rails, at one end of the high shelves on the back wall, or a ceiling fan. */
  ladder?: { x: number; z: number; r: number; to: number; h: number };
  fan?: { x: number; y: number; z: number; r: number };
  /** The combo for the first star, and what the second one asks for. */
  combo: number;
  feat: string;
}

export const FRONT: Room = {
  id: 'front', name: 'Front shop', w: 8, d: 5.5,
  start: { x: -3.6, z: 3.1, a: 0 },
  tower: { x: 0.4, z: -1.2, r: 0.85, h: 3.9, base: 0.36 },
  tiers: [
    [1, 0, 'tureen', 0.36, 1.25], [7, 0.7, 'cup', 0.36, 1.2],
    [1, 0, 'platter', 1.13, 1.15], [1, 0, 'bigpot', 1.2, 0.95], [6, 0.37, 'cup', 1.2, 0.95],
    [1, 0, 'platter', 1.82, 1.75], [9, 0.56, 'teapot', 1.89, 1], [3, 0.2, 'bowl', 1.89, 1.6],
    [1, 0, 'platter', 2.24, 2.35], [12, 0.8, 'bowl', 2.33, 1.15], [1, 0, 'tureen', 2.33, 0.85], [7, 0.5, 'cup', 2.33, 1.05],
    [1, 0, 'platter', 2.87, 1.15], [1, 0, 'urn', 2.93, 0.95], [6, 0.36, 'cup', 2.93, 1],
    [1, 0, 'platter', 3.67, 1], [5, 0.29, 'cup', 3.73, 0.95], [1, 0, 'teapot', 3.73, 1.6],
  ],
  tables: [
    { x: -3.4, z: 0.9, r: 0.9 }, { x: 6.2, z: 0.1, r: 0.9 }, { x: 3, z: 0, r: 0.75 },
    ...[[-7.3, 4.8], [-5.7, 4.8], [-1.7, 4.9], [-7.3, 2.6], [-5.4, 1.4], [-1.3, 0.7], [1.9, -3.1], [0.4, -3.7], [-6.9, 0.2], [7.5, 1.7]].map(([x, z]) => ({ x: x!, z: z!, r: 0.36 })),
  ],
  counters: [{ x: 5.9, z: -2.7, hw: 2.1, hd: 0.3, h: 1 }, { x: 4.0, z: -4.1, hw: 0.2, hd: 1.4, h: 1 }],
  highs: [
    { x: -2.3, y: 2.7, z: -5.25, len: 10.4, alongX: true },
    { x: -2.3, y: 3.3, z: -5.25, len: 10.4, alongX: true },
    { x: -7.75, y: 2.7, z: 0.4, len: 7, alongX: false },
  ],
  shelves: [
    ...[0.9, 2.3, 3.7, 5.1, 6.5].map((x) => ({ x, z: 3, free: true })),
    ...[-6.2, -4.8, -3.4, -2].map((x) => ({ x, z: -2.3, free: true })),
    ...[-6.4, -3.9, -1.4].map((x) => ({ x, z: -5.2, free: false })),
    ...[5.2, 6.8].map((x) => ({ x, z: -5.2, free: false, caged: true })),
  ],
  floor: [['poodle', 4.3, -1.8], ['poodle', 7.5, -1.8], ['floorvase', -7.45, -4.1], ['floorvase', 7.45, 3.2], ['floorvase', -4.5, 4.95]],
  sturdy: [[-4.6, 3.9], [-1.6, 2], [-0.4, 4.4], [1.8, 1.3], [4.5, -0.9], [4.5, 0.9], [-7.3, 1.4], [-1.2, -3.9], [1.5, -4.2], [7.5, 4.9], [-4.2, -3.9], [-0.9, -0.2]].map(([x, z]) => ['stool', x!, z!]),
  mix: [['cup', 0.25], ['plate', 0.46], ['bowl', 0.6], ['teapot', 0.72], ['vase', 0.8], ['jug', 0.89], ['piggy', 0.95], ['swan', 1]],
  high: ['vase', 'teapot', 'jug', 'swan'],
  big: { edge: ['plate', 'cup'], inner: ['plate', 'cup'], middle: ['bigpot', 'cakestand', 'tureen'] },
  small: { edge: ['bowl', 'cup'], middle: ['urn', 'bust', 'cakestand'] },
  window: { x: 5.9, y: 3.05, w: 2.3, h: 1.5 },
  ladder: { x: 3.15, z: -4.7, r: 0.28, to: -7.3, h: 3.7 },
  combo: 200,
  feat: 'Bring the tower down with a flying stool',
};

/** Tables with cloths that hang low. More than twice the floor of the front shop, with wide lanes to swing a table through. */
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
  feat: 'Pull a table into the tower',
};
export const ROOMS: Record<Room['id'], Room> = { front: FRONT, tea: TEA };
