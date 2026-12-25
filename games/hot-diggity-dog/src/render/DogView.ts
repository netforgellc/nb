import { Container, Sprite, Texture } from 'pixi.js';
import type { Dog } from '../entities/Dog';
import { ART_METRICS } from '../generated/art-metrics';
import { lerpAngle } from './Camera';
import { isSkinId } from '../config/skins';
import { angleDelta, lerp } from '../core/math';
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

/**
 * Rig geometry in head-art pixels, from the 128×128 `dog_head_base` master.
 *
 * The pivot is the skull centre (64, 57), not the art-box centre and not the snout: the
 * collision head is a circle at the dog's position, so the drawn skull has to sit on it or the
 * dog appears to eat with its forehead. Everything else is an offset from that pivot, scaled by
 * one art-to-world factor, so proportions stay as drawn.
 */
const HEAD_PIVOT_X = 64;
const HEAD_PIVOT_Y = 57;
const HEAD_ART_SIZE = 128;
/** Ears just outside the skull edges (skull spans art x 30–98). */
const EAR_ART_X = 40;
const EAR_ART_Y = -22;
/** Eyes above the muzzle, which starts at art y 58. */
const EYE_ART_Y = -8;
/** Tongue past the snout tip at art y 93. */
const TONGUE_ART_Y = 44;

/**
 * Eyes and tongue are standalone icons, not drawn to head scale, so their size is set as a
 * fraction of the head rather than inherited — otherwise they render at icon proportions.
 */
const EYE_SPAN_RATIO = 0.5;
const TONGUE_SPAN_RATIO = 0.34;

/** Head art faces +Y; world heading 0 is +X. */
const HEAD_FACING_OFFSET = -Math.PI / 2;

/**
 * Legs ride the front of the body: a dachshund's frame, with the sausage trailing behind.
 * Values are segment indices for the front and rear pairs.
 */
