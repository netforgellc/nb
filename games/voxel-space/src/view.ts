// Draws the moon, the ship and everything the rules move about.
import {
  AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, DirectionalLight, DoubleSide, Fog, Group, HemisphereLight,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, PointLight, Quaternion, RingGeometry, Scene,
  ShaderMaterial, SphereGeometry, Vector3, WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CX, CZ, NX, NZ, grain, xOf, yOf, zOf, type Point } from './ground';
import { chunk, lump, paint } from './mesh';
import { Fx } from './fx';
import { aim, cores, type Input, type Sim } from './sim';

const HAZE = 0xe0a27a;
const v = new Vector3(), m = new Matrix4(), q = new Quaternion(), s = new Vector3(), up = new Vector3(0, 1, 0);

function box(w: number, h: number, d: number, x: number, y: number, z: number, color: number): BufferGeometry {
  const g = new BoxGeometry(w, h, d).translate(x, y, z), c = new Color(color), n = g.attributes.position!.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new BufferAttribute(a, 3));
  return g;
}

/** Placeholder ship, made of blocks. Its nose points along -z. */
function craft(): Group {
  const g = new Group(), pale = 0xe8e2d2, teal = 0x2f7f86, dark = 0x333a44;
  const parts = [
    box(2.6, 1.1, 5.2, 0, 0, 0.3, pale), box(2.1, 0.9, 1.6, 0, -0.05, -2.9, teal), box(1.8, 1, 1.7, 0, 0.95, -1.3, dark),
    // The open cargo bed
    box(2.8, 0.7, 0.25, 0, 0.8, 0.1, teal), box(2.8, 0.7, 0.25, 0, 0.8, 2.9, teal), box(0.25, 0.7, 3, -1.35, 0.8, 1.5, teal), box(0.25, 0.7, 3, 1.35, 0.8, 1.5, teal),
    box(1.5, 0.9, 2.4, -2.1, -0.25, 1.2, dark), box(1.5, 0.9, 2.4, 2.1, -0.25, 1.2, dark), box(1, 0.7, 1.2, -1.8, -0.25, -1.6, dark), box(1, 0.7, 1.2, 1.8, -0.25, -1.6, dark),
    box(0.5, 0.5, 1.4, 0, -0.75, -2.7, dark), box(1.2, 0.5, 1.2, 0, -0.8, 0.4, dark),
  ];
  const body = new Mesh(mergeGeometries(parts), new MeshLambertMaterial({ vertexColors: true }));
  body.castShadow = true;
  const glow = mergeGeometries([
    box(1.1, 0.12, 1.9, -2.1, -0.75, 1.2, 0x7fe9ff), box(1.1, 0.12, 1.9, 2.1, -0.75, 1.2, 0x7fe9ff), box(0.7, 0.12, 0.9, -1.8, -0.65, -1.6, 0x7fe9ff), box(0.7, 0.12, 0.9, 1.8, -0.65, -1.6, 0x7fe9ff),
    box(1.5, 0.55, 0.1, 0, 1, -2.17, 0xffd98a), box(0.1, 0.45, 1.1, -0.92, 1, -1.35, 0xffd98a), box(0.1, 0.45, 1.1, 0.92, 1, -1.35, 0xffd98a),
  ]);
  g.add(body, new Mesh(glow, new MeshBasicMaterial({ vertexColors: true })));
  return g;
}

/** A lump of crystal made of cubes, about one block in radius. */
const crystal = (): BufferGeometry => mergeGeometries([
  new BoxGeometry(1.3, 1.3, 1.3), new BoxGeometry(0.75, 0.75, 0.75).translate(0.65, 0.5, 0.2), new BoxGeometry(0.7, 0.7, 0.7).translate(-0.6, 0.35, -0.45),
  new BoxGeometry(0.75, 0.75, 0.75).translate(0.1, -0.55, 0.62), new BoxGeometry(0.6, 0.6, 0.6).translate(-0.25, 0.75, 0.45), new BoxGeometry(0.65, 0.65, 0.65).translate(0.35, -0.3, -0.7),
]);

export class View {
  readonly gl: WebGLRenderer;
  readonly scene = new Scene();
  readonly cam = new PerspectiveCamera(62, 1, 0.3, 900);
  readonly fx: Fx;
  steady = false;
  /** Milliseconds spent redrawing the ground after the last change. */
  spent = 0;
  private readonly sun = new DirectionalLight(0xffd2a1, 3);
  private readonly blaze = new PointLight(0xffa04a, 0, 70, 1.6);
  private readonly ground = new Group();
  private readonly chunks = new Map<number, Mesh>();
  private readonly cut = { shipAt: { value: new Vector3() }, eyeAt: { value: new Vector3() } };
  private readonly rock: MeshLambertMaterial;
  private readonly shade: MeshLambertMaterial;
  private readonly pieces = new Map<number, Mesh>();
  private readonly craft = craft();
  private readonly beam: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly charges: InstancedMesh; private readonly lamps: InstancedMesh; private readonly ores: InstancedMesh;
  private lift = 0; private back = 15; private clock = 0; private reach = 0;
  private readonly look = new Vector3();

