// The workshop: bats hang on the wall, balls lie in a rack and trails are kept in jars. You take the real thing.
import * as THREE from 'three';
import { BALLS, BATS, TAILS } from './gear';
import { BALL } from './game';
import { noise, tex } from './pieces';

export type Slot = { kind: 'bat' | 'ball' | 'tail'; id?: string; at: THREE.Vector3; w: number; h: number };
const COUNT = { bat: 15, ball: 12, tail: 10 };
const dark = new THREE.MeshStandardMaterial({ color: '#17120f', roughness: 1, envMapIntensity: 0.1 });

export class Workshop {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(26, 1, 1, 60);
  slots: Slot[] = [];
  private spin: THREE.Object3D[] = [];
  private things = new THREE.Group();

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
    this.scene.add(wall, new THREE.HemisphereLight('#ffe2bf', '#3a2416', 0.75), this.things);
  }

  /** Lay everything out for this shape of screen. */
  resize(w: number, h: number, have: (kind: Slot['kind'], id: string) => boolean = () => true, on = { bat: 'steel', ball: 'ember', tail: 'light' }) {
    const tall = w / h < 1,
      W = tall ? 6.9 : 13.4,
      H = tall ? 12 : 7.8;
    this.things.clear();
    this.slots = [];
    this.spin = [];
    this.camera.aspect = w / h;
    const far = Math.max(H, W / this.camera.aspect) / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
    this.camera.position.set(0, 0, far + 0.6);
    this.camera.updateProjectionMatrix();
    const ids = { bat: Object.keys(BATS), ball: Object.keys(BALLS), tail: Object.keys(TAILS) };
    const spot = (kind: Slot['kind'], i: number, x: number, y: number, sw: number, sh: number) => {
      const id = ids[kind][i];
      this.slots.push({ kind, id, at: new THREE.Vector3(x, y, 0.5), w: sw, h: sh });
      const o = kind === 'bat' ? this.bat(id) : kind === 'ball' ? this.ball(id) : this.jar(id);
      if (!id || !have(kind, id)) o.traverse((q) => q instanceof THREE.Mesh && (q.material = dark));
      o.position.set(x, y, kind === 'bat' ? 0.45 : 0.55);
      this.things.add(o);
      if (id && on[kind] === id) this.halo(x, y, sw, sh);
    };
    // Bats, two side by side
    const bx = tall ? 0 : -3.25,
      by = tall ? 5.05 : 2.98;
    for (let i = 0; i < COUNT.bat; i++) {
      const last = i === COUNT.bat - 1;
      spot('bat', i, last ? bx : bx + (i % 2 ? 1.65 : -1.65), by - Math.floor(i / 2) * (tall ? 0.8 : 0.85), 3.2, 0.7);
    }
    // Two shelves of balls and two of jars
    const sx = tall ? 0 : 3.4,
      sy = tall ? -1.95 : 2.35;
    for (let r = 0; r < 2; r++) {
      this.shelf(sx, sy - r * 1.0 - 0.36, 6.2);
      for (let i = 0; i < 6; i++) spot('ball', r * 6 + i, sx + (i - 2.5) * 1.02, sy - r * 1.0, 0.95, 0.9);
    }
    const jy = sy - (tall ? 2.0 : 2.35);
    for (let r = 0; r < 2; r++) {
      this.shelf(sx, jy - r * 1.22 - 0.5, 6.2);
      for (let i = 0; i < 5; i++) spot('tail', r * 5 + i, sx + (i - 2) * 1.2, jy - r * 1.22, 1.1, 1.1);
    }
    // One lamp above, and one low at the side for depth
    const lamp = new THREE.SpotLight('#ffcf94', tall ? 210 : 190, 40, 0.75, 0.7, 1.7);
    lamp.position.set(-1.5, H * 0.75, 8.5);
    lamp.target.position.set(0.3, -0.6, 0);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(1024, 1024);
    lamp.shadow.radius = 5;
    lamp.shadow.bias = -0.002;
    const cool = new THREE.PointLight('#86a8ff', 26, 30, 1.6);
    cool.position.set(W * 0.6, -H * 0.4, 5);
    this.things.add(lamp, lamp.target, cool);
  }
  private halo(x: number, y: number, w: number, h: number) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 1.5, h * 2.1),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec2 vU; void main() { vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec2 vU; void main() { float d = max(0.0, 1.0 - length(vU)); gl_FragColor = vec4(vec3(1.0, 0.5, 0.12) * d * d * 1.5, 1.0); }',
      }),
    );
    m.position.set(x, y, 0.06);
    this.things.add(m);
  }
  private shelf(x: number, y: number, w: number) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 1.05), new THREE.MeshStandardMaterial({ map: tex.wood, color: '#b77a4a', roughness: 0.8 }));
    s.position.set(x, y, 0.53);
    s.castShadow = s.receiveShadow = true;
    this.things.add(s);
  }
  private bat(id = 'steel') {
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
  private ball(id = 'ember') {
    const make = BALLS[id].make,
      all = new THREE.Group(),
      m = new THREE.Mesh(new THREE.SphereGeometry(BALL * 1.45, 32, 24), make ? make() : new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.25, 0.25) })),
      cup = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.045, 10, 24).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#6d4327', roughness: 0.7 }));
    if (m.material instanceof THREE.MeshStandardMaterial) m.material.emissiveIntensity *= 0.35;
    m.rotation.set(0.25, id === 'eye' ? 0.15 : 0.5, 0);
    m.position.y = 0.04;
    m.castShadow = true;
    cup.position.y = -0.26;
    all.add(m, cup);
    this.spin.push(m);
    return all;
  }
  private jar(id?: string) {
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
    else if (id === 'leaves') {
      const map = TAILS.leaves().bits!.map;
      for (let i = 0; i < 12; i++) {
        const g = new THREE.PlaneGeometry(0.24, 0.24),
          uv = g.attributes.uv;
        for (let k = 0; k < 4; k++) uv.setXY(k, (uv.getX(k) + (i % 2)) / 2, (uv.getY(k) + (Math.floor(i / 2) % 2)) / 2);
        add(g, new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 }), (noise(i) - 0.5) * 0.3, -0.27 + noise(i + 9) * 0.36, 0.02 + noise(i + 30) * 0.2).rotation.set(noise(i + 3) - 0.5, noise(i + 5) - 0.5, noise(i + 7) * 6);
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
  draw(gl: THREE.WebGLRenderer, t: number) {
    this.spin.forEach((o, i) => (o.rotation.y += Math.sin(t * 0.7 + i) * 0.002));
    gl.render(this.scene, this.camera);
  }
}
