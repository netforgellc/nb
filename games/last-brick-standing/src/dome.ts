// How the Great Dome looks. Every part follows its block, so what you see is what the ball hits.
import * as THREE from 'three';
import { DOME, RIB_HITS, RINGS } from './boss';
import { noise } from './pieces';
import type { Block } from './structure';

export class DomeModel {
  group = new THREE.Group();
  private parts: { b: Block; at: THREE.Group; glow?: THREE.MeshStandardMaterial }[] = [];
  private hub: THREE.Mesh;

  constructor(blocks: Block[]) {
    const { r } = DOME,
      iron = new THREE.MeshStandardMaterial({ color: '#8fae9c', roughness: 0.5, metalness: 0.4 }),
      brass = new THREE.MeshStandardMaterial({ color: '#d79a3e', roughness: 0.3, metalness: 0.9, envMapIntensity: 3 }),
      mirror = new THREE.MeshStandardMaterial({ color: '#6f868d', roughness: 0.42, metalness: 1, envMapIntensity: 1.6, emissive: '#1d363b' }),
      glass = ['#a8ece6', '#ffab3d', '#b57aff', '#58d27c'].map(
        (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.08, transparent: true, opacity: 0.55, envMapIntensity: 4, emissive: c, emissiveIntensity: 0.14, side: THREE.DoubleSide }),
      );
    const add = (to: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      to.add(o);
      return o;
    };
    for (const b of blocks) {
      if (!b.part) continue;
      const at = new THREE.Group(),
        i = b.order!;
      at.scale.setScalar(DOME.k);
      let glow;
      if (b.part === 'rib') {
        glow = iron.clone();
        const hot = brass.clone();
        hot.emissive = glow.emissive;
        add(at, new THREE.BoxGeometry(r - 1.3, 0.34, 0.62), glow, 0, 0, 0.1);
        add(at, new THREE.BoxGeometry(r - 1.3, 0.12, 0.8), hot, 0, 0, 0.1);
        for (const k of [-0.5, 0, 0.5]) add(at, new THREE.CylinderGeometry(0.3, 0.3, 0.86, 20).rotateX(Math.PI / 2), hot, k * (r - 1.9), 0, 0.1);
      } else if (b.part === 'pane') {
        let ring = 0,
          j = i;
        while (j >= RINGS[ring].n) j -= RINGS[ring++].n;
        const { from, deep, n } = RINGS[ring],
          half = Math.PI / n / 2 - 0.025,
          s = new THREE.Shape();
        // Drawn standing up, and moved so that its middle is where the block's is
        s.absarc(0, 0, from + deep, Math.PI / 2 - half, Math.PI / 2 + half, false);
        s.absarc(0, 0, from, Math.PI / 2 + half, Math.PI / 2 - half, true);
        const g = new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1, curveSegments: 8 });
        g.translate(0, -(from + deep / 2), 0);
        add(at, g, glass[(ring + Math.floor(noise(ring * 9 + Math.min(j, n - 1 - j)) * 4)) % 4], 0, 0, -0.5);
      } else if (b.part === 'mirror') {
        const wide = b.w / DOME.k;
        add(at, new THREE.BoxGeometry(wide, 0.2, 1), mirror, 0, 0, 0.1);
        for (const s of [-1, 1]) add(at, new THREE.BoxGeometry(0.09, 0.3, 1.08), brass, s * (wide / 2 - 0.05), 0, 0.1);
        add(at, new THREE.CylinderGeometry(0.17, 0.17, 1.2, 16).rotateX(Math.PI / 2), brass, 0, 0, 0.1);
      } else {
        const wide = b.w / DOME.k;
        add(at, new THREE.BoxGeometry(wide, 0.42, 1.3), iron);
        add(at, new THREE.BoxGeometry(wide, 0.14, 1.42), brass, 0, 0.26);
      }
      this.group.add(at);
      this.parts.push({ b, at, glow });
    }
    this.hub = add(this.group, new THREE.CylinderGeometry(0.85, 0.85, 0.7, 32, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).scale(DOME.k, DOME.k, DOME.k), brass, DOME.x, DOME.y + 0.1, 0.15);
  }

  /** `shake` says how much a part trembles right now. */
  draw(t: number, shake: (b: Block) => number) {
    for (const { b, at, glow } of this.parts) {
      at.visible = b.state !== 'gone';
      if (!at.visible) continue;
      const k = b.state === 'up' ? shake(b) * 0.05 : 0;
      at.position.set(b.x + Math.sin(t * 71 + b.id) * k, b.y + Math.sin(t * 83 + b.id * 2) * k, 0);
      at.rotation.z = b.a;
      // A rib glows hotter with every hit
      const hurt = 1 - b.hp / RIB_HITS;
      if (glow) glow.emissive.setRGB(1.5, 0.3, 0.05).multiplyScalar(hurt * hurt * (0.85 + Math.sin(t * 9 + b.id) * 0.15));
    }
    this.hub.visible = this.parts.some(({ b }) => b.part === 'sill' && b.state === 'up');
  }
  dispose() {
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}
