import type { DirectionKeys } from './inputMath';
import { headingFromKeys, headingFromOffset, stickFromDrag } from './inputMath';

export type InputSource = 'pointer' | 'keyboard' | 'touch';

export interface Intent {
  /** Desired heading in world radians, or null to hold the current one. */
  targetHeading: number | null;
  boostHeld: boolean;
  source: InputSource;
}

export interface InputSettings {
  /** Higher sensitivity reaches full joystick deflection over a shorter drag. */
  sensitivity: number;
  invertVertical: boolean;
}

const TOUCH_DEADZONE = 12;
const TOUCH_MAX_RADIUS = 72;

const DIRECTION_CODES: Record<string, keyof DirectionKeys> = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
};

const BOOST_CODES: Record<string, true> = { Space: true, ShiftLeft: true, ShiftRight: true };

/**
 * Collects mouse, keyboard, and touch input into a single intent per frame.
 *
 * Keyboard wins when a direction key is held, because a resting mouse would otherwise keep
 * steering and make the keys feel dead. Touch drags act as a floating joystick, alongside the
 * HUD's visible stick and boost button.
 */
export class InputManager {
  private readonly keys: DirectionKeys = { up: false, down: false, left: false, right: false };
  private keyboardBoost = false;

  private pointerX = 0;
  private pointerY = 0;
  private pointerSeen = false;
  private pointerBoost = false;

  private touchId: number | null = null;
  private touchOriginX = 0;
  private touchOriginY = 0;
  private touchX = 0;
  private touchY = 0;
  /** Dedicated on-screen boost button. */
  private touchBoost = false;
  /** Second finger on the canvas, which also boosts. Tracked by id so lifting the steering
   * finger never releases a boost held by another one. */
  private boostTouchId: number | null = null;
  /** False while a menu is up, so gameplay keys leave focused buttons alone. */
  private active = false;
  /** Where the mouse is while it is locked in the window: its events don't say then. */
  pointer: { readonly x: number; readonly y: number } | null = null;

  private settings: InputSettings = { sensitivity: 1, invertVertical: false };
  private touchKnob: HTMLElement | undefined;
  private readonly detachers: (() => void)[] = [];

  setSettings(settings: InputSettings): void {
    this.settings = {
      sensitivity: Math.min(1.6, Math.max(0.6, settings.sensitivity)),
      invertVertical: settings.invertVertical,
    };
  }

