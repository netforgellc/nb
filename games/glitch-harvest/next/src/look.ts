// A page for judging the art with the game's own camera, before it goes into the game. Not part of the game.
import * as THREE from 'three';
import { PAD_R } from './board';
import { Ground } from './ground';
import { HopperModel, LOOKS, Robot, chip, loadModels, model, pieces, reflections, type Mood } from './models';
import { DogModel, HeliModel, Skulls, YetiModel } from './guests';
import { shade } from './shade';
import { tornTime } from './torn';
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
const hoppers = board.hoppers.map((h) => {
  const m = new HopperModel();
  m.root.position.set(h.body.x, 0, h.body.y);
  scene.add(m.root);
  return m;
});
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
/** Seconds since a skull was smashed. */
let smashed = Number(query.get('smashed') ?? -1);
if (query.has('bare')) document.body.classList.add('bare');
const nav = document.getElementById('nav')!;
const button = (words: string, act: () => void) => {
  const b = document.createElement('button');
  b.textContent = words;
  b.onclick = act;
  nav.append(b);
};
type Thing = 'robot' | 'hopper' | 'skull' | 'yeti' | 'heli' | 'dog';
const THINGS: Thing[] = ['skull', 'yeti', 'heli', 'dog', 'robot', 'hopper'];
let thing = (query.get('at') ?? 'skull') as Thing;
if (query.has('at')) near = true;
button('Close-up', () => {
  if (!near) return void ([near, thing] = [true, THINGS[0]]);
  const next = THINGS.indexOf(thing) + 1;
  if (next < THINGS.length) thing = THINGS[next];
  else near = false;
});
let calm = query.has('calm');
button('Calm glitches', () => (calm = !calm));
button('Smash a skull', () => (smashed = 0));
button('Low battery', () => (dark = dark ? 0 : 1));
button('Deliver', () => (given = 0));
button('Hopper opens', () => (opened = 0));
button('Next face', () => {
  const all: Mood[] = ['calm', 'happy', 'alarmed', 'dizzy', 'tired'];
  mood = all[(all.indexOf(mood || 'calm') + 1) % all.length];
});

// ---------- skulls and visitors ----------
const guests = query.get('set') !== '1';
const skulls = new Skulls(scene);
const [yeti, heli, dog] = [new YetiModel(), new HeliModel(), new DogModel(scene)];
if (guests) scene.add(yeti.root, heli.root);
const [RED, AMBER] = ['#ff2038', '#ffb02e'].map((c) => new THREE.Color(c));
const BLOCKS = ['#f3ead2', '#ff2bd6', '#00f0ff', '#1a0f2e'].map((c) => new THREE.Color(c));
const cubes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), 240);
cubes.frustumCulled = false;
cubes.setColorAt(0, new THREE.Color());
scene.add(cubes);
const spots = { skull: { x: home.x - 6.2, y: home.y + 1.2 }, yeti: { x: 0, y: 0 }, heli: { x: 0, y: 0 }, dog: { x: 0, y: 0 } };
/** Skulls: where from the pad, which way, and whether hunting. */
const flock: [number, number, number, boolean][] = [[-6.2, 1.2, 0.9, true], [4.6, -4.6, 2.2, false], [-10.8, -4, 0.4, false], [12.8, 6.2, 2.6, true], [-13.4, 7.6, -0.6, false], [6.6, 0.4, 1.7, false]];

