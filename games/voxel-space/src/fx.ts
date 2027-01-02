// Everything that flies about and fades: cubes, dust and flashes. It never changes what happens in the game.
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4,
  MeshBasicMaterial, MeshLambertMaterial, NormalBlending, Points, Quaternion, ShaderMaterial, SphereGeometry, Vector3, type Material,
} from 'three';
import type { Ground, Point } from './ground';

const m = new Matrix4(), q = new Quaternion(), p = new Vector3(), s = new Vector3(), axis = new Vector3(), c = new Color();

/** Tumbling cubes that shrink away. */
class Cubes {
  readonly mesh: InstancedMesh;
  private readonly at: Float32Array; private readonly go: Float32Array; private readonly life: Float32Array; private readonly size: Float32Array; private readonly turn: Float32Array;
  private next = 0;
  constructor(readonly max: number) {
    this.mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial(), max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    this.at = new Float32Array(max * 3); this.go = new Float32Array(max * 3);
    this.life = new Float32Array(max); this.size = new Float32Array(max); this.turn = new Float32Array(max * 3);
    m.makeScale(0, 0, 0);
    for (let i = 0; i < max; i++) { this.mesh.setMatrixAt(i, m); this.mesh.setColorAt(i, c.set(0xffffff)); }
  }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, r: number, g: number, b: number): void {
    const i = this.next; this.next = (i + 1) % this.max;
    this.at.set([x, y, z], i * 3); this.go.set([vx, vy, vz], i * 3);
    this.life[i] = life; this.size[i] = size;
    this.turn.set([Math.random() * 6, Math.random() * 6, (Math.random() - 0.5) * 16], i * 3);
    this.mesh.setColorAt(i, c.setRGB(r, g, b));
    this.mesh.instanceColor!.needsUpdate = true;
  }
  step(dt: number, ground: Ground): void {
    const { at, go, turn } = this;
    let any = false;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i]! <= 0) continue;
      any = true;
      const k = i * 3, l = (this.life[i]! -= dt), size = this.size[i]! * Math.min(1, Math.max(0, l) * 1.6);
      go[k + 1]! -= 30 * dt;
      const x = at[k]! + go[k]! * dt, y = at[k + 1]! + go[k + 1]! * dt, z = at[k + 2]! + go[k + 2]! * dt, h = size * 0.5;
      if (ground.solidAt(x, y - h, z)) {
        if (ground.solidAt(x, at[k + 1]!, z)) { go[k]! *= -0.4; go[k + 2]! *= -0.4; }
        else { at[k] = x; at[k + 2] = z; }
        go[k]! *= 0.6; go[k + 2]! *= 0.6; go[k + 1] = go[k + 1]! < -3 ? go[k + 1]! * -0.32 : 0;
        turn[k + 2]! *= 0.5;
      } else { at[k] = x; at[k + 1] = y; at[k + 2] = z; }
      turn[k]! += turn[k + 2]! * dt;
      q.setFromAxisAngle(axis.set(Math.sin(turn[k + 1]!), 0.6, Math.cos(turn[k + 1]!)).normalize(), turn[k]!);
      this.mesh.setMatrixAt(i, m.compose(p.set(at[k]!, at[k + 1]!, at[k + 2]!), q, s.setScalar(size)));
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Soft round puffs. */
class Puffs {
  readonly points: Points;
  private readonly at: BufferAttribute; private readonly look: BufferAttribute; private readonly tint: BufferAttribute;
  private readonly go: Float32Array; private readonly life: Float32Array; private readonly long: Float32Array; private readonly size: Float32Array; private readonly thick: Float32Array;
  readonly mat: ShaderMaterial;
  private next = 0;
  constructor(readonly max: number, glow: boolean) {
    const g = new BufferGeometry();
    this.at = new BufferAttribute(new Float32Array(max * 3), 3); this.look = new BufferAttribute(new Float32Array(max * 2), 2); this.tint = new BufferAttribute(new Float32Array(max * 3), 3);
    g.setAttribute('position', this.at); g.setAttribute('look', this.look); g.setAttribute('tint', this.tint);
    this.go = new Float32Array(max * 3); this.life = new Float32Array(max); this.long = new Float32Array(max).fill(1); this.size = new Float32Array(max); this.thick = new Float32Array(max);
    this.mat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: glow ? AdditiveBlending : NormalBlending, uniforms: { tall: { value: 800 } },
      vertexShader: 'attribute vec2 look; attribute vec3 tint; uniform float tall; varying vec4 v; void main(){ v = vec4(tint, look.y); vec4 e = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * e; gl_PointSize = look.y > 0. ? min(420., look.x * tall / max(1., -e.z)) : 0.; }',
      fragmentShader: 'varying vec4 v; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = v.a * (1. - smoothstep(.25, 1., d)); if (a < .01) discard; gl_FragColor = vec4(v.rgb, a);\n#include <colorspace_fragment>\n }',
    });
    this.points = new Points(g, this.mat);
    this.points.frustumCulled = false; this.points.renderOrder = 5;
  }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, thick: number, color: number): void {
    const i = this.next; this.next = (i + 1) % this.max;
    this.at.setXYZ(i, x, y, z); this.go.set([vx, vy, vz], i * 3);
    this.life[i] = this.long[i] = life; this.size[i] = size; this.thick[i] = thick;
    c.set(color); this.tint.setXYZ(i, c.r, c.g, c.b); this.tint.needsUpdate = true;
  }
  step(dt: number): void {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i]! <= 0) continue;
      const l = Math.max(0, (this.life[i]! -= dt)) / this.long[i]!, k = i * 3, slow = Math.exp(-2.2 * dt);
      this.at.setXYZ(i, this.at.getX(i) + this.go[k]! * dt, this.at.getY(i) + this.go[k + 1]! * dt, this.at.getZ(i) + this.go[k + 2]! * dt);
      this.go[k]! *= slow; this.go[k + 1]! *= slow; this.go[k + 2]! *= slow;
      this.look.setXY(i, this.size[i]! * (1.5 - l * 0.8), l * this.thick[i]!);
    }
    this.at.needsUpdate = this.look.needsUpdate = true;
  }
}

