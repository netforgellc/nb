// The bull: legs, head and face. He is dainty, and has no idea.
import * as THREE from 'three';
import { chinaLook, chinaShape, clothes, model } from './models';
import { Market } from './grocery';
import { ADMIRE, SNEEZE, type Sim } from './sim';

const HIP = 0.74, KNEE = 0.32, SHIN = 0.42;
/** Sitting in a shopping cart: how far he leans back, where that puts him, and where his front hooves hold the rim. */
const SIT = { tip: 0.85, x: 0.8, y: -0.03, rim: { x: 0.71, y: 0.4 } };
interface Eye { all: THREE.Group; lid: THREE.Group; pupil: THREE.Group; brow: THREE.Group; side: number }
/** lid: 0 open, 1 shut. brow: height, tilt: worried above 0, stern below. oh: mouth open. */
interface Face { lid: number; brow: number; tilt: number; oh: boolean }

export class Bull {
  readonly all = new THREE.Group();
  readonly cup: THREE.Mesh;
  private body = new THREE.Group();
  private head = new THREE.Group();
  private ears: THREE.Group[] = [];
  private tail: THREE.Group;
  private legs: { thigh: THREE.Group; shin: THREE.Group; front: boolean; side: number }[] = [];
  private eyes: Eye[] = [];
  private smile: THREE.Group;
  private oh: THREE.Group;
  private grin = new THREE.Group();
  private stride = 0;
  /** From 0 to 1: sitting in a cart. And how he leans into a turn. */
  private sit = 0;
  private lean = 0;
  private was = 0;
  private sneeze = 0;
  /** Seconds since he last ran: he looks round, mildly surprised. */
  private since = 9;
  private clock = 0;
  /** What he has on. */
  private worn: THREE.Group[] = [];
  private now = { head: 0, turn: 0, tip: 0, lid: 0.06, brow: 0, tilt: 0, ear: 0, tail: 0 };

