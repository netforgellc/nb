// The boss of the Ice Cavern, the Frozen Organ. For now only its model: a pipe organ in a carved case, grown over with ice.
import * as THREE from 'three';
import { FLAT } from './air';
import { glowing, withGlow } from './cave';
import { noise, tex } from './pieces';

export const ORGAN = { shelf: 6.6, wide: 5.6 };
/** Pipes from left to right: where, how thick, how tall. Three towers with lower rows between them. */
export const PIPES: [x: number, r: number, tall: number][] = [
  [-4.95, 0.29, 4.7], [-4.3, 0.34, 5.6], [-3.65, 0.29, 4.7],
  [-2.95, 0.2, 2.7], [-2.5, 0.2, 3.05], [-2.05, 0.2, 3.4],
  [-1.32, 0.3, 5.2], [-0.68, 0.33, 6], [0, 0.37, 6.7], [0.68, 0.33, 6], [1.32, 0.3, 5.2],
  [2.05, 0.2, 3.4], [2.5, 0.2, 3.05], [2.95, 0.2, 2.7],
  [3.65, 0.29, 4.7], [4.3, 0.34, 5.6], [4.95, 0.29, 4.7],
];

export class OrganModel {
  group = new THREE.Group();
  private mouths: THREE.MeshBasicMaterial[] = [];
  private halos: THREE.Mesh[] = [];

