import * as THREE from 'three';

const SIDES = 12, RINGS = 21, LENGTH = 2.5, MOUTH = 5.65;
const pole = new THREE.MeshStandardMaterial({ color: 0xbdb8a6, roughness: 0.65 });
const cloth = [0xbb3828, 0xe7dfcc].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.95, side: THREE.DoubleSide }));
const around = Array.from({ length: SIDES }, (_, i) => {
  const angle = i * 2 * Math.PI / SIDES;
  return [Math.cos(angle), Math.sin(angle)];
});

/** A fixed mast and an open sleeve, with a rigid mouth and a soft, tapered tail. */
export class Windsock extends THREE.Group {
  readonly cloth: THREE.Mesh<THREE.BufferGeometry>;
  private readonly mast = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 6, 8), pole);
  private readonly pos = new THREE.BufferAttribute(new Float32Array(RINGS * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage);

  private air: [number, number] | null = null;

  constructor() {
    super();
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', this.pos);
    const triangles: number[] = [];
    for (let i = 0; i < RINGS - 1; i++) {
      for (let j = 0; j < SIDES; j++) {
        const a = i * SIDES + j, b = i * SIDES + (j + 1) % SIDES;
        triangles.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
      }
    }
    shape.setIndex(triangles);
    // Four spans per stripe; adjoining stripes share the same vertices and normals.
    for (let i = 0; i < 5; i++) shape.addGroup(i * 4 * SIDES * 6, 4 * SIDES * 6, i % 2);
    shape.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, MOUTH, 0), LENGTH + 0.4);
    this.cloth = new THREE.Mesh(shape, cloth);
    this.name = 'windsock';
    this.mast.position.y = 3;
    this.mast.castShadow = this.cloth.castShadow = true;
    this.cloth.receiveShadow = true;
    this.add(this.mast, this.cloth);
    this.pose(0, 3, 0);
  }

  /** Integrate short, fixed-length spans. A gust lifts the sleeve; gravity pulls its far end down first. */
  pose(time: number, east: number, south: number): void {
    const speed = Math.hypot(east, south);
    const fill = THREE.MathUtils.smoothstep(speed, 0, 8);
    const heading = Math.atan2(south, east);
    const span = LENGTH / (RINGS - 1);
    let x = 0, y = MOUTH, z = 0;
    for (let i = 0; i < RINGS; i++) {
      const u = i / (RINGS - 1);
      // The ripple travels away from the hoop and gets looser towards the tip.
      const loose = u * u * (0.22 + 0.78 * (1 - fill)) * Math.min(1, speed / 2);
      const yaw = heading + loose * (0.43 * Math.sin(time * 8.2 - u * 7) + 0.18 * Math.sin(time * 12.3 - u * 12));
      const pitch = -1.51 * (1 - fill) * Math.sin(u * Math.PI / 2) ** 0.38 - 0.09 * u
        + loose * (0.48 * Math.sin(time * 9.7 - u * 9) + 0.16 * Math.sin(time * 14.8 - u * 15));
      const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
      if (i) {
        x += cp * cy * span;
        y += sp * span;
        z += cp * sy * span;
      }
      const radius = 0.35 - 0.25 * u;
      const open = 1 - 0.68 * Math.min(1, u * 2) * (1 - fill);
      for (let j = 0; j < SIDES; j++) {
        const [across, up] = around[j];
        const side = across * radius * open, tall = up * radius;
        this.pos.setXYZ(i * SIDES + j, x - sy * side - cy * sp * tall, y + cp * tall, z + cy * side - sy * sp * tall);
      }
    }
    this.pos.needsUpdate = true;
    this.cloth.geometry.computeVertexNormals();
  }

  /** The sleeve takes a moment to follow a change in airflow. */
  blow(time: number, dt: number, east: number, south: number): void {
    const air = (this.air ??= [east, south]);
    const k = 1 - Math.exp(-dt * 4.5);
    air[0] += (east - air[0]) * k;
    air[1] += (south - air[1]) * k;
    this.pose(time, ...air);
  }

  dispose(): void {
    this.mast.geometry.dispose();
    this.cloth.geometry.dispose();
  }
}
