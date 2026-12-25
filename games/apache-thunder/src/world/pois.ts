/**
 * Points of interest (SPEC §5, PLAN M1/M4/M5).
 *
 * Placement is REGION-LOCAL: each region cell is sampled from
 * hash2(seed, regionX, regionY), so POI generation is O(visible regions) and
 * never O(world). Ids derive from region coordinates, which keeps the
 * `discovered` save list stable at any WORLD_SIZE.
 *
 * Threat and density scale with distance from base (SPEC §5).
 */

import { hash2, type Rng } from '@/core/rng';
import { WORLD_SIZE } from '@/data/tuning';
import type { StructureId } from '@/data/structures';
import type { UnitId } from '@/data/units';
import { Biome, biomeAt, isDryLand, edgeDistance, BORDER_WIDTH } from './biomes';
import type { WorldNoise } from './noise';

/** Region cell size in world units. At most one POI per region. */
export const POI_REGION = 1800;

const SALT_POI = 0x6d1f;

export type PoiKind =
  | 'outpost'
  | 'armorColumn'
  | 'airDefence'
  | 'radarStation'
  | 'supplyDepot'
  | 'garrison'
  | 'village'
  | 'powCamp'
  | 'harbour'
  | 'crossing';

export interface PoiPlacement {
  structure?: StructureId;
  unit?: UnitId;
  /** Offset from the POI centre. */
  dx: number;
  dy: number;
}

export interface Poi {
  /** Stable id derived from region coordinates. */
  id: number;
  kind: PoiKind;
  x: number;
  y: number;
  /** 0 near base, 1 at the far corner; scales garrison size. */
  threat: number;
  /** Radius used for discovery and activation. */
  radius: number;
  placements: readonly PoiPlacement[];
}

/** Chance a region contains a POI at all, before terrain rejection. */
const REGION_DENSITY = 0.62;

/**
 * Fraction of *water* regions that carry a patrol. Kept low because water is a
 * large share of the map and open ocean should feel empty.
 */
const HARBOUR_DENSITY = 0.4;

/**
 * Kind tables by threat band. Nearer the base is softer; deeper is nastier.
 *
 * Every band carries a logistics target and a rescue objective, so a player who
 * only ever pushes in one direction still meets the full content set. Restricting
 * supply depots and POW camps to the near band made them almost unreachable.
 */
const NEAR_KINDS: readonly PoiKind[] = ['outpost', 'village', 'supplyDepot', 'outpost', 'powCamp'];
const MID_KINDS: readonly PoiKind[] = [
  'outpost',
  'armorColumn',
  'radarStation',
  'supplyDepot',
  'garrison',
  'village',
  'powCamp',
];
const FAR_KINDS: readonly PoiKind[] = [
  'garrison',
  'airDefence',
  'armorColumn',
  'radarStation',
  'airDefence',
  'supplyDepot',
  'powCamp',
];

function ringOffsets(rng: Rng, count: number, minRadius: number, maxRadius: number): { dx: number; dy: number }[] {
  const out: { dx: number; dy: number }[] = [];
  for (let i = 0; i < count; i++) {
    // Even angular spacing with jitter keeps clusters readable, not clumped.
    const angle = (i / count) * Math.PI * 2 + rng.spread(0.5);
    const radius = rng.range(minRadius, maxRadius);
    out.push({ dx: Math.sin(angle) * radius, dy: -Math.cos(angle) * radius });
  }
  return out;
}

/** Builds the contents of a POI from its kind and threat level. */
function buildPlacements(kind: PoiKind, threat: number, rng: Rng): PoiPlacement[] {
  const placements: PoiPlacement[] = [];
  /** Extra units earned by depth. */
  const bonus = Math.floor(threat * 3);

  switch (kind) {
    case 'outpost': {
      placements.push({ structure: 'bunker', dx: 0, dy: 0 });
      placements.push({ structure: 'watchtower', dx: 190, dy: -140 });
      const guards = ringOffsets(rng, 2 + bonus, 160, 330);
      for (const offset of guards) {
        placements.push({ unit: rng.chance(0.6) ? 'infantry' : 'jeep', ...offset });
      }
      break;
    }

    case 'armorColumn': {
      const armour = ringOffsets(rng, 2 + bonus, 120, 400);
      for (const offset of armour) {
        placements.push({ unit: rng.chance(0.55) ? 'tank' : 'apc', ...offset });
      }
      placements.push({ structure: 'watchtower', dx: -220, dy: 170 });
      break;
    }

    case 'airDefence': {
      placements.push({ structure: 'samSite', dx: 0, dy: 0 });
      placements.push({ structure: 'aaTurret', dx: 210, dy: 120 });
      placements.push({ structure: 'aaTurret', dx: -210, dy: 120 });
      if (threat > 0.6) placements.push({ unit: 'samMobile', dx: 60, dy: -240 });
      for (const offset of ringOffsets(rng, 1 + bonus, 260, 430)) {
        placements.push({ unit: 'infantry', ...offset });
      }
      break;
    }

    case 'radarStation': {
      placements.push({ structure: 'radarTower', dx: 0, dy: 0 });
      placements.push({ structure: 'aaTurret', dx: 170, dy: 150 });
      for (const offset of ringOffsets(rng, 1 + bonus, 200, 360)) {
        placements.push({ unit: rng.chance(0.5) ? 'infantry' : 'apc', ...offset });
      }
      break;
    }

    case 'supplyDepot': {
      placements.push({ structure: 'fuelDepot', dx: -90, dy: 0 });
      placements.push({ structure: 'warehouse', dx: 150, dy: 60 });
      for (const offset of ringOffsets(rng, 1 + bonus, 220, 380)) {
        placements.push({ unit: rng.chance(0.5) ? 'jeep' : 'infantry', ...offset });
      }
      break;
    }

    case 'garrison': {
      placements.push({ structure: 'enemyHq', dx: 0, dy: 0 });
      placements.push({ structure: 'barracks', dx: -250, dy: 190 });
      placements.push({ structure: 'aaTurret', dx: 250, dy: 190 });
      placements.push({ structure: 'samSite', dx: 0, dy: -280 });
      for (const offset of ringOffsets(rng, 2 + bonus, 300, 520)) {
        placements.push({ unit: rng.chance(0.4) ? 'tank' : 'jeep', ...offset });
      }
      break;
    }

    case 'village': {
      const houses = ringOffsets(rng, 3, 90, 240);
      for (const offset of houses) {
        placements.push({ structure: 'villageHouse', ...offset });
      }
      break;
    }

    case 'powCamp': {
      placements.push({ structure: 'powCamp', dx: 0, dy: 0 });
      placements.push({ structure: 'watchtower', dx: 170, dy: 130 });
      for (const offset of ringOffsets(rng, 2, 180, 300)) {
        placements.push({ unit: 'infantry', ...offset });
      }
      break;
    }

    case 'crossing': {
      // A guarded span over water: the sabotage target (SPEC §8.7).
      placements.push({ structure: 'bridge', dx: 0, dy: 0 });
      placements.push({ structure: 'watchtower', dx: 210, dy: 150 });
      for (const offset of ringOffsets(rng, 1 + bonus, 230, 380)) {
        placements.push({ unit: rng.chance(0.5) ? 'infantry' : 'jeep', ...offset });
      }
      break;
    }

    case 'harbour': {
      for (const offset of ringOffsets(rng, 2 + bonus, 200, 420)) {
        placements.push({ unit: 'patrolBoat', ...offset });
      }
      break;
    }
  }

  // Deep POIs get an air patrol on top of whatever else is there.
  if (threat > 0.55 && rng.chance(0.4)) {
    placements.push({ unit: 'enemyHeli', dx: rng.spread(200), dy: rng.spread(200) });
  }

  return placements;
}