export class Fx {
  readonly group = new Group();
  readonly cubes: Cubes; readonly dust: Puffs; readonly sparks: Puffs;
  private readonly core: InstancedMesh; private readonly fire: InstancedMesh;
  private flash = 9;
  private readonly spots: { p: Point; r: number }[] = [];
  /** Shaking left, 0 to 1. */
  shake = 0;
  constructor(small: boolean) {
    this.cubes = new Cubes(small ? 700 : 1400); this.dust = new Puffs(small ? 140 : 260, false); this.sparks = new Puffs(200, true);
    const ball = new SphereGeometry(1, 20, 14);
    this.core = new InstancedMesh(ball, new MeshBasicMaterial({ color: 0xffffff, transparent: true, fog: false }), 64);
    this.fire = new InstancedMesh(ball, new MeshBasicMaterial({ color: 0xff9a3c, transparent: true, depthWrite: false, fog: false, blending: AdditiveBlending }), 64);
    for (const b of [this.core, this.fire]) { b.count = 0; b.frustumCulled = false; }
    this.core.renderOrder = 6; this.fire.renderOrder = 7;
    this.group.add(this.cubes.mesh, this.dust.points, this.sparks.points, this.core, this.fire);
  }
  /** A white-hot core as large as the zone that shatters ore, inside a fireball. */
  burst(charges: readonly Point[], sizes: readonly number[]): void {
    this.flash = 0; this.spots.length = 0;
    charges.slice(0, 64).forEach((p, i) => this.spots.push({ p, r: sizes[i]! }));
    const each = Math.max(3, Math.floor(60 / charges.length));
    for (const { p, r } of this.spots) for (let k = 0; k < each; k++) {
      const a = Math.random() * 7, u = Math.random(), v = 6 + Math.random() * 14;
      this.dust.add(p.x, p.y, p.z, Math.cos(a) * v, u * v, Math.sin(a) * v, r * (1 + Math.random()), 0.9 + Math.random() * 1.1, 0.34, k % 3 ? 0xd59a6c : 0x7e4c36);
      if (k % 3 === 0) this.sparks.add(p.x, p.y, p.z, Math.cos(a) * v * 2, u * v * 2, Math.sin(a) * v * 2, 0.7, 0.5, 1, 0xffc46b);
    }
  }
  step(dt: number, ground: Ground): void {
    this.cubes.step(dt, ground); this.dust.step(dt); this.sparks.step(dt);
    this.shake = Math.max(0, this.shake - dt * 2.6);
    this.flash += dt;
    const on = this.flash < 0.42 ? this.spots.length : 0;
    this.core.count = this.fire.count = on;
    if (!on) return;
    // The core stays at its true size long enough to be read, then goes out
    const t = this.flash, big = 1 + 0.55 * Math.min(1, t / 0.25);
    this.spots.forEach(({ p: at, r }, i) => {
      this.core.setMatrixAt(i, m.compose(p.set(at.x, at.y, at.z), q.identity(), s.setScalar(r * Math.min(1, 0.6 + t * 12))));
      this.fire.setMatrixAt(i, m.compose(p, q, s.setScalar(r * big)));
    });
    this.core.instanceMatrix.needsUpdate = this.fire.instanceMatrix.needsUpdate = true;
    (this.core.material as Material).opacity = 1 - Math.max(0, (t - 0.2) / 0.16) ** 2;
    this.core.visible = t < 0.36;
    (this.fire.material as Material).opacity = 0.75 * (1 - t / 0.42);
  }
}
