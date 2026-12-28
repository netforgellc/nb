// Broken pieces, dust, sparks and the ball's trail. Only for show: nothing here changes the game.
import * as THREE from 'three';
import { noise, iron, linkShape, lumpShape, shardShape, splinterShape, tex } from './pieces';
import type { Kind } from './structure';

interface Bit {
  p: THREE.Vector3;
  v: THREE.Vector3;
  q: THREE.Euler;
  spin: THREE.Vector3;
  size: number;
  life: number;
}
const m4 = new THREE.Matrix4(),
  quat = new THREE.Quaternion(),
  scale = new THREE.Vector3(),
  rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Many pieces of one shape, drawn in one go. The oldest make room for new ones. */
class Pile {
  mesh: THREE.InstancedMesh;
  private bits: Bit[] = [];
  private next = 0;
  constructor(shape: THREE.BufferGeometry, material: THREE.Material, readonly most: number) {
    this.mesh = new THREE.InstancedMesh(shape, material, most);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
  }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number) {
    const b: Bit = {
      p: new THREE.Vector3(x, y, z), v: new THREE.Vector3(vx, vy, vz),
      q: new THREE.Euler(rnd(0, 6), rnd(0, 6), rnd(0, 6)), spin: new THREE.Vector3(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)),
      size, life: 0,
    };
    if (this.bits.length < this.most) this.bits.push(b);
    else this.bits[this.next++ % this.most] = b;
  }
  step(dt: number, batX: number, batTop: number, batHalf: number) {
    let n = 0;
    for (const b of this.bits) {
      if (b.life < 0) continue;
      b.life += dt;
      b.v.y -= 17 * dt;
      b.p.addScaledVector(b.v, dt);
      if (Math.abs(b.p.x) > 4.42 && b.p.x * b.v.x > 0) b.v.x *= -0.35;
      if (b.v.y < 0 && Math.abs(b.p.y - batTop) < 0.12 && Math.abs(b.p.x - batX) < batHalf && Math.abs(b.p.z) < 0.5) {
        b.v.y *= -0.35;
        b.v.x += rnd(-2, 2);
      }
      b.q.x += b.spin.x * dt;
      b.q.y += b.spin.y * dt;
      b.q.z += b.spin.z * dt;
      // They fade away soon after they pass the bat
      const left = Math.min(1, Math.max(0, (b.p.y + 4) / 3), Math.max(0, (5 - b.life) * 2));
      if (left <= 0) {
        b.life = -1;
        continue;
      }
      this.mesh.setMatrixAt(n++, m4.compose(b.p, quat.setFromEuler(b.q), scale.setScalar(b.size * left)));
    }
    if (n === 0) {
      this.bits.length = 0;
      this.next = 0;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Soft puffs or bright points, facing the camera. */
class Cloud {
  points: THREE.Points;
  private n = 0;
  private data: { v: THREE.Vector3; age: number; life: number; size: number; grow: number; heavy: number; a: number }[] = [];
  readonly uniforms = { uScale: { value: 600 }, uColor: { value: new THREE.Color() } };
  constructor(readonly most: number, color: THREE.Color, private bright: boolean) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(most * 3), 3));
    g.setAttribute('aLook', new THREE.BufferAttribute(new Float32Array(most * 2), 2));
    this.uniforms.uColor.value.copy(color);
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: bright ? THREE.AdditiveBlending : THREE.NormalBlending,
        vertexShader: `attribute vec2 aLook; uniform float uScale; varying float vA;
          void main() { vA = aLook.y; vec4 p = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = min(400.0, aLook.x * uScale / -p.z); gl_Position = projectionMatrix * p; }`,
        fragmentShader: `uniform vec3 uColor; varying float vA;
          void main() { float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(uColor, vA * ${bright ? '(1.0 - smoothstep(0.3, 1.0, d))' : 'pow(max(0.0, 1.0 - d), 1.6)'}); }`,
      }),
    );
    this.points.frustumCulled = false;
  }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, grow: number, heavy: number, a = 1) {
    const i = this.n++ % this.most;
    this.data[i] = { v: new THREE.Vector3(vx, vy, vz), age: 0, life, size, grow, heavy, a };
    (this.points.geometry.attributes.position as THREE.BufferAttribute).setXYZ(i, x, y, z);
  }
  step(dt: number) {
    const p = this.points.geometry.attributes.position as THREE.BufferAttribute,
      look = this.points.geometry.attributes.aLook as THREE.BufferAttribute;
    this.data.forEach((d, i) => {
      d.age += dt;
      const k = d.age / d.life;
      if (k >= 1) return look.setXY(i, 0, 0);
      d.v.y -= d.heavy * dt;
      d.v.multiplyScalar(Math.exp(-(this.bright ? 0.6 : 2.4) * dt));
      p.setXYZ(i, p.getX(i) + d.v.x * dt, p.getY(i) + d.v.y * dt, p.getZ(i) + d.v.z * dt);
      look.setXY(i, d.size * (1 + d.grow * k), d.a * (this.bright ? 1 - k * k : Math.min(1, k * 8) * (1 - k)));
    });
    p.needsUpdate = look.needsUpdate = true;
    this.points.visible = this.data.length > 0;
  }
}

