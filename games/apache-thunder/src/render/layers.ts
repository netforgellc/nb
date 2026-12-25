/**
 * Fixed render layer stack (SPEC §2, IMPLEMENTATION_PLAN §3).
 *
 * Draw order:
 *   terrain -> decals/roads -> ground shadows -> structures/props
 *          -> units (y-sorted) -> projectiles -> effects -> [screen-space] HUD
 *
 * `world` is offset by the camera each frame; `hud` is screen-space and never
 * moves. Gameplay code adds display objects to a layer and never reorders them.
 */

import { Container } from 'pixi.js';
import type { Camera } from '@/core/camera';

export class WorldLayers {
  /** Camera-transformed root. Everything in world space lives under this. */
  readonly world = new Container({ label: 'world' });

  readonly terrain = new Container({ label: 'terrain' });
  readonly decals = new Container({ label: 'decals' });
  readonly groundShadows = new Container({ label: 'groundShadows' });
  readonly structures = new Container({ label: 'structures' });
  readonly units = new Container({ label: 'units' });
  readonly projectiles = new Container({ label: 'projectiles' });
  readonly effects = new Container({ label: 'effects' });

  /** Screen-space overlay, outside the camera transform. */
  readonly hud = new Container({ label: 'hud' });

  constructor(stage: Container) {
    this.world.addChild(
      this.terrain,
      this.decals,
      this.groundShadows,
      this.structures,
      this.units,
      this.projectiles,
      this.effects,
    );

    // Depth within the unit layer is world Y, so southern units overlap northern.
    this.units.sortableChildren = true;

    stage.addChild(this.world, this.hud);
  }

  /**
   * Positions the world root so the camera's top-left maps to screen (0,0).
   * Rounded to whole pixels to keep sprite edges crisp while scrolling.
   */
  applyCamera(camera: Camera): void {
    this.world.x = -Math.round(camera.originX);
    this.world.y = -Math.round(camera.originY);
  }
}
