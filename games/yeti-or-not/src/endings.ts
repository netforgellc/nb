// What the yeti does once he has caught you. One of these at random; all silly, none of them hurt.
import * as THREE from 'three';
import { makeSkier, model, type Skier, type Wear, type Yeti } from './models';
import { Ragdoll, type Ground } from './ragdoll';
import type { Clip } from './sound';

export const ENDINGS = {
  eaten: { long: 5.6, words: 'Burp.', at: 4.1 },
  thrown: { long: 4.6, words: '“And stay off my mountain!”', at: 2.5 },
  snowball: { long: 4.6, words: 'Special delivery!', at: 2 },
  teddy: { long: 5, words: 'He’s keeping you.', at: 1.6 },
  skis: { long: 5.4, words: '“This is YOUR fault.”', at: 3.1 },
} as const;
export type EndingName = keyof typeof ENDINGS;

export interface Stage {
  scene: THREE.Scene;
  ground: Ground;
  yeti: Yeti;
  skier: Skier;
  wear: Wear;
  /** Where he stands, across and down the slope. */
  x: number;
  y: number;
  burst(x: number, y: number, up: number, n: number, power: number): void;
  play(clip: Clip | 'thump', loud?: number, pitch?: number): void;
}

const span = (t: number, from: number, to: number) => Math.min(1, Math.max(0, (t - from) / (to - from)));
const soft = (k: number) => k * k * (3 - 2 * k);
const mixTo = (a: number, b: number, k: number) => a + (b - a) * k;

export class Ending {
  time = 0;
  /** Where the camera should look, across and down the slope. */
  focus = new THREE.Vector2();
  private from = new THREE.Vector3();
  private extra: THREE.Object3D[] = [];
  private fall: Ragdoll | null = null;
  private past = new Set<string>();
  private size: number;

  constructor(
    readonly name: EndingName,
    private s: Stage,
  ) {
    this.from.copy(s.skier.root.position);
    this.size = s.yeti.root.scale.x / 1.15;
    this.focus.set(s.x, s.y);
    const { root, body, top, head, legs, arms } = s.skier;
    root.visible = true;
    root.rotation.set(0, 0, 0);
    body.rotation.set(0, 0, 0);
    top.rotation.set(0, 0, 0);
    head.rotation.set(0, 0, 0);
    head.position.set(0, 0.5, 0.05);
    legs.forEach((l, i) => {
      l.thigh.rotation.set(-0.5, 0, 0);
      l.shin.rotation.set(0.6, 0, 0);
      l.ski.visible = name !== 'skis';
      l.ski.position.set((i ? 1 : -1) * 0.18, -0.92, 0.1);
      l.ski.rotation.set(0, 0, 0);
    });
    arms.forEach((a) => a.rotation.set(0, 0, 0));
  }

  get over(): boolean {
    return this.time >= ENDINGS[this.name].long;
  }

  dispose(): void {
    for (const o of this.extra) this.s.scene.remove(o);
  }

  /** True once, when the time passes `at`. */
  private cue(at: number, name = String(at)): boolean {
    if (this.time < at || this.past.has(name)) return false;
    this.past.add(name);
    return true;
  }
  private add<T extends THREE.Object3D>(o: T): T {
    this.s.scene.add(o);
    this.extra.push(o);
    return o;
  }
  private floor(x: number, y: number): number {
    return this.s.ground.height(x, y);
  }

  step(dt: number): void {
    this.time += dt;
    const { yeti, skier } = this.s;
    // Starting point for every frame; each ending changes what it needs.
    yeti.root.position.set(this.s.x, this.floor(this.s.x, this.s.y), this.s.y);
    yeti.root.rotation.set(0, 0, 0);
    yeti.arms.forEach((a) => a.rotation.set(0, 0, 0));
    yeti.legs.forEach((l) => l.rotation.set(0, 0, 0));
    yeti.head.rotation.set(0, 0, 0);
    yeti.jaw.rotation.x = 0.08;
    if (!this.fall) this.kick(skier, this.time);
    this[this.name](this.time, dt);
  }

