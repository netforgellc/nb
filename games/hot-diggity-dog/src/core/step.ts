import type { ModeConfig } from '../config/modes';
import { MODES } from '../config/modes';
import type { World } from './World';
import { aiSystem } from '../systems/aiSystem';
import { bodyFollowSystem } from '../systems/bodyFollowSystem';
import { boostSystem } from '../systems/boostSystem';
import { collisionSystem } from '../systems/collisionSystem';
import { powerupSystem } from '../systems/powerupSystem';
import { scoreSystem } from '../systems/scoreSystem';
import { spawnSystem } from '../systems/spawnSystem';
import { steeringSystem } from '../systems/steeringSystem';

/** Simulation runs at a fixed 60 Hz regardless of display refresh. */
export const FIXED_STEP = 1 / 60;

/** Frame-time ceiling. A stalled tab resumes instead of simulating the whole gap. */
export const MAX_FRAME_TIME = 0.25;

/**
 * One deterministic step.
 *
 * Order follows SPEC §5: input → ai → steering → boost → bodyFollow → spawn → collision →
 * powerup → score → death. `input` is written by the caller before the step; `death` is resolved
 * inside collision, which is where a kill is actually discovered. Time advances by exactly
 * `FIXED_STEP`, never by wall-clock.
 */
export function stepWorld(world: World, mode: ModeConfig = MODES.solo): void {
  world.events.clear();

  aiSystem(world, FIXED_STEP);
  steeringSystem(world, FIXED_STEP);
  boostSystem(world, FIXED_STEP);
  bodyFollowSystem(world, FIXED_STEP);
  spawnSystem(world, FIXED_STEP, mode);
  collisionSystem(world);
  powerupSystem(world, FIXED_STEP);
  scoreSystem(world);

  world.time += FIXED_STEP;
  world.tick += 1;
}

/**
 * Drains elapsed real time into whole steps.
 *
 * `beforeStep` runs immediately before each step, which is where the renderer captures the
 * outgoing state and input is sampled — so after the loop the captured snapshot is exactly
 * one step behind and the returned leftover is a true interpolation alpha.
 *
 * Returns the leftover accumulator; divide by `FIXED_STEP` for the alpha.
 */
export function advanceWorld(
  world: World,
  elapsed: number,
  accumulator: number,
  beforeStep?: (world: World) => void,
  mode: ModeConfig = MODES.solo,
  afterStep?: (world: World) => void,
): number {
  let pending = accumulator + Math.min(elapsed, MAX_FRAME_TIME);
  while (pending >= FIXED_STEP) {
    beforeStep?.(world);
    stepWorld(world, mode);
    afterStep?.(world);
    pending -= FIXED_STEP;
  }
  return pending;
}
