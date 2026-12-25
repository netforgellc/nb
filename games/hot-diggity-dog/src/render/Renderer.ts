import { Application, Assets, Container, Sprite, Text } from 'pixi.js';
import type { Texture } from 'pixi.js';
import type { World } from '../core/World';
import type { Dog } from '../entities/Dog';
import { ArenaView } from './ArenaView';
import type { ArenaTextures } from './ArenaView';
import { Camera } from './Camera';
import { DecalView } from './DecalView';
import type { CameraTarget } from './Camera';
import { DogView } from './DogView';
import type { DogSnapshot } from './DogView';
import { dogIntersectsView } from './culling';
import { PickupView } from './PickupView';
import { ParticleFx } from './ParticleFx';
import { assetUrl } from '../assets';
import { SKIN_IDS } from '../config/skins';
import { lerp } from '../core/math';

/** Name tags keep this height on screen however far the camera zooms out. */
const LABEL_SCREEN_SIZE = 15;
/** Drawn larger than shown, so tags stay crisp. */
const LABEL_FONT_SIZE = 30;

export interface RenderStats {
  pickupsDrawn: number;
  dogsDrawn: number;
  decalsDrawn: number;
  particlesActive: number;
}

/**
 * Pixi stage, camera, and the SPEC §8 layer order.
 *
 * `floor` and `overlay` are screen-space; everything between them lives in `world`, which the
 * camera transforms once per frame. Layers P2 does not populate exist so later phases insert
 * at the right depth instead of re-parenting the tree.
 */
export class Renderer {
  readonly app = new Application();
  readonly camera = new Camera();

  /** 1. floor — screen-space grass. */
  private readonly floorLayer = new Container();
  /** World-space layers, camera transformed. */
  private readonly world = new Container();
  /** 2. ground: park scenery and fence, then mustard slicks. */
  private readonly decalLayer = new Container();
  private readonly decalView = new DecalView();
  /** 3. pickups. */
  private readonly pickupLayer = new Container();
  /** 4. dogs. */
  private readonly dogLayer = new Container();
  /** 5. particles. */
  private readonly particleLayer = new Container();
  private readonly particles = new ParticleFx();
  private renderTime = 0;
  private reducedMotion = false;
  /** 6. world-space labels — rival names. */
  private readonly labelLayer = new Container();
  /** 7. screen-space overlay — vignette here, HUD is DOM (P3). */
  private readonly overlayLayer = new Container();

  private arena: ArenaView | undefined;
  private vignette: Sprite | undefined;
  private arenaTextures: ArenaTextures | undefined;
  private readonly pickupView = new PickupView();
  private readonly dogViews = new Map<number, DogView>();
  private readonly snapshots = new Map<number, DogSnapshot>();
  private readonly labels = new Map<number, Text>();

  readonly stats: RenderStats = {
    pickupsDrawn: 0,
    dogsDrawn: 0,
    decalsDrawn: 0,
    particlesActive: 0,
  };

  /** Effects layer, so the game can fire bursts at world positions. */
  get fx(): ParticleFx {
    return this.particles;
  }

  /** Rig hook for a dog's view — bites and tier-ups drive its animation state. */
  viewFor(id: number): DogView {
    return this.dogViewFor(id);
  }

  get viewportWidth(): number {
    return this.app.screen.width;
  }

  get viewportHeight(): number {
    return this.app.screen.height;
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    this.particles.setReducedMotion(reduced);
    if (reduced) this.camera.addTrauma(-1);
  }

