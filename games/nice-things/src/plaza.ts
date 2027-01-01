// Draws what only the square round the corner has: the bandstand with its lights, and the posters on the boards. The rules are in bandstand.ts.
import * as THREE from 'three';
import { HIGH, POST, RAIL, SIDE, type Corner } from './bandstand';
import { board } from './board';
import { model } from './models';

/** A bill pasted on the boards, a little crooked. */
export const poster = (): THREE.Mesh => board(1.7, 1.15, 180, (c, w, h) => {
  c.fillStyle = '#fff6e2'; c.fillRect(6, 6, w - 12, h - 12);
  c.strokeStyle = '#8f2640'; c.lineWidth = 7; c.strokeRect(18, 18, w - 36, h - 36);
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#8f2640';
  c.font = `${h * 0.34}px Playball, Georgia, serif`; c.fillText('Opening', w / 2, h * 0.34); c.fillText('soon', w / 2, h * 0.67);
});

const BULBS = 15;
/** One string of lights, from a lamp to the roof. */
interface String { at: THREE.Vector3[]; line: THREE.Line; first: number }

export class Bandstand {
  private posts: THREE.Group[] = [];
  private rails: (THREE.Group | null)[] = [];
  private roof = new THREE.Group();
  private see = 1;
  private skins: THREE.Material[] = [];
  private strings: String[] = [];
  private bulbs: THREE.InstancedMesh;
  private falls = 0;
  private m = new THREE.Matrix4();

  constructor(scene: THREE.Scene, sim: Corner) {
    model('bandstand', scene);
    for (let k = 0; k < 8; k++) {
      const a = (k + 0.5) * SIDE, c = k * SIDE;
      this.posts.push(model('bandpost', scene, Math.cos(a) * POST, HIGH, Math.sin(a) * POST));
      const rail = sim.rails[k] ? model('bandrail', scene, Math.cos(c) * RAIL, HIGH, Math.sin(c) * RAIL) : null;
      if (rail) rail.rotation.y = Math.PI / 2 - c;
      this.rails.push(rail);
    }
    // The roof fades while he is under it or behind it, so its materials are its own.
    model('bandroof', this.roof);
    this.roof.traverse((o) => { if (o instanceof THREE.Mesh) { const m = (o.material as THREE.Material).clone(); m.transparent = true; o.material = m; this.skins.push(m); } });
    scene.add(this.roof);

    const lamps = sim.town.fixed.filter((f) => f.model === 'lamp'), tints = [0xffe08a, 0xff9a5a, 0xfff1c4, 0x8fe0d4].map((c) => new THREE.Color(c)), dark = new THREE.LineBasicMaterial({ color: 0x3a3440 });
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), lamps.length * BULBS);
    lamps.forEach((l, i) => {
      const from = new THREE.Vector3(l.x, 3.75, l.z), t = Math.atan2(l.z, l.x), to = new THREE.Vector3(Math.cos(t) * 2.3, 2.75, Math.sin(t) * 2.3);
      const at = Array.from({ length: BULBS * 2 + 1 }, (_, k) => { const u = k / (BULBS * 2), p = from.clone().lerp(to, u); p.y -= Math.sin(u * Math.PI) * 0.75; return p; });
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(at), dark);
      line.frustumCulled = false;
      for (let k = 0; k < BULBS; k++) this.bulbs.setColorAt(i * BULBS + k, tints[k % 4]!);
      this.strings.push({ at, line, first: i * BULBS });
      scene.add(line);
    });
    this.bulbs.frustumCulled = false;
    scene.add(this.bulbs);
    this.hang(0);
  }

  /** Where the lights are, t seconds after the roof let go of them: they swing down and end up on the ground. */
  private hang(t: number): void {
    for (const s of this.strings) {
      const pos = s.line.geometry.getAttribute('position') as THREE.BufferAttribute, last = s.at.length - 1;
      s.at.forEach((p, k) => {
        // The lamp keeps its end.
        const loose = Math.min(1, (k / last) * 5), y = p.y + (Math.max(0.09, p.y - 4.9 * t * t) - p.y) * loose;
        pos.setY(k, y);
        if (k % 2) this.bulbs.setMatrixAt(s.first + (k - 1) / 2, this.m.makeTranslation(p.x, Math.max(0.08, y - 0.09), p.z));
      });
      pos.needsUpdate = true;
    }
    this.bulbs.instanceMatrix.needsUpdate = true;
  }

  draw(sim: Corner, dt: number): void {
    sim.posts.forEach((on, k) => { this.posts[k]!.visible = on; const r = this.rails[k]; if (r) r.visible = sim.rails[k]!; });
    const { roof, bull: b } = sim, hides = Math.abs(b.x) < 2.9 && b.z < 1.9 && b.z > -6.2;
    this.see += ((hides && roof.state === 'up' ? 0 : 1) - this.see) * (1 - Math.exp(-10 * dt));
    this.roof.visible = roof.state !== 'gone' && this.see > 0.03;
    this.roof.position.y = -roof.drop;
    this.roof.rotation.set(roof.drop * 0.06, 0, roof.drop * 0.09);
    for (const m of this.skins) { m.opacity = this.see; m.depthWrite = this.see > 0.6; }
    if (roof.state === 'up' || this.falls > 2) return;
    this.hang((this.falls += dt));
  }
}
