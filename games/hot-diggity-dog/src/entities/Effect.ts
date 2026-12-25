import type { PowerUpKind } from './Pickup';

/**
 * What an effect changes. One axis carries at most one active effect per dog, because a
 * positive and a negative on the same axis cancel on pickup (SPEC §4).
 */
export type EffectAxis =
  'speed' | 'turn' | 'score' | 'magnet' | 'invuln' | 'control' | 'length' | 'trail';

export interface PowerUpDef {
  id: PowerUpKind;
  axis: EffectAxis;
  /** Seconds. Zero means the effect applies once, on pickup. */
  duration: number;
  /** Multiplier for scalar axes, radius for magnet, fraction for length. */
  magnitude: number;
  positive: boolean;
  /** HUD chip label. */
  label: string;
}

export interface ActiveEffect {
  id: PowerUpKind;
  axis: EffectAxis;
  until: number;
  magnitude: number;
  positive: boolean;
}

/** SPEC §4.2–4.3, verbatim. */
export const POWER_UPS: Record<PowerUpKind, PowerUpDef> = {
  watermelon: {
    id: 'watermelon',
    axis: 'speed',
    duration: 6,
    magnitude: 1.5,
    positive: true,
    label: 'Speed',
  },
  pizza: { id: 'pizza', axis: 'score', duration: 8, magnitude: 2, positive: true, label: '×2' },
  bacon: {
    id: 'bacon',
    axis: 'magnet',
    duration: 7,
    magnitude: 260,
    positive: true,
    label: 'Magnet',
  },
  star: { id: 'star', axis: 'invuln', duration: 4, magnitude: 1, positive: true, label: 'Star' },
  coffee: {
    id: 'coffee',
    axis: 'turn',
    duration: 6,
    magnitude: 1.4,
    positive: true,
    label: 'Grip',
  },
  mustard: {
    id: 'mustard',
    axis: 'trail',
    duration: 5,
    magnitude: 1,
    positive: true,
    label: 'Trail',
  },
  chili: {
    id: 'chili',
    axis: 'speed',
    duration: 5,
    magnitude: 0.65,
    positive: false,
    label: 'Slow',
  },
  ice: { id: 'ice', axis: 'turn', duration: 5, magnitude: 0.6, positive: false, label: 'Slip' },
  rotten: {
    id: 'rotten',
    axis: 'length',
    duration: 0,
    magnitude: -0.2,
    positive: false,
    label: 'Rot',
  },
  bone: {
    id: 'bone',
    axis: 'control',
    duration: 4,
    magnitude: 1,
    positive: false,
    label: 'Dizzy',
  },
  vacuum: {
    id: 'vacuum',
    axis: 'magnet',
    duration: 6,
    magnitude: -260,
    positive: false,
    label: 'Repel',
  },
};

export const POWER_UP_KINDS = Object.keys(POWER_UPS) as PowerUpKind[];

/** Per-dog modifiers derived from active effects. Recomputed every step. */
export interface EffectMods {
  speedMult: number;
  turnMult: number;
  scoreMult: number;
  /** Positive attracts food, negative repels it, zero is inert. */
  magnetRadius: number;
  phasing: boolean;
  controlsReversed: boolean;
  leavingTrail: boolean;
}

export const NEUTRAL_MODS: EffectMods = {
  speedMult: 1,
  turnMult: 1,
  scoreMult: 1,
  magnetRadius: 0,
  phasing: false,
  controlsReversed: false,
  leavingTrail: false,
};
