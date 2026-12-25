/**
 * Logical chunk streaming (SPEC §5, PLAN M1).
 *
 * Chunks carry world *content* (decorative props now; POIs and spawned units in
 * M4/M5). Terrain pixels are handled separately by `TerrainRenderer`.
 *
 * Residency is a fixed ring around the camera, so the number of live chunks is
 * (2r+1)^2 regardless of WORLD_SIZE. Content is derived from
 * hash2(seed, cx, cy), so a chunk regenerates identically no matter the order
 * chunks are visited or evicted.
 */

import { Container, Sprite } from 'pixi.js';
import { Assets, type TextureId } from '@/core/assets';
import type { Camera } from '@/core/camera';
import { hash2, type Rng } from '@/core/rng';
import { CHUNK_RING_RADIUS, CHUNK_SIZE, CHUNKS_PER_SIDE, TILE } from '@/data/tuning';
import type { WorldLayers } from '@/render/layers';
import { Biome, biomeAt, isBuildable } from './biomes';
import type { WorldNoise } from './noise';
import type { RoadNetwork } from './roads';

/** Scatter attempts per chunk; each is rejected if the ground is unsuitable. */
const SCATTER_ATTEMPTS = 72;

/** Candidate props per biome, chosen by weighted pick. */
const PROPS_BY_BIOME: Readonly<Partial<Record<Biome, readonly TextureId[]>>> = {
  Sand: ['prop.cactus', 'prop.rockSmall', 'prop.bushDead', 'prop.boulder'],
  Hardpan: ['prop.rockSmall', 'prop.bushDead', 'prop.boulder'],
  Scrub: ['prop.palmTree', 'prop.bushDead', 'prop.rockSmall'],
  Rock: ['prop.boulder', 'prop.rockSmall'],
  Riverbed: ['prop.rockSmall', 'prop.boulder'],
};

interface Chunk {
  readonly container: Container;
}

export class ChunkManager {
  private readonly resident = new Map<string, Chunk>();
  /** Reused across updates so the sweep allocates nothing per frame. */
  private readonly wanted = new Set<string>();

  constructor(
    private readonly layers: WorldLayers,
    private readonly noise: WorldNoise,
    private readonly roads: RoadNetwork,
  ) {}

  /** Live chunk count. Must stay at (2r+1)^2 once warmed, at any WORLD_SIZE. */
  get residentCount(): number {
    return this.resident.size;
  }

  update(camera: Camera): void {
    const centerX = Math.floor(camera.position.x / CHUNK_SIZE);
    const centerY = Math.floor(camera.position.y / CHUNK_SIZE);

    this.wanted.clear();

    for (let cy = centerY - CHUNK_RING_RADIUS; cy <= centerY + CHUNK_RING_RADIUS; cy++) {
      for (let cx = centerX - CHUNK_RING_RADIUS; cx <= centerX + CHUNK_RING_RADIUS; cx++) {
        // The border ring has no content; skip chunks fully outside the map.
        if (cx < 0 || cy < 0 || cx >= CHUNKS_PER_SIDE || cy >= CHUNKS_PER_SIDE) continue;

        const key = `${cx},${cy}`;
        this.wanted.add(key);
        if (!this.resident.has(key)) {
          this.resident.set(key, this.buildChunk(cx, cy));
        }
      }
    }

    for (const [key, chunk] of this.resident) {
      if (this.wanted.has(key)) continue;
      chunk.container.destroy({ children: true });
      this.resident.delete(key);
    }
  }

  private buildChunk(chunkX: number, chunkY: number): Chunk {
    const container = new Container({ label: `chunk ${chunkX},${chunkY}` });
    // Props overlap, so nearer (larger y) props must draw last.
    container.sortableChildren = true;

    const rng = hash2(this.noise.scatterSalt, chunkX, chunkY);
    const originX = chunkX * CHUNK_SIZE;
    const originY = chunkY * CHUNK_SIZE;

    for (let attempt = 0; attempt < SCATTER_ATTEMPTS; attempt++) {
      const x = originX + rng.range(0, CHUNK_SIZE);
      const y = originY + rng.range(0, CHUNK_SIZE);
      const sprite = this.tryPlaceProp(x, y, rng);
      if (sprite) container.addChild(sprite);
    }

    this.layers.structures.addChild(container);
    return { container };
  }

  /** Returns a placed prop sprite, or null when the ground rejects it. */
  private tryPlaceProp(x: number, y: number, rng: Rng): Sprite | null {
    const biome = biomeAt(this.noise, x, y);
    if (!isBuildable(biome) && biome !== Biome.Rock && biome !== Biome.Riverbed) return null;

    // Never litter the road surface.
    if (this.roads.isRoad(Math.floor(x / TILE), Math.floor(y / TILE))) return null;

    const candidates = PROPS_BY_BIOME[biome];
    if (!candidates || candidates.length === 0) return null;

    const sprite = new Sprite(Assets.tex(rng.pick(candidates)));
    sprite.anchor.set(0.5);
    sprite.position.set(x, y);
    sprite.zIndex = y;
    // Slight per-instance variation so repeated art reads as a natural field.
    sprite.scale.set(rng.range(0.85, 1.15));
    return sprite;
  }
}
