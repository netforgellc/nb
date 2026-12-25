import { Container, Mesh, MeshGeometry, Texture } from 'pixi.js';
import type { SkinId } from '../config/skins';
import { createRibbon, fillRibbon, ribbonSections } from './bodyRibbon';
import type { Gulp, Ribbon } from './bodyRibbon';

const START_CAPACITY = 32;
const SHADOW_ALPHA = 0.18;
/** Shadow offset, as a fraction of body radius. */
const SHADOW_DROP = 0.3;

/** Draws a dog's body, and its ground shadow, as a single textured ribbon each. */
export class BodyMesh {
  readonly shadow = new Container();
  readonly body = new Container();

  private ribbon: Ribbon;
  private geometry: MeshGeometry;
  private readonly bodyMesh: Mesh;
  private readonly shadowMesh: Mesh;

  constructor(skin: SkinId) {
    this.ribbon = createRibbon(START_CAPACITY);
    this.geometry = toGeometry(this.ribbon);
    this.bodyMesh = new Mesh({ geometry: this.geometry, texture: stripTexture(skin) });
    this.shadowMesh = new Mesh({ geometry: this.geometry, texture: Texture.WHITE });
    this.shadowMesh.tint = 0x3a2a1a;
    this.shadowMesh.alpha = SHADOW_ALPHA;
    this.body.addChild(this.bodyMesh);
    this.shadow.addChild(this.shadowMesh);
  }

  setSkin(skin: SkinId): void {
    this.bodyMesh.texture = stripTexture(skin);
  }

  update(spine: Float32Array, count: number, radius: number, gulps: readonly Gulp[]): void {
    const needed = ribbonSections(count);
    if (needed > this.ribbon.capacity) this.grow(needed);

    fillRibbon(this.ribbon, spine, count, radius, gulps);
    this.geometry.getBuffer('aPosition').update();
    this.geometry.getBuffer('aUV').update();
    this.shadowMesh.position.set(0, radius * SHADOW_DROP);
  }

  destroy(): void {
    // Container.destroy leaves geometry alone, because meshes may share it — as these two do.
    this.geometry.destroy(true);
  }

  private grow(needed: number): void {
    let capacity = this.ribbon.capacity;
    while (capacity < needed) capacity *= 2;
    const old = this.geometry;
    this.ribbon = createRibbon(capacity);
    this.geometry = toGeometry(this.ribbon);
    this.bodyMesh.geometry = this.geometry;
    this.shadowMesh.geometry = this.geometry;
    old.destroy(true);
  }
}

function toGeometry({ positions, uvs, indices }: Ribbon): MeshGeometry {
  const geometry = new MeshGeometry({ positions, uvs, indices });
  geometry.batchMode = 'no-batch';
  return geometry;
}

function stripTexture(skin: SkinId): Texture {
  return Texture.from(`dog_strip_${skin}`);
}
