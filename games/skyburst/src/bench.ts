// Building mode: the cut-open shell, the jars of parts, and the settings for each part.
import * as THREE from 'three';
import { Cutaway, type Part } from './cutaway';
import { forecast } from './launchpad';
import {
  blank,
  CLASSICS,
  clean,
  COLORS,
  mostShells,
  sillyName,
  SLOTS,
  stars,
  toShell,
  WRAPS,
  type Filling,
  type Recipe,
  type Slot,
} from './recipe';
import { MOST, newId, type Shelf } from './shelf';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const PARTS: [Part, string][] = [
  ['tail', 'Tail'],
  ['outer', 'Outer'],
  ['middle', 'Middle'],
  ['core', 'Core'],
  ['burst', 'Burst'],
  ['fuse', 'Fuse'],
  ['lift', 'Lift'],
  ['wrap', 'Case'],
];
const isSlot = (p: Part): p is Slot => (SLOTS as readonly string[]).includes(p);
const css = (hex: number) => '#' + hex.toString(16).padStart(6, '0');
/** What you are holding: a color of star, a small shell, or the scoop that empties a layer. */
type Held = number | 'shells' | 'scoop' | null;

export interface BenchHooks {
  closed(): void;
  load(r: Recipe): void;
  changed(): void;
  clink(up: boolean): void;
}

export class Bench {
  active = false;
  /** 0 = walking view, 1 = bench view. */
  blend = 0;
  readonly cut = new Cutaway();
  private r: Recipe;
  private part: Part | 'shelf' = 'outer';
  private held: Held = null;
  private past: string[] = [];
  private future: string[] = [];
  private settled = '';
  private press: { id: number; x: number; y: number; moved: boolean; spin: number } | null = null;
  private sure = '';
  private eye = new THREE.Vector3();
  private cam = new THREE.PerspectiveCamera();
  private root = $('#bench');
  private tune = $('#tune');

  constructor(
    room: THREE.Object3D,
    private at: THREE.Vector3,
    private canvas: HTMLElement,
    private shelf: Shelf,
    private hooks: BenchHooks,
  ) {
    this.cut.group.position.copy(at);
    room.add(this.cut.group);
    this.r = this.draft() ?? { ...structuredClone(CLASSICS[0]), id: newId(), name: 'Untested', named: false };
    this.settled = JSON.stringify(this.r);
    this.cut.rebuild(this.r);
    this.wire();
  }

  // ---------- opening and closing ----------
  open(): void {
    this.active = true;
    this.root.hidden = false;
    this.show(this.part === 'shelf' ? 'outer' : this.part);
    this.hint();
    this.flight();
  }
  close(): void {
    if (!this.active) return;
    this.active = false;
    this.hold(null);
    this.root.hidden = true;
    (document.activeElement as HTMLElement | null)?.blur();
    this.hooks.closed();
  }
  private draft(): Recipe | null {
    try {
      return clean(JSON.parse(localStorage.getItem('skyburst-draft') ?? 'null'));
    } catch {
      return null;
    }
  }
  /** The recipe may have been renamed after its first launch. */
  renamed(r: Recipe): void {
    if (r.id !== this.r.id || this.r.named) return;
    this.r.name = r.name;
    this.settled = JSON.stringify(this.r);
    $<HTMLInputElement>('#name').value = r.name;
  }

