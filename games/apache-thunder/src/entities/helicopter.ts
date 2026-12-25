/**
 * Player helicopter (SPEC §4, PLAN M0/M2/M3).
 *
 * Owns plain simulation state plus the Pixi views it syncs. Deliberately knows
 * nothing about Input or Camera: the caller supplies a move vector and an
 * optional world-space aim point, so the same entity serves keyboard, mouse,
 * and (later) gamepad without change.
 *
 * Performance numbers come from `PlayerStats`, not the raw tuning tables, so an
 * upgrade purchase is applied by handing over a new stats object.
 */

import { Container, Sprite } from 'pixi.js';
import { Assets } from '@/core/assets';
import {
  angleOf,
  angleTo,
  clamp,
  damp,
  lerp,
  rotateToward,
  TAU,
  vec2,
  type Vec2,
} from '@/core/math';
import type { Rng } from '@/core/rng';
import type { Damageable, Faction } from '@/entities/combatTypes';
import { clampToWorld, integrate, type Body, type ThrustProfile } from '@/systems/physics';
import type { EffectPool } from '@/systems/effects';
import type { PlayerStats } from '@/systems/playerStats';
import { HELI, PHYSICS } from '@/data/tuning';
import type { WorldLayers } from '@/render/layers';

/** Collision radius, also used to keep the airframe inside the world edge. */
const HULL_RADIUS = 44;

/** Armor fraction below which the damage overlay starts showing. */
const DAMAGE_VISIBLE_AT = 0.55;

/** Chance per damage event that one carried POW is lost (SPEC §8.3). */
const CARGO_LOSS_CHANCE = 0.35;

/**
 * Zero input for the uncontrolled fall, so the crash reuses the real integrator
 * (drag, speed limit) instead of duplicating the physics model. Read-only by
 * contract: `integrate` never writes to its direction argument.
 */
const NO_THRUST: Vec2 = { x: 0, y: 0 };

export interface HeliCommand {
  /** Normalized movement direction; magnitude 0..1 scales thrust. */
  move: Vec2;
  /** World-space aim point, or null for keyboard-only heading. */
  aim: Vec2 | null;
}

export interface HeliDeps {
  layers: WorldLayers;
  effects: EffectPool;
  /** Seeded source for cargo-loss rolls; keeps a seed reproducible. */
  rng: Rng;
  /**
   * Fired the instant control is lost, before the wreck hits the ground. Split
   * from `onDestroyed` so engine/warning audio can stop at the hit while the
   * run itself does not end until the crash has played out.
   */
  onCrash: (cause: 'armor' | 'fuel') => void;
  /** Fired on ground contact, when the wreck detonates. */
  onImpact: () => void;
  /**
   * Fired once the wreck has burned on the ground (SPEC §3 hard run end). This
   * is what ends the run and raises the debrief.
   */
  onDestroyed: (cause: 'armor' | 'fuel') => void;
}

export class Helicopter implements Body, Damageable {
  readonly faction: Faction = 'player';
  readonly radius = HULL_RADIUS;

  readonly position: Vec2;
  readonly velocity: Vec2 = vec2();

  /** Nose direction in radians (0 = north), independent of travel direction. */
  noseAngle = 0;

  armor: number;
  fuel: number;

  /**
   * Set by the caller each step from the base pad test. While grounded the heli
   * burns no fuel and dry tanks are survivable (SPEC §4.2 pad exception).
   */
  grounded = false;

  /** Rescued POWs riding along (SPEC §8.3). */
  powsAboard = 0;

  /** Set by the mission system so it can report a lost prisoner. */
  onCargoLost: (() => void) | null = null;

