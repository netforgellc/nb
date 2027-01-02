// Letters and little slates, drawn on clear boards that hang a little in front of things.
import * as THREE from 'three';
import { drawn } from './shop';

export function board(w: number, h: number, px: number, paint: (c: CanvasRenderingContext2D, w: number, h: number) => void): THREE.Mesh {
  const map = drawn(Math.round(w * px), Math.round(h * px), (c) => paint(c, w * px, h * px));
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
}
