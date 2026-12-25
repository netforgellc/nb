import { Container, Sprite, Texture } from 'pixi.js';
import type { Dog } from '../entities/Dog';
import { ART_METRICS } from '../generated/art-metrics';
import { lerpAngle } from './Camera';
import { isSkinId } from '../config/skins';
import type { SkinId } from '../config/skins';
import { angleDelta, clamp, lerp } from '../core/math';
import { BodyMesh } from './BodyMesh';
import type { Gulp } from './bodyRibbon';
import {
  EAR_ANCHOR,
  EAR_JOINT,
  EAR_SCALE,
  EAR_SPLAY,
  EYE_OFFSET_Y,
  EYE_SPAN_RATIO,
  HEAD_ART_SIZE,
  HEAD_PIVOT,
} from './headRig';
import {
  EXPRESSION_FRAMES,
  TROT_PHASES,
  bodyStretch,
  dogOpacity,
  earFlap,
  pawPose,
  resolveExpression,
} from './rigAnimation';
import type { Expression } from './rigAnimation';
import { TAIL_BASE_ANCHOR, computeTailPose, createTailWagState, stepTailWag } from './tailRig';
import type { TailWagState } from './tailRig';

/** Tongue root, under the nose, in head-art pixels from the pivot. */
const TONGUE_ART_Y = 40;
/** The tongue is an icon, so it is sized as a fraction of head width like the eyes. */
const TONGUE_SPAN_RATIO = 0.26;
/** Extra ear angle while boosting: they stream out behind. */
const EAR_BOOST_SPLAY = 0.7;

/** Head art faces +Y; world heading 0 is +X. */
const HEAD_FACING_OFFSET = -Math.PI / 2;

/** Front legs sit just behind the head, rear legs at the far end: a proper dachshund. */
const FRONT_LEG_POINT = 2;
const REAR_LEG_FROM_END = 1;
/** Paw centres sit just past the body edge, so half of each pokes out from under it. */
const LEG_SPREAD = 0.52;
const PAW_SWING = 0.36;
const PAW_LIFT = 0.2;
const PAW_SIZE_RATIO = 0.56;

/** How fast a swallowed snack travels down the body, in world units per second. */
const GULP_SPEED = 900;
const MAX_GULPS = 6;

/** Further than any dog travels in one step. */
const MAX_BLEND_DISTANCE = 100;

const BLINK_MIN = 2.6;
const BLINK_MAX = 6.4;
const BLINK_DURATION = 0.11;

function contentWidth(frame: string, fallback: number): number {
  return ART_METRICS[frame]?.width ?? fallback;
}

export interface DogSnapshot {
  x: number;
  y: number;
  heading: number;
  segmentCount: number;
  segments: Float32Array;
}

export interface DogViewContext {
  /** Seconds of render time, for wag and blink phase. */
  time: number;
  dt: number;
  /** Distance from the head to the arena wall. */
  wallDistance: number;
  /** Set while a control-affecting debuff is active (P4). */
  dazed: boolean;
  /** Just spawned and not yet able to be hurt. */
  spawnSafe: boolean;
  /** Holding a Star. */
  starred: boolean;
  /** Rivals fade out on death; the player's own dog stays for the game-over screen. */
  fadeWhenDead: boolean;
  reducedMotion: boolean;
}

/**
 * Renders one dog with its procedural animation.
 *
 * Scale comes from measured art content, not the frame box — the masters carry transparent
 * padding, so scaling the box would draw a dog smaller than its collision radius and break the
 * "readable at speed" pillar. Motion is driven by distance travelled and turn rate rather than
 * by timers, so the trot matches the dog's actual pace at any speed.
 */
export class DogView {
  readonly container = new Container();

  private readonly mesh = new BodyMesh('classic');
  private readonly legLayer = new Container();
  private readonly headGroup = new Container();
  private readonly paws: Sprite[] = [];
  private readonly head: Sprite;
  private readonly earLeft: Sprite;
  private readonly earRight: Sprite;
  private readonly eyes: Sprite;
  private readonly tongue: Sprite;
  private readonly tail: Sprite;
  /** Rounded back end, tucked under the last bit of ribbon. */
  private readonly rump: Sprite;
  /** Glow behind the head while a Star is active. */
  private readonly halo: Sprite;