  private stats: PlayerStats;
  /**
   * Three states, not a boolean. `crashing` still renders and animates but is
   * no longer a participant in the world: nothing targets it, it fires nothing,
   * and it takes no further damage. `dead` is the burning wreck waiting out the
   * pause before the debrief.
   */
  private life: 'flying' | 'crashing' | 'dead' = 'flying';
  private crashCause: 'armor' | 'fuel' = 'armor';
  /** Randomised yaw rate for the tumble, rad/s. */
  private crashSpin = 0;
  /** Fall progress 0..1; drives `altitude` quadratically so it accelerates. */
  private crashFall = 0;
  /** Altitude the fall starts from, so a parked wreck does not jump upward. */
  private crashFrom = 1;
  private crashSmoke = 0;
  /** Countdown to the next damage puff; 0 while the airframe is healthy. */
  private damageSmoke = 0;
  private settleTimer = 0;
  private notified = false;

  /** Position at the previous sim step, for render interpolation. */
  private readonly previousPosition: Vec2;
  private previousNoseAngle = 0;
  private rotorAngle = 0;
  private previousRotorAngle = 0;

  /**
   * Smoothed altitude cue: 1 while flying, easing to 0 while parked on a pad.
   * Presentation only — no gameplay value reads it. `grounded` is the boolean
   * truth; this is what the eye sees, eased so touchdown never snaps.
   */
  private altitude = 0;
  /**
   * Latches the rotor-wash puff so it fires once per transition. Starts latched
   * down to match `altitude`: the sortie begins parked on the pad, so frame one
   * must not play an arrival settle or kick up dust.
   */
  private skidsDown = true;

  /** Rebuilt on stats change; passed to the integrator each step. */
  private profile: ThrustProfile;

  private readonly body: Sprite;
  private readonly rotor: Sprite;
  private readonly damageOverlay: Sprite;
  private readonly shadow: Sprite;
  private readonly view = new Container({ label: 'helicopter' });

  constructor(
    spawn: Vec2,
    stats: PlayerStats,
    private readonly deps: HeliDeps,
  ) {
    this.stats = stats;
    this.armor = stats.maxArmor;
    this.fuel = stats.maxFuel;
    this.profile = { thrust: stats.thrust, drag: PHYSICS.drag, maxSpeed: stats.maxSpeed };

    this.position = vec2(spawn.x, spawn.y);
    this.previousPosition = vec2(spawn.x, spawn.y);

    this.body = new Sprite(Assets.tex('heli.body'));
    this.body.anchor.set(0.5);

    // Battle damage overlay is aligned to the airframe footprint (ART §1.4).
    this.damageOverlay = new Sprite(Assets.tex('heli.damage'));
    this.damageOverlay.anchor.set(0.5);
    this.damageOverlay.alpha = 0;

    // Disc is centered on the same rotor hub as the airframe.
    this.rotor = new Sprite(Assets.tex('heli.rotor'));
    this.rotor.anchor.set(0.5);
    this.rotor.alpha = HELI.rotorAlpha;

    this.view.addChild(this.body, this.damageOverlay, this.rotor);

    // Flying units carry no baked shadow; the engine draws it offset below.
    this.shadow = new Sprite(Assets.tex('heli.shadow'));
    this.shadow.anchor.set(0.5);
    this.shadow.alpha = HELI.shadowAlpha;

    deps.layers.groundShadows.addChild(this.shadow);
    deps.layers.units.addChild(this.view);
  }

  /**
   * True only while the airframe is a live participant. A tumbling wreck is
   * already not alive, which is what keeps enemies, pickups, collisions and the
   * player's own guns from interacting with it mid-crash.
   */
  get alive(): boolean {
    return this.life === 'flying';
  }

  /** True while the death spiral or the post-impact pause is playing. */
  get crashing(): boolean {
    return this.life !== 'flying';
  }

  get speed(): number {
    return Math.hypot(this.velocity.x, this.velocity.y);
  }

  get maxArmor(): number {
    return this.stats.maxArmor;
  }

  get maxFuel(): number {
    return this.stats.maxFuel;
  }

