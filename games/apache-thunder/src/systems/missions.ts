/**
 * Ad-hoc missions discovered in the world (SPEC §8).
 *
 * A POI offers one deterministic mission. Flying inside the discovery radius
 * reveals it; entering the trigger radius accepts it implicitly. Only one
 * mission is active at a time, keeping the tracker unambiguous.
 */

import { hash2i } from '@/core/rng';
import { clamp, type Vec2 } from '@/core/math';
import type { Damageable } from '@/entities/combatTypes';
import type { EnemyUnit } from '@/entities/enemy';
import type { FriendlyVehicle } from '@/entities/friendlyVehicle';
import type { Helicopter } from '@/entities/helicopter';
import { DESTROY_TARGET, MISSIONS, MISSION_OPTIONS, type MissionKind } from '@/data/missions';
import type { StructureId } from '@/data/structures';
import type { UnitId } from '@/data/units';
import type { Poi } from '@/world/pois';

const DISCOVER_RADIUS = 1500;
const ACCEPT_RADIUS = 900;
const DELIVER_RADIUS = 180;
const CAMP_GUARD_RADIUS = 620;
/**
 * Seconds a resolved contract keeps the tracker before the next POI may take
 * it. Long enough to read the outcome, short enough not to mask a new offer.
 */
const OUTCOME_HOLD = 4;

export type MissionState = 'offered' | 'active' | 'complete' | 'failed';

export interface Mission {
  poiId: number;
  kind: MissionKind;
  title: string;
  objective: string;
  reward: number;
  reputation: number;
  timeRemaining: number;
  progress: number;
  required: number;
  /**
   * How `progress`/`required` should be read. `seconds` missions accumulate
   * hold time; `count` missions tally objectives. The tracker draws these
   * differently, and only `seconds` needs flooring for display.
   */
  metric: 'count' | 'seconds';
  state: MissionState;
  target: Vec2;
  failReason: string;
}

/**
 * Per-frame snapshot for the HUD tracker.
 *
 * Deliberately structured rather than a formatted string: the tracker needs the
 * raw numbers to draw a progress bar, and `near` to decide how loudly to
 * present the mission.
 */
export interface MissionStatus {
  title: string;
  /** Objective prose; the tally is carried by `fraction`/`progress`, not text. */
  objective: string;
  state: MissionState;
  metric: 'count' | 'seconds';
  /** Display-rounded tally or elapsed seconds. */
  progress: number;
  required: number;
  /** Completion in 0..1, safe to use directly as a bar width. */
  fraction: number;
  /** Countdown deadline; 0 when the mission is untimed. */
  timeRemaining: number;
  failReason: string;
  /** Distance to the objective in world units. */
  distance: number;
  /** Bearing to the objective in radians, 0 = north. */
  bearing: number;
  /** True inside the accept radius: the player is at the objective. */
  near: boolean;
}

export interface MissionHooks {
  onReward: (kind: MissionKind, cash: number, reputation: number, progress: number) => void;
  requestUnit: (unit: UnitId, x: number, y: number, destination: Vec2) => EnemyUnit | null;
  requestEscort: (x: number, y: number, destination: Vec2) => FriendlyVehicle | null;
  onDiscovered: (poiId: number) => void;
  showPows: (x: number, y: number, count: number) => void;
  boardPowMarker: () => void;
  clearPows: () => void;
}

export function missionKindFor(poi: Poi): MissionKind | null {
  const options = MISSION_OPTIONS[poi.kind];
  if (!options || options.length === 0) return null;
  const index = hash2i(poi.id, poi.x | 0, poi.y | 0) % options.length;
  return options[index] ?? null;
}

export class MissionSystem {
  private current: Mission | null = null;
  private readonly settled = new Set<number>();
  /** Counts down after a contract resolves; see `offerNearby`. */
  private outcomeHold = 0;

  private convoyUnits: EnemyUnit[] = [];
  private escapeUnit: EnemyUnit | null = null;
  private escort: FriendlyVehicle | null = null;
  private defendUnits: EnemyUnit[] = [];
  private defendWaveTimer = 0;
  private targetStructureId: StructureId | null = null;
  private powsAtCamp = 0;

