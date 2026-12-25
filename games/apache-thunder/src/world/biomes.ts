/**
 * Biome classification and tile selection (SPEC §5, PLAN M1).
 *
 * `biomeAt` is a pure function of (noise, world position) so any tile can be
 * classified independently, in any order, from any chunk — which is what keeps
 * terrain generation O(visible) instead of O(world).
 */

import type { TextureId } from '@/core/assets';
import { hash2f } from '@/core/rng';
import { TILE, WORLD_SIZE } from '@/data/tuning';
import type { WorldNoise } from './noise';

export const Biome = {
  Water: 'Water',
  Sand: 'Sand',
  Hardpan: 'Hardpan',
  Rock: 'Rock',
  Riverbed: 'Riverbed',
  Scrub: 'Scrub',
} as const;

export type Biome = (typeof Biome)[keyof typeof Biome];

/** Elevation below this is standing water. */
const WATER_LEVEL = 0.34;
/** Shoreline band kept as sand so coasts read as beach, not cliff. */
const SHORE_BAND = 0.04;
/** Elevation above this is rocky highland. */
const ROCK_LEVEL = 0.71;
/** Moisture above this supports oasis scrub. */
const SCRUB_MOISTURE = 0.62;
/** Moisture below this bakes into cracked hardpan. */
const HARDPAN_MOISTURE = 0.34;
/** Half-width of the river channel in the river field's units. */
const RIVER_BAND = 0.035;

/**
 * Impassable ocean ring, in world units. The player cannot leave the map
 * (SPEC §5); this is the outer wall.
 */
export const BORDER_WIDTH = 768;

/** Distance from the nearest world edge. */
export function edgeDistance(x: number, y: number): number {
  return Math.min(x, y, WORLD_SIZE - x, WORLD_SIZE - y);
}

/**
 * Per-tile threshold offset that breaks biome boundaries into a ragged,
 * interlocking edge instead of long straight 128 px steps. Quantized to the
 * tile so a tile stays internally consistent, and seeded so it is reproducible.
 */
const EDGE_DITHER = 0.018;

function dither(noise: WorldNoise, x: number, y: number): number {
  const tileX = Math.floor(x / TILE);
  const tileY = Math.floor(y / TILE);
  return (hash2f(noise.seed, tileX, tileY) - 0.5) * 2 * EDGE_DITHER;
}

export function biomeAt(noise: WorldNoise, x: number, y: number): Biome {
  // The border ring wins over everything so the boundary is never passable,
  // and is never dithered: the wall must be exact.
  if (edgeDistance(x, y) < BORDER_WIDTH) return Biome.Water;

  const wobble = dither(noise, x, y);
  const elevation = noise.elevation(x, y) + wobble;
  if (elevation < WATER_LEVEL) return Biome.Water;
  if (elevation < WATER_LEVEL + SHORE_BAND) return Biome.Sand;
  if (elevation > ROCK_LEVEL) return Biome.Rock;

  // Dry channels cut through the mid-elevation basin.
  if (Math.abs(noise.riverChannel(x, y)) < RIVER_BAND + wobble * 0.5) return Biome.Riverbed;

  const moisture = noise.moisture(x, y) + wobble;
  if (moisture > SCRUB_MOISTURE) return Biome.Scrub;
  if (moisture < HARDPAN_MOISTURE) return Biome.Hardpan;
  return Biome.Sand;
}

const BIOME_TEXTURE: Readonly<Record<Biome, TextureId>> = {
  Water: 'tile.water',
  Sand: 'tile.sand',
  Hardpan: 'tile.hardpan',
  Rock: 'tile.rock',
  Riverbed: 'tile.riverbed',
  Scrub: 'tile.scrub',
};

/**
 * Any non-water ground. Broader than `isBuildable`: POIs and structures may sit
 * on rock and dry riverbed too, which they must, or a map whose land is largely
 * highland generates almost no content.
 */
export function isDryLand(biome: Biome): boolean {
  return biome !== Biome.Water;
}

export function biomeTexture(biome: Biome): TextureId {
  return BIOME_TEXTURE[biome];
}

/** Water blocks ground units and boats-only zones; used by AI and props. */
export function isWater(biome: Biome): boolean {
  return biome === Biome.Water;
}

/** Props and structures only sit on reasonably flat, dry ground. */
export function isBuildable(biome: Biome): boolean {
  return biome === Biome.Sand || biome === Biome.Hardpan || biome === Biome.Scrub;
}

/**
 * Finds open land near a preferred point by spiralling outward in rings.
 *
 * Needed because the world centre is not guaranteed to be dry: the seed decides.
 * Falls back to the preferred point if nothing suitable is found, which only
 * happens on a pathological seed.
 */
export function findLandNear(
  noise: WorldNoise,
  preferredX: number,
  preferredY: number,
  maxRadius = 6000,
): { x: number; y: number } {
  if (isBuildable(biomeAt(noise, preferredX, preferredY))) {
    return { x: preferredX, y: preferredY };
  }

  const step = 256;
  for (let radius = step; radius <= maxRadius; radius += step) {
    // Sample points around the ring; denser rings as radius grows.
    const samples = Math.max(8, Math.round((radius / step) * 8));
    for (let i = 0; i < samples; i++) {
      const angle = (i / samples) * Math.PI * 2;
      const x = preferredX + Math.sin(angle) * radius;
      const y = preferredY - Math.cos(angle) * radius;
      if (isBuildable(biomeAt(noise, x, y))) return { x, y };
    }
  }

  return { x: preferredX, y: preferredY };
}