/** The tail of light behind one ball. */
class Trail {
  mesh: THREE.Mesh;
  private past: THREE.Vector3[] = [];
  constructor() {
    const g = new THREE.BufferGeometry(),
      T = 36,
      index: number[] = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(T * 6), 3));
    const fade = new Float32Array(T * 2),
      side = new Float32Array(T * 2).map((_, i) => i % 2);
    g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    for (let i = 0; i < T; i++) {
      fade[i * 2] = fade[i * 2 + 1] = 1 - i / (T - 1);
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    }
    g.setAttribute('aFade', new THREE.BufferAttribute(fade, 1));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        vertexShader: 'attribute float aFade, aSide; varying float vF, vS; void main() { vF = aFade; vS = aSide; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        uniforms: { uHeat: { value: 0 }, uColor: { value: new THREE.Color() }, uRainbow: { value: 0 } },
        fragmentShader: `varying float vF, vS; uniform float uHeat, uRainbow; uniform vec3 uColor;
          void main() {
            vec3 c = mix(uColor, vec3(2.6, 2.0, 1.4), uHeat * vF) * vF * vF;
            // Six clean stripes, red to violet
            float h = floor(vS * 6.0) / 7.0;
            vec3 r = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
            gl_FragColor = vec4(mix(c, r * r * (0.8 + uHeat * 0.3) * min(1.0, vF * 1.6), uRainbow), 1.0);
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
  }
  step(ball: { x: number; y: number } | null, heat: number, color: THREE.Color, ribbon = 0) {
    const rainbow = ribbon === 1,
      jag = ribbon === 2,
      beat = Math.floor(performance.now() / 90);
    const u = (this.mesh.material as THREE.ShaderMaterial).uniforms;
    u.uHeat.value = heat;
    if (jag) u.uColor.value.setRGB(0.7, 1.5, 4.5);
    else u.uColor.value.copy(color);
    u.uRainbow.value = +rainbow;
    if (!ball) this.past.length = 0;
    else {
      const at = new THREE.Vector3(ball.x, ball.y, 0);
      // A ball that is somewhere else at once is a new one
      if (this.past[0] && this.past[0].distanceTo(at) > 2.5) this.past.length = 0;
      this.past.unshift(at);
      if (!this.past[1]) this.past[1] = at.clone();
      // Keep the trail the same length whatever the frame rate
      let far = 0,
        i = 1;
      for (; i < this.past.length && far < (2 + heat * 5) * (rainbow ? 1.5 : 1); i++) far += this.past[i].distanceTo(this.past[i - 1]);
      this.past.length = i;
    }
    this.mesh.visible = this.past.length > 2;
    if (!this.mesh.visible) return;
    const pos = this.mesh.geometry.attributes.position as THREE.BufferAttribute,
      T = pos.count / 2;
    for (let i = 0; i < T; i++) {
      const at = (i / (T - 1)) * (this.past.length - 1),
        j = Math.min(this.past.length - 2, Math.floor(at)),
        a = this.past[j],
        b = this.past[j + 1],
        k = at - j,
        dx = b.x - a.x,
        dy = b.y - a.y,
        d = Math.hypot(dx, dy) || 1,
        r = (jag ? 0.075 : rainbow ? 0.24 : 0.18 + heat * 0.05) * (1 - (i / (T - 1)) * (rainbow ? 0.45 : 1)),
        // Lightning strays to both sides, but always starts at the ball
        off = jag && i ? (noise(i * 7 + beat * 13) - 0.5) * 0.62 : 0,
        x = a.x + dx * k - (dy / d) * off,
        y = a.y + dy * k + (dx / d) * off;
      pos.setXYZ(i * 2, x - (dy / d) * r, y + (dx / d) * r, 0);
      pos.setXYZ(i * 2 + 1, x + (dy / d) * r, y - (dx / d) * r, 0);
    }
    pos.needsUpdate = true;
  }
}

export class Effects {
  group = new THREE.Group();
  private stone: Pile;
  private wood: Pile;
  private links: Pile;
  private dust: Cloud;
  private sparks: Cloud;
  private trails: Trail[];
  private shards: Pile;
  private fire: Cloud;
  constructor(private few: boolean) {
    const n = few ? 70 : 190;
    this.stone = new Pile(lumpShape, new THREE.MeshStandardMaterial({ color: '#cfc3b0', roughness: 0.95, map: tex.stone }), n);
    this.wood = new Pile(splinterShape, new THREE.MeshStandardMaterial({ color: '#f0b67c', roughness: 0.8, map: tex.wood }), n);
    this.shards = new Pile(shardShape, new THREE.MeshStandardMaterial({ color: '#c4ecf5', roughness: 0.08, metalness: 0.1, envMapIntensity: 6, emissive: '#16424c', transparent: true, opacity: 0.8 }), n);
    this.fire = new Cloud(few ? 80 : 180, new THREE.Color(3.2, 0.95, 0.16), true);
    this.links = new Pile(linkShape, iron, 60);
    this.dust = new Cloud(few ? 60 : 150, new THREE.Color('#a8937a').multiplyScalar(0.55), false);
    this.sparks = new Cloud(few ? 90 : 200, new THREE.Color(9, 4.2, 1.3), true);
    this.trails = Array.from({ length: 9 }, () => new Trail());
    this.group.add(this.stone.mesh, this.wood.mesh, this.links.mesh, this.dust.points, this.sparks.points, this.fire.points, this.shards.mesh, ...this.trails.map((q) => q.mesh));
  }
  resize(pixels: number) {
    this.dust.uniforms.uScale.value = this.fire.uniforms.uScale.value = this.sparks.uniforms.uScale.value = pixels;
  }

  /** A block breaks: pieces where it was, flying on the way it was going. */
  shatter(kind: Kind, x: number, y: number, w: number, h: number, a: number, vx: number, vy: number, force: number) {
    const wood = kind === 'wood' || kind === 'post' || kind === 'beam',
      clear = kind === 'glass' || kind === 'ice',
      area = w * h,
      n = Math.round(Math.min(24, 4 + area * 26) * (this.few ? 0.5 : 1)),
      c = Math.cos(a),
      s = Math.sin(a),
      kick = 1.2 + Math.min(6, force) * 0.45;
    for (let i = 0; i < n; i++) {
      const lx = rnd(-0.5, 0.5) * w,
        ly = rnd(-0.5, 0.5) * h,
        big = Math.random() < 0.3;
      const go = [x + lx * c - ly * s, y + lx * s + ly * c, rnd(-0.4, 0.5), vx * 0.7 + rnd(-1, 1) * kick, vy * 0.7 + rnd(-0.6, 1) * kick, rnd(-0.6, 2.2)] as const;
      if (clear) this.shards.add(...go, big ? rnd(0.1, 0.19) : rnd(0.04, 0.09));
      else if (wood) this.wood.add(...go, big ? rnd(0.12, 0.2) : rnd(0.05, 0.1));
      else this.stone.add(...go, big ? rnd(0.15, 0.24) : rnd(0.05, 0.11));
    }
    if (kind === 'steel') this.spark(x, y, 0, 0, 26);
    if (!clear) this.puff(x, y, wood ? 1 : 2, 0.5 + area, wood ? 0.35 : 0.7);
  }
  puff(x: number, y: number, n: number, size: number, a = 0.6) {
    for (let i = 0; i < (this.few ? Math.ceil(n / 2) : n); i++)
      this.dust.add(x + rnd(-0.4, 0.4), y + rnd(-0.2, 0.2), rnd(0, 0.9), rnd(-1.5, 1.5), rnd(-0.6, 1.2), rnd(0, 0.8), size * rnd(0.8, 1.5), rnd(0.8, 1.7), 1.8, 0.7, a);
  }
  /** A thin trickle from something under strain. */
  trickle(x: number, y: number) {
    this.dust.add(x, y, 0.5, rnd(-0.1, 0.1), -0.6, 0, 0.16, 1.1, 1.5, 3.5, 0.9);
    this.stone.add(x + rnd(-0.1, 0.1), y, 0.45, rnd(-0.2, 0.2), 0, 0.2, rnd(0.015, 0.03));
  }
  spark(x: number, y: number, nx: number, ny: number, n: number, z = 0.3) {
    for (let i = 0; i < (this.few ? Math.ceil(n * 0.6) : n); i++) {
      const v = rnd(2, 8);
      this.sparks.add(x, y, z, (nx + rnd(-0.9, 0.9)) * v, (ny + rnd(-0.9, 0.9)) * v, rnd(0, 3), rnd(0.035, 0.08), rnd(0.2, 0.6), 0, 14);
    }
  }
  flame(x: number, y: number, w: number, big = 1) {
    this.fire.add(x + rnd(-0.5, 0.5) * w, y + rnd(-0.15, 0.2), rnd(0.45, 0.7), rnd(-0.3, 0.3), rnd(1.2, 2.8), 0, rnd(0.2, 0.42) * big, rnd(0.25, 0.5), -0.55, -2);
  }
  /** An explosive shot. */
  blast(x: number, y: number) {
    for (let i = 0; i < (this.few ? 14 : 30); i++) {
      const a = Math.random() * 6.3,
        v = rnd(1, 7);
      this.fire.add(x, y, 0.7, Math.cos(a) * v, Math.sin(a) * v, 0, rnd(0.5, 1), rnd(0.2, 0.45), 0.4, 0);
    }
    this.ring(x, y, 20);
  }
  /** Every tenth block in a row. */
  ring(x: number, y: number, n: number) {
    for (let i = 0; i < (this.few ? 26 : 54); i++) {
      const a = (i / (this.few ? 26 : 54)) * Math.PI * 2,
        v = 5 + n * 0.08 + rnd(-0.6, 0.6);
      this.sparks.add(x, y, 0.6, Math.cos(a) * v, Math.sin(a) * v, rnd(0, 1), rnd(0.07, 0.13), rnd(0.4, 0.75), 0, 3);
    }
  }
  /** A cut chain comes down link by link. */
  chain(x0: number, y0: number, x1: number, y1: number, n: number) {
    for (let i = 0; i < n; i++) {
      const k = i / n;
      this.links.add(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, 0, rnd(-1.5, 1.5), rnd(-1, 1.5), rnd(0, 1), 1);
    }
  }
  step(dt: number, balls: { x: number; y: number; heat: number }[], bat: { x: number; top: number; half: number }, color: THREE.Color, ribbon = 0) {
    this.trails.forEach((t, i) => t.step(balls[i] ?? null, balls[i]?.heat ?? 0, color, ribbon));
    for (const p of [this.stone, this.wood, this.shards, this.links]) p.step(dt, bat.x, bat.top, bat.half);
    for (const c of [this.dust, this.sparks, this.fire]) c.step(dt);
  }
}
