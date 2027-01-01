"""Builds the Nice Things models in Blender and exports them as one file.

    blender -b --factory-startup --python models.py -- <output folder>

Writes models.glb. Run it in a background Blender, never in an open session: it starts by emptying the scene.

Blender's axes: z is up, characters face +x. Each part's origin is the joint it turns around.
Colors are baked into the corners of each shape together with soft shadows, so no textures are needed.
Materials are only names. src/models.ts decides how each looks. China is made of `china` (white), `paint` (the piece's own
color) and `gold`. Model and pack() come from Glitch Harvest's tools/models.py.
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
MATS = ["toy", "gloss", "gold", "matt", "glow", "paint", "china", "glass", "pane", "clear", "bubble"]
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


HIDE, HIDE2, BELLY, MUZZLE, MANE, HORN, HOOF, PINK = "dc9a5c", "c47f42", "f0c08a", "fbdcc4", "7a4022", "fff0cf", "3a2620", "f58f92"


def mix(a, b, k):
    k = max(0.0, min(1.0, k))
    return "".join("%02x" % round(int(a[i:i + 2], 16) * (1 - k) + int(b[i:i + 2], 16) * k) for i in (0, 2, 4))


def fuse(m, balls, col, mat="toy", voxel=0.028, smooth=10, faces=2600, paint=None):
    """Balls (place, radius, scale) and limbs (from, to, radius, radius) grown together into one soft skin."""
    bm = bmesh.new()
    for b in balls:
        if len(b) == 3:
            at, r, sc = b
            bmesh.ops.create_icosphere(bm, subdivisions=4, radius=r, matrix=Matrix.Translation(at) @ Matrix.Diagonal((*sc, 1)))
        else:
            p, q, r0, r1 = Vector(b[0]), Vector(b[1]), b[2], b[3]
            for k in range(13):
                t = k / 12
                bmesh.ops.create_icosphere(bm, subdivisions=3, radius=r0 + (r1 - r0) * t, matrix=Matrix.Translation(p.lerp(q, t)))
    me = bpy.data.meshes.new("fuse")
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new("fuse", me)
    bpy.context.collection.objects.link(ob)
    r = ob.modifiers.new("r", "REMESH")
    r.mode, r.voxel_size = "VOXEL", voxel
    s = ob.modifiers.new("s", "SMOOTH")
    s.factor, s.iterations = 0.5, smooth
    d = ob.modifiers.new("d", "DECIMATE")
    bpy.context.view_layer.update()
    n = len(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.polygons)
    d.ratio = 1.0
    d.ratio = min(1.0, faces / max(1, n * 2))
    bpy.context.view_layer.update()
    out = bmesh.new()
    out.from_mesh(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data)
    bpy.data.objects.remove(ob, do_unlink=True)
    return m.bm(out, col, mat, (0, 0, 0), (0, 0, 0), True, (1, 1, 1), paint)


# ---------- the bull. Origin on the floor under his middle ----------
m = Model("bull_body", 0.45, 0.5)
fuse(m, [((-0.46, 0, 1.0), (0.4, 0, 1.03), 0.43, 0.43), ((-0.3, 0, 0.95), (0.3, 0, 0.95), 0.45, 0.45), ((0.3, 0, 1.12), (0.66, 0, 1.28), 0.38, 0.27), ((-0.1, 0, 1.18), (0.42, 0, 1.3), 0.3, 0.3),
         ((0.36, 0.2, 0.86), (0.36, 0.23, 0.7), 0.22, 0.17), ((0.36, -0.2, 0.86), (0.36, -0.23, 0.7), 0.22, 0.17), ((-0.38, 0.2, 0.9), (-0.38, 0.23, 0.7), 0.26, 0.18), ((-0.38, -0.2, 0.9), (-0.38, -0.23, 0.7), 0.26, 0.18)],
     HIDE, smooth=26, faces=3200, paint=lambda p: mix(HIDE, BELLY, (0.8 - p.z) * 3.2) if p.z < 0.85 else mix(HIDE, HIDE2, (p.z - 1.3) * 2.2))
m = Model("bull_head", 0.4, 0.3)
fuse(m, [((0.1, 0, 0.1), 0.35, (1, 1.02, 0.98)), ((0.2, 0.14, -0.05), 0.2, (1, 1, 1)), ((0.2, -0.14, -0.05), 0.2, (1, 1, 1)), ((0.0, 0, -0.02), 0.28, (1, 1, 1))], HIDE, faces=1800, paint=lambda p: mix(HIDE, HIDE2, (p.z - 0.28) * 4))
m.ball(0.255, (0.4, 0, -0.1), MUZZLE, scale=(0.82, 1.14, 0.8), n=26)
for q in (-1, 1):
    m.ball(0.05, (0.585, q * 0.1, -0.03), "b5705c", scale=(0.5, 1, 0.75), rot=(q * 25, 0, 0), n=10)
    m.ball(0.075, (0.37, q * 0.275, -0.005), PINK, scale=(0.5, 0.45, 0.6), rot=(0, 0, q * 40), n=12)
    m.ball(0.142, (0.35, q * 0.158, 0.205), "ffffff", "gloss", scale=(0.62, 0.9, 1.12), rot=(0, 0, q * 14), n=20)
    m.tube([(0.02, q * 0.23, 0.29), (0.03, q * 0.37, 0.36), (0.06, q * 0.48, 0.47), (0.1, q * 0.5, 0.6), (0.13, q * 0.46, 0.7)], 0.09, HORN, "gloss", 12, 0.018)
    m.lathe([(0.0, 0), (0.095, 0), (0.108, 0.03), (0.095, 0.06), (0, 0.06)], (0.018, q * 0.225, 0.285), MANE, "toy", (-q * 62, 0, 0), 12)
# a curl of hair between the horns
for x, y, z, r in ((0.13, 0, 0.43, 0.11), (0.21, 0.07, 0.41, 0.085), (0.22, -0.06, 0.42, 0.09), (0.28, 0.01, 0.38, 0.075), (0.05, 0.08, 0.43, 0.09), (0.05, -0.08, 0.43, 0.09)):
    m.ball(r, (x, y, z), MANE, scale=(1.1, 1, 0.8), n=12)
m.tube([(0.615 + 0.02 * (1 - math.sin(a)), math.cos(a) * 0.085, -0.15 + math.sin(a) * 0.09) for a in (math.pi * 0.62 + i / 12 * math.pi * 1.76 for i in range(13))], 0.017, "ffc23a", "gold", 8)
m = Model("bull_smile", 0, 0.1)
m.tube([(0.5, -0.12, -0.2), (0.545, -0.06, -0.235), (0.56, 0, -0.245), (0.545, 0.06, -0.235), (0.5, 0.12, -0.2)], 0.013, "8a4a3a", "matt", 6)
m = Model("bull_oh", 0, 0.1)
m.ball(0.075, (0.525, 0, -0.235), "7a2a30", "matt", scale=(0.5, 0.85, 1), rot=(0, 25, 0), n=14)
m = Model("bull_pupil", 0, 0.1)  # one eye, seen from +x. Its origin is the middle of the eye
m.ball(0.08, (0.056, 0, 0), "20140f", "gloss", scale=(0.5, 0.95, 1.15), n=16)
m.ball(0.027, (0.094, 0.024, 0.04), "ffffff", "glow", n=8)
m = Model("bull_lid", 0, 0.1)  # the upper lid, closed. The game squashes it to open the eye
m.lathe([(0.134, 0.0), (0.13, 0.035), (0.11, 0.08), (0.07, 0.115), (0, 0.134)], col=HIDE2, n=18)
m = Model("bull_lash", 0, 0.1)
for k in (-1, 0, 1):
    m.tube([(0.088 - abs(k) * 0.015, k * 0.05, 0), (0.125 - abs(k) * 0.02, k * 0.075, -0.012), (0.145 - abs(k) * 0.02, k * 0.095, 0.012)], 0.009, "2a1812", "matt", 5, 0.003)
m = Model("bull_brow", 0, 0.1)
m.tube([(0.0, -0.075, -0.008), (0.012, 0, 0.016), (0.0, 0.075, -0.008)], 0.024, MANE, "toy", 7, 0.016)
m = Model("bull_ear", 0.3, 0.2)  # points along +y
m.ball(0.17, (0, 0.17, 0), HIDE, scale=(0.4, 1.15, 0.62), n=16)
m.ball(0.12, (0.035, 0.17, -0.005), PINK, scale=(0.4, 1.15, 0.55), n=14)
for name, r in (("front", 0.125), ("back", 0.145)):
    m = Model("bull_thigh_" + name, 0.3, 0.2)
    m.tube([(0, 0, 0.06), (0, 0, -0.08), (0, 0, -0.2), (0, 0, -0.32)], r + 0.02, HIDE, "toy", 14, 0.085)
    m.ball(0.085, (0, 0, -0.32), HIDE, n=12)
m = Model("bull_shin", 0.3, 0.2)
m.tube([(0, 0, 0), (0, 0, -0.12), (0, 0, -0.24), (0, 0, -0.28)], 0.083, HIDE, "toy", 14, 0.07)
m.lathe([(0, -0.27), (0.09, -0.27), (0.1, -0.245), (0.088, -0.215), (0, -0.215)], col=BELLY, n=14)
m.lathe([(0, -0.42), (0.09, -0.42), (0.105, -0.405), (0.098, -0.33), (0.078, -0.265), (0, -0.265)], col=HOOF, mat="gloss", n=16)
m = Model("bull_tail", 0.2, 0.2)
m.tube([(0, 0, 0), (-0.13, 0, 0.09), (-0.22, 0, 0.24), (-0.25, 0, 0.42), (-0.33, 0, 0.56)], 0.042, HIDE, "toy", 9, 0.026)
for x, z, r in ((-0.36, 0.6, 0.075), (-0.4, 0.68, 0.085), (-0.38, 0.77, 0.06)):
    m.ball(r, (x, 0, z), MANE, scale=(0.9, 0.85, 1.1), n=12)

# ---------- the owner, from the waist up. Same joints as before: shoulders at y 0.4, z -0.18, elbows 0.34 further ----------
SKIN, SHIRT, VEST, HAIR = "f2c29e", "f6efe0", "3f7a5a", "7b5a48"
m = Model("man_body", 0.45, 0.4)
fuse(m, [((0, 0, -0.55), 0.4, (0.82, 1.02, 1.15)), ((0, 0.26, -0.24), 0.16, (1, 1, 1)), ((0, -0.26, -0.24), 0.16, (1, 1, 1)), ((0, 0, -0.95), 0.4, (0.85, 1.05, 1))], VEST, faces=1500)
m.box((0.08, 0.26, 0.5), (0.3, 0, -0.4), SHIRT, edge=0.035, rot=(0, -10, 0))
m.lathe([(0, 0), (0.14, 0), (0.165, 0.04), (0.14, 0.1), (0, 0.1)], (0.02, 0, -0.16), SHIRT, n=18)
for q in (-1, 1):
    m.ball(0.1, (0.285, q * 0.1, -0.13), "d23c3c", scale=(0.45, 1.05, 0.72), rot=(q * 12, 0, 0), n=12)
    m.box((0.05, 0.03, 0.42), (0.318, q * 0.15, -0.42), "2f5f46", edge=0.012, rot=(q * 7, -10, 0))
m.ball(0.05, (0.315, 0, -0.13), "b42f2f", n=10)
for z in (-0.32, -0.46, -0.6):
    m.ball(0.026, (0.33 + (-0.3 - z) * 0.13, 0, z), "ffc23a", "gold", scale=(0.5, 1, 1), n=10)
m = Model("man_head", 0.35, 0.25)  # turns at the neck
fuse(m, [((0, 0, 0.3), 0.285, (0.98, 0.96, 1.12)), ((0.03, 0.1, 0.17), 0.18, (1, 1, 0.9)), ((0.03, -0.1, 0.17), 0.18, (1, 1, 0.9))], SKIN, faces=1500, voxel=0.024)
m.ball(0.075, (0.295, 0, 0.24), "e88f78", scale=(1, 0.95, 0.9), n=14)
for q in (-1, 1):
    m.ball(0.09, (0.215, q * 0.105, 0.35), "ffffff", "gloss", scale=(0.62, 0.9, 1.15), rot=(0, 0, q * 14), n=18)
    m.ball(0.07, (0.215, q * 0.19, 0.2), "f29a88", scale=(0.4, 0.9, 0.7), rot=(0, 0, q * 40), n=12)
    m.ball(0.065, (-0.01, q * 0.29, 0.28), SKIN, scale=(0.8, 0.5, 1.15), n=12)
    # tufts over the ears, and a proud moustache
    for x, y, z, r in ((-0.02, 0.265, 0.39, 0.075), (-0.09, 0.265, 0.33, 0.09), (-0.16, 0.22, 0.27, 0.09), (-0.07, 0.29, 0.42, 0.055)):
        m.ball(r, (x, q * y, z), HAIR, n=10)
    m.tube([(0.29, q * 0.005, 0.165), (0.3, q * 0.07, 0.16), (0.265, q * 0.15, 0.135), (0.225, q * 0.2, 0.16), (0.205, q * 0.215, 0.205)], 0.045, HAIR, "toy", 9, 0.012)
for y in (-0.05, 0.0, 0.05):
    m.tube([(-0.12, y, 0.59), (-0.02, y * 1.6, 0.66), (0.1, y * 2.2, 0.64)], 0.011, HAIR, "toy", 5, 0.004)
m = Model("man_mouth", 0, 0.1)  # its origin is its middle
m.ball(0.06, (0, 0, 0), "6e1f28", "matt", scale=(0.45, 1, 1), n=14)
m.ball(0.036, (0.012, 0, -0.03), "e8707a", "matt", scale=(0.5, 1, 0.6), n=10)
m = Model("man_pupil", 0, 0.1)
m.ball(0.04, (0.045, 0, 0), "20140f", "gloss", scale=(0.5, 1, 1.15), n=12)
m.ball(0.013, (0.066, 0.012, 0.02), "ffffff", "glow", n=6)
m = Model("man_lid", 0, 0.1)
m.lathe([(0.1, 0.0), (0.096, 0.03), (0.08, 0.06), (0.05, 0.087), (0, 0.1)], col="e0a884", n=16)
m = Model("man_brow", 0, 0.1)
m.tube([(0.0, -0.06, -0.008), (0.012, 0, 0.012), (0.0, 0.06, -0.008)], 0.022, HAIR, "toy", 7, 0.014)
m = Model("man_arm", 0.3, 0.2)  # hangs down from the shoulder
m.tube([(0, 0, 0.02), (0, 0, -0.12), (0, 0, -0.24), (0, 0, -0.34)], 0.105, SHIRT, "toy", 12, 0.085)
m.ball(0.105, (0, 0, 0.02), SHIRT, n=12)
m.ball(0.087, (0, 0, -0.34), SHIRT, n=12)
m.lathe([(0.0, 0), (0.107, 0), (0.112, 0.018), (0.107, 0.036), (0, 0.036)], (0, 0, -0.2), "d23c3c", n=14)
m = Model("man_fore", 0.3, 0.2)  # hangs down from the elbow, the palm faces +x
m.tube([(0, 0, 0), (0, 0, -0.1), (0, 0, -0.2)], 0.085, SHIRT, "toy", 12, 0.075)
m.lathe([(0, -0.235), (0.085, -0.235), (0.092, -0.22), (0.085, -0.19), (0, -0.19)], col="ffffff", n=14)
m.tube([(0, 0, -0.2), (0, 0, -0.27)], 0.05, SKIN, "toy", 10, 0.055)
m.ball(0.082, (0, 0, -0.32), SKIN, scale=(0.6, 1, 1), n=12)
for k, y in enumerate((-0.058, -0.02, 0.02, 0.058)):
    m.tube([(0, y, -0.36), (0.008, y * 1.25, -0.43), (0.02, y * 1.3, -0.47 + abs(y) * 0.5)], 0.024, SKIN, "toy", 7, 0.021)
    m.ball(0.0215, (0.02, y * 1.3, -0.47 + abs(y) * 0.5), SKIN, n=7)
m.tube([(0, 0.06, -0.3), (0.02, 0.105, -0.33), (0.03, 0.12, -0.37)], 0.026, SKIN, "toy", 7, 0.02)

# ---------- china. White, with the piece's own color and a gold rim. Kept light: there are hundreds of each ----------
WHITE, N = "ffffff", 18


def china(m, rows, n=N, wave=None):
    """(radius, height, material of the band that ends here), from the middle of the foot, over the rim and down to the
    middle inside. One closed shape, so that inside and outside are told apart correctly."""
    first = len(m.m)
    m.lathe([(r, z) for r, z, _ in rows], col=WHITE, mat="china", n=n, wave=wave)
    k = first
    for (r0, _, _), (r1, _, mat) in zip(rows, rows[1:]):
        for _ in range(n):
            m.m[k] = MATS.index(mat)
            k += 1
    assert k == len(m.m), (k, len(m.m))


def flower(m, at, rot, r):
    for i in range(5):
        a = i / 5 * TAU
        v = Euler([math.radians(x) for x in rot]).to_matrix() @ Vector((math.cos(a) * r * 0.62, math.sin(a) * r * 0.62, 0))
        m.ball(r * 0.42, tuple(Vector(at) + v), WHITE, "paint", scale=(1, 1, 0.3), rot=rot, n=6)
    m.ball(r * 0.34, at, WHITE, "gold", scale=(1, 1, 0.55), rot=rot, n=6)


C, B, G = "china", "paint", "gold"
m = Model("cup", 0.35, 0.15)
china(m, [(0, 0, C), (0.052, 0, C), (0.056, 0.012, G), (0.05, 0.022, C), (0.088, 0.05, C), (0.108, 0.09, C), (0.113, 0.13, B), (0.124, 0.172, B), (0.128, 0.182, G), (0.118, 0.18, G), (0.1, 0.1, C), (0.06, 0.04, C), (0, 0.032, C)])
m.tube([(0.108, 0, 0.145), (0.155, 0, 0.158), (0.18, 0, 0.12), (0.155, 0, 0.075), (0.1, 0, 0.066)], 0.014, WHITE, "china", 6)
m = Model("bowl", 0.35, 0.15)
china(m, [(0, 0, C), (0.066, 0, C), (0.07, 0.016, B), (0.064, 0.026, C), (0.12, 0.062, C), (0.148, 0.1, B), (0.156, 0.12, B), (0.166, 0.158, C), (0.17, 0.166, G), (0.158, 0.163, G), (0.138, 0.1, C), (0.09, 0.05, C), (0, 0.038, C)])
m = Model("plate", 0.25, 0.1)
bm_rows = [(0, 0, C), (0.07, 0, C), (0.076, 0.008, C), (0.125, 0.022, C), (0.172, 0.04, C), (0.177, 0.046, G), (0.17, 0.049, G), (0.128, 0.032, B), (0.12, 0.028, G), (0.08, 0.014, C), (0, 0.013, C)]
china(m, bm_rows, 24, lambda a, z: 1 + (0.022 * math.cos(a * 8) if z > 0.03 else 0))
flower(m, (0, 0, 0.017), (0, 0, 0), 0.052)
# it stands on its edge, leaning back a little: turn everything round
t = Matrix.Translation((0, 0, 0.17)) @ Euler((math.radians(74), 0, 0)).to_matrix().to_4x4()
m.v = [t @ v for v in m.v]
m = Model("teapot", 0.35, 0.18)
china(m, [(0, 0, C), (0.085, 0, C), (0.09, 0.014, G), (0.082, 0.024, C), (0.135, 0.06, C), (0.166, 0.105, C), (0.172, 0.14, B), (0.166, 0.172, B), (0.135, 0.212, C), (0.09, 0.236, C), (0.094, 0.244, G), (0.088, 0.252, B), (0.06, 0.272, B), (0.022, 0.284, C), (0.018, 0.292, C), (0.03, 0.306, G), (0.024, 0.325, G), (0, 0.331, G)])
m.tube([(-0.14, 0, 0.19), (-0.21, 0, 0.215), (-0.25, 0, 0.17), (-0.235, 0, 0.11), (-0.155, 0, 0.08)], 0.017, WHITE, "china", 7)
m.tube([(0.14, 0, 0.09), (0.2, 0, 0.12), (0.235, 0, 0.18), (0.275, 0, 0.225)], 0.036, WHITE, "china", 9, 0.017)
m.ball(0.02, (0.275, 0, 0.226), WHITE, "gold", scale=(1, 1, 0.5), rot=(0, 40, 0), n=8)
m = Model("vase", 0.35, 0.18)
china(m, [(0, 0, C), (0.07, 0, C), (0.076, 0.014, G), (0.066, 0.026, C), (0.105, 0.08, B), (0.128, 0.13, C), (0.136, 0.19, C), (0.128, 0.235, C), (0.12, 0.25, G), (0.092, 0.29, B), (0.056, 0.33, B), (0.05, 0.37, C), (0.064, 0.41, C), (0.094, 0.432, C), (0.098, 0.438, G), (0.088, 0.44, G), (0.05, 0.4, C), (0, 0.36, C)])
for q in (-1, 1):
    flower(m, (0, q * 0.137, 0.185), (-q * 90, 0, 0), 0.05)
m = Model("jug", 0.35, 0.18)
china(m, [(0, 0, C), (0.075, 0, C), (0.08, 0.012, G), (0.07, 0.022, C), (0.11, 0.07, C), (0.122, 0.12, B), (0.112, 0.17, B), (0.075, 0.225, C), (0.066, 0.26, C), (0.085, 0.31, C), (0.092, 0.32, G), (0.08, 0.318, G), (0.05, 0.25, C), (0, 0.22, C)], wave=lambda a, z: 1 + (0.35 * max(0, math.cos(a)) ** 6 if z > 0.28 else 0))
m.tube([(-0.075, 0, 0.29), (-0.15, 0, 0.3), (-0.185, 0, 0.22), (-0.16, 0, 0.13), (-0.105, 0, 0.1)], 0.014, WHITE, "gold", 7)
m = Model("swan", 0.35, 0.18)
m.ball(0.13, (-0.02, 0, 0.115), WHITE, "china", scale=(1.25, 0.88, 0.8), n=16)
m.tube([(0.1, 0, 0.13), (0.165, 0, 0.19), (0.13, 0, 0.255), (0.115, 0, 0.3), (0.15, 0, 0.335)], 0.036, WHITE, "china", 9, 0.024)
m.ball(0.038, (0.16, 0, 0.33), WHITE, "china", scale=(1.2, 0.9, 0.9), n=10)
m.lathe([(0, 0), (0.017, 0), (0, 0.05)], (0.195, 0, 0.325), WHITE, "gold", (0, 105, 0), 8)
for q in (-1, 1):
    for k in range(3):
        m.ball(0.1 - k * 0.018, (-0.06 - k * 0.035, q * (0.095 - k * 0.006), 0.15 + k * 0.032), WHITE, "paint" if k != 1 else "china", scale=(1.25, 0.24, 0.62), rot=(0, 24, 0), n=10)
    m.ball(0.007, (0.178, q * 0.028, 0.34), "20140f", "gloss", n=5)
m.lathe([(0, 0), (0.1, 0), (0.105, 0.012), (0.08, 0.03), (0, 0.03)], (0, 0, 0), WHITE, "gold", n=16)
m = Model("piggy", 0.35, 0.18)
m.ball(0.135, (0, 0, 0.14), WHITE, "paint", scale=(1.2, 0.95, 0.9), n=18)
m.lathe([(0, 0), (0.05, 0), (0.054, 0.015), (0.045, 0.045), (0, 0.045)], (0.145, 0, 0.14), WHITE, "china", (0, 90, 0), 14)
m.box((0.075, 0.016, 0.02), (0, 0, 0.262), "20140f", "matt", edge=0.004, seg=1)
for q in (-1, 1):
    m.ball(0.013, (0.192, q * 0.02, 0.142), "a24a55", "matt", n=6)
    m.ball(0.016, (0.135, q * 0.06, 0.185), "20140f", "gloss", n=8)
    m.lathe([(0, 0), (0.04, 0), (0.026, 0.035), (0, 0.062)], (0.07, q * 0.075, 0.235), WHITE, "paint", (-q * 20, 15, 0), 8, (0.5, 1, 1))
    for x in (-0.075, 0.075):
        m.lathe([(0, 0), (0.032, 0), (0.036, 0.06), (0, 0.06)], (x, q * 0.06, 0), WHITE, "paint", n=9)
m.tube([(-0.15, 0, 0.16), (-0.185, 0.02, 0.18), (-0.18, -0.015, 0.2), (-0.2, 0, 0.22)], 0.01, WHITE, "gold", 5)
m = Model("cakestand", 0.35, 0.2)  # three floors of little cakes
for z, r in ((0.05, 0.31), (0.23, 0.225), (0.38, 0.14)):
    china(m, [(0, z, C), (0.06, z, C), (r * 0.9, z + 0.012, C), (r, z + 0.03, B), (r, z + 0.04, G), (r * 0.88, z + 0.026, C), (0, z + 0.02, C)], 24, lambda a, y: 1)
    for k in range(max(4, round(r * 24))):
        a = k / max(4, round(r * 24)) * TAU
        m.ball(0.032, (math.cos(a) * r * 0.72, math.sin(a) * r * 0.72, z + 0.042), WHITE, "paint" if k % 2 else "gold", scale=(1, 1, 0.85), n=7)
m.lathe([(0, 0), (0.12, 0), (0.125, 0.012), (0.04, 0.05), (0.022, 0.12), (0.03, 0.2), (0.02, 0.3), (0.025, 0.42), (0, 0.45)], (0, 0, 0), WHITE, "gold", n=12)
m = Model("bust", 0.4, 0.25)  # the owner's own likeness. He is very fond of it
china(m, [(0, 0, C), (0.15, 0, C), (0.16, 0.02, G), (0.14, 0.05, B), (0.1, 0.075, C), (0.09, 0.12, G), (0.1, 0.13, C), (0, 0.14, C)], 24)
fuse(m, [((0, 0, 0.18), 0.1, (0.9, 1.9, 0.7)), ((0, 0, 0.27), 0.075, (1, 1, 1)), ((0.01, 0, 0.42), 0.13, (0.97, 0.93, 1.12)), ((0.03, 0.045, 0.37), 0.08, (1, 1, 0.9)), ((0.03, -0.045, 0.37), 0.08, (1, 1, 0.9)), ((0.145, 0, 0.405), 0.035, (1, 1, 1))], WHITE, "china", voxel=0.014, smooth=6, faces=1100)
for q in (-1, 1):
    m.tube([(0.14, 0, 0.372), (0.145, q * 0.035, 0.368), (0.125, q * 0.07, 0.355), (0.1, q * 0.095, 0.38)], 0.022, WHITE, "gold", 7, 0.006)
    m.ball(0.04, (-0.02, q * 0.125, 0.45), WHITE, "gold", n=8)
    m.ball(0.017, (0.122, q * 0.05, 0.452), "8f8578", "matt", scale=(0.5, 1, 1.2), n=7)
    m.ball(0.032, (0.115, q * 0.034, 0.215), WHITE, "paint", scale=(0.5, 1.2, 0.8), n=8)
m = Model("poodle", 0.45, 0.3)  # nearly as tall as the bull, and very well groomed
for x, r in ((0.2, 0.05), (-0.2, 0.055)):
    for q in (-1, 1):
        m.tube([(x, q * 0.1, 0.5), (x, q * 0.105, 0.3), (x, q * 0.105, 0.05)], r, WHITE, "china", 9, 0.036)
        m.ball(0.085, (x, q * 0.105, 0.13), WHITE, "paint", scale=(1, 1, 0.85), n=12)
        m.ball(0.05, (x + 0.035, q * 0.105, 0.035), WHITE, "china", scale=(1.4, 1, 0.7), n=9)
m.ball(0.2, (-0.08, 0, 0.55), WHITE, "china", scale=(1.35, 0.8, 0.8), n=16)
for x, y, z, r in ((0.17, 0, 0.6, 0.21), (0.2, 0.1, 0.55, 0.14), (0.2, -0.1, 0.55, 0.14), (0.24, 0, 0.72, 0.15), (-0.27, 0.09, 0.56, 0.12), (-0.27, -0.09, 0.56, 0.12)):
    m.ball(r, (x, y, z), WHITE, "paint", n=14)
m.tube([(0.25, 0, 0.75), (0.28, 0, 0.92)], 0.075, WHITE, "china", 10, 0.065)
m.ball(0.105, (0.31, 0, 0.95), WHITE, "china", scale=(1.1, 0.9, 0.95), n=14)
m.tube([(0.38, 0, 0.93), (0.52, 0, 0.895)], 0.052, WHITE, "china", 10, 0.036)
m.ball(0.03, (0.555, 0, 0.905), "20140f", "gloss", n=9)
for x, y, z, r in ((0.27, 0, 1.06, 0.12), (0.33, 0.045, 1.03, 0.085), (0.33, -0.045, 1.03, 0.085), (0.22, 0.05, 1.03, 0.085), (0.22, -0.05, 1.03, 0.085)):
    m.ball(r, (x, y, z), WHITE, "paint", n=12)
for q in (-1, 1):
    for z, r in ((0.94, 0.06), (0.86, 0.07), (0.78, 0.06)):
        m.ball(r, (0.26, q * 0.125, z), WHITE, "paint", scale=(0.8, 0.6, 1), n=10)
    m.ball(0.016, (0.4, q * 0.055, 0.985), "20140f", "gloss", n=8)
m.lathe([(0.075, -0.015), (0.09, -0.012), (0.09, 0.012), (0.075, 0.015)], (0.267, 0, 0.84), WHITE, "gold", (0, 10, 0), 16)
m.tube([(-0.32, 0, 0.62), (-0.38, 0, 0.75), (-0.38, 0, 0.86)], 0.025, WHITE, "china", 7)
m.ball(0.085, (-0.38, 0, 0.92), WHITE, "paint", n=12)
m.box((0.72, 0.36, 0.04), (0, 0, 0.0), WHITE, "gold", edge=0.015, seg=2)
m = Model("floorvase", 0.45, 0.35)  # a vase to stand on the floor, up to the bull's chin
china(m, [(0, 0, C), (0.17, 0, C), (0.18, 0.03, G), (0.15, 0.06, C), (0.2, 0.2, B), (0.24, 0.27, G), (0.29, 0.45, C), (0.315, 0.65, C), (0.29, 0.85, C), (0.24, 0.97, G), (0.22, 1.0, B), (0.14, 1.12, B), (0.11, 1.2, G), (0.105, 1.28, C), (0.14, 1.38, C), (0.215, 1.43, B), (0.225, 1.45, G), (0.2, 1.45, G), (0.09, 1.28, C), (0, 1.2, C)], 30)
for i in range(4):
    a = i * 90
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    flower(m, (c * 0.312, s * 0.312, 0.66), (0, 90, a), 0.12)
    m.tube([(c * 0.317, s * 0.317, 0.58), (c * 0.3 - s * 0.05, s * 0.3 + c * 0.05, 0.48), (c * 0.3, s * 0.3, 0.4)], 0.011, WHITE, "gold", 5)
m = Model("teaset", 0.35, 0.15)  # a cup on its saucer, with a spoon
china(m, [(0, 0, C), (0.07, 0, C), (0.15, 0.022, B), (0.158, 0.03, G), (0.145, 0.03, C), (0.06, 0.014, C), (0, 0.014, C)], 20)
china(m, [(0, 0.016, C), (0.045, 0.016, C), (0.05, 0.028, C), (0.085, 0.07, B), (0.1, 0.12, C), (0.112, 0.175, C), (0.115, 0.182, G), (0.104, 0.18, C), (0.085, 0.1, C), (0, 0.06, C)], 18)
m.tube([(0.1, 0, 0.15), (0.155, 0, 0.158), (0.165, 0, 0.11), (0.09, 0, 0.075)], 0.012, WHITE, "gold", 6)
m.tube([(-0.05, 0.125, 0.036), (0.06, 0.125, 0.036)], 0.007, WHITE, "gold", 5)
m = Model("caddy", 0.35, 0.18)  # a square tea jar with a domed lid
m.box((0.18, 0.18, 0.2), (0, 0, 0.115), WHITE, "paint", edge=0.035, seg=3)
for a in range(4):
    m.box((0.012, 0.11, 0.12), (math.cos(a * TAU / 4) * 0.09, math.sin(a * TAU / 4) * 0.09, 0.115), WHITE, "china", (0, 0, a * 90), edge=0.004, seg=1)
china(m, [(0, 0.2, C), (0.085, 0.2, C), (0.09, 0.215, G), (0.08, 0.225, G), (0.07, 0.25, C), (0.04, 0.275, C), (0.012, 0.283, G), (0.022, 0.305, G), (0, 0.32, G)], 18)
m.box((0.19, 0.19, 0.02), (0, 0, 0.01), WHITE, "gold", edge=0.006, seg=1)
m = Model("gnome", 0.35, 0.18)  # a garden gnome with a pointed hat
china(m, [(0, 0, C), (0.1, 0, C), (0.105, 0.015, G), (0.095, 0.025, C), (0.1, 0.08, B), (0.085, 0.15, B), (0.055, 0.19, C), (0, 0.2, C)], 18)
m.ball(0.066, (0.005, 0, 0.215), WHITE, "china", n=12)
m.lathe([(0, 0), (0.078, 0), (0.08, 0.015), (0.05, 0.08), (0.02, 0.14), (0, 0.155)], (0, 0, 0.235), WHITE, "paint", (0, -7, 0), 14)
m.ball(0.056, (0.045, 0, 0.165), WHITE, "china", scale=(0.7, 1, 1.25), n=10)
m.ball(0.017, (0.075, 0, 0.222), WHITE, "gold", n=6)
for q in (-1, 1):
    m.ball(0.009, (0.062, q * 0.024, 0.238), "20140f", "gloss", n=5)
    m.ball(0.035, (0.05, q * 0.045, 0.02), WHITE, "gold", scale=(1.4, 1, 0.7), n=8)
    m.tube([(0, q * 0.08, 0.16), (0.04, q * 0.105, 0.11), (0.08, q * 0.06, 0.1)], 0.022, WHITE, "paint", 6, 0.018)
m = Model("egg", 0.4, 0.2)  # a jeweled egg on a gold stand
m.lathe([(0, 0), (0.15, 0), (0.16, 0.015), (0.13, 0.035), (0.045, 0.06), (0.03, 0.1), (0.075, 0.15), (0.12, 0.2), (0.125, 0.215), (0.1, 0.21)], (0, 0, 0), WHITE, "gold", n=18)
m.lathe([(0, 0), (0.09, 0.02), (0.15, 0.08), (0.175, 0.16), (0.165, 0.25), (0.12, 0.34), (0.06, 0.395), (0, 0.41)], (0, 0, 0.165), WHITE, "paint", n=22)
for z, r in ((0.275, 0.171), (0.4, 0.17)):
    m.lathe([(r - 0.008, -0.012), (r + 0.01, -0.012), (r + 0.01, 0.012), (r - 0.008, 0.012)], (0, 0, z), WHITE, "gold", n=22)
for k in range(8):
    a = k / 8 * TAU
    m.ball(0.026, (math.cos(a) * 0.178, math.sin(a) * 0.178, 0.338), WHITE, "china", n=7)
    m.ball(0.014, (math.cos(a + 0.39) * 0.186, math.sin(a + 0.39) * 0.186, 0.338), WHITE, "gold", n=6)
m.ball(0.03, (0, 0, 0.595), WHITE, "gold", n=9)
m = Model("clock", 0.4, 0.22)  # a mantel clock with a round face, facing +x
m.box((0.24, 0.46, 0.06), (0, 0, 0.03), WHITE, "gold", edge=0.02, seg=2)
m.box((0.2, 0.38, 0.12), (0, 0, 0.11), WHITE, "china", edge=0.03, seg=3)
for q in (-1, 1):
    m.tube([(0, q * 0.2, 0.15), (0, q * 0.235, 0.24), (0, q * 0.17, 0.31), (0, q * 0.2, 0.42)], 0.034, WHITE, "paint", 8, 0.02)
    m.ball(0.035, (0, q * 0.205, 0.44), WHITE, "gold", n=8)
m.lathe([(0, -0.08), (0.17, -0.08), (0.185, -0.05), (0.185, 0.05), (0.17, 0.08), (0, 0.08)], (0, 0, 0.33), WHITE, "paint", (0, 90, 0), 24)
m.lathe([(0.13, 0), (0.158, 0), (0.158, 0.03), (0.13, 0.03)], (0.075, 0, 0.33), WHITE, "gold", (0, 90, 0), 24)
m.lathe([(0, 0), (0.135, 0), (0.135, 0.012), (0, 0.014)], (0.078, 0, 0.33), WHITE, "china", (0, 90, 0), 20)
m.box((0.012, 0.016, 0.1), (0.097, 0, 0.37), "20140f", "matt", edge=0.0)
m.box((0.012, 0.075, 0.016), (0.097, 0.034, 0.33), "20140f", "matt", edge=0.0)
m.lathe([(0, 0), (0.07, 0), (0.05, 0.035), (0.02, 0.06), (0, 0.08)], (0, 0, 0.505), WHITE, "gold", n=12)
m = Model("lion", 0.45, 0.3)  # a guardian lion with a curly mane and a paw on a ball, facing +x
m.box((0.5, 0.36, 0.07), (0, 0, 0.035), WHITE, "gold", edge=0.02, seg=2)
fuse(m, [((-0.12, 0, 0.18), (0.04, 0, 0.32), 0.13, 0.12), ((0.09, 0, 0.47), 0.135, (1, 1.05, 1)), ((0.2, 0, 0.43), 0.075, (1, 1.2, 0.8)), ((-0.12, 0.11, 0.13), 0.085, (1.2, 0.8, 0.9)), ((-0.12, -0.11, 0.13), 0.085, (1.2, 0.8, 0.9)),
         ((0.08, 0.09, 0.3), (0.13, 0.1, 0.1), 0.055, 0.05), ((0.08, -0.09, 0.3), (0.18, -0.1, 0.2), 0.055, 0.05)], WHITE, "china", voxel=0.018, smooth=6, faces=1300)
for k in range(12):
    a = k / 12 * TAU
    m.ball(0.048, (0.045, math.cos(a) * 0.135, 0.485 + math.sin(a) * 0.135), WHITE, "paint", n=7)
for y, z in ((-0.07, 0.36), (0.07, 0.36), (0, 0.335)):
    m.ball(0.045, (0.1, y, z), WHITE, "paint", n=7)
m.ball(0.075, (0.18, -0.1, 0.14), WHITE, "paint", n=10)
m.tube([(-0.2, 0, 0.16), (-0.27, 0, 0.27), (-0.22, 0, 0.38)], 0.03, WHITE, "paint", 7, 0.055)
for q in (-1, 1):
    m.ball(0.02, (0.205, q * 0.055, 0.515), "20140f", "gloss", n=6)
m.ball(0.028, (0.272, 0, 0.455), WHITE, "gold", n=7)
m = Model("likeness", 0.45, 0.3)  # a very flattering statue of a bull, up on its hind legs, facing +x
m.box((0.46, 0.34, 0.08), (0, 0, 0.04), WHITE, "gold", edge=0.02, seg=2)
fuse(m, [((-0.1, 0, 0.26), (0.05, 0, 0.44), 0.125, 0.135), ((0.15, 0, 0.58), 0.095, (1.05, 1, 1)), ((0.24, 0, 0.55), 0.06, (1.1, 1.15, 0.85)),
         ((-0.12, 0.08, 0.24), (-0.1, 0.09, 0.09), 0.06, 0.045), ((-0.12, -0.08, 0.24), (-0.1, -0.09, 0.09), 0.06, 0.045),
         ((0.1, 0.09, 0.42), (0.24, 0.1, 0.38), 0.045, 0.038), ((0.1, -0.09, 0.42), (0.23, -0.1, 0.46), 0.045, 0.038)], WHITE, "china", voxel=0.018, smooth=6, faces=1300)
for q in (-1, 1):
    m.tube([(0.13, q * 0.07, 0.65), (0.14, q * 0.13, 0.68), (0.17, q * 0.14, 0.74)], 0.022, WHITE, "gold", 6, 0.006)
    m.ball(0.032, (0.1, q * 0.1, 0.61), WHITE, "china", scale=(0.6, 1.4, 0.7), n=7)
    m.ball(0.014, (0.225, q * 0.05, 0.61), "20140f", "gloss", n=6)
m.lathe([(0.1, -0.012), (0.115, 0), (0.1, 0.012)], (0.09, 0, 0.5), WHITE, "gold", (0, 40, 0), 16)
m.tube([(-0.2, 0, 0.26), (-0.27, 0, 0.34), (-0.24, 0, 0.45)], 0.016, WHITE, "gold", 6, 0.026)
# ---------- the showpieces ----------
m = Model("platter", 0.25, 0.1)
china(m, [(0, 0, C), (0.17, 0, C), (0.18, 0.012, G), (0.17, 0.02, C), (0.3, 0.03, C), (0.4, 0.052, B), (0.42, 0.06, G), (0.405, 0.068, G), (0.3, 0.046, B), (0.285, 0.044, G), (0.2, 0.034, C), (0, 0.034, C)], 40, lambda a, z: 1 + (0.03 * abs(math.cos(a * 6)) if z > 0.045 else 0))
m = Model("tureen", 0.4, 0.25)  # a soup bowl with a lid, for a very large family
china(m, [(0, 0, C), (0.2, 0, C), (0.215, 0.02, G), (0.17, 0.05, C), (0.15, 0.08, B), (0.25, 0.13, C), (0.35, 0.2, C), (0.385, 0.28, C), (0.38, 0.33, B), (0.4, 0.35, G), (0.4, 0.365, G), (0.36, 0.4, B), (0.27, 0.46, C), (0.14, 0.5, C), (0.07, 0.51, G), (0.045, 0.53, C), (0, 0.535, C)], 28, lambda a, z: 1 + (0.035 * abs(math.cos(a * 7)) if 0.1 < z < 0.31 else 0))
m.ball(0.06, (0, 0, 0.57), WHITE, "gold", scale=(1, 1, 0.9), n=12)
for q in (-1, 1):
    m.tube([(q * 0.35, -0.09, 0.27), (q * 0.45, -0.075, 0.31), (q * 0.49, 0, 0.32), (q * 0.45, 0.075, 0.31), (q * 0.35, 0.09, 0.27)], 0.022, WHITE, "gold", 7)
    flower(m, (0, q * 0.385, 0.235), (-q * 78, 0, 0), 0.075)
m = Model("bigpot", 0.4, 0.25)  # a teapot for thirty
china(m, [(0, 0, C), (0.17, 0, C), (0.185, 0.02, G), (0.165, 0.04, C), (0.27, 0.09, C), (0.35, 0.17, C), (0.375, 0.26, B), (0.36, 0.34, B), (0.345, 0.355, G), (0.29, 0.41, C), (0.19, 0.45, C), (0.195, 0.465, G), (0.18, 0.48, B), (0.11, 0.515, B), (0.05, 0.53, C), (0, 0.533, C)], 28)
m.ball(0.05, (0, 0, 0.57), WHITE, "gold", n=12)
m.tube([(-0.29, 0, 0.37), (-0.42, 0, 0.42), (-0.52, 0, 0.35), (-0.5, 0, 0.22), (-0.33, 0, 0.15)], 0.032, WHITE, "gold", 9)
m.tube([(0.3, 0, 0.15), (0.42, 0, 0.2), (0.49, 0, 0.33), (0.58, 0, 0.43)], 0.075, WHITE, "china", 12, 0.034)
m.lathe([(0, 0), (0.044, 0), (0.048, 0.012), (0.044, 0.024), (0, 0.024)], (0.572, 0, 0.42), WHITE, "gold", (0, 42, 0), 12)
for q in (-1, 1):
    flower(m, (0, q * 0.36, 0.2), (-q * 82, 0, 0), 0.085)
m = Model("urn", 0.4, 0.25)
china(m, [(0, 0, C), (0.14, 0, C), (0.15, 0.025, G), (0.12, 0.045, C), (0.07, 0.08, B), (0.06, 0.11, G), (0.13, 0.17, C), (0.21, 0.27, C), (0.245, 0.37, C), (0.24, 0.43, B), (0.2, 0.5, B), (0.19, 0.51, G), (0.12, 0.57, C), (0.09, 0.62, C), (0.1, 0.68, B), (0.16, 0.735, C), (0.17, 0.75, G), (0.15, 0.755, G), (0.08, 0.68, C), (0, 0.64, C)], 26)
for q in (-1, 1):
    m.tube([(q * 0.1, 0, 0.64), (q * 0.2, 0, 0.69), (q * 0.29, 0, 0.62), (q * 0.29, 0, 0.5), (q * 0.22, 0, 0.42)], 0.022, WHITE, "gold", 8)
    flower(m, (0, q * 0.236, 0.33), (-q * 84, 0, 0), 0.085)
m = Model("samovar", 0.4, 0.25)  # a tea urn on feet, with a tap and a small pot on top
china(m, [(0, 0.04, C), (0.15, 0.04, G), (0.16, 0.07, G), (0.09, 0.1, C), (0.08, 0.14, C), (0.18, 0.2, B), (0.235, 0.3, C), (0.25, 0.4, C), (0.225, 0.48, C), (0.2, 0.5, G), (0.21, 0.52, G), (0.14, 0.545, B), (0.08, 0.56, C), (0, 0.565, C)], 28)
china(m, [(0, 0.56, C), (0.06, 0.56, C), (0.1, 0.61, B), (0.095, 0.66, C), (0.05, 0.69, G), (0.045, 0.7, C), (0.015, 0.72, G), (0.022, 0.74, G), (0, 0.755, G)], 18)
m.tube([(0.09, 0, 0.61), (0.14, 0, 0.64), (0.16, 0, 0.685)], 0.022, WHITE, "china", 7, 0.012)
for i in range(4):
    a = i / 4 * TAU + TAU / 8
    m.ball(0.035, (math.cos(a) * 0.13, math.sin(a) * 0.13, 0.03), WHITE, "gold", n=9)
m.tube([(0.22, 0, 0.27), (0.3, 0, 0.27), (0.315, 0, 0.22)], 0.018, WHITE, "gold", 7)
m.box((0.02, 0.09, 0.016), (0.285, 0, 0.305), WHITE, "gold", edge=0.005, seg=1)
for q in (-1, 1):
    m.tube([(0, q * 0.22, 0.45), (0, q * 0.31, 0.47), (0, q * 0.33, 0.38), (0, q * 0.245, 0.34)], 0.018, WHITE, "gold", 7)
    m.ball(0.06, (0.01, q * 0.238, 0.39), WHITE, "paint", scale=(1, 0.3, 1), n=9)
m = Model("cake", 0.4, 0.25)  # three layers of porcelain, with roses. Nobody may eat it
for r, z, h in ((0.31, 0.03, 0.16), (0.215, 0.19, 0.14), (0.13, 0.33, 0.12)):
    china(m, [(0, z, C), (r, z, B), (r * 1.03, z + 0.02, B), (r, z + 0.035, C), (r, z + h - 0.03, C), (r * 1.02, z + h - 0.01, B), (r * 0.94, z + h, B), (0, z + h, C)], 26)
    for k in range(round(r * 38)):
        a = k / round(r * 38) * TAU
        m.ball(0.026, (math.cos(a) * r * 1.02, math.sin(a) * r * 1.02, z + h - 0.02), WHITE, "gold" if k % 3 == 0 else "paint", n=6)
china(m, [(0, 0, C), (0.2, 0, C), (0.33, 0.02, G), (0.32, 0.035, C), (0, 0.035, C)], 26)
flower(m, (0, 0, 0.47), (0, 0, 0), 0.075)
m.ball(0.035, (0, 0, 0.5), WHITE, "gold", n=8)
m = Model("flamingo", 0.45, 0.3)  # as tall as the bull, on one leg
china(m, [(0, 0, C), (0.24, 0, C), (0.25, 0.03, G), (0.2, 0.06, B), (0.07, 0.09, C), (0, 0.1, C)], 24)
m.tube([(0, 0, 0.07), (0.02, 0, 0.38), (-0.01, 0, 0.72)], 0.03, WHITE, "gold", 8, 0.026)
m.tube([(-0.04, 0.09, 0.72), (0.12, 0.1, 0.52), (-0.03, 0.05, 0.42)], 0.026, WHITE, "gold", 7, 0.02)
m.ball(0.045, (0.02, 0, 0.38), WHITE, "gold", n=8)
m.ball(0.2, (-0.03, 0, 0.82), WHITE, "paint", scale=(1.4, 0.88, 0.85), rot=(0, 14, 0), n=20)
for q in (-1, 1):
    for k in range(3):
        m.ball(0.15 - k * 0.022, (-0.07 - k * 0.055, q * (0.155 - k * 0.004), 0.84 + k * 0.03), WHITE, "china" if k == 1 else "paint", scale=(1.35, 0.25, 0.62), rot=(0, 18, 0), n=12)
m.ball(0.09, (-0.32, 0, 0.87), WHITE, "china", scale=(1.3, 0.8, 0.6), rot=(0, 20, 0), n=10)
m.tube([(0.16, 0, 0.87), (0.31, 0, 0.98), (0.3, 0, 1.13), (0.17, 0, 1.23), (0.12, 0, 1.35), (0.18, 0, 1.45), (0.25, 0, 1.45)], 0.075, WHITE, "paint", 11, 0.05)
m.ball(0.085, (0.25, 0, 1.45), WHITE, "paint", scale=(1.15, 0.9, 0.95), n=14)
m.tube([(0.31, 0, 1.45), (0.4, 0, 1.43), (0.42, 0, 1.36)], 0.045, WHITE, "china", 8, 0.02)
m.ball(0.026, (0.42, 0, 1.36), "20140f", "gloss", n=7)
for q in (-1, 1):
    m.ball(0.015, (0.28, q * 0.073, 1.475), "20140f", "gloss", n=7)
m = Model("chair", 0.45, 0.25)  # a dainty tea room chair, facing +x
CH, CH2 = "8a5a34", "734727"
m.lathe([(0, 0.4), (0.2, 0.4), (0.215, 0.42), (0.2, 0.445), (0, 0.445)], col=CH, mat="matt", n=22)
m.lathe([(0, 0.44), (0.19, 0.44), (0.2, 0.465), (0.17, 0.495), (0, 0.505)], col="3f9a8c", mat="toy", n=22)
for x in (0.13, -0.14):
    for q in (-1, 1):
        m.tube([(x, q * 0.13, 0.41), (x * 1.1, q * 0.14, 0.2), (x * 1.35, q * 0.165, 0)], 0.026, CH2, "matt", 8, 0.018)
m.tube([(-0.16, -0.14, 0.42), (-0.2, -0.17, 0.62), (-0.22, -0.14, 0.82), (-0.225, 0, 0.9), (-0.22, 0.14, 0.82), (-0.2, 0.17, 0.62), (-0.16, 0.14, 0.42)], 0.024, CH, "matt", 9)
m.tube([(-0.175, 0, 0.44), (-0.205, 0, 0.6)], 0.014, CH2, "matt", 7)
for q in (-1, 1):
    m.tube([(-0.205, 0, 0.6), (-0.215, q * 0.075, 0.67), (-0.22, q * 0.055, 0.77), (-0.217, 0, 0.74), (-0.205, 0, 0.6)], 0.013, CH2, "matt", 7)
m.ball(0.032, (-0.225, 0, 0.91), "ffc23a", "gold", n=9)
m = Model("throne", 0.4, 0.25)  # a very grand toilet, facing +x
china(m, [(0, 0, C), (0.15, 0, C), (0.155, 0.03, G), (0.11, 0.07, C), (0.09, 0.16, C), (0.15, 0.28, B), (0.21, 0.37, C), (0.225, 0.4, G), (0.17, 0.405, C), (0.1, 0.3, C), (0, 0.27, C)], 24)
m.lathe([(0.13, 0.4), (0.225, 0.4), (0.23, 0.42), (0.22, 0.435), (0.13, 0.43)], (0, 0, 0), WHITE, "paint", n=24)
m.lathe([(0, 0), (0.21, 0), (0.215, 0.012), (0.2, 0.028), (0, 0.03)], (-0.16, 0, 0.62), WHITE, "paint", (0, 80, 0), 22)
m.box((0.15, 0.42, 0.3), (-0.23, 0, 0.6), WHITE, "china", edge=0.04, seg=3)
m.box((0.18, 0.46, 0.04), (-0.23, 0, 0.765), WHITE, "gold", edge=0.015, seg=2)
m.ball(0.03, (-0.23, 0, 0.8), WHITE, "gold", n=8)
m.tube([(-0.17, 0.19, 0.69), (-0.13, 0.19, 0.69), (-0.12, 0.13, 0.68)], 0.012, WHITE, "gold", 6)
m = Model("bath", 0.4, 0.3)  # a bathtub on lion feet, along x
m.lathe([(0, 0.13), (0.24, 0.14), (0.33, 0.24), (0.375, 0.42), (0.4, 0.56), (0.42, 0.585), (0.4, 0.61), (0.365, 0.58), (0.33, 0.4), (0.28, 0.24), (0, 0.2)], (0, 0, 0), WHITE, "china", n=34, scale=(1.55, 0.95, 1.05))
m.lathe([(0.395, 0.585), (0.425, 0.592), (0.425, 0.612), (0.395, 0.618)], (0, 0, 0), WHITE, "gold", n=34, scale=(1.55, 0.95, 1.05))
m.lathe([(0.384, 0.40), (0.392, 0.43), (0.405, 0.5), (0.4, 0.52)], (0, 0, 0), WHITE, "paint", n=34, scale=(1.55, 0.95, 1.05))
for x in (-0.36, 0.36):
    for q in (-1, 1):
        m.tube([(x * 0.85, q * 0.2, 0.22), (x * 1.1, q * 0.3, 0.13), (x, q * 0.27, 0.04)], 0.045, WHITE, "gold", 8, 0.035)
        m.ball(0.055, (x, q * 0.27, 0.035), WHITE, "gold", scale=(1.2, 1, 0.7), n=9)
m.tube([(-0.62, 0, 0.6), (-0.66, 0, 0.82), (-0.55, 0, 0.87), (-0.48, 0, 0.8)], 0.028, WHITE, "gold", 8)
for x, y, z, r in ((0.15, 0.05, 0.6, 0.13), (0.3, -0.08, 0.6, 0.11), (0, -0.1, 0.6, 0.12), (-0.18, 0.06, 0.6, 0.1), (0.36, 0.1, 0.6, 0.09), (0.12, 0.0, 0.68, 0.09)):
    m.ball(r, (x, y, z), WHITE, "china", n=10)
m = Model("elephant", 0.45, 0.35)  # nearly as tall as the bull, dressed for a parade, facing +x
fuse(m, [((-0.22, 0, 0.72), (0.14, 0, 0.74), 0.3, 0.29), ((0.3, 0, 0.96), 0.225, (1, 0.95, 1.05)), ((0.42, 0, 0.88), (0.6, 0, 0.62), 0.12, 0.08), ((0.6, 0, 0.62), (0.66, 0, 0.4), 0.08, 0.06), ((0.66, 0, 0.4), (0.78, 0, 0.36), 0.06, 0.05),
         ((0.16, 0.16, 0.6), (0.17, 0.17, 0.1), 0.115, 0.105), ((0.16, -0.16, 0.6), (0.17, -0.17, 0.1), 0.115, 0.105), ((-0.3, 0.16, 0.6), (-0.31, 0.17, 0.1), 0.12, 0.105), ((-0.3, -0.16, 0.6), (-0.31, -0.17, 0.1), 0.12, 0.105)], WHITE, "china", voxel=0.03, smooth=8, faces=1700)
for q in (-1, 1):
    m.ball(0.21, (0.21, q * 0.27, 0.95), WHITE, "paint", scale=(0.9, 0.2, 1.15), rot=(q * 14, 0, q * 32), n=14)
    m.tube([(0.42, q * 0.11, 0.8), (0.56, q * 0.15, 0.7), (0.68, q * 0.14, 0.74)], 0.034, WHITE, "gold", 7, 0.012)
    m.ball(0.022, (0.485, q * 0.115, 1.02), "20140f", "gloss", n=7)
    for x in (0.17, -0.31):
        m.lathe([(0.108, 0), (0.122, 0.005), (0.122, 0.04), (0.108, 0.045)], (x, q * 0.17, 0.1), WHITE, "gold", n=14)
m.lathe([(0.0, 0.3), (0.2, 0.27), (0.31, 0.12), (0.325, -0.02), (0.31, -0.03), (0.28, 0.1), (0, 0.26)], (-0.08, 0, 0.75), WHITE, "paint", n=26, scale=(0.85, 1, 1))
m.lathe([(0.317, -0.03), (0.333, -0.03), (0.333, 0.01), (0.318, 0.01)], (-0.08, 0, 0.75), WHITE, "gold", n=26, scale=(0.85, 1, 1))
m.lathe([(0, 0), (0.14, 0), (0.15, 0.03), (0.12, 0.09), (0.1, 0.14)], (-0.08, 0, 1.03), WHITE, "china", n=18)
m.lathe([(0.1, 0.14), (0.16, 0.15), (0.1, 0.21), (0.03, 0.27), (0, 0.32)], (-0.08, 0, 1.03), WHITE, "gold", n=18)
flower(m, (0.5, 0, 1.08), (0, 60, 0), 0.075)
m.box((0.95, 0.52, 0.045), (0, 0, 0.02), WHITE, "gold", edge=0.015, seg=2)
m = Model("crate", 0.5, 0.2)  # 0.76 each way
W1, W2, W3 = "b98a52", "9a6c3a", "d0a468"
m.box((0.68, 0.68, 0.7), (0, 0, 0.38), "7d5630", "matt", edge=0.0)
for a in range(4):
    c, s = math.cos(a * TAU / 4), math.sin(a * TAU / 4)
    for k in range(4):
        m.box((0.03, 0.72, 0.15), (c * 0.35, s * 0.35, 0.115 + k * 0.177), W1 if (k + a) % 2 else W3, "matt", (0, 0, a * 90), edge=0.008, seg=1)
    for q in (-1, 1):
        m.box((0.035, 0.09, 0.76), (c * 0.367 - s * q * 0.325, s * 0.367 + c * q * 0.325, 0.38), W2, "matt", (0, 0, a * 90), edge=0.008, seg=1)
    m.box((0.028, 0.08, 0.86), (c * 0.366, s * 0.366, 0.38), W2, "matt", (45 if a % 2 else -45, 0, a * 90), edge=0.006, seg=1)
for k in range(4):
    m.box((0.76, 0.17, 0.035), (0, (k - 1.5) * 0.19, 0.745), W3 if k % 2 else W1, "matt", edge=0.008, seg=1)
m.box((0.012, 0.2, 0.13), (0.392, 0, 0.39), "f4ead6", "matt", edge=0.0)
m.box((0.014, 0.05, 0.07), (0.394, -0.04, 0.39), "c8404a", "matt", edge=0.0)
m.box((0.014, 0.05, 0.07), (0.394, 0.04, 0.39), "c8404a", "matt", edge=0.0)
m = Model("barrel", 0.45, 0.25)
m.lathe([(0, 0.0), (0.2, 0.0), (0.215, 0.02), (0.27, 0.22), (0.285, 0.36), (0.27, 0.5), (0.215, 0.7), (0.2, 0.72), (0.19, 0.7), (0, 0.69)], col="a4683a", mat="matt", n=20, wave=lambda a, z: 1 - 0.018 * (math.cos(a * 10) > 0.8))
for z, r in ((0.09, 0.243), (0.24, 0.279), (0.48, 0.279), (0.63, 0.243)):
    m.lathe([(r - 0.012, -0.025), (r + 0.006, -0.025), (r + 0.006, 0.025), (r - 0.012, 0.025)], (0, 0, z), "4a5560", "gold", n=20)
m = Model("stool", 0.45, 0.25)
m.lathe([(0, 0.335), (0.185, 0.335), (0.2, 0.35), (0.2, 0.37), (0, 0.37)], col="8a5a34", mat="matt", n=22)
m.lathe([(0, 0.36), (0.19, 0.36), (0.205, 0.385), (0.19, 0.42), (0.12, 0.438), (0, 0.442)], col="c8404a", mat="toy", n=22)
for i in range(3):
    a = i / 3 * TAU
    c, s = math.cos(a), math.sin(a)
    m.tube([(c * 0.12, s * 0.12, 0.34), (c * 0.15, s * 0.15, 0.17), (c * 0.175, s * 0.175, 0.0)], 0.03, "8a5a34", "matt", 8, 0.022)
    m.ball(0.026, (c * 0.175, s * 0.175, 0.02), "ffc23a", "gold", n=8)


# ---------- the shop's furniture ----------
WOOD, WOOD2, WOOD3, CLOTH, CREAM = "a4683a", "85502b", "c08a52", "e8707a", "fff1df"
L, D, H = 2.4, 0.5, 2.1
BOARDS = (0.15, 0.65, 1.15, 1.65)


def shelf(name, long, wall):
    """Runs along y, open on both sides if it stands free. A wall shelf has a back and faces +x."""
    m = Model(name, 0.5, 0.35)
    for q in (-1, 1):
        y = q * (long / 2)
        m.box((D, 0.07, H), (0, y, H / 2), WOOD, "matt", edge=0.018, seg=2)
        for x in (-0.13, 0.13):
            m.box((0.16, 0.02, H - 0.42), (x, y + q * 0.037, H / 2 + 0.02), WOOD2, "matt", edge=0.008, seg=1)
        m.ball(0.075, (0, y, H + 0.13), "ffc23a", "gold", n=12)
        m.lathe([(0, 0), (0.06, 0), (0.035, 0.05), (0, 0.06)], (0, y, H + 0.03), WOOD2, "matt", n=12)
    for z in BOARDS:
        m.box((D + 0.02, long - 0.05, 0.05), (0, 0, z - 0.028), WOOD3, "matt", edge=0.014, seg=2)
        for s in ((1,) if wall else (-1, 1)):
            m.box((0.018, long - 0.07, 0.018), (s * (D / 2 + 0.012), 0, z - 0.028), "ffc23a", "gold", edge=0.004, seg=1)
    m.box((D + 0.08, long + 0.14, 0.06), (0, 0, H), WOOD2, "matt", edge=0.02, seg=2)
    m.box((D + 0.02, long, 0.1), (0, 0, 0.05), WOOD2, "matt", edge=0.015, seg=1)
    # scallops under the top board
    n = max(4, round(long / 0.3))
    for i in range(n):
        for s in ((1,) if wall else (-1, 1)):
            m.lathe([(0, 0), (long / n / 2, 0), (long / n / 2, 0.025), (0, 0.025)], (s * (D / 2 - 0.0125 + 0.0125 * s), (i + 0.5 - n / 2) * long / n, H - 0.03), WOOD2, "matt", (0, 90 if s > 0 else -90, 0), 12)
    if wall:
        m.box((0.03, long, H), (-D / 2 + 0.015, 0, H / 2), "6f8f86", "matt", edge=0.0)


shelf("shelf", L, False)
shelf("shelf_wall", L, True)
shelf("shelf_short", 1.5, True)
m = Model("table", 0.5, 0.4)  # radius 0.9, scaled for the smaller one
m.lathe([(0, 0.79), (0.84, 0.79), (0.86, 0.81), (0.84, 0.835), (0, 0.835)], col=WOOD, mat="matt", n=36)
fold = lambda a, z: 1 + max(0, 0.82 - z) * (0.16 * math.cos(a * 13) + 0.05 * math.cos(a * 5 + 1))
m.lathe([(0, 0.85), (0.6, 0.85), (0.62, 0.852), (0.68, 0.852), (0.7, 0.85), (0.86, 0.848), (0.9, 0.825), (0.92, 0.74), (0.935, 0.62), (0.945, 0.56), (0.95, 0.5), (0.935, 0.5), (0.905, 0.7), (0.88, 0.8), (0.85, 0.83)], col=CLOTH, n=78, wave=fold, paint=lambda p: CREAM if 0.6 < math.hypot(p.x, p.y) < 0.7 and p.z > 0.84 or p.z < 0.57 else CLOTH)
m.lathe([(0, 0.0), (0.1, 0.02), (0.11, 0.12), (0.075, 0.22), (0.12, 0.36), (0.13, 0.46), (0.08, 0.58), (0.11, 0.72), (0.3, 0.79), (0, 0.79)], (0, 0, 0.02), WOOD2, "matt", n=16)
for i in range(4):
    a = i / 4 * TAU + 0.4
    c, s = math.cos(a), math.sin(a)
    m.tube([(c * 0.06, s * 0.06, 0.2), (c * 0.24, s * 0.24, 0.17), (c * 0.4, s * 0.4, 0.06), (c * 0.5, s * 0.5, 0.035)], 0.05, WOOD2, "matt", 9, 0.032)
    m.ball(0.045, (c * 0.51, s * 0.51, 0.04), "ffc23a", "gold", n=9)
m = Model("stand", 0.5, 0.3)  # radius 0.36
m.lathe([(0, 0.79), (0.34, 0.79), (0.362, 0.81), (0.35, 0.845), (0.3, 0.85), (0, 0.85)], col=WOOD, mat="matt", n=26)
m.lathe([(0, 0.852), (0.27, 0.852), (0.275, 0.857), (0, 0.858)], col=CREAM, n=32, wave=lambda a, z: 1 + 0.06 * abs(math.cos(a * 8)))
m.lathe([(0, 0), (0.22, 0), (0.24, 0.03), (0.2, 0.07), (0.08, 0.1), (0.05, 0.18), (0.075, 0.3), (0.045, 0.42), (0.06, 0.6), (0.05, 0.7), (0.16, 0.79), (0, 0.79)], col=WOOD2, mat="matt", n=18)
m = Model("teatable", 0.5, 0.4)  # radius 0.95, bare. Its cloth is drawn by the game
m.lathe([(0, 0.775), (0.9, 0.775), (0.945, 0.795), (0.95, 0.82), (0.93, 0.838), (0, 0.838)], col=WOOD, mat="matt", n=40)
m.lathe([(0.55, 0.8385), (0.6, 0.841), (0.65, 0.8385)], col=WOOD3, mat="matt", n=40)
m.lathe([(0, 0.0), (0.12, 0.02), (0.13, 0.12), (0.085, 0.22), (0.14, 0.36), (0.15, 0.46), (0.09, 0.58), (0.12, 0.7), (0.4, 0.775), (0, 0.775)], (0, 0, 0.02), WOOD2, "matt", n=18)
for i in range(4):
    a = i / 4 * TAU + 0.4
    c, s = math.cos(a), math.sin(a)
    m.tube([(c * 0.06, s * 0.06, 0.2), (c * 0.28, s * 0.28, 0.17), (c * 0.48, s * 0.48, 0.06), (c * 0.6, s * 0.6, 0.035)], 0.055, WOOD2, "matt", 9, 0.034)
    m.ball(0.048, (c * 0.61, s * 0.61, 0.04), "ffc23a", "gold", n=9)
m = Model("fan", 0.35, 0.3)  # a ceiling fan. Its origin is the middle of the hub, and it turns round z
m.lathe([(0, -0.17), (0.05, -0.165), (0.13, -0.12), (0.16, -0.05), (0.16, 0.05), (0.11, 0.1), (0.05, 0.13), (0, 0.13)], col="c99038", mat="gold", n=22)
m.ball(0.045, (0, 0, -0.19), "c99038", "gold", n=10)
for i in range(4):
    m.box((0.3, 0.07, 0.022), (math.cos(i * TAU / 4) * 0.26, math.sin(i * TAU / 4) * 0.26, 0), "c99038", "gold", (0, 0, i * 90), edge=0.008, seg=1)
    m.box((0.92, 0.25, 0.028), (math.cos(i * TAU / 4) * 0.84, math.sin(i * TAU / 4) * 0.84, 0.012), WOOD2, "matt", (12, 0, i * 90), edge=0.012, seg=2)
    m.box((0.74, 0.13, 0.034), (math.cos(i * TAU / 4) * 0.84, math.sin(i * TAU / 4) * 0.84, 0.012), WOOD3, "matt", (12, 0, i * 90), edge=0.006, seg=1)
STEEL, STEEL2, ORANGE = "3f6f9c", "2d5378", "e0762c"


def rack(name, long, wall):
    """The same size as a shelf, in steel."""
    m = Model(name, 0.5, 0.35)
    for q in (-1, 1):
        y = q * (long / 2)
        for x in (-0.21, 0.21):
            m.box((0.07, 0.07, H + 0.1), (x, y, H / 2 + 0.05), STEEL, "toy", edge=0.012, seg=1)
            m.box((0.13, 0.13, 0.03), (x, y, 0.015), STEEL2, "toy", edge=0.006, seg=1)
        for k in range(4):
            z = 0.4 + k * 0.5
            m.tube([(-0.2, y, z - 0.2), (0.2, y, z + 0.2)] if k % 2 else [(0.2, y, z - 0.2), (-0.2, y, z + 0.2)], 0.014, STEEL2, "toy", 5)
    for z in BOARDS:
        m.box((D, long - 0.04, 0.035), (0, 0, z - 0.02), "8d98a3", "matt", edge=0.006, seg=1)
        for s in ((1,) if wall else (-1, 1)):
            m.box((0.03, long - 0.05, 0.075), (s * (D / 2 + 0.004), 0, z - 0.045), ORANGE, "toy", edge=0.008, seg=1)
    for s in (-1, 1):
        m.box((0.05, long, 0.06), (s * 0.21, 0, H + 0.02), ORANGE, "toy", edge=0.008, seg=1)
    if wall:
        m.box((0.02, long, H), (-D / 2 + 0.012, 0, H / 2), "56636e", "matt", edge=0.0)


rack("rack", L, False)
rack("rack_wall", L, True)
rack("rack_short", 1.5, True)
m = Model("drum", 0.5, 0.35)  # an empty cable drum used as a table, radius 0.9
for z in (0.05, 0.795):
    m.lathe([(0, -0.045), (0.88, -0.045), (0.9, -0.03), (0.9, 0.03), (0.88, 0.045), (0, 0.045)], (0, 0, z), "b98a52", "matt", n=36)
    for k in range(-4, 5):
        x = k * 0.19
        m.box((0.012, 2 * math.sqrt(max(0.01, 0.86 ** 2 - x * x)), 0.004), (x, 0, z + 0.0455), "8d6234", "matt", edge=0.0)
m.lathe([(0.42, 0.09), (0.42, 0.75)], col="9a6c3a", mat="matt", n=26, wave=lambda a, z: 1 - 0.03 * (math.cos(a * 14) > 0.7))
for i in range(6):
    a = i / 6 * TAU
    m.ball(0.035, (math.cos(a) * 0.55, math.sin(a) * 0.55, 0.842), "4a5560", "gold", scale=(1, 1, 0.4), n=8)
m = Model("post", 0.5, 0.3)  # a barrel on its end with a lid, radius 0.36
m.lathe([(0, 0), (0.24, 0), (0.29, 0.2), (0.31, 0.4), (0.29, 0.6), (0.25, 0.77), (0, 0.77)], col="8a5a34", mat="matt", n=22)
for z, r in ((0.12, 0.275), (0.3, 0.31), (0.52, 0.31), (0.68, 0.28)):
    m.lathe([(r - 0.01, -0.022), (r + 0.006, -0.022), (r + 0.006, 0.022), (r - 0.01, 0.022)], (0, 0, z), "4a5560", "gold", n=22)
m.lathe([(0, 0.775), (0.35, 0.775), (0.362, 0.79), (0.362, 0.835), (0.35, 0.85), (0, 0.85)], col="c08a52", mat="matt", n=26)
m = Model("forklift", 0.5, 0.4)  # facing +x. Its middle is the origin, the forks reach 1.65
YEL, DARK = "f0b429", "2b3038"
m.box((1.25, 0.95, 0.42), (-0.12, 0, 0.46), YEL, "toy", edge=0.09, seg=3)
m.box((0.5, 0.98, 0.62), (-0.52, 0, 0.62), YEL, "toy", edge=0.14, seg=4)
m.box((0.3, 0.99, 0.13), (-0.62, 0, 0.42), DARK, "toy", edge=0.02, seg=1)
for k in range(5):
    m.box((0.06, 0.02, 0.15), (-0.74 + k * 0.1, -0.485, 0.42), YEL if k % 2 else "f6e7c0", "toy", (0, 28, 0), edge=0.0)
m.box((0.36, 0.42, 0.12), (-0.12, 0, 0.74), "7a2f38", "toy", edge=0.05, seg=3)
m.box((0.12, 0.42, 0.42), (-0.32, 0, 0.98), "7a2f38", "toy", (0, -10, 0), edge=0.05, seg=3)
for x in (-0.46, 0.4):
    for q in (-1, 1):
        m.tube([(x, q * 0.42, 0.62), (x * 0.86, q * 0.4, 1.78)], 0.035, DARK, "toy", 8)
m.box((0.98, 0.94, 0.06), (-0.03, 0, 1.8), YEL, "toy", edge=0.025, seg=2)
for k in range(4):
    m.box((0.05, 0.8, 0.02), (-0.36 + k * 0.22, 0, 1.838), DARK, "toy", edge=0.004, seg=1)
m.lathe([(0, 0), (0.07, 0), (0.07, 0.07), (0.045, 0.11), (0, 0.12)], (-0.3, 0, 1.84), "ff8a2a", "glow", n=12)
m.tube([(0.34, 0, 0.66), (0.22, 0, 0.96)], 0.022, DARK, "toy", 7)
m.lathe([(0.12, -0.014), (0.148, 0), (0.12, 0.014)], (0.21, 0, 0.98), DARK, "toy", (0, -28, 0), 16)
for x, r in ((0.36, 0.24), (-0.52, 0.2)):
    for q in (-1, 1):
        m.lathe([(0, -0.09), (r * 0.8, -0.09), (r, -0.06), (r, 0.06), (r * 0.8, 0.09), (0, 0.09)], (x, q * 0.47, r), "20242a", "matt", (90, 0, 0), 20)
        m.lathe([(0, 0), (r * 0.5, 0), (r * 0.42, 0.03), (0, 0.035)], (x, q * 0.56, r), "e8e2d2", "toy", (-90 * q, 0, 0), 14)
for q in (-1, 1):
    m.box((0.08, 0.09, 1.95), (0.66, q * 0.3, 1.02), DARK, "toy", edge=0.012, seg=1)
    m.box((0.98, 0.13, 0.045), (1.19, q * 0.25, 0.14), "8d98a3", "gold", edge=0.012, seg=1)
    m.box((0.05, 0.13, 0.5), (0.73, q * 0.25, 0.36), "8d98a3", "gold", edge=0.012, seg=1)
    m.ball(0.06, (0.5, q * 0.36, 0.7), "fff3c4", "glow", scale=(0.5, 1, 1), n=10)
for z in (0.4, 0.62, 1.9):
    m.box((0.05, 0.72, 0.08), (0.7, 0, z), DARK, "toy", edge=0.01, seg=1)
m = Model("belt", 0.4, 0.3)  # one metre of conveyor along x, 0.8 high
for q in (-1, 1):
    m.box((1.0, 0.06, 0.14), (0, q * 0.4, 0.73), ORANGE, "toy", edge=0.0)
    m.box((0.07, 0.07, 0.68), (0, q * 0.38, 0.34), STEEL2, "toy", edge=0.01, seg=1)
m.box((0.05, 0.76, 0.05), (0, 0, 0.25), STEEL2, "toy", edge=0.0)
for k in range(5):
    m.lathe([(0, -0.37), (0.055, -0.37), (0.055, 0.37), (0, 0.37)], (-0.4 + k * 0.2, 0, 0.735), "a9b3bd", "gold", (90, 0, 0), 10)
m = Model("lever_box", 0.45, 0.25)
m.box((0.3, 0.3, 0.7), (0, 0, 0.35), "56636e", "toy", edge=0.03, seg=2)
m.box((0.32, 0.32, 0.08), (0, 0, 0.6), YEL, "toy", edge=0.01, seg=1)
m.box((0.34, 0.06, 0.04), (0, 0, 0.71), DARK, "toy", edge=0.008, seg=1)
m = Model("lever", 0.2, 0.2)  # turns round y at its foot
m.tube([(0, 0, 0), (0, 0, 0.5)], 0.028, "a9b3bd", "gold", 8)
m.ball(0.085, (0, 0, 0.55), "d9363a", "gloss", n=14)
m = Model("plinth", 0.5, 0.3)  # a dark marble column with gold rings, radius 0.36, 0.85 high
m.lathe([(0, 0), (0.35, 0), (0.355, 0.02), (0.355, 0.09), (0.3, 0.12), (0, 0.12)], col="3b2a3a", mat="gloss", n=8)
m.lathe([(0.25, 0.1), (0.235, 0.2), (0.235, 0.62), (0.255, 0.74)], col="4d3a4c", mat="gloss", n=32, wave=lambda a, z: 1 - 0.05 * (math.cos(a * 10) > 0.3))
for z, r in ((0.135, 0.27), (0.725, 0.268)):
    m.lathe([(r - 0.02, -0.018), (r, -0.012), (r, 0.012), (r - 0.02, 0.018)], (0, 0, z), "e0a030", "gold", n=24)
m.lathe([(0, 0.74), (0.29, 0.74), (0.35, 0.775), (0.36, 0.79), (0.36, 0.84), (0.35, 0.85), (0, 0.85)], col="3b2a3a", mat="gloss", n=8)
m = Model("gong_stand", 0.45, 0.3)  # a red lacquer frame, seen from -y. The disc hangs at 1.25
for q in (-1, 1):
    m.box((0.11, 0.11, 2.2), (q * 0.95, 0, 1.1), "a8282c", "gloss", edge=0.03, seg=2)
    m.box((0.16, 0.8, 0.12), (q * 0.95, 0, 0.06), "7c1c22", "gloss", edge=0.03, seg=2)
    m.ball(0.085, (q * 0.95, 0, 2.27), "e0a030", "gold", n=12)
    m.tube([(q * 0.95, 0, 2.08), (q * 1.12, 0, 2.12), (q * 1.24, 0, 2.27)], 0.055, "a8282c", "gloss", 8, 0.02)
    m.tube([(q * 0.3, 0, 2.03), (q * 0.28, 0, 1.85)], 0.014, "e8d8b0", "matt", 5)
m.box((1.9, 0.12, 0.12), (0, 0, 2.08), "a8282c", "gloss", edge=0.03, seg=2)
m.box((1.8, 0.07, 0.07), (0, 0, 0.3), "7c1c22", "gloss", edge=0.02, seg=1)
m = Model("gong_disc", 0.3, 0.2)  # hangs from its origin, 0.83 above its middle. Faces -y
m.lathe([(0, 0.075), (0.1, 0.07), (0.15, 0.04), (0.2, 0.03), (0.56, 0.02), (0.64, 0.0), (0.7, -0.05), (0.72, -0.05), (0.72, -0.07), (0.62, -0.03), (0, -0.01)], (0, 0, -0.83), "d9992e", "gold", (90, 0, 0), 44)
for r in (0.3, 0.45):
    m.lathe([(r - 0.012, 0.02), (r, 0.034), (r + 0.012, 0.02)], (0, 0, -0.83), "9a6418", "gold", (90, 0, 0), 44)
m = Model("counter", 0.45, 0.4)  # one metre along x, its panels face -y. The game stretches it
m.box((1.0, 0.56, 0.9), (0, 0, 0.45), "3f7f86", "matt", edge=0.0)
for i in range(3):
    for q in (-1, 1):
        m.box((0.27, 0.03, 0.56), ((i - 1) * 0.333, q * 0.29, 0.48), "569aa0", "matt", edge=0.012, seg=2)
        m.box((0.19, 0.03, 0.46), ((i - 1) * 0.333, q * 0.302, 0.48), "3f7f86", "matt", edge=0.012, seg=2)
m.box((1.0, 0.62, 0.09), (0, 0, 0.045), "2c5c62", "matt", edge=0.0)
m = Model("till", 0.4, 0.3)  # a brass cash register. Its front is -y
m.box((0.56, 0.5, 0.16), (0, 0, 0.08), "b98130", "gold", edge=0.03)
m.box((0.5, 0.36, 0.34), (0, 0.05, 0.31), "c99038", "gold", edge=0.09, seg=4)
m.box((0.46, 0.2, 0.2), (0, 0.1, 0.56), "b98130", "gold", edge=0.06, seg=4)
m.box((0.36, 0.03, 0.11), (0, -0.005, 0.57), "fff6e0", "toy", edge=0.01)
for i in range(5):
    for k in range(3):
        m.ball(0.026, (-0.16 + i * 0.08, -0.13 - k * 0.045, 0.36 - k * 0.07), "fff6e0" if (i + k) % 3 else "d23c3c", "gloss", n=8)
m.box((0.44, 0.02, 0.09), (0, -0.255, 0.08), "8a5a1e", "gold", edge=0.008)
m.tube([(0.27, 0.05, 0.3), (0.36, 0.05, 0.3), (0.36, -0.03, 0.42)], 0.018, "ffd98a", "gold", 7)
m.ball(0.035, (0.36, -0.03, 0.44), "2a1a12", "gloss", n=9)
m = Model("ladder", 0.35, 0.25)  # 3.7 high, seen from -y
for q in (-1, 1):
    m.box((0.075, 0.1, 3.7), (q * 0.25, 0, 1.85), "c8404a", "toy", edge=0.02, seg=2)
    m.lathe([(0, -0.03), (0.09, -0.03), (0.1, 0), (0.09, 0.03), (0, 0.03)], (q * 0.25, 0, 0.1), "2a2220", "gloss", (0, 90, 0), 14)
    m.tube([(q * 0.25, 0, 3.6), (q * 0.25, 0.12, 3.68), (q * 0.25, 0.2, 3.6)], 0.025, "ffc23a", "gold", 8)
for i in range(9):
    m.box((0.46, 0.12, 0.045), (0, 0, 0.42 + i * 0.38), "ffd27a", "toy", edge=0.012, seg=2)
m = Model("bracket", 0.4, 0.25)  # holds up a high shelf that sticks out towards -y
m.tube([(0, 0, -0.38), (0, -0.1, -0.33), (0, -0.2, -0.2), (0, -0.27, -0.05)], 0.02, "ffc23a", "gold", 7)
m.tube([(0, 0, -0.42), (0, 0, 0)], 0.022, "ffc23a", "gold", 7)
m = Model("curtain", 0.45, 0.25)  # one side, hanging from its origin, 1.75 long, tied back. Seen from -y
bm = bmesh.new()
rows = []
for k in range(15):
    t = k / 14
    wide = 0.62 * (1 - 0.62 * math.exp(-((t - 0.66) / 0.17) ** 2)) * (1 - 0.12 * t)
    rows.append([bm.verts.new((wide * i / 24, -0.07 - 0.05 * math.cos(i * 1.57) * (0.6 + wide), -1.75 * t)) for i in range(25)] + [bm.verts.new((wide * i / 24, 0.0, -1.75 * t)) for i in range(24, -1, -1)])
for a, b in zip(rows, rows[1:]):
    for i in range(50):
        bm.faces.new([a[i], a[(i + 1) % 50], b[(i + 1) % 50], b[i]])
bm.faces.new(rows[0])
bm.faces.new(rows[-1])
m.bm(bm, "c8404a", "toy", (0, 0, 0), (0, 0, 0))
m.ball(0.1, (0.11, -0.07, -1.17), "ffc23a", "gold", scale=(1.4, 0.75, 0.35), n=12)

# ---------- the yard: what is delivered there, and the yard itself ----------
def sheet(m, pts, z0, z1, col, mat="toy", hole=None):
    """A flat shape with straight sides, seen from above. `hole` cuts out the same shape, smaller: a rim."""
    bm = bmesh.new()
    n = len(pts)
    a, b = ([bm.verts.new((x, y, z)) for x, y in pts] for z in (z0, z1))
    for i in range(n):
        bm.faces.new([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]])
    if hole:
        c, d = ([bm.verts.new((x, y, z)) for x, y in hole] for z in (z0, z1))
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new([c[j], c[i], d[i], d[j]])
            bm.faces.new([b[i], b[j], d[j], d[i]])
            bm.faces.new([a[j], a[i], c[i], c[j]])
    else:
        bm.faces.new(a[::-1])
        bm.faces.new(b)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    return m.bm(bm, col, mat, (0, 0, 0), (0, 0, 0), False)


def curve(a, b, c, d, n=10):
    return [tuple((1 - t) ** 3 * a[k] + 3 * (1 - t) ** 2 * t * b[k] + 3 * (1 - t) * t * t * c[k] + t ** 3 * d[k] for k in (0, 1)) for t in (i / n for i in range(n))]


def inset(pts, by):
    """The same outline, `by` further in."""
    out = []
    for i, p in enumerate(pts):
        a, b = Vector(p) - Vector(pts[i - 1]), Vector(pts[(i + 1) % len(pts)]) - Vector(p)
        n = (Vector((-a.y, a.x)).normalized() + Vector((-b.y, b.x)).normalized()).normalized()
        out.append(tuple(Vector(p) + n * by / max(0.6, n.dot(Vector((-a.y, a.x)).normalized()))))
    return out


GILT, MAHO, MAHO2 = "f0b440", "8a2a22", "5e1a18"
# The keys face -y. The strings lie at 1.0, where the cups go. The lid turns on the left side: see piano_lid.
SIDE = [(-0.95, -0.7), (0.95, -0.7), (0.95, -0.15)] + curve((0.95, -0.15), (0.95, 0.5), (0.4, 0.35), (0.26, 0.8)) + curve((0.26, 0.8), (0.12, 1.24), (-0.95, 1.22), (-0.95, 0.72)) + [(-0.95, 0.72)]
m = Model("piano", 0.5, 0.35)
sheet(m, SIDE, 0.7, 0.97, MAHO, "gloss")
sheet(m, SIDE, 0.95, 1.1, MAHO, "gloss", inset(SIDE, 0.055))
sheet(m, inset(SIDE, -0.018), 0.69, 0.725, GILT, "gold")
sheet(m, inset(SIDE, -0.012), 1.075, 1.1, GILT, "gold", inset(SIDE, 0.02))
sheet(m, inset(SIDE, 0.06), 0.965, 0.98, "e8a83a", "gold")
for k in range(17):
    x = -0.82 + k * 0.1
    m.tube([(x, -0.42, 0.997), (x - 0.05, 0.98 - max(0, x + 0.35) * 1.15 - (0.12 if x < -0.75 else 0), 0.997)], 0.005, "fff0c0", "gold", 4)
m.box((1.8, 0.1, 0.03), (0, -0.42, 1.0), MAHO2, "gloss", edge=0.008, seg=1)
m.box((1.96, 0.42, 0.13), (0, -0.87, 0.82), MAHO, "gloss", edge=0.03)
for q in (-1, 1):
    m.box((0.12, 0.42, 0.26), (q * 0.92, -0.87, 0.94), MAHO, "gloss", edge=0.045)
    m.lathe([(0, 0), (0.05, 0), (0.05, 0.02), (0, 0.03)], (q * 0.92, -1.08, 0.94), GILT, "gold", (90, 0, 0), 14)
for k in range(24):
    m.box((0.066, 0.27, 0.035), (-0.805 + k * 0.07, -0.93, 0.9), "fff8ea", "gloss", edge=0.008, seg=1)
    if k % 7 not in (2, 6) and k < 23:
        m.box((0.036, 0.16, 0.04), (-0.77 + k * 0.07, -0.87, 0.925), "1c1418", "gloss", edge=0.008, seg=1)
m.box((1.7, 0.03, 0.17), (0, -0.735, 0.99), MAHO, "gloss", edge=0.01, seg=1)
m.box((0.5, 0.012, 0.07), (0, -0.754, 0.99), GILT, "gold", edge=0.004, seg=1)
# the music stand, with a page of notes
m.box((0.86, 0.03, 0.36), (0, -0.52, 1.27), MAHO, "gloss", (-16, 0, 0), edge=0.012, seg=2)
m.box((0.9, 0.09, 0.03), (0, -0.58, 1.11), GILT, "gold", edge=0.01, seg=1)
for q in (-1, 1):
    m.box((0.27, 0.008, 0.31), (q * 0.14, -0.547, 1.275), "fff6e0", "matt", (-16, 0, q * 5), edge=0.0)
    for r in range(4):
        m.box((0.21, 0.006, 0.009), (q * 0.14, -0.562 + r * 0.019, 1.18 + r * 0.066), "5a4a52", "matt", (-16, 0, q * 5), edge=0.0)
        for k in range(3):
            m.ball(0.013, (q * 0.14 - 0.07 + k * 0.07 + r % 2 * 0.02, -0.564 + r * 0.019, 1.192 + r * 0.066 + k % 2 * 0.014), "2a1f28", "matt", scale=(1.2, 0.4, 1), n=6)
for x, y in ((-0.78, -0.62), (0.78, -0.62), (-0.36, 0.86)):
    m.lathe([(0, 0.7), (0.1, 0.7), (0.105, 0.66), (0.065, 0.63), (0.1, 0.55), (0.085, 0.42), (0.045, 0.2), (0.06, 0.15), (0.04, 0.12), (0, 0.12)], (x, y, 0), MAHO2, "gloss", n=14)
    m.lathe([(0.05, -0.012), (0.074, 0), (0.05, 0.012)], (x, y, 0.62), GILT, "gold", n=14)
    m.lathe([(0, -0.03), (0.05, -0.03), (0.06, 0), (0.05, 0.03), (0, 0.03)], (x, y, 0.06), GILT, "gold", (0, 90, 0), 12)
for q in (-1, 1):
    m.tube([(q * 0.06, -0.55, 0.7), (q * 0.13, -0.55, 0.5), (q * 0.05, -0.55, 0.3), (q * 0.09, -0.55, 0.14)], 0.02, GILT, "gold", 7)
    m.box((0.05, 0.16, 0.02), (q * 0.06, -0.63, 0.1), GILT, "gold", edge=0.008, seg=1)
m.box((0.26, 0.09, 0.05), (0, -0.55, 0.12), MAHO2, "gloss", edge=0.012, seg=1)
m = Model("piano_lid", 0.25, 0.3)  # its origin is the hinge on the left side, at 1.11. Closed, it lies flat towards +x
LID = [(1.93, -0.42)] + [(x + 0.95, y) for x, y in inset(SIDE, -0.03) if y > -0.4] + [(-0.03, -0.42)]
sheet(m, LID, 0, 0.035, MAHO, "gloss")
sheet(m, inset(LID, 0.09), -0.006, 0.002, "a8382c", "gloss")
sheet(m, inset(LID, 0.075), -0.012, 0.0, GILT, "gold", inset(LID, 0.095))
m = Model("piano_prop", 0, 0.1)  # holds up the lid, from its own foot
m.tube([(0, 0, 0), (0, 0, 1)], 0.016, GILT, "gold", 7)

m = Model("chandelier_cart", 0.5, 0.35)  # the arm turns at 2.7, see chandelier_arm
m.lathe([(0, 0.2), (0.56, 0.2), (0.6, 0.23), (0.6, 0.29), (0.56, 0.32), (0, 0.32)], col="2f5f8a", mat="toy", n=36)
m.lathe([(0.59, -0.018), (0.618, 0), (0.59, 0.018)], (0, 0, 0.26), GILT, "gold", n=36)
m.lathe([(0, 0.32), (0.46, 0.32), (0.465, 0.332), (0, 0.334)], col="fff1df", mat="matt", n=32, wave=lambda a, z: 1 + 0.05 * abs(math.cos(a * 7)))
for i in range(4):
    a = i / 4 * TAU + TAU / 8
    c, s_ = math.cos(a) * 0.43, math.sin(a) * 0.43
    m.lathe([(0, -0.035), (0.075, -0.035), (0.1, -0.02), (0.1, 0.02), (0.075, 0.035), (0, 0.035)], (c, s_, 0.1), "2a2220", "matt", (90, 0, 20 * i), 16)
    m.ball(0.045, (c, s_, 0.1), GILT, "gold", scale=(1, 1.1, 1), n=8)
    m.tube([(math.cos(a) * 0.4, math.sin(a) * 0.4, 0.33), (math.cos(a) * 0.27, math.sin(a) * 0.27, 0.42), (math.cos(a) * 0.12, math.sin(a) * 0.12, 0.62), (math.cos(a) * 0.05, math.sin(a) * 0.05, 0.95)], 0.032, GILT, "gold", 8, 0.02)
m.lathe([(0, 0.32), (0.17, 0.32), (0.18, 0.37), (0.1, 0.42), (0.08, 0.55), (0.12, 0.66), (0.065, 0.78), (0.05, 1.2), (0.075, 1.28), (0.05, 1.36), (0.045, 2.2), (0.08, 2.3), (0.05, 2.42), (0.05, 2.62), (0, 2.63)], col="d99a34", mat="gold", n=18)
m = Model("chandelier_arm", 0.2, 0.3)  # reaches 2.3 along +x, with a weight at the other end
m.lathe([(0, -0.1), (0.09, -0.09), (0.11, 0), (0.08, 0.09), (0.03, 0.14), (0.05, 0.2), (0, 0.26)], col=GILT, mat="gold", n=16)
m.tube([(-0.5, 0, 0.03), (0, 0, 0.02), (0.9, 0, 0.06), (1.7, 0, 0.07), (2.2, 0, 0.03), (2.32, 0, -0.04)], 0.045, GILT, "gold", 9, 0.032)
m.tube([(0.05, 0, -0.42), (0.35, 0, -0.38), (0.75, 0, -0.2), (1.15, 0, -0.02), (1.4, 0, 0.05)], 0.03, "d99a34", "gold", 8, 0.02)
for x, r in ((0.42, 0.13), (0.78, 0.085)):
    m.tube([(x + math.cos(t) * r * (1 - t / 12), 0, -0.12 + math.sin(t) * r * (1 - t / 12)) for t in (k * 0.6 for k in range(16))], 0.017, GILT, "gold", 6)
m.ball(0.15, (-0.55, 0, 0.03), "b8323a", "gloss", n=16)
m.lathe([(0.147, -0.015), (0.163, 0), (0.147, 0.015)], (-0.55, 0, 0.03), GILT, "gold", n=18)
m = Model("chandelier", 0.12, 0.2)  # hangs from its origin
ICE = "dff2ff"
m.tube([(0, 0, 0), (0, 0, -0.42)], 0.02, GILT, "gold", 7)
m.lathe([(0, -0.34), (0.05, -0.36), (0.13, -0.42), (0.06, -0.47), (0.04, -0.55), (0.1, -0.64), (0.12, -0.72), (0.05, -0.8), (0.05, -0.92), (0.15, -1.0), (0.17, -1.08), (0.08, -1.17), (0.03, -1.21), (0, -1.21)], col="d99a34", mat="gold", n=18)
def crystal(x, y, z, r=0.04, long=1.7):
    m.lathe([(0, -long * r), (r, -0.3 * r), (0.6 * r, r), (0, 1.2 * r)], (x, y, z), ICE, "glass", n=5)
def swag(p, q, sag, n):
    """Beads on a string between two points."""
    for k in range(n + 1):
        t = k / n
        v = Vector(p).lerp(Vector(q), t)
        m.ball(0.02, (v.x, v.y, v.z - sag * 4 * t * (1 - t)), ICE, "glass", n=5)
for n, r, z, up in ((8, 0.66, -0.98, 0.0), (5, 0.4, -0.62, 0.3)):
    tips = []
    for i in range(n):
        a = i / n * TAU + up
        c, s_ = math.cos(a), math.sin(a)
        m.tube([(c * 0.08, s_ * 0.08, z), (c * r * 0.4, s_ * r * 0.4, z - 0.13), (c * r * 0.8, s_ * r * 0.8, z - 0.09), (c * r, s_ * r, z + 0.05)], 0.02, GILT, "gold", 7, 0.015)
        m.lathe([(0, 0.03), (0.035, 0.035), (0.08, 0.065), (0.085, 0.075), (0.04, 0.07), (0, 0.07)], (c * r, s_ * r, z), GILT, "gold", n=10)
        m.lathe([(0, 0.06), (0.024, 0.06), (0.024, 0.2), (0, 0.205)], (c * r, s_ * r, z), "fff6e0", "toy", n=8)
        m.lathe([(0, 0.2), (0.022, 0.235), (0.012, 0.28), (0, 0.31)], (c * r, s_ * r, z), "ffe9a8", "glow", n=7)
        tips.append((c * r, s_ * r, z + 0.05))
        crystal(c * r, s_ * r, z - 0.06, 0.045)
        crystal(c * r * 0.62, s_ * r * 0.62, z - 0.2, 0.038)
    for i in range(n):
        swag(tips[i], tips[(i + 1) % n], 0.13, 7)
        if n == 8:
            swag(tips[i], (0, 0, -0.45), 0.16, 9)
for i in range(9):
    a = i / 9 * TAU
    crystal(math.cos(a) * 0.17, math.sin(a) * 0.17, -1.13, 0.036)
m.ball(0.085, (0, 0, -1.29), ICE, "glass", n=10)
crystal(0, 0, -1.42, 0.045)

m = Model("elephant_cart", 0.5, 0.35)  # the elephant stands on it at 0.43. Its wheels are apart: 0.6 along x, 0.5 along y, 0.22 high
m.box((1.72, 0.82, 0.12), (0, 0, 0.36), "b8323a", "toy", edge=0.035)
m.box((1.78, 0.88, 0.035), (0, 0, 0.415), GILT, "gold", edge=0.012, seg=2)
m.box((1.62, 0.72, 0.02), (0, 0, 0.432), "2f5f8a", "toy", edge=0.0)
for q in (-1, 1):
    n = 9
    for i in range(n):
        x = (i + 0.5 - n / 2) * 1.7 / n
        m.lathe([(0, 0), (0.088, 0), (0.088, 0.02), (0, 0.02)], (x, q * 0.405, 0.32), "ffd27a" if i % 2 else "f6efe0", "toy", (-90 * q, 0, 0), 14)
        m.ball(0.018, (x, q * 0.425, 0.235), GILT, "gold", n=6)
for x in (-0.6, 0.6):
    m.tube([(x, -0.48, 0.22), (x, 0.48, 0.22)], 0.03, "4a5560", "gold", 8)
    for q in (-1, 1):
        m.box((0.1, 0.05, 0.16), (x, q * 0.36, 0.28), "7c1c22", "toy", edge=0.012, seg=1)
m.tube([(0.86, 0, 0.36), (1.02, 0, 0.3), (1.12, 0, 0.17), (1.26, 0, 0.1)], 0.022, "f6efe0", "matt", 7)
m.ball(0.05, (1.29, 0, 0.09), "ffd27a", "toy", n=9)
m = Model("cart_wheel", 0.35, 0.15)  # turns round y, radius 0.22
m.lathe([(0.17, -0.04), (0.205, -0.045), (0.22, -0.02), (0.22, 0.02), (0.205, 0.045), (0.17, 0.04), (0.17, -0.04)], col=GILT, mat="gold", rot=(90, 0, 0), n=26)
for i in range(8):
    a = i / 8 * TAU
    m.tube([(0, 0, 0), (math.cos(a) * 0.18, 0, math.sin(a) * 0.18)], 0.02, "f6efe0" if i % 2 else "ffd27a", "toy", 6)
m.lathe([(0, -0.06), (0.04, -0.055), (0.055, -0.03), (0.055, 0.03), (0.04, 0.055), (0, 0.06)], col="b8323a", mat="gloss", rot=(90, 0, 0), n=12)

m = Model("giantplate", 0.2, 0.2)  # as tall as the bull. It stands on its edge and faces -y
P = 0.625
china(m, [(0, 0, C), (0.26, 0, C), (0.27, 0.025, G), (0.4, 0.043, C), (0.6, 0.1, B), (P, 0.115, G), (0.6, 0.13, G), (0.59, 0.127, G), (0.43, 0.074, B), (0.412, 0.068, G), (0.29, 0.05, C), (0.275, 0.045, G), (0, 0.042, C)], 32, lambda a, z: 1 + (0.02 * abs(math.cos(a * 8)) - 0.02 if z > 0.085 else 0))
flower(m, (0, 0, 0.052), (0, 0, 0), 0.13)
for i in range(8):
    a = i / 8 * TAU
    m.ball(0.042, (math.cos(a) * 0.355, math.sin(a) * 0.355, 0.062), WHITE, "gold" if i % 2 else "paint", scale=(1, 1, 0.4), n=6)
    b = a + TAU / 16
    m.ball(0.032, (math.cos(b) * 0.505, math.sin(b) * 0.505, 0.1), WHITE, "china", scale=(1, 1, 0.4), n=5)
t = Matrix.Translation((0, 0.05, P)) @ Euler((math.radians(86), 0, 0)).to_matrix().to_4x4()
m.v = [t @ v for v in m.v]

m = Model("balloons", 0, 0.1)  # three on strings, tied to the crate at the origin
for x, y, z, r in ((0.0, 0.05, 1.12, 0.36), (-0.33, -0.06, 0.83, 0.3), (0.33, -0.1, 0.78, 0.29)):
    m.lathe([(0, -1.28), (0.09, -1.3), (0.05, -1.2), (0.2, -1.05), (0.55, -0.72), (0.86, -0.28), (0.98, 0.1), (0.95, 0.42), (0.76, 0.76), (0.42, 0.97), (0, 1.04)], (x, y, z), WHITE, "paint", n=18, scale=(r, r, r))
    m.tube([(x, y, z - r * 1.25), (x * 0.75, y, z * 0.45), (0, 0, 0)], 0.011, "f6efe0", "matt", 4)
for q in (-1, 1):
    m.tube([(0, 0, 0.02), (q * 0.13, 0, 0.11), (q * 0.17, 0, 0.02), (0, 0, 0.02)], 0.022, WHITE, "gold", 6)

GREEN, GREEN2, STONE, IRON = "3f7f6c", "2c5c4f", "d6c8b4", "2b3038"
m = Model("sweeper", 0.5, 0.35)  # a little street sweeper, facing +x. Its broom is apart: at 0.85, 0.2 high
m.lathe([(0, -0.5), (0.27, -0.48), (0.33, -0.38), (0.35, 0), (0.33, 0.38), (0.27, 0.48), (0, 0.5)], (-0.08, 0, 0.56), "46897a", "toy", (0, 90, 0), 26)
for x in (-0.42, -0.08, 0.26):
    m.lathe([(0.338, -0.022), (0.362, -0.012), (0.362, 0.012), (0.338, 0.022)], (x, 0, 0.56), GILT, "gold", (0, 90, 0), 26)
m.lathe([(0, 0), (0.17, 0), (0.18, 0.03), (0.12, 0.07), (0.05, 0.1), (0, 0.13)], (-0.08, 0, 0.88), GILT, "gold", n=16)
for q in (-1, 1):
    m.lathe([(0, -0.05), (0.17, -0.05), (0.22, -0.03), (0.22, 0.03), (0.17, 0.05), (0, 0.05)], (-0.32, q * 0.37, 0.22), "2a2220", "matt", (90, 0, 0), 20)
    m.lathe([(0, 0), (0.12, 0), (0.1, 0.02), (0, 0.025)], (-0.32, q * 0.42, 0.22), GILT, "gold", (-90 * q, 0, 0), 14)
    m.tube([(0.2, q * 0.25, 0.5), (0.5, q * 0.6, 0.42), (0.78, q * 1.2, 0.36), (0.85, q * 1.63, 0.3), (0.85, q * 1.63, 0.2)], 0.035, "b8323a", "toy", 8)
    m.ball(0.075, (0.4, q * 0.17, 0.74), "fff3c4", "glow", scale=(0.6, 1, 1), n=10)
    m.tube([(-0.5, q * 0.17, 0.7), (-0.78, q * 0.2, 0.95), (-0.92, q * 0.2, 1.0)], 0.024, "b8323a", "toy", 7)
m.box((0.3, 3.2, 0.05), (0.8, 0, 0.47), "b8323a", "toy", (0, 14, 0), edge=0.02, seg=2)
m.box((0.05, 3.22, 0.04), (0.95, 0, 0.43), GILT, "gold", (0, 14, 0), edge=0.01, seg=1)
m.tube([(-0.5, 0, 0.85), (-0.5, 0, 1.55)], 0.014, GILT, "gold", 6)
m.leaf(0.42, 0.13, (-0.5, 0, 1.45), (90, 0, 180), "e8505a", 0.15)
m = Model("sweeper_brush", 0.25, 0.12)  # turns round y, radius 0.2, 3.2 wide
m.lathe([(0, -1.6), (0.08, -1.6), (0.08, 1.6), (0, 1.6)], (0, 0, 0), "8a5a34", "matt", (90, 0, 0), 10)
for k in range(17):
    m.lathe([(0.07, -0.085), (0.2, -0.08), (0.2, 0.08), (0.07, 0.085)], (0, -1.52 + k * 0.19, 0), "f0c860" if k % 2 else "d9a640", "matt", (90, k * 14, 0), 14, wave=lambda a, z: 1 + 0.09 * math.cos(a * 7))
m = Model("trolley", 0.5, 0.35)  # a rack on wheels, the same size as the shelf
for q in (-1, 1):
    y = q * (L / 2)
    for x in (-0.21, 0.21):
        m.box((0.06, 0.06, H), (x, y, H / 2 + 0.06), GREEN, "toy", edge=0.014, seg=1)
        m.ball(0.05, (x, y, H + 0.13), GILT, "gold", n=9)
        m.lathe([(0, -0.025), (0.055, -0.025), (0.07, -0.012), (0.07, 0.012), (0.055, 0.025), (0, 0.025)], (x, y, 0.07), "2a2220", "matt", (90, 0, 0), 14)
    m.tube([(-0.2, y, 1.95), (0, y, 2.06), (0.2, y, 1.95)], 0.02, GILT, "gold", 6)
    for z in (0.4, 0.9, 1.4):
        m.tube([(-0.2, y, z), (0.2, y, z)], 0.014, GILT, "gold", 5)
for z in BOARDS:
    m.box((D, L - 0.04, 0.035), (0, 0, z - 0.02), WOOD3, "matt", edge=0.008, seg=1)
    for s_ in (-1, 1):
        m.box((0.025, L - 0.05, 0.075), (s_ * (D / 2 + 0.004), 0, z - 0.045), GREEN, "toy", edge=0.008, seg=1)
        m.box((0.03, L - 0.05, 0.012), (s_ * (D / 2 + 0.005), 0, z - 0.012), GILT, "gold", edge=0.0)
for s_ in (-1, 1):
    m.box((0.045, L, 0.06), (s_ * 0.21, 0, H + 0.03), GREEN, "toy", edge=0.01, seg=1)

m = Model("gate_door", 0.45, 0.3)  # hinged at the origin, 1.68 along +x, 3.05 high, the same on both sides
for k in range(8):
    m.box((0.2, 0.08, 2.98), (0.115 + k * 0.207, 0, 1.52), GREEN if k % 2 else "46897a", "matt", edge=0.014, seg=1)
for q in (-1, 1):
    for z in (0.45, 1.55, 2.62):
        m.box((1.6, 0.04, 0.17), (0.84, q * 0.055, z), GREEN2, "matt", edge=0.012, seg=1)
        m.box((1.05, 0.02, 0.06), (0.53, q * 0.082, z), IRON, "toy", edge=0.006, seg=1)
        m.lathe([(0, 0), (0.07, 0), (0.05, 0.02), (0, 0.022)], (1.08, q * 0.075, z), IRON, "toy", (-90 * q, 0, 0), 10)
        for k in range(4):
            m.ball(0.026, (0.16 + k * 0.26, q * 0.094, z), GILT, "gold", scale=(1, 0.6, 1), n=7)
    m.lathe([(0.075, -0.016), (0.1, 0), (0.075, 0.016)], (1.5, q * 0.1, 1.2), GILT, "gold", (90, 0, 0), 16)
    m.ball(0.035, (1.5, q * 0.09, 1.3), GILT, "gold", n=8)
m = Model("gate_frame", 0.45, 0.4)  # round an opening 3.4 wide and 3.1 high. The wall is at y 0, the yard towards -y
for q in (-1, 1):
    for k in range(7):
        w_ = 0.5 if k % 2 else 0.42
        m.box((w_, 0.56 if k % 2 else 0.5, 0.45), (q * (1.72 + w_ / 2), 0, 0.225 + k * 0.45), STONE if k % 2 else "c7b8a2", "matt", edge=0.03, seg=1)
    m.box((0.62, 0.66, 0.12), (q * 1.97, 0, 3.2), STONE, "matt", edge=0.03, seg=2)
    m.lathe([(0, 0), (0.16, 0), (0.1, 0.06), (0.09, 0.1), (0.2, 0.2), (0.24, 0.34), (0.2, 0.47), (0.1, 0.55), (0, 0.57)], (q * 1.97, 0, 3.58), STONE, "matt", n=18)
m.box((4.5, 0.5, 0.3), (0, 0, 3.4), STONE, "matt", edge=0.03, seg=2)
m.box((4.8, 0.62, 0.09), (0, 0, 3.57), "c7b8a2", "matt", edge=0.025, seg=2)
m = Model("sign", 0.4, 0.2)  # a painted board, 2.5 wide. The game writes on its front, at y -0.06
m.box((2.5, 0.08, 0.5), (0, 0, 0), GREEN2, "matt", edge=0.03, seg=2)
m.box((2.6, 0.06, 0.6), (0, 0.02, 0), GILT, "gold", edge=0.03, seg=2)
m = Model("lantern", 0.3, 0.2)  # on a wall at y 0, sticking out towards -y
m.lathe([(0, 0), (0.09, 0), (0.075, 0.03), (0, 0.035)], (0, 0, 0.3), IRON, "toy", (90, 0, 0), 14)
m.tube([(0, 0, 0.3), (0, -0.16, 0.42), (0, -0.29, 0.38), (0, -0.3, 0.27)], 0.02, IRON, "toy", 7)
m.lathe([(0, 0.28), (0.03, 0.27), (0.06, 0.21), (0.17, 0.13), (0.165, 0.11), (0, 0.11)], (0, -0.3, 0), IRON, "toy", n=6)
m.lathe([(0, -0.17), (0.085, -0.17), (0.125, 0.11), (0, 0.11)], (0, -0.3, 0), "ffe2a0", "glow", n=6)
m.lathe([(0, -0.24), (0.03, -0.23), (0.1, -0.19), (0.1, -0.165), (0, -0.165)], (0, -0.3, 0), IRON, "toy", n=6)
for i in range(6):
    a = i / 6 * TAU
    m.tube([(math.cos(a) * 0.09, -0.3 + math.sin(a) * 0.09, -0.17), (math.cos(a) * 0.132, -0.3 + math.sin(a) * 0.132, 0.12)], 0.01, IRON, "toy", 4)
m = Model("bell_post", 0.45, 0.3)  # the bell hangs at y -0.48, 2.42 high
m.lathe([(0, 0), (0.24, 0), (0.24, 0.1), (0.17, 0.14), (0.15, 0.24), (0, 0.24)], col=STONE, mat="matt", n=8)
m.lathe([(0, 0.2), (0.085, 0.2), (0.075, 0.5), (0.1, 0.55), (0.065, 0.62), (0.06, 2.35), (0.1, 2.42), (0.06, 2.5), (0.05, 2.62), (0, 2.63)], col=GREEN2, mat="toy", n=14)
m.ball(0.085, (0, 0, 2.7), GILT, "gold", n=12)
m.tube([(0, 0, 2.52), (0, -0.25, 2.56), (0, -0.48, 2.53), (0, -0.6, 2.58), (0, -0.62, 2.68), (0, -0.55, 2.7)], 0.034, GREEN2, "toy", 8, 0.02)
m.tube([(0, -0.03, 2.05), (0, -0.1, 2.25), (0, -0.25, 2.42), (0, -0.4, 2.52)], 0.024, GILT, "gold", 7)
m = Model("yard_bell", 0.35, 0.2)  # swings round its origin
m.tube([(0, 0, 0.1), (0, 0, -0.06)], 0.022, IRON, "toy", 6)
m.lathe([(0, -0.03), (0.09, -0.04), (0.16, -0.12), (0.185, -0.28), (0.23, -0.42), (0.31, -0.51), (0.32, -0.54), (0.29, -0.54), (0.2, -0.4), (0.15, -0.14), (0, -0.09)], col="e8a83a", mat="gold", n=28)
m.lathe([(0.183, -0.012), (0.2, 0), (0.183, 0.012)], (0, 0, -0.26), "b87820", "gold", n=28)
m.tube([(0, 0, -0.1), (0, 0, -0.5)], 0.016, IRON, "toy", 6)
m.ball(0.07, (0, 0, -0.55), IRON, "toy", n=10)
m = Model("flowerbox", 0.5, 0.2)  # under a window, 1.5 wide, sticking out towards -y
m.box((1.5, 0.3, 0.26), (0, -0.17, 0), "8a5a34", "matt", edge=0.02, seg=2)
random.seed(4)
for k in range(46):
    x, y, z = random.uniform(-0.7, 0.7), random.uniform(-0.34, -0.04), random.uniform(0.12, 0.3)
    m.leaf(0.2, 0.05, (x, y, z), (0, random.uniform(-50, 20), random.uniform(180, 360)), random.choice(("4f8f4a", "3d7a44", "6aa552")), 0.4)
for k in range(20):
    x = -0.68 + k * 0.0715
    m.ball(random.uniform(0.055, 0.08), (x, random.uniform(-0.36, -0.1), random.uniform(0.24, 0.4)), ("e8505a", "ff9db0", "ffd05a")[k % 3], scale=(1, 1, 0.75), n=8)
m = Model("ivy", 0.5, 0.2)  # climbs a wall at y 0, 1.6 wide and 3.4 high
for k in range(95):
    t = random.random() ** 0.8
    x = math.sin(t * 7) * 0.25 + random.gauss(0, 0.32 * (1.15 - t))
    m.leaf(0.28, 0.105, (x, -0.03 - random.random() * 0.1, t * 3.3), (random.uniform(-35, 35), 62 + random.uniform(-22, 22), 270 + random.uniform(-45, 45)), random.choice(("3d7a44", "2f6338", "5a9550", "4a8646")), 0.25)
m = Model("van", 0.5, 0.5)  # an old delivery van seen from behind. Its open back is at y 0, it stands towards +y
VAN, VAN2 = "f2e2c4", "9c3440"
for q in (-1, 1):
    m.box((0.08, 2.3, 1.75), (q * 1.06, 1.15, 1.42), VAN, "toy", edge=0.02, seg=2)
    m.box((0.1, 2.32, 0.5), (q * 1.065, 1.15, 0.78), VAN2, "toy", edge=0.02, seg=2)
    m.box((0.82, 0.06, 1.6), (q * 1.46, -0.03, 1.42), VAN, "toy", (0, 0, q * 14), edge=0.02, seg=2)
    m.box((0.6, 0.07, 0.4), (q * 1.46, -0.04, 1.0), VAN2, "toy", (0, 0, q * 14), edge=0.02, seg=1)
    m.lathe([(0, -0.1), (0.3, -0.1), (0.38, -0.07), (0.38, 0.07), (0.3, 0.1), (0, 0.1)], (q * 0.98, 0.7, 0.38), "20242a", "matt", (0, 90, 0), 20)
    m.ball(0.07, (q * 0.98, -0.02, 0.62), "ff5a48", "glow", scale=(1, 0.5, 1), n=10)
m.box((2.2, 2.3, 0.1), (0, 1.15, 0.55), "6b4a30", "matt", edge=0.0)
m.box((2.2, 0.06, 1.7), (0, 2.28, 1.42), "4a3328", "matt", edge=0.0)
m.lathe([(0, 0), (1.12, 0), (1.12, 2.4), (0, 2.4)], (0, 2.35, 2.24), VAN2, "toy", (90, 0, 0), 28, scale=(1, 0.32, 1))
m.box((2.3, 0.14, 0.14), (0, -0.02, 0.5), "c9c2b6", "gold", edge=0.04, seg=2)
for x, y, z in ((-0.6, 0.7, 0.98), (0.2, 0.6, 0.98), (-0.2, 1.3, 1.5), (0.65, 1.2, 1.2)):
    m.box((0.68, 0.6, 0.68 if z < 1.1 else 1.1), (x, y, z), "b98a52", "matt", edge=0.02, seg=1)
    m.box((0.72, 0.05, 0.09), (x, y - 0.3, z), "8d6234", "matt", edge=0.0)

# ---------- what is left of it: a bent piece of china, about 2 across, and a splintered board, 1 long ----------
m = Model("shard", 0, 0.1)
bm = bmesh.new()
edge = [(-1, -0.35), (-0.35, -0.75), (0.55, -0.6), (0.95, 0.1), (0.35, 0.75), (-0.5, 0.55)]
bend_ = lambda x, y: 0.38 * (1 - x * x * 0.8 - y * y * 0.25)
tops = [bm.verts.new((x, y, bend_(x, y) + 0.05)) for x, y in edge]
lows = [bm.verts.new((x * 0.96, y * 0.96, bend_(x, y) - 0.05)) for x, y in edge]
a, b = bm.verts.new((0, 0, 0.44)), bm.verts.new((0, 0, 0.33))
for i in range(6):
    j = (i + 1) % 6
    bm.faces.new([a, tops[i], tops[j]])
    bm.faces.new([b, lows[j], lows[i]])
    bm.faces.new([tops[i], lows[i], lows[j], tops[j]])
m.bm(bm, WHITE, "china", (0, 0, 0), (0, 0, 0), False)
for k in range(6):  # a stripe of the pattern on the outside
    m.m[k * 3] = MATS.index("paint" if k in (0, 1) else "china")
m = Model("plank", 0, 0.1)
bm = bmesh.new()
ring = lambda x, w, h, y=0: [bm.verts.new((x, y + s * w, t * h)) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
rows = [ring(-0.5, 0.2, 0.4, -0.28), ring(-0.4, 0.5, 0.5), ring(0.42, 0.5, 0.5), ring(0.5, 0.28, 0.4, 0.2)]
for p, q in zip(rows, rows[1:]):
    for i in range(4):
        bm.faces.new([p[i], p[(i + 1) % 4], q[(i + 1) % 4], q[i]])
bm.faces.new(rows[0])
bm.faces.new(rows[-1])
m.bm(bm, WOOD3, "matt", (0, 0, 0), (0, 0, 0), False)

# ---------- shadows, export ----------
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


def export(models, file):
    total = 0
    obs = {k: m.make() for k, m in models.items()}
    for k, ob in obs.items():
        ob.data.calc_loop_triangles()
        n = len(ob.data.loop_triangles)
        total += n
        print("MODEL %-14s %6d triangles" % (k, n))
    print("TOTAL %d" % total)
    path = os.path.join(OUT, file)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_image_format="NONE", export_vertex_color="ACTIVE", export_yup=True, export_animations=False, export_apply=True)
    pack(path)
    for ob in obs.values():
        bpy.data.objects.remove(ob, do_unlink=True)


export(Model.all, "models.glb")
# The street in front of the shops has a file of its own.
KIT, Model.all = Model.all, {}
HERE = os.path.dirname(os.path.abspath(__file__))
street = os.path.join(HERE, "street.py")
exec(compile(open(street, encoding="utf8").read(), street, "exec"))
export(Model.all, "street.glb")
# The square round the corner, fetched when he goes there. It is built from the street's parts, so it comes right after it.
Model.all = {}
corner = os.path.join(HERE, "corner.py")
exec(compile(open(corner, encoding="utf8").read(), corner, "exec"))
export(Model.all, "corner.glb")
# And so have the clothes, which are only fetched when they are needed.
Model.all = {}
clothes = os.path.join(HERE, "outfits.py")
exec(compile(open(clothes, encoding="utf8").read(), clothes, "exec"))
export(Model.all, "outfits.glb")
print("DONE")
