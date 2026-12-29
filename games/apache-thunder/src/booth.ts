// Pictures for the refit page, taken of the game's own models: the helicopter with everything that hangs on it, and one of each part.
import * as THREE from 'three';
import type { SlotItem, UpgradeId } from './campaign';
import { model } from './models';

/** Where each wing slot is. */
export const WINGS = [-2.55, -1.55, 1.55, 2.55];
const PARTS: Record<SlotItem | UpgradeId, string> = {
  rockets: 'slot_rockets', missiles: 'slot_missiles', air: 'slot_air', fuel: 'slot_fuel', cabin: 'slot_cabin',
  armor: 'up_armor_1', engines: 'up_engine', gun: 'chin_gun', flares: 'up_flares', winch: 'hook', sensors: 'up_sensors',
};
/** Everything that upgrades add to the outside. */
export const fittings = (ups: Record<UpgradeId, number>): string[] =>
  [ups.armor > 0 && 'up_armor_1', ups.armor > 1 && 'up_armor_2', ups.engines > 0 && 'up_engine', ups.flares > 0 && 'up_flares', ups.sensors > 0 && 'up_sensors'].filter((n) => !!n) as string[];

export class Booth {
  /** The big picture. */
  readonly canvas: HTMLCanvasElement;
  private gl: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(24, 2, 0.1, 100);
  private shots = new Map<string, string>();

  constructor() {
    this.gl = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.25;
    this.canvas = this.gl.domElement;
    const key = new THREE.DirectionalLight(0xffe6c4, 4.2);
    key.position.set(-4, 8, 7);
    const rim = new THREE.DirectionalLight(0x9fc4ff, 2.4);
    rim.position.set(6, 3, -6);
    this.scene.add(key, rim, new THREE.HemisphereLight(0xcfdcf0, 0x9a7a54, 1.9));
  }
  private take(o: THREE.Object3D, w: number, h: number): void {
    this.scene.add(o);
    this.gl.setPixelRatio(1);
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.gl.render(this.scene, this.camera);
    this.scene.remove(o);
  }
  /** One part by itself, as a picture that a page can show. */
  part(id: SlotItem | UpgradeId): string {
    const old = this.shots.get(id);
    if (old) return old;
    const o = model(PARTS[id]);
    const box = new THREE.Box3().setFromObject(o);
    const mid = box.getCenter(new THREE.Vector3());
    const r = Math.max(0.15, box.getSize(new THREE.Vector3()).length() / 2);
    this.camera.fov = 24;
    this.camera.position.copy(mid).add(new THREE.Vector3(0.95, 0.55, 1).normalize().multiplyScalar(r * 4.3));
    this.camera.lookAt(mid);
    this.take(o, 220, 150);
    const url = this.canvas.toDataURL('image/png');
    this.shots.set(id, url);
    return url;
  }
  /** The whole helicopter from the front. Returns where each wing slot is in the picture, in percent. */
  helicopter(slots: SlotItem[], ups: Record<UpgradeId, number>, chosen: number, low: boolean): { x: number; y: number }[] {
    const all = new THREE.Group();
    const put = (name: string, x = 0, y = 0, z = 0) => {
      const o = model(name);
      o.position.set(x, y, z);
      all.add(o);
      return o;
    };
    put('heli_bare');
    put('rotor', 0, 2.5, 0).rotation.y = 0.5;
    put('tail_rotor', 0.45, 2.3, -8.5);
    put('chin_gun', 0, -1, 3.9);
    for (const n of fittings(ups)) put(n);
    slots.forEach((s, i) => put(PARTS[s], WINGS[slots.length > 2 ? i : i + 1], -0.25, 0.3));
    const lamp = new THREE.PointLight(0xffd062, chosen < 0 ? 0 : 30, 5);
    if (chosen >= 0) lamp.position.set(WINGS[slots.length > 2 ? chosen : chosen + 1], 0.3, 2.6);
    all.add(lamp);
    // On a low screen a flatter picture, so that the wings and their buttons fit together
    this.camera.fov = low ? 13 : 16.5;
    this.camera.position.set(0, 3.4, 17);
    this.camera.lookAt(0, low ? 0.1 : 0.45, 0);
    this.take(all, 1200, low ? 215 : 330);
    return slots.map((_, i) => {
      const p = new THREE.Vector3(WINGS[slots.length > 2 ? i : i + 1], -0.8, 0.9).project(this.camera);
      return { x: (p.x + 1) * 50, y: (1 - p.y) * 50 };
    });
  }
}
let booth: Booth | null = null;
/** Made when the page is first opened. Null where there is no second picture to be had. */
export function studio(): Booth | null {
  try {
    return (booth ??= new Booth());
  } catch {
    return null;
  }
}