  // ---------- changing the shell ----------
  /** Something changed on screen. `done` is false while a slider is still moving. */
  private apply(done = true): void {
    this.cut.rebuild(this.r);
    if (done) {
      const now = JSON.stringify(this.r);
      if (now !== this.settled) {
        this.past.push(this.settled);
        if (this.past.length > 100) this.past.shift();
        this.future = [];
        this.settled = now;
        try {
          localStorage.setItem('skyburst-draft', now);
        } catch {}
      }
      this.draw();
    }
    this.flight();
  }
  private travel(from: string[], to: string[]): void {
    const back = from.pop();
    if (!back) return;
    to.push(this.settled);
    this.settled = back;
    this.r = JSON.parse(back) as Recipe;
    this.cut.rebuild(this.r);
    this.draw();
    this.flight();
  }
  private start(r: Recipe): void {
    this.r = r;
    this.show('outer');
    this.apply();
    this.cut.spin = 0;
  }
  private place(slot: Slot): void {
    const h = this.held;
    if (h === null) return;
    const old = this.r[slot];
    if (h === 'scoop') this.r[slot] = null;
    else if (h === 'shells') {
      const count = Math.min(mostShells(slot), 3);
      this.r[slot] = { ...(old ?? stars(0, { burn: 1.9 })), kind: 'shells', layout: 'sphere', count };
    } else if (old) this.r[slot] = { ...old, color: h, to: old.to === h ? -1 : old.to };
    else this.r[slot] = stars(h, slot === 'core' ? { burn: 2 } : {});
    this.hooks.clink(false);
    this.hold(null);
    this.cut.spin = 0;
    this.show(slot);
    this.apply();
  }
  private hold(h: Held): void {
    this.held = this.held === h ? null : h;
    if (this.held !== null) this.hooks.clink(true);
    for (const b of this.root.querySelectorAll<HTMLElement>('#tray button')) b.setAttribute('aria-pressed', String(b.dataset.hold === String(this.held)));
    this.root.classList.toggle('holding', this.held !== null);
    this.hint();
  }
  private hint(text?: string): void {
    $('#hint').textContent =
      text ??
      (this.held === null
        ? 'Pick a jar, or tap a part to tune it.'
        : this.held === 'scoop'
          ? 'Tap a layer to empty it.'
          : 'Now tap the layer it goes in.');
  }
  private save(): boolean {
    const ok = this.shelf.save(this.r);
    if (!ok) this.hint(`The shelf is full (${MOST} shells). Remove one first.`);
    this.hooks.changed();
    return ok;
  }

