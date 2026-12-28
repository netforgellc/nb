export interface Spot {
  x: number;
  z: number;
}
export interface Point extends Spot {
  y: number;
}
export const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** The share of the way to a target covered in dt seconds, the same at any frame rate. */
export const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
/** The shortest turn from one heading to another. Headings: 0 is +z (towards the camera), growing towards +x. */
export const turn = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));
export const towards = (from: number, to: number, most: number): number => from + clamp(turn(from, to), -most, most);
export const flat = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);

/** The same numbers every time for the same seed. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (x: number, y: number, s: number): number => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Smooth random hills between -1 and 1. */
export function noise(x: number, y: number, s = 0): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j];
  const [a, b] = [u * u * (3 - 2 * u), v * v * (3 - 2 * v)];
  return mix(mix(hash(i, j, s), hash(i + 1, j, s), a), mix(hash(i, j + 1, s), hash(i + 1, j + 1, s), a), b) * 2 - 1;
}
export const rough = (x: number, y: number, s = 0): number => noise(x, y, s) * 0.6 + noise(x * 2.1, y * 2.1, s + 1) * 0.28 + noise(x * 4.3, y * 4.3, s + 2) * 0.12;

/** Any words or number to a seed. Plain numbers stay what they are. */
export function seedFrom(text: string): number {
  const t = text.trim();
  if (/^\d{1,9}$/.test(t)) return +t;
  let s = 2166136261;
  for (const c of t.toLowerCase()) s = Math.imul(s ^ c.charCodeAt(0), 16777619);
  return (s >>> 0) % 1e9;
}
