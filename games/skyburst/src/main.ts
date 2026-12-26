// Skyburst: build a shell in the shed, carry it to the tube, light it, look up.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Controls } from './controls';
import { Fireworks } from './fx';
import { Sound } from './audio';
import { Bench } from './bench';
import { floorAt, groundAt, SHED } from './land';
import { AIM, MOUTH, SPOT, TILT } from './launchpad';
import { CLASSICS, describe, KNOWN, recognise, toShell, WRAPS, type Recipe } from './recipe';
import { Shelf } from './shelf';
import { pathAt, SHELL_DRAG, type Flight, type Vec } from './sim';
import { makeWorld } from './world';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const params = new URLSearchParams(location.search);
const touch = matchMedia('(pointer: coarse)').matches;
const inConsole = window.parent !== window;
document.body.classList.toggle('touch', touch);

/** Leave the game. The home page listens for this message and pulls the cartridge out. */
function leave(): void {
  document.exitPointerLock?.();
  if (inConsole) parent.postMessage('nb:exit', location.origin);
  else location.assign('/');
}
$('#exit').onclick = leave;
$('#how').textContent = touch
  ? 'Left thumb walks, right thumb looks.\nBuild a shell in the shed, or light the one waiting in the red tube.'
  : 'WASD to walk, mouse to look, Shift to run, E to use things.\nBuild a shell in the shed, or light the one waiting in the red tube.';

