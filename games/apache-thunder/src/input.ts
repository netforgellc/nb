// Mouse and keyboard, two thumbs, or just the arcade's buttons, turned into what the helicopter should do.
import { IDLE, type Command } from './sim';
import type { Point } from './util';

const REACH = 52;
interface Stick {
  /** The touch that holds it, or null. Browsers may number touches any way they like, below zero too. */
  id: number | null;
  x0: number;
  y0: number;
  x: number;
  y: number;
}
const none = (): Stick => ({ id: null, x0: 0, y0: 0, x: 0, y: 0 });

export type Weapon = 'gun' | 'rocket' | 'missile';
const NAMES: Record<Weapon, string> = { gun: 'Gun', rocket: 'Rockets', missile: 'Missile' };

export class Controls {
  private keys = new Set<string>();
  mouse = { x: 0, y: 0, on: false, left: false, right: false, middle: false };
  fly = none();
  aim = none();
  /** What the right thumb fires. */
  weapon: Weapon = 'gun';
  /** Buttons under a thumb. */
  private held = new Set<string>();
  /** Pressed since the last look, even if let go already. */
  private pressed = new Set<string>();
  private tapped = 0;
  private dash = false;
  touch = false;
  live = false;

  constructor(pad: HTMLElement, private el: { fly: HTMLElement; aim: HTMLElement; rocket: HTMLElement; missile: HTMLElement }, buttons: Record<'flare' | 'drop', HTMLElement>) {
    for (const [name, b] of Object.entries(buttons)) {
      const off = () => (this.held.delete(name), b.classList.remove('on'));
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        this.touch = e.pointerType !== 'mouse';
        this.held.add(name);
        this.pressed.add(name);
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
      // Two thumbs only: a weapon button does not fire, it changes what the aiming thumb fires. Slide on to aim at once
      const near = (el: HTMLElement) => {
        const b = el.getBoundingClientRect();
        return b.width > 0 ? Math.hypot(e.clientX - b.x - b.width / 2, e.clientY - b.y - b.height / 2) / b.width : 9;
      };
      const [r1, r2] = [near(this.el.rocket), near(this.el.missile)];
      const button = Math.min(r1, r2) < 0.66 ? (r1 < r2 ? 'rocket' : 'missile') : null;
      if (button) this.arm(this.weapon === button ? 'gun' : button);
      const which = !button && e.clientX < innerWidth / 2 ? 'fly' : 'aim';
      if (this[which].id !== null) return;
      if (which === 'fly') {
        // Twice quickly on the left: boost
        if (e.timeStamp - this.tapped < 320) this.dash = true;
        this.tapped = e.timeStamp;
      }
      const r = this.el[which].getBoundingClientRect();
      let [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
      // The circle comes to the thumb
      if (button) [x, y] = [e.clientX, e.clientY];
      else if (Math.hypot(e.clientX - x, e.clientY - y) > r.width * 0.3) {
        this.el[which].style.transform = `translate(${e.clientX - x}px, ${e.clientY - y}px)`;
        [x, y] = [e.clientX, e.clientY];
      }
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
      for (const w of ['fly', 'aim'] as const) if (this[w].id === e.pointerId) this.push(w, e);
    });
    for (const n of ['pointerup', 'pointercancel'] as const)
      addEventListener(n, (e) => {
        if (e.pointerType === 'mouse') {
          if (e.button === 1) this.mouse.middle = false;
          else if (e.button === 2) this.mouse.right = false;
          else this.mouse.left = false;
          return;
        }
        for (const w of ['fly', 'aim'] as const) if (this[w].id === e.pointerId) this.drop(w);
      });
  }
  private push(which: 'fly' | 'aim', e: PointerEvent): void {
    const s = this[which];
    const [dx, dy] = [e.clientX - s.x0, e.clientY - s.y0];
    const k = 1 / Math.max(REACH, Math.hypot(dx, dy));
    [s.x, s.y] = [dx * k, dy * k];
    const knob = this.el[which].querySelector('i');
    if (knob) knob.style.transform = `translate(${s.x * REACH * 0.8}px, ${s.y * REACH * 0.8}px)`;
    this.el[which].classList.add('on');
  }
  private drop(which: 'fly' | 'aim'): void {
    this[which] = none();
    this.el[which].style.transform = '';
    this.el[which].classList.remove('on');
    const knob = this.el[which].querySelector('i');
    if (knob) knob.style.transform = '';
  }
  /** Gives the aiming thumb another weapon. */
  arm(w: Weapon): void {
    this.weapon = w;
    this.el.rocket.classList.toggle('on', w === 'rocket');
    this.el.missile.classList.toggle('on', w === 'missile');
    this.el.aim.querySelector('i')!.textContent = NAMES[w];
  }
  clear(): void {
    this.keys.clear();
    this.held.clear();
    this.pressed.clear();
    this.dash = false;
    this.mouse.left = this.mouse.right = this.mouse.middle = false;
    for (const w of ['fly', 'aim'] as const) this.drop(w);
  }

  /** `under` is the spot on the ground below the mouse. */
  read(under: Point | null): Command {
    const k = (...c: string[]) => +c.some((q) => this.keys.has(q));
    const c: Command = { ...IDLE, x: k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), z: k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp') };
    c.missile = !!k('KeyQ') || this.mouse.middle;
    c.flare = !!k('KeyF') || this.held.has('flare') || this.pressed.has('flare');
    c.drop = !!k('KeyG') || this.held.has('drop') || this.pressed.has('drop');
    this.pressed.clear();
    c.boost = !!k('ShiftLeft', 'ShiftRight') || this.dash;
    if (this.touch) {
      this.dash = false;
      if (Math.hypot(this.fly.x, this.fly.y) > 0.14) [c.x, c.z] = [this.fly.x, this.fly.y];
      const hand = Math.hypot(this.aim.x, this.aim.y) > 0.25;
      if (hand) c.way = Math.atan2(this.aim.x, this.aim.y);
      c.gun = hand && this.weapon === 'gun';
      c.rocket = hand && this.weapon === 'rocket';
      c.missile = hand && this.weapon === 'missile';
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
