// The tablecloths: hanging from a table, trailing from his tail, sailing through the air, or caught in the fan.
import * as THREE from 'three';
import { TABLE_H } from './room';
import type { Sim } from './sim';

const RINGS = 11, ROUND = 48;
const COLORS = ['#e8707a', '#3f9a8c', '#e9a93a', '#7c6bc4'].map((c) => new THREE.Color(c)), LACE = new THREE.Color('#fff1df');

/** A round piece of cloth, 1 across the middle. Its corners are moved by `drape` and the like. */
function round(color: THREE.Color): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), n = RINGS * (ROUND + 1), col = new Float32Array(n * 3), index: number[] = [];
  for (let r = 0; r < RINGS; r++) for (let i = 0; i <= ROUND; i++) {
    const c = r >= RINGS - 2 || r === 5 ? LACE : color;
    col.set([c.r, c.g, c.b], (r * (ROUND + 1) + i) * 3);
    if (r && i < ROUND) { const a = (r - 1) * (ROUND + 1) + i, b = r * (ROUND + 1) + i; index.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(index);
  return g;
}
/** Puts every corner where `at` says. r: 0 in the middle to 1 at the hem. a: the angle. */
function shape(g: THREE.BufferGeometry, at: (r: number, a: number) => [number, number, number]): void {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let r = 0; r < RINGS; r++) for (let i = 0; i <= ROUND; i++) p.setXYZ(r * (ROUND + 1) + i, ...at(r / (RINGS - 1), ((i % ROUND) / ROUND) * Math.PI * 2));
  p.needsUpdate = true;
  g.computeVertexNormals();
}

export class Cloths {
  readonly all = new THREE.Group();
  private list: { mesh: THREE.Mesh; was: string }[];
  private look = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, envMapIntensity: 0.35, side: THREE.DoubleSide });

  constructor(sim: Sim) {
    this.list = sim.cloths.map((_, i) => {
      const mesh = new THREE.Mesh(round(COLORS[i % COLORS.length]!), this.look);
      mesh.castShadow = mesh.receiveShadow = true;
      // It changes shape, so its old outline says nothing about what is in view.
      mesh.frustumCulled = false;
      this.all.add(mesh);
      return { mesh, was: '' };
    });
  }

  draw(sim: Sim, turn: number, calm: boolean): void {
    const t = calm ? 0 : sim.time;
    sim.cloths.forEach((c, i) => {
      const { mesh, was } = this.list[i]!, g = mesh.geometry as THREE.BufferGeometry, table = sim.tables[c.table]!;
      // What lies still keeps its shape.
      if (c.state === was && (c.state === 'on' || c.state === 'floor')) return;
      this.list[i]!.was = c.state;
      mesh.position.set(c.x, 0, c.z);
      mesh.rotation.set(0, 0, 0);
      if (c.state === 'on') {
        // Flat on top, then down in folds.
        const top = table.r + 0.02;
        shape(g, (r, a) => {
          const u = r * 1.42, down = Math.max(0, u - 1), fold = 1 + down * (0.2 * Math.cos(a * 12) + 0.07 * Math.cos(a * 5 + i));
          const out = Math.min(1, u) * top + down * 0.12;
          return [Math.cos(a) * out * fold, TABLE_H + 0.004 - down * 1.05 - (u > 0.97 ? 0.012 : 0), Math.sin(a) * out * fold];
        });
      } else if (c.state === 'tow') {
        // From his tail to the far edge of the table: gathered at his end, spread out at the other.
        const b = sim.bull, from = { x: b.x - Math.cos(b.a) * 0.72, y: 1.12, z: b.z - Math.sin(b.a) * 0.72 }, dx = table.x - from.x, dz = table.z - from.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, long = d + table.r * 0.7;
        mesh.position.set(0, 0, 0);
        shape(g, (r, a) => {
          const s = (1 + Math.cos(a) * r) / 2, side = Math.sin(a) * r, wide = 0.05 + 0.9 * s ** 0.7, far = s * long;
          const bed = far > d - table.r ? TABLE_H + 0.05 : 0, rope = from.y + (TABLE_H - from.y) * s - Math.sin(Math.min(1, far / d) * Math.PI) * 0.3 + Math.sin(far * 7 - t * 22 + side * 3) * 0.05 * (1 - s * 0.5) - Math.abs(side) * 0.16;
          return [from.x + ux * far - uz * side * wide, Math.max(bed, rope), from.z + uz * far + ux * side * wide];
        });
      } else if (c.state === 'air') {
        shape(g, (r, a) => [Math.cos(a) * r * 1.15, c.y + 0.1 + (0.3 - r * r * 0.35) * Math.min(1, c.y) + Math.sin(r * 5 - t * 11 + Math.cos(a * 2) * 1.5) * 0.12 * r, Math.sin(a) * r * 1.15]);
      } else if (c.state === 'fan') {
        // Hooked over a blade by its middle, and out it flies the faster the fan turns.
        const fast = Math.min(1, sim.fan.left / 1.5);
        mesh.rotation.y = -turn;
        shape(g, (r, a) => { const out = r * (0.45 + 0.75 * fast); return [0.75 + Math.cos(a) * out, c.y - 0.06 - r * r * (1.1 - 0.75 * fast) + Math.sin(a * 3 + t * 9) * 0.1 * r, Math.sin(a) * out]; });
      } else shape(g, (r, a) => [Math.cos(a) * r * (1 + 0.1 * Math.cos(a * 3 + i)), 0.07 + 0.13 * (0.5 + 0.5 * Math.sin(r * 9 + a * 3 + i)) * (1 - r * 0.6), Math.sin(a) * r * (0.92 + 0.12 * Math.sin(a * 4))]);
    });
  }
}
