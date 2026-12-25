import { Container, Mesh, MeshGeometry, Sprite, Texture, TilingSprite } from 'pixi.js';
import { clamp } from '../core/math';
import type { Camera } from './Camera';
import { layOutDecor } from './decor';

/** Distance from the wall at which the boundary starts glowing. */
const DANGER_RANGE = 520;
/** Boundary art is 256×96; its kerb starts this far in from the top edge. */
const BAND_LENGTH = 256;
const BAND_DEPTH = 96;
const BAND_KERB_INSET = 10;
/** How far the red warning reaches in from the kerb. */
const GLOW_DEPTH = 150;
/** Ground past the hedge, wide enough to fill the view from the fence at any zoom. */
const OUTSIDE_DEPTH = 5000;
const OUTSIDE_COLOUR = 0x2f6b2c;
/** Sides of the polygon standing in for the arena circle. */
const RING_STEPS = 480;

export interface ArenaTextures {
  grass: Texture;
  band: Texture;
  glow: Texture;
}

/**
 * Arena floor, decorations, and boundary.
 *
 * The grass is a screen-space tiling sprite whose tile offset tracks the camera, so an
 * arbitrarily large arena costs one draw instead of thousands of floor tiles. The boundary is
 * three static rings: warning glow, kerb and hedge, and the ground outside.
 */
export class ArenaView {
  readonly floor: TilingSprite;
  /** World-space scenery. Purely visual: nothing in it affects the game. */
  readonly scenery = new Container();

  private readonly decor: Sprite[] = [];
  private readonly glow: Mesh;

  constructor(arenaRadius: number, textures: ArenaTextures) {
    this.floor = new TilingSprite({ texture: textures.grass, width: 1, height: 1 });

    // Dogs die when their edge touches `arenaRadius`, so that is where the kerb starts.
    const bandInner = arenaRadius - BAND_KERB_INSET;
    const bandOuter = bandInner + BAND_DEPTH;
    // A whole number of repeats, so the pattern meets itself with no seam.
    const repeats = Math.round((Math.PI * (bandInner + bandOuter)) / BAND_LENGTH);

    const outside = ring(Texture.WHITE, bandOuter - 4, bandOuter + OUTSIDE_DEPTH, 1);
    outside.tint = OUTSIDE_COLOUR;
    this.glow = ring(textures.glow, arenaRadius - GLOW_DEPTH, arenaRadius, 1);
    this.scenery.addChild(outside);

    for (const item of layOutDecor(arenaRadius)) {
      const sprite = new Sprite(Texture.from(item.frame));
      sprite.anchor.set(0.5);
      sprite.position.set(item.x, item.y);
      sprite.rotation = item.rotation;
      sprite.scale.set(item.scale);
      sprite.alpha = item.alpha;
      this.decor.push(sprite);
      this.scenery.addChild(sprite);
    }
    this.scenery.addChild(this.glow, ring(textures.band, bandInner, bandOuter, repeats));
  }

  destroy(): void {
    for (const child of this.scenery.children) if (child instanceof Mesh) child.geometry.destroy();
    this.scenery.destroy({ children: true });
    this.floor.destroy();
  }

  /** Resize the floor to the viewport and slide its tiles opposite the camera, shake included. */
  update(camera: Camera, viewportWidth: number, viewportHeight: number): void {
    this.floor.width = viewportWidth;
    this.floor.height = viewportHeight;
    this.floor.tileScale.set(camera.zoom);
    this.floor.tilePosition.set(
      -(camera.x + camera.shakeX) * camera.zoom + viewportWidth / 2,
      -(camera.y + camera.shakeY) * camera.zoom + viewportHeight / 2,
    );

    const halfWidth = camera.viewHalfWidth(viewportWidth);
    const halfHeight = camera.viewHalfHeight(viewportHeight);
    for (const sprite of this.decor) {
      const margin = sprite.width + sprite.height;
      sprite.visible =
        Math.abs(sprite.x - camera.x) < halfWidth + margin &&
        Math.abs(sprite.y - camera.y) < halfHeight + margin;
    }
  }

  /**
   * Light the boundary as the player closes on it.
   *
   * The wall is lethal, so it earns an explicit warning rather than relying on the player
   * noticing the kerb. Glow ramps over the last `DANGER_RANGE` world units.
   */
  warn(playerDistanceFromEdge: number): void {
    const danger = clamp(1 - playerDistanceFromEdge / DANGER_RANGE, 0, 1);
    this.glow.visible = danger > 0;
    this.glow.alpha = danger;
  }
}

/** A flat ring with the texture's top edge inward, repeated `repeats` times around. */
function ring(texture: Texture, inner: number, outer: number, repeats: number): Mesh {
  const positions = new Float32Array((RING_STEPS + 1) * 4);
  const uvs = new Float32Array((RING_STEPS + 1) * 4);
  const indices = new Uint32Array(RING_STEPS * 6);
  for (let step = 0; step <= RING_STEPS; step += 1) {
    const turn = step / RING_STEPS;
    const x = Math.cos(turn * Math.PI * 2);
    const y = Math.sin(turn * Math.PI * 2);
    positions.set([x * inner, y * inner, x * outer, y * outer], step * 4);
    uvs.set([turn * repeats, 0, turn * repeats, 1], step * 4);
    if (step === RING_STEPS) break;
    const at = step * 2;
    indices.set([at, at + 1, at + 2, at + 1, at + 3, at + 2], step * 6);
  }
  return new Mesh({ geometry: new MeshGeometry({ positions, uvs, indices }), texture });
}
