import * as THREE from 'three';
import type { Ground } from './ground';
import type { Thing } from './scenery';
import type { Point } from './util';

// Three's linear fog measures depth along the view axis, NOT range from
// the aircraft. A circular cutoff would expose gaps on the sides in a bank.
const HAZE = 535;
const small = /^(bush_|reeds|goat_|barrels|crates|sandbags)/;
interface Tile {
  group: THREE.Group;
  detail: { mesh: THREE.InstancedMesh; original: Float32Array }[];
  scale: number;
  last: number;
}

/** Extra cockpit tiles. The regular stream still owns the nearby ground,
 * including shadows, the down camera and all overhead rendering. */
export class Distance {
  private root = new THREE.Group();
  private tiles = new Map<number, Tile>();
  private frustum = new THREE.Frustum();
  private clip = new THREE.Matrix4();
  private sphere = new THREE.Sphere();
  private forward = new THREE.Vector3();
  private eye = new THREE.Vector3();
  private frame = 0;
  get active() { return this.root.visible; }

  constructor(private ground: Ground) {
    ground.group.add(this.root);
  }
  hide() {
    this.root.visible = false;
    this.root.removeFromParent();
  }

  sees(p: Point, radius: number): boolean {
    if (!this.active) return false;
    this.sphere.center.set(p.x, p.y, p.z);
    this.sphere.radius = radius;
    return this.frustum.intersectsSphere(this.sphere);
  }

  update(cam: THREE.PerspectiveCamera): void {
    if (!this.active) this.ground.group.add(this.root);
    this.root.visible = true;
    this.frame++;
    this.eye.copy(cam.position);
    cam.getWorldDirection(this.forward);
    this.frustum.setFromProjectionMatrix(this.clip.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    // Replace only the far plane; the sky itself needs the longer camera clip.
    this.frustum.planes[4].normal.copy(this.forward).negate();
    this.frustum.planes[4].constant = HAZE + this.forward.dot(this.eye);
    const bounds = new THREE.Box3().expandByPoint(this.eye);
    const corner = new THREE.Vector3();
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      corner.set(x, y, 0).applyMatrix4(cam.projectionMatrixInverse);
      bounds.expandByPoint(corner.multiplyScalar(-HAZE / corner.z).applyMatrix4(cam.matrixWorld));
    }
    bounds.expandByScalar(45);
    // Reuse Ground's exact grid, water shaders, instance transforms and
    // destruction IDs rather than reconstructing a second map from samples.
    const g = this.ground;
    const size = g['size'], half = g['land'].half;
    const cell = (v: number) => Math.floor((v + half) / size);
    const center = new THREE.Vector3();
    const box = new THREE.Box3();
    const halfTile = size / 2 + 35;
    for (let j = cell(bounds.min.z); j <= cell(bounds.max.z); j++) {
      for (let i = cell(bounds.min.x); i <= cell(bounds.max.x); i++) {
        center.set((i + .5) * size - half, 35, (j + .5) * size - half);
        const key = g['key'](center.x, center.z);
        if (g['squares'].has(key)) continue;
        // Include overhanging models and high ridges at the edges of the lens.
        box.min.set(center.x - halfTile, -35, center.z - halfTile);
        box.max.set(center.x + halfTile, 150, center.z + halfTile);
        if (!this.frustum.intersectsBox(box)) continue;
        const tile = this.tiles.get(key) ?? this.build(key, i, j);
        tile.last = this.frame;
        tile.group.visible = true;
        const depth = center.sub(this.eye).dot(this.forward);
        this.fade(tile, 1 - THREE.MathUtils.smoothstep(depth, 340, 460));
      }
    }
    for (const [key, tile] of this.tiles) {
      if (tile.last === this.frame) continue;
      tile.group.visible = false;
      if (this.frame - tile.last > 180) this.remove(key, tile);
    }
  }

  private build(key: number, i: number, j: number): Tile {
    const g = this.ground;
    const cells = g['size'] / g['land'].cell;
    const group = new THREE.Group();
    const tile: Tile = { group, detail: [], scale: 1, last: this.frame };
    g['makeSquare'](group, i * cells, j * cells);
    for (const [name, list] of g['stand'].get(key) ?? []) {
      const props = g['makeProps'](name, list);
      group.add(props);
      if (small.test(name)) props.traverse(o => {
        if (o instanceof THREE.InstancedMesh) tile.detail.push({ mesh: o, original: new Float32Array(o.instanceMatrix.array) });
      });
    }
    group.traverse(o => { o.castShadow = false; o.matrixAutoUpdate = false; });
    group.updateMatrixWorld(true);
    group.matrixWorldAutoUpdate = false;
    this.root.add(group);
    this.tiles.set(key, tile);
    return tile;
  }

  // Shrink small clutter in place until its whole batch can be skipped.
  // Buildings, trees and the coastline retain their silhouettes through fog.
  private fade(tile: Tile, scale: number): void {
    if (tile.scale === scale) return;
    tile.scale = scale;
    for (const { mesh, original } of tile.detail) {
      mesh.visible = scale > 0;
      if (!mesh.visible) continue;
      const a = mesh.instanceMatrix;
      for (let i = 0; i < original.length; i += 16)
        for (let k = i; k < i + 12; k++) a.array[k] = original[k] * scale;
      a.needsUpdate = true;
    }
  }

  broke(t: Thing): void {
    const key = this.ground['key'](t.x, t.z);
    const tile = this.tiles.get(key);
    if (tile) this.remove(key, tile);
  }
  private remove(key: number, tile: Tile): void {
    tile.group.removeFromParent();
    tile.group.traverse(o => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
      else if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.tiles.delete(key);
  }
  dispose(): void {
    for (const [key, tile] of this.tiles) this.remove(key, tile);
    this.root.removeFromParent();
  }
}