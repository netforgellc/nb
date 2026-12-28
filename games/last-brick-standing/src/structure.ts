// Blocks, what rests on what, and what comes down when a support goes. No drawing in here.

export type Kind = 'stone' | 'hard' | 'wood' | 'glass' | 'ice' | 'steel' | 'post' | 'beam' | 'ledge';

export type Power = 'plough' | 'fire' | 'three' | 'blast' | 'magnet';

export interface Block {
  id: number;
  kind: Kind;
  /** Middle of the block, its size and its angle. */
  x: number;
  y: number;
  w: number;
  h: number;
  a: number;
  /** Part of a boss: what it is, which one, and which rib holds it up. */
  part?: 'rib' | 'pane' | 'mirror' | 'sill' | 'leg' | 'mast' | 'jib' | 'truss' | 'shelf' | 'hoist' | 'log' | 'tower' | 'foot' | 'skin' | 'merlon' | 'arch' | 'key' | 'wall' | 'gate' | 'pull' | 'shot' | 'chest' | 'desk' | 'pipe' | 'stile' | 'rime' | 'icicle' | 'hammer' | 'slice' | 'hood' | 'collar' | 'spout' | 'jacket' | 'arm' | 'knee' | 'maul';
  order?: number;
  third?: number;
  /** A power-up hides in it. */
  gift?: Power;
  /** Seconds until it breaks from fire, or from a crack that is on its way. 0 is neither. */
  burn: number;
  crack: number;
  /** Speed and spin, used once it falls. */
  vx: number;
  vy: number;
  va: number;
  hp: number;
  state: 'up' | 'fall' | 'gone';
  /** Part of the wall: it stays where it is until it breaks. Everything else needs holding up. */
  set: boolean;
  /** A color of its own, if it has one. */
  tint?: string;
  /** Seconds it has been falling, and lying still. */
  fell: number;
  still: number;
  /** How much comes down if this goes. Shown as cracks, rust and trembling. */
  carries: number;
  /** Until when it can't be hurt by another falling piece. */
  safe: number;
}

/** A chain from a fixed point down to a block. */
export interface Chain {
  id: number;
  x: number;
  y: number;
  block: Block;
  /** The part of the wall it hangs from. If that breaks, the chain comes down. */
  from?: Block;
  /** Where it is fixed on the block, measured from the block's middle. */
  lx: number;
  ly: number;
  length: number;
  hp: number;
  state: 'up' | 'gone';
  carries: number;
}

export const DENSITY: Record<Kind, number> = { stone: 2.2, hard: 2.6, glass: 1.2, ice: 0.9, steel: 4, wood: 0.9, post: 0.9, beam: 1.2, ledge: 9 };
/** Hits from the ball. Most blocks break at once, so a ball that gets in behind the wall tears through it. */
export const HITS: Record<Kind, number> = { stone: 1, hard: 2, glass: 1, ice: 1, steel: 3, wood: 1, post: 1, beam: 4, ledge: Infinity };
export const massOf = (b: Block) => b.w * b.h * DENSITY[b.kind];

/** How far apart two blocks may be and still count as touching. */
const TOUCH = 0.06;

/** Where one block rests on another: the two ends of the shared edge. */
function restsOn(a: Block, b: Block): [number, number] | null {
  if (Math.abs(a.y - a.h / 2 - (b.y + b.h / 2)) > TOUCH) return null;
  const from = Math.max(a.x - a.w / 2, b.x - b.w / 2),
    to = Math.min(a.x + a.w / 2, b.x + b.w / 2);
  return to - from > 0.02 ? [from, to] : null;
}

/**
 * Which standing blocks have nothing holding them up?
 *
 * Every block starts to fall for one instant. Each touching edge and each chain may push or pull just
 * enough to stop that, but an edge can only push and a chain can only pull. Whatever still moves after
 * that can't be held. This finds blocks that would tip over as well as those with nothing under them.
 *
 * `without` pretends that a block or chain is already gone.
 */
export function unsupported(blocks: Block[], chains: Chain[], without?: Block | Chain): Block[] {
  const up = blocks.filter((b) => b.state === 'up' && b !== without);
  const fixed = (b: Block) => b.set || b.kind === 'ledge';
  const n = up.length;
  const at = new Map(up.map((b, i) => [b, i]));
  const vy = new Float64Array(n),
    va = new Float64Array(n),
    im = new Float64Array(n),
    ii = new Float64Array(n);
  up.forEach((b, i) => {
    if (fixed(b)) return;
    const m = massOf(b);
    vy[i] = -1;
    im[i] = 1 / m;
    ii[i] = 12 / (m * (b.w * b.w + b.h * b.h));
  });
  // Upper block, lower block (or -1 for the ceiling), and how far from each middle they touch
  const joints: { a: number; b: number; ra: number; rb: number; k: number; push: number }[] = [];
  const join = (a: number, b: number, x: number) => {
    const ra = x - up[a].x,
      rb = b < 0 ? 0 : x - up[b].x;
    const k = im[a] + ii[a] * ra * ra + (b < 0 ? 0 : im[b] + ii[b] * rb * rb);
    if (k > 0) joints.push({ a, b, ra, rb, k, push: 0 });
  };
  for (let i = 0; i < n; i++) {
    if (fixed(up[i])) continue;
    for (let j = 0; j < n; j++) {
      const edge = i !== j && restsOn(up[i], up[j]);
      if (edge) for (const x of edge) join(i, j, x);
    }
  }
  for (const c of chains) {
    const i = c === without || c.state !== 'up' ? undefined : at.get(c.block);
    if (i !== undefined) join(i, -1, c.block.x + c.lx);
  }
  // Lowest first, so that weight works its way down quickly
  joints.sort((p, q) => up[p.a].y - up[q.a].y);
  for (let round = 0; round < 500; round++) {
    let moved = 0;
    for (const j of joints) {
      const v = vy[j.a] + va[j.a] * j.ra - (j.b < 0 ? 0 : vy[j.b] + va[j.b] * j.rb);
      const push = Math.max(0, j.push - v / j.k),
        d = push - j.push;
      j.push = push;
      vy[j.a] += d * im[j.a];
      va[j.a] += d * ii[j.a] * j.ra;
      if (j.b >= 0) {
        vy[j.b] -= d * im[j.b];
        va[j.b] -= d * ii[j.b] * j.rb;
      }
      moved = Math.max(moved, Math.abs(d));
    }
    if (moved < 1e-5) break;
  }
  return up.filter((b, i) => !fixed(b) && (vy[i] < -0.04 || Math.abs(va[i]) * b.w > 0.08));
}

const IRON = new Set(['hood', 'spout', 'arm', 'knee', 'maul']);
/** Does it sound and spark like metal? */
export const isMetal = (k: Kind | 'chain', b?: Block) =>
  k === 'steel' || k === 'chain' || b?.part === 'rib' || b?.part === 'mirror' || b?.part === 'sill' || b?.part === 'mast' || b?.part === 'hoist' || b?.part === 'gate' || (!!b?.part && IRON.has(b.part));
