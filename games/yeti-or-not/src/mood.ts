// Time of day: the light for each zone, changing with every lap of the mountain.
import * as THREE from 'three';
import { inCave, level } from './mountain';

export interface Mood {
  sun: THREE.Color;
  sunPower: number;
  sky: THREE.Color;
  snow: THREE.Color;
  skyPower: number;
  /** Lamps, windows and the headlamp, and northern lights: 0 to 1. */
  lamps: number;
  aurora: number;
}
const mood = (sun: number, sunPower: number, sky: number, snow: number, skyPower: number, lamps = 0, aurora = 0): Mood => ({
  sun: new THREE.Color(sun), sunPower, sky: new THREE.Color(sky), snow: new THREE.Color(snow), skyPower, lamps, aurora,
});
const M = {
  morning: mood(0xffe0a0, 2.9, 0xc2e2ff, 0xeaf4ff, 2.35),
  noon: mood(0xfff3d6, 2.9, 0xc4e4ff, 0xf2f8ff, 2.35),
  dusk: mood(0xffa65e, 3.0, 0xaab6f6, 0xe2d2f0, 1.95, 0.55),
  cave: mood(0x9fd8ff, 1.3, 0x6aa8f4, 0x4a80d8, 1.9, 0.7),
  night: mood(0xa8c6ff, 1.5, 0x5f86e6, 0x4358b4, 1.65, 1, 1),
  dawn: mood(0xffb49c, 2.8, 0xb4bcff, 0xffdcea, 1.95, 0.35, 0.45),
};
/** One row for each lap, one column for each zone. The cave always has its own light. */
const LAPS: Mood[][] = [
  [M.morning, M.noon, M.morning, M.night],
  [M.dusk, M.night, M.dusk, M.dawn],
  [M.night, M.dusk, M.noon, M.night],
];
export function moodAt(y: number): Mood {
  if (inCave(y)) return M.cave;
  const n = level(y);
  return LAPS[Math.floor(n / 4) % LAPS.length][n % 4];
}
export const copyMood = (m: Mood): Mood => ({ ...m, sun: m.sun.clone(), sky: m.sky.clone(), snow: m.snow.clone() });
/** Moves the light `k` of the way towards another. */
export function drift(a: Mood, b: Mood, k: number): void {
  for (const c of ['sun', 'sky', 'snow'] as const) a[c].lerp(b[c], k);
  for (const n of ['sunPower', 'skyPower', 'lamps', 'aurora'] as const) a[n] += (b[n] - a[n]) * k;
}
