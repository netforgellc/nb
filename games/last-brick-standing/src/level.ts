// The walls, as small drawings. One letter per block:
//   s stone, r red stone, w wood, H hard stone with iron bands, g glass, i ice, S steel, a dot is empty.
// A capital letter from the list in GIFTS hides a power-up in a block.
import { HITS, type Block, type Chain, type Kind, type Power } from './structure';

export interface Level {
  blocks: Block[];
  chains: Chain[];
}
interface Plan {
  name: string;
  wall: string;
  /** A platform on two chains: which row it hangs in, from which row, and what stands on it. */
  hang?: { row: number; from: number; load: string[] };
}

export const W = 0.75;
export const H = 0.44;
/** Blocks side by side, and where the middle of each column is. */
export const COLUMNS = 18;
export const columnX = (i: number) => (i - (COLUMNS - 1) / 2) * W;
const TOP = 14.35; // the top edge of the wall. The space above it is where the ball runs wild.

const PLANS: Plan[] = [
  {
    name: 'The shaft',
    wall: `
s.ss.ss.ss.ss.ss..
srrssTssrrsssssr..
swwssssswwssssss..
rr.............r..
ss.............s..
sw.............w..
sw.............w..
ss.............s..
rr.............r..
HHHHHHHHHHHHHHHH..
srsswwsPrrswwssr..
swwssrrsssssrrsw..
HHHHHHHHHHHHHHHH..
ss.sM.ss.ss.ss.s..
ss.ss.ss.ss.ss.s..`,
    hang: { row: 6.4, from: 3, load: ['swwssws', 'swwws'] },
  },
  {
    // Glass on the way in: the ball goes straight through it. Ice in the middle: one hit clears a patch.
    name: 'Glass and ice',
    wall: `
s.iiiiii.iiiiiii.s
srssBiiisssiiissTr
ssrssssssrssssssrs
ggg............ggg
ggg..iiiiiiii..ggg
sgg.iiiiiiiiii.ggs
sgg.iiiiPiiiii.ggs
ggg..iiiiiiii..ggg
ggg............ggg
SssrsssSssSsssrssS
sHHssrrssssrrssHHs
sHggggsssssssggggH
.HgFggssggssggMgH.
.HggggHHggHHggggH.`,
  },
  {
    // Lots of wood to burn, and steel to keep the ball in
    name: 'Timber and steel',
    wall: `
.wwwwwwwwwwwwwwww.
.wFwwssswwwssswBw.
.wwwwssswwwssswww.
.www..........www.
.www..........www.
.www..........www.
.www..........www.
.SSS..........SSS.
.wwwwwwwPwwwwwwww.
.wwrwwwrwwwrwwwrw.
.SSwwwSSwwSSwwwSS.
.ssMsssssssssssTs.
.ssrssssrrssssrss.`,
    hang: { row: 6, from: 3, load: ['wwwwww', 'www'] },
  },
];
/** The most bat hits for three stars and for two. */
export const PAR = [
  [32, 54],
  [36, 58],
  [32, 50],
];
export const NAMES = PLANS.map((p) => p.name);
const GIFTS: Record<string, Power> = { P: 'plough', F: 'fire', T: 'three', B: 'blast', M: 'magnet' };

const KINDS: Record<string, { kind: Kind; tint?: string }> = {
  s: { kind: 'stone' },
  r: { kind: 'stone', tint: '#a8694f' },
  w: { kind: 'wood' },
  H: { kind: 'hard' },
  g: { kind: 'glass' },
  i: { kind: 'ice' },
  S: { kind: 'steel' },
};

/** Build one of the walls, or one drawn by hand for trying things out. */
export function build(index = 0, wall?: string): Level {
  const plan = PLANS[index % PLANS.length],
    blocks: Block[] = [],
    chains: Chain[] = [];
  const put = (kind: Kind, x: number, y: number, w: number, h: number, set: boolean, tint?: string) => {
    const b: Block = {
      id: blocks.length, kind, x, y, w, h, a: 0, vx: 0, vy: 0, va: 0, hp: HITS[kind], state: 'up',
      set, tint, burn: 0, crack: 0, fell: 0, still: 0, carries: 0, safe: 0,
    };
    blocks.push(b);
    return b;
  };
  (wall ?? plan.wall).trim().split('\n').forEach((line, row) =>
    [...line].forEach((c, i) => {
      const gift = GIFTS[c],
        // A power-up sits in the same material as the block to its left
        k = KINDS[gift ? line[i - 1] : c];
      if (!k) return;
      const b = put(k.kind, columnX(i), TOP - (row + 0.5) * H, W, H, true, k.tint);
      if (gift) b.gift = gift;
    }),
  );
  if (!plan.hang || wall) return { blocks, chains };

  const roof = TOP - plan.hang.from * H,
    top = TOP - plan.hang.row * H,
    wide = plan.hang.load[0].length * W + 0.9,
    beam = put('beam', 0, top - 0.14, wide, 0.28, false);
  plan.hang.load.forEach((line, row) =>
    [...line].forEach((c, i) => put(KINDS[c].kind, (i - (line.length - 1) / 2) * W, top + (row + 0.5) * H, W, H, false, KINDS[c].tint)),
  );
  for (const s of [-1, 1]) {
    const x = s * (wide / 2 - 0.15),
      from = blocks.find((b) => b.set && Math.abs(b.x - x) < W / 2 + 0.01 && Math.abs(b.y - roof - H / 2) < 0.1);
    chains.push({
      id: chains.length, x, y: roof, block: beam, from, lx: x, ly: 0.14, length: roof - top, hp: 1, state: 'up', carries: 0,
    });
  }
  return { blocks, chains };
}
