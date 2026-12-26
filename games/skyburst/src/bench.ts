// Building mode: the cut-open shell with a label on every part, settings for the chosen part, and a
// small preview that bursts out of the shell whenever something changes.
import * as THREE from 'three';
import { Cutaway, type Part } from './cutaway';
import { Preview } from './fx';
import { forecast, inWords, MOST_TUBES, randomShell } from './launchpad';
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
/** Left of the shell: what you will see. Right of it: how it flies. Top to bottom, like the shell itself. */
const PARTS: { part: Part; side: 'left' | 'right'; title: string; about: string }[] = [
  { part: 'tail', side: 'left', title: 'Tail', about: 'The streak it leaves on the way up.' },
  { part: 'outer', side: 'left', title: 'Outer', about: 'The biggest shape in the sky.' },
  { part: 'middle', side: 'left', title: 'Middle', about: 'A smaller shape inside the outer one.' },
  { part: 'core', side: 'left', title: 'Core', about: 'The small shape at the very center.' },
  { part: 'wrap', side: 'right', title: 'Case', about: 'Bigger cases hold more and burst wider, but are heavier to launch.' },
  { part: 'burst', side: 'right', title: 'Burst', about: 'Powder that throws the stars out. Soft droops, violent flies wide.' },
  { part: 'fuse', side: 'right', title: 'Timer', about: 'Lit by the launch. When it runs out, the shell bursts.' },
  { part: 'lift', side: 'right', title: 'Launch', about: 'Powder that throws the whole shell into the air.' },
];
const SHAPES = { sphere: 'ball', ring: 'ring', heart: 'heart', spiral: 'spiral' };
const force = (v: number) => (v === 0 ? 'None' : v <= 3 ? 'Soft' : v <= 7 ? 'Strong' : 'Violent');
const push = (v: number) => (v <= 3 ? 'Timid' : v <= 7 ? 'Healthy' : 'Enormous');
const TAILS = { none: 'None', gold: 'Gold', silver: 'Silver', thick: 'Thick gold', whistle: 'Whistle' };
/** What a label says about its part right now. */
function reading(p: Part, r: Recipe): { text: string; dots: number[] } {
  if (isSlot(p)) {
    const f = r[p];
    if (!f) return { text: 'Empty', dots: [] };
    const dots = [COLORS[f.color].hex, ...(f.to >= 0 ? [COLORS[f.to].hex] : [])];
    if (f.kind === 'shells') return { text: f.count === 1 ? '1 shell' : `${f.count} shells`, dots };
    return { text: `${COLORS[f.color].name} ${SHAPES[f.layout]}`, dots };
  }
  const text = {
    tail: TAILS[r.tail],
    wrap: `${['Small', 'Medium', 'Large'][r.size]}${r.shape === 'can' ? ' tube' : ''}`,
    burst: force(r.burst),
    fuse: `${r.fuse.toFixed(1)} s`,
    lift: push(r.lift),
  }[p];
  return { text, dots: p === 'wrap' ? [WRAPS[r.wrap]] : [] };
}
const isSlot = (p: Part): p is Slot => (SLOTS as readonly string[]).includes(p);
const css = (hex: number) => '#' + hex.toString(16).padStart(6, '0');
export interface BenchHooks {
  closed(): void;
  /** Put a copy in the wheelbarrow. False when it is full. */
  load(r: Recipe): boolean;
  /** How many pieces are in the wheelbarrow. */
  carried(): number;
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
  readonly preview = new Preview();
  private stage = { x: 0, y: 0, w: 1, h: 1 };
  private lines = new Map<Part, SVGPolylineElement>();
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
    this.preview.group.position.copy(at);
    room.add(this.cut.group, this.preview.group);
    this.r = this.draft() ?? { ...structuredClone(CLASSICS[0]), id: newId(), name: 'Untested', named: false };
    this.settled = JSON.stringify(this.r);
    this.cut.rebuild(this.r);
    this.wire();
  }

  // ---------- opening and closing ----------
  open(): void {
    this.active = true;
    this.root.hidden = false;
    $('#leave').textContent = '✕';
    this.count();
    this.show(this.part === 'shelf' ? 'outer' : this.part);
    this.flight();
    this.watch(null, 0.8);
  }
  close(): void {
    if (!this.active) return;
    this.active = false;
    this.preview.stop();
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
    if (!done) this.label();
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
        this.watch(null);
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
    this.watch(null);
  }
  private start(r: Recipe): void {
    this.r = r;
    this.show('outer');
    this.apply();
    this.cut.spin = 0;
  }
  private fill(slot: Slot, what: 'nothing' | 'stars' | 'shells', color?: number): void {
    const old = this.r[slot];
    const paint = color ?? old?.color ?? 0;
    const base = old ?? stars(paint, slot === 'core' ? { burn: 2 } : {});
    this.r[slot] =
      what === 'nothing'
        ? null
        : {
            ...base,
            color: paint,
            to: base.to === paint ? -1 : base.to,
            kind: what,
            layout: what === 'shells' ? 'sphere' : base.layout,
            count: Math.min(mostShells(slot), base.count),
          };
    this.hooks.clink(what !== 'nothing');
    this.cut.spin = 0;
    this.part = slot;
    this.apply();
    if (what !== 'nothing') this.cut.drop(slot);
  }
  /** Burst a small copy out of the shell. With a layer, only that layer lights up fully. */
  private watch(spot: Slot | null, delay?: number): void {
    const d = toShell(this.r);
    if (d.layers.length || d.inserts.length) this.preview.play(d, spot, delay);
    else this.preview.stop();
  }
  private hint(text: string): void {
    $('#hint').textContent = text;
  }
  private count(): void {
    $('#load').textContent = `Load ${this.hooks.carried()}/${MOST_TUBES}`;
  }
  private load(r: Recipe): void {
    if (!this.hooks.load(r)) return this.hint('The wheelbarrow is full. Time to go outside!');
    this.count();
    $('#leave').textContent = 'Out →';
    this.hint(`In the wheelbarrow: ${this.hooks.carried()} of ${MOST_TUBES}. Load more, or head out.`);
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
  }
  private draw(): void {
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.k;
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-part]')) b.setAttribute('aria-pressed', String(b.dataset.part === this.part));
    this.label();
    const name = $<HTMLInputElement>('#name');
    if (document.activeElement !== name) name.value = this.r.name;
    $<HTMLButtonElement>('#undo').disabled = !this.past.length;
    $<HTMLButtonElement>('#redo').disabled = !this.future.length;
    this.root.classList.toggle('browsing', this.part === 'shelf');
    this.hint(this.part === 'shelf' ? 'Tap a shell to take it apart, or load it as it is.' : PARTS.find((x) => x.part === this.part)!.about);
    this.tune.replaceChildren();
    if (this.part === 'shelf') this.drawShelf();
    else if (isSlot(this.part)) this.drawFilling(this.part);
    else this.drawPart(this.part);
    if (focus) this.tune.querySelector<HTMLElement>(`[data-k="${focus}"]`)?.focus();
  }
  private label(): void {
    for (const { part } of PARTS) {
      const b = this.root.querySelector<HTMLElement>(`#parts [data-part="${part}"]`)!;
      const { text, dots } = reading(part, this.r);
      const word = b.querySelector('b')!;
      word.textContent = text;
      word.className = '';
      if (word.scrollWidth > word.clientWidth) word.className = 'tight';
      b.classList.toggle('none', text === 'Empty' || text === 'None');
      const dot = b.querySelector<HTMLElement>('i')!;
      dot.hidden = !dots.length;
      if (dots.length) dot.style.background = `linear-gradient(90deg, ${css(dots[0])} 50%, ${css(dots[dots.length - 1])} 50%)`;
    }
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
  private swatches(label: string, list: { name: string; hex: number }[], now: number, set: (i: number) => void, none?: string, jars = false): void {
    const d = this.row(label);
    d.className = jars ? 'dots jars' : 'dots';
    const add = (i: number, name: string, hex?: number) => {
      const b = document.createElement('button');
      b.setAttribute('aria-label', name);
      b.title = name;
      b.dataset.k = label + i;
      b.setAttribute('aria-pressed', String(i === now));
      if (hex === undefined) b.textContent = name;
      else b.style.setProperty('--c', css(hex));
      if (jars) b.dataset.jar = String(i);
      b.onclick = () => {
        set(i);
        if (!jars) this.apply();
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
    this.choice(
      'Fill this layer with',
      [['nothing', 'Nothing'], ['stars', 'Stars'], ['shells', slot === 'core' ? 'A small shell' : 'Small shells']],
      f?.kind ?? 'nothing',
      (what) => this.fill(slot, what),
    );
    this.swatches(f?.kind === 'shells' ? 'Color of the stars inside' : 'Color', COLORS, f?.color ?? -2, (color) => this.fill(slot, f?.kind ?? 'stars', color), undefined, true);
    if (!f) return;
    const set = (more: Partial<Filling>) => Object.assign(f, more);
    if (f.kind === 'shells' && mostShells(slot) > 1)
      this.slider('How many shells', 1, mostShells(slot), 1, f.count, String, (count) => set({ count }));
    this.choice(
      'Pattern',
      [['sphere', 'Ball'], ['ring', 'Ring'], ['heart', 'Heart'], ['spiral', 'Spiral']],
      f.layout,
      (layout) => set({ layout }),
    );
    this.choice('Trail', [[0, 'None'], [1, 'Short'], [2, 'Medium'], [3, 'Long']], f.trail, (trail) => set({ trail }));
    this.choice('Special', [['plain', 'None'], ['strobe', 'Strobe'], ['crackle', 'Crackle']], f.effect, (effect) => set({ effect }));
    this.swatches('Changes color to', COLORS, f.to, (to) => set({ to: to === f.color ? -1 : to }), 'Same');
    this.slider('Burns for', 1, 5, 0.1, f.burn, (v) => `${v.toFixed(1)} s`, (burn) => set({ burn }));
    this.choice('Star size', [[0, 'Many small'], [1, 'Medium'], [2, 'Few big']], f.size, (size) => set({ size }));
  }
  private drawPart(p: Exclude<Part, Slot>): void {
    const r = this.r;
    if (p === 'tail')
      this.choice(
        'Rising tail',
        Object.entries(TAILS) as [Recipe['tail'], string][],
        r.tail,
        (tail) => (r.tail = tail),
      );
    if (p === 'burst') {
      this.slider('Burst powder', 0, 10, 0.5, r.burst, force, (v) => (r.burst = v));
    }
    if (p === 'fuse') {
      this.slider('Timer', 1, 6, 0.1, r.fuse, (v) => `${v.toFixed(1)} s`, (v) => (r.fuse = v));
    }
    if (p === 'lift') {
      this.slider('Launch powder', 1, 10, 0.5, r.lift, push, (v) => (r.lift = v));
    }
    if (p === 'wrap') {
      this.choice('Size', [[0, 'Small'], [1, 'Medium'], [2, 'Large']], r.size, (size) => (r.size = size));
      this.choice('Shape', [['ball', 'Round'], ['can', 'Tube']], r.shape, (shape) => (r.shape = shape));
      this.swatches('Wrapper', WRAPS.map((hex, i) => ({ name: `Paper ${i + 1}`, hex })), r.wrap, (wrap) => (r.wrap = wrap));
    }
  }
  private drawShelf(): void {
    const add = (title: string, list: Recipe[], mine: boolean) => {
      const h = document.createElement('h3');
      h.textContent = title;
      this.tune.append(h);
      if (!list.length) this.note('Nothing yet. Shells you load into the wheelbarrow are saved here.');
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
          if (!mine) this.hint('Taken apart. This is your own copy.');
        });
        open.className = 'open';
        open.style.setProperty('--c', css(WRAPS[r.wrap]));
        button('Load', 'load', () => this.load(r));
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
    $('#guess').textContent = inWords(f);
  }

  // ---------- input ----------
  private wire(): void {
    for (const { part, side, title } of PARTS) {
      const b = document.createElement('button');
      const small = document.createElement('small');
      small.textContent = title;
      b.append(small, document.createElement('i'), document.createElement('b'));
      b.dataset.part = part;
      b.onclick = () => this.choose(part);
      $(`#parts .${side}`).append(b);
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      $('#lines').append(line);
      this.lines.set(part, line);
    }
    // A jar can also be dragged with the mouse straight onto any layer
    this.tune.addEventListener('pointerdown', (e) => {
      const jar = (e.target as HTMLElement).closest<HTMLElement>('[data-jar]');
      if (!jar || e.pointerType !== 'mouse') return;
      const color = Number(jar.dataset.jar);
      const up = (u: PointerEvent) => {
        if (document.elementFromPoint(u.clientX, u.clientY) !== this.canvas) return;
        const p = this.pickAt(u.clientX, u.clientY);
        if (p && isSlot(p)) this.fill(p, this.r[p]?.kind ?? 'stars', color);
      };
      addEventListener('pointerup', up, { once: true });
    });

    const click = (id: string, f: () => void) => ($(id).onclick = f);
    click('#shelf', () => this.choose('shelf'));
    click('#watch', () => this.watch(null, 0));
    click('#undo', () => this.travel(this.past, this.future));
    click('#redo', () => this.travel(this.future, this.past));
    click('#leave', () => this.close());
    click('#fresh', () => {
      this.start(blank(newId()));
      this.hint('An empty shell. Pick a color for the outer layer to begin.');
    });
    for (const [id, chaos] of [
      ['#random', false],
      ['#chaos', true],
    ] as const)
      click(id, () => {
        this.start(randomShell(newId(), chaos));
        this.hooks.clink(true);
        this.hint(chaos ? 'No promises. Stand well back.' : `Meet "${this.r.name}". Press again for another.`);
      });
    click('#load', () => {
      if (this.save()) this.load(this.r);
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
    const again = this.part === p;
    this.show(p);
    this.cut.spin = 0;
    // Show what this layer adds. A second tap plays the whole thing.
    if (p !== 'shelf' && isSlot(p) && this.r[p]) this.watch(again ? null : p);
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
      this.close();
    } else if (e.code === 'KeyF' || e.code === 'KeyR') {
      take();
      const i = PARTS.findIndex((x) => x.part === this.part);
      const n = PARTS.length;
      const next = PARTS[(i + (e.code === 'KeyR' ? 1 : n - 1) + n) % n].part;
      this.choose(next);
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
    this.cut.update(dt, t, this.part === 'shelf' ? 'wrap' : this.part);
    this.preview.update(dt);
    if (!this.blend) {
      if (cam.view) cam.clearViewOffset();
      return;
    }
    const k = this.blend * this.blend * (3 - 2 * this.blend);
    const w = innerWidth;
    const h = innerHeight;
    // The labels' box is the stage. The shell stands between the two columns of labels.
    if (this.active) {
      const box = $('#parts').getBoundingClientRect();
      const label = $('#parts .left').offsetWidth;
      this.stage = { x: box.left + box.width / 2, y: box.top + box.height / 2, w: Math.max(120, box.width - label * 2 - 20), h: box.height };
    }
    const free = this.stage;
    const fov = 40;
    const see = 2 * Math.tan((fov * Math.PI) / 360);
    const dist = Math.max((0.86 / see) * (h / free.h), (0.6 / see) * (h / free.w));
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
    if (this.active) this.point(w, h);
  }
  /** Draw a line from each label to the part it names. */
  private point(w: number, h: number): void {
    const turned = Math.abs(Math.sin(this.cut.group.rotation.y / 2)) > 0.35 || this.blend < 1 || this.preview.showing;
    $('#lines').classList.toggle('off', turned);
    const v = new THREE.Vector3();
    for (const { part, side } of PARTS) {
      const line = this.lines.get(part)!;
      const box = this.root.querySelector(`#parts [data-part="${part}"]`)!.getBoundingClientRect();
      v.copy(this.cut.anchors[part]).applyMatrix4(this.cut.group.matrixWorld).project(this.cam);
      const x = ((v.x + 1) / 2) * w;
      const y = ((1 - v.y) / 2) * h;
      const from = side === 'left' ? box.right : box.left;
      const elbow = from + (side === 'left' ? 10 : -10);
      const mid = box.top + box.height / 2;
      line.setAttribute('points', `${from},${mid} ${elbow},${mid} ${x},${y}`);
      line.classList.toggle('on', part === this.part);
    }
  }
}
