/**
 * On-screen controls for touch devices (SPEC §4.4 mobile input).
 *
 * The virtual stick and the aim/fire zone are gestures handled in `core/input`.
 * Everything else — rockets, missiles, flares, cycle target, shop, pause — has
 * no touch gesture, so it needs real buttons or those actions are unreachable.
 *
 * Buttons register a screen-space hit test with `Input` so a touch that lands on
 * a control never also claims the stick or the fire zone.
 */

import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { Assets, type TextureId } from '@/core/assets';
import { Action, Input } from '@/core/input';
import type { WorldLayers } from '@/render/layers';

const BUTTON = 68;
const GAP = 12;
const MARGIN = 18;
const LABEL = 0xf2eedb;

interface ControlButton {
  readonly root: Container;
  /** Screen-space bounds, refreshed by `layout`. */
  readonly bounds: { x: number; y: number; w: number; h: number };
  /** Held action, pressed on down and released on up. */
  readonly action: Action | null;
  /** Momentary handler for UI actions such as shop or pause. */
  readonly tap: (() => void) | null;
  /** Only shown while grounded on the pad. */
  readonly contextual: boolean;
}

export class TouchControls {
  private readonly root = new Container({ label: 'touchControls' });
  private readonly buttons: ControlButton[] = [];
  private landed = false;

  onShop: (() => void) | null = null;
  onPause: (() => void) | null = null;

  constructor(layers: WorldLayers) {
    this.root.visible = false;
    this.root.zIndex = 8000;
    layers.hud.sortableChildren = true;
    layers.hud.addChild(this.root);

    this.add('ui.iconRockets', null, Action.Rockets, false);
    this.add('ui.iconMissiles', null, Action.Missiles, false);
    this.add(null, 'FLR', Action.Flares, false);
    this.add(null, 'TGT', Action.CycleTarget, false);
    this.add('ui.iconCash', null, null, true, () => this.onShop?.());
    this.add(null, 'II', null, false, () => this.onPause?.());

    Input.setUiHitTest((x, y) => this.hitTest(x, y));
  }

  private add(
    icon: TextureId | null,
    label: string | null,
    action: Action | null,
    contextual: boolean,
    tap?: () => void,
  ): void {
    const root = new Container();

    const frame = new Sprite(Assets.tex('ui.slot'));
    frame.width = BUTTON;
    frame.height = BUTTON;
    root.addChild(frame);

    if (icon) {
      const sprite = new Sprite(Assets.tex(icon));
      sprite.anchor.set(0.5);
      sprite.width = 34;
      sprite.height = 34;
      sprite.position.set(BUTTON / 2, BUTTON / 2);
      // The slot art is a dark inset well; untinted icons read too dim on it.
      sprite.tint = LABEL;
      root.addChild(sprite);
    }

    if (label) {
      const text = new Text({
        text: label,
        style: { fill: LABEL, fontFamily: 'monospace', fontSize: 18, fontWeight: 'bold' },
      });
      text.anchor.set(0.5);
      text.position.set(BUTTON / 2, BUTTON / 2);
      root.addChild(text);
    }

    // Pixi hit area so the press highlight and taps work for mouse users too.
    const hit = new Graphics().rect(0, 0, BUTTON, BUTTON).fill({ color: 0xffffff, alpha: 0.001 });
    hit.eventMode = 'static';
    hit.cursor = 'pointer';
    root.addChild(hit);

    const button: ControlButton = {
      root,
      bounds: { x: 0, y: 0, w: BUTTON, h: BUTTON },
      action,
      tap: tap ?? null,
      contextual,
    };

    const press = (): void => {
      root.alpha = 0.65;
      if (button.action) Input.press(button.action);
      button.tap?.();
    };
    const release = (): void => {
      root.alpha = 1;
      if (button.action) Input.release(button.action);
    };

    hit.on('pointerdown', press);
    hit.on('pointerup', release);
    hit.on('pointerupoutside', release);
    hit.on('pointercancel', release);

    this.root.addChild(root);
    this.buttons.push(button);
  }

  /** Shows or hides the whole layer. */
  setVisible(visible: boolean): void {
    this.root.visible = visible;
    if (!visible) this.releaseAll();
  }

  get isVisible(): boolean {
    return this.root.visible;
  }

  /** Contextual controls (shop) only make sense while parked on the pad. */
  setLanded(landed: boolean): void {
    if (landed === this.landed) return;
    this.landed = landed;
    for (const button of this.buttons) {
      if (button.contextual) button.root.visible = landed;
    }
  }

  /** Clears any held action, e.g. when the layer hides mid-press. */
  releaseAll(): void {
    for (const button of this.buttons) {
      button.root.alpha = 1;
      if (button.action) Input.release(button.action);
    }
  }

  /**
   * Two rows bottom-right for weapons, pause under the minimap, shop
   * bottom-centre. Bounds are cached for `hitTest`.
   */
  layout(screenWidth: number, screenHeight: number): void {
    const right = screenWidth - MARGIN - BUTTON;
    const rightInner = right - BUTTON - GAP;
    const bottom = screenHeight - MARGIN - BUTTON;
    const bottomInner = bottom - BUTTON - GAP;

    const places: { x: number; y: number }[] = [
      { x: rightInner, y: bottom },
      { x: right, y: bottom },
      { x: rightInner, y: bottomInner },
      { x: right, y: bottomInner },
      { x: Math.round(screenWidth / 2 - BUTTON / 2), y: bottom },
      // Below the 196 px minimap bezel at y=16.
      { x: right, y: 16 + 196 + GAP },
    ];

    this.buttons.forEach((button, index) => {
      const place = places[index];
      if (!place) return;
      button.root.position.set(place.x, place.y);
      button.bounds.x = place.x;
      button.bounds.y = place.y;
    });
  }

  /** True when a screen point lands on a visible control. */
  hitTest(x: number, y: number): boolean {
    if (!this.root.visible) return false;
    for (const button of this.buttons) {
      if (!button.root.visible) continue;
      const b = button.bounds;
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return true;
    }
    return false;
  }
}
