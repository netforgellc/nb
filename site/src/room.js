import * as THREE from 'three';
import { CSS3DRenderer, CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GAMES, isNew } from './games.js';
import { SCALE, SIZE, makeCase } from './case.js';
import { CASE, RACK, hasCase } from './row.js';
import { sfx, isMuted, isWaiting, soundStarted, toggleMute, tryStart } from './sound.js';
import { Crt } from './crt.js';
import { Player, wait, calm, isDusty, markClean } from './player.js';

const $ = (s) => document.querySelector(s),
  stage = $('#stage'),
  V = (x, y, z) => new THREE.Vector3(x, y, z);
const css = new CSS3DRenderer();
stage.append(css.domElement);
const gl = new THREE.WebGLRenderer({ antialias: true, alpha: true });
gl.setPixelRatio(Math.min(devicePixelRatio, 2));
gl.shadowMap.enabled = true;
gl.shadowMap.type = THREE.PCFSoftShadowMap;
gl.toneMapping = THREE.ACESFilmicToneMapping;
gl.toneMappingExposure = 1.05;
stage.append(gl.domElement);
const scene = new THREE.Scene(),
  cssScene = new THREE.Scene(),
  cam = new THREE.PerspectiveCamera(34, 1, 0.1, 80);
scene.environment = new THREE.PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.28;

// ---------- helpers ----------
const mat = (color, roughness = 0.6, metalness = 0, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
function add(parent, geo, m, x = 0, y = 0, z = 0, shadow = true) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  o.receiveShadow = true;
  parent.add(o);
  return o;
}
const box = (w, h, d, r = 0.04) =>
  new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
