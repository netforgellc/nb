// A page for judging the art with the game's own camera, before it goes into the game. Not part of the game.
import * as THREE from 'three';
import { PAD_R } from './board';
import { Ground } from './ground';
import { HopperModel, LOOKS, Robot, chip, loadModels, model, pieces, reflections, type Mood } from './models';
import { shade } from './shade';
import { KINDS, Sim, type Kind } from './sim';

const query = new URLSearchParams(location.search);
const PITCH = (56 * Math.PI) / 180;
const renderer = new THREE.WebGLRenderer({ antialias: true });
document.body.prepend(renderer.domElement);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#020805');
const camera = new THREE.PerspectiveCamera(32, 1, 1, 200);

await loadModels();
scene.environment = reflections(renderer);
scene.environmentIntensity = 0.55;
scene.add(new THREE.HemisphereLight('#a8c4ff', '#0c2a1c', 0.4));
const lamp = new THREE.DirectionalLight('#ffdcae', 2.7);
lamp.castShadow = true;
lamp.shadow.mapSize.set(2048, 2048);
Object.assign(lamp.shadow.camera, { left: -26, right: 26, top: 22, bottom: -22, near: 1, far: 80 });
lamp.shadow.bias = -0.0006;
lamp.shadow.normalBias = 0.03;
lamp.shadow.radius = 2;
scene.add(lamp, lamp.target);

const sim = new Sim(Number(query.get('seed')) || 3);
const { board } = sim;
// The way the robot drives here is kept clear.
board.parts = board.parts.filter((p) => p.kind === 'hopper' || Math.abs(p.x - board.hoppers[0].x) > 6.6 + p.hw || Math.abs(p.y - board.hoppers[0].y - 6) > 4 + p.hh);
const ground = new Ground(board, sim.seed);
scene.add(ground.root);
board.parts.forEach((p, i) => {
  if (p.kind === 'hopper') return;
  const g = p.kind === 'chip' ? chip(p.hw, p.hh, i) : model(p.kind);
  if (p.kind === 'resistor' && p.hh > p.hw) g.rotation.y = Math.PI / 2;
  g.position.set(p.x, 0, p.y);
  scene.add(g);
});
const COLORS = ['a', 'b', 'c'];
let color = COLORS.includes(query.get('color') ?? '') ? query.get('color')! : 'a';
const build = () =>
  board.hoppers.map((h) => {
    const m = new HopperModel(`hopper_${color}`);
    m.root.position.set(h.body.x, 0, h.body.y);
    scene.add(m.root);
    return m;
  });
let hoppers = build();
// The pad: twelve lit dashes, as in the concept picture
const pad = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.05, 0.15), new THREE.MeshBasicMaterial({ color: '#b4ff39', toneMapped: false }), 14);
for (let i = 0; i < 14; i++) {
  const a = (i / 14) * Math.PI * 2;
  pad.setMatrixAt(i, new THREE.Matrix4().makeRotationY(-a + Math.PI / 2).setPosition(Math.cos(a) * PAD_R, 0.04, Math.sin(a) * PAD_R));
}
const home = board.hoppers[0];
pad.position.set(home.x, 0, home.y);
scene.add(pad);

/** A soft glow that always faces the camera. */
const soft = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  f.addColorStop(0, 'rgba(255,255,255,1)');
  f.addColorStop(0.35, 'rgba(255,255,255,.3)');
  f.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = f;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
const glow = (color: string, size: number, much: number, x: number, y: number, z: number, to: THREE.Object3D = scene) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color, opacity: much, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  s.scale.setScalar(size);
  s.position.set(x, y, z);
  to.add(s);
  return s;
};
const mouth = new THREE.PointLight('#b8ff5a', 14, 12, 1.6);
mouth.position.set(home.x, 2.6, home.y + 1);
scene.add(mouth);
const mouthGlow = glow('#b4ff39', 1.9, 0.4, home.x, 1.75, home.body.y - 0.55);
const pool = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: soft, color: '#b4ff39', transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }));
pool.position.set(home.x, 0.03, home.y);
scene.add(pool);

