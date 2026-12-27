// Mouse and keyboard, two thumbs, or just the arcade's buttons, turned into what the helicopter should do.
import { IDLE, type Command } from './sim';
import type { Point } from './util';

const REACH = 52;
interface Stick {
  id: number;
  x0: number;
  y0: number;
  x: number;
  y: number;
}
const none = (): Stick => ({ id: -1, x0: 0, y0: 0, x: 0, y: 0 });

export class Controls {
  private keys = new Set<string>();
  mouse = { x: 0, y: 0, on: false, left: false, right: false, middle: false };
  fly = none();
  aim = none();
  rocket = none();
  /** Buttons under a thumb. */
  private held = new Set<string>();
  private tapped = 0;
  private dash = false;
  touch = false;
  live = false;

  constructor(pad: HTMLElement, private el: { fly: HTMLElement; aim: HTMLElement; rocket: HTMLElement }, buttons: Record<'missile' | 'flare' | 'drop', HTMLElement>) {
    for (const [name, b] of Object.entries(buttons)) {
      const off = () => (this.held.delete(name), b.classList.remove('on'));
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        this.touch = e.pointerType !== 'mouse';
        this.held.add(name);
        b.classList.add('on');
      });
      for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(n, off);
    }
    addEventListener('keydown', (e) => {
      if (!this.live) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
      this.touch = false;
      // The arcade's buttons send keys that no person pressed: then there is no mouse to aim with
      if (!e.isTrusted) this.mouse.on = false;
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.clear());
    addEventListener('contextmenu', (e) => e.preventDefault());
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (e.pointerType === 'mouse') {
        Object.assign(this.mouse, { x: e.clientX, y: e.clientY, on: true });
        if (e.button === 0) this.mouse.left = true;
        if (e.button === 1) this.mouse.middle = true;
        if (e.button === 2) this.mouse.right = true;
        return;
      }
      this.touch = true;
      this.mouse.on = false;
      const box = this.el.rocket.getBoundingClientRect();
      const onRocket = Math.hypot(e.clientX - box.x - box.width / 2, e.clientY - box.y - box.height / 2) < box.width * 0.72;
      const which = onRocket ? 'rocket' : e.clientX < innerWidth / 2 ? 'fly' : 'aim';
      if (this[which].id >= 0) return;
      if (which === 'fly') {
        // Twice quickly on the left: boost
        if (e.timeStamp - this.tapped < 320) this.dash = true;
        this.tapped = e.timeStamp;
      }
      const r = this.el[which].getBoundingClientRect();
      let [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
      // The circle comes to the thumb
      if (which !== 'rocket' && Math.hypot(e.clientX - x, e.clientY - y) > r.width * 0.3) {
        this.el[which].style.transform = `translate(${e.clientX - x}px, ${e.clientY - y}px)`;
        [x, y] = [e.clientX, e.clientY];
      } else if (which === 'rocket') [x, y] = [e.clientX, e.clientY];
      this[which] = { id: e.pointerId, x0: x, y0: y, x: 0, y: 0 };
      this.push(which, e);
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') {
        const far = Math.hypot(e.clientX - this.mouse.x, e.clientY - this.mouse.y);
        if (far > 3 && !this.touch) this.mouse.on = true;
        Object.assign(this.mouse, { x: e.clientX, y: e.clientY });
        return;
      }
      for (const w of ['fly', 'aim', 'rocket'] as const) if (this[w].id === e.pointerId) this.push(w, e);
    });
    for (const n of ['pointerup', 'pointercancel'] as const)
      addEventListener(n, (e) => {
        if (e.pointerType === 'mouse') {
          if (e.button === 1) this.mouse.middle = false;
          else if (e.button === 2) this.mouse.right = false;
          else this.mouse.left = false;
          return;
        }
        for (const w of ['fly', 'aim', 'rocket'] as const) if (this[w].id === e.pointerId) this.drop(w);
      });
  }
  private push(which: 'fly' | 'aim' | 'rocket', e: PointerEvent): void {
    const s = this[which];
    const [dx, dy] = [e.clientX - s.x0, e.clientY - s.y0];
    const k = 1 / Math.max(REACH, Math.hypot(dx, dy));
    [s.x, s.y] = [dx * k, dy * k];
    const knob = this.el[which].querySelector('i');
    if (knob && which !== 'rocket') knob.style.transform = `translate(${s.x * REACH * 0.8}px, ${s.y * REACH * 0.8}px)`;
    this.el[which].classList.add('on');
  }
  private drop(which: 'fly' | 'aim' | 'rocket'): void {
    this[which] = none();
    this.el[which].style.transform = '';
    this.el[which].classList.remove('on');
    const knob = this.el[which].querySelector('i');
    if (knob) knob.style.transform = '';
  }
  clear(): void {
    this.keys.clear();
    this.held.clear();
    this.dash = false;
    this.mouse.left = this.mouse.right = this.mouse.middle = false;
    for (const w of ['fly', 'aim', 'rocket'] as const) this.drop(w);
  }

  /** `under` is the spot on the ground below the mouse. */
  read(under: Point | null): Command {
    const k = (...c: string[]) => +c.some((q) => this.keys.has(q));
    const c: Command = { ...IDLE, x: k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), z: k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp') };
    c.missile = !!k('KeyQ') || this.held.has('missile') || this.mouse.middle;
    c.flare = !!k('KeyF') || this.held.has('flare');
    c.drop = !!k('KeyG') || this.held.has('drop');
    c.boost = !!k('ShiftLeft', 'ShiftRight') || this.dash;
    if (this.touch) {
      this.dash = false;
      if (Math.hypot(this.fly.x, this.fly.y) > 0.14) [c.x, c.z] = [this.fly.x, this.fly.y];
      const hand = Math.hypot(this.aim.x, this.aim.y) > 0.25 ? this.aim : Math.hypot(this.rocket.x, this.rocket.y) > 0.35 ? this.rocket : null;
      if (hand) c.way = Math.atan2(hand.x, hand.y);
      c.gun = hand === this.aim;
      c.rocket = this.rocket.id >= 0;
      c.auto = !hand;
      return c;
    }
    c.gun = !!k('Space') || this.mouse.left;
    c.rocket = !!k('KeyE') || this.mouse.right;
    if (this.mouse.on && under) c.at = under;
    else c.auto = true;
    return c;
  }
}
