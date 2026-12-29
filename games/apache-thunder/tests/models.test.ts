// @ts-expect-error The game itself has no use for Node's types
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';

/** Rough pictures from eight sides: the part of a model where you look through a missing face at something 15 cm or more behind it. */
function holes(root: THREE.Object3D): number {
  const t: Vector3[] = [];
  root.updateMatrixWorld(true);
  root.traverse((m) => {
    // Cards of leaves are drawn from both sides
    if (!(m instanceof THREE.Mesh) || (m.material as THREE.Material).side === THREE.DoubleSide) return;
    const g = m.geometry as THREE.BufferGeometry;
    for (let k = 0; k < g.index!.count; k++) t.push(new Vector3().fromBufferAttribute(g.attributes.position, g.index!.getX(k)).applyMatrix4(m.matrixWorld));
  });
  const box = new THREE.Box3().setFromPoints(t);
  const mid = box.getCenter(new Vector3());
  const R = box.getSize(new Vector3()).length() / 2;
  const G = 48;
  let seen = 0;
  let bad = 0;
  for (const way of [[0, -1, 0.01], [0, -0.78, -0.63], [0.45, -0.7, 0.55], [-0.45, -0.7, 0.55], [0.6, -0.7, -0.4], [-0.6, -0.7, -0.4], [0.7, -0.35, 0.6], [-0.7, -0.35, -0.6]]) {
    const d = new Vector3(...way).normalize();
    const u = new Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).normalize();
    const v = new Vector3().crossVectors(d, u);
    const front = new Float64Array(G * G).fill(Infinity);
    const back = new Float64Array(G * G).fill(Infinity);
    for (let k = 0; k < t.length; k += 3) {
      const [a, b, c] = [0, 1, 2].map((q) => {
        const e = t[k + q].clone().sub(mid);
        return [((e.dot(u) / R + 1) / 2) * G, ((e.dot(v) / R + 1) / 2) * G, e.dot(d)];
      });
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(area) < 1e-9) continue;
      const out = new Vector3().crossVectors(t[k + 1].clone().sub(t[k]), t[k + 2].clone().sub(t[k])).dot(d) < 0;
      const near = out ? front : back;
      for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); y <= Math.min(G - 1, Math.max(a[1], b[1], c[1])); y++)
        for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); x <= Math.min(G - 1, Math.max(a[0], b[0], c[0])); x++) {
          const [px, py] = [x + 0.5, y + 0.5];
          const i = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
          const j = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
          if (i < 0 || j < 0 || i + j > 1) continue;
          near[y * G + x] = Math.min(near[y * G + x], i * a[2] + j * b[2] + (1 - i - j) * c[2]);
        }
    }
    for (let q = 0; q < G * G; q++) {
      if (front[q] === Infinity && back[q] === Infinity) continue;
      seen++;
      if (back[q] < front[q] - 0.15) bad++;
    }
  }
  return (100 * bad) / seen;
}

it('has no models with missing faces', async () => {
  // Blender draws both sides of a face, the game only the outside. A face the wrong way round is a hole, and only shows in the game
  const b: Uint8Array = readFileSync('public/models.glb');
  const file = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer, '');
  const torn = [...file.scene.children].map((m) => [m.name, Math.round(holes(m) * 10) / 10] as const).filter(([, h]) => h > 3);
  expect(torn).toEqual([]);
}, 120000);
