/**
 * Uniform-grid broad phase (IMPLEMENTATION_PLAN §6).
 *
 * Rebuilt from scratch every simulation step: cheap for our entity counts and
 * immune to stale-bucket bugs. Cell arrays are pooled across rebuilds so a
 * steady-state frame allocates nothing.
 */

import type { Damageable } from '@/entities/combatTypes';

/** Cell edge in world units. Should exceed the largest query radius. */
const CELL = 256;

export class SpatialHash {
  private readonly cells = new Map<number, Damageable[]>();
  /** Cell arrays parked for reuse, so rebuilds do not churn the heap. */
  private readonly spare: Damageable[][] = [];
  /** Guards against returning the same entity twice from one query. */
  private readonly seen = new Set<Damageable>();

  private static key(cellX: number, cellY: number): number {
    // Cantor-style pairing folded into a single int; cells are small integers.
    return (cellX & 0xffff) * 0x10000 + (cellY & 0xffff);
  }

  clear(): void {
    for (const list of this.cells.values()) {
      list.length = 0;
      this.spare.push(list);
    }
    this.cells.clear();
  }

  insert(entity: Damageable): void {
    const cellX = Math.floor(entity.position.x / CELL);
    const cellY = Math.floor(entity.position.y / CELL);
    const key = SpatialHash.key(cellX, cellY);

    let list = this.cells.get(key);
    if (!list) {
      list = this.spare.pop() ?? [];
      this.cells.set(key, list);
    }
    list.push(entity);
  }

  rebuild(entities: readonly Damageable[]): void {
    this.clear();
    for (const entity of entities) {
      if (entity.alive) this.insert(entity);
    }
  }

  /**
   * Appends entities whose cell neighbourhood covers `radius` around a point.
   * Results are a superset of true overlaps; callers do the exact test.
   */
  queryCircle(x: number, y: number, radius: number, out: Damageable[]): Damageable[] {
    out.length = 0;
    this.seen.clear();

    const minX = Math.floor((x - radius) / CELL);
    const maxX = Math.floor((x + radius) / CELL);
    const minY = Math.floor((y - radius) / CELL);
    const maxY = Math.floor((y + radius) / CELL);

    for (let cellY = minY; cellY <= maxY; cellY++) {
      for (let cellX = minX; cellX <= maxX; cellX++) {
        const list = this.cells.get(SpatialHash.key(cellX, cellY));
        if (!list) continue;
        for (const entity of list) {
          if (this.seen.has(entity)) continue;
          this.seen.add(entity);
          out.push(entity);
        }
      }
    }

    return out;
  }
}