  readonly log: { title: string; outcome: MissionState; reward: number }[] = [];

  constructor(
    private readonly heli: Helicopter,
    private readonly basePosition: Vec2,
    private readonly hooks: MissionHooks,
  ) {
    heli.onCargoLost = () => {
      if (this.current?.kind === 'rescue' && this.current.state === 'active') {
        this.current.progress = Math.max(0, this.current.progress - 1);
      }
    };
  }

  get active(): Mission | null {
    return this.current;
  }

  update(nearbyPois: readonly Poi[], worldTargets: readonly Damageable[], dt: number): void {
    // A tumbling wreck is not eligible for contracts. Without this, the drift
    // during a crash can discover, accept, or advance a mission that is about
    // to be aborted anyway.
    if (!this.heli.alive) return;

    if (this.outcomeHold > 0) this.outcomeHold = Math.max(0, this.outcomeHold - dt);
    this.offerNearby(nearbyPois);
    const mission = this.current;
    if (!mission) return;

    if (mission.state === 'offered') {
      const distance = Math.hypot(
        mission.target.x - this.heli.position.x,
        mission.target.y - this.heli.position.y,
      );
      if (distance <= ACCEPT_RADIUS) this.begin(mission);
      return;
    }

    if (mission.state !== 'active') return;

    if (mission.timeRemaining > 0) {
      mission.timeRemaining -= dt;
      if (mission.timeRemaining <= 0) {
        this.fail('time expired');
        return;
      }
    }

    switch (mission.kind) {
      case 'rescue':
        this.updateRescue(mission, worldTargets);
        break;
      case 'convoy':
        this.updateConvoy(mission);
        break;
      case 'assassinate':
        this.updateAssassinate(mission);
        break;
      case 'escort':
        this.updateEscort(mission);
        break;
      case 'recon':
        this.updateHold(mission, dt);
        break;
      case 'defend':
        this.updateDefend(mission, dt);
        break;
      case 'destroy':
      case 'sabotage':
        break;
    }
  }

  private offerNearby(nearbyPois: readonly Poi[]): void {
    // A resolved contract owns the tracker briefly so the player can actually
    // read COMPLETE/FAILED. Without this the next POI in range replaces the
    // card on the very next frame and the outcome is never seen.
    if (this.outcomeHold > 0) return;
    if (this.current && this.current.state !== 'complete' && this.current.state !== 'failed') return;

    let best: Poi | null = null;
    let bestDistance = DISCOVER_RADIUS;

    for (const poi of nearbyPois) {
      if (this.settled.has(poi.id)) continue;
      const distance = Math.hypot(poi.x - this.heli.position.x, poi.y - this.heli.position.y);
      if (distance > bestDistance || !missionKindFor(poi)) continue;
      best = poi;
      bestDistance = distance;
    }

    if (!best) return;
    const kind = missionKindFor(best);
    if (!kind) return;

    const def = MISSIONS[kind];
    this.hooks.onDiscovered(best.id);

    this.current = {
      poiId: best.id,
      kind,
      title: def.title,
      objective: def.objective,
      reward: def.reward,
      reputation: def.reputation,
      timeRemaining: def.timeLimit,
      progress: 0,
      required: def.holdSeconds ?? def.required,
      metric: def.holdSeconds != null ? 'seconds' : 'count',
      state: 'offered',
      target: { x: best.x, y: best.y },
      failReason: '',
    };

    this.targetStructureId = def.targetStructure ?? DESTROY_TARGET[best.kind] ?? null;
  }

