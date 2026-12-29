// The workshop: bats hang on the wall, balls lie in a rack and trails are kept in jars. You take the real thing.
import * as THREE from 'three';
import { BALLS, BATS, planetRing, TAILS } from './gear';
import { BALL } from './game';
import { noise, tex } from './pieces';
import { THINGS, type Kind, type Thing } from './unlocks';

const dark = new THREE.MeshStandardMaterial({ color: '#17120f', roughness: 1, envMapIntensity: 0.1 });
export interface Slot {
  thing: Thing;
  o: THREE.Group;
  /** Where it is, and how big a target. */
  x: number;
  y: number;
  w: number;
  h: number;
  hop: number;
}
const all = (kind: Kind) => THINGS.filter((q) => q.kind === kind);

export class Workshop {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(26, 1, 1, 60);
  slots: Slot[] = [];
  private spin: THREE.Object3D[] = [];
  private halos = {} as Record<Kind, THREE.Mesh>;
  private shelves: THREE.Mesh[] = [];
  private lamp = new THREE.SpotLight('#ffcf94', 200, 40, 0.75, 0.7, 1.7);
  private cool = new THREE.PointLight('#86a8ff', 26, 30, 1.6);
  private own = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();

  constructor(env: THREE.Texture | null) {
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.3;
    this.scene.background = new THREE.Color('#0d0907');
    const cloth = (t: THREE.Texture, u: number, v: number) => {
      const c = t.clone();
      c.repeat.set(u, v);
      return c;
    };
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 32), new THREE.MeshStandardMaterial({ map: cloth(tex.boards, 7, 5.6), normalMap: cloth(tex.boardsN, 7, 5.6), color: '#7d5a40', roughness: 0.95, envMapIntensity: 0.4 }));
    wall.receiveShadow = true;
    this.scene.add(wall, new THREE.HemisphereLight('#ffe2bf', '#3a2416', 0.75), this.lamp, this.lamp.target, this.cool);
    this.lamp.castShadow = true;
    this.lamp.shadow.mapSize.set(1024, 1024);
    this.lamp.shadow.radius = 5;
    this.lamp.shadow.bias = -0.002;
    for (const kind of ['bat', 'ball', 'tail'] as const) {
      this.halos[kind] = this.halo();
      for (const thing of all(kind)) {
        const o = kind === 'bat' ? this.bat(thing.id) : kind === 'ball' ? this.ball(thing.id) : this.jar(thing.id);
        o.traverse((q) => q instanceof THREE.Mesh && this.own.set(q, q.material));
        this.scene.add(o);
        this.slots.push({ thing, o, x: 0, y: 0, w: 1, h: 1, hop: 0 });
      }
    }
    for (let i = 0; i < 4; i++) this.shelves.push(this.shelf());
  }

  /** Locked things are dark shapes. What is in use glows. */
  dress(open: (t: Thing) => boolean, wear: Record<Kind, string>) {
    for (const s of this.slots) {
      const yes = open(s.thing);
      s.o.traverse((q) => q instanceof THREE.Mesh && (q.material = yes ? this.own.get(q)! : dark));
      if (wear[s.thing.kind] !== s.thing.id) continue;
      const m = this.halos[s.thing.kind];
      m.position.set(s.x, s.y, 0.06);
      m.scale.set(s.w * 1.5, s.h * 2.1, 1);
    }
  }

  /** Lay everything out for this shape of screen. `top` and `low` are pixels kept free for words. */
  resize(w: number, h: number, top: number, low: number) {
    const tall = w / h < 1,
      W = tall ? 6.9 : 13.4,
      H = tall ? 11.7 : 7.4,
      high = Math.max((H * h) / (h - top - low), (W * h) / w);
    this.camera.aspect = w / h;
    this.camera.position.set(0, (((top - low) / h) * high) / 2, high / 2 / Math.tan((this.camera.fov * Math.PI) / 360) + 0.6);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    const put = (kind: Kind, i: number, x: number, y: number, sw: number, sh: number) => {
      const s = this.slots.filter((q) => q.thing.kind === kind)[i];
      Object.assign(s, { x, y, w: sw, h: sh });
      s.o.position.set(x, y, kind === 'bat' ? 0.45 : 0.55);
    };
    // Bats, two side by side, the last one alone
    const bats = all('bat').length,
      bx = tall ? 0 : -3.25,
      by = tall ? 5.4 : 3.05;
    for (let i = 0; i < bats; i++) put('bat', i, i === bats - 1 ? bx : bx + (i % 2 ? 1.65 : -1.65), by - Math.floor(i / 2) * (tall ? 0.82 : 0.87), 3.2, 0.78);
    // Two shelves of balls and two of jars
    const sx = tall ? 0 : 3.4,
      sy = tall ? -1.75 : 2.5,
      jy = sy - (tall ? 2.0 : 2.35);
    for (let r = 0; r < 2; r++) {
      this.shelves[r].position.set(sx, sy - r - 0.36, 0.53);
      this.shelves[r + 2].position.set(sx, jy - r * 1.22 - 0.5, 0.53);
      for (let i = 0; i < 6; i++) put('ball', r * 6 + i, sx + (i - 2.5) * 1.02, sy - r, 1.02, 0.98);
      for (let i = 0; i < 5; i++) put('tail', r * 5 + i, sx + (i - 2) * 1.2, jy - r * 1.22, 1.18, 1.18);
    }
    // One lamp above, and one low at the side for depth
    this.lamp.position.set(-1.5, H * 0.75, 8.5);
    this.lamp.target.position.set(0.3, -0.6, 0);
    this.lamp.intensity = tall ? 210 : 190;
    this.cool.position.set(W * 0.6, -H * 0.4, 5);
  }
  /** Where a thing is on screen, in pixels: its middle and its size. */
  spot(s: Slot, w: number, h: number) {
    const v = new THREE.Vector3(),
      at = (x: number, y: number) => {
        v.set(x, y, 0.5).project(this.camera);
        return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
      },
      [x0, y0] = at(s.x - s.w / 2, s.y + s.h / 2),
      [x1, y1] = at(s.x + s.w / 2, s.y - s.h / 2);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  /** It jumps when you take it. */
  take(s: Slot) {
    s.hop = 1;
  }

  private halo() {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec2 vU; void main() { vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec2 vU; void main() { float d = max(0.0, 1.0 - length(vU)); gl_FragColor = vec4(vec3(1.0, 0.5, 0.12) * d * d * 1.8, 1.0); }',
      }),
    );
    this.scene.add(m);
    return m;
  }
  private shelf() {
    const s = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.12, 1.05), new THREE.MeshStandardMaterial({ map: tex.wood, color: '#b77a4a', roughness: 0.8 }));
    s.castShadow = s.receiveShadow = true;
    this.scene.add(s);
    return s;
  }
  private bat(id: string) {
    const o = BATS[id].make(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 0.62, 0.1) })),
      peg = new THREE.MeshStandardMaterial({ color: '#c9a26a', roughness: 0.4, metalness: 0.7, envMapIntensity: 2 }),
      all = new THREE.Group();
    o.rotation.x = 0.12;
    all.add(o);
    for (const x of [-0.45, 0.45]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.75, 10).rotateX(Math.PI / 2), peg);
      p.position.set(x, -0.29, -0.1);
      p.castShadow = true;
      all.add(p);
    }
    return all;
  }
  private ball(id: string) {
    const make = BALLS[id].make,
      all = new THREE.Group(),
      m = new THREE.Mesh(new THREE.SphereGeometry(BALL * 1.45, 32, 24), make ? make() : new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.25, 0.25) })),
      cup = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.045, 10, 24).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#6d4327', roughness: 0.7 }));
    if (m.material instanceof THREE.MeshStandardMaterial) m.material.emissiveIntensity *= 0.35;
    m.rotation.set(0.25, id === 'eye' ? 0.15 : 0.5, 0);
    m.position.y = 0.04;
    if (BALLS[id].ring) {
      const r = planetRing(BALL * 1.25);
      r.position.y = 0.04;
      r.rotation.z = 0.3;
      all.add(r);
    }
    m.castShadow = true;
    cup.position.y = -0.26;
    all.add(m, cup);
    this.spin.push(m);
    return all;
  }
  private jar(id: string) {
    const all = new THREE.Group(),
      add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
        const q = new THREE.Mesh(g, m);
        q.position.set(x, y, z);
        all.add(q);
        return q;
      };
    if (id === 'light') {
      add(new THREE.SphereGeometry(0.1, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.5, 0.35) }), 0, -0.12);
      add(new THREE.ConeGeometry(0.1, 0.34, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 0.5, 0.06) }), 0, 0.07);
    } else if (id === 'bubbles')
      for (let i = 0; i < 13; i++) {
        const r = 0.045 + noise(i) * 0.055;
        add(new THREE.SphereGeometry(r, 14, 10), new THREE.MeshStandardMaterial({ color: '#bfeeff', roughness: 0.05, transparent: true, opacity: 0.6, envMapIntensity: 6, emissive: '#2b7da0' }), (noise(i + 20) - 0.5) * 0.36, -0.28 + noise(i + 40) * 0.46, (noise(i + 60) - 0.5) * 0.3);
      }
    else if (id === 'rainbow')
      ['#ff3b30', '#ff9500', '#ffd60a', '#34c759', '#0a84ff', '#af52de'].forEach((c, i) => add(new THREE.CylinderGeometry(0.25, 0.25, 0.075, 28), new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, emissive: c, emissiveIntensity: 0.35 }), 0, 0.13 - i * 0.075));
    else if (id === 'smoke')
      for (let i = 0; i < 4; i++) add(new THREE.TorusGeometry(0.12 + (i % 2) * 0.04, 0.035, 10, 24).rotateX(1.25), new THREE.MeshStandardMaterial({ color: '#d9d5e2', roughness: 1, transparent: true, opacity: 0.75, emissive: '#4a4756' }), (noise(i) - 0.5) * 0.1, -0.3 + i * 0.14);
    else if (id === 'paint')
      ['#5fe03a', '#ffd400', '#19c8ff', '#ff2f7a'].forEach((c, i) => add(new THREE.CylinderGeometry(0.27, 0.27, 0.13, 28).rotateZ((i % 2 ? 1 : -1) * 0.12), new THREE.MeshStandardMaterial({ color: c, roughness: 0.25, emissive: c, emissiveIntensity: 0.25 }), 0, -0.32 + i * 0.12));
    else if (id === 'lightning') {
      const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 1.7, 4) });
      for (let k = 0; k < 3; k++) {
        const line = new THREE.CatmullRomCurve3(Array.from({ length: 7 }, (_, i) => new THREE.Vector3((noise(i * 3 + k * 11) - 0.5) * 0.4, 0.2 - i * 0.095, (noise(i + k * 5) - 0.5) * 0.2)), false, 'catmullrom', 0);
        add(new THREE.TubeGeometry(line, 40, 0.013, 5), m);
      }
    } else {
      // A handful of what the ball will leave behind
      const { map, sheet } = TAILS[id]().bits!;
      for (let i = 0; i < 12; i++) {
        const g = new THREE.PlaneGeometry(0.24, 0.24),
          uv = g.attributes.uv;
        if (sheet) for (let k = 0; k < 4; k++) uv.setXY(k, (uv.getX(k) + (i % 2)) / 2, (uv.getY(k) + (Math.floor(i / 2) % 2)) / 2);
        const flat = id === 'leaves' ? 0 : 0.45;
        add(g, new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: flat }), (noise(i) - 0.5) * 0.34, -0.27 + noise(i + 9) * 0.4, 0.02 + noise(i + 30) * 0.2).rotation.set(noise(i + 3) - 0.5, noise(i + 5) - 0.5, id === 'notes' ? noise(i + 7) - 0.5 : noise(i + 7) * 6);
      }
    }
    const glass = add(
      new THREE.LatheGeometry([[0, -0.42], [0.27, -0.42], [0.32, -0.36], [0.32, 0.14], [0.22, 0.27], [0.22, 0.32]].map(([r, y]) => new THREE.Vector2(r, y)), 32),
      new THREE.MeshStandardMaterial({ color: '#d5ecf0', roughness: 0.04, transparent: true, opacity: 0.2, envMapIntensity: 7, depthWrite: false }),
    );
    glass.renderOrder = 2;
    const cork = add(new THREE.CylinderGeometry(0.21, 0.18, 0.18, 20), new THREE.MeshStandardMaterial({ color: '#b98a58', roughness: 0.95 }), 0, 0.37);
    cork.castShadow = true;
    return all;
  }
  draw(gl: THREE.WebGLRenderer, dt: number, still: boolean) {
    if (!still) for (const o of this.spin) o.rotation.y += dt * 0.5;
    for (const s of this.slots) {
      s.hop = Math.max(0, s.hop - dt * 2);
      const k = still ? 0 : Math.sin(s.hop * Math.PI);
      s.o.position.y = s.y + k * 0.14;
      s.o.rotation.z = k * Math.sin(s.hop * 14) * 0.1;
    }
    gl.setRenderTarget(null);
    gl.render(this.scene, this.camera);
  }
}
