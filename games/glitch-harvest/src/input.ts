// Keyboard (also the console's buttons), mouse and touch, turned into a direction and a throw.
import type { Grip } from './grip';
import type { Input } from './sim';

const WAYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] };
/** How far the stick moves, and how much of that does nothing. In pixels. */
const REACH = 46;
const DEAD = 9;

export class Controls {
  private keys = new Set<string>();
  /** Keys and taps shorter than a frame still count once. */
  private tapped = false;
  private finger: number | null = null;
  private thrower: number | null = null;
  private middle = { x: 0, y: 0 };
  private push = { x: 0, y: 0 };
  /** `on` while a press that began on the board lasts. */
  private mouse = { x: 0, y: 0, on: false, drive: false, toss: false };
  /** True from the moment the mouse is used until a key is. */
  pointing = false;
  /** Off while a card is open. */
  live = false;

  constructor(pad: HTMLElement, private base: HTMLElement, button: HTMLElement, private grip: Grip) {
    const touch = (on: boolean) => document.body.classList.toggle('touch', on);
    touch(matchMedia('(pointer: coarse)').matches);
    addEventListener('keydown', (e) => {
      if (!this.live || !(WAYS[e.code] || e.code === 'Space')) return;
      e.preventDefault();
      if (e.code === 'Space' && !e.repeat) this.tapped = true;
      this.keys.add(e.code);
      this.pointing = false;
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.clear());
    addEventListener('contextmenu', (e) => e.preventDefault());
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.thrower = e.pointerId;
      this.tapped = true;
    });
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (e.pointerType === 'mouse') {
        touch(false);
        this.mouse.on = true;
        this.buttons(e);
        return;
      }
      touch(true);
      if (e.clientX > innerWidth * 0.6) {
        this.thrower = e.pointerId;
        this.tapped = true;
      } else if (this.finger === null) {
        this.finger = e.pointerId;
        base.style.transform = '';
        const r = base.getBoundingClientRect();
        this.middle = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        // Touched beside the circle: the circle comes to the thumb.
        if (Math.hypot(e.clientX - this.middle.x, e.clientY - this.middle.y) > r.width / 2) {
          base.style.transform = `translate(${e.clientX - this.middle.x}px, ${e.clientY - this.middle.y}px)`;
          this.middle = { x: e.clientX, y: e.clientY };
        }
        this.slide(e);
      }
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') this.buttons(e);
      else if (e.pointerId === this.finger) this.slide(e);
    });
    for (const n of ['pointerup', 'pointercancel'] as const)
      addEventListener(n, (e) => {
        if (e.pointerType === 'mouse') {
          this.buttons(e);
          this.mouse.on = false;
        }
        if (e.pointerId === this.thrower) this.thrower = null;
        if (e.pointerId === this.finger) this.letGo();
      });
  }

  /**
   * Browsers send one pointerdown for the first mouse button and one pointerup for the last. A second button
   * pressed or let go in between only shows up as a pointermove, so read which buttons are down every time.
   */
  private buttons(e: PointerEvent): void {
    const m = this.mouse;
    // Locked in the window, the mouse has no place in its events
    [m.x, m.y] = [this.grip.x, this.grip.y];
    this.pointing = true;
    if (!m.on) return;
    m.drive = (e.buttons & 1) > 0;
    const toss = (e.buttons & 2) > 0;
    if (toss && !m.toss) this.tapped = true;
    m.toss = toss;
  }

  private slide(e: PointerEvent): void {
    const [x, y] = [e.clientX - this.middle.x, e.clientY - this.middle.y];
    const k = Math.min(1, REACH / Math.max(1, Math.hypot(x, y)));
    this.push = { x: x * k, y: y * k };
    this.knob();
  }

  private knob(): void {
    (this.base.firstElementChild as HTMLElement).style.transform = `translate(${this.push.x}px, ${this.push.y}px)`;
  }

  private letGo(): void {
    this.finger = null;
    this.push = { x: 0, y: 0 };
    this.base.style.transform = '';
    this.knob();
  }

  clear(): void {
    this.keys.clear();
    this.letGo();
    this.thrower = null;
    this.tapped = this.mouse.on = this.mouse.drive = this.mouse.toss = false;
  }

  /** `robot` is where the robot is on the screen, for driving towards the mouse. */
  read(robot: { x: number; y: number }): Input {
    let [x, y] = [0, 0];
    for (const k of this.keys) {
      x += WAYS[k]?.[0] ?? 0;
      y += WAYS[k]?.[1] ?? 0;
    }
    const far = Math.hypot(this.push.x, this.push.y);
    if (far > DEAD) {
      // Full speed from well before the rim.
      const k = Math.min(1, far / (REACH * 0.7)) / far;
      [x, y] = [this.push.x * k, this.push.y * k];
    } else if (this.mouse.drive) {
      [x, y] = [this.mouse.x - robot.x, this.mouse.y - robot.y];
      const d = Math.hypot(x, y);
      const k = d < 24 ? 0 : 1 / d;
      [x, y] = [x * k, y * k];
    }
    const input = { x, y, throw: this.tapped || this.keys.has('Space') || this.thrower !== null || this.mouse.toss };
    this.tapped = false;
    return input;
  }
}
