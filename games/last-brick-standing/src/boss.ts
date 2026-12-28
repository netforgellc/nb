// The Great Dome: the rules of the Glasshouse boss. Three iron ribs hold it up, and mirrors swing around it to send the ball back.
import { HITS, type Block, type Kind, type Power } from './structure';

export const DOME = { x: 0, y: 8.2, r: 5.5, k: 0.855, mirrors: 11 };
export const RIB_HITS = 9;
export const RIBS = [0.25, 0.5, 0.75].map((q) => q * Math.PI);
/** The stained glass: where each ring starts, how deep it is, and into how many pieces it is cut. */
export const RINGS = [0, 1, 2].map((i) => ({ from: 1.15 + i * 1.2, deep: 1.08, n: 4 + i * 4 }));
const GIFTS: Record<number, Power> = { 6: 'three', 17: 'plough' };

/** Which rib holds up what is at this angle. */
const third = (a: number) => (a < (3 / 8) * Math.PI ? 0 : a < (5 / 8) * Math.PI ? 1 : 2);

export class Dome {
  /** How many ribs are gone. */
  stage = 0;
  private clock = 0;
  private parts: Block[] = [];

  constructor(blocks: Block[]) {
    const { x, y, r, k, mirrors } = DOME;
    const put = (part: NonNullable<Block['part']>, kind: Kind, a: number, far: number, w: number, h: number, turn: number, third: number) => {
      const b: Block = {
        id: blocks.length, kind, part, third, order: this.parts.filter((p) => p.part === part).length,
        x: x + Math.cos(a) * far * k, y: y + Math.sin(a) * far * k, w: w * k, h: h * k, a: turn,
        vx: 0, vy: 0, va: 0, hp: HITS[kind], state: 'up', set: true, burn: 0, crack: 0, fell: 0, still: 0, carries: 0, safe: 0,
      };
      blocks.push(b);
      this.parts.push(b);
      return b;
    };
    for (const a of RIBS) put('rib', 'steel', a, (r - 0.7) / 2 + 0.6, r - 1.3, 0.5, a, third(a)).hp = RIB_HITS;
    let i = 0;
    for (const { from, deep, n } of RINGS)
      for (let j = 0; j < n; j++, i++) {
        const a = ((j + 0.5) / n) * Math.PI,
          mid = from + deep / 2;
        put('pane', 'glass', a, mid, ((Math.PI * mid) / n) * 0.9, deep, a - Math.PI / 2, third(a)).gift = GIFTS[i];
      }
    for (let j = 0; j < mirrors; j++) {
      const a = ((j + 0.5) / mirrors) * Math.PI;
      put('mirror', 'ledge', a, r, (Math.PI * r) / mirrors - 0.16, 0.22, a + Math.PI / 2, third(a));
    }
    // The sill, in pieces, so that it can break up in the end
    for (let j = 0; j < 6; j++) {
      const wide = (r * 2 + 1.1) / 6,
        b = put('sill', 'ledge', 0, (j - 2.5) * wide, wide, 0.42, 0, 3);
      b.y -= 0.2 * k;
    }
    this.swing(0);
  }

  /** The mirrors open and close in a wave that runs around the dome. It gets quicker as the ribs go. */
  swing(dt: number) {
    this.clock += dt * [1, 1.3, 1.65, 0][this.stage];
    for (const m of this.parts) {
      if (m.part !== 'mirror' || m.state !== 'up') continue;
      const open = Math.max(0, Math.min(1, -0.3 + 1.3 * Math.sin(this.clock * 1.15 - m.order! * 0.62)));
      m.a = ((m.order! + 0.5) / DOME.mirrors) * Math.PI + Math.PI / 2 + 1.4 * open * open * (3 - 2 * open);
    }
  }

  /** A rib is gone: its glass bursts and its mirrors drop. With the last rib, everything does. */
  lose(rib: Block) {
    this.stage++;
    const all = this.stage === 3,
      down: Block[] = [];
    for (const p of this.parts) {
      if (p.state !== 'up' || !(all || p.third === rib.third)) continue;
      if (p.part === 'pane') p.crack = 0.05 + ((p.order! * 7) % 11) * 0.07;
      else if (p.part === 'mirror' || p.part === 'sill') down.push(p);
    }
    return down;
  }
}
