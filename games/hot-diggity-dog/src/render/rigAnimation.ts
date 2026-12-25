import { clamp } from '../core/math';

/**
 * Procedural rig math for the dog.
 *
 * Pure functions so the trot, expressions, and squash respond to testable rules rather than
 * to hand-tuned magic inside the draw loop.
 */

/** Distance the dog travels per full trot cycle, in world units per unit of girth. */
const STRIDE_PER_GIRTH = 1.35;
/** A paw lifts for this fraction of its cycle; the rest is planted and pushing back. */
const LIFT_FRACTION = 0.45;

export interface PawPose {
  /** Along the body: positive is forward. */
  swing: number;
  /** Off the ground — drives both the visual lift and the contact squash. */
  lift: number;
  /** 1 while planted, easing up during the lift. */
  squash: number;
}

/**
 * Pose for one paw.
 *
 * Phase advances with distance travelled, not with time, so feet never skate: a boosting dog
 * takes faster strides and a slowed dog takes lazier ones for free. Diagonal pairs share a
 * phase offset, which is what reads as a trot rather than a hop.
 */
export function pawPose(travelled: number, girth: number, phaseOffset: number): PawPose {
  const stride = Math.max(girth * STRIDE_PER_GIRTH, 1e-3);
  const phase = (travelled / stride + phaseOffset) % 1;
  const cycle = phase < 0 ? phase + 1 : phase;

  if (cycle < LIFT_FRACTION) {
    // Swing phase: the paw arcs forward and off the ground.
    const t = cycle / LIFT_FRACTION;
    return {
      swing: -1 + 2 * t,
      lift: Math.sin(t * Math.PI),
      squash: 1 - 0.35 * Math.sin(t * Math.PI),
    };
  }
  // Stance phase: planted, pushing backward at a constant rate.
  const t = (cycle - LIFT_FRACTION) / (1 - LIFT_FRACTION);
  return { swing: 1 - 2 * t, lift: 0, squash: 1 };
}

/** Phase offsets for front-left, front-right, back-left, back-right — diagonals in step. */
export const TROT_PHASES: readonly number[] = [0, 0.5, 0.5, 0];

export type Expression = 'neutral' | 'happy' | 'scared' | 'dizzy' | 'dead' | 'blink';

export interface ExpressionInputs {
  alive: boolean;
  /** Seconds since the last bite. */
  sinceBite: number;
  /** Distance to the arena wall, in world units. */
  wallDistance: number;
  /** True while a control-affecting debuff is active (P4). */
  dazed: boolean;
  blinking: boolean;
}

const HAPPY_WINDOW = 0.45;
const SCARED_RANGE = 260;

/**
 * Resolve the face.
 *
 * Precedence is deliberate: death outranks everything, then a debuff (the player must see why
 * the controls feel wrong), then eating, then danger. Blinking only shows on an otherwise
 * neutral face, so it never masks a state the player needs.
 */
export function resolveExpression(inputs: ExpressionInputs): Expression {
  if (!inputs.alive) return 'dead';
  if (inputs.dazed) return 'dizzy';
  if (inputs.sinceBite <= HAPPY_WINDOW) return 'happy';
  if (inputs.wallDistance <= SCARED_RANGE) return 'scared';
  return inputs.blinking ? 'blink' : 'neutral';
}

export const EXPRESSION_FRAMES: Record<Expression, string> = {
  neutral: 'dog_eyes_neutral',
  happy: 'dog_eyes_happy',
  scared: 'dog_eyes_scared',
  dizzy: 'dog_eyes_dizzy',
  dead: 'dog_eyes_dead',
  blink: 'dog_eyes_blink',
};

export interface BodyStretch {
  along: number;
  across: number;
}

/**
 * Squash and stretch.
 *
 * Boost stretches along travel and pinches across it, conserving apparent volume so the dog
 * reads as fast rather than as scaled up. A tier-up pops the other way, and the two compose.
 */
export function bodyStretch(boosting: boolean, tierPop: number): BodyStretch {
  const boost = boosting ? 0.16 : 0;
  const pop = clamp(tierPop, 0, 1) * 0.3;
  return {
    along: 1 + boost - pop * 0.5,
    across: 1 - boost * 0.7 + pop,
  };
}

/** Seconds a dead rival takes to fade. Short, because its body stopped being solid at once. */
const DEATH_FADE = 0.35;

/**
 * Opacity of a whole dog.
 *
 * Fresh spawns pulse until they can be hurt, at a gentle rate that is safe for photosensitive
 * players, or hold steady with reduced motion. The dead fade away.
 */
export function dogOpacity(
  sinceDeath: number,
  spawnSafe: boolean,
  time: number,
  reducedMotion: boolean,
): number {
  if (sinceDeath > 0) return clamp(1 - sinceDeath / DEATH_FADE, 0, 1);
  if (!spawnSafe) return 1;
  return reducedMotion ? 0.6 : 0.65 + 0.25 * Math.cos(time * Math.PI * 4);
}

/** Ear deflection from how hard the dog is turning, clamped so ears never spin. */
export function earFlap(angularVelocity: number, maxDeflection = 0.5): number {
  return clamp(angularVelocity * 0.09, -maxDeflection, maxDeflection);
}