  constructor(host: HTMLElement, private sim: Sim, readonly small: boolean) {
    this.gl = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = PCFShadowMap;
    host.append(this.gl.domElement);
    this.scene.background = new Color(HAZE); this.scene.fog = new Fog(HAZE, 70, 330);
    this.scene.add(new HemisphereLight(0xffd9bd, 0x8a5a48, 1.75), this.sun, this.sun.target, this.blaze, this.ground, this.craft);
    this.sun.castShadow = true;
    const sh = this.sun.shadow, side = 62;
    sh.mapSize.setScalar(small ? 1024 : 2048); sh.bias = -0.0006; sh.normalBias = 0.25;
    Object.assign(sh.camera, { left: -side, right: side, top: side, bottom: -side, near: 1, far: 240 });

    // Rock between the camera and the ship is left out, so a crater wall never hides it
    this.rock = new MeshLambertMaterial({ vertexColors: true });
    this.rock.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.cut);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = (modelMatrix * vec4(position, 1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSpot; uniform vec3 shipAt; uniform vec3 eyeAt;')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          vec3 line = shipAt - eyeAt; float along = dot(vSpot - eyeAt, line) / dot(line, line);
          if (along < .86 && distance(vSpot, eyeAt + line * max(along, 0.)) < 3.3 * smoothstep(-.1, .5, along) + .7) discard;`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * vColor.a;');
    };
    this.shade = new MeshLambertMaterial({ vertexColors: true });
    this.shade.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * vColor.a;'); };
    this.shade.customProgramCacheKey = () => 'piece';

    this.beam = new Mesh(new ConeGeometry(1, 1, 24, 1, true).translate(0, -0.5, 0), new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { t: { value: 0 }, on: { value: 0 } },
      vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 u; uniform float t, on; void main(){ float r = .5 + .5 * sin(u.y * 34. - t * 16. + u.x * 12.566); gl_FragColor = vec4(vec3(.35, .95, .85) * (.10 + .28 * r * r), on * smoothstep(0., .35, u.y)); }',
    }));
    this.beam.renderOrder = 4; this.beam.frustumCulled = false;
    this.charges = new InstancedMesh(new BoxGeometry(0.62, 0.62, 0.62), new MeshLambertMaterial({ color: 0x3a3f48 }), 256);
    this.lamps = new InstancedMesh(new BoxGeometry(0.38, 0.38, 0.74), new MeshBasicMaterial({ color: 0xff3326 }), 256);
    this.ores = new InstancedMesh(crystal(), new MeshLambertMaterial({ color: 0x62f7cc, emissive: 0x2bd6a4, emissiveIntensity: 0.65 }), 512);
    this.ores.castShadow = true;
    for (const o of [this.charges, this.lamps, this.ores]) { o.frustumCulled = false; o.count = 0; }
    this.fx = new Fx(small);
    this.scene.add(this.beam, this.charges, this.lamps, this.ores, this.fx.group);
    this.sky();
    this.use(sim);
  }

  private sky(): void {
    const dome = new Mesh(new SphereGeometry(800, 24, 16), new ShaderMaterial({
      side: BackSide, depthWrite: false,
      vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying float h; void main(){ vec3 low = vec3(.745, .361, .195), top = vec3(.115, .055, .10); gl_FragColor = vec4(mix(low, top, smoothstep(.0, .75, h)), 1.);\n#include <colorspace_fragment>\n }',
    }));
    dome.renderOrder = -9;
    const planet = new Group(), flat = { fog: false };
    planet.add(new Mesh(new SphereGeometry(95, 40, 28), new MeshLambertMaterial({ ...flat, color: 0xe9b48c, emissive: 0x6b3524 })));
    for (const [a, b, c, o] of [[125, 160, 0xf3d0a8, 0.75], [165, 178, 0xd9a888, 0.5], [182, 215, 0xf0c8a4, 0.6]] as const)
      planet.add(new Mesh(new RingGeometry(a, b, 96), new MeshBasicMaterial({ ...flat, color: c, transparent: true, opacity: o, side: DoubleSide })));
    for (const r of planet.children.slice(1)) r.rotation.set(1.25, 0.32, 0);
    planet.position.set(-230, 250, -640);
    this.scene.add(dome, planet);
    // Open desert beyond the rim, with far-off hills
    const sand = new MeshLambertMaterial({ color: 0xa9552f }), far = new Group();
    for (const [w, d, x, z] of [[1600, 700, NX / 2, -350], [1600, 700, NX / 2, NZ + 350], [700, NZ, -350, NZ / 2], [700, NZ, NX + 350, NZ / 2]] as const) {
      const p = new Mesh(new BoxGeometry(w, 2, d), sand); p.position.set(x, 33, z); far.add(p);
    }
    const hills = new InstancedMesh(new BoxGeometry(1, 1, 1), sand, 70);
    for (let i = 0; i < 70; i++) {
      const a = grain(i) * 6.283, r = 190 + grain(i + 99) * 190, w = 18 + grain(i + 200) * 40, h = 14 + grain(i + 300) * 46;
      hills.setMatrixAt(i, m.compose(v.set(NX / 2 + Math.cos(a) * r, 30 + h / 2, NZ / 2 + Math.sin(a) * r), q.identity(), s.set(w, h, w * 0.8)));
    }
    hills.computeBoundingSphere();
    // Seen only where rock in front of the camera is left out: the dark inside of the ground
    const inside = new Mesh(new BoxGeometry(NX, 34, NZ), new MeshBasicMaterial({ color: 0x3b1a10, side: BackSide, fog: false }));
    inside.position.set(NX / 2, 17, NZ / 2);
    this.scene.add(far, hills, inside);
  }

  /** Shows another map. */
  use(sim: Sim): void {
    this.sim = sim;
    for (const p of [...this.chunks.values(), ...this.pieces.values()]) { p.removeFromParent(); p.geometry.dispose(); }
    this.chunks.clear(); this.pieces.clear(); sim.ground.dirty.clear();
    for (let c = 0; c < CX * CZ * 4; c++) this.redraw(c);
    this.back = 15; this.lift = 0;
  }

  private redraw(c: number): void {
    const old = this.chunks.get(c), shape = chunk(this.sim.ground, c);
    old?.geometry.dispose();
    if (!shape) { old?.removeFromParent(); this.chunks.delete(c); return; }
    if (old) { old.geometry = shape; return; }
    const b = new Mesh(shape, this.rock);
    b.position.set((c % CX) * 16, ((c / (CX * CZ)) | 0) * 16, (((c / CX) | 0) % CZ) * 16);
    b.castShadow = b.receiveShadow = true; b.matrixAutoUpdate = false; b.updateMatrix();
    this.ground.add(b); this.chunks.set(c, b);
  }

  private flush(): void {
    const g = this.sim.ground;
    if (!g.dirty.size) return;
    const t = performance.now();
    for (const c of g.dirty) this.redraw(c);
    g.dirty.clear();
    this.spent = performance.now() - t;
  }

  /** Throws a sample of broken blocks about. */
  private rubble(cells: readonly number[], limit: number, fell: number, how: (x: number, y: number, z: number) => [number, number, number]): void {
    const every = Math.max(1, cells.length / limit);
    for (let n = 0; n < cells.length; n += every) {
      const i = cells[Math.floor(n)]!, x = xOf(i) + 0.5, y = yOf(i) + 0.5 - fell, z = zOf(i) + 0.5, [a, b, c] = how(x, y, z), p = paint(this.sim.ground, i);
      this.fx.cubes.add(x, y, z, a, b, c, 0.55 + Math.random() * 0.45, 1.6 + Math.random() * 1.8, p[0], p[1], p[2]);
    }
  }
  private bump(at: Point, size: number): void {
    const d = Math.hypot(at.x - this.sim.ship.x, at.y - this.sim.ship.y, at.z - this.sim.ship.z);
    this.fx.shake = Math.min(1, Math.max(this.fx.shake, size * Math.min(1, 22 / (d + 1))));
  }

  private tell(): void {
    const g = this.sim.ground, fx = this.fx;
    for (const n of this.sim.news) {
      if (n.t === 'blast') {
        fx.burst(n.charges, cores(n.charges));
        const c = n.charges, mid = c.reduce((a, p) => ({ x: a.x + p.x / c.length, y: a.y + p.y / c.length, z: a.z + p.z / c.length }), { x: 0, y: 0, z: 0 });
        this.rubble(n.broken, this.small ? 260 : 520, 0, (x, y, z) => {
          let best = c[0]!, d = 1e9;
          for (const p of c) { const e = Math.hypot(p.x - x, p.y - y, p.z - z); if (e < d) { d = e; best = p; } }
          const k = (9 + Math.random() * 13) / Math.max(1, d);
          return [(x - best.x) * k, Math.abs(y - best.y) * k * 0.9 + 6 + Math.random() * 11, (z - best.z) * k];
        });
        this.blaze.position.set(mid.x, mid.y + 4, mid.z); this.blaze.intensity = 900 * Math.min(4, 1 + c.length * 0.3);
        this.bump(mid, 0.55 + c.length * 0.07);
      } else if (n.t === 'shatter') {
        for (let k = 0; k < 14; k++) fx.sparks.add(n.at.x, n.at.y, n.at.z, (Math.random() - 0.5) * 34, Math.random() * 22, (Math.random() - 0.5) * 34, 0.8, 0.8, 1, 0xc9ffef);
        for (let k = 0; k < 10; k++) fx.cubes.add(n.at.x, n.at.y, n.at.z, (Math.random() - 0.5) * 22, 6 + Math.random() * 14, (Math.random() - 0.5) * 22, 0.3, 1.4, 0.8, 1, 0.9);
      } else if (n.t === 'thud') {
        const p = n.piece, down = p.fell;
        this.rubble(p.cells, this.small ? 160 : 320, down, (x, y, z) => [(x - p.x) * 1.6 + (Math.random() - 0.5) * 8, Math.random() * 7 + Math.max(0, y - p.y), (z - p.z) * 1.6 + (Math.random() - 0.5) * 8]);
        for (let k = 0; k < Math.min(24, 5 + p.r * 2); k++) {
          const a = Math.random() * 7, f = 5 + Math.random() * 7;
          fx.dust.add(p.x + Math.cos(a) * p.r * 0.6, p.y - 1, p.z + Math.sin(a) * p.r * 0.6, Math.cos(a) * f, 2, Math.sin(a) * f, 3 + p.r * 0.5, 1.3, 0.3, 0xd59a6c);
        }
        this.bump(p, Math.min(0.8, 0.08 + p.cells.length / 900 + down * 0.01));
        const mesh = this.pieces.get(p.id);
        if (mesh) { mesh.removeFromParent(); mesh.geometry.dispose(); this.pieces.delete(p.id); }
      } else if (n.t === 'stick') {
        for (let k = 0; k < 5; k++) fx.dust.add(n.at.x, n.at.y, n.at.z, (Math.random() - 0.5) * 6, Math.random() * 5, (Math.random() - 0.5) * 6, 0.9, 0.5, 0.4, 0xe0ad80);
      } else for (let k = 0; k < (n.whole ? 12 : 4); k++)
        fx.sparks.add(n.at.x, n.at.y, n.at.z, (Math.random() - 0.5) * 12, (Math.random() - 0.2) * 12, (Math.random() - 0.5) * 12, n.whole ? 1 : 0.6, 0.5, 1, 0x7dffd9);
    }
    this.sim.news = [];
    for (const p of this.sim.falling) {
      let b = this.pieces.get(p.id);
      if (!b) {
        const shape = lump(g, p.cells, p.x, p.y, p.z);
        if (!shape) continue;
        b = new Mesh(shape, this.shade); b.castShadow = b.receiveShadow = true;
        this.scene.add(b); this.pieces.set(p.id, b);
      }
      // It shivers for a moment before it goes
      const w = p.wait > 0 ? 0.07 : 0;
      b.position.set(p.x + (Math.random() - 0.5) * w, p.y, p.z + (Math.random() - 0.5) * w);
      b.rotation.set(p.turnX, 0, p.turnZ);
    }
  }

  size(w: number, h: number, ratio: number): void {
    this.gl.setPixelRatio(ratio); this.gl.setSize(w, h);
    this.cam.aspect = w / h; this.cam.fov = w < h ? 72 : 60; this.cam.updateProjectionMatrix();
    const tall = h * ratio / Math.tan(this.cam.fov * Math.PI / 360) / 2;
    this.fx.dust.mat.uniforms.tall!.value = this.fx.sparks.mat.uniforms.tall!.value = tall;
  }

  private follow(dt: number, by: Input): void {
    const sim = this.sim, g = sim.ground, d = aim(by.yaw, by.pitch), e = sim.eye(by.yaw, by.pitch), t = sim.target(by.yaw, by.pitch);
    // In a pit the camera climbs until it can see the ship, still looking at the point aimed at
    const far = this.cam.aspect < 1 ? 18 : 15;
    let lift = 0, back = far;
    for (; lift <= 12; lift += 2) {
      const x = -d.x * far, y = -d.y * far + lift, z = -d.z * far, l = Math.hypot(x, y, z), hit = g.ray(e.x, e.y, e.z, x / l, y / l, z / l, l + 0.5);
      if (!hit) break;
      if (lift === 12) back = Math.max(9, Math.min(far, hit.t - 0.5));
    }
    const k = 1 - Math.exp(-4 * dt);
    this.lift += (Math.min(12, lift) - this.lift) * k; this.back += (back - this.back) * k;
    this.cam.position.set(e.x - d.x * this.back, e.y - d.y * this.back + this.lift, e.z - d.z * this.back);
    const near = Math.min(45, Math.max(7, Math.hypot(t.x - e.x, t.y - e.y, t.z - e.z)));
    this.reach += (near - this.reach) * (1 - Math.exp(-9 * dt));
    this.look.set(e.x + d.x * this.reach, e.y + d.y * this.reach, e.z + d.z * this.reach);
    this.cam.up.copy(up); this.cam.lookAt(this.look);
    if (!this.steady && this.fx.shake > 0) {
      const a = this.fx.shake ** 2 * 0.022;
      this.cam.rotateX(Math.sin(this.clock * 61) * a); this.cam.rotateY(Math.sin(this.clock * 47 + 1) * a);
    }
  }

  draw(dt: number, by: Input, paint = true): void {
    const sim = this.sim, p = sim.ship;
    this.clock += dt;
    this.tell(); this.flush(); this.fx.step(dt, sim.ground);
    this.blaze.intensity *= Math.exp(-9 * dt);
    this.follow(dt, by);
    this.craft.position.set(p.x, p.y + Math.sin(this.clock * 2.1) * 0.08, p.z);
    this.craft.rotation.set(p.nose + p.turnX, p.yaw, p.roll + p.turnZ, 'YXZ');
    this.cut.shipAt.value.copy(this.craft.position); this.cut.eyeAt.value.copy(this.cam.position);
    // The sun moves with the ship in whole steps of its shadow picture, so edges don't crawl
    const texel = 124 / this.sun.shadow.mapSize.x * 8, gx = Math.round(p.x / texel) * texel, gz = Math.round(p.z / texel) * texel;
    this.sun.target.position.set(gx, 34, gz); this.sun.position.set(gx + 72, 34 + 78, gz + 38);

    const on = by.beam && p.tumble <= 0, b = this.beam, u = b.material.uniforms;
    u.on!.value += ((on ? 1 : 0) - u.on!.value) * (1 - Math.exp(-12 * dt)); u.t!.value = this.clock;
    b.visible = u.on!.value > 0.02;
    if (b.visible) {
      const held = sim.ores.filter((o) => o.held > 0), t = sim.target(by.yaw, by.pitch);
      v.set(p.x, p.y - 0.9, p.z); b.position.copy(v);
      if (held.length) { s.set(0, 0, 0); for (const o of held) { s.x += o.x; s.y += o.y; s.z += o.z; } s.divideScalar(held.length); } else s.set(t.x, t.y, t.z);
      s.sub(v); const l = Math.min(27, s.length()); s.normalize();
      b.quaternion.setFromUnitVectors(v.set(0, -1, 0), s); b.scale.set(1.2 + l * 0.17, l, 1.2 + l * 0.17);
    }
    this.place(on);
    if (paint) this.gl.render(this.scene, this.cam);
  }

  private place(on: boolean): void {
    const sim = this.sim, all = [...sim.shots, ...sim.charges].slice(0, 256), blink = Math.sin(this.clock * 9) > -0.2 ? 1 : 0.01;
    q.identity();
    all.forEach((c, i) => {
      this.charges.setMatrixAt(i, m.compose(v.set(c.x, c.y, c.z), q, s.setScalar(1)));
      this.lamps.setMatrixAt(i, m.compose(v, q, s.setScalar(blink)));
    });
    this.charges.count = this.lamps.count = all.length;
    this.charges.instanceMatrix.needsUpdate = this.lamps.instanceMatrix.needsUpdate = true;
    const ores = sim.ores.slice(-512);
    ores.forEach((o, i) => {
      q.setFromAxisAngle(up, o.id * 1.7 + (on && o.held > 0 ? this.clock * 4 : 0));
      const near = o.held > 0 ? Math.min(1, 0.45 + Math.hypot(o.x - sim.ship.x, o.y - sim.ship.y, o.z - sim.ship.z) / 9) : 1;
      this.ores.setMatrixAt(i, m.compose(v.set(o.x, o.y, o.z), q, s.setScalar(o.r * 0.95 * near)));
    });
    this.ores.count = ores.length; this.ores.instanceMatrix.needsUpdate = true;
  }
}
