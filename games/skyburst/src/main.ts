// Skyburst: build shells in the shed, wheel them outside, set them up, light them, run, look up.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Controls } from './controls';
import { Fireworks } from './fx';
import { Sound } from './audio';
import { Bench } from './bench';
import { DroneView, interference } from './drone';
import { Flyer, PAD } from './flyer';
import { DOCK, floorAt, groundAt, inShed, SHED, SOLID } from './land';
import { Crowd } from './crowd';
import { loadModels, model } from './models';
import { Ducks } from './ducks';
import { BarrowView, clearPieces, Ghost, pieceMesh, SET_COLORS, StackView, TubeView, WallView } from './gear';
import {
  AIM,
  aimOf,
  barrowReach,
  blocked,
  cleanYard,
  FALLEN,
  landAt,
  LEANS,
  LOAD,
  MOUTH,
  mouthOf,
  outlook,
  PER_SET,
  roomFor,
  SETS,
  setOf,
  slotName,
  STACK,
  swing,
  tidy,
  tips,
  unfired,
  untidy,
  type Spot,
  type Tidied,
  type Tube,
} from './launchpad';
import { colorsOf, describePiece, isStand, lasts, READY, recognisePiece, toJets, toRocket, toShots, type Piece, type Stand } from './pieces';
import { CLASSICS, COLORS, KNOWN, toShell, WRAPS, type Recipe } from './recipe';
import { BOOK_GIFTS, Orders, type Show } from './orders';
import { CatalogView } from './catalog';
import { DiscoveryView } from './discoveries';
import { BoardView, BooksView, CATALOG, Reader, type Reading } from './paper';
import { wrapName } from './wraps';
import { OFF, RemoteView, type RemoteKey } from './remote';
import { canFilm, Film } from './film';
import { photograph, titleOf } from './postcard';
import { portrait } from './portrait';
import { ShareSheet } from './share';
import { codeIn, sameDesign, unpack } from './sharecode';
import { newId, read, Shelf, write } from './shelf';
import { flightAt, type Flight, type Vec } from './sim';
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
  ? 'Left thumb walks, right thumb looks. Tap things to use them.\nLight the red tube, set up more from the wheelbarrow, or build your own in the shed.'
  : 'WASD to walk, Shift to run, mouse to look. Click or press E to use things, Q for the remote.\nLight the red tube, set up more from the wheelbarrow, or build your own in the shed.';

