// Puts the simulation on the screen.
import * as THREE from 'three';
import { Distance } from './distance';
import { Effects } from './fx';
import { Cockpit, type Seat } from './seat';
import { Ground, loadPictures, lying, type Pictures } from './ground';
import { Scenery, type Thing } from './scenery';
import { loadModels, model, wind } from './models';
import { Night } from './night';
import { Works } from './works';
import { fittings, WINGS } from './booth';
import { LAMP } from './lights';
import { flies, type Airman, type Cargo, type Foe, type Happening, type Kind, type Sim, SPECS, STAY } from './sim';
import type { Guard } from './camp';
import { Foam } from './foam';
import type { Ship } from './ship';
import { stamp } from './icons';
import { clamp, ease, flat, mix, smooth, type Point } from './util';

/** Where the sunlight comes from: low, from the upper left. */
const SUN = new THREE.Vector3(-0.62, 0.68, -0.3).normalize();
const PITCH = (51 * Math.PI) / 180;
const UP = new THREE.Vector3(0, 1, 0);

interface Body {
  root: THREE.Group;
  top?: THREE.Object3D;
  tip?: THREE.Object3D;
  legs?: THREE.Object3D[];
  arms?: THREE.Object3D[];
  load?: THREE.Object3D[];
  spin?: THREE.Object3D[];
  /** Turret and barrels of each gun on a gunboat. */
  guns?: [THREE.Object3D, THREE.Object3D][];
  dead?: boolean;
  shake: number;
}
const WRECKS: Partial<Record<Kind, [string, number]>> = {
  tank: ['tank_wreck', 1.4], pickup: ['pickup_wreck', 1.1], lorry: ['lorry_wreck', 1.4], sam: ['sam_wreck', 1.5], flak: ['flak_wreck', 0.8], fuel: ['fuel_wreck', 2.4], radar: ['rubble', 1.8], command: ['rubble', 2.6], barracks: ['rubble', 1.9], power: ['rubble', 2.6], warehouse: ['rubble', 2.4], mast: ['rubble', 1.2], tanker: ['lorry_wreck', 2], car: ['pickup_wreck', 0.8], hind: ['hind_wreck', 1.6], staff: ['pickup_wreck', 1.2], gunboat: ['gunboat_wreck', 1.8], junk: ['gunboat_wreck', 0.9], fisher: ['gunboat_wreck', 0], cage: ['cage_wreck', 0], light: ['rubble', 0.4], viper: ['viper_wreck', 1.8],
};
const LOADS: Record<Cargo['kind'], string> = { codes: 'crate_codes', cache: 'crate_cache', fuel: 'crate_fuel', ammo: 'crate_ammo', truck: 'lorry', skiff: 'skiff', charge: 'charge', tanker: 'tanker', repair: '' };
/** The repair crate: teal, so that it can't be taken for fuel or ammunition, with a white wrench on every side. */
function repairCrate(): THREE.Group {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const p = c.getContext('2d')!;
  p.fillStyle = '#1f7f76';
  p.fillRect(0, 0, 128, 128);
  p.strokeStyle = '#12423e';
  p.lineWidth = 12;
  p.strokeRect(6, 6, 116, 116);
  p.fillStyle = '#f4efe0';
  stamp(p, 'repair', 64, 64, 82);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const o = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 2.4), new THREE.MeshStandardMaterial({ map, roughness: 0.75 }));
  o.position.y = 0.85;
  o.castShadow = o.receiveShadow = true;
  const g = new THREE.Group();
  return g.add(o);
}
const SHIP = { gun: 'ship_gun', aa: 'ship_aa', sam: 'ship_sam', radar: 'ship_radar', stack: 'ship_stack', hatch: 'ship_hatch' };
const RUBBLE: Partial<Record<Kind, [number, number, number]>> = { radar: [0.85, 1.2, 1], command: [1.5, 1.5, 1.35], barracks: [1.25, 1, 0.85], power: [1.35, 1.3, 1.15], warehouse: [1.85, 1.1, 1.5], mast: [0.6, 0.8, 0.6], junk: [0.5, 0.6, 0.6], fisher: [0.4, 0.4, 0.4], light: [0.24, 0.5, 0.24] };

