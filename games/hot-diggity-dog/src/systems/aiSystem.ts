import type { World } from '../core/World';
import { angleDelta, wrapAngle } from '../core/math';
import type { BotBrain, BotPersonality, BotState, Dog } from '../entities/Dog';
import { respawnDog } from '../entities/Dog';
import { isFoodKind } from '../entities/Pickup';
import { POWER_UPS } from '../entities/Effect';

/** Pun pool, SPEC Appendix A. */
export const BOT_NAMES: readonly string[] = [
  'Frank',
  'Bun-Bun',
  'Sir Barks',
  'Relish',
  'Coney',
  'Chili Dog',
  'Sir Loin',
  'Mustard',
  'Sausage',
  'Kraut',
  'Weiner',
  'Pickles',
  'Brat',
  'Ketchup',
  'Sesame',
  'Gherkin',
  'Nacho',
  'Biscuit',
  'Noodle',
  'Pretzel',
  'Waffle',
  'Chorizo',
  'Bagel',
  'Meatball',
  'Slaw',
];

/** Weight tweaks per personality — the same brain, different appetites. */
const PERSONALITIES: Record<
  BotPersonality,
  { food: number; hunt: number; caution: number; boost: number }
> = {
  greedy: { food: 1.5, hunt: 0.6, caution: 0.9, boost: 0.35 },
  aggro: { food: 0.8, hunt: 1.7, caution: 0.6, boost: 0.7 },
  cowardly: { food: 1.0, hunt: 0.2, caution: 1.8, boost: 0.2 },
  trickster: { food: 1.1, hunt: 1.1, caution: 1.1, boost: 0.5 },
};

const PERSONALITY_IDS = Object.keys(PERSONALITIES) as BotPersonality[];

export function createBrain(index: number, rng: { next(): number }): BotBrain {
  const personality = PERSONALITY_IDS[index % PERSONALITY_IDS.length] ?? 'greedy';
  return {
    personality,
    state: 'FORAGE',
    nextThinkAt: 0,
    desiredHeading: rng.next() * Math.PI * 2,
    boost: false,
    wanderPhase: rng.next() * Math.PI * 2,
    targetDogId: 0,
  };
}

/**
 * Bot brains: a small FSM feeding blended steering behaviours.
 *
 * Re-plans at `ai.updateHz` rather than every step and holds the decision in between, which is
 * both the CPU budget and the reason bots read as committed rather than twitchy. Whiskers are
 * the only collision awareness — a bot that queried every segment would play perfectly and stop
 * being fun to hunt.
 */
export function aiSystem(world: World, dt: number): void {
  const { ai } = world.config;
  const interval = 1 / ai.updateHz;

  for (const dog of world.dogs.values()) {
    const brain = dog.brain;
    if (brain === undefined) continue;

    if (!dog.alive) {
      if (dog.respawnAt === 0) dog.respawnAt = world.time + ai.respawnDelay;
      else if (world.time >= dog.respawnAt) respawnBot(world, dog);
      continue;
    }

    if (world.time >= brain.nextThinkAt) {
      brain.nextThinkAt = world.time + interval;
      think(world, dog, brain);
    }

    // Hold the planned heading between re-plans; the sim still turns at its own rate.
    dog.targetHeading = brain.desiredHeading;
    dog.boostHeld = brain.boost && dog.length > world.config.minBoostLength + 2;
    brain.wanderPhase += dt * 0.9;
  }
}

const RESPAWN_ATTEMPTS = 16;

function respawnBot(world: World, dog: Dog): void {
  const spot = findRespawnPoint(world);
  respawnDog(world.config, dog, spot.x, spot.y, world.rng.next() * Math.PI * 2, world.time);
  world.events.emit({ type: 'respawn', dogId: dog.id });
}

/**
 * Somewhere clear of every body and out of the player's sight.
 *
 * Takes the roomiest of a handful of random spots if none is fully clear, so a crowded arena
 * still gets its bots back.
 */
