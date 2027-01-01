// Splashes of food on his coat. They are drawn once into a picture that is wrapped around him, so they follow every curve,
// lie on whatever he wears, and cost next to nothing.
import * as THREE from 'three';
import { MESS } from './grocery';

/** The picture: along his back from tail to chest, and once around him from belly to belly. In meters, and dots per meter. */
const LONG = 1.9, AROUND = 2.83, DOTS = 300, MIDDLE = 0.98;
/** Where they go, first to last: along him from tail to chest, and round him from his back (0) down either side (1, -1). */
const PLACES: [along: number, round: number][] = [[-0.3, 0.55], [0.22, -0.5], [0.24, 0.72], [-0.38, -0.62], [0.0, 0.12], [-0.05, 0.9], [-0.08, -0.85], [-0.5, 0.05], [0.3, 0.2], [-0.02, -0.3]];
const turn = (v: number): number => v - Math.floor(v);

export class Splats {
  private canvas = document.createElement('canvas');
  private picture: THREE.CanvasTexture;
  private made = new Map<THREE.Material, THREE.Material>();
  private shown = '';

  constructor() {
    this.canvas.width = Math.round(LONG * DOTS);
    this.canvas.height = Math.round(AROUND * DOTS);
    this.picture = new THREE.CanvasTexture(this.canvas);
    this.picture.generateMipmaps = false;
    this.picture.minFilter = THREE.LinearFilter;
    // Or there would be a dark rim around each.
    this.picture.premultiplyAlpha = true;
  }

  /** These parts of him get splashed from now on. */
  cover(parts: THREE.Object3D): void {
    parts.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.MeshStandardMaterial) || o.material.transparent) return;
      const plain = o.material;
      let m = this.made.get(plain);
      if (!m) {
        m = plain.clone();
        m.onBeforeCompile = (s) => {
          s.uniforms.splats = { value: this.picture };
          s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCoat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCoat = position;');
          s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCoat; uniform sampler2D splats;')
            .replace('#include <color_fragment>', `#include <color_fragment>
              vec4 splash = texture2D(splats, vec2(vCoat.x / ${LONG.toFixed(3)} + 0.5, 0.5 - atan(vCoat.z, vCoat.y - ${MIDDLE.toFixed(3)}) / 6.28319));
              // A frill stands out from him: there it would only be a smear.
              splash *= 1.0 - smoothstep(0.6, 0.68, length(vec2(vCoat.z, vCoat.y - ${MIDDLE.toFixed(3)})));
              if (splash.a > 0.01) diffuseColor.rgb = mix(diffuseColor.rgb, pow(splash.rgb / splash.a, vec3(2.2)), splash.a);`)
            .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.24, splash.a);');
        };
        this.made.set(plain, m);
      }
      o.material = m;
    });
  }

  draw(mess: number[], colors: THREE.Color[]): void {
    const now = mess.join();
    if (now === this.shown) return;
    this.shown = now;
    const g = this.canvas.getContext('2d')!;
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    mess.slice(0, MESS).forEach((tint, k) => {
      g.fillStyle = colors[tint]!.getStyle();
      // Over his back and flanks, none on top of another. Down is away from the middle, where his back is.
      const [along, side] = PLACES[k]!, x = (LONG / 2 + along) * DOTS, y = (AROUND / 2 + side * 0.86) * DOTS, r = (0.11 + 0.06 * turn(k * 0.37)) * DOTS, down = Math.sign(side);
      this.splash(g, x, y, r, k * 1.9 + 0.6, Math.abs(side) > 0.25 ? down : 0);
    });
    this.picture.needsUpdate = true;
  }

  private splash(g: CanvasRenderingContext2D, x: number, y: number, r: number, seed: number, down: number): void {
    const any = (n: number) => turn(Math.sin(seed * 12.9 + n * 78.2) * 437.5), dot = (px: number, py: number, pr: number) => { g.moveTo(px + pr, py); g.arc(px, py, pr, 0, 7); };
    g.beginPath();
    // Arms of uneven length around a round middle.
    const arms = 9 + Math.floor(any(1) * 4), tips = Array.from({ length: arms }, (_, i) => ({ a: ((i + (any(i + 2) - 0.5) * 0.6) / arms) * 6.283, far: r * (0.85 + any(i + 20) ** 2 * 0.75) }));
    const spot = (a: number, d: number): [number, number] => [x + Math.cos(a) * d, y + Math.sin(a) * d];
    tips.forEach((t, i) => {
      const next = tips[(i + 1) % arms]!, to = next.a + (i === arms - 1 ? 6.283 : 0), w = 0.11, low = (t.a + to) / 2;
      if (!i) g.moveTo(...spot(t.a - w, t.far));
      g.quadraticCurveTo(...spot(t.a, t.far * 1.12), ...spot(t.a + w, t.far));
      g.bezierCurveTo(...spot(t.a + w * 1.2, r * 0.7), ...spot(low, r * 0.62), ...spot(low, r * 0.68));
      g.bezierCurveTo(...spot(low, r * 0.62), ...spot(to - w * 1.2, r * 0.7), ...spot(to - w, next.far));
    });
    g.closePath();
    g.fill();
    g.beginPath();
    for (let i = 0; i < 6; i++) { const t = tips[Math.floor(any(i + 40) * arms)]!; dot(...spot(t.a + (any(i + 50) - 0.5) * 0.3, t.far * 1.15 + r * (0.12 + any(i + 60) * 0.4)), r * (0.05 + any(i + 70) * 0.09)); }
    // And it runs down his sides.
    if (down) for (let i = 0; i < 2; i++) {
      const px = x + (any(i + 80) - 0.5) * r * 1.1, w = r * (0.08 + any(i + 82) * 0.05), end = y + down * r * (1.1 + any(i + 84) * 0.8);
      g.rect(px - w, Math.min(y, end), w * 2, Math.abs(end - y));
      dot(px, end, w * 1.35);
    }
    g.fill();
  }
}