  /** Arms and legs going in all directions. */
  private kick(k: Skier, t: number, much = 1): void {
    k.arms.forEach((a, i) => (a.rotation.x = Math.sin(t * 17 + i * 2.4) * 0.8 * much));
    k.legs.forEach((l, i) => {
      l.thigh.rotation.x = -0.5 + Math.sin(t * 15 + i * Math.PI) * 0.6 * much;
      l.ski.rotation.x = Math.sin(t * 15 + i * Math.PI) * 0.45 * much;
    });
    k.head.rotation.y = Math.sin(t * 11) * 0.4 * much;
  }
  /** Moves the player from where they were caught. */
  private carry(x: number, up: number, z: number, k: number): void {
    const f = this.floor(this.s.x, this.s.y);
    this.s.skier.root.position.lerpVectors(this.from, new THREE.Vector3(this.s.x + x, f + up, this.s.y + z), soft(k));
  }

  private eaten(t: number): void {
    const { yeti, skier } = this.s;
    const z = this.size;
    const lift = span(t, 0, 0.8);
    const gulp = span(t, 1.1, 1.6);
    skier.root.visible = t < 1.6;
    skier.body.rotation.x = soft(lift) * Math.PI;
    skier.root.scale.setScalar(1.25 * (1 - gulp * 0.75));
    this.carry(0, mixTo(6.2, 3.1, gulp ** 2) * z, 0.75 * z, lift);
    yeti.head.rotation.x = -0.75 * lift * (1 - span(t, 1.7, 2));
    yeti.jaw.rotation.x = t < 1.65 ? 0.95 * lift : t < 2.9 ? Math.abs(Math.sin((t - 1.65) * 10)) * 0.5 : t > 4 && t < 4.7 ? 0.75 : 0.1;
    const hold = 1 - span(t, 1.6, 2);
    yeti.arms.forEach((a, i) => (a.rotation.z = (i ? 1 : -1) * 0.45 * lift * hold));
    for (const at of [1.75, 2.1, 2.45]) if (this.cue(at)) this.s.play('munch', 0.8, 0.8);
    // Picks his teeth with one of the skis
    if (this.cue(2.9)) {
      const ski = this.add(makeSkier(this.s.wear.who, this.s.wear).legs[0].ski);
      ski.scale.setScalar(1.25);
      ski.name = 'pick';
    }
    const pick = this.extra.find((o) => o.name === 'pick');
    if (pick) {
      const k = span(t, 2.9, 3.1);
      const wiggle = Math.sin(t * 22) * 0.12 * (t < 4 ? 1 : 0);
      yeti.arms[1].rotation.set(0.5 * k, 0, 1.0 * k);
      yeti.head.rotation.z = -0.15 * k;
      pick.position.set(this.s.x + (0.85 + wiggle) * z, yeti.root.position.y + 2.95 * z, this.s.y + 1.25 * z);
      pick.rotation.set(0, -Math.PI / 2 + 0.25, 0.25 + wiggle, 'YXZ');
      pick.visible = t < 4;
    }
    if (this.cue(4)) {
      this.s.play('burp', 1, 0.7);
      this.add(model('beanie')).name = 'hat';
    }
    const hat = this.extra.find((o) => o.name === 'hat');
    if (hat) {
      const k = Math.min(1, (t - 4) / 0.85);
      const y = this.s.y + (1 + k * 3) * z;
      hat.position.set(this.s.x + k * 0.8, Math.max(this.floor(this.s.x, y) + 0.1, mixTo(yeti.root.position.y + 2.8 * z, this.floor(this.s.x, y) + 0.1, k * k) + Math.sin(k * Math.PI) * 1.3), y);
      hat.rotation.set(k * 6.28, 0, k < 1 ? k * 4 : 0.25);
      if (this.cue(4.85)) this.s.burst(hat.position.x, y, 0, 10, 2);
    }
  }

