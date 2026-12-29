// How the Gatehouse looks. Every stone belongs to a block and goes where it goes, so what you see is what the ball hits.
import * as THREE from 'three';
import { FLAT } from './air';
import { GATE, KEY, PULLS, type Gatehouse } from './boss';
import { iron, linkShape, noise, tex } from './pieces';
import type { Block } from './structure';

const SHACKLES = 3;
const NONE = new THREE.Matrix4().makeScale(0, 0, 0);

export class GateModel {
  group = new THREE.Group();
  private stones: { b: Block; at: THREE.Matrix4 }[] = [];
  private mesh: THREE.InstancedMesh;
  private seen = new Map<Block, string>();
  private held: { b: Block; o: THREE.Group }[] = [];
  private gate = new THREE.Group();
  private barrels: { o: THREE.Group; glow: THREE.MeshBasicMaterial; kick: number }[] = [];
  private drums: THREE.Group[] = [];
  private chains: { links: THREE.InstancedMesh; hot: THREE.MeshStandardMaterial; shackles: THREE.Group[] }[] = [];
  private shots: THREE.Mesh[] = [];
  private key: THREE.MeshStandardMaterial;
  private halo: THREE.Mesh;
  private of = (part: Block['part']) => this.blocks.filter((b) => b.part === part);
  private last = 0;

