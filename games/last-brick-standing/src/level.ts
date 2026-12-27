// The castle test, second try: a thick wall with one open shaft up the right side, a room inside it, and a loaded platform
// hanging in the room.
import { HITS, type Block, type Chain, type Kind } from './structure';

export interface Level {
  blocks: Block[];
  chains: Chain[];
}

export const W = 0.75;
export const H = 0.44;
const TOP = 14.35; // the top edge of the wall. The space above it is where the ball runs wild.

/** One letter per block. s and r are stone, w is wood, H is hard stone, and a dot is empty. */
const WALL = `
s.ss.ss.ss.s
srrssssssrrs
swwsssssswww
rr........r.
ss........s.
sw........w.
sw........w.
ss........s.
rr........r.
HHHHHHHHHHH.
srsswsswssr.
swwssrrssww.
HHHHHHHHHHH.
ss.ss..ss.s.
ss.ss..ss.s.`;

const KINDS: Record<string, { kind: Kind; tint?: string }> = {
  s: { kind: 'stone' },
  r: { kind: 'stone', tint: '#a8694f' },
  w: { kind: 'wood' },
  H: { kind: 'hard' },
};

export function castle(wall = WALL): Level {
  const blocks: Block[] = [],
    chains: Chain[] = [];
  const put = (kind: Kind, x: number, y: number, w: number, h: number, set: boolean, tint?: string) => {
    const b: Block = {
      id: blocks.length, kind, x, y, w, h, a: 0, vx: 0, vy: 0, va: 0, hp: HITS[kind], state: 'up',
      set, tint, fell: 0, still: 0, carries: 0, safe: 0,
    };
    blocks.push(b);
    return b;
  };
  wall.trim().split('\n').forEach((line, row) =>
    [...line].forEach((c, i) => {
      const k = KINDS[c];
      if (k) put(k.kind, (i - 5.5) * W, TOP - (row + 0.5) * H, W, H, true, k.tint);
    }),
  );

  // The room inside: a platform on two chains, with a load on it
  const roof = TOP - 3 * H,
    top = TOP - 6.4 * H;
  const beam = put('beam', 0, top - 0.14, 3.9, 0.28, false);
  const load = (n: number, row: number, kinds: string) => {
    for (let i = 0; i < n; i++) put(kinds[i % kinds.length] === 'w' ? 'wood' : 'stone', (i - (n - 1) / 2) * W, top + (row + 0.5) * H, W, H, false);
  };
  load(4, 0, 'swws');
  load(3, 1, 'sws');
  for (const s of [-1, 1]) {
    const x = s * 1.8,
      from = blocks.find((b) => b.set && Math.abs(b.x - x) < W / 2 + 0.01 && Math.abs(b.y - roof - H / 2) < 0.1);
    chains.push({
      id: chains.length, x, y: roof, block: beam, from, lx: x, ly: 0.14, length: roof - top, hp: 1, state: 'up', carries: 0,
    });
  }
  return { blocks, chains };
}