  /**
   * Applies newly purchased upgrades (SPEC §7.2 "apply on next undock").
   * Existing armor/fuel are preserved, only re-clamped to the new ceilings.
   */
  applyStats(stats: PlayerStats): void {
    this.stats = stats;
    this.profile = { thrust: stats.thrust, drag: PHYSICS.drag, maxSpeed: stats.maxSpeed };
    this.armor = Math.min(this.armor, stats.maxArmor);
    this.fuel = Math.min(this.fuel, stats.maxFuel);
  }

  applyDamage(amount: number): void {
    if (this.life !== 'flying') return;

    this.armor = Math.max(0, this.armor - amount);

    // Fragile cargo: a hit can throw a POW clear (SPEC §8.3).
    if (this.powsAboard > 0 && this.deps.rng.next() < CARGO_LOSS_CHANCE) {
      this.powsAboard--;
      this.onCargoLost?.();
    }

    if (this.armor <= 0) this.beginCrash('armor');
  }

  boardPow(): void {
    this.powsAboard++;
  }

  /** Hands over every carried POW, e.g. on the base pad. */
  unloadPows(): number {
    const carried = this.powsAboard;
    this.powsAboard = 0;
    return carried;
  }

  addFuel(amount: number): void {
    this.fuel = clamp(this.fuel + amount, 0, this.stats.maxFuel);
  }

  addArmor(amount: number): void {
    if (this.life !== 'flying') return;
    this.armor = clamp(this.armor + amount, 0, this.stats.maxArmor);
  }

  /**
   * Lethal hit: control is lost but the run is not over yet. Randomised spin
   * and heading mean no two crashes read the same.
   */
  private beginCrash(cause: 'armor' | 'fuel'): void {
    if (this.life !== 'flying') return;
    this.life = 'crashing';
    this.crashCause = cause;
    this.crashFall = 0;
    this.crashSmoke = 0;
    // Fall from wherever the airframe actually was. Blowing up while parked
    // must not make the wreck leap to cruise height before dropping.
    this.crashFrom = this.altitude;

    const spin = this.deps.rng.range(HELI.crashSpinMin, HELI.crashSpinMax);
    this.crashSpin = this.deps.rng.chance(0.5) ? -spin : spin;

    // Shove into a random heading, keeping part of the existing momentum so a
    // fast pass still carries the wreck forward.
    const bearing = this.deps.rng.angle();
    this.velocity.x =
      this.velocity.x * HELI.crashVelocityRetained + Math.sin(bearing) * HELI.crashDriftSpeed;
    this.velocity.y =
      this.velocity.y * HELI.crashVelocityRetained - Math.cos(bearing) * HELI.crashDriftSpeed;

    this.deps.onCrash(cause);
  }

  /** Ground contact: detonate, then hold the wreck before the debrief. */
  private impact(): void {
    this.life = 'dead';
    this.settleTimer = HELI.crashSettleSeconds;
    this.velocity.x = 0;
    this.velocity.y = 0;
    this.altitude = 0;

    this.deps.effects.spawn('explosionLarge', this.position.x, this.position.y, { scale: 1.3 });
    this.deps.effects.spawn('dust', this.position.x, this.position.y, { scale: 1.5 });
    this.view.visible = false;
    this.shadow.visible = false;
    this.deps.onImpact();
  }

