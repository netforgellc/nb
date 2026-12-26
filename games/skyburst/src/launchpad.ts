// The launch area's rules: tubes, the wheelbarrow, where things may stand and what goes wrong.
// No drawing in here, so it can all be tested.
import { DOCK, floorAt, groundAt, inShed } from './land';
import { clean, CLASSICS, weigh, type Recipe } from './recipe';
import { landing, pathAt, SHELL_DRAG, type ShellDesign, type Vec } from './sim';

/** The most pieces the wheelbarrow holds, and the most tubes that can stand outside. */
export const MOST_TUBES = 10;
export const LEANS = [
  { name: 'none', angle: 0 },
  { name: 'slight', angle: 0.25 },
  { name: 'normal', angle: 0.5 },
  { name: 'big', angle: 0.8 },
  { name: 'way too far', angle: 1.15 },
];
/** A tube that has fallen over fires low: the shell skims out and bursts just above the lake. */
export const FALLEN = 1.3;

export interface Spot {
  x: number;
  z: number;
  /** The way it leans. 0 is out over the lake. */
  yaw: number;
  /** Index into LEANS. */
  lean: number;
}
export interface Tube extends Spot {
  shell: Recipe;
  /** Already fired. */
  spent: boolean;
}
export interface Yard {
  barrow: { x: number; z: number; yaw: number; load: Recipe[] };
  tubes: Tube[];
}

export const aimOf = (yaw: number, angle: number): Vec => [
  -Math.sin(yaw) * Math.sin(angle),
  Math.cos(angle),
  -Math.cos(yaw) * Math.sin(angle),
];
const footing = (x: number, z: number) => floorAt(x, z) ?? groundAt(x, z);
/** Where the shell leaves the tube. */
export function mouthOf(x: number, z: number, aim: Vec): Vec {
  return [x + 0.92 * aim[0], footing(x, z) + 0.12 + 0.92 * aim[1], z + 0.92 * aim[2]];
}
/** Where shells come to rest. The dock counts as ground. */
export const landAt = (x: number, z: number) =>
  Math.abs(x - DOCK.x) < DOCK.half && z < DOCK.from && z > DOCK.to ? Math.max(DOCK.y, groundAt(x, z)) : groundAt(x, z);

/** The first tube, already set up when you arrive. The bench's forecast uses it too. */
export const FIRST: Spot = { x: 2.5, z: 8, yaw: 0, lean: 2 };
export const AIM = aimOf(FIRST.yaw, LEANS[FIRST.lean].angle);
export const MOUTH = mouthOf(FIRST.x, FIRST.z, AIM);

/** Leaning too far, or a heavy shell leaning a lot: it falls over as the fuse burns down. */
export const tips = (r: Recipe, lean: number) => lean >= 4 || (lean === 3 && weigh(r) > 1.6);

/** Why a tube can't stand here, or null if it can. */
export function blocked(x: number, z: number, yard: Yard): string | null {
  if (inShed(x, z, 0.8)) return 'Not in the shed!';
  if (floorAt(x, z) === null) return 'Too wet here';
  if (yard.tubes.length >= MOST_TUBES) return `${MOST_TUBES} tubes is plenty`;
  if (yard.tubes.some((t) => Math.hypot(t.x - x, t.z - z) < 1.1)) return 'Too close to another tube';
  if (Math.hypot(yard.barrow.x - x, yard.barrow.z - z) < 1.1) return 'The wheelbarrow is in the way';
  return null;
}

/** How far ahead the wheelbarrow can be. It is pulled in close rather than pushed through a wall. */
export function barrowReach(x: number, z: number, yaw: number): number {
  const here = floorAt(x, z) ?? 0;
  for (let d = 0.5; d <= 1.5; d += 0.1) {
    const y = floorAt(x - Math.sin(yaw) * d, z - Math.cos(yaw) * d);
    if (y === null || Math.abs(y - here) > 0.7) return Math.max(0.5, d - 0.1);
  }
  return 1.5;
}

export interface Forecast {
  /** [distance out from the tube, height], in metres. */
  path: [number, number][];
  /** The same path as points in the world. */
  points: Vec[];
  height: number;
  when: 'rising' | 'top' | 'falling' | 'lake' | 'ground' | 'dud';
}
export function forecast(design: ShellDesign, mouth: Vec = MOUTH, aim: Vec = AIM): Forecast {
  const v = aim.map((a) => a * design.lift) as Vec;
  const lands = landing(mouth, v, design.dud ? 20 : design.fuse, landAt);
  const last = lands?.time ?? design.fuse;
  const points = Array.from({ length: 41 }, (_, i) => pathAt(mouth, v, SHELL_DRAG, last * (i / 40) ** 2)); // closer together near the tube
  const path = points.map((p) => [Math.hypot(p[0] - mouth[0], p[2] - mouth[2]), p[1]] as [number, number]);
  const height = points[40][1];
  const out = { path, points, height };
  if (design.dud) return { ...out, when: 'dud' };
  if (lands) return { ...out, when: lands.wet ? 'lake' : 'ground' };
  const climb = (height - pathAt(mouth, v, SHELL_DRAG, last - 0.1)[1]) / 0.1;
  return { ...out, when: climb > 9 ? 'rising' : climb < -9 ? 'falling' : 'top' };
}

/** The forecast in words, for the bench and for placing. */
export const inWords = (f: Forecast): string => {
  const up = `${Math.round(f.height)} m up`;
  return {
    rising: `Bursts on the way up, ${up}`,
    top: `Bursts at the top, ${up}`,
    falling: `Bursts on the way down, ${up}`,
    lake: 'Lands in the lake before it bursts',
    ground: 'Lands on the shore, then bursts. Run!',
    dud: 'No burst powder. It just falls down again.',
  }[f.when];
};

/** What waits for a first-time visitor: one tube ready to light, and the other classics in the wheelbarrow. */
export const freshYard = (): Yard => ({
  barrow: { x: -0.1, z: 13.7, yaw: -0.5, load: structuredClone(CLASSICS.slice(1)) },
  tubes: [{ ...FIRST, shell: structuredClone(CLASSICS[0]), spent: false }],
});

/** Rebuild a saved yard from data we don't trust. Anything odd is dropped. */
export function cleanYard(raw: unknown): Yard {
  const yard = freshYard();
  if (!raw || typeof raw !== 'object') return yard;
  const { barrow, tubes } = raw as { barrow?: Record<string, unknown>; tubes?: unknown };
  const real = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  if (barrow && typeof barrow === 'object') {
    const { x, z, yaw, load } = barrow;
    if (real(x) && real(z) && real(yaw) && floorAt(x, z) !== null) Object.assign(yard.barrow, { x, z, yaw });
    if (Array.isArray(load)) yard.barrow.load = load.slice(0, MOST_TUBES).flatMap((r) => clean(r) ?? []);
  }
  if (Array.isArray(tubes)) {
    yard.tubes = [];
    for (const t of tubes.slice(0, MOST_TUBES) as (Record<string, unknown> | null)[]) {
      const shell = clean(t?.shell);
      if (!t || !shell || !real(t.x) || !real(t.z) || !real(t.yaw)) continue;
      if (inShed(t.x, t.z, 0.8) || floorAt(t.x, t.z) === null) continue;
      const lean = real(t.lean) && LEANS[t.lean] ? t.lean : 2;
      yard.tubes.push({ x: t.x, z: t.z, yaw: t.yaw, lean, shell, spent: t.spent === true });
    }
  }
  return yard;
}
