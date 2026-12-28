// How the Blast Furnace looks: a banded brick stack on two arms, with a hammer over each. Every part goes where its block goes.
import * as THREE from 'three';
import { FLAT } from './air';
import { COLLAR, FURNACE, girth as radius, LINKS, SLICES, type Furnace } from './boss';
import { iron, linkShape, noise, tex } from './pieces';
import type { Block } from './structure';
import { cloth, melt } from './works';

const SHACKLES = 3;

export class FurnaceModel {
  group = new THREE.Group();
  private time = { value: 0 };
  private glow: THREE.MeshStandardMaterial;
  private streams: THREE.Mesh[] = [];
  private flame: THREE.ShaderMaterial;
  private light = new THREE.PointLight('#ff7a2a', 20, 8, 1.6);
  private held: { b: Block; o: THREE.Group }[] = [];
  private chains: { links: THREE.InstancedMesh; hot: THREE.MeshStandardMaterial; shackles: THREE.Group[] }[] = [];
  private collar = new THREE.MeshStandardMaterial({ map: tex.rust, normalMap: tex.rustN, color: '#b9a58e', roughness: 0.55, metalness: 0.5, emissive: '#000000' });
  private halo: THREE.Mesh;
  private lips: THREE.MeshBasicMaterial[] = [];
  private of = (part: Block['part']) => this.blocks.filter((b) => b.part === part);