  /** Advances one fixed simulation step. */
  update(command: HeliCommand, dt: number): void {
    // The wreck still needs stepping: its timer is what raises the debrief.
    if (this.life === 'dead') {
      this.tickSettle(dt);
      return;
    }

    this.previousPosition.x = this.position.x;
    this.previousPosition.y = this.position.y;
    this.previousNoseAngle = this.noseAngle;
    this.previousRotorAngle = this.rotorAngle;

    if (this.life === 'crashing') {
      // Input is ignored from here: that is the whole point of losing control.
      this.updateCrash(dt);
      return;
    }

    const throttle = Math.min(1, Math.hypot(command.move.x, command.move.y));

    integrate(this, command.move, this.profile, dt);
    clampToWorld(this, HULL_RADIUS);

    this.updateNose(command, dt);

    // Settle toward the pad / climb away, then spool the disc to match. Both
    // run while grounded, so the parked airframe keeps idling visibly.
    this.altitude += ((this.grounded ? 0 : 1) - this.altitude) * damp(HELI.landRate, dt);
    this.updateSkids();

    const spin = lerp(HELI.rotorSpin * HELI.rotorIdleSpin, HELI.rotorSpin, this.altitude);
    this.rotorAngle = (this.rotorAngle + spin * dt) % TAU;

    // Ahead of the grounded return: a hurt airframe keeps smoking on the pad
    // until servicing brings the armor back up.
    this.updateDamageSmoke(dt);

    if (this.grounded) {
      // Parked on the pad: engines idle, servicing handled by the base.
      return;
    }

    const burn = (HELI.fuelIdleDrain + HELI.fuelThrustDrain * throttle) * this.stats.fuelBurnScale;
    this.fuel = clamp(this.fuel - burn * dt, 0, this.stats.maxFuel);

    if (this.stats.armorRegen > 0) {
      this.armor = Math.min(this.stats.maxArmor, this.armor + this.stats.armorRegen * dt);
    }

    // Dry tanks away from a pad is fatal (SPEC §4.2).
    if (this.fuel <= 0) this.beginCrash('fuel');
  }

  /**
   * Mouse aiming decouples nose from travel (strafing). Keyboard-only falls
   * back to facing the direction of motion, ignoring near-zero velocity so a
   * hovering heli holds its last heading instead of jittering.
   */
  private updateNose(command: HeliCommand, dt: number): void {
    let target: number | null = null;

    if (command.aim) {
      target = angleTo(this.position, command.aim);
    } else if (this.speed > PHYSICS.headingDeadzone) {
      target = angleOf(this.velocity);
    }

    if (target !== null) {
      this.noseAngle = rotateToward(this.noseAngle, target, PHYSICS.turnRate * dt);
    }
  }

  /**
   * One step of the death spiral: momentum only, tumbling yaw, a dying rotor,
   * and an accelerating fall expressed through the same `altitude` term the
   * landing cues use — so the wreck visibly shrinks toward the ground.
   */
  private updateCrash(dt: number): void {
    integrate(this, NO_THRUST, this.profile, dt);
    clampToWorld(this, HULL_RADIUS);

    this.noseAngle = (this.noseAngle + this.crashSpin * dt) % TAU;

    // Engine is gone, so the disc winds down to a stop rather than holding idle.
    const spin = HELI.rotorSpin * (1 - this.crashFall);
    this.rotorAngle = (this.rotorAngle + spin * dt) % TAU;

    this.crashFall = Math.min(1, this.crashFall + dt / HELI.crashFallSeconds);
    // Quadratic: reads as gravity taking hold rather than a controlled glide.
    this.altitude = Math.max(0, this.crashFrom * (1 - this.crashFall * this.crashFall));

    this.crashSmoke -= dt;
    if (this.crashSmoke <= 0) {
      this.crashSmoke = HELI.crashSmokeInterval;
      this.trailSmoke(HELI.crashSmokeScale);
    }

    if (this.crashFall >= 1) this.impact();
  }

  /**
   * Spawns a smoke puff trailing behind the hull rather than on top of it.
   * Effects draw above units, so a puff centred on the airframe would hide the
   * aircraft it is meant to describe. Shared by the damage trail and the crash.
   */
  private trailSmoke(scale: number): void {
    const speed = this.speed;
    const lag = speed > 1 ? HELI.smokeTrail / speed : 0;
    this.deps.effects.spawn(
      'smokePuff',
      this.position.x - this.velocity.x * lag,
      this.position.y - this.velocity.y * lag,
      { scale },
    );
  }