function boot(): void {
  const view = $('#view');
  const gl = new THREE.WebGLRenderer({ antialias: !touch, powerPreference: 'high-performance' });
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.15;
  view.append(gl.domElement);

  // ---------- picture quality ----------
  // 2 = computers, 1 = phones, 0 = struggling. Drops by itself when frames take too long.
  const forced = params.get('q');
  let quality = forced ? Number(forced) : touch ? 1 : 2;
  const world = makeWorld([256, 512, 1024][quality]);
  const { scene } = world;
  const cam = new THREE.PerspectiveCamera(70, 1, 0.1, 1500);
  cam.rotation.order = 'YXZ';
  cam.layers.enable(1);
  let composer: EffectComposer | null = null;
  function setup(): void {
    const w = innerWidth;
    const h = innerHeight;
    gl.setPixelRatio(Math.min(devicePixelRatio, [1, 1.5, 2][quality]));
    gl.setSize(w, h);
    cam.aspect = w / h;
    cam.fov = w < h ? 82 : 70;
    cam.updateProjectionMatrix();
    composer?.dispose();
    composer = null;
    if (quality > 0) {
      const size = gl.getDrawingBufferSize(new THREE.Vector2());
      const target = new THREE.WebGLRenderTarget(size.x, size.y, {
        type: THREE.HalfFloatType,
        samples: quality === 2 ? 4 : 0,
      });
      composer = new EffectComposer(gl, target);
      composer.addPass(new RenderPass(scene, cam));
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.4, 0.45, 0.6));
      composer.addPass(new OutputPass());
    }
    const side = [256, 512, 1024][quality];
    world.water.getRenderTarget().setSize(side, side);
    fx.detail = [0.5, 0.75, 1][quality];
  }

  // ---------- fireworks ----------
  const sound = new Sound();
  const away = (p: Vec) => cam.position.distanceTo(new THREE.Vector3(...p));
  const fx = new Fireworks({
    splash(at) {
      sound.splash(away(at));
    },
    burst(at, size, crackles, crackleIn) {
      sound.boom(away(at), size);
      if (crackles) sound.crackle(away(at), crackleIn / speed);
      if (size === 1) shake = Math.max(shake, 14 / (6 + away(at)));
    },
  }, groundAt);
  scene.add(fx.group);

  // The mortar: a red tube in a sandbox, leaning out over the lake
  const spot = new THREE.Vector3(...SPOT);
  const mortar = new THREE.Group();
  mortar.position.copy(spot);
  const red = new THREE.MeshLambertMaterial({ color: 0xc02a20, side: THREE.DoubleSide });
  const gold = new THREE.MeshLambertMaterial({ color: 0xe0ad3c });
  const tube = new THREE.Group();
  tube.rotation.x = -TILT;
  tube.position.y = 0.12;
  tube.add(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.95, 24, 1, true).translate(0, 0.45, 0), red));
  for (const y of [0.1, 0.84])
    tube.add(new THREE.Mesh(new THREE.CylinderGeometry(0.138, 0.138, 0.06, 24, 1, true).translate(0, y, 0), gold));
  const tray = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.24, 0.9),
    new THREE.MeshLambertMaterial({ color: 0x8a6a44 }),
  );
  tray.position.y = 0.0;
  mortar.add(tube, tray);
  const lantern = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.22, 0.14),
    new THREE.MeshBasicMaterial({ color: 0xffc070 }),
  );
  lantern.position.set(0.8, 0.13, 0.35);
  const lanternLight = new THREE.PointLight(0xffa850, 5, 9, 2);
  lanternLight.position.set(0.8, 0.6, 0.35);
  mortar.add(lantern, lanternLight);
  scene.add(mortar);
  // The fuse, and the sparks running along it
  const FUSE = 4.5;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.93, -0.36),
    new THREE.Vector3(0.12, 0.98, -0.2),
    new THREE.Vector3(0.26, 0.7, 0.05),
    new THREE.Vector3(0.34, 0.42, 0.3),
  ]);
  const cord = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 40, 0.012, 6),
    new THREE.MeshLambertMaterial({ color: 0xd9cfae }),
  );
  mortar.add(cord);
  const cordLength = cord.geometry.index!.count;
  const SPARKS = 46;
  const sparkPos = new Float32Array(SPARKS * 3);
  const sparkVel = Array.from({ length: SPARKS }, () => new THREE.Vector4(0, 0, 0, 0));
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(
    sparkGeo,
    new THREE.PointsMaterial({
      color: new THREE.Color(2.2, 1.1, 0.35),
      size: 0.018,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  sparks.frustumCulled = false;
  sparks.visible = false;
  mortar.add(sparks);

  // ---------- state ----------
  const shelf = new Shelf();
  let loaded: Recipe = CLASSICS[0];
  let burning: Recipe = loaded; // what is really in the tube once the fuse is lit
  let speed = 1;
  let state: 'ready' | 'burning' | 'empty' = 'ready';
  let clock = 0; // time in the current state
  let playing = false;
  let watching: { flight: Flight; t: number; recipe: Recipe; told: boolean } | null = null;
  let shake = 0;
  const feet = new THREE.Vector3(1, groundAt(1, 17), 17);
  const walk = new THREE.Vector2();
  let step = 0;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const say = (s: string) => {
    $('#say').textContent = s;
  };
  let sayFor = 0;
  const near = () => Math.hypot(feet.x - spot.x, feet.z - spot.z) < 2.6;
  const atBench = () => Math.abs(feet.x - SHED.x) < 2.7 && feet.z > SHED.z + 0.3 && feet.z < SHED.z + 3;
  function load(r: Recipe): void {
    loaded = structuredClone(r);
    $('#shell b').textContent = r.name;
  }
  load(loaded);
  function nextShell(): void {
    if (state === 'burning') return tell('Too late to swap it now. Back up!');
    const all = [...CLASSICS, ...shelf.mine];
    load(all[(all.findIndex((r) => r.id === loaded.id) + 1) % all.length]);
  }
  function tell(text: string, seconds = 4): void {
    say(text);
    sayFor = seconds;
  }
  const stock = () => world.stock([...CLASSICS, ...shelf.mine].map((r) => WRAPS[r.wrap]));
  stock();
  function slowMotion(): void {
    speed = speed === 1 ? 0.25 : 1;
    $('#slow').setAttribute('aria-pressed', String(speed !== 1));
    $('#slow b').textContent = speed === 1 ? 'Off' : 'On';
  }
  /** E, or the big button: whatever makes sense where you are standing. */
  function use(): void {
    if (bench.active) return;
    if (atBench()) return openBench();
    if (state !== 'ready' || !near()) return;
    burning = loaded;
    state = 'burning';
    clock = 0;
    sparks.visible = true;
    sound.fuse(true);
    tell('Lit! Back away!');
  }
  function fire(): void {
    state = 'empty';
    clock = 0;
    sparks.visible = false;
    cord.visible = false;
    sound.fuse(false);
    const design = toShell(burning);
    const flight = fx.launch(design, MOUTH, AIM);
    watching = { flight, t: 0, recipe: burning, told: false };
    sound.lift(away(MOUTH));
    if (design.tail?.whistle) sound.whistle(away(MOUTH), Math.min(flight.fuse, flight.lands?.time ?? 9) / speed);
    shake = Math.max(shake, 0.5 / (1 + away(MOUTH) * 0.3));
  }
  /** After the burst, say what it was. Shells without a name of their own get one now. */
  function review(recipe: Recipe, flight: Flight): void {
    if (flight.lands?.wet) return tell('Splash. It hit the lake before the fuse ran out.', 5);
    const what = describe(recipe);
    const fresh = shelf.discover(recognise(recipe)).map((k) => KNOWN[k]);
    const saved = shelf.mine.find((m) => m.id === recipe.id);
    if (saved && !saved.named) {
      saved.name = what;
      shelf.save(saved);
      bench.renamed(saved);
      if (loaded.id === saved.id) load(saved);
    }
    const count = `${shelf.found.size} of ${Object.keys(KNOWN).length}`;
    tell(fresh.length ? `${what}!\nNew effect: ${fresh.join(', ')} (${count})` : `${what}!`, 5);
  }

  // ---------- input ----------
  const controls = new Controls(gl.domElement, touch);
  controls.pitch = 0.06;
  const bench = new Bench(world.inner, world.bench, gl.domElement, shelf, {
    closed() {
      $('#hud').hidden = false;
      controls.enabled = playing;
      controls.lock();
    },
    load(r) {
      load(r);
      tell(state === 'burning' ? `${r.name} goes in next.` : `${r.name} is in the tube. Go and light it!`, 6);
    },
    changed: stock,
    clink: (up) => sound.clink(up),
  });
  function openBench(): void {
    feet.set(SHED.x, SHED.floor, SHED.z + 1.3);
    walk.set(0, 0);
    controls.yaw = Math.PI;
    controls.pitch = 0;
    controls.enabled = false;
    controls.release();
    $('#hud').hidden = true;
    bench.open();
    document.exitPointerLock?.();
  }
  function play(on: boolean): void {
    playing = on;
    controls.enabled = on && !bench.active;
    controls.release();
    $('#card').hidden = on;
    $('#hud').hidden = !on || bench.active;
    $('#bench').inert = !on;
    $('#go').textContent = 'Resume';
    sound.pause(!on);
    if (on) {
      last = performance.now();
      if (!bench.active) controls.lock();
    } else {
      document.exitPointerLock?.();
      $('#go').focus();
    }
  }
  $('#go').onclick = () => {
    sound.start();
    play(true);
  };
  // Buttons keep keyboard focus after a click, and then Space or Enter would press them again.
  const button = (id: string, f: () => void) => {
    $(id).onclick = () => {
      f();
      $(id).blur();
    };
  };
  button('#menu', () => play(false));
  button('#act', use);
  button('#shell', nextShell);
  button('#slow', slowMotion);
  let unlockedAt = 0;
  document.addEventListener('pointerlockchange', () => {
    // Esc releases the mouse without telling the page a key was pressed, so treat it as "pause"
    if (!controls.locked && playing && !bench.active) {
      unlockedAt = performance.now();
      play(false);
    }
  });
  addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape' && performance.now() - unlockedAt > 300) {
      if (!playing) sound.start();
      play(!playing);
    }
    if (!playing) return;
    if (e.code === 'KeyE') use();
    if (e.code === 'KeyQ') nextShell();
    if (e.code === 'KeyT') slowMotion();
    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && playing) play(false);
  });
  const remember = (id: string, key: string, apply: (on: boolean) => void) => {
    const box = $<HTMLInputElement>(id);
    try {
      box.checked = localStorage.getItem(key) === '1';
    } catch {}
    apply(box.checked);
    box.onchange = () => {
      apply(box.checked);
      try {
        localStorage.setItem(key, box.checked ? '1' : '0');
      } catch {}
    };
  };
  remember('#soft', 'skyburst-soft', (on) => {
    fx.soft = on;
    bench.preview.soft = on;
  });
  remember('#rate', 'skyburst-fps', (on) => {
    $('#fps').hidden = !on;
  });

  // ---------- loop ----------
  function move(dt: number): void {
    cam.fov = innerWidth < innerHeight ? 82 : 70;
    const want = bench.active ? { x: 0, z: 0 } : controls.update(dt);
    const ease = 1 - Math.exp(-dt * 11);
    walk.x += (want.x - walk.x) * ease;
    walk.y += (want.z - walk.y) * ease;
    // Try each direction on its own, so you slide along edges instead of sticking to them
    const tryStep = (x: number, z: number) => {
      const y = floorAt(x, z);
      const tooHigh = y === null || y - feet.y > 0.55;
      if (tooHigh || Math.hypot(x - spot.x, z - spot.z) < 0.75) return;
      feet.x = x;
      feet.z = z;
    };
    tryStep(feet.x + walk.x * dt, feet.z);
    tryStep(feet.x, feet.z + walk.y * dt);
    const floor = floorAt(feet.x, feet.z) ?? feet.y;
    feet.y += (floor - feet.y) * (1 - Math.exp(-dt * 14));
    const pace = walk.length();
    step += pace * dt;
    const bob = calm.matches ? 0 : Math.sin(step * 4.2) * 0.022 * Math.min(1, pace / 3);
    shake *= Math.exp(-dt * 7);
    const jolt = calm.matches ? 0 : shake * 0.05;
    cam.position.set(feet.x, feet.y + 1.65 + bob, feet.z);
    cam.rotation.set(
      controls.pitch + (Math.random() - 0.5) * jolt,
      controls.yaw + (Math.random() - 0.5) * jolt,
      0,
    );
  }
  /** Tilt the view towards the shell unless the player is steering. */
  function helpLook(dt: number): void {
    if (sayFor > 0 && (sayFor -= dt) <= 0) say('');
    if (!watching) return;
    watching.t += dt * speed;
    const { flight, t, recipe } = watching;
    const over = flight.lands?.wet ? flight.lands.time : flight.fuse;
    if (t > over + 0.7 && !watching.told) {
      watching.told = true;
      review(recipe, flight);
    }
    if (t > over + 1.5) {
      watching = null;
      return;
    }
    if (bench.active || performance.now() - controls.steeredAt < 1200) return;
    const p = pathAt(flight.start, flight.velocity, SHELL_DRAG, Math.min(t, flight.lands?.time ?? flight.fuse));
    const d = new THREE.Vector3(...p).sub(cam.position);
    const yaw = Math.atan2(-d.x, -d.z);
    // Aim a little low, to keep the lake and its reflection in the picture when there is room
    const up = Math.atan2(d.y, Math.hypot(d.x, d.z)) - 0.22;
    const k = 1 - Math.exp(-dt * 2.6);
    const turn = Math.atan2(Math.sin(yaw - controls.yaw), Math.cos(yaw - controls.yaw));
    controls.yaw += turn * k;
    controls.pitch += (Math.max(0, up) - controls.pitch) * k;
  }
  function burnFuse(dt: number): void {
    clock += dt * speed;
    if (state === 'empty' && clock > 2.2) {
      state = 'ready';
      cord.visible = true;
      cord.geometry.setDrawRange(0, Infinity);
    }
    if (state !== 'burning') return;
    const left = Math.max(0, 1 - clock / FUSE);
    cord.geometry.setDrawRange(0, Math.floor((cordLength * left) / 36) * 36);
    const tip = curve.getPointAt(left);
    lanternLight.intensity = 5 + Math.random() * 3;
    for (let i = 0; i < SPARKS; i++) {
      const v = sparkVel[i];
      v.w -= dt * speed;
      if (v.w <= 0) {
        v.set((Math.random() - 0.5) * 1.6, Math.random() * 1.5, (Math.random() - 0.5) * 1.6, 0.08 + Math.random() * 0.3);
        sparkPos.set([tip.x, tip.y, tip.z], i * 3);
      }
      v.y -= 5 * dt * speed;
      sparkPos[i * 3] += v.x * dt * speed;
      sparkPos[i * 3 + 1] += v.y * dt * speed;
      sparkPos[i * 3 + 2] += v.z * dt * speed;
    }
    sparkGeo.attributes.position.needsUpdate = true;
    if (clock >= FUSE) fire();
  }

  let last = performance.now();
  let frames = 0;
  let since = last;
  let slowFor = 0;
  function measure(now: number): void {
    frames++;
    if (now - since < 1000) return;
    const fps = (frames * 1000) / (now - since);
    frames = 0;
    since = now;
    $('#fps').textContent = `${Math.round(fps)} fps · quality ${quality}`;
    slowFor = playing && fps < 40 ? slowFor + 1 : 0;
    if (slowFor >= 3 && quality > 0 && !forced) {
      quality--;
      slowFor = 0;
      setup();
    }
  }
  let waves = 0;
  function frame(now: number): void {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    waves += dt;
    if (playing) {
      move(dt);
      helpLook(dt);
      burnFuse(dt);
      fx.update(dt * speed);
      const canLight = state === 'ready' && near();
      $('#act').hidden = !(canLight || atBench());
      $('#act span').textContent = atBench() ? 'Build at the bench' : 'Light the fuse';
    } else {
      move(0);
    }
    bench.update(dt, waves, cam, calm.matches);
    cam.updateProjectionMatrix();
    world.inner.visible = Math.hypot(feet.x - SHED.x, feet.z - SHED.z) < 16;
    fx.glints(world.glintAt, world.glint);
    world.update(waves);
    if (composer) composer.render();
    else gl.render(scene, cam);
    measure(now);
  }
  addEventListener('resize', setup);
  setup();
  requestAnimationFrame(frame);
  // Handy in the browser's dev tools, and used by the automatic checks
  Object.assign(window, {
    __sky: {
      feet,
      controls,
      use,
      nextShell,
      slowMotion,
      sim: () => fx.age,
      world,
      /** Launch ready-made shell number r (or a recipe) and jump straight to t seconds after launch, frozen there. */
      show(r: number | Recipe, t: number) {
        speed = 1e-4;
        fx.update(60);
        fx.launch(toShell(typeof r === 'number' ? CLASSICS[r] : r), MOUTH, AIM);
        for (let done = 0; done < t; done += 0.05) fx.update(0.05);
      },
      setSpeed: (n: number) => (speed = n),
      shelf,
      bench,
      status: () => ({ state, playing, quality, speed, live: fx.busy, shell: loaded.name, atBench: bench.active, locked: controls.locked }),
    },
  });
}

try {
  boot();
} catch (e) {
  console.error(e);
  $('#how').textContent = 'Skyburst needs 3D graphics (WebGL), and this browser would not provide them.';
  $('#go').hidden = true;
}
