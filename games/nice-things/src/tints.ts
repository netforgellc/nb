// The colors china is painted in. A piece's tint is its place in this list.
import * as THREE from 'three';

export const TINTS = [0x2f6fd6, 0x2f6fd6, 0xff86a4, 0x58c9a2, 0xffc736, 0xe64a3e, 0x8f5fd0, 0x1f3f8f, 0xff9a4d, /* The grocery store: melon outside and in, orange, milk, jam, soda, egg yolk. */ 0x3f8f3c, 0xf0524f, 0xff8a1f, 0xfffaf0, 0xb0174a, 0x6b2c17, 0xffc02e].map((c) => new THREE.Color(c));
