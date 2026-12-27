// Building mode: the cut-open shell with a label on every part, settings for the chosen part, and a
// small preview that bursts out of the shell whenever something changes.
import * as THREE from 'three';
import { Cutaway, type Model } from './cutaway';
import { Preview } from './fx';
import { LOAD, outlook, randomPiece } from './launchpad';
import {
  blankPiece,
  cleanPiece,
  colorsOf,
  ORDERS,
  NOSES,
  row,
  ROW_KINDS,
  READY,
  shot,
  SHOT_KINDS,
  STAGES,
  stage,
  TYPES,
  type Cake,
  type Piece,
  type PieceType,
  type Rocket,
  type Row,
  type Shot,
  type Stage,
  wobbleOf,
} from './pieces';
import {
  CLASSICS,
  COLORS,
  inksOf,
  mostShells,
  sillyName,
  SLOTS,
  stars,
  WRAPS,
  type Filling,
  type Recipe,
  type Slot,
} from './recipe';
import { newId, type Shelf } from './shelf';
import { CakeCut, RocketCut } from './rackcut';
import { MOST_SPOTS, reflect } from './spots';
import { Tray } from './tray';
import { CandleCut, FountainCut } from './standcut';
import { tile, wrapName } from './wraps';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
interface PartInfo {
  part: string;
  side: 'left' | 'right';
  title: string;
  about: string;
}
/** Left of the picture: what you will see. Right of it: how it works. Top to bottom, like the firework itself. */
const PARTS: Record<PieceType, PartInfo[]> = {
  shell: [
    { part: 'tail', side: 'left', title: 'Tail', about: 'The streak it leaves on the way up.' },
    { part: 'outer', side: 'left', title: 'Outer', about: 'The biggest shape in the sky.' },
    { part: 'middle', side: 'left', title: 'Middle', about: 'A smaller shape inside the outer one.' },
    { part: 'core', side: 'left', title: 'Core', about: 'The small shape at the very center.' },
    { part: 'wrap', side: 'right', title: 'Case', about: 'Bigger cases hold more and burst wider, but are heavier to launch.' },
    { part: 'burst', side: 'right', title: 'Burst', about: 'Powder that throws the stars out. Soft droops, violent flies wide.' },
    { part: 'fuse', side: 'right', title: 'Timer', about: 'Lit by the launch. When it runs out, the shell bursts.' },
    { part: 'lift', side: 'right', title: 'Launch', about: 'Powder that throws the whole shell into the air.' },
  ],
  fountain: [
    { part: 'top', side: 'left', title: 'Burns first', about: 'The top layer burns first.' },
    { part: 'middle', side: 'left', title: 'Then', about: 'The middle layer takes over from the top one.' },
    { part: 'bottom', side: 'left', title: 'Last', about: 'The big finish.' },
    { part: 'nozzle', side: 'right', title: 'Nozzle', about: 'The hole at the top. Narrow is tall and thin, wide is short and bushy.' },
    { part: 'wrap', side: 'right', title: 'Case', about: 'A bigger case sprays higher.' },
  ],
  candle: [
    ...['Fires first', 'Shot 2', 'Shot 3', 'Shot 4', 'Shot 5', 'Shot 6'].map((title, i) => ({
      part: `s${i}`,
      side: i < 4 ? ('left' as const) : ('right' as const),
      title,
      about: i ? 'Shots fire from the top down.' : 'The top one goes first.',
    })),
    { part: 'wrap', side: 'right', title: 'Launch', about: 'Powder that throws each star, and the paper outside.' },
    { part: 'timing', side: 'right', title: 'Timing', about: 'Slow powder between the shots. It can also repeat the whole set.' },
  ],
  cake: [
    ...['Row 1, first', 'Row 2', 'Row 3', 'Row 4'].map((title, i) => ({ part: `r${i}`, side: 'left' as const, title, about: i ? 'Every tube in a row holds the same thing.' : 'This row goes off first.' })),
    { part: 'wrap', side: 'right', title: 'Launch', about: 'How hard it throws, how many tubes, and the paper outside.' },
    { part: 'fan', side: 'right', title: 'Fan', about: 'Lean the outside tubes away from the middle, to paint the sky wide.' },
    { part: 'timing', side: 'right', title: 'Order', about: 'The green fuse shows which tube goes next.' },
    { part: 'r4', side: 'right', title: 'Row 5, last', about: 'The finale. Small shells work well here.' },
  ],
  rocket: [
    { part: 'nose', side: 'left', title: 'Nose', about: 'Pointed cuts through the air. Flat slows it down and unbalances it.' },
    { part: 'outer', side: 'left', title: 'Outer', about: 'The big shape when it bursts.' },
    { part: 'core', side: 'left', title: 'Core', about: 'A smaller shape in the middle.' },
    { part: 'trail', side: 'left', title: 'Sparks', about: 'The color of the trail it leaves.' },
    { part: 'burst', side: 'right', title: 'Burst', about: 'Powder that throws the stars out. It also adds weight on top.' },
    { part: 'fuse', side: 'right', title: 'Timer', about: 'When it runs out, the rocket bursts.' },
    { part: 'motor', side: 'right', title: 'Motor', about: 'More motor, more height.' },
    { part: 'stick', side: 'right', title: 'Stick', about: 'Keeps it straight. It must reach the mark, or the rocket will corkscrew.' },
  ],
};
PARTS.candle.push(...PARTS.candle.splice(4, 2)); // launch and timing sit above the last two shots
const TYPE_NAMES: Record<PieceType, string> = { shell: 'Shell', fountain: 'Fountain', candle: 'Candle', cake: 'Cake', rocket: 'Rocket' };
const SHAPES = { sphere: 'ball', ring: 'ring', heart: 'heart', spiral: 'spiral', hand: 'picture' };
const force = (v: number) => (v === 0 ? 'None' : v <= 3 ? 'Soft' : v <= 7 ? 'Strong' : 'Violent');
const push = (v: number) => (v <= 3 ? 'Timid' : v <= 7 ? 'Healthy' : 'Enormous');
const TAILS = { none: 'None', gold: 'Gold', silver: 'Silver', thick: 'Thick gold', whistle: 'Whistle' };
/** What a label says about its part right now. */
function reading(p: string, r: Piece): { text: string; dots: number[] } {
  const f = filling(p, r);
  if (f === null) return { text: 'Empty', dots: [] };
  if (f) {
    const name = COLORS[f.color].name;
    let dots = [COLORS[f.color].hex, ...(f.to >= 0 ? [COLORS[f.to].hex] : [])];
    if ('burn' in f && 'layout' in f) {
      const own = inksOf(f);
      if (f.layout === 'hand') dots = own.slice(0, 2).map((c) => COLORS[c].hex);
      if (f.kind === 'shells') return { text: f.count === 1 ? '1 shell' : `${f.count} shells`, dots };
      if (f.layout === 'hand') return { text: own.length ? 'Picture' : 'Empty tray', dots };
      return { text: `${name} ${SHAPES[f.layout]}`, dots };
    }
    if ('shell' in f && f.shell) return { text: f.shell.name, dots: colorsOf(f.shell).slice(0, 1).map((c) => COLORS[c].hex) };
    if ('kind' in f) return { text: `${name} ${f.kind}`, dots };
    return { text: f.effect === 'plain' ? name : `${name} ${f.effect}`, dots };
  }
  const size = 'size' in r ? ['Small', 'Medium', 'Large'][r.size] : '';
  if (r.type === 'fountain') return p === 'nozzle' ? { text: width(r.nozzle), dots: [] } : { text: size, dots: [WRAPS[r.wrap]] };
  if (r.type === 'candle') return p === 'timing' ? { text: `${r.gap.toFixed(1)} s${r.rounds > 1 ? ` × ${r.rounds}` : ''}`, dots: [] } : { text: push(r.lift), dots: [WRAPS[r.wrap]] };
  if (r.type === 'cake') {
    if (p === 'fan') return { text: spreadOf(r.fan), dots: [] };
    return p === 'timing' ? { text: ORDER_NAMES[r.order], dots: [] } : { text: push(r.lift), dots: [WRAPS[r.wrap]] };
  }
  if (r.type === 'rocket') {
    if (p === 'trail') return { text: COLORS[r.trail].name, dots: [COLORS[r.trail].hex] };
    const text = { nose: NOSE_NAMES[r.nose], burst: force(r.burst), fuse: `${r.fuse.toFixed(1)} s`, motor: motorOf(r.motor), stick: wobbleOf(r) > 0.12 ? 'Too short!' : 'Balanced' }[p as 'nose'];
    return { text, dots: p === 'nose' ? [WRAPS[r.wrap]] : [] };
  }
  const text = { tail: TAILS[r.tail], wrap: `${size}${r.shape === 'can' ? ' tube' : ''}`, burst: force(r.burst), fuse: `${r.fuse.toFixed(1)} s`, lift: push(r.lift) }[p as 'tail'];
  return { text, dots: p === 'wrap' ? [WRAPS[r.wrap]] : [] };
}
const spreadOf = (v: number) => (v === 0 ? 'Straight' : v <= 4 ? 'Slight' : v <= 7 ? 'Wide' : 'Peacock');
const motorOf = (v: number) => (v <= 3 ? 'Sleepy' : v <= 7 ? 'Healthy' : 'Furious');
const ORDER_NAMES: Record<Cake['order'], string> = { sweep: 'Sweep', zigzag: 'Zigzag', together: 'Whole rows' };
const NOSE_NAMES: Record<Rocket['nose'], string> = { pointed: 'Pointed', round: 'Round', flat: 'Flat' };
const width = (v: number) => (v <= 3 ? 'Narrow' : v <= 6.5 ? 'Medium' : 'Wide');
const isSlot = (p: string): p is Slot => (SLOTS as readonly string[]).includes(p);
const isStage = (p: string): p is (typeof STAGES)[number] => (STAGES as readonly string[]).includes(p);
/** What is packed in a room. null = empty, undefined = this part is not a room. */
function filling(p: string, r: Piece): Filling | Stage | Shot | Row | null | undefined {
  if (r.type === 'shell') return isSlot(p) ? r[p] : undefined;
  if (r.type === 'fountain') return isStage(p) ? r[p] : undefined;
  if (r.type === 'cake') return /^r\d$/.test(p) ? r.rows[Number(p[1])] : undefined;
  if (r.type === 'rocket') return p === 'outer' || p === 'core' ? r[p] : undefined;
  return p[0] === 's' ? r.shots[Number(p.slice(1))] : undefined;
}
const css = (hex: number) => '#' + hex.toString(16).padStart(6, '0');
/** Seconds the finished outside is shown, and seconds to turn round. */
const HOLD = 0.8;
const TURN = 1.2;
export interface BenchHooks {
  closed(): void;
  /** Put a copy in the wheelbarrow. False when it is full. */
  load(r: Piece): boolean;
  /** How many pieces are in the wheelbarrow. */
  carried(): number;
  /** The wrapping papers the player has. */
  wraps(): number[];
  changed(): void;
  clink(up: boolean): void;
}