function company(t: number, dt: number): void {
  if (!calm) tornTime.value = paused ? t : tornTime.value + dt;
  if (smashed >= 0) smashed = smashed > 1.6 ? -1 : smashed + dt;
  let n = 0;
  const cube = (x: number, y: number, z: number, big: number, color: THREE.Color, turn = 0) => {
    at.compose(v.set(x, y, z), q.setFromEuler(e.set(turn, turn * 1.3, 0)), size.setScalar(big));
    cubes.setMatrixAt(n, at);
    cubes.setColorAt(n++, color);
  };
  flock.forEach(([x, y, face, hunts], i) => {
    const [sx, sz] = [home.x + x + Math.sin(t * 0.5 + i) * 0.5, home.y + y + Math.cos(t * 0.4 + i * 2) * 0.4];
    const up = 0.98 + Math.sin(t * 2.6 + i) * 0.09;
    if (!i) [spots.skull.x, spots.skull.y] = [sx, sz];
    if (!i && smashed >= 0) {
      // Bursts into blocks, which fall and lie there for a moment
      for (let k = 0; k < 34; k++) {
        const a = k * 2.4;
        const f = 1.4 + (k % 5) * 0.7;
        const lift = 3 + (k % 4) * 1.3;
        const s = smashed;
        cube(sx + Math.cos(a) * (0.25 + f * Math.min(s, 0.8)), Math.max(0.09, up + ((k % 7) - 3) * 0.12 + lift * s - 9 * s * s), sz + Math.sin(a) * (0.25 + f * Math.min(s, 0.8)), (0.12 + (k % 4) * 0.05) * Math.min(1, (1.6 - s) * 2.5), BLOCKS[k % 5 === 4 ? 1 : k % 7 === 5 ? 2 : 0], s < 0.7 ? s * 5 + k : k);
      }
      return;
    }
    skulls.add(sx, up, sz, face + Math.sin(t * 0.7 + i) * 0.25, hunts ? 0.35 + Math.abs(Math.sin(t * 7 + i)) * 0.65 : 0.08, i * 13 + 1, hunts ? RED : AMBER);
    // A few loose pieces beside it
    const beat = Math.floor(tornTime.value * 1.6 + i);
    for (let k = 0; k < 3; k++) {
      const a = beat * 1.7 + k * 2.1 + i;
      cube(sx + Math.cos(a) * 0.85, up + Math.sin(a * 2) * 0.4, sz + Math.sin(a) * 0.7, 0.1 + (k % 2) * 0.05, BLOCKS[(k + beat) % 3]);
    }
  });
  skulls.done();
  const y = { x: home.x - 10.4 + Math.sin(t * 0.35) * 1.2, y: home.y + 4.2 + Math.cos(t * 0.35) * 0.8 };
  spots.yeti = y;
  yeti.pose(y.x, y.y, 0.55 + Math.sin(t * 0.35) * 0.3, t, query.get('yeti') === 'eat' || Math.sin(t * 0.3) < -0.7 ? 'eat' : 'chase');
  const h = { x: home.x + 9.2 + Math.sin(t * 0.4) * 1.5, y: home.y - 1.2 + Math.sin(t * 0.8) * 0.5 };
  spots.heli = h;
  heli.pose(h.x, 4.4, h.y, 2.55 + Math.sin(t * 0.4) * 0.15, t, 0.7);
  // The dog winds along a wavy round
  const path = (s: number) => ({ x: home.x + 8.6 + Math.cos(s) * 3.6, y: home.y + 8 + Math.sin(s) * 1.9 + Math.sin(s * 3) * 0.35 });
  const body: { x: number; y: number }[] = [];
  let [s, gone] = [t * 0.7, 0];
  for (let i = 0; i < 11; i++) {
    while (gone < i * 0.75) {
      const [a, b] = [path(s), path(s - 0.004)];
      gone += Math.hypot(a.x - b.x, a.y - b.y);
      s -= 0.004;
    }
    body.push(path(s));
  }
  const ahead = path(t * 0.7 + 0.03);
  dog.pose(body, Math.atan2(ahead.y - body[0].y, ahead.x - body[0].x), t);
  spots.dog = { x: home.x + 8.6, y: home.y + 7.6 };
  // Its loot rides on its back.
  loot = [body[8], body[9]];
  for (const [p, r, low, high] of [[y, 1.5, 0.6, 3.2], [{ x: h.x, y: h.y }, 2.6, 4, 5.6]] as const)
    for (let k = 0; k < 7; k++) {
      const beat = Math.floor(tornTime.value * 1.6 + k * 0.3);
      const a = beat * 2.3 + k * 0.9;
      cube(p.x + Math.cos(a) * r, low + ((k * 0.37 + beat * 0.21) % 1) * (high - low), p.y + Math.sin(a) * r * 0.7, 0.14 + (k % 3) * 0.07, BLOCKS[1 + ((k + beat) % 3)]);
    }
  cubes.count = n;
  cubes.instanceMatrix.needsUpdate = true;
  cubes.instanceColor!.needsUpdate = true;
}
let loot: { x: number; y: number }[] = [];
const size = new THREE.Vector3();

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
  loose.forEach(([k, x, y], i) => (guests && x > 5 && y > 1 ? 0 : put(k, home.x + x, 0.1 + Math.sin(t * 2.4 + i) * 0.07, home.y + 2 + y, t * 0.6 + i)));
  if (guests) {
    company(t, dt);
    loot.forEach((p, i) => put(i ? 'orange' : 'grapes', p.x, 0.86, p.y, i));
  }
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
  const it = { robot: me, hopper: { x: home.x, y: home.body.y + 0.6 }, skull: spots.skull, yeti: spots.yeti, heli: { x: spots.heli.x, y: spots.heli.y - 2 }, dog: spots.dog }[thing];
  const [fx, fz] = [focus.x + (it.x - focus.x) * zoom, focus.z + (it.y - focus.z) * zoom];
  const far = away * (1 - (thing === 'heli' ? 0.5 : thing === 'yeti' || thing === 'dog' ? 0.6 : 0.68) * zoom);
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
