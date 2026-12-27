// Walking and looking: mouse and keyboard, touch, and arrow keys (which is what a gamepad sends).
import * as THREE from 'three';

const LIMIT = 1.5;
export class Controls {
  yaw = 0;
  pitch = 0;
  /** When the player last steered the view, so the game knows when it may help. */
  steeredAt = -1e9;
  enabled = false;
  /** False while L and R are busy choosing a button on the remote. */
  nods = true;
  /** True while the mouse is needed for pressing buttons: dragging looks around instead. */
  free = false;
  /** Held down on the screen, for the drone: 1 up, -1 down. */
  climb = 0;
  private keys = new Set<string>();
  private stick = { id: -1, x0: 0, y0: 0, x: 0, y: 0 };
  private look = { id: -1, x: 0, y: 0 };
  private stickEl = document.querySelector<HTMLElement>('#stick')!;

  constructor(
    private el: HTMLElement,
    readonly touch: boolean,
  ) {
    addEventListener('keydown', (e) => this.keys.add(e.code));
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.release());
    document.addEventListener('mousemove', (e) => {
      if (this.locked && this.enabled) this.turn(e.movementX, e.movementY, 0.0022);
    });
    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if (e.pointerType === 'mouse') {
        if (!this.locked) this.lock();
      } else if (e.clientX < innerWidth * 0.45 && this.stick.id < 0) {
        this.stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 };
        this.stickEl.style.left = `${e.clientX}px`;
        this.stickEl.style.top = `${e.clientY}px`;
        this.stickEl.hidden = false;
        this.knob();
        return el.setPointerCapture(e.pointerId);
      }
      if (this.look.id < 0) {
        this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
        el.setPointerCapture(e.pointerId);
      }
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.enabled) return;
      if (e.pointerId === this.stick.id) {
        const dx = (e.clientX - this.stick.x0) / 50;
        const dy = (e.clientY - this.stick.y0) / 50;
        const over = Math.max(1, Math.hypot(dx, dy));
        this.stick.x = dx / over;
        this.stick.y = dy / over;
        this.knob();
      } else if (e.pointerId === this.look.id && !this.locked) {
        // Dragging the mouse also works, for browsers that refuse to lock the pointer
        this.turn(e.clientX - this.look.x, e.clientY - this.look.y, e.pointerType === 'mouse' ? 0.004 : 0.0055);
        this.look.x = e.clientX;
        this.look.y = e.clientY;
      }
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId === this.look.id) this.look.id = -1;
      if (e.pointerId === this.stick.id) this.dropStick();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  get locked(): boolean {
    return document.pointerLockElement === this.el;
  }
  lock(): void {
    if (this.touch || this.free) return;
    try {
      // Refused (for example, straight after pressing Esc) is fine: dragging still works.
      const p = this.el.requestPointerLock() as unknown as Promise<void> | undefined;
      p?.catch?.(() => {});
    } catch {}
  }
  release(): void {
    this.keys.clear();
    this.look.id = -1;
    this.climb = 0;
    this.dropStick();
  }
  private dropStick(): void {
    this.stick = { id: -1, x0: 0, y0: 0, x: 0, y: 0 };
    this.stickEl.hidden = true;
  }
  private knob(): void {
    (this.stickEl.firstElementChild as HTMLElement).style.translate = `${this.stick.x * 40}px ${this.stick.y * 40}px`;
  }
  private turn(dx: number, dy: number, k: number): void {
    this.yaw -= dx * k;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * k, -LIMIT, LIMIT);
    this.steeredAt = performance.now();
  }

  /** The same controls for the drone, plus up and down. Arrow keys (a gamepad) go where you look, so they can climb too. */
  fly(dt: number): [number, number, number] {
    const k = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    this.turnKeys(dt, k);
    const fast = k('ShiftLeft', 'ShiftRight') || Math.hypot(this.stick.x, this.stick.y) > 0.95 ? 1 : 0;
    const point = k('ArrowUp') - k('ArrowDown');
    let side = k('KeyD') - k('KeyA') + this.stick.x;
    let ahead = k('KeyW') - k('KeyS') - this.stick.y + point * Math.cos(this.pitch);
    let up = (k('Space') - k('KeyX') + this.climb) * 0.7 + point * Math.sin(this.pitch);
    const speed = (fast ? 17 : 8.5) / Math.max(1, Math.hypot(side, ahead, up));
    [side, ahead, up] = [side * speed, ahead * speed, up * speed];
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    return [side * c - ahead * s, up, -side * s - ahead * c];
  }
  private turnKeys(dt: number, k: (...codes: string[]) => number): void {
    const turn = k('ArrowRight') - k('ArrowLeft');
    const nod = !this.nods ? 0 : k('KeyR', 'PageUp') - k('KeyF', 'PageDown');
    if (turn || nod) this.turn(turn * dt, -nod * dt, 1.7);
  }
  /** Returns the wanted walking speed in the world, metres per second. */
  update(dt: number): { x: number; z: number } {
    const k = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    this.turnKeys(dt, k);
    let side = k('KeyD') - k('KeyA') + this.stick.x;
    let ahead = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') - this.stick.y;
    const over = Math.max(1, Math.hypot(side, ahead));
    const speed = k('ShiftLeft', 'ShiftRight') || Math.hypot(this.stick.x, this.stick.y) > 0.95 ? 6.5 : 3.6;
    side = (side / over) * speed;
    ahead = (ahead / over) * speed;
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    return { x: side * c - ahead * s, z: -side * s - ahead * c };
  }
}
