// The launch area's rules: tubes, the wheelbarrow, where things may stand and what goes wrong.
// No drawing in here, so it can all be tested.
import { DOCK, floorAt, groundAt, inShed } from './land';
import { cleanPiece, isStand, jetHeight, lasts, randomStand, rocketTop, SPARK_DRAG, STANDS, toJets, toRocket, toShots, wobbleOf, type Piece, type PieceType } from './pieces';
import { blank, clean, CLASSICS, COLORS, EFFECTS, LAYOUTS, mostShells, PLAIN, sillyName, SLOTS, stars, TAILS, toShell, weigh, type Filling, type Recipe, type Slot } from './recipe';
import { PAD } from './flyer';
import { flightAt, fly, GRAVITY, landing, pathAt, SHELL_DRAG, type ShellDesign, type Vec } from './sim';

/** The most pieces the wheelbarrow holds. */
export const LOAD = 10;
/** The remote has ten numbers, and a switch between three sets of them. */
export const PER_SET = 10;
export const SETS = ['A', 'B', 'C'];
export const PLACES = PER_SET * SETS.length;
export const setOf = (slot: number) => Math.floor(slot / PER_SET);
/** What it says on the tag: A1 to C10. */
export const slotName = (slot: number) => SETS[setOf(slot)] + ((slot % PER_SET) + 1);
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
  shell: Piece | null;
  /** Already fired. "Reload" puts the same shell back. */
  spent: boolean;
  /** Which button fires it: 0 is A1, 29 is C10. It keeps this for as long as it stands. */
  slot: number;
  /** Counts up with every launch, so the lowest is the one that has been empty longest. */
  fired: number;
}
/** A fountain or candle needs no tube: it stands on its own, and takes a number like a tube does. */
export const standing = (t: Pick<Tube, 'shell'>) => isStand(t.shell);
/** Where the spare tubes are stacked. */
export const STACK = { x: 2.7, z: 13 };
export interface Yard {
  barrow: { x: number; z: number; yaw: number; load: Piece[] };
  tubes: Tube[];
  /** The set the remote is showing. New things join it. */
  set: number;
}
/**
 * The number a new thing gets in the set showing. When all ten are taken, the one that has been empty longest
 * makes way (`gone`). A tube nobody has loaded yet only makes way for something that needs no tube.
 * null = ten things are still waiting to be fired. `busy` ones are still spraying or shooting.
 */
export function roomFor(yard: Yard, needsTube: boolean, busy: Tube[] = []): { slot: number; gone?: Tube } | null {
  const here = yard.tubes.filter((t) => setOf(t.slot) === yard.set);
  for (let i = 0; i < PER_SET; i++) {
    const slot = yard.set * PER_SET + i;
    if (!here.some((t) => t.slot === slot)) return { slot };
  }
  const oldest = (list: Tube[]) => list.reduce<Tube | undefined>((a, b) => (a && a.fired <= b.fired ? a : b), undefined);
  const gone = oldest(here.filter((t) => t.spent && !busy.includes(t))) ?? (needsTube ? undefined : here.find((t) => !t.shell));
  return gone ? { slot: gone.slot, gone } : null;
}

export const aimOf = (yaw: number, angle: number): Vec => [
  -Math.sin(yaw) * Math.sin(angle),
  Math.cos(angle),
  -Math.cos(yaw) * Math.sin(angle),
];
/** Swing an aim to one side, for a cake's fan. */
export function swing(aim: Vec, yaw: number, side: number): Vec {
  const right: Vec = [Math.cos(yaw), 0, -Math.sin(yaw)];
  return aim.map((a, i) => a * Math.cos(side) + right[i] * Math.sin(side)) as Vec;
}
const footing = (x: number, z: number) => floorAt(x, z) ?? groundAt(x, z);
/** Where the shell leaves the tube. */
export function mouthOf(x: number, z: number, aim: Vec, piece: Piece | null = null): Vec {
  const { foot, long } = sizeOf(piece);
  return [x + long * aim[0], footing(x, z) + foot + long * aim[1], z + long * aim[2]];
}
/** How long a piece is, how thick, and how high its foot holds it. Without a piece, or with a shell, it is a tube. */
export function sizeOf(p: Piece | null): { foot: number; long: number; radius: number } {
  if (p?.type === 'fountain') return { foot: 0.06, long: [0.36, 0.46, 0.58][p.size], radius: [0.08, 0.1, 0.12][p.size] };
  if (p?.type === 'cake') return { foot: 0, long: 0.3, radius: 0.25 };
  if (p?.type === 'rocket') return { foot: 0.06, long: 0.72 + 0.035 * p.stick, radius: 0.06 };
  if (p?.type === 'candle') return { foot: 0.06, long: 0.95, radius: 0.055 };
  return { foot: 0.12, long: 0.92, radius: 0.13 };
}
/** Where shells come to rest. The dock counts as ground. */
export const landAt = (x: number, z: number) =>
  Math.abs(x - DOCK.x) < DOCK.half && z < DOCK.from && z > DOCK.to ? Math.max(DOCK.y, groundAt(x, z)) : groundAt(x, z);