function findRespawnPoint(world: World): { x: number; y: number } {
  const { arenaRadius, ai } = world.config;
  let best = { x: 0, y: 0 };
  let bestRoom = -1;

  for (let attempt = 0; attempt < RESPAWN_ATTEMPTS && bestRoom < 1; attempt += 1) {
    const distance = Math.sqrt(world.rng.next()) * arenaRadius * 0.86;
    const angle = world.rng.next() * Math.PI * 2;
    const x = Math.cos(angle) * distance;
    const y = Math.sin(angle) * distance;
    const room = roomAt(world, x, y, ai.respawnClearance, ai.respawnPlayerDistance);
    if (room > bestRoom) {
      best = { x, y };
      bestRoom = room;
    }
  }
  return best;
}

/** 1 when a spot meets both distances, less the more it misses the worse of them by. */
function roomAt(
  world: World,
  x: number,
  y: number,
  clearance: number,
  playerDistance: number,
): number {
  let room = 1;
  for (const other of world.dogs.values()) {
    if (!other.alive) continue;
    if (other.isPlayer)
      room = Math.min(room, Math.hypot(other.x - x, other.y - y) / playerDistance);
  }
  const { segmentHash } = world;
  const hits = segmentHash.query(x, y, clearance);
  for (let hit = 0; hit < hits; hit += 1) {
    const item = segmentHash.results[hit] ?? 0;
    const gap = Math.hypot(segmentHash.x(item) - x, segmentHash.y(item) - y);
    room = Math.min(room, gap / clearance);
  }
  return room;
}

function think(world: World, dog: Dog, brain: BotBrain): void {
  const traits = PERSONALITIES[brain.personality];
  const { ai, arenaRadius } = world.config;

  const threat = nearestThreat(world, dog);
  const prey = traits.hunt > 0.4 ? nearestPrey(world, dog, ai.huntRange) : null;
  const food = nearestPickup(world, dog);
  const edgeDistance = arenaRadius - Math.hypot(dog.x, dog.y);
  const blocked = whiskerBlocked(world, dog);

  brain.state = chooseState(threat !== null, prey !== null, blocked, edgeDistance, dog.bodyRadius);
  brain.boost = false;

  let goal = brain.desiredHeading;

  switch (brain.state) {
    case 'PANIC':
      // Hard turn away from whatever is in front, and spend length to get clear.
      goal = dog.heading + (blocked === 'left' ? 1 : -1) * (Math.PI / 2);
      brain.boost = world.rng.next() < traits.boost + 0.3;
      break;
    case 'FLEE':
      if (threat !== null) {
        goal = Math.atan2(dog.y - threat.y, dog.x - threat.x);
        brain.boost = world.rng.next() < traits.boost;
      }
      break;
    case 'HUNT':
      if (prey !== null) {
        // Aim ahead of the victim's head so the cut-off actually lands.
        const lead = prey.speed * 0.6;
        goal = Math.atan2(
          prey.y + Math.sin(prey.heading) * lead - dog.y,
          prey.x + Math.cos(prey.heading) * lead - dog.x,
        );
        brain.boost = world.rng.next() < traits.boost;
      }
      break;
    case 'FORAGE':
      if (food !== null) goal = Math.atan2(food.y - dog.y, food.x - dog.x);
      else goal = dog.heading;
      break;
  }

  // Wall avoidance always applies: the boundary kills, and a bot that forgets it looks broken.
  if (edgeDistance < dog.bodyRadius * 14) {
    const inward = Math.atan2(-dog.y, -dog.x);
    // Boldness is about rivals. Scaling this down too is what drove aggro bots into the fence.
    const caution = Math.max(1, traits.caution);
    const urgency = Math.min(1, (1 - edgeDistance / (dog.bodyRadius * 14)) * caution);
    goal = wrapAngle(goal + angleDelta(goal, inward) * urgency);
  }

  // A little noise so 25 bots do not converge into one flock.
  const wander = Math.sin(brain.wanderPhase) * world.config.ai.wanderStrength * 0.35;
  brain.desiredHeading = wrapAngle(goal + wander);
}

function chooseState(
  threatened: boolean,
  hasPrey: boolean,
  blocked: 'left' | 'right' | null,
  edgeDistance: number,
  bodyRadius: number,
): BotState {
  if (blocked !== null) return 'PANIC';
  if (edgeDistance < bodyRadius * 5) return 'PANIC';
  if (threatened) return 'FLEE';
  if (hasPrey) return 'HUNT';
  return 'FORAGE';
}

