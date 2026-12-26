// The launch area's rules: tubes, the wheelbarrow, where things may stand and what goes wrong.
// No drawing in here, so it can all be tested.
import { DOCK, floorAt, groundAt, inShed } from './land';
import { blank, clean, CLASSICS, COLORS, EFFECTS, LAYOUTS, mostShells, sillyName, SLOTS, stars, TAILS, toShell, weigh, WRAPS, type Filling, type Recipe, type Slot } from './recipe';
import { GRAVITY, landing, pathAt, SHELL_DRAG, type ShellDesign, type Vec } from './sim';

/** The most shells the wheelbarrow holds, and how many tubes there are. */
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
  /** The shell inside, or the last one fired from here. null = never loaded. */
  shell: Recipe | null;
  /** Already fired. "Reload" puts the same shell back. */
  spent: boolean;
}
/** Where the spare tubes are stacked. */
export const STACK = { x: 2.7, z: 13 };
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
  if (Math.hypot(STACK.x - x, STACK.z - z) < 1.3) return 'Too close to the stack';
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
      if (!t || typeof t !== 'object') continue;
      const shell = clean(t.shell);
      if (!real(t.x) || !real(t.z) || !real(t.yaw)) continue;
      if (inShed(t.x, t.z, 0.8) || floorAt(t.x, t.z) === null) continue;
      const lean = real(t.lean) && LEANS[t.lean] ? t.lean : 2;
      yard.tubes.push({ x: t.x, z: t.z, yaw: t.yaw, lean, shell, spent: !!shell && t.spent === true });
    }
  }
  return yard;
}

// ---------- random shells ----------
/**
 * A made-up shell. A good one always opens high in the sky, whatever is in it.
 * With `chaos` anything goes, including duds and shells that land in the lake.
 */
export function randomShell(id: string, chaos: boolean, rnd: () => number = Math.random): Recipe {
  const pick = <V>(list: readonly V[]) => list[Math.floor(rnd() * list.length)];
  const between = (lo: number, hi: number, step: number) => Math.min(hi, lo + Math.floor(rnd() * ((hi - lo) / step + 1)) * step);
  for (let tries = 0; ; tries++) {
    const colors = COLORS.map((_, i) => i).sort(() => rnd() - 0.5);
    const filling = (slot: Slot): Filling => {
      const shells = rnd() < (slot === 'outer' ? 0.12 : 0.28);
      return stars(colors.pop()!, {
        kind: shells ? 'shells' : 'stars',
        to: rnd() < 0.45 ? colors[0] : -1,
        trail: between(0, 3, 1),
        burn: chaos ? between(1, 5, 0.1) : between(1.6, 4.4, 0.1),
        effect: rnd() < 0.5 ? 'plain' : pick(EFFECTS),
        layout: shells || rnd() < 0.4 ? 'sphere' : pick(LAYOUTS),
        size: pick([0, 1, 1, 2]),
        count: between(1, mostShells(slot), 1),
      });
    };
    const r: Recipe = { ...blank(id), name: sillyName(), named: true, wrap: between(0, WRAPS.length - 1, 1), size: pick([0, 1, 1, 2]) };
    r.shape = pick(['ball', 'can']);
    r.tail = pick(TAILS);
    for (const slot of SLOTS) r[slot] = rnd() < (slot === 'outer' && !chaos ? 1 : 0.65) ? filling(slot) : null;
    if (chaos) {
      Object.assign(r, { burst: rnd() < 0.1 ? 0 : between(0.5, 10, 0.5), lift: between(1, 10, 0.5), fuse: between(1, 6, 0.1) });
      return clean(r)!;
    }
    r.burst = between(3, 9, 0.5);
    // Enough powder for its weight, and a timer that runs out at the top
    r.lift = Math.min(10, Math.ceil((57 * Math.sqrt(weigh(r))) / 4.75) / 2 + between(0, 1, 0.5));
    r.fuse = Math.log(1 + (toShell(r).lift * AIM[1] * SHELL_DRAG) / GRAVITY) / SHELL_DRAG;
    const done = clean(r)!;
    const f = forecast(toShell(done));
    if (tries > 50 || (f.when === 'top' && f.height > 45)) return done;
  }
}
