// The workbench: everything there is to earn, standing on shelves as real things. Locked ones are dark shapes.
import * as THREE from 'three';
import { Robot, coat, model } from './models';
import { shade } from './shade';
import { ITEMS, key, type Item, type Look } from './unlocks';

const FACING = -Math.PI / 2 + 0.35;
const DEEP = 1.1;
/** The turntable's radius. */
const PLATE = 1.6;
/** What is on each shelf, from the top. An upright phone has room for more shelves, but not for wide ones. */
interface Shelf { items: Item[]; y: number }
const of = (...slots: string[]) => ITEMS.filter((i) => slots.includes(i.slot));
const LAYOUTS = {
  wide: { wide: 11, high: 6.9, shelves: [{ items: of('robot'), y: 4.15 }, { items: of('basket'), y: 2.05 }, { items: of('paint', 'top'), y: 0 }] as Shelf[] },
  tall: { wide: 7.4, high: 8.6, shelves: [{ items: of('robot').slice(0, 3), y: 6.05 }, { items: of('robot').slice(3), y: 3.7 }, { items: of('basket'), y: 1.75 }, { items: of('paint', 'top'), y: 0 }] as Shelf[] },
};
const LOCKED = new THREE.MeshStandardMaterial({ color: '#1c4a39', roughness: 0.9, envMapIntensity: 0.4 });

interface Stand { item: Item; root: THREE.Group; thing: THREE.Group; row: number; x: number; y: number; tall: number; dot: THREE.Mesh; ring: THREE.Mesh; open: boolean }

export class Bench {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(24, 1, 1, 200);
  private stands: Stand[] = [];
  private mine: Robot;
  private stage = new THREE.Group();
  private boards = new THREE.Group();
  private tall: boolean | null = null;
  private arrange: (tall: boolean) => void;
  private time = 0;
  private cheer = 0;
  /** The thing that is being looked at. */
  at = 0;