  private thrown(t: number, dt: number): void {
    const { yeti, skier } = this.s;
    const z = this.size;
    const lift = span(t, 0, 0.6);
    const spin = span(t, 0.6, 1.7);
    yeti.root.rotation.y = -(spin ** 2) * Math.PI * 4;
    yeti.arms.forEach((a, i) => (a.rotation.z = (i ? 1 : -1) * 0.35 * lift * (1 - span(t, 1.7, 2))));
    yeti.jaw.rotation.x = t > 0.6 && t < 2 ? 0.7 : 0.15;
    if (t < 1.7) {
      this.carry(0, 5.2 * z, 0.2, lift);
      skier.root.rotation.y = yeti.root.rotation.y;
      skier.body.rotation.x = soft(lift) * 1.5;
    }
    if (this.cue(1.7)) {
      this.s.play('roar_1', 0.8, 0.9);
      this.fall = new Ragdoll(skier, new THREE.Vector3(5, 13, 25), this.s.ground);
    }
    if (this.fall) {
      this.fall.step(dt);
      this.fall.pose();
      for (const k of this.fall.knocks.splice(0).slice(0, 4)) {
        this.s.burst(k.x, k.y, 0, 12, 4);
        if (this.cue(0, 'landed')) this.s.play('thump', 0.7);
      }
      // Dusts off his hands, then waves goodbye
      const dust = t < 3;
      const w = Math.sin(t * 13) * 0.25;
      yeti.arms[0].rotation.set(dust ? 0.75 : 0, 0, dust ? -1.15 - w : 1.4);
      yeti.arms[1].rotation.set(dust ? 0.75 : 0, 0, dust ? 1.15 - w : -0.1 + w * 1.6);
      this.focus.y = this.s.y + 6 * soft(span(t, 1.7, 2.6));
    }
  }

