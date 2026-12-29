// The Castle: a great hall at night, lit by torches, candles and a fire, with the moon outside.
import * as THREE from 'three';
import { drift, motes } from './air';
import { HALF } from './fall';
import { TOP } from './game';
import { iron, noise, tex } from './pieces';

const FLOOR = -0.7;

/** The four coats of arms, painted on cloth. */
function arms(kind: number, long: boolean) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = long ? 640 : 300;
  const g = c.getContext('2d')!,
    [field, other, gold] = [['#7d1f1c', '#4e1010', '#d9a441'], ['#1f3b63', '#122541', '#d8d2c0'], ['#2f5132', '#1b331e', '#d9a441'], ['#6b2a55', '#421634', '#d8d2c0']][kind],
    h = c.height;
  g.fillStyle = field;
  g.fillRect(0, 0, 256, h);
  g.fillStyle = other;
  if (kind % 2) for (let y = 0; y < h; y += 128) for (let x = 0; x < 2; x++) g.fillRect(((x + y / 128) % 2) * 128, y, 128, 128);
  else g.fillRect(kind ? 0 : 128, 0, 128, h);
  g.strokeStyle = g.fillStyle = gold;
  g.lineWidth = 12;
  g.strokeRect(12, 12, 232, h - 24);
  g.save();
  g.translate(128, long ? 250 : 150);
  if (kind === 0) {
    // A tower
    g.fillRect(-42, -50, 84, 112);
    for (const x of [-52, -14, 24]) g.fillRect(x, -82, 28, 36);
    g.fillStyle = field;
    g.beginPath();
    g.arc(0, 28, 17, Math.PI, 0);
    g.lineTo(17, 62);
    g.lineTo(-17, 62);
    g.fill();
  } else if (kind === 1) {
    // A star
    g.beginPath();
    for (let i = 0; i < 16; i++) g.lineTo(Math.sin((i / 16) * 6.283) * (i % 2 ? 30 : 76), -Math.cos((i / 16) * 6.283) * (i % 2 ? 30 : 76));
    g.fill();
  } else if (kind === 2) {
    // Crossed keys
    for (const s of [-1, 1]) {
      g.save();
      g.rotate(s * 0.7);
      g.fillRect(-7, -60, 14, 128);
      g.fillRect(-7, 40, 34, 12);
      g.fillRect(-7, 58, 26, 12);
      g.beginPath();
      g.arc(0, -70, 20, 0, 7);
      g.lineWidth = 11;
      g.stroke();
      g.restore();
    }
  } else {
    // A crown
    g.beginPath();
    g.moveTo(-66, 44);
    for (const [x, y] of [[-74, -40], [-36, 2], [0, -62], [36, 2], [74, -40], [66, 44]]) g.lineTo(x, y);
    g.fill();
  }
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class Hall {
  group = new THREE.Group();
  private flames: THREE.Mesh[] = [];
  private torches: THREE.PointLight[] = [];
  private sway = { value: 0 };
  private hung: THREE.Group[] = [];
  private embers: THREE.Points;
  private fire?: THREE.PointLight;

  constructor(few: boolean) {
    this.walls();
    const warm = new THREE.PointLight('#ff8a3a', 34, 16, 1.7);
    warm.position.set(0, 6, -3.5);
    this.group.add(warm);
    this.floor();
    this.hearth();
    for (const [i, x] of [-15.2, 15.2].entries()) this.banner(i, x, 12.4, 1.8, 5.2, 0.85, -4.2);
    for (const [i, x] of [-2.2, 2.2].entries()) this.banner(i + 2, x, 12.6, 1.5, 4, 0.5);
    for (const s of [-1, 1]) this.candles(s * 11.9, 12.9);
    this.shield(11.9, 3, 1);
    this.embers = motes(few ? 60 : 130, 'vec3(1.0, 0.5, 0.18)');
    this.group.add(this.embers);
  }

  private walls() {
    const wallTex = [tex.wall, tex.wallN].map((t) => {
      const c = t.clone();
      c.repeat.set(5, 4);
      return c;
    });
    const back = new THREE.Mesh(
      new THREE.PlaneGeometry(56, 40),
      new THREE.MeshStandardMaterial({ map: wallTex[0], normalMap: wallTex[1], roughness: 1, color: '#6f675f', envMapIntensity: 0.3 }),
    );
    back.position.set(0, 8, -7);
    back.receiveShadow = true;
    this.group.add(back);

    // Tall windows with moonlight, and the shafts that fall through them
    const arch = (w: number, h: number) => {
      const s = new THREE.Shape();
      s.moveTo(-w, 0);
      s.lineTo(-w, h);
      s.quadraticCurveTo(-w * 0.9, h + w * 1.3, 0, h + w * 1.9);
      s.quadraticCurveTo(w * 0.9, h + w * 1.3, w, h);
      s.lineTo(w, 0);
      return s;
    };
    const night = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vP;
        void main() {
          vec2 c = abs(fract(vec2((vP.x + vP.y) * 1.9, (vP.x - vP.y) * 1.9)) - 0.5);
          float lead = smoothstep(0.42, 0.47, max(c.x, c.y));
          vec3 sky = mix(vec3(0.008, 0.015, 0.03), vec3(0.028, 0.05, 0.092), smoothstep(0.0, 7.0, vP.y));
          gl_FragColor = vec4(sky * (1.0 - 0.85 * lead), 1.0);
        }`,
    });
    const frame = new THREE.MeshStandardMaterial({ map: tex.stone, normalMap: tex.stoneN, color: '#4a443e', roughness: 1 });
    const shaft = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vU;
        void main() { float side = smoothstep(0.0, 0.35, vU.x) * smoothstep(1.0, 0.65, vU.x);
        gl_FragColor = vec4(vec3(0.16, 0.24, 0.42) * side * vU.y * (1.0 - smoothstep(0.75, 1.0, vU.y)) * 0.2, 1.0); }`.replace('smoothstep(1.0, 0.65, vU.x)', '(1.0 - smoothstep(0.65, 1.0, vU.x))'),
    });
    for (const x of [-12.75, -4.4, 0, 4.4, 12.75]) {
      const pane = new THREE.Mesh(new THREE.ShapeGeometry(arch(1.25, 6.6), 16), night);
      pane.position.set(x, 5, -6.9);
      const hole = arch(1.65, 6.75);
      hole.holes.push(arch(1.25, 6.6));
      const edge = new THREE.Mesh(new THREE.ExtrudeGeometry(hole, { depth: 0.7, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 14 }), frame);
      edge.position.set(x, 4.95, -7);
      edge.receiveShadow = true;
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 17), shaft);
      beam.position.set(x + 1.6, 5, -4.6);
      beam.rotation.z = 0.2;
      this.group.add(pane, edge, beam);
    }

    // The side walls, built from big stones, and more pillars further out for wide screens
    const stones = new THREE.MeshStandardMaterial({ map: tex.stone, normalMap: tex.stoneN, normalScale: new THREE.Vector2(1.3, 1.3), roughness: 1 });
    const all: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    for (const [x, z, w, d] of [[HALF + 0.9, -0.6, 1.8, 3.4], [-HALF - 0.9, -0.6, 1.8, 3.4], [15.3, -5.4, 2.4, 2], [-15.3, -5.4, 2.4, 2]]) {
      let y = -7,
        k = Math.round(x * 7);
      while (y < 23) {
        const h = 0.95 + noise(k) * 0.6,
          out = (noise(k + 50) - 0.5) * 0.08;
        all.push({
          m: new THREE.Matrix4().compose(new THREE.Vector3(x + Math.sign(x) * Math.abs(out), y + h / 2, z + out), new THREE.Quaternion(), new THREE.Vector3(w, h - 0.05, d)),
          c: new THREE.Color('#665c50').multiplyScalar(0.75 + noise(k + 9) * 0.5),
        });
        y += h;
        k++;
      }
    }
    const brick = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1, 1, 1, 1), stones, all.length);
    all.forEach((a, i) => {
      brick.setMatrixAt(i, a.m);
      brick.setColorAt(i, a.c);
    });
    brick.castShadow = brick.receiveShadow = true;
    this.group.add(brick);

    // The beam that the chains hang from
    const top = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2, 0.5, 1.1), new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color: '#7a5236', roughness: 0.8 }));
    top.position.set(0, TOP + 0.25, 0);
    top.castShadow = top.receiveShadow = true;
    this.group.add(top);

    // Torches
    const flame = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uT: { value: 0 } },
      vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vU; uniform float uT;
        void main() {
          float y = vU.y, x = (vU.x - 0.5) * 2.0;
          x += sin(y * 9.0 - uT * 11.0) * 0.16 * y + sin(y * 17.0 - uT * 17.0) * 0.07 * y;
          float w = 0.55 * sqrt(max(0.0, y * 1.4)) * pow(max(0.0, 1.0 - y), 0.8) * 1.5;
          float f = (1.0 - smoothstep(w * 0.35, w + 0.02, abs(x))) * step(0.02, w);
          gl_FragColor = vec4(mix(vec3(3.4, 1.0, 0.16), vec3(5.0, 2.9, 0.9), f * (1.0 - y)) * f, f);
        }`,
    });
    // None behind the field, where a flame could be taken for the ball
    for (const x of [-11.4, 11.4]) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.5), flame);
      f.position.set(x, 6.9, -5.9);
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.1, 0.5, 12), iron);
      cup.position.set(x, 6.05, -6.1);
      this.flames.push(f);
      this.group.add(f, cup);
      const l = new THREE.PointLight('#ff8a3a', 60, 15, 1.7);
      l.position.set(x, 7.2, -4.9);
      this.torches.push(l);
      this.group.add(l);
    }
  }

  /** Flagstones, and a long table with benches. */
  private floor() {
    const map = tex.wall.clone(),
      normalMap = tex.wallN.clone();
    map.repeat.set(9, 2.4);
    normalMap.repeat.set(9, 2.4);
    const f = new THREE.Mesh(new THREE.BoxGeometry(56, 14, 5), new THREE.MeshStandardMaterial({ map, normalMap, color: '#6a6058', roughness: 1 }));
    f.position.set(0, FLOOR - 7, -4.6);
    this.group.add(f);
    const oak = new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color: '#6d4a30', roughness: 0.8 }),
      box = (x: number, y: number, z: number, w: number, h: number, d: number, m: THREE.Material = oak) => {
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
        b.position.set(x, y, z);
        b.castShadow = b.receiveShadow = true;
        this.group.add(b);
      };
    box(11.9, FLOOR + 1.25, -4.3, 3.5, 0.2, 1.5);
    for (const x of [10.5, 13.3]) box(x, FLOOR + 0.6, -4.3, 0.3, 1.2, 1.2);
    box(11.9, FLOOR + 0.62, -3.1, 3, 0.14, 0.5);
    for (const x of [10.7, 13.1]) box(x, FLOOR + 0.3, -3.1, 0.2, 0.6, 0.45);
    // On it: jugs, a loaf, and two candles
    const tin = new THREE.MeshStandardMaterial({ color: '#9a968c', roughness: 0.35, metalness: 0.9, envMapIntensity: 2 }),
      turned = (x: number, points: [number, number][], m: THREE.Material) => {
        const o = new THREE.Mesh(new THREE.LatheGeometry(points.map(([a, b]) => new THREE.Vector2(a, b)), 20), m);
        o.position.set(x, FLOOR + 1.35, -4.2);
        o.castShadow = true;
        this.group.add(o);
      };
    turned(11, [[0, 0], [0.24, 0], [0.32, 0.3], [0.17, 0.62], [0.22, 0.8]], tin);
    for (const x of [11.5, 12.9]) turned(x, [[0, 0], [0.15, 0.02], [0.04, 0.1], [0.04, 0.24], [0.16, 0.36], [0.17, 0.58]], tin);
    const loaf = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 12), new THREE.MeshStandardMaterial({ color: '#a86c34', roughness: 0.9 }));
    loaf.scale.set(1.25, 0.62, 0.8);
    loaf.position.set(12.2, FLOOR + 1.52, -4.1);
    this.group.add(loaf);
    for (const x of [10.55, 13.3]) this.candle(this.group, x, FLOOR + 1.35, -4.4);
  }

  private wax = new THREE.MeshStandardMaterial({ color: '#d9c9a0', roughness: 0.7, emissive: '#5a3210' });
  private wick = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 1.7, 0.5) });
  private candle(to: THREE.Object3D, x: number, y: number, z: number) {
    const a = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.5, 10), this.wax),
      b = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), this.wick);
    a.position.set(x, y + 0.25, z);
    b.position.set(x, y + 0.63, z);
    b.scale.y = 2.1;
    to.add(a, b);
  }

  /** The fireplace on the left: a stone hood, logs, and a bed of embers. */
  private hearth() {
    const stone = new THREE.MeshStandardMaterial({ map: tex.stone, normalMap: tex.stoneN, color: '#7b7064', roughness: 1 }),
      all = new THREE.Group(),
      x = 0,
      box = (dx: number, y: number, z: number, w: number, h: number, d: number, m: THREE.Material = stone) => {
        const g = new THREE.BoxGeometry(w, h, d),
          uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / 2.4, (uv.getY(i) * h) / 2.4);
        const b = new THREE.Mesh(g, m);
        b.position.set(x + dx, y, z);
        b.castShadow = b.receiveShadow = true;
        all.add(b);
      };
    for (const s of [-1, 1]) box(s * 2.05, FLOOR + 1.35, -5.4, 0.8, 2.7, 2.2);
    box(0, FLOOR + 3, -5.3, 5.3, 0.7, 2.5);
    box(0, FLOOR + 0.12, -4.9, 5, 0.24, 2.8);
    box(0, FLOOR + 1.5, -6.6, 3.5, 3, 0.2, new THREE.MeshStandardMaterial({ color: '#15100d', roughness: 1 }));
    const hood = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 3.4, 3.4, 4, 1).rotateY(Math.PI / 4), stone);
    hood.scale.z = 0.5;
    hood.position.set(x, FLOOR + 5, -5.8);
    hood.receiveShadow = true;
    all.add(hood);
    const bark = new THREE.MeshStandardMaterial({ map: tex.bark, normalMap: tex.barkN, color: '#5a4232', roughness: 1, emissive: '#ff4a10', emissiveIntensity: 0.12 });
    for (const [dx, y, turn] of [[-0.5, 0.45, 0.12], [0.5, 0.47, -0.1], [0, 0.85, 0.04]]) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 2.1, 12).rotateZ(Math.PI / 2), bark);
      l.position.set(x + dx * 0.4, FLOOR + y, -5.3 + dx * 0.6);
      l.rotation.set(0, turn * 4, turn);
      all.add(l);
    }
    const m = this.flames[0].material;
    for (const [dx, w, h] of [[-0.55, 1, 1.5], [0.1, 1.3, 2.1], [0.65, 0.9, 1.3]]) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
      f.position.set(x + dx, FLOOR + 0.55 + h / 2, -5 + dx * 0.1);
      all.add(f);
    }
    all.scale.setScalar(0.68);
    all.position.set(-11.9, FLOOR * 0.32, -1.6);
    this.group.add(all);
    this.fire = new THREE.PointLight('#ff7a2c', 60, 13, 1.7);
    this.fire.position.set(-11.9, FLOOR + 1.3, -3.4);
    this.group.add(this.fire);
  }

  private banner(kind: number, x: number, top: number, wide: number, long: number, tone = 0.85, z = -6.2) {
    const g = new THREE.PlaneGeometry(wide, long, 6, 16).translate(0, -long / 2, 0),
      m = new THREE.MeshStandardMaterial({ map: arms(kind, true), color: new THREE.Color('#ffffff').multiplyScalar(tone), roughness: 0.95, side: THREE.DoubleSide, alphaTest: 0.5, transparent: false });
    m.onBeforeCompile = (s) => {
      s.uniforms.uSway = this.sway;
      s.vertexShader = 'uniform float uSway;\n' + s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float down = -position.y / ${long.toFixed(2)};
        transformed.z += (sin(uSway * 1.1 + position.x * 2.2 + position.y * 1.3 + ${x.toFixed(1)}) * 0.16 + sin(position.x * 5.0) * 0.05) * down;
        transformed.x += sin(uSway * 0.7 + position.y * 0.9 + ${x.toFixed(1)}) * 0.09 * down * down;`,
      );
      // The lower edge is cut to two points
      s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\nif (vMapUv.y < 0.13 * abs(abs(vMapUv.x - 0.5) * 4.0 - 1.0)) discard;');
    };
    m.customProgramCacheKey = () => `banner ${x} ${long}`;
    const b = new THREE.Mesh(g, m),
      rod = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, wide + 0.5, 10).rotateZ(Math.PI / 2), iron);
    b.position.set(x, top, z);
    rod.position.set(x, top + 0.03, z);
    b.receiveShadow = true;
    this.group.add(b, rod);
  }

  /** An iron ring with candles, on four chains. */
  private candles(x: number, y: number) {
    const g = new THREE.Group(),
      down = 24 - y;
    const ring = (r: number, h: number) => {
      const o = new THREE.Mesh(new THREE.TorusGeometry(r, 0.07, 8, 36).rotateX(Math.PI / 2), iron);
      o.position.y = -down + h;
      g.add(o);
    };
    ring(1.15, 0);
    ring(0.3, 1.7);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      this.candle(g, Math.cos(a) * 1.15, -down + 0.05, Math.sin(a) * 1.15);
    }
    const rod = (a: THREE.Vector3, b: THREE.Vector3) => {
      const o = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, a.distanceTo(b), 6), iron);
      o.position.copy(a).lerp(b, 0.5);
      o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      g.add(o);
    };
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.7;
      rod(new THREE.Vector3(Math.cos(a) * 1.15, -down, Math.sin(a) * 1.15), new THREE.Vector3(Math.cos(a) * 0.3, -down + 1.7, Math.sin(a) * 0.3));
    }
    rod(new THREE.Vector3(0, -down + 1.7, 0), new THREE.Vector3(0, 0, 0));
    const l = new THREE.PointLight('#ffb066', 30, 11, 1.7);
    l.position.set(0, -down + 0.8, 0);
    g.add(l);
    this.torches.push(l);
    g.position.set(x, 24, -4);
    this.group.add(g);
    this.hung.push(g);
  }

  /** A painted shield over two crossed swords. */
  private shield(x: number, y: number, kind: number) {
    const s = new THREE.Shape();
    s.moveTo(-0.7, 0.8);
    s.quadraticCurveTo(0, 0.95, 0.7, 0.8);
    s.lineTo(0.7, 0);
    s.quadraticCurveTo(0.6, -0.75, 0, -1.1);
    s.quadraticCurveTo(-0.6, -0.75, -0.7, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }),
      p = g.attributes.position,
      uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 1.5 + 0.5, (p.getY(i) + 1.1) / 2);
    const steel = new THREE.MeshStandardMaterial({ color: '#a4a9ad', roughness: 0.3, metalness: 0.9, envMapIntensity: 2.4 }),
      board = new THREE.Mesh(g, [new THREE.MeshStandardMaterial({ map: arms(kind, false), roughness: 0.55 }), steel]);
    board.position.set(x, y, -6.35);
    board.castShadow = board.receiveShadow = true;
    this.group.add(board);
    for (const k of [-1, 1]) {
      const sword = new THREE.Group(),
        blade = new THREE.Mesh(new THREE.BoxGeometry(0.13, 2.7, 0.03), steel),
        guard = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.1), iron),
        grip = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.45, 8), new THREE.MeshStandardMaterial({ color: '#4a2a1a', roughness: 0.9 })),
        knob = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), iron);
      blade.position.y = 0.55;
      guard.position.y = -0.82;
      grip.position.y = -1.08;
      knob.position.y = -1.36;
      sword.add(blade, guard, grip, knob);
      sword.position.set(x, y, -6.5);
      sword.rotation.z = k * 0.8;
      this.group.add(sword);
    }
  }

  step(t: number, px: number, steady: boolean) {
    drift(this.embers, t, px);
    this.torches.forEach((l, i) => (l.intensity = (i < 2 ? 52 : 26) + Math.sin(t * 9 + i * 4) * (i < 2 ? 6 : 1.5) + Math.sin(t * 23 + i) * (i < 2 ? 4 : 1)));
    if (this.fire) this.fire.intensity = 58 + Math.sin(t * 7) * 8 + Math.sin(t * 19) * 6;
    ((this.flames[0].material as THREE.ShaderMaterial).uniforms.uT as { value: number }).value = t;
    if (steady) return;
    this.sway.value = t;
    this.hung.forEach((g, i) => (g.rotation.z = Math.sin(t * 0.7 + i * 2) * 0.012));
  }
}