const FRONT_LEG_SEGMENT = 1;
const REAR_LEG_SEGMENT = 4;
/** Paw centres sit on the body edge, so they read as legs attached at the sides. */
const LEG_SPREAD = 0.5;
const PAW_SWING = 0.5;
const PAW_LIFT = 0.34;
const PAW_SIZE_RATIO = 0.62;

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

  private readonly bodyLayer = new Container();
  private readonly legLayer = new Container();
  private readonly headGroup = new Container();
  private readonly body: Sprite[] = [];
  private readonly paws: Sprite[] = [];
  private readonly head: Sprite;
  private readonly earLeft: Sprite;
  private readonly earRight: Sprite;
  private readonly eyes: Sprite;
  private readonly tongue: Sprite;
  private readonly tail: Sprite;
  /** Glow behind the head while a Star is active. */
  private readonly halo: Sprite;

  private travelled = 0;
  private lastX: number | undefined;
  private lastY: number | undefined;
  private bodyFrame = 'dog_body_segment_classic';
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
    this.tail = new Sprite(Texture.from('dog_tail'));
    this.tail.anchor.set(TAIL_BASE_ANCHOR.x, TAIL_BASE_ANCHOR.y);

    for (let index = 0; index < 4; index += 1) {
      const paw = new Sprite(Texture.from('dog_paw'));
      paw.anchor.set(0.5, 0.35);
      this.paws.push(paw);
      this.legLayer.addChild(paw);
    }

    this.head = new Sprite(Texture.from('dog_head_base'));
    this.head.anchor.set(HEAD_PIVOT_X / HEAD_ART_SIZE, HEAD_PIVOT_Y / HEAD_ART_SIZE);

    this.earLeft = new Sprite(Texture.from('dog_ear_left'));
    this.earLeft.anchor.set(0.5, 0.2);
    this.earRight = new Sprite(Texture.from('dog_ear_right'));
    this.earRight.anchor.set(0.5, 0.2);

    this.eyes = new Sprite(Texture.from('dog_eyes_neutral'));
    this.eyes.anchor.set(0.5);

    this.tongue = new Sprite(Texture.from('dog_tongue'));
    this.tongue.anchor.set(0.5, 0);
    this.tongue.visible = false;

    // Ears behind the skull; tongue under the skull so it reads as lolling out; eyes on top.
    this.headGroup.addChild(this.earLeft, this.earRight, this.tongue, this.head, this.eyes);
    // Legs and tail above the body: top-down, both have to clear the sausage to read at all.
    this.halo = new Sprite(Texture.from('env_golden_ping'));
    this.halo.anchor.set(0.5);
    this.halo.visible = false;
    this.container.addChild(this.halo, this.bodyLayer, this.tail, this.legLayer, this.headGroup);
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }

  /** Called when the dog bites — drives the happy face, tail burst, and tongue. */
  onBite(): void {
    this.sinceBite = 0;
  }

  /** Called on tier-up — drives the squash pop. */
  onTierUp(): void {
    this.tierPop = 1;
  }

  update(dog: Dog, previous: DogSnapshot | undefined, alpha: number, ctx: DogViewContext): void {
    // A respawn moves the dog across the arena in one step; blending would smear it.
    const from =
      previous !== undefined &&
      previous.segmentCount === dog.segmentCount &&
      Math.hypot(previous.x - dog.x, previous.y - dog.y) < MAX_BLEND_DISTANCE
        ? previous
        : undefined;
    const headX = from ? lerp(from.x, dog.x, alpha) : dog.x;
    const headY = from ? lerp(from.y, dog.y, alpha) : dog.y;
    const heading = from ? lerpAngle(from.heading, dog.heading, alpha) : dog.heading;

    this.advanceTimers(headX, headY, heading, ctx);

    const girth = dog.bodyRadius * 2;
    const stretch = bodyStretch(dog.boosting, this.tierPop);
    const bodyScale = girth / contentWidth('dog_body_segment', 62);
    this.applySkin(dog.skinId);

    this.drawBody(dog, from, alpha, headX, headY, heading, bodyScale, stretch);
    this.drawLegs(dog, girth);
    this.drawHead(dog, headX, headY, heading, ctx);
    // Tail uses the just-updated final two body segments to derive the local spine direction.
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

  private advanceTimers(x: number, y: number, heading: number, ctx: DogViewContext): void {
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

    if (ctx.time >= this.nextBlink) {
      this.blinkUntil = ctx.time + BLINK_DURATION;
      this.nextBlink = ctx.time + BLINK_MIN + Math.random() * (BLINK_MAX - BLINK_MIN);
    }
  }

  private drawBody(
    dog: Dog,
    from: DogSnapshot | undefined,
    alpha: number,
    headX: number,
    headY: number,
    heading: number,
    bodyScale: number,
    stretch: { along: number; across: number },
  ): void {
    const alongX = Math.cos(heading);
    const alongY = Math.sin(heading);

    for (let index = dog.segmentCount - 1; index >= 0; index -= 1) {
      const sprite = this.bodySpriteAt(index);
      const currentX = dog.segments[index * 2] ?? headX;
      const currentY = dog.segments[index * 2 + 1] ?? headY;
      sprite.visible = true;
      sprite.x = from ? lerp(from.segments[index * 2] ?? currentX, currentX, alpha) : currentX;
      sprite.y = from ? lerp(from.segments[index * 2 + 1] ?? currentY, currentY, alpha) : currentY;
      // Orient each segment along travel so the stretch axis follows the body, not the screen.
      sprite.rotation = Math.atan2(alongY, alongX);
      sprite.scale.set(bodyScale * stretch.along, bodyScale * stretch.across);
    }
    for (let index = dog.segmentCount; index < this.body.length; index += 1) {
      const sprite = this.body[index];
      if (sprite !== undefined) sprite.visible = false;
    }
  }

  private drawLegs(dog: Dog, girth: number): void {
    const pawScale = (girth * PAW_SIZE_RATIO) / contentWidth('dog_paw', 30);

    for (let index = 0; index < this.paws.length; index += 1) {
      const paw = this.paws[index];
      if (paw === undefined) continue;

      const front = index < 2;
      const segment = Math.min(dog.segmentCount - 1, front ? FRONT_LEG_SEGMENT : REAR_LEG_SEGMENT);
      const anchor = this.body[Math.max(0, segment)];
      const ahead = this.body[Math.max(0, segment - 1)];
      if (anchor === undefined) {
        paw.visible = false;
        continue;
      }

      // Body direction at the hip, so paws splay sideways from the spine.
      const dirX = ahead === undefined ? 1 : anchor.x - ahead.x;
      const dirY = ahead === undefined ? 0 : anchor.y - ahead.y;
      const length = Math.hypot(dirX, dirY) || 1;
      const forwardX = -dirX / length;
      const forwardY = -dirY / length;
      const sideSign = index % 2 === 0 ? -1 : 1;

      const pose = pawPose(this.travelled, girth, TROT_PHASES[index] ?? 0);
      const swing = pose.swing * girth * PAW_SWING;
      // Paw centres ride the body edge so the legs read without floating off the sausage.
      const side = sideSign * girth * LEG_SPREAD - pose.lift * girth * PAW_LIFT * sideSign;

      paw.visible = dog.alive;
      paw.x = anchor.x + forwardX * swing - forwardY * side;
      paw.y = anchor.y + forwardY * swing + forwardX * side;
      paw.rotation = Math.atan2(forwardY, forwardX) + Math.PI / 2;
      paw.scale.set(pawScale, pawScale * pose.squash);
    }
  }

  private drawHead(
    dog: Dog,
    headX: number,
    headY: number,
    heading: number,
    ctx: DogViewContext,
  ): void {
    const rigScale = (dog.headRadius * 2) / contentWidth('dog_head_base', 84);
    this.headGroup.position.set(headX, headY);
    this.headGroup.rotation = heading + HEAD_FACING_OFFSET;

    this.head.scale.set(rigScale);
    const flap = earFlap(this.angularVelocity);
    this.earLeft.scale.set(rigScale);
    this.earLeft.position.set(-EAR_ART_X * rigScale, EAR_ART_Y * rigScale);
    this.earLeft.rotation = flap;
    this.earRight.scale.set(rigScale);
    this.earRight.position.set(EAR_ART_X * rigScale, EAR_ART_Y * rigScale);
    this.earRight.rotation = flap;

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
    this.eyes.position.set(0, EYE_ART_Y * rigScale);

    // Tongue lolls while boosting or just after a bite.
    this.tongue.visible = dog.alive && (dog.boosting || this.sinceBite < 0.5);
    this.tongue.scale.set((headSpan * TONGUE_SPAN_RATIO) / contentWidth('dog_tongue', 18));
    this.tongue.position.set(0, TONGUE_ART_Y * rigScale);
  }

  private drawTail(dog: Dog, girth: number, heading: number, ctx: DogViewContext): void {
    const tailIndex = Math.max(0, dog.segmentCount - 1);
    const rear = this.body[tailIndex];
    const towardHead = this.body[Math.max(0, tailIndex - 1)];
    if (rear === undefined) return;

    const wagAngle = dog.alive
      ? stepTailWag(this.tailWagState, ctx.dt, this.sinceBite, this.angularVelocity / 6)
      : 0;
    const pose = computeTailPose(
      rear.x,
      rear.y,
      towardHead?.x ?? rear.x,
      towardHead?.y ?? rear.y,
      heading,
      girth,
      wagAngle,
    );

    this.tail.visible = dog.alive;
    this.tail.position.set(pose.baseX, pose.baseY);
    this.tail.rotation = pose.rotation;
    this.tail.scale.set(pose.scale);
  }

  private applySkin(skinId: string): void {
    const next = `dog_body_segment_${isSkinId(skinId) ? skinId : 'classic'}`;
    if (next === this.bodyFrame) return;
    this.bodyFrame = next;
    const texture = Texture.from(next);
    for (const sprite of this.body) sprite.texture = texture;
  }

  private bodySpriteAt(index: number): Sprite {
    const existing = this.body[index];
    if (existing !== undefined) return existing;

    for (let fill = this.body.length; fill <= index; fill += 1) {
      const sprite = new Sprite(Texture.from(this.bodyFrame));
      sprite.anchor.set(0.5);
      sprite.visible = false;
      this.body.push(sprite);
    }
    // Rebuild back-to-front so the tail draws first and the neck ends up nearest the head.
    this.bodyLayer.removeChildren();
    for (let order = this.body.length - 1; order >= 0; order -= 1) {
      const sprite = this.body[order];
      if (sprite !== undefined) this.bodyLayer.addChild(sprite);
    }
    const created = this.body[index];
    if (created === undefined) throw new Error(`Body sprite ${index} missing after fill`);
    return created;
  }
}