  constructor(
    private blocks: Block[],
    private boss: Furnace,
  ) {
    /** A group that goes where a block goes. Inside it, places are the ones on the whole, standing furnace. */
    const on = (b: Block) => {
      const o = new THREE.Group(),
        turn = new THREE.Group(),
        inner = new THREE.Group();
      inner.position.set(-b.x, -b.y, 0);
      turn.rotation.z = -b.a;
      turn.add(inner);
      o.add(turn);
      this.group.add(o);
      this.held.push({ b, o });
      return inner;
    };
    const slices = this.of('slice').map(on),
      [hood] = this.of('hood').map(on),
      [neck] = this.of('collar').map(on),
      spouts = this.of('spout').map(on),
      arms = this.of('arm').map(on),
      knees = this.of('knee').map(on),
      mauls = this.of('maul').map(on),
      /** The slice at this height. */
      at_ = (y: number) => slices[Math.max(0, SLICES.findIndex(([, to]) => y < to + 0.001))] ?? slices[slices.length - 1];
    const { foot, top, arm, reach } = FURNACE,
      brick = new THREE.MeshStandardMaterial({ map: cloth(tex.brick, 4, 1), normalMap: cloth(tex.brickN, 4, 1), color: '#e8a884', roughness: 1 }),
      plate = new THREE.MeshStandardMaterial({ map: tex.rust, normalMap: tex.rustN, color: '#a59c98', roughness: 0.65, metalness: 0.5, envMapIntensity: 1.5 }),
      dark = new THREE.MeshStandardMaterial({ map: tex.rust, normalMap: tex.rustN, color: '#5a5250', roughness: 0.8, metalness: 0.45 }),
      brass = new THREE.MeshStandardMaterial({ color: '#c98f45', roughness: 0.32, metalness: 0.9, envMapIntensity: 2.4 }),
      bolts: { v: THREE.Vector3; to: THREE.Object3D }[] = [];
    this.glow = new THREE.MeshStandardMaterial({ color: '#1a0d08', emissive: new THREE.Color(3.2, 1.05, 0.18), roughness: 1 });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, to: THREE.Object3D = this.group) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      to.add(o);
      return o;
    };
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, m: THREE.Material = plate, to: THREE.Object3D = this.group) => {
      const g = new THREE.BoxGeometry(w, h, d),
        p = g.attributes.position,
        n = g.attributes.normal,
        uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const [a, b, c] = [p.getX(i), p.getY(i), p.getZ(i)],
          [u, v] = Math.abs(n.getZ(i)) > 0.5 ? [a, b] : Math.abs(n.getX(i)) > 0.5 ? [c, b] : [a, c];
        uv.setXY(i, u / 2.2 + noise(x + y), v / 2.2 + noise(y * 3 + x));
      }
      return add(g, m, x, y, z, to);
    };
    const Z = -0.9; // the stack is round, and its front is a little ahead of the blocks

    // ---------- the stack ----------
    SLICES.forEach(([from, to], k) => {
      const fine: THREE.Vector2[] = [new THREE.Vector2(0, from)];
      for (let i = 0; i <= 6; i++) fine.push(new THREE.Vector2(radius(from + ((to - from) * i) / 6), from + ((to - from) * i) / 6));
      fine.push(new THREE.Vector2(0, to));
      const body = new THREE.LatheGeometry(fine, 48),
        uv = body.attributes.uv,
        at = body.attributes.position;
      for (let i = 0; i < uv.count; i++) uv.setY(i, at.getY(i) / 3.4);
      add(body, brick, 0, 0, Z, slices[k]);
    });
    // Iron hoops with bolted ends, closer together where the heat is
    for (const y of [5.62, 6.3, 6.95, 7.65, 8.25, 9, 9.85, 10.75, 11.65, 12.36]) {
      const r = radius(y) + 0.03;
      const hoop = add(new THREE.CylinderGeometry(r + 0.04, r + 0.04, 0.17, 56, 1, true), plate, 0, y, Z, at_(y));
      hoop.material = plate;
      for (let k = -3; k <= 3; k++) bolts.push({ v: new THREE.Vector3(Math.sin(k * 0.38) * (r + 0.06), y, Z + Math.cos(k * 0.38) * (r + 0.06)), to: at_(y) });
    }
    // Upright straps
    for (const a of [-1.05, 1.05]) for (let i = 0; i < 12; i++) {
      const y = foot + 0.3 + i * 0.58,
        r = radius(y) + 0.05,
        next = radius(y + 0.58) + 0.05,
        s = add(new THREE.BoxGeometry(0.24, 0.62, 0.07), plate, Math.sin(a) * r, y, Z + Math.cos(a) * r, at_(y));
      s.rotation.set(-Math.atan2(next - r, 0.58) * -1, a, 0, 'YXZ');
    }

    // ---------- the hearth ----------
    // A round-topped tap hole with a stone surround, and the metal behind it
    const hole = new THREE.Shape();
    hole.moveTo(-0.46, 0);
    hole.lineTo(0.46, 0);
    hole.lineTo(0.46, 0.5);
    hole.absarc(0, 0.5, 0.46, 0, Math.PI);
    hole.lineTo(-0.46, 0);
    const rim = new THREE.Shape();
    rim.moveTo(-0.78, -0.1);
    rim.lineTo(0.78, -0.1);
    rim.lineTo(0.78, 0.5);
    rim.absarc(0, 0.5, 0.78, 0, Math.PI);
    rim.lineTo(-0.78, -0.1);
    rim.holes.push(hole);
    add(new THREE.ExtrudeGeometry(rim, { depth: 0.4, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2, curveSegments: 18 }), dark, 0, foot + 0.32, Z + 1.35, slices[0]);
    const inside = add(new THREE.ShapeGeometry(hole, 18), melt(this.time, 0.35, [3, 3]), 0, foot + 0.32, Z + 1.7, slices[0]);
    inside.castShadow = false;
    for (let k = 0; k < 7; k++) bolts.push({ v: new THREE.Vector3(Math.cos((k / 6) * Math.PI) * 0.63, foot + 0.82 + Math.sin((k / 6) * Math.PI) * 0.63, Z + 1.8), to: slices[0] });
    // Two spouts that throw metal to the sides
    for (const [i, s] of [-1, 1].entries()) {
      const trough = add(new THREE.CylinderGeometry(0.34, 0.3, 1.5, 18, 1, true, Math.PI * 0.5, Math.PI), plate, s * 2.05, foot + 0.72, 0.15, spouts[i]);
      trough.rotation.set(0, 0, s * (Math.PI / 2 - 0.42), 'ZYX');
      const run = add(new THREE.PlaneGeometry(1.45, 0.42, 1, 1), melt(this.time, 0, [6, 2]), s * 2.05, foot + 0.72, 0.28, spouts[i]);
      run.rotation.set(-0.7, 0, -s * 0.42, 'ZXY');
      run.castShadow = false;
      // Its lip glows before it pours
      const lip = new THREE.MeshBasicMaterial({ color: '#120805' });
      this.lips.push(lip);
      add(new THREE.SphereGeometry(0.2, 16, 12), lip, s * 2.7, foot + 0.42, 0.2, spouts[i]).castShadow = false;
      // The stream, drawn only while it pours
      const stream = add(new THREE.CylinderGeometry(1, 1, 1, 10, 22, true), melt(this.time, 5, [2, 8], 1.1));
      stream.castShadow = stream.receiveShadow = stream.visible = stream.frustumCulled = false;
      this.streams.push(stream);
    }

    // ---------- the ring of air pipes ----------
    const ry = 9.35;
    add(new THREE.TorusGeometry(2.72, 0.27, 16, 60).rotateX(Math.PI / 2), dark, 0, ry, Z, at_(ry));
    for (let k = -3; k <= 3; k++) {
      const a = k * 0.48,
        [x, z] = [Math.sin(a), Math.cos(a)];
      add(new THREE.TorusGeometry(0.29, 0.05, 8, 18), iron, x * 2.72, ry, Z + z * 2.72, at_(ry)).rotation.y = a + Math.PI / 2;
      if (k % 2 === 0) continue;
      // Each nozzle bends down and in, to a sight glass that shows the fire
      const curve = new THREE.CatmullRomCurve3([[2.72, ry - 0.2], [2.78, ry - 0.75], [2.6, ry - 1.1], [2.1, ry - 1.35]].map(([r, y]) => new THREE.Vector3(x * r, y, Z + z * r)));
      add(new THREE.TubeGeometry(curve, 18, 0.13, 10), brass, 0, 0, 0, at_(ry));
      const eye = add(new THREE.CircleGeometry(0.15, 18), this.glow, x * 2.74, ry - 0.98, Z + z * 2.74 + 0.05, at_(ry));
      eye.rotation.y = a;
      add(new THREE.TorusGeometry(0.17, 0.04, 8, 20), brass, x * 2.75, ry - 0.98, Z + z * 2.75 + 0.05, at_(ry)).rotation.y = a;
    }
    // Glowing seams between the bricks, where it is hottest
    for (let i = 0; i < 9; i++) {
      const a = (noise(i * 5) - 0.5) * 2,
        y = 7.1 + noise(i * 7) * 1.5,
        r = radius(y) + 0.012;
      add(new THREE.BoxGeometry(0.2 + noise(i) * 0.3, 0.035, 0.02), this.glow, Math.sin(a) * r, y, Z + Math.cos(a) * r, at_(y)).rotation.y = a;
    }

    // ---------- the top ----------
    add(new THREE.CylinderGeometry(1.95, 1.62, 0.32, 40), plate, 0, top + 0.14, Z, hood);
    add(new THREE.CylinderGeometry(1.15, 1.7, 0.75, 40, 1, true), this.collar, 0, top + 0.66, Z, neck);
    add(new THREE.TorusGeometry(1.15, 0.09, 10, 40).rotateX(Math.PI / 2), iron, 0, top + 1.04, Z, neck);
    for (let k = -4; k <= 4; k++) bolts.push({ v: new THREE.Vector3(Math.sin(k * 0.3) * 1.9, top + 0.16, Z + Math.cos(k * 0.3) * 1.9), to: hood });
    // Two gas pipes that bend over and go up
    for (const s of [-1, 1]) {
      const c = new THREE.CatmullRomCurve3([[1.2, 11.5], [2, 12], [2.35, 12.9], [2.35, 14.4], [2.35, 20]].map(([x, y]) => new THREE.Vector3(s * x, y, Z - 0.9)));
      add(new THREE.TubeGeometry(c, 40, 0.34, 16), dark);
      for (const y of [13.1, 14.3]) add(new THREE.CylinderGeometry(0.44, 0.44, 0.16, 18), iron, s * 2.35, y, Z - 0.9);
    }
    this.flame = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: this.time, uA: { value: 0.5 } }, vertexShader: FLAT,
      fragmentShader: `varying vec2 vU; uniform float uT, uA;
        void main() { vec2 p = vec2((vU.x - 0.5) * 2.0, vU.y);
          float w = sin(p.y * 9.0 - uT * 7.0) * 0.13 + sin(p.y * 17.0 - uT * 11.0) * 0.07;
          float d = 1.0 - abs(p.x + w * p.y) / (0.75 * (1.0 - p.y * 0.8));
          float a = clamp(d, 0.0, 1.0) * (1.0 - smoothstep(0.25 + uA * 0.6, 0.4 + uA * 0.6, p.y));
          gl_FragColor = vec4(mix(vec3(1.0, 0.22, 0.03), vec3(2.2, 1.2, 0.4), a) * a * (0.5 + uA), 1.0); }`,
    });
    add(new THREE.PlaneGeometry(2.6, 2.4), this.flame, 0, top + 2.1, Z + 0.3, neck).castShadow = false;
    const haze = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: FLAT,
      fragmentShader: 'varying vec2 vU; void main() { float d = max(0.0, 1.0 - length(vU * 2.0 - 1.0)); gl_FragColor = vec4(vec3(1.0, 0.34, 0.06) * d * d, 1.0); }',
    });
    this.halo = add(new THREE.PlaneGeometry(4.6, 3), haze, 0, top + 0.7, 1.1, neck);
    this.halo.castShadow = false;

    // ---------- the arms it rests on ----------
    const burning = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 2.3, 0.4) });
    for (const [i, s] of [-1, 1].entries()) {
      // A girder out to the knee. The strut and the leg stand further back: the ball passes in front of them.
      const A = arms[i],
        K = knees[i],
        M = mauls[i];
      box(s * 3.3, arm, 0, 2.4, 0.42, 0.8, plate, A);
      for (const y of [-0.24, 0.24]) box(s * 3.3, arm + y, 0, 2.46, 0.1, 1.05, dark, A);
      const strut = box(s * 3.05, arm - 1.02, -1, 0.34, 2.5, 0.5, dark, A);
      strut.rotation.z = -s * 0.86;
      const leg = box(s * 5.5, arm - 1.35, -1.1, 0.42, 3.1, 0.6, dark, K);
      leg.rotation.z = s * 0.66;
      add(new THREE.CylinderGeometry(0.52, 0.52, 1.1, 28).rotateX(Math.PI / 2), dark, s * reach, arm, 0, K);
      add(new THREE.CylinderGeometry(0.34, 0.34, 1.24, 24).rotateX(Math.PI / 2), brass, s * reach, arm, 0, K);
      add(new THREE.CylinderGeometry(0.13, 0.13, 1.34, 6).rotateX(Math.PI / 2), iron, s * reach, arm, 0, K);
      for (let k = 0; k < 5; k++) bolts.push({ v: new THREE.Vector3(s * (2.45 + k * 0.32), arm, 0.42), to: A });

      // ---------- its hammer ----------
      const hx = s * reach,
        hy = FURNACE.maul;
      box(hx, hy, 0, 1.5, 1.25, 1.05, dark, M);
      box(hx, hy - 0.62, 0, 1.64, 0.22, 1.18, plate, M);
      for (const k of [-0.42, 0.42]) box(hx + k, hy + 0.04, 0, 0.14, 1.2, 1.12, plate, M);
      add(new THREE.TorusGeometry(0.2, 0.07, 8, 20), iron, hx, hy + 0.72, 0, M);
      // Its chain, with glowing shackles that go one by one
      const hot = iron.clone();
      hot.emissive = new THREE.Color();
      const links = new THREE.InstancedMesh(linkShape, hot, 30);
      links.frustumCulled = false;
      links.castShadow = true;
      this.group.add(links);
      const shackles = Array.from({ length: SHACKLES }, () => {
        const o = new THREE.Group();
        add(new THREE.CylinderGeometry(0.24, 0.24, 0.17, 18), burning, 0, 0, 0, o);
        for (const y of [-0.13, 0.13]) add(new THREE.CylinderGeometry(0.27, 0.27, 0.07, 18), iron, 0, y, 0, o);
        add(new THREE.PlaneGeometry(1.8, 1.8), haze, 0, 0, 0.35, o).castShadow = false;
        this.group.add(o);
        return o;
      });
      this.chains.push({ links, hot, shackles });
    }

    const heads = new Map<THREE.Object3D, THREE.Vector3[]>(),
      m = new THREE.Matrix4(),
      head = new THREE.SphereGeometry(0.055, 8, 6);
    for (const { v, to } of bolts) heads.set(to, [...(heads.get(to) ?? []), v]);
    for (const [to, list] of heads) {
      const all = new THREE.InstancedMesh(head, iron, list.length);
      list.forEach((v, i) => all.setMatrixAt(i, m.makeTranslation(v)));
      to.add(all);
    }
    this.light.position.set(0, foot + 0.6, 2.2);
    this.group.add(this.light);
  }

  draw(t: number, shake: (b: Block) => number) {
    this.time.value = t;
    for (const { b, o } of this.held) {
      o.visible = b.state !== 'gone';
      const k = b.state === 'up' ? shake(b) * 0.05 : 0;
      o.position.set(b.x + Math.sin(t * 71 + b.id) * k, b.y + Math.sin(t * 83 + b.id * 2) * k, 0);
      o.rotation.z = b.a;
    }
    // It burns hotter with every stage, and when it is about to pour
    const { boss } = this,
      up = this.of('slice')[0].state !== 'gone',
      heat = boss.stage / 3 + Math.max(...boss.warn) * 0.5,
      k = 0.45 + heat * 0.75 + Math.sin(t * 5) * 0.08;
    this.glow.emissive.setRGB(3.2 * k, 1.05 * k, 0.18 * k);
    this.flame.uniforms.uA.value = 0.25 + heat * 0.7;
    this.light.intensity = up ? 14 + heat * 16 + Math.sin(t * 9) * 2 : 0;
    this.streams.forEach((s, i) => {
      const p = boss.pour[i],
        w = boss.warn[i];
      this.lips[i].color.setRGB(0.07 + (p >= 0 ? 4 : w * w * 5), 0.03 + (p >= 0 ? 1.7 : w * w * 1.6), 0.02 + (p >= 0 ? 0.4 : w * 0.2));
      s.visible = p >= 0;
      if (p >= 0) this.bend(s, boss.stream(i), p);
    });
    const o = new THREE.Object3D();
    this.of('pull').forEach((b, i) => {
      const { links, hot, shackles } = this.chains[i],
        n = b.state === 'gone' ? 0 : Math.min(30, Math.max(1, Math.round(b.h / 0.28))),
        left = boss.hold[i] / LINKS,
        s = Math.sin(b.a),
        c = Math.cos(b.a),
        hit = b.state === 'up' ? shake(b) : 0;
      for (let j = 0; j < n; j++) {
        const q = ((j + 0.5) / n - 0.5) * b.h;
        o.position.set(b.x - s * q + Math.sin(((j + 0.5) / n) * Math.PI) * Math.sin(t * 46) * hit * 0.12, b.y + c * q, 0);
        o.rotation.set(0, j % 2 ? 1.35 : 0.25, b.a, 'ZYX');
        o.scale.setScalar(1.55);
        o.updateMatrix();
        links.setMatrixAt(j, o.matrix);
      }
      links.count = n;
      links.instanceMatrix.needsUpdate = true;
      const open = b.state === 'up' && boss.open(i);
      hot.emissive.setRGB(1.6, 0.36, 0.05).multiplyScalar(open ? (0.2 + (1 - left) * 1.1) * (0.8 + Math.sin(t * 8) * 0.2) : 0);
      shackles.forEach((q, j) => {
        q.visible = open && j < Math.ceil(left * SHACKLES);
        q.position.set(b.x, b.y + ((j + 1) / (SHACKLES + 1) - 0.5) * b.h, 0);
        q.children[q.children.length - 1].scale.setScalar(0.85 + Math.sin(t * 5 - j * 0.9) * 0.2);
      });
    });
    const open = boss.open(2),
      left = boss.hold[2] / COLLAR;
    this.collar.emissive.setRGB(1.7, 0.42, 0.06).multiplyScalar(open ? (0.4 + (1 - left) * 1.3) * (0.8 + Math.sin(t * 7) * 0.2) : 0);
    this.halo.visible = open;
    this.halo.scale.setScalar(1 + Math.sin(t * 5) * 0.12);
  }
  /** Bend a stream so that it reaches the line of the bat where the rules say. It starts and ends as a thinning thread. */
  private bend(o: THREE.Mesh, { x, y, to }: { x: number; y: number; to: number }, k: number) {
    const p = o.geometry.attributes.position,
      drop = y - 1,
      end = y - 0.12, // it runs into the channel in the floor
      from = Math.max(0, (k - 0.93) / 0.07),
      upto = Math.min(1, k / 0.12),
      wide = Math.min(1, (1 - k) / 0.1);
    for (let ring = 0; ring <= 22; ring++) {
      const down = (from + (upto - from) * (ring / 22)) * end,
        r = (0.17 - 0.07 * (down / end)) * (0.5 + wide * 0.5),
        cx = x + (to - x) * Math.sqrt(down / drop);
      for (let i = 0; i <= 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        p.setXYZ(ring * 11 + i, cx + Math.sin(a) * r, y - down, 0.2 + Math.cos(a) * r);
      }
    }
    p.needsUpdate = true;
  }
  dispose() {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry !== linkShape) o.geometry.dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    this.collar.dispose();
    for (const { hot } of this.chains) hot.dispose();
  }
}
