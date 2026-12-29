"""Builds the Glitch Harvest models in Blender and exports them as one file.

    blender -b --factory-startup --python models.py -- <output folder>

Writes models.glb. Run it in a background Blender, never in an open session: it starts by emptying the scene.

Blender's axes: z is up. Characters face +x. The front of a hopper is -y, which is towards the camera in the game.
Colors are baked into the corners of each shape together with soft shadows, so no textures are needed.
Materials are only names (toy, metal, matt, glow, paint). src/models.ts decides how each looks. What is `paint` is white
here, and gets the color that the player chose.
pack() comes from Yeti or Not's tools/models.py.
"""
import json
import math
import os
import random
import struct
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

OUT = sys.argv[sys.argv.index("--") + 1]
os.makedirs(OUT, exist_ok=True)
if not bpy.app.background:
    raise SystemExit("Run this with blender -b. It empties the scene.")
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
TAU = math.tau
MATS = ["toy", "metal", "matt", "glow", "paint"]
for n in MATS:
    bpy.data.materials.new(n)


def lin(h):
    v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v]


class Model:
    """Collects shapes, then becomes one Blender object. Its origin is the joint it turns around."""

    all = {}

    def __init__(self, name, shade=0.6, reach=0.5):
        self.name, self.shade, self.reach = name, shade, reach
        self.v, self.f, self.c, self.m, self.s = [], [], [], [], []
        Model.all[name] = self

    def bm(self, bm, col, mat, at, rot, smooth=True, scale=(1, 1, 1), paint=None):
        """Adds a bmesh. `paint` may give each corner its own color from its place in the shape."""
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.verts.index_update()
        t = Matrix.Translation(at) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4() @ Matrix.Diagonal((*scale, 1))
        n = len(self.v)
        base = lin(col)
        for v in bm.verts:
            self.v.append(t @ v.co)
            self.c.append(lin(paint(v.co)) if paint else base)
        for f in bm.faces:
            self.f.append([n + v.index for v in f.verts])
            self.m.append(MATS.index(mat))
            self.s.append(smooth)
        bm.free()
        return self

    def box(self, size, at=(0, 0, 0), col="808080", mat="toy", rot=(0, 0, 0), edge=0.08, seg=3, taper=1.0):
        """A block with rounded edges. `taper` narrows the top."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            k = taper if v.co.z > 0 else 1
            v.co = Vector((v.co.x * size[0] * k, v.co.y * size[1] * k, v.co.z * size[2]))
        e = min(edge, min(size) * 0.48)
        if e > 0.004:
            bmesh.ops.bevel(bm, geom=bm.edges[:], offset=e, segments=seg, profile=0.5, affect="EDGES")
        return self.bm(bm, col, mat, at, rot)

    def lathe(self, profile, at=(0, 0, 0), col="808080", mat="toy", rot=(0, 0, 0), n=20, scale=(1, 1, 1), paint=None, wave=None):
        """Spins (radius, height) pairs round z. `wave(angle, height)` scales the radius."""
        bm = bmesh.new()
        rings = []
        for r, z in profile:
            if r < 1e-4:
                rings.append([bm.verts.new((0, 0, z))])
            else:
                rings.append([bm.verts.new((math.cos(i / n * TAU) * r * (wave(i / n * TAU, z) if wave else 1), math.sin(i / n * TAU) * r * (wave(i / n * TAU, z) if wave else 1), z)) for i in range(n)])
        for a, b in zip(rings, rings[1:]):
            for i in range(n):
                j = (i + 1) % n
                q = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
                q = [v for k, v in enumerate(q) if v not in q[:k]]
                if len(q) > 2:
                    bm.faces.new(q)
        return self.bm(bm, col, mat, at, rot, True, scale, paint)

    def ball(self, r, at=(0, 0, 0), col="808080", mat="toy", scale=(1, 1, 1), rot=(0, 0, 0), n=16, paint=None):
        m = max(4, n // 2)
        return self.lathe([(math.sin(k / m * math.pi) * r, -math.cos(k / m * math.pi) * r) for k in range(m + 1)], at, col, mat, rot, n, scale, paint)

    def tube(self, pts, r, col, mat="toy", n=8, end=None):
        """A round bar along points, narrowing to `end`."""
        pts = [Vector(p) for p in pts]
        bm = bmesh.new()
        side = (pts[1] - pts[0]).cross(Vector((0.31, 0.17, 0.9))).normalized()
        rings = []
        for k, p in enumerate(pts):
            t = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
            side = (side - t * side.dot(t)).normalized()
            other = t.cross(side)
            q = r + ((r if end is None else end) - r) * k / (len(pts) - 1)
            rings.append([bm.verts.new(p + (side * math.cos(i / n * TAU) + other * math.sin(i / n * TAU)) * q) for i in range(n)])
        for a, b in zip(rings, rings[1:]):
            for i in range(n):
                bm.faces.new([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]])
        bm.faces.new(rings[0])
        bm.faces.new(rings[-1])
        return self.bm(bm, col, mat, (0, 0, 0), (0, 0, 0))

    def leaf(self, long, wide, at, rot, col, bend=0.3, mat="toy"):
        """A pointed leaf along +x, curving down, with a little thickness."""
        bm = bmesh.new()
        rows = []
        for k in range(6):
            t = k / 5
            w = wide * math.sin(math.pi * min(1, t * 0.92 + 0.08)) ** 0.8 if k < 5 else 0.004
            z = -bend * t * t * long
            rows.append([bm.verts.new((t * long, -w, z + 0.012)), bm.verts.new((t * long, 0, z + 0.035)), bm.verts.new((t * long, w, z + 0.012)), bm.verts.new((t * long, 0, z - 0.012))])
        for a, b in zip(rows, rows[1:]):
            for i in range(4):
                bm.faces.new([a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]])
        bm.faces.new(rows[0])
        bm.faces.new(rows[-1])
        return self.bm(bm, col, mat, at, rot)

    def shadows(self):
        """Darkens corners by how much of the space around each point is blocked."""
        if not self.shade:
            return
        tree = BVHTree.FromPolygons(self.v, self.f)
        n = [Vector() for _ in self.v]
        for f in self.f:
            a = (self.v[f[1]] - self.v[f[0]]).cross(self.v[f[-1]] - self.v[f[0]])
            for i in f:
                n[i] += a
        dirs = []
        for i in range(24):
            z = math.sqrt((i + 0.5) / 24)
            a = i * 2.39996
            dirs.append(Vector((math.cos(a) * math.sqrt(1 - z * z), math.sin(a) * math.sqrt(1 - z * z), z)))
        glow = {i for f, m in zip(self.f, self.m) if MATS[m] == "glow" for i in f}
        for i, p in enumerate(self.v):
            if i in glow or n[i].length < 1e-9:
                continue
            up = n[i].normalized()
            q = up.to_track_quat("Z", "Y")
            hit = 0
            for d in dirs:
                far = tree.ray_cast(p + up * 0.01, q @ d, self.reach)[3]
                if far is not None:
                    hit += 1 - far / self.reach
            k = 1 - self.shade * min(1, hit / 24 * 1.5)
            self.c[i] = [x * k for x in self.c[i]]

    def make(self):
        self.shadows()
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(self.v, [], self.f)
        used = sorted(set(self.m))
        for u in used:
            me.materials.append(bpy.data.materials[MATS[u]])
        me.polygons.foreach_set("material_index", [used.index(m) for m in self.m])
        me.polygons.foreach_set("use_smooth", self.s)
        a = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        a.data.foreach_set("color", [x for c in self.c for x in (*c, 1)])
        me.color_attributes.active_color = a
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.collection.objects.link(ob)
        # Flat sides stay flat and only the rounded edges catch the light.
        ob.modifiers.new("n", "WEIGHTED_NORMAL").weight = 60
        return ob


YELLOW, CREAM, DARK, RUBBER, STEEL, RED = "ffb01f", "fff1d6", "15171f", "23262f", "aab2bd", "e5262b"
LEAF, LEAF2, STEM, GOLD = "35b84a", "1f8a3a", "7a4a26", "ffc02a"

# ---------- the robot, in parts that can be swapped: body, head, basket and what is on the antenna ----------
WHITE = "ffffff"


def treads(m):
    for s in (-1, 1):
        # Treads: a rounded loop with ribs, and wheels showing at the side
        m.box((1.42, 0.32, 0.56), (0, s * 0.53, 0.29), RUBBER, "matt", edge=0.25, seg=5)
        for i in range(9):
            for z in (0.565, 0.02):
                m.box((0.07, 0.35, 0.045), (-0.44 + i * 0.11, s * 0.53, z), "3a3f4c", "matt", edge=0.012, seg=1)
        for i in range(-2, 3):
            a = i * 0.55
            for e in (-1, 1):
                m.box((0.045, 0.35, 0.07), (e * (0.45 + 0.265 * math.cos(a)), s * 0.53, 0.29 + 0.265 * math.sin(a)), "3a3f4c", "matt", (0, -e * math.degrees(a), 0), 0.012, 1)
        for x in (-0.43, 0, 0.43):
            m.lathe([(0, 0), (0.16, 0), (0.17, 0.015), (0.15, 0.04), (0.07, 0.045), (0.06, 0.07), (0, 0.075)], (x, s * 0.685, 0.29), CREAM if x else YELLOW, "toy", (-s * 90, 0, 0), 14)
        m.box((0.9, 0.12, 0.1), (0, s * 0.36, 0.62), DARK, "matt", edge=0.03, seg=2)


def torso(m):
    m.box((1.02, 0.74, 0.62), (0.03, 0, 0.84), WHITE, "paint", edge=0.17, seg=5)
    m.box((0.12, 0.5, 0.26), (0.52, 0, 0.8), CREAM, edge=0.05)
    for i in range(3):
        m.box((0.03, 0.34, 0.03), (0.585, 0, 0.73 + i * 0.07), DARK, "matt", edge=0.01, seg=1)
    m.box((0.2, 0.9, 0.14), (0.56, 0, 0.5), DARK, "matt", edge=0.06)
    for s in (-1, 1):
        m.ball(0.055, (0.6, s * 0.31, 0.92), "ff5a3c", "glow", n=10)
        m.lathe([(0, 0), (0.17, 0), (0.19, 0.03), (0.15, 0.08), (0, 0.09)], (0.12, s * 0.36, 0.95), CREAM, "toy", (-s * 90, 0, 0), 14)
    m.lathe([(0.2, 0), (0.22, 0.05), (0.2, 0.1), (0.22, 0.15), (0.19, 0.2)], (0.1, 0, 1.12), DARK, "matt", n=16)


def screen(m):
    """The face plate. It leans back, so the camera above can see it. The game draws the eyes."""
    m.box((0.12, 0.94, 0.56), (0.35, 0, 0.385), CREAM, "toy", (0, -14, 0), 0.055, 3)
    m.box((0.1, 0.84, 0.46), (0.375, 0, 0.392), "0a0d14", "toy", (0, -14, 0), 0.045, 3)


def head(m):
    m.box((0.74, 1.06, 0.68), (0.02, 0, 0.36), WHITE, "paint", edge=0.2, seg=6)
    m.box((0.12, 0.94, 0.56), (0.35, 0, 0.385), CREAM, "toy", (0, -14, 0), 0.055, 3)
    m.box((0.1, 0.84, 0.46), (0.375, 0, 0.392), "0a0d14", "toy", (0, -14, 0), 0.045, 3)
    for s in (-1, 1):
        m.lathe([(0, 0), (0.17, 0), (0.18, 0.04), (0.13, 0.09), (0, 0.1)], (0, s * 0.51, 0.36), DARK, "matt", (-s * 90, 0, 0), 16)
        m.lathe([(0, 0), (0.08, 0), (0.07, 0.03), (0, 0.035)], (0, s * 0.61, 0.36), RED, "toy", (-s * 90, 0, 0), 12)
    m.lathe([(0.09, 0), (0.08, 0.05), (0, 0.055)], (-0.12, 0.24, 0.68), DARK, "matt", n=12)


m = Model("robot_body")
treads(m)
torso(m)
m = Model("robot_head")  # origin at the neck
head(m)
m = Model("antenna", 0)  # on the head
m.tube([(-0.12, 0.24, 0.7), (-0.15, 0.26, 0.9), (-0.2, 0.3, 1.08)], 0.026, STEEL, "metal", 6)
m.ball(0.1, (-0.21, 0.31, 1.15), "ff4a3a", "glow", n=12)

# Toaster: two slices in its head
m = Model("toaster_head")
m.box((0.76, 1.2, 0.8), (-0.1, 0, 0.4), WHITE, "paint", edge=0.24, seg=7)
screen(m)
m.box((0.72, 1.24, 0.1), (-0.08, 0, 0.05), DARK, "matt", edge=0.045)
for x in (-0.28, 0.0):
    m.box((0.17, 0.8, 0.05), (x, 0, 0.79), "0a0b10", "matt", edge=0.02, seg=1)
    m.box((0.1, 0.66, 0.42), (x, 0, 0.86), "b8702e", edge=0.045, seg=3)
    m.box((0.115, 0.52, 0.32), (x, 0, 0.86), "f2c27a", edge=0.04, seg=3)
m.box((0.08, 0.06, 0.4), (-0.12, -0.6, 0.42), DARK, "matt", edge=0.02, seg=1)
m.box((0.2, 0.16, 0.09), (-0.12, -0.67, 0.5), RED, edge=0.04)
m.lathe([(0, 0), (0.12, 0), (0.12, 0.05), (0.09, 0.08), (0, 0.08)], (-0.1, 0.59, 0.36), CREAM, "toy", (-90, 0, 0), 14)

# Lawnmower: a deck on four wheels, an engine and handlebars round the basket
m = Model("mower_body")
m.box((1.55, 1.12, 0.3), (0.05, 0, 0.42), WHITE, "paint", edge=0.13, seg=4)
m.box((1.4, 1.0, 0.14), (0.05, 0, 0.24), DARK, "matt", edge=0.05)
for x, r in ((0.62, 0.24), (-0.52, 0.34)):
    for q in (-1, 1):
        m.lathe([(0, 0), (r * 0.8, 0), (r, 0.04), (r, 0.18), (r * 0.8, 0.22), (0, 0.22)], (x, q * 0.55, r), RUBBER, "matt", (-q * 90, 0, 0), 20)
        m.lathe([(0, 0), (r * 0.6, 0), (r * 0.55, 0.05), (0, 0.06)], (x, q * 0.77, r), CREAM, "toy", (-q * 90, 0, 0), 16)
        for k in range(10):
            a = k / 10 * TAU
            m.box((0.07, 0.22, 0.05), (x + math.cos(a) * r, q * 0.66, r + math.sin(a) * r), "3a3f4c", "matt", (0, 90 - math.degrees(a), 0), 0.012, 1)
m.box((0.8, 0.7, 0.44), (0.04, 0, 0.82), "3a3f4c", "matt", edge=0.08)
for i in range(5):
    m.box((0.84, 0.76, 0.03), (0.04, 0, 0.66 + i * 0.09), STEEL, "metal", edge=0.012, seg=1)
m.lathe([(0.24, 0), (0.26, 0.06), (0.2, 0.18), (0.2, 0.22)], (0.08, 0, 1.03), DARK, "matt", n=18)
m.lathe([(0, 0), (0.08, 0), (0.08, 0.2), (0, 0.2)], (0.48, -0.3, 0.86), STEEL, "metal", (0, 90, 0), 12)
for q in (-1, 1):
    m.tube([(-0.35, q * 0.58, 0.55), (-0.75, q * 0.62, 0.95), (-1.18, q * 0.58, 1.42)], 0.04, STEEL, "metal", 8)
m.tube([(-1.18, -0.6, 1.42), (-1.18, 0.6, 1.42)], 0.045, STEEL, "metal", 8)
for q in (-1, 1):
    m.tube([(-1.18, q * 0.3, 1.42), (-1.18, q * 0.62, 1.42)], 0.07, RED, "toy", 10)
for i in range(16):
    a = i * 2.4
    m.leaf(0.2, 0.03, (0.05 + math.cos(a) * 0.72, math.sin(a) * 0.5, 0.56), (0, -35, i * 70), LEAF if i % 2 else LEAF2, 0.5)

# Snowplow: the usual body behind a big striped blade, and a warning light
m = Model("plow_body")
treads(m)
torso(m)
for k in range(6):
    a = math.radians(-38 + k * 17)
    for i in range(8):
        y = (i - 3.5) * 0.235
        m.box((0.07, 0.237, 0.17), (1.32 - math.cos(a) * 0.42 + abs(i - 3.5) * -0.03, y, 0.38 + math.sin(a) * 0.46), "ffd21f" if (i + (k // 2)) % 2 else "20232c", "toy", (0, -math.degrees(a), 0), 0.015, 1)
m.box((0.1, 1.9, 0.09), (1.0, 0, 0.07), STEEL, "metal", edge=0.03)
for q in (-1, 1):
    m.tube([(0.35, q * 0.34, 0.4), (0.88, q * 0.42, 0.36)], 0.065, STEEL, "metal", 8)
m = Model("plow_head")
head(m)
m.lathe([(0, 0), (0.2, 0), (0.2, 0.06), (0.16, 0.08), (0, 0.08)], (-0.06, -0.12, 0.69), DARK, "matt", n=16)
m.lathe([(0.15, 0), (0.15, 0.16), (0.1, 0.23), (0, 0.25)], (-0.06, -0.12, 0.76), "ff8a1a", "glow", n=16)

# Hot dog cart: stripes, two big wheels, and lunch on its head
m = Model("cart_body")
for i in range(9):
    m.box((1.22, 0.102, 0.66), (0.02, (i - 4) * 0.1, 0.8), "e5262b" if i % 2 == 0 else "fff6e6", edge=0.02 if 0 < i < 8 else 0.045, seg=1)
m.box((1.34, 1.02, 0.1), (0.02, 0, 1.13), WHITE, "paint", edge=0.045)
m.box((1.3, 0.98, 0.12), (0.02, 0, 0.45), WHITE, "paint", edge=0.05)
for q in (-1, 1):
    m.tube([(-0.12 + math.cos(k / 20 * TAU) * 0.38, q * 0.62, 0.42 + math.sin(k / 20 * TAU) * 0.38) for k in range(21)], 0.055, RUBBER, "matt", 8)
    for k in range(4):
        a = k / 4 * math.pi
        m.tube([(-0.12 + math.cos(a) * 0.36, q * 0.62, 0.42 + math.sin(a) * 0.36), (-0.12 - math.cos(a) * 0.36, q * 0.62, 0.42 - math.sin(a) * 0.36)], 0.022, GOLD, "metal", 6)
    m.ball(0.09, (-0.12, q * 0.64, 0.42), GOLD, "metal", n=10)
m.lathe([(0, 0), (0.13, 0), (0.16, 0.04), (0.16, 0.12), (0.13, 0.16), (0, 0.16)], (0.55, 0.08, 0.16), RUBBER, "matt", (90, 0, 0), 14)
m.lathe([(0.2, 0), (0.22, 0.05), (0.2, 0.1)], (0.1, 0, 1.17), DARK, "matt", n=16)
for y, c in ((0.36, "ffc52e"), (0.2, RED)):
    m.lathe([(0, 0), (0.06, 0), (0.06, 0.16), (0.02, 0.21), (0.012, 0.28), (0, 0.28)], (0.52, y, 1.17), c, n=10)
m = Model("cart_head")
head(m)
for q in (-1, 1):
    m.ball(0.2, (-0.06 + q * 0.17, -0.06, 0.8), "efc27a", scale=(0.95, 2.9, 0.85), n=14)
m.ball(0.17, (-0.06, -0.06, 0.92), "e2521c", scale=(0.95, 4.0, 0.95), n=14)
m.tube([(-0.06 + math.sin(k * 1.35) * 0.07, -0.56 + k * 0.077, 1.085 - 0.6 * abs((k - 6.5) / 14) ** 2) for k in range(14)], 0.032, "ffc52e", "toy", 6)

# ---------- baskets, on the back of any body ----------
m = Model("basket_wicker")
WICKER, WICKER2 = "d9924a", "b8703a"
bx, bw, bl = -0.62, 0.92, 0.66
m.box((bl, bw, 0.08), (bx, 0, 0.72), WICKER2, edge=0.03, seg=1)
for k in range(4):
    z, grow = 0.8 + k * 0.105, 1 + k * 0.035
    ring = []
    for i in range(33):
        a = i / 32 * TAU
        c, q = math.cos(a), math.sin(a)
        r = 1 / (abs(c) ** 5 + abs(q) ** 5) ** 0.2 * (1 + 0.018 * (1 if (i // 2 + k) % 2 else -1))
        ring.append((bx + c * r * bl / 2 * grow, q * r * bw / 2 * grow, z))
    m.tube(ring, 0.058, WICKER if k % 2 else WICKER2, "toy", 6)
rim = []
for i in range(33):
    a = i / 32 * TAU
    c, q = math.cos(a), math.sin(a)
    r = 1 / (abs(c) ** 5 + abs(q) ** 5) ** 0.2
    rim.append((bx + c * r * bl / 2 * 1.17, q * r * bw / 2 * 1.17, 1.21))
m.tube(rim, 0.06, "f0b060", "toy", 8)


def loop(kx, ky, z, power=5, n=28):
    out = []
    for i in range(n + 1):
        a = i / n * TAU
        c, q = math.cos(a), math.sin(a)
        r = 1 / (abs(c) ** power + abs(q) ** power) ** (1 / power)
        out.append((bx + c * r * kx, q * r * ky, z))
    return out


m = Model("basket_cart", 0)  # a shopping cart
for k in range(4):
    m.tube(loop(0.3 + k * 0.035, 0.42 + k * 0.045, 0.74 + k * 0.16), 0.022 if k < 3 else 0.036, STEEL, "metal", 6)
low, high = loop(0.3, 0.42, 0.74), loop(0.405, 0.555, 1.22)
for i in range(0, 28, 2):
    m.tube([low[i], high[i]], 0.017, STEEL, "metal", 5)
for i in range(-2, 3):
    m.tube([(bx - 0.29, i * 0.15, 0.74), (bx + 0.29, i * 0.15, 0.74)], 0.017, STEEL, "metal", 5)
for q in (-1, 1):
    m.tube([(bx - 0.36, q * 0.46, 1.2), (bx - 0.56, q * 0.46, 1.36)], 0.03, STEEL, "metal", 6)
m.tube([(bx - 0.56, -0.5, 1.36), (bx - 0.56, 0.5, 1.36)], 0.06, RED, "toy", 10)
m = Model("basket_tophat")
m.lathe([(0, 0), (0.36, 0), (0.4, 0.03), (0.4, 0.44), (0.42, 0.5), (0.62, 0.52), (0.66, 0.56), (0.62, 0.59), (0.4, 0.57), (0.36, 0.5), (0.36, 0.08), (0, 0.08)], (bx, 0, 0.68), "2b2140", n=32, scale=(0.95, 1.05, 1))
m.lathe([(0.405, 0.32), (0.425, 0.33), (0.425, 0.45), (0.405, 0.46)], (bx, 0, 0.68), RED, n=32, scale=(0.95, 1.05, 1))
m = Model("basket_bath")
tub = [(0, 0), (0.25, 0), (0.33, 0.06), (0.4, 0.42), (0.47, 0.46), (0.47, 0.51), (0.41, 0.52), (0.36, 0.46), (0.3, 0.1), (0, 0.07)]
m.lathe(tub, (bx, 0, 0.72), "fdfbf5", n=32, scale=(0.9, 1.32, 1))
for a in (45, 135, 225, 315):
    c, q = math.cos(math.radians(a)), math.sin(math.radians(a))
    m.ball(0.075, (bx + c * 0.27, q * 0.4, 0.72), GOLD, "metal", (1, 1, 1.1), n=10)
m.tube([(bx, -0.62, 1.2), (bx, -0.62, 1.42), (bx, -0.52, 1.5), (bx, -0.42, 1.42)], 0.04, GOLD, "metal", 8)
m.ball(0.13, (bx - 0.02, 0.6, 1.33), "ffd21f", scale=(1.25, 0.95, 0.85), n=12)  # a duck on the rim
m.ball(0.09, (bx + 0.1, 0.6, 1.48), "ffd21f", n=12)
m.leaf(0.09, 0.05, (bx + 0.17, 0.6, 1.46), (0, 0, 0), "ff7a1a", 0.1)
for q in (-1, 1):
    m.ball(0.018, (bx + 0.165, 0.6 + q * 0.045, 1.51), "15171f", n=6)

m = Model("cone", 0.4, 0.4)  # over the antenna. Origin at its foot
m.box((0.46, 0.46, 0.05), (0, 0, 0.025), "ff5a14", edge=0.022, seg=2)
m.lathe([(0.19, 0.04), (0.14, 0.2), (0.1, 0.34), (0.045, 0.54), (0, 0.55)], (0, 0, 0), "ff5a14", n=20)
m.lathe([(0.16, 0.16), (0.145, 0.16 + 0.05), (0.118, 0.3)], (0, 0, 0), "fff6e6", n=20, scale=(1.03, 1.03, 1))
m = Model("pot", 0.5, 0.4)  # a pot of paint for the workbench
m.lathe([(0, 0), (0.34, 0), (0.36, 0.03), (0.34, 0.06), (0.34, 0.58), (0.37, 0.61), (0.37, 0.65), (0.33, 0.65), (0.33, 0.58), (0, 0.58)], (0, 0, 0), STEEL, "metal", n=28)
m.lathe([(0, 0.02), (0.325, 0.02), (0.325, 0), (0, 0)], (0, 0, 0.61), WHITE, "paint", n=28)
m.lathe([(0.342, 0.14), (0.346, 0.14), (0.346, 0.46), (0.342, 0.46)], (0, 0, 0), WHITE, "paint", n=28)
for a, long in ((-70, 0.2), (-95, 0.12), (-50, 0.1)):
    c, q = math.cos(math.radians(a)), math.sin(math.radians(a))
    m.tube([(c * 0.37, q * 0.37, 0.64), (c * 0.375, q * 0.375, 0.6), (c * 0.36, q * 0.36, 0.6 - long)], 0.035, WHITE, "paint", 6, 0.045)

m = Model("robot_arm")  # origin at the shoulder, hanging to its left side (+y) and reaching forwards
m.ball(0.13, (0, 0.05, 0), DARK, "matt", n=12)
m.tube([(0, 0.06, 0), (0.1, 0.12, -0.12), (0.22, 0.15, -0.22)], 0.075, STEEL, "metal", 8)
m.ball(0.1, (0.23, 0.15, -0.23), DARK, "matt", n=10)
m.tube([(0.23, 0.15, -0.23), (0.42, 0.12, -0.2)], 0.075, WHITE, "paint", 8, 0.1)
m.lathe([(0.1, 0), (0.13, 0.03), (0.13, 0.08), (0.08, 0.1), (0, 0.1)], (0.42, 0.12, -0.2), CREAM, "toy", (0, 80, 0), 12)
for a in (-35, 85, 205):
    q = math.radians(a)
    y0, z0 = math.cos(q) * 0.085, math.sin(q) * 0.085
    m.tube([(0.5, 0.12 + y0, -0.19 + z0), (0.6, 0.12 + y0 * 1.5, -0.18 + z0 * 1.5), (0.7, 0.12 + y0 * 0.7, -0.17 + z0 * 0.7)], 0.04, DARK, "matt", 6, 0.03)

# ---------- fruit: the origin is where it touches the board ----------
def stalk(m, z, long=0.16, lean=0.06, r=0.028):
    m.tube([(0, 0, z), (lean * 0.4, 0, z + long * 0.5), (lean, 0, z + long)], r, STEM, "matt", 6, r * 1.3)

m = Model("cherry", 0.4, 0.3)
for s, x, y in ((-1, -0.2, 0.03), (1, 0.21, -0.05)):
    m.lathe([(0, 0), (0.12, 0.015), (0.21, 0.09), (0.245, 0.22), (0.22, 0.34), (0.13, 0.42), (0.05, 0.415), (0, 0.39)], (x, y, 0), "e0102e", n=16)
    m.tube([(x, y, 0.39), (x * 0.75, y, 0.62), (0.03, 0.02, 0.86)], 0.022, "5d8a2a", "toy", 6)
m.leaf(0.34, 0.11, (0.03, 0.02, 0.85), (0, 5, 25), LEAF, 0.35)
m = Model("strawberry", 0.4, 0.3)  # lying on its side, or it looks like a tomato from above
S = Matrix.Translation((-0.36, 0, 0.36)) @ Euler((0, math.radians(82), 0)).to_matrix().to_4x4()  # its own axis runs along x
prof = [(0, 0.86), (0.07, 0.84), (0.17, 0.72), (0.28, 0.5), (0.36, 0.27), (0.35, 0.12), (0.24, 0.02), (0, 0.0)]
before = len(m.v)
m.lathe(prof[::-1], col="ff1f45", n=20)
for ring, (r, z) in enumerate(((0.36, 0.2), (0.335, 0.36), (0.275, 0.52), (0.19, 0.68))):
    n = 11 - ring * 2
    for i in range(n):
        a = (i + ring % 2 * 0.5) / n * TAU
        m.ball(0.036, (math.cos(a) * r, math.sin(a) * r, z), "ffe07a", "toy", (0.8, 0.8, 1.5), n=6)
for i in range(7):
    m.leaf(0.4, 0.1, (0, 0, 0.0), (0, 0, i * 360 / 7), LEAF, -0.25)
m.tube([(0, 0, 0.02), (0.02, 0, -0.1), (0.07, 0, -0.17)], 0.035, "5d8a2a", "toy", 6)
m.v[before:] = [S @ v for v in m.v[before:]]
m = Model("lemon", 0.4, 0.3)
m.lathe([(0, -0.55), (0.055, -0.53), (0.085, -0.46), (0.19, -0.37), (0.3, -0.2), (0.335, 0), (0.3, 0.2), (0.19, 0.37), (0.085, 0.46), (0.06, 0.52), (0, 0.54)], (0, 0, 0.335), "ffe21f", rot=(0, 90, 0), n=20)
m.leaf(0.26, 0.085, (0.5, 0, 0.36), (0, -35, 60), LEAF, 0.4)
m = Model("orange", 0.4, 0.3)
m.lathe([(0, 0.02), (0.14, 0.0), (0.3, 0.1), (0.41, 0.28), (0.425, 0.43), (0.36, 0.63), (0.22, 0.75), (0.09, 0.775), (0, 0.755)], col="ff8412", n=22)
for i in range(5):
    m.leaf(0.09, 0.035, (0, 0, 0.765), (0, 0, i * 72), LEAF2, 0.2)
m.leaf(0.36, 0.12, (0, 0, 0.78), (0, -14, 30), LEAF, 0.5)
stalk(m, 0.75, 0.09, 0.02, 0.035)
m = Model("apple", 0.4, 0.3)
m.lathe([(0, 0.06), (0.1, 0.02), (0.2, 0.02), (0.33, 0.14), (0.4, 0.27), (0.43, 0.42), (0.42, 0.55), (0.35, 0.68), (0.24, 0.755), (0.15, 0.755), (0.07, 0.71), (0, 0.64)], n=22, col="7ddb2e",
        paint=lambda p: "c8ee4a" if p.z > 0.72 else "a6e63c" if p.z > 0.6 else "86de32" if p.z > 0.3 else "6cc92a", wave=lambda a, z: 1 + 0.03 * math.cos(a * 5) * (1 if z < 0.2 else 0.4))
stalk(m, 0.66, 0.24, 0.08, 0.026)
m.leaf(0.32, 0.11, (0.04, 0, 0.82), (0, -20, -35), LEAF, 0.5)
m = Model("grapes", 0.55, 0.3)
for z, n, r, off in ((0.74, 7, 0.29, 0), (0.56, 6, 0.26, 0.4), (0.38, 5, 0.18, 0.1), (0.24, 3, 0.1, 0.6), (0.13, 1, 0, 0)):
    for i in range(n):
        a = i / n * TAU + off
        m.ball(0.155, (math.cos(a) * r, math.sin(a) * r, z), "a24bff" if (i + n) % 3 else "8a35e8", n=10)
m.ball(0.17, (0, 0, 0.82), "a24bff", n=10)
stalk(m, 0.92, 0.22, 0.05, 0.03)
m.leaf(0.38, 0.17, (0, 0, 0.96), (0, 8, 200), LEAF, 0.5)
m = Model("pineapple", 0.5, 0.25)
m.lathe([(0, 0), (0.2, 0.01), (0.33, 0.14), (0.39, 0.38), (0.36, 0.62), (0.25, 0.8), (0, 0.84)], col="f09a1a", n=18)
for ring in range(6):
    z = 0.1 + ring * 0.125
    r = np.interp(z, [0, 0.14, 0.38, 0.62, 0.8], [0.2, 0.33, 0.39, 0.36, 0.25])
    for i in range(10):
        a = (i + ring % 2 * 0.5) / 10 * TAU
        m.box((0.075, 0.13, 0.13), (math.cos(a) * r, math.sin(a) * r, z), "ffc53a", "toy", (45, 0, math.degrees(a)), 0.035, 1)
for tier, (n, long, tilt) in enumerate(((7, 0.4, -28), (6, 0.42, -52), (4, 0.44, -74))):
    for i in range(n):
        m.leaf(long, 0.065, (0, 0, 0.81 + tier * 0.03), (0, tilt, i / n * 360 + tier * 25), LEAF if tier % 2 else LEAF2, 0.45)
m = Model("melon", 0.4, 0.3)
def stripes(p):
    a = math.atan2(p.y, p.z)
    k = a / TAU * 9 + 0.12 * math.sin(p.x * 14)
    return "1c7a3a" if k % 1 < 0.42 else "5fd45a"
m.lathe([(math.sin(k / 16 * math.pi) * 0.52, -math.cos(k / 16 * math.pi) * 0.64) for k in range(17)], (0, 0, 0.52), rot=(0, 90, 0), n=45, col="5fd45a",
        paint=lambda p: "1c7a3a" if (math.atan2(p.y, p.x) / TAU * 9 + 0.1 * math.sin(p.z * 13)) % 1 < 0.42 else "62d95c")
m.tube([(0.63, 0, 0.52), (0.74, 0.02, 0.57), (0.8, 0.08, 0.56)], 0.035, STEM, "matt", 6)
m = Model("crown", 0.45, 0.3)
m.lathe([(0.44, 0), (0.5, 0.02), (0.5, 0.13), (0.46, 0.16), (0.47, 0.34), (0.42, 0.34), (0.41, 0.16), (0.43, 0.02), (0.44, 0)], col=GOLD, mat="metal", n=30)
for i in range(6):
    a = i / 6 * TAU
    c, q = math.cos(a), math.sin(a)
    m.lathe([(0.2, 0), (0.155, 0.15), (0.06, 0.4), (0, 0.43)], (c * 0.445, q * 0.445, 0.28), GOLD, "metal", (0, 13, math.degrees(a)), 10, (0.3, 1, 1))
    m.ball(0.085, (c * 0.55, q * 0.55, 0.74), GOLD, "metal", n=10)
    m.ball(0.075, (c * 0.5, q * 0.5, 0.085), ("ff2a4a", "33c8ff", "5dff6a")[i % 3], "toy", (0.6, 1, 0.8), (0, 0, math.degrees(a)), 10)

# ---------- the hopper: a funnel on a low base. 3.2 wide, 2.2 deep. Its front is -y ----------
m = Model("hopper", 0.55, 0.8)
m.box((3.1, 2.1, 0.16), (0, 0, 0.1), DARK, "matt", edge=0.06, seg=2)
m.box((2.96, 1.96, 0.62), (0, 0, 0.47), "2f3542", edge=0.26, seg=6)
# Gold feet along both sides, soldered to the board
for s in (-1, 1):
    for i in range(5):
        m.box((0.24, 0.2, 0.06), (s * 1.5, -0.68 + i * 0.34, 0.035), GOLD, "metal", edge=0.02, seg=1)
        m.box((0.05, 0.2, 0.2), (s * 1.47, -0.68 + i * 0.34, 0.12), GOLD, "metal", edge=0.015, seg=1)
# The score screen leans back, towards the camera. The game draws the number.
m.box((2.62, 0.3, 0.98), (0, -0.66, 0.86), GOLD, "toy", (-38, 0, 0), 0.12, 5)
m.box((2.36, 0.1, 0.74), (0, -0.768, 0.944), "07090d", "toy", (-38, 0, 0), 0.045, 3)
# An open funnel. You can see down into it.
m.lathe([(0.66, 0), (0.62, 0.06), (0.5, 0.2), (0.52, 0.34), (0.98, 0.98), (1.02, 1.04), (0.96, 1.05), (0.48, 0.4), (0.42, 0.3), (0.42, 0.0)], (0, 0.22, 0.74), "3b4354", n=36)
m.lathe([(0.98, 0.96), (1.06, 0.98), (1.08, 1.05), (1.03, 1.1), (0.95, 1.08), (0.94, 1.02)], (0, 0.22, 0.74), GOLD, n=36)
m.lathe([(0.7, 0), (0.72, 0.05), (0.68, 0.1), (0.6, 0.1)], (0, 0.22, 0.74), GOLD, n=32)

# ---------- parts on the board: real and matt ----------
m = Model("capacitor", 0.5, 0.6)
m.lathe([(0.86, 0), (0.9, 0.04), (0.9, 0.2), (0.85, 0.26), (0.85, 0.3), (0.9, 0.36), (0.9, 1.62), (0.86, 1.68), (0.78, 1.7)], col="20304f", mat="matt", n=36,
        paint=lambda p: "aab8c8" if abs(math.atan2(p.y, p.x) + 1.1) < 0.3 and 0.3 < p.z < 1.66 else "1d2c4a")
m.lathe([(0.8, 1.695), (0.76, 1.67), (0, 1.67)], col="c2c7cd", mat="metal", n=36)
for a in (0, 60, 120):
    m.box((1.36, 0.035, 0.02), (0, 0, 1.672), "6f757c", "matt", (0, 0, a), 0, 1)
for i in range(3):
    m.box((0.02, 0.13, 0.035), (math.cos(-1.1) * 0.905, math.sin(-1.1) * 0.905, 0.6 + i * 0.4), "20304f", "matt", (0, 0, math.degrees(-1.1)), 0, 1)
m = Model("resistor", 0.5, 0.5)  # along x
bands = [(-0.62, "8a2a1c"), (-0.3, "18181a"), (0.02, "d8781a"), (0.6, "c99a35")]
m.lathe([(0.1, -1.05), (0.3, -1.0), (0.45, -0.9), (0.47, -0.7), (0.4, -0.52), (0.38, 0), (0.4, 0.52), (0.47, 0.7), (0.45, 0.9), (0.3, 1.0), (0.1, 1.05)], (0, 0, 0.5), "cdb18a", "matt", (0, 90, 0), 24)
for x, c in bands:
    r = np.interp(abs(x), [0, 0.52, 0.7, 0.9], [0.38, 0.4, 0.47, 0.45])
    m.lathe([(r - 0.02, -0.075), (r + 0.012, -0.07), (r + 0.012, 0.07), (r - 0.02, 0.075)], (x, 0, 0.5), c, "matt", (0, 90, 0), 24)
for s in (-1, 1):
    m.tube([(s * 1.0, 0, 0.5), (s * 1.38, 0, 0.5), (s * 1.5, 0, 0.42), (s * 1.53, 0, 0.0)], 0.055, "d3d7db", "metal", 8)
    m.lathe([(0.2, 0), (0.15, 0.05), (0.07, 0.14), (0, 0.15)], (s * 1.53, 0, 0), "d3d7db", "metal", n=12)
m = Model("leg", 0.3, 0.2)  # one chip leg, reaching out along +x from the body at x = 0
m.box((0.2, 0.17, 0.05), (0.08, 0, 0.34), "c9cdd2", "metal", edge=0.015, seg=1)
m.box((0.05, 0.17, 0.32), (0.19, 0, 0.19), "c9cdd2", "metal", (0, 12, 0), 0.015, 1)
m.box((0.2, 0.17, 0.05), (0.3, 0, 0.035), "c9cdd2", "metal", edge=0.015, seg=1)
m.lathe([(0.13, 0), (0.1, 0.03), (0, 0.045)], (0.34, 0, 0), "b9bfc6", "metal", n=10)
m = Model("smd", 0.4, 0.3)  # small flat parts, for show only
m.box((0.36, 0.3, 0.17), (0, 0, 0.1), "16181d", "matt", edge=0.02, seg=1)
for s in (-1, 1):
    m.box((0.13, 0.32, 0.19), (s * 0.23, 0, 0.1), "c9cdd2", "metal", edge=0.02, seg=1)
m = Model("cap_smd", 0.4, 0.3)
m.box((0.34, 0.3, 0.24), (0, 0, 0.13), "9a7650", "matt", edge=0.03, seg=1)
for s in (-1, 1):
    m.box((0.12, 0.32, 0.26), (s * 0.22, 0, 0.13), "c9cdd2", "metal", edge=0.03, seg=1)
m = Model("led", 0.3, 0.3)  # its lens is a separate part, so that the game can blink it
m.box((0.5, 0.36, 0.1), (0, 0, 0.05), "e8e6da", "matt", edge=0.02, seg=1)
for s in (-1, 1):
    m.box((0.12, 0.38, 0.12), (s * 0.27, 0, 0.06), "c9cdd2", "metal", edge=0.02, seg=1)
m = Model("led_lens", 0, 0.3)
m.lathe([(0.13, 0), (0.125, 0.05), (0.08, 0.1), (0, 0.12)], (0, 0, 0.1), "ffffff", "glow", n=12)

# ---------- the sausage dog from Hot Diggity Dog, after its flat drawings ----------
FUR, FUR2, EAR, CREAMY, SAUSAGE, BUN, BUN2, MUSTARD = "c06f3c", "d98e58", "8f4a26", "fff1d6", "e2521c", "efc27a", "d9a052", "ffc52e"
m = Model("dog_head", 0.5, 0.4)  # origin at the neck
m.ball(0.5, (0.16, 0, 0.3), FUR, scale=(1.0, 0.98, 0.9), n=20)
m.lathe([(0.0, 0.62), (0.13, 0.6), (0.21, 0.5), (0.25, 0.3), (0.32, 0.0), (0.0, -0.1)], (0.42, 0, 0.18), FUR2, "toy", (0, 82, 0), 16, (0.85, 1, 1))
m.lathe([(0.0, 0.66), (0.12, 0.63), (0.19, 0.5), (0.19, 0.34), (0.1, 0.16), (0, 0.12)], (0.42, 0, 0.235), CREAMY, "toy", (0, 80, 0), 14, (0.72, 0.95, 1))
m.ball(0.125, (1.07, 0, 0.25), "1c1412", scale=(0.8, 1.15, 0.85), n=12)
m.ball(0.035, (1.13, 0.05, 0.31), "ffffff", "glow", n=6)
m.tube([(0.94, -0.17, 0.06), (0.86, -0.12, 0.015), (0.88, 0, 0.0), (0.86, 0.12, 0.015), (0.94, 0.17, 0.06)], 0.022, "3a2318", "matt", 6)
m.box((0.2, 0.14, 0.04), (0.95, 0.03, -0.03), "f07f86", "toy", (0, 28, 0), 0.018, 2)
for q in (-1, 1):
    m.ball(0.2, (0.44, q * 0.205, 0.62), CREAMY, scale=(0.9, 0.95, 1.05), n=14)
    m.ball(0.125, (0.545, q * 0.185, 0.7), "2a1a12", scale=(0.75, 1, 1), n=12)
    m.ball(0.036, (0.61, q * 0.185 + 0.04, 0.785), "ffffff", "glow", n=6)
    m.tube([(0.3, q * 0.12, 0.84), (0.28, q * 0.24, 0.86), (0.24, q * 0.35, 0.8)], 0.03, "ffd9a0", "toy", 6, 0.02)
m = Model("dog_ear", 0.4, 0.3)  # hangs from the origin, to its left side (+y)
m.ball(0.5, (0.02, 0.12, -0.36), EAR, scale=(0.5, 0.2, 0.86), rot=(12, 0, 0), n=14)
m.tube([(0.1, 0.21, -0.1), (0.11, 0.27, -0.4), (0.08, 0.27, -0.6)], 0.035, "b5683a", "toy", 6, 0.02)
m = Model("dog_rump", 0.5, 0.35)
for q in (-1, 1):
    m.ball(0.3, (0.1, q * 0.26, 0.31), BUN, scale=(1.5, 0.95, 0.95), n=14)
m.ball(0.33, (0.05, 0, 0.52), SAUSAGE, scale=(1.35, 1, 1), n=16)
m.tube([(-0.3, 0, 0.6), (-0.5, 0, 0.75), (-0.62, 0, 0.98), (-0.62, 0, 1.2)], 0.085, SAUSAGE, "toy", 10, 0.115)
m.ball(0.115, (-0.62, 0, 1.21), "f07a42", n=10)
m = Model("dog_paw", 0.4, 0.3)
m.ball(0.2, (0.04, 0, 0.12), FUR, scale=(1.25, 0.95, 0.65), n=12)
for q in (-1, 0, 1):
    m.ball(0.075, (0.24, q * 0.1, 0.08), FUR2, n=8)

# ---------- the bug: a little beetle. Its origin is on the ground. The game adds the pupils ----------
SHELL, HIDE, WIRE = "2f6bff", "2a3a7c", "5fe9ff"
m = Model("bug_body", 0.45, 0.35)
m.ball(0.45, (-0.2, 0, 0.42), "1b2450", scale=(1.05, 0.95, 0.56), n=18)
m.ball(0.41, (-0.22, 0, 0.51), "ff3a4c", "glow", (1.02, 0.84, 0.52), n=16)  # shows when the wings open
for i in range(3):
    m.tube([(-0.12 - i * 0.18, -0.28 + i * 0.05, 0.6 - i * 0.03), (-0.12 - i * 0.18, 0, 0.735 - i * 0.03), (-0.12 - i * 0.18, 0.28 - i * 0.05, 0.6 - i * 0.03)], 0.028, "1b2450", "matt", 6)
m.ball(0.42, (0.47, 0, 0.49), HIDE, scale=(0.9, 1.1, 0.88), n=22)  # a big head
for q in (-1, 1):
    m.ball(0.215, (0.65, q * 0.2, 0.73), "fffaf0", scale=(0.95, 1, 1), n=16)
    m.ball(0.04, (0.862, q * 0.2 + 0.05, 0.905), "ffffff", "glow", n=8)
    m.ball(0.085, (0.8, q * 0.33, 0.44), "ff8fb0", scale=(0.45, 1, 0.75), rot=(0, 0, q * 42), n=10)
    m.tube([(0.44, q * 0.1, 0.84), (0.42, q * 0.17, 1.05), (0.5, q * 0.3, 1.18)], 0.028, HIDE, "toy", 6)
    m.ball(0.085, (0.51, q * 0.31, 1.2), WIRE, "glow", n=10)
m.tube([(0.79, -0.13, 0.4), (0.845, -0.06, 0.355), (0.855, 0, 0.345), (0.845, 0.06, 0.355), (0.79, 0.13, 0.4)], 0.022, "0c1024", "matt", 6)
for q in (-1, 1):
    m.box((0.05, 0.065, 0.075), (0.862, q * 0.036, 0.315), "ffffff", edge=0.016, seg=2)
m = Model("bug_brows", 0, 0.3)  # only while it hunts
for q in (-1, 1):
    m.box((0.2, 0.3, 0.09), (0.72, q * 0.21, 0.93), HIDE, "toy", (q * 26, 28, 0), 0.04, 2)


def case(q):
    """One wing case with circuit lines on it. The origin is its hinge at the front, in the middle."""
    long, wide, high = 0.54, 0.56, 0.44

    def at(u, b, k=1.0):
        r = math.sin(u)
        return Vector((-long + long * math.cos(u) * k, q * (0.012 + wide * r * math.sin(b) * k), -high + high * r * math.cos(b) * k + (k - 1) * 0.1))

    bm = bmesh.new()
    rows, cols = 13, 9
    skins = [[[bm.verts.new(at(0.02 + (math.pi - 0.04) * i / (rows - 1), math.radians(98) * j / (cols - 1), k)) for j in range(cols)] for i in range(rows)] for k in (1.0, 0.9)]
    for g in skins:
        for i in range(rows - 1):
            for j in range(cols - 1):
                bm.faces.new([g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]])
    a, b = skins
    loop = [(i, 0) for i in range(rows)] + [(rows - 1, j) for j in range(1, cols)] + [(i, cols - 1) for i in range(rows - 2, -1, -1)] + [(0, j) for j in range(cols - 2, 0, -1)]
    for (i, j), (k, l) in zip(loop, loop[1:] + loop[:1]):
        bm.faces.new([a[i][j], a[k][l], b[k][l], b[i][j]])
    w = Model("bug_wing_l" if q > 0 else "bug_wing_r", 0.3, 0.3)
    w.bm(bm, SHELL, "toy", (0, 0, 0), (0, 0, 0))
    for line in ([(0.5, 0.35), (1.1, 0.35), (1.45, 0.65), (2.3, 0.65)], [(0.75, 0.8), (1.25, 0.8), (1.55, 1.15), (2.0, 1.15)], [(1.75, 0.25), (2.65, 0.25)]):
        pts = [at(u0 + (u1 - u0) * k / 4, b0 + (b1 - b0) * k / 4, 1.015) for (u0, b0), (u1, b1) in zip(line, line[1:]) for k in range(4)] + [at(*line[-1], 1.015)]
        w.tube(pts, 0.019, WIRE, "glow", 6)
        w.ball(0.045, pts[-1], WIRE, "glow", n=8)
        w.ball(0.045, pts[0], WIRE, "glow", n=8)


case(1)
case(-1)
m = Model("bug_leg", 0.3, 0.2)  # reaches out to its left (+y)
m.tube([(0, 0, 0), (0, 0.2, 0.12), (0, 0.36, 0.14)], 0.055, HIDE, "toy", 7, 0.05)
m.tube([(0, 0.35, 0.145), (0.01, 0.46, 0.0), (0.02, 0.5, -0.24)], 0.06, HIDE, "toy", 7, 0.05)
m.ball(0.095, (0.05, 0.51, -0.25), SHELL, scale=(1.2, 1, 0.75), n=9)

# ---------- the fake fruit, awake: an apple gone bad. The origin is its middle ----------
ROT, ROT2, ROT3, MOLD, GUM = "c77f98", "9a5f86", "dba489", "c8f5d4", "5a1230"


def rotten(p):
    a = math.sin(p.x * 7 + 1) * math.sin(p.y * 6 + 2) + math.sin(p.z * 8 + p.x * 3)
    return ROT2 if a > 0.75 else ROT3 if a < -0.9 else ROT


m = Model("fake_top", 0.45, 0.35)
m.lathe([(0, 0.0), (0.56, 0.0), (0.63, 0.05), (0.62, 0.2), (0.53, 0.38), (0.37, 0.49), (0.22, 0.5), (0.1, 0.44), (0, 0.38)], col=ROT, n=26, paint=lambda p: GUM if p.z < 0.02 else rotten(p), wave=lambda a, z: 1 + 0.035 * math.cos(a * 5))
for i in range(5):
    a = math.radians(-52 + 26 * i)
    m.ball(0.085, (math.cos(a) * 0.55, math.sin(a) * 0.55, -0.02), "fffaf0", scale=(0.75, 0.9, 1.25), rot=(0, 0, math.degrees(a)), n=10)
for q in (-1, 1):
    m.ball(0.205, (0.42, q * 0.215, 0.36), "fffaf0", n=16)
    m.ball(0.036, (0.62, q * 0.215 + 0.045, 0.52), "ffffff", "glow", n=8)
    m.ball(0.085, (0.53, q * 0.41, 0.14), "ff7fa0", scale=(0.45, 1, 0.75), rot=(0, 0, q * 40), n=10)
m.tube([(0, 0, 0.36), (-0.02, 0.02, 0.58), (-0.1, 0.05, 0.7)], 0.05, "6b4a30", "matt", 8, 0.045)
m.leaf(0.44, 0.15, (-0.04, 0.02, 0.58), (0, 10, 150), "8f9a3a", 0.6)
for a, z, k, r in ((140, 0.36, 0.56, 0.16), (168, 0.2, 0.63, 0.11), (-112, 0.34, 0.57, 0.14), (-150, 0.42, 0.46, 0.1), (85, 0.4, 0.5, 0.1)):
    c, d = math.cos(math.radians(a)), math.sin(math.radians(a))
    m.ball(r, (c * k, d * k, z), MOLD, "matt", (1, 1, 0.4), (0, 90 - math.degrees(math.atan2(z, k)) * 1.2, a), 12)
m = Model("fake_jaw", 0.45, 0.35)  # hinged at the back
m.lathe([(0, -0.44), (0.2, -0.46), (0.34, -0.42), (0.5, -0.27), (0.58, -0.1), (0.58, -0.03), (0.53, 0.0), (0, -0.02)], (0.5, 0, 0), ROT, n=26, paint=lambda p: GUM if p.z > -0.025 else rotten(p), wave=lambda a, z: 1 + 0.035 * math.cos(a * 5))
for i in range(4):
    a = math.radians(-39 + 26 * i)
    m.ball(0.075, (0.5 + math.cos(a) * 0.49, math.sin(a) * 0.49, 0.03), "fffaf0", scale=(0.75, 0.9, 1.2), rot=(0, 0, math.degrees(a)), n=10)
m.ball(0.24, (0.62, 0, 0.0), "ff6f92", scale=(1.25, 0.9, 0.28), n=12)

# ---------- shadows, export ----------
total = 0
obs = {k: m.make() for k, m in Model.all.items()}
for k, ob in obs.items():
    ob.data.calc_loop_triangles()
    n = len(ob.data.loop_triangles)
    total += n
    print("MODEL %-14s %6d triangles" % (k, n))
print("TOTAL %d" % total)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "models.glb"), export_format="GLB", export_image_format="NONE", export_vertex_color="ACTIVE", export_yup=True, export_animations=False, export_apply=True)


def pack(path):
    """Store corners as small whole numbers (KHR_mesh_quantization) instead of floats. About a third of the size."""
    raw = open(path, "rb").read()
    n = struct.unpack_from("<I", raw, 12)[0]
    doc, blob = json.loads(raw[20:20 + n]), raw[28 + n:]
    parts, views, accs = [], [], []
    size = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
    kind = {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}

    def read(i):
        a = doc["accessors"][i]
        v = doc["bufferViews"][a["bufferView"]]
        k = size[a["type"]]
        d = np.frombuffer(blob, kind[a["componentType"]], a["count"] * k, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, k)
        return d / np.iinfo(d.dtype).max if a.get("normalized") else d

    def write(d, code, shape, norm, target, **more):
        b = d.tobytes()
        views.append({"buffer": 0, "byteOffset": sum(map(len, parts)), "byteLength": len(b), "target": target})
        if target == 34962:
            views[-1]["byteStride"] = d.shape[1] * d.itemsize
        parts.append(b + bytes(-len(b) % 4))
        accs.append({"bufferView": len(views) - 1, "componentType": code, "count": len(d), "type": shape, **({"normalized": True} if norm else {}), **more})
        return len(accs) - 1

    def wide(d, dtype):
        return np.hstack([d, np.zeros((len(d), 1))]).astype(dtype)

    for node in doc["nodes"]:
        prims = doc["meshes"][node["mesh"]]["primitives"]
        pos = [read(p["attributes"]["POSITION"]) for p in prims]
        low, high = np.min([p.min(0) for p in pos], 0), np.max([p.max(0) for p in pos], 0)
        mid, half = (low + high) / 2, float(max((high - low) / 2)) or 1.0
        node["translation"], node["scale"] = [float(x) for x in mid], [half] * 3
        for p, xyz in zip(prims, pos):
            a = p["attributes"]
            q = np.round((xyz - mid) / half * 32767)
            new = {"POSITION": write(wide(q, "<i2"), 5122, "VEC3", True, 34962, min=q.min(0).tolist(), max=q.max(0).tolist())}
            new["NORMAL"] = write(wide(np.round(read(a["NORMAL"]) * 127), "i1"), 5120, "VEC3", True, 34962)
            col = [k for k in a if k.startswith("COLOR")][0]
            # Square root keeps dark colors apart. The game squares them again.
            c = np.round(np.sqrt(np.clip(read(a[col])[:, :3], 0, 1)) * 255)
            new["COLOR_0"] = write(wide(c, "u1"), 5121, "VEC4", True, 34962)
            idx = read(p["indices"]).ravel()
            p["indices"] = write(idx.astype("<u2" if len(xyz) < 65536 else "<u4"), 5123 if len(xyz) < 65536 else 5125, "SCALAR", False, 34963)
            p["attributes"] = new
    body = b"".join(parts)
    doc["accessors"], doc["bufferViews"], doc["buffers"] = accs, views, [{"byteLength": len(body)}]
    doc["materials"] = [{"name": m["name"], "doubleSided": m["name"] == "leaf"} for m in doc["materials"]]
    for k in ("images", "textures", "samplers"):
        doc.pop(k, None)
    doc["extensionsUsed"] = doc["extensionsRequired"] = ["KHR_mesh_quantization"]
    head = json.dumps(doc, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(head) + len(body)) + struct.pack("<II", len(head), 0x4E4F534A) + head + struct.pack("<II", len(body), 0x004E4942) + body)
    print("PACKED %d KB" % (os.path.getsize(path) // 1024))


pack(os.path.join(OUT, "models.glb"))
print("DONE")