/**
 * Three forward feelers against foreign bodies.
 *
 * Returns which side is obstructed, so PANIC knows which way to swerve. Each feeler is sampled
 * at three depths: checking only its tip lets a close body slip underneath the sensor.
 */
export function whiskerBlocked(world: World, dog: Dog): 'left' | 'right' | null {
  const { ai } = world.config;
  const reach = dog.bodyRadius * ai.whiskerReach;

  for (const offset of [0, -ai.whiskerSpread, ai.whiskerSpread]) {
    const angle = dog.heading + offset;
    for (const depth of [0.35, 0.65, 1]) {
      const tipX = dog.x + Math.cos(angle) * reach * depth;
      const tipY = dog.y + Math.sin(angle) * reach * depth;
      const hits = world.segmentHash.query(tipX, tipY, dog.bodyRadius * 2.2);

      for (let hit = 0; hit < hits; hit += 1) {
        const item = world.segmentHash.results[hit] ?? 0;
        const owner = world.segmentHash.owner(item);
        if (owner === dog.id) continue;
        const other = world.dogs.get(owner);
        if (other === undefined || !other.alive) continue;
        return offset > 0 ? 'right' : 'left';
      }
    }
  }
  return null;
}

/** The closest dog big enough to be dangerous. */
function nearestThreat(world: World, dog: Dog): Dog | null {
  const { ai } = world.config;
  let best: Dog | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const other of world.dogs.values()) {
    if (other.id === dog.id || !other.alive) continue;
    if (other.tier - dog.tier < ai.fleeTierGap) continue;
    const distance = Math.hypot(other.x - dog.x, other.y - dog.y);
    if (distance < bestDistance && distance < ai.huntRange) {
      best = other;
      bestDistance = distance;
    }
  }
  return best;
}

/** The closest dog small enough to cut off. */
function nearestPrey(world: World, dog: Dog, range: number): Dog | null {
  let best: Dog | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const other of world.dogs.values()) {
    if (other.id === dog.id || !other.alive) continue;
    if (other.tier >= dog.tier) continue;
    if (world.time < other.invulnUntil) continue;
    const distance = Math.hypot(other.x - dog.x, other.y - dog.y);
    if (distance < bestDistance && distance < range) {
      best = other;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * True when a point is too tight a turn to reach: chasing it would mean circling it forever.
 * The bot picks something else, and can come back once it has a better angle.
 */
function insideTurningCircle(world: World, dog: Dog, x: number, y: number): boolean {
  const radius = dog.speed / (world.config.turnRateRad * dog.mods.turnMult);
  const reach = dog.headRadius + world.config.bite.margin;
  if (radius <= reach) return false;

  const sideX = -Math.sin(dog.heading) * radius;
  const sideY = Math.cos(dog.heading) * radius;
  const gap = Math.min(
    Math.hypot(x - dog.x - sideX, y - dog.y - sideY),
    Math.hypot(x - dog.x + sideX, y - dog.y + sideY),
  );
  return gap < radius - reach;
}

/**
 * The most attractive nearby pickup.
 *
 * Value is weighted against distance, and hazards score negative so bots steer around the same
 * traps players do.
 */
function nearestPickup(world: World, dog: Dog): { x: number; y: number } | null {
  const hits = world.pickupHash.query(dog.x, dog.y, 760);
  let best: { x: number; y: number } | null = null;
  let bestScore = 0;

  for (let hit = 0; hit < hits; hit += 1) {
    const index = world.pickupHash.tag(world.pickupHash.results[hit] ?? 0);
    const pickup = world.pickups[index];
    if (pickup === undefined || !pickup.active) continue;

    let value = 1;
    if (pickup.kind === 'golden') value = 9;
    else if (pickup.kind === 'bigdog') value = 3;
    else if (!isFoodKind(pickup.kind)) value = POWER_UPS[pickup.kind].positive ? 4 : -6;

    if (insideTurningCircle(world, dog, pickup.x, pickup.y)) continue;
    const distance = Math.max(40, Math.hypot(pickup.x - dog.x, pickup.y - dog.y));
    const score = value / distance;
    if (score > bestScore) {
      bestScore = score;
      best = { x: pickup.x, y: pickup.y };
    }
  }
  return best;
}
