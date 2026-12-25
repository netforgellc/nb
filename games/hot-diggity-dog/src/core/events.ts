import type { PickupKind, PowerUpKind } from '../entities/Pickup';

/** Cause of death, for kill feed copy and camera shake weighting. */
export type DeathCause = 'body' | 'head' | 'wall';

/** What a power-up pickup did, per the SPEC §4 interaction rules. */
export type PowerUpOutcome = 'applied' | 'refreshed' | 'cancelled' | 'instant';

export type SimEvent =
  | {
      type: 'bite';
      dogId: number;
      kind: PickupKind;
      lengthGained: number;
      scored: number;
      comboMult: number;
    }
  | { type: 'powerUp'; dogId: number; kind: PowerUpKind; outcome: PowerUpOutcome }
  | { type: 'tierUp'; dogId: number; tier: number }
  | { type: 'boostDrop'; dogId: number; pickupId: number }
  | { type: 'death'; dogId: number; killerId: number; cause: DeathCause; scattered: number }
  /** A rival died on this dog. Emitted beside the victim's `death`, never for a mutual crash. */
  | { type: 'kill'; dogId: number; victimId: number; bonus: number }
  | { type: 'respawn'; dogId: number }
  | { type: 'goldenSpawn'; pickupId: number; x: number; y: number }
  | { type: 'wallBounce'; dogId: number };

/**
 * Per-step event queue. Cleared at the top of each step, so renderer and HUD read the
 * events produced by the step they just advanced through.
 */
export class EventBus {
  private queue: SimEvent[] = [];

  emit(event: SimEvent): void {
    this.queue.push(event);
  }

  get events(): readonly SimEvent[] {
    return this.queue;
  }

  clear(): void {
    this.queue.length = 0;
  }
}
