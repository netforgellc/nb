// Mouse, keyboard, touch and the console's buttons, turned into what the bull should do.
import type { Grip } from './grip';
import type { Input } from './sim';

const WAYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] };
const MOVES: Record<string, 'charge' | 'kick' | 'toss'> = { Space: 'charge', KeyE: 'kick', KeyQ: 'toss' };
/** How far the stick moves, and how much of that does nothing. In pixels. */
const REACH = 46;
const DEAD = 9;
/** A left press shorter than this many milliseconds is a click (toss), a longer one winds up a charge. */
export const HOLD = 170;
/** A touch on the floor shorter than this many milliseconds is a tap: he walks all the way there. */
const TAP = 250;
/** Touches this close to the middle of the circle take the circle. Any other touch steers him to that spot. */
const NEAR = 105;
/** After this many milliseconds without a walking key, moving the mouse steers him again. */
const BACK = 1000;
/** He gives up on a tapped spot when he gets no closer for this many milliseconds. */
const STUCK = 900;
type Move = 'charge' | 'kick' | 'toss';
type Spot = { x: number; z: number };

export class Controls {
  private keys = new Set<string>();
  /** A press shorter than a frame still counts once. */
  private tapped = new Set<Move>();
  private finger: number | null = null;
  private thumbs = new Map<number, Move>();
  private middle = { x: 0, y: 0 };
  private push = { x: 0, y: 0 };
  /** A finger on the floor, where it is on the screen. */
  private floor: { id: number; x: number; y: number; since: number } | null = null;
  /** The spot in the room he is walking to, and how close he has come. */
  private goal: (Spot & { best: number; at: number }) | null = null;
  private mouse = { x: 0, y: 0, seen: false, on: false, left: false, right: false, since: 0 };
  /** Walking after the pointer, until a walking key is used. */
  private follow = true;
  private keyed = -1e9;
  /** Where the last tap was on the screen, until the next step finds that spot in the room. */
  private last = { x: 0, y: 0 };
  /** True from the moment the mouse is used until a walking key is. */
  pointing = false;
  live = false;
  /** Is the mouse busy with something else at this place on the screen? Then he waits where he is. */
  busy: (x: number, y: number) => boolean = () => false;
  /** The way to a tapped spot, if it isn't straight. */
  route: (from: Spot, to: Spot) => Spot = (_, to) => to;