  private travelled = 0;
  private lastX: number | undefined;
  private lastY: number | undefined;
  private skin: SkinId | undefined;
  /** Interpolated spine for this frame: head first, then every segment, xy interleaved. */
  private spine = new Float32Array(0);
  private spineCount = 0;
  private readonly gulps: Gulp[] = [];
  private boostEase = 0;
  private lastHeading = 0;
  private angularVelocity = 0;
  private sinceBite = Number.POSITIVE_INFINITY;
  private tierPop = 0;
  private sinceDeath = 0;
  private expression: Expression = 'neutral';
  private nextBlink = BLINK_MIN;
  private blinkUntil = -1;
  private readonly tailWagState: TailWagState = createTailWagState();

  constructor() {
    this.tail = new Sprite();
    this.tail.anchor.set(TAIL_BASE_ANCHOR.x, TAIL_BASE_ANCHOR.y);
    this.rump = new Sprite();
    this.rump.anchor.set(0.5);

    for (let index = 0; index < 4; index += 1) {
      const paw = new Sprite();
      paw.anchor.set(0.5);
      this.paws.push(paw);
      this.legLayer.addChild(paw);
    }

    this.head = new Sprite();
    this.head.anchor.set(HEAD_PIVOT.x / HEAD_ART_SIZE, HEAD_PIVOT.y / HEAD_ART_SIZE);
    this.earLeft = new Sprite();
    this.earLeft.anchor.set(EAR_ANCHOR.x, EAR_ANCHOR.y);
    this.earRight = new Sprite();
    this.earRight.anchor.set(EAR_ANCHOR.x, EAR_ANCHOR.y);

    this.eyes = new Sprite(Texture.from('dog_eyes_neutral'));
    this.eyes.anchor.set(0.5);

    this.tongue = new Sprite(Texture.from('dog_tongue'));
    this.tongue.anchor.set(0.5, 0);
    this.tongue.visible = false;

    this.halo = new Sprite(Texture.from('env_golden_ping'));
    this.halo.anchor.set(0.5);
    this.halo.visible = false;

    // Tongue under the skull so it lolls out; ears on top, as seen from above.
    this.headGroup.addChild(this.tongue, this.head, this.earLeft, this.earRight, this.eyes);
    this.container.addChild(
      this.mesh.shadow,
      this.halo,
      this.legLayer,
      this.tail,
      this.rump,
      this.mesh.body,
      this.headGroup,
    );
  }

  /** Where the head was last drawn, between simulation steps. */
  get headX(): number {
    return this.headGroup.x;
  }

  get headY(): number {
    return this.headGroup.y;
  }

  destroy(): void {
    this.container.destroy({ children: true });
    this.mesh.destroy();
  }

  /** Called when the dog bites — drives the happy face, tail burst, tongue, and gulp. */
  onBite(): void {
    this.sinceBite = 0;
    if (this.gulps.length < MAX_GULPS) this.gulps.push({ distance: 0 });
  }

  /** Called on tier-up — drives the squash pop. */
  onTierUp(): void {
    this.tierPop = 1;
  }

  update(dog: Dog, previous: DogSnapshot | undefined, alpha: number, ctx: DogViewContext): void {
    // A respawn moves the dog across the arena in one step; blending would smear it.
    const from =
      previous !== undefined &&
      Math.hypot(previous.x - dog.x, previous.y - dog.y) < MAX_BLEND_DISTANCE
        ? previous
        : undefined;
    const headX = from ? lerp(from.x, dog.x, alpha) : dog.x;
    const headY = from ? lerp(from.y, dog.y, alpha) : dog.y;
    const heading = from ? lerpAngle(from.heading, dog.heading, alpha) : dog.heading;

    this.advanceTimers(headX, headY, heading, dog.boosting, ctx);
    this.layOutSpine(dog, from, alpha, headX, headY);
    this.applySkin(isSkinId(dog.skinId) ? dog.skinId : 'classic');

    const girth = dog.bodyRadius * 2;
    const stretch = bodyStretch(dog.boosting, this.tierPop);
    this.drawBody(dog, stretch.across);
    this.drawLegs(dog, girth);
    this.drawHead(dog, headX, headY, heading, stretch, ctx);
    this.drawTail(dog, girth, heading, ctx);
    this.drawProtection(dog, headX, headY, ctx);
  }

  /** Nobody should have to guess why a dog cannot be hurt, or why its body is not solid. */
  private drawProtection(dog: Dog, headX: number, headY: number, ctx: DogViewContext): void {
    this.sinceDeath = dog.alive || !ctx.fadeWhenDead ? 0 : this.sinceDeath + ctx.dt;
    this.container.alpha = dogOpacity(this.sinceDeath, ctx.spawnSafe, ctx.time, ctx.reducedMotion);

    this.halo.visible = dog.alive && ctx.starred;
    if (!this.halo.visible) return;
    const pulse = ctx.reducedMotion ? 1 : 1 + 0.08 * Math.sin(ctx.time * 6);
    const size = dog.headRadius * 5 * pulse;
    this.halo.position.set(headX, headY);
    this.halo.width = size;
    this.halo.height = size;
  }

