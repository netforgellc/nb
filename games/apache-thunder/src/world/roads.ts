/**
 * Road network connecting major land anchors (SPEC §5, PLAN M1).
 *
 * Roads are NOT stored as a world tile array. `isRoad` is a pure query over a
 * handful of nearby lattice anchors, so any tile can be resolved independently
 * and chunk borders cannot seam. Anchors are memoized per visited cell only.
 */

import { hash2 } from '@/core/rng';
import { TILE } from '@/data/tuning';
import { Biome, biomeAt } from './biomes';
import type { WorldNoise } from './noise';

/** Spacing of the anchor lattice, in world units. */
const CELL = 2560;
/** Anchor jitter as a fraction of the cell, keeping anchors off the lattice. */
const JITTER = 0.28;
/** Fraction of lattice edges that become roads; below 1 for an organic net. */
const EDGE_DENSITY = 0.72;
/** Half-width of the carved road corridor, in world units. */
const ROAD_HALF_WIDTH = 78;

const SALT_ANCHOR = 0x5bd1;
const SALT_EDGE = 0x7f4a;

interface Anchor {
  x: number;
  y: number;
  /** Anchors in water are dropped; roads terminate at the shore instead. */
  land: boolean;
}

interface Segment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

/** Squared distance from a point to a segment. */
function pointSegmentDistanceSq(px: number, py: number, seg: Segment): number {
  const dx = seg.bx - seg.ax;
  const dy = seg.by - seg.ay;
  const lengthSq = dx * dx + dy * dy;

  let t = 0;
  if (lengthSq > 1e-6) {
    t = ((px - seg.ax) * dx + (py - seg.ay) * dy) / lengthSq;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
  }

  const cx = seg.ax + dx * t;
  const cy = seg.ay + dy * t;
  return (px - cx) * (px - cx) + (py - cy) * (py - cy);
}

export class RoadNetwork {
  private readonly anchors = new Map<string, Anchor>();
  /** Scratch list reused by every query to avoid per-tile allocation. */
  private readonly scratch: Segment[] = [];

  constructor(private readonly noise: WorldNoise) {}

  private anchor(cellX: number, cellY: number): Anchor {
    const key = `${cellX},${cellY}`;
    const cached = this.anchors.get(key);
    if (cached) return cached;

    const rng = hash2(this.noise.seed ^ SALT_ANCHOR, cellX, cellY);
    const x = (cellX + 0.5) * CELL + rng.spread(CELL * JITTER);
    const y = (cellY + 0.5) * CELL + rng.spread(CELL * JITTER);
    const anchor: Anchor = { x, y, land: biomeAt(this.noise, x, y) !== Biome.Water };

    this.anchors.set(key, anchor);
    return anchor;
  }

  /**
   * Whether the lattice edge from a cell toward `dx,dy` exists. Always
   * evaluated from the lower cell so both sides agree.
   */
  private hasEdge(cellX: number, cellY: number, dx: number, dy: number): boolean {
    const salt = SALT_EDGE ^ (dx * 0x9e3f + dy * 0x85e5);
    return hash2(this.noise.seed ^ salt, cellX, cellY).next() < EDGE_DENSITY;
  }

  /** Collects segments that could influence a point, into the shared scratch. */
  private segmentsNear(x: number, y: number): Segment[] {
    const baseX = Math.floor(x / CELL);
    const baseY = Math.floor(y / CELL);
    const out = this.scratch;
    out.length = 0;

    for (let cy = baseY - 1; cy <= baseY + 1; cy++) {
      for (let cx = baseX - 1; cx <= baseX + 1; cx++) {
        const from = this.anchor(cx, cy);
        if (!from.land) continue;

        // East and south neighbours only; the mirrored edges belong to them.
        for (const [dx, dy] of EDGE_DIRECTIONS) {
          if (!this.hasEdge(cx, cy, dx, dy)) continue;
          const to = this.anchor(cx + dx, cy + dy);
          if (!to.land) continue;
          out.push({ ax: from.x, ay: from.y, bx: to.x, by: to.y });
        }
      }
    }

    return out;
  }

  /**
   * True when the tile at integer tile coords carries road surface. Water is
   * never paved: roads stop at the bank, and M4 spans the gap with bridges.
   */
  isRoad(tileX: number, tileY: number): boolean {
    const x = (tileX + 0.5) * TILE;
    const y = (tileY + 0.5) * TILE;

    if (biomeAt(this.noise, x, y) === Biome.Water) return false;

    const limitSq = ROAD_HALF_WIDTH * ROAD_HALF_WIDTH;
    for (const segment of this.segmentsNear(x, y)) {
      if (pointSegmentDistanceSq(x, y, segment) <= limitSq) return true;
    }
    return false;
  }
}

const EDGE_DIRECTIONS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
];

/** Road art variant plus the rotation needed to match its connections. */
export interface RoadPiece {
  variant: 'straight' | 'corner' | 'tee' | 'cross';
  /** Clockwise rotation in radians. */
  rotation: number;
}

const QUARTER = Math.PI / 2;

/**
 * Chooses the road tile for a cell from its four orthogonal neighbours.
 *
 * Art baselines (ART_REQUEST §4.8-4.11): straight runs north-south, corner
 * joins north+east, tee joins north+east+west (open side south), cross joins all.
 */
export function roadPiece(north: boolean, east: boolean, south: boolean, west: boolean): RoadPiece {
  const count = (north ? 1 : 0) + (east ? 1 : 0) + (south ? 1 : 0) + (west ? 1 : 0);

  if (count === 4) return { variant: 'cross', rotation: 0 };

  if (count === 3) {
    // Rotation is driven by which side is missing; baseline lacks south.
    if (!south) return { variant: 'tee', rotation: 0 };
    if (!west) return { variant: 'tee', rotation: QUARTER };
    if (!north) return { variant: 'tee', rotation: QUARTER * 2 };
    return { variant: 'tee', rotation: QUARTER * 3 };
  }

  if (count === 2) {
    if (north && south) return { variant: 'straight', rotation: 0 };
    if (east && west) return { variant: 'straight', rotation: QUARTER };
    if (north && east) return { variant: 'corner', rotation: 0 };
    if (east && south) return { variant: 'corner', rotation: QUARTER };
    if (south && west) return { variant: 'corner', rotation: QUARTER * 2 };
    return { variant: 'corner', rotation: QUARTER * 3 };
  }

  // Dead ends and isolated stubs read best as a straight run.
  if (east || west) return { variant: 'straight', rotation: QUARTER };
  return { variant: 'straight', rotation: 0 };
}