  async init(host: HTMLElement, assetScale: 1 | 2): Promise<void> {
    await this.app.init({
      background: '#4e9440',
      resizeTo: window,
      antialias: true,
      resolution: window.devicePixelRatio,
      autoDensity: true,
      preference: 'webgl',
    });
    host.appendChild(this.app.canvas);

    this.world.addChild(
      this.decalLayer,
      this.pickupLayer,
      this.dogLayer,
      this.particleLayer,
      this.labelLayer,
    );
    this.app.stage.addChild(this.floorLayer, this.world, this.overlayLayer);
    this.particleLayer.addChild(this.particles.container);
    this.pickupLayer.addChild(this.pickupView.container);
    this.decalLayer.addChild(this.decalView.container);

    // Body strips repeat along the dog, which only whole textures can do, not atlas frames.
    await Assets.load(
      SKIN_IDS.map((skin) => ({
        alias: `dog_strip_${skin}`,
        src: assetUrl(`textures/dog_strip_${skin}@${assetScale}x.png`),
        data: { addressModeU: 'repeat', autoGenerateMipmaps: true },
      })),
    );
    // Canvas text falls back to another font for good if ours has not arrived when it is drawn.
    await document.fonts.load(`700 ${LABEL_FONT_SIZE}px Fredoka`).catch(() => []);

    const grass: Texture = await Assets.load(
      assetUrl(`textures/env_grass_tile@${assetScale}x.png`),
    );
    grass.source.addressMode = 'repeat';
    const band: Texture = await Assets.load({
      src: assetUrl(`textures/env_boundary_band@${assetScale}x.png`),
      data: { addressModeU: 'repeat', autoGenerateMipmaps: true },
    });
    const glow: Texture = await Assets.load(
      assetUrl(`textures/env_boundary_glow@${assetScale}x.png`),
    );
    const vignetteTexture: Texture = await Assets.load(
      assetUrl(`textures/env_vignette@${assetScale}x.png`),
    );

    this.vignette = new Sprite(vignetteTexture);
    this.overlayLayer.addChild(this.vignette);

    this.arenaTextures = { grass, band, glow };
  }

  /** Build arena geometry for a round. Safe to call again on restart. */
  buildArena(arenaRadius: number): void {
    if (this.arenaTextures === undefined) {
      throw new Error('Renderer.init must run before buildArena');
    }
    this.arena?.destroy();
    this.arena = new ArenaView(arenaRadius, this.arenaTextures);
    this.floorLayer.addChild(this.arena.floor);
    // Under the mustard, which is a hazard and has to stay visible.
    this.decalLayer.addChildAt(this.arena.scenery, 0);
  }

  /** Capture the outgoing state so the next draw can interpolate from it. */
  capture(world: World): void {
    for (const dog of world.dogs.values()) {
      let snapshot = this.snapshots.get(dog.id);
      if (snapshot === undefined || snapshot.segments.length < dog.segments.length) {
        snapshot = {
          x: dog.x,
          y: dog.y,
          heading: dog.heading,
          segmentCount: dog.segmentCount,
          segments: new Float32Array(dog.segments.length),
        };
        this.snapshots.set(dog.id, snapshot);
      }
      snapshot.x = dog.x;
      snapshot.y = dog.y;
      snapshot.heading = dog.heading;
      snapshot.segmentCount = dog.segmentCount;
      snapshot.segments.set(dog.segments);
    }
  }

  /** Drop cached views and snapshots — call between rounds. */
  reset(): void {
    for (const view of this.dogViews.values()) view.destroy();
    this.dogViews.clear();
    this.snapshots.clear();
    for (const label of this.labels.values()) label.destroy();
    this.labels.clear();
  }

