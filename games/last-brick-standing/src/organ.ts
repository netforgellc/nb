// How the Frozen Organ looks: a pipe organ in a carved case, grown over with ice. Every part goes where its block goes.
import * as THREE from 'three';
import { FLAT } from './air';
import { CRACKS, groupOf, ORGAN, PIPES, STILES, type Organ } from './boss';
import { glowing, withGlow } from './cave';
import { noise, tex } from './pieces';
import type { Block } from './structure';

export class OrganModel {
  group = new THREE.Group();
  private mouths: THREE.MeshBasicMaterial[] = [];
  private halos: THREE.Mesh[] = [];
  private held: { b: Block; o: THREE.Group }[] = [];
  private tins: THREE.MeshStandardMaterial[];
  private drops: THREE.Mesh[] = [];
  private of = (part: Block['part']) => this.blocks.filter((b) => b.part === part);

  constructor(
    private blocks: Block[],
    private boss: Organ,
  ) {
    /** A group that goes where a block goes. Inside it, places are the ones on the whole, standing organ. */
    const on = (b: Block) => {
      const o = new THREE.Group(),
        inner = new THREE.Group();
      inner.position.set(-b.x, -b.y, 0);
      inner.rotation.z = 0;
      const turn = new THREE.Group();
      turn.rotation.z = -b.a;
      turn.add(inner);
      o.add(turn);
      this.group.add(o);
      this.held.push({ b, o });
      return inner;
    };
    const chests = this.of('chest').map(on),
      stiles = this.of('stile').map(on),
      pipes = this.of('pipe').map(on),
      chest = chests[0],
      desk = new THREE.Group();
    // The desk stands further back: the ball flies past in front of it
    desk.position.z = -1.35;
    chest.add(desk);
    const { shelf, wide } = ORGAN,
      oak = new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color: '#b07848', roughness: 0.7 }),
      dark = new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color: '#5b3a26', roughness: 0.8 }),
      gold = new THREE.MeshStandardMaterial({ color: '#d9a548', roughness: 0.32, metalness: 0.9, envMapIntensity: 2.6 }),
      tin = new THREE.MeshStandardMaterial({ color: '#d5dbe2', roughness: 0.27, metalness: 0.88, envMapIntensity: 2.5 }),
      tins = [0, 1, 2].map(() => tin.clone()),
      black = new THREE.MeshStandardMaterial({ color: '#0a0b0e', roughness: 1 }),
      ice = glowing(tex.ice, tex.iceN, '#b9e2ff', '#2b8fd8', 0.9),
      part = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, to: THREE.Object3D = chest) => {
        const o = new THREE.Mesh(g, m);
        o.position.set(x, y, z);
        o.castShadow = o.receiveShadow = true;
        to.add(o);
        return o;
      },
      box = (x: number, y: number, z: number, w: number, h: number, d: number, m: THREE.Material = oak, to: THREE.Object3D = chest) => {
        const g = new THREE.BoxGeometry(w, h, d),
          uv = g.attributes.uv,
          flat = w > h;
        for (let i = 0; i < uv.count; i++) {
          const [u, v] = [uv.getX(i) * w, uv.getY(i) * h];
          uv.setXY(i, (flat ? v : u) / 1.6 + noise(x), (flat ? u : v) / 2.4 + noise(y));
        }
        return part(g, m, x, y, z, to);
      };
    this.tins = tins;

    // ---------- the pipes ----------
    PIPES.forEach(([x, r, tall], i) => {
      const at = new THREE.Group(),
        tower = r > 0.25,
        foot = 0.95 + (tower ? 0.25 : 0),
        z = tower ? 0.1 + (r - 0.29) * 3 : -0.2;
      at.position.set(x, shelf + 0.3, z);
      pipes[i].add(at);
      const tin = tins[groupOf(i)];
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
    // The boards under it slope up to the sides
    for (const [i, b] of this.of('chest').slice(1).entries()) {
      const o = new THREE.Group();
      o.position.set(b.x, b.y, 0);
      o.rotation.z = b.a;
      chests[i + 1].add(o);
      box(0, 0, 0, b.w, b.h, 1.15, oak, o);
      box(0, -b.h / 2 + 0.03, 0, b.w + 0.03, 0.07, 1.24, gold, o);
    }
    // Posts between the towers, each with a turned top
    STILES.forEach(([x, tall], i) => {
      const to = stiles[i];
      box(x, shelf + 0.3 + tall / 2, -0.15, 0.2, tall, 0.62, oak, to);
      box(x, shelf + 0.45, -0.1, 0.3, 0.32, 0.76, dark, to);
      part(new THREE.LatheGeometry([[0, 0], [0.15, 0], [0.17, 0.08], [0.07, 0.17], [0.13, 0.32], [0.11, 0.45], [0.02, 0.66], [0, 0.7]].map(([a, b]) => new THREE.Vector2(a, b)), 16), gold, x, shelf + 0.3 + tall, -0.15, to);
    });
    // Pierced scrolls over the low rows
    for (const s of [-1, 1]) {
      const c = new THREE.Shape();
      c.moveTo(-0.7, 0);
      c.quadraticCurveTo(-0.66, 0.75, 0, 0.62);
      c.quadraticCurveTo(0.5, 0.52, 0.7, 1.15);
      c.lineTo(0.7, 0.62);
      c.quadraticCurveTo(0.45, 0.12, 0, 0.18);
      c.quadraticCurveTo(-0.4, 0.2, -0.7, 0);
      const o = part(new THREE.ExtrudeGeometry(c, { depth: 0.14, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }), gold, s * 2.5, shelf + 3.85, -0.15, stiles[s < 0 ? 1 : 4]);
      o.scale.x = -s;
    }
    // A dark board behind the pipes, so that nothing shines through
    const back = new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color: '#2e2019', roughness: 1 });
    for (const [x, w, h, i] of [[-4.35, 2, 3.9, 0], [-2.5, 1.5, 2.4, 1], [0, 3.4, 4.6, 2], [2.5, 1.5, 2.4, 4], [4.35, 2, 3.9, 5]]) box(x, shelf + 0.3 + h / 2, -0.62, w, h, 0.1, back, stiles[i]);

    // ---------- the desk ----------
    box(0, shelf - 1, -0.1, 3.7, 1.5, 0.9, dark, desk);
    for (const x of [-1.8, 1.8]) box(x, shelf - 1, 0.05, 0.24, 1.6, 1.15, oak, desk);
    box(0, shelf - 1.8, 0, 4, 0.18, 1.3, oak, desk);
    // Two rows of keys, and knobs beside them
    for (const [row, y, z] of [[0, shelf - 1.32, 0.72], [1, shelf - 1, 0.55]]) {
      box(0, y - 0.09, z - 0.1, 2.3, 0.09, 0.5, oak, desk);
      const keys = new THREE.InstancedMesh(new THREE.BoxGeometry(0.094, 0.07, 0.42), new THREE.MeshStandardMaterial({ color: '#efe6d2', roughness: 0.4 }), 21),
        m = new THREE.Matrix4();
      for (let i = 0; i < 21; i++) keys.setMatrixAt(i, m.makeRotationX(0.42).setPosition((i - 10) * 0.105, y, z));
      desk.add(keys);
      for (let i = 0; i < 20; i++) if (![2, 6].includes((i + row) % 7)) part(new THREE.BoxGeometry(0.055, 0.07, 0.25), black, (i - 9.5) * 0.105, y + 0.07, z - 0.06, desk).rotation.x = 0.42;
    }
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) part(new THREE.CylinderGeometry(0.07, 0.05, 0.12, 12).rotateX(Math.PI / 2), i % 2 ? gold : tin, s * (1.33 + (i % 2) * 0.2), shelf - 0.75 - Math.floor(i / 2) * 0.24, 0.4, desk);

    // ---------- the ice ----------
    // It climbs up from the shelf, lies on the ledge, and hangs down in rows of icicles
    const lump = (x: number, y: number, z: number, sx: number, sy: number, sz: number, k: number, to: THREE.Object3D = chest) => {
      const g = new THREE.IcosahedronGeometry(1, 3),
        p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const q = 0.86 + 0.16 * Math.sin(p.getX(i) * 4 + k) * Math.cos(p.getY(i) * 5 + k * 2) + 0.07 * Math.sin(p.getZ(i) * 9 + p.getX(i) * 7 + k);
        p.setXYZ(i, p.getX(i) * q, p.getY(i) * q, p.getZ(i) * q);
      }
      g.computeVertexNormals();
      const o = part(withGlow(g, (_, b) => 0.3 - b * 0.16), ice, x, y, z, to);
      o.scale.set(sx, sy, sz);
    };
    for (let i = 0; i < 15; i++) {
      const x = -5.3 + i * 0.757,
        near = Math.min(...[-5.4, -3.3, -1.8, 1.8, 3.3, 5.4].map((q) => Math.abs(q - x)));
      lump(x, shelf + 0.3, 0.34, 0.52, 0.18 + noise(i) * 0.14 + (near < 0.45 ? 0.36 : 0), 0.36, i * 1.7);
    }
    for (const [x, y, s] of [[-5.5, shelf + 2.2, 0.36], [-5.52, shelf + 1.3, 0.46], [5.52, shelf + 1.5, 0.5], [5.5, shelf + 2.9, 0.34], [1.9, shelf - 1.5, 0.42], [-1.95, shelf - 1.7, 0.36]]) lump(x, y, 0.05, s * 0.7, s * 1.5, s, x + y, y < shelf ? desk : stiles[x < 0 ? 0 : 5]);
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
      // Behind the ball, which flies past in front
      return [x + noise(i) * 0.12, desk ? shelf - 1.86 : shelf - 0.45 + (Math.abs(x) - 2.75) * 0.13, desk ? -1.2 : -0.36 - noise(i + 9) * 0.2, (desk ? 0.25 : 0.4) + noise(i + 30) ** 2 * (desk ? 0.7 : 1.35)];
    });
    const rows = new THREE.InstancedMesh(cone, ice, spots.length),
      o = new THREE.Object3D();
    spots.forEach(([x, y, z, long], i) => {
      o.position.set(x, y, z);
      o.scale.set(0.07 + long * 0.075, long, 0.07 + long * 0.075);
      o.rotation.y = i;
      o.updateMatrix();
      rows.setMatrixAt(i, o.matrix);
    });
    rows.castShadow = true;
    chest.add(rows);
    // The ones that come loose are brighter, because you have to dodge them
    const bright = glowing(tex.ice, tex.iceN, '#e6f6ff', '#58c4ff', 1);
    for (let i = 0; i < 4; i++) {
      const d = part(cone, bright, 0, 0, 0, this.group);
      d.scale.set(0.27, 1.3, 0.27);
      this.drops.push(d);
    }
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

  draw(t: number, shake: (b: Block) => number) {
    for (const { b, o } of this.held) {
      o.visible = b.state !== 'gone';
      const k = b.state === 'up' ? shake(b) * 0.05 : 0;
      o.position.set(b.x + Math.sin(t * 71 + b.id) * k, b.y, 0);
      o.rotation.z = b.a;
    }
    this.of('icicle').forEach((b, i) => {
      const d = this.drops[i];
      d.visible = b.state !== 'gone';
      d.position.set(b.x - Math.sin(b.a) * 0.55, b.y + Math.cos(b.a) * 0.55, 0);
      d.rotation.z = b.a;
    });
    // The group that plays glows, and a pipe that sounds glows brightest. Cracked pipes keep some of the light.
    const { boss } = this;
    this.tins.forEach((m, g) => {
      const hurt = 1 - boss.hold[g] / CRACKS,
        a = hurt * 0.3 + (boss.group === g ? 0.2 + 0.07 * Math.sin(t * 6) + hurt * 0.35 : 0);
      m.emissive.setRGB(0.1 * a, 0.5 * a, 1.1 * a);
    });
    this.mouths.forEach((m, i) => {
      const a = Math.max(boss.loud[i], boss.open(i) ? 0.3 + 0.08 * Math.sin(t * 6) : 0),
        h = this.halos[i];
      m.color.setRGB(0.02 + a * 0.9, 0.03 + a * 3, 0.04 + a * 6);
      h.visible = a > 0.01;
      ((h.material as THREE.ShaderMaterial).uniforms.uA as { value: number }).value = a;
    });
  }
  dispose() {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    this.tins.forEach((m) => m.dispose());
  }
}
