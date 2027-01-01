import * as THREE from 'three';
import { Dashboard } from './dashboard';
import { Airframe } from './airframe';
import type { Sim } from './sim';
import { clamp, ease, mix } from './util';

export interface Seat {
  feed?: ConsoleFeed;
  active: boolean;
  yaw: number;
  pitch: number;
  zoom: boolean;
  thermal: boolean;
  glance: boolean;
  belly: boolean;
  reduced: boolean;
}

export type Screen = 'left' | 'right' | 'upper' | 'warning';
export interface ConsoleFeed {
  paint: (id: Screen, p: CanvasRenderingContext2D, project: (x: number, y: number) => { x: number; y: number }) => void;
  lookX: number;
  lookY: number;
  looking: boolean;
  caution: boolean;
  hit: number;
}

function display(id: Screen, x: number, y: number, w: number, h: number, res: number) {
  const canvas = document.createElement('canvas');
  canvas.width = res;
  canvas.height = Math.round((res * h) / w);
  const p = canvas.getContext('2d')!;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = false;
  map.minFilter = THREE.LinearFilter;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, toneMapped: false }));
  glass.position.set(x, y, -594);
  const q = new THREE.Vector3();
  return {
    glass,
    refresh(camera: THREE.Camera, feed: ConsoleFeed, flash: boolean) {
      const project = (a: number, b: number) => {
        q.set(x + (a / res - 0.5) * w, y + (0.5 - b / canvas.height) * h, -594).project(camera);
        return { x: ((1 + q.x) * innerWidth) / 2, y: ((1 - q.y) * innerHeight) / 2 };
      };
      p.save();
      p.fillStyle = '#03130e';
      p.fillRect(0, 0, res, canvas.height);
      feed.paint(id, p, project);
      if (flash) {
        p.fillStyle = '#042519ba';
        p.fillRect(0, 0, res, canvas.height);
        p.fillStyle = '#9fd9a75b';
        p.fillRect(0, canvas.height * 0.38, res, 6);
      }
      p.fillStyle = '#00000017';
      for (let i = 1; i < canvas.height; i += 4) p.fillRect(0, i, res, 1);
      p.restore();
      map.needsUpdate = true;
    },
  };
}