  constructor() {
    this.all.add(this.body);
    model('bull_body', this.body);
    this.head.position.set(0.68, 1.34, 0);
    this.body.add(this.head);
    model('bull_head', this.head);
    this.smile = model('bull_smile', this.head);
    this.oh = model('bull_oh', this.head);
    // A wide open smile, straight on top and round below, where the small round mouth is.
    this.all.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(this.oh), mid = box.getCenter(new THREE.Vector3()).sub(this.head.getWorldPosition(new THREE.Vector3())), paint = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, envMapIntensity: 0.5, side: THREE.DoubleSide });
    const mouth = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), paint(0x5e1420)), lid = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), paint(0x5e1420)), tongue = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 10), paint(0xee7f86));
    tongue.position.set(0.3, -0.62, 0);
    tongue.scale.set(1.05, 0.6, 1);
    this.grin.add(mouth, lid, tongue);
    this.grin.position.copy(mid).add(new THREE.Vector3(0, 0.055, 0));
    this.grin.scale.set(0.085, 0.13, 0.17);
    this.head.add(this.grin);
    this.tail = model('bull_tail', this.body, -0.76, 1.12, 0);
    for (const side of [-1, 1]) {
      const ear = new THREE.Group();
      ear.position.set(-0.02, 0.17, side * 0.3);
      // The model points away from him on one side; the other is the same one turned round.
      model('bull_ear', ear).rotation.y = side < 0 ? 0 : Math.PI;
      this.head.add(ear);
      this.ears.push(ear);
      const eye = new THREE.Group(), lids = new THREE.Group(), lid = new THREE.Group();
      eye.position.set(0.35, 0.205, side * 0.158);
      eye.rotation.y = -side * 0.24;
      lids.scale.set(0.94, 1.24, 1.02);
      model('bull_lid', lid);
      model('bull_lash', lid);
      lids.add(lid);
      eye.add(lids);
      const pupil = model('bull_pupil', eye), brow = model('bull_brow', eye, 0.02, 0.215, 0);
      this.head.add(eye);
      this.eyes.push({ all: eye, lid, pupil, brow, side });
      for (const front of [true, false]) {
        const thigh = new THREE.Group(), shin = new THREE.Group();
        thigh.position.set(front ? 0.36 : -0.38, HIP, side * 0.23);
        model(front ? 'bull_thigh_front' : 'bull_thigh_back', thigh);
        shin.position.y = -KNEE;
        model('bull_shin', shin);
        thigh.add(shin);
        this.body.add(thigh);
        this.legs.push({ thigh, shin, front, side });
      }
    }
    // The teacup he admires, held up on a front hoof.
    const look = chinaLook(), shape = chinaShape('cup');
    look.vertexColors = true;
    shape.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(shape.getAttribute('position').count * 3).map((_, i) => [1, 0.22, 0.36][i % 3]!), 3));
    this.cup = new THREE.Mesh(shape, look);
    this.cup.scale.setScalar(1.25);
    this.all.add(this.cup);
  }

  /** Puts an outfit on, or takes it off. Its models have to be loaded. Returns the parts. */
  wear(id: string | null): THREE.Group[] {
    for (const g of this.worn) g.removeFromParent();
    this.worn = id ? [...clothes(`${id}_body`, this.body), ...clothes(`${id}_head`, this.head), ...this.legs.flatMap((l) => clothes(`${id}_shin`, l.shin))] : [];
    return this.worn;
  }

  private blobs: THREE.Mesh[] = [];
  /** What has splashed on him: blobs on his back and sides, one for each color in the list. */
  splat(mess: number[], colors: THREE.Color[]): void {
    while (this.blobs.length < mess.length) {
      const k = this.blobs.length, a = k * 2.4, up = -0.2 + ((k * 7) % 10) * 0.11, r = Math.sqrt(1 - up * up), m = new THREE.Mesh(new THREE.SphereGeometry(0.15 + (k % 3) * 0.045, 10, 8), new THREE.MeshStandardMaterial({ roughness: 0.12, envMapIntensity: 1 }));
      m.position.set(-0.12 + Math.cos(a) * r * 0.6, 0.93 + up * 0.5, Math.sin(a) * r * 0.5);
      // Flat against his coat.
      m.lookAt(m.position.clone().multiplyScalar(2).sub(new THREE.Vector3(-0.12, 0.93, 0)));
      m.scale.set(1, 1, 0.3);
      // Together with him, or he would show through them as if they hid him.
      m.renderOrder = 2;
      this.body.add(m);
      this.blobs.push(m);
    }
    this.blobs.forEach((m, k) => { m.visible = k < mess.length; if (m.visible) (m.material as THREE.MeshStandardMaterial).color.copy(colors[mess[k]!]!); });
  }

  reset(): void { this.sneeze = 0; this.since = 9; }
  blow(): void { this.sneeze = 0.6; }

  draw(sim: Sim, dt: number, calm: boolean): void {
    const b = sim.bull, v = Math.hypot(b.vx, b.vz), ride = sim instanceof Market && !!sim.trip, run = !ride && (b.mode === 'run' || b.mode === 'skid'), n = this.now;
    this.clock += dt;
    // The hoof with the teacup is the one the camera sees.
    const near = Math.cos(b.a) >= 0 ? 1 : -1;
    const t = this.clock, idle = sim.idle, admire = idle > ADMIRE, tickle = idle > SNEEZE - 1.1;
    this.since = run || ride ? 0 : this.since + dt;
    if (this.sneeze > 0) this.sneeze -= dt;
    this.stride += v * dt * (run ? 2.3 : 4.6);
    const act = b.mode === 'act' ? Math.sin((1 - b.act / 0.3) * Math.PI) : 0, kick = b.move === 'kick' ? act : 0, toss = b.move === 'toss';
    const go = Math.min(1, v / 2.5), blow = Math.max(0, this.sneeze) / 0.6;

    // Spread out in the air, flat on the floor, and up again.
    const fly = b.leap || (sim instanceof Market && sim.flung) ? 1 : 0, flat = Math.max(0, Math.min(1, b.flat / 0.22));
    this.all.position.set(b.x, b.y - flat * 0.5, b.z);
    this.all.rotation.y = -b.a;
    this.body.position.y = run ? Math.abs(Math.sin(this.stride)) * 0.13 : Math.abs(Math.sin(this.stride)) * 0.05 * go + (v < 0.1 && !calm ? Math.sin(t * 2.4) * 0.008 : 0);
    // In he plumps, and out he goes at once.
    this.sit = ride ? this.sit + (1 - this.sit) * (1 - Math.exp(-16 * dt)) : 0;
    const swing = Math.atan2(Math.sin(b.a - this.was), Math.cos(b.a - this.was)) / Math.max(dt, 0.001);
    this.was = b.a;
    this.lean += ((ride ? Math.max(-0.24, Math.min(0.24, swing * 0.13)) : 0) - this.lean) * (1 - Math.exp(-7 * dt));
    if (ride && !calm) this.body.position.y = Math.abs(Math.sin(t * 13)) * Math.min(1, v / 8) * (sim.rubbleAt(b.x, b.z) ? 0.07 : 0.018);
    else if (ride) this.body.position.y = 0;
    this.body.position.x = this.sit * SIT.x;
    this.body.position.y += this.sit * SIT.y;
    // Squash and stretch, just a little.
    const pull = run ? 0.05 : b.mode === 'wind' ? -0.07 * b.wind : blow * 0.08;
    this.body.scale.set(1 + pull + flat * 0.1, (1 - pull * 0.6) * (1 - flat * 0.18), 1 + flat * 0.16);

    let face: Face = { lid: 0.06, brow: 0.015, tilt: 0.12, oh: false }, head = 0.12, turn = 0, tip = 0, ear = 0;
    if (ride) { face = { lid: 0, brow: 0.055, tilt: 0.16, oh: true }; head = 0.05 - SIT.tip; tip = SIT.tip; ear = -1; }
    else if (fly) { face = { lid: 0, brow: 0.06, tilt: 0.4, oh: true }; head = 0.25; ear = 0.9; tip = Math.max(-0.35, Math.min(0.2, b.vy * 0.06)); }
    else if (b.mode === 'wind') { face = { lid: 0.08, brow: -0.01, tilt: -0.35, oh: false }; head = -0.62 * b.wind; tip = -0.1 * b.wind; ear = -0.5; }
    else if (run) { face = { lid: 0, brow: 0.04, tilt: 0.1, oh: false }; head = -0.5; ear = -0.9; }
    else if (b.mode === 'daze') { face = { lid: 0.1, brow: 0.04, tilt: 0.5, oh: true }; head = 0.1 + Math.sin(b.act * 38) * 0.18; }
    else if (toss) { face = { lid: 0.1, brow: 0.04, tilt: 0, oh: false }; head = -0.55 + act * 1.35; }
    else if (kick) { face = { lid: 0.15, brow: 0.03, tilt: 0, oh: false }; tip = -kick * 0.5; head = 0.35 * kick; }
    else if (this.sneeze > 0) { face = { lid: 1, brow: 0, tilt: 0.6, oh: true }; head = -1.05 * blow; ear = -1.2 * blow; }
    else if (admire) { face = tickle ? { lid: 0.92, brow: 0.05, tilt: 0.7, oh: true } : { lid: 0.28, brow: 0.04, tilt: 0.25, oh: false }; head = tickle ? 0.15 + (idle - SNEEZE + 1.1) * 0.5 : 0.02 + Math.sin(t * 1.8) * 0.04; turn = tickle ? 0 : -near * 0.3; }
    else if (this.since < 1.5 && sim.broken) { face = { lid: 0, brow: 0.05, tilt: 0.35, oh: true }; turn = this.since < 0.75 ? 0.55 : -0.55; ear = 0.5; }
    else if (v > 0.5) head = 0.2;

    const k = 1 - Math.exp(-(b.mode === 'act' || this.sneeze > 0 ? 40 : 14) * dt), ease = (a: number, z: number) => a + (z - a) * k;
    n.head = ease(n.head, head); n.turn = ease(n.turn, turn); n.tip = ease(n.tip, tip); n.ear = ease(n.ear, ear);
    n.lid = ease(n.lid, face.lid); n.brow = ease(n.brow, face.brow); n.tilt = ease(n.tilt, face.tilt);
    this.body.rotation.set(this.lean, 0, n.tip);
    this.head.rotation.set(0, n.turn, n.head, 'YZX');
    this.smile.visible = !face.oh;
    this.oh.visible = face.oh && !ride;
    this.grin.visible = ride;

    // A blink now and then.
    const blink = !calm && t % 3.7 < 0.13 ? 1 : 0, lid = Math.max(n.lid, blink);
    for (const e of this.eyes) {
      e.lid.rotation.z = 1.45 - lid * 2.75;
      e.pupil.position.set(0, 0, 0);
      if (b.mode === 'daze') e.pupil.position.set(-0.01, Math.sin(b.act * 30 + e.side) * 0.035, Math.cos(b.act * 30 + e.side) * 0.03);
      else if (admire) e.pupil.position.set(0, -0.035, -e.side * 0.025);
      e.brow.position.y = 0.215 + n.brow;
      // The inner end up looks worried, down looks stern.
      e.brow.rotation.x = e.side * n.tilt;
    }
    this.ears.forEach((e, i) => { const s = i ? 1 : -1; e.rotation.set(s * (0.28 - n.ear * 0.4 + (calm ? 0 : Math.sin(this.stride * 2) * 0.12 * go)), 0, 0); });
    this.tail.rotation.set(calm ? 0 : Math.sin(t * (admire ? 5 : 2.6)) * 0.28, 0, ride ? 0.2 : run ? 0.65 : 0);

    for (const l of this.legs) {
      // The hind legs are somewhere under him.
      l.thigh.visible = l.front || !ride;
      if (ride && l.front) {
        // Shoulder to rim, with the knee wherever that leaves it.
        const c = Math.cos(n.tip), s = Math.sin(n.tip), dx = SIT.rim.x - (SIT.x + l.thigh.position.x * c - HIP * s), dy = SIT.rim.y - (SIT.y + l.thigh.position.x * s + HIP * c), d = Math.min(KNEE + SHIN - 0.01, Math.hypot(dx, dy));
        const a = Math.atan2(dx, -dy) + Math.acos((KNEE * KNEE + d * d - SHIN * SHIN) / (2 * KNEE * d)), kx = dx - Math.sin(a) * KNEE, ky = dy + Math.cos(a) * KNEE;
        l.thigh.rotation.z = a - n.tip;
        l.shin.rotation.z = Math.atan2(kx, -ky) - a;
        continue;
      }
      const p = this.stride + (run ? (l.front ? 0 : 2.2) + l.side * 0.25 : (l.front === l.side > 0 ? 0 : Math.PI)), lift = Math.max(0, Math.sin(p));
      let thigh = run ? Math.sin(p) * 0.95 : (Math.cos(p) * -0.28 + lift * 0.55) * go, shin = run ? -Math.max(0, Math.cos(p)) * 1.1 : -lift * 1.25 * go;
      if (kick && !l.front) { thigh = -kick * 1.55; shin = kick * 0.25; }
      if (kick && l.front) thigh = kick * 0.45;
      if (b.mode === 'wind' && v < 0.6 && l.front && l.side > 0) { const paw = calm ? 0 : Math.sin(t * 15); thigh = 0.35 + paw * 0.4; shin = -0.9 + paw * 0.35; }
      if (admire && l.front && l.side === near) { thigh = 1.35; shin = 0.8; }
      // Like a rug: front legs forward, hind legs back.
      const spread = Math.max(fly, flat);
      if (spread) { thigh = (l.front ? 1.45 : -1.45) * spread; shin = (l.front ? 0.15 : -0.1) * spread; }
      l.thigh.rotation.z += (thigh - l.thigh.rotation.z) * (run || kick ? 1 : Math.min(1, dt * 18));
      l.shin.rotation.z += (shin - l.shin.rotation.z) * (run || kick ? 1 : Math.min(1, dt * 18));
      if (l.front && l.side === near) {
        // The cup stays level on the hoof.
        const a = l.thigh.rotation.z, c = a + l.shin.rotation.z;
        this.cup.position.set(l.thigh.position.x + Math.sin(a) * KNEE + Math.sin(c) * 0.42, HIP - Math.cos(a) * KNEE - Math.cos(c) * 0.42 + 0.02, l.thigh.position.z);
      }
    }
    this.cup.visible = admire && this.sneeze <= 0;
  }
}
