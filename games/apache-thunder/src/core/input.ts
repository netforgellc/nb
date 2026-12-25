/**
 * Polled input state for keyboard, mouse, and touch (SPEC §4.4, M6 mobile).
 *
 * Systems read a stable `Action` enum, never raw key codes, so the touch layer
 * and a future gamepad adapter feed the same actions without touching gameplay.
 *
 * Touch model (tablet): drag anywhere on the left half to steer with a virtual
 * stick; touch the right half to aim there and hold the chain gun.
 */

import type { Camera } from './camera';
import { normalize, vec2, type Vec2 } from './math';

export const Action = {
  Up: 'Up',
  Down: 'Down',
  Left: 'Left',
  Right: 'Right',
  ChainGun: 'ChainGun',
  Rockets: 'Rockets',
  Missiles: 'Missiles',
  CycleTarget: 'CycleTarget',
  Flares: 'Flares',
  Map: 'Map',
  Pause: 'Pause',
} as const;

export type Action = (typeof Action)[keyof typeof Action];

/** Physical key -> action. Multiple keys may map to one action. */
const KEY_BINDINGS: Readonly<Record<string, Action>> = {
  KeyW: Action.Up,
  ArrowUp: Action.Up,
  KeyS: Action.Down,
  ArrowDown: Action.Down,
  KeyA: Action.Left,
  ArrowLeft: Action.Left,
  KeyD: Action.Right,
  ArrowRight: Action.Right,
  Space: Action.ChainGun,
  KeyE: Action.Rockets,
  KeyQ: Action.Missiles,
  Tab: Action.CycleTarget,
  KeyF: Action.Flares,
  KeyM: Action.Map,
  Escape: Action.Pause,
};

/** Mouse button index -> action. */
const MOUSE_BINDINGS: Readonly<Record<number, Action>> = {
  0: Action.ChainGun,
  1: Action.Missiles,
  2: Action.Rockets,
};

/** Virtual-stick travel, in CSS pixels, that equals full deflection. */
const STICK_RANGE = 74;

class InputManager {
  private readonly held = new Set<Action>();
  /** Actions that went down since the last `endFrame()`. */
  private readonly justPressed = new Set<Action>();

  private readonly pointerScreen: Vec2 = vec2();
  private readonly moveVector: Vec2 = vec2();
  private readonly aimWorldPoint: Vec2 = vec2();

  /** True once the mouse moves, enabling strafe aiming (SPEC §4.1). */
  private mouseActive = false;

  /** Virtual stick state, id-tracked so multi-touch does not cross wires. */
  private stickId: number | null = null;
  private readonly stickOrigin: Vec2 = vec2();
  private readonly stickCurrent: Vec2 = vec2();
  private aimTouchId: number | null = null;

  /** Latches once any touch is seen, so on-screen controls can appear. */
  private touchUsed = false;

  /**
   * Screen-space test for on-screen controls. A touch starting inside a control
   * must not also claim the virtual stick or the aim/fire zone.
   */
  private uiHitTest: ((x: number, y: number) => boolean) | null = null;

  private target: HTMLElement | null = null;
  private attached = false;

  attach(target: HTMLElement): void {
    if (this.attached) return;
    this.attached = true;
    this.target = target;

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    target.addEventListener('pointermove', this.onPointerMove);
    target.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    // Right-drag must fire rockets, not open the browser menu.
    target.addEventListener('contextmenu', this.onContextMenu);
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    if (this.target) {
      this.target.removeEventListener('pointermove', this.onPointerMove);
      this.target.removeEventListener('pointerdown', this.onPointerDown);
      this.target.removeEventListener('contextmenu', this.onContextMenu);
    }
    this.held.clear();
    this.justPressed.clear();
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const action = KEY_BINDINGS[event.code];
    if (action === undefined) return;
    // Tab would move focus out of the canvas; Space would scroll the page.
    event.preventDefault();
    if (!this.held.has(action)) this.justPressed.add(action);
    this.held.add(action);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    const action = KEY_BINDINGS[event.code];
    if (action === undefined) return;
    this.held.delete(action);
  };

  /** Dropping focus must not leave keys stuck down. */
  private readonly onBlur = (): void => {
    this.held.clear();
    this.stickId = null;
    this.aimTouchId = null;
  };

  private readonly onPointerMove = (event: Event): void => {
    const pointer = event as PointerEvent;

    if (pointer.pointerType === 'touch') {
      if (pointer.pointerId === this.stickId) {
        this.stickCurrent.x = pointer.clientX;
        this.stickCurrent.y = pointer.clientY;
      } else if (pointer.pointerId === this.aimTouchId) {
        this.pointerScreen.x = pointer.clientX;
        this.pointerScreen.y = pointer.clientY;
      }
      return;
    }

    this.mouseActive = true;
    this.pointerScreen.x = pointer.clientX;
    this.pointerScreen.y = pointer.clientY;
  };

