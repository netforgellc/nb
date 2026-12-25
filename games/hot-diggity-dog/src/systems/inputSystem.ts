import type { Intent } from '../input/InputManager';
import type { Dog } from '../entities/Dog';

/**
 * Applies a resolved intent to the player's dog.
 *
 * Runs before the step, writing only `targetHeading` and `boostHeld` — the sim decides what
 * those produce. A null heading holds the current one, so releasing the keys coasts rather
 * than snapping to a default direction. Reversed steering (Dizzy Bone) is applied by
 * `powerupSystem` in P4, at the sim layer, not here (SPEC §9).
 */
export function inputSystem(player: Dog | undefined, intent: Intent): void {
  if (player === undefined || !player.alive) return;
  if (intent.targetHeading !== null) player.targetHeading = intent.targetHeading;
  player.boostHeld = intent.boostHeld;
}
