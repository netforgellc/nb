/**
 * Terrain renderer: a recycled grid of tile sprites covering the viewport plus
 * a margin (PLAN M1).
 *
 * DEVIATION from PLAN M1's "bake each chunk to one RenderTexture": at
 * CHUNK_SIZE 4096 a chunk RT is 4096*4096*4 = 67 MB, so a 25-chunk resident
 * ring would cost ~1.7 GB of VRAM. Recycling ~190 tile sprites instead costs no
 * render-texture memory, batches into a couple of draw calls, and is likewise
 * independent of WORLD_SIZE. Cells are re-resolved only when the camera crosses
 * a tile boundary.
 */

import { Container, Sprite } from 'pixi.js';
import { Assets, type TextureId } from '@/core/assets';
import type { Camera } from '@/core/camera';
import { TILE } from '@/data/tuning';
import type { WorldLayers } from '@/render/layers';
import { Biome, biomeAt, biomeTexture } from './biomes';
import type { WorldNoise } from './noise';
import { roadPiece, type RoadNetwork } from './roads';

/** Extra rings of tiles beyond the viewport, so scrolling never shows a gap. */
const MARGIN_TILES = 2;

const ROAD_TEXTURE: Readonly<Record<'straight' | 'corner' | 'tee' | 'cross', TextureId>> = {
  straight: 'tile.roadStraight',
  corner: 'tile.roadCorner',
  tee: 'tile.roadTee',
  cross: 'tile.roadCross',
};

/** Neighbour offsets and the shoreline rotation that faces them. */
const SHORE_DIRECTIONS: readonly (readonly [number, number, number])[] = [
  [0, -1, 0], // water north: foam along the top edge (art baseline)
  [1, 0, Math.PI / 2], // water east
  [0, 1, Math.PI], // water south
  [-1, 0, (Math.PI * 3) / 2], // water west
];

interface TerrainCell {
  readonly base: Sprite;
  readonly road: Sprite;
  readonly shores: readonly Sprite[];
}

export class TerrainRenderer {
  private readonly baseLayer = new Container({ label: 'terrainTiles' });
  private readonly overlayLayer = new Container({ label: 'terrainOverlays' });

  private cells: TerrainCell[] = [];
  private cols = 0;
  private rows = 0;

  /** Last resolved origin tile; used to skip redundant rebuilds. */
  private originTileX = Number.NaN;
  private originTileY = Number.NaN;

  constructor(
    layers: WorldLayers,
    private readonly noise: WorldNoise,
    private readonly roads: RoadNetwork,
  ) {
    layers.terrain.addChild(this.baseLayer);
    layers.decals.addChild(this.overlayLayer);
  }

  /** Resident sprite count, for the streaming-bound assertion in M1 tests. */
  get cellCount(): number {
    return this.cells.length;
  }

  /** Rebuilds the sprite grid for a new viewport size. */
  resize(viewWidth: number, viewHeight: number): void {
    const cols = Math.ceil(viewWidth / TILE) + MARGIN_TILES * 2;
    const rows = Math.ceil(viewHeight / TILE) + MARGIN_TILES * 2;
    if (cols === this.cols && rows === this.rows) return;

    for (const cell of this.cells) {
      cell.base.destroy();
      cell.road.destroy();
      for (const shore of cell.shores) shore.destroy();
    }
    this.cells = [];
    this.cols = cols;
    this.rows = rows;

    const total = cols * rows;
    for (let index = 0; index < total; index++) {
      this.cells.push(this.createCell());
    }

    // Force a full re-resolve on the next update.
    this.originTileX = Number.NaN;
    this.originTileY = Number.NaN;
  }

  private createCell(): TerrainCell {
    const base = new Sprite({ texture: Assets.tex('tile.sand'), width: TILE, height: TILE });
    this.baseLayer.addChild(base);

    // Overlays rotate about the tile centre, so they are centre-anchored.
    const road = new Sprite({ texture: Assets.tex('tile.roadStraight'), width: TILE, height: TILE });
    road.anchor.set(0.5);
    road.visible = false;
    this.overlayLayer.addChild(road);

    const shores: Sprite[] = [];
    for (let i = 0; i < SHORE_DIRECTIONS.length; i++) {
      const shore = new Sprite({ texture: Assets.tex('tile.waterEdge'), width: TILE, height: TILE });
      shore.anchor.set(0.5);
      shore.visible = false;
      this.overlayLayer.addChild(shore);
      shores.push(shore);
    }

    return { base, road, shores };
  }

  /** Re-resolves tiles when the camera crosses a tile boundary. */
  update(camera: Camera): void {
    const originTileX = Math.floor(camera.originX / TILE) - MARGIN_TILES;
    const originTileY = Math.floor(camera.originY / TILE) - MARGIN_TILES;
    if (originTileX === this.originTileX && originTileY === this.originTileY) return;

    this.originTileX = originTileX;
    this.originTileY = originTileY;

    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        const cell = this.cells[row * this.cols + col];
        if (!cell) continue;
        this.resolveCell(cell, originTileX + col, originTileY + row);
      }
    }
  }

  private resolveCell(cell: TerrainCell, tileX: number, tileY: number): void {
    const left = tileX * TILE;
    const top = tileY * TILE;
    const centerX = left + TILE / 2;
    const centerY = top + TILE / 2;

    const biome = biomeAt(this.noise, centerX, centerY);
    cell.base.texture = Assets.tex(biomeTexture(biome));
    cell.base.position.set(left, top);

    const isWater = biome === Biome.Water;

    if (isWater) {
      cell.road.visible = false;
    } else {
      const road = this.roads.isRoad(tileX, tileY);
      cell.road.visible = road;
      if (road) {
        const piece = roadPiece(
          this.roads.isRoad(tileX, tileY - 1),
          this.roads.isRoad(tileX + 1, tileY),
          this.roads.isRoad(tileX, tileY + 1),
          this.roads.isRoad(tileX - 1, tileY),
        );
        cell.road.texture = Assets.tex(ROAD_TEXTURE[piece.variant]);
        cell.road.rotation = piece.rotation;
        cell.road.position.set(centerX, centerY);
      }
    }

    // Shorelines are drawn on the land side, foam facing the water.
    for (let i = 0; i < SHORE_DIRECTIONS.length; i++) {
      const shore = cell.shores[i];
      const direction = SHORE_DIRECTIONS[i];
      if (!shore || !direction) continue;

      if (isWater) {
        shore.visible = false;
        continue;
      }

      const [dx, dy, rotation] = direction;
      const neighbour = biomeAt(this.noise, centerX + dx * TILE, centerY + dy * TILE);
      const show = neighbour === Biome.Water;
      shore.visible = show;
      if (show) {
        shore.rotation = rotation;
        shore.position.set(centerX, centerY);
      }
    }
  }
}