export class View {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(36, 1, 4, 420);
  seat: Seat = { active: false, yaw: 0, pitch: 0, zoom: false, thermal: false, glance: false, belly: false, reduced: false };
  readonly bellyCanvas = Object.assign(document.createElement('canvas'), { width: 320, height: 320 });
  glide = 0;
  glideTo = 0;
  bank = 0;
  /** One-second move over the tail. Reduce motion snaps. */
  moveSeat(inside: boolean): void {
    this.glideTo = inside ? 1 : 0;
    if (this.calm) this.glide = this.glideTo;
  }
  snapSeat(inside: boolean): void {
    this.glide = this.glideTo = inside ? 1 : 0;
  }
  private cockpit?: Cockpit;
  fx!: Effects;
  private pic!: Pictures;
  private distance?: Distance;
  private ground: Ground | null = null;
  private sun = new THREE.DirectionalLight(0xffdcae, 4.3);
  private sky = new THREE.HemisphereLight(0x9db8dd, 0x8a6238, 0.75);
  private night: Night | null = null;
  private works: Works | null = null;
  private phone = false;
  private time = { value: 0 };
  /** Made when you first come near. */
  private bodies: (Body | null)[] = [];
  private men: Body[] = [];
  /** The warship's hull. Its guns and funnels are bodies of their own, held in place by it. */
  private hull: THREE.Object3D | null = null;
  private foam: Foam | null = null;
  private loads = new Map<Cargo, THREE.Object3D>();
  /** Coming down right now: things that tip over, and buildings that sink into their own dust. */
  private falls: { t: Thing; o: THREE.Object3D; at: number }[] = [];
  /** What hangs on the helicopter: loadout and upgrades. */
  private worn = new THREE.Group();
  private heli = new THREE.Group();
  private ghost = new THREE.Group();
  private rotors: THREE.Object3D[] = [];
  private gun!: THREE.Object3D;
  private disc!: THREE.Mesh;
  private cable!: THREE.Mesh;
  private hook!: THREE.Object3D;
  private darts: { rocket: THREE.Object3D[]; missile: THREE.Object3D[] } = { rocket: [], missile: [] };
  private look = new THREE.Vector3();
  private far = 104;
  private jolt = 0;
  shake(amount: number): void {
    this.jolt = Math.min(1.6, this.jolt + amount);
  }
  /** Turns shaking down. */
  calm = false;
  private spin = 0;
  private was = { x: 0, y: 0, z: 0, yaw: 0 };
  private now = { x: 0, y: 0, z: 0, yaw: 0 };
  private trailing = 0;
  /** The load's last two places. */
  private hung = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }];
  scale = 1;

  constructor(private box: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.82;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    box.appendChild(this.renderer.domElement);
    this.size();
  }

  async load(sim: Sim, phone: boolean): Promise<void> {
    this.phone = phone;
    this.pic = await loadPictures();
    await loadModels(this.pic.detail);
    const s = this.scene;
    s.background = new THREE.Color(0xb99f7d);
    s.fog = new THREE.Fog(0xc9ad88, 110, 420);
    // A simple sky, only for reflections in glass, metal and water
    const sky = new THREE.Scene();
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(10, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, uniforms: { s: { value: SUN } }, vertexShader: 'varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: 'varying vec3 d; uniform vec3 s; void main() { vec3 n = normalize(d); vec3 c = mix(vec3(.95, .74, .5), vec3(.22, .42, .72), smoothstep(-.02, .5, n.y)); c = mix(c, vec3(.34, .24, .15), smoothstep(.02, -.1, n.y)); c += vec3(9., 7., 4.5) * smoothstep(.985, .998, dot(n, s)); gl_FragColor = vec4(c, 1.); }',
      }),
    );
    sky.add(dome);
    const pm = new THREE.PMREMGenerator(this.renderer);
    s.environment = pm.fromScene(sky, 0.01).texture;
    pm.dispose();
    s.add(this.sky);
    const sun = this.sun;
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(phone ? 1536 : 2560);
    Object.assign(sun.shadow.camera, { left: -88, right: 88, top: 88, bottom: -88, near: 20, far: 330 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.35;
    s.add(sun, sun.target);
    this.fx = new Effects(sim.land, SUN);
    this.fx.much = phone ? 0.65 : 1;
    s.add(this.fx.group);
    this.makeHeli();
    this.enter(sim);
  }
  /** Shows another map. */
  enter(sim: Sim): void {
    this.distance?.dispose();
    this.distance = undefined;
    this.ground?.dispose();
    this.ground = new Ground(sim.land, this.pic, this.time);
    this.scene.add(this.ground.group);
    const { green, night } = sim.zone;
    this.staged = false;
    this.camera.clearViewOffset();
    this.lit(!!night);
    this.morning = 0;
    const fog = this.scene.fog as THREE.Fog;
    fog.color.set(night ? 0x0c1424 : green ? 0xb3beb6 : 0xc9ad88);
    (this.scene.background as THREE.Color).set(night ? 0x0c1424 : green ? 0xa9b5ad : 0xb99f7d);
    [fog.near, fog.far] = green ? [105, 390] : [110, 420];
    this.night?.enter(sim);
    if (this.works) this.scene.remove(this.works.group);
    this.works = Works.has(sim) ? new Works(sim) : null;
    if (this.works) this.scene.add(this.works.group);
    this.reset(sim);
  }

  /** Sun or moon. */
  private lit(night: boolean): void {
    const { sun, sky } = this;
    sun.color.set(night ? 0x86a4e8 : 0xffdcae);
    sun.intensity = night ? 1.9 : 4.3;
    sky.color.set(night ? 0x6684cc : 0x9db8dd);
    sky.groundColor.set(night ? 0x2a2530 : 0x8a6238);
    sky.intensity = night ? 0.85 : 0.75;
    this.scene.environmentIntensity = night ? 0.08 : 0.55;
    this.renderer.toneMappingExposure = night ? 0.95 : 0.82;
    if (night) this.fx.dim.value.set(0.15, 0.18, 0.26);
    else this.fx.dim.value.set(1, 1, 1);
    (this.disc.material as THREE.ShaderMaterial).uniforms.dim.value = night ? 0.35 : 1;
    if (night === !!this.night) return;
    if (this.night) {
      this.scene.remove(this.night.group);
      this.night.dispose();
      this.night = null;
    } else this.scene.add((this.night = new Night(this.phone)).group);
  }

  /** The title: your base through the game's own camera, a little closer, with the helicopter to the right of the name. */
  staged = false;
  /** How far right of the middle the helicopter is, as a part of the width. The lens shifts and the camera stays, so that the still
   *  picture (`title.webp`, see the README) shows exactly the same on any shape of screen. */
  lens = 0.175;
  private title(at: THREE.Vector3): void {
    const cam = this.camera;
    const d = 66;
    cam.position.set(at.x, at.y + Math.sin(PITCH) * d, at.z - 3 + Math.cos(PITCH) * d);
    cam.updateMatrixWorld();
    const w = 1000 * cam.aspect;
    cam.setViewOffset(w, 1000, -w * this.lens, 0, w, 1000);
  }

  private morning = 0;
  /** The night gives way to a red morning, from 0 to 1. */
  private dawn(k: number): void {
    this.morning = k;
    const { sun, sky } = this;
    const c = (night: number, day: number) => new THREE.Color(night).lerp(new THREE.Color(day), k);
    sun.color.copy(c(0x86a4e8, 0xffc49a));
    sun.intensity = mix(1.9, 2.9, k);
    sky.color.copy(c(0x6684cc, 0xb4a4c8));
    sky.groundColor.copy(c(0x2a2530, 0x6a5452));
    sky.intensity = mix(0.85, 0.95, k);
    this.scene.environmentIntensity = mix(0.08, 0.42, k);
    this.renderer.toneMappingExposure = mix(0.95, 0.88, k);
    this.fx.dim.value.set(mix(0.15, 0.95, k), mix(0.18, 0.78, k), mix(0.26, 0.7, k));
    (this.disc.material as THREE.ShaderMaterial).uniforms.dim.value = mix(0.35, 0.9, k);
    (this.scene.fog as THREE.Fog).color.copy(c(0x0c1424, 0xc08a72));
    (this.scene.background as THREE.Color).copy(c(0x0c1424, 0xb8806c));
  }

  private makeHeli(): void {
    const behind = new THREE.MeshBasicMaterial({ color: 0x9fe0dc, depthFunc: THREE.GreaterDepth, depthWrite: false, fog: false, toneMapped: false });
    // Only shows where a cliff or building is in the way, as a light pattern
    behind.onBeforeCompile = (q) => {
      q.fragmentShader = q.fragmentShader.replace('void main() {', 'void main() { if (mod(floor(gl_FragCoord.x / 2.) + floor(gl_FragCoord.y / 2.), 2.) > .5) discard;');
    };
    for (const [g, only] of [[this.heli, undefined], [this.ghost, behind]] as const) {
      const body = model('heli_bare', only);
      const rotor = model('rotor', only);
      rotor.position.set(0, 2.5, 0);
      const tail = model('tail_rotor', only);
      tail.position.set(0.45, 2.3, -8.5);
      const gun = model('chin_gun', only);
      gun.position.set(0, -1, 3.9);
      g.add(body, rotor, tail, gun);
      this.rotors.push(rotor, tail);
      if (!only) this.gun = gun;
      g.traverse((o) => (o.renderOrder = only ? 5 : 6));
      this.scene.add(g);
    }
    this.heli.add(this.worn);
    const blur = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: { value: 0 }, dim: { value: 1 } },
      vertexShader: 'varying vec2 u; void main() { u = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 u; uniform float t, dim; void main() { float r = length(u) / 7.25; float a = atan(u.y, u.x); float s = pow(.5 + .5 * cos(a * 4. + t), 3.); float g = pow(.5 + .5 * cos(a * 2. - .9), 14.); float k = smoothstep(1., .97, r) * smoothstep(.05, .2, r); gl_FragColor = vec4(mix(vec3(.05), vec3(.8, .72, .55), g * .55) * dim, k * (.13 + s * .17 + g * .16 + smoothstep(.93, .97, r) * .1)); }',
    });
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(7.25, 48).rotateX(-Math.PI / 2), blur);
    this.disc.position.set(0, 2.58, 0);
    this.disc.renderOrder = 8;
    this.heli.add(this.disc);
    this.cable = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 5).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ color: 0x1c1a18 }));
    this.hook = model('hook');
    this.hook.scale.setScalar(1.6);
    this.scene.add(this.cable, this.hook);
    for (const pool of Object.values(this.darts)) {
      for (const dart of pool) this.scene.remove(dart);
      pool.length = 0;
    }
  }

  /** Puts the loadout and the upgrades on the helicopter. */
  dress(sim: Sim): void {
    const { slots, ups } = sim.gear;
    this.worn.clear();
    slots.forEach((s, i) => {
      const m = model(`slot_${s}`);
      m.position.set(WINGS[slots.length > 2 ? i : i + 1], -0.25, 0.3);
      this.worn.add(m);
    });
    for (const n of fittings(ups)) this.worn.add(model(n));
    this.worn.traverse((o) => (o.renderOrder = 6));
  }

  /** Throws away the old enemies and sets out new ones. */
  reset(sim: Sim): void {
    for (const b of [...this.bodies, ...this.men]) if (b) this.scene.remove(b.root);
    this.bodies = sim.foes.map(() => null);
    for (const o of [...this.loads.values(), ...this.falls.map((f) => f.o)]) this.scene.remove(o);
    this.loads.clear();
    for (const o of [...this.afloat, this.nurse]) if (o) this.scene.remove(o);
    [this.afloat, this.nurse] = [[], null];
    this.falls = [];
    if (this.hull) this.scene.remove(this.hull);
    if (this.foam) {
      this.scene.remove(this.foam.mesh);
      this.foam.dispose();
    }
    this.foam = sim.ship ? new Foam(sim.ship, this.pic.detail, this.time) : null;
    if (this.foam) this.scene.add(this.foam.mesh);
    this.hull = sim.ship ? model('warship') : null;
    if (this.hull) this.scene.add(this.hull);
    this.dress(sim);
    this.fx.reset(sim.land);
    this.men = sim.crew.map(() => this.person('aircrew'));
    for (const b of this.men) this.scene.add(b.root);
    this.moved(sim);
  }
  /** The helicopter is suddenly somewhere else. */
  moved(sim: Sim): void {
    const me = sim.me;
    this.was = { x: me.x, y: me.y, z: me.z, yaw: me.yaw };
    this.now = { ...this.was };
    this.look.set(me.x, me.y, me.z);
    this.ground?.update(me.x, me.z - 25, true);
  }
  private person(name: string, leg = `${name}_leg`): Body {
    const root = new THREE.Group();
    const top = model(name);
    top.position.y = 0.9;
    const legs = [-0.1, 0.1].map((x) => {
      const l = model(leg);
      l.position.set(x, 0.9, 0);
      return l;
    });
    const all = new THREE.Group();
    all.add(top, ...legs);
    all.scale.setScalar(1.35);
    root.add(all);
    return { root, top: all, legs, shake: 0 };
  }
  private build(f: Foe): Body {
    if (f.kind === 'trooper') return this.person('trooper');
    if (f.kind === 'nomad') return this.nomad(f);
    if (f.kind === 'camel') return this.camel(f);
    if (f.car !== undefined) return this.carriage(f);
    if (f.mount) return this.fit(f);
    const names: Partial<Record<Kind, string>> = { fuel: 'fuel_tank', flak: 'flak', radar: 'radar', junk: 'longboat', fisher: 'boat', light: 'searchlight' };
    const root = new THREE.Group();
    const b: Body = { root, shake: 0 };
    // Part of the ground's own picture
    if (['bridge', 'sluice', 'floodgate'].includes(f.kind)) return b;
    root.add(model(names[f.kind] ?? f.kind));
    const joint = (name: string, x: number, y: number, z: number, on: THREE.Object3D = root) => {
      const j = model(name);
      j.position.set(x, y, z);
      on.add(j);
      return j;
    };
    if (f.kind === 'tank') b.top = joint('tank_top', 0, 1.42, 0.1);
    if (f.kind === 'pickup') {
      b.top = joint('pickup_gun', 0, 1.95, -1.5);
      const man = model('trooper');
      man.position.set(0, -0.75, -0.75);
      b.top.add(man);
    }
    if (f.kind === 'gunboat') {
      // One gun fore and one aft, turning together
      b.guns = [[1.9, 5.2], [1.75, -6]].map(([y, z]) => {
        joint('ship_aa', 0, y, z).scale.setScalar(0.62);
        const top = joint('ship_aa_top', 0, y, z);
        top.scale.setScalar(0.62);
        return [top, joint('ship_aa_barrels', 0, 1.4, 0, top)] as [THREE.Object3D, THREE.Object3D];
      });
    }
    if (f.kind === 'junk') {
      b.top = joint('pickup_gun', 0, 1.75, 4);
      const man = model('trooper');
      man.position.set(0, -0.75, -0.75);
      b.top.add(man);
    }
    if (f.kind === 'fisher') joint('aircrew', 0, 1.2, -1.2);
    if (f.kind === 'light') b.top = joint('searchlight_top', 0, 4.6, 0);
    if (f.kind === 'radar') b.top = joint('radar_dish', 0, 6.1, 0);
    if (f.kind === 'flak') {
      b.top = joint('flak_top', 0, 0.3, 0);
      b.tip = joint('flak_barrels', 0, 0.85, 0, b.top);
    }
    if (f.kind === 'sam') {
      b.top = joint('sam_top', 0, 1.25, 0);
      b.tip = joint('sam_rail', 0, 1.2, 0, b.top);
      b.load = [-0.6, 0.6].map((x) => joint('sam_missile', x, 0.42, 0.8, b.tip));
    }
    if (f.kind === 'hind') {
      b.spin = [joint('rotor', 0, 2.75, 0.3), joint('tail_rotor', -0.4, 2.7, -9.4)];
      const disc = new THREE.Mesh(this.disc.geometry, this.disc.material);
      disc.position.set(0, 2.85, 0.3);
      disc.renderOrder = 8;
      root.add(disc);
    }
    if (f.kind === 'viper') {
      b.spin = [joint('rotor', 0, 2.45, 0.2)];
      b.spin[0].scale.setScalar(0.92);
      const disc = new THREE.Mesh(this.disc.geometry, this.disc.material);
      disc.position.set(0, 2.55, 0.2);
      disc.scale.setScalar(0.92);
      disc.renderOrder = 8;
      root.add(disc);
    }
    if (f.kind === 'tower') {
      const man = model('trooper');
      man.position.y = 6.1;
      root.add(man);
    }
    return b;
  }

  private nomad(f: Foe): Body {
    const look = f.folk!.look;
    const b = this.person(`nomad_${look}`, 'nomad_leg');
    b.arms = [-1, 1].map((s) => {
      const a = model(`nomad_arm_${look}`);
      a.position.set(s * 0.215, 1.37, -0.02);
      if (s < 0) a.scale.x = -1;
      b.top!.add(a);
      return a;
    });
    return b;
  }
  private camel(f: Foe): Body {
    const root = new THREE.Group();
    const top = new THREE.Group();
    const b: Body = { root, top, shake: 0 };
    root.add(top);
    top.scale.setScalar(1.18);
    if (f.folk!.habit === 'rest') {
      top.add(model('camel_rest'));
      return b;
    }
    top.add(model('camel'));
    if (f.folk!.pack) top.add(model('camel_pack'));
    b.tip = model('camel_neck');
    b.tip.position.set(0, 1.5, 0.86);
    top.add(b.tip);
    // Both legs of one side swing together, as camels walk
    b.legs = [[-0.2, 0.62], [0.2, 0.62], [-0.2, -0.68], [0.2, -0.68]].map(([x, z]) => {
      const l = model('camel_leg');
      l.position.set(x, 1.4, z);
      top.add(l);
      return l;
    });
    return b;
  }
  private poseFolk(b: Body, f: Foe, dt: number): void {
    const folk = f.folk!;
    const t = this.time.value + f.id * 3.7;
    if (f.kind === 'nomad') {
      const sit = folk.habit === 'sit' && !f.moving && folk.wave < 0.05;
      const s = Math.sin((folk.walked / 1.5) * 6.283) * Math.min(1, f.moving);
      const [l, r] = b.arms!;
      b.top!.position.y = mix(b.top!.position.y, sit ? -0.88 : -Math.abs(s) * 0.04, Math.min(1, dt * 5));
      b.legs!.forEach((q, i) => q.rotation.set(s * 0.4 * (i ? -1 : 1), 0, 0));
      l.rotation.set(-s * 0.3 + Math.sin(t * 0.8) * 0.04 - (sit ? 0.7 : 0), 0, -0.1);
      // A wave with the whole arm
      r.rotation.set(s * 0.3 - (sit ? 0.7 : 0), 0, 0.1 + folk.wave * (2.55 + Math.sin(t * 6.5) * 0.35));
      return;
    }
    // Lying down it is one piece. Getting up it has to be made again
    if (!b.legs) {
      if (folk.habit !== 'rest') {
        this.scene.remove(b.root);
        this.bodies[f.id] = null;
      }
      return;
    }
    const k = Math.min(1, f.moving);
    const way = (folk.walked / (f.moving > 3 ? 3.4 : 2.2)) * 6.283;
    b.legs.forEach((q, i) => (q.rotation.x = Math.sin(way + (i % 2 ? Math.PI : 0) + (i > 1 ? 0.7 : 0)) * 0.36 * k));
    b.top!.position.y = Math.abs(Math.sin(way)) * 0.05 * k;
    b.top!.rotation.z = Math.sin(way) * 0.025 * k;
    // Head down to eat or drink, up now and then to look about
    const down = !f.moving && (folk.habit === 'drink' ? Math.sin(t * 0.21) > -0.55 : folk.habit === 'graze' && Math.sin(t * 0.17) > -0.35);
    b.tip!.rotation.x = mix(b.tip!.rotation.x, down ? 1.5 + Math.sin(t * 2.2) * 0.03 : Math.sin(way * 2) * 0.05 * k, Math.min(1, dt * 1.6));
    b.tip!.rotation.y = down ? 0 : Math.sin(t * 0.31) * 0.28 * (1 - k);
  }

  /** Something that is bolted to the ship. */
  private fit(f: Foe): Body {
    const root = new THREE.Group();
    const b: Body = { root, shake: 0 };
    const joint = (name: string, y: number, on: THREE.Object3D = root) => {
      const j = model(name);
      j.position.y = y;
      on.add(j);
      return j;
    };
    const base = joint(SHIP[f.mount!], 0);
    if (f.mount === 'radar') b.top = base;
    if (f.mount === 'hatch') b.load = [base, joint('ship_hatch_open', 0)];
    if (f.mount === 'gun' || f.mount === 'aa') {
      b.top = joint(`ship_${f.mount}_top`, 0);
      b.tip = joint(f.mount === 'gun' ? 'ship_gun_barrel' : 'ship_aa_barrels', f.mount === 'gun' ? 1.7 : 1.4, b.top);
    }
    if (f.mount === 'sam') {
      b.top = joint('ship_sam_top', 2);
      b.tip = b.top;
    }
    return b;
  }
  /** A car of the train, with whatever stands on it. */
  private carriage(f: Foe): Body {
    const root = new THREE.Group();
    const b: Body = { root, shake: 0 };
    if (!f.mount) {
      root.add(model(`train_${{ loco: 'loco', wagon: 'tank', coach: 'coach' }[f.kind as 'loco' | 'wagon' | 'coach']}`));
      return b;
    }
    root.add(model('train_flat'));
    const joint = (name: string, y: number, on: THREE.Object3D = root) => {
      const j = model(name);
      j.position.y = y;
      on.add(j);
      return j;
    };
    joint(SHIP[f.mount], 1.7);
    b.top = joint(`ship_${f.mount}_top`, f.mount === 'sam' ? 3.7 : 1.7);
    b.tip = f.mount === 'sam' ? b.top : joint(f.mount === 'gun' ? 'ship_gun_barrel' : 'ship_aa_barrels', f.mount === 'gun' ? 1.7 : 1.4, b.top);
    return b;
  }
  private poseCar(b: Body, f: Foe, sim: Sim, dt: number): void {
    const train = sim.train!;
    const c = train.cars[f.car!];
    b.root.position.set(c.x, c.y + 0.14, c.z);
    b.root.rotation.set(-c.pitch, c.yaw, 0, 'YXZ');
    if (!f.alive) {
      if (!b.dead) {
        b.dead = true;
        b.root.clear();
        b.root.add(model('train_wreck'));
      }
      if (dt && Math.random() < 0.3) this.fx.trail(c.x, c.y + 2.5, c.z, 2.6, 1, Math.random() < 0.3 ? 0.8 : 0);
      return;
    }
    if (b.top) b.top.rotation.y = f.asleep ? 0 : f.aim - f.yaw;
    if (b.tip) b.tip.rotation.x = f.mount === 'sam' ? -Math.max(0.25, f.tilt) : -f.tilt;
    if (f.kind === 'loco' && dt && Math.random() < 0.1 + train.v * 0.03) this.fx.trail(c.x - Math.sin(c.yaw) * 5.5, c.y + 4.6, c.z - Math.cos(c.yaw) * 5.5, 1.5, 0.5, 0);
  }
  private torn: THREE.Object3D[] = [];
  private tornAt = '';
  /** The broken places in the track. */
  private breaks(sim: Sim): void {
    const cuts = sim.train?.cuts ?? [];
    const now = cuts.map((c) => c.s | 0).join();
    if (now === this.tornAt) return;
    this.tornAt = now;
    for (const o of this.torn) this.scene.remove(o);
    this.torn = cuts.filter((c) => c.bridge < 0).map((c) => {
      const o = model('rail_cut');
      const { y } = sim.train!.on(c.s);
      o.position.set(c.x, y + 0.05, c.z);
      o.rotation.y = c.yaw;
      this.scene.add(o);
      return o;
    });
    this.ground?.rails(cuts);
  }
  private poseShip(ship: Ship, dt: number): void {
    const o = this.hull!;
    this.foam!.step(dt);
    o.visible = flat(ship, this.now) < 250 || !!this.distance?.sees(ship, 85);
    if (!o.visible) return;
    o.position.set(ship.x, ship.y, ship.z);
    o.rotation.set(ship.pitch, ship.yaw, ship.roll, 'YXZ');
    o.updateMatrixWorld();
    if (dt) this.foam!.spray((x, z) => this.fx.puff(x, 0.1, z, true));
  }
  private poseMount(b: Body, f: Foe, ship: Ship, dt: number): void {
    const o = this.hull!;
    b.root.visible = o.visible && ship.y > -10.5;
    if (!b.root.visible) return;
    const [dx, dz] = [f.x - ship.x, f.z - ship.z];
    const [s, c] = [Math.sin(ship.yaw), Math.cos(ship.yaw)];
    b.root.position.set(dx * c - dz * s, f.y - ship.y, dx * s + dz * c).applyMatrix4(o.matrixWorld);
    b.root.quaternion.copy(o.quaternion);
    if (!f.alive) {
      if (!b.dead) {
        b.dead = true;
        b.root.clear();
        if (f.mount !== 'radar') b.root.add(model(f.mount === 'stack' ? 'ship_stack_wreck' : 'ship_wreck'));
      }
      // Smoke that goes where the ship goes
      if (dt && Math.random() < (f.mount === 'stack' ? 0.5 : 0.22)) this.fx.trail(b.root.position.x, b.root.position.y + 1.6, b.root.position.z, f.mount === 'stack' ? 3 : 1.8, 1, Math.random() < 0.35 ? 0.8 : 0);
      return;
    }
    if (f.mount === 'radar') b.top!.rotation.y += dt * 1.4;
    else if (b.top) b.top.rotation.y = f.asleep ? 0 : f.aim - f.yaw;
    if (b.tip) b.tip.rotation.x = f.mount === 'sam' ? -Math.max(0.25, f.tilt) : -f.tilt;
    if (b.load) b.load.forEach((q, i) => (q.visible = !!i === ship.stage > 2));
    if (f.mount === 'stack' && ship.stage === 2 && dt && Math.random() < 0.2) this.fx.trail(b.root.position.x, b.root.position.y + 5, b.root.position.z, 1.7, 0.45, 0);
  }

  size(): void {
    const [w, h] = [this.box.clientWidth || 2, this.box.clientHeight || 2];
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * this.scale);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Reacts to what happened in the simulation. */
  react(e: Happening, sim: Sim): void {
    const fx = this.fx;
    if (e.k === 'boom') {
      const high = e.y - sim.land.floor(e.x, e.z) > 6;
      fx.boom(e.x, e.y, e.z, e.size, !high);
      this.jolt = Math.min(1.6, this.jolt + e.size * clamp(1.15 - flat(e, sim.me) / 95) * 0.8);
      if (e.what === 'bridge') for (let i = -1; i <= 1; i += 2) fx.boom(e.x + i * 9, e.y - 2, e.z + i * 4, 1.4, false);
      const w = e.what && e.what in WRECKS ? WRECKS[e.what as Kind]! : null;
      const aboard = !!sim.ship && e.y > 3 && flat(e, sim.ship) < 48 && sim.land.height(e.x, e.z) < 0;
      if (w?.[1] && !aboard) fx.burn(e.x, sim.land.floor(e.x, e.z), e.z, w[1]);
      if (e.what === 'me') fx.burn(e.x, sim.land.floor(e.x, e.z), e.z, 1.6);
    } else if (e.k === 'crumble') this.crumble(e.t, sim);
    else if (e.k === 'slide') {
      // Boulders bound down the rock face, dust all the way
      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        fx.crumble(e.x + (e.to.x - e.x) * t, e.y + (sim.land.height(e.to.x, e.to.z) - e.y) * t * t, e.z + (e.to.z - e.z) * t, 3, 3, 3.5, i, 'adobe');
      }
      this.jolt = Math.min(1.6, this.jolt + 0.7);
    } else if (e.k === 'bump') {
      fx.puff(e.x, e.y, e.z, false);
      this.jolt = Math.min(1.6, this.jolt + 0.12);
    } else if (e.k === 'flare') fx.flares(e.x, e.y, e.z);
    else if (e.k === 'spark') fx.spark(e.x, e.y, e.z, e.hard, true);
    else if (e.k === 'puff') fx.puff(e.x, e.y, e.z, e.wet, e.cannon || e.bullet);
    else if (e.k === 'fire') {
      if (e.what === 'gun' && e.mine) fx.shell(e.x - Math.sin(e.yaw) * 1.6, e.y, e.z - Math.cos(e.yaw) * 1.6, e.yaw, sim.me.vx, sim.me.vz);
      const yaw = e.mine && e.what === 'gun' && this.seat.active ? sim.me.yaw : e.yaw;
      const flash = e.mine && e.what === 'gun' && this.seat.active
        ? { x: sim.me.x + Math.sin(yaw) * 5.5, y: sim.me.y - 1.38, z: sim.me.z + Math.cos(yaw) * 5.5 }
        : e;
      fx.muzzle(flash.x, flash.y, flash.z, yaw, { gun: this.seat.active && e.mine ? 0.55 : 0.8, mg: 0.9, shell: 2.4, rocket: 1.2, sam: 2.6, guided: 1.6, air: 1.4 }[e.what]);
    } else if (e.k === 'ouch') this.jolt = Math.min(1.6, this.jolt + e.harm * 0.035);
    else if (e.k === 'landed' || e.k === 'lift') for (let i = 0; i < 16; i++) fx.dust(sim.me.x + Math.sin(i * 0.4) * 5, sim.me.z + Math.cos(i * 0.4) * 5, Math.sin(i * 0.4) * 9, Math.cos(i * 0.4) * 9, 2.4, 0.4);
    else if (e.k === 'fresh') {
      const m = sim.me;
      this.was = { x: m.x, y: m.y, z: m.z, yaw: m.yaw };
      this.now = { ...this.was };
    }
  }

  private crumble(t: Thing, sim: Sim): void {
    const { make, size } = t;
    const m = Scenery.middle(t);
    const tree = make.rest === 'tip' && make.stuff !== 'metal';
    if (flat(t, sim.me) < 200) {
      if (!tree) this.fx.crumble(m.x, t.y, m.z, make.w * size, make.d * size, make.tall * size, t.yaw, make.stuff);
      if (this.falls.length < 26 && (make.rest === 'tip' || (make.rest === 'heap' && make.tall > 2))) {
        const o = model(t.name);
        o.matrixAutoUpdate = false;
        this.scene.add(o);
        this.falls.push({ t, o, at: 0 });
        if (make.rest === 'tip') this.ground?.falling.add(t.id);
      }
      // Oil keeps burning long after the bang
      if ((make.bang ?? 0) > 2 && make.w > 4) this.fx.burn(m.x, t.y, m.z, Math.min(4.2, make.w * 0.6));
      if (make.tall > 4 && !tree) this.jolt = Math.min(1.6, this.jolt + clamp(1 - flat(t, sim.me) / 90) * 0.35);
    }
    this.distance?.broke(t);
    this.ground?.broke(t);
  }
  private drop(land: Sim['land'], dt: number): void {
    this.falls = this.falls.filter((f) => {
      const { t, o } = f;
      f.at += dt;
      const tip = t.make.rest === 'tip';
      const long = tip ? 0.55 + t.make.tall * 0.075 : 0.4 + t.make.tall * 0.09;
      const k = Math.min(1, f.at / long);
      // Slow at first, then all at once
      if (tip) o.matrix.copy(lying(land, t, k ** 2.6));
      else {
        const wobble = Math.sin(f.at * 60) * 0.02 * k;
        o.matrix.compose(new THREE.Vector3(t.x, t.y - k * k * (t.make.tall * t.size + 2.5), t.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(wobble + k * 0.12 * (t.id % 2 ? 1 : -1), t.yaw, wobble)), new THREE.Vector3().setScalar(t.size));
      }
      if (k < 1) return true;
      this.scene.remove(o);
      if (tip) {
        const a = Math.atan2(o.matrix.elements[4], o.matrix.elements[6]);
        for (let i = 1; i < 5; i++) this.fx.dust(t.x + Math.sin(a) * t.make.tall * i * 0.2, t.z + Math.cos(a) * t.make.tall * i * 0.2, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5, 1.5, 0.35);
        this.ground?.falling.delete(t.id);
        this.distance?.broke(t);
        this.ground?.broke(t);
      }
      return false;
    });
  }

  /** Call after every simulation step, so that drawing can fill in between steps. */
  stepped(sim: Sim): void {
    this.was = this.now;
    const m = sim.me;
    this.now = { x: m.x, y: m.y, z: m.z, yaw: m.yaw };
    const q = sim.cargo.find((c) => c.state === 'slung');
    if (q) this.hung = [this.hung[1], { x: q.x, y: q.y, z: q.z }];
  }

  draw(sim: Sim, dt: number, part: number, aim: Point | null): void {
    const { me, land } = sim;
    const fx = this.fx;
    this.time.value += dt;
    const [a, b] = [this.was, this.now];
    const at = new THREE.Vector3(mix(a.x, b.x, part), mix(a.y, b.y, part), mix(a.z, b.z, part));
    const yaw = b.yaw + (Math.abs(b.yaw - a.yaw) < 1 ? (a.yaw - b.yaw) * (1 - part) : 0);

    // ---------- the helicopter ----------
    const gone = me.state === 'gone';
    if (this.calm) this.glide = this.glideTo;
    else this.glide = this.glideTo > this.glide ? Math.min(this.glideTo, this.glide + dt) : Math.max(this.glideTo, this.glide - dt);
    const inside = this.glide >= 0.62 && !this.staged && !gone;
    this.heli.visible = this.ghost.visible = !gone && this.glide < 0.58;
    const lean = clamp(Math.hypot(me.ax, me.az) * 0.0165, 0, 0.42);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(me.az, 0, -me.ax).normalize(), me.state === 'parked' ? 0 : lean);
    if (me.state === 'falling') q.setFromAxisAngle(new THREE.Vector3(1, 0, 0.6).normalize(), Math.min(0.7, me.clock * 0.6));
    q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw));
    for (const g of [this.heli, this.ghost]) {
      g.position.copy(at);
      if (me.state === 'flying') g.position.y += Math.sin(this.time.value * 1.7) * 0.12;
      g.quaternion.copy(q);
    }
    const idle = me.state === 'parked';
    this.spin += dt * (idle ? 9 : 31);
    this.rotors.forEach((r, i) => (i % 2 ? (r.rotation.x = this.spin * 1.7) : (r.rotation.y = this.spin)));
    const blur = this.disc.material as THREE.ShaderMaterial;
    blur.uniforms.t.value = this.spin * 1.31;
    this.disc.visible = !idle;
    this.gun.rotation.y = clamp(Math.atan2(Math.sin(Math.atan2(sim.aimAt.x - me.x, sim.aimAt.z - me.z) - me.yaw), Math.cos(Math.atan2(sim.aimAt.x - me.x, sim.aimAt.z - me.z) - me.yaw)), -1.3, 1.3);
    this.gun.rotation.x = 0.2;
    // Rotor wash, and smoke when hurt
    this.trailing += dt;
    const speed = Math.hypot(me.vx, me.vz);
    if (this.trailing > 0.045 && !gone) {
      this.trailing = 0;
      const low = clamp(1.25 - (at.y - land.floor(at.x, at.z)) / 17);
      if (low > 0 && me.state !== 'parked') {
        const w = Math.random() * 6.3;
        const r = 4 + Math.random() * 3;
        fx.dust(at.x + Math.sin(w) * r, at.z + Math.cos(w) * r, Math.sin(w) * 9 + me.vx * 0.2, Math.cos(w) * 9 + me.vz * 0.2, 1.6 + low * 1.5, 0.1 + low * 0.22);
      }
      const back = [at.x - Math.sin(yaw) * 2.5, at.z - Math.cos(yaw) * 2.5];
      if (me.state === 'falling') fx.trail(back[0], at.y + 0.6, back[1], 2.2, 1, 0.75);
      else if (me.hp < 55 && Math.random() < 1.2 - me.hp / 60) fx.trail(back[0], at.y + 0.6, back[1], 0.7 + (55 - me.hp) / 38, 0.35 + (55 - me.hp) / 80, me.hp < 22 && Math.random() < 0.4 ? 0.7 : 0);
      for (const f of sim.foes) if (f.alive && f.moving > 0.3 && f.line && !land.onBridge(f.x, f.z) && flat(f, me) < 160) fx.dust(f.x - Math.sin(f.yaw) * 3, f.z - Math.cos(f.yaw) * 3, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 1.9, (sim.zone.mission ? 0.3 : 0.11) * f.moving);
    }

    // ---------- camera and light ----------
    const fight = sim.foes.some((f) => f.alive && f.mode === 'fight') ? 1 : 0;
    this.far = mix(this.far, 101 + speed * 0.42 + fight * 9, ease(1.3, dt));
    const goal = new THREE.Vector3(at.x + me.vx * 0.55, Math.max(at.y - 3, 9), at.z + me.vz * 0.5 - 2);
    if (aim) goal.add(new THREE.Vector3(clamp((aim.x - at.x) * 0.16, -11, 11), 0, clamp((aim.z - at.z) * 0.16, -9, 9)));
    if (gone) goal.set(at.x, at.y, at.z);
    if (this.look.distanceTo(goal) > 150) this.look.copy(goal);
    this.look.lerp(goal, ease(2.6, dt));
    this.jolt *= Math.exp(-dt * 5);
    const j = this.jolt * (this.calm ? 0.12 : 1);
    // The rotor blows hardest when it carries the helicopter low
    const blow = me.state === 'flying' ? 1 : me.state === 'parked' ? 0.45 : 0;
    wind.time.value = this.time.value;
    wind.wash.value.set(at.x, at.y, at.z, mix(wind.wash.value.w, blow, ease(2, dt)));
    const cam = this.camera;
    const chase = cam.clone();
    chase.far = 420;
    chase.near = 4;
    chase.fov = 36;
    chase.position.set(this.look.x + Math.sin(this.time.value * 71) * j, this.look.y + Math.sin(PITCH) * this.far + Math.sin(this.time.value * 83) * j, this.look.z + Math.cos(PITCH) * this.far);
    chase.rotation.set(-PITCH, 0, 0, 'XYZ');
    chase.updateMatrixWorld();
    if (inside) {
      this.ground?.update(at.x, at.z);
      this.cockpit ??= new Cockpit();
      cam.far = 720;
      this.bank = this.cockpit.aim(cam, this.seat, me, at, this.time.value, dt, j);
      if (this.ground) (this.distance ??= new Distance(this.ground)).update(cam);
    } else if (this.glide > 0.001 && !gone) {
      this.ground?.update(at.x, at.z);
      this.cockpit ??= new Cockpit();
      this.bank = this.cockpit.aim(cam, this.seat, me, at, this.time.value, dt, j);
      const seat = cam.position.clone();
      const seatTurn = cam.quaternion.clone();
      const back = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
      const tail = at.clone().addScaledVector(back, 16).add(new THREE.Vector3(0, 3.2, 0));
      const lip = at.clone().addScaledVector(back, 2.6).add(new THREE.Vector3(0, 0.45, 0));
      const t = this.glide;
      const span = (a: THREE.Vector3, b: THREE.Vector3, u: number) => a.clone().lerp(b, u);
      cam.position.copy(t < 0.42 ? span(chase.position, tail, t / 0.42) : t < 0.74 ? span(tail, lip, (t - 0.42) / 0.32) : span(lip, seat, (t - 0.74) / 0.26));
      cam.up.set(0, 1, 0);
      cam.lookAt(at.x + Math.sin(yaw) * 1.4, at.y + 0.55, at.z + Math.cos(yaw) * 1.4);
      cam.quaternion.slerp(seatTurn, smooth(0.72, 1, t));
      cam.near = mix(4, 0.15, t);
      cam.far = mix(420, 720, t);
      cam.fov = mix(36, this.seat.zoom ? 18 : 62, t);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      if (this.ground) (this.distance ??= new Distance(this.ground)).update(cam);
    } else {
      this.distance?.hide();
      this.ground?.update(this.look.x + me.vx * 1.2, this.look.z - 25 + me.vz * 1.2);
      this.bank = 0;
      cam.copy(chase);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      if (this.staged) this.title(at);
    }

    // ---------- the winch ----------
    const lifted = sim.crew.find((m) => m.state === 'lift');
    const from = at.y - 0.9;
    const floor = land.floor(at.x, at.z);
    const [h0, h1] = this.hung;
    const near = flat(h0, h1) < 4 ? part : 1;
    const slung = sim.cargo.some((c) => c.state === 'slung') ? { x: mix(h0.x, h1.x, near), y: mix(h0.y, h1.y, near), z: mix(h0.z, h1.z, near) } : undefined;
    // The load hangs straight along its rope
    const line = slung ? new THREE.Vector3(at.x - slung.x, Math.max(1, from - slung.y), at.z - slung.z).normalize() : UP;
    const end = slung ? slung.y + line.y * 2 : lifted ? lifted.y + 2.5 : mix(from - 0.3, floor + 1.7, me.cable);
    this.cable.visible = this.hook.visible = (me.cable > 0.02 || !!slung) && !gone && !inside;
    this.cable.position.set(at.x, from, at.z);
    const foot = new THREE.Vector3(slung ? slung.x + line.x * 2 : at.x, end, slung ? slung.z + line.z * 2 : at.z);
    const way = foot.clone().sub(this.cable.position);
    this.cable.scale.y = Math.max(0.1, way.length());
    this.cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), way.normalize());
    this.hook.position.copy(foot);
    for (const c of sim.cargo) {
      let o = this.loads.get(c);
      const here = c.state !== 'gone' && (flat(c, me) < 185 || !!this.distance?.sees(c, 12));
      if (!o && here) {
        o = c.kind === 'repair' ? repairCrate() : model(LOADS[c.kind]);
        this.loads.set(c, o);
        this.scene.add(o);
      }
      if (!o) continue;
      o.visible = here;
      if (c.state === 'slung' && slung) o.position.set(slung.x, slung.y, slung.z);
      else o.position.set(c.x, c.y, c.z);
      if (c.state === 'slung') o.quaternion.setFromUnitVectors(UP, line).multiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw));
      else if (c.state !== 'fall') o.rotation.x = o.rotation.z = 0;
    }
    this.men.forEach((m, i) => this.stand(m, sim.crew[i], this.time.value + i));

    this.garrison(sim);
    // Camp fires: a small flame and a thread of smoke
    for (const p of sim.zone.settled ?? []) if (p.kind === 'camp' && dt && flat(p.fire, me) < 150 && Math.random() < 0.22) fx.trail(p.fire.x, land.floor(p.fire.x, p.fire.z) + 0.35, p.fire.z, 0.5, 0.25, Math.random() < 0.7 ? 0.75 : 0);

    // ---------- everyone else ----------
    this.drop(land, dt);
    this.ground?.sync(land, sim.dam?.door);
    this.river(sim, dt);
    if (sim.ship) this.poseShip(sim.ship, dt);
    this.breaks(sim);
    sim.foes.forEach((f, i) => {
      if (f.away) {
        if (this.bodies[i]) this.scene.remove(this.bodies[i]!.root);
        this.bodies[i] = null;
        return;
      }
      const distant = inside && !!this.distance?.sees(f, 36);
      if (!this.bodies[i]) {
        if (!distant && flat(f, me) > (f.mount || f.car !== undefined ? 250 : 180)) return;
        this.bodies[i] = this.build(f);
        this.scene.add(this.bodies[i]!.root);
      }
      this.pose(this.bodies[i]!, f, sim, dt, distant);
    });

    // ---------- rockets and missiles ----------
    const used = { rocket: 0, missile: 0 };
    for (const shot of sim.shots) {
      if (['gun', 'mg', 'shell'].includes(shot.kind)) continue;
      const kind = shot.kind === 'rocket' ? 'rocket' : 'missile';
      const pool = this.darts[kind], i = used[kind]++;
      if (!pool[i]) {
        pool[i] = model(kind === 'rocket' ? 'rocket' : 'sam_missile');
        this.scene.add(pool[i]);
      }
      const d = pool[i];
      d.visible = true;
      d.position.set(shot.x, shot.y, shot.z);
      d.lookAt(shot.x + shot.vx, shot.y + shot.vy, shot.z + shot.vz);
      d.scale.setScalar(shot.kind === 'rocket' ? 1.5 : shot.kind === 'sam' ? 1.15 : 0.6);
      const v = Math.hypot(shot.vx, shot.vy, shot.vz);
      const [bx, by, bz] = [shot.vx / v, shot.vy / v, shot.vz / v];
      const n = shot.kind === 'sam' ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const o = 1 + k * 0.6;
        fx.trail(shot.x - bx * o, shot.y - by * o, shot.z - bz * o, shot.kind === 'sam' ? 1.9 : 1, 0, k ? 0 : 0.55);
      }
    }
    for (const kind of ['rocket', 'missile'] as const) {
      const pool = this.darts[kind];
      for (let i = used[kind]; i < pool.length; i++) pool[i].visible = false;
    }
    fx.drawShots(sim.shots, cam, inside);

    // The shadow picture moves in whole pixels, or its edges crawl
    const step = 176 / this.sun.shadow.mapSize.x;
    const right = new THREE.Vector3().crossVectors(UP, SUN).normalize();
    const over = new THREE.Vector3().crossVectors(SUN, right);
    const c = new THREE.Vector3(this.look.x, 8, this.look.z - 6);
    const [u, v] = [Math.round(c.dot(right) / step) * step, Math.round(c.dot(over) / step) * step];
    c.copy(right).multiplyScalar(u).addScaledVector(over, v).addScaledVector(SUN, new THREE.Vector3(this.look.x, 8, this.look.z - 6).dot(SUN));
    this.sun.target.position.copy(c);
    this.sun.position.copy(c).addScaledVector(SUN, 170);
    this.works?.update(sim, fx, this.time.value);
    if (sim.oil) fx.banks = sim.oil.banks.filter((b) => flat(b, sim.me) < 150);
    if (sim.ace && sim.ace.dawn !== this.morning) this.dawn(sim.ace.dawn);
    fx.update(dt, cam);
    this.ground?.blow(dt);
    this.night?.update(sim, fx, this.heli, this.renderer.domElement.height, this.time.value, dt);
    if (this.glide > 0.62 && !gone) this.cockpit?.render(this.renderer, this.scene, cam, this.seat, sim, this.time.value, this.bellyCanvas, this.bodies, this.men);
    else this.renderer.render(this.scene, cam);
  }

  private afloat: THREE.Object3D[] = [];
  private nurse: THREE.Object3D | null = null;
  /** The hospital boat, and what the flood carries along. */
  private river(sim: Sim, dt: number): void {
    const { boats, dam, land } = sim;
    const t = this.time.value;
    if (boats) {
      const h = boats.hospital;
      if (!this.nurse) this.scene.add((this.nurse = model('hospital_boat')));
      const o = this.nurse;
      o.visible = h.state !== 'safe' && (flat(h, sim.me) < 240 || !!this.distance?.sees(h, 24)) && h.t < 16;
      // Going down by the stern
      o.position.set(h.x, h.y - h.t * 0.55 + Math.sin(t * 1.1) * 0.06, h.z);
      o.rotation.set(-Math.min(0.5, h.t * 0.05), h.yaw, Math.sin(t * 0.8) * 0.012 + Math.min(0.35, h.t * 0.04), 'YXZ');
      if (o.visible && h.v > 1 && dt && Math.random() < 0.4) this.fx.puff(h.x - Math.sin(h.yaw) * 11, h.y + 0.1, h.z - Math.cos(h.yaw) * 11, true);
      if (o.visible && h.state === 'sail' && h.hp < 55 && dt && Math.random() < 0.25) this.fx.trail(h.x, h.y + 4, h.z, 1.8, 0.8, 0);
    }
    if (!dam || dam.stage < 4) return;
    dam.wrecks.forEach((w, i) => {
      const y = land.water(w.x, w.z);
      const o = this.afloat[i];
      const here = (flat(w, sim.me) < 200 || !!this.distance?.sees({ x: w.x, y, z: w.z }, 20)) && y > land.height(w.x, w.z) + 0.7;
      if (o) o.visible = here;
      else if (here) this.scene.add((this.afloat[i] = model(w.name)));
      if (!here) return;
      const q = this.afloat[i];
      q.position.set(w.x + Math.sin(t * 0.2 + i) * 2, y - (w.name.includes('boat') ? 0.1 : 0.7) + Math.sin(t * 1.3 + i) * 0.12, w.z);
      q.rotation.set(Math.sin(t * 0.9 + i) * 0.08, w.yaw + t * 0.05, Math.sin(t * 0.7 + i * 2) * 0.1 + (w.name.includes('boat') ? 0 : 0.25), 'YXZ');
    });
  }

  private camp: { men: Body[]; aa: THREE.Object3D } | null = null;
  /** The guards at your base and their launcher. */
  private garrison({ camp, home, me }: Sim): void {
    if (!camp) {
      if (this.camp) for (const o of [...this.camp.men.map((b) => b.root), this.camp.aa]) o.visible = false;
      return;
    }
    const here = flat(home, me) < 210 || !!this.distance?.sees(camp.aa, 100);
    if (!this.camp && here) {
      this.camp = { men: camp.guards.map((g) => (g.pose === 'nest' ? this.person('guard') : this.hand(g))), aa: model('aa_top') };
      this.scene.add(this.camp.aa, ...this.camp.men.map((b) => b.root));
    }
    if (!this.camp) return;
    this.camp.aa.visible = here;
    this.camp.aa.position.set(camp.aa.x, camp.aa.y + 1.3, camp.aa.z);
    this.camp.aa.rotation.y = camp.aa.aim;
    camp.guards.forEach((g, i) => {
      const b = this.camp!.men[i];
      b.root.visible = here;
      if (!here) return;
      b.root.position.set(g.x, g.y, g.z);
      b.root.rotation.y = g.yaw;
      if (b.arms) this.busy(b, g, this.time.value + i * 7.3);
    });
  }
  /** A man of your own base, with arms that move. */
  private hand(g: Guard): Body {
    const b = this.person('camp_man', 'guard_leg');
    b.arms = [-1, 1].map((s) => {
      const both = g.pose === 'work' || g.pose === 'load';
      const a = model(both || (s === 1 && g.pose !== 'walk') ? 'camp_arm_bent' : 'camp_arm');
      a.position.set(s * 0.215, 1.37, -0.02);
      if (s < 0) a.scale.x = -1;
      b.top!.add(a);
      return a;
    });
    return b;
  }
  private busy(b: Body, g: Guard, t: number): void {
    const [l, r] = b.arms!;
    const [body] = b.top!.children;
    const legs = b.legs!;
    const ease3 = (k: number) => k * k * (3 - 2 * k);
    // Weight from one foot to the other
    const sway = Math.sin(t * 0.55) * 0.035;
    body.rotation.set(0, 0, 0);
    if (g.moving) {
      // One full stride is 1.7 m, so that the feet don't slide
      const s = Math.sin((g.walked / 1.7) * 6.283);
      const k = Math.min(1, g.moving);
      legs[0].rotation.x = s * 0.46 * k;
      legs[1].rotation.x = -s * 0.46 * k;
      l.rotation.x = -s * 0.38 * k;
      r.rotation.x = s * 0.38 * k;
      body.rotation.set(0.05, s * 0.09, 0);
      b.top!.position.y = -Math.abs(s) * 0.05;
      this.shoulders(l, r, body);
      return;
    }
    b.top!.position.y = 0;
    legs[0].rotation.set(0, 0, 0.06);
    legs[1].rotation.set(0, 0, -0.06);
    l.rotation.set(Math.sin(t * 0.9) * 0.05, 0, -0.1);
    r.rotation.set(Math.sin(t * 0.9 + 1) * 0.05, 0, 0.1);
    body.rotation.z = sway;
    if (g.pose === 'talk') {
      // Bursts of talk with a hand to help
      const on = ease3(clamp(Math.sin(t * 0.7) * 2 + 0.4));
      r.rotation.x = 0.5 - on * (0.75 + Math.sin(t * 5.1) * 0.28);
      r.rotation.z = 0.1 + on * Math.sin(t * 3.3) * 0.22;
      body.rotation.y = Math.sin(t * 0.8) * 0.13;
      body.rotation.x = on * Math.sin(t * 2.6) * 0.03;
    } else if (g.pose === 'smoke') {
      // A drag every seven seconds
      const c = (t % 7) / 7;
      const up = ease3(clamp(Math.min(c / 0.12, (0.34 - c) / 0.12)));
      r.rotation.set(0.5 - up * 1.15, 0, 0.1 - up * 0.55);
      body.rotation.x = -up * 0.05;
      body.rotation.y = Math.sin(t * 0.4) * 0.2;
    } else if (g.pose === 'work') {
      body.rotation.x = 0.5 + Math.sin(t * 0.6) * 0.06;
      l.rotation.x = -0.1 + Math.sin(t * 2.1) * 0.16;
      r.rotation.x = -0.25 + Math.sin(t * 5.3) * 0.3 * clamp(Math.sin(t * 0.8) * 3 + 1);
    } else {
      // Bends down, lifts, sets it up
      const k = ease3(0.5 + 0.5 * Math.sin(t * 0.9));
      body.rotation.x = k * 0.85;
      l.rotation.x = r.rotation.x = -0.35 + k * 0.3;
    }
    this.shoulders(l, r, body);
  }
  /** They go where the body goes. */
  private shoulders(l: THREE.Object3D, r: THREE.Object3D, body: THREE.Object3D): void {
    for (const [a, s] of [[l, -1], [r, 1]] as const) {
      const p = new THREE.Vector3(s * 0.215, 0.47, -0.02).applyEuler(body.rotation);
      a.position.set(p.x, p.y + 0.9, p.z);
      a.rotation.x += body.rotation.x;
    }
  }

  private stand(b: Body, m: Airman, t: number): void {
    b.root.visible = m.state !== 'aboard' && m.state !== 'riding' && m.state !== 'lost' && !(m.state === 'home' && (m.t < 0 || m.t > STAY));
    b.root.position.set(m.x, m.y, m.z);
    b.root.rotation.y = m.yaw;
    this.stride(b, m.moving, t);
    // Waving for attention
    if (m.state === 'wait') b.top!.position.y = Math.max(0, Math.sin(t * 7)) * 0.35;
    else b.top!.position.y = 0;
  }
  private stride(b: Body, moving: number, t: number): void {
    b.legs!.forEach((l, i) => (l.rotation.x = moving ? Math.sin(t * 13 + i * Math.PI) * 0.75 : 0));
  }

  private pose(b: Body, f: Foe, sim: Sim, dt: number, distant: boolean): void {
    if (f.car !== undefined) return this.poseCar(b, f, sim, dt);
    if (f.mount) return this.poseMount(b, f, sim.ship!, dt);
    const away = !distant && flat(f, sim.me) > 190;
    b.root.visible = !away;
    const falling = flies(f.kind) && !f.alive && !f.down;
    if (!f.alive && !b.dead && !falling) this.wreck(b, f);
    if (away) {
      // Far behind you: thrown away, and made again if you come back
      if (!this.distance?.active && flat(f, sim.me) > 260 && f.alive) {
        this.scene.remove(b.root);
        this.bodies[f.id] = null;
      }
      return;
    }
    if (b.dead) {
      if (f.kind === 'camel') b.top!.rotation.z = Math.min(1, f.gone * 1.8) * 1.45;
      if (f.kind === 'trooper' || f.kind === 'nomad') {
        const t = Math.min(1, f.gone * 2.6);
        b.top!.rotation.x = -t * 1.5;
        b.root.position.y = f.y + Math.sin(t * Math.PI) * 0.9 - Math.max(0, f.gone - 6) * 0.5;
        if (f.gone > 9) b.root.visible = false;
      }
      return;
    }
    b.shake = f.hurt < 0.12 ? 1 : 0;
    b.root.position.set(f.x + b.shake * Math.sin(f.hurt * 200) * 0.06, f.y, f.z);
    b.root.rotation.y = f.yaw;
    if (b.spin) {
      b.spin[0].rotation.y = this.spin * 0.9;
      if (b.spin[1]) b.spin[1].rotation.x = this.spin * 1.6;
      // Nose down with speed, and leaning into turns
      const [s, c] = [Math.sin(f.yaw), Math.cos(f.yaw)];
      const [ahead, side] = [(f.vx ?? 0) * s + (f.vz ?? 0) * c, (f.vx ?? 0) * c - (f.vz ?? 0) * s];
      b.root.rotation.set(falling ? 0.5 : ahead * 0.009, f.yaw, falling ? 0.4 : -side * 0.012, 'YXZ');
      if (falling && Math.random() < 0.6) this.fx.trail(f.x, f.y + 1.5, f.z, 2, 1, 0.75);
      else if ((f.kind === 'viper' ? f.spared || f.hp < f.full! * 0.5 : f.hp < 60) && Math.random() < 0.5) this.fx.trail(f.x, f.y + 1.5, f.z, 1, 0.8, 0);
      return;
    }
    if (f.folk) return this.poseFolk(b, f, dt);
    if (f.kind === 'trooper') return this.stride(b, f.moving || +(f.mode === 'search'), this.time.value + f.id);
    if (f.sail || f.kind === 'gunboat') {
      const v = Math.hypot(f.vx ?? 0, f.vz ?? 0);
      const t = this.time.value + f.id;
      b.root.position.y += Math.sin(t * 1.4) * 0.07;
      b.root.rotation.set(-Math.min(0.06, v * 0.005), f.yaw, Math.sin(t * 0.9) * 0.025, 'YXZ');
      if (v > 3 && dt && Math.random() < v * 0.06) this.fx.puff(f.x - Math.sin(f.yaw) * SPECS[f.kind].r * 1.8, f.y + 0.1, f.z - Math.cos(f.yaw) * SPECS[f.kind].r * 1.8, true);
      for (const [top, tip] of b.guns ?? []) [top.rotation.y, tip.rotation.x] = [f.aim - f.yaw, -f.tilt];
      if (f.kind === 'junk') b.top!.visible = !f.hidden;
    }
    if (f.kind === 'radar') b.top!.rotation.y += dt * (sim.net?.powered(f.site) === false ? 0.3 : 1.1);
    else if (f.kind === 'light') {
      // Without power it hangs its head
      const q = sim.lights?.beams.find((o) => o.f === f);
      b.top!.rotation.set(q?.on ? Math.atan2(LAMP - q.hold * Math.max(0, sim.me.y - f.y), Math.max(6, flat(q.spot, f))) : 1.1, f.aim - f.yaw, 0, 'YXZ');
    } else if (b.top) b.top.rotation.y = f.aim - f.yaw;
    if (b.tip) b.tip.rotation.x = -f.tilt;
    if (b.load) b.load.forEach((m, i) => (m.visible = f.wait < 3.5 - i * 1.5));
  }

  private wreck(b: Body, f: Foe): void {
    b.dead = true;
    if (f.kind === 'trooper' || f.folk) return;
    const [x, y, z] = [f.x, f.y, f.z];
    b.root.clear();
    b.top = b.tip = b.load = undefined;
    const w = WRECKS[f.kind];
    if (w) {
      const m = model(w[0]);
      const s = RUBBLE[f.kind];
      if (s) m.scale.set(...s);
      b.root.add(m);
    }
    b.root.position.set(x, y + (f.kind === 'viper' ? 1.1 : 0), z);
  }

  /** Where a point in the world is on the screen, in pixels, and whether it is in front of the camera. */
  toScreen(p: Point): { x: number; y: number; on: boolean } {
    const v = new THREE.Vector3(p.x, p.y, p.z).project(this.camera);
    const [w, h] = [this.box.clientWidth, this.box.clientHeight];
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, on: v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 };
  }
  /** The line into the world under a point on the screen. */
  ray(x: number, y: number): { from: Point; way: Point } {
    const v = new THREE.Vector3((x / this.box.clientWidth) * 2 - 1, 1 - (y / this.box.clientHeight) * 2, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
    const c = this.camera.position;
    return { from: { x: c.x, y: c.y, z: c.z }, way: { x: v.x, y: v.y, z: v.z } };
  }
}