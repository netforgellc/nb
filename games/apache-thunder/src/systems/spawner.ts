/**
 * POI activation and world population (SPEC §5, PLAN M4).
 *
 * A POI spawns its contents when the player comes within `ACTIVATE_RADIUS` and
 * releases them again once far outside it, so live entity count tracks the
 * player's neighbourhood rather than the map.
 *
 * Destruction is REMEMBERED per POI: anything the player killed stays dead on
 * re-entry. Only the surviving placements respawn, so clearing a base is
 * permanent without keeping the whole world resident.
 */

import { hash2, makeRng, type Rng } from '@/core/rng';
import type { Vec2 } from '@/core/math';
import type { Damageable } from '@/entities/combatTypes';
import { EnemyUnit, type EnemyDeps } from '@/entities/enemy';
import { Structure, type StructureDeps } from '@/entities/structure';
import { UNITS, type UnitId } from '@/data/units';
import { biomeAt, isDryLand, Biome } from '@/world/biomes';
import type { WorldNoise } from '@/world/noise';
import { poisInWindow, type Poi } from '@/world/pois';

/** Distance at which a POI's contents come alive. */
const ACTIVATE_RADIUS = 2300;
/** Hysteresis: release only past this, so pacing the boundary does not thrash. */
const RELEASE_RADIUS = 3400;
/** How far out to look for POIs each scan. */
const SCAN_REACH = 4200;
/** Seconds between POI scans; activation does not need per-frame precision. */
const SCAN_INTERVAL = 0.5;

const SALT_POI_CONTENT = 0x2c9d;

interface ActivePoi {
  poi: Poi;
  units: EnemyUnit[];
  structures: Structure[];
  /** Placement indices already destroyed; never respawned. */
  destroyed: Set<number>;
}

export class Spawner {
  private readonly active = new Map<number, ActivePoi>();
  /** Destruction memory for POIs not currently resident. */
  private readonly memory = new Map<number, Set<number>>();
  private readonly scratch: Poi[] = [];
  private scanTimer = 0;

  /**
   * Units spawned outside any POI (factory output, troop drops). `onGone` frees
   * the producing factory's slot when the unit dies or is despawned.
   */
  private readonly loose: { unit: EnemyUnit; onGone: (() => void) | undefined }[] = [];

  /**
   * Mission-owned units (convoys, fleeing commanders). Exempt from POI
   * streaming so a contract cannot resolve because the player looked away.
   */
  private readonly mission: EnemyUnit[] = [];
  /** Shared zero velocity for stationary friendly targets such as the escort. */
  private readonly zeroVelocity: Vec2 = { x: 0, y: 0 };

  constructor(
    private readonly noise: WorldNoise,
    private readonly basePosition: Vec2,
    private readonly enemyDeps: EnemyDeps,
    private readonly structureDeps: StructureDeps,
  ) {}

  get activePoiCount(): number {
    return this.active.size;
  }

  get unitCount(): number {
    let count = this.loose.length + this.mission.length;
    for (const entry of this.active.values()) count += entry.units.length;
    return count;
  }

  get structureCount(): number {
    let count = 0;
    for (const entry of this.active.values()) count += entry.structures.length;
    return count;
  }

  /** Every live unit, for AI neighbour queries and the target registry. */
  collectTargets(out: Damageable[]): void {
    for (const entry of this.active.values()) {
      for (const unit of entry.units) {
        if (unit.alive) out.push(unit);
      }
      for (const structure of entry.structures) {
        if (structure.alive) out.push(structure);
      }
    }
    for (const entry of this.loose) {
      if (entry.unit.alive) out.push(entry.unit);
    }
    for (const unit of this.mission) {
      if (unit.alive) out.push(unit);
    }
  }

  /**
   * Spawns a unit not owned by a POI (barracks output, APC troop drops).
   * Land units are refused a water tile outright rather than spawning stuck.
   */
  spawnLoose(unitId: UnitId, x: number, y: number, onGone?: () => void): void {
    if (UNITS[unitId].domain === 'land' && biomeAt(this.noise, x, y) === Biome.Water) {
      // Refused placement still frees the producer, or its cap leaks a slot.
      onGone?.();
      return;
    }

    const rng = makeRng(Math.floor(x) ^ Math.floor(y) ^ 0x77ab);
    this.loose.push({ unit: new EnemyUnit(unitId, x, y, rng, this.enemyDeps), onGone });
  }