  private advanceTimers(
    x: number,
    y: number,
    heading: number,
    boosting: boolean,
    ctx: DogViewContext,
  ): void {
    if (this.lastX !== undefined && this.lastY !== undefined) {
      this.travelled += Math.hypot(x - this.lastX, y - this.lastY);
      const turn = angleDelta(this.lastHeading, heading);
      // Smooth the turn rate so a single jittery frame does not slap the ears.
      const instantaneous = ctx.dt > 0 ? turn / ctx.dt : 0;
      this.angularVelocity = this.angularVelocity * 0.8 + instantaneous * 0.2;
    }
    this.lastX = x;
    this.lastY = y;
    this.lastHeading = heading;

    this.sinceBite += ctx.dt;
    this.tierPop = Math.max(0, this.tierPop - ctx.dt / 0.4);
    this.boostEase += ((boosting ? 1 : 0) - this.boostEase) * Math.min(1, ctx.dt * 10);
    for (const gulp of this.gulps) gulp.distance += GULP_SPEED * ctx.dt;

    if (ctx.time >= this.nextBlink) {
      this.blinkUntil = ctx.time + BLINK_DURATION;
      this.nextBlink = ctx.time + BLINK_MIN + Math.random() * (BLINK_MAX - BLINK_MIN);
    }
  }

  /**
   * Blend the body between simulation steps.
   *
   * Length is fractional but segments are whole, so the last point slides along the final gap;
   * the tail then grows and shrinks smoothly instead of popping a segment at a time.
   */
  private layOutSpine(
    dog: Dog,
    from: DogSnapshot | undefined,
    alpha: number,
    headX: number,
    headY: number,
  ): void {
    const count = dog.segmentCount;
    if (this.spine.length < (count + 1) * 2) this.spine = new Float32Array((count + 1) * 4);
    const { spine } = this;
    spine[0] = headX;
    spine[1] = headY;

    for (let index = 0; index < count; index += 1) {
      const blend = from !== undefined && index < from.segmentCount;
      for (const axis of [0, 1]) {
        const now = dog.segments[index * 2 + axis] ?? 0;
        const before = blend ? (from.segments[index * 2 + axis] ?? now) : now;
        spine[(index + 1) * 2 + axis] = lerp(before, now, alpha);
      }
    }

    const reach = clamp(dog.length - (count - 1), 0, 1);
    for (const axis of [0, 1]) {
      const before = spine[Math.max(0, count - 1) * 2 + axis] ?? 0;
      spine[count * 2 + axis] = lerp(before, spine[count * 2 + axis] ?? before, reach);
    }
    this.spineCount = count + 1;

    const length = count * Math.hypot((spine[2] ?? 0) - headX, (spine[3] ?? 0) - headY);
    while ((this.gulps[0]?.distance ?? 0) > length) this.gulps.shift();
  }

  private spineX(point: number): number {
    return this.spine[clamp(point, 0, this.spineCount - 1) * 2] ?? 0;
  }

  private spineY(point: number): number {
    return this.spine[clamp(point, 0, this.spineCount - 1) * 2 + 1] ?? 0;
  }

  private drawBody(dog: Dog, widen: number): void {
    const radius = dog.bodyRadius * widen;
    this.mesh.update(this.spine, this.spineCount, radius, this.gulps);

    const last = this.spineCount - 1;
    this.rump.position.set(this.spineX(last), this.spineY(last));
    this.rump.rotation = Math.atan2(
      this.spineY(last - 2) - this.spineY(last),
      this.spineX(last - 2) - this.spineX(last),
    );
    this.rump.width = radius * 2;
    this.rump.height = radius * 2;
  }

