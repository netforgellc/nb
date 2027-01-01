import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Sim } from './sim';
import { clamp, ease, mix } from './util';

export interface Seat {
  active: boolean; yaw: number; pitch: number; zoom: boolean; thermal: boolean;
  glance: boolean; belly: boolean; reduced: boolean;
}

// Model in the reference frame of the instrument glass. One draw call for the
// whole shell; a separate depth buffer pass keeps terrain out of the cab.
function canopy(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, color: number) => {
    const tint = new THREE.Color(color);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(g);
  };
  const bar = (x: number, y: number, u: number, v: number, width: number, depth: number, color: number, z: number) => {
    const g = new THREE.BoxGeometry(Math.hypot(u - x, y - v), width, depth);
    g.rotateZ(Math.atan2(y - v, u - x)).translate((x + u) / 2 - 420, 240 - (y + v) / 2, z);
    add(g, color);
  };
  for (const side of [-1, 1]) {
    const x = (n: number) => 420 + side * (420 - n);
    const beam = (a: number, b: number, c: number, d: number, w: number, bolts: number) => {
      bar(x(a), b, x(c), d, w, 15, 0x101416, -9);
      bar(x(a), b, x(c), d, w - 5, 5, 0x50534c, -1);
      bar(x(a), b, x(c), d, w - 9, 5, 0x242826, 2);
      bar(x(a), b, x(c), d, w - 15, 2, 0x191d1d, 5);
      for (let i = 0; i < bolts; i++) {
        const t = (i + 0.5) / bolts;
        const pin = new THREE.CylinderGeometry(2.5, 3.6, 2, 6).rotateX(Math.PI / 2);
        add(pin.translate(x(mix(a, c, t)) - 420, 240 - mix(b, d, t), 7), 0x65665c);
      }
    };
    beam(234, -22, 148, 80, 34, 5);
    beam(152, 70, 53, 356, 29, 5);
    beam(62, 337, -22, 377, 33, 2);
    bar(x(-23), 52, x(154), 76, 12, 9, 0x161a19, -20);
    bar(x(-22), 257, x(59), 316, 24, 10, 0x171b1a, 7);
    bar(x(-30), 402, x(164), 347, 18, 25, 0x373933, -9);
    bar(x(-30), 468, x(164), 413, 140, 25, 0x171b1a, 0);
  }
  bar(-30, -10, 870, -10, 46, 22, 0x161a19, 9);
  bar(-30, 14, 870, 14, 3, 5, 0x474941, 12);
  bar(-40, 506, 880, 506, 195, 10, 0x161a19, -22);
  bar(130, 470, 710, 470, 261, 30, 0x1b1f1e, -4);
  bar(130, 339, 710, 339, 6, 22, 0x50514a, -4);
  bar(336, 342, 504, 342, 38, 30, 0x272b28, 1);
  const geometry = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, toneMapped: false }));
}

function horizon() {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(340, 32, 18), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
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
  }));
  sky.renderOrder = -100;
  return sky;
}

// Tag the actual visible surfaces, not screen-space icons: ridges, buildings
// and other vehicles still occlude the heat image in the normal depth pass.
class Thermal {
  private hot = new THREE.MeshBasicMaterial({ color: 0xff00ff, fog: false, toneMapped: false });
  private saved = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private image = new THREE.FramebufferTexture(1, 1);
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { image: { value: this.image } }, depthTest: false, depthWrite: false,
    vertexShader: `varying vec2 st; void main(){st=uv; gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `uniform sampler2D image; varying vec2 st;
      void main(){
        vec3 c = texture2D(image,st).rgb;
        float heat = smoothstep(.12,.86,min(c.r,c.b)-c.g);
        float luma = dot(c,vec3(.24,.65,.11));
        float level = mix(.07 + .53*luma,1.,heat);
        gl_FragColor = vec4(level*vec3(.94,.99,1.),1.);
      }`,
  }));
  constructor() {
    // This clip-space pass is unrelated to the world camera's frustum.
    this.quad.frustumCulled = false;
  }
  mark(root: THREE.Object3D) {
    root.traverseVisible(o => {
      if (!(o instanceof THREE.Mesh) || o.material.transparent || this.saved.has(o)) return;
      this.saved.set(o, o.material);
      o.material = this.hot;
    });
  }
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    try { r.render(scene, camera); }
    finally {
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
  private shell = canopy();
  private cabin = new THREE.Scene();
  private eye = new THREE.PerspectiveCamera(2 * Math.atan(240 / 850) * 180 / Math.PI, 840 / 480, 1, 1200);
  private down = new THREE.OrthographicCamera(-15, 15, 15, -15, .1, 160);
  private sky = horizon();
  private ir?: Thermal;
  private roll = 0;
  private lastFeed = -1;
  constructor() {
    this.eye.position.z = 850;
    const key = new THREE.DirectionalLight(0xffedcf, 2.1);
    key.position.set(-3, 6, 3);
    this.cabin.add(this.shell, key, new THREE.HemisphereLight(0xe4f2ff, 0xa49986, 2.6));
  }

  aim(cam: THREE.PerspectiveCamera, seat: Seat, me: Sim['me'], at: THREE.Vector3, time: number, dt: number, jolt: number) {
    const lateral = me.ax * Math.cos(seat.yaw) - me.az * Math.sin(seat.yaw);
    const limit = seat.reduced ? .045 : .31;
    this.roll = mix(this.roll, me.state === 'parked' ? 0 : clamp(lateral * .012, -limit, limit), ease(8, dt));
    this.roll = clamp(this.roll, -limit, limit);
    const vibration = seat.reduced || me.state !== 'flying' ? 0 : .0008 + .009 * jolt;
    const bank = seat.zoom ? 0 : this.roll + vibration * Math.sin(time * 71);
    cam.position.copy(at);
    cam.rotation.set(seat.pitch, seat.yaw + Math.PI, bank, 'YXZ');
    cam.near = .15;
    cam.fov = seat.zoom ? 18 : 62;
    cam.clearViewOffset();
    cam.updateMatrixWorld();
    this.shell.scale.y = seat.glance ? .84 : 1;
    this.shell.position.y = (seat.glance ? 39 : 0) + vibration * 290 * Math.sin(time * 83);
    return bank;
  }

  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, seat: Seat, sim: Sim, time: number,
    canvas: HTMLCanvasElement, bodies: ({root: THREE.Group} | null)[], men: {root: THREE.Group}[]) {
    const fog = scene.fog as THREE.Fog;
    const { near, far } = fog;
    // Ground streams within 235 m. Let the final tiles disappear into haze.
    fog.near = 92;
    fog.far = 196;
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
      const ir = this.ir ??= new Thermal();
      bodies.forEach((b, i) => {
        const f = sim.foes[i];
        if (b && f.alive && !f.away && (f.moving || f.mount || f.car !== undefined ||
          ['tank','pickup','lorry','sam','flak','hind','viper','trooper','nomad','staff','car','gunboat','tanker','junk','fisher','tower'].includes(f.kind))) ir.mark(b.root);
      });
      for (const b of men) ir.mark(b.root);
      ir.render(r, scene, cam);
    } else r.render(scene, cam);
    scene.remove(this.sky);
    fog.near = near;
    fog.far = far;
    if (!seat.zoom) {
      r.autoClear = false;
      r.clearDepth();
      r.render(this.cabin, this.eye);
      r.autoClear = true;
    }
  }
}