  constructor(pad: HTMLElement, private base: HTMLElement, buttons: Record<Move, HTMLElement>, private grip: Grip) {
    const touch = (on: boolean) => document.body.classList.toggle('touch', on);
    touch(matchMedia('(pointer: coarse)').matches);
    addEventListener('keydown', (e) => {
      if (!this.live || !(WAYS[e.code] || MOVES[e.code])) return;
      e.preventDefault();
      if (WAYS[e.code]) { this.follow = this.pointing = false; this.goal = null; this.keyed = performance.now(); }
      else if (!e.repeat) this.tapped.add(MOVES[e.code]!);
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); if (WAYS[e.code]) this.keyed = performance.now(); });
    addEventListener('blur', () => this.clear());
    addEventListener('contextmenu', (e) => e.preventDefault());
    for (const [move, el] of Object.entries(buttons) as [Move, HTMLElement][])
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.thumbs.set(e.pointerId, move);
        this.tapped.add(move);
        el.classList.add('on');
      });
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (e.pointerType === 'mouse') { touch(false); this.mouse.on = true; this.buttons(e); return; }
      touch(true);
      const r = base.getBoundingClientRect(), middle = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      if (this.finger !== null) return;
      if (Math.hypot(e.clientX - middle.x, e.clientY - middle.y) > NEAR) {
        this.floor ??= { id: e.pointerId, x: e.clientX, y: e.clientY, since: e.timeStamp };
        return;
      }
      this.finger = e.pointerId;
      this.floor = this.goal = null;
      this.middle = middle;
      // Touched beside the circle: the circle comes to the thumb.
      if (Math.hypot(e.clientX - this.middle.x, e.clientY - this.middle.y) > r.width / 2) {
        base.style.transform = `translate(${e.clientX - this.middle.x}px, ${e.clientY - this.middle.y}px)`;
        this.middle = { x: e.clientX, y: e.clientY };
      }
      this.slide(e);
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') {
        if (!this.follow && (e.movementX || e.movementY) && performance.now() - this.keyed > BACK && !Object.keys(WAYS).some((k) => this.keys.has(k))) this.follow = true;
        this.buttons(e);
      } else if (e.pointerId === this.floor?.id) [this.floor.x, this.floor.y] = [e.clientX, e.clientY];
      else if (e.pointerId === this.finger) this.slide(e);
    });
    for (const n of ['pointerup', 'pointercancel'] as const)
      addEventListener(n, (e) => {
        if (e.pointerType === 'mouse') { this.buttons(e); this.mouse.on = false; }
        const move = this.thumbs.get(e.pointerId);
        this.thumbs.delete(e.pointerId);
        if (move && ![...this.thumbs.values()].includes(move)) buttons[move].classList.remove('on');
        if (e.pointerId === this.finger) this.letGo();
        // After a tap he walks on to the spot. After a longer touch he stops.
        if (e.pointerId === this.floor?.id) {
          if (n === 'pointercancel' || e.timeStamp - this.floor.since > TAP) this.goal = null;
          else this.goal = { x: NaN, z: 0, best: Infinity, at: 0 };
          this.last = { x: this.floor.x, y: this.floor.y };
          this.floor = null;
        }
      });
  }

  /** A second mouse button pressed while the first is down only shows up as a pointermove, so read both every time. */
  private buttons(e: PointerEvent): void {
    const m = this.mouse;
    // Locked in the window, the mouse has no place in its events.
    [m.x, m.y, m.seen] = [this.grip.x, this.grip.y, true];
    this.pointing = true;
    if (!m.on) return;
    const left = (e.buttons & 1) > 0, right = (e.buttons & 2) > 0;
    if (left && !m.left) m.since = e.timeStamp;
    if (!left && m.left && e.timeStamp - m.since < HOLD) this.tapped.add('toss');
    if (right && !m.right) this.tapped.add('kick');
    m.left = left;
    m.right = right;
  }

  private slide(e: PointerEvent): void {
    const [x, y] = [e.clientX - this.middle.x, e.clientY - this.middle.y];
    const k = Math.min(1, REACH / Math.max(1, Math.hypot(x, y)));
    this.push = { x: x * k, y: y * k };
    this.knob();
  }
  private knob(): void { (this.base.firstElementChild as HTMLElement).style.transform = `translate(${this.push.x}px, ${this.push.y}px)`; }
  private letGo(): void {
    this.finger = null;
    this.push = { x: 0, y: 0 };
    this.base.style.transform = '';
    this.knob();
  }

  clear(): void {
    this.keys.clear();
    this.tapped.clear();
    this.thumbs.clear();
    document.querySelectorAll('#moves .on').forEach((e) => e.classList.remove('on'));
    this.letGo();
    this.floor = this.goal = null;
    this.mouse.on = this.mouse.left = this.mouse.right = false;
  }
  /** Give back presses that no step has used yet. */
  again(i: Record<Move, boolean>): void { for (const k of ['charge', 'kick', 'toss'] as const) if (i[k]) this.tapped.add(k); }
  /** The camera goes along with him, so a mouse at rest would point further and further away. With this he walks to where it pointed when it last moved. */
  steady = false;
  private kept: { x: number; y: number; spot: Spot } | null = null;
  /** Stay put until the mouse moves. */
  wait(): void { this.follow = false; this.kept = null; }
  /** A new go starts by following the pointer again. */
  fresh(): void { this.clear(); this.follow = true; }

  /** Which spot the finger or the last tap sends him to, if any. */
  private spot(bull: Spot, ground: (x: number, y: number) => Spot, busy: boolean): Spot | null {
    if (this.floor) return ground(this.floor.x, this.floor.y);
    const g = this.goal, now = performance.now();
    if (!g) return null;
    if (Number.isNaN(g.x)) Object.assign(g, ground(this.last.x, this.last.y), { at: now });
    const d = Math.hypot(g.x - bull.x, g.z - bull.z);
    if (d < g.best - 0.05 || busy) { g.best = d; g.at = now; }
    if (d < 0.7 || now - g.at > STUCK) this.goal = null;
    return this.goal;
  }

  read(bull: { x: number; z: number }, ground: (x: number, y: number) => { x: number; z: number }): Input {
    let [x, z] = [0, 0];
    for (const k of this.keys) { x += WAYS[k]?.[0] ?? 0; z += WAYS[k]?.[1] ?? 0; }
    const n = Math.hypot(x, z);
    if (n > 1) { x /= n; z /= n; }
    const far = Math.hypot(this.push.x, this.push.y);
    const m = this.mouse, touch = document.body.classList.contains('touch');
    let aim: Input['aim'];
    if (far > DEAD) {
      const k = Math.min(1, far / (REACH * 0.7)) / far;
      [x, z] = [this.push.x * k, this.push.y * k];
    } else {
      const mouse = m.seen && !touch && (this.follow || m.left);
      const g = mouse ? ground(m.x, m.y) : touch && !n ? this.spot(bull, ground, this.thumbs.size > 0) : null;
      if (g) {
        // Charges and tosses go where the mouse is now, straight.
        const ax = g.x - bull.x, az = g.z - bull.z, straight = Math.hypot(ax, az);
        if (straight > 0.2) aim = { x: ax / straight, z: az / straight };
        const still = mouse && this.steady;
        if (still && (!this.kept || Math.hypot(this.kept.x - m.x, this.kept.y - m.y) > 1.5)) this.kept = { x: m.x, y: m.y, spot: g };
        const by = this.route(bull, still ? this.kept!.spot : g), dx = by.x - bull.x, dz = by.z - bull.z, d = Math.hypot(dx, dz);
        // He stops a little short of the spot instead of fidgeting on it.
        if ((!mouse || (this.follow && !this.busy(m.x, m.y))) && !n) { const k = d < 0.7 ? 0 : Math.min(1, (d - 0.6) / 0.8) / d; [x, z] = [dx * k, dz * k]; }
      }
    }
    const held = new Set<Move>([...this.thumbs.values(), ...this.tapped]);
    for (const k of this.keys) if (MOVES[k]) held.add(MOVES[k]!);
    if (m.left && performance.now() - m.since >= HOLD) held.add('charge');
    if (m.right) held.add('kick');
    this.tapped.clear();
    return { x, z, aim, charge: held.has('charge'), kick: held.has('kick'), toss: held.has('toss') };
  }
}