  private begin(mission: Mission): void {
    mission.state = 'active';

    switch (mission.kind) {
      case 'rescue':
        this.powsAtCamp = mission.required;
        this.hooks.showPows(mission.target.x, mission.target.y, mission.required);
        break;

      case 'convoy': {
        const destination = this.escapeVector(mission.target);
        for (let i = 0; i < mission.required; i++) {
          const unit = this.hooks.requestUnit(
            i === 0 ? 'apc' : 'jeep',
            mission.target.x + (i - 1) * 130,
            mission.target.y + (i - 1) * 90,
            destination,
          );
          if (unit) this.convoyUnits.push(unit);
        }
        break;
      }

      case 'assassinate':
        this.escapeUnit = this.hooks.requestUnit(
          'jeep',
          mission.target.x,
          mission.target.y,
          this.escapeVector(mission.target),
        );
        break;

      case 'escort':
        this.escort = this.hooks.requestEscort(mission.target.x, mission.target.y, this.basePosition);
        for (let i = 0; i < 3; i++) {
          const angle = (i / 3) * Math.PI * 2;
          const x = mission.target.x + Math.sin(angle) * 900;
          const y = mission.target.y - Math.cos(angle) * 900;
          this.hooks.requestUnit(i === 0 ? 'apc' : 'jeep', x, y, this.basePosition);
        }
        break;

      case 'defend':
        this.spawnDefenceWave(mission);
        this.defendWaveTimer = 12;
        break;

      default:
        break;
    }
  }

  private escapeVector(from: Vec2): Vec2 {
    const dx = from.x - this.basePosition.x;
    const dy = from.y - this.basePosition.y;
    const length = Math.max(1, Math.hypot(dx, dy));
    return { x: from.x + (dx / length) * 3200, y: from.y + (dy / length) * 3200 };
  }

  private updateRescue(mission: Mission, worldTargets: readonly Damageable[]): void {
    const guardsRemain = worldTargets.some(
      (target) =>
        target.alive &&
        target.faction === 'enemy' &&
        Math.hypot(target.position.x - mission.target.x, target.position.y - mission.target.y) <=
          CAMP_GUARD_RADIUS,
    );

    if (!guardsRemain && this.powsAtCamp > 0) {
      const distance = Math.hypot(
        mission.target.x - this.heli.position.x,
        mission.target.y - this.heli.position.y,
      );
      if (distance <= 260 && this.heli.speed < 90) {
        this.powsAtCamp--;
        this.heli.boardPow();
        this.hooks.boardPowMarker();
        mission.progress++;
      }
    }

    const atBase = Math.hypot(
      this.basePosition.x - this.heli.position.x,
      this.basePosition.y - this.heli.position.y,
    );
    if (atBase <= DELIVER_RADIUS && this.heli.powsAboard > 0) {
      const delivered = this.heli.unloadPows();
      mission.progress = delivered;
      if (delivered > 0) this.complete(mission, delivered / mission.required);
      else this.fail('all prisoners lost');
    }
  }

  private updateConvoy(mission: Mission): void {
    let destroyed = 0;
    for (const unit of this.convoyUnits) {
      if (!unit.alive) destroyed++;
      else if (unit.reachedDestination) {
        this.fail('convoy escaped');
        return;
      }
    }
    mission.progress = destroyed;
    if (destroyed >= mission.required) this.complete(mission, 1);
  }

  private updateAssassinate(mission: Mission): void {
    const unit = this.escapeUnit;
    if (!unit) return;
    if (!unit.alive) {
      mission.progress = 1;
      this.complete(mission, 1);
    } else if (unit.reachedDestination) {
      this.fail('target escaped');
    }
  }

  private updateEscort(mission: Mission): void {
    const vehicle = this.escort;
    if (!vehicle) return;
    if (!vehicle.alive) this.fail('escort destroyed');
    else if (vehicle.arrived) {
      mission.progress = 1;
      this.complete(mission, 1);
    }
  }

  private updateHold(mission: Mission, dt: number): void {
    const def = MISSIONS[mission.kind];
    const radius = def.holdRadius ?? 500;
    const distance = Math.hypot(
      mission.target.x - this.heli.position.x,
      mission.target.y - this.heli.position.y,
    );

    if (distance <= radius) {
      mission.progress = Math.min(mission.required, mission.progress + dt);
      if (mission.progress >= mission.required) this.complete(mission, 1);
    } else {
      mission.progress = Math.max(0, mission.progress - dt * 0.6);
    }
  }

