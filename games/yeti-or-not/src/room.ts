
// Inside the lodge: the wardrobe. Everything you can wear is really there, and your friends hang about.
// The pictures are drawn in 3D; each thing also has an invisible button over it, so that touch, mouse, keyboard,
// the console's D-pad and screen readers all work.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { makeSkier, makeThing, model, stand, wearsScarf, type Skier } from './models';
import type { Save } from './save';
import type { Clip } from './sound';
import { isOpen, ITEMS, key, needs, soFar, type Item, type Slot } from './unlocks';

export interface Noise {
  play(clip: Clip, loud?: number, pitch?: number): void;
  chime(notes?: number[]): void;
  thump(power: number, freq?: number): void;
}
interface Thing {
  item: Item;
  /** Stands still where the thing belongs; the thing itself moves inside it. */
  home: THREE.Group;
  body: THREE.Object3D;
  friend?: Skier;
  button: HTMLButtonElement;
  /** Middle and half size of what can be tapped, from `home`. */
  mid: THREE.Vector3;
  half: [number, number];
  /** Seconds left of shaking its head at you, and of popping into place. */
  no: number;
  pop: number;
}

const dark = new THREE.MeshLambertMaterial({ color: 0x2c2438, emissive: 0x0c0812 });
const clamp = THREE.MathUtils.clamp;
/** 0 before `a`, 1 after `b`, smooth between. */
const span = (t: number, a: number, b: number) => THREE.MathUtils.smoothstep(t, a, b);
/** Rises over the first part of a stretch of time, holds, and falls at the end. */
const hold = (t: number, a: number, b: number, edge = 0.2) => span(t, a, a + edge) * (1 - span(t, b - edge, b));
const SPARKS = 90;

