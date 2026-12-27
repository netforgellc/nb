// The castle test: a hanging platform, a tower on a ledge, and a drawbridge.
import { HITS, type Block, type Chain, type Kind } from './structure';

export interface Level {
  blocks: Block[];
  chains: Chain[];
}

export const H = 0.56; // height of a normal block
const TOP = 15.4; // where the chains hang from

export function castle(): Level {
  const blocks: Block[] = [],
    chains: Chain[] = [];
  /** Put a block down by the middle of its bottom edge. */
  const put = (kind: Kind, x: number, bottom: number, w = 1, h = H, more: Partial<Block> = {}) => {
    const b: Block = {
      id: blocks.length, kind, x, y: bottom + h / 2, w, h, a: 0, vx: 0, vy: 0, va: 0,
      hp: HITS[kind], state: 'up', cause: 0, fell: 0, still: 0, carries: 0, safe: 0, ...more,
    };
    blocks.push(b);
    return b;
  };
  const row = (kinds: string, x: number, bottom: number, w = 1) =>
    [...kinds].forEach((k, i) => {
      if (k !== '.') put(k === 'w' ? 'wood' : 'stone', x + i * w, bottom, w);
    });

  const hang = (block: Block, lx: number) =>
    chains.push({
      id: chains.length, x: block.x + lx, y: TOP, block, lx, ly: block.h / 2,
      length: TOP - block.y - block.h / 2, hp: 1, state: 'up', carries: 0,
    });

  // The drawbridge: one end rests on a ledge, the other hangs from a chain. The gap beside it lets a
  // good shot through to everything above.
  put('ledge', -4.05, 4.6, 0.9, 0.5);
  const bridge = put('beam', -1.35, 5.1, 6.2, 0.36);
  hang(bridge, 2.9);
  row('swswss', -4, 5.46);
  row('ws.wsw', -4, 5.46 + H);
  row('s..sw', -4, 5.46 + H * 2);

  // The tower: a stone load on two thin posts, on a ledge by the right wall
  put('ledge', 3.55, 8.0, 1.9, 0.5);
  put('post', 2.95, 8.5, 0.36, 0.72);
  put('stone', 4.05, 8.5, 0.5, 0.72);
  put('stone', 3.5, 9.22, 1.5);
  put('wood', 3.5, 9.22 + H, 1.3);
  put('stone', 3.5, 9.22 + H * 2, 1.3);
  put('wood', 3.5, 9.22 + H * 3, 1.3);
  put('stone', 3.5, 9.22 + H * 4, 1.1);

  // A counterweight on a single chain, right above the tower
  const weight = put('stone', 3.5, 13.3, 1.5, 0.8, { hp: 6 });
  hang(weight, 0);

  // The platform, on two chains
  const platform = put('beam', -2, 9.7, 4.6, 0.36);
  row('swws', -3.5, 10.06);
  row('sss', -3, 10.06 + H);
  row('ww', -2.5, 10.06 + H * 2);
  hang(platform, -2.16);
  hang(platform, 2.16);
  return { blocks, chains };
}
