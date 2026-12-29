// The Timber Mill: an old sawmill in late light. Dark boards behind, so the pale wood of the blocks stands out.
import * as THREE from 'three';
import { drift, FLAT, motes, shafts } from './air';
import { HALF } from './fall';
import { iron, noise, tex } from './pieces';

const FLOOR = -0.7;
const cloth = (a: THREE.Texture, u: number, v: number, turn = 0) => {
  const c = a.clone();
  c.repeat.set(u, v);
  c.rotation = turn;
  return c;
};
/** The rings on the end of a log. */
const rings = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#4a3323';
  g.fillRect(0, 0, 256, 256);
  for (let r = 122, i = 0; r > 2; r -= 3 + noise(i) * 6, i++) {
    g.fillStyle = i % 2 ? '#c89a62' : '#a8783f';
    g.beginPath();
    for (let a = 0; a < 40; a++) {
      const q = r * (1 + Math.sin((a / 40) * Math.PI * 6 + 1) * 0.018 + (noise(a + 3) - 0.5) * 0.016);
      g.lineTo(130 + Math.cos((a / 40) * Math.PI * 2) * q, 124 + Math.sin((a / 40) * Math.PI * 2) * q);
    }
    g.fill();
  }
  g.strokeStyle = '#3d2817';
  for (const [a, l] of [[0.4, 90], [2.7, 60], [4.6, 75]]) {
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(130, 124);
    g.lineTo(130 + Math.cos(a) * l, 124 + Math.sin(a) * l);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

/** A log that points at the camera: bark around it, rings on its ends. */
export function log(r: number, long: number, tone = 1) {
  const side = new THREE.MeshStandardMaterial({ map: cloth(tex.bark, 2, long / 3), normalMap: cloth(tex.barkN, 2, long / 3), color: new THREE.Color('#a58a70').multiplyScalar(tone), roughness: 1 }),
    end = new THREE.MeshStandardMaterial({ map: rings, color: new THREE.Color('#ffffff').multiplyScalar(tone), roughness: 0.9 }),
    m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, long, 22).rotateX(Math.PI / 2), [side, end, end]);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** A wooden gear wheel with spokes and pegs. */
function gear(r: number, teeth: number, m: THREE.Material) {
  const p: THREE.Vector2[] = [];
  for (let i = 0; i < teeth * 4; i++) {
    const a = ((i + 0.5) / (teeth * 4)) * Math.PI * 2,
      q = i % 4 < 2 ? r + 0.28 : r - 0.05;
    p.push(new THREE.Vector2(Math.cos(a) * q, Math.sin(a) * q));
  }
  const s = new THREE.Shape(p);
  const hole = new THREE.Path();
  hole.absarc(0, 0, r * 0.76, 0, Math.PI * 2, true);
  s.holes.push(hole);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.5, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 30 }), m));
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(r * 1.62, r * 0.11, 0.36), m);
    p.position.z = 0.25;
    p.rotation.z = (i / 3) * Math.PI;
    g.add(p);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.17, r * 0.17, 0.9, 20).rotateX(Math.PI / 2), iron);
  hub.position.z = 0.25;
  g.add(hub);
  return g;
}

export class Mill {
  group = new THREE.Group();
  private dust: THREE.Points;
  private turning: { o: THREE.Object3D; speed: number }[] = [];
  private lamps: { light: THREE.PointLight; hang: THREE.Group }[] = [];

  constructor(few: boolean) {
    this.wall();
    this.timbers();
    this.works();
    this.piles();
    for (const s of [-1, 1]) this.lamp(s * 8.8, 10.6);
    this.group.add(shafts([[-11, 1.4], [-7.4, 0.9], [-1.4, 2.6], [4.6, 1.6], [9, 1], [12, 1.8]], 'vec3(0.86, 0.46, 0.17)', -0.62, 0.095));
    this.dust = motes(few ? 90 : 190, 'vec3(0.95, 0.62, 0.28)');
    this.group.add(this.dust);
  }

