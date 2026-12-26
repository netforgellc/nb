// Floppy falls. A body is a handful of points joined by sticks; the points fly, bounce and slide, the sticks keep
// their length, and the model is then stretched over the result. Only for looks: the rules never read any of this.
import * as THREE from 'three';
import type { Obstacle } from './mountain';
import type { Skier } from './models';

/** The hips are points 0 and 1. */
const SHOULDER = [2, 3];
const HEAD = 4;
const HAND = [5, 6];
const KNEE = [7, 8];
const FOOT = [9, 10];
const BODY = 11;
/** After the body come the skis: a tail and a tip each. They come off and go their own way. */
const SKI = [11, 13];

/** Pairs that stay the same distance apart. */
const STICKS: [number, number][] = [
  [0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2], [4, 2], [4, 3],
  [2, 5], [3, 6], [0, 7], [1, 8], [7, 9], [8, 10], [11, 12], [13, 14],
];
/** Pairs that can't come closer than this, so that limbs don't fold into the body. */
const SPREAD: [number, number, number][] = [
  [4, 0, 0.78], [4, 1, 0.78], [9, 0, 0.42], [10, 1, 0.42], [7, 8, 0.2], [9, 10, 0.2], [5, 0, 0.26], [6, 1, 0.26], [5, 4, 0.34], [6, 4, 0.34], [7, 2, 0.42], [8, 3, 0.42],
];
/** How thick the body is at each point. */
const THICK = [0.2, 0.2, 0.2, 0.2, 0.3, 0.1, 0.1, 0.14, 0.14, 0.12, 0.12, 0.05, 0.05, 0.05, 0.05];
/** Where the hand is on the arm model. */
const GRIP = [-1, 1].map((s) => new THREE.Vector3(s * 0.17, -0.2, 0.52));
const REST = GRIP.map((g) => g.clone().normalize());
const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);
const TICK = 1 / 120;

export interface Ground {
  height(x: number, y: number): number;
  around(x: number, y: number, reach: number, fn: (o: Obstacle) => void): void;
}

export interface Home {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

const [a, b, c, d] = Array.from({ length: 4 }, () => new THREE.Vector3());
const q = new THREE.Quaternion();
const m = new THREE.Matrix4();

export class Ragdoll {
  private at: THREE.Vector3[];
  private was: THREE.Vector3[];
  private long: number[];
  private size: number;
  private left = 0;
  /** A snowman loses his head on impact. */
  private headless = false;
  private headRoll = new THREE.Vector3(Math.random() * 8 - 4, Math.random() * 8 - 4, Math.random() * 8 - 4);
  private roll = [Math.random() * 6, Math.random() * 6];
  time = 0;
  /** Hard knocks since the last look, for puffs of snow. */
  knocks: { x: number; y: number; power: number }[] = [];

