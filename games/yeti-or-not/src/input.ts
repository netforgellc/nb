// Keyboard (also the console's buttons) and touch, turned into the five things the skier can do.
import type { Grip } from './grip';
import { NONE, type Input } from './sim';

const KEYS: Record<string, Exclude<keyof Input, 'aim'>> = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'tuck', KeyS: 'tuck', ArrowUp: 'brake', KeyW: 'brake', Space: 'jump', ShiftLeft: 'grab', ShiftRight: 'grab', KeyE: 'grab',
};
/** How far the stick moves, and how much of that does nothing. In pixels. */
const REACH = 46;
const DEAD = 10;

export type Way = 'left' | 'right' | 'tuck' | 'brake';
/** The main direction of a push: sideways, down the slope or up it. */
export const way = (dx: number, dy: number): Way =>
  Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'tuck' : 'brake';

export class Controls {
  private keys = new Set<string>();
  private fingers = new Set<number>();
  /** The movement stick: which finger holds it, its middle, and how far it is pushed. */
  stick = { id: -1, x0: 0, y0: 0, dx: 0, dy: 0 };
  /** The way the stick was already pushed at take-off. That push does no tricks. */
  stale: Way | null = null;
  /** The mouse steers from the moment it is used until a key is pressed. */
  mouse = { on: false, x: 0, y: 0, moved: 0, held: false, click: false, inAir: false, right: false };
  /** Set every frame, so that a click in the air can mean a trick instead of a jump. */
  flying = false;
  /** Off while a menu is open, so that keys move through it instead. */
  live = false;
  /** Swaps the stick and the jump side. */
  lefty = false;
  touch = matchMedia('(pointer: coarse)').matches;

  constructor(
    pad: HTMLElement,
    jump: HTMLElement,
    private base: HTMLElement,
    grip: Grip,
  ) {
    addEventListener('keydown', (e) => {
      if (!KEYS[e.code] || !this.live) return;
      this.touch = false;
      this.mouse.on = false;
      this.mouse.moved = 0;
      this.keys.add(e.code);
      if (!(e.target as HTMLElement).closest('button')) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.clear());
    const down = (jump: boolean) => (e: PointerEvent) => {
      e.preventDefault();
      if (e.pointerType === 'mouse') {
        if (e.button === 2) {
          this.mouse.right = true;
          return;
        }
        Object.assign(this.mouse, { on: true, x: grip.x, y: grip.y, held: true, click: !this.flying, inAir: this.flying });
        return;
      }
      this.touch = true;
      this.mouse.on = false;
      // The left half of the screen is the stick, the right half jumps.
      if (jump || e.clientX > innerWidth / 2 !== this.lefty) this.fingers.add(e.pointerId);
      else if (this.stick.id < 0) this.grab(e);
    };
    addEventListener('contextmenu', (e) => e.preventDefault());
    pad.addEventListener('pointerdown', down(false));
    jump.addEventListener('pointerdown', down(true));
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') {
        const m = this.mouse;
        // A small nudge of the mouse doesn't take over from the keyboard.
        m.moved += Math.hypot(grip.x - m.x, grip.y - m.y);
        if (m.moved > 60 && !this.touch) m.on = true;
        m.x = grip.x;
        m.y = grip.y;
        // The right button, pressed or let go while the left one is held, comes as a move and not as a press
        if (e.button === 2) m.right = (e.buttons & 2) > 0;
        return;
      }
      if (e.pointerId === this.stick.id) this.push(e);
    });
    for (const n of ['pointerup', 'pointercancel'] as const) addEventListener(n, (e) => (e.pointerType === 'mouse' ? (this.mouse.held = this.mouse.right = false) : this.drop(e.pointerId)));
  }

  private grab(e: PointerEvent): void {
    this.base.style.transform = '';
    const r = this.base.getBoundingClientRect();
    let [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
    // Touched beside the circle: the circle comes to the thumb.
    if (Math.hypot(e.clientX - x, e.clientY - y) > r.width / 2) {
      this.base.style.transform = `translate(${e.clientX - x}px, ${e.clientY - y}px)`;
      [x, y] = [e.clientX, e.clientY];
    }
    this.stale = null;
    this.stick = { id: e.pointerId, x0: x, y0: y, dx: 0, dy: 0 };
    this.push(e);
  }

  private push(e: PointerEvent): void {
    const s = this.stick;
    const [dx, dy] = [e.clientX - s.x0, e.clientY - s.y0];
    const k = Math.min(1, REACH / Math.max(1, Math.hypot(dx, dy)));
    s.dx = dx * k;
    s.dy = dy * k;
    this.knob();
  }

  private knob(): void {
    (this.base.firstElementChild as HTMLElement).style.transform = `translate(${this.stick.dx}px, ${this.stick.dy}px)`;
  }

  private drop(id: number): void {
    this.fingers.delete(id);
    if (id === this.stick.id) this.letGo();
  }

  private letGo(): void {
    this.stick = { id: -1, x0: 0, y0: 0, dx: 0, dy: 0 };
    this.base.style.transform = '';
    this.knob();
  }

  /** Which way the stick is pushed, or null when it is near the middle. */
  get pushed(): Way | null {
    const { dx, dy } = this.stick;
    return Math.hypot(dx, dy) < DEAD ? null : way(dx, dy);
  }

  /** The stick points where to ski. In the air it does tricks, but only with a new push. */
  steer(): Partial<Input> {
    const to = this.pushed;
    if (to !== this.stale) this.stale = null;
    if (!to) return {};
    if (this.flying) return this.stale ? {} : { [to]: true };
    const { dx, dy } = this.stick;
    return { aim: Math.atan2(dx, Math.max(dy, 0.01)), tuck: dy > REACH * 0.5, brake: dy < -REACH * 0.5 };
  }

  /** Call every frame before steering. */
  fly(on: boolean): void {
    if (on && !this.flying) this.stale = this.pushed;
    this.flying = on;
  }

  clear(): void {
    this.keys.clear();
    this.fingers.clear();
    this.letGo();
    this.mouse.held = this.mouse.click = this.mouse.right = false;
  }

  /** While lying in the snow, any touch counts at once, however short. */
  read(down = false): Input {
    const i = { ...NONE };
    for (const k of this.keys) i[KEYS[k]] = true;
    if (this.fingers.size || (down && this.stick.id >= 0)) i.jump = true;
    const m = this.mouse;
    if (m.on) {
      i.jump ||= m.click || (m.held && !m.inAir);
      m.click = false;
      i.grab ||= m.right;
    }
    return i;
  }
}