function horizon() {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(680, 32, 18),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { haze: { value: new THREE.Color() }, zenith: { value: new THREE.Color() } },
      vertexShader: `varying vec3 ray;
      void main(){ ray = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
      fragmentShader: `varying vec3 ray; uniform vec3 haze, zenith;
      void main(){
        vec3 n = normalize(ray);
        float h = smoothstep(.0, .55, n.y);
        float glare = pow(max(0.,dot(n,normalize(vec3(-.62,.68,-.30)))),12.);
        gl_FragColor = vec4(mix(haze,zenith,sqrt(h)) + haze * glare * .55,1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  sky.renderOrder = -100;
  return sky;
}

// Tag the actual visible surfaces, not screen-space icons: ridges, buildings
// and other vehicles still occlude the heat image in the normal depth pass.
class Thermal {
  private hot = new THREE.MeshBasicMaterial({ color: 0xff00ff, fog: false, toneMapped: false });
  private saved = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private image = new THREE.FramebufferTexture(1, 1);
  private quad = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: { image: { value: this.image } },
      depthTest: false,
      depthWrite: false,
      vertexShader: `varying vec2 st; void main(){st=uv; gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `uniform sampler2D image; varying vec2 st;
      void main(){
        vec3 c = texture2D(image,st).rgb;
        float heat = smoothstep(.12,.86,min(c.r,c.b)-c.g);
        float luma = dot(c,vec3(.24,.65,.11));
        float level = mix(.07 + .53*luma,1.,heat);
        gl_FragColor = vec4(level*vec3(.94,.99,1.),1.);
      }`,
    }),
  );
  constructor() {
    // This clip-space pass is unrelated to the world camera's frustum.
    this.quad.frustumCulled = false;
  }
  mark(root: THREE.Object3D) {
    root.traverseVisible((o) => {
      if (!(o instanceof THREE.Mesh) || o.material.transparent || this.saved.has(o)) return;
      this.saved.set(o, o.material);
      o.material = this.hot;
    });
  }
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    try {
      r.render(scene, camera);
    } finally {
      for (const [mesh, material] of this.saved) mesh.material = material;
      this.saved.clear();
    }
    const { width, height } = r.domElement;
    if (this.image.image.width !== width || this.image.image.height !== height) {
      this.image.dispose();
      this.quad.material.uniforms.image.value = this.image = new THREE.FramebufferTexture(width, height);
    }
    r.copyFramebufferToTexture(this.image);
    r.render(this.quad, camera);
  }
}

export class Cockpit {
  private dash = new Dashboard();
  private frame = new Airframe();
  private key = new THREE.DirectionalLight(0xffe3b5, 2.35);
  private fill = new THREE.HemisphereLight(0xe5eeff, 0xbda589, 1.8);
  private screens = [
    display('left', -100, -266, 158, 158, 384),
    display('right', 100, -266, 158, 158, 384),
    display('upper', 0, -152, 210, 42, 640),
    display('warning', -156, -152, 54, 30, 192),
  ];
  private cabin = new THREE.Scene();
  private eye = new THREE.PerspectiveCamera(62, 16 / 9, 2, 4400);
  private down = new THREE.OrthographicCamera(-15, 15, 15, -15, 0.1, 160);
  private sky = horizon();
  private ir?: Thermal;
  private roll = 0;
  private lastFeed = -1;
  constructor() {
    const l = this.key;
    l.target.position.set(0, -240, -530);
    l.castShadow = true;
    Object.assign(l.shadow.camera, { left: -680, right: 680, top: 680, bottom: -680, near: 10, far: 3700 });
    l.shadow.camera.updateProjectionMatrix();
    l.shadow.mapSize.set(1024, 1024);
    l.shadow.normalBias = 1.4;
    l.shadow.bias = -0.00025;
    this.cabin.add(this.dash.root, this.frame.root, l, l.target, this.fill, ...this.screens.map((d) => d.glass));
  }

  aim(cam: THREE.PerspectiveCamera, seat: Seat, me: Sim['me'], at: THREE.Vector3, time: number, dt: number, jolt: number) {
    const lateral = me.ax * Math.cos(seat.yaw) - me.az * Math.sin(seat.yaw);
    const limit = seat.reduced ? 0.045 : 0.31;
    this.roll = mix(this.roll, me.state === 'parked' ? 0 : clamp(lateral * 0.012, -limit, limit), ease(8, dt));
    this.roll = clamp(this.roll, -limit, limit);
    const vibration = seat.reduced || me.state !== 'flying' ? 0 : 0.0008 + 0.009 * jolt;
    const bank = seat.zoom ? 0 : this.roll + vibration * Math.sin(time * 71);
    cam.position.copy(at);
    const feed = seat.feed,
      dx = feed?.lookX ?? 0,
      dy = feed?.lookY ?? 0;
    const lean = seat.glance && !feed?.looking;
    const pitch = lean ? -0.35 : dy;
    cam.rotation.set(seat.pitch, seat.yaw + Math.PI, bank, 'YXZ');
    cam.rotateY(dx);
    cam.rotateX(pitch);
    cam.near = 0.15;
    cam.fov = seat.zoom ? 18 : 62;
    cam.clearViewOffset();
    cam.updateMatrixWorld();
    const aspect = cam.aspect;
    const fov = lean ? Math.max(40, (2 * Math.atan(0.52 / aspect) * 180) / Math.PI) : 62;
    this.eye.aspect = aspect;
    this.eye.fov = fov;
    this.eye.position.set(0, (lean ? -62 : 0) + vibration * 230 * Math.sin(time * 83), lean ? -108 : 0);
    this.eye.rotation.set(pitch, dx, 0, 'YXZ');
    this.eye.updateProjectionMatrix();
    this.eye.updateMatrixWorld();
    return bank;
  }

  render(
    r: THREE.WebGLRenderer,
    scene: THREE.Scene,
    cam: THREE.PerspectiveCamera,
    seat: Seat,
    sim: Sim,
    time: number,
    canvas: HTMLCanvasElement,
    bodies: ({ root: THREE.Group } | null)[],
    men: { root: THREE.Group }[],
  ) {
    const fog = scene.fog as THREE.Fog;
    const { near, far } = fog;
    fog.near = 185;
    fog.far = 535;
    this.sky.material.uniforms.haze.value.copy(fog.color);
    this.sky.material.uniforms.zenith.value.set(sim.zone.night ? 0x111c36 : 0x5286ad);
    this.sky.position.copy(cam.position);
    scene.add(this.sky);
    if (!seat.belly) this.lastFeed = -1;
    else if (this.lastFeed < 0 || time - this.lastFeed >= 1 / 24) {
      this.lastFeed = time;
      this.down.position.copy(cam.position);
      this.down.rotation.set(-Math.PI / 2, sim.me.yaw + Math.PI, 0, 'YXZ');
      const n = Math.min(canvas.width, r.domElement.width, r.domElement.height);
      const viewport = r.getViewport(new THREE.Vector4());
      r.setViewport(0, 0, n / r.getPixelRatio(), n / r.getPixelRatio());
      r.render(scene, this.down);
      canvas.getContext('2d')!.drawImage(r.domElement, 0, r.domElement.height - n, n, n, 0, 0, canvas.width, canvas.height);
      r.setViewport(viewport);
    }
    if (seat.zoom && seat.thermal) {
      const ir = (this.ir ??= new Thermal());
      bodies.forEach((b, i) => {
        const f = sim.foes[i];
        if (
          b &&
          f.alive &&
          !f.away &&
          (f.moving ||
            f.mount ||
            f.car !== undefined ||
            [
              'tank',
              'pickup',
              'lorry',
              'sam',
              'flak',
              'hind',
              'viper',
              'trooper',
              'nomad',
              'staff',
              'car',
              'gunboat',
              'tanker',
              'junk',
              'fisher',
              'tower',
            ].includes(f.kind))
        )
          ir.mark(b.root);
      });
      for (const b of men) ir.mark(b.root);
      ir.render(r, scene, cam);
    } else r.render(scene, cam);
    scene.remove(this.sky);
    fog.near = near;
    fog.far = far;
    if (!seat.zoom) {
      this.dash.update(sim, time, !!seat.feed?.caution);
      this.frame.update(sim, time);
      const sun = this.key.position.set(-0.62, 0.68, -0.3).normalize();
      sun.applyAxisAngle(new THREE.Vector3(0, 1, 0), -sim.me.yaw - Math.PI);
      sun
        .applyAxisAngle(new THREE.Vector3(0, 0, 1), -this.roll)
        .multiplyScalar(1800)
        .add(this.key.target.position);
      this.key.intensity = sim.zone.night ? 0.22 : 2.65;
      this.fill.intensity = sim.zone.night ? 0.62 : 1.95;
      if (seat.feed) {
        const age = sim.t - seat.feed.hit;
        this.screens.forEach((d, i) =>
          d.refresh(
            this.eye,
            seat.feed!,
            !seat.reduced && i === (Math.floor(seat.feed!.hit * 7) & 1) && age >= 0 && age < 0.24 && (age < 0.08 || age > 0.16),
          ),
        );
      }
      r.autoClear = false;
      r.clearDepth();
      r.render(this.cabin, this.eye);
      r.autoClear = true;
    }
  }
}
