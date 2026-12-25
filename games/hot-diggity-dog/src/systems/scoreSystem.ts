import { applyTier } from '../entities/Dog';
import type { Dog } from '../entities/Dog';
import type { World } from '../core/World';

/** Score for one bite (SPEC §3, resolved per pickup). */
export function biteScore(lengthGained: number, tier: number, comboMult: number): number {
  return Math.floor(lengthGained * tier * comboMult);
}

/** Reward a dog for cutting off a rival (SPEC §3). Bigger victims are worth more. */
export function awardKill(world: World, killer: Dog, victim: Dog): void {
  const bonus = Math.floor(world.config.killBonusPerTier * victim.tier * killer.mods.scoreMult);
  killer.score += bonus;
  world.events.emit({ type: 'kill', dogId: killer.id, victimId: victim.id, bonus });
}

/**
 * Advances the combo meter for a bite and returns the multiplier the bite scores at.
 *
 * A bite inside the window raises the meter first, then scores at the raised value, so a
 * chain rewards immediately instead of one bite late.
 */
export function registerBite(world: World, dog: Dog): number {
  const { window, maxMult } = world.config.combo;
  const withinWindow = world.time - dog.lastBiteAt <= window;
  dog.comboMult = withinWindow ? Math.min(dog.comboMult + 1, maxMult) : 1;
  dog.lastBiteAt = world.time;
  return dog.comboMult;
}

/**
 * Decays stale combos and promotes size tiers.
 *
 * Runs after collision so a tier-up is emitted in the same step as the bite that earned it.
 */
export function scoreSystem(world: World): void {
  for (const dog of world.dogs.values()) {
    if (!dog.alive) continue;

    if (dog.comboMult > 1 && world.time - dog.lastBiteAt > world.config.combo.window) {
      dog.comboMult = 1;
    }

    const previousTier = dog.tier;
    const tier = applyTier(world.config, dog);
    if (tier !== previousTier) {
      world.events.emit({ type: 'tierUp', dogId: dog.id, tier });
    }
  }
}