function boot(): void {
  const view = $('#view');
  const gl = new THREE.WebGLRenderer({ antialias: !touch, powerPreference: 'high-performance' });
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.15;
  view.append(gl.domElement);

  // ---------- picture quality ----------
  // 2 = computers, 1 = phones, 0 = struggling. Drops by itself when frames take too long.
  const forced = /^[012]$/.exec(params.get('q') ?? '')?.[0];
  let quality = forced ? Number(forced) : touch ? 1 : 2;
  const world = makeWorld([256, 512, 1024][quality], touch ? 0.6 : 1);
  const { scene } = world;
  const cam = new THREE.PerspectiveCamera(70, 1, 0.1, 1500);
  cam.rotation.order = 'YXZ';
  cam.layers.enable(1);
  let composer: EffectComposer | null = null;
  /** The quality and sharpness the composer was made for. */
  let made = '';
  function setup(): void {
    const w = innerWidth;
    const h = innerHeight;
    gl.setPixelRatio(Math.min(devicePixelRatio, [1, 1.5, 2][quality]));
    gl.setSize(w, h);
    cam.aspect = w / h;
    cam.fov = w < h ? 82 : 70;
    cam.updateProjectionMatrix();
    const size = gl.getDrawingBufferSize(new THREE.Vector2());
    const ratio = gl.getPixelRatio();
    if (composer && made === `${quality} ${ratio}`) {
      // Only the window changed, so stretch what is there
      composer.setSize(size.x, size.y);
      return;
    }
    // The composer does not free its passes, and the glow holds a lot of graphics memory
    for (const p of composer?.passes ?? []) p.dispose();
    composer?.dispose();
    composer = null;
    made = `${quality} ${ratio}`;
    if (quality > 0) {
      const target = new THREE.WebGLRenderTarget(size.x, size.y, {
        type: THREE.HalfFloatType,
        samples: quality === 2 ? 4 : 0,
      });
      composer = new EffectComposer(gl, target);
      // The size above is already in real pixels. Without this the glow is drawn far bigger than the screen.
      composer.setPixelRatio(1);
      composer.addPass(new RenderPass(scene, cam));
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.4, 0.45, 0.6));
      composer.addPass(new OutputPass());
    }
    const side = [256, 512, 1024][quality];
    world.water.getRenderTarget().setSize(side, side);
    fx.detail = [0.5, 0.75, 1][quality];
    // Build every shader now. Left until something first comes into view, each one would stop the game for a moment.
    gl.setRenderTarget(composer?.renderTarget1 ?? null);
    gl.compile(scene, cam);
    gl.setRenderTarget(null);
  }

  // ---------- fireworks ----------
  const sound = new Sound();
  const away = (p: Vec) => cam.position.distanceTo(new THREE.Vector3(...p));
  /** From your head, wherever the camera is. */
  const fromYou = (p: Vec) => Math.hypot(p[0] - feet.x, p[1] - feet.y - 1.65, p[2] - feet.z);
  const fx = new Fireworks({
    splash(at) {
      sound.splash(away(at));
      if (ducks.near(at, 12)) note({ woke: true });
      ducks.startle(at, 14);
      world.ring(at[0], at[2], 1);
    },
    thud(at, left) {
      sound.thump(away(at));
      lay(at, left);
      if (left === null) ducks.inspect(at);
    },
    burst(at, size, crackles, crackleIn) {
      sound.boom(away(at), size);
      if (crackles) sound.crackle(away(at), crackleIn / speed);
      if (size === 1) shake = Math.max(shake, 14 / (6 + away(at)));
      if (size > 0.5 && ducks.near(at, 22)) note({ woke: true });
      ducks.startle(at, 42 * size);
      crowd.burst(size);
      const land = landAt(at[0], at[2]);
      if (size > 0.5 && land > 0 && at[1] - land < 7) scorch(at, size);
      const reach = size === 1 ? 13 : size > 0.5 ? 6 : 1.5;
      if (fromYou(at) < reach) knock();
      buffet(at, reach);
    },
  }, landAt);
  scene.add(fx.group);

  // ---------- the launch area ----------
  const yard = cleanYard(read('skyburst-yard'));
  /** Save the set-up. Whatever is in your hands is saved in the wheelbarrow. */
  const keep = () => {
    const mine = staged?.film ? staged.hands : hands; // put down while filming
    const held = typeof mine === 'object' ? mine.shell : null;
    const load = held ? [...yard.barrow.load, held] : yard.barrow.load;
    write('skyburst-yard', { ...yard, barrow: { ...yard.barrow, load } });
  };
  const barrow = new BarrowView();
  const ghost = new Ghost();
  const stack = new StackView();
  const remote = new RemoteView();
  const drone = new DroneView();
  scene.add(drone.group, drone.you);
  // What you hold is attached to your view
  const palm = new THREE.Group();
  cam.add(remote.group, palm);
  const ducks = new Ducks((at) => sound.quack(away(at)));
  const crowd = new Crowd({ x: DOCK.x + 2.3, z: -8 });
  scene.add(cam, barrow.group, stack.group, ghost.group, ducks.group, crowd.group);
  let tubes: TubeView[] = [];
  /** `tubes` and `yard.tubes` are always in the same order. */
  function addTube(v: TubeView, at = tubes.length): void {
    tubes.splice(at, 0, v);
    scene.add(v.group);
    v.number();
  }
  function dropTube(at: number): void {
    tubes[at].dispose();
    tubes.splice(at, 1);
    yard.tubes.splice(at, 1);
  }
  yard.tubes.forEach((t) => addTube(new TubeView(t)));
  barrow.stock(yard);

  // Burnt patches, and shells lying in the grass
  const SCORCH = new THREE.MeshBasicMaterial({ color: 0x050403, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const marks: THREE.Mesh[] = [];
  function scorch(at: Vec, size: number): void {
    const g = new THREE.CircleGeometry(2.3 * size, 22, 0, Math.PI * 2).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = i ? 0.75 + Math.random() * 0.4 : 1;
      const x = at[0] + p.getX(i) * k;
      const z = at[2] + p.getZ(i) * k;
      p.setXYZ(i, x, landAt(x, z) + 0.04, z);
    }
    const m = new THREE.Mesh(g, SCORCH);
    scene.add(m);
    marks.push(m);
    if (marks.length > 12) {
      const old = marks.shift()!;
      scene.remove(old);
      old.geometry.dispose();
    }
  }
  const BALL = new THREE.SphereGeometry(0.13, 16, 10);
  const lying: { mesh: THREE.Mesh; left: number; live: boolean }[] = [];
  function lay(at: Vec, left: number | null): void {
    const mesh = new THREE.Mesh(BALL, new THREE.MeshLambertMaterial({ color: 0xc98a4a, emissive: 0x2a1a0c }));
    mesh.position.set(at[0], landAt(at[0], at[2]) + 0.1, at[2]);
    scene.add(mesh);
    lying.push({ mesh, left: left ?? 25, live: left !== null });
  }

  // ---------- state ----------
  const shelf = new Shelf();
  const orders = new Orders();
  const board = new BoardView(orders);
  const books = new BooksView();
  const wall = new WallView();
  world.inner.add(board.group, books.group, wall.group);
  const reader = new Reader(touch);
  const stock = () => wall.stock(shelf.wall.map((id) => (id && shelf.get(id)) || null));
  stock();
  const catalog = new CatalogView(shelf, touch, {
    load: (p) => fetch(p),
    carried: () => `${yard.barrow.load.length} of ${LOAD}`,
    apart(p, mine) {
      readUp(null);
      openBench(mine ? structuredClone(p) : { ...structuredClone(p), id: newId(), name: `My ${p.name}`.slice(0, 32) });
    },
    close: () => readUp(null),
    share: (p) => openShare(p),
    changed: stock,
    click: (ok) => sound.clink(ok),
  });
  const discoveries = new DiscoveryView(shelf, touch, { close: () => readUp(null), click: () => sound.rustle() });
  cam.add(reader.group, catalog.group, discoveries.group);
  // The clean-up lever, on the wall by the door
  const LEVER = new THREE.Vector3(SHED.x + 0.23, SHED.floor + 1.32, SHED.z - 2.88);
  const lever = model('lever');
  const leverArm = model('lever_arm');
  const leverRim = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.66), new THREE.MeshBasicMaterial({ color: 0xffc64a }));
  lever.position.copy(LEVER);
  leverArm.position.copy(LEVER);
  leverArm.rotation.x = 0.45;
  leverRim.position.copy(LEVER).add(new THREE.Vector3(0, 0, -0.056));
  world.inner.add(lever, leverArm, leverRim);
  for (const o of [lever, leverArm, leverRim]) o.traverse((x) => x.layers.set(1));
  /** What the lever cleared, until something new is set out. */
  let tidied: Tidied | null = null;
  /** The note or book in your hands. */
  let reading: Reading | null = null;
  /** The open book in your hands, if it is one. */
  const bookOf = (r: Reading | null) => (r?.kind === 'catalog' ? catalog : r?.kind === 'book' ? discoveries : null);
  /** Things to say once the sky is quiet. */
  const news: string[] = [];
  /** See whether this is what somebody asked for. */
  function note(s: Show): void {
    for (const n of orders.check(s)) news.push(`${n.from.split(',')[0]} got what they asked for!\nThere is a thank-you on the corkboard.`);
    board.refresh();
  }
  let speed = 1;
  let playing = false;
  /** A firework lit for you, away from your own: one from a link, or one being filmed. */
  interface Staged {
    piece: Piece;
    tube: TubeView;
    /** Seconds since it was set up, and when it is all over. */
    t: number;
    end: number;
    /** Its flight, once it is up. The view follows this one and no other. */
    watch?: Watched;
    film: Film | null;
    quiet?: () => void;
    /** What to go back to after filming. */
    hands: typeof hands;
    was: { x: number; z: number; yaw: number; pitch: number };
  }
  let staged: Staged | null = null;
  interface Watched {
    recipe: Piece;
    /** Set for shells. */
    flight?: Flight;
    t: number;
    /** When it is over, and there is something to say about it. */
    over: number;
    /** Where to look at time t, or null to leave the view alone. */
    at(t: number): Vec | null;
    told: boolean;
    /** A photo was taken, or it was not worth one. */
    snapped?: boolean;
    /** Where it stands, for things that never leave the ground. */
    mouth?: Vec;
  }
  /** Everything in the air. The view follows the first one until it is over. */
  let flying: Watched[] = [];
  let volley = 0;
  interface HeldShell {
    kind: 'shell';
    shell: Piece;
  }
  /** Something to stand on the ground: a tube, a fountain or a candle. On the move it keeps its shell and its number. */
  interface HeldTube {
    kind: 'tube';
    shell: Piece | null;
    spent: boolean;
    /** null = it gets one when you set it down. */
    slot: number | null;
  }
  /** What you are holding. 'barrow' means its handles. */
  let hands: 'free' | 'barrow' | HeldShell | HeldTube = 'free';
  let lean = 2;
  /** Seconds since you were knocked over, or -1. */
  let down = -1;
  let remoteOpen = false;
  let pick = 0;
  let queue: { tube: TubeView; wait: number }[] = [];
  /** Candles and cakes in the middle of their shots, and small things in the air that could hit you. */
  let salvos: { shots: ReturnType<typeof toShots>; t: number; mouth: Vec; aim: Vec; yaw: number }[] = [];
  let darts: { flight: Flight; t: number }[] = [];
  let shake = 0;
  /** Seconds until your face is clean again. Counted here, because a CSS animation starts over whenever the game is hidden and shown. */
  let soot = 0;
  const feet = new THREE.Vector3(1, groundAt(1, 17), 17);
  const walk = new THREE.Vector2();
  let step = 0;
  /** No bobbing, shaking or swooping. Follows the device until you choose in the menu. */
  const calm = { matches: matchMedia('(prefers-reduced-motion: reduce)').matches };

  const say = (s: string) => {
    $('#say').textContent = s;
  };
  let sayFor = 0;
  const atBench = () => Math.abs(feet.x - SHED.x) < 2.7 && feet.z > SHED.z + 0.3 && feet.z < SHED.z + 3;
  function tell(text: string, seconds = 4): void {
    say(text);
    sayFor = seconds;
  }
  function slowMotion(): void {
    speed = speed === 1 ? 0.25 : 1;
    $('#slow').setAttribute('aria-pressed', String(speed !== 1));
    $('#slow b').textContent = speed === 1 ? 'Off' : 'On';
  }
  // ---------- what the two action buttons do ----------
  interface Deed {
    label: string;
    /** Missing when it can't be done right now. */
    go?: () => void;
  }
  const holding = <K extends 'shell' | 'tube'>(kind: K) =>
    (typeof hands === 'object' && hands.kind === kind ? hands : null) as (K extends 'shell' ? HeldShell : HeldTube) | null;
  const ahead = (d: number): [number, number] => [feet.x - Math.sin(controls.yaw) * d, feet.z - Math.cos(controls.yaw) * d];
  /** What you tapped. While it is set, deeds() goes by this and not by what is in the middle of the view. */
  interface Target {
    kind: 'note' | 'book' | 'wall' | 'lever' | 'bench' | 'load' | 'tube' | 'stack' | 'drone';
    /** Which one. -1 is the wheelbarrow itself. */
    at: number;
    yaw: number;
  }
  let aimed: Target | null = null;
  const on = (k: Target['kind']) => !aimed || aimed.kind === k;
  /** Which one you tapped or, without a tap, which one you look at. */
  const chosen = (k: Target['kind'], look: () => number) => (!aimed ? look() : aimed.kind === k ? aimed.at : -1);
  /** How well something at x, z is lined up with where you face. Lower is better, Infinity is out of reach. */
  function facing(x: number, z: number, reach: number): number {
    const d = Math.hypot(x - feet.x, z - feet.z);
    if (d > reach) return Infinity;
    const want = Math.atan2(feet.x - x, feet.z - z);
    const yaw = aimed?.yaw ?? controls.yaw;
    const off = Math.abs(Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)));
    return off > 0.9 && d > 0.9 ? Infinity : off + d * 0.15;
  }
  /** Where the tube in your hands would stand, the tube you face, and the shell you look at in the wheelbarrow. */
  let spot: Spot | null = null;
  let faced: TubeView | null = null;
  let eyed = -1;
  /** The note you look at on the corkboard, or -1. */
  let pinned = -1;
  /** You look at the drone on its pad. */
  let padded = false;
  /** The same for the books on the bench, the favourites on the wall, and the lever. */
  let booked = -1;
  let liked = -1;
  let levered = false;
  /** The number that what you hold will get, and the empty it replaces. */
  let room: ReturnType<typeof roomFor> = null;
  const roomNow = (needsTube: boolean) => roomFor(yard, needsTube, tubes.filter((t) => t.state === 'burning').map((t) => t.tube));
  const full = (): Deed => ({ label: `Set ${SETS[yard.set]} is full` });
  /** Work out what E and Q do from where you stand, what you face and what you hold. */
  function deeds(): { act?: Deed; alt?: Deed } {
    spot = faced = room = null;
    eyed = pinned = booked = liked = -1;
    levered = padded = false;
    if (down >= 0) return {};
    if (reading) return pages(reading);
    const wire: Deed = { label: 'Remote', go: () => toggleRemote() };
    if (remoteOpen) return { act: chosenDeed(), alt: { label: 'Put away', go: () => toggleRemote() } };
    if (air) return { act: !canFilm() || air.landing ? undefined : { label: rec ? 'Stop filming' : 'Film', go: () => (rec ? void stopRec() : startRec()) }, alt: wire };
    const b = yard.barrow;
    const toStack = facing(STACK.x, STACK.z, 2.8);
    const load = holding('tube');
    if (load) {
      if (isStand(load.shell)) {
        // Fountains and candles come from the wheelbarrow, so that is where they go back
        if (load.spent && (toStack < 0.8 || facing(b.x, b.z, 2.2) < 0.75)) return { act: { label: 'Throw it away', go: bin } };
        if (facing(b.x, b.z, 2.2) < 0.75) return { act: { label: 'Put it back', go: () => void stow(load.shell!) } };
      } else if (toStack < 0.8) return { act: { label: 'Put it on the stack', go: stackIt } };
      const [x, z] = ahead(2.3);
      // In front of an empty of another kind, it takes that one's place
      let old: TubeView | null = null;
      let near = Infinity;
      for (const t of load.spent ? [] : tubes) {
        if (t.state !== 'empty' || !(isStand(load.shell) || t.own)) continue;
        const f = facing(t.tube.x, t.tube.z, 2.8);
        if (f < near && (f < 0.6 || Math.hypot(t.tube.x - x, t.tube.z - z) < 1.1)) [near, old] = [f, t];
      }
      if (old) {
        const t = old;
        spot = { x: t.tube.x, z: t.tube.z, yaw: t.tube.yaw, lean: t.tube.lean };
        return { act: { label: `Swap it in as ${slotName(t.tube.slot)}`, go: () => swapIn(t, load.shell) } };
      }
      spot = { x, z, yaw: controls.yaw, lean };
      room = load.slot === null ? roomNow(!isStand(load.shell)) : { slot: load.slot };
      const why = room ? blocked(x, z, { ...yard, tubes: yard.tubes.filter((t) => t !== room?.gone) }) : full().label;
      return {
        act: why ? { label: why } : { label: `Set it down as ${slotName(room!.slot)}`, go: setDown },
        alt: { label: `Lean: ${LEANS[lean].name}`, go: () => void (lean = (lean + 1) % LEANS.length) },
      };
    }
    const piece = holding('shell');
    if ((hands === 'free' || hands === 'barrow') && Math.abs(feet.x - SHED.x) < 3 && Math.abs(feet.z - SHED.z) < 3) {
      const i = !on('note') ? null : (aimed?.at ?? board.aimedAt(cam));
      const n = i === null ? undefined : orders.at(i);
      pinned = i ?? -1;
      if (n) return { act: { label: orders.done.has(n.id) ? 'Read the thank-you' : 'Read the note', go: () => pickNote(i!) }, alt: wire };
      if (i !== null) return { act: { label: 'No more notes. You did them all!' }, alt: wire };
      const look = cam.getWorldDirection(new THREE.Vector3());
      const to = LEVER.clone().sub(cam.position);
      if (aimed ? on('lever') : to.length() < 2.8 && to.angleTo(look) < 0.3) {
        levered = true;
        return { act: leverDeed(), alt: wire };
      }
      booked = chosen('book', () => books.aimedAt(cam));
      if (booked === CATALOG) return { act: { label: 'Open the catalog', go: () => readUp({ kind: 'catalog' }) }, alt: wire };
      if (booked >= 0) return { act: { label: 'Open the Big Book of Booms', go: () => readUp({ kind: 'book' }) }, alt: wire };
      liked = chosen('wall', () => wall.aimedAt(cam, 0.24));
      const p = shelf.get(shelf.wall[liked] ?? '');
      if (p) return { act: b.load.length < LOAD ? { label: `Load ${p.name}`, go: () => void fromWall(p) } : { label: 'The wheelbarrow is full' }, alt: wire };
    }
    if (atBench() && on('bench')) return { act: { label: 'Build at the bench', go: () => openBench() }, alt: wire };
    if (hands === 'barrow') return on('load') ? { act: { label: 'Let go', go: letGo }, alt: wire } : {};
    let best = Math.min(on('load') ? facing(b.x, b.z, 3) : Infinity, piece || !on('stack') ? Infinity : toStack);
    for (const [i, t] of tubes.entries()) {
      if (aimed && !(on('tube') && aimed.at === i)) continue;
      const f = facing(t.tube.x, t.tube.z, 2.8);
      if (f < best) [best, faced] = [f, t];
    }
    if (on('drone') && !drone.out && facing(PAD.x, PAD.z, 2.8) < best) {
      faced = null;
      padded = true;
      return { act: { label: 'Fly the drone', go: takeOff }, alt: wire };
    }
    if (faced) {
      const t = faced;
      if (t.state === 'burning') return {};
      const inside = t.state === 'ready' ? t.tube.shell : null;
      if (piece && t.own) return { act: inside ? { label: 'Shells go in tubes' } : { label: 'Put it in a tube here', go: () => swapIn(t, piece.shell) }, alt: wire };
      if (piece) return { act: { label: inside ? `Swap with ${inside.name}` : 'Load the tube', go: () => loadTube(t, piece.shell) }, alt: wire };
      const move: Deed = { label: 'Move or aim', go: () => pickUp(t) };
      if (inside) return { act: { label: 'Light the fuse', go: () => light(t) }, alt: move };
      if (t.tube.shell) return { act: { label: `Reload ${t.tube.shell.name}`, go: () => refill([t]) }, alt: move };
      return { act: move, alt: wire };
    }
    if (best === Infinity) return piece ? { act: { label: tubes.some((t) => !t.own || t.state === 'empty') ? 'Take it to a tube' : 'Set up a tube first' }, alt: wire } : { alt: wire };
    if (best === toStack && !piece) {
      return { act: roomNow(true) ? { label: 'Take a tube', go: takeTube } : full(), alt: wire };
    }
    if (piece) return { act: { label: 'Put it back', go: putBack }, alt: wire };
    const push: Deed | undefined = Math.hypot(b.x - feet.x, b.z - feet.z) < 2.4 ? { label: 'Push the wheelbarrow', go: grab } : undefined;
    eyed = chosen('load', () => barrow.aimedAt(cam));
    if (!b.load[eyed]) return { act: push, alt: wire };
    const i = eyed;
    if (isStand(b.load[i]) && !roomNow(false) && !tubes.some((t) => t.state === 'empty')) return { act: full(), alt: push ?? wire };
    return { act: { label: `Take ${b.load[i].name}`, go: () => take(i) }, alt: push ?? wire };
  }
  let now: ReturnType<typeof deeds> = {};
  const does = (which: 'act' | 'alt') => {
    if (bench.active || staged?.film) return;
    deeds()[which]?.go?.();
    now = deeds();
  };

  // ---------- using things by touching them ----------
  const finger = new THREE.Raycaster();
  finger.layers.enableAll();
  finger.params.Points.threshold = 0;
  const BENCH = new THREE.Box3(new THREE.Vector3(SHED.x - 2.5, SHED.floor, SHED.z + 1.75), new THREE.Vector3(SHED.x + 2.5, SHED.floor + 1.75, SHED.z + 2.95));
  /** What is at this point of the window, if it is something you can use. */
  function touched(x: number, y: number): Target | null {
    finger.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), cam);
    const indoors = inShed(feet.x, feet.z);
    finger.far = indoors ? 4 : 5;
    const roots: [THREE.Object3D, Target['kind'], number][] = [[barrow.group, 'load', -1], [stack.group, 'stack', 0], [drone.group, 'drone', 0], ...tubes.map((t, i): [THREE.Object3D, Target['kind'], number] => [t.group, 'tube', i])];
    if (indoors) roots.push([board.group, 'note', -1], [books.group, 'book', -1], [wall.group, 'wall', -1], [lever, 'lever', 0], [leverArm, 'lever', 0]);
    const yawTo = (p: THREE.Vector3) => Math.atan2(feet.x - p.x, feet.z - p.z);
    for (const hit of finger.intersectObjects(roots.map(([o]) => o), true)) {
      let at: number | undefined;
      let hidden = ((hit.object as THREE.Mesh).material as THREE.Material).side === THREE.BackSide; // an outline
      let root: (typeof roots)[number] | undefined;
      for (let o: THREE.Object3D | null = hit.object; o && !root; o = o.parent) {
        hidden ||= !o.visible;
        at ??= o.userData.at as number | undefined;
        root = roots.find(([r]) => r === o);
      }
      if (!root || hidden) continue;
      const [group, kind, usual] = root;
      at ??= usual;
      if (at < 0 && kind !== 'load') continue;
      // Tubes and the wheelbarrow are reached by where they stand, not by the part you touched
      return { kind, at, yaw: kind === 'drone' ? Math.atan2(feet.x - PAD.x, feet.z - PAD.z) : yawTo(kind === 'tube' || kind === 'load' || kind === 'stack' ? group.position : hit.point) };
    }
    const p = indoors && finger.ray.intersectBox(BENCH, new THREE.Vector3());
    return p ? { kind: 'bench', at: 0, yaw: yawTo(p) } : null;
  }
  /** Use what was tapped. */
  function tap(x: number, y: number): void {
    if (!playing || bench.active || remoteOpen || bookOf(reading) || staged?.film || air) return;
    if (reading) return does('act');
    cam.updateMatrixWorld();
    // Fingers are wide, so look around the spot too
    for (const [dx, dy] of [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]]) {
      const t = touched(x + dx, y + dy);
      if (t && (!aimed || aimed.kind === 'bench')) aimed = t;
      if (aimed && aimed.kind !== 'bench') break;
    }
    // With something to set down in your hands, a tap anywhere puts it where the outline is
    if (aimed || holding('tube')) {
      const deed = deeds().act;
      aimed = null;
      if (deed?.go) deed.go();
      else if (deed) tell(deed.label, 2);
    }
    now = deeds();
  }

  // ---------- notes and the discovery book ----------
  function readUp(r: Reading | null, relock = true): void {
    if (r && hands === 'barrow') letGo();
    const was = bookOf(reading);
    const book = bookOf(r);
    reading = r;
    // The mouse presses what is printed in a book, like the buttons on the remote
    if (book) {
      book.show();
      controls.free = true;
      document.exitPointerLock?.();
    } else if (was) {
      controls.free = false;
      gl.domElement.style.cursor = '';
      if (relock) controls.lock();
    }
    board.refresh(r?.kind === 'note' ? orders.up.indexOf(r.note.id) : -1);
    $('#hud').classList.toggle('reading', !!r);
    $('#read').textContent = !r ? '' : r.kind === 'note' ? reader.words(r) : book!.words;
    sound.rustle();
  }
  function pickNote(i: number): void {
    const n = orders.at(i);
    if (n) readUp({ kind: 'note', note: n, done: orders.done.has(n.id) });
  }
  function pages(r: Reading): { act?: Deed; alt?: Deed } {
    if (r.kind !== 'note') return { act: { label: bookOf(r)!.chosen, go: () => turnTo() }, alt: { label: 'Close', go: () => readUp(null) } };
    const back: Deed = { label: 'Pin it back', go: () => readUp(null) };
    if (!r.done) return { act: back };
    const keep = () => {
      orders.collect(r.note.id);
      readUp(null);
      tell(`New wrapper: ${wrapName(r.note.wrap)}.\nIt is with the others at the bench.`, 6);
    };
    return { act: { label: 'Keep the wrapper', go: keep }, alt: back };
  }

  /** Press something in the open book. */
  function turnTo(id?: string): void {
    const book = bookOf(reading);
    book?.press(id);
    if (book && reading) put('#read', book.words);
  }
  /** A copy for the wheelbarrow. False when it is full. */
  function fetch(p: Piece): boolean {
    if (yard.barrow.load.length >= LOAD) return false;
    yard.barrow.load.push(structuredClone(p));
    changed();
    return true;
  }
  function fromWall(p: Piece): void {
    if (!fetch(p)) return;
    sound.clink(false);
    tell(`${p.name} is in the wheelbarrow. ${yard.barrow.load.length} of ${LOAD}.`, 3);
  }

  // ---------- the clean-up lever ----------
  function leverDeed(): Deed {
    if (tubes.some((t) => t.state === 'burning') || queue.length) return { label: 'Something is still burning' };
    if (tubes.length) {
      const left = unfired(yard).length;
      return { label: `Clear ${tubes.length > 1 ? `all ${tubes.length}` : 'the only one'}${left ? ` (${left} not fired)` : ''}`, go: cleanUp };
    }
    return tidied ? { label: 'Put it all back', go: putAllBack } : { label: 'Nothing to clean up' };
  }
  function rebuild(): void {
    for (const t of tubes) t.dispose();
    tubes = [];
    for (const t of yard.tubes) addTube(new TubeView(t));
    changed();
    sound.thump(1);
    sound.clink(!tidied);
  }
  function cleanUp(): void {
    tidied = tidy(yard);
    rebuild();
    // Burnt grass and shells that never went off
    for (const m of marks.splice(0)) {
      scene.remove(m);
      m.geometry.dispose();
    }
    for (const l of lying) if (!l.live) l.left = 0;
    const { moved, away } = tidied;
    const back = moved.length ? `${moved.length} not fired: back in the wheelbarrow.` : '';
    tell(`All clean!${back || away ? '\n' : ''}${back}${away ? ` ${away} did not fit, and ${away > 1 ? 'were' : 'was'} put away.` : ''}`, 5);
  }
  function putAllBack(): void {
    if (!tidied) return;
    untidy(yard, tidied);
    tidied = null;
    rebuild();
    tell('Everything is back where it was.', 3);
  }

  // ---------- the wheelbarrow ----------
  function changed(): void {
    barrow.stock(yard);
    keep();
  }
  function grab(): void {
    hands = 'barrow';
    sound.clink(true);
  }
  function letGo(): void {
    hands = 'free';
    sound.clink(false);
    keep();
  }
  function take(i: number): void {
    const [shell] = yard.barrow.load.splice(i, 1);
    if (!shell) return;
    hands = isStand(shell) ? { kind: 'tube', shell, spent: false, slot: null } : { kind: 'shell', shell };
    lean = isStand(shell) ? (shell.type === 'candle' || shell.type === 'rocket' ? 1 : 0) : 2;
    sound.clink(true);
    changed();
  }
  /** A burnt-out case. */
  function bin(): void {
    hands = 'free';
    sound.thump(1);
    keep();
  }
  /** Put a shell in the wheelbarrow. False if there is no room. */
  function stow(shell: Piece): boolean {
    if (yard.barrow.load.length >= LOAD) {
      tell('The wheelbarrow is full.');
      return false;
    }
    yard.barrow.load.push(shell);
    hands = 'free';
    sound.clink(false);
    changed();
    return true;
  }
  function putBack(): void {
    const piece = holding('shell');
    if (piece) stow(piece.shell);
  }

  // ---------- tubes ----------
  function takeTube(): void {
    hands = { kind: 'tube', shell: null, spent: false, slot: null };
    lean = 2;
    sound.clink(true);
  }
  /** Back on the stack. A shell still inside goes to the wheelbarrow. */
  function stackIt(): void {
    const held = holding('tube');
    if (!held) return;
    if (held.shell && !held.spent && !stow(held.shell)) return;
    hands = 'free';
    sound.thump(1);
    keep();
  }
  function setDown(): void {
    const held = holding('tube');
    if (!held || !spot || !room) return;
    if (room.gone) dropTube(yard.tubes.indexOf(room.gone));
    const tube: Tube = { ...spot, shell: held.shell, spent: held.spent, slot: room.slot, fired: 0 };
    yard.tubes.push(tube);
    tidied = null;
    addTube(new TubeView(tube));
    hands = 'free';
    sound.thump(1);
    keep();
  }
  /** Put what you hold exactly where an empty stands. A tube goes back to the stack, a burnt-out case is thrown away. */
  function swapIn(t: TubeView, shell: Piece | null): void {
    const at = tubes.indexOf(t);
    if (at < 0) return;
    const tube: Tube = { ...t.tube, shell, spent: false };
    dropTube(at);
    yard.tubes.splice(at, 0, tube);
    addTube(new TubeView(tube), at);
    hands = 'free';
    sound.thump(1);
    sound.clink(false);
    if (shell && tips(shell, tube.lean)) tell('That looks wobbly.');
    keep();
  }
  function pickUp(t: TubeView): void {
    const at = tubes.indexOf(t);
    if (at < 0) return;
    dropTube(at);
    hands = { kind: 'tube', shell: t.tube.shell, spent: t.tube.spent, slot: t.tube.slot };
    lean = t.tube.lean;
    sound.clink(true);
    keep();
  }
  /** Slide a shell into a tube. If one is in there already, it ends up in your hands. */
  function loadTube(t: TubeView, shell: Piece): void {
    const old = t.state === 'ready' ? t.tube.shell : null;
    Object.assign(t.tube, { shell, spent: false });
    t.refresh();
    hands = old ? { kind: 'shell', shell: old } : 'free';
    sound.thump(1);
    sound.clink(false);
    if (tips(shell, t.tube.lean)) tell('That looks wobbly.');
    keep();
  }
  function light(t: TubeView): void {
    if (!t.tube.shell) return;
    t.light(4.5, tips(t.tube.shell, t.tube.lean));
    sound.fuse(true);
    tell('Lit! Back away!');
  }
  function refill(list: TubeView[]): void {
    for (const t of list) {
      if (t.state !== 'empty' || !t.tube.shell) continue;
      t.tube.spent = false;
      t.refresh();
    }
    sound.clink(true);
    keep();
  }
  function fire(t: TubeView): void {
    if (!tubes.some((x) => x !== t && x.hissing)) sound.fuse(false);
    const { x, z, yaw, lean, shell } = t.tube;
    if (!shell) return;
    if (rec) {
      rec.piece = shell;
      rec.film.name = titleOf(shell);
    }
    t.tube.fired = 1 + Math.max(...yard.tubes.map((o) => o.fired));
    const aim = aimOf(yaw, t.tipping ? FALLEN : LEANS[lean].angle);
    const mouth = mouthOf(x, z, aim, shell);
    if (t.tipping) mouth[1] += 0.2;
    if (!flying.length) volley = 0;
    volley++;
    if (isStand(shell) && shell.type !== 'rocket') return perform(t, shell, mouth, aim, yaw);
    const design = shell.type === 'rocket' ? toRocket(shell) : toShell(shell);
    const flight = fx.launch(design, mouth, aim);
    if (design.motor) {
      t.showing = 0.01; // gone at once, leaving its stand
      darts.push({ flight, t: 0 });
      sound.whoosh(away(mouth), design.motor.burn / speed);
    }
    const over = flight.lands?.wet ? flight.lands.time : flight.fuse;
    flying.push({ flight, t: 0, recipe: shell, told: false, over, at: (s) => flightAt(flight, s) });
    if (!design.motor) sound.lift(away(mouth));
    if (design.tail?.whistle) sound.whistle(away(mouth), Math.min(flight.fuse, flight.lands?.time ?? 9) / speed);
    shake = Math.max(shake, 0.5 / (1 + away(mouth) * 0.3));
    if (Math.hypot(feet.x - x, feet.z - z) < 1.7) knock();
    keep();
  }
  /** A fountain, candle or cake starts its show. It stays busy until the last spark. */
  function perform(t: TubeView, piece: Exclude<Stand, { type: 'rocket' }>, mouth: Vec, aim: Vec, yaw: number): void {
    const over = lasts(piece);
    t.showing = over;
    let look: Vec | null = null;
    if (piece.type === 'fountain') {
      const jets = toJets(piece);
      fx.fountain(jets, mouth, aim);
      sound.roar(
        away(mouth),
        jets.map((j) => ({ start: j.start / speed, burn: j.burn / speed, power: j.speed / 13, crackle: j.effect === 'crackle' })),
      );
      ducks.startle(mouth, 7);
    } else {
      const shots = toShots(piece);
      salvos.push({ shots: [...shots], t: 0, mouth, aim, yaw });
      // Watch the middle of the air it fires into, rather than chasing every star
      if (shots.length) look = outlook(piece, mouth, aim).points[26];
    }
    flying.push({ t: 0, recipe: piece, told: false, over: over + 0.4, at: () => look, mouth });
    keep();
  }
  /** Fire the shots that are due. A star from a fallen candle can bowl you over. */
  function shoot(dt: number): void {
    for (const s of salvos) {
      s.t += dt;
      while (s.shots.length && s.shots[0].time <= s.t) {
        const { design, side, off } = s.shots.shift()!;
        const from = s.mouth.map((v, i) => v + [Math.cos(s.yaw), 0, -Math.sin(s.yaw)][i] * off) as Vec;
        const wobble = swing(s.aim, s.yaw, side).map((a) => a + (Math.random() - 0.5) * 0.05);
        const long = Math.hypot(...wobble);
        darts.push({ flight: fx.launch(design, from, wobble.map((a) => a / long) as Vec), t: 0 });
        sound.foomp(away(s.mouth));
      }
    }
    salvos = salvos.filter((s) => s.shots.length);
    for (const d of darts) {
      d.t += dt;
      const at = flightAt(d.flight, d.t);
      if (fromYou(at) < 0.9) knock();
      if (air && air.flyer.shock < 0.5) buffet(at, 1.4);
    }
    darts = darts.filter((d) => d.t < (d.flight.lands?.time ?? d.flight.fuse));
  }
  /** Too close! Over you go, and up again. */
  function knock(): void {
    if (down >= 0) return;
    if (rec) void stopRec(false);
    if (air) touchDown();
    if (hands === 'barrow') hands = 'free';
    if (remoteOpen) toggleRemote();
    if (reading) readUp(null);
    down = 0;
    sound.ring();
    sound.thump(0);
    soot = 5;
    tell('Too close!', 3);
  }

  // ---------- the drone ----------
  interface Air {
    flyer: Flyer;
    /** Where you were looking when you left. */
    was: { yaw: number; pitch: number };
    /** Seconds since it took off, or since it started back. */
    t: number;
    landing: boolean;
    /** The drone's view, for the way back. */
    view: THREE.Quaternion;
  }
  let air: Air | null = null;
  let rec: { film: Film; piece: Piece | null; quiet?: () => void; from: number } | null = null;
  const SWAP = 0.9; // seconds from your eyes to the drone's, and back
  let taught = false;
  function takeOff(): void {
    if (air || staged || bench.active || down >= 0) return;
    if (reading) readUp(null);
    if (hands === 'barrow') letGo();
    if (remoteOpen) toggleRemote();
    const flyer = new Flyer();
    air = { flyer, was: { yaw: controls.yaw, pitch: controls.pitch }, t: 0, landing: false, view: new THREE.Quaternion() };
    walk.set(0, 0);
    controls.yaw = 0; // out over the lake
    controls.pitch = -0.08;
    document.body.classList.add('flying');
    $('#air').hidden = $('#land').hidden = false;
    sound.clink(true);
    if (!taught) tell(touch ? 'Left thumb flies, right thumb looks, arrows go up and down.\nSet things off with the remote.' : 'WASD to fly, Space up, X down, Shift for speed.\n1 to 0 sets things off. G lands.', 8);
    taught = true;
  }
  /** Back to your own eyes. The drone flies itself home. */
  function land(): void {
    if (!air || air.landing) return;
    if (rec) return void stopRec();
    if (remoteOpen) toggleRemote();
    air.landing = true;
    air.t = 0;
    Object.assign(controls, air.was);
    controls.steeredAt = performance.now();
    document.body.classList.remove('flying');
    $('#air').hidden = $('#land').hidden = true;
    sound.hum(null);
    if (calm.matches) touchDown();
  }
  function touchDown(): void {
    if (!air) return;
    if (!air.landing) Object.assign(controls, air.was);
    drone.home(air.flyer.pos, calm.matches);
    drone.you.visible = false;
    air = null;
    document.body.classList.remove('flying');
    $('#air').hidden = $('#land').hidden = true;
    sound.hum(null);
  }
  /** Something went off near the drone. */
  function buffet(at: Vec, reach: number): void {
    if (!air || air.landing || !air.flyer.knock(at, reach)) return;
    sound.thump(1);
    sound.clink(false);
    if (sayFor <= 0) tell(['The drone did not enjoy that.', 'Close one!', 'Sparks came out. Probably fine.'][Math.floor(Math.random() * 3)], 2.5);
  }
  /** Move the camera from your eyes, where it is now, to the drone. */
  function fly(dt: number): void {
    if (!air) return;
    const { flyer, view } = air;
    air.t += dt;
    if (!air.landing) {
      const want = controls.fly(dt);
      if (air.t < 1.3) want[1] = Math.max(want[1], 4); // up off the pad first
      if (dt) flyer.step(dt, want);
      const [nod, tilt] = calm.matches ? [0, 0] : flyer.wobble;
      const jolt = calm.matches ? 0 : shake * 0.03;
      // It leans a little into its turns
      const across = flyer.vel[0] * Math.cos(controls.yaw) - flyer.vel[2] * Math.sin(controls.yaw);
      view.setFromEuler(new THREE.Euler(controls.pitch + nod + (Math.random() - 0.5) * jolt, controls.yaw, tilt - (calm.matches ? 0 : across * 0.004), 'YXZ'));
      if (dt) sound.hum(Math.min(1, Math.hypot(...flyer.vel) / 14));
      put('#high', `${Math.round(flyer.pos[1])} m up`);
      put('#rec', rec ? `REC 0:${String(Math.floor((performance.now() - rec.from) / 1000)).padStart(2, '0')}` : 'Standby');
      $('#rec').classList.toggle('on', !!rec);
    }
    interference($<HTMLCanvasElement>('#noise'), flyer.shock > 0.04 ? flyer.shock : 0, fx.soft || calm.matches);
    const k = THREE.MathUtils.smoothstep(calm.matches ? 1 : air.t / SWAP, 0, 1);
    const there = air.landing ? 1 - k : k;
    if (there > 0.5) drone.leave();
    cam.position.lerp(new THREE.Vector3(...flyer.pos), there);
    cam.quaternion.slerp(view, there);
    drone.you.visible = there > 0.25;
    drone.you.position.copy(feet);
    drone.you.rotation.y = air.was.yaw;
    if (air.landing && k === 1) touchDown();
  }
  function startRec(): void {
    if (rec || !air) return;
    sound.start();
    const tape = sound.record();
    try {
      rec = { film: new Film(gl.domElement, 'From the drone', tape?.stream ?? null), piece: null, quiet: tape?.stop, from: performance.now() };
      sound.clink(true);
    } catch {
      tape?.stop();
      tell('This browser could not make a video.');
    }
  }
  /** Stop filming and show the video. Without `show` it is thrown away. */
  async function stopRec(show = true): Promise<void> {
    const r = rec;
    if (!r) return;
    rec = null;
    if (show) {
      play(false);
      $('#card').hidden = true;
    }
    const brief = performance.now() - r.from < 2500;
    const video = await r.film.stop();
    r.quiet?.();
    if (!show) return;
    const problem = video ? '' : brief ? 'That was too short to make a video. Film a little longer.' : 'The video did not work. Sorry!';
    if (r.piece) openShare(r.piece, video, problem);
    else sheet.openVideo(video, problem);
  }

  // ---------- the remote ----------
  interface Key extends RemoteKey {
    go: () => void;
  }
  const byWire = (t: TubeView, wait: number) => queue.push({ tube: t, wait });
  /** The things in the set showing. */
  const inSet = () => tubes.filter((t) => setOf(t.tube.slot) === yard.set);
  const numbered = (n: number) => tubes.find((t) => t.tube.slot === yard.set * PER_SET + n);
  const isReady = (t: TubeView) => t.state === 'ready' && !queue.some((q) => q.tube === t);
  const ready = () => inSet().filter(isReady).sort((a, b) => a.tube.slot - b.tube.slot);
  function chooseSet(n: number): void {
    yard.set = n;
    keep();
  }
  function press(n: number): void {
    const t = numbered(n);
    if (!t || !ready().includes(t)) return;
    byWire(t, 0);
    sound.clink(true);
  }
  /** The remote's buttons, always the same ones in the same places. */
  function keys(): Key[] {
    const set = ready();
    const list: Key[] = Array.from({ length: PER_SET }, (_, n) => {
      const t = numbered(n);
      const shell = t?.tube.shell;
      const color = shell && !t.tube.spent ? '#' + WRAPS[shell.wrap].toString(16).padStart(6, '0') : undefined;
      return { text: String(n + 1), go: () => press(n), off: !t || !set.includes(t), color, hot: t?.state === 'burning' };
    });
    list.push({ text: 'All at once', off: !set.length, go: () => set.forEach((t) => byWire(t, Math.random() * 0.25)) });
    list.push({ text: 'One by one', off: !set.length, go: () => set.forEach((t, i) => byWire(t, i * 1.3)) });
    list.push({ text: 'Reload all', off: !inSet().some((t) => t.state === 'empty' && t.tube.shell), go: () => refill(inSet()) });
    SETS.forEach((name, i) => {
      const n = tubes.filter((t) => setOf(t.tube.slot) === i && isReady(t)).length;
      list.push({ text: n ? `${name} · ${n}` : name, off: false, lit: i === yard.set ? SET_COLORS[i] : undefined, go: () => chooseSet(i) });
    });
    list.push({ text: air ? 'Land' : 'Drone', off: !!staged || !!air?.landing, go: () => (air ? land() : takeOff()) });
    return list;
  }
  function chosenDeed(): Deed {
    const k = keys()[pick];
    return k.off ? { label: k.text } : { label: k.text, go: () => pushKey(pick) };
  }
  /** A button on the remote goes in, whether it does anything or not. */
  function pushKey(i: number): void {
    remote.push(i);
    if (i === OFF) return toggleRemote();
    pick = i;
    const k = keys()[i];
    if (!k.off) k.go();
    sound.clink(!k.off);
  }
  function toggleRemote(relock = true): void {
    if (reading) readUp(null);
    if (!remoteOpen && hands === 'barrow') letGo();
    remoteOpen = !remoteOpen;
    pick = Math.max(0, keys().findIndex((k) => !k.off));
    // The mouse is for pressing buttons while the remote is out, and for looking around otherwise
    controls.free = remoteOpen;
    if (remoteOpen) document.exitPointerLock?.();
    else {
      gl.domElement.style.cursor = '';
      if (relock) controls.lock();
    }
    sound.clink(remoteOpen);
  }
  function drawRemote(): void {
    $('#remote').setAttribute('aria-pressed', String(remoteOpen));
    put('#remote b', remoteOpen ? 'Put away' : `${SETS[yard.set]}: ${ready().length} ready`);
    if (!remoteOpen) return;
    const t = numbered(pick);
    const name = SETS[yard.set];
    const line = pick < PER_SET ? (t ? `${name}${pick + 1}: ${t.state === 'ready' ? t.tube.shell!.name : t.state === 'burning' ? 'Firing!' : t.own ? (t.tube.shell?.type === 'rocket' ? 'Flown away' : 'Burnt out') : 'Empty'}` : `${name}${pick + 1}: nothing set up`) : `Set ${name}: ${ready().length} ready`;
    remote.draw(
      keys().map(({ go: _, ...k }) => k),
      line,
      pick,
    );
  }

  // ---------- sharing ----------
  /** Photos of what you launched, by design. Only the last few. */
  const photos = new Map<string, HTMLCanvasElement>();
  const keyOf = (p: Piece) => JSON.stringify({ ...p, id: '', name: '', named: false });
  /** Take one of this after the next frame is drawn. */
  let snap: { piece: Piece; at: Vec | null } | null = null;
  let snappedAt = -1e9;
  /** What the Share button offers, and for how many more seconds. */
  let offered: Piece | null = null;
  let offerFor = 0;
  const sheet = new ShareSheet({ closed: () => play(true), film: (p) => film(p) });
  function openShare(p: Piece, video: File | null = null, problem = ''): void {
    offerFor = 0;
    if (rec) return void stopRec();
    if (remoteOpen) toggleRemote(false);
    play(false);
    $('#card').hidden = true;
    sheet.open(structuredClone(p), photos.get(keyOf(p)), video, problem);
  }
  /** Is it worth a photo? Only if you are outside and looking at it. */
  function inView(p: Vec | null): boolean {
    if (!p || (!air && inShed(feet.x, feet.z)) || reading || remoteOpen) return false;
    const to = new THREE.Vector3(...p).sub(cam.position);
    return to.angleTo(cam.getWorldDirection(new THREE.Vector3())) < 0.5;
  }
  function develop(): void {
    if (!snap) return;
    const key = keyOf(snap.piece);
    // Close in on a burst. A fountain gets the whole view.
    const p = snap.at && new THREE.Vector3(...snap.at).project(cam);
    const photo = p ? photograph(gl.domElement, (p.x + 1) / 2, (1 - p.y) / 2 + 0.03, 0.74) : photograph(gl.domElement);
    snap = null;
    snappedAt = performance.now();
    photos.delete(key);
    photos.set(key, photo);
    if (photos.size > 6) photos.delete(photos.keys().next().value!);
  }
  /** Set a firework up on free ground by the shore, and stand back from it. */
  function stage(piece: Piece, camera: boolean): boolean {
    endStage();
    const spots = [0, -3, 3, -6, 6, -9, 9, 12, -12].flatMap((x) => [8, 10, 6, 12].map((z) => [2.5 + x, z]));
    const far = piece.type === 'fountain' ? 8 : 9;
    const things = [STACK, yard.barrow, ...yard.tubes];
    const clear = ([x, z]: number[]) => things.every((o) => o.z < z - 1 || o.z > z + far + 1 || Math.abs(o.x - x - (0.8 * (o.z - z)) / far) > 1.6);
    const open = spots.filter(([x, z]) => !blocked(x, z, yard) && Math.abs(x - DOCK.x) > 3 && floorAt(x + 0.8, z + far) !== null);
    const free = open.find(clear) ?? open[0];
    const at = free ?? (camera ? spots[0] : null);
    if (!at) return false;
    const [x, z] = at;
    const lean = piece.type === 'shell' ? 2 : piece.type === 'rocket' || piece.type === 'candle' ? 1 : 0;
    const tube = new TubeView({ x, z, yaw: 0, lean, shell: structuredClone(piece), spent: false, slot: 0, fired: 0 });
    scene.add(tube.group);
    staged = { piece, tube, t: 0, end: Infinity, film: null, hands, was: { x: feet.x, z: feet.z, yaw: controls.yaw, pitch: controls.pitch } };
    feet.set(x + 0.8, groundAt(x + 0.8, z + far), z + far);
    walk.set(0, 0);
    controls.yaw = Math.atan2(0.8, far);
    controls.pitch = piece.type === 'fountain' ? 0.24 : 0;
    controls.steeredAt = -1e9;
    // Long enough to read what it is before it goes
    tube.light(camera ? 1.6 : 3, false);
    sound.fuse(true);
    return true;
  }
  /** What to do when the last spark is gone, or when you have seen enough. */
  function endStage(): void {
    if (!staged) return;
    if (staged.tube.hissing && !tubes.some((x) => x.hissing)) sound.fuse(false);
    staged.tube.dispose();
    staged = null;
  }
  function tickStage(dt: number): void {
    const s = staged;
    if (!s) return;
    s.t += dt;
    if (s.tube.update(dt)) {
      fire(s.tube);
      const w = (s.watch = flying[flying.length - 1]);
      s.end = s.t + Math.min(18, w.flight ? w.flight.end + 0.3 : w.over + 2.2);
    }
    if (s.t < s.end && !s.film?.long) return;
    if (s.film) void wrap();
    else endStage();
  }
  function film(p: Piece): void {
    sheet.hide();
    if (air) touchDown();
    if (reading) readUp(null, false);
    if (hands === 'barrow') letGo();
    if (speed !== 1) slowMotion();
    sound.start();
    const old = hands;
    if (!stage(p, true) || !staged) return;
    hands = 'free';
    const s: Staged = staged;
    s.hands = old;
    say('');
    playing = true;
    last = performance.now();
    sound.pause(false);
    controls.enabled = false;
    controls.release();
    barrow.outline(-1);
    const tape = sound.record();
    s.quiet = tape?.stop;
    try {
      s.film = new Film(gl.domElement, titleOf(p), tape?.stream ?? null);
    } catch {
      return void wrap('This browser could not make a video. The picture and the link still work.');
    }
    $('#cut').hidden = false;
  }
  /** That's a wrap: stop the camera, go back to where you were, and show the result. */
  async function wrap(problem = ''): Promise<void> {
    const s = staged;
    if (!s) return;
    endStage();
    $('#cut').hidden = true;
    hands = s.hands;
    feet.set(s.was.x, floorAt(s.was.x, s.was.z) ?? feet.y, s.was.z);
    controls.yaw = s.was.yaw;
    controls.pitch = s.was.pitch;
    down = -1;
    soot = 0;
    play(false);
    $('#card').hidden = true;
    // The page may be hidden by now, but the tape still has to be finished
    const video = (await s.film?.stop()) ?? null;
    s.quiet?.();
    openShare(s.piece, video, problem || (video ? '' : 'The video did not work. The picture and the link still do.'));
  }

  /** After the burst, say what it was. Shells without a name of their own get one now. */
  function review(recipe: Piece, flight?: Flight): void {
    if (flight?.dud) return tell(flight.lands?.wet ? 'Plop. No burst powder in that one.' : 'Thud. No burst powder in that one.', 5);
    if (flight?.lands?.wet) return tell('Splash. It hit the lake before the timer ran out.', 5);
    offered = recipe;
    offerFor = 9;
    const what = describePiece(recipe);
    const known = recognisePiece(recipe);
    const had = shelf.found.size;
    const saved = shelf.mine.find((m) => m.id === recipe.id);
    const fresh = shelf.discover(known, { name: recipe.named ? recipe.name : what, colors: colorsOf(recipe) }).map((k) => KNOWN[k]);
    for (const g of BOOK_GIFTS) if (had < g.at && shelf.found.size >= g.at) news.push(`${g.at} effects in the Big Book of Booms!\nNew wrapper: ${wrapName(g.wrap)}.`);
    note({ piece: recipe, known, volley, height: flight ? flightAt(flight, flight.fuse)[1] : 0 });
    if (saved && !saved.named) {
      saved.name = what;
      shelf.save(saved);
      bench.renamed(saved);
      for (const r of [...yard.barrow.load, ...yard.tubes.map((t) => t.shell)]) if (r?.id === saved.id) r.name = what;
      keep();
    }
    const count = `${shelf.found.size} of ${Object.keys(KNOWN).length}`;
    if (volley > 2 && !fresh.length) return tell(`${volley} in one go!`, 5);
    tell(fresh.length ? `${what}!\nNew effect: ${fresh.join(', ')} (${count})` : `${what}!`, 5);
  }

  // ---------- input ----------
  // Presses on the remote come first, before they can turn the view
  const reads = () => (playing ? bookOf(reading) : null);
  gl.domElement.addEventListener('pointerdown', (e) => {
    const id = reads()?.hit(e.clientX, e.clientY) ?? null;
    if (id === null) return;
    e.stopImmediatePropagation();
    if (id !== -1) turnTo(id);
  });
  gl.domElement.addEventListener('pointermove', (e) => {
    const book = reads();
    if (!book || e.pointerType !== 'mouse' || e.buttons) return;
    const id = book.hit(e.clientX, e.clientY);
    gl.domElement.style.cursor = typeof id === 'string' ? 'pointer' : 'default';
    if (typeof id === 'string') book.hover(id);
  });
  const canPress = () => playing && remoteOpen && !bench.active;
  gl.domElement.addEventListener('pointerdown', (e) => {
    const i = canPress() ? remote.hit(e.clientX, e.clientY, cam) : null;
    if (i === null) return;
    e.stopImmediatePropagation();
    if (i >= 0) pushKey(i);
  });
  gl.domElement.addEventListener('pointermove', (e) => {
    if (!canPress() || e.pointerType !== 'mouse' || e.buttons) return;
    const i = remote.hit(e.clientX, e.clientY, cam);
    gl.domElement.style.cursor = i === null ? 'grab' : i >= 0 && (i === OFF || !keys()[i].off) ? 'pointer' : 'default';
    if (i !== null && i >= 0 && i !== OFF) pick = i;
  });
  // Everything else you can click or tap. With the mouse caught, a click does the same as E.
  const pressed = new Map<number, { x: number; y: number; at: number }>();
  gl.domElement.addEventListener('pointerdown', (e) => {
    if (!playing || bench.active || staged?.film || e.button) return;
    if (e.pointerType === 'mouse' && controls.locked) {
      e.stopImmediatePropagation(); // or the bench it opens would take the same click
      if (!air) does('act'); // filming should never start by accident
      return;
    }
    pressed.set(e.pointerId, { x: e.clientX, y: e.clientY, at: e.timeStamp });
  });
  gl.domElement.addEventListener('pointermove', (e) => {
    const p = pressed.get(e.pointerId);
    // That is a look around or a walk, not a tap
    if (p && !controls.locked && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) pressed.delete(e.pointerId);
  });
  gl.domElement.addEventListener('pointerup', (e) => {
    const p = pressed.get(e.pointerId);
    pressed.delete(e.pointerId);
    if (p && e.timeStamp - p.at < 350) tap(p.x, p.y);
  });
  gl.domElement.addEventListener('pointercancel', (e) => pressed.delete(e.pointerId));
  const controls = new Controls(gl.domElement, touch);
  controls.pitch = 0.06;
  const bench = new Bench(world.inner, world.bench, gl.domElement, shelf, {
    closed() {
      // Loaded something? Then you leave with the wheelbarrow in your hands, facing the door.
      if (packed) {
        hands = 'barrow';
        controls.yaw = 0.23;
        controls.pitch = -0.1;
        tell('Wheel them outside!');
      }
      $('#hud').hidden = false;
      controls.enabled = playing;
      controls.lock();
    },
    load(r) {
      if (yard.barrow.load.length >= LOAD) return false;
      yard.barrow.load.push(structuredClone(r));
      packed = true;
      changed();
      return true;
    },
    carried: () => yard.barrow.load.length,
    wraps: () => orders.wraps(shelf.found.size),
    changed: stock,
    clink: (up) => sound.clink(up),
  });
  let packed = false;
  function openBench(piece?: Piece): void {
    const inHand = holding('shell');
    if (inHand && !stow(inHand.shell)) return;
    packed = false;
    if (remoteOpen) toggleRemote();
    if (hands === 'barrow') Object.assign(yard.barrow, { x: SHED.x - 1.9, z: SHED.z + 0.3, yaw: 0.2 });
    hands = 'free';
    keep();
    feet.set(SHED.x, SHED.floor, SHED.z + 1.3);
    walk.set(0, 0);
    controls.yaw = Math.PI;
    controls.pitch = 0;
    controls.enabled = false;
    controls.release();
    $('#hud').hidden = true;
    bench.open(piece);
    document.exitPointerLock?.();
  }
  function play(on: boolean): void {
    if (!on && rec) return void stopRec();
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
  button('#act', () => does('act'));
  button('#alt', () => does('alt'));
  button('#remote', () => toggleRemote());
  button('#slow', slowMotion);
  button('#offer', () => offered && openShare(offered));
  button('#cut', () => void wrap());
  button('#land', land);
  for (const [id, way] of [['#up', 1], ['#sink', -1]] as const) {
    const b = $(id);
    b.onpointerdown = (e) => {
      b.setPointerCapture(e.pointerId);
      controls.climb = way;
    };
    b.onpointerup = b.onpointercancel = () => void (controls.climb = 0);
  }
  let unlockedAt = 0;
  let escapedAt = -1e9;
  /** Esc puts away whatever you hold up, and only pauses when your hands are free. False if there was nothing. */
  function putAway(): boolean {
    if (!reading && !remoteOpen) return false;
    escapedAt = performance.now();
    // The mouse is caught again once Esc is released. Any earlier, and the browser lets go of it for the same press.
    if (reading) readUp(null, false);
    else toggleRemote(false);
    return true;
  }
  addEventListener('keyup', (e) => {
    if (e.code !== 'Escape' || performance.now() - escapedAt > 3000) return;
    setTimeout(() => {
      if (playing && !bench.active && !reading && !remoteOpen) controls.lock();
    }, 120);
  });
  document.addEventListener('pointerlockchange', () => {
    // Esc releases the mouse without telling the page a key was pressed, so treat it as "pause"
    if (!controls.locked && playing && !bench.active && !remoteOpen && !reads()) {
      if (performance.now() - escapedAt < 600 || putAway()) return;
      unlockedAt = performance.now();
      play(false);
    }
  });
  addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (staged?.film) return void (e.code === 'Escape' && wrap());
    if (sheet.open_) return void (e.code === 'Escape' && sheet.close());
    if (e.code === 'Escape' && playing && (performance.now() - escapedAt < 300 || putAway())) return;
    if (e.code === 'Escape' && performance.now() - unlockedAt > 300) {
      if (!playing) sound.start();
      play(!playing);
    }
    if (!playing) return;
    if (e.code === 'KeyE') does('act');
    if (e.code === 'KeyQ') does('alt');
    if (e.code === 'KeyF' || e.code === 'KeyR') reads()?.next(e.code === 'KeyR' ? 1 : -1);
    if (/^Digit\d$/.test(e.code) && down < 0 && !reading) {
      const n = (Number(e.code.slice(5)) + 9) % 10;
      if (remoteOpen) pushKey(n);
      else press(n);
    }
    if (remoteOpen && (e.code === 'KeyF' || e.code === 'KeyR')) {
      // On to the next button that does something
      const list = keys();
      const by = e.code === 'KeyR' ? 1 : list.length - 1;
      for (let i = 0; i < list.length; i++) {
        pick = (pick + by) % list.length;
        if (!list[pick].off) break;
      }
    }
    if (e.code === 'KeyC' && !bench.active) {
      chooseSet((yard.set + 1) % SETS.length);
      sound.clink(true);
      if (!remoteOpen) tell(`Set ${SETS[yard.set]}`, 1.5);
    }
    if (e.code === 'KeyP' && offered && offerFor > 0 && !bench.active) openShare(offered);
    if (e.code === 'KeyG') land();
    if (e.code === 'KeyT') slowMotion();
    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && staged?.film) return void wrap();
    if (document.hidden && playing) play(false);
  });
  const remember = (id: string, key: string, apply: (on: boolean) => void, usual = false) => {
    const box = $<HTMLInputElement>(id);
    try {
      box.checked = usual;
      box.checked = (localStorage.getItem(key) ?? (usual ? '1' : '0')) === '1';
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
  remember('#still', 'skyburst-still', (on) => (calm.matches = on), calm.matches);
  const volume = $<HTMLInputElement>('#volume');
  try {
    volume.value = localStorage.getItem('skyburst-volume') ?? '100';
  } catch {}
  const setVolume = () => {
    sound.volume = Number(volume.value) / 100;
    volume.setAttribute('aria-valuetext', `${volume.value}%`);
  };
  setVolume();
  volume.oninput = setVolume;
  volume.onchange = () => {
    try {
      localStorage.setItem('skyburst-volume', volume.value);
    } catch {}
  };
  remember('#rate', 'skyburst-fps', (on) => {
    $('#fps').hidden = !on;
  });

  // ---------- a firework from a link ----------
  const code = codeIn(location.hash);
  const gift = code === null ? null : unpack(code, newId());
  if (code !== null) {
    // Used up, so that reloading later does not hand it over again
    const take = () => history.replaceState(null, '', location.pathname + location.search);
    if (!gift) {
      take();
      $('#how').textContent = 'That link is damaged or cut short, so there is no firework in it. Ask for it again, or build your own!';
    } else {
      $('#card').classList.add('gifted');
      $('#gift').hidden = false;
      $('#gift h2').textContent = titleOf(gift);
      $<HTMLImageElement>('#gift img').src = portrait(gift, 400).toDataURL();
      $('#go').textContent = 'Play without it';
      const accept = (then: (p: Piece, kept: boolean) => void) => () => {
        take();
        $('#card').classList.remove('gifted');
        $('#gift').hidden = true;
        sound.start();
        const mine = shelf.mine.find((p) => sameDesign(p, gift));
        const kept = !!mine || shelf.save(gift);
        play(true);
        then(mine ?? gift, kept);
      };
      $('#gift-light').onclick = accept((p, kept) => {
        const lit = stage(p, false);
        tell(`${titleOf(p)}, from a friend. Stand back!${kept ? '\nIt is in your catalog now.' : ''}${lit ? '' : '\nThere is no room to light it here.'}`, 5);
      });
      $('#gift-apart').onclick = accept((p) => openBench({ ...structuredClone(p), id: newId() }));
      $('#go').addEventListener('click', () => {
        take();
        $('#card').classList.remove('gifted');
        $('#gift').hidden = true;
      });
    }
  }
  // Pasting a link while the game is open only changes the part after the #
  addEventListener('hashchange', () => codeIn(location.hash) !== null && location.reload());

  // ---------- loop ----------
  function move(dt: number): void {
    cam.fov = innerWidth < innerHeight ? 82 : 70;
    controls.nods = !remoteOpen && !bookOf(reading);
    const steer = air ? { x: 0, z: 0 } : controls.update(dt);
    const want = bench.active || down >= 0 || reading ? { x: 0, z: 0 } : steer;
    const ease = 1 - Math.exp(-dt * 11);
    walk.x += (want.x - walk.x) * ease;
    walk.y += (want.z - walk.y) * ease;
    // Try each direction on its own, so you slide along edges instead of sticking to them
    const tryStep = (x: number, z: number) => {
      const y = floorAt(x, z);
      const tooHigh = y === null || y - feet.y > 0.55;
      if (tooHigh) return;
      // Walk around things, but never get stuck inside one
      const into = (ox: number, oz: number, r: number) => {
        const d = Math.hypot(x - ox, z - oz);
        return d < r && d < Math.hypot(feet.x - ox, feet.z - oz);
      };
      if (tubes.some((t) => into(t.tube.x, t.tube.z, 0.7))) return;
      if (into(PAD.x, PAD.z, 0.8)) return;
      if (into(STACK.x, STACK.z, 0.95) || SOLID.some(([sx, sz, r]) => into(sx, sz, r + 0.2))) return;
      if (hands !== 'barrow' && into(yard.barrow.x, yard.barrow.z, 0.75)) return;
      feet.x = x;
      feet.z = z;
    };
    tryStep(feet.x + walk.x * dt, feet.z);
    tryStep(feet.x, feet.z + walk.y * dt);
    const floor = floorAt(feet.x, feet.z) ?? feet.y;
    feet.y += (floor - feet.y) * (1 - Math.exp(-dt * 14));
    if (hands === 'barrow') {
      const [x, z] = ahead(barrowReach(feet.x, feet.z, controls.yaw));
      Object.assign(yard.barrow, { x, z, yaw: controls.yaw });
    }
    barrow.update(yard, hands === 'barrow', dt);
    const pace = walk.length();
    step += pace * dt;
    const bob = calm.matches ? 0 : Math.sin(step * 4.2) * 0.022 * Math.min(1, pace / 3);
    shake *= Math.exp(-dt * 7);
    const jolt = calm.matches ? 0 : shake * 0.05;
    // Flat on your back: down fast, a moment to think about it, then up again
    let flat = 0;
    if (down >= 0) {
      down += dt;
      const s = THREE.MathUtils.smoothstep;
      flat = calm.matches ? 0 : s(down, 0, 0.3) * (1 - s(down, 1.7, 2.7));
      if (down > 2.7) down = -1;
    }
    cam.position.set(feet.x, feet.y + 1.65 + bob - flat * 1.3, feet.z);
    const { yaw, pitch } = air && !air.landing ? air.was : controls;
    cam.rotation.set(pitch + (0.95 - pitch) * flat + (Math.random() - 0.5) * jolt, yaw + (Math.random() - 0.5) * jolt, flat * 0.28);
    fly(dt);
  }
  /** Tilt the view towards the shell unless the player is steering. */
  function helpLook(dt: number): void {
    if (sayFor > 0 && (sayFor -= dt) <= 0) say('');
    if (offerFor > 0) offerFor -= dt;
    for (const w of flying) {
      w.t += dt * speed;
      // Candles and cakes are never all in the air at once, so their postcard uses the drawing instead
      const [best, spot] = w.flight ? [w.over + 1.1, w.at(w.over)] : [w.over * 0.6, w.recipe.type === 'fountain' ? (w.mouth ?? null) : null];
      if (!w.snapped && w.t > best) {
        w.snapped = true;
        if (performance.now() - snappedAt > 1200 && inView(spot)) snap = { piece: w.recipe, at: w.flight ? spot : null };
      }
      if (w.t > w.over + 0.7 && !w.told) {
        w.told = true;
        review(w.recipe, w.flight);
      }
    }
    flying = flying.filter((w) => w.t <= w.over + 1.5);
    if (news.length && !flying.length && sayFor <= 0) tell(news.shift()!, 6);
    if (air || reading || down >= 0 || inShed(feet.x, feet.z) || holding('tube') || bench.active || performance.now() - controls.steeredAt < 1200) return;
    const first = staged ? staged.watch : flying.find((w) => w.at(w.t));
    const p = first?.at(first.t);
    if (!p) return;
    const d = new THREE.Vector3(...p).sub(cam.position);
    const yaw = Math.atan2(-d.x, -d.z);
    // Aim a little low, to keep the lake and its reflection in the picture when there is room
    const up = Math.atan2(d.y, Math.hypot(d.x, d.z)) - 0.22;
    const k = 1 - Math.exp(-dt * 2.6);
    const turn = Math.atan2(Math.sin(yaw - controls.yaw), Math.cos(yaw - controls.yaw));
    controls.yaw += turn * k;
    controls.pitch += (Math.max(0, up) - controls.pitch) * k;
  }
  /** Fuses, the remote's queue, and shells lying in the grass. */
  function tick(dt: number): void {
    for (const q of queue) q.wait -= dt;
    for (const { tube } of queue.filter((q) => q.wait <= 0)) {
      if (!tube.tube.shell) continue;
      const wobbly = tips(tube.tube.shell, tube.tube.lean);
      if (tube.state === 'ready' && tubes.includes(tube)) tube.light(wobbly ? 1 : 0.12, wobbly);
    }
    queue = queue.filter((q) => q.wait > 0);
    for (const t of tubes) {
      if (t.tipping && !t.creaked && t.state === 'burning' && t.clock > t.burn - 0.9) {
        t.creaked = true;
        sound.creak(away([t.tube.x, 1, t.tube.z]));
        tell('Uh oh.', 2);
      }
      if (t.update(dt)) fire(t);
    }
    tickStage(dt);
    shoot(dt);
    for (const l of lying) {
      l.left -= dt;
      // Still lit: it hisses and glows in the grass
      if (l.live) (l.mesh.material as THREE.MeshLambertMaterial).emissive.setHex(Math.random() > 0.5 ? 0xff7a20 : 0x802a00);
    }
    for (const l of lying.filter((x) => x.left <= 0)) {
      scene.remove(l.mesh);
      (l.mesh.material as THREE.Material).dispose();
      lying.splice(lying.indexOf(l), 1);
    }
  }
  /** Change text only when it is different, so the browser has nothing to redo most frames. */
  function put(where: string, text: string): void {
    const el = $(where);
    if (el.textContent !== text) el.textContent = text;
  }
  /** Labels on the buttons, and the outline of what you are about to put down. */
  function hud(): void {
    now = deeds();
    for (const which of ['act', 'alt'] as const) {
      const b = $<HTMLButtonElement>(`#${which}`);
      const d = remoteOpen || bookOf(reading) ? undefined : now[which]; // these have their own buttons
      b.hidden = !d;
      if (!d) continue;
      b.disabled = !d.go;
      put(`#${which} span`, d.label);
    }
    const { load } = yard.barrow;
    const piece = holding('shell')?.shell ?? null;
    put('#shell small', piece ? 'In your hand' : 'Barrow');
    put('#shell b', piece?.name ?? (load.length ? `${load.length} of ${LOAD}` : 'Empty'));
    drawRemote();
    const moving = holding('tube');
    // The pile shrinks as you take tubes, but there are always a few left
    stack.show(Math.max(3, 10 - tubes.filter((t) => !t.own).length - (moving && !isStand(moving.shell) ? 1 : 0)));
    hold(piece);
    const mine = shelf.get(shelf.wall[liked] ?? '');
    const onWall = wall.outline(liked);
    const inBarrow = barrow.outline(eyed);
    nameTag(onWall ?? inBarrow, onWall ? mine : load[eyed]);
    board.outline(pinned);
    books.outline(booked);
    leverRim.visible = levered;
    drone.glow(padded);
    document.body.classList.toggle('wired', remoteOpen);
    aimLine(piece);
    $('#offer').hidden = offerFor <= 0 || !!reading;
  }
  /** The shell in your hand, low on the right. */
  let held: Piece | null = null;
  function hold(piece: Piece | null): void {
    if (piece !== held) {
      held = piece;
      clearPieces(palm);
      if (piece) palm.add(pieceMesh(piece));
      palm.traverse((o) => o.layers.set(1));
      palm.scale.setScalar(0.62);
    }
    const side = Math.min(0.34, 0.5 * cam.aspect);
    palm.position.set(side, -0.36 + Math.sin(step * 4.2) * 0.008, -0.72);
    palm.rotation.set(0.5, 0, -0.35);
    palm.visible = !remoteOpen && !reading && !air;
  }
  /** What the shell you look at is called, and the colors inside it. */
  function nameTag(at: THREE.Vector3 | null, r: Piece | undefined): void {
    const el = $('#tag');
    el.hidden = !at || !r;
    if (!at || !r) return;
    put('#tag b', r.name);
    const dots = colorsOf(r)
      .map((c) => COLORS[c].hex.toString(16).padStart(6, '0'))
      .join();
    if (el.dataset.dots !== dots) {
      el.dataset.dots = dots;
      $('#tag span').replaceChildren(
        ...dots.split(',').map((c) => {
          const i = document.createElement('i');
          i.style.background = c ? `#${c}` : 'none';
          return i;
        }),
      );
    }
    cam.updateMatrixWorld();
    at.project(cam);
    const half = el.offsetWidth / 2 + 8;
    el.style.left = `${THREE.MathUtils.clamp(((at.x + 1) / 2) * innerWidth, half, innerWidth - half)}px`;
    el.style.top = `${((1 - at.y) / 2) * innerHeight}px`;
  }
  /** The dotted line: where a shell goes from the tube you are placing or facing. */
  function aimLine(piece: Piece | null): void {
    const tube = holding('tube');
    const at = spot ?? faced?.tube;
    ghost.group.visible = false;
    let plan = '';
    if (at && (spot || piece || faced?.state === 'ready')) {
      const shell = piece ?? (tube ? tube.shell : faced?.tube.shell) ?? null;
      const aim = aimOf(at.yaw, LEANS[at.lean].angle);
      const f = outlook(shell ?? CLASSICS[0], mouthOf(at.x, at.z, aim, shell), aim);
      const wobbly = tips(shell ?? CLASSICS[0], at.lean);
      const ok = !spot || !!now.act?.go;
      const spent = !!tube?.spent && isStand(shell);
      ghost.show(at, spent ? f.points.slice(0, 1) : f.points, ok ? (wobbly || f.bad ? 'risky' : 'fine') : 'wrong', !!spot, shell);
      if (spent) plan = 'Used up. Throw it away at the wheelbarrow, or set it down to reload it.';
      else if (ok) plan = wobbly ? 'Wobbly! It will tip over and fire sideways.' : shell ? f.text : 'The dots show where an ordinary shell would go.';
      if (ok && room?.gone) plan += `\nSet ${SETS[yard.set]} is full, so the empty ${slotName(room.gone.slot)} makes way.`;
      if (!spot && faced) plan = `${slotName(faced.tube.slot)}: ${(faced.state === 'ready' ? faced.tube.shell?.name : '') || 'empty'}\n${plan}`;
    } else if (faced?.state === 'empty') plan = `${slotName(faced.tube.slot)} is ${faced.own ? (faced.tube.shell?.type === 'rocket' ? 'an empty stand.' : 'burnt out.') : 'empty. Bring it a shell from the wheelbarrow.'}`;
    if (now.act && now.act.label === full().label) plan = 'Fire something first, or choose another set on the remote.';
    if (pinned >= 0 && !reading) plan = `From ${orders.at(pinned)?.from}`;
    if (booked === CATALOG) plan = `Every firework you have: ${shelf.mine.length + READY.length}`;
    else if (booked >= 0) plan = `${shelf.found.size} of ${Object.keys(KNOWN).length} effects found`;
    if (levered && tubes.length && now.act?.go) plan = 'Clears everything that is set out. You can put it back.';
    if (padded) plan = 'See your fireworks from above. You can fly it from anywhere with the remote, too.';
    if (reading) plan = '';
    put('#plan', plan);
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
  let resized = false;
  function frame(now: number): void {
    requestAnimationFrame(frame);
    if (resized) {
      resized = false;
      setup();
    }
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    waves += dt;
    if (playing) {
      move(dt);
      helpLook(dt);
      tick(dt * speed);
      fx.update(dt * speed);
      if (staged?.film) ghost.group.visible = palm.visible = false;
      else hud();
    } else {
      move(0);
    }
    if (playing && soot > 0) soot = bench.active ? 0 : Math.max(0, soot - dt);
    $('#soot').hidden = !soot;
    $('#soot').style.opacity = String(Math.min(1, soot / 3));
    const lift = (tidied ? 2.65 : 0.45) - leverArm.rotation.x;
    leverArm.rotation.x += calm.matches ? lift : lift * (1 - Math.exp(-dt * 9));
    remote.update(dt, remoteOpen && !bench.active, cam.fov, calm.matches);
    reader.update(dt, reading?.kind === 'note' ? reading : null, cam.fov, calm.matches);
    catalog.update(dt, reading?.kind === 'catalog', cam.fov, calm.matches);
    discoveries.update(dt, reading?.kind === 'book', cam.fov, calm.matches);
    if (bench.active || !playing) palm.visible = false;
    bench.update(dt, waves, cam, calm.matches);
    cam.updateProjectionMatrix();
    world.inner.visible = Math.hypot(cam.position.x - SHED.x, cam.position.y - SHED.floor - 1.65, cam.position.z - SHED.z) < 16;
    world.wide.visible = !!air;
    if (playing) drone.update(dt, waves, !!air);
    fx.glints(world.glintAt, world.glint);
    ducks.update(dt, waves);
    if (playing) crowd.update(dt * Math.max(0.2, speed), waves, fx.soft);
    sound.shore = air ? 0 : THREE.MathUtils.clamp(1 - (feet.z - 2) / 12, 0, 1);
    world.update(waves);
    if (composer) composer.render();
    else gl.render(scene, cam);
    develop();
    staged?.film?.frame();
    rec?.film.frame();
    if (rec?.film.long) void stopRec();
    measure(now);
  }
  // Dragging the edge of a window sends a flood of these. Once per frame is plenty.
  addEventListener('resize', () => (resized = true));
  setup();
  requestAnimationFrame(frame);
  // Handy in the browser's dev tools, and used by the automatic checks
  Object.assign(window, {
    __sky: {
      feet,
      controls,
      does,
      remote,
      pushKey,
      yard,
      deeds,
      tubes: () => tubes,
      touched,
      cam,
      barrow,
      board,
      books,
      lever,
      knock,
      setHands: (h: typeof hands) => (hands = h),
      slowMotion,
      sim: () => fx.age,
      world,
      crowd,
      sound,
      gl,
      /** Launch ready-made shell number r (or a recipe) and jump straight to t seconds after launch, frozen there. */
      show(r: number | Recipe, t: number) {
        speed = 1e-4;
        fx.update(60);
        fx.launch(toShell(typeof r === 'number' ? CLASSICS[r] : r), MOUTH, AIM);
        for (let done = 0; done < t; done += 0.05) fx.update(0.05);
      },
      /** Let everything outside run on for t seconds at once. */
      skip(t: number) {
        for (let done = 0; done < t; done += 0.05) {
          helpLook(0.05);
          tick(0.05);
          fx.update(0.05);
          ducks.update(0.05, (waves += 0.05));
          crowd.update(0.05, waves, fx.soft);
        }
      },
      setSpeed: (n: number) => (speed = n),
      shelf,
      orders,
      note,
      reading: () => reading,
      catalog,
      discoveries,
      wall,
      soot: () => soot,
      sheet,
      staged: () => staged,
      photos,
      openShare,
      drone,
      takeOff,
      land,
      air: () => air,
      rec: () => rec,
      openBench,
      stageIt: (p: Piece) => stage(p, false),
      bench,
      status: () => ({ hands: typeof hands === 'string' ? hands : `${hands.kind}:${hands.shell?.name ?? ''}`, remoteOpen, eyed, down, act: now.act?.label, alt: now.alt?.label, playing, quality, speed, live: fx.busy, atBench: bench.active, locked: controls.locked }),
    },
  });
}

const go = $<HTMLButtonElement>('#go');
loadModels().then(
  () => {
    try {
      boot();
      go.disabled = false;
      if (go.textContent === 'Loading…') go.textContent = 'Start';
    } catch (e) {
      console.error(e);
      $('#how').textContent = 'Skyburst needs 3D graphics (WebGL), and this browser would not provide them.';
      go.hidden = true;
    }
  },
  (e) => {
    console.error(e);
    $('#how').textContent = 'The lake would not load. Check your connection.';
    go.disabled = false;
    go.textContent = 'Try again';
    go.onclick = () => location.reload();
  },
);