  /**
   * Trails smoke once the airframe is badly hurt, thickening as armor falls.
   * Deliberately runs while grounded too: watching the smoke stop is the
   * clearest confirmation that pad repairs are working.
   */
  private updateDamageSmoke(dt: number): void {
    const health = this.armor / Math.max(1, this.stats.maxArmor);
    if (health >= HELI.damageSmokeAt) {
      // Reset rather than decay, so the next dip below the line puffs at once.
      this.damageSmoke = 0;
      return;
    }

    this.damageSmoke -= dt;
    if (this.damageSmoke > 0) return;

    // 0 at the smoke threshold, 1 at destruction.
    const severity = clamp(1 - health / HELI.damageSmokeAt, 0, 1);
    this.damageSmoke = lerp(HELI.damageSmokeIntervalFar, HELI.damageSmokeIntervalNear, severity);
    this.trailSmoke(lerp(HELI.damageSmokeScaleFar, HELI.damageSmokeScaleNear, severity));
  }

  /** Holds the burning wreck on screen, then ends the run exactly once. */
  private tickSettle(dt: number): void {
    if (this.notified) return;
    this.settleTimer -= dt;
    if (this.settleTimer > 0) return;

    this.notified = true;
    this.deps.onDestroyed(this.crashCause);
  }

  /**
   * Fires rotor-wash dust once each time the skids meet or leave the ground.
   * Latched on the eased altitude rather than `grounded` so the puff lands with
   * the visual touchdown, not the frame the pad test flipped.
   */
  private updateSkids(): void {
    const down = this.altitude < HELI.touchdownAt;
    if (down === this.skidsDown) return;
    this.skidsDown = down;

    this.deps.effects.spawn('dust', this.position.x, this.position.y, { scale: 1.25 });
  }

  /** Syncs views, interpolating between the last two sim states. */
  render(alpha: number): void {
    // A tumbling wreck must keep rendering; only the burnt-out one stops.
    if (this.life === 'dead') return;

    const x = this.previousPosition.x + (this.position.x - this.previousPosition.x) * alpha;
    const y = this.previousPosition.y + (this.position.y - this.previousPosition.y) * alpha;

    this.view.x = x;
    this.view.y = y;
    // Depth within the unit layer is world Y (SPEC §2).
    this.view.zIndex = y;

    this.body.rotation = lerpAngle(this.previousNoseAngle, this.noseAngle, alpha);
    this.rotor.rotation = lerpAngle(this.previousRotorAngle, this.rotorAngle, alpha);
    this.damageOverlay.rotation = this.body.rotation;

    const wear = 1 - this.armor / this.stats.maxArmor;
    const threshold = 1 - DAMAGE_VISIBLE_AT;
    this.damageOverlay.alpha = wear <= threshold ? 0 : (wear - threshold) / DAMAGE_VISIBLE_AT;

    // Altitude cues, all driven off the one eased term. The shadow slides back
    // under the airframe and tightens as the skids settle; the disc thins out.
    const scale = lerp(HELI.bodyScaleGrounded, 1, this.altitude);
    this.view.scale.set(scale);
    this.rotor.alpha = HELI.rotorAlpha * lerp(HELI.rotorIdleAlpha, 1, this.altitude);

    this.shadow.x = x + HELI.shadowOffset.x * this.altitude;
    this.shadow.y = y + HELI.shadowOffset.y * this.altitude;
    this.shadow.rotation = this.body.rotation;
    this.shadow.alpha = lerp(HELI.shadowAlphaGrounded, HELI.shadowAlpha, this.altitude);
    this.shadow.scale.set(lerp(HELI.shadowScaleGrounded, 1, this.altitude));
  }
}

/** Interpolates across the -PI/PI seam so spins never snap backwards. */
function lerpAngle(from: number, to: number, alpha: number): number {
  let delta = (to - from) % TAU;
  if (delta > Math.PI) delta -= TAU;
  if (delta < -Math.PI) delta += TAU;
  return from + delta * alpha;
}