const robot = new Robot();
scene.add(robot.root);
const beam = new THREE.PointLight('#7ff0ff', 3.2, 5, 1.8);
beam.position.set(1.3, 0.9, 0);
robot.root.add(beam);
glow('#ff4a3a', 0.9, 0.7, -0.11, 1.15, -0.31, robot.head);
// A few fruits riding in the basket
([['apple', -0.13, 0.17], ['orange', 0.1, -0.16], ['lemon', -0.05, -0.02]] as [Kind, number, number][]).forEach(([k, x, z], i) => {
  const f = model(k);
  f.scale.setScalar(0.62);
  f.position.set(-0.62 + x, 0.86 + i * 0.1, z);
  f.rotation.y = i * 2;
  robot.root.add(f);
});

// ---------- fruit, all drawn as many copies of one shape, as the game will ----------
const MOST = 90;
const swarms = new Map(KINDS.map((k) => [k, pieces(k).map((p) => {
  const m = new THREE.InstancedMesh(p.geometry, LOOKS[p.look], MOST);
  m.castShadow = m.receiveShadow = true;
  m.frustumCulled = false;
  scene.add(m);
  return m;
})]));
const line: Kind[] = ['crown', 'pineapple', 'melon', 'grapes', 'apple', 'orange', 'strawberry', 'lemon', 'cherry'];
const hub = { x: home.x, y: home.y + 6.2 };
const loose: [Kind, number, number][] = [
  ['cherry', -7, -1.5], ['melon', 7.5, 1.2], ['strawberry', -9.6, 2.5], ['lemon', 9.8, -2.8], ['grapes', 7.6, 5.4], ['orange', -8, 7.2], ['apple', 10.2, 5.4], ['pineapple', -11, 6.2], ['crown', 5.2, -4.4], ['strawberry', 0.4, 4.3], ['cherry', 13, 1], ['lemon', -13, -1.8], ['orange', -6.6, -6.4], ['apple', 3.8, -9.5], ['grapes', -13.6, -6], ['melon', 12.6, -7.5],
];
const at = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const v = new THREE.Vector3();
const one = new THREE.Vector3(1, 1, 1);

// ---------- what to look at ----------
let [near, dark, mood, paused] = [query.has('near'), query.has('dark') ? 1 : 0, (query.get('mood') ?? '') as Mood | '', query.has('t')];
/** Seconds since a delivery, and since the hopper opened. Below 0 when nothing is going on. */
let [given, opened] = [Number(query.get('given') ?? -1), Number(query.get('opened') ?? -1)];
let score = 4820;
if (query.has('bare')) document.body.classList.add('bare');
const nav = document.getElementById('nav')!;
const button = (words: string, act: () => void) => {
  const b = document.createElement('button');
  b.textContent = words;
  b.onclick = act;
  nav.append(b);
};
let atHopper = query.has('hopper');
button('Close-up', () => ([near, atHopper] = near && !atHopper ? [true, true] : [!near, false]));
button('Hopper color', () => {
  color = COLORS[(COLORS.indexOf(color) + 1) % COLORS.length];
  for (const h of hoppers) scene.remove(h.root);
  hoppers = build();
});
button('Low battery', () => (dark = dark ? 0 : 1));
button('Deliver', () => (given = 0));
button('Hopper opens', () => (opened = 0));
button('Next face', () => {
  const all: Mood[] = ['calm', 'happy', 'alarmed', 'dizzy', 'tired'];
  mood = all[(all.indexOf(mood || 'calm') + 1) % all.length];
});

let away = 30;
function resize(): void {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  const half = Math.tan((camera.fov * Math.PI) / 360);
  away = Math.max(17 / 2 / half / camera.aspect, (21 * Math.sin(PITCH)) / 2 / half);
}
addEventListener('resize', resize);
resize();

