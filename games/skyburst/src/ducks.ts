// Five ducks who live by the launch area. They are never hurt, only offended.
import * as THREE from 'three';
import { landAt } from './launchpad';
import type { Vec } from './sim';

interface Duck {
  body: THREE.Group;
  head: THREE.Group;
  home: THREE.Vector2;
  goal: THREE.Vector2;
  /** Seconds of panic left. */
  panic: number;
  /** Seconds left to stare at whatever landed. 0 = nothing to look at. */
  stare: number;
  wait: number;
  phase: number;
}
export class Ducks {
  readonly group = new THREE.Group();
  private ducks: Duck[] = [];

  constructor(private quack: (at: Vec) => void) {
    const coat = [0x8a6a4a, 0xe8e2d2, 0x6e5a48];
    const beak = new THREE.MeshLambertMaterial({ color: 0xf0a030, emissive: 0x3a2408 });
    for (let i = 0; i < 5; i++) {
      const m = new THREE.MeshLambertMaterial({ color: coat[i % 3], emissive: coat[i % 3], emissiveIntensity: 0.07 });
      const body = new THREE.Group();
      const add = (to: THREE.Group, g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
        const o = new THREE.Mesh(g, mat);
        o.position.set(x, y, z);
        to.add(o);
        return o;
      };
      add(body, new THREE.SphereGeometry(0.17, 14, 10).scale(0.8, 0.65, 1.25), m, 0, 0.09, 0);
      add(body, new THREE.ConeGeometry(0.07, 0.16, 8), m, 0, 0.17, 0.2).rotation.x = 0.9;
      const head = new THREE.Group();
      head.position.set(0, 0.27, -0.16);
      add(head, new THREE.SphereGeometry(0.075, 12, 9), i % 3 ? m : new THREE.MeshLambertMaterial({ color: 0x1f6b45 }), 0, 0, 0);
      add(head, new THREE.ConeGeometry(0.032, 0.09, 8).scale(1.3, 1, 0.6), beak, 0, -0.01, -0.1).rotation.x = -Math.PI / 2;
      body.add(head);
      const home = new THREE.Vector2(-2 + i * 2.6, -5 - ((i * 7) % 5) * 1.3);
      body.position.set(home.x, 0, home.y);
      this.group.add(body);
      this.ducks.push({ body, head, home, goal: home.clone(), panic: 0, stare: 0, wait: i, phase: i * 1.7 });
    }
  }
  /** Something loud happened at `from`. */
  startle(from: Vec, reach: number): boolean {
    let any = false;
    for (const d of this.ducks) {
      const p = d.body.position;
      const away = new THREE.Vector2(p.x - from[0], p.z - from[2]);
      if (Math.hypot(away.length(), from[1]) > reach) continue;
      if (!any) this.quack([p.x, p.y, p.z]);
      any = true;
      away.normalize().multiplyScalar(5 + Math.random() * 4);
      d.goal.set(THREE.MathUtils.clamp(p.x + away.x, -16, 20), THREE.MathUtils.clamp(p.z + away.y, -22, -3));
      d.panic = 1.6 + Math.random();
      d.stare = 0;
      d.wait = 4;
    }
    return any;
  }
  /** A shell just lay down and did nothing. The nearest duck goes to look. */
  inspect(at: Vec): void {
    const near = (d: Duck) => Math.hypot(d.body.position.x - at[0], d.body.position.z - at[2]);
    const d = this.ducks.reduce((a, b) => (near(a) < near(b) ? a : b));
    const side = Math.sign(d.body.position.x - at[0]) || 1;
    d.goal.set(at[0] + side * 0.42, at[2]);
    d.stare = 5;
    d.panic = 0;
  }
  update(dt: number, t: number): void {
    for (const d of this.ducks) {
      const p = d.body.position;
      const dx = d.goal.x - p.x;
      const dz = d.goal.y - p.z;
      const far = Math.hypot(dx, dz);
      const land = landAt(p.x, p.z);
      const dry = land > 0.02;
      d.panic = Math.max(0, d.panic - dt);
      const speed = d.panic ? 6 : d.stare ? 4 : 0.35;
      if (far > 0.05) {
        const step = Math.min(far, speed * dt);
        p.x += (dx / far) * step;
        p.z += (dz / far) * step;
        const want = Math.atan2(-dx, -dz);
        const turn = want - d.body.rotation.y;
        d.body.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 7));
      } else if (d.stare) {
        // Tilt the head one way, then the other. Say what everyone is thinking. Leave.
        d.head.rotation.z = Math.sin(d.stare * 1.6) * 0.6;
        const before = d.stare;
        d.stare = Math.max(0, d.stare - dt);
        if (before > 1.2 && d.stare <= 1.2) this.quack([p.x, p.y, p.z]);
        if (!d.stare) {
          d.goal.copy(d.home);
          d.head.rotation.z = 0;
        }
      } else if ((d.wait -= dt) < 0) {
        d.goal.set(d.home.x + (Math.random() - 0.5) * 3, d.home.y + (Math.random() - 0.5) * 3);
        d.wait = 6 + Math.random() * 8;
      }
      const hop = d.panic ? Math.abs(Math.sin(t * 13 + d.phase)) * 0.45 : 0;
      const bob = dry ? 0 : Math.sin(t * 1.7 + d.phase) * 0.018 - 0.03;
      p.y = (dry ? land + 0.06 : 0) + hop + bob;
      d.body.rotation.z = dry && far > 0.05 ? Math.sin(t * 15) * 0.22 : 0;
    }
  }
}