  draw(world: World, alpha: number, dt: number, target: Dog | undefined): void {
    const { viewportWidth, viewportHeight } = this;

    if (target !== undefined) {
      // Follow the dog where it is drawn, between steps, or the two drift apart and shimmer.
      const from = this.snapshots.get(target.id);
      const cameraTarget: CameraTarget = {
        x: from === undefined ? target.x : lerp(from.x, target.x, alpha),
        y: from === undefined ? target.y : lerp(from.y, target.y, alpha),
        heading: target.heading,
        speed: target.speed,
        bodyRadius: target.bodyRadius,
      };
      this.camera.follow(cameraTarget, dt, viewportHeight);
    }

    // One transform for the whole world layer: scale about the viewport centre, then offset.
    this.world.scale.set(this.camera.zoom);
    this.world.position.set(
      viewportWidth / 2 - (this.camera.x + this.camera.shakeX) * this.camera.zoom,
      viewportHeight / 2 - (this.camera.y + this.camera.shakeY) * this.camera.zoom,
    );

    const playerDistanceFromEdge =
      target === undefined
        ? Number.POSITIVE_INFINITY
        : world.config.arenaRadius - Math.hypot(target.x, target.y);

    if (this.arena !== undefined) {
      this.arena.update(this.camera, viewportWidth, viewportHeight);
      this.arena.warn(playerDistanceFromEdge);
    }
    if (this.vignette !== undefined) {
      this.vignette.width = viewportWidth;
      this.vignette.height = viewportHeight;
    }

    this.stats.decalsDrawn = this.decalView.update(
      world,
      this.camera,
      viewportWidth,
      viewportHeight,
    );

    this.stats.pickupsDrawn = this.pickupView.update(
      world.pickups,
      this.camera,
      viewportWidth,
      viewportHeight,
      world.time,
    );

    this.particles.update(dt);
    this.stats.particlesActive = this.particles.activeCount;

    this.stats.dogsDrawn = 0;
    const halfWidth = this.camera.viewHalfWidth(viewportWidth);
    const halfHeight = this.camera.viewHalfHeight(viewportHeight);
    this.renderTime += dt;

    for (const dog of world.dogs.values()) {
      const view = this.dogViewFor(dog.id);
      const bodyVisible = dogIntersectsView(
        dog,
        this.camera.x,
        this.camera.y,
        halfWidth,
        halfHeight,
      );
      // Keep a dead dog visible for its death frame; the view hides its own live parts.
      view.container.visible = bodyVisible;
      if (!bodyVisible) {
        this.hideLabel(dog.id);
        continue;
      }
      view.update(dog, this.snapshots.get(dog.id), alpha, {
        time: this.renderTime,
        dt,
        wallDistance: world.config.arenaRadius - Math.hypot(dog.x, dog.y),
        dazed: dog.mods.controlsReversed,
        spawnSafe: dog.alive && world.time < dog.invulnUntil,
        starred: dog.mods.phasing,
        fadeWhenDead: dog.id !== target?.id,
        reducedMotion: this.reducedMotion,
      });
      this.stats.dogsDrawn += 1;
      if (dog.id !== target?.id) this.drawLabel(dog, view);
    }

    for (const [id, view] of this.dogViews) {
      if (!world.dogs.has(id)) {
        view.destroy();
        this.dogViews.delete(id);
        this.snapshots.delete(id);
        this.labels.get(id)?.destroy();
        this.labels.delete(id);
      }
    }
  }

  /** Rivals carry their name, matching the leaderboard. You know who you are. */
  private drawLabel(dog: Dog, view: DogView): void {
    let label = this.labels.get(dog.id);
    if (label === undefined) {
      label = new Text({
        text: dog.name,
        style: {
          fontFamily: 'Fredoka',
          fontWeight: '700',
          fontSize: LABEL_FONT_SIZE,
          fill: '#fff6e6',
          stroke: { color: '#3a2a1a', width: 7, join: 'round' },
        },
      });
      label.anchor.set(0.5, 1);
      this.labels.set(dog.id, label);
      this.labelLayer.addChild(label);
    }
    label.visible = dog.alive;
    label.scale.set(LABEL_SCREEN_SIZE / LABEL_FONT_SIZE / this.camera.zoom);
    label.position.set(view.headX, view.headY - dog.headRadius * 1.9);
  }

  private hideLabel(id: number): void {
    const label = this.labels.get(id);
    if (label !== undefined) label.visible = false;
  }

  private dogViewFor(id: number): DogView {
    const existing = this.dogViews.get(id);
    if (existing !== undefined) return existing;
    const view = new DogView();
    this.dogViews.set(id, view);
    this.dogLayer.addChild(view.container);
    return view;
  }
}