  private snowball(t: number, dt: number): void {
    const { yeti, skier } = this.s;
    const z = this.size;
    if (this.cue(0, 'ball')) {
      const ball = this.add(new THREE.Group());
      const snow = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), new THREE.MeshLambertMaterial({ color: 0xf4f7ff }));
      snow.castShadow = true;
      ball.add(snow);
    }
    const ball = this.extra[0];
    const grow = soft(span(t, 0.2, 1.5));
    const r = mixTo(0.3, 1.35, grow);
    ball.children[0].scale.setScalar(r);
    const away = Math.max(0, t - 1.95);
    const roll = away * 4 + away * away * 4;
    const y = this.s.y + 2.5 * z + roll;
    ball.position.set(this.s.x + away * 0.6, this.floor(this.s.x, y) + r * 0.9, y);
    ball.rotation.x = roll / r;
    // Head out of the top, skis out of the bottom
    if (t < 0.3) this.carry(0, 0.2, 2.5 * z, t / 0.3);
    else if (skier.root.parent !== ball) {
      ball.add(skier.root);
      skier.root.position.set(0, -1.35, 0);
    }
    skier.root.rotation.y = Math.sin(t * 9) * 0.2;
    if (t < 1.6) {
      const pat = Math.sin(t * 16);
      yeti.root.rotation.x = 0.28;
      yeti.arms.forEach((a, i) => a.rotation.set(1.15 + pat * (i ? 0.3 : -0.3), 0, (i ? 1 : -1) * 0.75));
      if (Math.random() < dt * 14) this.s.burst(this.s.x + (Math.random() - 0.5) * 2, this.s.y + 2.5, 1, 4, 2);
    } else {
      const kick = Math.sin(span(t, 1.6, 2.3) * Math.PI);
      yeti.legs[1].rotation.x = t < 1.85 ? 0.7 * span(t, 1.6, 1.85) : -1.3 * kick;
      yeti.arms.forEach((a, i) => (a.rotation.z = t > 2.6 ? Math.sin(t * 12) * 0.2 * (i ? 1 : -1) : 0));
      yeti.root.position.y += t > 2.6 ? Math.abs(Math.sin(t * 9)) * 0.35 : 0;
      yeti.jaw.rotation.x = t > 2.4 ? 0.5 : 0.1;
    }
    if (this.cue(1.95)) {
      this.s.play('thump', 1);
      this.s.play('grumble', 0.8, 0.8);
      this.s.burst(ball.position.x, ball.position.z, 1, 20, 5);
    }
    this.focus.y = this.s.y + Math.min(9, roll * 0.55);
  }

  private teddy(t: number): void {
    const { yeti, skier } = this.s;
    const turn = soft(span(t, 1.2, 1.9));
    const walk = Math.max(0, t - 1.9);
    const y = this.s.y - walk * 2.3;
    const step = walk * 7;
    yeti.root.position.set(this.s.x, this.floor(this.s.x, y) + (walk ? Math.abs(Math.sin(step)) * 0.22 : 0), y);
    yeti.root.rotation.set(0, turn * Math.PI, walk ? Math.sin(step) * 0.08 : Math.sin(t * 5) * 0.12 * span(t, 0.7, 1));
    yeti.legs.forEach((l, i) => (l.rotation.x = walk ? Math.sin(step + i * Math.PI) * 0.6 : 0));
    // Tucked under one arm, face forwards
    yeti.arms[1].rotation.set(0.25, 0, -1.9 * span(t, 0, 0.6));
    yeti.arms[0].rotation.set(0.9, 0, t < 1.9 ? -1.5 + Math.sin(t * 14) * 0.2 : -2);
    yeti.head.rotation.z = -0.3 * span(t, 0.5, 0.9) * (1 - turn);
    yeti.root.updateMatrixWorld(true);
    const under = yeti.root.localToWorld(new THREE.Vector3(1.25, 1.55, -0.15));
    const k = soft(span(t, 0, 0.6));
    skier.root.position.lerpVectors(this.from, under.setY(under.y - 0.95 * 1.25), k);
    // Lying across him, so that head and skis stick out at the sides
    skier.root.rotation.y = yeti.root.rotation.y + k * 1.25;
    skier.body.rotation.x = k * 1.45;
    skier.head.rotation.x = -0.9 * k;
    this.kick(skier, t * 0.5, 0.5);
    if (this.cue(0.8)) this.s.play('grumble', 0.8, 1.15);
    this.focus.y = this.s.y - Math.min(4, walk * 1.4);
  }

  private skis(t: number): void {
    const { yeti, skier } = this.s;
    // The player sits where they landed and shakes their head.
    const side = this.from.x < this.s.x ? -1 : 1;
    this.carry(side * 2.7, -0.55, 1.2, span(t, 0, 0.5));
    skier.root.rotation.y = -side * 0.7;
    skier.arms.forEach((a, i) => a.rotation.set(0.5, 0, (i ? 1 : -1) * 0.5));
    skier.legs.forEach((l) => {
      l.thigh.rotation.x = -1.45;
      l.shin.rotation.x = 0.25;
    });
    skier.head.rotation.y = Math.sin(t * 6) * (t > 2.6 ? 0.45 : 0.1);
    if (this.cue(0.1))
      for (const i of [0, 1]) {
        const ski = this.add(makeSkier(this.s.wear.who, this.s.wear).legs[i].ski);
        ski.scale.setScalar(1.9);
      }
    const go = Math.max(0, Math.min(t, 2.5) - 0.8);
    const y = this.s.y + go * go * 2.1;
    const fall = span(t, 2.3, 2.75);
    const shaky = span(t, 0.8, 2.3) * (1 - fall);
    const down = soft(fall);
    yeti.root.position.set(this.s.x, this.floor(this.s.x, y) + 0.12 + Math.sin(fall * Math.PI) * 1.1 + down * 0.55, y);
    yeti.root.rotation.set(-1.35 * down, down * 0.5, Math.sin(t * 13) * 0.3 * shaky);
    yeti.arms.forEach((a, i) => a.rotation.set(Math.sin(t * 15 + i * 2) * 0.9 * shaky, 0, (i ? -1 : 1) * 0.9 * shaky));
    yeti.legs.forEach((l, i) => l.rotation.set(Math.sin(t * 9 + i * Math.PI) * 0.3 * shaky - down * 0.35, 0, (i ? 1 : -1) * 0.65 * down));
    if (t > 3) {
      // Lifts his head and points
      yeti.head.rotation.x = 0.75;
      yeti.head.rotation.y = side * 0.5;
      const arm = yeti.arms[side > 0 ? 1 : 0];
      arm.rotation.set(1.1 + Math.sin(t * 11) * 0.18, 0, -side * 1.2);
      yeti.jaw.rotation.x = Math.abs(Math.sin(t * 9)) * 0.5;
    }
    yeti.root.updateMatrixWorld(true);
    this.extra.forEach((ski, i) => {
      const foot = yeti.legs[i].localToWorld(new THREE.Vector3(0, -1.08, 0.15));
      ski.position.copy(foot);
      yeti.legs[i].getWorldQuaternion(ski.quaternion);
    });
    if (this.cue(0.5)) this.s.play('grumble', 0.7, 1.2);
    if (this.cue(2.72)) {
      this.s.play('thump', 1);
      this.s.burst(this.s.x, y, 0, 45, 6);
    }
    if (this.cue(3.1)) this.s.play('roar_2', 0.7, 1);
    this.focus.set(this.s.x + side * 0.9, mixTo(this.s.y, y, 0.6));
  }
}