  private drawLegs(dog: Dog, girth: number): void {
    const pawScale = (girth * PAW_SIZE_RATIO) / contentWidth('dog_paw', 30);

    for (let index = 0; index < this.paws.length; index += 1) {
      const paw = this.paws[index];
      if (paw === undefined) continue;

      const rear = Math.max(FRONT_LEG_POINT + 2, this.spineCount - 1 - REAR_LEG_FROM_END);
      const hip = Math.min(index < 2 ? FRONT_LEG_POINT : rear, this.spineCount - 1);

      // Body direction at the hip, so paws splay sideways from the spine.
      const dirX = this.spineX(hip) - this.spineX(hip - 1);
      const dirY = this.spineY(hip) - this.spineY(hip - 1);
      const length = Math.hypot(dirX, dirY) || 1;
      const forwardX = -dirX / length;
      const forwardY = -dirY / length;
      const sideSign = index % 2 === 0 ? -1 : 1;

      const pose = pawPose(this.travelled, girth, TROT_PHASES[index] ?? 0);
      const swing = pose.swing * girth * PAW_SWING;
      // Paw centres ride the body edge so the legs read without floating off the sausage.
      const side = sideSign * girth * LEG_SPREAD - pose.lift * girth * PAW_LIFT * sideSign;

      paw.visible = dog.alive;
      paw.x = this.spineX(hip) + forwardX * swing - forwardY * side;
      paw.y = this.spineY(hip) + forwardY * swing + forwardX * side;
      paw.rotation = Math.atan2(forwardY, forwardX) + Math.PI / 2;
      paw.scale.set(pawScale, pawScale * pose.squash);
    }
  }

  private drawHead(
    dog: Dog,
    headX: number,
    headY: number,
    heading: number,
    stretch: { along: number; across: number },
    ctx: DogViewContext,
  ): void {
    const rigScale = (dog.headRadius * 2) / contentWidth('dog_head_base', 84);
    this.headGroup.position.set(headX, headY);
    this.headGroup.rotation = heading + HEAD_FACING_OFFSET;

    this.headGroup.scale.set(stretch.across, stretch.along);
    this.head.scale.set(rigScale);

    const flap = earFlap(this.angularVelocity);
    const splay = EAR_SPLAY + this.boostEase * EAR_BOOST_SPLAY;
    this.earLeft.scale.set(rigScale * EAR_SCALE);
    this.earLeft.position.set(-EAR_JOINT.x * rigScale, EAR_JOINT.y * rigScale);
    this.earLeft.rotation = splay + flap;
    this.earRight.scale.set(rigScale * EAR_SCALE);
    this.earRight.position.set(EAR_JOINT.x * rigScale, EAR_JOINT.y * rigScale);
    this.earRight.rotation = -splay + flap;

    const expression = resolveExpression({
      alive: dog.alive,
      sinceBite: this.sinceBite,
      wallDistance: ctx.wallDistance,
      dazed: ctx.dazed,
      blinking: ctx.time <= this.blinkUntil,
    });
    if (expression !== this.expression) {
      this.expression = expression;
      this.eyes.texture = Texture.from(EXPRESSION_FRAMES[expression]);
    }
    // Icons, so size them against the head rather than inheriting the art-to-world factor.
    const headSpan = dog.headRadius * 2;
    const eyeFrame = EXPRESSION_FRAMES[expression];
    this.eyes.scale.set((headSpan * EYE_SPAN_RATIO) / contentWidth(eyeFrame, 26));
    this.eyes.position.set(0, EYE_OFFSET_Y * rigScale);

    // Tongue lolls while boosting or just after a bite.
    this.tongue.visible = dog.alive && (dog.boosting || this.sinceBite < 0.5);
    this.tongue.scale.set((headSpan * TONGUE_SPAN_RATIO) / contentWidth('dog_tongue', 18));
    this.tongue.position.set(0, TONGUE_ART_Y * rigScale);
  }

  private drawTail(dog: Dog, girth: number, heading: number, ctx: DogViewContext): void {
    const last = this.spineCount - 1;
    const wagAngle = dog.alive
      ? stepTailWag(this.tailWagState, ctx.dt, this.sinceBite, this.angularVelocity / 6)
      : 0;
    const pose = computeTailPose(
      this.spineX(last),
      this.spineY(last),
      // Two points back: the final gap can be almost nothing on a dog that is mid-growth.
      this.spineX(last - 2),
      this.spineY(last - 2),
      heading,
      girth,
      wagAngle,
    );

    this.tail.visible = dog.alive;
    this.tail.position.set(pose.baseX, pose.baseY);
    this.tail.rotation = pose.rotation;
    this.tail.scale.set(pose.scale);
  }

  private applySkin(skin: SkinId): void {
    if (skin === this.skin) return;
    this.skin = skin;
    this.mesh.setSkin(skin);
    this.head.texture = Texture.from(`dog_head_base_${skin}`);
    this.earLeft.texture = Texture.from(`dog_ear_left_${skin}`);
    this.earRight.texture = Texture.from(`dog_ear_right_${skin}`);
    this.tail.texture = Texture.from(`dog_tail_${skin}`);
    this.rump.texture = Texture.from(`dog_rump_${skin}`);
    for (const paw of this.paws) paw.texture = Texture.from(`dog_paw_${skin}`);
  }
}
