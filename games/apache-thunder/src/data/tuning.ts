/**
 * Single source of truth for numeric balance (IMPLEMENTATION_PLAN §5).
 * Systems MUST read from here rather than inlining magic numbers.
 */

/** Terrain tile edge length in world units. Art is authored at this size. */
export const TILE = 128;

/**
 * World edge length in world units. Square map.
 *
 * Deliberately overrides SPEC §5's 8192 (see IMPLEMENTATION_PLAN §8). Designed
 * to be raised (32768+) by editing ONLY this constant: nothing may allocate
 * O(world), so cost tracks the visible window, not map area.
 */
export const WORLD_SIZE = 16384;

/** Tiles per chunk edge. Chunk covers CHUNK_TILES * TILE units. */
export const CHUNK_TILES = 32;

/** Chunk edge length in world units (4096 at defaults). */
export const CHUNK_SIZE = CHUNK_TILES * TILE;

/** Chunks per world edge. 4 at 16384, 8 at 32768. */
export const CHUNKS_PER_SIDE = WORLD_SIZE / CHUNK_SIZE;

/**
 * Chunk ring radius kept resident around the camera, in chunks.
 * Resident count is (2r+1)^2 and is INDEPENDENT of WORLD_SIZE.
 *
 * Radius 1 spans 3 * 4096 = 12288 units, already far beyond any viewport, so
 * content is always populated well before it scrolls in.
 */
export const CHUNK_RING_RADIUS = 1;

export const BORDER = {
  /** Distance inside the ocean ring where the inward nudge begins. */
  nudgeMargin: 1024,
  /** Inward acceleration applied in the nudge band, units/s^2. */
  nudgeAccel: 1500,
} as const;

export const PHYSICS = {
  /** Thrust acceleration at full input, world units/s^2. */
  thrust: 1150,
  /**
   * Fraction of velocity retained after one second of no input.
   * Applied as vel *= drag^dt, so it is frame-rate independent.
   * Terminal speed under full thrust ~= thrust / -ln(drag).
   */
  drag: 0.16,
  /** Hard ceiling on speed, world units/s. */
  maxSpeed: 640,
  /** Nose slew rate toward the aim/heading target, rad/s. */
  turnRate: 7.5,
  /** Below this speed the keyboard-only nose stops chasing velocity, units/s. */
  headingDeadzone: 24,
} as const;

export const CAMERA = {
  /** Seconds of velocity used as look-ahead offset. */
  leadSeconds: 0.42,
  /** Cap on the look-ahead offset, world units. */
  leadMax: 260,
  /** Exponential follow rate; higher snaps harder. */
  followRate: 7,
} as const;

export const HELI = {
  maxArmor: 100,
  maxFuel: 100,
  /** Fuel units/s while idle. */
  fuelIdleDrain: 0.45,
  /** Additional fuel units/s at full thrust. */
  fuelThrustDrain: 0.8,
  /** Main rotor visual spin rate, rad/s. */
  rotorSpin: 26,
  /**
   * Rotor disc opacity. ART_REQUEST §1.2 specifies a ~30-45% translucent disc
   * so the airframe reads through it; the shipped PNG is denser than that, so
   * the sprite is knocked back here rather than re-cutting the art.
   */
  rotorAlpha: 0.5,
  /**
   * Ground-shadow offset (light from north, slightly north-west). Sized to
   * read as altitude — the shadow must clear the airframe silhouette.
   */
  shadowOffset: { x: 26, y: 66 },
  /** Shadow alpha for the flying heli. */
  shadowAlpha: 0.45,

  /**
   * Landing visuals (SPEC §4.2). A single smoothed `altitude` term (1 = cruise,
   * 0 = resting on the pad) drives every cue below, so touchdown and lift-off
   * are symmetric and nothing pops when the state flips.
   */
  /** Exponential rate at which the airframe settles onto / lifts off a pad. */
  landRate: 3.4,
  /**
   * Rotor spin retained while parked. Engines idle rather than stop: the player
   * can lift off on any frame, and a dead-stopped disc would snap on departure.
   * Deliberately a crawl (~0.4 rev/s) so a sortie that begins parked over home
   * base makes the spin-up unmistakable.
   */
  rotorIdleSpin: 0.1,
  /** Rotor disc opacity multiplier when parked (slower disc = less blur). */
  rotorIdleAlpha: 0.5,
  /** Shadow alpha resting on the ground: a contact shadow is tighter, darker. */
  shadowAlphaGrounded: 0.66,
  /** Shadow scale resting on the ground. */
  shadowScaleGrounded: 0.8,
  /**
   * Airframe scale resting on the ground; sells the drop in altitude. Sized so
   * the size change alone reads as take-off/landing without the shadow.
   */
  bodyScaleGrounded: 0.82,
  /** Altitude below which the skids are considered to be touching down. */
  touchdownAt: 0.4,

  /**
   * Death spiral (SPEC §3 hard run end). A lethal hit does not end the run
   * immediately: control is lost, the airframe tumbles down on the same
   * `altitude` term the landing cues use, detonates on contact, and only then
   * does the debrief follow.
   */
  /** Seconds from the lethal hit to ground impact. */
  crashFallSeconds: 1.8,
  /** Yaw rate while tumbling, rad/s. Magnitude and sign are both randomised. */
  crashSpinMin: 3.4,
  crashSpinMax: 6.4,
  /** Speed added in a random heading when control is lost. */
  crashDriftSpeed: 240,
  /** Fraction of pre-hit velocity carried into the fall. */
  crashVelocityRetained: 0.55,
  /** Seconds between trailing smoke puffs on the way down. */
  crashSmokeInterval: 0.085,
  /** Puff size on the way down. Kept small so it never masks the airframe. */
  crashSmokeScale: 0.5,
  /** Seconds the wreck burns on the ground before the debrief appears. */
  crashSettleSeconds: 2.6,

  /**
   * Damage smoke. A hurt airframe trails smoke that thickens as armor falls,
   * so the player reads their condition off the aircraft instead of only off
   * the HUD bar.
   */
  /** Armor fraction at which smoke starts. Below `damageVisibleAt` scarring. */
  damageSmokeAt: 0.5,
  /**
   * Puff interval at the threshold, easing to this at near-death. Both are well
   * under the 0.75 s puff lifetime so the trail is continuous and it is the
   * density that escalates.
   *
   * Density is the only real lever here. `smoke_puff.png` is authored mid-grey
   * (~rgb(140,140,140)) at partial coverage, which is close in value to sand
   * and scrub, so a single puff barely registers; overlapping puffs accumulate
   * alpha into a mass that does. Recolouring was tried and abandoned: Pixi tint
   * multiplies, so it can only darken the art, and darker smoke merged with the
   * heli's own rotor shadow.
   */
  damageSmokeIntervalFar: 0.22,
  damageSmokeIntervalNear: 0.075,
  /** Puff size at the threshold, easing to this at near-death. */
  damageSmokeScaleFar: 0.55,
  damageSmokeScaleNear: 1.1,
  /** World units the smoke trail lags behind the hull, along travel. */
  smokeTrail: 34,
} as const;