  /** Starts from however the skier is standing right now. `push` is in metres per second: across, up, downhill. */
  constructor(
    private who: Skier,
    push: THREE.Vector3,
    private world: Ground,
  ) {
    const { root, body, head, arms, legs } = who;
    root.updateMatrixWorld(true);
    this.size = root.scale.x;
    const v = (o: THREE.Object3D, x = 0, y = 0, z = 0) => o.localToWorld(new THREE.Vector3(x, y, z));
    this.at = [
      v(body, -0.13, -0.08), v(body, 0.13, -0.08), v(body, -0.25, 0.4), v(body, 0.25, 0.4), v(head, 0, 0.36, 0.05),
      ...arms.map((o, i) => v(o, GRIP[i].x, GRIP[i].y, GRIP[i].z)),
      ...legs.map((l) => v(l.shin)), ...legs.map((l) => v(l.shin, 0, -0.45, 0)),
      ...legs.flatMap((l) => [v(l.ski, 0, 0, -0.9), v(l.ski, 0, 0, 0.9)]),
    ];
    this.long = STICKS.map(([i, j]) => this.at[i].distanceTo(this.at[j]));
    // Everything flies off together, head over heels, with a good deal of luck.
    const speed = Math.hypot(push.x, push.z);
    const mid = this.middle(new THREE.Vector3());
    const spin = new THREE.Vector3(push.z, 0, -push.x).multiplyScalar(Math.min(9, 3 + speed * 0.4) / Math.max(speed, 0.1));
    spin.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(6));
    this.was = this.at.map((p, i) => {
      const go = push.clone().add(new THREE.Vector3().crossVectors(spin, p.clone().sub(mid)));
      if (i >= BODY) {
        const s = i < SKI[1] ? -1 : 1;
        const tip = (i - BODY) % 2 ? 1 : -1;
        go.copy(push).multiplyScalar(0.75).add(new THREE.Vector3(s * 2.6, 3.2 + tip * 3.5, tip * 1.5));
      } else if (i >= HAND[0]) go.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(5));
      return p.clone().addScaledVector(go, -TICK);
    });
  }

  /** The middle of the hips. */
  middle(out: THREE.Vector3): THREE.Vector3 {
    return out.addVectors(this.at[0], this.at[1]).multiplyScalar(0.5);
  }

  /**
   * Runs the fall. `home` is where the rules have the skier now, and how fast that place is moving. The body is
   * steered to arrive there, but only ever by slowing it down or carrying it along, never by dragging it back.
   */
  step(dt: number, home?: Home): void {
    this.time += dt;
    this.left = Math.min(this.left + dt, 0.1);
    for (; this.left >= TICK; this.left -= TICK) this.tick(home);
  }

  private tick(home?: Home): void {
    const mid = this.middle(d);
    let [hx, hz] = [0, 0];
    if (home && this.time > 0.12) {
      let [vx, vz] = [0, 0];
      for (let i = 0; i < BODY; i++) {
        vx += (this.at[i].x - this.was[i].x) / BODY;
        vz += (this.at[i].z - this.was[i].z) / BODY;
      }
      const k = Math.min(1, 7 * TICK);
      hx = ((home.vx + (home.x - mid.x) * 3) * TICK - vx) * k;
      hz = (Math.max(0, home.vy + (home.y - mid.z) * 3) * TICK - vz) * k;
    }
    this.at.forEach((p, i) => {
      const w = this.was[i];
      a.subVectors(p, w).multiplyScalar(0.997);
      w.copy(p);
      p.add(a);
      p.y -= 15 * TICK * TICK;
      if (i < BODY) {
        p.x += hx;
        p.z += hz;
      }
    });
    this.headless ||= !!this.who.loose && this.time > 0.12;
    for (let k = 0; k < 7; k++) {
      STICKS.forEach(([i, j], n) => (this.headless && i === HEAD ? 0 : this.join(i, j, this.long[n], false)));
      for (const [i, j, far] of SPREAD) if (!this.headless || (i !== HEAD && j !== HEAD)) this.join(i, j, far * this.size, true);
    }
    // Trees and rocks: pushed out sideways, or up onto the top of low things
    const solid: Obstacle[] = [];
    this.world.around(mid.x, mid.z, 5, (o) => solid.push(o));
    this.at.forEach((p, i) => {
      const thick = THICK[i] * this.size;
      for (const o of solid) {
        if (o.half || o.kind === 'flag') continue;
        const top = this.world.height(o.x, o.y) + o.h;
        const [x, z] = [p.x - o.x, p.z - o.y];
        const far = Math.hypot(x, z) || 0.01;
        const r = o.r * 0.8 + thick;
        if (far > r || p.y > top) continue;
        p.x = o.x + (x / far) * r;
        p.z = o.y + (z / far) * r;
      }
      const floor = this.world.height(p.x, p.z) + thick * 0.8;
      if (p.y > floor) return;
      const w = this.was[i];
      const fall = (w.y - p.y) / TICK;
      p.y = floor;
      // Snow: a small bounce, and a long slide.
      w.y = p.y + Math.min(0, -fall * 0.32 * TICK);
      w.x = p.x - (p.x - w.x) * 0.965;
      w.z = p.z - (p.z - w.z) * 0.965;
      if (fall > 4.5 && i < BODY) this.knocks.push({ x: p.x, y: p.z, power: fall });
    });
  }

  private join(i: number, j: number, long: number, onlyPush: boolean): void {
    const [p, r] = [this.at[i], this.at[j]];
    b.subVectors(r, p);
    const far = b.length() || 0.01;
    if (onlyPush && far >= long) return;
    b.multiplyScalar(((far - long) / far) * 0.5);
    p.add(b);
    r.sub(b);
  }

  /** Lays the model over the points. */
  pose(): void {
    const { root, body, top, head, tail, arms, legs } = this.who;
    const p = this.at;
    root.rotation.set(0, 0, 0);
    this.middle(root.position);
    // The trunk: across from shoulder to shoulder, up from hips to shoulders
    const x = a.subVectors(p[SHOULDER[1]], p[SHOULDER[0]]).normalize();
    const y = b.addVectors(p[SHOULDER[0]], p[SHOULDER[1]]).multiplyScalar(0.5).sub(root.position);
    const z = c.crossVectors(x, y).normalize();
    y.crossVectors(z, x).normalize();
    body.position.set(0, 0, 0);
    body.quaternion.setFromRotationMatrix(m.makeBasis(x, y, z));
    top.rotation.set(0, 0, 0);
    root.updateMatrixWorld(true);
    const aim = (o: THREE.Object3D, rest: THREE.Vector3, to: THREE.Vector3) => {
      o.quaternion.setFromUnitVectors(rest, o.parent!.worldToLocal(d.copy(to)).sub(o.position).normalize());
      o.updateMatrixWorld(true);
    };
    if (this.headless) {
      head.position.copy(top.worldToLocal(d.copy(p[HEAD]).setY(p[HEAD].y - 0.2)));
      const roll = Math.min(this.time, 1.2);
      head.rotation.set(this.headRoll.x * roll, this.headRoll.y * roll, this.headRoll.z * roll);
    } else aim(head, UP, p[HEAD]);
    arms.forEach((o, i) => aim(o, REST[i], p[HAND[i]]));
    tail.rotation.x = -1 + Math.sin(this.time * 20) * 0.5;
    legs.forEach((leg, i) => {
      aim(leg.thigh, DOWN, p[KNEE[i]]);
      aim(leg.shin, DOWN, p[FOOT[i]]);
      const [from, to] = [p[SKI[i]], p[SKI[i] + 1]];
      // A loose ski rolls over as it flies, and settles flat.
      const settle = Math.exp(-Math.max(0, this.time - 0.6) * 4);
      const dir = a.subVectors(to, from).normalize();
      const side = b.crossVectors(UP, dir).normalize();
      m.makeBasis(side, c.crossVectors(dir, side), dir);
      q.setFromRotationMatrix(m).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.sin(this.time * 9 + this.roll[i]) * 2.4 * settle));
      leg.ski.position.copy(body.worldToLocal(d.addVectors(from, to).multiplyScalar(0.5)));
      leg.ski.quaternion.copy(body.quaternion).invert().multiply(q);
    });
  }
}