export class Bench {
  active = false;
  /** 0 = walking view, 1 = bench view. */
  blend = 0;
  private models = { shell: new Cutaway(), fountain: new FountainCut(), candle: new CandleCut(), cake: new CakeCut(), rocket: new RocketCut() };
  private r: Piece;
  /** The part being tuned. */
  private part = 'outer';
  /** The type the labels were made for. */
  private labelled: PieceType | null = null;
  readonly preview = new Preview();
  private stage = { x: 0, y: 0, w: 1, h: 1 };
  /** Placing stars by hand. */
  readonly tray = new Tray();
  private drawing = false;
  /** The tray steps aside while the preview plays. */
  private peek = false;
  /** Seconds into showing the finished outside before turning to the inside. -1 when it is not. */
  private reveal = -1;
  private lines = new Map<string, SVGPolylineElement>();
  private past: string[] = [];
  private future: string[] = [];
  private settled = '';
  private press: { id: number; x: number; y: number; moved: boolean; spin: number } | null = null;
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
    for (const m of Object.values(this.models)) {
      m.group.position.copy(at);
      room.add(m.group);
    }
    this.preview.group.position.copy(at);
    room.add(this.preview.group);
    this.r = this.draft('last') ?? this.draft('shell') ?? { ...structuredClone(CLASSICS[0]), id: newId(), name: 'Untested', named: false };
    this.settled = JSON.stringify(this.r);
    this.wire();
    this.shape();
    this.part = PARTS[this.r.type][this.r.type === 'shell' || this.r.type === 'rocket' ? 1 : 0].part;
  }

  /** The sliced model of whatever is being built. */
  get cut(): Model<Piece> {
    return this.models[this.r.type] as unknown as Model<Piece>;
  }
  private parts(): PartInfo[] {
    return PARTS[this.r.type];
  }
  /** Bring the model, the labels and the tabs in line with the piece. */
  private shape(): void {
    const { type } = this.r;
    for (const t of TYPES) this.models[t].group.visible = t === type;
    this.cut.rebuild(this.r);
    if (this.labelled === type) return;
    this.labelled = type;
    this.lines.clear();
    $('#lines').replaceChildren();
    for (const side of ['left', 'right']) $(`#parts .${side}`).replaceChildren();
    for (const { part, side, title } of this.parts()) {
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
  }

  // ---------- the turn ----------
  /** Show the wrapped outside first, then turn round to the cut-open side. */
  private present(): void {
    this.reveal = 0;
    this.preview.stop();
    this.face(Math.PI);
  }
  private face(turn: number): void {
    this.cut.spin = this.cut.group.rotation.y = turn;
  }
  /** Any touch or key: turn to the inside at once. */
  private skip(): void {
    if (this.reveal < 0) return;
    this.reveal = -1;
    this.cut.spin = 0;
  }
  private turn(dt: number, calm: boolean): void {
    if (this.reveal < 0 || (this.blend < 0.9 && !calm)) return;
    this.reveal += dt;
    const k = calm ? 1 : THREE.MathUtils.clamp((this.reveal - HOLD) / TURN, 0, 1);
    this.face(Math.PI * (1 - k * k * (3 - 2 * k)));
    if (k < 1) return;
    this.reveal = -1;
    this.watch(null);
  }

  // ---------- opening and closing ----------
  /** Step up to it, with this piece on it if there is one. */
  open(piece?: Piece): void {
    this.active = true;
    this.root.hidden = false;
    $('#leave').textContent = '✕';
    this.count();
    if (piece) {
      this.start(piece);
      this.hint('Taken apart. Change what you like.');
    } else {
      this.show(this.part);
      this.present();
    }
    this.flight();
  }
  close(): void {
    if (!this.active) return;
    this.active = false;
    this.reveal = -1;
    this.face(0);
    this.putAway();
    this.preview.stop();
    this.root.hidden = true;
    (document.activeElement as HTMLElement | null)?.blur();
    this.hooks.closed();
  }
  /** Each type keeps its own unfinished piece. 'last' is whichever was on the bench. */
  private draft(which: PieceType | 'last'): Piece | null {
    try {
      const p = cleanPiece(JSON.parse(localStorage.getItem(this.draftKey(which)) ?? 'null'));
      return which === 'last' || p?.type === which ? p : null;
    } catch {
      return null;
    }
  }
  private draftKey(which: PieceType | 'last'): string {
    return which === 'shell' ? 'skyburst-draft' : `skyburst-draft-${which}`;
  }
  /** The recipe may have been renamed after its first launch. */
  renamed(r: Piece): void {
    if (r.id !== this.r.id || this.r.named) return;
    this.r.name = r.name;
    this.settled = JSON.stringify(this.r);
    $<HTMLInputElement>('#name').value = r.name;
  }

  // ---------- changing the shell ----------
  /** Something changed on screen. `done` is false while a slider is still moving. */
  private apply(done = true): void {
    this.shape();
    if (!done) this.label();
    if (done) {
      const now = JSON.stringify(this.r);
      if (now !== this.settled) {
        this.past.push(this.settled);
        if (this.past.length > 100) this.past.shift();
        this.future = [];
        this.settled = now;
        try {
          for (const k of [this.r.type, 'last'] as const) localStorage.setItem(this.draftKey(k), now);
        } catch {}
        if (!this.drawing) this.watch(null);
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
    this.r = JSON.parse(back) as Piece;
    this.shape();
    if (!this.parts().some((p) => p.part === this.part)) this.part = this.parts()[0].part;
    this.draw();
    this.flight();
    if (!this.drawing) this.watch(null);
  }
  private start(r: Piece): void {
    this.r = r;
    this.shape();
    this.show(r.type === 'shell' || r.type === 'rocket' ? 'outer' : this.parts()[0].part);
    this.present();
    this.apply();
  }
  /** Put something in a room, or change its color. */
  private fill(part: string, what: string, color?: number): void {
    const { r } = this;
    const old = filling(part, r);
    const paint = color ?? old?.color ?? 0;
    const to = old && old.to !== paint ? old.to : -1;
    const empty = what === 'nothing';
    if (r.type === 'shell' && isSlot(part)) {
      const base = r[part] ?? stars(paint, part === 'core' ? { burn: 2 } : {});
      const kind = what as Filling['kind'];
      r[part] = empty ? null : { ...base, color: paint, to, kind, layout: kind === 'shells' ? 'sphere' : base.layout, count: Math.min(mostShells(part), base.count) };
    } else if (r.type === 'fountain' && isStage(part)) {
      r[part] = empty ? null : { ...(r[part] ?? stage(paint)), color: paint, to };
    } else if (r.type === 'candle' && part[0] === 's') {
      const i = Number(part.slice(1));
      r.shots[i] = empty ? null : { ...(r.shots[i] ?? shot(paint)), color: paint, to, kind: what as Shot['kind'] };
    }
    if (r.type === 'cake') {
      const i = Number(part[1]);
      const kind = what as Row['kind'];
      const mini = kind === 'shell' ? (r.rows[i]?.shell ?? this.shells()[0]) : null;
      r.rows[i] = empty ? null : { ...(r.rows[i] ?? row(paint)), color: paint, to, kind, shell: structuredClone(mini) };
    } else if (r.type === 'rocket' && (part === 'outer' || part === 'core')) {
      r[part] = empty ? null : { ...(r[part] ?? stars(paint, part === 'core' ? { burn: 2 } : {})), color: paint, to, kind: 'stars' };
    }
    this.hooks.clink(!empty);
    this.cut.spin = 0;
    this.part = part;
    this.apply();
    if (!empty) this.cut.drop(part);
  }
  /** Shells a cake can hold small copies of: yours first, then the classics. */
  private shells(): Recipe[] {
    return [...[...this.shelf.mine].reverse(), ...READY].filter((p): p is Recipe => p.type === 'shell');
  }
  /** What a jar puts in this room: more of the same, or the simplest thing if it is empty. */
  private usual(part: string): string {
    const f = filling(part, this.r);
    return f && 'kind' in f ? f.kind : { shell: 'stars', fountain: 'sparks', candle: 'star', cake: 'star', rocket: 'stars' }[this.r.type];
  }
  /** Play a small copy of what it does. With a part, only that one lights up fully. */
  private watch(spot: string | null, delay?: number): void {
    if (this.reveal >= 0) return; // it plays after the turn
    // While you tune a rocket's payload, show the burst up close. Otherwise show the whole flight.
    if (this.r.type === 'rocket' && !spot && delay === undefined && ['outer', 'core', 'burst'].includes(this.part)) spot = 'all';
    if (colorsOf(this.r).length || this.r.type === 'rocket') this.preview.play(structuredClone(this.r), spot, delay);
    else this.preview.stop();
  }
  private hint(text: string): void {
    $('#hint').textContent = text;
  }
  private count(): void {
    $('#load').textContent = `Load ${this.hooks.carried()}/${LOAD}`;
  }
  private load(r: Piece, kept: boolean): void {
    if (!this.hooks.load(r)) return this.hint('The wheelbarrow is full. Time to go outside!');
    this.count();
    $('#leave').textContent = 'Out →';
    this.hint(`In the wheelbarrow (${this.hooks.carried()} of ${LOAD})${kept ? ' and saved in the catalog.' : '. This browser has no room to save it, so it is gone when you close the page.'}`);
  }
  private save(): boolean {
    const ok = this.shelf.save(this.r);
    this.hooks.changed();
    return ok;
  }

  // ---------- placing stars by hand ----------
  /** The picture being worked on, if this part has one. */
  private hand(): Filling | null {
    const f = filling(this.part, this.r);
    return f && 'layout' in f && f.layout === 'hand' ? f : null;
  }
  private takeOut(f: Filling): void {
    this.drawing = true;
    this.tray.drop();
    this.tray.color = inksOf(f)[0] ?? f.color;
    this.preview.stop();
  }
  private putAway(): void {
    this.drawing = this.peek = false;
    this.tray.drop();
    this.root.classList.remove('drawing', 'peek');
  }
  private done(): void {
    this.putAway();
    this.draw();
    this.tune.querySelector<HTMLElement>('[data-k="tray"]')?.focus();
    this.watch(null);
  }
  /** What the sheet shows while the tray is out. */
  private drawTray(f: Filling): void {
    const { tray } = this;
    const list = f.spots ?? [];
    tray.size = f.size;
    tray.show(list);
    this.hint(!list.length ? 'Tap the tray to place a star. Drag to draw a line.' : list.length >= MOST_SPOTS ? `All ${MOST_SPOTS} stars are used. Tap one to take it away.` : `${list.length} of ${MOST_SPOTS} stars. Tap one to take it away.`);
    const pen = (c: number) => {
      tray.color = c;
      this.draw();
    };
    this.swatches('Color of the next star', COLORS, tray.color, pen, undefined, true);
    const row = document.createElement('div');
    row.className = 'seg';
    const add = (k: string, text: string, go: () => void, off = false) => {
      const b = document.createElement('button');
      b.textContent = text;
      b.dataset.k = k;
      b.disabled = off;
      b.onclick = go;
      row.append(b);
      return b;
    };
    add('mirror', 'Mirror', () => {
      tray.mirror = !tray.mirror;
      if (tray.mirror) f.spots = reflect(list);
      this.apply();
    }).setAttribute('aria-pressed', String(tray.mirror));
    add('clear', 'Clear', () => {
      f.spots = [];
      this.apply();
    }, !list.length);
    add('peek', '▶ Watch', () => {
      this.peek = true;
      this.root.classList.add('peek');
      this.watch(this.r.type === 'rocket' ? 'all' : null, 0);
    }, !list.length);
    add('done', 'Done', () => this.done()).className = 'main';
    this.tune.append(row);
  }

  // ---------- drawing the panel ----------
  private show(p: string): void {
    this.part = p;
    this.draw();
    this.tune.scrollTop = 0;
  }
  private draw(): void {
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.k;
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-part]')) b.setAttribute('aria-pressed', String(b.dataset.part === this.part));
    for (const b of document.querySelectorAll<HTMLElement>('#types [data-type]')) b.setAttribute('aria-pressed', String(b.dataset.type === this.r.type));
    this.label();
    const name = $<HTMLInputElement>('#name');
    if (document.activeElement !== name) name.value = this.r.name;
    $<HTMLButtonElement>('#undo').disabled = !this.past.length;
    $<HTMLButtonElement>('#redo').disabled = !this.future.length;
    this.hint(this.parts().find((x) => x.part === this.part)!.about);
    this.tune.replaceChildren();
    // Undo can take the picture away while the tray is out
    const picture = this.drawing ? this.hand() : null;
    if (this.drawing && !picture) this.putAway();
    this.root.classList.toggle('drawing', !!picture);
    if (picture) this.drawTray(picture);
    else if (this.r.type === 'fountain') this.drawFountain(this.r, this.part);
    else if (this.r.type === 'candle') this.drawCandle(this.r, this.part);
    else if (this.r.type === 'cake') this.drawCake(this.r, this.part);
    else if (this.r.type === 'rocket') this.drawRocket(this.r, this.part);
    else if (isSlot(this.part)) this.drawFilling(this.r, this.part);
    else this.drawPart(this.r, this.part);
    if (focus) this.tune.querySelector<HTMLElement>(`[data-k="${focus}"]`)?.focus();
  }
  private label(): void {
    for (const { part } of this.parts()) {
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
  /** The wrappers you own. One on a borrowed design shows too, even if you have not earned it yet. */
  private papers(r: Piece): void {
    const own = [...new Set([...this.hooks.wraps(), r.wrap])].sort((a, b) => a - b);
    this.swatches('Wrapper', own.map((i) => ({ name: wrapName(i), hex: WRAPS[i] })), own.indexOf(r.wrap), (n) => (r.wrap = own[n]));
    const dots = this.tune.lastElementChild!.querySelectorAll<HTMLElement>('.dots button');
    own.forEach((i, n) => {
      const t = tile(i);
      if (t) dots[n].style.background = `url(${t.toDataURL()}) center / 34px`;
    });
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

  /** The first two rows for any room: what is in it, and its color. */
  private fillRows(part: string, options: [string, string][], legend: string): void {
    const f = filling(part, this.r);
    this.choice('Fill this with', [['nothing', 'Nothing'], ...options], f ? this.usual(part) : 'nothing', (what) => this.fill(part, what));
    this.swatches(legend, COLORS, f?.color ?? -2, (color) => this.fill(part, this.usual(part), color), undefined, true);
  }
  private changesTo(f: { color: number; to: number }): void {
    this.swatches('Changes color to', COLORS, f.to, (to) => (f.to = to === f.color ? -1 : to), 'Same');
  }
  private wrapper(r: Piece): void {
    this.papers(r);
  }
  private drawFountain(r: Extract<Piece, { type: 'fountain' }>, part: string): void {
    if (part === 'nozzle') return this.slider('Opening', 0, 10, 0.5, r.nozzle, width, (v) => (r.nozzle = v));
    if (!isStage(part)) {
      this.choice('Size', [[0, 'Small'], [1, 'Medium'], [2, 'Large']], r.size, (size) => (r.size = size));
      return this.wrapper(r);
    }
    this.fillRows(part, [['sparks', 'Sparks']], 'Color');
    const s = r[part];
    if (!s) return;
    this.choice('Sparks', [['plain', 'Plain'], ['glitter', 'Glitter'], ['crackle', 'Crackle']], s.effect, (effect) => (s.effect = effect));
    this.slider('Power', 1, 10, 0.5, s.power, (v) => (v <= 3 ? 'Gentle' : v <= 7 ? 'Lively' : 'Roaring'), (v) => (s.power = v));
    this.slider('Burns for', 1, 8, 0.5, s.burn, (v) => `${v.toFixed(1)} s`, (v) => (s.burn = v));
    this.changesTo(s);
    this.swatches('Also throws stars', COLORS, s.stars, (v) => (s.stars = v), 'None');
  }
  private drawCandle(r: Extract<Piece, { type: 'candle' }>, part: string): void {
    if (part === 'timing') {
      this.slider('Time between shots', 0.3, 2.5, 0.1, r.gap, (v) => `${v.toFixed(1)} s`, (v) => (r.gap = v));
      return this.choice('Fire the whole set', [[1, 'Once'], [2, 'Twice'], [3, '3 times']], r.rounds, (v) => (r.rounds = v));
    }
    if (part === 'wrap') {
      this.slider('Launch powder', 1, 10, 0.5, r.lift, push, (v) => (r.lift = v));
      return this.wrapper(r);
    }
    this.fillRows(part, SHOT_KINDS.map((k) => [k, { star: 'Star', comet: 'Comet', burst: 'Burst' }[k]]), 'Color');
    const s = r.shots[Number(part.slice(1))];
    if (!s) return;
    this.choice('Special', [['plain', 'None'], ['strobe', 'Strobe'], ['crackle', 'Crackle']], s.effect, (effect) => (s.effect = effect));
    this.changesTo(s);
    const row = this.row('Same again');
    row.className = 'seg';
    const b = document.createElement('button');
    b.textContent = 'Copy this to every shot';
    b.dataset.k = 'copy';
    b.onclick = () => {
      r.shots = r.shots.map(() => ({ ...s }));
      this.apply();
    };
    row.append(b);
  }
  private drawCake(r: Cake, part: string): void {
    if (part === 'fan') return this.slider('Fan', 0, 10, 0.5, r.fan, spreadOf, (v) => (r.fan = v));
    if (part === 'timing') {
      this.choice('Order', ORDERS.map((o) => [o, ORDER_NAMES[o]]), r.order, (order) => (r.order = order));
      return this.slider(r.order === 'together' ? 'Time between rows' : 'Time between tubes', 0.1, 1.5, 0.1, r.gap, (v) => `${v.toFixed(1)} s`, (v) => (r.gap = v));
    }
    if (part === 'wrap') {
      this.slider('Launch powder', 1, 10, 0.5, r.lift, push, (v) => (r.lift = v));
      this.choice('Tubes in each row', [[3, '3'], [4, '4'], [5, '5']], r.across, (v) => (r.across = v));
      return this.wrapper(r);
    }
    const w = r.rows[Number(part[1])];
    this.choice('Fill this row with', [['nothing', 'Nothing'], ...ROW_KINDS.map((k): [string, string] => [k, { star: 'Star', comet: 'Comet', burst: 'Burst', shell: 'Shell' }[k]])], w?.kind ?? 'nothing', (what) => this.fill(part, what));
    if (w?.kind === 'shell') {
      const list = this.row('A small copy of');
      list.className = 'minis';
      const seen = new Set<string>();
      for (const s of [...(w.shell ? [w.shell] : []), ...this.shells()]) {
        if (seen.has(s.id)) continue;
        seen.add(s.id);
        const b = document.createElement('button');
        b.textContent = s.name;
        b.dataset.k = `mini${s.id}`;
        b.style.setProperty('--c', css(WRAPS[s.wrap]));
        b.setAttribute('aria-pressed', String(s.id === w.shell?.id));
        b.onclick = () => {
          w.shell = structuredClone(s);
          this.apply();
        };
        list.append(b);
      }
      return;
    }
    this.swatches('Color', COLORS, w?.color ?? -2, (color) => this.fill(part, w?.kind ?? 'star', color), undefined, true);
    if (!w) return;
    this.choice('Special', [['plain', 'None'], ['strobe', 'Strobe'], ['crackle', 'Crackle']], w.effect, (effect) => (w.effect = effect));
    this.changesTo(w);
  }
  private drawRocket(r: Rocket, part: string): void {
    if (part === 'trail') return this.swatches('Color of the sparks', COLORS, r.trail, (v) => (r.trail = v));
    if (part === 'nose') {
      this.choice('Nose', NOSES.map((n) => [n, NOSE_NAMES[n]]), r.nose, (nose) => (r.nose = nose));
      return this.wrapper(r);
    }
    if (part === 'burst') return this.slider('Burst powder', 0, 10, 0.5, r.burst, force, (v) => (r.burst = v));
    if (part === 'fuse') return this.slider('Timer', 1, 6, 0.1, r.fuse, (v) => `${v.toFixed(1)} s`, (v) => (r.fuse = v));
    if (part === 'motor') return this.slider('Motor', 1, 10, 0.5, r.motor, motorOf, (v) => (r.motor = v));
    if (part === 'stick') return this.slider('Stick length', 1, 10, 0.5, r.stick, () => (wobbleOf(r) > 0.12 ? 'Too short!' : 'Balanced'), (v) => (r.stick = v));
    const slot = part as 'outer' | 'core';
    const f = r[slot];
    if (f?.layout === 'hand') this.choice('Fill this with', [['nothing', 'Nothing'], ['stars', 'Stars']], 'stars', (what) => this.fill(slot, what));
    else this.fillRows(slot, [['stars', 'Stars']], 'Color');
    if (f) this.drawStars(f);
  }
  private drawFilling(r: Recipe, slot: Slot): void {
    const f = r[slot];
    this.choice(
      'Fill this layer with',
      [['nothing', 'Nothing'], ['stars', 'Stars'], ['shells', slot === 'core' ? 'A small shell' : 'Small shells']],
      f?.kind ?? 'nothing',
      (what) => this.fill(slot, what),
    );
    // In a picture, every star has its own color
    if (f?.layout !== 'hand') this.swatches(f?.kind === 'shells' ? 'Color of the stars inside' : 'Color', COLORS, f?.color ?? -2, (color) => this.fill(slot, f?.kind ?? 'stars', color), undefined, true);
    if (!f) return;
    const set = (more: Partial<Filling>) => Object.assign(f, more);
    if (f.kind === 'shells' && mostShells(slot) > 1)
      this.slider('How many shells', 1, mostShells(slot), 1, f.count, String, (count) => set({ count }));
    this.drawStars(f);
  }
  /** Everything about loose stars, wherever they are packed. */
  private drawStars(f: Filling): void {
    const set = (more: Partial<Filling>) => Object.assign(f, more);
    const hand = f.layout === 'hand';
    this.choice(
      'Pattern',
      [['sphere', 'Ball'], ['ring', 'Ring'], ['heart', 'Heart'], ['spiral', 'Spiral'], ['hand', 'Picture']],
      f.layout,
      (layout) => {
        set({ layout });
        if (layout !== 'hand') return;
        f.spots ??= [];
        this.takeOut(f);
      },
    );
    if (hand) {
      const row = this.row('Your picture');
      row.className = 'seg';
      const b = document.createElement('button');
      const n = f.spots?.length ?? 0;
      b.textContent = n ? `Open the tray (${n} star${n > 1 ? 's' : ''})` : 'Open the tray';
      b.dataset.k = 'tray';
      b.onclick = () => {
        this.takeOut(f);
        this.draw();
      };
      row.append(b);
    }
    this.choice('Trail', [[0, 'None'], [1, 'Short'], [2, 'Medium'], [3, 'Long']], f.trail, (trail) => set({ trail }));
    this.choice('Special', [['plain', 'None'], ['strobe', 'Strobe'], ['crackle', 'Crackle']], f.effect, (effect) => set({ effect }));
    this.swatches('Changes color to', COLORS, f.to, (to) => set({ to: to === f.color && !hand ? -1 : to }), 'Same');
    this.slider('Burns for', 1, 5, 0.1, f.burn, (v) => `${v.toFixed(1)} s`, (burn) => set({ burn }));
    this.choice('Star size', hand ? [[0, 'Small'], [1, 'Medium'], [2, 'Big']] : [[0, 'Many small'], [1, 'Medium'], [2, 'Few big']], f.size, (size) => set({ size }));
  }
  private drawPart(r: Recipe, p: string): void {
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
      this.papers(r);
    }
  }
  /** The little drawing of where the shell will go. */
  private flight(): void {
    const f = outlook(this.r);
    // Shells fill the picture. A fountain or candle is drawn closer up.
    const zoom = { shell: 1, fountain: 7, candle: 2.2, cake: 2, rocket: 0.9 }[this.r.type];
    const X = (d: number) => (this.r.type === 'shell' ? 8 : 30) + d * 0.95 * zoom;
    const Y = (h: number) => 66 - h * 0.42 * zoom;
    const line = f.path.map(([d, h], i) => `${i ? 'L' : 'M'}${X(d).toFixed(1)} ${Y(h).toFixed(1)}`).join('');
    const [d, h] = f.path[f.path.length - 1];
    $('#arc').setAttribute('d', line);
    $('#pop').setAttribute('transform', `translate(${X(d).toFixed(1)} ${Y(h).toFixed(1)})`);
    $('#pop').classList.toggle('wet', f.wet);
    $('#guess').textContent = f.text;
  }

  // ---------- input ----------
  private wire(): void {
    for (const el of [this.root, this.canvas]) el.addEventListener('pointerdown', () => this.skip(), true);
    this.tray.ready = () => {
      if (!this.peek) return this.drawing;
      // Touching the tray during the preview brings it back
      this.peek = false;
      this.preview.stop();
      this.root.classList.remove('peek');
      return false;
    };
    this.tray.changed = (list) => {
      const f = this.hand();
      if (!f) return;
      const more = list.length > (f.spots?.length ?? 0);
      const same = JSON.stringify(list) === JSON.stringify(f.spots);
      f.spots = list;
      f.color = inksOf(f)[0] ?? f.color;
      if (!same) this.hooks.clink(more);
      this.apply();
    };
    for (const type of TYPES) {
      const b = document.createElement('button');
      b.textContent = TYPE_NAMES[type];
      b.dataset.type = type;
      b.onclick = () => {
        if (this.r.type === type) return;
        const first = READY.find((p) => p.type === type)!;
        this.start(this.draft(type) ?? { ...structuredClone(first), id: newId(), name: 'Untested', named: false });
      };
      $('#types').append(b);
    }
    // A jar can also be dragged with the mouse straight onto any layer
    this.tune.addEventListener('pointerdown', (e) => {
      const jar = (e.target as HTMLElement).closest<HTMLElement>('[data-jar]');
      if (!jar || e.pointerType !== 'mouse' || this.drawing) return;
      const color = Number(jar.dataset.jar);
      const up = (u: PointerEvent) => {
        if (document.elementFromPoint(u.clientX, u.clientY) !== this.canvas) return;
        const p = this.pickAt(u.clientX, u.clientY);
        if (p && filling(p, this.r) !== undefined) this.fill(p, this.usual(p), color);
      };
      addEventListener('pointerup', up, { once: true });
    });

    const click = (id: string, f: () => void) => ($(id).onclick = f);
    click('#watch', () => this.watch(null, 0));
    click('#undo', () => this.travel(this.past, this.future));
    click('#redo', () => this.travel(this.future, this.past));
    click('#leave', () => this.close());
    click('#fresh', () => {
      this.start(blankPiece(this.r.type, newId()));
      this.hint(`An empty ${TYPE_NAMES[this.r.type].toLowerCase()}. Pick a color to begin.`);
    });
    for (const [id, chaos] of [
      ['#random', false],
      ['#chaos', true],
    ] as const)
      click(id, () => {
        this.start(randomPiece(this.r.type, newId(), chaos));
        this.hooks.clink(true);
        this.hint(chaos ? 'No promises. Stand well back.' : `Meet "${this.r.name}". Press again for another.`);
      });
    click('#load', () => {
      this.load(this.r, this.save());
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
      if (!this.active || this.press || this.drawing) return;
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
  private choose(p: string): void {
    const again = this.part === p;
    this.show(p);
    this.cut.spin = 0;
    // Show what this layer adds. A second tap plays the whole thing.
    if (filling(p, this.r)) this.watch(again ? null : p);
  }
  private pickAt(x: number, y: number): string | null {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.cam);
    return this.cut.pick(ray.ray);
  }
  /** Arrow keys walk between controls, which is also how a gamepad gets around. */
  private key(e: KeyboardEvent): void {
    if (!this.active) return;
    if (!e.repeat) this.skip();
    const el = document.activeElement as HTMLElement | null;
    const typing = el?.id === 'name';
    const take = () => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    if (e.code === 'Escape') {
      take();
      if (typing) el.blur();
      else if (this.drawing) this.done();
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
      if (el === this.tray.canvas && this.tray.nudge(dir[0], dir[1])) return;
      if (el instanceof HTMLInputElement && el.type === 'range' && dir[0]) {
        if (dir[0] > 0) el.stepUp();
        else el.stepDown();
        el.dispatchEvent(new Event('input'));
        el.dispatchEvent(new Event('change'));
      } else this.step(el, dir[0], dir[1]);
    } else if (e.code === 'KeyE') {
      take();
      if (e.repeat) return;
      if (el === this.tray.canvas) this.tray.press();
      else el?.click();
    } else if (e.code === 'KeyQ') {
      take();
      if (this.drawing) this.done();
      else this.close();
    } else if (e.code === 'KeyF' || e.code === 'KeyR') {
      take();
      if (this.drawing) {
        this.tray.color = (this.tray.color + (e.code === 'KeyR' ? 1 : COLORS.length - 1)) % COLORS.length;
        return this.draw();
      }
      const list = this.parts();
      const i = list.findIndex((x) => x.part === this.part);
      const n = list.length;
      const next = list[(i + (e.code === 'KeyR' ? 1 : n - 1) + n) % n].part;
      this.choose(next);
      this.root.querySelector<HTMLElement>(`#parts [data-part="${next}"]`)?.focus();
    }
  }
  private step(from: HTMLElement | null, dx: number, dy: number): void {
    const all = [...this.root.querySelectorAll<HTMLElement>('button:not(:disabled), input')].filter((b) => b.getClientRects().length);
    if (!from || !this.root.contains(from)) return this.root.querySelector<HTMLElement>('#parts [aria-pressed="true"]')?.focus();
    // From the tray, down or right leads to the jars
    if (from === this.tray.canvas) return this.tune.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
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
    if (!best && this.drawing && (dx < 0 || dy < 0)) best = this.tray.canvas;
    best?.focus();
    best?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  // ---------- camera ----------
  /** Move the camera between the walking view it already has and the bench. */
  update(dt: number, t: number, cam: THREE.PerspectiveCamera, calm: boolean): void {
    const goal = this.active ? 1 : 0;
    this.blend = calm ? goal : THREE.MathUtils.clamp(this.blend + Math.sign(goal - this.blend) * dt * 2.2, 0, 1);
    this.turn(dt, calm);
    this.cut.update(dt, t, this.part);
    this.preview.update(dt);
    if (this.peek && !this.preview.showing) {
      this.peek = false;
      this.root.classList.remove('peek');
    }
    if (this.drawing) this.tray.render();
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
    for (const { part, side } of this.parts()) {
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
