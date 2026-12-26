// Keyboard (also the console's buttons) and touch, turned into the five things the skier can do.
import { NONE, type Input } from './sim';

const KEYS: Record<string, Exclude<keyof Input, 'aim'>> = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'tuck', KeyS: 'tuck', ArrowUp: 'brake', KeyW: 'brake', Space: 'jump',
};
const SWIPE = 26;
/** A finger steers only after this long, so a swipe doesn't start with a twitch to one side. */
const SETTLE = 70;

export class Controls {
  private keys = new Set<string>();
  private fingers = new Map<number, { x0: number; y0: number; x: number; y: number; at: number; jump: boolean }>();
  /** The mouse steers from the moment it is used until a key is pressed. */
  mouse = { on: false, x: 0, y: 0, moved: 0, held: false, click: false, inAir: false };
  /** Set every frame, so that a click in the air can mean a trick instead of a jump. */
  flying = false;
  touch = matchMedia('(pointer: coarse)').matches;

  constructor(pad: HTMLElement, jumps: HTMLElement[]) {
    addEventListener('keydown', (e) => {
      if (!KEYS[e.code] || (e.target as HTMLElement).tagName === 'INPUT') return;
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
        Object.assign(this.mouse, { on: true, x: e.clientX, y: e.clientY, held: true, click: !this.flying, inAir: this.flying });
        return;
      }
      this.touch = true;
      this.mouse.on = false;
      this.fingers.set(e.pointerId, { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, at: performance.now(), jump });
    };
    pad.addEventListener('pointerdown', down(false));
    for (const b of jumps) b.addEventListener('pointerdown', down(true));
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') {
        const m = this.mouse;
        // A small nudge of the mouse doesn't take over from the keyboard.
        m.moved += Math.hypot(e.clientX - m.x, e.clientY - m.y);
        if (m.moved > 60 && !this.touch) m.on = true;
        m.x = e.clientX;
        m.y = e.clientY;
        return;
      }
      const f = this.fingers.get(e.pointerId);
      if (f) Object.assign(f, { x: e.clientX, y: e.clientY });
    });
    for (const n of ['pointerup', 'pointercancel'] as const) addEventListener(n, (e) => (e.pointerType === 'mouse' ? (this.mouse.held = false) : this.fingers.delete(e.pointerId)));
  }

  clear(): void {
    this.keys.clear();
    this.fingers.clear();
    this.mouse.held = this.mouse.click = false;
  }

  /** While lying in the snow, any touch counts at once, however short. */
  read(down = false): Input {
    const i = { ...NONE };
    for (const k of this.keys) i[KEYS[k]] = true;
    for (const f of this.fingers.values()) {
      if (f.jump || down) {
        i.jump = true;
        continue;
      }
      const dx = f.x - f.x0;
      const dy = f.y - f.y0;
      if (Math.abs(dy) > SWIPE) {
        // Swiped: tuck or brake. Slide sideways from where you started to steer as well.
        i[dy > 0 ? 'tuck' : 'brake'] = true;
        if (Math.abs(dx) > SWIPE) i[dx > 0 ? 'right' : 'left'] = true;
      } else if (performance.now() - f.at > SETTLE) i[f.x < innerWidth / 2 ? 'left' : 'right'] = true;
    }
    const m = this.mouse;
    if (m.on) {
      i.jump ||= m.click || (m.held && !m.inAir);
      m.click = false;
    }
    return i;
  }
}