const focus = new THREE.Vector3(home.x, 0, home.y + 2);
let zoom = near ? 1 : 0;
function draw(t: number, dt: number): void {
  // Slow laps below the hopper, so every side shows
  const w = t * 0.45;
  const spot = (s: number) => ({ x: hub.x - Math.cos(s) * 5, y: hub.y + Math.sin(s) * 2.5 });
  const [me, soon] = [spot(w), spot(w + 0.02)];
  const face = Math.atan2(soon.y - me.y, soon.x - me.x);
  robot.root.position.set(me.x, 0, me.y);
  robot.root.rotation.y = -face;
  robot.head.rotation.set(0, Math.sin(t * 0.9) * 0.18, Math.sin(t * 6) * 0.015);
  robot.head.position.y = 1.26 + Math.sin(t * 9) * 0.012;
  robot.arms.forEach((a, i) => (a.rotation.z = Math.sin(t * 3 + i * 2) * 0.12));
  robot.feel(mood || (given >= 0 ? 'happy' : 'calm'), !mood && t % 3.4 < 0.12);

  const counts = new Map<Kind, number>();
  const put = (k: Kind, x: number, y: number, z: number, turn: number, lean = 0) => {
    const n = counts.get(k) ?? 0;
    counts.set(k, n + 1);
    at.compose(v.set(x, y, z), q.setFromEuler(e.set(lean, turn, 0)), one);
    for (const m of swarms.get(k)!) m.setMatrixAt(n, at);
  };
  let s = w;
  let gone = 0;
  line.forEach((k, i) => {
    const want = 1.35 + i * 0.95;
    while (gone < want) {
      const [a, b] = [spot(s), spot(s - 0.004)];
      gone += Math.hypot(a.x - b.x, a.y - b.y);
      s -= 0.004;
    }
    const p = spot(s);
    put(k, p.x, 0.04 + Math.max(0, Math.sin(t * 9 - i * 0.7)) * 0.1, p.y, i * 1.7, Math.sin(t * 9 - i * 0.7) * 0.05);
  });
  loose.forEach(([k, x, y], i) => put(k, home.x + x, 0.1 + Math.sin(t * 2.4 + i) * 0.07, home.y + 2 + y, t * 0.6 + i));
  for (const [k, ms] of swarms)
    for (const m of ms) {
      m.count = counts.get(k) ?? 0;
      m.instanceMatrix.needsUpdate = true;
    }

  if (given >= 0) given = given > 2.4 ? -1 : given + dt;
  if (opened >= 0) opened = opened > 3 ? -1 : opened + dt;
  ground.u.uWave.value.set(home.x, home.y, given);
  ground.u.uWaveAt.value = given * 24;
  // One slow run outwards, which fades as it goes
  ground.update(t, 0, opened < 0 ? -1 : opened * 22);
  const swallowing = given >= 0 && given < 1;
  if (swallowing) score += Math.round(dt * 2150);
  const shut = query.has('closed');
  hoppers.forEach((h, i) => h.set(i === 0 && !shut, score.toLocaleString('en-US'), i === 0 && swallowing ? 1 - ((given * 9) % 1) : 0));
  mouthGlow.visible = pad.visible = pool.visible = mouth.visible = !shut;
  mouthGlow.material.opacity = 0.3 + (swallowing ? 0.4 : 0) + (opened >= 0 ? 0.4 * Math.max(0, 1 - opened) : 0);

  shade.uDark.value += (dark - shade.uDark.value) * (paused ? 1 : 1 - Math.exp(-5 * dt));
  shade.uLights.value[0].set(me.x, me.y, 7.5);
  shade.uLights.value[1].set(home.x, home.y - 1.5, 6);
  scene.environmentIntensity = 0.5 * (1 - 0.6 * shade.uDark.value);

  zoom += ((near ? 1 : 0) - zoom) * (paused ? 1 : 1 - Math.exp(-4 * dt));
  const it = atHopper ? { x: home.x, y: home.body.y + 0.6 } : me;
  const [fx, fz] = [focus.x + (it.x - focus.x) * zoom, focus.z + (it.y - focus.z) * zoom];
  const far = away * (1 - 0.68 * zoom);
  camera.position.set(fx, Math.sin(PITCH) * far + 0.6 * zoom, fz + Math.cos(PITCH) * far);
  camera.lookAt(fx, 0.6 * zoom, fz);
  lamp.position.set(focus.x - 14, 19, focus.z + 5);
  lamp.target.position.copy(focus);
  renderer.render(scene, camera);
}

if (paused) {
  draw(Number(query.get('t')), 0);
  Object.assign(window, { ready: renderer.info.render });
} else {
  let last = performance.now();
  const frames = { n: 0, t: 0 };
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    draw(now / 1000, dt);
    frames.n++;
    if ((frames.t += dt) > 0.5) {
      document.getElementById('fps')!.textContent = `${Math.round(frames.n / frames.t)} fps`;
      frames.n = frames.t = 0;
    }
  });
}