  /**
   * Spawns a mission-owned unit and hands the instance back so the mission can
   * watch it. Unlike POI content it is never streamed out, because a contract
   * must not resolve itself when the player briefly turns away.
   */
  spawnMissionUnit(unitId: UnitId, x: number, y: number, destination: Vec2): EnemyUnit | null {
    const spot = UNITS[unitId].domain === 'land' ? this.findDryGround(x, y) : { x, y };
    if (!spot) return null;

    const rng = makeRng(Math.floor(spot.x) ^ Math.floor(spot.y) ^ 0x5c31);
    const unit = new EnemyUnit(unitId, spot.x, spot.y, rng, this.enemyDeps);
    unit.setDestination(destination.x, destination.y);
    this.mission.push(unit);
    return unit;
  }

  update(playerPosition: Vec2 | null, dt: number): void {
    this.scanTimer -= dt;
    if (this.scanTimer <= 0 && playerPosition) {
      this.scanTimer = SCAN_INTERVAL;
      this.scan(playerPosition);
    }

    this.reap();
  }

  /** Activates nearby POIs and releases distant ones. */
  private scan(playerPosition: Vec2): void {
    const nearby = poisInWindow(
      this.noise,
      this.basePosition,
      playerPosition.x,
      playerPosition.y,
      SCAN_REACH,
      this.scratch,
    );

    for (const poi of nearby) {
      const distance = Math.hypot(poi.x - playerPosition.x, poi.y - playerPosition.y);
      if (distance <= ACTIVATE_RADIUS && !this.active.has(poi.id)) {
        this.activate(poi);
      }
    }

    for (const [id, entry] of this.active) {
      const distance = Math.hypot(entry.poi.x - playerPosition.x, entry.poi.y - playerPosition.y);
      if (distance > RELEASE_RADIUS) this.release(id, entry);
    }

    // Factory output belongs to no POI, so it needs its own cull or a long
    // session accumulates every unit ever produced.
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const entry = this.loose[i];
      if (!entry) continue;
      const distance = Math.hypot(
        entry.unit.position.x - playerPosition.x,
        entry.unit.position.y - playerPosition.y,
      );
      if (distance <= RELEASE_RADIUS) continue;
      entry.unit.dispose();
      entry.onGone?.();
      this.loose.splice(i, 1);
    }
  }

  private activate(poi: Poi): void {
    const destroyed = this.memory.get(poi.id) ?? new Set<number>();
    const entry: ActivePoi = { poi, units: [], structures: [], destroyed };

    // Content rng is keyed to the POI, so a re-activated POI rebuilds identically.
    const rng: Rng = hash2(this.noise.seed ^ SALT_POI_CONTENT, poi.x | 0, poi.y | 0);

    poi.placements.forEach((placement, index) => {
      if (destroyed.has(index)) return;

      const x = poi.x + placement.dx;
      const y = poi.y + placement.dy;

      if (placement.structure) {
        // A structure whose exact offset lands in water is nudged to nearby dry
        // ground rather than dropped: silently losing a fuel depot or HQ would
        // delete headline content from the POI.
        const spot = this.findDryGround(x, y);
        if (!spot) return;
        entry.structures.push(
          new Structure(
            placement.structure,
            spot.x,
            spot.y,
            rng,
            this.taggedStructureDeps(poi.id, index),
          ),
        );
        return;
      }

      if (placement.unit) {
        entry.units.push(new EnemyUnit(placement.unit, x, y, rng, this.taggedEnemyDeps(poi.id, index)));
      }
    });

    this.active.set(poi.id, entry);
  }

  /**
   * Nearest dry spot to a requested position, searched in widening rings.
   * Returns null only when the whole neighbourhood is water.
   */
  private findDryGround(x: number, y: number): { x: number; y: number } | null {
    if (isDryLand(biomeAt(this.noise, x, y))) return { x, y };

    for (const radius of [90, 180, 280]) {
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const candidateX = x + Math.sin(angle) * radius;
        const candidateY = y - Math.cos(angle) * radius;
        if (isDryLand(biomeAt(this.noise, candidateX, candidateY))) {
          return { x: candidateX, y: candidateY };
        }
      }
    }

    return null;
  }

  /**
   * Wraps the shared deps so a destruction also records which placement died,
   * without every entity needing to know about POIs.
   */
  private taggedEnemyDeps(poiId: number, index: number): EnemyDeps {
    const base = this.enemyDeps;
    return {
      ...base,
      onDestroyed: (unit, cash, x, y) => {
        this.remember(poiId, index);
        base.onDestroyed(unit, cash, x, y);
      },
    };
  }

  private taggedStructureDeps(poiId: number, index: number): StructureDeps {
    const base = this.structureDeps;
    return {
      ...base,
      onDestroyed: (id, cash, x, y) => {
        this.remember(poiId, index);
        base.onDestroyed(id, cash, x, y);
      },
    };
  }

  private remember(poiId: number, index: number): void {
    let set = this.memory.get(poiId);
    if (!set) {
      set = new Set<number>();
      this.memory.set(poiId, set);
    }
    set.add(index);

    const entry = this.active.get(poiId);
    if (entry) entry.destroyed = set;
  }

  /** Despawns a POI's survivors, keeping its destruction record. */
  private release(id: number, entry: ActivePoi): void {
    for (const unit of entry.units) unit.dispose();
    for (const structure of entry.structures) structure.dispose();
    this.active.delete(id);
  }

  /** Drops dead references so lists stay short. */
  private reap(): void {
    for (const entry of this.active.values()) {
      for (let i = entry.units.length - 1; i >= 0; i--) {
        if (!entry.units[i]?.alive) entry.units.splice(i, 1);
      }
      for (let i = entry.structures.length - 1; i >= 0; i--) {
        if (!entry.structures[i]?.alive) entry.structures.splice(i, 1);
      }
    }

    for (let i = this.loose.length - 1; i >= 0; i--) {
      const entry = this.loose[i];
      if (!entry || entry.unit.alive) continue;
      // Tell the producing factory its slot is free again.
      entry.onGone?.();
      this.loose.splice(i, 1);
    }

    for (let i = this.mission.length - 1; i >= 0; i--) {
      if (!this.mission[i]?.alive) this.mission.splice(i, 1);
    }
  }

  /** Drives AI for everything live. */
  updateEntities(
    playerPosition: Vec2 | null,
    playerVelocity: Vec2,
    playerTarget: Damageable | null,
    neighbours: readonly Damageable[],
    dt: number,
  ): void {
    const updateUnit = (unit: EnemyUnit): void => {
      const target = this.nearestPlayerTarget(unit.position, neighbours) ?? playerTarget;
      const velocity = target === playerTarget ? playerVelocity : this.zeroVelocity;
      unit.update(
        target?.position ?? playerPosition,
        velocity,
        target,
        neighbours,
        dt,
      );
    };

    const updateStructure = (structure: Structure): void => {
      const target = this.nearestPlayerTarget(structure.position, neighbours) ?? playerTarget;
      const velocity = target === playerTarget ? playerVelocity : this.zeroVelocity;
      structure.update(target?.position ?? playerPosition, velocity, target, dt);
    };

    for (const entry of this.active.values()) {
      for (const unit of entry.units) updateUnit(unit);
      for (const structure of entry.structures) updateStructure(structure);
    }

    for (const entry of this.loose) updateUnit(entry.unit);
    for (const unit of this.mission) updateUnit(unit);
  }

  /** Nearest live player-faction target to an enemy shooter. */
  private nearestPlayerTarget(from: Vec2, candidates: readonly Damageable[]): Damageable | null {
    let nearest: Damageable | null = null;
    let distanceSq = Number.POSITIVE_INFINITY;

    for (const candidate of candidates) {
      if (!candidate.alive || candidate.faction !== 'player') continue;
      const dx = candidate.position.x - from.x;
      const dy = candidate.position.y - from.y;
      const next = dx * dx + dy * dy;
      if (next >= distanceSq) continue;
      distanceSq = next;
      nearest = candidate;
    }

    return nearest;
  }
}