  // ---------- drawing the panel ----------
  private show(p: Part | 'shelf'): void {
    this.part = p;
    this.sure = '';
    this.draw();
    this.tune.scrollTop = 0;
    this.root.querySelector(`#parts [data-part="${p}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  private draw(): void {
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.k;
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-part]')) b.setAttribute('aria-pressed', String(b.dataset.part === this.part));
    const name = $<HTMLInputElement>('#name');
    if (document.activeElement !== name) name.value = this.r.name;
    $<HTMLButtonElement>('#undo').disabled = !this.past.length;
    $<HTMLButtonElement>('#redo').disabled = !this.future.length;
    this.root.classList.toggle('browsing', this.part === 'shelf');
    this.tune.replaceChildren();
    if (this.part === 'shelf') this.drawShelf();
    else if (isSlot(this.part)) this.drawFilling(this.part);
    else this.drawPart(this.part);
    if (focus) this.tune.querySelector<HTMLElement>(`[data-k="${focus}"]`)?.focus();
  }
  private row(label: string): HTMLElement {
    const f = document.createElement('fieldset');
    const l = document.createElement('legend');
    l.textContent = label;
    const d = document.createElement('div');
    f.append(l, d);
    this.tune.append(f);
    return d;
  }
  private choice<const V>(label: string, options: [V, string][], now: V, set: (v: V) => void): void {
    const d = this.row(label);
    d.className = 'seg';
    for (const [v, text] of options) {
      const b = document.createElement('button');
      b.textContent = text;
      b.dataset.k = label + String(v);
      b.setAttribute('aria-pressed', String(v === now));
      b.onclick = () => {
        set(v);
        this.apply();
      };
      d.append(b);
    }
  }
  private swatches(label: string, list: { name: string; hex: number }[], now: number, set: (i: number) => void, none?: string): void {
    const d = this.row(label);
    d.className = 'dots';
    const add = (i: number, name: string, hex?: number) => {
      const b = document.createElement('button');
      b.setAttribute('aria-label', name);
      b.title = name;
      b.dataset.k = label + i;
      b.setAttribute('aria-pressed', String(i === now));
      if (hex === undefined) b.textContent = name;
      else b.style.setProperty('--c', css(hex));
      b.onclick = () => {
        set(i);
        this.apply();
      };
      d.append(b);
    };
    if (none) add(-1, none);
    list.forEach((c, i) => add(i, c.name, c.hex));
  }
  private slider(label: string, lo: number, hi: number, step: number, now: number, say: (v: number) => string, set: (v: number) => void): void {
    const d = this.row(label);
    d.className = 'slide';
    const input = document.createElement('input');
    Object.assign(input, { type: 'range', min: lo, max: hi, step });
    input.value = String(now);
    input.dataset.k = label;
    input.setAttribute('aria-label', label);
    const out = document.createElement('output');
    out.textContent = say(now);
    input.oninput = () => {
      set(Number(input.value));
      out.textContent = say(Number(input.value));
      this.apply(false);
    };
    input.onchange = () => this.apply();
    d.append(input, out);
  }
  private note(text: string): void {
    const p = document.createElement('p');
    p.textContent = text;
    this.tune.append(p);
  }

  private drawFilling(slot: Slot): void {
    const f = this.r[slot];
    if (!f) return this.note('This layer is empty. Take stars or small shells from the jars and drop them in.');
    const set = (more: Partial<Filling>) => Object.assign(f, more);
    if (f.kind === 'shells' && mostShells(slot) > 1)
      this.slider('Small shells', 1, mostShells(slot), 1, f.count, String, (count) => set({ count }));
    this.swatches(f.kind === 'shells' ? 'Stars inside' : 'Color', COLORS, f.color, (color) => set({ color, to: f.to === color ? -1 : f.to }));
    this.swatches('Turns into', COLORS, f.to, (to) => set({ to: to === f.color ? -1 : to }), 'Same');
    this.choice('Trail', [[0, 'None'], [1, 'Short'], [2, 'Medium'], [3, 'Long']], f.trail, (trail) => set({ trail }));
    this.slider('Burn time', 1, 5, 0.1, f.burn, (v) => `${v.toFixed(1)} s`, (burn) => set({ burn }));
    this.choice('Special', [['plain', 'Plain'], ['strobe', 'Strobe'], ['crackle', 'Crackle']], f.effect, (effect) => set({ effect }));
    this.choice(
      'Pattern',
      [['sphere', 'Ball'], ['ring', 'Ring'], ['heart', 'Heart'], ['spiral', 'Spiral']],
      f.layout,
      (layout) => set({ layout }),
    );
    this.choice('Star size', [[0, 'Many small'], [1, 'Medium'], [2, 'Few big']], f.size, (size) => set({ size }));
  }
  private drawPart(p: Exclude<Part, Slot>): void {
    const r = this.r;
    if (p === 'tail')
      this.choice(
        'Rising tail',
        [['none', 'None'], ['gold', 'Gold'], ['silver', 'Silver'], ['thick', 'Thick gold'], ['whistle', 'Whistle']],
        r.tail,
        (tail) => (r.tail = tail),
      );
    if (p === 'burst') {
      this.slider('Burst charge', 0, 10, 0.5, r.burst, (v) => (v === 0 ? 'None' : v <= 3 ? 'Soft' : v <= 7 ? 'Strong' : 'Violent'), (v) => (r.burst = v));
      this.note('Throws the stars outwards. Soft lets them droop, violent flings them wide.');
    }
    if (p === 'fuse') {
      this.slider('Time fuse', 1, 6, 0.1, r.fuse, (v) => `${v.toFixed(1)} s`, (v) => (r.fuse = v));
      this.note('Lit by the launch. When it runs out, the shell bursts, wherever it happens to be.');
    }
    if (p === 'lift') {
      this.slider('Lift charge', 1, 10, 0.5, r.lift, (v) => (v <= 3 ? 'Timid' : v <= 7 ? 'Healthy' : 'Enormous'), (v) => (r.lift = v));
      this.note('Throws the shell out of the tube. Bigger, fuller shells need more.');
    }
    if (p === 'wrap') {
      this.choice('Size', [[0, 'Small'], [1, 'Medium'], [2, 'Large']], r.size, (size) => (r.size = size));
      this.choice('Shape', [['ball', 'Round'], ['can', 'Cylinder']], r.shape, (shape) => (r.shape = shape));
      this.swatches('Wrapper', WRAPS.map((hex, i) => ({ name: `Paper ${i + 1}`, hex })), r.wrap, (wrap) => (r.wrap = wrap));
    }
  }
  private drawShelf(): void {
    const add = (title: string, list: Recipe[], mine: boolean) => {
      const h = document.createElement('h3');
      h.textContent = title;
      this.tune.append(h);
      if (!list.length) this.note('Nothing yet. Loading a shell into the tube saves it here.');
      for (const r of list) {
        const d = document.createElement('div');
        d.className = 'saved';
        const button = (text: string, k: string, f: () => void) => {
          const b = document.createElement('button');
          b.textContent = text;
          b.dataset.k = k + r.id;
          b.onclick = f;
          d.append(b);
          return b;
        };
        const open = button(r.name, 'open', () => {
          const copy = structuredClone(r);
          this.start(mine ? copy : { ...copy, id: newId(), name: `My ${r.name}`.slice(0, 32) });
          this.hint(mine ? undefined : 'Taken apart. This is your own copy.');
        });
        open.className = 'open';
        open.style.setProperty('--c', css(WRAPS[r.wrap]));
        button('Load', 'load', () => {
          this.hooks.load(r);
          this.close();
        });
        if (mine)
          button(this.sure === r.id ? 'Sure?' : 'Remove', 'rm', () => {
            if (this.sure !== r.id) this.sure = r.id;
            else {
              this.sure = '';
              this.shelf.remove(r.id);
              this.hooks.changed();
            }
            this.draw();
          });
        this.tune.append(d);
      }
    };
    add(`Your shells (${this.shelf.mine.length})`, [...this.shelf.mine].reverse(), true);
    add('Classics', CLASSICS, false);
  }
  /** The little drawing of where the shell will go. */
  private flight(): void {
    const f = forecast(toShell(this.r));
    const X = (d: number) => 8 + d * 0.95;
    const Y = (h: number) => 66 - h * 0.42;
    const line = f.path.map(([d, h], i) => `${i ? 'L' : 'M'}${X(d).toFixed(1)} ${Y(h).toFixed(1)}`).join('');
    const [d, h] = f.path[f.path.length - 1];
    $('#arc').setAttribute('d', line);
    $('#pop').setAttribute('transform', `translate(${X(d).toFixed(1)} ${Y(h).toFixed(1)})`);
    $('#pop').classList.toggle('wet', f.when === 'lake');
    const up = `${Math.round(f.height)} m up`;
    $('#guess').textContent = {
      rising: `Bursts on the way up, ${up}`,
      top: `Bursts at the top, ${up}`,
      falling: `Bursts on the way down, ${up}`,
      lake: 'Lands in the lake before it bursts',
      ground: 'Lands on the shore, then bursts. Run!',
    }[f.when];
  }

  // ---------- input ----------
  private wire(): void {
    const parts = $('#parts');
    for (const [p, label] of PARTS) {
      const b = document.createElement('button');
      b.textContent = label;
      b.dataset.part = p;
      b.onclick = () => this.choose(p);
      parts.append(b);
    }
    const tray = $('#tray');
    const jar = (h: Held, name: string, hex?: number) => {
      const b = document.createElement('button');
      b.dataset.hold = String(h);
      b.setAttribute('aria-label', name);
      b.title = name;
      if (hex === undefined) b.textContent = name;
      else b.style.setProperty('--c', css(hex));
      b.className = hex === undefined ? 'tool' : 'jar';
      b.onclick = () => this.hold(h);
      tray.append(b);
    };
    jar('scoop', 'Empty');
    jar('shells', 'Small shells');
    COLORS.forEach((c, i) => jar(i, `${c.name} stars`, c.hex));
    // Dragging from a jar straight onto the shell works as well as tap, tap
    tray.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-hold]');
      if (!b || e.pointerType !== 'mouse') return;
      const up = (u: PointerEvent) => {
        if (document.elementFromPoint(u.clientX, u.clientY) !== this.canvas) return;
        if (this.held === null || String(this.held) !== b.dataset.hold) b.click();
        const p = this.pickAt(u.clientX, u.clientY);
        if (p && isSlot(p)) this.place(p);
      };
      addEventListener('pointerup', up, { once: true });
    });

    const click = (id: string, f: () => void) => ($(id).onclick = f);
    click('#shelf', () => this.choose('shelf'));
    click('#undo', () => this.travel(this.past, this.future));
    click('#redo', () => this.travel(this.future, this.past));
    click('#leave', () => this.close());
    click('#fresh', () => {
      this.start(blank(newId()));
      this.hint('A new, empty shell. You can undo this.');
    });
    click('#load', () => {
      if (!this.save()) return;
      this.hooks.load(this.r);
      this.close();
    });
    click('#dice', () => {
      Object.assign(this.r, { name: sillyName(), named: true });
      this.apply();
    });
    const name = $<HTMLInputElement>('#name');
    name.onfocus = () => name.select();
    name.onchange = () => {
      const text = name.value.trim();
      Object.assign(this.r, { name: text || 'Untested', named: !!text });
      name.blur();
      this.apply();
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.active || this.press) return;
      this.press = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, spin: this.cut.spin };
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      const p = this.press;
      if (!this.active || p?.id !== e.pointerId) return;
      if (Math.abs(e.clientX - p.x) > 8) p.moved = true;
      if (p.moved) this.cut.spin = p.spin + (e.clientX - p.x) * 0.011;
    });
    const up = (e: PointerEvent) => {
      const p = this.press;
      if (p?.id !== e.pointerId) return;
      this.press = null;
      if (!this.active || e.type === 'pointercancel') return;
      if (p.moved) {
        // Settle on the nearest whole turn if it is almost facing you
        const whole = Math.round(this.cut.spin / (Math.PI * 2)) * Math.PI * 2;
        if (Math.abs(this.cut.spin - whole) < 0.7) this.cut.spin = whole;
        return;
      }
      const part = this.pickAt(e.clientX, e.clientY);
      if (part) this.choose(part);
    };
    this.canvas.addEventListener('pointerup', up);
    this.canvas.addEventListener('pointercancel', up);
    addEventListener('keydown', (e) => this.key(e), true);
  }
  private choose(p: Part | 'shelf'): void {
    if (this.held !== null && p !== 'shelf' && isSlot(p)) return this.place(p);
    if (this.held !== null) this.hold(null);
    this.show(p);
  }
  private pickAt(x: number, y: number): Part | null {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.cam);
    return this.cut.pick(ray.ray);
  }
  /** Arrow keys walk between controls, which is also how a gamepad gets around. */
  private key(e: KeyboardEvent): void {
    if (!this.active) return;
    const el = document.activeElement as HTMLElement | null;
    const typing = el?.id === 'name';
    const take = () => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    if (e.code === 'Escape') {
      take();
      if (typing) el.blur();
      else if (this.held !== null) this.hold(null);
      else this.close();
      return;
    }
    if (typing) return e.stopImmediatePropagation();
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
      take();
      return e.shiftKey ? this.travel(this.future, this.past) : this.travel(this.past, this.future);
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code];
    if (dir) {
      take();
      if (el instanceof HTMLInputElement && el.type === 'range' && dir[0]) {
        if (dir[0] > 0) el.stepUp();
        else el.stepDown();
        el.dispatchEvent(new Event('input'));
        el.dispatchEvent(new Event('change'));
      } else this.step(el, dir[0], dir[1]);
    } else if (e.code === 'KeyE') {
      take();
      if (!e.repeat) el?.click();
    } else if (e.code === 'KeyQ') {
      take();
      if (this.held !== null) this.hold(null);
      else this.close();
    } else if (e.code === 'KeyF' || e.code === 'KeyR') {
      take();
      const i = PARTS.findIndex(([p]) => p === this.part);
      const n = PARTS.length;
      const next = PARTS[(i + (e.code === 'KeyR' ? 1 : n - 1) + n) % n][0];
      this.show(next);
      this.root.querySelector<HTMLElement>(`#parts [data-part="${next}"]`)?.focus();
    }
  }
  private step(from: HTMLElement | null, dx: number, dy: number): void {
    const all = [...this.root.querySelectorAll<HTMLElement>('button:not(:disabled), input')].filter((b) => b.getClientRects().length);
    if (!from || !this.root.contains(from)) return this.root.querySelector<HTMLElement>('#parts [aria-pressed="true"]')?.focus();
    const a = from.getBoundingClientRect();
    let best: HTMLElement | null = null;
    let least = Infinity;
    for (const b of all) {
      if (b === from) continue;
      const r = b.getBoundingClientRect();
      const x = (r.left + r.right - a.left - a.right) / 2;
      const y = (r.top + r.bottom - a.top - a.bottom) / 2;
      const ahead = x * dx + y * dy;
      const aside = Math.abs(x * dy) + Math.abs(y * dx);
      if (ahead < 6 || (dx && aside > a.height * 0.7)) continue;
      const cost = ahead + aside * (dx ? 3 : 0.6);
      if (cost < least) {
        least = cost;
        best = b;
      }
    }
    best?.focus();
    best?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  // ---------- camera ----------
  /** Move the camera between the walking view it already has and the bench. */
  update(dt: number, t: number, cam: THREE.PerspectiveCamera, calm: boolean): void {
    const goal = this.active ? 1 : 0;
    this.blend = calm ? goal : THREE.MathUtils.clamp(this.blend + Math.sign(goal - this.blend) * dt * 2.2, 0, 1);
    this.cut.update(t, this.held !== null, this.part === 'shelf' ? 'wrap' : this.part);
    if (!this.blend) {
      if (cam.view) cam.clearViewOffset();
      return;
    }
    const k = this.blend * this.blend * (3 - 2 * this.blend);
    const w = innerWidth;
    const h = innerHeight;
    // The panel covers the bottom of tall screens and the right side of wide ones
    const tall = w < h;
    const low = tall || h <= 480;
    const top = low ? 74 : 40;
    const bottom = low ? 26 : 10;
    const free = tall
      ? { w, h: h * 0.41 - top - bottom, x: w / 2, y: 0 }
      : { w: w - Math.min(440, w * 0.54), h: h - top - bottom, x: 0, y: 0 };
    free.y = top + free.h / 2;
    if (!tall) free.x = free.w / 2;
    const fov = 40;
    const see = 2 * Math.tan((fov * Math.PI) / 360);
    const dist = Math.max((0.84 / see) * (h / free.h), (0.68 / see) * (h / free.w));
    this.eye.set(this.at.x, this.at.y - 0.03 + dist * 0.09, this.at.z - Math.min(4.4, dist));
    const walkFov = cam.fov;
    const target = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().lookAt(this.eye, new THREE.Vector3(this.at.x, this.at.y - 0.03, this.at.z), new THREE.Vector3(0, 1, 0)),
    );
    cam.position.lerp(this.eye, k);
    cam.quaternion.slerp(target, k);
    cam.fov = walkFov + (fov - walkFov) * k;
    cam.setViewOffset(w, h, (w / 2 - free.x) * k, (h / 2 - free.y) * k, w, h);
    cam.updateMatrixWorld();
    this.cam.copy(cam);
  }
}
