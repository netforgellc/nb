// The heaps of broken china along the walls of the yard. They only grow, and what the broom brings is buried in them.
import type { Room } from './room';

/** How far a heap reaches into the yard. */
export const DEEP = 1.3;
/** The highest it gets, at the back, on the left, on the right and in front, where it would hide the yard. */
const HIGH = [0.85, 0.8, 0.6, 0.4];
/** So many shards in a metre of wall make about two thirds of that. */
const MANY = 170;

export class Heaps {
  /** Shards in each metre of the four walls: back, left, right, front. */
  private walls: Float32Array[];
  /** Goes up whenever a heap has grown. */
  version = 0;
  total = 0;

  constructor(readonly room: Room) { this.walls = [room.w * 2, room.d * 2, room.d * 2, room.w * 2].map((n) => new Float32Array(Math.ceil(n))); }

  /** Where along the wall, and how far from it. */
  private at(side: number, x: number, z: number): [along: number, off: number] {
    const { w, d } = this.room;
    return side === 0 ? [x + w, z + d] : side === 1 ? [z + d, x + w] : side === 2 ? [z + d, w - x] : [x + w, d - z];
  }
  /** 0 to 1: nothing piles up in front of the gate and the bell. */
  private free(side: number, along: number): number {
    if (side) return 1;
    const { gate, bell } = this.room.yard!, x = along - this.room.w, l = gate.x - gate.hw - 0.7, r = bell.x + 0.7;
    return Math.max(0, Math.min(1, Math.max(l - x, x - r)));
  }
  add(x: number, z: number): void {
    let side = 0, least = 1e9;
    for (let k = 0; k < 4; k++) { const off = this.at(k, x, z)[1]; if (off < least) { least = off; side = k; } }
    if (least > DEEP) return;
    const wall = this.walls[side]!, i = Math.max(0, Math.min(wall.length - 1, Math.floor(this.at(side, x, z)[0])));
    wall[i]!++;
    this.total++;
    this.version++;
  }
  height(x: number, z: number): number {
    let top = 0;
    for (let k = 0; k < 4; k++) {
      const [along, off] = this.at(k, x, z);
      if (off >= DEEP) continue;
      const wall = this.walls[k]!, u = Math.max(0, Math.min(wall.length - 1.001, along - 0.5)), i = Math.floor(u), n = wall[i]! + ((wall[i + 1] ?? wall[i]!) - wall[i]!) * (u - i);
      if (!n) continue;
      // Lumpy, or it would look like a kerb.
      const lump = 1 + 0.2 * Math.sin(along * 2.3 + k) + 0.13 * Math.sin(along * 5.1 + off * 4);
      top = Math.max(top, HIGH[k]! * (1 - Math.exp(-n / MANY)) * this.free(k, along) * lump * (1 - Math.max(0, off) / DEEP) ** 1.25);
    }
    return top;
  }
  /** A place at a wall for something swept away from (x, z). The nearer the wall, the likelier. */
  spot(x: number, z: number): { x: number; z: number } {
    const { w, d } = this.room, near = [0, 1, 2, 3].map((k) => 1 / (0.6 + this.at(k, x, z)[1]) ** 2);
    let r = Math.random() * near.reduce((a, b) => a + b), side = 0;
    while (side < 3 && (r -= near[side]!) > 0) side++;
    const off = 0.1 + Math.random() ** 1.6 * (DEEP - 0.2), aside = (Math.random() - 0.5) * 5, cx = Math.max(0.2 - w, Math.min(w - 0.2, x + aside)), cz = Math.max(0.2 - d, Math.min(d - 0.2, z + aside));
    if (side === 0) {
      // Not in the gateway: along to one side of it.
      const { gate, bell } = this.room.yard!, l = gate.x - gate.hw - 1.4, r2 = bell.x + 1.4;
      return { x: cx > l && cx < r2 ? (cx < (l + r2) / 2 ? l - Math.random() * 4 : r2 + Math.random() * 4) : cx, z: off - d };
    }
    return side === 1 ? { x: off - w, z: cz } : side === 2 ? { x: w - off, z: cz } : { x: cx, z: d - off };
  }
}