  /**
   * Turn gameplay input on for a round and off for menus.
   *
   * Turning it off lets go of everything: a key or button released while a menu is up must not
   * still count as held when play resumes. The aim point is kept.
   */
  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    if (!active) this.releaseAll();
  }

  attach(target: HTMLElement): void {
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      handler: (event: HTMLElementEventMap[K]) => void,
    ): void => {
      target.addEventListener(type, handler, { passive: false });
      this.detachers.push(() => target.removeEventListener(type, handler));
    };
    const onWindow = <K extends keyof WindowEventMap>(
      type: K,
      handler: (event: WindowEventMap[K]) => void,
    ): void => {
      window.addEventListener(type, handler);
      this.detachers.push(() => window.removeEventListener(type, handler));
    };

    on('pointerdown', (event) => {
      if (event.pointerType === 'touch') {
        if (this.touchId !== null) {
          // A second finger is the boost button.
          this.boostTouchId = event.pointerId;
          return;
        }
        this.touchId = event.pointerId;
        this.touchOriginX = event.clientX;
        this.touchOriginY = event.clientY;
        this.touchX = event.clientX;
        this.touchY = event.clientY;
        return;
      }
      this.pointAt(event);
      this.pointerBoost = true;
    });
    on('contextmenu', (event) => event.preventDefault());

    // Releases and mouse movement are watched on the window, not the canvas: menus and the
    // countdown cover the canvas, and would swallow the button-up that ends a boost.
    const release = (event: PointerEvent): void => {
      if (event.pointerType !== 'touch') {
        this.pointerBoost = false;
        return;
      }
      if (event.pointerId === this.touchId) this.touchId = null;
      if (event.pointerId === this.boostTouchId) this.boostTouchId = null;
    };
    onWindow('pointerup', release);
    onWindow('pointercancel', release);

    onWindow('pointermove', (event) => {
      if (event.pointerType !== 'touch') {
        this.pointAt(event);
        // The button can be released outside the browser window, where no event reaches us.
        if (event.buttons === 0) this.pointerBoost = false;
        return;
      }
      if (event.pointerId !== this.touchId) return;
      this.touchX = event.clientX;
      this.touchY = event.clientY;
      event.preventDefault();
    });
    onWindow('keydown', (event) => {
      if (isTypingTarget(event.target)) return;
      if (!this.active) {
        // A boost still held when a menu opens would otherwise press its focused button.
        if (event.repeat && BOOST_CODES[event.code] === true) event.preventDefault();
        return;
      }
      const direction = DIRECTION_CODES[event.code];
      if (direction !== undefined) {
        this.keys[direction] = true;
        event.preventDefault();
      }
      if (BOOST_CODES[event.code] === true) {
        this.keyboardBoost = true;
        event.preventDefault();
      }
    });
    onWindow('keyup', (event) => {
      const direction = DIRECTION_CODES[event.code];
      if (direction !== undefined) this.keys[direction] = false;
      if (BOOST_CODES[event.code] === true) this.keyboardBoost = false;
    });
    onWindow('blur', () => this.releaseAll());
  }

  /** Bind the visible mobile joystick and dedicated boost button. */
  attachTouchControls(joystick: HTMLElement, boost: HTMLElement): void {
    const knob = joystick.querySelector<HTMLElement>('.touch-stick-knob');
    this.touchKnob = knob ?? undefined;

    const startStick = (event: PointerEvent): void => {
      const rect = joystick.getBoundingClientRect();
      this.touchId = event.pointerId;
      this.touchOriginX = rect.left + rect.width / 2;
      this.touchOriginY = rect.top + rect.height / 2;
      this.touchX = event.clientX;
      this.touchY = event.clientY;
      joystick.setPointerCapture(event.pointerId);
      this.moveKnob();
      event.preventDefault();
    };
    const moveStick = (event: PointerEvent): void => {
      if (event.pointerId !== this.touchId) return;
      this.touchX = event.clientX;
      this.touchY = event.clientY;
      this.moveKnob();
      event.preventDefault();
    };
    const endStick = (event: PointerEvent): void => {
      if (event.pointerId !== this.touchId) return;
      this.touchId = null;
      if (joystick.hasPointerCapture(event.pointerId))
        joystick.releasePointerCapture(event.pointerId);
      if (this.touchKnob !== undefined) this.touchKnob.style.transform = 'translate(0, 0)';
      event.preventDefault();
    };
    const startBoost = (event: PointerEvent): void => {
      boost.setPointerCapture(event.pointerId);
      this.touchBoost = true;
      boost.dataset.pressed = 'true';
      event.preventDefault();
    };
    const endBoost = (event: PointerEvent): void => {
      if (boost.hasPointerCapture(event.pointerId)) boost.releasePointerCapture(event.pointerId);
      this.touchBoost = false;
      boost.dataset.pressed = 'false';
      event.preventDefault();
    };

    joystick.addEventListener('pointerdown', startStick);
    joystick.addEventListener('pointermove', moveStick);
    joystick.addEventListener('pointerup', endStick);
    joystick.addEventListener('pointercancel', endStick);
    boost.addEventListener('pointerdown', startBoost);
    boost.addEventListener('pointerup', endBoost);
    boost.addEventListener('pointercancel', endBoost);

    this.detachers.push(
      () => joystick.removeEventListener('pointerdown', startStick),
      () => joystick.removeEventListener('pointermove', moveStick),
      () => joystick.removeEventListener('pointerup', endStick),
      () => joystick.removeEventListener('pointercancel', endStick),
      () => boost.removeEventListener('pointerdown', startBoost),
      () => boost.removeEventListener('pointerup', endBoost),
      () => boost.removeEventListener('pointercancel', endBoost),
    );
  }

  private moveKnob(): void {
    if (this.touchKnob === undefined) return;
    const maxRadius = TOUCH_MAX_RADIUS / this.settings.sensitivity;
    const dx = this.touchX - this.touchOriginX;
    const dy = this.touchY - this.touchOriginY;
    const length = Math.hypot(dx, dy);
    const scale = length > maxRadius ? maxRadius / length : 1;
    this.touchKnob.style.transform = `translate(${(dx * scale).toFixed(1)}px, ${(dy * scale).toFixed(1)}px)`;
  }

  private pointAt(event: PointerEvent): void {
    this.pointerX = this.pointer?.x ?? event.clientX;
    this.pointerY = this.pointer?.y ?? event.clientY;
    this.pointerSeen = true;
  }

  detach(): void {
    for (const detach of this.detachers) detach();
    this.detachers.length = 0;
    this.releaseAll();
  }

  private releaseAll(): void {
    this.keys.up = false;
    this.keys.down = false;
    this.keys.left = false;
    this.keys.right = false;
    this.keyboardBoost = false;
    this.pointerBoost = false;
    this.touchBoost = false;
    this.boostTouchId = null;
    this.touchId = null;
    if (this.touchKnob !== undefined) this.touchKnob.style.transform = 'translate(0, 0)';
  }

  /**
   * Resolve this frame's intent. `anchorX/Y` is the player's position on screen — the heading
   * is measured from the dog, not from the viewport centre, so a lagging camera does not skew
   * steering.
   */
  sample(anchorX: number, anchorY: number): Intent {
    const directionKeys = this.settings.invertVertical
      ? { ...this.keys, up: this.keys.down, down: this.keys.up }
      : this.keys;
    const keyboardHeading = headingFromKeys(directionKeys);
    if (keyboardHeading !== null) {
      return { targetHeading: keyboardHeading, boostHeld: this.keyboardBoost, source: 'keyboard' };
    }

    const touchBoost = this.touchBoost || this.boostTouchId !== null;
    if (this.touchId !== null) {
      const stick = stickFromDrag(
        this.touchOriginX,
        this.touchOriginY,
        this.touchX,
        this.touchY,
        TOUCH_DEADZONE,
        TOUCH_MAX_RADIUS / this.settings.sensitivity,
      );
      const stickY = this.settings.invertVertical ? -stick.y : stick.y;
      const heading = stick.magnitude > 0 ? headingFromOffset(stick.x, stickY) : null;
      // Steering never boosts by itself: boost spends length, so it takes a deliberate press.
      return { targetHeading: heading, boostHeld: touchBoost, source: 'touch' };
    }

    // Dedicated mobile boost works independently of the joystick.
    if (touchBoost) {
      return { targetHeading: null, boostHeld: true, source: 'touch' };
    }
    if (!this.pointerSeen) {
      return { targetHeading: null, boostHeld: this.keyboardBoost, source: 'keyboard' };
    }

    const pointerDy = this.pointerY - anchorY;
    return {
      targetHeading: headingFromOffset(
        this.pointerX - anchorX,
        this.settings.invertVertical ? -pointerDy : pointerDy,
      ),
      boostHeld: this.pointerBoost || this.keyboardBoost,
      source: 'pointer',
    };
  }
}

/** Keyboard gameplay bindings never steal text-entry or native form-control keys. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}