  /** Boards with low sun behind them: it comes through every gap, and through two dusty windows. */
  private wall() {
    const back = new THREE.Mesh(
      new THREE.PlaneGeometry(70, 50),
      new THREE.MeshStandardMaterial({ map: cloth(tex.boards, 11, 7.8), normalMap: cloth(tex.boardsN, 11, 7.8), color: '#4c4440', roughness: 1, envMapIntensity: 0.3 }),
    );
    back.position.set(0, 10, -9);
    back.receiveShadow = true;
    const gaps = new THREE.Mesh(
      new THREE.PlaneGeometry(70, 50),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: FLAT,
        fragmentShader: `varying vec2 vU;
          float h(float n) { return fract(sin(n * 91.7) * 4371.3); }
          void main() {
            float x = vU.x * 70.0 / 1.18, i = floor(x), f = fract(x);
            float from = h(i) * 0.75, tall = 0.08 + h(i + 40.0) * 0.3;
            float here = smoothstep(from, from + 0.02, vU.y) * (1.0 - smoothstep(from + tall - 0.05, from + tall, vU.y));
            float line = 1.0 - smoothstep(0.0, 0.022 + 0.02 * h(i + 9.0), abs(f - 0.5));
            float glow = (1.0 - smoothstep(0.0, 0.3, abs(f - 0.5))) * 0.05;
            // Quieter behind the field
            float mid = mix(0.3, 1.0, smoothstep(6.0, 9.0, abs(vU.x - 0.5) * 70.0));
            gl_FragColor = vec4(vec3(1.5, 0.66, 0.2) * (line + glow) * here * step(0.35, h(i + 77.0)) * mid, 1.0);
          }`,
      }),
    );
    gaps.position.set(0, 10, -8.95);
    this.group.add(back, gaps);
    const sky = new THREE.ShaderMaterial({
      vertexShader: FLAT,
      fragmentShader: `varying vec2 vU; void main() {
        vec3 c = mix(vec3(0.95, 0.36, 0.09), vec3(0.42, 0.22, 0.17), smoothstep(0.1, 0.95, vU.y));
        float hill = 0.2 + 0.05 * sin(vU.x * 9.0) + 0.03 * sin(vU.x * 23.0);
        c = mix(vec3(0.05, 0.035, 0.03), c, smoothstep(hill - 0.02, hill + 0.02, vU.y));
        gl_FragColor = vec4(c * 0.85, 1.0); }`,
    });
    const frame = new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color: '#5a4232', roughness: 0.9 });
    for (const x of [-13, 13]) {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(4, 4.4), sky);
      pane.position.set(x, 11.6, -8.8);
      this.group.add(pane);
      for (const [dx, dy, bw, bh] of [[-2.1, 0, 0.35, 4.9], [2.1, 0, 0.35, 4.9], [0, 2.3, 4.5, 0.35], [0, -2.3, 4.9, 0.4], [0, 0, 0.14, 4.4], [0, 0.6, 4.2, 0.14]]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.5), frame);
        b.position.set(x + dx, 11.6 + dy, -8.7);
        this.group.add(b);
      }
    }
  }

  /** The frame of the building: posts on both sides of the field, beams, braces, and the plank floor. */
  private timbers() {
    const wood = new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color: '#8a6243', roughness: 0.85 }),
      dark = new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color: '#4b382c', roughness: 0.95 });
    const beam = (x: number, y: number, z: number, wide: number, long: number, turn = 0, m = wood) => {
      // The grain runs up the picture, so every beam is an upright one, turned
      const g = new THREE.BoxGeometry(wide, long, wide),
        uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * wide * 0.6 + noise(x + y), (uv.getY(i) * long) / 2.6);
      const b = new THREE.Mesh(g, m);
      b.position.set(x, y, z);
      b.rotation.z = turn;
      b.castShadow = b.receiveShadow = true;
      this.group.add(b);
    };
    const strap = (x: number, y: number, z: number, bw: number, bh: number, d: number) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, d), iron);
      b.position.set(x, y, z);
      this.group.add(b);
    };
    for (const s of [-1, 1]) {
      beam(s * (HALF + 0.45), 8, -0.1, 0.9, 34);
      for (const y of [-2.5, 2.4, 7.3, 12.2]) strap(s * (HALF + 0.45), y, -0.1, 0.98, 0.26, 0.98);
      beam(s * 15.6, 8, -5.6, 1, 34, 0, dark);
      beam(s * 8.2, 8, -8, 0.7, 34, 0, dark);
      beam(s * 11.9, 13.4, -7.9, 0.5, 7.6, s * 0.95, dark);
    }
    beam(0, 15.86, 0, 0.55, HALF * 2 + 1.8, Math.PI / 2);
    beam(0, 7.4, -8.2, 0.6, 60, Math.PI / 2, dark);
    beam(0, 16.4, -7.6, 0.9, 60, Math.PI / 2, dark);
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(60, 14, 5),
      new THREE.MeshStandardMaterial({ map: cloth(tex.boards, 10, 2.4, Math.PI / 2), normalMap: cloth(tex.boardsN, 10, 2.4, Math.PI / 2), color: '#574739', roughness: 1 }),
    );
    floor.position.set(0, FLOOR - 7, -6.6);
    this.group.add(floor);
    beam(0, FLOOR - 0.2, -3.95, 0.45, 60, Math.PI / 2);
  }

  /** The works: two gears that turn each other, and the big saw blade. */
  private works() {
    const oak = new THREE.MeshStandardMaterial({ map: cloth(tex.wood, 0.35, 0.35), normalMap: cloth(tex.woodN, 0.35, 0.35), color: '#7b5638', roughness: 0.85 });
    const place = (o: THREE.Object3D, x: number, y: number, z: number, speed: number) => {
      o.position.set(x, y, z);
      this.group.add(o);
      this.turning.push({ o, speed });
    };
    place(gear(2.5, 20, oak), -11.7, 5.6, -7.2, 0.22);
    place(gear(1.25, 10, oak), -14.9, 7.9, -7.2, -0.44);
    const edge: THREE.Vector2[] = [],
      n = 36;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2,
        b = ((i + 0.75) / n) * Math.PI * 2;
      edge.push(new THREE.Vector2(Math.cos(a) * 2.35, Math.sin(a) * 2.35), new THREE.Vector2(Math.cos(b) * 2.72, Math.sin(b) * 2.72));
    }
    const blade = new THREE.Group(),
      steel = new THREE.MeshStandardMaterial({ color: '#9aa0a4', roughness: 0.32, metalness: 0.9, envMapIntensity: 2.2 });
    blade.add(new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(edge), { depth: 0.07, bevelEnabled: false }), steel));
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.4, 24).rotateX(Math.PI / 2), iron);
    blade.add(hub);
    for (let i = 0; i < 4; i++) {
      const slot = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), new THREE.MeshBasicMaterial({ color: '#120d0a' }));
      slot.position.set(Math.cos(i * 1.571 + 0.4) * 1.3, Math.sin(i * 1.571 + 0.4) * 1.3, 0.08);
      blade.add(slot);
    }
    place(blade, 11.4, 1.5, -6.4, -0.5);
    // The table it stands in, with a log that is being sawn
    const table = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.3, 2.2), oak);
    table.position.set(11.4, FLOOR + 0.65, -5.6);
    table.castShadow = table.receiveShadow = true;
    this.group.add(table);
  }

  /** Piles of logs, and heaps of sawdust. */
  private piles() {
    const put = (x: number, y: number, r: number, z: number, tone: number) => {
      const l = log(r, 3, tone);
      l.position.set(x, y, z);
      l.rotation.z = noise(x * 3 + y) * 6;
      this.group.add(l);
    };
    for (const [x, rows, z, tone] of [[-11, 3, -5.4, 0.8], [-15.4, 2, -5.6, 0.6], [15.7, 3, -5.6, 0.6]] as const) {
      const r = 0.72,
        wide = rows + 1;
      for (let row = 0; row < rows; row++)
        for (let i = 0; i < wide - row; i++) put(x + (i - (wide - row - 1) / 2) * r * 2.03, FLOOR + r + row * r * 1.75, r * (0.92 + noise(i + row * 7 + x) * 0.1), z + noise(i * 3 + row) * 0.25, tone);
    }
    const heap = new THREE.MeshStandardMaterial({ color: '#8f6a3f', roughness: 1, normalMap: cloth(tex.barkN, 3, 3) });
    for (const [x, z, r, h] of [[8.2, -4.7, 1.5, 0.8], [-7.9, -4.8, 1.2, 0.55], [14, -4.4, 1.3, 0.6]]) {
      const g = new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2),
        p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) ** 1.7 * (0.9 + noise(i) * 0.12));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, heap);
      m.scale.set(r, h, r * 0.7);
      m.position.set(x, FLOOR, z);
      m.receiveShadow = true;
      this.group.add(m);
    }
  }

  private lamp(x: number, y: number) {
    const hang = new THREE.Group(),
      cord = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 9, 6), iron),
      cap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.34, 20), iron),
      foot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.16, 20), iron),
      glass = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.62, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.15, 0.35) }));
    cord.position.y = -4.5;
    cap.position.y = -9;
    glass.position.y = -9.45;
    foot.position.y = -9.84;
    hang.add(cord, cap, glass, foot);
    for (const a of [0.8, 2.36, 3.9, 5.5]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 6), iron);
      bar.position.set(Math.cos(a) * 0.32, -9.45, Math.sin(a) * 0.32);
      hang.add(bar);
    }
    hang.position.set(x, y + 9.4, -4.6);
    const light = new THREE.PointLight('#ff9a45', 26, 11, 1.7);
    light.position.set(0, -9.4, 0.9);
    hang.add(light);
    this.group.add(hang);
    this.lamps.push({ light, hang });
  }

  step(t: number, px: number, steady: boolean) {
    drift(this.dust, t, px);
    this.lamps.forEach(({ light, hang }, i) => {
      light.intensity = 25 + Math.sin(t * 7 + i * 3) * 2 + Math.sin(t * 17 + i) * 1.5;
      if (!steady) hang.rotation.z = Math.sin(t * 0.8 + i * 2) * 0.012;
    });
    if (!steady) for (const { o, speed } of this.turning) o.rotation.z = t * speed;
  }
}