  private readonly onPointerDown = (event: Event): void => {
    const pointer = event as PointerEvent;

    if (pointer.pointerType === 'touch') {
      event.preventDefault();
      this.touchUsed = true;

      // On-screen buttons own the touch; never treat it as stick or fire.
      if (this.uiHitTest?.(pointer.clientX, pointer.clientY)) return;

      const halfway = window.innerWidth / 2;
      if (pointer.clientX < halfway && this.stickId === null) {
        this.stickId = pointer.pointerId;
        this.stickOrigin.x = pointer.clientX;
        this.stickOrigin.y = pointer.clientY;
        this.stickCurrent.x = pointer.clientX;
        this.stickCurrent.y = pointer.clientY;
      } else if (pointer.clientX >= halfway && this.aimTouchId === null) {
        this.aimTouchId = pointer.pointerId;
        this.mouseActive = true;
        this.pointerScreen.x = pointer.clientX;
        this.pointerScreen.y = pointer.clientY;
        if (!this.held.has(Action.ChainGun)) this.justPressed.add(Action.ChainGun);
        this.held.add(Action.ChainGun);
      }
      return;
    }

    const action = MOUSE_BINDINGS[pointer.button];
    if (action === undefined) return;
    event.preventDefault();
    this.mouseActive = true;
    if (!this.held.has(action)) this.justPressed.add(action);
    this.held.add(action);
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') {
      if (event.pointerId === this.stickId) this.stickId = null;
      if (event.pointerId === this.aimTouchId) {
        this.aimTouchId = null;
        this.held.delete(Action.ChainGun);
      }
      return;
    }

    const action = MOUSE_BINDINGS[event.button];
    if (action === undefined) return;
    this.held.delete(action);
  };

  private readonly onContextMenu = (event: Event): void => {
    event.preventDefault();
  };

  isDown(action: Action): boolean {
    return this.held.has(action);
  }

  /** True only on the first frame of a press. */
  pressed(action: Action): boolean {
    return this.justPressed.has(action);
  }

  /** Injects a press from an on-screen control. */
  press(action: Action): void {
    if (!this.held.has(action)) this.justPressed.add(action);
    this.held.add(action);
  }

  release(action: Action): void {
    this.held.delete(action);
  }

  /** Normalized movement direction from keys or the virtual stick. */
  axis(): Vec2 {
    if (this.stickId !== null) {
      const dx = this.stickCurrent.x - this.stickOrigin.x;
      const dy = this.stickCurrent.y - this.stickOrigin.y;
      const length = Math.hypot(dx, dy);
      if (length < 8) {
        this.moveVector.x = 0;
        this.moveVector.y = 0;
        return this.moveVector;
      }
      const scale = Math.min(1, length / STICK_RANGE) / length;
      this.moveVector.x = dx * scale;
      this.moveVector.y = dy * scale;
      return this.moveVector;
    }

    let x = 0;
    let y = 0;
    if (this.held.has(Action.Left)) x -= 1;
    if (this.held.has(Action.Right)) x += 1;
    if (this.held.has(Action.Up)) y -= 1;
    if (this.held.has(Action.Down)) y += 1;
    this.moveVector.x = x;
    this.moveVector.y = y;
    return normalize(this.moveVector);
  }

  get hasMouseAim(): boolean {
    return this.mouseActive;
  }

  /** Cursor position in CSS pixels, for the HUD crosshair. */
  get pointerX(): number {
    return this.pointerScreen.x;
  }

  get pointerY(): number {
    return this.pointerScreen.y;
  }

  /** True while a virtual stick drag or aim touch is active, for the HUD. */
  get usingTouch(): boolean {
    return this.stickId !== null || this.aimTouchId !== null;
  }

  /**
   * True once any touch has been seen. Latched, so on-screen controls stay up
   * for the rest of the session rather than flickering between gestures.
   */
  get touchDetected(): boolean {
    return this.touchUsed;
  }

  /** Registers the on-screen control hit test (see `uiHitTest`). */
  setUiHitTest(test: ((x: number, y: number) => boolean) | null): void {
    this.uiHitTest = test;
  }

  /** Cursor position in world units. Reused buffer. */
  aimWorld(camera: Camera): Vec2 {
    return camera.screenToWorld(this.pointerScreen.x, this.pointerScreen.y, this.aimWorldPoint);
  }

  /** Clears one-frame edge state. Call after every simulation step. */
  endFrame(): void {
    this.justPressed.clear();
  }
}

export const Input = new InputManager();