  constructor(private renderer: THREE.WebGLRenderer, environment: THREE.Texture | null, look: Look) {
    const { scene } = this;
    scene.background = new THREE.Color('#04140d');
    scene.environment = environment;
    scene.environmentIntensity = 0.55;
    const lamp = new THREE.DirectionalLight('#ffdcae', 2.6);
    lamp.position.set(-8, 14, 14);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(1024, 1024);
    Object.assign(lamp.shadow.camera, { left: -16, right: 12, top: 12, bottom: -12, near: 1, far: 50 });
    lamp.shadow.bias = -0.001;
    lamp.shadow.normalBias = 0.03;
    scene.add(lamp, new THREE.HemisphereLight('#a8c4ff', '#0c2a1c', 0.7));
    const flat = (color: string, rough: number, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
    const [mask, gold] = [flat('#0c4a31', 0.55), flat('#d9a63c', 0.3, 0.7)];
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, to: THREE.Object3D = scene) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      b.position.set(x, y, z);
      b.castShadow = b.receiveShadow = true;
      to.add(b);
    };
    box(80, 50, 0.2, 0, 0, -DEEP - 0.15, flat('#0d3c29', 0.9));
    const ringLook = new THREE.MeshBasicMaterial({ color: '#b4ff39', toneMapped: false });
    for (const item of ITEMS) {
      const root = new THREE.Group();
      const thing = this.make(item);
      const tall = { robot: 1.9, basket: 1.05, paint: 0.95, top: 0.95 }[item.slot];
      const ring = new THREE.Mesh(new THREE.TorusGeometry({ robot: 0.98, basket: 0.72, paint: 0.52, top: 0.52 }[item.slot], 0.045, 8, 40).rotateX(Math.PI / 2), ringLook);
      ring.position.y = 0.04;
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), ringLook);
      dot.position.set(item.slot === 'robot' ? 0.75 : 0.5, tall, 0.75);
      root.add(thing, ring, dot);
      scene.add(root);
      this.stands.push({ item, root, thing, row: 0, x: 0, y: 0, tall, dot, ring, open: true });
    }
    this.arrange = (tall) => {
      this.tall = tall;
      this.boards.clear();
      const { wide, shelves } = LAYOUTS[tall ? 'tall' : 'wide'];
      shelves.forEach(({ items, y }, row) => {
        box(wide, 0.18, DEEP * 2, 0, y - 0.09, 0, mask, this.boards);
        box(wide, 0.07, 0.03, 0, y - 0.09, DEEP + 0.01, gold, this.boards);
        for (const s of [-1, 1]) box(0.2, 0.4, DEEP * 1.6, s * (wide / 2 - 0.4), y - 0.35, -0.2, mask, this.boards);
        const gap = (wide - 0.5) / items.length;
        items.forEach((item, i) => {
          const s = this.stands.find((a) => a.item === item)!;
          Object.assign(s, { row, x: (i - (items.length - 1) / 2) * gap, y });
          s.root.position.set(s.x, y, 0.18);
        });
      });
    };
    scene.add(this.boards);
    // Your own robot on a turntable
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.55, 0.2, 48), mask);
    plate.position.y = -0.1;
    const edge = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.05, 8, 56).rotateX(Math.PI / 2), ringLook);
    for (const m of [plate, edge]) m.receiveShadow = true;
    this.mine = new Robot(look);
    this.stage.add(plate, edge, this.mine.root);
    scene.add(this.stage);
  }

  private make(item: Item): THREE.Group {
    const g = new THREE.Group();
    if (item.slot === 'robot') {
      const r = new Robot({ robot: item.id, basket: 'wicker', paint: 'yellow', top: 'antenna' });
      r.feel('calm');
      g.add(r.root);
      g.scale.setScalar(0.86);
    } else {
      const m = model(item.slot === 'basket' ? `basket_${item.id}` : item.slot === 'paint' ? 'pot' : item.id);
      if (item.slot === 'basket') m.position.set(0.62, -0.66, 0);
      if (item.id === 'antenna') m.position.set(0.16, -0.68, 0.27);
      if (item.slot === 'paint') coat(m, item.id);
      g.add(m);
      g.scale.setScalar({ basket: 1.25, paint: 1.25, top: 1.6 }[item.slot]);
    }
    g.rotation.y = FACING;
    return g;
  }

  /** What is open, worn, and new. */
  show(open: (i: Item) => boolean, look: Look, isNew: (i: Item) => boolean): void {
    for (const s of this.stands) {
      const was = s.open;
      s.open = open(s.item);
      if (s.open !== was)
        s.thing.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          o.userData.own ??= o.material;
          o.material = s.open ? o.userData.own : LOCKED;
          // A dark shape has no face.
          if ((o.userData.own as THREE.MeshBasicMaterial).map) o.visible = s.open;
        });
      s.ring.visible = look[s.item.slot] === s.item.id;
      s.dot.visible = isNew(s.item);
    }
    this.mine.wear(look);
  }
  happy = () => void (this.cheer = 1.6);
  get item(): Item {
    return this.stands[this.at].item;
  }
  pick(item: Item): void {
    this.at = this.stands.findIndex((s) => key(s.item) === key(item));
  }

  /** Moves to the neighbor. False if there is nothing further down. */
  move(x: number, y: number): boolean {
    const now = this.stands[this.at];
    if (y) {
      const row = this.stands.filter((s) => s.row === now.row + y);
      if (!row.length) return y < 0;
      this.at = this.stands.indexOf(row.reduce((a, b) => (Math.abs(b.x - now.x) < Math.abs(a.x - now.x) ? b : a)));
    } else {
      const row = this.stands.filter((s) => s.row === now.row);
      this.at = this.stands.indexOf(row[(row.indexOf(now) + x + row.length) % row.length]);
    }
    return true;
  }

  /** The thing at this place on the screen, if any. */
  touch(x: number, y: number): Item | null {
    const p = new THREE.Vector3();
    let [best, near] = [null as Item | null, 1];
    for (const s of this.stands) {
      p.set(s.x, s.y + s.tall / 2, 0.4).project(this.camera);
      const [dx, dy] = [((p.x + 1) / 2) * innerWidth - x, ((1 - p.y) / 2) * innerHeight - y];
      const unit = this.unit;
      const d = Math.max(Math.abs(dx) / Math.max(24, unit * 0.95), Math.abs(dy) / Math.max(24, unit * (s.tall / 2 + 0.35)));
      if (d < near) [best, near] = [s.item, d];
    }
    return best;
  }
  /** Pixels for one unit. */
  private unit = 40;

  /** `top` and `bottom` are the pixels that are covered by words. */
  draw(dt: number, top: number, bottom: number): void {
    this.time += dt;
    this.cheer = Math.max(0, this.cheer - dt);
    const [w, h] = [innerWidth, innerHeight];
    const tall = h > w;
    const room = h - top - bottom;
    // Upright, your robot stands above the shelves. Otherwise beside them.
    if (tall !== this.tall) this.arrange(tall);
    const { wide: across, high: up } = LAYOUTS[tall ? 'tall' : 'wide'];
    const [wide, high] = tall ? [across + 0.5, up + 3.5] : [across + 7.3, up + 0.2];
    this.unit = Math.min(w / wide, room / high);
    // Far enough forward for the whole turntable to clear the wall, whatever stands on it.
    const big = tall ? 1.08 : 1.58;
    this.stage.scale.setScalar(big);
    this.stage.position.set(tall ? 0 : -across / 2 - 3, tall ? up + 0.4 : 1.5, PLATE * big - DEEP + 0.15);
    const half = Math.tan((this.camera.fov * Math.PI) / 360);
    const away = h / this.unit / 2 / half;
    const middle = new THREE.Vector3(tall ? 0 : -3.15, high / 2 - 0.35 + (top - bottom) / 2 / this.unit, 0);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(middle.x, middle.y + away * 0.13, away);
    this.camera.lookAt(middle);
    this.camera.updateMatrixWorld();

    const t = this.time;
    this.stands.forEach((s, i) => {
      const on = i === this.at;
      const big = s.root.scale.x + ((on ? 1.12 : 1) - s.root.scale.x) * (1 - Math.exp(-12 * dt));
      s.root.scale.setScalar(big);
      s.root.position.z = 0.18 + (big - 1) * 3;
      s.thing.rotation.y = FACING + (on ? Math.sin(t * 1.6) * 0.5 : 0);
      s.dot.position.y = s.tall + Math.sin(t * 3) * 0.06;
    });
    this.mine.root.rotation.y = FACING - 0.35 + Math.sin(t * 0.5) * 0.9 + (this.cheer > 0 ? (this.cheer / 1.6) ** 2 * Math.PI * 2 : 0);
    this.mine.root.position.y = this.cheer > 0 ? Math.abs(Math.sin(this.cheer * 8)) * 0.14 : 0;
    this.mine.arms.forEach((a, i) => (a.rotation.z = this.cheer > 0 ? 1.3 + Math.sin(t * 14 + i) * 0.3 : Math.sin(t * 2 + i * 2) * 0.12));
    this.mine.feel(this.cheer > 0 ? 'happy' : 'calm', this.cheer <= 0 && t % 3.4 < 0.12);
    // The board may be dark or torn right now. The workbench never is.
    shade.uDark.value = 0;
    for (const v of shade.uTears.value) v.w = 0;
    this.renderer.render(this.scene, this.camera);
  }
}