  constructor() {
    const { shelf, wide } = ORGAN,
      oak = new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color: '#b07848', roughness: 0.7 }),
      dark = new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color: '#5b3a26', roughness: 0.8 }),
      gold = new THREE.MeshStandardMaterial({ color: '#d9a548', roughness: 0.32, metalness: 0.9, envMapIntensity: 2.6 }),
      tin = new THREE.MeshStandardMaterial({ color: '#d5dbe2', roughness: 0.27, metalness: 0.88, envMapIntensity: 2.5 }),
      black = new THREE.MeshStandardMaterial({ color: '#0a0b0e', roughness: 1 }),
      ice = glowing(tex.ice, tex.iceN, '#b9e2ff', '#2b8fd8', 0.9),
      part = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, to: THREE.Object3D = this.group) => {
        const o = new THREE.Mesh(g, m);
        o.position.set(x, y, z);
        o.castShadow = o.receiveShadow = true;
        to.add(o);
        return o;
      },
      box = (x: number, y: number, z: number, w: number, h: number, d: number, m: THREE.Material = oak) => {
        const g = new THREE.BoxGeometry(w, h, d),
          uv = g.attributes.uv,
          flat = w > h;
        for (let i = 0; i < uv.count; i++) {
          const [u, v] = [uv.getX(i) * w, uv.getY(i) * h];
          uv.setXY(i, (flat ? v : u) / 1.6 + noise(x), (flat ? u : v) / 2.4 + noise(y));
        }
        return part(g, m, x, y, z);
      };

    // ---------- the pipes ----------
    PIPES.forEach(([x, r, tall], i) => {
      const at = new THREE.Group(),
        tower = r > 0.25,
        foot = 0.95 + (tower ? 0.25 : 0),
        z = tower ? 0.1 + (r - 0.29) * 3 : -0.2;
      at.position.set(x, shelf + 0.3, z);
      this.group.add(at);
      part(new THREE.CylinderGeometry(r, 0.07, foot, 24), tin, 0, foot / 2, 0, at);
      part(new THREE.CylinderGeometry(r, r, tall - foot, 24, 1, true), tin, 0, foot + (tall - foot) / 2, 0, at);
      part(new THREE.CircleGeometry(r, 24).rotateX(-Math.PI / 2), black, 0, tall - 0.03, 0, at);
      part(new THREE.TorusGeometry(r, 0.025, 6, 28).rotateX(Math.PI / 2), tin, 0, tall, 0, at);
      for (const y of [foot, tall - 0.35]) part(new THREE.TorusGeometry(r + 0.004, 0.022, 6, 28).rotateX(Math.PI / 2), gold, 0, y, 0, at);
      // The mouth, with a pointed shield above it. It lights up while the pipe sounds.
      const lit = new THREE.MeshBasicMaterial({ color: '#05070a' });
      this.mouths.push(lit);
      part(new THREE.BoxGeometry(r * 1.15, 0.13, 0.06), lit, 0, foot + 0.1, r * 0.86, at);
      const lip = new THREE.Shape();
      lip.moveTo(-r * 0.6, 0);
      lip.lineTo(r * 0.6, 0);
      lip.quadraticCurveTo(r * 0.5, r * 1.5, 0, r * 2.3);
      lip.quadraticCurveTo(-r * 0.5, r * 1.5, -r * 0.6, 0);
      part(new THREE.ExtrudeGeometry(lip, { depth: 0.03, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 }), gold, 0, foot + 0.19, r * 0.9, at);
      const halo = new THREE.Mesh(
        new THREE.PlaneGeometry(2.4, 2.4),
        new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 0 } }, vertexShader: FLAT,
          fragmentShader: 'varying vec2 vU; uniform float uA; void main() { float d = max(0.0, 1.0 - length(vU * 2.0 - 1.0)); gl_FragColor = vec4(vec3(0.14, 0.55, 1.0) * d * d * uA, 1.0); }',
        }),
      );
      halo.position.set(0, foot + 0.1, 0.75);
      halo.visible = false;
      at.add(halo);
      this.halos.push(halo);
      if (i % 2 && tower) this.crust(at, ice, r, tall);
    });

    // ---------- the case ----------
    box(0, shelf, 0, wide * 2, 0.42, 1.25);
    box(0, shelf + 0.25, 0, wide * 2 + 0.24, 0.12, 1.42, gold);
    box(0, shelf - 0.25, 0, wide * 2 + 0.16, 0.1, 1.34, dark);
    // Posts between the towers, each with a turned top
    for (const x of [-5.42, -3.27, -1.72, 1.72, 3.27, 5.42]) {
      const tall = Math.abs(x) > 5 ? 4.9 : Math.abs(x) > 3 ? 4.9 : 5.4;
      box(x, shelf + 0.3 + tall / 2, -0.15, 0.2, tall, 0.62);
      box(x, shelf + 0.45, -0.1, 0.3, 0.32, 0.76, dark);
      part(new THREE.LatheGeometry([[0, 0], [0.15, 0], [0.17, 0.08], [0.07, 0.17], [0.13, 0.32], [0.11, 0.45], [0.02, 0.66], [0, 0.7]].map(([a, b]) => new THREE.Vector2(a, b)), 16), gold, x, shelf + 0.3 + tall, -0.15);
    }
    // Pierced scrolls over the low rows
    for (const s of [-1, 1]) {
      const c = new THREE.Shape();
      c.moveTo(-0.7, 0);
      c.quadraticCurveTo(-0.66, 0.75, 0, 0.62);
      c.quadraticCurveTo(0.5, 0.52, 0.7, 1.15);
      c.lineTo(0.7, 0.62);
      c.quadraticCurveTo(0.45, 0.12, 0, 0.18);
      c.quadraticCurveTo(-0.4, 0.2, -0.7, 0);
      const o = part(new THREE.ExtrudeGeometry(c, { depth: 0.14, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }), gold, s * 2.5, shelf + 3.85, -0.15);
      o.scale.x = -s;
    }
    // A dark board behind the pipes, so that nothing shines through
    const back = new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color: '#2e2019', roughness: 1 });
    for (const [x, w, h] of [[-4.35, 2, 3.9], [-2.5, 1.5, 2.4], [0, 3.4, 4.6], [2.5, 1.5, 2.4], [4.35, 2, 3.9]]) box(x, shelf + 0.3 + h / 2, -0.62, w, h, 0.1, back);

    // ---------- the desk ----------
    box(0, shelf - 1, -0.1, 3.7, 1.5, 0.9, dark);
    for (const x of [-1.8, 1.8]) box(x, shelf - 1, 0.05, 0.24, 1.6, 1.15);
    box(0, shelf - 1.8, 0, 4, 0.18, 1.3);
    // Two rows of keys, and knobs beside them
    for (const [row, y, z] of [[0, shelf - 1.32, 0.72], [1, shelf - 1, 0.55]]) {
      box(0, y - 0.09, z - 0.1, 2.3, 0.09, 0.5);
      const keys = new THREE.InstancedMesh(new THREE.BoxGeometry(0.094, 0.07, 0.42), new THREE.MeshStandardMaterial({ color: '#efe6d2', roughness: 0.4 }), 21),
        m = new THREE.Matrix4();
      for (let i = 0; i < 21; i++) keys.setMatrixAt(i, m.makeRotationX(0.42).setPosition((i - 10) * 0.105, y, z));
      this.group.add(keys);
      for (let i = 0; i < 20; i++) if (![2, 6].includes((i + row) % 7)) part(new THREE.BoxGeometry(0.055, 0.07, 0.25), black, (i - 9.5) * 0.105, y + 0.07, z - 0.06).rotation.x = 0.42;
    }
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) part(new THREE.CylinderGeometry(0.07, 0.05, 0.12, 12).rotateX(Math.PI / 2), i % 2 ? gold : tin, s * (1.33 + (i % 2) * 0.2), shelf - 0.75 - Math.floor(i / 2) * 0.24, 0.4);

    // ---------- the ice ----------
    // It climbs up from the shelf, lies on the ledge, and hangs down in rows of icicles
    const lump = (x: number, y: number, z: number, sx: number, sy: number, sz: number, k: number) => {
      const g = new THREE.IcosahedronGeometry(1, 3),
        p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const q = 0.86 + 0.16 * Math.sin(p.getX(i) * 4 + k) * Math.cos(p.getY(i) * 5 + k * 2) + 0.07 * Math.sin(p.getZ(i) * 9 + p.getX(i) * 7 + k);
        p.setXYZ(i, p.getX(i) * q, p.getY(i) * q, p.getZ(i) * q);
      }
      g.computeVertexNormals();
      const o = part(withGlow(g, (_, b) => 0.3 - b * 0.16), ice, x, y, z);
      o.scale.set(sx, sy, sz);
    };
    for (let i = 0; i < 15; i++) {
      const x = -5.3 + i * 0.757,
        near = Math.min(...[-5.4, -3.3, -1.8, 1.8, 3.3, 5.4].map((q) => Math.abs(q - x)));
      lump(x, shelf + 0.3, 0.34, 0.52, 0.18 + noise(i) * 0.14 + (near < 0.45 ? 0.36 : 0), 0.36, i * 1.7);
    }
    for (const [x, y, s] of [[-5.5, shelf + 2.2, 0.36], [-5.52, shelf + 1.3, 0.46], [5.52, shelf + 1.5, 0.5], [5.5, shelf + 2.9, 0.34], [1.9, shelf - 1.5, 0.42], [-1.95, shelf - 1.7, 0.36]]) lump(x, y, 0.05, s * 0.7, s * 1.5, s, x + y);
    const cone = new THREE.ConeGeometry(1, 1, 7, 8),
      p = cone.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const down = p.getY(i) + 0.5,
        q = 1 + Math.sin(down * 24) * 0.1;
      p.setXYZ(i, p.getX(i) * q, -down, p.getZ(i) * q);
    }
    cone.index!.array.reverse();
    cone.computeVertexNormals();
    withGlow(cone, (_, y) => 0.25 - y * 0.35);
    const spots = Array.from({ length: 46 }, (_, i) => {
      const x = -5.65 + i * 0.251,
        desk = Math.abs(x) < 2.05;
      return [x + noise(i) * 0.12, desk ? shelf - 1.86 : shelf - 0.26, 0.1 + noise(i + 9) * 0.5, (desk ? 0.25 : 0.4) + noise(i + 30) ** 2 * (desk ? 0.7 : 1.35)];
    });
    const drops = new THREE.InstancedMesh(cone, ice, spots.length),
      o = new THREE.Object3D();
    spots.forEach(([x, y, z, long], i) => {
      o.position.set(x, y, z);
      o.scale.set(0.07 + long * 0.075, long, 0.07 + long * 0.075);
      o.rotation.y = i;
      o.updateMatrix();
      drops.setMatrixAt(i, o.matrix);
    });
    drops.castShadow = true;
    this.group.add(drops);
  }

  /** Ice that has grown up a pipe, and a cap of snow on its top. */
  private crust(at: THREE.Group, m: THREE.Material, r: number, tall: number) {
    const long = tall * 0.42,
      g = new THREE.CylinderGeometry(r * 1.07, r * 1.35, long, 22, 14, true),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i)),
        up = p.getY(i) / long + 0.5;
      // A ragged upper edge
      p.setY(i, p.getY(i) - up ** 3 * (0.5 + 0.5 * Math.sin(a * 5 + r * 40)) * long * 0.45);
      const k = 1 + 0.06 * Math.sin(a * 7 + up * 9);
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    withGlow(g, (_, y) => 0.22 - (y / long) * 0.14);
    const o = new THREE.Mesh(g, m);
    o.position.y = 1.35 + r + long / 2;
    o.castShadow = true;
    at.add(o);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(r * 1.14, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#b5cbe4', roughness: 0.95 }));
    cap.scale.y = 0.55;
    cap.position.y = tall - 0.02;
    cap.castShadow = true;
    at.add(cap);
  }

  /** How loud each pipe sounds, 0 to 1. */
  sing(f: (i: number) => number) {
    this.mouths.forEach((m, i) => {
      const a = f(i),
        h = this.halos[i];
      m.color.setRGB(0.02 + a * 0.9, 0.03 + a * 3, 0.04 + a * 6);
      h.visible = a > 0.01;
      ((h.material as THREE.ShaderMaterial).uniforms.uA as { value: number }).value = a;
    });
  }
}