function rr(path, x, y, w, h, r) {
  path.moveTo(x + r, y);
  path.lineTo(x + w - r, y);
  path.quadraticCurveTo(x + w, y, x + w, y + r);
  path.lineTo(x + w, y + h - r);
  path.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  path.lineTo(x + r, y + h);
  path.quadraticCurveTo(x, y + h, x, y + h - r);
  path.lineTo(x, y + r);
  path.quadraticCurveTo(x, y, x + r, y);
  return path;
}
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function decal(parent, text, w, h, color, x, y, z, rot, size = 60) {
  const t = canvasTex(512, Math.round((512 * h) / w), (c, W, H) => {
    c.fillStyle = color;
    c.font = `800 ${size}px Archivo, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, W / 2, H / 2);
  });
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({
      map: t,
      transparent: true,
      roughness: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  m.position.set(x, y, z);
  if (rot) m.rotation.set(...rot);
  parent.add(m);
  return m;
}
const ease = {
  io: (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2),
  out: (k) => 1 - (1 - k) ** 3,
  in: (k) => k * k,
  lin: (k) => k,
};
const tweens = new Set();
const tween = (ms, fn, e = ease.io) =>
  new Promise((done) => {
    if (calm.matches) ms = Math.min(ms, 1);
    tweens.add({ t0: performance.now(), ms, fn, e, done });
    wake();
  });

tryStart();
await Promise.all([
  document.fonts.load('900 60px Archivo'),
  document.fonts.load('700 20px "Martian Mono"'),
]);

// ---------- room ----------
const wood = (base, dark, seed) =>
  canvasTex(1024, 1024, (c, w, h) => {
    c.fillStyle = base;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) {
      const y = ((((Math.sin(i * 12.9 + seed) * 43758.5) % 1) + 1) % 1) * h;
      c.strokeStyle = dark;
      c.globalAlpha = 0.03 + 0.1 * ((Math.sin(i * 7.7) + 1) / 2);
      c.lineWidth = 1 + (i % 4);
      c.beginPath();
      c.moveTo(0, y);
      for (let x = 0; x <= w; x += 64) c.lineTo(x, y + Math.sin(x / 170 + i * 0.3 + seed) * 9);
      c.stroke();
    }
    c.globalAlpha = 0.5;
    c.fillStyle = dark;
    for (let k = 1; k < 4; k++) c.fillRect(0, (k * h) / 4, w, 3);
  });
const tableTex = wood('#8a5a34', '#2c1507', 3);
tableTex.wrapS = tableTex.wrapT = THREE.RepeatWrapping;
tableTex.repeat.set(2, 1.2);
add(
  scene,
  new THREE.BoxGeometry(30, 0.5, 13),
  mat('#ffffff', 0.5, 0, { map: tableTex }),
  0,
  -0.25,
  0.4,
  false,
);
const wallTex = canvasTex(512, 512, (c, w, h) => {
  c.fillStyle = '#35564f';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#2c4943';
  for (let x = 0; x < w; x += 64) c.fillRect(x, 0, 30, h);
  c.fillStyle = '#c99b4a';
  for (let x = 47; x < w; x += 64) c.fillRect(x, 0, 2, h);
});
wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping;
wallTex.repeat.set(7, 3);
add(
  scene,
  new THREE.PlaneGeometry(50, 24),
  mat('#ffffff', 0.95, 0, { map: wallTex }),
  0,
  6,
  -6.1,
  false,
);

const sky = new THREE.HemisphereLight('#ffe2b8', '#2a1a10', 0.5);
scene.add(sky);
const lamp = new THREE.SpotLight('#ffcf94', 330, 40, 0.62, 0.7, 1.9);
lamp.position.set(-7.5, 11, 8);
lamp.target.position.set(0.5, 0, 0.6);
lamp.castShadow = true;
lamp.shadow.mapSize.set(2048, 2048);
lamp.shadow.bias = -0.0004;
lamp.shadow.normalBias = 0.02;
lamp.shadow.radius = 5;
scene.add(lamp, lamp.target);
const rim = new THREE.PointLight('#8fb6ff', 18, 18, 1.8);
rim.position.set(7, 5, -2);
scene.add(rim);
/** 0 is night, with only the blue moonlight from behind. 1 is the lamp fully on. */
const setLamp = (k) => {
  sky.intensity = 0.5 * k;
  lamp.intensity = 330 * k;
  scene.environmentIntensity = 0.012 + 0.268 * k;
  rim.intensity = 42 - 24 * k;
};

// ---------- television ----------
const TV = V(0, 0, -2.35),
  SW = 3.9,
  SH = SW * 0.75,
  SC = V(-0.5, 2.18, TV.z + 0.02); // screen centre
const tv = new THREE.Group();
scene.add(tv);
{
  const shell = mat('#2b2622', 0.42),
    W = 5.5,
    H = 3.75,
    cx = 0,
    y0 = 0.2;
  const s = rr(new THREE.Shape(), cx - W / 2, y0, W, H, 0.28);
  s.holes.push(
    rr(new THREE.Path(), SC.x - SW / 2 + 0.03, SC.y - SH / 2 + 0.03, SW - 0.06, SH - 0.06, 0.2),
  );
  add(
    tv,
    new THREE.ExtrudeGeometry(s, {
      depth: 0.36,
      bevelEnabled: true,
      bevelSize: 0.05,
      bevelThickness: 0.06,
      bevelSegments: 4,
      curveSegments: 10,
    }),
    shell,
    0,
    0,
    TV.z + 0.08,
  );
  const woodTex = wood('#6b3f20', '#1f0d04', 9);
  add(
    tv,
    box(W + 0.12, H + 0.1, 2.3, 0.2),
    mat('#ffffff', 0.45, 0, { map: woodTex }),
    cx,
    y0 + H / 2,
    TV.z - 1.2,
  );
  for (const x of [-2, 2])
    add(tv, new THREE.CylinderGeometry(0.13, 0.1, 0.24, 16), mat('#171310'), x, 0.1, TV.z);
  // control column: channel dial, volume dial, speaker slots
  const px = 2.16,
    fz = TV.z + 0.52,
    chrome = mat('#c9c4b8', 0.25, 0.9);
  add(tv, box(0.92, 3.1, 0.04, 0.02), mat('#4b443c', 0.5), px, SC.y - 0.02, fz - 0.01);
  for (let i = 0; i < 9; i++)
    add(
      tv,
      box(0.66, 0.045, 0.03, 0.01),
      mat('#120f0c', 0.9),
      px,
      0.86 + i * 0.12,
      fz + 0.015,
      false,
    );
  decal(tv, 'NB-TV', 0.6, 0.16, '#d8c8a4', px, 2.02, fz + 0.03, null, 96);
  const antenna = mat('#b9b5aa', 0.25, 0.95);
  for (const s of [-1, 1]) {
    const a = add(
      tv,
      new THREE.CylinderGeometry(0.018, 0.03, 2.7, 8),
      antenna,
      s * 0.62,
      5.05,
      TV.z - 1.2,
    );
    a.rotation.z = -s * 0.42;
  }
  add(tv, new THREE.SphereGeometry(0.3, 24, 12, 0, 7, 0, 1.6), shell, 0, 3.95, TV.z - 1.2);
  const dial = (y, name) => {
    const g = new THREE.Group();
    g.position.set(px, y, fz + 0.03);
    tv.add(g);
    const k = add(g, new THREE.CylinderGeometry(0.27, 0.3, 0.14, 32), chrome, 0, 0, 0.07);
    k.rotation.x = Math.PI / 2;
    add(g, box(0.09, 0.46, 0.1), chrome, 0, 0, 0.17);
    g.userData.hit = name;
    return g;
  };
  tv.userData.ch = dial(3.18, 'channel');
  tv.userData.vol = dial(2.45, 'volume');
}
// The screen: a hole cut through the 3D picture, the real game page behind it, and a glass layer in front.
const crtEl = Object.assign(document.createElement('div'), { className: 'crt' });
crtEl.innerHTML = '<div class="lines"></div>';
const cssObj = new CSS3DObject(crtEl);
cssObj.position.copy(SC);
cssObj.scale.setScalar(SW / 1024);
cssScene.add(cssObj);
crtEl.style.pointerEvents = 'none';
const hole = add(
  scene,
  new THREE.PlaneGeometry(SW, SH),
  new THREE.MeshBasicMaterial({
    color: 0,
    opacity: 0,
    transparent: true,
    blending: THREE.NoBlending,
  }),
  SC.x,
  SC.y,
  SC.z,
  false,
);
hole.renderOrder = 1;
const crt = new Crt(),
  crtTex = new THREE.CanvasTexture(crt.canvas);
crtTex.magFilter = THREE.NearestFilter;
crtTex.colorSpace = THREE.SRGBColorSpace;
const glass = add(
  scene,
  new THREE.PlaneGeometry(SW, SH),
  new THREE.MeshBasicMaterial({ map: crtTex, transparent: true, toneMapped: false }),
  SC.x,
  SC.y,
  SC.z + 0.01,
  false,
);
glass.renderOrder = 2;
glass.receiveShadow = false;
glass.userData.hit = 'tv';
const shine = canvasTex(256, 192, (c) => {
  const g = c.createLinearGradient(0, 0, 150, 190);
  g.addColorStop(0, 'rgba(255,240,215,.2)');
  g.addColorStop(0.3, 'rgba(255,240,215,.05)');
  g.addColorStop(0.31, 'rgba(255,240,215,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 192);
});
const sheen = add(
  scene,
  new THREE.PlaneGeometry(SW, SH),
  new THREE.MeshBasicMaterial({ map: shine, transparent: true, toneMapped: false }),
  SC.x,
  SC.y,
  SC.z + 0.02,
  false,
);
sheen.renderOrder = 3;
const glow = new THREE.PointLight('#5a78ff', 0, 11, 1.6);
glow.position.set(SC.x, SC.y - 0.2, SC.z + 1.5);
scene.add(glow);
let glowBase = 0;
const setGlow = (color, power) => {
  if (color) glow.color.set(color);
  glowBase = power;
};

// ---------- console ----------
const con = new THREE.Group();
con.position.set(0, 0, 0.75);
scene.add(con);
const CW = 3.3,
  CD = 2.1,
  TOP = 0.86,
  SLOTZ = -0.28,
  SLW = 1.3,
  SLD = 0.34;
const cream = mat('#cfc8b4', 0.55),
  steel = mat('#363b34', 0.6),
  dark = mat('#0b0c0a', 0.95),
  red = mat('#c5361f', 0.45);
{
  add(con, box(CW + 0.12, 0.34, CD + 0.1, 0.07), steel, 0, 0.2, 0);
  const s = rr(new THREE.Shape(), -CW / 2, -CD / 2, CW, CD, 0.16);
  s.holes.push(rr(new THREE.Path(), -SLW / 2, -SLOTZ - SLD / 2, SLW, SLD, 0.03));
  const lid = add(
    con,
    new THREE.ExtrudeGeometry(s, {
      depth: 0.44,
      bevelEnabled: true,
      bevelSize: 0.035,
      bevelThickness: 0.035,
      bevelSegments: 4,
    }),
    cream,
    0,
    0.385,
    0,
  );
  lid.rotation.x = -Math.PI / 2;
  add(
    con,
    new THREE.BoxGeometry(SLW + 0.04, 0.5, SLD + 0.04),
    new THREE.MeshStandardMaterial({ color: '#0b0c0a', side: THREE.BackSide, roughness: 1 }),
    0,
    0.62,
    SLOTZ,
    false,
  );
  // raised collar around the slot, vents either side
  for (const z of [-1, 1])
    add(con, box(SLW + 0.32, 0.09, 0.11, 0.03), steel, 0, TOP + 0.03, SLOTZ + z * (SLD / 2 + 0.07));
  for (const x of [-1, 1])
    add(con, box(0.13, 0.09, SLD + 0.24, 0.03), steel, x * (SLW / 2 + 0.09), TOP + 0.03, SLOTZ);
  for (const x of [-1, 1])
    for (let i = 0; i < 6; i++)
      add(con, box(0.5, 0.02, 0.05, 0.008), dark, x * 1.22, TOP + 0.002, -0.78 + i * 0.13, false);
  add(con, box(0.72, 0.03, 0.2, 0.01), mat('#ffb62a', 0.5), -1.16, TOP + 0.005, 0.72);
  decal(
    con,
    "NATE'S BOX",
    0.68,
    0.16,
    '#2a1f06',
    -1.16,
    TOP + 0.024,
    0.72,
    [-Math.PI / 2, 0, 0],
    74,
  );
  for (const x of [-0.42, 0.42]) {
    add(con, box(0.46, 0.2, 0.06, 0.03), dark, x, 0.21, CD / 2 + 0.05);
    for (let i = 0; i < 5; i++)
      add(
        con,
        new THREE.CylinderGeometry(0.018, 0.018, 0.03, 8),
        mat('#d9b45a', 0.3, 0.9),
        x - 0.14 + i * 0.07,
        0.21,
        CD / 2 + 0.09,
        false,
      ).rotation.x = Math.PI / 2;
  }
}
const flaps = [-1, 1].map((s) => {
  const p = new THREE.Group();
  p.position.set(0, TOP - 0.03, SLOTZ + (s * SLD) / 2);
  con.add(p);
  add(p, box(SLW - 0.03, 0.025, SLD / 2 - 0.01, 0.008), mat('#23261f', 0.7), 0, 0, (-s * SLD) / 4);
  p.userData.s = s;
  return p;
});
const setFlaps = (k) =>
  flaps.forEach((f) => {
    f.rotation.x = f.userData.s * k * 1.45 * -1;
  });
function key(name, x, w, m, label) {
  add(con, box(w + 0.1, 0.02, 0.4, 0.008), dark, x, TOP + 0.002, 0.62, false);
  const g = new THREE.Group();
  g.position.set(x, TOP + 0.05, 0.62);
  con.add(g);
  add(g, box(w, 0.12, 0.3, 0.035), m, 0, 0, 0);
  g.userData = { hit: name, y: TOP + 0.05 };
  decal(con, label, 0.46, 0.12, '#3b3f35', x, TOP + 0.012, 0.92, [-Math.PI / 2, 0, 0], 92);
  return g;
}
const btn = {
  power: key('power', -0.42, 0.36, red, 'POWER'),
  eject: key('eject', 0.25, 0.42, mat('#8b8674', 0.55), 'EJECT'),
  reset: key('reset', 0.92, 0.36, mat('#8b8674', 0.55), 'RESET'),
};
const led = add(
  con,
  new THREE.SphereGeometry(0.045, 16, 12),
  new THREE.MeshStandardMaterial({ color: '#3a0d08', emissive: '#ff2a12', emissiveIntensity: 0 }),
  1.42,
  TOP + 0.01,
  0.62,
  false,
);
// The red light's halo, for the dark room
const halo = new THREE.Sprite(
  new THREE.SpriteMaterial({
    map: canvasTex(64, 64, (c) => {
      const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, '#ff4a2a');
      g.addColorStop(0.25, '#8a1408');
      g.addColorStop(1, '#000');
      c.fillStyle = g;
      c.fillRect(0, 0, 64, 64);
    }),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }),
);
halo.position.copy(led.position);
halo.scale.setScalar(0.7);
halo.visible = false;
con.add(halo);
const poke = async (b) => {
  sfx.button();
  await tween(70, (k) => {
    b.position.y = b.userData.y - 0.06 * k;
  });
  await tween(130, (k) => {
    b.position.y = b.userData.y - 0.06 * (1 - k);
  });
};

// ---------- controller ----------
const padG = new THREE.Group();
padG.position.set(3.3, 0.02, 0.35);
padG.rotation.y = -0.28;
scene.add(padG);
const padBtn = {};
{
  add(padG, box(1.7, 0.2, 0.78, 0.1), cream, 0, 0.12, 0);
  add(padG, box(1.52, 0.03, 0.58, 0.014), steel, 0, 0.225, 0);
  const dp = new THREE.Group();
  dp.position.set(-0.5, 0.27, 0);
  padG.add(dp);
  add(dp, box(0.4, 0.09, 0.135, 0.02), dark);
  add(dp, box(0.135, 0.09, 0.4, 0.02), dark);
  padBtn.dpad = dp;
  for (const [n, x, z] of [
    ['b', 0.34, 0.07],
    ['a', 0.62, -0.03],
  ]) {
    const b = add(padG, new THREE.CylinderGeometry(0.105, 0.105, 0.09, 24), red, x, 0.27, z);
    b.userData.y = 0.27;
    padBtn[n] = b;
  }
  const st = add(padG, box(0.2, 0.05, 0.075, 0.02), dark, 0, 0.255, 0.06);
  st.userData.y = 0.255;
  padBtn.start = st;
  const cord = new THREE.CatmullRomCurve3([
    V(0.42, 0.21, 1.9),
    V(0.6, 0.06, 2.3),
    V(1.6, 0.05, 2.25),
    V(2.1, 0.05, 1.1),
    V(2.25, 0.05, -0.4),
    V(2.9, 0.06, -0.8),
    V(3.35, 0.13, -0.04),
  ]);
  add(scene, new THREE.TubeGeometry(cord, 80, 0.035, 8), mat('#1a1b18', 0.6));
  add(
    scene,
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        V(-1.2, 0.25, -0.3),
        V(-1.5, 0.05, -0.75),
        V(-1.95, 0.05, -0.85),
        V(-2.05, 0.06, -1.7),
        V(-2.6, 0.3, -3.8),
      ]),
      60,
      0.035,
      8,
    ),
    mat('#1a1b18', 0.6),
  );
}
const lit = new Set();
const player = new Player(crtEl, (b, down) => {
  down ? lit.add(b) : lit.delete(b);
  padBtn.dpad.rotation.set(
    (lit.has('down') - lit.has('up')) * 0.16,
    0,
    (lit.has('left') - lit.has('right')) * 0.16,
  );
  if (padBtn[b]) padBtn[b].position.y = padBtn[b].userData.y - (down ? 0.035 : 0);
  wake();
});

// ---------- cartridges ----------
const img = (src) =>
  new Promise((r) => {
    const i = new Image();
    i.onload = () => r(i);
    i.onerror = () => r(null);
    i.src = src;
  });
const CASED = hasCase(GAMES.length);
const RACKED = Math.min(RACK, GAMES.length);
const RACK_W = RACKED * 1.32 + 0.3;
const HW = 1.12,
  HH = 1.24,
  SEAT = 0.42 - 0.16; // seated height of the cartridge base
const pinTex = canvasTex(256, 32, (c) => {
  c.fillStyle = '#1f5a34';
  c.fillRect(0, 0, 256, 32);
  c.fillStyle = '#e2bb55';
  for (let i = 0; i < 18; i++) c.fillRect(6 + i * 14, 0, 9, 32);
});
const shape = new THREE.Shape();
{
  const w = HW / 2,
    n = 0.5,
    r = 0.09;
  shape.moveTo(-n, 0);
  shape.lineTo(n, 0);
  shape.lineTo(n, 0.24);
  shape.lineTo(w, 0.3);
  shape.lineTo(w, HH - r);
  shape.quadraticCurveTo(w, HH, w - r, HH);
  shape.lineTo(-w + r, HH);
  shape.quadraticCurveTo(-w, HH, -w, HH - r);
  shape.lineTo(-w, 0.3);
  shape.lineTo(-n, 0.24);
  shape.closePath();
}
const cartGeo = new THREE.ExtrudeGeometry(shape, {
  depth: 0.15,
  bevelEnabled: true,
  bevelSize: 0.022,
  bevelThickness: 0.022,
  bevelSegments: 3,
  curveSegments: 8,
});
cartGeo.translate(0, 0, -0.075);
const newTex = canvasTex(256, 128, (c, w, h) => {
  c.fillStyle = '#ffe03a';
  c.beginPath();
  rr(c, 4, 4, w - 8, h - 8, 18);
  c.fill();
  c.fillStyle = '#b3141c';
  c.font = '900 84px Archivo';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('NEW', w / 2, h / 2 + 5);
});
const carts = await Promise.all(
  GAMES.map(async (g, i) => {
    const o = new THREE.Group(),
      m = mat(g.shell, 0.48),
      art = await img(`art/${g.slug}.svg`);
    add(o, cartGeo, m);
    const tex = canvasTex(720, 720, (c) => {
      c.fillStyle = g.bg;
      c.fillRect(0, 0, 720, 720);
      if (art) c.drawImage(art, 0, 0, 720, 420);
      c.textBaseline = 'alphabetic';
      let size = 118;
      c.font = `900 ${size}px Archivo`;
      if ('fontStretch' in c) c.fontStretch = 'expanded';
      while (Math.max(...g.name.map((n) => c.measureText(n.toUpperCase()).width)) > 650)
        c.font = `900 ${--size}px Archivo`;
      g.name.forEach((n, k) => {
        const y = 536 + k * size * 0.94;
        c.fillStyle = 'rgba(255,255,255,.25)';
        c.fillText(n.toUpperCase(), 37, y + 3);
        c.fillStyle = g.glow;
        c.fillText(n.toUpperCase(), 34, y);
      });
    });
    const lab = add(
      o,
      new THREE.PlaneGeometry(0.88, 0.88),
      mat('#ffffff', 0.34, 0, { map: tex }),
      0,
      0.72,
      0.0985,
      false,
    );
    for (const s of [-1, 1])
      for (let k = 0; k < 7; k++)
        add(o, box(0.055, 0.03, 0.02, 0.008), m, s * 0.505, 0.48 + k * 0.085, 0.1, false);
    add(
      o,
      new THREE.PlaneGeometry(0.8, 0.12),
      mat('#ffffff', 0.3, 0.7, { map: pinTex }),
      0,
      0.07,
      0.0985,
      false,
    );
    const back = add(
      o,
      new THREE.PlaneGeometry(0.8, 0.4),
      mat('#d8d2c0', 0.7, 0, {
        map: canvasTex(400, 200, (c) => {
          c.fillStyle = '#d8d2c0';
          c.fillRect(0, 0, 400, 200);
          c.fillStyle = '#222';
          c.font = '800 34px Archivo';
          c.fillText('DO NOT BLOW', 24, 60);
          c.font = '500 25px Archivo';
          c.fillText('(everyone does)', 24, 98);
          c.fillText(g.no, 24, 170);
        }),
      }),
      0,
      0.75,
      -0.0985,
      false,
    );
    back.rotation.y = Math.PI;
    if (isNew(g)) {
      const s = new THREE.PlaneGeometry(0.36, 0.18);
      add(o, s, mat('#ffffff', 0.5, 0, { map: newTex, transparent: true }), 0.37, 1.1, 0.107, false).rotation.z = -0.16;
    }
    const twin = o.clone(); // the copy that lies in the case
    const racked = i < RACKED;
    const home = { p: V((i - (RACKED - 1) / 2) * 1.32, 0.13, 3.42), r: V(-0.2, 0, 0) };
    o.position.copy(home.p);
    o.rotation.x = home.r.x;
    o.visible = racked;
    scene.add(o);
    o.traverse((n) => {
      n.userData.cart = o;
    });
    o.userData = {
      cart: o,
      game: g,
      home,
      dusty: isDusty(g),
      target: home.p.clone(),
      vel: V(0, 0, 0),
      free: racked,
      racked,
      twin,
      lab,
    };
    twin.traverse((n) => {
      n.userData.twin = o;
    });
    return o;
  }),
);
const rack = new THREE.Group();
scene.add(rack);
{
  // wooden rack
  const m = mat('#ffffff', 0.5, 0, { map: wood('#a06a3a', '#3a1c08', 5) });
  add(rack, box(RACK_W, 0.12, 0.62, 0.03), m, 0, 0.06, 3.4);
  add(rack, box(RACK_W, 0.24, 0.09, 0.03), m, 0, 0.13, 3.68);
  add(rack, box(RACK_W, 0.5, 0.08, 0.03), m, 0, 0.27, 3.13);
}

// ---------- the carry case: every game, newest first ----------
let kit = null,
  opened = 0; // 0 is shut, 1 is flat on the desk
if (CASED) {
  const stickers = ['yeti-or-not', 'skyburst', 'hot-diggity-dog'];
  const art = await Promise.all(stickers.map(async (s) => [s, await img(`art/${s}.svg`)]));
  kit = makeCase({ mat, add, box, rr, canvasTex, art: Object.fromEntries(art) });
  kit.group.position.set(-6.45, 0, -1.45);
  kit.group.rotation.y = 0.16;
  kit.group.userData.hit = 'case';
  carts.forEach((o, i) => kit.hold(o.userData.twin, i));
  scene.add(kit.group);
}
function openLid(k) {
  opened = k;
  kit.open(k);
}

// ---------- dust ----------
const N = 140,
  dustP = new Float32Array(N * 3).fill(-50),
  dustV = [...Array(N)].map(() => V(0, 0, 0));
let dustT = 9;
const dust = new THREE.Points(
  new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dustP, 3)),
  new THREE.PointsMaterial({
    color: '#efe3cb',
    size: 0.045,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  }),
);
dust.frustumCulled = false;
scene.add(dust);
function puff(at) {
  dustT = 0;
  for (let i = 0; i < N; i++) {
    dustP[i * 3] = at.x + (Math.random() - 0.5) * 0.9;
    dustP[i * 3 + 1] = at.y + Math.random() * 0.15;
    dustP[i * 3 + 2] = at.z;
    dustV[i].set(1 + Math.random() * 2.4, (Math.random() - 0.4) * 1.6, 0.4 + Math.random() * 1.5);
  }
}

// ---------- camera ----------
const view = { pos: V(0, 6, 11), look: V(0, 1.4, 0), fov: 34 };
let leaning = 0,
  tight = false,
  spot = 'sofa';
function views() {
  const a = cam.aspect,
    fit = (w, h, fov = 34) => {
      const half = Math.tan((fov * Math.PI) / 360);
      return Math.max(h / 2 / half, w / 2 / (half * a));
    };
  const d = fit(Math.max(a > 1 ? 8.6 : 7.1, RACK_W + 0.2), 7.2) + 0.6,
    dir = V(0, 0.46, 1).normalize(),
    look = V(0, 1.42, 0.5);
  // Wide lens up close, so the camera sits in front of the console and nothing blocks the picture.
  // Tall phones can't get that close; they look down over the top of the cartridge instead.
  const near = a > 1,
    pf = near ? 66 : 40,
    dp = near ? Math.min(2.72, fit(SW + 0.3, SH + 0.62, pf)) : fit(SW + 0.2, SH, pf);
  return {
    sofa: { pos: look.clone().addScaledVector(dir, d), look, fov: 34 },
    play: {
      pos: V(SC.x, SC.y + (near ? -0.1 : 1.5), SC.z + dp),
      look: V(SC.x, SC.y - (near ? 0.13 : 0.5), SC.z),
      fov: pf,
    },
    // Looking down into the open case
    ...(kit && {
      case: {
        pos: kit.group.localToWorld(V(0, 0.3, 0).addScaledVector(V(0, 0.84, 0.54).normalize(), fit(SIZE.W + 0.9, SIZE.D + 1.5) + 0.6)),
        look: kit.group.localToWorld(V(0, 0.3, 0.1)),
        fov: 34,
      },
    }),
    // So close that the picture covers the whole window
    dive: {
      pos: V(SC.x, SC.y, SC.z + (0.94 * Math.min(SH, SW / a)) / 2 / Math.tan((pf * Math.PI) / 360)),
      look: SC.clone(),
      fov: pf,
    },
  };
}
// On tall screens the camera rests behind the rack, so take it out of shot while sitting close.
function clearRack() {
  const show = cam.aspect > 1 || view.pos.y > 4.6 || !tight;
  rack.visible = show;
  for (const o of carts) o.visible = (show && o.userData.racked) || o === current;
}
async function go(name, ms = 1100) {
  spot = name;
  tight = name === 'play' || name === 'dive';
  const to = views()[name],
    p0 = view.pos.clone(),
    l0 = view.look.clone(),
    f0 = view.fov;
  await tween(ms, (k) => {
    view.fov = f0 + (to.fov - f0) * k;
    view.pos.lerpVectors(p0, to.pos, k);
    view.look.lerpVectors(l0, to.look, k);
    clearRack();
  });
}
function resize() {
  const w = innerWidth,
    h = innerHeight;
  gl.setSize(w, h);
  css.setSize(w, h);
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
  const v = views()[spot];
  view.pos.copy(v.pos);
  view.look.copy(v.look);
  view.fov = v.fov;
  clearRack();
  wake();
}

// ---------- what the console does ----------
let current = null,
  busy = false,
  power = false,
  idleCh = 0;
const idle = ['idle', 'bars', 'snow'];
const cap = (
  b = 'Pick a cartridge',
  s = matchMedia('(pointer: coarse)').matches
    ? 'Drag it into the console, or just tap it'
    : 'Drag it into the console, click it, or press its number' + (CASED ? '. C opens the case' : ''),
) => {
  $('#cap b').textContent = b;
  $('#cap span').textContent = s;
};
const capCase = () =>
  cap(
    'All games',
    matchMedia('(pointer: coarse)').matches
      ? 'Tap one to play it. Tap outside the case to close it'
      : 'Pick one with the mouse or the arrow keys. Esc closes the case',
  );
function tvIdle() {
  crt.set(idle[idleCh]);
  setGlow(['#5a78ff', '#ffffff', '#c8d4e0'][idleCh], 5);
}
async function fly(o, p, r, ms, lift = 0) {
  const u = o.userData,
    p0 = o.position.clone(),
    q0 = o.quaternion.clone(),
    q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(...r));
  u.free = false;
  await tween(ms, (k) => {
    o.position.lerpVectors(p0, p, k);
    o.position.y += Math.sin(k * Math.PI) * lift;
    o.quaternion.slerpQuaternions(q0, q1, k);
  });
}
const slotPos = (y) => V(con.position.x, y, con.position.z + SLOTZ);
async function seat(o) {
  await fly(
    o,
    slotPos(1.12),
    [0, 0, 0],
    o.position.distanceTo(slotPos(1.12)) > 0.7 ? 520 : 170,
    0.5,
  );
  sfx.slide();
  await tween(
    270,
    (k) => {
      o.position.y = 1.12 - k * (1.12 - SEAT - 0.17);
      setFlaps(Math.min(1, k * 2.4));
    },
    ease.lin,
  );
  await tween(
    90,
    (k) => {
      o.position.y = SEAT + 0.17 * (1 - k);
    },
    ease.in,
  );
  sfx.clunk();
  navigator.vibrate?.(35);
  await tween(190, (k) => {
    const b = Math.sin(k * Math.PI) * (1 - k);
    con.scale.y = 1 - b * 0.05;
    o.position.y = SEAT - b * 0.05;
  });
}
async function unseat(o) {
  sfx.slide();
  await tween(80, (k) => {
    o.position.y = SEAT - 0.04 * k;
  });
  sfx.clunk();
  await tween(
    260,
    (k) => {
      o.position.y = SEAT - 0.04 + k * 0.95;
      setFlaps(1 - Math.max(0, k - 0.5) * 2);
    },
    ease.out,
  );
}
/** Hand the mouse to the game and show the button bar, or take both back. */
function setPlaying(on) {
  document.body.classList.toggle('playing', on);
  crtEl.style.pointerEvents = on ? 'auto' : 'none';
}
/** The camera is already inside the picture. Stretch the real game to the window, then fade the room away. */
async function fillWindow() {
  document.body.classList.add('filled');
  await wait(200); // the game lays itself out again behind the static
  document.body.classList.add('gone');
  await wait(350);
}
async function boot() {
  const o = current,
    g = o.userData.game;
  power = true;
  led.material.emissiveIntensity = 3;
  sfx.power();
  crt.set('warm', g);
  setGlow('#e9f4ff', 26);
  await wait(330);
  if (o.userData.dusty) {
    crt.set('garbage');
    setGlow('#b45cff', 16);
    sfx.bad();
    await go('play', 900);
    $('#fix').hidden = false;
    $('#blow').focus();
    return;
  }
  const loaded = player.load(g);
  crt.set('static');
  sfx.static();
  setGlow('#cfd8e6', 18);
  await wait(300);
  crt.set('boot');
  sfx.chime();
  setGlow('#ffb62a', 13);
  await Promise.all([go('play', 1250), wait(1500), Promise.race([loaded, wait(9000)])]);
  if (g.fill) await go('dive', 750);
  crt.set('static');
  sfx.static(0.12);
  await wait(110);
  if (g.fill) await fillWindow();
  crt.set('clear');
  setGlow(g.glow, 15);
  setPlaying(true);
  player.focus();
}
async function shut() {
  if (!power) return;
  power = false;
  $('#fix').hidden = true;
  setPlaying(false);
  document.body.classList.remove('filled', 'gone');
  led.material.emissiveIntensity = 0;
  player.unload();
  sfx.off();
  crt.set('collapse');
  setGlow(null, 2);
  window.focus();
}
const guard =
  (fn) =>
  async (...a) => {
    if (busy) return;
    busy = true;
    wake();
    try {
      await fn(...a);
    } finally {
      busy = false;
      wake();
    }
  };
/** Swing the lid to k. */
async function lid(k, ms) {
  const from = opened;
  if (from === k) return;
  if (k > from) sfx.latch();
  sfx.slide();
  await tween(ms, (t) => openLid(from + (k - from) * t));
  if (!k) sfx.latch();
}
const overCase = () => kit.group.localToWorld(V(kit.middle.x, 2.3, 1));
/** Bring a cartridge up out of the case, which may be shut. */
async function takeOut(o) {
  const { twin } = o.userData;
  if (opened < 1) {
    await lid(0.55, 420);
    kit.group.localToWorld(o.position.copy(kit.middle));
    o.rotation.set(-1.3, kit.group.rotation.y, 0);
  } else {
    twin.getWorldPosition(o.position);
    twin.getWorldQuaternion(o.quaternion);
  }
  o.scale.setScalar(SCALE);
  twin.visible = false;
  o.visible = true;
  sfx.lift();
  await Promise.all([
    fly(o, overCase(), [-0.4, 0, 0], 420),
    tween(420, (k) => o.scale.setScalar(SCALE + (1 - SCALE) * k)),
  ]);
}
/** Put a cartridge that is not on the rack back into the case. */
async function putAway(o) {
  await Promise.all([lid(0.55, 520), fly(o, overCase(), [-0.4, 0, 0], 620, 0.6)]);
  await Promise.all([
    fly(o, kit.group.localToWorld(kit.middle.clone()), [-1.3, kit.group.rotation.y, 0], 300),
    tween(300, (k) => o.scale.setScalar(1 - (1 - SCALE) * k)),
  ]);
  sfx.drop();
  o.visible = false;
  o.scale.setScalar(1);
  o.userData.twin.visible = true;
  await lid(0, 360);
}
async function home(o) {
  if (!o.userData.racked) return putAway(o);
  const h = o.userData.home;
  await fly(o, h.p, [h.r.x, 0, 0], 520, 0.6);
  sfx.drop();
  o.userData.target.copy(h.p);
  o.userData.free = true;
  o.userData.twin.visible = true;
}
async function ejectNow(back = true) {
  if (!current) return;
  const o = current;
  await shut();
  await go('sofa', 650);
  await unseat(o);
  current = null;
  if (back) await home(o);
  tvIdle();
}
const insert = guard(async (o) => {
  const reach = spot === 'case';
  point(null, true);
  if (reach && o === current) return closeCase();
  if (reach && current) await closeCase();
  if (o === current)
    return power
      ? go('play', 700).then(() => {
          setPlaying(true);
          player.focus();
        })
      : (poke(btn.power), boot());
  if (current) await ejectNow();
  current = o;
  cap(o.userData.game.name.join(' '), o.userData.game.tag);
  history.replaceState(null, '', '#' + o.userData.game.slug);
  if (opened === 1 || !o.userData.racked) {
    await takeOut(o);
    await Promise.all([lid(0, 480), reach && go('sofa', 750), seat(o)]);
  } else {
    sfx.lift();
    o.userData.twin.visible = false;
    await seat(o);
  }
  await wait(140);
  poke(btn.power);
  await boot();
});
async function closeCase() {
  point(null, true);
  await Promise.all([lid(0, 600), go('sofa', 750)]);
  if (current) cap(current.userData.game.name.join(' '), 'Click the TV to sit closer');
  else cap();
}
/** Open the case, or close it. */
const toggleCase = guard(async () => {
  if (spot === 'case') return closeCase();
  if (!kit || spot !== 'sofa') return;
  hover = null;
  peeking = false;
  capCase();
  await Promise.all([lid(1, 850), go('case', 900)]);
});
const eject = guard(async () => {
  poke(btn.eject);
  history.replaceState(null, '', location.pathname + location.search);
  await ejectNow();
  cap();
});
const reset = guard(async () => {
  if (!current || !power) return;
  poke(btn.reset);
  setPlaying(false);
  await boot();
});
const powerBtn = guard(async () => {
  poke(btn.power);
  if (power) {
    await shut();
    await go('sofa', 700);
    await wait(200);
    crt.set('off');
    setGlow(null, 0);
  } else if (current) await boot();
  else if (crt.mode === 'off') {
    sfx.power();
    crt.set('warm');
    await wait(330);
    tvIdle();
  } else {
    sfx.off();
    crt.set('collapse');
    await wait(350);
    crt.set('off');
    setGlow(null, 0);
  }
});
const blow = guard(async () => {
  const o = current;
  $('#fix').hidden = true;
  await shut();
  await go('sofa', 500);
  await unseat(o);
  const c = cam.position.clone().lerp(view.look, 0.42);
  await fly(o, c.clone().add(V(0, -0.45, 0)), [-0.65, 0.12, 0.04], 480);
  sfx.blow();
  puff(o.position.clone());
  navigator.vibrate?.([20, 40, 60]);
  await tween(700, (k) => {
    o.rotation.z = 0.04 + Math.sin(k * 50) * 0.03 * (1 - k);
  });
  o.userData.dusty = false;
  markClean(o.userData.game);
  await seat(o);
  poke(btn.power);
  await boot();
});
const lean = guard(async () => {
  setPlaying(false);
  // The keyboard belongs to the room again
  document.activeElement?.blur();
  window.focus();
  await go('sofa', 800);
  cap(current.userData.game.name.join(' '), 'Click the TV to sit closer');
});

// ---------- pointer ----------
const ray = new THREE.Raycaster(),
  m2 = new THREE.Vector2(),
  plane = new THREE.Plane(),
  hitP = V(0, 0, 0);
let drag = null,
  hover = null,
  inCase = null, // the cartridge you are pointing at in the case
  peeking = false, // pointing at the shut case
  popped = 0, // how far its latches are open
  shake = 9; // seconds since they popped
function point(o, quiet = false) {
  if (o === inCase) return;
  inCase = o;
  if (!quiet) {
    if (o) {
      sfx.tick();
      cap(o.userData.game.name.join(' '), o.userData.game.tag);
    } else capCase();
  }
  wake();
}
/** Arrow keys in the case. Cartridges that are out are skipped. */
function step(by) {
  const at = inCase ? carts.indexOf(inCase) : by > 0 ? -by : carts.length;
  for (let i = at + by; i >= 0 && i < carts.length; i += Math.sign(by))
    if (carts[i].userData.twin.visible) return point(carts[i]);
}
const aim = (e) => {
  m2.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
  ray.setFromCamera(m2, cam);
};
/** Three.js also finds hidden things under the pointer. */
const shown = (n) => !n || (n.visible && shown(n.parent));
function pick(e) {
  aim(e);
  for (const h of ray.intersectObjects(scene.children, true)) {
    let n = h.object;
    if (!shown(n)) continue;
    while (n) {
      if (n.userData.twin) return { twin: n.userData.twin };
      if (n.userData.cart) return { cart: n.userData.cart };
      if (n.userData.hit) return { hit: n.userData.hit };
      n = n.parent;
    }
    if (h.object !== hole && h.object !== sheen && h.object !== dust) return {};
  }
  return {};
}
stage.addEventListener('pointerdown', (e) => {
  if (busy || e.button) return;
  const { cart, hit, twin } = pick(e);
  if (spot === 'case') {
    if (twin) insert(twin);
    else if (hit !== 'case') toggleCase();
    return;
  }
  if (hit === 'case') return void toggleCase();
  if (hit === 'power') return void powerBtn();
  if (hit === 'eject') return void eject();
  if (hit === 'reset') return void reset();
  if (hit === 'channel') {
    sfx.button();
    tween(120, (k) => {
      tv.userData.ch.rotation.z = -(idleCh + k) * 0.9;
    });
    idleCh = (idleCh + 1) % 3;
    if (!current) tvIdle();
    return;
  }
  if (hit === 'volume') return void mute();
  if (hit === 'tv') {
    if (current && power) insert(current);
    return;
  }
  if (!cart) return;
  if (cart === current) return void eject();
  stage.setPointerCapture(e.pointerId);
  drag = { o: cart, x: e.clientX, y: e.clientY, moved: false, near: false };
  plane.setFromNormalAndCoplanarPoint(V(0, 0.93, 0.36).normalize(), cart.position);
  ray.ray.intersectPlane(plane, hitP);
  drag.off = cart.position.clone().sub(hitP);
});
stage.addEventListener('pointermove', (e) => {
  if (drag) {
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) return;
    if (!drag.moved) {
      drag.moved = true;
      sfx.lift();
    }
    aim(e);
    if (!ray.ray.intersectPlane(plane, hitP)) return;
    const t = hitP.clone().add(drag.off);
    t.y += 0.5;
    t.y = Math.max(0.3, t.y);
    t.x = THREE.MathUtils.clamp(t.x, -4.5, 4.5);
    t.z = THREE.MathUtils.clamp(t.z, -1, 4.5);
    const s = slotPos(1.16),
      near = !current && Math.hypot(t.x - s.x, (t.z - s.z) * 0.8) < 0.85;
    if (near !== drag.near) {
      drag.near = near;
      sfx.tick();
      cap(
        drag.o.userData.game.name.join(' '),
        near ? 'Let go to push it in' : 'Line it up with the slot',
      );
    }
    drag.o.userData.target.copy(near ? s : t);
    wake();
    return;
  }
  if (e.pointerType === 'touch') return;
  const { cart = null, hit, twin = null } = busy ? {} : pick(e);
  leaning = m2.x;
  if (spot === 'case') {
    stage.style.cursor = twin || (!busy && hit !== 'case') ? 'pointer' : '';
    if (!busy) point(twin);
    return void wake();
  }
  stage.style.cursor = cart ? 'grab' : hit ? 'pointer' : '';
  if (peeking !== (hit === 'case')) {
    peeking = !peeking;
    if (peeking) {
      shake = 0;
      sfx.latch();
      cap('Cartridge case', `All ${GAMES.length} games are in here. Click to open`);
    } else if (current) cap(current.userData.game.name.join(' '), current.userData.game.tag);
    else if (!cart) cap();
  }
  if (cart !== hover) {
    hover = cart;
    if (cart && cart !== current) {
      sfx.tick();
      cap(cart.userData.game.name.join(' '), cart.userData.game.tag);
    } else if (!current) cap();
  }
  wake();
});
const up = () => {
  if (!drag) return;
  const { o, moved, near } = drag;
  drag = null;
  hover = null;
  if (!moved || near) insert(o);
  else {
    o.userData.target.copy(o.userData.home.p);
    sfx.lift();
    cap();
    setTimeout(() => sfx.drop(), 260);
  }
};
stage.addEventListener('pointerup', up);
stage.addEventListener('pointercancel', up);
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (document.body.classList.contains('playing')) return;
  if (spot === 'case') {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -CASE.ACROSS, ArrowDown: CASE.ACROSS }[e.key];
    if (by && !busy) step(by);
    if (e.key === 'Enter' && inCase && !$('#alt').contains(document.activeElement)) insert(inCase);
    if (by || e.key === 'Escape') e.preventDefault();
  }
  if (e.repeat) return;
  if (e.key.toLowerCase() === 'c' || (e.key === 'Escape' && spot === 'case')) return void toggleCase();
  const o = +e.key <= RACKED && carts[+e.key - 1];
  if (o) {
    e.preventDefault();
    insert(o);
  }
});
const mute = () => {
  const m = toggleMute();
  $('#mute').textContent = m ? 'Sound off' : 'Sound on';
  tween(150, (k) => {
    tv.userData.vol.rotation.z = m ? 2 * k : 2 * (1 - k);
  });
};
$('#mute').textContent = isMuted() ? 'Sound off' : 'Sound on';
$('#mute').onclick = mute;
player.onExit = eject;
$('#eject').onclick = eject;
$('#reset').onclick = reset;
$('#back').onclick = lean;
$('#blow').onclick = blow;
$('#full').onclick = () => {
  player.frame?.requestFullscreen?.().then(() => player.focus());
};
for (const o of carts) {
  const a = document.createElement('a');
  a.href = `/${o.userData.game.slug}/`;
  a.textContent = o.userData.game.name.join(' ');
  a.onfocus = () => {
    hover = o;
    wake();
  };
  a.onclick = (e) => {
    e.preventDefault();
    insert(o);
  };
  $('#alt').append(a);
}
if (CASED) {
  const b = document.createElement('button');
  b.textContent = 'Open or close the cartridge case';
  b.onclick = toggleCase;
  $('#alt').append(b);
}

// ---------- loop: sleeps whenever nothing is moving, so the game gets the whole GPU ----------
let unlit = false, // the dark room before the first press
  running = false,
  last = 0,
  until = 0;
function wake(ms = 900) {
  until = Math.max(until, performance.now() + ms);
  if (!running) {
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }
}
const e0 = new THREE.Euler(),
  qT = new THREE.Quaternion();
function frame(now) {
  const dt = Math.min(0.04, (now - last) / 1000);
  last = now;
  for (const t of [...tweens]) {
    const k = Math.min(1, Math.max(0, (now - t.t0) / t.ms));
    t.fn(t.e(k));
    if (k === 1) {
      tweens.delete(t);
      t.done();
    }
  }
  for (const o of carts) {
    const u = o.userData;
    if (!u.free || o === current) continue;
    const held = drag?.o === o && drag.moved,
      up = !held && hover === o ? 1 : 0;
    const to = held ? u.target : u.home.p,
      k = held ? 260 : 170,
      c = held ? 25 : 22;
    for (const a of ['x', 'y', 'z']) {
      const goal = to[a] + (a === 'y' ? up * 0.26 : a === 'z' ? up * 0.12 : 0);
      u.vel[a] += ((goal - o.position[a]) * k - u.vel[a] * c) * dt;
      o.position[a] += u.vel[a] * dt;
    }
    e0.set(
      held
        ? drag.near
          ? 0
          : THREE.MathUtils.clamp(-0.28 + u.vel.z * 0.05, -0.8, 0.5)
        : u.home.r.x - up * 0.05,
      held && !drag.near ? THREE.MathUtils.clamp(u.vel.x * 0.05, -0.6, 0.6) : up * -leaning * 0.12,
      held && !drag.near ? THREE.MathUtils.clamp(-u.vel.x * 0.05, -0.5, 0.5) : 0,
    );
    o.quaternion.slerp(qT.setFromEuler(e0), 1 - Math.exp(-14 * dt));
  }
  if (kit) {
    // Point at the shut case and its latches pop, with a little wiggle
    const pop = peeking || opened > 0 ? 1 : 0;
    popped = calm.matches ? pop : popped + (pop - popped) * (1 - Math.exp(-22 * dt));
    kit.pop(popped);
    shake += dt;
    const w = calm.matches || shake > 0.7 ? 0 : Math.sin(shake * 38) * Math.exp(-6 * shake);
    kit.group.rotation.y = 0.16 + w * 0.022;
    kit.group.position.y = Math.abs(w) * 0.05;
    // In the open case, the one you point at rises to meet you
    if (opened)
      for (const o of carts) {
        const { twin } = o.userData,
          up = o === inCase ? 1 : 0,
          was = twin.userData.up ?? 0;
        kit.raise(twin, calm.matches ? up : was + (up - was) * (1 - Math.exp(-14 * dt)));
      }
  }
  if (dustT < 1.4) {
    dustT += dt;
    for (let i = 0; i < N; i++) {
      const v = dustV[i];
      v.multiplyScalar(0.965);
      dustP[i * 3] += v.x * dt;
      dustP[i * 3 + 1] += v.y * dt;
      dustP[i * 3 + 2] += v.z * dt;
    }
    dust.geometry.attributes.position.needsUpdate = true;
    dust.material.opacity = Math.max(0, 0.9 * (1 - dustT / 1.4));
  }
  if (unlit) {
    const k = calm.matches ? 0.8 : 0.55 + 0.45 * Math.sin(now / 480);
    led.material.emissiveIntensity = 0.4 + 2.6 * k;
    halo.material.opacity = 0.15 + 0.85 * k;
  }
  if (crt.draw(now)) crtTex.needsUpdate = true;
  glow.intensity +=
    (glowBase * (crt.mode === 'clear' || crt.mode === 'off' ? 1 : 0.86 + Math.random() * 0.24) -
      glow.intensity) *
    0.3;
  const sway = tight ? 0 : leaning * 0.35;
  if (cam.fov !== view.fov) {
    cam.fov = view.fov;
    cam.updateProjectionMatrix();
  }
  cam.position.set(view.pos.x + sway, view.pos.y, view.pos.z);
  cam.lookAt(view.look);
  gl.render(scene, cam);
  css.render(cssScene, cam);
  const asleep = tight && crt.mode === 'clear' && !busy && !tweens.size && now > until;
  if (asleep) running = false;
  else requestAnimationFrame(frame);
}
addEventListener('resize', resize);
setFlaps(0);
resize();
// Browsers allow no sound before the first press. So the room starts dark, and that press switches on
// the lamp, the TV and the sound together. Browsers that do allow sound get a moment to start it.
if (!isMuted()) await Promise.race([soundStarted, wait(250)]);
if (isWaiting() && !isMuted()) {
  unlit = busy = true; // busy: nothing in the room can be used yet
  document.body.classList.add('unlit');
  setLamp(0);
  halo.visible = true;
  cap('Press anything', '');
  soundStarted.then(lightsOn);
} else {
  tvIdle();
  cap();
}
async function lightsOn() {
  unlit = false;
  halo.visible = false;
  led.material.emissiveIntensity = 0;
  cap('', '');
  document.body.classList.remove('unlit');
  sfx.lamp();
  const lit = tween(700, setLamp, ease.in);
  if (!calm.matches) await wait(500);
  sfx.power();
  if (!calm.matches) {
    crt.set('warm');
    await wait(330);
  }
  tvIdle();
  await lit;
  busy = false;
  cap();
  if (link) insert(link);
}
wake(); // Handy in the browser's dev tools: __nb.insert(0) plays the first cartridge.
window.__nb = { insert: (i) => insert(carts[i]), crt, player, blow, eject, carts, cam, slotPos, toggleCase, spot: () => spot, opened: () => opened, busy: () => busy };
const link = carts.find((o) => '#' + o.userData.game.slug === location.hash);
if (link && !unlit) insert(link);