  constructor(
    private blocks: Block[],
    private boss: Gatehouse,
  ) {
    const { tower, r, foot, top, wide, rows, port, high } = GATE,
      stone = new THREE.MeshStandardMaterial({ map: tex.stone, normalMap: tex.stoneN, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 1 }),
      oak = new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color: '#a9764c', roughness: 0.8 }),
      dark = new THREE.MeshStandardMaterial({ color: '#0c0a09', roughness: 1 }),
      core = new THREE.MeshStandardMaterial({ map: tex.stone, normalMap: tex.stoneN, color: '#4a4138', roughness: 1 }),
      bronze = new THREE.MeshStandardMaterial({ color: '#b0743a', roughness: 0.34, metalness: 0.9, envMapIntensity: 2.4 }),
      cores = this.of('tower'),
      feet = this.of('foot'),
      skins = this.of('skin'),
      merlons = this.of('merlon'),
      colors: THREE.Color[] = [],
      e = new THREE.Euler();
    const lay = (b: Block, x: number, y: number, z: number, w: number, h: number, d: number, turnY = 0, turnZ = 0, tint = '#b8a88e') => {
      const k = this.stones.length,
        home = this.place(b).invert(),
        at = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(e.set(0, turnY, turnZ, 'ZYX')), new THREE.Vector3(w - 0.035, h - 0.035, d));
      this.stones.push({ b, at: home.multiply(at) });
      colors.push(new THREE.Color(tint).multiplyScalar(0.72 + noise(k * 3 + 1) * 0.42));
    };
    const part = (to: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      to.add(o);
      return o;
    };
    /** A group that goes where a block goes. */
    const on = (b: Block) => {
      const o = new THREE.Group();
      this.group.add(o);
      this.held.push({ b, o });
      return o;
    };

    const h = (top - foot) / rows;
    const ring = (cx: number, y: number, radius: number, tall: number, n: number, shift: number, owner: (dx: number) => Block, skip = (_: number) => false, tint?: string) => {
      for (let i = 0; i < n; i++) {
        const a = ((i + shift) / n) * Math.PI * 2,
          dx = Math.sin(a) * (radius - 0.2);
        if (Math.cos(a) < -0.25 || skip(i)) continue;
        lay(owner(dx), cx + dx, y, Math.cos(a) * (radius - 0.2) - 0.7, (2 * Math.PI * radius) / n, tall, 0.45, a, 0, tint);
      }
    };
    for (const t of [0, 1]) {
      const s = t ? 1 : -1,
        cx = s * tower;
      for (let i = 0; i < rows; i++)
        ring(cx, foot + (i + 0.5) * h, r, h, 14, i % 2 ? 0.5 : 0, (dx) => (Math.abs(dx) > r / 2 ? skins[t * rows * 2 + i * 2 + (dx > 0 ? 1 : 0)] : cores[t * 3 + Math.floor(i / 5)]));
      for (let i = 0; i < 3; i++) part(on(cores[t * 3 + i]), new THREE.CylinderGeometry(r * 0.56, r * 0.56, cores[0].h, 20), core, 0, 0, -0.6);
      // A ledge on top and battlements. At the foot the tower narrows to a point, like a turret built out from a wall.
      const crown = (dx: number) => merlons[t * 3 + Math.max(0, Math.min(2, Math.round(dx / 1.17) + 1))];
      ring(cx, top + 0.16, r + 0.26, 0.34, 16, 0, crown, undefined, '#978a78');
      ring(cx, top + 0.55, r + 0.26, 0.44, 16, 0.5, crown);
      ring(cx, top + 1.02, r + 0.26, 0.5, 16, 0, crown, (i) => i % 2 === 1);
      const below = () => feet[t];
      ring(cx, foot - 0.12, r + 0.14, 0.36, 14, 0.25, below, undefined, '#978a78');
      for (const [i, q] of [1.26, 1, 0.72, 0.42].entries()) ring(cx, foot - 0.46 - i * 0.32, q, 0.32, 14 - i * 2, i % 2 ? 0.5 : 0, below, undefined, '#a4937d');
      const f = on(feet[t]);
      part(f, new THREE.SphereGeometry(0.2, 16, 12), bronze, 0, -1.2, -0.7);
      part(f, new THREE.CylinderGeometry(1.05, 0.1, 1.4, 20), dark, 0, -0.3, -0.7);
      const slit = on(cores[t * 3 + 2]);
      part(slit, new THREE.BoxGeometry(0.2, 1, 0.1), dark, 0, 0, r - 0.63);
      part(slit, new THREE.BoxGeometry(0.5, 0.18, 0.2), iron, 0, -0.57, r - 0.68);

      const m = on(cores[t * 3 + 1]),
        barrel = new THREE.Group(),
        glow = new THREE.MeshBasicMaterial({ color: '#0c0a09' }),
        y = port - cores[1].y;
      part(m, new THREE.TorusGeometry(0.6, 0.14, 10, 28), iron, 0, y, 0.75);
      part(m, new THREE.CircleGeometry(0.6, 28), dark, 0, y, 0.75);
      part(barrel, new THREE.LatheGeometry([[0.34, -0.7], [0.4, -0.2], [0.36, 0.3], [0.36, 0.62], [0.46, 0.68], [0.46, 0.84], [0.31, 0.86], [0.27, 0.5]].map(([a, b]) => new THREE.Vector2(a, b)), 28), bronze);
      part(barrel, new THREE.CircleGeometry(0.29, 24).rotateX(-Math.PI / 2), glow, 0, 0.62);
      part(barrel, new THREE.TorusGeometry(0.4, 0.05, 8, 28).rotateX(Math.PI / 2), bronze, 0, 0.12);
      barrel.position.set(0, y, 0.85);
      // It points down at the bat, and a little toward the viewer
      barrel.rotation.set(0.75, 0, Math.PI - s * 0.35, 'ZXY');
      m.add(barrel);
      this.barrels.push({ o: barrel, glow, kick: 0 });
    }

    const walls = this.of('wall');
    for (const b of walls) lay(b, b.x, b.y, -0.55, b.w, b.h, 1);
    for (const b of merlons.slice(6)) lay(b, b.x, b.y, -0.5, b.w, b.h, 0.9);
    for (const b of this.of('arch')) lay(b, b.x, b.y, -0.32, b.w + 0.04, b.h + 0.06, 1.3, 0, b.a, '#a4937d');
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), stone, this.stones.length);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    colors.forEach((c, i) => this.mesh.setColorAt(i, c));
    this.group.add(this.mesh);

    // The keystone, which glows once it is all that is left
    const haze = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: FLAT,
      fragmentShader: 'varying vec2 vU; void main() { float d = max(0.0, 1.0 - length(vU * 2.0 - 1.0)); gl_FragColor = vec4(vec3(1.0, 0.34, 0.06) * d * d, 1.0); }',
    });
    this.key = new THREE.MeshStandardMaterial({ map: tex.stone, normalMap: tex.stoneN, color: '#e0c08c', roughness: 0.9, emissive: '#000000' });
    const k = on(this.of('key')[0]);
    part(k, new THREE.BoxGeometry(0.74, 0.98, 1.4), this.key, 0, 0, -0.3);
    part(k, new THREE.TorusGeometry(0.2, 0.05, 8, 24), bronze, 0, 0, 0.42);
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), haze);
    this.halo.position.z = 0.6;
    k.add(this.halo);

    // The dark passage
    const dim = new THREE.ShaderMaterial({ transparent: true, vertexShader: FLAT, fragmentShader: 'varying vec2 vU; void main() { gl_FragColor = vec4(vec3(0.004), smoothstep(0.0, 0.35, vU.y) * 0.94); }' });
    const back = part(this.group, new THREE.PlaneGeometry(wide + 1, top - foot + 0.4), dim, 0, (top + foot) / 2 - 0.4, -1.6);
    back.castShadow = false;
    back.name = 'back';

    // The gate: iron bars with points, on an oak frame. It slides behind the stones.
    const bars = 9,
      half = wide / 2 - 0.35;
    for (let i = 0; i < bars; i++) {
      const x = -half + (i / (bars - 1)) * half * 2;
      part(this.gate, new THREE.BoxGeometry(0.17, high, 0.17), iron, x);
      part(this.gate, new THREE.ConeGeometry(0.15, 0.5, 4).rotateX(Math.PI), iron, x, -high / 2 - 0.2);
    }
    for (const y of [-1.15, -0.4, 0.35]) {
      part(this.gate, new THREE.BoxGeometry(wide - 0.3, 0.15, 0.13), iron, 0, y, 0.09);
      for (let i = 0; i < bars; i++) part(this.gate, new THREE.SphereGeometry(0.075, 8, 6), bronze, -half + (i / (bars - 1)) * half * 2, y, 0.18);
    }
    part(this.gate, new THREE.BoxGeometry(wide - 0.2, 0.4, 0.4), oak, 0, high / 2 - 0.2);
    for (const x of [-GATE.chain, GATE.chain]) part(this.gate, new THREE.BoxGeometry(0.4, 0.5, 0.5), iron, x, high / 2 - 0.2);
    this.group.add(this.gate);

    const burning = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 2.3, 0.4) });
    for (const i of [1, 6]) {
      // Drums on the wall
      const d = new THREE.Group();
      part(d, new THREE.CylinderGeometry(0.32, 0.32, 0.42, 22).rotateX(Math.PI / 2), oak);
      for (const z of [-0.23, 0.23]) part(d, new THREE.CylinderGeometry(0.42, 0.42, 0.07, 22).rotateX(Math.PI / 2), iron, 0, 0, z);
      part(d, new THREE.BoxGeometry(0.62, 0.08, 0.05), bronze, 0, 0, 0.28);
      part(d, new THREE.BoxGeometry(0.08, 0.62, 0.05), bronze, 0, 0, 0.28);
      d.position.z = 0.3;
      on(walls[i]).add(d);
      this.drums.push(d);
      // The chains, with glowing shackles that go one by one
      const hot = iron.clone();
      hot.emissive = new THREE.Color();
      const links = new THREE.InstancedMesh(linkShape, hot, 30);
      links.frustumCulled = false;
      links.castShadow = true;
      this.group.add(links);
      const shackles = Array.from({ length: SHACKLES }, () => {
        const o = new THREE.Group(),
          shine = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), haze);
        shine.position.z = 0.3;
        part(o, new THREE.CylinderGeometry(0.21, 0.21, 0.15, 18), burning);
        for (const y of [-0.11, 0.11]) part(o, new THREE.CylinderGeometry(0.24, 0.24, 0.06, 18), iron, 0, y);
        o.add(shine);
        this.group.add(o);
        return o;
      });
      this.chains.push({ links, hot, shackles });
    }
    for (let i = 0; i < 4; i++) this.shots.push(part(this.group, new THREE.IcosahedronGeometry(0.34, 2), new THREE.MeshStandardMaterial({ map: tex.stone, normalMap: tex.stoneN, color: '#a89c8c', roughness: 1, emissive: '#ff5a14', emissiveIntensity: 0.22 })));
  }

  private place(b: Block, dx = 0, dy = 0) {
    return new THREE.Matrix4().makeRotationZ(b.a).setPosition(b.x + dx, b.y + dy, 0);
  }
  /** One of the cannons fired. */
  kick(x: number) {
    this.barrels[x > 0 ? 1 : 0].kick = 1;
  }

  draw(t: number, shake: (b: Block) => number) {
    const dt = Math.min(0.05, t - this.last);
    this.last = t;
    // Only stones whose block has moved need work
    const moved = new Map<Block, THREE.Matrix4 | null>();
    for (const b of this.blocks) {
      const k = b.state === 'up' ? shake(b) * 0.04 : 0,
        now = b.state === 'gone' ? '' : `${b.x} ${b.y} ${b.a} ${k && t}`;
      if (this.seen.get(b) === now) continue;
      this.seen.set(b, now);
      moved.set(b, now ? this.place(b, Math.sin(t * 71 + b.id) * k, Math.sin(t * 83 + b.id * 2) * k) : null);
    }
    if (moved.size) {
      const m = new THREE.Matrix4();
      this.stones.forEach(({ b, at }, i) => {
        const to = moved.get(b);
        if (to !== undefined) this.mesh.setMatrixAt(i, to ? m.multiplyMatrices(to, at) : NONE);
      });
      this.mesh.instanceMatrix.needsUpdate = true;
    }
    for (const { b, o } of this.held) {
      o.visible = b.state !== 'gone';
      o.position.set(b.x, b.y, 0);
      o.rotation.z = b.a;
    }
    const { boss } = this,
      g = boss.gate;
    // While it slides nothing can touch it, but it is there
    this.gate.visible = boss.stage < 2 || g.state !== 'gone';
    this.gate.position.set(g.x, g.y, g.state === 'fall' ? 0 : -1.2);
    this.gate.rotation.z = g.a;
    this.group.getObjectByName('back')!.visible = this.of('tower')[1].state === 'up';
    this.drums.forEach((d, i) => (d.rotation.z = (i ? -1 : 1) * g.y * 2.4));
    this.barrels.forEach((c, i) => {
      c.kick = Math.max(0, c.kick - dt * 3);
      const a = boss.aim[i];
      c.glow.color.setRGB(0.05 + a * a * 6 + c.kick * 8, 0.04 + a * a * 1.7 + c.kick * 4, 0.03 + c.kick * 1.4);
      c.o.scale.set(1 + a * 0.05 + c.kick * 0.1, 1 - c.kick * 0.22, 1 + a * 0.05 + c.kick * 0.1);
    });
    this.of('shot').forEach((b, i) => {
      this.shots[i].visible = b.state !== 'gone';
      this.shots[i].position.set(b.x, b.y, 0.45);
      this.shots[i].rotation.set(b.a * 0.6, 0, b.a);
    });

    const o = new THREE.Object3D();
    this.of('pull').forEach((b, i) => {
      const { links, hot, shackles } = this.chains[i],
        n = b.state === 'gone' ? 0 : Math.min(30, Math.max(1, Math.round(b.h / 0.24))),
        left = boss.hold[i] / PULLS,
        s = Math.sin(b.a),
        c = Math.cos(b.a),
        z = b.state === 'fall' ? 0 : -0.35,
        hit = b.state === 'up' ? shake(b) : 0;
      for (let j = 0; j < n; j++) {
        const k = ((j + 0.5) / n - 0.5) * b.h;
        o.position.set(b.x - s * k + Math.sin(((j + 0.5) / n) * Math.PI) * Math.sin(t * 46) * hit * 0.12, b.y + c * k, z);
        o.rotation.set(0, j % 2 ? 1.35 : 0.25, b.a, 'ZYX');
        o.scale.setScalar(1.35);
        o.updateMatrix();
        links.setMatrixAt(j, o.matrix);
      }
      links.count = n;
      links.instanceMatrix.needsUpdate = true;
      hot.emissive.setRGB(1.6, 0.36, 0.05).multiplyScalar(boss.open(i) ? (0.2 + (1 - left) * 1.1) * (0.8 + Math.sin(t * 8) * 0.2) : 0);
      shackles.forEach((q, j) => {
        q.visible = boss.open(i) && j < Math.ceil(left * SHACKLES);
        const k = ((j + 1) / (SHACKLES + 1) - 0.5) * b.h;
        q.position.set(b.x, b.y + k, z);
        q.children[q.children.length - 1].scale.setScalar(0.85 + Math.sin(t * 5 - j * 0.9) * 0.2);
      });
    });
    const open = boss.open(2),
      left = boss.hold[2] / KEY;
    this.key.emissive.setRGB(1.7, 0.42, 0.06).multiplyScalar(open ? (0.35 + (1 - left) * 1.2) * (0.8 + Math.sin(t * 7) * 0.2) : 0);
    this.halo.visible = open;
    this.halo.scale.setScalar(1 + Math.sin(t * 5) * 0.15);
  }
  dispose() {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry !== linkShape) o.geometry.dispose();
    });
    this.mesh.dispose();
    for (const { links, hot } of this.chains) {
      links.dispose();
      hot.dispose();
    }
  }
}