/** True when open water sits within a short hop of a land point. */
function nearWater(noise: WorldNoise, x: number, y: number): boolean {
  const reach = 520;
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    if (biomeAt(noise, x + Math.sin(angle) * reach, y - Math.cos(angle) * reach) === Biome.Water) {
      return true;
    }
  }
  return false;
}

/**
 * Returns the POI for a region, or null when the region is empty or the terrain
 * rejects it. Pure function of (seed, region), so callers may query freely.
 */
export function poiForRegion(
  noise: WorldNoise,
  basePosition: { x: number; y: number },
  regionX: number,
  regionY: number,
): Poi | null {
  const rng = hash2(noise.seed ^ SALT_POI, regionX, regionY);
  if (!rng.chance(REGION_DENSITY)) return null;

  // Keep POIs off the region seam so neighbours never overlap.
  const x = (regionX + 0.5) * POI_REGION + rng.spread(POI_REGION * 0.26);
  const y = (regionY + 0.5) * POI_REGION + rng.spread(POI_REGION * 0.26);

  // The impassable ocean ring holds nothing; without this the border band
  // alone would generate a harbour in every one of its regions.
  if (edgeDistance(x, y) < BORDER_WIDTH + POI_REGION * 0.5) return null;

  const biome = biomeAt(noise, x, y);
  const onWater = biome === Biome.Water;
  if (!onWater && !isDryLand(biome)) return null;

  // Open water is mostly empty; only a minority of water regions get a patrol.
  if (onWater && !rng.chance(HARBOUR_DENSITY)) return null;

  const distanceFromBase = Math.hypot(x - basePosition.x, y - basePosition.y);
  // Nothing hostile within the base's breathing room.
  if (distanceFromBase < 1500) return null;

  // Normalised against roughly the far-corner distance, so the three threat
  // bands actually span the map instead of saturating a few thousand units out.
  const threat = Math.min(1, distanceFromBase / (WORLD_SIZE * 0.62));

  let kind: PoiKind;
  if (onWater) {
    kind = 'harbour';
  } else if (nearWater(noise, x, y) && rng.chance(0.4)) {
    // Land beside water carries a road crossing worth blowing up.
    kind = 'crossing';
  } else if (threat < 0.3) {
    kind = rng.pick(NEAR_KINDS);
  } else if (threat < 0.62) {
    kind = rng.pick(MID_KINDS);
  } else {
    kind = rng.pick(FAR_KINDS);
  }

  return {
    // Region coords fold into a stable non-negative id.
    id: (regionY & 0xffff) * 0x10000 + (regionX & 0xffff),
    kind,
    x,
    y,
    threat,
    radius: 620,
    placements: buildPlacements(kind, threat, rng),
  };
}

/** Collects POIs whose regions overlap a world-space window. */
export function poisInWindow(
  noise: WorldNoise,
  basePosition: { x: number; y: number },
  centerX: number,
  centerY: number,
  reach: number,
  out: Poi[],
): Poi[] {
  out.length = 0;

  const minRegion = Math.floor((centerX - reach) / POI_REGION);
  const maxRegion = Math.floor((centerX + reach) / POI_REGION);
  const minRegionY = Math.floor((centerY - reach) / POI_REGION);
  const maxRegionY = Math.floor((centerY + reach) / POI_REGION);

  for (let regionY = minRegionY; regionY <= maxRegionY; regionY++) {
    for (let regionX = minRegion; regionX <= maxRegion; regionX++) {
      const poi = poiForRegion(noise, basePosition, regionX, regionY);
      if (poi) out.push(poi);
    }
  }

  return out;
}
