// What stands where in the test room. Metres; x to the right, z towards the camera, y up.
export const HALF_W = 8;
export const HALF_D = 5.5;
export const SHELF_H = 2.1;
export const SHELF_L = 2.4;
export const SHELF_D = 0.5;
export const BOARDS = [0.15, 0.65, 1.15, 1.65];
export const TOWER = { x: 0.4, z: -1.2, r: 0.85, h: 4.1, base: 0.36 };
/** Round tables, and small stands with a few pieces each. r is the radius of the top. */
export const TABLES = [
  { x: -3.4, z: 0.9, r: 0.9 }, { x: 6.2, z: 0.1, r: 0.9 }, { x: 3, z: 0, r: 0.75 },
  ...[[-7.3, 4.8], [-5.7, 4.8], [-1.7, 4.9], [-7.3, 2.6], [-5.4, 1.4], [-1.3, 0.7], [1.9, -3.1], [0.4, -3.7], [-6.9, 0.2], [7.5, 1.7]].map(([x, z]) => ({ x: x!, z: z!, r: 0.36 })),
];
export const TABLE_H = 0.85;
/** Solid boxes: x, z, half width, half depth, height. Together they close off the corner that only kicks and throws reach. */
export const COUNTERS = [
  { x: 5.9, z: -2.7, hw: 2.1, hd: 0.3, h: 1 },
  { x: 4.0, z: -4.1, hw: 0.2, hd: 1.4, h: 1 },
];
/** High shelves, out of reach of everything but a toss: along x at the back, along z at the left. */
export const HIGH_Y = 2.7;
export const HIGHS = [
  { x: -2.3, y: 2.7, z: -5.25, len: 10.4, alongX: true },
  { x: -2.3, y: 3.3, z: -5.25, len: 10.4, alongX: true },
  { x: -7.75, y: 2.7, z: 0.4, len: 7, alongX: false },
];
/** The ladder on rails, at one end of the high shelves on the back wall. This room's secret. */
export const LADDER = { x: 3.15, z: -4.7, r: 0.28, to: -7.3, h: 3.7 };
/** The window the owner looks in through: middle and size. */
export const WINDOW = { x: 5.9, y: 3.05, w: 2.3, h: 1.5 };
export const START = { x: -3.6, z: 3.1, a: 0 };

export interface ShelfSpot { x: number; z: number; /** Behind the counter, and shorter. */ caged?: boolean; /** Long side along z, so it can tip over sideways. */ free: boolean }
export const SHELVES: ShelfSpot[] = [
  ...[0.9, 2.3, 3.7, 5.1, 6.5].map((x) => ({ x, z: 3, free: true })),
  ...[-6.2, -4.8, -3.4, -2].map((x) => ({ x, z: -2.3, free: true })),
  ...[-6.4, -3.9, -1.4].map((x) => ({ x, z: -5.2, free: false })),
  ...[5.2, 6.8].map((x) => ({ x, z: -5.2, free: false, caged: true })),
];

export const KINDS = ['cup', 'plate', 'bowl', 'teapot', 'vase', 'stool'] as const;
export type Kind = (typeof KINDS)[number];
/** Price in dollars, radius, height, and how many shards it makes. */
export const STUFF: Record<Kind, { price: number; r: number; h: number; bits: number }> = {
  cup: { price: 4, r: 0.11, h: 0.18, bits: 3 },
  plate: { price: 6, r: 0.15, h: 0.3, bits: 4 },
  bowl: { price: 9, r: 0.14, h: 0.16, bits: 4 },
  teapot: { price: 25, r: 0.17, h: 0.3, bits: 6 },
  vase: { price: 40, r: 0.14, h: 0.42, bits: 7 },
  stool: { price: 0, r: 0.2, h: 0.4, bits: 0 },
};
/** Sturdy things to kick and throw. They never break. */
export const STOOLS = [[-4.6, 3.9], [-1.6, 2], [-0.4, 4.4], [1.8, 1.3], [4.5, -0.9], [4.5, 0.9], [-7.3, 1.4], [-1.2, -3.9], [1.5, -4.2], [7.5, 4.9], [-4.2, -3.9], [-0.9, -0.2]];
