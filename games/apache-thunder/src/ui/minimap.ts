/**
 * Radar/minimap (SPEC §9): bezel, live radar-range reveal, discovered POIs,
 * and high-contrast blips for player, enemies, objectives, and base.
 */

import { Container, Graphics, Sprite } from 'pixi.js';
import { Assets } from '@/core/assets';
import type { Damageable } from '@/entities/combatTypes';
import type { Helicopter } from '@/entities/helicopter';
import type { MissionSystem } from '@/systems/missions';
import type { WorldLayers } from '@/render/layers';
import type { Poi } from '@/world/pois';

const SIZE = 196;
const INNER = 150;

export class Minimap {
  private readonly root = new Container({ label: 'minimap' });
  private readonly plot = new Graphics();
  private readonly blips: readonly Sprite[];

  constructor(layers: WorldLayers) {
    layers.hud.addChild(this.root);
    this.root.addChild(this.plot);

    const frame = new Sprite(Assets.tex('ui.minimapFrame'));
    frame.width = SIZE;
    frame.height = SIZE;
    this.root.addChild(frame);

    const sheet = Assets.frames('ui.blips');
    this.blips = [0, 1, 2, 3].map((index) => {
      const sprite = new Sprite(sheet[index]);
      sprite.anchor.set(0.5);
      sprite.visible = false;
      this.root.addChild(sprite);
      return sprite;
    });
  }

  layout(screenWidth: number): void {
    this.root.position.set(screenWidth - SIZE - 16, 16);
  }

  update(
    heli: Helicopter,
    radarRange: number,
    enemies: readonly Damageable[],
    discovered: readonly number[],
    nearbyPois: readonly Poi[],
    missions: MissionSystem,
    baseX: number,
    baseY: number,
  ): void {
    const scale = INNER / (radarRange * 2);
    const cx = SIZE / 2;
    const cy = SIZE / 2;

    this.plot.clear();
    this.plot.circle(cx, cy, INNER / 2).fill({ color: 0x08211d, alpha: 0.72 });
    this.plot.circle(cx, cy, INNER / 2).stroke({ color: 0x2dbcbc, width: 1, alpha: 0.25 });

    for (const poi of nearbyPois) {
      if (!discovered.includes(poi.id)) continue;
      this.dot(cx, cy, scale, heli.position.x, heli.position.y, poi.x, poi.y, 0xf3bf42, 2);
    }

    for (const enemy of enemies) {
      if (!enemy.alive || enemy.faction !== 'enemy') continue;
      this.dot(cx, cy, scale, heli.position.x, heli.position.y, enemy.position.x, enemy.position.y, 0xcc4334, 2);
    }

    this.place(this.blips[3], cx, cy, scale, heli.position.x, heli.position.y, baseX, baseY);
    const mission = missions.active;
    if (mission) this.place(this.blips[2], cx, cy, scale, heli.position.x, heli.position.y, mission.target.x, mission.target.y);
    else if (this.blips[2]) this.blips[2].visible = false;

    const player = this.blips[0];
    if (player) {
      player.visible = true;
      player.position.set(cx, cy);
      player.rotation = heli.noseAngle;
    }
  }

  setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  private dot(
    cx: number,
    cy: number,
    scale: number,
    originX: number,
    originY: number,
    x: number,
    y: number,
    color: number,
    radius: number,
  ): void {
    const px = cx + (x - originX) * scale;
    const py = cy + (y - originY) * scale;
    if ((px - cx) * (px - cx) + (py - cy) * (py - cy) > (INNER / 2) * (INNER / 2)) return;
    this.plot.circle(px, py, radius).fill(color);
  }

  private place(
    sprite: Sprite | undefined,
    cx: number,
    cy: number,
    scale: number,
    originX: number,
    originY: number,
    x: number,
    y: number,
  ): void {
    if (!sprite) return;
    const px = cx + (x - originX) * scale;
    const py = cy + (y - originY) * scale;
    const inside = (px - cx) * (px - cx) + (py - cy) * (py - cy) <= (INNER / 2) * (INNER / 2);
    sprite.visible = inside;
    if (inside) sprite.position.set(px, py);
  }
}
