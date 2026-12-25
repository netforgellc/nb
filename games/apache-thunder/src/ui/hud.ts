/**
 * Production HUD (SPEC §9): vitals, magazines, cash/rep, lock, flares,
 * objective, and a mouse-aimed crosshair.
 */

import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { Assets } from '@/core/assets';
import { Input } from '@/core/input';
import type { CombatSystem } from '@/systems/combat';
import type { Economy } from '@/systems/economy';
import type { Helicopter } from '@/entities/helicopter';
import type { MissionSystem } from '@/systems/missions';
import type { WorldLayers } from '@/render/layers';

import { MissionTracker } from './missionTracker';
import { HUD_INK } from './panelTheme';

const TEAL = HUD_INK.teal;
const GOLD = HUD_INK.gold;
const RED = HUD_INK.red;
const PAPER = HUD_INK.paper;

export class Hud {
  private readonly root = new Container({ label: 'hud' });
  private readonly armorFill = new Graphics();
  private readonly fuelFill = new Graphics();
  private readonly gunFill = new Graphics();
  private readonly rocketFill = new Graphics();
  private readonly missileFill = new Graphics();
  private readonly money: Text;
  private readonly status: Text;
  private readonly tracker: MissionTracker;
  private readonly crosshair: Sprite;
  private readonly warning: Sprite;

  constructor(layers: WorldLayers) {
    layers.hud.addChild(this.root);

    this.addGauge('ui.iconArmor', 16, 20, this.armorFill, TEAL, 180);
    this.addGauge('ui.iconFuel', 16, 44, this.fuelFill, GOLD, 180);
    this.addGauge('ui.iconChaingun', 16, 76, this.gunFill, 0xc9b37a, 150);
    this.addGauge('ui.iconRockets', 16, 100, this.rocketFill, 0xd07a3a, 150);
    this.addGauge('ui.iconMissiles', 16, 124, this.missileFill, 0x7aa7d0, 150);

    this.money = new Text({
      text: '',
      style: { fill: GOLD, fontFamily: 'monospace', fontSize: 14, fontWeight: 'bold' },
    });
    this.money.position.set(16, 152);
    this.root.addChild(this.money);

    this.status = new Text({
      text: '',
      style: { fill: PAPER, fontFamily: 'monospace', fontSize: 13 },
    });
    this.status.position.set(16, 174);
    this.root.addChild(this.status);

    // Owns its own scrim, so it sits below the status block rather than
    // competing with it for contrast.
    this.tracker = new MissionTracker(this.root);
    this.tracker.place(16, 206);

    this.crosshair = new Sprite(Assets.tex('ui.crosshair'));
    this.crosshair.anchor.set(0.5);
    this.root.addChild(this.crosshair);

    this.warning = new Sprite(Assets.tex('ui.warningArrow'));
    this.warning.anchor.set(0.5, 1);
    this.warning.visible = false;
    this.root.addChild(this.warning);
  }

  update(
    heli: Helicopter,
    combat: CombatSystem,
    economy: Economy,
    missions: MissionSystem,
    pointerX: number,
    pointerY: number,
    screenWidth: number,
    screenHeight: number,
    warningAngle: number | null,
    landed: boolean,
    nudging: boolean,
  ): void {
    this.drawBar(this.armorFill, 44, 20, 180, heli.armor / Math.max(1, heli.maxArmor), TEAL);
    this.drawBar(this.fuelFill, 44, 44, 180, heli.fuel / Math.max(1, heli.maxFuel), GOLD);
    this.drawBar(this.gunFill, 44, 76, 150, combat.ammo.chaingun / combat.capacity('chaingun'), 0xc9b37a);
    this.drawBar(this.rocketFill, 44, 100, 150, combat.ammo.rockets / combat.capacity('rockets'), 0xd07a3a);
    this.drawBar(this.missileFill, 44, 124, 150, combat.ammo.missiles / combat.capacity('missiles'), 0x7aa7d0);

    this.money.text = `$${economy.cash}   REP ${economy.reputation >= 0 ? '+' : ''}${economy.reputation}`;
    const lock = combat.lockedTarget
      ? `LOCK ${Math.round(combat.lockFraction * 100)}%${combat.lockReady ? ' READY' : ''} x${combat.lockedTargets.length}`
      : 'NO LOCK';
    this.status.text = [
      `${lock}   FLARES ${Math.floor(combat.flares)}`,
      hintFor(landed),
      nudging ? 'RETURN TO COMBAT AREA' : '',
    ]
      .filter(Boolean)
      .join('\n');

    this.tracker.update(missions.status());

    this.crosshair.position.set(pointerX, pointerY);

    if (warningAngle === null) {
      this.warning.visible = false;
    } else {
      this.warning.visible = true;
      this.warning.position.set(screenWidth / 2, screenHeight / 2);
      this.warning.rotation = warningAngle;
      this.warning.tint = RED;
    }
  }

  setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  /**
   * Builds one labelled gauge: icon, recessed track, then the fill on top.
   * Order matters — the fill must be added after the track or the outline
   * paints over it.
   */
  private addGauge(
    id: 'ui.iconArmor' | 'ui.iconFuel' | 'ui.iconChaingun' | 'ui.iconRockets' | 'ui.iconMissiles',
    x: number,
    y: number,
    fill: Graphics,
    color: number,
    width: number,
  ): void {
    const icon = new Sprite(Assets.tex(id));
    icon.width = 20;
    icon.height = 20;
    icon.position.set(x, y - 3);

    const track = new Graphics()
      .roundRect(x + 28, y, width, 14, 3)
      .fill({ color: 0x000000, alpha: 0.5 })
      .stroke({ color, width: 1, alpha: 0.55 });

    this.root.addChild(icon, track, fill);
  }

  private drawBar(fill: Graphics, x: number, y: number, width: number, fraction: number, color: number): void {
    fill.clear();
    const clamped = Math.max(0, Math.min(1, fraction));
    if (clamped <= 0) return;
    fill.roundRect(x + 1, y + 1, (width - 2) * clamped, 12, 2).fill(color);
  }
}

/**
 * Control hint matching the device actually in use. Touch players have no keys,
 * so advertising WASD/ESC to them is worse than saying nothing.
 */
function hintFor(landed: boolean): string {
  if (Input.touchDetected) {
    return landed ? 'LANDED  tap $ for shop' : 'stick to fly  tap right to fire  buttons for rkt/msl/flr';
  }
  return landed ? 'LANDED  B shop' : 'WASD fly  LMB/RMB/Q fire  F flares  ESC pause';
}