export class Room {
  active = false;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1, 1, 60);
  private things = new Map<string, Thing>();
  private groups: Record<'ski' | 'coat' | 'hat' | 'fire' | 'prize', THREE.Group>;
  private me!: Skier;
  private meAt = new THREE.Vector3(0, 0, 2.4);
  private facing = 0;
  private walk = 0;
  private act = { name: '', t: 9 };
  private flying: { o: THREE.Object3D; from: THREE.Vector3; turn: THREE.Euler; t: number; land: () => void } | null = null;
  private flames: THREE.Object3D[] = [];
  private glow = new THREE.PointLight(0xff8a3a, 30, 10, 1.6);
  private cookie = model('cookie');
  private table = model('table');
  private stools = [model('stool'), model('stool')];
  private sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), new THREE.MeshBasicMaterial(), SPARKS);
  private spark = Array.from({ length: SPARKS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), t: 9, long: 1, r: 0, fall: 1 }));
  private sparkNext = 0;
  private time = 0;
  /** Upright screens show part of the room at a time. Where the picture is centred, where it is going, and its limits. */
  private tall = false;
  private pan = 0;
  private panTo = 0;
  private ends: [number, number] = [0, 0];
  private stops: number[] = [0];
  private perPixel = 0.01;
  /** New things still to be unwrapped, and the time until the next step. */
  private queue: Thing[] = [];
  private wait = 0;
  private looking: Thing | null = null;
  private tag = document.createElement('p');
  private sides: HTMLButtonElement[] = [];

  constructor(
    private renderer: THREE.WebGLRenderer,
    private host: HTMLElement,
    private save: Save,
    private noise: Noise,
    /** Something was put on. */
    private changed: () => void,
  ) {
    const s = this.scene;
    s.background = new THREE.Color(0x2e1d15);
    s.add(new THREE.HemisphereLight(0xffe6cc, 0x8a5a3c, 1.5));
    const key_ = new THREE.DirectionalLight(0xffe2b8, 1.9);
    key_.position.set(-5, 9, 11);
    key_.castShadow = true;
    key_.shadow.mapSize.set(2048, 2048);
    Object.assign(key_.shadow.camera, { left: -13, right: 20, top: 7, bottom: -7, near: 1, far: 32 });
    key_.shadow.bias = -0.0006;
    key_.shadow.normalBias = 0.04;
    s.add(key_, this.glow);
    for (let x = -12; x <= 24; x += 4) {
      for (const y of [0, 5.005]) s.add(at(model('room_wall'), x, y, 0));
      s.add(at(model('room_floor'), x, 0, 0), at(model('room_beam'), x, 5.1, 0.35), at(model('lights'), x, 4.95, 0.75));
    }
    const group = (name?: string) => {
      const g = new THREE.Group();
      if (name) g.add(model(name));
      s.add(g);
      return g;
    };
    this.groups = { ski: group('rack'), coat: group('rail'), hat: group('shelf'), fire: group('fireplace'), prize: group('stand') };
    // On a shelf of its own, high enough to be seen over whoever stands in front
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.09, 0.75), new THREE.MeshLambertMaterial({ color: 0x8a5230 }));
    board.position.y = -0.045;
    board.castShadow = board.receiveShadow = true;
    this.groups.prize.add(board);
    this.groups.coat.add(at(model('window'), 0, -2.05, 0)); // moved in `arrange`
    const mirror = model('mirror');
    const glass = new Reflector(new THREE.PlaneGeometry(0.82, 1.94), { textureWidth: 384, textureHeight: 768, clipBias: 0.002, color: 0xc8d4e0 });
    glass.position.set(0, 1.15, 0.01);
    mirror.add(glass);
    mirror.name = 'mirror';
    s.add(mirror);
    this.rug.name = 'rug';
    s.add(this.rug);
    const fire = this.groups.fire;
    fire.add(this.table, ...this.stools, this.cookie);
    for (const [x, size] of [[-0.24, 0.8], [0.02, 1.15], [0.27, 0.7]]) {
      const f = at(model('flame'), x, 0.36, 0.36);
      f.scale.setScalar(size);
      f.traverse((m) => (m.castShadow = false));
      this.flames.push(f);
      fire.add(f);
    }
    this.sparks.frustumCulled = false;
    this.sparks.count = SPARKS;
    for (let i = 0; i < SPARKS; i++) this.sparks.setColorAt(i, new THREE.Color(0xffe25a));
    s.add(this.sparks);
    this.dom();
  }
  private rug = model('rug');

  // ---------- buttons, tags and dragging ----------
  private dom(): void {
    this.tag.id = 'tag';
    for (const way of [-1, 1]) {
      const b = document.createElement('button');
      b.className = 'side';
      b.textContent = way < 0 ? '‹' : '›';
      b.setAttribute('aria-label', way < 0 ? 'Look left' : 'Look right');
      b.style[way < 0 ? 'left' : 'right'] = '6px';
      b.onclick = () => this.turn(way);
      this.sides.push(b);
    }
    this.host.append(this.tag, ...this.sides);
    let from: { x: number; id: number; at: number; far: boolean } | null = null;
    this.host.addEventListener('pointerdown', (e) => {
      from = { x: e.clientX, id: e.pointerId, at: this.panTo, far: false };
    });
    addEventListener('pointermove', (e) => {
      if (!this.active || !from || e.pointerId !== from.id) return;
      if (Math.abs(e.clientX - from.x) > 9) from.far = true;
      if (from.far && this.tall) this.panTo = clamp(from.at - (e.clientX - from.x) * this.perPixel * 1.3, ...this.ends);
    });
    // A drag that ends on a button is not a tap.
    this.host.addEventListener('click', (e) => from?.far && (e.stopPropagation(), e.preventDefault()), true);
    addEventListener('pointerup', () => setTimeout(() => (from = null)));
    addEventListener('pointercancel', () => (from = null));
    this.host.addEventListener('wheel', (e) => this.tall && (this.panTo = clamp(this.panTo + (e.deltaX + e.deltaY) * this.perPixel, ...this.ends)), { passive: true });
  }

  /** To the next part of the room. */
  private turn(way: number): void {
    const next = way > 0 ? this.stops.find((x) => x > this.panTo + 0.3) : [...this.stops].reverse().find((x) => x < this.panTo - 0.3);
    if (next !== undefined) this.panTo = next;
  }

  private look(t: Thing | null): void {
    this.looking = t;
    this.tag.classList.toggle('on', !!t);
    if (!t) return;
    const { item } = t;
    const open = this.open(item);
    const worn = this.save.wear[item.slot] === item.id;
    this.tag.replaceChildren(document.createElement('b'));
    this.tag.firstChild!.textContent = this.name(item);
    const more = !open ? [needs(item), soFar(item, this.save)] : worn && item.id !== 'own' && item.slot !== 'who' ? ['Tap to put it back'] : [];
    for (const m of more) this.tag.append(document.createElement('br'), m);
  }
  private name(i: Item): string {
    return (i.scarf && wearsScarf(this.save.wear.who) && i.scarf) || i.name;
  }
  /** Unwrapped, not only earned. */
  private open(i: Item): boolean {
    return isOpen(i, this.save) && this.save.shown.includes(key(i));
  }

  // ---------- coming and going ----------
  enter(): void {
    this.active = true;
    this.host.hidden = false;
    this.act = { name: 'wave', t: 0 };
    this.flying = null;
    this.look(null);
    this.furnish();
    this.arrange();
    this.pan = this.panTo = this.tall ? this.stops[1] : 0;
    this.meAt.x = this.pan;
    this.queue = [...this.things.values()].filter((t) => isOpen(t.item, this.save) && !this.save.shown.includes(key(t.item)));
    this.wait = 0.9;
  }
  leave(): void {
    for (const t of this.queue) this.save.shown.push(key(t.item));
    this.queue = [];
    this.active = false;
    this.host.hidden = true;
  }

  /** Puts everything in its place, in the shapes that suit whoever is skiing. */
  private furnish(): void {
    const { who } = this.save.wear;
    for (const t of this.things.values()) {
      t.home.removeFromParent();
      t.button.remove();
    }
    this.things.clear();
    const row: Record<string, number> = { ski: 0, coat: 0, hat: 0 };
    for (const item of ITEMS) {
      if ((item.slot === 'hat' || item.slot === 'neck') && item.id === 'own') continue;
      const home = new THREE.Group();
      let body: THREE.Object3D;
      let friend: Skier | undefined;
      let mid = new THREE.Vector3();
      let half: [number, number];
      if (item.slot === 'who') {
        friend = makeSkier(item.id);
        friend.legs.forEach((l) => (l.ski.visible = false));
        for (const a of friend.arms) hidePoles(a);
        body = friend.root;
        mid.y = 0.95;
        half = [0.48, 0.95];
        this.groups.fire.add(home);
      } else {
        const n = item.prize ? 0 : row[item.slot]++;
        body = makeThing(item, who);
        if (item.prize) {
          const [x, y, z, up, w, h] = PRIZES[item.id];
          home.position.set(x, y, z);
          mid.set(0, up, 0);
          half = [w, h];
          body.scale.setScalar(SIZES[item.slot]);
        } else if (item.slot === 'ski') {
          home.position.set(-1.12 + n * 0.56, 0.98, 0.24);
          body.rotation.set(Math.PI / 2 + 0.05, 0, Math.PI, 'ZYX');
          body.scale.setScalar(0.92);
          mid.set(0, 0.16, 0);
          half = [0.27, 1.08];
        } else if (item.slot === 'coat') {
          home.position.set(-1.5 + n * 0.6, 0.02, 0.06);
          mid.set(0, -0.42, 0.1);
          half = [0.3, 0.46];
          body.scale.setScalar(0.88);
        } else {
          home.position.set(-1.4 + n * 0.7, 0.29, 0.34);
          mid.set(0, 0.06, 0);
          half = [0.34, 0.36];
          body.scale.setScalar(0.82);
        }
        this.groups[item.prize ? 'prize' : (item.slot as 'ski')].add(home);
      }
      home.add(body);
      const button = document.createElement('button');
      button.className = 'thing';
      const t: Thing = { item, home, body, friend, button, mid, half, no: 0, pop: 0 };
      button.dataset.item = key(item);
      button.onclick = () => this.pick(t);
      button.onpointerenter = (e) => e.pointerType === 'mouse' && this.look(t);
      button.onpointerleave = (e) => e.pointerType === 'mouse' && this.looking === t && this.look(null);
      button.onfocus = () => {
        this.look(t);
        if (this.tall) this.panTo = clamp(this.worldX(t), ...this.ends);
      };
      this.host.append(button);
      this.things.set(key(item), t);
      this.shade(t);
    }
    this.dress();
  }

  /** Dark until it is opened. */
  private shade(t: Thing): void {
    const open = this.open(t.item);
    t.body.traverse((m) => {
      if (!(m instanceof THREE.Mesh)) return;
      m.userData.look ??= m.material;
      m.material = open ? m.userData.look : dark;
    });
    t.button.dataset.new = String(open && !this.save.tried.includes(key(t.item)));
    t.button.setAttribute('aria-label', this.name(t.item) + (open ? '' : `, locked. ${needs(t.item)}: ${soFar(t.item, this.save)}`));
  }

  /** You, in what you are wearing. What you wear is not on its peg. */
  private dress(): void {
    const { wear } = this.save;
    this.me?.root.removeFromParent();
    this.me = makeSkier(wear.who, wear);
    this.scene.add(this.me.root);
    for (const t of this.things.values()) {
      const worn = wear[t.item.slot] === t.item.id;
      t.home.visible = !worn;
      if (worn) t.button.dataset.new = 'false';
      t.button.setAttribute('aria-pressed', String(worn));
      t.button.hidden = worn && t.item.slot === 'who';
    }
  }

  // ---------- putting things on ----------
  private pick(t: Thing): void {
    if (this.queue.length) return this.unwrapAll();
    const { item } = t;
    const { wear } = this.save;
    if (!this.open(item)) {
      t.no = 0.5;
      this.look(t);
      return this.noise.thump(0.3, 150);
    }
    if (this.flying) this.land();
    if (!this.save.tried.includes(key(item))) this.save.tried.push(key(item));
    t.button.dataset.new = 'false';
    if (item.slot === 'who') {
      if (wear.who !== item.id) this.become(item);
    } else {
      const worn = wear[item.slot] === item.id;
      if (worn && item.id === 'own') return;
      this.put(item.slot, worn ? 'own' : item.id, worn ? undefined : t);
    }
    this.changed();
    this.look(t);
  }

  private put(slot: Slot, id: string, from?: Thing): void {
    const old = this.things.get(`${slot}-${this.save.wear[slot]}`);
    this.save.wear[slot] = id;
    const wear = () => {
      this.dress();
      if (old && old !== from) old.pop = 0.3;
      const where = this.me.root.position.clone();
      this.burst(where.setY({ hat: 1.9, coat: 1.2, ski: 0.2, who: 1, neck: 1.4 }[slot]), 14, 1.6);
      this.act = { name: from ? (id === 'own' ? 'hop' : id) : 'shrug', t: 0 };
      if (from) this.noise.chime([12, 16]);
      this.react(this.act.name);
    };
    if (!from) return wear();
    // The real thing comes off its peg and flies over.
    const o = from.body;
    this.scene.attach(o);
    this.noise.thump(0.18, 300);
    this.flying = {
      o,
      from: o.position.clone(),
      turn: o.rotation.clone(),
      t: 0,
      land: () => {
        from.home.add(o);
        this.resetBody(from);
        wear();
      },
    };
  }
  private land(): void {
    const f = this.flying;
    this.flying = null;
    f?.land();
  }
  private resetBody(t: Thing): void {
    t.body.position.set(0, 0, 0);
    if (t.item.slot === 'ski') t.body.rotation.set(Math.PI / 2 + 0.05, 0, Math.PI, 'ZYX');
    else t.body.rotation.set(0, 0, 0);
    t.body.scale.setScalar(SIZES[t.item.slot]);
  }

  private become(item: Item): void {
    const from = this.things.get(key(item))!.home.getWorldPosition(new THREE.Vector3()).setY(1);
    this.save.wear.who = item.id;
    this.burst(from, 26, 3);
    this.furnish();
    this.arrange();
    this.burst(this.meAt.clone().setY(1), 34, 3.4);
    this.noise.chime([12, 19, 24]);
    this.act = { name: 'wave', t: 0 };
  }

  /** The sound that goes with trying something on. */
  private react(name: string): void {
    if (name === 'viking') this.noise.play('roar_2', 0.4, 1.7);
    if (name === 'wizard') this.noise.chime([24, 28, 31, 36, 40]);
    if (name === 'crown') this.noise.chime([12, 12, 19]);
    if (name === 'bread') this.noise.play('munch', 0.7, 1.1);
    if (name === 'gold') this.noise.chime([31, 36]);
    if (name === 'medal') this.noise.chime([12, 16, 19, 24, 19, 24]);
    if (name === 'daredevil') this.noise.play('bark_0', 0.2, 1.4);
  }

  // ---------- unwrapping ----------
  private unwrap(t: Thing): void {
    this.save.shown.push(key(t.item));
    this.shade(t);
    t.pop = 0.3;
    this.burst(t.home.getWorldPosition(new THREE.Vector3()).add(t.mid), 30, 2.6);
    this.noise.chime();
    this.look(t);
    this.changed();
  }
  private unwrapAll(): void {
    for (const t of this.queue.splice(0)) this.unwrap(t);
  }
  private show(dt: number): void {
    const t = this.queue[0];
    if (!t) return;
    if (this.tall) this.panTo = clamp(this.worldX(t), ...this.ends);
    if (Math.abs(this.pan - this.panTo) > 0.4 || (this.wait -= dt) > 0) return;
    this.queue.shift();
    this.unwrap(t);
    this.wait = this.queue.length > 4 ? 0.45 : 1.1;
    if (!this.queue.length) setTimeout(() => this.looking === t && document.activeElement !== t.button && this.look(null), 2600);
  }

  // ---------- where everything is ----------
  private worldX(t: Thing): number {
    return t.home.getWorldPosition(new THREE.Vector3()).x;
  }

  resize(): void {
    if (this.active) this.arrange();
  }

  /** Wide screens see the whole room at once. On upright ones it is spread out sideways, to swipe through. */
  private arrange(): void {
    const aspect = innerWidth / innerHeight;
    this.tall = aspect < 1;
    const { ski, coat, hat, fire } = this.groups;
    if (this.tall) {
      ski.position.set(-4.4, 1.7, 0);
      coat.position.set(0, 3.1, 0);
      hat.position.set(4.3, 2.75, 0);
      fire.position.set(9.6, 0, 0);
      this.groups.prize.position.set(17.1, 2.0, 0.42);
      this.stops = [-4.4, 0, 4.3, 7.5, 9.15, 11.8, 14.4, 17.1];
      this.ends = [-4.6, 17.2];
    } else {
      ski.position.set(-4.25, 0.7, 0);
      coat.position.set(0, 3.0, 0);
      hat.position.set(0, 3.72, 0);
      fire.position.set(3.25, 0, 0);
      this.groups.prize.position.set(5.12, 1.75, 0.42);
      this.stops = [0];
      this.ends = [0, 0];
    }
    const spots = this.tall ? TALL : WIDE;
    const kids = ['girl', 'boy'].filter((id) => id !== this.save.wear.who);
    this.table.position.set(...spots.table);
    this.stools.forEach((o, i) => {
      o.position.set(...spots[i ? 'seat2' : 'seat1']);
      o.visible = i < kids.length;
    });
    for (const { item, home, friend } of this.things.values()) if (friend && item.id !== this.save.wear.who) home.position.set(...spots[kids.includes(item.id) ? (kids.indexOf(item.id) ? 'seat2' : 'seat1') : (item.id as 'penguin')]);
    this.rug.position.set(0, 0, 2.3);
    const window_ = coat.children[1];
    window_.position.set(this.tall ? 2.15 : 0, -1.75, 0);
    window_.visible = !this.tall;
    const mirror = this.scene.getObjectByName('mirror')!;
    mirror.position.set(this.tall ? 2.15 : -1.75, 0, 1.0);
    mirror.rotation.y = this.tall ? -0.25 : 0.6;
    this.panTo = clamp(this.panTo, ...this.ends);
    for (const b of this.sides) b.hidden = !this.tall;
    // Metres from the top to the bottom of the picture, at the back wall
    const high = this.tall ? Math.max(6.1, 3.8 / aspect) : Math.max(6.7, 11.7 / aspect);
    this.perPixel = high / innerHeight;
    this.camera.aspect = aspect;
    const far = high / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    const mid = this.tall ? 1.9 : 1.85;
    const down = 0.22;
    this.camera.position.set(0, mid + Math.sin(down) * far, Math.cos(down) * far + 0.6);
    this.camera.lookAt(0, mid, 0.6);
    this.camera.updateProjectionMatrix();
    this.place();
  }

  /** Lays each button over its thing. */
  private place(): void {
    this.scene.updateMatrixWorld();
    this.camera.updateMatrixWorld();
    const p = new THREE.Vector3();
    const on = (v: THREE.Vector3) => {
      v.project(this.camera);
      return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
    };
    const box = (t: Thing) => {
      t.home.getWorldPosition(p);
      if (t.friend) p.add(t.friend.root.position);
      p.add(t.mid);
      const { x, y, z } = p;
      const [x0, y0] = on(p.set(x - t.half[0], y + t.half[1], z));
      const [x1, y1] = on(p.set(x + t.half[0], y - t.half[1], z));
      return [x0, y0, x1 - x0, y1 - y0];
    };
    for (const t of this.things.values()) {
      const [x, y, w, h] = box(t);
      Object.assign(t.button.style, { transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`, width: w.toFixed(1) + 'px', height: h.toFixed(1) + 'px' });
      if (t !== this.looking) continue;
      const wide = this.tag.offsetWidth / 2 + 8;
      const above = y - this.tag.offsetHeight - 8 > 56;
      this.tag.style.transform = `translate(${clamp(x + w / 2, wide, innerWidth - wide).toFixed(1)}px, ${(above ? y - 8 : Math.min(innerHeight - 8, y + h + 8 + this.tag.offsetHeight)).toFixed(1)}px) translate(-50%, -100%)`;
    }
    this.sides[0].disabled = this.panTo < this.ends[0] + 0.3;
    this.sides[1].disabled = this.panTo > this.ends[1] - 0.6;
  }

  private burst(at_: THREE.Vector3, n: number, power: number, o: { fall?: number; r?: number; long?: number; color?: number } = {}): void {
    for (let i = 0; i < n; i++) {
      const k = (this.sparkNext = (this.sparkNext + 1) % SPARKS);
      const s = this.spark[k];
      s.p.copy(at_);
      s.v.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.2).normalize().multiplyScalar(power * (0.4 + Math.random()));
      Object.assign(s, { t: 0, long: o.long ?? 0.5 + Math.random() * 0.5, r: (o.r ?? 0.05) * (0.6 + Math.random() * 0.8), fall: o.fall ?? 3 });
      this.sparks.setColorAt(k, new THREE.Color(o.color ?? [0xffe25a, 0xffffff, 0xffa8d8, 0x9be8ff][i % 4]));
    }
    this.sparks.instanceColor!.needsUpdate = true;
  }

  // ---------- every frame ----------
  draw(dt: number): void {
    this.time += dt;
    this.show(dt);
    this.pan += (this.panTo - this.pan) * (1 - Math.exp(-dt * 7));
    this.camera.position.x = this.pan;
    const f = this.flying;
    if (f) {
      f.t += dt / 0.42;
      const to = this.me.root.position.clone().setY(this.flightTo);
      const k = f.t * f.t * (3 - 2 * f.t);
      f.o.position.lerpVectors(f.from, to, Math.min(1, k));
      f.o.position.y += Math.sin(Math.min(1, f.t) * Math.PI) * 0.5;
      f.o.rotation.y = f.turn.y + k * Math.PI * 2;
      if (f.t >= 1) this.land();
    }
    this.poseMe(dt);
    for (const t of this.things.values()) {
      t.no = Math.max(0, t.no - dt);
      t.pop = Math.max(0, t.pop - dt);
      if (t.friend) this.hang(t, dt);
      const size = 1 + Math.sin((t.pop / 0.3) * Math.PI) * 0.25;
      t.home.scale.setScalar(size);
      t.home.rotation.z = Math.sin(t.no * 40) * t.no * 0.35;
    }
    // The fire
    const w = this.time;
    this.flames.forEach((o, i) => o.scale.setScalar([0.8, 1.15, 0.7][i] * (1 + 0.14 * Math.sin(w * 9 + i * 2) + 0.09 * Math.sin(w * 23 + i))));
    this.flames.forEach((o, i) => (o.rotation.y = w * (1.3 + i)));
    this.glow.position.copy(this.groups.fire.position).add(new THREE.Vector3(0, 1, 1.3));
    this.glow.intensity = 26 + 4 * Math.sin(w * 8) + 3 * Math.sin(w * 19.7);
    const M = new THREE.Matrix4();
    this.spark.forEach((s, i) => {
      s.t += dt;
      s.v.y -= s.fall * dt;
      s.p.addScaledVector(s.v, dt);
      const r = s.t < s.long ? s.r * (1 - s.t / s.long) : 0;
      this.sparks.setMatrixAt(i, M.makeScale(r, r, r).setPosition(s.p));
    });
    this.sparks.instanceMatrix.needsUpdate = true;
    this.place();
    this.renderer.render(this.scene, this.camera);
  }
  private get flightTo(): number {
    const slot = [...this.things.values()].find((t) => t.body === this.flying?.o)?.item.slot;
    return slot === 'hat' ? 1.95 : slot === 'coat' ? 1.75 : slot === 'neck' ? 1.6 : 0.5;
  }

  /** You: strolling along as the room is swiped, looking at things, and enjoying your clothes. */
  private poseMe(dt: number): void {
    const { root, body, top, head, tail, arms, legs, blades } = this.me;
    const dx = this.pan - this.meAt.x;
    this.meAt.x += clamp(dx, -7 * dt, 7 * dt);
    const going = Math.abs(dx) > 0.05 ? Math.sign(dx) : 0;
    this.walk = clamp(this.walk + (going ? 5 : -5) * dt, 0, 1);
    this.act.t += dt;
    const { name, t } = this.act;
    const now = this.time;
    const ease = 1 - Math.exp(-dt * 9);
    this.facing += (going * 0.9 - this.facing) * ease;
    // Standing about. Everything below only adds to this.
    root.position.copy(this.meAt);
    root.rotation.set(0, this.facing, 0);
    root.visible = true;
    const p = { up: 0, dip: 0.05 + 0.012 * Math.sin(now * 2.2), lean: 0, roll: Math.sin(now * 11) * 0.06 * this.walk, fold: 0.04, nod: 0, turn: 0, hat: 0, armX: [0, 0], armZ: [-0.12, 0.12], kick: 0 };
    p.armX = [0.1 * Math.sin(now * 1.7), -0.1 * Math.sin(now * 1.7)];
    const look = this.looking?.home.visible ? this.worldX(this.looking) - root.position.x : 0;
    p.turn = clamp(look * 0.35, -0.8, 0.8) - this.facing * 0.5;
    if (this.looking?.home.visible) p.nod = -0.18;
    if (name === 'wave' && t < 1.8) {
      const k = hold(t, 0.1, 1.8);
      p.armZ[1] += k * (2.1 + Math.sin(t * 13) * 0.35);
      p.armX[1] -= k * 0.6;
    } else if (name === 'hop' && t < 0.6) p.up = Math.sin((t / 0.6) * Math.PI) * 0.25;
    else if (name === 'shrug' && t < 0.9) {
      const k = hold(t, 0, 0.9);
      p.armZ = [-0.12 - k * 0.7, 0.12 + k * 0.7];
      p.nod += k * 0.1;
    } else if (name === 'propeller' && t < 2.6) {
      const k = hold(t, 0.3, 2.3, 0.5);
      p.up = k * (0.85 + 0.08 * Math.sin(t * 6));
      p.kick = k;
      p.armZ = [-0.12 - k * 1.1 - Math.sin(t * 15) * 0.3 * k, 0.12 + k * 1.1 + Math.sin(t * 15) * 0.3 * k];
      p.roll += k * Math.sin(t * 4) * 0.12;
      if (t > 2.3 && t - dt <= 2.3) this.noise.thump(0.4);
    } else if (name === 'crown' && t < 2.2) {
      const k = hold(t, 0.2, 2.1, 0.45);
      p.fold += k * 1.0;
      p.armX[1] += k * 0.4;
      p.armZ[0] -= k * 0.9;
      p.nod += k * 0.25;
    } else if (name === 'cone' && t < 2.6) {
      // Down over the eyes
      const k = hold(t, 0.35, 2.3, 0.15);
      p.hat = k;
      p.armX = [k * (0.7 + Math.sin(t * 7) * 0.5), k * (0.7 + Math.sin(t * 6 + 2) * 0.5)];
      p.armZ = [-0.12 - k * 0.4 * Math.sin(t * 5), 0.12 + k * 0.4 * Math.sin(t * 4)];
      p.turn += k * Math.sin(t * 5) * 0.7;
      root.rotation.y += k * Math.sin(t * 2.6) * 0.5;
      if (t > 0.45 && t - dt <= 0.45) this.noise.thump(0.35, 180);
    } else if (name === 'viking' && t < 1.9) {
      const k = hold(t, 0.1, 1.8);
      p.armZ = [-0.12 - k * 2.2, 0.12 + k * 2.2];
      p.nod -= k * 0.45;
      p.up = k * Math.abs(Math.sin(t * 9)) * 0.12;
    } else if (name === 'wizard' && t < 2) {
      const gone = t > 0.45 && t < 1.25;
      root.visible = !gone;
      p.armZ = [-0.12 - span(t, 0, 0.4) * 2 * (1 - span(t, 1.6, 2)), 0.12 + span(t, 0, 0.4) * 2 * (1 - span(t, 1.6, 2))];
      for (const s of [0.45, 1.25]) if (t > s && t - dt <= s) this.burst(this.meAt.clone().setY(1), 40, 3, { color: s < 1 ? 0x9a7bff : undefined });
      if (t > 1.25 && t - dt <= 1.25) this.noise.chime([19, 24]);
    } else if (['lime', 'candy', 'midnight', 'neon'].includes(name) && t < 1) {
      root.rotation.y += span(t, 0.05, 0.95) * Math.PI * 2;
      p.armZ = [-0.12 - hold(t, 0, 1) * 0.6, 0.12 + hold(t, 0, 1) * 0.6];
    } else if (name === 'rain' && t < 1.3) {
      // Shakes it out like a wet dog
      const k = hold(t, 0.15, 1.25);
      root.rotation.y += Math.sin(t * 34) * 0.35 * k;
      p.armZ = [-0.12 - k * 0.5, 0.12 + k * 0.5];
      if (k > 0.5 && Math.random() < dt * 40) this.burst(this.meAt.clone().setY(1.1), 2, 3.5, { color: 0x8fd0ff, fall: 9, r: 0.03 });
    } else if (name === 'wool' && t < 2) {
      // It itches
      const k = hold(t, 0.1, 1.9);
      p.roll += Math.sin(t * 17) * 0.12 * k;
      p.armX = [k * (0.4 + Math.sin(t * 25) * 0.25), k * (0.4 + Math.sin(t * 25 + 2) * 0.25)];
      p.armZ = [-0.12 + k * 0.5, 0.12 - k * 0.5];
      p.turn += Math.sin(t * 6) * 0.3 * k;
    } else if (name === 'banana' && t < 2.4) {
      // What did you expect?
      const k = span(t, 0.35, 0.62) * (1 - span(t, 1.8, 2.3));
      p.lean = -1.15 * k;
      p.dip += 0.62 * k;
      p.up = Math.sin(span(t, 0.3, 0.7) * Math.PI) * 0.35;
      p.kick = k * 0.4;
      p.armZ = [-0.12 - k * 1.5, 0.12 + k * 1.5];
      if (t > 0.68 && t - dt <= 0.68) this.noise.thump(0.7, 80);
    } else if (name === 'bread' && t < 1.6) {
      const k = hold(t, 0.1, 1.5);
      p.fold += k * 0.95;
      p.nod += k * (0.3 + Math.sin(t * 16) * 0.12);
      if (k > 0.8 && Math.random() < dt * 14) this.burst(this.meAt.clone().add(new THREE.Vector3(0, 0.4, 0.6)), 2, 1.2, { color: 0xe8b06a, fall: 7, r: 0.03 });
    } else if (name === 'gold' && t < 1.4) {
      p.fold += hold(t, 0.1, 1.3) * 0.5;
      if (Math.random() < dt * 25) this.burst(this.meAt.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.15, Math.random() * 1.2 - 0.2)), 1, 0.4, { color: 0xffe25a, fall: -0.5, r: 0.06 });
    }
    let [blow, lift] = [0.08, 0.08];
    if (name === 'cape' && t < 2.8) {
      // Up, up and away, as far as the ceiling allows
      const k = hold(t, 0.25, 2.5, 0.45);
      p.up = k * (0.75 + 0.07 * Math.sin(t * 7));
      p.lean = k * 1.35;
      p.armX = [-1.95 * k, -1.95 * k];
      p.armZ = [-0.12, 0.12];
      p.nod -= k * 0.8;
      root.position.x += Math.sin(span(t, 0.3, 2.5) * Math.PI * 2) * 0.35;
      root.rotation.y += k * 1.1; // from the side, so the cape shows
      blow = 0.08 + k * 0.6;
      lift = 0.08 + k * 0.16; // lying flat, it trails along the back
      if (t > 2.5 && t - dt <= 2.5) this.noise.thump(0.5, 80);
    } else if (name === 'medal' && t < 2.4) {
      // Holds it up for the cameras, and takes a bite to see if it is real
      const k = hold(t, 0.15, 2.3);
      p.armX = [0.1, -1.1 * k + 0.1];
      p.armZ = [-0.12 - 0.9 * k, 0.12 - 0.35 * k];
      p.nod += Math.max(0, Math.sin(t * 9)) * 0.22 * k;
      if (Math.random() < dt * 22 * k) this.burst(this.meAt.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.9, 1.2 + Math.random() * 0.7, 0.5)), 1, 0.3, { color: 0xffe25a, fall: 0, r: 0.07, long: 0.4 });
    } else if (name === 'daredevil' && t < 1.9) {
      // Bangs on it to show how safe it is. Rather too hard.
      const k = hold(t, 0.1, 1.15);
      const knock = Math.max(0, Math.sin(t * 13)) * k;
      p.armX[1] += -1.9 * k + knock * 0.35;
      p.armZ[1] -= 0.25 * k;
      p.nod += knock * 0.22;
      const dizzy = hold(t, 1.15, 1.9);
      p.roll += Math.sin(t * 9) * 0.22 * dizzy;
      p.turn += Math.sin(t * 7) * 0.5 * dizzy;
      for (const s of [0.24, 0.72]) if (t > s && t - dt <= s) this.noise.thump(0.4, 320);
    }
    this.me.cape?.flow(now, lift, blow);
    root.position.y += p.up;
    body.position.set(0, 0.95 - p.dip, 0);
    body.rotation.set(p.lean, 0, p.roll);
    top.rotation.set(p.fold, 0, 0);
    head.position.set(0, 0.5, 0.05);
    head.rotation.x += (p.nod - p.fold * 0.4 - head.rotation.x) * ease;
    head.rotation.y += (p.turn - head.rotation.y) * ease;
    tail.rotation.set(-1.35 - p.fold + 0.05 * Math.sin(now * 2), 0, 0);
    arms.forEach((a, i) => a.rotation.set(p.armX[i], 0, p.armZ[i]));
    legs.forEach((l, i) => {
      const s = i ? 1 : -1;
      const step = Math.sin(now * 11 + i * Math.PI) * this.walk;
      l.ski.position.set(s * 0.18, -body.position.y + Math.max(0, step) * 0.08 + (p.kick ? Math.sin(now * 14 + i * Math.PI) * 0.12 * p.kick - 0.02 : 0), step * 0.1 + Math.sin(now * 14 + i * Math.PI) * 0.16 * p.kick);
      l.ski.rotation.set(p.kick * Math.sin(now * 14 + i * Math.PI) * 0.3 - p.lean * 0.55, 0, 0);
      stand(l);
    });
    const hat = head.getObjectByName('hat');
    if (hat) {
      // It grows as it drops, or it would vanish inside the hat that is already there.
      hat.position.y = (hat.userData.y ??= hat.position.y) - p.hat * 0.24;
      hat.scale.setScalar((hat.userData.size ??= hat.scale.x) * (1 + p.hat * 0.8));
    }
    if (blades) blades.rotation.y += dt * (3 + (name === 'propeller' && t < 2.6 ? 34 : 0));
  }

  /** What your friends get up to. Those still in the dark stand and wait. */
  private hang(t: Thing, dt: number): void {
    const k = t.friend!;
    const { root, body, top, head, tail, arms, legs } = k;
    const open = this.open(t.item);
    const now = this.time + (open ? 0 : 1e3);
    const id = open ? t.item.id : 'waiting';
    root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    body.position.set(0, 0.93, 0);
    body.rotation.set(0, 0, 0);
    top.rotation.set(0.03, 0, 0);
    head.rotation.set(0, open ? Math.sin(now * 0.7) * 0.35 : 0, 0);
    tail.rotation.set(-1.4, 0, 0);
    arms.forEach((a, i) => a.rotation.set(-0.25, 0, (i ? 1 : -1) * 0.1));
    let feet: [number, number, number][] = [[-0.15, 0, 0], [0.15, 0, 0]];
    if (id === 'girl' || id === 'boy') {
      // On a log stool, legs swinging, waving now and then
      const own = id === 'girl' ? 0 : 2.4;
      root.rotation.y = id === 'girl' ? 0.35 : -0.3;
      body.position.y = 0.66;
      root.position.z = 0.05;
      feet = [0, 1].map((i) => [(i ? 1 : -1) * 0.16, 0.1, 0.42 + Math.sin(now * 3 + own + i * Math.PI) * 0.1]);
      const wave = hold((now + own * 2) % 7, 0, 1.6);
      arms[1].rotation.set(-0.25 - wave * 0.4, 0, 0.1 + wave * (2 + Math.sin(now * 13) * 0.3));
      head.rotation.y = Math.sin(now * 0.6 + own) * 0.4;
    } else if (id === 'penguin') {
      // Belly slides from one side to the other, gets up, waddles round, and again
      const c = now % 11;
      const way = c < 5.5 ? 1 : -1;
      const u = c % 5.5;
      const go = span(u, 0.4, 3.2);
      const flat = hold(u, 0.2, 3.7, 0.35);
      root.position.x = way * (-1.15 + 2.3 * go);
      root.rotation.y = way * (Math.PI / 2) + (u > 3.9 ? -way * span(u, 3.9, 5.3) * Math.PI : 0);
      body.position.y = 0.93 - flat * 0.63;
      body.rotation.x = flat * 1.45;
      body.rotation.z = u > 3.9 ? Math.sin(u * 14) * 0.14 : 0;
      head.rotation.set(-flat * 1.1, 0, 0);
      arms.forEach((a, i) => a.rotation.set(-0.4 - flat * 0.8, 0, (i ? 1 : -1) * (0.3 + flat * 0.5)));
      feet = flat > 0.05 ? [[-0.12, 0.3 * flat, -0.75 * flat], [0.12, 0.3 * flat, -0.75 * flat]] : feet;
    } else if (id === 'snowman') {
      // Keeps an eye on that fire, sidles away from it, and drips
      const u = now % 8;
      const off = this.groups.fire.position.x + t.home.position.x < this.groups.fire.position.x ? -1 : 1;
      const away = span(u, 1, 5) * (1 - span(u, 6.4, 7.4));
      root.position.x = off * away * 0.5;
      root.rotation.z = u > 1 && u < 5 ? Math.sin(now * 9) * 0.05 : 0;
      head.rotation.set(0, -off * 0.7 * hold(u, 0, 6), 0);
      arms.forEach((a, i) => a.rotation.set(-0.1 + Math.sin(now * 5 + i) * 0.1, 0, (i ? 1 : -1) * 0.5));
      if (Math.random() < dt * 2.2) this.burst(t.home.getWorldPosition(new THREE.Vector3()).add(root.position).add(new THREE.Vector3((Math.random() - 0.5) * 0.35, 1.55, 0.25)), 1, 0.15, { color: 0x9adfff, fall: 5, r: 0.045, long: 0.75 });
    } else if (id === 'hotdog') {
      // Warms its back, a bit too well
      const u = now % 7;
      const ouch = hold(u, 4.6, 6.2, 0.1);
      const near = span(u, 0.6, 4.4) * (1 - span(u, 4.6, 4.8));
      root.position.set(0, ouch ? Math.abs(Math.sin(u * 11)) * 0.28 * ouch : 0, -near * 0.45 + ouch * 0.15);
      root.rotation.y = 0.15 + Math.sin(u * 14) * 0.25 * ouch;
      top.rotation.x = 0.03 - near * 0.12 + ouch * 0.25;
      arms.forEach((a, i) => a.rotation.set(ouch ? -1.2 + Math.sin(u * 24 + i) * 0.5 : -0.5 + near * 0.2, 0, (i ? 1 : -1) * (0.1 + ouch * 0.5)));
      if ((near > 0.75 || ouch) && Math.random() < dt * 12) this.burst(t.home.getWorldPosition(new THREE.Vector3()).add(root.position).add(new THREE.Vector3(0, 0.75, -0.25)), 1, 0.3, { color: 0x8d8794, fall: -1.6, r: 0.09, long: 1.1 });
    } else if (id === 'imp') {
      // One for now, one for later
      const u = now % 5;
      const dip = hold(u, 0.3, 1.4, 0.35);
      const eat = hold(u, 1.5, 3.2, 0.3);
      root.rotation.y = 0.75 - 0.55 * span(u, 1.2, 1.7) * (1 - span(u, 4.4, 4.9));
      arms[1].rotation.set(-0.25 + dip * 0.95 + eat * 1.05, 0, 0.1 + dip * 0.35 - eat * 0.45);
      top.rotation.x = 0.03 + dip * 0.22;
      head.rotation.set(eat * Math.sin(u * 16) * 0.09, u > 3.2 ? Math.sin((u - 3.2) * 7) * 0.7 : 0, 0);
      this.cookie.visible = t.home.visible && u > 1.0 && u < 2.9;
      if (this.cookie.visible) {
        root.updateMatrixWorld(true);
        const hand = arms[1].localToWorld(new THREE.Vector3(0.17, -0.12, 0.6));
        this.cookie.position.copy(this.groups.fire.worldToLocal(hand));
        this.cookie.scale.setScalar(1.25 * (1 - span(u, 1.9, 2.9) * 0.75));
      }
      if (eat > 0.9 && Math.random() < dt * 9) this.burst(t.home.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0.1, 1.55, 0.35)), 1, 0.7, { color: 0xc98b4a, fall: 7, r: 0.03 });
    }
    if (t.item.id === 'imp' && (!open || !t.home.visible)) this.cookie.visible = false;
    legs.forEach((l, i) => {
      l.ski.position.set(feet[i][0], feet[i][1] - body.position.y, feet[i][2]);
      l.ski.quaternion.setFromEuler(new THREE.Euler(-body.rotation.x, 0, 0));
      if (body.rotation.x > 0.05) l.ski.position.set(feet[i][0], -0.88, -0.05); // flat on the belly: legs straight behind
      stand(l);
    });
  }
}

/** How large things are in the room, next to when they are worn. */
const SIZES: Record<Slot, number> = { ski: 0.92, coat: 0.88, hat: 0.82, who: 1, neck: 0.9 };
/** On the stand: across, up and out; then the middle of what can be tapped, and half its size. */
const PRIZES: Record<string, number[]> = { daredevil: [0, 1.76, 0, 0.05, 0.33, 0.26], cape: [-0.4, 1.5, 0.08, -0.45, 0.3, 0.5], medal: [0.4, 1.52, 0.1, -0.22, 0.24, 0.32] };

/** Where friends hang out, measured from the fireplace: with the whole room in view, and spread out for swiping. */
type Spots = Record<'penguin' | 'snowman' | 'hotdog' | 'imp' | 'seat1' | 'seat2' | 'table', [number, number, number]>;
const WIDE: Spots = {
  penguin: [-7.1, 0, 2.5], // the empty floor under the skis
  snowman: [-1.95, 0, 0.75],
  hotdog: [-0.75, 0, 1.75],
  imp: [1.4, 0, 1.35],
  seat1: [0.2, 0, 2.75],
  seat2: [-1.5, 0, 2.2],
  table: [1.95, 0, 1.6],
};
const TALL: Spots = {
  penguin: [5.0, 0, 1.3], // behind you, at the far end
  snowman: [-3.0, 0, 1.0],
  hotdog: [0.45, 0, 1.75],
  imp: [3.05, 0, 1.45],
  seat1: [-1.3, 0, 2.2],
  seat2: [1.3, 0, 2.3],
  table: [3.65, 0, 1.75],
};

function at(o: THREE.Group, x: number, y: number, z: number): THREE.Group {
  o.position.set(x, y, z);
  return o;
}

/** Friends indoors have put their poles down: leaves out everything beyond the hands. */
export function hidePoles(arm: THREE.Object3D): void {
  arm.traverse((m) => {
    if (!(m instanceof THREE.Mesh)) return;
    const g = (m.geometry as THREE.BufferGeometry).clone();
    const p = g.attributes.position;
    const from = g.index!;
    const keep: number[] = [];
    // Shapes are made of separate pieces. A pole is any piece that reaches below the hand.
    const root = Array.from({ length: p.count }, (_, i) => i);
    const top = (i: number): number => (root[i] === i ? i : (root[i] = top(root[i])));
    const same = new Map<string, number>();
    for (let i = 0; i < p.count; i++) {
      const at_ = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join();
      const other = same.get(at_);
      if (other === undefined) same.set(at_, i);
      else root[top(i)] = top(other);
    }
    for (let i = 0; i < from.count; i += 3) {
      root[top(from.getX(i))] = top(from.getX(i + 1));
      root[top(from.getX(i + 1))] = top(from.getX(i + 2));
    }
    const low = new Map<number, number>();
    for (let i = 0; i < p.count; i++) low.set(top(i), Math.min(low.get(top(i)) ?? 9, p.getY(i)));
    for (let i = 0; i < from.count; i += 3) if (low.get(top(from.getX(i)))! > -0.6) keep.push(from.getX(i), from.getX(i + 1), from.getX(i + 2));
    g.setIndex(keep);
    m.geometry = g;
  });
}
