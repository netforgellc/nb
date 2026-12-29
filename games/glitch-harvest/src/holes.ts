// Tears: holes in the board with another place inside, and the sheet of ice for the whole board.
// The places have depth: they are looked up further down along the line of sight.
import * as THREE from 'three';
import { HALF_H, HALF_W } from './board';
import type { Rule } from './glitch';
import { shade } from './shade';

const RULE_NO: Record<Rule, number> = { ice: 0, wrap: 1, dark: 2, tilt: 3 };

const VERTEX = 'varying vec2 vAt; varying vec3 vWorld; void main() { vAt = position.xz; vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
const SHARED = `
  varying vec2 vAt;
  varying vec3 vWorld;
  uniform float uDark;
  uniform vec3 uLights[2];
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 71.7)); }
  /** How far it is to the nearest crack. */
  float crack(vec2 p) {
    vec2 c = floor(p);
    float a = 9., b = 9.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 k = c + vec2(x, y);
      float d = length(k + hash2(k) - p);
      if (d < a) { b = a; a = d; } else b = min(b, d);
    }
    return b - a;
  }
  /** How far things move sideways for each unit of depth. */
  vec2 slant() { vec3 r = vWorld - cameraPosition; return r.xz / -r.y; }
  vec3 ice(vec2 p) {
    // Long cracks, wobbling a little and fading in and out, with a fainter set deeper down
    vec2 w = p + .25 * vec2(sin(p.y * 2.1), sin(p.x * 1.7));
    float some = smoothstep(.35, .8, .5 + .5 * sin(p.x * .31 + 2.) * sin(p.y * .37 + p.x * .11));
    float top = (1. - smoothstep(.004, .022, crack(w * .19))) * (.25 + .75 * some);
    float low = 1. - smoothstep(.0, .05, crack((w + slant() * .9) * .27 + 9.));
    float cloud = .5 + .5 * sin(p.x * .7 + sin(p.y * .9) * 1.3) * sin(p.y * .6 + 1.);
    float shine = smoothstep(.965, 1., sin((p.x + p.y * .55) * .8 + cloud));
    return mix(vec3(.012, .075, .14), vec3(.045, .2, .31), cloud) + vec3(.03, .085, .12) * low + vec3(.34, .45, .5) * top + vec3(.8, .95, 1.) * shine * .09;
  }
  float lit() {
    float light = .035;
    for (int i = 0; i < 2; i++) light = max(light, 1. - smoothstep(uLights[i].z * .5, uLights[i].z, distance(vWorld.xz, uLights[i].xy)));
    return mix(1., light, uDark);
  }`;

const common = () => ({ uDark: shade.uDark, uLights: shade.uLights });

export class Hole {
  readonly root = new THREE.Group();
  private u = { ...common(), uR: { value: 1 }, uOpen: { value: 0 }, uTime: { value: 0 }, uRule: { value: 0 }, uTint: { value: new THREE.Color() } };
  private glow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private hole: THREE.Mesh;