/** The first tube, already set up when you arrive. The bench's forecast uses it too. */
export const FIRST: Spot = { x: 2.5, z: 8, yaw: 0, lean: 2 };
export const AIM = aimOf(FIRST.yaw, LEANS[FIRST.lean].angle);
export const MOUTH = mouthOf(FIRST.x, FIRST.z, AIM);

/** Leaning too far, or a heavy shell leaning a lot: it falls over as the fuse burns down. */
export const tips = (r: Piece, lean: number) => lean >= 4 || (r.type === 'shell' && lean === 3 && weigh(r) > 1.6);

/** Why a tube can't stand here, or null if it can. */
export function blocked(x: number, z: number, yard: Yard): string | null {
  if (inShed(x, z, 0.8)) return 'Not in the shed!';
  if (floorAt(x, z) === null) return 'Too wet here';
  if (Math.hypot(STACK.x - x, STACK.z - z) < 1.3) return 'Too close to the stack';
  if (Math.hypot(PAD.x - x, PAD.z - z) < 1.3) return 'That is the landing pad';
  if (yard.tubes.some((t) => Math.hypot(t.x - x, t.z - z) < 1.1)) return 'Too close to the next one';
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

/**
 * Where things go in the wheelbarrow, from its middle. Fountains and candles stand in rows of three at the far
 * end, with the shells right behind them, where they are easiest to look at. Nothing is ever stacked, because a stacked shell hides the one behind it.
 * Shells sit two across, or three across and a bit smaller when there are many.
 */
export function packBarrow(shells: boolean[]): { at: Vec; small: boolean }[] {
  const tall = shells.filter((s) => !s).length;
  const deep = Math.ceil(tall / 3) * 0.2;
  const room = 0.87 - deep;
  const small = shells.length - tall > Math.floor(room / 0.28) * 2;
  const [across, gap] = small ? [3, 0.21] : [2, 0.28];
  let a = 0;
  let b = 0;
  return shells.map((shell) => {
    if (!shell) {
      const i = a++;
      const inRow = Math.min(3, tall - Math.floor(i / 3) * 3);
      return { at: [((i % 3) - (inRow - 1) / 2) * 0.21, 0.57, -0.33 + Math.floor(i / 3) * 0.2], small };
    }
    const i = b++;
    return { at: [((i % across) - (across - 1) / 2) * gap, small ? 0.54 : 0.57, deep - 0.4 + (Math.floor(i / across) + 0.5) * gap], small };
  });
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

/** What any piece will do: a line of text, and points in the world to draw it with. */
export function outlook(p: Piece, mouth: Vec = MOUTH, aim: Vec = AIM): { text: string; points: Vec[]; path: [number, number][]; bad: boolean; wet: boolean } {
  const trace = (points: Vec[]) => ({ points, path: points.map((q) => [Math.hypot(q[0] - mouth[0], q[2] - mouth[2]), q[1]] as [number, number]) });
  if (p.type === 'shell') {
    const f = forecast(toShell(p), mouth, aim);
    return { text: inWords(f), points: f.points, path: f.path, bad: f.when === 'ground', wet: f.when === 'lake' };
  }
  if (p.type === 'rocket') {
    const d = toRocket(p);
    const wobble = wobbleOf(p);
    const f = fly(d, mouth, aim, 4, landAt);
    const last = f.lands?.time ?? f.fuse;
    const points = Array.from({ length: 41 }, (_, i) => flightAt(f, last * (i / 40) ** 2));
    const up = `${Math.round(points[40][1])} m up`;
    const top = rocketTop(p);
    const text =
      wobble > 0.55 ? 'Stick far too short. It could go anywhere!'
      : wobble > 0.12 ? 'Stick too short. It will corkscrew.'
      : d.dud ? 'No burst powder. It just falls down again.'
      : f.lands ? (f.lands.wet ? 'Lands in the lake before it bursts' : 'Lands on the shore, then bursts. Run!')
      : `Bursts ${p.fuse < top - 0.8 ? 'on the way up' : p.fuse > top + 0.8 ? 'on the way down' : 'at the top'}, ${up}`;
    return { text, ...trace(points), bad: wobble > 0.12 || (!!f.lands && !f.lands.wet), wet: !!f.lands?.wet };
  }
  const secs = Math.round(lasts(p));
  if (p.type === 'fountain') {
    const jets = toJets(p);
    const best = jets.reduce((a, b) => (jetHeight(b) > jetHeight(a) ? b : a), jets[0]);
    if (!best) return { text: 'Nothing inside. It will not do much.', ...trace([mouth]), bad: false, wet: false };
    const v = aim.map((a) => a * best.speed) as Vec;
    const points = Array.from({ length: 41 }, (_, i) => pathAt(mouth, v, SPARK_DRAG, (best.life * i) / 40));
    return { text: `Sprays ${Math.round(jetHeight(best))} m high for ${secs} s`, ...trace(points), bad: false, wet: false };
  }
  const shots = toShots(p);
  if (!shots.length) return { text: 'Nothing inside. It will not do much.', ...trace([mouth]), bad: false, wet: false };
  const { design } = shots[0];
  const f = forecast(design, mouth, aim);
  return { text: `${shots.length} ${shots.length === 1 ? 'shot' : 'shots'}, ${Math.round(f.height)} m up, over in ${secs} s`, points: f.points, path: f.path, bad: false, wet: false };
}

/** What waits for a first-time visitor: one tube ready to light, and the other classics in the wheelbarrow. */
export const freshYard = (): Yard => ({
  barrow: { x: -0.1, z: 13.7, yaw: -0.5, load: structuredClone([...CLASSICS.slice(1, 4), STANDS[0], STANDS[2], STANDS[4], STANDS[6]]) },
  tubes: [{ ...FIRST, shell: structuredClone(CLASSICS[0]), spent: false, slot: 0, fired: 0 }],
  set: 0,
});

/** Saves from before there was a landing pad may have something on it. Move that to the edge. */
function offPad(x: number, z: number): { x: number; z: number } {
  const d = Math.hypot(x - PAD.x, z - PAD.z);
  if (d >= 1.3) return { x, z };
  const [dx, dz] = d > 0.01 ? [(x - PAD.x) / d, (z - PAD.z) / d] : [1, 0];
  return { x: PAD.x + dx * 1.3, z: PAD.z + dz * 1.3 };
}
/** Rebuild a saved yard from data we don't trust. Anything odd is dropped. */
export function cleanYard(raw: unknown): Yard {
  const yard = freshYard();
  if (!raw || typeof raw !== 'object') return yard;
  const { barrow, tubes, set } = raw as { barrow?: Record<string, unknown>; tubes?: unknown; set?: unknown };
  if (typeof set === 'number' && SETS[set]) yard.set = set;
  const real = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  if (barrow && typeof barrow === 'object') {
    const { x, z, yaw, load } = barrow;
    if (real(x) && real(z) && real(yaw) && floorAt(x, z) !== null) Object.assign(yard.barrow, { ...offPad(x, z), yaw });
    if (Array.isArray(load)) yard.barrow.load = load.slice(0, LOAD).flatMap((r) => cleanPiece(r) ?? []);
  }
  if (Array.isArray(tubes)) {
    yard.tubes = [];
    for (const t of tubes.slice(0, PLACES) as (Record<string, unknown> | null)[]) {
      if (!t || typeof t !== 'object') continue;
      const shell = cleanPiece(t.shell);
      if (!real(t.x) || !real(t.z) || !real(t.yaw)) continue;
      if (inShed(t.x, t.z, 0.8) || floorAt(t.x, t.z) === null) continue;
      const lean = real(t.lean) && LEANS[t.lean] ? t.lean : 2;
      // Older saves have no numbers, so those get the first free one
      const free = (n: number) => !yard.tubes.some((o) => o.slot === n);
      let slot = Number.isInteger(t.slot) ? (t.slot as number) : -1;
      if (slot < 0 || slot >= PLACES || !free(slot)) for (slot = 0; !free(slot); slot++);
      yard.tubes.push({ ...offPad(t.x, t.z), yaw: t.yaw, lean, shell, spent: !!shell && t.spent === true, slot, fired: real(t.fired) ? t.fired : 0 });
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
    const r: Recipe = { ...blank(id), name: sillyName(), named: true, wrap: between(0, PLAIN - 1, 1), size: pick([0, 1, 1, 2]) };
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
export const randomPiece = (type: PieceType, id: string, chaos: boolean, rnd: () => number = Math.random): Piece =>
  type === 'shell' ? randomShell(id, chaos, rnd) : randomStand(type, id, chaos, rnd);

// ---------- the clean-up lever ----------
export interface Tidied {
  tubes: Tube[];
  /** Went back in the wheelbarrow. */
  moved: Piece[];
  /** Did not fit, so they were put away. */
  away: number;
}
export const unfired = (yard: Yard): Tube[] => yard.tubes.filter((t) => t.shell && !t.spent).sort((a, b) => a.slot - b.slot);
/** Clear everything that is set out. What was not fired goes back in the wheelbarrow, as far as it fits. */
export function tidy(yard: Yard): Tidied {
  const { tubes } = yard;
  const left = unfired(yard).map((t) => t.shell!);
  const moved = left.slice(0, Math.max(0, LOAD - yard.barrow.load.length));
  yard.barrow.load.push(...moved);
  yard.tubes = [];
  return { tubes, moved, away: left.length - moved.length };
}
/** Put it all back where it stood, except what has been taken out of the wheelbarrow since. */
export function untidy(yard: Yard, { tubes, moved }: Tidied): void {
  const gone = new Set(moved.filter((p) => !yard.barrow.load.includes(p)));
  yard.barrow.load = yard.barrow.load.filter((p) => !moved.includes(p));
  yard.tubes = tubes.flatMap((t) => (!t.shell || t.spent || !gone.has(t.shell) ? [t] : isStand(t.shell) ? [] : [{ ...t, shell: null }]));
}