  private updateDefend(mission: Mission, dt: number): void {
    this.updateHold(mission, dt);
    if (mission.state !== 'active') return;

    this.defendWaveTimer -= dt;
    if (this.defendWaveTimer <= 0) {
      this.defendWaveTimer = 12;
      this.spawnDefenceWave(mission);
    }
  }

  private spawnDefenceWave(mission: Mission): void {
    for (let i = 0; i < 3; i++) {
      const angle = (i / 3) * Math.PI * 2 + this.defendUnits.length * 0.31;
      const x = mission.target.x + Math.sin(angle) * 1050;
      const y = mission.target.y - Math.cos(angle) * 1050;
      const unit = this.hooks.requestUnit(i === 0 ? 'apc' : 'jeep', x, y, mission.target);
      if (unit) this.defendUnits.push(unit);
    }
  }

  notifyStructureDestroyed(structureId: StructureId, x: number, y: number): void {
    const mission = this.current;
    if (!mission || mission.state !== 'active') return;
    if (mission.kind !== 'destroy' && mission.kind !== 'sabotage') return;
    if (!this.targetStructureId || structureId !== this.targetStructureId) return;
    if (Math.hypot(x - mission.target.x, y - mission.target.y) > 900) return;

    mission.progress = 1;
    this.complete(mission, 1);
  }

  private complete(mission: Mission, payoutScale: number): void {
    mission.state = 'complete';
    const cash = Math.round(mission.reward * payoutScale);
    this.hooks.onReward(mission.kind, cash, mission.reputation, mission.progress);
    this.log.push({ title: mission.title, outcome: 'complete', reward: cash });
    this.settle(mission);
  }

  private fail(reason: string): void {
    const mission = this.current;
    if (!mission) return;
    mission.state = 'failed';
    mission.failReason = reason;
    this.log.push({ title: mission.title, outcome: 'failed', reward: 0 });
    this.settle(mission);
  }

  /** Fails the live contract when the run ends (player destroyed/out of fuel). */
  abortActive(reason: string): void {
    if (this.current?.state === 'active' || this.current?.state === 'offered') {
      this.fail(reason);
    }
  }

  private settle(mission: Mission): void {
    this.settled.add(mission.poiId);
    // Both completion and failure funnel through here, so this is the one place
    // the outcome-display hold needs arming.
    this.outcomeHold = OUTCOME_HOLD;
    this.escort?.dispose();
    this.hooks.clearPows();
    this.convoyUnits = [];
    this.escapeUnit = null;
    this.escort = null;
    this.defendUnits = [];
    this.targetStructureId = null;
    this.powsAtCamp = 0;
  }

  /**
   * Live snapshot for the HUD, or null when no mission is on offer.
   *
   * `metric` replaces what used to be a hardcoded list of hold-type mission
   * kinds here, so adding a timed objective no longer needs an edit in this
   * method.
   */
  status(): MissionStatus | null {
    const mission = this.current;
    if (!mission) return null;

    const progress = mission.metric === 'seconds' ? Math.floor(mission.progress) : mission.progress;
    const dx = mission.target.x - this.heli.position.x;
    const dy = mission.target.y - this.heli.position.y;
    const distance = Math.hypot(dx, dy);

    return {
      title: mission.title,
      objective: mission.objective,
      state: mission.state,
      metric: mission.metric,
      progress,
      required: Math.round(mission.required),
      fraction: clamp(mission.progress / Math.max(1, mission.required), 0, 1),
      timeRemaining: mission.timeRemaining,
      failReason: mission.failReason,
      distance,
      bearing: Math.atan2(dx, -dy),
      near: distance <= ACCEPT_RADIUS,
    };
  }

  updateOwnedEntities(dt: number): void {
    this.escort?.update(dt);
  }

  collectTargets(out: Damageable[]): void {
    if (this.escort?.alive) out.push(this.escort);
  }
}
