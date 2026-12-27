import * as THREE from 'three';
import { CASE, caseSpot } from './row.js';

// The carry case on the desk. It opens like a book, to the left, and both halves hold cartridges.
// The open case lies with its hinge at x = 0. `lid` is the left half; turning it shuts the case.

/** Cartridges in here are a little smaller than the ones on the rack. */
export const SCALE = 0.8;
const COLUMNS = CASE.ACROSS / 2, // in each half
  ROWS = CASE.ROWS,
  PITCH = 0.98, // from one row to the next
  LEAN = 1.42, // how far the cartridges lean back, so their labels face up
  W = 3.3,
  D = 4.35,
  H = 0.42; // height of one half
/** Size when open. */
export const SIZE = { W: W * 2 + 0.1, D };

export function makeCase({ mat, add, box, rr, canvasTex, art }) {
  const group = new THREE.Group(),
    base = new THREE.Group(),
    lid = new THREE.Group(),
    turn = new THREE.Group();
  turn.position.y = H + 0.012;
  lid.position.y = -H - 0.012;
  turn.add(lid);
  group.add(base, turn);
  // Cartridges are only drawn while the case is open
  const held = [new THREE.Group(), new THREE.Group()];
  lid.add(held[0]);
  base.add(held[1]);

  const gray = mat('#aaa290', 0.5),
    trim = mat('#363b34', 0.6),
    felt = mat('#23272a', 1),
    metal = mat('#a9a79c', 0.35, 0.8);

  // ---------- the two halves ----------
  // Molded plastic: the edge is swept around a rounded rectangle, following a list of [inset, height]
  const CORNER = 0.44;
  const outline = (inset) =>
    rr(new THREE.Shape(), -W / 2 + inset, -D / 2 + inset, W - inset * 2, D - inset * 2, Math.max(0.02, CORNER - inset));
  const molded = (profile) => {
    const pos = [],
      index = [],
      N = 12, // steps around each corner
      ring = 4 * (N + 1);
    for (const [inset, y] of profile)
      for (let q = 0; q < 4; q++)
        for (let k = 0; k <= N; k++) {
          const a = ((q + k / N) * Math.PI) / 2,
            r = Math.max(0.02, CORNER - inset),
            sx = q === 0 || q === 3 ? 1 : -1,
            sz = q < 2 ? 1 : -1;
          pos.push(sx * (W / 2 - inset - r) + Math.cos(a) * r, y, sz * (D / 2 - inset - r) + Math.sin(a) * r);
        }
    for (let p = 0; p < profile.length - 1; p++)
      for (let k = 0; k < ring; k++) {
        const a = p * ring + k,
          b = p * ring + ((k + 1) % ring);
        index.push(a, a + ring, b, b, a + ring, b + ring);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  };
  const ROUND = 0.2;
  const curve = Array.from({ length: 9 }, (_, k) => {
    const a = (k / 8) * (Math.PI / 2);
    return [ROUND * (1 - Math.sin(a)), ROUND * (1 - Math.cos(a))];
  });
  const shellGeo = molded([[ROUND + 0.02, 0], ...curve, [0, H - 0.03]]),
    innerGeo = molded([
      [0.1, H - 0.01],
      [0.12, 0.07],
    ]),
    lipGeo = molded([
      [0.012, H - 0.09],
      [-0.03, H - 0.08],
      [-0.035, H - 0.04],
      [-0.03, H - 0.01],
      [0, H],
      [0.1, H],
      [0.11, H - 0.03],
    ]),
    faceGeo = new THREE.ShapeGeometry(outline(ROUND), 12).rotateX(Math.PI / 2),
    feltGeo = new THREE.ShapeGeometry(outline(0.115), 12).rotateX(-Math.PI / 2);
  for (const [half, s] of [
    [base, 1],
    [lid, -1],
  ]) {
    const x = (s * W) / 2 + s * 0.045;
    add(half, shellGeo, gray, x, 0, 0);
    add(half, faceGeo, gray, x, 0, 0);
    add(half, innerGeo, gray, x, 0, 0, false);
    add(half, lipGeo, trim, x, 0, 0);
    add(half, feltGeo, felt, x, 0.075, 0, false);
    // A ledge that each row stands against
    for (let r = 0; r < ROWS; r++) add(half, box(W - (r === ROWS - 1 ? 0.75 : 0.3), 0.1, 0.05, 0.02), trim, x, 0.12, rowZ(r) + 0.09, false);
  }
  // Hinges
  for (const z of [-1.35, 1.35]) {
    const h = add(group, new THREE.CylinderGeometry(0.045, 0.045, 0.7, 12), metal, 0, H, z);
    h.rotation.x = Math.PI / 2;
  }

  // ---------- handle and latches, on the front ----------
  const front = D / 2,
    mid = W / 2 + 0.045;
  const grip = new THREE.CatmullRomCurve3(
    [
      [-0.62, 0],
      [-0.6, 0.24],
      [-0.42, 0.36],
      [0.42, 0.36],
      [0.6, 0.24],
      [0.62, 0],
    ].map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'catmullrom',
    0.3,
  );
  const handle = new THREE.Group();
  handle.position.set(mid, H - 0.14, front + 0.02);
  base.add(handle);
  add(handle, new THREE.TubeGeometry(grip, 50, 0.06, 12), trim);
  const pad = add(handle, new THREE.CapsuleGeometry(0.085, 0.62, 6, 14), trim, 0, 0, 0.36);
  pad.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) add(base, box(0.24, 0.18, 0.12, 0.05), trim, mid + s * 0.62, H - 0.14, front + 0.03);
  // Each latch hangs from the lid and closes over a catch on the base
  const latches = [-1, 1].map((s) => {
    add(base, box(0.28, 0.12, 0.08, 0.02), metal, mid + s * 1.12, H - 0.16, front + 0.03);
    const l = new THREE.Group();
    l.position.set(-mid - s * 1.12, H - 0.16, front + 0.05);
    lid.add(l);
    add(l, box(0.34, 0.34, 0.06, 0.03), metal, 0, 0.12, 0.03);
    add(l, box(0.2, 0.05, 0.05, 0.02), trim, 0, 0.23, 0.07);
    return l;
  });

  // ---------- stickers on the lid ----------
  // Drawn flat, then laid on the outside of the lid. x and z are as you see them on the shut case.
  const sticker = (w, d, x, z, turned, draw) => {
    const px = 260,
      t = canvasTex(Math.round(w * px), Math.round(d * px), draw);
    t.anisotropy = 8;
    const p = add(
      lid,
      new THREE.PlaneGeometry(w, d),
      mat('#ffffff', 0.55, 0, { map: t, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }),
      -mid - x,
      -0.006 - Math.abs(turned) * 0.004,
      z,
      false,
    );
    // Face down in the open lid, so it faces up on the shut case
    p.rotation.x = Math.PI / 2;
    p.rotateZ(Math.PI + turned);
  };
  const cut = (c, w, h, r, fill) => {
    c.fillStyle = fill;
    c.beginPath();
    rr(c, 3, 3, w - 6, h - 6, r);
    c.fill();
  };
  const picture = (slug, sx, sy, sw, sh) => (c, w, h) => {
    cut(c, w, h, 40, '#f6f1e2');
    c.save();
    c.beginPath();
    rr(c, 15, 15, w - 30, h - 30, 28);
    c.clip();
    const i = art[slug];
    if (i) c.drawImage(i, sx * i.width, sy * i.height, sw * i.width, sh * i.height, 15, 15, w - 30, h - 30);
    c.restore();
    worn(c, w, h, slug.length);
  };
  // Scuffs along the edges and a few scratches, always in the same places
  const worn = (c, w, h, seed) => {
    let n = seed * 7919;
    const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
    c.globalCompositeOperation = 'destination-out';
    for (let k = 0; k < 26; k++) {
      const a = rnd() * Math.PI * 2,
        q = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
      c.beginPath();
      c.arc(w / 2 + ((Math.cos(a) / q) * w) / 2, h / 2 + ((Math.sin(a) / q) * h) / 2, 3 + rnd() * 9, 0, 7);
      c.fill();
    }
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = 'rgba(255,255,255,.35)';
    c.lineWidth = 1.5;
    for (let k = 0; k < 5; k++) {
      const x = rnd() * w,
        y = rnd() * h;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + 30 + rnd() * 50, y + rnd() * 24 - 12);
      c.stroke();
    }
  };
  sticker(1.1, 1.1, -0.78, -1.3, 0.1, (c, w, h) => {
    c.fillStyle = '#f6f1e2';
    c.beginPath();
    c.arc(w / 2, h / 2, w / 2 - 3, 0, 7);
    c.fill();
    c.fillStyle = '#c5361f';
    c.beginPath();
    c.arc(w / 2, h / 2, w / 2 - 17, 0, 7);
    c.fill();
    c.fillStyle = '#ffe03a';
    c.font = '900 140px Archivo';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('NB', w / 2, h / 2 + 8);
  });
  sticker(1.7, 0.62, 0.05, 1.3, -0.04, (c, w, h) => {
    // A strip of masking tape, written on with a marker
    c.fillStyle = '#ead9a8';
    c.beginPath();
    c.moveTo(4, 8);
    c.lineTo(w - 6, 3);
    for (let k = 0; k <= 8; k++) c.lineTo(w - (k % 2 ? 3 : 13), 3 + (k * (h - 10)) / 8);
    for (let k = 8; k >= 0; k--) c.lineTo(k % 2 ? 3 : 13, 6 + (k * (h - 10)) / 8);
    c.fill();
    c.strokeStyle = '#22252a';
    c.lineWidth = 13;
    c.lineCap = c.lineJoin = 'round';
    // GAMES, stroke by stroke, because the page has no handwritten font
    const letters = [
      [[[0.8, 0.12], [0.3, 0.03], [0.02, 0.5], [0.28, 0.97], [0.8, 0.85], [0.82, 0.55], [0.48, 0.56]]],
      [[[0, 1], [0.42, 0], [0.85, 0.97]], [[0.18, 0.66], [0.72, 0.6]]],
      [[[0, 1], [0.12, 0.04], [0.45, 0.6], [0.8, 0], [0.92, 1]]],
      [[[0.75, 0.02], [0.08, 0.06], [0.06, 0.96], [0.78, 0.92]], [[0.08, 0.5], [0.62, 0.46]]],
      [[[0.78, 0.12], [0.35, 0], [0.08, 0.25], [0.7, 0.62], [0.55, 0.97], [0, 0.88]]],
    ];
    letters.forEach((strokes, k) => {
      for (const s of strokes) {
        c.beginPath();
        s.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](46 + k * 74 + x * 56, 36 + (k % 2) * 5 + y * 84));
        c.stroke();
      }
    });
  });
  sticker(1.35, 0.98, 0.65, -1.27, -0.13, picture('yeti-or-not', 0.02, 0.05, 0.9, 0.95));
  sticker(1.25, 0.92, -0.74, 0.1, -0.08, picture('skyburst', 0.12, 0.02, 0.76, 0.95));
  sticker(1.28, 0.86, 0.72, 0.1, 0.09, picture('hot-diggity-dog', 0.02, 0.14, 0.9, 0.78));

  // ---------- the cartridges ----------
  function rowZ(r) {
    return -D / 2 + 0.2 + (r + 1) * PITCH;
  }
  /** Lay a cartridge in its place. Newest at the top left, reading across both halves. */
  function hold(cart, i) {
    const { column, row } = caseSpot(i),
      left = column < COLUMNS,
      x = ((column % COLUMNS) - (COLUMNS - 1) / 2) * 0.98;
    cart.scale.setScalar(SCALE);
    cart.position.set(x + (left ? -mid : mid), 0.16, rowZ(row));
    cart.rotation.x = -LEAN;
    cart.userData.rest = cart.position.clone();
    held[left ? 0 : 1].add(cart);
  }
  /** Raise a cartridge out of its place a little. k runs from 0 to 1. */
  function raise(cart, k) {
    const { rest } = cart.userData;
    cart.userData.up = k;
    cart.position.set(rest.x, rest.y + k * 0.2, rest.z + k * 0.1);
    cart.rotation.x = -LEAN + k * 0.3;
  }
  /** 0 is shut, 1 is open flat. */
  function open(k) {
    turn.rotation.z = -Math.PI * (1 - k);
    for (const h of held) h.visible = k > 0.001;
  }
  /** 0 is latched, 1 is popped open. */
  function pop(k) {
    for (const l of latches) l.rotation.x = k * 0.75;
  }
  open(0);
  return { group, hold, raise, open, pop, middle: new THREE.Vector3(mid, 0.3, 0) };
}