  constructor(soft: THREE.Texture) {
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.hole = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: this.u,
        vertexShader: VERTEX,
        fragmentShader: `${SHARED}
          uniform float uR, uOpen, uTime, uRule;
          uniform vec3 uTint;
          vec3 sky(vec2 p) {
            vec3 c = mix(vec3(.004, .006, .03), vec3(.03, .015, .085), .5 + .5 * sin(p.x * .35 + sin(p.y * .3) * 2.));
            for (int i = 0; i < 2; i++) {
              vec2 q = (p + slant() * (4. + float(i) * 7.)) * (1.1 + float(i) * .7);
              vec2 k = floor(q);
              float n = hash(k + float(i) * 17.);
              vec2 at = k + .2 + .6 * hash2(k);
              float big = .05 + .07 * fract(n * 37.);
              c += step(.62, n) * smoothstep(big, 0., distance(q, at)) * (.65 + .35 * sin(uTime * .9 + n * 40.)) * vec3(.75, .87, 1.);
            }
            return c;
          }
          vec3 pit(vec2 p) {
            vec2 s = slant();
            for (int i = 0; i < 5; i++) {
              float k = float(i);
              float r = length(p + s * k * .42);
              float rim = uR * (1. - k * .17);
              // The wall of a step, or its top
              if (r > rim) return uTint * .3 * pow(.72, k);
              if (r > rim - uR * .17) return uTint * .62 * pow(.68, k) * (.85 + .15 * smoothstep(rim - uR * .17, rim, r));
            }
            return vec3(.012, .004, 0.);
          }
          vec3 tunnel(vec2 p) {
            float r = length(p) / uR;
            float turn = atan(p.y, p.x);
            float arms = .5 + .5 * sin(turn * 4. + log(r + .03) * 5. + uTime * 1.6);
            float rings = smoothstep(.55, .95, fract(-log(r + .03) * 1.3 - uTime * .35));
            vec3 c = mix(vec3(.02, .005, .09), uTint * .55, arms * arms) + uTint * rings * .22;
            return mix(c, vec3(.8, 1., 1.), smoothstep(.2, 0., r) * .8);
          }
          void main() {
            vec2 cell = floor(vAt * uR * 2.);
            vec2 p = vAt * uR;
            float n = hash(cell);
            float d = length((cell + .5) / 2.) / (uR * max(uOpen, .01));
            // The rim breaks up into blocks. Some of them are gone, and few have a color.
            if (d + (n - .5) * .3 > 1.1) discard;
            float edge = step(1., d + (n - .5) * .22 + .13);
            vec3 c = uRule < .5 ? ice(vWorld.xz) : uRule < 1.5 ? tunnel(p) : uRule < 2.5 ? sky(p) : pit(p);
            c += uTint * .35 * exp((length(p) / (uR * max(uOpen, .01)) - 1.) * 9.);
            float slow = hash(cell * 1.37 + 5.3 * floor(uTime * .5 + n * 7.) + 31.);
            vec3 block = slow < .035 ? vec3(.75, .03, .55) : slow < .07 ? vec3(0., .6, .7) : slow < .6 ? vec3(.012, .006, .03) : vec3(.012, .09, .05);
            gl_FragColor = vec4(mix(c, block, edge) * lit(), 1.);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.hole.renderOrder = 2;
    this.glow = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: soft, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.glow.renderOrder = 1;
    this.root.add(this.glow, this.hole);
  }

  set(rule: Rule, tint: string, x: number, z: number, r: number, open: number, time: number): void {
    this.root.position.set(x, 0.03, z);
    this.hole.scale.set(r, 1, r);
    this.glow.scale.setScalar(r * 4.4);
    this.glow.material.color.set(tint);
    this.glow.material.opacity = 0.3 * open;
    const { u } = this;
    u.uR.value = r;
    u.uOpen.value = open;
    u.uTime.value = time;
    u.uRule.value = RULE_NO[rule];
    u.uTint.value.set(tint);
  }
}

/** Ice over everything in view. */
export class Frost {
  private u = { ...common(), uMuch: { value: 0 }, uHalf: { value: new THREE.Vector2(HALF_W, HALF_H) } };
  readonly mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: this.u,
      vertexShader: VERTEX,
      fragmentShader: `${SHARED}
        uniform float uMuch;
        uniform vec2 uHalf;
        void main() {
          if (any(greaterThan(abs(vWorld.xz), uHalf))) discard;
          gl_FragColor = vec4(ice(vWorld.xz) * lit(), uMuch);
          #include <colorspace_fragment>
        }`,
    }),
  );
  constructor() {
    this.mesh.renderOrder = 1;
  }
  set(much: number, focus: THREE.Vector3, loop: boolean): void {
    this.mesh.visible = much > 0.01;
    this.mesh.position.set(focus.x, 0.025, focus.z);
    this.u.uMuch.value = much * 0.62;
    if (loop) this.u.uHalf.value.set(999, 999);
    else this.u.uHalf.value.set(HALF_W, HALF_H);
  }
}
