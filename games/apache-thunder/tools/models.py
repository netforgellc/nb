"""Builds every Apache Thunder model in Blender and exports them as one file.

    blender -b --factory-startup --python models.py -- <output folder> [--preview]

Writes models.glb. Run it in a background Blender, never in an open session: it starts by emptying the scene.

Coordinates are the game's: x right, y up, z forwards, in meters. Each part's origin is the joint it turns around.
Colors are baked into the corners of each shape with soft shadows. The Model class and pack() come from
Yeti or Not's tools/models.py.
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
from mathutils import Euler, Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

ARGS = sys.argv[sys.argv.index("--") + 1:]
OUT = ARGS[0]
PREVIEW = "--preview" in ARGS
os.makedirs(OUT, exist_ok=True)
if not bpy.app.background:
    raise SystemExit("Run this with blender -b. It empties the scene.")
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
rnd = random.Random(7)
TAU = math.tau


def lin(c):
    """'#rrggbb' or 0xrrggbb to linear light."""
    v = [((c >> s) & 255) / 255 for s in (16, 8, 0)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v]


def vary(c, much=0.12):
    k = 1 + (rnd.random() * 2 - 1) * much
    return [min(4, x * k * (1 + (rnd.random() - 0.5) * much * 0.4)) for x in (lin(c) if isinstance(c, int) else c)]


class Model:
    """Collects shapes, then becomes one Blender object."""

    all = {}

    def __init__(self, name, shade=0.75, reach=1.0, ground=False):
        self.name, self.shade, self.reach, self.ground = name, shade, reach, ground
        self.v, self.f, self.c, self.uv, self.m, self.s = [], [], [], [], [], []
        self.n = {}  # corners that say themselves which way they face
        self.at = Matrix()
        Model.all[name] = self

    def move(self, x=0, y=0, z=0, rx=0, ry=0, rz=0, s=1):
        """Everything added next is placed relative to this."""
        self.at = Matrix.Translation((x, y, z)) @ Euler((rx, ry, rz), "YXZ").to_matrix().to_4x4() @ Matrix.Scale(s, 4)
        return self

    def add(self, verts, faces, col, mat="plain", smooth=False, uvs=None, at=(0, 0, 0), rot=(0, 0, 0), solid=False):
        if solid:
            # A solid's faces must point outwards. If its volume comes out negative, they point in.
            p = [Vector(q) for q in verts]
            if sum(p[f[0]].dot(p[f[i]].cross(p[f[i + 1]])) for f in faces for i in range(1, len(f) - 1)) < 0:
                faces = [f[::-1] for f in faces]
                uvs = uvs and [t[::-1] for t in uvs]
        m = self.at @ Matrix.Translation(at) @ Euler(rot, "YXZ").to_matrix().to_4x4()
        n = len(self.v)
        self.v += [m @ Vector(p) for p in verts]
        self.c += col if isinstance(col[0], (list, tuple)) else [col] * len(verts)
        for i, f in enumerate(faces):
            self.f.append([n + k for k in f])
            self.uv.append(uvs[i] if uvs else [(0, 0)] * len(f))
            self.m.append(mat)
            self.s.append(smooth)

    # ---------- shapes ----------
    def box(self, w, h, d, at=(0, 0, 0), rot=(0, 0, 0), col=0x808080, mat="wood", edge=0.006, much=0.12):
        """A plank or block with trimmed long edges. The wood grain runs along its longest side."""
        dims = [w, h, d]
        a = dims.index(max(dims))
        b, c = [i for i in range(3) if i != a]
        L, B, C = dims[a] / 2, dims[b] / 2, dims[c] / 2
        e = min(edge, B * 0.45, C * 0.45)
        # Trimming costs corners, so thin and far-off boards go without
        ring = [(-B + e, -C), (B - e, -C), (B, -C + e), (B, C - e), (B - e, C), (-B + e, C), (-B, C - e), (-B, -C + e)] if e > 0.0045 else [(-B, -C), (B, -C), (B, C), (-B, C)]
        R = len(ring)
        verts = []
        for s in (-L, L):
            for p, q in ring:
                v = [0, 0, 0]
                v[a], v[b], v[c] = s, p, q
                verts.append(v)
        faces, uvs = [], []
        u0, v0 = rnd.random() * 9, rnd.random() * 9
        run = 0
        for i in range(R):
            j = (i + 1) % R
            step = math.dist(ring[i], ring[j])
            faces.append([i, j, R + j, R + i])
            uvs.append([(x * 0.7, y * 1.6) for x, y in [(u0, v0 + run), (u0, v0 + run + step), (u0 + 2 * L, v0 + run + step), (u0 + 2 * L, v0 + run)]])
            run += step
        t = [(u0 + p * 0.2, v0 + q) for p, q in ring]
        faces += [list(range(R))[::-1], [R + i for i in range(R)]]
        uvs += [t[::-1], t]
        self.add(verts, faces, vary(col, much), mat, False, uvs, at, rot, True)

    def lathe(self, profile, n=16, at=(0, 0, 0), rot=(0, 0, 0), col=0x808080, mat="plain", cols=None, sx=1, sz=1, smooth=True, open=False):
        """Spin a list of (radius, height) round the y axis. `open` = its inside can be seen too."""
        verts, faces, cc, uvs = [], [], [], []
        base = vary(col, 0.06)
        for k, (r, y) in enumerate(profile):
            for i in range(n):
                a = i / n * TAU
                verts.append((math.cos(a) * r * sx, y, math.sin(a) * r * sz))
                cc.append(lin(cols[k]) if cols else base)
        for k in range(len(profile) - 1):
            for i in range(n):
                j = (i + 1) % n
                faces.append([k * n + i, (k + 1) * n + i, (k + 1) * n + j, k * n + j])
                uvs.append([(profile[k][1], i / n), (profile[k + 1][1], i / n), (profile[k + 1][1], (i + 1) / n), (profile[k][1], (i + 1) / n)])
        if sum((a[0] + b[0]) ** 2 * (b[1] - a[1]) for a, b in zip(profile, profile[1:])) < 0:
            faces, uvs = [f[::-1] for f in faces], [t[::-1] for t in uvs]
        if open:
            self.add(verts, [f[::-1] for f in faces], cc, mat, smooth, [t[::-1] for t in uvs], at, rot)
        self.add(verts, faces, cc, mat, smooth, uvs, at, rot)

    def cyl(self, r0, r1, h, at=(0, 0, 0), rot=(0, 0, 0), col=0x808080, mat="plain", n=12):
        """A capped cylinder standing on `at`."""
        self.lathe([(r0, 0), (r1, h)], n, at, rot, col, mat)
        for r, y, up in ((r0, 0, False), (r1, h, True)):
            ring = [(math.cos(i / n * TAU) * r, y, math.sin(i / n * TAU) * r) for i in range(n)]
            f = list(range(n))
            self.add(ring, [f[::-1] if up else f], vary(col, 0.05), mat, False, None, at, rot)

    def ball(self, r, at=(0, 0, 0), col=0x808080, mat="plain", n=12, sy=1, sx=1, sz=1, rot=(0, 0, 0)):
        m = max(5, n // 2 + 1)
        self.lathe([(max(1e-4, math.sin(k / m * math.pi) * r), -math.cos(k / m * math.pi) * r * sy) for k in range(m + 1)], n, at, rot, col, mat, sx=sx, sz=sz)

    def pipe(self, pts, r, col, mat="plain", n=7, ends=None):
        """A round bar along a line of points. `ends` = radius at the last point."""
        pts = [Vector(p) for p in pts]
        verts, faces = [], []
        up = Vector((0.31, 0.9, 0.17)).normalized()
        t0 = (pts[1] - pts[0]).normalized()
        side = t0.cross(up).normalized()
        for k, p in enumerate(pts):
            t = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
            side = (side - t * side.dot(t)).normalized()
            other = t.cross(side)
            rr = r + ((ends if ends is not None else r) - r) * k / (len(pts) - 1)
            verts += [p + (side * math.cos(i / n * TAU) + other * math.sin(i / n * TAU)) * rr for i in range(n)]
        for k in range(len(pts) - 1):
            for i in range(n):
                j = (i + 1) % n
                faces.append([k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i])
        faces += [list(range(n))[::-1], [(len(pts) - 1) * n + i for i in range(n)]]
        self.add(verts, faces, vary(col, 0.06), mat, True)

    def rock(self, r, seed, at=(0, 0, 0), flat=0.65, col=0x77736d, sub=2, rough=0.4, moss=None):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
        verts, cols = [], []
        for v in bm.verts:
            p = v.co.copy()
            k = 1 + rough * noise.noise(p * 1.1 + Vector((seed * 3.1, seed, 0))) + rough * 0.35 * noise.noise(p * 3.2 + Vector((0, seed, 4)))
            verts.append((p.x * k * r, p.y * k * r * flat, p.z * k * r))
            c = lin(col)
            shade = 0.85 + 0.35 * noise.noise(p * 2.4 + Vector((seed, 1, 1)))
            c = [x * shade for x in c]
            if moss and p.y > 0.35 + 0.4 * noise.noise(p * 2 + Vector((9, seed, 1))):
                c = [a * 0.35 + b * 0.65 for a, b in zip(c, lin(moss))]
            cols.append(c)
        bm.verts.ensure_lookup_table()
        faces = [[v.index for v in f.verts] for f in bm.faces]
        bm.free()
        self.add(verts, faces, cols, "plain", False, None, at)

    def text(self, words, size, at, rot=(0, 0, 0), col=0xffe0a0, mat="plain", deep=0.008):
        cu = bpy.data.curves.new("t", "FONT")
        cu.body, cu.size, cu.extrude, cu.align_x, cu.align_y, cu.resolution_u = words, size, deep, "CENTER", "CENTER", 2
        ob = bpy.data.objects.new("t", cu)
        bpy.context.collection.objects.link(ob)
        me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        self.add([tuple(v.co) for v in me.vertices], [list(p.vertices) for p in me.polygons], lin(col), mat, False, None, at, rot)
        bpy.data.objects.remove(ob)

    def cast(self, outline, w, at=(0, 0, 0), rot=(0, 0, 0), col=0x808080, edge=0.004):
        """A casting: a side view as (z, y) points, made `w` wide, with rounded edges."""
        bm = bmesh.new()
        f = bm.faces.new([bm.verts.new((-w / 2, y, z)) for z, y in outline])
        up = [v for v in bmesh.ops.extrude_face_region(bm, geom=[f])["geom"] if isinstance(v, bmesh.types.BMVert)]
        bmesh.ops.translate(bm, verts=up, vec=(w, 0, 0))
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=edge, segments=2, profile=0.5, affect="EDGES")
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.verts.index_update()
        verts, faces = [tuple(v.co) for v in bm.verts], [[v.index for v in q.verts] for q in bm.faces]
        bm.free()
        self.add(verts, faces, vary(col, 0.05), "plain", False, None, at, rot, True)

    def card(self, at, face, size, spin, cell, cols, normals):
        """A flat card with one of the four sprigs in leaves.webp on it."""
        face = Vector(face).normalized()
        u = face.cross(Vector((0.31, 0.52, 0.8))).normalized()
        w = face.cross(u)
        u, w = u * math.cos(spin) + w * math.sin(spin), w * math.cos(spin) - u * math.sin(spin)
        first = len(self.v)
        corners = [Vector(at) + (u * a + w * b) * size / 2 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        x, y = (cell % 2) / 2, (cell // 2) / 2
        self.add(corners, [[0, 1, 2, 3]], [cols(q) for q in corners], "leaf", False, [[(x + a / 2, y + b / 2) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))]])
        for i, q in enumerate(corners):
            self.n[first + i] = normals(q)

    # ---------- into Blender ----------
    def tree(self):
        return BVHTree.FromPolygons(self.v, self.f)

    def darken(self, trees):
        """Soft shadows in corners: how much of the space around each point is blocked."""
        n = [Vector() for _ in self.v]
        for f in self.f:
            a = (self.v[f[1]] - self.v[f[0]]).cross(self.v[f[-1]] - self.v[f[0]])
            for i in f:
                n[i] += a
        r = random.Random(3)
        dirs = []
        for i in range(20):
            z = math.sqrt((i + 0.5) / 20)
            a = i * 2.39996
            s = math.sqrt(1 - z * z)
            dirs.append(Vector((math.cos(a) * s, math.sin(a) * s, z)))
        glow = {i for f, m in zip(self.f, self.m) if m in ("glow", "leaf") for i in f}
        for i, p in enumerate(self.v):
            if i in glow or n[i].length < 1e-9:
                continue
            q = n[i].to_track_quat("Z", "Y")
            o = p + n[i].normalized() * 0.012
            hit = 0.0
            for d in dirs:
                w = q @ d
                near = self.reach
                for t in trees:
                    h = t.ray_cast(o, w, near)
                    if h[3] is not None:
                        near = min(near, h[3])
                if self.ground and w.y < 0 and o.y >= 0:
                    near = min(near, -o.y / w.y)
                hit += 1 - near / self.reach
            k = 1 - self.shade * hit / len(dirs)
            self.c[i] = [x * k for x in self.c[i]]

    def make(self):
        # Blender drops a face that uses the same corners as another. The back of a thin sheet gets corners of its own
        seen = set()
        for k, f in enumerate(self.f):
            key = frozenset(f)
            if key in seen:
                n = len(self.v)
                self.v += [self.v[i].copy() for i in f]
                self.c += [list(self.c[i]) for i in f]
                self.f[k] = list(range(n, n + len(f)))
            seen.add(key)
        me = bpy.data.meshes.new(self.name)
        me.from_pydata([(p.x, -p.z, p.y) for p in self.v], [], self.f)
        names = sorted(set(self.m))
        for x in names:
            me.materials.append(MATS[x])
        uv = me.uv_layers.new(name="UVMap")
        for p, m, s, t in zip(me.polygons, self.m, self.s, self.uv):
            p.material_index = names.index(m)
            p.use_smooth = s
            for k, li in enumerate(p.loop_indices):
                uv.data[li].uv = t[k]
        ca = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        for i, c in enumerate(self.c):
            ca.data[i].color = (*c, 1)
        me.color_attributes.active_color = ca
        me.color_attributes.render_color_index = 0
        if self.n:
            up = [self.n.get(i, (0, 0, 0)) for i in range(len(self.v))]
            me.normals_split_custom_set_from_vertices([(x, -z, y) for x, y, z in up])
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob




def mixc(a, b, k):
    k = max(0, min(1, k))
    return [x + (y - x) * k for x, y in zip(a, b)]


MATS = {}
for name in ("plain", "metal", "glass", "glow", "leaf"):
    MATS[name] = bpy.data.materials.new(name)
    MATS[name].use_nodes = True
    nt = MATS[name].node_tree
    at_ = nt.nodes.new("ShaderNodeVertexColor")
    at_.layer_name = "Color"
    nt.links.new(at_.outputs[0], nt.nodes["Principled BSDF"].inputs["Base Color"])
    nt.nodes["Principled BSDF"].inputs["Roughness"].default_value = {"plain": 0.75, "metal": 0.4, "glass": 0.12, "glow": 1, "leaf": 0.9}[name]
    nt.nodes["Principled BSDF"].inputs["Metallic"].default_value = {"plain": 0, "metal": 0.7, "glass": 0.3, "glow": 0, "leaf": 0}[name]

OLIVE, OLIVE2, TAN, TAN2 = 0x6B7050, 0x555B40, 0xA58A5E, 0x8A7048
DARK, STEEL, GLASS, RUBBER = 0x24262A, 0x70757A, 0x1C2C34, 0x1E1D1C
CONC, CONC2, ROOF, WOOD = 0xA39784, 0x8A7F6E, 0x7C5A44, 0x7A5C3E
RED, WHITE, RUST, CHAR = 0xA8382A, 0xD8D2C2, 0x7A4A30, 0x1D1A18
P2 = math.pi / 2


def block(m, w, h, d, at, col, rot=(0, 0, 0), edge=0.05, mat="plain", much=0.05):
    m.box(w, h, d, at, rot, col, mat, edge, much)


def hull(m, rings, col, mat="plain", smooth=False, much=0.03):
    """A body skinned over cross-sections: (z, half width, bottom, top, corner). Eight corners each, front to back."""
    v, f = [], []
    for z, w, b, t, c in rings:
        c = min(c, w * 0.95, (t - b) * 0.48)
        v += [(-w + c, b, z), (w - c, b, z), (w, b + c, z), (w, t - c, z), (w - c, t, z), (-w + c, t, z), (-w, t - c, z), (-w, b + c, z)]
    n = len(rings)
    for k in range(n - 1):
        for i in range(8):
            j = (i + 1) % 8
            f.append([k * 8 + i, k * 8 + j, (k + 1) * 8 + j, (k + 1) * 8 + i])
    f += [list(range(8))[::-1], [(n - 1) * 8 + i for i in range(8)]]
    m.add(v, f, vary(col, much), mat, smooth, None, (0, 0, 0), (0, 0, 0), True)


def wheel(m, x, y, z, r, w):
    s = 1 if x > 0 else -1
    m.cyl(r, r, w, (x - s * w / 2, y, z), (0, 0, -s * P2), RUBBER, n=14)
    m.cyl(r * 0.55, r * 0.5, 0.05, (x + s * w / 2, y, z), (0, 0, -s * P2), STEEL, "metal", n=10)


# ---------- the helicopter, origin at the middle of the body, 1.6 m above its wheels' contact ----------
def heli(m, stores=True):
    hull(m, [(5.9, 0.28, -0.75, -0.2, 0.12), (5.3, 0.5, -0.95, 0.12, 0.2), (4.2, 0.62, -1.0, 0.4, 0.22), (2.6, 0.72, -1.05, 0.75, 0.22), (1.0, 0.8, -1.0, 1.2, 0.25), (-1.4, 0.8, -0.95, 1.25, 0.28), (-2.8, 0.55, -0.6, 1.0, 0.25), (-4.2, 0.36, -0.2, 0.75, 0.18), (-7.6, 0.2, 0.2, 0.75, 0.1), (-8.3, 0.14, 0.3, 0.8, 0.07)], OLIVE)
    hull(m, [(4.75, 0.3, 0.1, 0.42, 0.06), (4.1, 0.5, 0.2, 1.0, 0.1), (3.1, 0.52, 0.4, 1.12, 0.1), (3.0, 0.5, 0.4, 1.1, 0.1)], GLASS, "glass")
    hull(m, [(3.0, 0.5, 0.5, 1.15, 0.08), (2.5, 0.56, 0.6, 1.68, 0.12), (1.4, 0.58, 0.8, 1.75, 0.12), (1.2, 0.55, 0.8, 1.72, 0.1)], GLASS, "glass")
    for z, w, b, t in ((4.1, 0.53, 0.2, 1.03), (3.05, 0.55, 0.4, 1.2), (2.5, 0.59, 0.6, 1.72), (1.85, 0.6, 0.7, 1.76), (1.25, 0.6, 0.8, 1.78)):
        hull(m, [(z + 0.045, w, b, t, 0.12), (z - 0.045, w, b, t, 0.12)], OLIVE2)
    m.ball(0.3, (0, -0.42, 5.9), DARK, n=12, sx=1.2)
    m.ball(0.19, (0.0, 0.0, 5.75), GLASS, "glass", 10)
    hull(m, [(1.2, 0.5, 1.0, 1.8, 0.15), (0.2, 0.62, 1.1, 1.95, 0.2), (-1.6, 0.55, 1.1, 1.75, 0.2), (-2.8, 0.25, 0.9, 1.2, 0.1)], OLIVE2)
    for s in (-1, 1):
        m.move(s * 0.98, 0.62, 0)
        hull(m, [(1.15, 0.24, -0.26, 0.3, 0.14), (0.8, 0.4, -0.4, 0.44, 0.18), (-1.3, 0.4, -0.38, 0.42, 0.18), (-2.0, 0.3, -0.26, 0.32, 0.14)], OLIVE2)
        m.cyl(0.21, 0.24, 0.1, (0, 0.02, 1.12), (P2, 0, 0), DARK, n=12)
        m.cyl(0.24, 0.3, 0.75, (0, 0.03, -1.95), (-P2 + 0.1, s * -0.25, 0), 0x3A3632, "metal", 12)
        m.move()
        m.add([(s * 0.7, -0.12, 0.95), (s * 2.65, -0.2, 0.7), (s * 2.65, -0.2, -0.1), (s * 0.7, -0.12, -0.35), (s * 0.7, 0.06, 0.9), (s * 2.65, -0.1, 0.66), (s * 2.65, -0.1, -0.06), (s * 0.7, 0.06, -0.3)],
              [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], vary(OLIVE, 0.03), "plain", False, solid=True)
        # Navigation lights: red on the left, green on the right
        m.ball(0.1, (s * 2.68, -0.14, 0.5), 0xD02818 if s > 0 else 0x18B050, n=8, sz=1.8)
        if stores:
            block(m, 0.14, 0.3, 0.8, (s * 1.55, -0.32, 0.3), DARK)
            block(m, 0.14, 0.3, 0.8, (s * 2.4, -0.36, 0.3), DARK)
            # rocket pod
            m.cyl(0.27, 0.27, 1.75, (s * 1.55, -0.72, -0.55), (P2, 0, 0), OLIVE2, n=14)
            m.cyl(0.25, 0.25, 0.02, (s * 1.55, -0.72, 1.2), (P2, 0, 0), DARK, n=14)
            for k in range(7):
                a, r = k * TAU / 6, 0.0 if k == 6 else 0.155
                m.cyl(0.05, 0.05, 0.03, (s * 1.55 + math.cos(a) * r, -0.72 + math.sin(a) * r, 1.21), (P2, 0, 0), WHITE, n=6)
            # missiles
            for dx in (-0.17, 0.17):
                for dy in (-0.62, -0.92):
                    m.cyl(0.09, 0.09, 1.35, (s * 2.4 + dx, dy, -0.35), (P2, 0, 0), OLIVE, n=8)
                    m.ball(0.09, (s * 2.4 + dx, dy, 1.0), GLASS, "glass", 8)
        # wheels
        m.pipe([(s * 0.65, -0.8, 1.7), (s * 1.02, -1.22, 1.35)], 0.08, OLIVE2, n=6)
        wheel(m, s * 1.1, -1.27, 1.3, 0.33, 0.24)
        m.add([(s * 0.15, 0.5, -7.3), (s * 1.75, 0.5, -7.65), (s * 1.75, 0.5, -8.25), (s * 0.15, 0.5, -8.2), (s * 0.15, 0.58, -7.3), (s * 1.75, 0.55, -7.65), (s * 1.75, 0.55, -8.25), (s * 0.15, 0.58, -8.2)],
              [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], vary(OLIVE2, 0.03), "plain", False, solid=True)
    m.add([(-0.1, 0.6, -7.0), (0.1, 0.6, -7.0), (0.1, 0.6, -8.35), (-0.1, 0.6, -8.35), (-0.06, 2.7, -8.35), (0.06, 2.7, -8.35), (0.06, 2.75, -8.95), (-0.06, 2.75, -8.95)],
          [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], vary(OLIVE, 0.03), "plain", False, solid=True)
    m.pipe([(0, 0.1, -7.6), (0, -0.75, -8.0)], 0.06, OLIVE2, n=6)
    wheel(m, 0.08, -0.85, -8.05, 0.2, 0.14)
    hull(m, [(-5.55, 0.31, 0.02, 0.8, 0.14), (-5.95, 0.29, 0.05, 0.8, 0.13)], 0xB89A3C)
    m.cyl(0.2, 0.16, 0.6, (0, 1.85, 0), (0, 0, 0), DARK, "metal", 10)
    m.pipe([(0.16, 2.3, -8.5), (0.42, 2.3, -8.5)], 0.08, DARK, "metal", 6)


m = Model("heli", 0.6, 1.2)
heli(m)
m = Model("heli_bare", 0.6, 1.2)
heli(m, False)

m = Model("rotor", 0.2, 0.5)  # at (0, 2.5, 0)
m.cyl(0.42, 0.34, 0.2, (0, -0.12, 0), (0, 0, 0), DARK, "metal", 12)
for k in range(4):
    m.move(ry=k * P2)
    m.pipe([(0, 0, 0.3), (0, 0.02, 1.3)], 0.09, DARK, "metal", 6)
    m.box(0.48, 0.05, 6.0, (0, 0.03, 4.2), (0, 0, 0), 0x2B2C2C, "plain", 0.0, 0.02)
    m.box(0.48, 0.055, 0.35, (0, 0.03, 7.0), (0, 0, 0), 0xB89A3C, "plain", 0.0, 0.02)
m.move()
m = Model("tail_rotor", 0.1, 0.3)  # at (0.45, 2.3, -8.5), spins round x
m.cyl(0.12, 0.12, 0.1, (-0.05, 0, 0), (0, 0, -P2), DARK, "metal", 8)
for k in range(4):
    m.box(0.03, 2.4 if k < 2 else 0.01, 0.2, (0, 0, 0), (k * 1.0, 0, 0), 0x2B2C2C, "plain", 0.0, 0.02)
m = Model("chin_gun", 0.4, 0.5)  # at (0, -1.0, 3.9)
m.ball(0.27, (0, -0.02, 0), OLIVE2, n=12, sy=0.8)
m.pipe([(0, -0.18, 0.1), (0, -0.2, 1.9)], 0.055, DARK, "metal", 7)
m.box(0.2, 0.2, 0.6, (0, -0.18, 0.2), (0, 0, 0), DARK, "metal", 0.02, 0.03)

# ---------- vehicles, forwards is +z, origin on the ground ----------
def treads(m, col, L=6.4, w=0.62, x=1.42):
    for s in (-1, 1):
        prof = [(-L / 2, 0.55), (-L / 2 + 0.35, 1.0), (L / 2 - 0.3, 1.0), (L / 2, 0.6), (L / 2 - 0.75, 0.04), (-L / 2 + 0.7, 0.04)]
        v = [(s * x + dx, y, z) for dx in (-w / 2, w / 2) for z, y in prof]
        k = len(prof)
        m.add(v, [list(range(k)), [k + i for i in range(k)][::-1]] + [[i, k + i, k + (i + 1) % k, (i + 1) % k] for i in range(k)], vary(RUBBER, 0.05), "plain", False, solid=True)
        for i in range(6):
            m.cyl(0.36, 0.36, 0.06, (s * (x + w / 2), 0.42, -L / 2 + 1.05 + i * (L - 2.05) / 5), (0, 0, -s * P2), mixc(lin(col), lin(DARK), 0.35), n=10)
        for i in range(5):
            block(m, 0.05, 0.52, L / 5 - 0.1, (s * (x + w / 2 + 0.06), 0.92, -L / 2 + 0.72 + i * (L - 0.4) / 5), col, much=0.08)


def tank_hull(m, col):
    treads(m, col)
    hull(m, [(3.25, 1.35, 0.75, 0.95, 0.08), (2.3, 1.55, 0.45, 1.38, 0.12), (-2.6, 1.55, 0.45, 1.42, 0.12), (-3.2, 1.5, 0.6, 1.3, 0.1)], col)
    block(m, 2.6, 0.1, 1.3, (0, 1.44, -2.3), mixc(lin(col), lin(DARK), 0.3))
    for i in range(5):
        block(m, 2.2, 0.06, 0.08, (0, 1.5, -2.75 + i * 0.22), DARK, edge=0.01)
    for s in (-1, 1):
        m.cyl(0.13, 0.13, 0.08, (s * 1.15, 1.1, 2.75), (P2, 0, 0), WHITE, "metal", 8)
        m.cyl(0.22, 0.22, 1.0, (s * 0.65, 1.15, -3.45), (0, 0, P2) if s < 0 else (0, 0, P2), OLIVE2, n=10)


def tank_top(m, col):  # at (0, 1.42, 0.1)
    hull(m, [(1.55, 0.6, 0.06, 0.52, 0.12), (1.0, 1.1, 0.02, 0.72, 0.18), (-0.7, 1.3, 0.02, 0.78, 0.2), (-1.7, 1.05, 0.08, 0.7, 0.16)], col)
    m.pipe([(0, 0.4, 1.3), (0, 0.44, 4.6)], 0.115, mixc(lin(col), lin(DARK), 0.25), n=10, ends=0.095)
    m.cyl(0.16, 0.16, 0.6, (0, 0.415, 2.9), (P2, 0, 0), col, n=10)
    m.cyl(0.14, 0.14, 0.3, (0, 0.44, 4.45), (P2, 0, 0), DARK, n=10)
    m.cyl(0.4, 0.38, 0.2, (0.5, 0.74, -0.35), (0, 0, 0), col, n=12)
    m.cyl(0.32, 0.3, 0.05, (-0.45, 0.76, -0.2), (0, 0, 0), RED, n=12)
    m.pipe([(0.5, 1.05, -0.2), (0.5, 1.1, 1.0)], 0.04, DARK, "metal", 6)
    block(m, 2.0, 0.42, 0.5, (0, 0.38, -1.95), DARK)
    for s in (-1, 1):
        block(m, 0.35, 0.3, 0.7, (s * 1.25, 0.45, 0.35), mixc(lin(col), lin(DARK), 0.2), (0, s * 0.35, 0))
    m.pipe([(-0.9, 0.7, -1.4), (-0.95, 3.1, -1.7)], 0.02, DARK, n=4)


def burnt(name, fn, tilt=(0, 0, 0)):
    m = Model(name, 0.75, 1.2)
    m.move(rx=tilt[0], ry=tilt[1], rz=tilt[2])
    fn(m)
    r = random.Random(name)
    for i, c in enumerate(m.c):
        g = (c[0] + c[1] + c[2]) / 3
        n = noise.noise(m.v[i] * 0.8)
        base = lin(RUST) if n > 0.22 else lin(CHAR)
        m.c[i] = [base[k] * 0.75 + g * 0.18 for k in range(3)]
    m.m = ["plain"] * len(m.m)
    m.move()


m = Model("tank", 0.65, 1.0)
tank_hull(m, TAN)
m = Model("tank_top", 0.55, 0.8)
tank_top(m, TAN)
def tank_wreck(m):
    tank_hull(m, TAN)
    m.move(0.5, 1.25, -0.4, 0.16, 0.9, 0.14)
    tank_top(m, TAN)
burnt("tank_wreck", tank_wreck)


def pickup(m, col):
    hull(m, [(2.6, 0.85, 0.55, 0.95, 0.1), (2.45, 0.92, 0.5, 1.12, 0.12), (1.2, 0.95, 0.5, 1.22, 0.1), (-2.5, 0.95, 0.5, 1.15, 0.08)], col)
    hull(m, [(1.35, 0.8, 1.1, 1.25, 0.05), (0.75, 0.82, 1.1, 1.85, 0.12), (-0.5, 0.82, 1.1, 1.88, 0.12), (-0.62, 0.8, 1.1, 1.82, 0.1)], GLASS, "glass")
    block(m, 1.6, 0.08, 1.3, (0, 1.88, 0.1), col)
    for s in (-1, 1):
        for z in (0.72, 0.05, -0.55):
            block(m, 0.07, 0.75, 0.09, (s * 0.82, 1.5, z), col, edge=0.01)
        block(m, 0.08, 0.4, 1.85, (s * 0.92, 1.3, -1.6), col)
        for z in (1.65, -1.55):
            wheel(m, s * 0.92, 0.42, z, 0.42, 0.28)
    block(m, 1.8, 0.4, 0.08, (0, 1.3, -2.5), col)
    block(m, 1.7, 0.06, 1.8, (0, 1.14, -1.6), DARK)
    block(m, 1.9, 0.18, 0.12, (0, 0.65, 2.65), DARK)
    for s in (-1, 1):
        m.cyl(0.11, 0.11, 0.05, (s * 0.65, 0.95, 2.5), (P2, 0, 0), WHITE, "metal", 8)
    m.cyl(0.09, 0.07, 0.75, (0, 1.17, -1.5), (0, 0, 0), DARK, n=8)
m = Model("pickup", 0.65, 0.9)
pickup(m, 0xB3A587)
m = Model("pickup_gun", 0.4, 0.5)  # at (0, 1.95, -1.5)
m.pipe([(0, 0, -0.5), (0, 0.04, 1.6)], 0.05, DARK, "metal", 7)
m.box(0.2, 0.22, 0.8, (0, 0, -0.1), (0, 0, 0), DARK, "metal", 0.02, 0.03)
m.box(0.28, 0.24, 0.3, (0.22, -0.02, 0.05), (0, 0, 0), OLIVE2, "plain", 0.02, 0.03)
block(m, 0.9, 0.6, 0.05, (0, 0.05, 0.45), 0xB3A587, (-0.15, 0, 0), 0.01)
burnt("pickup_wreck", lambda m: pickup(m, TAN), (0.03, 0, 0.1))


def lorry(m, col):
    block(m, 2.1, 0.3, 7.2, (0, 0.95, -0.2), DARK)
    hull(m, [(3.55, 1.05, 0.75, 1.5, 0.1), (3.4, 1.1, 0.7, 1.75, 0.14), (2.5, 1.12, 0.8, 1.85, 0.1), (2.3, 1.1, 0.8, 1.85, 0.1)], col)
    hull(m, [(2.6, 1.0, 1.8, 1.9, 0.05), (2.25, 1.05, 1.8, 2.65, 0.12), (1.1, 1.08, 1.0, 2.75, 0.12), (0.95, 1.05, 1.0, 2.7, 0.12)], col)
    block(m, 1.8, 0.6, 0.05, (0, 2.24, 2.44), GLASS, (-0.4, 0, 0), 0.01, "glass")
    for s in (-1, 1):
        block(m, 0.04, 0.55, 0.75, (s * 1.08, 2.25, 1.6), GLASS, edge=0.01, mat="glass")
        m.cyl(0.14, 0.14, 0.06, (s * 0.76, 1.15, 3.53), (P2, 0, 0), WHITE, "metal", 8)
        for z in (2.5, -1.6, -2.85):
            wheel(m, s * 1.05, 0.55, z, 0.55, 0.36)
        block(m, 0.07, 0.8, 4.6, (s * 1.12, 1.5, -1.55), col)
    n = 9
    v, f = [], []
    for z in [0.7 - k * 0.75 for k in range(7)]:
        sag = 0.05 * math.sin((0.7 - z) / 0.75 * math.pi + 1.5)
        v += [(math.cos(math.pi * i / (n - 1)) * 1.17, 1.7 + (max(0, math.sin(math.pi * i / (n - 1))) ** 0.6) * (1.42 + sag), z) for i in range(n)]
    for k in range(6):
        for i in range(n - 1):
            f.append([k * n + i, (k + 1) * n + i, (k + 1) * n + i + 1, k * n + i + 1])
    f += [list(range(n)), [6 * n + i for i in range(n)][::-1]]
    m.add(v, f, vary(OLIVE, 0.04), "plain", False, solid=True)
m = Model("lorry", 0.65, 1.0)
lorry(m, TAN2)
burnt("lorry_wreck", lambda m: lorry(m, TAN), (0, 0, 0.07))

# ---------- air defense ----------
m = Model("sam", 0.6, 1.2)
block(m, 5.4, 0.35, 5.4, (0, 0.17, 0), CONC, edge=0.1)
m.cyl(1.1, 0.9, 0.9, (0, 0.35, 0), (0, 0, 0), OLIVE2, n=14)
for k in range(4):
    block(m, 0.4, 0.22, 2.0, (math.sin(k * P2 + 0.78) * 1.6, 0.5, math.cos(k * P2 + 0.78) * 1.6), OLIVE2, (0, k * P2 + 0.78, 0))
m = Model("sam_top", 0.5, 1.0)  # at (0, 1.25, 0), turns
block(m, 1.9, 0.35, 1.9, (0, 0.17, 0), OLIVE)
for s in (-1, 1):
    block(m, 0.22, 1.2, 1.1, (s * 0.9, 0.85, -0.2), OLIVE)
block(m, 0.9, 0.8, 0.7, (0, 0.6, -0.8), OLIVE2)
m = Model("sam_rail", 0.4, 0.6)  # at (0, 1.2 + 1.25, 0), tips up
for x in (-0.6, 0.6):
    block(m, 0.16, 0.2, 5.0, (x, 0.12, 0.6), DARK)
block(m, 1.6, 0.16, 0.3, (0, 0.1, -0.6), OLIVE)
block(m, 1.6, 0.16, 0.3, (0, 0.1, 1.4), OLIVE)
def missile(m, r=0.17, L=4.2, col=WHITE):
    m.lathe([(0.001, L / 2), (r * 0.5, L / 2 - 0.3), (r, L / 2 - 0.8), (r, -L / 2), (r * 0.7, -L / 2 - 0.05), (0.001, -L / 2 - 0.05)][::-1], 10, (0, 0, 0), (P2, 0, 0), col)
    m.lathe([(r * 1.02, L / 2 - 1.05), (r * 1.02, L / 2 - 0.85)], 10, (0, 0, 0), (P2, 0, 0), RED)
    for k in range(4):
        a = k * P2 + 0.78
        for z, w in ((-L / 2 + 0.08 * L, 2 * r), (0.12 * L, 1.2 * r)):
            m.box(w, 0.03, 0.13 * L, (math.cos(a) * (r + w / 2), math.sin(a) * (r + w / 2), z), (0, 0, a), OLIVE2, "plain", 0, 0.03)
m = Model("sam_missile", 0.3, 0.4)
missile(m)
m = Model("rocket", 0.2, 0.2)
missile(m, 0.075, 1.5, 0x8A8F7A)
def sam_wreck(m):
    block(m, 5.4, 0.35, 5.4, (0, 0.17, 0), CONC2, edge=0.1)
    m.cyl(1.1, 0.9, 0.9, (0, 0.35, 0), (0.1, 0, 0.12), OLIVE2, n=12)
    for i, (x, z, a) in enumerate(((0.8, 1.0, 0.7), (-1.2, 0.2, 2.1), (0.4, -1.5, 3.4))):
        block(m, 0.25, 0.25, 3.4, (x, 0.75 + 0.2 * i, z), DARK, (0.22, a, 0.2))
    block(m, 1.8, 0.4, 1.7, (0.3, 1.2, 0.2), OLIVE, (0.3, 0.5, 0.35))
burnt("sam_wreck", sam_wreck)

m = Model("flak", 0.55, 0.8)  # twin gun on a ring
m.cyl(1.0, 0.95, 0.25, (0, 0, 0), (0, 0, 0), OLIVE2, n=14)
for k in range(3):
    a = k * TAU / 3 + 0.5
    block(m, 0.25, 0.16, 1.9, (math.sin(a) * 1.3, 0.1, math.cos(a) * 1.3), OLIVE2, (0, a, 0))
m = Model("flak_top", 0.5, 0.7)  # at (0, 0.3, 0)
for s in (-1, 1):
    block(m, 0.14, 1.0, 0.9, (s * 0.62, 0.5, -0.1), OLIVE)
    block(m, 0.45, 0.6, 0.55, (s * 1.0, 0.75, -0.15), OLIVE2)
block(m, 0.6, 0.12, 0.6, (0, 0.35, -0.9), DARK)
m.cyl(0.16, 0.2, 0.5, (0.0, 0.42, -0.95), (0, 0, 0), TAN2, n=8)
m.ball(0.17, (0, 1.12, -0.95), 0x5C4632, n=8)
m.ball(0.2, (0, 1.2, -0.95), OLIVE2, n=8, sy=0.7)
m = Model("flak_barrels", 0.3, 0.5)  # at (0, 1.15, 0)
for s in (-1, 1):
    m.pipe([(s * 0.3, 0, -0.5), (s * 0.3, 0, 2.6)], 0.055, DARK, "metal", 7)
    m.cyl(0.1, 0.13, 0.25, (s * 0.3, 0, 2.5), (P2, 0, 0), DARK, "metal", 8)
    block(m, 0.24, 0.26, 1.1, (s * 0.3, 0, -0.2), OLIVE2)
def flak_wreck(m):
    m.cyl(1.0, 0.95, 0.25, (0, 0, 0), (0, 0, 0), OLIVE2, n=12)
    for s in (-1, 1):
        m.pipe([(s * 0.3, 0.6, -0.5), (s * 0.6, 0.25, 2.4)], 0.07, DARK, n=6)
        block(m, 0.4, 0.5, 0.6, (s * 0.7, 0.5, -0.3), OLIVE2, (0.4, s, 0.5))
burnt("flak_wreck", flak_wreck)

# ---------- buildings ----------
def windows(m, w, d, y, n, s=1):
    for k in range(n):
        x = (k - (n - 1) / 2) * w / n
        for z in (d / 2 + 0.02, -d / 2 - 0.02):
            block(m, 0.95, 0.8, 0.08, (x, y, z), DARK, edge=0.02)
            block(m, 1.15, 0.12, 0.16, (x, y - 0.46, z), CONC2, edge=0.02)

m = Model("radar", 0.65, 1.6)
block(m, 7.0, 3.2, 6.0, (0, 1.6, 0), CONC, edge=0.12)
block(m, 7.4, 0.35, 6.4, (0, 3.3, 0), CONC2, edge=0.08)
windows(m, 6.0, 6.0, 2.0, 3)
block(m, 1.2, 2.2, 0.15, (3.55, 1.1, 0.8), OLIVE2, (0, P2, 0))
for x, z in ((-2.5, -2), (2.6, 2.1)):
    block(m, 1.2, 0.7, 1.0, (x, 3.8, z), STEEL)
m.cyl(1.3, 0.75, 2.6, (0, 3.45, 0), (0, 0, 0), OLIVE2, n=12)
m.pipe([(-3.0, 3.4, 2.4), (-3.0, 8.4, 2.4)], 0.06, DARK, n=5)
m = Model("radar_dish", 0.5, 1.2)  # at (0, 6.1, 0), turns
block(m, 1.1, 0.7, 1.1, (0, 0.3, 0), OLIVE)
v, f, NX, NY = [], [], 14, 6
for i in range(NX + 1):
    for j in range(NY + 1):
        x, y = (i / NX - 0.5) * 8.4, (j / NY - 0.5) * 3.8
        k = 1 - 0.25 * (abs(x) / 4.2) ** 3
        v.append((x, 2.1 + y * k, 0.4 + x * x * 0.075 + y * y * 0.09))
for i in range(NX):
    for j in range(NY):
        q = [i * (NY + 1) + j, (i + 1) * (NY + 1) + j, (i + 1) * (NY + 1) + j + 1, i * (NY + 1) + j + 1]
        f += [q]
m.add(v, f, vary(0xC9C1AE, 0.02), "plain", True)
m.add(v, [q[::-1] for q in f], vary(0x8C8878, 0.02), "plain", True)
m.add([(x, y, z - 0.09) for x, y, z in v], [q[::-1] for q in f], vary(0x8C8878, 0.02), "plain", True)
for x in (-2.6, 0, 2.6):
    m.pipe([(x, 0.5, 0.35 + x * x * 0.075), (x, 3.8, 0.4 + x * x * 0.075)], 0.07, OLIVE2, n=5)
m.pipe([(-4.0, 2.1, 1.5), (4.0, 2.1, 1.5)], 0.07, OLIVE2, n=5)
m.pipe([(0, 0.4, 0.4), (0, 1.6, 3.3)], 0.08, OLIVE2, n=6)
block(m, 1.3, 0.5, 0.35, (0, 1.75, 3.35), DARK)

m = Model("command", 0.65, 2.0)
block(m, 14, 4.2, 9, (0, 2.1, 0), CONC, edge=0.15)
block(m, 14.6, 0.5, 9.6, (0, 4.3, 0), CONC2, edge=0.1)
block(m, 6.5, 3.0, 6, (-2.6, 5.9, -0.5), CONC, edge=0.12)
block(m, 7.0, 0.4, 6.5, (-2.6, 7.5, -0.5), CONC2, edge=0.1)
windows(m, 12, 9, 2.6, 6)
m.move(-2.6, 3.4, -0.5)
windows(m, 5.4, 6, 2.6, 3)
m.move()
block(m, 2.2, 2.8, 0.2, (1.0, 1.4, 4.55), OLIVE2)
block(m, 3.4, 0.25, 1.8, (1.0, 3.1, 5.2), CONC2)
for x, z in ((3.5, -2), (5, 1.5), (2.2, 2.2)):
    block(m, 1.3, 0.8, 1.1, (x, 4.95, z), STEEL)
m.pipe([(5.8, 4.5, -3.4), (5.8, 13, -3.4)], 0.1, RED, n=6)
for y in (8, 10, 12):
    m.pipe([(5.0, y, -3.4), (6.6, y, -3.4)], 0.05, WHITE, n=4)
for z in (-1.2, 0.6):
    m.lathe([(0.001, 0), (0.6, 0.12), (1.0, 0.4)], 14, (-2.6 + z * 1.4, 8.2, z), (0.9, 0.7, 0), WHITE, open=True)
    m.pipe([(-2.6 + z * 1.4, 7.6, z), (-2.6 + z * 1.4, 8.3, z)], 0.07, DARK, n=5)

m = Model("barracks", 0.65, 1.5)
block(m, 12, 2.7, 5.4, (0, 1.35, 0), CONC, edge=0.08)
windows(m, 10.5, 5.4, 1.7, 5)
for s in (-1, 1):
    for k in range(12):
        block(m, 1.04, 0.1, 3.5, (-5.98 + k * 1.087, 3.42, s * 1.5), mixc(lin(ROOF), lin(CONC2), rnd.random() * 0.4), (s * 0.44, 0, 0), 0.02, much=0.12)
for x in (-6, 6):
    m.add([(x, 2.6, -2.7), (x, 2.6, 2.7), (x, 4.0, 0), (x - math.copysign(0.2, x), 2.6, -2.7), (x - math.copysign(0.2, x), 2.6, 2.7), (x - math.copysign(0.2, x), 4.0, 0)], [[0, 1, 2], [3, 4, 5], [0, 1, 4, 3], [1, 2, 5, 4], [2, 0, 3, 5]], vary(CONC, 0.03), "plain", False, solid=True)
block(m, 1.2, 2.1, 0.15, (0, 1.05, 2.75), RED)

m = Model("rubble", 0.7, 1.2)  # 10 x 7, scaled in the game
r = random.Random(4)
for i in range(70):
    a, q = r.random() * TAU, r.random() ** 0.7
    s = r.uniform(0.4, 1.7) * (1.1 - 0.5 * q)
    block(m, s * r.uniform(0.8, 2), s * 0.35, s, (math.cos(a) * q * 4.7, (1 - q) * 1.6 + 0.12, math.sin(a) * q * 3.3), [CONC2, 0x5C544A, CHAR, CONC][r.randrange(4)], (r.uniform(-0.5, 0.5), r.random() * 6, r.uniform(-0.5, 0.5)), 0.03, much=0.2)
for i in range(4):
    x = r.uniform(-3.5, 3.5)
    m.pipe([(x, 0, r.uniform(-2, 2)), (x + r.uniform(-1, 1), r.uniform(1.5, 3), r.uniform(-2, 2))], 0.05, RUST, n=4)
for x, z, w, h, ry in ((-4.6, 0.5, 3.6, 2.4, P2), (2.0, -3.2, 4.0, 1.7, 0)):
    v = [(-w / 2, 0, 0), (w / 2, 0, 0), (w / 2, h * 0.4, 0), (w * 0.2, h * 0.55, 0), (0, h, 0), (-w * 0.25, h * 0.8, 0), (-w / 2, h * 0.9, 0)]
    n = len(v)
    m.add(v + [(p[0], p[1], 0.35) for p in v], [list(range(n)), [n + i for i in range(n)][::-1]] + [[i, n + i, n + (i + 1) % n, (i + 1) % n] for i in range(n)], vary(0x6E655A, 0.05), "plain", False, None, (x, 0, z), (0, ry, 0), True)

def tank_store(m, col, stripe):
    m.cyl(3.3, 3.3, 0.3, (0, 0, 0), (0, 0, 0), CONC2, n=28)
    m.lathe([(2.7, 0.3), (2.7, 4.0), (2.62, 4.1), (0.4, 4.75), (0.001, 4.75)], 28, (0, 0, 0), (0, 0, 0), col, smooth=False)
    m.lathe([(2.74, 1.9), (2.74, 2.5)], 28, (0, 0, 0), (0, 0, 0), stripe, smooth=False)
    for k in range(9):
        m.pipe([(2.72, 0.5 + k * 0.42, -0.25), (2.95, 0.5 + k * 0.42, 0), (2.72, 0.5 + k * 0.42, 0.25)], 0.03, DARK, n=4)
    m.pipe([(-2.6, 0.8, 0), (-4.0, 0.8, 0), (-4.0, 0.0, 0)], 0.14, STEEL, "metal", 8)
m = Model("fuel_tank", 0.55, 1.2)
tank_store(m, 0xC2B79F, RED)
def tank_burst(m):
    n = 20
    v, f = [], []
    r = random.Random(3)
    hs = [r.uniform(1.0, 3.3) for _ in range(n)]
    v = [(math.cos(i / n * TAU) * 2.7, 0.1, math.sin(i / n * TAU) * 2.7) for i in range(n)] + [(math.cos(i / n * TAU) * (2.7 + hs[i] * 0.18), hs[i], math.sin(i / n * TAU) * (2.7 + hs[i] * 0.18)) for i in range(n)]
    f = [[i, n + i, n + (i + 1) % n, (i + 1) % n] for i in range(n)]
    m.add(v, f + [q[::-1] for q in f], lin(CONC), "plain")
    m.cyl(3.3, 3.3, 0.3, (0, 0, 0), (0, 0, 0), CONC2, n=24)
burnt("fuel_wreck", tank_burst)

m = Model("tower", 0.55, 1.0)
for sx in (-1, 1):
    for sz in (-1, 1):
        m.pipe([(sx * 1.4, 0, sz * 1.4), (sx * 1.0, 5.2, sz * 1.0)], 0.1, WOOD, n=6)
    for a, b in ((0.4, 2.4), (2.6, 4.6)):
        m.pipe([(sx * 1.36, a, -1.36), (sx * 1.14, b, 1.14)], 0.06, WOOD, n=5)
        m.pipe([(-1.36, a, sx * 1.36), (1.14, b, sx * 1.14)], 0.06, WOOD, n=5)
    block(m, 0.1, 0.9, 2.7, (sx * 1.35, 5.75, 0), TAN2)
    block(m, 2.7, 0.9, 0.1, (0, 5.75, sx * 1.35), TAN2)
block(m, 2.9, 0.15, 2.9, (0, 5.25, 0), WOOD)
for sx in (-1, 1):
    m.pipe([(sx * 1.2, 5.3, sx * 1.2), (sx * 1.2, 7.7, sx * 1.2)], 0.06, WOOD, n=5)
block(m, 3.4, 0.12, 3.4, (0, 7.75, 0), ROOF, (0.1, 0, 0))

def cloth(m, grid, col, seams=(), thick=0.0, dust=0.45, seed=1):
    """A sheet of tent canvas over a grid of points, rows along the tent: bleached on top, dusty at the foot, dark at the seams."""
    nr, nc = len(grid), len(grid[0])
    top = max(p[1] for row in grid for p in row)
    v = [p for row in grid for p in row]
    cc = []
    for k, row in enumerate(grid):
        for p in row:
            q = 0.86 + 0.2 * p[1] / top + 0.16 * noise.noise(Vector(p) * 0.7 + Vector((seed * 5, 0, 0))) + 0.07 * noise.noise(Vector(p) * 2.6)
            c = [x * q * (0.8 if k in seams else 1) for x in lin(col)]
            cc.append(mixc(c, lin(0xA98B60), 0.65 * max(0, 1 - p[1] / dust)))
    f = [[a * nc + b, a * nc + b + 1, (a + 1) * nc + b + 1, (a + 1) * nc + b] for a in range(nr - 1) for b in range(nc - 1)]
    if thick:
        n = nr * nc
        rim = [b for b in range(nc)] + [a * nc + nc - 1 for a in range(1, nr)] + [(nr - 1) * nc + b for b in range(nc - 2, -1, -1)] + [a * nc for a in range(nr - 2, 0, -1)]
        v += [(x, y - thick, z) for x, y, z in v]
        cc += [[x * 0.5 for x in c] for c in cc]
        f += [[n + i for i in q[::-1]] for q in f]
        f += [[rim[(i + 1) % len(rim)], rim[i], rim[i] + n, rim[(i + 1) % len(rim)] + n] for i in range(len(rim))]
    # The tent stands round the origin, so outwards is away from it
    m.add(v, f, cc, "plain", True, None, solid=True)


def peg(m, a, b):  # a rope from the tent to a peg
    m.pipe([a, b], 0.022, 0xC8BC9A, n=4)
    d = (Vector(b) - Vector(a)).normalized() * 0.1
    m.pipe([(b[0] + d.x, 0.2, b[2] + d.z), (b[0] - d.x, -0.05, b[2] - d.z)], 0.035, WOOD, n=5)


m = Model("tent", 0.6, 1.2)  # 5.2 m wide, 6.4 m along z, door towards +z
CANVAS, CANVAS2 = 0x8A8059, 0x776D4B
ROWS = 16
zs = [-3.2 + 6.4 * k / ROWS for k in range(ROWS + 1)]
slack = [math.sin(k / ROWS * math.pi * 4) ** 2 for k in range(ROWS + 1)]  # held up by a pole every 1.6 m
for s in (-1, 1):
    cloth(m, [[(s * (2.62 - 0.17 * u + 0.05 * math.sin(k * 1.9) * (1 - u)), 1.45 * u, z) for u in (0, 0.12, 0.5, 1)] for k, z in enumerate(zs)], CANVAS2, (0, 4, 8, 12, 16), seed=2 + s)
    # The roof hangs over the walls, with a loose edge
    slope = [(s * 2.86 * u, 2.86 - 1.56 * u ** 0.94) for u in (0, 0.03, 0.2, 0.4, 0.6, 0.8, 0.93, 1)]
    cloth(m, [[(x, y - 0.13 * g * math.sin(math.pi * min(1, abs(x) / 2.86)) - 0.05 * g - (0.07 * g if abs(x) > 2.8 else 0), z * 1.045) for x, y in slope] for z, g in zip(zs, slack)], CANVAS, (0, 4, 8, 12, 16), 0.05, 0.1, 5 + s)
    for k in (0, 4, 8, 12, 16):
        peg(m, (s * 2.8, 1.32, zs[k] * 1.04), (s * 3.75, 0.05, zs[k] * 1.12))
    e = s * 3.18
    m.add([(-2.6, 0, e), (2.6, 0, e), (2.45, 1.45, e), (0, 2.8, e), (-2.45, 1.45, e)], [[0, 1, 2, 3, 4]], [mixc(lin(CANVAS2), lin(0xA98B60), 0.5)] * 2 + [lin(CANVAS2)] * 3, "plain", False, solid=True)
    m.pipe([(0, 0, s * 3.3), (0, 3.02, s * 3.3)], 0.05, WOOD, n=6)
    peg(m, (0, 2.95, s * 3.3), (0.0, 0.05, s * 4.7) if s < 0 else (1.9, 0.05, 4.5))
peg(m, (0, 2.95, 3.3), (-1.9, 0.05, 4.5))
m.pipe([(0, 2.88, -3.38), (0, 2.88, 3.38)], 0.045, CANVAS2, n=5)
# The door: a dark way in, its flaps tied back
m.add([(-0.62, 0, 3.2), (0.62, 0, 3.2), (0.5, 1.75, 3.2), (0, 2.2, 3.2), (-0.5, 1.75, 3.2)], [[0, 1, 2, 3, 4]], lin(CHAR), "plain", False, solid=True)
for s in (-1, 1):
    m.pipe([(s * 0.12, 2.15, 3.27), (s * 0.55, 1.6, 3.32), (s * 0.78, 0.95, 3.34), (s * 0.72, 0.05, 3.36)], 0.09, CANVAS, n=6, ends=0.17)
    m.ball(0.12, (s * 0.77, 1.0, 3.36), 0xC8BC9A, n=6, sy=0.35)
block(m, 0.75, 0.03, 0.6, (1.35, 2.22, 1.0), 0x6E6B4A, (0, 0, -0.52), 0.0)  # a patch

m = Model("crates", 0.6, 0.8)
for x, y, z, s, c in ((0, 0, 0, 1.3, OLIVE), (1.4, 0, 0.2, 1.2, WOOD), (0.4, 1.3, 0.1, 1.1, OLIVE2), (-0.2, 0, 1.5, 1.2, WOOD), (1.3, 0, 1.6, 1.0, OLIVE)):
    block(m, s * 1.15, s, s, (x, y + s / 2, z), c, (0, 0.1 * x, 0), 0.03)
    for q in (-0.3, 0.3):
        block(m, 0.1, s + 0.03, s + 0.04, (x + q * s, y + s / 2, z), DARK, (0, 0.1 * x, 0), 0.01)
m = Model("barrels", 0.6, 0.7)
for x, z, c in ((0, 0, RED), (0.75, 0.1, RED), (0.35, 0.68, OLIVE), (-0.6, 0.6, RUST), (1.1, 0.8, OLIVE)):
    m.lathe([(0.3, 0), (0.3, 0.3), (0.325, 0.32), (0.3, 0.34), (0.3, 0.62), (0.325, 0.64), (0.3, 0.66), (0.3, 0.95), (0.27, 0.95), (0.001, 0.93)], 12, (x, 0, z), (0, 0, 0), c)
m = Model("sandbags", 0.6, 0.6)  # a curved wall 5 m wide, open side towards -z
for k in range(3):
    for i in range(9 - k % 2):
        a = (i + 0.5 * (k % 2) - 4) * 0.3
        m.ball(0.42, (math.sin(a) * 2.6, 0.17 + k * 0.29, math.cos(a) * 2.6 - 0.2), [0xB49C72, 0xA58D66, 0xBBA57E][(i + k) % 3], n=8, sy=0.42, sz=0.62, rot=(0, a, 0))
m = Model("wall", 0.6, 1.0)  # 6 m of base wall along x
block(m, 6.02, 2.6, 0.45, (0, 1.3, 0), CONC, edge=0.05, much=0.06)
block(m, 6.02, 0.25, 0.8, (0, 0.12, 0), CONC2, edge=0.05)
for x in (-3, 0):
    block(m, 0.5, 2.9, 0.7, (x, 1.45, 0), CONC2)
m.pipe([(-3, 2.95, 0), (0, 2.85, 0), (3, 2.95, 0)], 0.035, DARK, n=4)
m = Model("gate", 0.6, 1.0)
for s in (-1, 1):
    block(m, 1.2, 3.6, 1.2, (s * 5.2, 1.8, 0), CONC2, edge=0.08)
    block(m, 1.4, 0.3, 1.4, (s * 5.2, 3.7, 0), CONC)
    for k in range(4):
        block(m, 1.23, 0.3, 1.23, (s * 5.2, 0.5 + k * 0.62, 0), RED if k % 2 else WHITE, edge=0.02)
m.pipe([(-4.6, 1.0, 0.3), (-4.9, 6.5, 0.3)], 0.09, WHITE, n=6)
m = Model("pole", 0.4, 0.6)
m.pipe([(0, 0, 0), (0.05, 8.2, 0)], 0.13, WOOD, n=6)
block(m, 2.4, 0.16, 0.16, (0, 7.6, 0), WOOD)
for x in (-1.0, 0, 1.0):
    m.cyl(0.07, 0.05, 0.22, (x, 7.7, 0), (0, 0, 0), WHITE, n=6)
m = Model("lamp_post", 0.4, 0.6)  # its lantern hangs at (0, 5.75, 1.5), see src/lamps.ts
m.cyl(0.2, 0.17, 0.5, (0, 0, 0), (0, 0, 0), CONC2, n=8)
m.pipe([(0, 0.4, 0), (0, 5.4, 0), (0, 6.05, 0.35), (0, 6.2, 1.0), (0, 6.15, 1.6)], 0.085, STEEL, "metal", 7)
m.cyl(0.42, 0.14, 0.24, (0, 5.95, 1.5), (0, 0, 0), DARK, "metal", 10)
m.cyl(0.17, 0.24, 0.32, (0, 5.62, 1.5), (0, 0, 0), 0xFFE9B8, "glow", 8)
m = Model("bridge", 0.65, 2.0)  # 44 m along x, deck top at y = 0
block(m, 46, 0.7, 8.4, (0, -0.35, 0), CONC, edge=0.08)
for s in (-1, 1):
    block(m, 46, 0.3, 0.6, (0, 0.15, s * 3.9), CONC2)
    for k in range(16):
        block(m, 0.25, 1.0, 0.25, (-22.5 + k * 3, 0.7, s * 3.95), CONC2)
    m.pipe([(-23, 1.15, s * 3.95), (23, 1.15, s * 3.95)], 0.09, STEEL, "metal", 6)
    m.pipe([(-23, 0.75, s * 3.95), (23, 0.75, s * 3.95)], 0.06, STEEL, "metal", 5)
    block(m, 46, 1.0, 0.7, (0, -1.1, s * 2.8), CONC2)
for x in (-8, 8):
    block(m, 1.8, 11, 6.6, (x, -6.4, 0), CONC2, edge=0.25)
    block(m, 2.6, 0.8, 8.0, (x, -1.7, 0), CONC, edge=0.1)

# ---------- towns, the harbor and landmarks ----------
ADOBE, ADOBE2, ADOBE3, LIME = 0xB99368, 0xA67F56, 0xC7A67C, 0xD6C8AC
BLUE, GREEN = 0x3F6E80, 0x4D6B4A


def adobe(m, w, h, d, at, col):
    """One flat-roofed box with a parapet, beam ends and a door or windows."""
    x, y, z = at
    block(m, w, h, d, (x, y + h / 2, z), col, edge=0.14, much=0.05)
    for s in (-1, 1):
        block(m, w + 0.1, 0.5, 0.35, (x, y + h + 0.2, z + s * (d / 2 - 0.13)), col, edge=0.1)
        block(m, 0.35, 0.5, d + 0.1, (x + s * (w / 2 - 0.13), y + h + 0.2, z), col, edge=0.1)
    block(m, w - 0.6, 0.06, d - 0.6, (x, y + h + 0.03, z), mixc(lin(col), lin(CONC2), 0.6), edge=0.01)
    n = max(2, int(w / 1.6))
    for k in range(n):
        for s in (-1, 1):
            m.cyl(0.09, 0.09, 0.35, (x + (k - (n - 1) / 2) * w / n, y + h - 0.35, z + s * d / 2 - (0.35 if s < 0 else 0)), (P2, 0, 0), WOOD, n=5)
    for k in range(max(1, int(w / 3))):
        q = x + (k - (max(1, int(w / 3)) - 1) / 2) * 2.6
        for s in (-1, 1):
            block(m, 0.75, 0.9, 0.1, (q, y + 1.65, z + s * (d / 2 + 0.01)), DARK, edge=0.02)


def door(m, x, y, z, col, ry=0):
    block(m, 1.1, 2.0, 0.14, (x, y + 1.0, z), col, (0, ry, 0), 0.02)


m = Model("house_0", 0.65, 1.5)
adobe(m, 8, 3.1, 6.2, (0, 0, 0), ADOBE)
door(m, 2.2, 0, 3.14, BLUE)
block(m, 1.0, 0.7, 0.9, (-2.4, 3.5, -1.4), STEEL)
m = Model("house_1", 0.65, 1.8)
adobe(m, 9.5, 3.2, 7, (0, 0, 0), ADOBE3)
adobe(m, 5, 2.8, 5.2, (-1.9, 3.2, -0.6), ADOBE3)
door(m, 0, 0, 3.54, GREEN)
m.lathe([(0.7, 0), (0.7, 1.2), (0.001, 1.35)], 12, (3.2, 3.3, -1.5), (0, 0, 0), 0x2F3338)
m = Model("house_2", 0.65, 1.5)
adobe(m, 6.5, 3.0, 9, (-2.2, 0, 0), ADOBE2)
adobe(m, 5.5, 2.7, 5, (3.4, 0, -2), ADOBE2)
door(m, 3.4, 0, 0.55, WOOD)
for x in (1.4, 5.6):
    m.pipe([(x, 0, 3.6), (x, 2.4, 3.6)], 0.08, WOOD, n=5)
for k in range(9):
    block(m, 0.35, 0.06, 3.4, (1.3 + k * 0.54, 2.45, 2.0), WOOD, (0.05, 0, 0), 0.01, much=0.25)
m = Model("house_3", 0.65, 1.5)
adobe(m, 6, 3.0, 5.4, (0, 0, 0), LIME)
door(m, -1.3, 0, 2.74, BLUE)
for k in range(8):
    block(m, 0.62, 0.05, 2.0, (-2.2 + k * 0.63, 2.55, 3.6), RED if k % 2 else WHITE, (0.22, 0, 0), 0.01)
for x in (-2.4, 2.4):
    m.pipe([(x, 0, 4.5), (x, 2.35, 4.5)], 0.05, WOOD, n=5)
m = Model("stall", 0.6, 1.0)
for x in (-1.5, 1.5):
    for z in (-1.1, 1.1):
        m.pipe([(x, 0, z), (x, 2.3 + z * 0.15, z)], 0.05, WOOD, n=5)
for k in range(6):
    block(m, 0.6, 0.05, 2.9, (-1.5 + k * 0.6, 2.4, 0), (0x9A5B34 if k % 2 else LIME), (-0.14, 0, 0), 0.01)
block(m, 2.8, 0.8, 1.0, (0, 0.4, 0.4), WOOD)
for k in range(9):
    m.ball(0.17, (-1.1 + k * 0.28, 0.9, 0.4 + (k % 3 - 1) * 0.22), [0xB5652A, 0x6E7F33, 0xA8382A][k % 3], n=6)
m = Model("yard_wall", 0.6, 1.0)  # 5 m along x
block(m, 5.05, 1.5, 0.4, (0, 0.75, 0), ADOBE, edge=0.1, much=0.08)
m = Model("water_tower", 0.55, 1.5)
for a in range(4):
    c, s = math.cos(a * P2 + 0.785), math.sin(a * P2 + 0.785)
    m.pipe([(c * 2.5, 0, s * 2.5), (c * 1.7, 7.2, s * 1.7)], 0.14, STEEL, n=6)
    c2, s2 = math.cos(a * P2 + 2.356), math.sin(a * P2 + 2.356)
    m.pipe([(c * 2.4, 0.8, s * 2.4), (c2 * 1.95, 5.5, s2 * 1.95)], 0.05, STEEL, n=4)
    m.pipe([(c * 2.1, 3.6, s * 2.1), (c2 * 2.1, 3.6, s2 * 2.1)], 0.07, STEEL, n=4)
m.lathe([(0.001, 6.9), (1.6, 7.1), (2.5, 7.7), (2.5, 10.4), (2.6, 10.5), (0.3, 11.5), (0.001, 11.5)], 20, (0, 0, 0), (0, 0, 0), LIME, smooth=False)
m.lathe([(2.53, 8.6), (2.53, 9.3)], 20, (0, 0, 0), (0, 0, 0), BLUE, smooth=False)
m.pipe([(0, 0, 0), (0, 7, 0)], 0.2, STEEL, n=6)
m = Model("car", 0.55, 0.8)
hull(m, [(2.1, 0.7, 0.35, 0.85, 0.12), (1.9, 0.82, 0.3, 0.95, 0.12), (-1.9, 0.82, 0.3, 0.98, 0.12), (-2.1, 0.75, 0.4, 0.92, 0.12)], LIME)
hull(m, [(0.95, 0.7, 0.9, 0.98, 0.04), (0.4, 0.66, 0.9, 1.45, 0.1), (-1.0, 0.66, 0.9, 1.45, 0.1), (-1.5, 0.7, 0.9, 0.98, 0.04)], GLASS, "glass")
block(m, 1.2, 0.06, 1.3, (0, 1.46, -0.3), LIME)
for x in (-0.82, 0.82):
    for z in (-1.25, 1.3):
        wheel(m, x, 0.34, z, 0.34, 0.24)
    m.cyl(0.09, 0.09, 0.05, (x * 0.62, 0.64, 2.09), (P2, 0, 0), WHITE, "metal", 8)
m = Model("boat", 0.55, 1.0)  # a wooden fishing boat, water at y = 0
hull(m, [(4.6, 0.12, 0.5, 1.5, 0.05), (3.4, 0.8, -0.1, 1.25, 0.3), (0.5, 1.35, -0.4, 0.95, 0.5), (-2.8, 1.25, -0.35, 1.0, 0.5), (-3.8, 0.95, 0.0, 1.15, 0.3)], BLUE)
hull(m, [(3.0, 0.65, 0.96, 1.02, 0.02), (0.5, 1.15, 0.8, 0.99, 0.05), (-3.4, 0.95, 0.9, 1.04, 0.02)], WOOD)
block(m, 1.5, 1.4, 1.6, (0, 1.65, -1.9), LIME)
block(m, 1.8, 0.1, 1.9, (0, 2.4, -1.9), BLUE)
for z in (-1.08,):
    block(m, 1.2, 0.5, 0.06, (0, 1.95, z), GLASS, mat="glass", edge=0.01)
m.pipe([(0, 0.9, 1.2), (0, 4.6, 1.0)], 0.07, WOOD, n=5)
m.pipe([(0, 1.6, 1.2), (0, 3.2, 3.6)], 0.05, WOOD, n=5)
m = Model("pier", 0.6, 1.2)  # 12 m along z, deck at y = 0
for k in range(20):
    block(m, 3.3, 0.14, 0.52, (rnd.uniform(-0.06, 0.06), -0.07, -5.7 + k * 0.6), WOOD, (0, rnd.uniform(-0.02, 0.02), 0), 0.02, much=0.25)
for z in (-4.5, 0, 4.5):
    for x in (-1.4, 1.4):
        m.cyl(0.17, 0.15, 6.0, (x, -5.4, z), (0, 0, 0), 0x55432F, n=7)
    block(m, 3.4, 0.25, 0.25, (0, -0.3, z), 0x55432F)
m = Model("quay", 0.6, 1.5)  # 12 m of concrete harbor edge along x, top at y = 0, water side towards +z
block(m, 12.04, 6, 9, (0, -3, 0), CONC, edge=0.1, much=0.05)
block(m, 12.04, 0.3, 0.6, (0, 0.1, 4.2), CONC2)
for x in (-4, 0, 4):
    m.cyl(0.55, 0.55, 0.35, (x, -0.9, 4.5), (P2, 0, 0), RUBBER, n=10)
    m.cyl(0.18, 0.24, 0.5, (x + 1.6, 0.2, 3.7), (0, 0, 0), DARK, n=8)
m = Model("warehouse", 0.6, 2.0)  # 18 x 11
block(m, 18, 4.6, 11, (0, 2.3, 0), 0x8F8672, edge=0.08)
for s in (-1, 1):
    for k in range(18):
        block(m, 1.04, 0.1, 6.0, (-8.5 + k, 5.5, s * 2.75), mixc(lin(0x77705F), lin(RUST), rnd.random() ** 3 * 0.8), (s * 0.3, 0, 0), 0.02, much=0.08)
for x in (-9, 9):
    v = [(x, 4.5, -5.4), (x, 4.5, 5.4), (x, 6.2, 0)]
    m.add(v, [[0, 1, 2], [2, 1, 0]], vary(0x8F8672, 0.03), "plain")
for x in (-5, 1):
    block(m, 3.6, 3.6, 0.15, (x, 1.8, 5.55), OLIVE2)
    for k in range(5):
        block(m, 3.6, 0.08, 0.2, (x, 0.5 + k * 0.7, 5.56), DARK, edge=0.01)
m = Model("containers", 0.6, 1.2)
for x, y, z, ry, c in ((0, 0, 0, 0, RUST), (0.2, 0, 2.7, 0, BLUE), (0.4, 2.45, 1.2, 0.04, OLIVE), (7.0, 0, 0.8, 0.3, 0x8A7048)):
    m.move(x, y, z, 0, ry, 0)
    block(m, 6.1, 2.4, 2.4, (0, 1.2, 0), c, edge=0.05)
    for k in range(11):
        for s in (-1, 1):
            block(m, 0.14, 2.0, 0.06, (-2.75 + k * 0.55, 1.2, s * 1.21), c, edge=0.01)
m.move()
m = Model("crane", 0.55, 1.5)
for x in (-2.6, 2.6):
    for z in (-2.6, 2.6):
        m.pipe([(x, 0, z), (x * 0.6, 7, z * 0.6)], 0.22, 0xB07A2C, n=6)
block(m, 4.0, 2.2, 4.4, (0, 8.0, 0), 0xB07A2C)
block(m, 1.4, 1.3, 1.2, (1.9, 8.2, 2.0), GLASS, mat="glass")
block(m, 2.6, 1.6, 2.2, (0, 8.4, -3.0), CONC2)
for s in (-0.7, 0.7):
    m.pipe([(s, 8.8, 1.8), (s * 0.3, 17.5, 14)], 0.12, 0xB07A2C, n=5)
for k in range(9):
    t0, t1 = k / 9, (k + 1) / 9
    q = lambda t, s: (s * 0.7 * (1 - 0.7 * t), 8.8 + 8.7 * t, 1.8 + 12.2 * t)
    m.pipe([q(t0, -1), q(t1, 1)], 0.05, 0xB07A2C, n=4)
m.pipe([(0, 9.2, -1.5), (0, 13.5, -1.2), (0, 17.5, 14)], 0.05, DARK, n=4)
m.pipe([(0, 17.4, 14), (0, 6, 14)], 0.05, DARK, n=4)
m = Model("mast", 0.5, 1.0)
block(m, 4.2, 2.6, 3.2, (3.4, 1.3, 0), CONC, edge=0.08)
block(m, 4.5, 0.25, 3.5, (3.4, 2.7, 0), CONC2)
block(m, 1.0, 1.9, 0.1, (3.0, 0.95, 1.63), OLIVE2)
block(m, 2.2, 0.5, 2.2, (0, 0.25, 0), CONC2)
for a in range(3):
    c, s = math.cos(a * TAU / 3), math.sin(a * TAU / 3)
    c2, s2 = math.cos((a + 1) * TAU / 3), math.sin((a + 1) * TAU / 3)
    for k in range(8):
        col = RED if k % 2 else WHITE
        r0, r1 = 0.75 - k * 0.07, 0.75 - (k + 1) * 0.07
        m.pipe([(c * r0, 0.4 + k * 2.6, s * r0), (c * r1, 0.4 + (k + 1) * 2.6, s * r1)], 0.09, col, n=5)
        m.pipe([(c * r0, 0.4 + k * 2.6, s * r0), (c2 * r1, 0.4 + (k + 1) * 2.6, s2 * r1)], 0.05, col, n=4)
    m.pipe([(c * 0.3, 16, s * 0.3), (c * 8.5, 0, s * 8.5)], 0.03, DARK, n=4)
for y, a in ((15, 0.4), (17.5, 2.6), (12.5, 4.4)):
    m.lathe([(0.001, 0), (0.6, 0.15), (0.95, 0.45)], 12, (math.sin(a) * 0.5, y, math.cos(a) * 0.5), (P2, a, 0), WHITE, open=True)
m = Model("power", 0.6, 1.8)  # generator hall with chimneys and transformers, 13 x 8
block(m, 8, 5, 8, (-2.5, 2.5, 0), CONC, edge=0.12)
block(m, 8.4, 0.4, 8.4, (-2.5, 5.1, 0), CONC2)
for z in (-2, 2):
    m.lathe([(0.75, 0), (0.6, 8.2), (0.66, 8.3), (0.5, 8.3), (0.5, 7.6)], 14, (-4.4, 5.2, z), (0, 0, 0), CONC2)
    m.lathe([(0.67, 6.6), (0.64, 7.6)], 14, (-4.4, 5.2, z), (0, 0, 0), RED)
for k in range(5):
    block(m, 0.9, 1.5, 0.1, (-5.3 + k * 1.4, 3.2, 4.02), DARK, edge=0.02)
for z in (-2.6, 0, 2.6):
    block(m, 2.0, 2.0, 1.5, (4.6, 1.2, z), OLIVE2)
    for k in range(5):
        block(m, 2.1, 1.5, 0.07, (4.6, 1.2, z - 0.5 + k * 0.25), DARK, edge=0.01)
    for x in (4.0, 4.6, 5.2):
        m.lathe([(0.11, 0), (0.17, 0.1), (0.1, 0.2), (0.17, 0.3), (0.1, 0.4), (0.15, 0.5), (0.04, 0.8)], 8, (x, 2.2, z), (0, 0, 0), 0x8A4B34)
for x in (3.0, 6.4):
    for z in (-3.7, 3.7):
        m.pipe([(x, 0, z), (x, 5.6, z)], 0.12, STEEL, n=5)
    m.pipe([(x, 5.4, -3.7), (x, 5.4, 3.7)], 0.1, STEEL, n=5)
m = Model("barrier", 0.55, 1.0)  # checkpoint booth and striped bar across a road along z
block(m, 2.2, 2.5, 2.2, (6.2, 1.25, 0), CONC, edge=0.06)
block(m, 2.7, 0.2, 2.7, (6.2, 2.6, 0), RED)
for z in (1.12, -1.12):
    block(m, 1.3, 0.8, 0.05, (6.2, 1.65, z), GLASS, mat="glass", edge=0.01)
block(m, 0.5, 1.2, 0.5, (4.5, 0.6, 0), CONC2)
for k in range(8):
    # raised, because there is traffic
    block(m, 1.0, 0.16, 0.14, (4.3 - k * 0.3, 1.5 + k * 0.95, 0), RED if k % 2 else WHITE, (0, 0, -1.265), edge=0.01)
for x in (-6, -7.6):
    block(m, 1.4, 0.9, 1.0, (x, 0.45, 0.3 * x + 1.8), CONC2, (0, 0.2, 0), 0.12)
m = Model("ruin", 0.65, 1.8)  # an old mud fort, 22 x 18
r = random.Random(9)
for x0, z0, x1, z1 in ((-11, -9, 11, -9), (11, -9, 11, 9), (11, 9, 3, 9), (-3, 9, -11, 9), (-11, 9, -11, -9)):
    L = math.hypot(x1 - x0, z1 - z0)
    n = int(L / 2)
    for k in range(n):
        t = (k + 0.5) / n
        h = 3.2 * r.uniform(0.35, 1.15)
        block(m, L / n + 0.1, h, 1.2, (x0 + (x1 - x0) * t, h / 2, z0 + (z1 - z0) * t), ADOBE2, (0, P2 if x0 == x1 else 0, 0), 0.16, much=0.08)
for x, z, h in ((-11, -9, 6.2), (11, -9, 4.6), (11, 9, 5.6), (-11, 9, 3.4)):
    m.lathe([(2.6, 0), (2.1, h), (1.5, h + 0.1), (1.5, h - 0.8), (0.001, h - 0.8)], 12, (x, 0, z), (0, 0, 0), ADOBE2, smooth=False)
adobe(m, 6, 3, 5, (-4, 0, -4.5), ADOBE2)
m = Model("lighthouse", 0.6, 1.5)
m.lathe([(4.2, 0), (4.2, 1.0), (3.0, 1.1), (1.8, 15), (2.5, 15.2), (2.5, 15.6), (1.4, 15.6)], 20, (0, 0, 0), (0, 0, 0), LIME, smooth=False)
for y in (3.5, 8.5):
    m.lathe([(3.02 - (y - 1.1) * 0.0863, y), (3.02 - (y + 1.4) * 0.0863, y + 2.5)], 20, (0, 0, 0), (0, 0, 0), RED, smooth=False)
m.lathe([(1.3, 15.6), (1.3, 17.6)], 12, (0, 0, 0), (0, 0, 0), GLASS, "glass")
m.lathe([(1.7, 17.6), (0.2, 18.8), (0.001, 19.6)], 14, (0, 0, 0), (0, 0, 0), RED)
adobe(m, 7, 3, 5, (7, 0, 0), LIME)
m = Model("shipwreck", 0.65, 2.0)  # a rusted freighter lying on the beach, 46 m along z
m.move(0, -0.6, 0, 0, 0, 0.3)
hull(m, [(23, 0.3, 2.5, 8.6, 0.1), (17, 3.4, 0.2, 7.4, 1.2), (6, 4.8, 0, 6.4, 1.6), (4.2, 4.8, 0, 6.3, 1.6)], RUST)
hull(m, [(1.5, 4.8, 0, 6.2, 1.6), (-14, 4.7, 0, 6.6, 1.6), (-21, 3.4, 1.4, 7.4, 1.4)], RUST)
for z, w, h, y in ((-14, 6.4, 3, 6.6), (-14.4, 5.4, 2.6, 9.6)):
    block(m, w, h, 6 - (y - 6.6) * 0.5, (0, y + h / 2, z), 0x9C8D78, edge=0.1, much=0.12)
    for k in range(4):
        block(m, 0.8, 0.8, 0.08, (-2 + k * 1.33, y + h * 0.6, z + 3.05 - (y - 6.6) * 0.25), CHAR, edge=0.02)
m.lathe([(1.2, 0), (1.05, 4)], 14, (0, 12.0, -16), (-0.1, 0, 0), 0x6A3A28)
m.lathe([(0.9, 0), (0.9, 4.02), (1.05, 4.0)], 14, (0, 12.0, -16), (-0.1, 0, 0), CHAR)
m.pipe([(0, 6, 10), (0.6, 15, 10.5)], 0.22, RUST, n=6)
for x, z in ((2, 11), (-1.8, 14), (0, -4), (1.6, -8)):
    block(m, 2.6, 0.7, 2.4, (x, 6.6, z), 0x5E3826, (0, 0.1 * z, 0), 0.05, much=0.15)
m.move()
for k in range(7):
    block(m, r.uniform(1, 3), 0.15, r.uniform(0.8, 2), (r.uniform(-8, 8), 0.3, r.uniform(-4, 8)), RUST, (r.uniform(-0.3, 0.3), r.random() * 6, r.uniform(-0.3, 0.3)), 0.02, much=0.25)

# ---------- the enemy network: hunter helicopter, fuel truck, broken bridge ----------
def hind(m):  # nose towards +z, rotor at (0, 2.75, 0.3), tail rotor at (-0.4, 2.7, -9.4)
    hull(m, [(6.6, 0.35, -0.75, 0.0, 0.2), (5.9, 0.75, -1.05, 0.25, 0.3), (4.4, 0.95, -1.15, 0.55, 0.3), (2.6, 1.12, -1.2, 1.15, 0.32), (0.5, 1.15, -1.15, 1.35, 0.32), (-2.0, 1.1, -1.05, 1.35, 0.32), (-3.6, 0.7, -0.5, 1.15, 0.28), (-5.2, 0.42, 0.0, 1.0, 0.2), (-8.6, 0.24, 0.45, 1.0, 0.1), (-9.4, 0.16, 0.6, 1.0, 0.07)], TAN2)
    hull(m, [(5.7, 0.35, 0.2, 0.7, 0.2), (5.2, 0.6, 0.2, 1.1, 0.35), (4.3, 0.62, 0.3, 1.15, 0.35), (4.1, 0.5, 0.4, 1.0, 0.3)], GLASS, "glass")
    hull(m, [(4.0, 0.4, 0.9, 1.45, 0.2), (3.5, 0.68, 0.9, 1.95, 0.4), (2.5, 0.72, 1.0, 2.0, 0.4), (2.2, 0.6, 1.0, 1.8, 0.3)], GLASS, "glass")
    hull(m, [(2.4, 0.75, 1.1, 1.9, 0.25), (1.6, 0.95, 1.1, 2.3, 0.3), (-1.6, 0.9, 1.1, 2.25, 0.3), (-3.2, 0.4, 0.9, 1.4, 0.15)], OLIVE)
    m.cyl(0.24, 0.18, 0.6, (0, 2.2, 0.3), (0, 0, 0), DARK, "metal", 10)
    for s in (-1, 1):
        m.cyl(0.3, 0.33, 0.5, (s * 0.45, 1.78, 2.3), (P2, 0, 0), DARK, n=12)
        m.cyl(0.22, 0.26, 0.5, (s * 0.98, 1.6, -1.2), (0, 0, s * -P2), 0x3A3632, "metal", 10)
        m.add([(s * 1.0, 0.45, 0.3), (s * 3.5, -0.35, 0.0), (s * 3.5, -0.35, -1.1), (s * 1.0, 0.45, -1.5), (s * 1.0, 0.65, 0.25), (s * 3.5, -0.24, -0.04), (s * 3.5, -0.24, -1.06), (s * 1.0, 0.65, -1.45)],
              [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], vary(OLIVE, 0.03), "plain", False, solid=True)
        for x, y in ((1.9, -0.35), (2.7, -0.6)):
            block(m, 0.12, 0.45, 0.7, (s * x, y + 0.35, -0.55), DARK)
            m.cyl(0.3, 0.3, 2.0, (s * x, y - 0.12, -1.45), (P2, 0, 0), OLIVE2, n=14)
            m.cyl(0.27, 0.27, 0.02, (s * x, y - 0.12, 0.56), (P2, 0, 0), DARK, n=14)
        m.add([(s * 0.1, 0.8, -8.0), (s * 1.9, 0.8, -8.5), (s * 1.9, 0.8, -9.1), (s * 0.1, 0.8, -9.1), (s * 0.1, 0.9, -8.0), (s * 1.9, 0.86, -8.5), (s * 1.9, 0.86, -9.1), (s * 0.1, 0.9, -9.1)],
              [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], vary(OLIVE, 0.03), "plain", False, solid=True)
        for k in range(4):
            block(m, 0.05, 0.5, 0.55, (s * 1.13, 0.45, 1.8 - k * 0.95), GLASS, edge=0.03, mat="glass")
        block(m, 0.05, 0.28, 1.7, (s * 1.13, -0.25, 0.6), RED, edge=0.01)
        m.cyl(0.32, 0.32, 0.26, (s * 1.1, -1.35, -1.0), (0, 0, P2), RUBBER, n=12)
        m.pipe([(s * 0.8, -0.9, -1.0), (s * 1.0, -1.35, -1.0)], 0.08, DARK, n=6)
    m.cyl(0.05, 0.05, 1.3, (0.3, -0.95, 5.6), (P2, 0, 0), DARK, "metal", 7)
    m.ball(0.3, (0.0, -0.9, 5.8), DARK, n=10)
    m.add([(-0.12, 0.9, -7.9), (0.12, 0.9, -7.9), (0.12, 0.9, -9.4), (-0.12, 0.9, -9.4), (-0.06, 3.1, -9.2), (0.06, 3.1, -9.2), (0.06, 3.1, -9.9), (-0.06, 3.1, -9.9)],
          [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], vary(TAN2, 0.03), "plain", False, solid=True)
m = Model("hind", 0.6, 1.2)
hind(m)
burnt("hind_wreck", hind, (0.12, 0, 0.35))


def tanker(m, col):
    block(m, 2.1, 0.3, 7.2, (0, 0.95, -0.2), DARK)
    hull(m, [(3.55, 1.05, 0.75, 1.5, 0.1), (3.4, 1.1, 0.7, 1.75, 0.14), (2.5, 1.12, 0.8, 1.85, 0.1), (2.3, 1.1, 0.8, 1.85, 0.1)], col)
    hull(m, [(2.6, 1.0, 1.8, 1.9, 0.05), (2.25, 1.05, 1.8, 2.65, 0.12), (1.1, 1.08, 1.0, 2.75, 0.12), (0.95, 1.05, 1.0, 2.7, 0.12)], col)
    block(m, 1.8, 0.6, 0.05, (0, 2.24, 2.44), GLASS, (-0.4, 0, 0), 0.01, "glass")
    for s in (-1, 1):
        block(m, 0.04, 0.55, 0.75, (s * 1.08, 2.25, 1.6), GLASS, edge=0.01, mat="glass")
        m.cyl(0.14, 0.14, 0.06, (s * 0.76, 1.15, 3.53), (P2, 0, 0), WHITE, "metal", 8)
        for z in (2.5, -1.6, -2.85):
            wheel(m, s * 1.05, 0.55, z, 0.55, 0.36)
    m.lathe([(0.001, 0), (0.75, 0.05), (1.12, 0.35), (1.12, 4.25), (0.75, 4.55), (0.001, 4.6)], 18, (0, 2.2, -3.85), (P2, 0, 0), WHITE)
    m.lathe([(1.14, 1.5), (1.14, 2.1)], 18, (0, 2.2, -3.85), (P2, 0, 0), RED)
    block(m, 0.6, 0.08, 4.0, (0, 3.33, -1.55), DARK)
    for z in (-0.5, -2.4):
        m.cyl(0.25, 0.25, 0.14, (0, 3.36, z), (0, 0, 0), STEEL, n=10)
m = Model("tanker", 0.65, 1.0)
tanker(m, TAN2)

m = Model("bridge_down", 0.65, 2.0)  # the bridge with its middle in the river
r = random.Random(5)
for s in (-1, 1):
    # what still stands, with a ragged end
    block(m, 11, 0.7, 8.4, (s * 17.5, -0.35, 0), CONC, edge=0.08)
    for q in (-1, 1):
        block(m, 11, 0.3, 0.6, (s * 17.5, 0.15, q * 3.9), CONC2)
        for k in range(4):
            block(m, 0.25, 1.0, 0.25, (s * (22.5 - k * 3), 0.7, q * 3.95), CONC2, (0, 0, s * 0.06 * k))
        m.pipe([(s * 23, 1.15, q * 3.95), (s * 14, 1.15, q * 3.95), (s * 11, 0.4, q * 4.3)], 0.09, STEEL, "metal", 6)
        block(m, 11, 1.0, 0.7, (s * 17.5, -1.1, q * 2.8), CONC2)
    for k in range(7):
        z = -3.6 + k * 1.2
        block(m, r.uniform(0.6, 2.2), 0.6, 1.25, (s * 11.6, -0.38, z), CHAR if k % 3 == 0 else CONC2, (0, r.uniform(-0.2, 0.2), s * 0.1), 0.12, much=0.15)
        m.pipe([(s * 11.5, -0.3, z), (s * 10.2, -0.7 - r.random(), z + r.uniform(-0.3, 0.3))], 0.04, RUST, n=4)
    # a slab hangs from the edge into the water
    block(m, 10.5, 0.7, 8.2, (s * 7.6, -4.6, 0), CONC, (0.04, 0.05 * s, s * 0.98), 0.1, much=0.1)
    block(m, 1.8, 6.5, 6.6, (s * 8, -9.0, 0), CONC2, (0, 0, s * 0.08), 0.25)
for k in range(14):
    block(m, r.uniform(0.8, 3), r.uniform(0.5, 1.2), r.uniform(0.8, 2.6), (r.uniform(-7, 7), r.uniform(-7.2, -5.6), r.uniform(-5, 5)), [CONC, CONC2, CHAR][k % 3], (r.random(), r.random() * 6, r.random()), 0.1, much=0.15)

# ---------- what hangs on the wings, origin where it meets the wing ----------
def pylon(m):
    block(m, 0.14, 0.32, 0.8, (0, -0.12, 0), DARK)
m = Model("slot_rockets", 0.3, 0.6)
pylon(m)
m.cyl(0.29, 0.29, 1.8, (0, -0.54, -0.85), (P2, 0, 0), OLIVE2, n=14)
m.cyl(0.27, 0.27, 0.02, (0, -0.54, 0.96), (P2, 0, 0), DARK, n=14)
for q in range(7):
    a, r = q * TAU / 6, 0.0 if q == 6 else 0.17
    m.cyl(0.055, 0.055, 0.03, (math.cos(a) * r, -0.54 + math.sin(a) * r, 0.97), (P2, 0, 0), WHITE, n=6)
m = Model("slot_missiles", 0.3, 0.6)
pylon(m)
block(m, 0.5, 0.1, 1.1, (0, -0.42, 0), DARK)
for x in (-0.19, 0.19):
    for y in (-0.36, -0.68):
        m.cyl(0.1, 0.1, 1.5, (x, y, -0.75), (P2, 0, 0), OLIVE, n=8)
        m.ball(0.1, (x, y, 0.76), GLASS, "glass", 8)
        m.cyl(0.104, 0.104, 0.1, (x, y, 0.45), (P2, 0, 0), 0xD9B23C, n=8)
m = Model("slot_air", 0.3, 0.6)
pylon(m)
block(m, 0.62, 0.08, 0.9, (0, -0.3, 0), DARK)
for x in (-0.3, 0.3):
    for y in (-0.42, -0.66):
        m.cyl(0.07, 0.07, 1.9, (x, y, -0.95), (P2, 0, 0), WHITE, n=8)
        m.lathe([(0.07, 0), (0.04, 0.16), (0.001, 0.2)], 8, (x, y, 0.95), (P2, 0, 0), RED)
        for q in (0, P2):
            block(m, 0.34, 0.015, 0.22, (x, y, -0.8), WHITE, (0, 0, q + 0.78), 0.005)
m = Model("slot_fuel", 0.3, 0.6)
pylon(m)
m.lathe([(0.001, -1.7), (0.2, -1.45), (0.38, -0.8), (0.4, 0.2), (0.34, 0.95), (0.14, 1.4), (0.001, 1.5)], 16, (0, -0.62, 0), (P2, 0, 0), TAN2)
m.lathe([(0.41, -0.1), (0.41, 0.08)], 16, (0, -0.62, 0), (P2, 0, 0), RED)
for q in (0, P2):
    block(m, 1.0, 0.03, 0.4, (0, -0.62, -1.4), TAN2, (0, 0, q), 0.01)
m = Model("slot_cabin", 0.3, 0.6)
pylon(m)
hull(m, [(1.35, 0.2, -0.85, -0.45, 0.12), (1.0, 0.4, -1.05, -0.28, 0.2), (-1.1, 0.4, -1.05, -0.28, 0.2), (-1.5, 0.22, -0.85, -0.42, 0.12)], WHITE)
for s in (-1, 1):
    for z in (-0.55, 0.35):
        block(m, 0.03, 0.26, 0.5, (s * 0.405, -0.55, z), GLASS, edge=0.03, mat="glass")
    block(m, 0.03, 0.12, 0.36, (s * 0.41, -0.86, -0.1), RED, edge=0.005)
    block(m, 0.03, 0.36, 0.12, (s * 0.41, -0.86, -0.1), RED, edge=0.005)

# ---------- upgrades you can see, in the helicopter's own place ----------
m = Model("up_armor_1", 0.4, 0.8)
for s in (-1, 1):
    for z, w, h in ((3.6, 1.0, 0.7), (2.3, 1.2, 0.85), (0.2, 1.5, 0.9)):
        block(m, 0.1, h, w, (s * (0.72 if z > 3 else 0.82 if z > 1 else 0.86), -0.1 if z > 1 else 0.0, z), 0x5C6052, (0, s * (0.12 if z > 3 else 0.05), 0), 0.03)
        for q in (-0.35, 0.35):
            m.ball(0.04, (s * (0.79 if z > 3 else 0.88 if z > 1 else 0.92), 0.15, z + q * w), STEEL, "metal", 5)
m = Model("up_armor_2", 0.4, 0.8)
for z in (3.4, 2.1, 0.8, -0.6):
    block(m, 1.3, 0.12, 1.15, (0, -1.08, z), 0x4E5247, edge=0.05)
for s in (-1, 1):
    block(m, 0.12, 0.5, 1.8, (s * 1.38, 0.62, -0.1), 0x5C6052, (0, 0, s * 0.1), 0.04)
m = Model("up_engine", 0.4, 0.8)
for s in (-1, 1):
    m.cyl(0.34, 0.28, 0.55, (s * 0.98, 0.65, 1.1), (P2, 0, 0), DARK, "metal", 14)
    m.cyl(0.3, 0.38, 0.9, (s * 1.02, 0.68, -2.0), (-P2 + 0.1, s * -0.35, 0), 0x6B5040, "metal", 14)
m = Model("up_flares", 0.3, 0.6)
for s in (-1, 1):
    block(m, 0.16, 0.5, 0.9, (s * 0.42, 0.35, -4.3), DARK, edge=0.02)
    for a in range(3):
        for b2 in range(4):
            m.ball(0.05, (s * 0.51, 0.2 + a * 0.15, -4.6 + b2 * 0.2), 0xD9B23C, n=5)
m = Model("up_sensors", 0.3, 0.6)  # a dome above the rotor
m.cyl(0.12, 0.12, 0.5, (0, 2.5, 0), (0, 0, 0), DARK, "metal", 8)
m.lathe([(0.001, 2.95), (0.6, 3.0), (0.82, 3.2), (0.8, 3.45), (0.5, 3.7), (0.001, 3.78)], 18, (0, 0, 0), (0, 0, 0), OLIVE2)

# ---------- things to lift, and the prisoners' pen ----------
m = Model("crate_codes", 0.4, 0.6)
block(m, 2.0, 1.4, 1.5, (0, 0.75, 0), 0x46543E, edge=0.06)
for x in (-0.75, 0.75):
    block(m, 0.14, 1.5, 1.6, (x, 0.76, 0), STEEL, edge=0.02)
block(m, 0.8, 0.5, 0.04, (0, 0.8, 0.77), 0xD9B23C, edge=0.01)
m.pipe([(-0.9, 1.5, 0), (0, 2.0, 0), (0.9, 1.5, 0)], 0.05, DARK, n=5)
m = Model("crate_cache", 0.4, 0.6)
block(m, 2.1, 1.3, 1.7, (0, 0.7, 0), WOOD, edge=0.05, much=0.2)
for z in (-0.86, 0.86):
    for x in (-0.95, 0, 0.95):
        block(m, 0.18, 1.35, 0.06, (x, 0.7, z), 0x8C6B42, edge=0.01)
m.pipe([(-0.9, 1.4, 0), (0, 1.9, 0), (0.9, 1.4, 0)], 0.05, DARK, n=5)
m = Model("crate_fuel", 0.4, 0.6)
block(m, 2.2, 0.18, 1.7, (0, 0.12, 0), WOOD)
for x in (-0.55, 0.55):
    for z in (-0.42, 0.42):
        m.cyl(0.4, 0.4, 1.15, (x, 0.2, z), (0, 0, 0), RED, n=12)
        m.cyl(0.41, 0.41, 0.1, (x, 0.72, z), (0, 0, 0), WHITE, n=12)
m.pipe([(-0.9, 1.35, 0), (0, 1.9, 0), (0.9, 1.35, 0)], 0.05, DARK, n=5)
m = Model("crate_ammo", 0.4, 0.6)
for y, r0 in ((0.35, 0.0), (0.95, 0.12)):
    for z in (-0.45, 0.45):
        block(m, 2.0, 0.55, 0.8, (0, y, z), OLIVE, (0, r0, 0), 0.04)
        block(m, 0.5, 0.2, 0.82, (0.4, y, z), 0xD9B23C, (0, r0, 0), 0.01)
m.pipe([(-0.8, 1.3, 0), (0, 1.8, 0), (0.8, 1.3, 0)], 0.05, DARK, n=5)
m = Model("cage", 0.6, 1.0)  # 10 x 8, posts, mesh and wire
for x in range(6):
    for z in (-4, 4):
        m.pipe([(-5 + x * 2, 0, z), (-5 + x * 2, 2.6, z)], 0.08, STEEL, n=5)
for z in range(1, 4):
    for x in (-5, 5):
        m.pipe([(x, 0, -4 + z * 2), (x, 2.6, -4 + z * 2)], 0.08, STEEL, n=5)
for y in (0.3, 0.9, 1.5, 2.1, 2.55):
    for z in (-4, 4):
        m.pipe([(-5, y, z), (5, y, z)], 0.028, STEEL, n=4)
    for x in (-5, 5):
        m.pipe([(x, y, -4), (x, y, 4)], 0.028, STEEL, n=4)
block(m, 2.0, 2.3, 0.14, (0, 1.2, 4.0), RUST)
block(m, 0.4, 0.4, 0.25, (0.7, 1.2, 4.1), 0xD9B23C)
m = Model("cage_wreck", 0.6, 1.0)
r = random.Random(12)
for x in range(6):
    for z in (-4, 4):
        q = r.uniform(-0.9, 0.9)
        m.pipe([(-5 + x * 2, 0, z), (-5 + x * 2 + q, 1.7, z + r.uniform(-1.5, 1.5))], 0.08, CHAR, n=5)
block(m, 2.0, 0.14, 2.3, (0.8, 0.12, 5.8), RUST, (0.05, 0.4, 0))
m = Model("staff", 0.55, 0.8)  # the commander's car
hull(m, [(2.4, 0.8, 0.4, 0.95, 0.12), (2.2, 0.95, 0.35, 1.05, 0.12), (-2.1, 0.95, 0.35, 1.08, 0.12), (-2.4, 0.85, 0.45, 1.0, 0.12)], 0x2E3230)
hull(m, [(1.1, 0.82, 1.0, 1.1, 0.04), (0.5, 0.78, 1.0, 1.75, 0.1), (-1.6, 0.78, 1.0, 1.75, 0.1), (-2.0, 0.82, 1.0, 1.1, 0.04)], GLASS, "glass")
block(m, 1.45, 0.07, 2.0, (0, 1.76, -0.55), 0x2E3230)
for x in (-0.95, 0.95):
    for z in (-1.45, 1.5):
        wheel(m, x, 0.42, z, 0.42, 0.28)
    m.cyl(0.11, 0.11, 0.05, (x * 0.62, 0.74, 2.39), (P2, 0, 0), WHITE, "metal", 8)
    m.pipe([(x * 0.9, 1.0, 2.2), (x * 0.9, 1.75, 2.2)], 0.025, STEEL, n=4)
    block(m, 0.02, 0.28, 0.46, (x * 0.9, 1.6, 1.96), RED, edge=0.004)

# ---------- the warship: nose towards +z, water at y = 0, deck at 4.6 ----------
NAVY, NAVY2, DECK = 0x7E8688, 0x656D70, 0x565B58
m = Model("warship", 0.6, 3.0)
hull(m, [(47, 0.25, 3.6, 7.0, 0.05), (41, 2.0, -0.6, 6.4, 0.2), (32, 4.3, -2.0, 5.5, 0.4), (20, 5.9, -2.2, 4.7, 0.5), (-22, 6.2, -2.2, 4.6, 0.5), (-38, 5.5, -1.8, 4.6, 0.5), (-41, 5.1, -0.4, 4.6, 0.3)], NAVY)
hull(m, [(41.2, 2.06, -0.62, 0.35, 0.05), (32, 4.38, -2.02, 0.35, 0.1), (20, 5.98, -2.22, 0.35, 0.1), (-22, 6.28, -2.22, 0.35, 0.1), (-38, 5.58, -1.82, 0.35, 0.1), (-41.1, 5.18, -0.42, 0.35, 0.1)], 0x6E2F26)
hull(m, [(38, 2.2, 5.6, 6.15, 0.02), (31, 4.0, 5.0, 5.5, 0.02), (19.5, 5.5, 4.5, 4.78, 0.02), (-22, 5.8, 4.5, 4.68, 0.02), (-40, 4.8, 4.5, 4.68, 0.02)], DECK, much=0.02)
# Superstructure: bridge in front, a lower house behind, the hangar aft
hull(m, [(15.5, 3.4, 4.6, 8.2, 0.2), (13.5, 4.6, 4.6, 8.4, 0.2), (-1, 4.8, 4.6, 8.4, 0.2)], NAVY)
hull(m, [(13.2, 3.4, 8.3, 11.0, 0.2), (11.6, 4.3, 8.3, 11.4, 0.2), (3.5, 4.3, 8.3, 11.4, 0.2)], NAVY)
block(m, 6.6, 1.0, 0.12, (0, 10.1, 13.1), GLASS, (-0.12, 0, 0), 0.02, "glass")
for s in (-1, 1):
    block(m, 0.12, 0.9, 5.5, (s * 4.32, 10.1, 8.4), GLASS, edge=0.02, mat="glass")
    block(m, 1.7, 0.2, 2.2, (s * 5.1, 9.0, 10.6), NAVY2)
    for z in (30, 26, 22, -30, -34, -38):
        w = 4.35 if z > 28 else 5.0 if z > 24 else 5.6
        m.pipe([(s * w, 4.7 if z < 25 else 5.2, z), (s * w, 5.9 if z < 25 else 6.4, z)], 0.045, WHITE, n=4)
    m.pipe([(s * 5.65, 5.75, 20), (s * 5.85, 5.75, 4)], 0.035, WHITE, n=4)
    # Boats on their davits, and life rafts
    block(m, 1.3, 1.0, 5.0, (s * 5.5, 7.0, -4.2), 0xB2532E, edge=0.35)
    m.pipe([(s * 4.9, 4.7, -6), (s * 5.2, 8.3, -6), (s * 5.7, 8.0, -6)], 0.09, NAVY2, n=5)
    m.pipe([(s * 4.9, 4.7, -2.5), (s * 5.2, 8.3, -2.5), (s * 5.7, 8.0, -2.5)], 0.09, NAVY2, n=5)
    for z in (6, 7.5, 9):
        m.cyl(0.42, 0.42, 1.2, (s * 5.35, 5.2, z - 0.6), (P2, 0, 0), WHITE, n=9)
    m.text("47", 2.2, (s * 5.42, 2.9, 24.5), (0, s * (P2 - 0.14), 0), WHITE)
hull(m, [(-1, 4.6, 4.6, 7.4, 0.2), (-21, 4.6, 4.6, 7.4, 0.2)], NAVY2)
hull(m, [(-21, 4.2, 4.6, 8.8, 0.2), (-29, 4.2, 4.6, 8.8, 0.2)], NAVY)
block(m, 5.6, 3.2, 0.15, (0, 6.4, -29.05), DARK)
for k in range(6):
    block(m, 5.6, 0.07, 0.2, (0, 5.1 + k * 0.55, -29.07), NAVY2, edge=0.01)
# Tripod mast; the radar turns on top of it
for a in range(3):
    c, s = math.cos(a * TAU / 3 + P2), math.sin(a * TAU / 3 + P2)
    m.pipe([(c * 1.9, 11.3, 6 + s * 1.9), (c * 0.4, 18.6, 6 + s * 0.4)], 0.16, NAVY2, n=6)
for y in (13.4, 15.6, 17.4):
    block(m, 3.4 - (y - 13) * 0.3, 0.14, 0.5, (0, y, 6), NAVY2, edge=0.02)
block(m, 1.9, 0.2, 1.9, (0, 18.6, 6), NAVY2)
m.pipe([(0, 11, 2.5), (0, 20.5, 2.3)], 0.06, DARK, n=4)
# Helipad markings aft, anchor chains and winches forward
m.lathe([(3.4, 4.7), (3.4, 4.72), (3.05, 4.72), (3.05, 4.7)], 28, (0, 0, -35), (0, 0, 0), WHITE)
for x in (-0.8, 0.8):
    block(m, 0.35, 0.03, 2.4, (x, 4.7, -35), WHITE, edge=0.004)
    m.pipe([(x, 5.75, 34), (x, 6.3, 39.5)], 0.1, DARK, n=5)
    m.cyl(0.45, 0.45, 0.9, (x, 5.5, 33.4), (0, 0, 0), DARK, n=9)
block(m, 1.25, 0.03, 0.35, (0, 4.7, -35), WHITE, edge=0.004)

m = Model("ship_aa", 0.5, 0.8)  # rapid gun: base
m.cyl(1.35, 1.15, 0.7, (0, 0, 0), (0, 0, 0), NAVY2, n=14)
m = Model("ship_aa_top", 0.5, 0.8)
block(m, 1.5, 1.5, 1.7, (0, 1.4, -0.1), WHITE, edge=0.2)
m.lathe([(0.7, 2.0), (0.72, 2.6), (0.5, 3.15), (0.001, 3.35)], 14, (0, 0, -0.2), (0, 0, 0), WHITE)
m = Model("ship_aa_barrels", 0.4, 0.6)
for a in range(6):
    c, s = math.cos(a * TAU / 6) * 0.16, math.sin(a * TAU / 6) * 0.16
    m.cyl(0.05, 0.05, 2.5, (c, s, 0.4), (P2, 0, 0), DARK, "metal", 6)
m.cyl(0.26, 0.26, 0.25, (0, 0, 1.9), (P2, 0, 0), STEEL, "metal", 10)
m = Model("ship_gun", 0.55, 1.0)  # the deck gun: base
m.cyl(2.3, 2.1, 0.6, (0, 0, 0), (0, 0, 0), NAVY2, n=18)
m = Model("ship_gun_top", 0.55, 1.0)
hull(m, [(2.5, 0.9, 0.6, 1.5, 0.15), (1.2, 1.6, 0.55, 2.7, 0.3), (-2.0, 1.6, 0.55, 2.8, 0.3), (-2.5, 1.3, 0.7, 2.4, 0.3)], NAVY)
block(m, 0.7, 0.35, 0.9, (0.9, 2.9, -0.6), NAVY2)
m = Model("ship_gun_barrel", 0.45, 0.8)
m.cyl(0.3, 0.22, 2.0, (0, 0, 1.6), (P2, 0, 0), NAVY2, n=10)
m.cyl(0.16, 0.14, 4.2, (0, 0, 3.6), (P2, 0, 0), DARK, "metal", 10)
m = Model("ship_sam", 0.5, 0.9)
m.cyl(1.3, 1.1, 0.9, (0, 0, 0), (0, 0, 0), NAVY2, n=12)
m = Model("ship_sam_top", 0.5, 0.9)  # tubes point to +z, turning round x at y = 0
for x in (-0.9, 0, 0.9):
    for y in (0.1, 0.9):
        block(m, 0.8, 0.72, 3.8, (x, y, 0), NAVY, edge=0.05)
        block(m, 0.62, 0.55, 0.06, (x, y, 1.92), RED, edge=0.02)
block(m, 3.0, 0.25, 1.4, (0, -0.4, 0), NAVY2)
m = Model("ship_radar", 0.45, 0.8)  # turns round its middle
hull(m, [(0.35, 2.5, 0.2, 1.5, 0.1), (-0.1, 2.7, 0.1, 1.6, 0.1)], NAVY2)
for k in range(9):
    block(m, 0.06, 1.2, 0.1, (-2.2 + k * 0.55, 0.85, 0.38), WHITE, edge=0.01)
block(m, 0.5, 0.8, 1.2, (0, 0.5, -0.6), NAVY)
m.cyl(0.25, 0.25, 0.4, (0, -0.2, 0), (0, 0, 0), DARK, n=8)
m = Model("ship_stack", 0.6, 1.2)
hull(m, [(2.2, 1.35, 0, 3.8, 0.3), (-1.6, 1.5, 0, 4.4, 0.3), (-2.2, 1.35, 0.2, 4.4, 0.3)], NAVY)
hull(m, [(2.24, 1.4, 2.6, 3.3, 0.1), (-2.26, 1.53, 2.6, 3.3, 0.1)], 0x3B3F40)
for z in (-0.9, 0.7):
    m.cyl(0.62, 0.55, 0.9, (0, 3.9, z), (0.12, 0, 0), CHAR, n=12)
m = Model("ship_stack_wreck", 0.7, 1.2)
r = random.Random(5)
hull(m, [(2.0, 1.3, 0, 1.3, 0.2), (0.2, 1.5, 0, 2.2, 0.2), (-2.1, 1.35, 0, 0.9, 0.2)], CHAR)
for k in range(7):
    a = r.uniform(0, TAU)
    m.pipe([(math.cos(a) * 1.1, 0.8, math.sin(a) * 1.6), (math.cos(a) * 1.7, r.uniform(1.8, 3.4), math.sin(a) * 2.3)], 0.09, RUST, n=4)
m = Model("ship_wreck", 0.7, 1.2)  # what is left of any of the mounts
for k in range(9):
    a = r.uniform(0, TAU)
    d = r.uniform(0.1, 1.5)
    block(m, r.uniform(0.5, 1.5), r.uniform(0.2, 0.7), r.uniform(0.5, 1.3), (math.cos(a) * d, r.uniform(0.15, 0.9), math.sin(a) * d), CHAR if k % 3 else RUST, (r.uniform(-0.6, 0.6), a, r.uniform(-0.6, 0.6)), 0.04)
m = Model("ship_hatch", 0.55, 0.9)  # 2 x 4 missile cells in the deck, lids shut
block(m, 4.6, 0.5, 8.4, (0, 0.25, 0), NAVY2)
for x in (-1.1, 1.1):
    for z in range(4):
        block(m, 1.8, 0.16, 1.7, (x, 0.56, -3 + z * 2), NAVY, edge=0.03)
m = Model("ship_hatch_open", 0.6, 0.9)
block(m, 4.6, 0.5, 8.4, (0, 0.25, 0), NAVY2)
for x in (-1.1, 1.1):
    for z in range(4):
        block(m, 1.7, 0.1, 1.6, (x, 0.5, -3 + z * 2), RED, edge=0.02)
        m.lathe([(0.34, 0.52), (0.26, 1.0), (0.001, 1.4)], 10, (x, 0, -3 + z * 2), (0, 0, 0), WHITE)
        block(m, 0.14, 1.6, 1.6, (x * 1.95, 1.2, -3 + z * 2), NAVY, (0, 0, -0.25 * x), 0.03)

# ---------- the armored train: forwards is +z, rails at y = 0, cars 17 m apart ----------
PLATE, PLATE2, TRIM = 0x545C4C, 0x434A3E, 0x8A2F24


def bogies(m, at=(-5.0, 5.0)):
    for z in at:
        block(m, 1.9, 0.45, 3.0, (0, 0.72, z), DARK, edge=0.05)
        for q in (-0.95, 0.95):
            for s in (-1, 1):
                m.cyl(0.48, 0.48, 0.16, (s * 0.72, 0.48, z + q), (0, 0, -s * P2), STEEL, "metal", 14)


def rivets(m, x, y, z0, z1, n):
    for k in range(n):
        m.ball(0.05, (x, y, z0 + (z1 - z0) * k / (n - 1)), STEEL, "metal", 4)


def flatcar(m, wall=0.9):
    bogies(m)
    block(m, 2.9, 0.35, 15.2, (0, 1.2, 0), PLATE2, edge=0.05)
    for s in (-1, 1):
        block(m, 0.16, wall, 15.0, (s * 1.42, 1.35 + wall / 2, 0), PLATE, (0, 0, s * 0.06), 0.04)
        rivets(m, s * 1.54, 1.35 + wall * 0.85, -7, 7, 16)
    for s in (-1, 1):
        block(m, 0.5, 0.4, 0.9, (0, 1.0, s * 7.9), DARK, edge=0.05)


m = Model("train_loco", 0.6, 1.6)
bogies(m, (-5.2, 0, 5.2))
hull(m, [(8.4, 0.9, 0.45, 1.5, 0.1), (7.2, 1.55, 0.5, 2.5, 0.2), (5.6, 1.6, 0.9, 3.5, 0.35), (-8.0, 1.6, 0.9, 3.5, 0.35), (-8.3, 1.45, 1.0, 3.3, 0.3)], PLATE)
hull(m, [(2.0, 1.3, 3.3, 3.6, 0.1), (1.2, 1.5, 3.3, 4.7, 0.25), (-2.4, 1.5, 3.3, 4.7, 0.25), (-2.8, 1.35, 3.3, 4.4, 0.2)], PLATE2)
block(m, 2.2, 0.32, 0.1, (0, 4.25, 1.52), GLASS, (-0.6, 0, 0), 0.02, "glass")
for s in (-1, 1):
    block(m, 0.08, 0.32, 1.6, (s * 1.49, 4.2, -0.4), GLASS, edge=0.02, mat="glass")
    block(m, 0.14, 1.5, 12.4, (s * 1.68, 2.1, -1.0), PLATE2, (0, 0, s * 0.05), 0.04)
    rivets(m, s * 1.77, 2.7, -7, 5, 14)
    m.cyl(0.26, 0.3, 0.2, (s * 0.85, 2.15, 7.25), (P2 - 0.3, 0, 0), 0xE8DDB0, "metal", 12)
    for k in range(4):
        block(m, 0.06, 0.7, 0.9, (s * 1.62, 2.95, -4.2 - k * 1.1), DARK, edge=0.02)
hull(m, [(9.0, 0.3, 0.2, 0.6, 0.05), (7.6, 1.7, 0.18, 1.3, 0.05), (7.4, 1.7, 0.18, 1.3, 0.05)], TRIM)
for z in (-4.0, -5.6, -7.0):
    m.cyl(0.42, 0.36, 0.55, (0, 3.45, z), (0, 0, 0), CHAR, n=12)
m.cyl(0.09, 0.14, 0.5, (0.8, 4.65, 0.6), (P2, 0, 0), STEEL, "metal", 8)
block(m, 0.05, 0.9, 0.9, (1.78, 2.2, 3.6), WHITE, (0, 0, 0.05), 0.01)
block(m, 0.05, 0.9, 0.9, (-1.78, 2.2, 3.6), WHITE, (0, 0, -0.05), 0.01)

m = Model("train_flat", 0.6, 1.2)  # carries a gun or the missiles, whose foot stands at y = 1.7
flatcar(m)
m.cyl(2.0, 1.9, 0.34, (0, 1.36, 0), (0, 0, 0), PLATE2, n=18)
for z in (-5.6, 5.6):
    hull(m, [(z + 1.5, 1.1, 1.35, 2.5, 0.15), (z, 1.25, 1.35, 3.0, 0.2), (z - 1.5, 1.1, 1.35, 2.5, 0.15)], PLATE)
    block(m, 1.6, 0.14, 0.05, (0, 2.45, z + (1.5 if z > 0 else -1.5)), DARK, edge=0.01)

m = Model("train_tank", 0.6, 1.4)  # fuel
flatcar(m, 0.35)
m.lathe([(0.001, -6.6), (0.9, -6.5), (1.35, -6.0), (1.4, -5.6), (1.4, 5.6), (1.35, 6.0), (0.9, 6.5), (0.001, 6.6)], 20, (0, 2.75, 0), (P2, 0, 0), 0x6E6A5C, smooth=True)
for z in (-4.2, 0, 4.2):
    m.lathe([(1.41, -0.14), (1.47, -0.14), (1.47, 0.14), (1.41, 0.14)], 20, (0, 2.75, z), (P2, 0, 0), TRIM)
m.cyl(0.55, 0.5, 0.4, (0, 4.05, 0), (0, 0, 0), PLATE2, n=12)
m.pipe([(1.0, 4.0, -5.4), (1.0, 4.0, 5.4)], 0.05, STEEL, n=4)

m = Model("train_coach", 0.6, 1.6)  # soldiers and ammunition, with firing slits
bogies(m)
hull(m, [(7.7, 1.35, 1.1, 3.9, 0.3), (7.2, 1.55, 1.05, 4.2, 0.4), (-7.2, 1.55, 1.05, 4.2, 0.4), (-7.7, 1.35, 1.1, 3.9, 0.3)], PLATE)
for s in (-1, 1):
    for k in range(6):
        block(m, 0.06, 0.2, 1.1, (s * 1.56, 3.1, -5.5 + k * 2.2), DARK, edge=0.02)
    rivets(m, s * 1.6, 2.4, -7, 7, 18)
    rivets(m, s * 1.56, 1.62, -7, 7, 18)
    block(m, 0.1, 1.9, 1.2, (s * 1.58, 2.1, 0), PLATE2, edge=0.03)
for z in (-4.6, 0, 4.6):
    block(m, 1.5, 0.22, 1.7, (0, 4.28, z), PLATE2, edge=0.05)
m.pipe([(-0.9, 4.2, -6.2), (-0.9, 6.6, -6.4)], 0.04, DARK, n=4)

m = Model("train_wreck", 0.75, 1.4)  # what is left of any car
bogies(m)
r = random.Random(21)
block(m, 2.9, 0.35, 15.0, (0, 1.2, 0), CHAR, (0, 0, 0.03), 0.05)
for k in range(15):
    s = 1 if k % 2 else -1
    block(m, r.uniform(0.1, 0.2), r.uniform(0.6, 2.3), r.uniform(0.9, 2.4), (s * r.uniform(0.9, 1.6), r.uniform(1.6, 2.4), -6.9 + k * 0.98), CHAR if k % 3 else RUST, (r.uniform(-0.3, 0.3), r.uniform(-0.4, 0.4), s * r.uniform(-0.8, 0.3)), 0.03)
for k in range(9):
    z = r.uniform(-6.5, 6.5)
    m.pipe([(r.uniform(-1, 1), 1.3, z), (r.uniform(-1.8, 1.8), r.uniform(2.6, 4.3), z + r.uniform(-1.4, 1.4))], 0.08, RUST, n=4)

m = Model("rail_cut", 0.6, 1.2, ground=True)  # torn track, 12 m of it along z
r = random.Random(8)
for s in (-1, 1):
    for q in (-1, 1):
        m.pipe([(s * 0.8, 0, q * 7), (s * 0.85, 0.1, q * 4.4), (s * (0.8 + r.uniform(0.2, 0.7)), r.uniform(0.7, 1.5), q * 2.6), (s * r.uniform(1.4, 2.4), r.uniform(1.3, 2.5), q * 1.5)], 0.09, STEEL, "metal", n=5)
for k in range(10):
    a = r.uniform(0, TAU)
    d = r.uniform(0.6, 3.6)
    block(m, 0.26, 0.18, 2.3, (math.cos(a) * d, r.uniform(0.05, 0.4), math.sin(a) * d), CHAR if k % 2 else WOOD, (r.uniform(-0.5, 0.5), a, r.uniform(-0.4, 0.4)), 0.02)

# ---------- people: legs swing, so they are their own part ----------
def trooper(m, coat, hat, gun=True, arms=True):  # hips at y = 0
    hull(m, [(0.13, 0.2, 0.0, 0.52, 0.08), (-0.16, 0.22, -0.02, 0.56, 0.08)], coat)
    block(m, 0.36, 0.38, 0.14, (0, 0.32, -0.22), OLIVE2)
    m.ball(0.12, (0, 0.72, 0.02), 0x8A6446, n=8, sy=1.15)
    m.ball(0.155, (0, 0.78, 0.0), hat, n=10, sy=0.8)
    for s in (-1, 1) if arms else ():
        m.pipe([(s * 0.25, 0.48, -0.02), (s * 0.28, 0.22, 0.12), (s * 0.06, 0.24, 0.38)], 0.065, coat, n=6)
    if gun:
        m.pipe([(0.08, 0.26, 0.1), (0.02, 0.32, 0.95)], 0.035, DARK, n=5)
m = Model("trooper", 0.4, 0.4)
trooper(m, 0x9A7B4E, 0x6A5A3A)
m = Model("aircrew", 0.4, 0.4)
trooper(m, 0x4E6350, 0xD8D2C2, False)
for col, k in ((0x6E5836, "trooper_leg"), (0x3E5042, "aircrew_leg")):
    m = Model(k, 0.3, 0.3)
    m.pipe([(0, 0.02, 0), (0, -0.42, 0.03), (0, -0.8, 0)], 0.09, col, n=6, ends=0.07)
    block(m, 0.13, 0.1, 0.28, (0, -0.85, 0.05), DARK, edge=0.02)

def downed(m):  # the crashed helicopter the crew came from
    m.move(0, 0.75, 0, 0.0, 0, 0.35)
    hull(m, [(4.2, 0.5, -0.7, 0.1, 0.2), (2.9, 0.95, -0.95, 0.9, 0.3), (0.5, 1.1, -0.95, 1.2, 0.3), (-1.8, 1.0, -0.8, 1.15, 0.3), (-3.2, 0.5, 0.1, 0.95, 0.2)], OLIVE2)
    hull(m, [(3.6, 0.45, 0.0, 0.3, 0.05), (2.8, 0.8, 0.2, 1.0, 0.1), (2.7, 0.8, 0.2, 1.0, 0.1)], GLASS, "glass")
    block(m, 0.1, 1.1, 1.8, (-1.1, 0.1, 0.4), CHAR)
    m.move(0.9, 0.35, -6.2, 0.06, 0.45, 0.1)
    hull(m, [(2.4, 0.4, 0.1, 0.8, 0.15), (-3, 0.2, 0.3, 0.7, 0.1)], OLIVE2)
    block(m, 0.14, 1.9, 0.9, (0, 1.3, -3.0), OLIVE2, (-0.4, 0, 0))
    m.move()
    for a, x, z in ((0.4, 2.8, 1.5), (2.2, -3.4, 2.0), (4.0, 3.0, -4)):
        block(m, 0.4, 0.06, 4.6, (x, 0.25, z), DARK, (0.05, a, 0.1), 0.01)
m = Model("downed", 0.6, 1.0)
downed(m)

# ---------- land ----------
for v in range(3):
    m = Model("palm_%d" % v, 0.35, 0.8)
    r = random.Random(20 + v)
    h, lean = (6.5, 8.0, 5.2)[v], (0.9, 1.6, 0.5)[v]
    pts = [(lean * (k / 7) ** 1.8, h * k / 7, 0) for k in range(8)]
    m.pipe(pts, 0.24, 0x6B5038, n=7, ends=0.15)
    top = Vector(pts[-1])
    n = 13
    for i in range(n):
        a = i / n * TAU + r.random() * 0.4
        d, side = Vector((math.cos(a), 0, math.sin(a))), Vector((-math.sin(a), 0, math.cos(a)))
        L, up, col = r.uniform(2.6, 3.5), r.uniform(0.3, 1.5), mixc(lin(0x5A6230), lin(0x7F7A3E), r.random())
        if i % 5 == 4:
            up, col = -0.9, lin(0x8A6E42)
        S_ = 6
        spine = [top + d * L * (k / S_) + Vector((0, up * (k / S_) - 2.5 * (k / S_) ** 2, 0)) for k in range(S_ + 1)]
        w = [0.08, 0.5, 0.62, 0.6, 0.5, 0.32, 0.04]
        for s in (-1, 1):
            v_, f_ = [], []
            for k in range(S_ + 1):
                v_ += [spine[k], spine[k] + side * s * w[k] - Vector((0, w[k] * 0.55, 0)) + d * 0.18]
            for k in range(S_):
                q = [2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2]
                f_ += [q, q[::-1]]
            m.add([tuple(p) for p in v_], f_, [x * r.uniform(0.85, 1.15) for x in col], "plain")
for v, (rr, fl) in enumerate(((1.0, 0.7), (1.0, 0.95), (1.0, 0.5), (1.0, 0.8))):
    m = Model("rock_%d" % v, 0.55, 0.9, ground=True)
    m.rock(rr, 11 + v * 7, (0, 0.15, 0), fl, [0xA87B54, 0x96694A, 0xB58A62, 0x8E6448][v], 3, 0.55)
    if v % 2:
        m.rock(rr * 0.5, 31 + v, (0.95, 0.05, 0.4), 0.7, 0xA0744E, 2, 0.5)
for v, col in enumerate((0x7D7546, 0x6A6A3A)):
    m = Model("bush_%d" % v, 0.3, 0.4)
    r = random.Random(50 + v)
    for i in range(34):
        a, L = r.random() * TAU, r.uniform(0.5, 1.0)
        d = Vector((math.cos(a), r.uniform(0.3, 1.4), math.sin(a))).normalized() * L
        s = Vector((-math.sin(a), 0, math.cos(a))) * 0.13
        c = [x * r.uniform(0.7, 1.25) for x in lin(col)]
        q = [tuple(-s * 0.4), tuple(s * 0.4), tuple(d * 0.7 + s), tuple(d), tuple(d * 0.7 - s)]
        m.add(q, [[0, 1, 2, 3, 4], [4, 3, 2, 1, 0]], c, "plain")
m = Model("boulders", 0.6, 1.6, ground=True)  # a loose pile, wedged with a beam
for k, (x, y, z, q) in enumerate(((-1.9, 0.9, 0.6, 1.6), (1.6, 1.0, 1.1, 1.8), (0.1, 0.9, -1.8, 1.7), (-0.2, 2.3, 0.1, 1.35), (2.9, 0.4, -1.4, 0.8), (-2.8, 0.4, -1.6, 0.9))):
    m.rock(q, 70 + k * 5, (x, y, z), 0.85, (0xB07A4E, 0x9A6642, 0xC08A5C)[k % 3], 3, 0.5)
m.pipe([(-3.6, 0.1, 2.4), (3.2, 0.9, 2.7)], 0.16, WOOD, n=6)
# ---------- the river delta ----------
THATCH, THATCH2, BAMBOO, TEAK = 0x8E7A48, 0x75643C, 0x9C8450, 0x5E4430
GATE, HULL, HULL2, MOSS = 0x5C6B66, 0x4E5A4A, 0x3C463A, 0x55602F


def slab(m, x0, x1, side, col, much=0.05, tilt=0.0):
    """A side view as (z, y) points, drawn out from x0 to x1. `tilt` leans the far end's top."""
    n = len(side)
    v = [(x0, y, z) for z, y in side] + [(x1 + tilt * y, y, z) for z, y in side]
    f = [list(range(n))[::-1], [n + i for i in range(n)]] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    m.add(v, f, vary(col, much), "plain", False, None, solid=True)


# The dam: 148 m along x, crest at y = 21, the lake (y = 17) behind it at -z, the river (y = 0) in front
WALL = [(-6, -5), (-6, 21), (3, 21), (3, 17.5), (17, -5)]
SPILL = [(-6, -5), (-6, 10.6), (-3, 11.5), (0, 11.2), (4, 8.5), (12, -0.5), (20, -2.0), (20, -5)]


def damside(m, s, gap=24.0):
    x = gap
    while x < 73.9:
        w = min(10.0, 74 - x)
        a, b = sorted((s * x, s * (x + w - 0.18)))
        slab(m, a, b, WALL, mixc(lin(CONC), lin(CONC2), rnd.random()), 0.05)
        # Damp streaks and moss under the joints
        c = s * (x + w)
        slab(m, c - 0.35, c + 0.35, [(3.05, 15), (3.2, 15), (12.2, 0.5), (12.0, 0.3)], MOSS, 0.2)
        x += w
    a, b = sorted((s * gap, s * 74))
    block(m, b - a, 0.9, 0.35, ((a + b) / 2, 21.4, 2.8), CONC)
    block(m, b - a, 0.9, 0.35, ((a + b) / 2, 21.4, -5.8), CONC)
    for k in range(5):
        x = s * (gap + 5 + k * 10)
        m.pipe([(x, 21, -5.6), (x, 25.5, -5.6), (x, 26, -4.2)], 0.09, STEEL, "metal", 5)


def chute(m, x):
    """An overflow chute down the face, 5 m wide inside. The game pours the water: from (y 16.6, z 4.4) to (y 0, z 15.6)."""
    face = [(2.9, 17.6), (4.6, 17.6), (16.2, -1.2), (14.2, -1.2)]
    slab(m, x - 2.5, x + 2.5, [(z - 0.35, y) for z, y in face], CONC2, 0.05)
    for s in (-1, 1):
        a, b = sorted((x + s * 2.5, x + s * 3.2))
        slab(m, a, b, [(2.8, 18.6), (5.6, 18.6), (17.6, -0.8), (17.6, -3), (13, -3)], CONC, 0.05)
    # The mouth under the crest, dark behind its trash rack
    block(m, 5.0, 2.2, 0.3, (x, 18.9, 3.05), DARK, edge=0.02)
    for k in range(6):
        block(m, 0.14, 2.2, 0.16, (x - 2.1 + k * 0.84, 18.9, 3.3), STEEL, edge=0.02, mat="metal")
    block(m, 6.8, 0.6, 1.6, (x, 20.2, 3.5), CONC, edge=0.08)
    # Teeth at the foot that break up the water
    for k in range(3):
        block(m, 0.8, 1.2, 0.9, (x - 1.6 + k * 1.6, 0.2, 17.6), CONC2, edge=0.06)


m = Model("dam", 0.6, 4.0)
for s in (-1, 1):
    damside(m, s)
    for x in (32, 42):
        chute(m, s * x)
for k in range(3):
    slab(m, -23 + k * 16, -9 + k * 16, SPILL, CONC2, 0.05)
for k in range(4):
    x = -24 + k * 16
    slab(m, x - 1.2, x + 1.2, [(-9, -5), (-9, 23), (4, 23), (8, 17), (14, 2), (14, -5)], CONC, 0.05)
    block(m, 3.4, 3.6, 4.6, (x, 24.8, -2.5), 0x9A9284, edge=0.1)
    block(m, 4.0, 0.4, 5.2, (x, 26.8, -2.5), ROOF, edge=0.05)
    block(m, 1.6, 1.0, 0.1, (x, 25.2, -0.17), GLASS, edge=0.02, mat="glass")
block(m, 48, 0.8, 5.0, (0, 22.6, -2.5), CONC2, edge=0.08)
m = Model("dam_gate", 0.5, 1.5)  # one of three, 13.4 m wide, foot at y = 0
hull(m, [(0.9, 6.7, 0, 7.0, 0.03), (0.2, 6.7, 0, 7.2, 0.03)], GATE, "metal")
for k in range(6):
    block(m, 0.28, 7.0, 0.7, (-5.6 + k * 2.24, 3.5, 1.15), STEEL, edge=0.03, mat="metal")
for y in (0.9, 3.0, 5.2):
    block(m, 13.2, 0.35, 0.8, (0, y, 1.2), STEEL, edge=0.03, mat="metal")
for k in range(9):
    block(m, 0.75, 0.5, 0.06, (-5.4 + k * 1.35, 6.5, 0.94), 0xD0A63A if k % 2 else DARK, (0, 0, 0.5), 0.01)
m = Model("dam_broken", 0.65, 4.0)  # the middle has gone
for s in (-1, 1):
    damside(m, s, 34.0)
    chute(m, s * 42)
    for k in range(3):
        a, b = sorted((s * (34 - k * 4.2), s * (29.6 - k * 4.2)))
        top = (16.5, 9.0, 3.0)[k] + rnd.uniform(-1, 1)
        slab(m, a, b, [(-6, -5), (-6, top), (2, top - 1.6), (8 + k * 2, -5)], CONC2, 0.1, -s * 0.12)
    for k in range(9):
        block(m, rnd.uniform(2, 5), rnd.uniform(1.5, 3), rnd.uniform(2, 4.5), (s * rnd.uniform(14, 34), rnd.uniform(-1.5, 1.2), rnd.uniform(6, 30)), CONC, (rnd.random(), rnd.random() * 6, rnd.random()), 0.15, much=0.12)
    for k in range(6):
        # Bent rods, rooted in the end of the wall that still stands
        y, z = 18.5 - k * 2.7, -3 + (k % 3) * 1.6
        m.pipe([(s * 34.4, y, z), (s * (32.6 - k * 0.2), y + 0.3, z + 0.3), (s * (31.2 - k * 0.3), y - 0.9, z + 0.8)], 0.09, RUST, n=4)

m = Model("flood_gate", 0.6, 2.0)  # across a channel along x, 46 m, road deck at y = 7
for x in (-22, -7.5, 7.5, 22):
    block(m, 3.0, 17, 6, (x, 4.5, 0), CONC, edge=0.2)
    block(m, 3.6, 3.0, 5.0, (x, 14.4, 0), 0x9A9284, edge=0.1)
    slab(m, x - 2.2, x + 2.2, [(-3.4, 15.9), (0, 17.6), (3.4, 15.9)], ROOF, 0.05)
block(m, 47, 0.8, 4.2, (0, 12.6, 0), CONC2, edge=0.08)
m.pipe([(-23, 13.9, 2.0), (23, 13.9, 2.0)], 0.07, STEEL, "metal", 5)
m = Model("flood_door", 0.5, 1.2)  # three leaves; foot at y = 0 when shut
for x in (-14.75, 0, 14.75):
    block(m, 12.4, 8.5, 0.6, (x, 4.25, 0), 0x3F6E80, edge=0.05, mat="metal")
    for k in range(4):
        block(m, 12.2, 0.4, 0.5, (x, 1.0 + k * 2.1, 0.5), STEEL, edge=0.04, mat="metal")
    m.text(str(int(x / 14.75) + 2), 3.2, (x, 5.0, 0.85), (0, 0, 0), WHITE)

m = Model("gunboat", 0.6, 1.4)  # 19 m; guns stand at (0, 1.9, 5.2) and (0, 1.75, -6)
hull(m, [(10.2, 0.12, 1.3, 2.7, 0.05), (8.2, 1.1, 0.0, 2.4, 0.2), (4.5, 2.2, -0.6, 2.0, 0.35), (-5, 2.45, -0.7, 1.75, 0.35), (-9.2, 2.2, -0.4, 1.75, 0.3)], HULL)
hull(m, [(8.0, 0.85, 2.1, 2.28, 0.02), (4.4, 1.95, 1.85, 2.04, 0.02), (-9.0, 2.0, 1.6, 1.8, 0.02)], HULL2, much=0.02)
hull(m, [(2.9, 1.4, 1.8, 3.4, 0.15), (2.2, 1.6, 1.8, 4.1, 0.2), (-2.6, 1.6, 1.7, 4.1, 0.2)], HULL)
block(m, 2.5, 0.75, 0.1, (0, 3.35, 2.62), GLASS, (-0.4, 0, 0), 0.02, "glass")
for s in (-1, 1):
    block(m, 0.1, 0.7, 2.4, (s * 1.61, 3.35, 0.9), GLASS, edge=0.02, mat="glass")
    m.pipe([(s * 2.0, 2.6, 7), (s * 2.35, 2.6, 0), (s * 2.2, 2.6, -8.8)], 0.04, STEEL, n=4)
    for z in (6, 3, 0, -3, -6, -8.6):
        m.pipe([(s * 2.2, 1.8, z), (s * 2.2, 2.6, z)], 0.035, STEEL, n=4)
    for z in (-3.4, -4.2):
        m.cyl(0.32, 0.32, 0.8, (s * 1.9, 1.75, z), (0, 0, 0), OLIVE, n=8)
m.pipe([(0, 4.1, -1.2), (0, 5.0, -1.3)], 0.09, DARK, n=5)  # low enough for the bridges
block(m, 1.9, 0.22, 0.3, (0, 4.95, -1.3), STEEL, edge=0.04)
block(m, 2.0, 0.7, 2.0, (0, 2.0, -3.9), HULL2, edge=0.1)
m.text("314", 1.0, (2.05, 1.05, 5.8), (0, P2 - 0.28, 0), WHITE)
m.text("314", 1.0, (-2.05, 1.05, 5.8), (0, -P2 + 0.28, 0), WHITE)
m = Model("gunboat_wreck", 0.75, 1.4)
hull(m, [(9.6, 0.3, 1.0, 2.2, 0.05), (4.5, 2.2, -0.8, 1.5, 0.3), (-1, 2.4, -1.2, 0.7, 0.3), (-6, 2.3, -1.6, -0.1, 0.3)], CHAR, much=0.2)
hull(m, [(2.6, 1.4, 1.0, 2.6, 0.2), (-1.6, 1.5, 0.6, 1.9, 0.2)], RUST, much=0.3)
m = Model("skiff", 0.55, 1.0)  # the small patrol boat, 9 m, light enough to lift
hull(m, [(4.8, 0.15, 0.8, 1.6, 0.05), (3.2, 1.0, 0.0, 1.35, 0.25), (0, 1.35, -0.3, 1.1, 0.35), (-4.2, 1.25, -0.2, 1.05, 0.3)], 0x46545C)
hull(m, [(3.0, 0.8, 0.9, 1.4, 0.02), (-4.0, 1.05, 0.7, 1.12, 0.02)], DARK, much=0.02)
hull(m, [(1.2, 0.8, 1.0, 1.7, 0.1), (0.5, 0.85, 1.0, 2.3, 0.1), (-0.6, 0.85, 1.0, 2.35, 0.1)], 0x46545C)
block(m, 1.4, 0.5, 0.08, (0, 2.0, 0.86), GLASS, (-0.75, 0, 0), 0.02, "glass")
for s in (-1, 1):
    m.pipe([(s * 1.05, 1.1, -3.6), (s * 1.05, 2.9, -3.0), (s * 0.95, 2.9, -1.0)], 0.06, STEEL, "metal", 5)
    block(m, 0.5, 1.2, 0.7, (s * 0.5, 1.1, -4.4), DARK, edge=0.12)
m.pipe([(0, 1.4, 2.6), (0, 2.1, 2.7), (0, 2.2, 4.1)], 0.07, DARK, "metal", 6)

m = Model("hospital_boat", 0.6, 1.4)  # 23 m, white, with a green cross on its roof and sides
hull(m, [(11.8, 0.3, 0.8, 2.5, 0.05), (9.4, 1.8, -0.1, 2.1, 0.3), (4, 2.9, -0.6, 1.8, 0.4), (-8, 2.9, -0.6, 1.8, 0.4), (-11.2, 2.4, -0.1, 1.95, 0.3)], WHITE)
hull(m, [(11.0, 0.62, 0.0, 0.62, 0.05), (9.4, 1.86, -0.12, 0.5, 0.1), (4, 2.96, -0.62, 0.45, 0.1), (-8, 2.96, -0.62, 0.45, 0.1), (-11.3, 2.46, -0.12, 0.45, 0.1)], 0x3E7A4C)
hull(m, [(9.0, 1.5, 1.9, 2.12, 0.02), (4, 2.55, 1.7, 1.86, 0.02), (-11, 2.1, 1.7, 1.98, 0.02)], WOOD, much=0.04)
hull(m, [(5.4, 2.0, 1.8, 4.2, 0.15), (-8.6, 2.1, 1.8, 4.2, 0.15)], WHITE)
hull(m, [(4.4, 1.5, 4.3, 5.9, 0.2), (0.8, 1.6, 4.3, 6.0, 0.2)], WHITE)
block(m, 2.6, 0.7, 0.1, (0, 5.3, 4.42), GLASS, edge=0.02, mat="glass")
block(m, 4.7, 0.14, 15.0, (0, 4.3, -1.7), LIME, edge=0.03)
for s in (-1, 1):
    for k in range(6):
        block(m, 0.1, 0.8, 1.2, (s * 2.08, 3.2, 4.0 - k * 2.2), GLASS, edge=0.02, mat="glass")
    m.pipe([(s * 2.6, 2.7, 6), (s * 2.7, 2.7, -10)], 0.04, WHITE, n=4)
GREENX = 0x2F8A4E
block(m, 3.4, 0.05, 1.1, (0, 4.41, -4.5), GREENX, edge=0.005)
block(m, 1.1, 0.05, 3.4, (0, 4.415, -4.5), GREENX, edge=0.005)
m.pipe([(0, 6, 1.5), (0, 8.2, 1.3)], 0.06, STEEL, n=5)
m.cyl(0.45, 0.4, 1.6, (0, 4.3, -8.0), (0, 0, 0), GREENX, n=10)
m = Model("longboat", 0.55, 1.0)  # a long river boat with a woven roof; a gun can hide under it
hull(m, [(6.6, 0.1, 1.0, 1.9, 0.04), (4.6, 0.6, 0.1, 1.15, 0.2), (0, 0.95, -0.25, 0.8, 0.3), (-4.6, 0.8, -0.1, 0.95, 0.25), (-5.8, 0.4, 0.4, 1.3, 0.1)], TEAK)
hull(m, [(4.2, 0.45, 0.7, 0.86, 0.02), (0, 0.78, 0.5, 0.72, 0.02), (-4.4, 0.62, 0.6, 0.84, 0.02)], WOOD)
for k in range(7):
    m.lathe([(0.95, -0.36), (1.0, 0.36)], 14, (0, 0.95, -2.4 + k * 0.68), (P2, 0, 0), mixc(lin(THATCH), lin(THATCH2), k % 2), smooth=False, open=True)
for z in (2.6, 3.2):
    m.lathe([(0.001, 0.38), (0.42, 0.0), (0.42, 0.34)][:2][::-1], 8, (0.1, 0.85, z), (0, 0, 0), BAMBOO)


def stilt(m, w, d, at, floor=1.7, tall=2.5, wall=TEAK, roof=THATCH, rise=2.2):
    """A wooden house on posts under a steep thatched roof, gables along x."""
    x, y, z = at
    for a in range(int(w // 2.6) + 1):
        for b in (-1, 0, 1):
            px = x - w / 2 + 0.3 + a * (w - 0.6) / int(w // 2.6)
            m.cyl(0.13, 0.11, floor + 0.3, (px, y - 0.3, z + b * (d / 2 - 0.3)), (0, 0, 0), TEAK, n=6)
    block(m, w + 0.5, 0.22, d + 0.5, (x, y + floor, z), WOOD, edge=0.03)
    block(m, w, tall, d, (x, y + floor + tall / 2, z), wall, edge=0.04)
    for k in range(int(w / 0.8)):
        for s in (-1, 1):
            block(m, 0.09, tall, 0.08, (x - w / 2 + 0.4 + k * 0.8, y + floor + tall / 2, z + s * (d / 2 + 0.03)), mixc(lin(wall), lin(DARK), 0.35), edge=0.01)
    top = y + floor + tall
    long, half = w + 1.5, d / 2 + 1.0
    for s in (-1, 1):
        for k in range(5):
            # Thatch in overlapping courses, a little uneven
            c0, c1 = k / 5, (k + 1.25) / 5
            y0, y1 = top - 0.35 + rise * c0, top - 0.35 + rise * min(1, c1)
            z0, z1 = half * (1 - c0), half * (1 - min(1, c1))
            v = [(x - long / 2, y0, z + s * z0), (x + long / 2, y0, z + s * z0), (x + long / 2, y1, z + s * z1), (x - long / 2, y1, z + s * z1)]
            v += [(p, q + 0.22, r) for p, q, r in v]
            m.add(v, [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], vary(mixc(lin(roof), lin(THATCH2), rnd.random() * 0.6), 0.12), "plain", False, None, solid=True)
        e = x + s * (w / 2 - 0.02)
        g = [(e, top - 0.05, z - d / 2), (e, top - 0.05, z + d / 2), (e, top + rise - 0.5, z)]
        m.add(g, [[0, 1, 2], [2, 1, 0]], vary(wall, 0.05), "plain")
    m.pipe([(x - long / 2 - 0.2, top + rise - 0.1, z), (x + long / 2 + 0.2, top + rise - 0.1, z)], 0.17, THATCH2, n=6)


def steps(m, x, z, floor):
    for k in range(5):
        block(m, 1.2, 0.08, 0.35, (x, floor * (k + 0.6) / 5, z + 1.5 - k * 0.34), WOOD, edge=0.01)
    for s in (-1, 1):
        m.pipe([(x + s * 0.62, 0, z + 1.75), (x + s * 0.62, floor, z)], 0.06, WOOD, n=4)


m = Model("hut_0", 0.65, 1.5)
stilt(m, 7.6, 5.4, (0, 0, 0))
block(m, 1.1, 1.9, 0.1, (1.6, 2.75, 2.76), DARK, edge=0.02)
block(m, 1.0, 0.8, 0.1, (-1.8, 3.0, 2.76), DARK, edge=0.02)
steps(m, 1.6, 2.95, 1.7)
m = Model("hut_1", 0.65, 1.8)  # a bigger one with a porch
stilt(m, 9.6, 5.6, (0, 0, -1), 1.8, 2.7, WOOD, THATCH, 2.6)
block(m, 9.8, 0.2, 2.4, (0, 1.75, 2.9), WOOD, edge=0.03)
for x in (-4.6, -1.6, 1.6, 4.6):
    m.pipe([(x, 0, 3.9), (x, 4.0, 3.9)], 0.1, TEAK, n=5)
for k in range(8):
    block(m, 1.28, 0.1, 2.9, (-4.5 + k * 1.28, 4.1, 3.0), THATCH if k % 2 else THATCH2, (0.24, 0, 0), 0.02, much=0.15)
block(m, 1.2, 2.0, 0.1, (0, 2.85, 1.86), DARK, edge=0.02)
steps(m, 2.8, 4.1, 1.8)
m = Model("hut_2", 0.65, 1.5)  # tin roof, painted boards
stilt(m, 11, 7.6, (0, 0, 0), 1.3, 2.8, 0x4F7470, RUST, 1.9)
for x in (-3.4, 0, 3.4):
    block(m, 1.5, 1.25, 0.08, (x, 2.9, 3.86), LIME, edge=0.02)
    block(m, 1.15, 0.9, 0.1, (x, 2.9, 3.9), DARK, edge=0.02)
steps(m, -4.4, 4.0, 1.3)
m = Model("hut_3", 0.65, 1.5)  # small, with nets and jars outside
stilt(m, 5.4, 4.6, (0, 0, 0), 1.6, 2.3, BAMBOO, THATCH2, 2.0)
block(m, 1.0, 1.8, 0.1, (0, 2.55, 2.36), DARK, edge=0.02)
steps(m, 0, 2.5, 1.6)
for x in (-2.2, -1.5):
    m.lathe([(0.2, 0), (0.42, 0.35), (0.38, 0.75), (0.22, 0.95)], 9, (x, 0, 3.0), (0, 0, 0), 0x7A4A30)

m = Model("tree_0", 0.45, 2.2, ground=True)
m2 = Model("tree_1", 0.45, 2.2, ground=True)
BARK = 0x5F5040
for m, seed, tall, wide, n in ((m, 4, 7.5, 3.4, 13), (m2, 9, 10.5, 4.1, 17)):
    q = random.Random(seed)
    # Round clusters of leaves, highest in the middle, uneven at the rim
    puffs = []
    for k in range(n):
        a, d = k * 2.4 + q.uniform(-0.25, 0.25), wide * math.sqrt((k + 0.2) / n) * q.uniform(0.72, 0.9)
        size = wide * q.uniform(0.33, 0.42) * (1 - 0.18 * d / wide)
        puffs.append((Vector((math.cos(a) * d, tall * (0.97 - 0.3 * (d / wide) ** 2) + q.uniform(-0.45, 0.35), math.sin(a) * d)), size))
    fork = Vector((0.15, tall * 0.42, 0.08))
    m.pipe([(0, -0.3, 0), (0.02, 0.25, 0), (0.08, tall * 0.2, 0.04), fork, (0.02, tall * 0.62, -0.05), (-0.1, tall * 0.84, -0.1)], 0.4, BARK, n=8, ends=0.12)
    for k in range(5):  # roots
        a = k * 1.26 + 0.4
        m.pipe([(math.cos(a) * 0.18, 0.55, math.sin(a) * 0.18), (math.cos(a) * 0.42, 0.14, math.sin(a) * 0.42), (math.cos(a) * 0.85, -0.12, math.sin(a) * 0.85)], 0.17, BARK, n=5, ends=0.07)
    for k in range(n - 7, n):  # a limb into each of the outer clusters
        c = puffs[k][0]
        start = Vector((0.1, tall * (0.4 + 0.05 * (k % 4)), 0.03))
        m.pipe([start, start.lerp(c, 0.45) + Vector((0, -0.25, 0)), c - Vector((0, puffs[k][1] * 0.3, 0))], 0.17, BARK, n=5, ends=0.05)
    heart = Vector((0, tall * 0.72, 0))
    for k, (c, size) in enumerate(puffs):
        tint = mixc(lin(0x4F6B2B), lin(0x6B7F35), q.random())

        def shade(p):
            """Dark inside and below, light on top."""
            out = min(1, (p - c).length / size)
            h = (p.y - c.y) / size
            v = (0.5 + 0.5 * out) * (0.86 + 0.24 * max(-1.4, min(1, h)))
            return [x * v * 1.25 for x in tint]

        def faces(p):
            return tuple(((p - c) / size * 0.75 + (p - heart).normalized() * 0.5 + Vector((0, 0.35, 0))).normalized())

        cards = 15
        for i in range(cards):
            y = 1 - 1.62 * (i + 0.5) / cards  # few underneath, where nobody looks
            a = i * 2.39996 + k
            s = math.sqrt(max(0, 1 - y * y))
            d = Vector((math.cos(a) * s, y * 0.82, math.sin(a) * s))
            face = d + Vector((q.gauss(0, 0.33), q.gauss(0, 0.33), q.gauss(0, 0.33)))
            m.card(c + d * size * q.uniform(0.6, 0.85), face, size * q.uniform(1.15, 1.45), q.random() * TAU, q.randrange(4), shade, faces)
m = Model("reeds", 0.3, 0.8, ground=True)
q = random.Random(12)
for k in range(46):
    a, d, L = q.random() * TAU, q.random() ** 0.6 * 1.7, q.uniform(1.6, 3.0)
    x, z, b = math.cos(a) * d, math.sin(a) * d, q.random() * TAU
    s = Vector((math.cos(b), 0, math.sin(b))) * 0.07
    lean = Vector((q.uniform(-0.5, 0.5), 0, q.uniform(-0.5, 0.5)))
    p = Vector((x, -0.4, z))
    v = [tuple(p - s), tuple(p + s), tuple(p + s * 0.8 + lean * 0.4 + Vector((0, L * 0.65, 0))), tuple(p + lean + Vector((0, L, 0))), tuple(p - s * 0.8 + lean * 0.4 + Vector((0, L * 0.65, 0)))]
    m.add(v, [[0, 1, 2, 3, 4], [4, 3, 2, 1, 0]], [x * q.uniform(0.7, 1.2) for x in lin((0x6E7A36, 0x8A8444, 0x55682C)[k % 3])], "plain")

m = Model("hook", 0.2, 0.2)
m.cyl(0.09, 0.13, 0.3, (0, 0, 0), (0, 0, 0), 0xB89A3C, n=8)
m.lathe([(0.3, -0.12), (0.36, -0.06), (0.3, 0.0), (0.24, -0.06), (0.3, -0.12)], 12, (0, 0, 0), (0, 0, 0), 0xC8742A)

# ---------- the oil fields ----------
OILW, OILG, RIG = 0xB9B4A6, 0x6F7472, 0xB8862E
VIP, VIP2, VRED = 0x1B1D21, 0x2A2D32, 0xB01C18


def lattice(m, y0, y1, w0, w1, n, r=0.1, col=STEEL, col2=None, x=0, z=0):
    """A square tower of bars, `w` being half its width."""
    at = lambda k: (w0 + (w1 - w0) * k / n, y0 + (y1 - y0) * k / n)
    for k in range(n):
        (a, ya), (b, yb) = at(k), at(k + 1)
        c = col2 if col2 and k % 2 else col
        q = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        for i in range(4):
            (sx, sz), (tx, tz) = q[i], q[(i + 1) % 4]
            m.pipe([(x + sx * a, ya, z + sz * a), (x + sx * b, yb, z + sz * b)], r, c, n=4)
            m.pipe([(x + sx * a, ya, z + sz * a), (x + tx * b, yb, z + tz * b)], r * 0.55, c, n=3)
            m.pipe([(x + sx * b, yb, z + sz * b), (x + tx * b, yb, z + tz * b)], r * 0.6, c, n=3)


def rail(m, pts, y, h=1.0, col=RIG):
    """A handrail along a line of (x, z) points."""
    for (xa, za), (xb, zb) in zip(pts, pts[1:]):
        for k in (0.5, 1):
            m.pipe([(xa, y + h * k, za), (xb, y + h * k, zb)], 0.045, col, n=3)
        n = max(1, round(math.hypot(xb - xa, zb - za) / 2.4))
        for i in range(n):
            t = i / n
            m.pipe([(xa + (xb - xa) * t, y, za + (zb - za) * t), (xa + (xb - xa) * t, y + h, za + (zb - za) * t)], 0.045, col, n=3)


def column(m, x, z, r, h, rings, col=OILW):
    m.cyl(r * 1.25, r * 1.25, 0.8, (x, 0, z), (0, 0, 0), CONC2, n=14)
    m.lathe([(r, 0.8), (r, h - r * 0.7), (r * 0.8, h - r * 0.25), (r * 0.35, h), (0.001, h)], 16, (x, 0, z), (0, 0, 0), col, "metal")
    for i, y in enumerate(rings):
        m.lathe([(r * 1.02, y - 0.12), (r + 1.0, y - 0.12), (r + 1.0, y), (r * 1.02, y)], 14, (x, 0, z), (0, 0, 0), OILG, smooth=False)
        for q in (0.5, 1.0):
            m.lathe([(r + 0.93, y + q - 0.04), (r + 1.0, y + q), (r + 0.93, y + q + 0.04)], 14, (x, 0, z), (0, 0, 0), RIG, smooth=False)
    m.pipe([(x + r + 0.25, 0.4, z), (x + r + 0.25, h - 1, z), (x + r * 0.3, h + 0.3, z)], 0.2, RUST, "metal", 6)


m = Model("ref_columns", 0.6, 1.8)  # three tall columns on one slab, 16 x 9
block(m, 17, 0.4, 10, (0, 0.2, 0), CONC2, edge=0.08)
column(m, -5, 0, 1.7, 21, (7, 12, 17))
column(m, 0.3, -1, 1.2, 17, (6, 11.5))
column(m, 5, 0.6, 1.45, 13, (5, 9.5), 0xA79F8C)
m.pipe([(-5, 21, 0), (-5, 22, 0), (-2, 22, -0.5), (0.3, 19, -1), (0.3, 17, -1)], 0.24, STEEL, "metal", 7)
m.pipe([(0.3, 10, 0.2), (2.6, 10, 0.6), (3.6, 10, 0.6)], 0.2, STEEL, "metal", 6)
for z in (2.9, 3.6, 4.2):
    m.pipe([(-8, 1.1, z), (8, 1.1, z)], 0.2, [RUST, STEEL, OILW][int(z * 2) % 3], "metal", 6)
for x in (-6, -2, 2, 6):
    block(m, 0.3, 1.0, 2.4, (x, 0.6, 3.6), CONC)
for x in (-2.4, 2.8):
    m.cyl(0.75, 0.75, 3.2, (x - 1.6, 1.5, -3.6), (0, 0, -P2), OILW, "metal", 12)
    for k in (-1, 1):
        block(m, 0.3, 1.1, 1.2, (x + k, 0.7, -3.6), CONC)

m = Model("ref_furnace", 0.6, 1.8)  # a fired heater with two stacks, 13 x 8
block(m, 14, 0.4, 9, (0, 0.2, 0), CONC2, edge=0.08)
hull(m, [(3.2, 5.6, 1.8, 7.0, 0.2), (-3.2, 5.6, 1.8, 7.0, 0.2)], 0x857D6D)
hull(m, [(2.4, 4.6, 7.0, 9.0, 0.9), (-2.4, 4.6, 7.0, 9.0, 0.9)], OILG)
for x in (-5, -2.5, 0, 2.5, 5):
    for z in (-3, 3):
        block(m, 0.35, 6.8, 0.35, (x, 3.6, z * 1.09), RUST)
    for z in (-3.27, 3.27):
        block(m, 1.3, 0.55, 0.08, (x * 0.88, 2.5, z), 0xE8843A, edge=0.01, mat="glow")
for x in (-2.4, 2.4):
    m.lathe([(0.95, 0), (0.8, 8.6), (0.92, 8.7), (0.92, 9.1), (0.7, 9.1), (0.7, 8.0)], 14, (x, 8.9, 0), (0, 0, 0), 0x8E8676)
    m.lathe([(0.97, 6.4), (0.94, 7.6)], 14, (x, 8.9, 0), (0, 0, 0), RED)
rail(m, [(-5.8, 3.6), (5.8, 3.6)], 7.0)
m.pipe([(-6.5, 1.0, 3.9), (-6.5, 5.5, 3.9), (-5.6, 5.5, 2)], 0.22, STEEL, "metal", 6)

m = Model("ref_sphere", 0.6, 1.6)  # pressurized gas
m.ball(4.4, (0, 6.0, 0), 0xD6D1C4, n=24)
m.lathe([(4.43, 5.75), (4.45, 6.0), (4.43, 6.25)], 24, (0, 0, 0), (0, 0, 0), RED, smooth=False)
for k in range(8):
    a = k * TAU / 8
    c, s = math.cos(a), math.sin(a)
    m.pipe([(c * 4.3, 0, s * 4.3), (c * 4.2, 6.0, s * 4.2)], 0.2, OILG, n=6)
    d = (k + 1) * TAU / 8
    m.pipe([(c * 4.3, 0.6, s * 4.3), (math.cos(d) * 4.25, 4.2, math.sin(d) * 4.25)], 0.06, OILG, n=3)
m.cyl(4.9, 4.9, 0.25, (0, 0, 0), (0, 0, 0), CONC2, n=24)
m.pipe([(5.2, 0.2, 0), (5.2, 6, 0), (4.0, 9.2, 0), (0.8, 10.6, 0)], 0.09, RIG, n=4)
m.pipe([(0, 1.6, 0), (0, 0.8, 0), (0, 0.8, 5.6)], 0.24, STEEL, "metal", 7)
m.cyl(0.9, 0.9, 0.15, (0, 10.35, 0), (0, 0, 0), OILG, n=12)

m = Model("oil_tank", 0.6, 2.0)  # crude, 16 m across, inside a low bank
m.cyl(8.6, 8.6, 0.3, (0, 0, 0), (0, 0, 0), CONC2, n=32)
m.lathe([(8.0, 0.3), (8.0, 9.0), (8.15, 9.0), (8.15, 9.2), (7.8, 9.2), (7.8, 8.2), (0.001, 8.35)], 32, (0, 0, 0), (0, 0, 0), 0xC4BDAC, smooth=False)
m.lathe([(8.05, 6.6), (8.05, 7.6)], 32, (0, 0, 0), (0, 0, 0), 0x2F5D62, smooth=False)
for y in (2.4, 4.8):
    m.lathe([(8.02, y), (8.12, y + 0.06), (8.02, y + 0.12)], 32, (0, 0, 0), (0, 0, 0), OILG, smooth=False)
for k in range(22):
    a = 0.4 + k * 0.075
    block(m, 1.0, 0.1, 0.55, (math.cos(a) * 8.55, 0.7 + k * 0.39, math.sin(a) * 8.55), RIG, (0, -a, 0), 0.01)
m.pipe([(math.cos(0.4 + k * 0.15) * 9.0, 1.7 + k * 0.78, math.sin(0.4 + k * 0.15) * 9.0) for k in range(12)], 0.05, RIG, n=3)
m.pipe([(-7.9, 1.0, 0), (-10.2, 1.0, 0), (-10.2, 0.1, 0)], 0.3, STEEL, "metal", 8)
m.cyl(0.45, 0.45, 0.12, (-9.2, 1.4, 0), (0, 0, 0), RED, n=10)

m = Model("pipe_rack", 0.55, 1.2)  # 12 m along x, pipes on two floors
for x in (-5, 0, 5):
    for z in (-1.7, 1.7):
        block(m, 0.28, 5.4, 0.28, (x, 2.7, z), RUST, edge=0.03)
    for y in (3.3, 5.3):
        block(m, 0.26, 0.26, 3.9, (x, y, 0), RUST, edge=0.03)
for i, z in enumerate((-1.3, -0.6, 0.1, 0.9)):
    m.pipe([(-6, 3.66, z), (6, 3.66, z)], 0.22, [OILW, STEEL, 0x8E8676, RIG][i], "metal", 7)
for i, z in enumerate((-1.0, 0, 1.0)):
    m.pipe([(-6, 5.7, z), (6, 5.7, z)], 0.27, [STEEL, OILW, 0x2F5D62][i], "metal", 7)

m = Model("flare_stack", 0.5, 1.2)  # the flame burns at (0, 24.4, 0)
block(m, 5, 0.6, 5, (0, 0.3, 0), CONC2, edge=0.08)
lattice(m, 0.6, 21, 1.9, 0.7, 8, 0.11, RED, WHITE)
m.pipe([(0, 0.6, 0), (0, 23.4, 0)], 0.32, STEEL, "metal", 8)
m.lathe([(0.34, 0), (0.55, 0.5), (0.55, 1.0), (0.42, 1.0)], 10, (0, 23.2, 0), (0, 0, 0), CHAR)
m.lathe([(0.35, 20.9), (1.5, 20.9), (1.5, 21.05), (0.35, 21.05)], 10, (0, 0, 0), (0, 0, 0), OILG, smooth=False)

m = Model("pumpjack", 0.6, 1.4)  # the beam turns round x at (0, 6.2, 0), the well is at z 4.6
block(m, 3.0, 0.5, 11.5, (0, 0.25, -0.4), CONC2, edge=0.08)
for s in (-1, 1):
    block(m, 0.3, 0.35, 10, (s * 0.8, 0.65, -0.5), RIG)
    m.pipe([(s * 1.25, 0.7, 1.5), (s * 0.35, 6.0, 0.05)], 0.16, RIG, n=5)
    m.pipe([(s * 1.25, 0.7, -1.7), (s * 0.35, 6.0, -0.05)], 0.16, RIG, n=5)
    m.pipe([(s * 0.85, 3.0, 0.75), (s * 0.85, 3.0, -0.9)], 0.09, RIG, n=4)
m.pipe([(-0.6, 6.2, 0), (0.6, 6.2, 0)], 0.2, DARK, "metal", 8)
block(m, 1.5, 1.5, 1.7, (0, 1.6, -3.6), OILG, edge=0.12)
block(m, 1.1, 1.0, 1.3, (0, 1.35, -5.4), 0x2F5D62, edge=0.1)
m.cyl(0.55, 0.55, 0.5, (0, 0.5, 4.6), (0, 0, 0), RUST, "metal", 10)
m.cyl(0.22, 0.18, 1.4, (0, 1.0, 4.6), (0, 0, 0), RUST, "metal", 8)
m.pipe([(0, 1.5, 4.6), (1.4, 1.5, 4.6), (1.4, 0.3, 4.6)], 0.13, STEEL, "metal", 6)
m = Model("pump_crank", 0.5, 0.8)  # turns round x at (0, 1.9, -3.6)
for s in (-1, 1):
    block(m, 0.18, 0.55, 3.4, (s * 0.95, 0, 0.5), OILG, edge=0.04)
    m.cyl(0.95, 0.95, 0.3, (s * 0.95 - s * 0.0, 0, -0.9), (0, 0, -s * P2), RED, n=14)
m = Model("pump_beam", 0.5, 1.0)  # at (0, 6.2, 0)
hull(m, [(4.0, 0.22, 0.1, 0.65, 0.04), (0, 0.28, 0.05, 0.85, 0.04), (-3.8, 0.22, 0.1, 0.65, 0.04)], RIG)
m.cast([(3.7, 1.5), (4.45, 1.0), (4.75, 0.2), (4.6, -0.7), (4.2, -1.3), (3.9, -0.4), (3.6, 0.2)], 0.6, col=RED, edge=0.03)
for s in (-1, 1):
    m.pipe([(s * 0.12, 0.2, 4.62), (s * 0.12, -3.0, 4.6)], 0.035, DARK, n=3)
    m.pipe([(s * 0.75, 0.2, -3.6), (s * 0.95, -3.3, -3.6)], 0.09, OILG, n=5)
block(m, 1.7, 0.3, 0.3, (0, 0.3, -3.6), OILG)

m = Model("wellhead", 0.55, 0.9)  # stands in a burnt crater when it blows; the flame starts at (0, 2.4, 0)
m.lathe([(4.6, 0.02), (3.6, 0.75), (2.6, 0.7), (1.6, 0.06), (0.001, 0.05)], 18, (0, 0, 0), (0, 0, 0), CHAR, cols=[0x4A3B2C, 0x2E2721, 0x1D1A18, 0x120F0E, 0x120F0E], smooth=False)
m.cyl(0.6, 0.6, 0.35, (0, 0.05, 0), (0, 0, 0), RUST, "metal", 10)
m.cyl(0.3, 0.3, 2.1, (0, 0.3, 0), (0.05, 0, 0.04), RUST, "metal", 8)
for y in (0.9, 1.6):
    m.cyl(0.48, 0.48, 0.16, (0, y, 0), (0.05, 0, 0.04), CHAR, "metal", 10)
m.pipe([(0, 1.25, 0), (1.2, 1.3, 0.2), (1.9, 0.7, 0.5)], 0.14, RUST, "metal", 6)
for k in range(9):
    a = k * 2.4
    block(m, 0.9, 0.25, 0.4, (math.cos(a) * (3.4 + k % 3), 0.35, math.sin(a) * (3.4 + k % 3)), [RUST, CHAR][k % 2], (0.4, a, 0.3), 0.02)

m = Model("derrick", 0.55, 1.4)  # a drilling tower
for sx in (-1, 1):
    for sz in (-1, 1):
        block(m, 0.6, 3.4, 0.6, (sx * 3.4, 1.7, sz * 3.4), OILG)
block(m, 9, 0.45, 9, (0, 3.6, 0), RUST, edge=0.05)
rail(m, [(-4.4, 4.4), (4.4, 4.4), (4.4, -4.4), (-4.4, -4.4), (-4.4, 4.4)], 3.8)
lattice(m, 3.8, 21, 3.0, 0.9, 7, 0.14, WHITE, RED)
block(m, 2.6, 0.6, 2.6, (0, 21.3, 0), OILG)
m.pipe([(0, 21, 0), (0, 0, 0)], 0.16, STEEL, "metal", 6)
block(m, 1.0, 1.6, 1.0, (0, 12, 0), RIG, edge=0.1)
block(m, 2.6, 2.4, 3.0, (-2.8, 5.0, -2.4), OILW, edge=0.08)
block(m, 1.6, 0.7, 0.06, (-2.8, 5.4, -0.88), GLASS, edge=0.01, mat="glass")
m.add([(1.2, 0, 8.8), (2.8, 0, 8.8), (2.8, 3.7, 4.4), (1.2, 3.7, 4.4), (1.2, 0.2, 8.8), (2.8, 0.2, 8.8), (2.8, 3.9, 4.4), (1.2, 3.9, 4.4)], [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], vary(OILG, 0.03), "plain", False, solid=True)

m = Model("platform", 0.6, 2.2)  # stands in the sea, water at y = 0, main deck at 9, landing deck at 12.5
for x in (-10, 10):
    for z in (-7, 7):
        m.cyl(1.05, 1.05, 21, (x, -12.4, z), (0, 0, 0), 0x8F8F86, n=14)
        m.lathe([(1.09, -0.6), (1.09, 1.8)], 14, (x, 0, z), (0, 0, 0), RUST)
        m.lathe([(1.08, 6.4), (1.08, 7.4)], 14, (x, 0, z), (0, 0, 0), RIG)
for z in (-7, 7):
    m.pipe([(-10, 0.8, z), (0, 7.8, z)], 0.34, 0x8F8F86, n=7)
    m.pipe([(10, 0.8, z), (0, 7.8, z)], 0.34, 0x8F8F86, n=7)
    m.pipe([(-10, 1.2, z), (10, 1.2, z)], 0.3, 0x8F8F86, n=7)
for x in (-10, 10):
    m.pipe([(x, 0.8, -7), (x, 7.6, 7)], 0.3, 0x8F8F86, n=7)
block(m, 27, 1.1, 20, (0, 8.45, 0), OILG, edge=0.12)
block(m, 26.4, 0.12, 19.4, (0, 9.04, 0), 0x5B5F58, edge=0.02)
rail(m, [(-13.3, 9.8), (13.3, 9.8), (13.3, -9.8), (-13.3, -9.8), (-13.3, 9.8)], 9.1)
block(m, 9, 5.4, 6.5, (-8, 11.8, -5.8), OILW, edge=0.12)
block(m, 9.4, 0.3, 6.9, (-8, 14.6, -5.8), OILG)
for y in (10.8, 13.2):
    for k in range(4):
        block(m, 1.1, 0.8, 0.08, (-11.2 + k * 2.1, y, -2.53), GLASS, edge=0.02, mat="glass")
        block(m, 1.1, 0.8, 0.08, (-11.2 + k * 2.1, y, -9.07), GLASS, edge=0.02, mat="glass")
m.cyl(4.6, 4.6, 0.35, (8.2, 12.2, 4.6), (0, 0, 0), 0x565B58, n=8)
m.lathe([(3.1, 12.57), (3.5, 12.57)], 24, (8.2, 0, 4.6), (0, 0, 0), 0xD8C24A, smooth=False)
for a in (0.4, 2.0, 3.5, 5.1):
    m.pipe([(8.2 + math.cos(a) * 3.6, 9, 4.6 + math.sin(a) * 3.6), (8.2 + math.cos(a) * 4.0, 12.2, 4.6 + math.sin(a) * 4.0)], 0.16, OILG, n=5)
block(m, 0.35, 0.03, 2.2, (7.5, 12.58, 4.6), WHITE, edge=0.005)
block(m, 0.35, 0.03, 2.2, (8.9, 12.58, 4.6), WHITE, edge=0.005)
block(m, 1.1, 0.03, 0.35, (8.2, 12.58, 4.6), WHITE, edge=0.005)
lattice(m, 9.1, 22, 2.1, 0.7, 5, 0.13, RED, WHITE, 4.5, -5.0)
block(m, 1.8, 0.5, 1.8, (4.5, 22.2, -5.0), OILG)
for k in range(3):
    m.cyl(1.0, 1.0, 3.4, (-9.4 + k * 2.5, 9.1, 5.6), (0, 0, 0), [OILW, 0x2F5D62, OILW][k], "metal", 12)
block(m, 4.6, 1.8, 2.2, (-1.2, 10.0, 0.6), RIG, edge=0.08)
m.pipe([(-9.4, 10, 5.6), (-9.4, 10, 2.4), (-2, 10, 2.4), (-2, 10, 1.6)], 0.2, STEEL, "metal", 6)
m.cyl(0.7, 0.6, 3.2, (11.4, 9.1, -6.6), (0, 0, 0), RIG, n=10)
block(m, 1.7, 1.5, 1.9, (11.4, 13.0, -6.6), RIG, edge=0.1)
m.pipe([(11.4, 13.0, -6.0), (15.5, 19.0, 1.5)], 0.2, RIG, n=4)
m.pipe([(11.4, 14.6, -7.0), (15.5, 19.0, 1.5)], 0.05, DARK, n=3)
m.pipe([(15.5, 19.0, 1.5), (15.5, 14.0, 1.5)], 0.04, DARK, n=3)
m.pipe([(-13, 9.2, -1.0), (-22, 15.5, -1.0)], 0.2, OILG, n=5)
m.pipe([(-13, 9.0, -1.0), (-13, 12.4, -1.0), (-22, 15.6, -1.0)], 0.09, OILG, n=4)
m.lathe([(0.3, 0), (0.42, 0.4), (0.42, 0.9), (0.32, 0.9)], 9, (-22, 15.4, -1.0), (0, 0, 0), CHAR)

def twin(m, x0, x1):
    m.pipe([(x0, 0, -0.55), (x1, 0, -0.55)], 0.48, OILW, "metal", 12)
    m.pipe([(x0, 0, 0.6), (x1, 0, 0.6)], 0.36, RUST, "metal", 10)


# Pipes, 8 m along x with the middle of the pipe at y = 0: see src/pipes.ts, which joins and stretches them
m = Model("pipeline", 0.5, 0.9)
twin(m, -4.03, 4.03)
m.cyl(0.58, 0.58, 0.36, (-4.18, 0, -0.55), (0, 0, -P2), OILG, "metal", 12)
m.cyl(0.45, 0.45, 0.36, (-4.18, 0, 0.6), (0, 0, -P2), OILG, "metal", 10)
m = Model("pipe_span", 0.5, 0.9)  # with a girder under it, over roads
twin(m, -4.03, 4.03)
m.cyl(0.58, 0.58, 0.36, (-4.18, 0, -0.55), (0, 0, -P2), OILG, "metal", 12)
for z in (-1.15, 1.15):
    block(m, 8.1, 0.18, 0.18, (0, -0.55, z), RIG, edge=0.02)
    block(m, 8.1, 0.18, 0.18, (0, -1.45, z), RIG, edge=0.02)
    for k in range(4):
        x = -4 + k * 2
        m.pipe([(x, -1.45, z), (x + 1, -0.55, z), (x + 2, -1.45, z)], 0.06, RIG, n=4)
for k in range(5):
    block(m, 0.16, 0.16, 2.4, (-4 + k * 2, -0.55, 0), RIG, edge=0.02)
m = Model("pipe_stand", 0.5, 0.9)
block(m, 0.5, 1.9, 2.5, (0, -1.4, 0), CONC, edge=0.05)
block(m, 0.36, 0.3, 2.3, (0, -0.4, 0), OILG, edge=0.03)
m = Model("pipe_tower", 0.5, 1.1)  # a trestle 6 m high, stretched to fit
for x in (-0.8, 0.8):
    for s in (-1, 1):
        m.pipe([(x, -0.8, s * 1.75), (x, 6, s * 1.1)], 0.12, RIG, n=6)
        block(m, 0.7, 0.35, 0.7, (x, 0.0, s * 1.7), CONC, edge=0.03)
    for a, b in ((0.2, 3), (3, 5.8)):
        w = lambda y: 1.68 - y * 0.097
        m.pipe([(x, a, -w(a)), (x, b, w(b))], 0.06, RIG, n=4)
        m.pipe([(x, a, w(a)), (x, b, -w(b))], 0.06, RIG, n=4)
        m.pipe([(x, b, -w(b)), (x, b, w(b))], 0.08, RIG, n=4)
for s in (-1, 1):
    m.pipe([(-0.8, 0.4, s * 1.65), (0.8, 5.6, s * 1.15)], 0.06, RIG, n=4)
    m.pipe([(0.8, 0.4, s * 1.65), (-0.8, 5.6, s * 1.15)], 0.06, RIG, n=4)
block(m, 2.0, 0.2, 2.7, (0, 5.95, 0), OILG, edge=0.03)
m = Model("pipe_mouth", 0.5, 1.0)  # where it goes into the ground; the pipe comes in from +x
hull(m, [(1.5, 1.45, -3.2, 0.75, 0.12), (0.4, 1.45, -3.2, 0.95, 0.12)], CONC)
hull(m, [(0.4, 1.35, -3.2, 0.9, 0.12), (-2.6, 1.2, -3.2, -1.15, 0.1)], CONC2)
for s in (-1, 1):
    block(m, 1.5, 0.12, 0.12, (1.0, 0.95, s * 1.3), RIG, edge=0.02)
m.cyl(0.62, 0.62, 0.25, (1.45, 0, -0.55), (0, 0, -P2), OILG, "metal", 12)
m.cyl(0.5, 0.5, 0.25, (1.45, 0, 0.6), (0, 0, -P2), OILG, "metal", 12)
for nm, s in (("pipe_y_a", 1), ("pipe_y_b", -1)):  # the other pipe comes from behind, 35 degrees off, on the +z or -z side
    m = Model(nm, 0.5, 1.0)
    c35, s35 = math.cos(math.radians(35)), math.sin(math.radians(35))
    m.pipe([(-2.6, 0, 0), (2.4, 0, 0)], 1.12, OILW, "metal", 16)
    m.pipe([(-c35 * 4.2, 0, s * s35 * 4.2), (0.3, 0, 0)], 1.1, OILW, "metal", 16)
    for x in (-2.6, 2.4):
        m.cyl(1.28, 1.28, 0.24, (x - 0.12, 0, 0), (0, 0, -P2), OILG, "metal", 16)
    m.pipe([(-c35 * 4.3, 0, s * s35 * 4.3), (-c35 * 4.06, 0, s * s35 * 4.06)], 1.26, OILG, "metal", 16)
    m.cyl(0.2, 0.2, 0.8, (1.0, 1.0, 0), (0, 0, 0), OILG, "metal", 8)
    m.lathe([(0.55, -0.06), (0.68, 0), (0.55, 0.06), (0.5, 0), (0.55, -0.06)], 14, (1.0, 1.8, 0), (0, 0, 0), RED)
    for a in (0, P2):
        m.pipe([(1.0 - math.cos(a) * 0.55, 1.8, -math.sin(a) * 0.55), (1.0 + math.cos(a) * 0.55, 1.8, math.sin(a) * 0.55)], 0.05, RED, n=4)
    block(m, 3.6, 1.6, 1.8, (0, -1.75, 0), CONC, edge=0.06)

m = Model("searchlight", 0.55, 1.0)  # a stand; the lamp turns at (0, 4.6, 0)
for a in (0.5, 2.6, 4.7):
    m.pipe([(math.cos(a) * 1.5, 0, math.sin(a) * 1.5), (math.cos(a) * 0.35, 3.9, math.sin(a) * 0.35)], 0.1, OILG, n=5)
m.cyl(0.8, 0.8, 0.2, (0, 3.85, 0), (0, 0, 0), OILG, n=12)
block(m, 1.0, 0.8, 0.7, (1.5, 0.4, -1.2), OLIVE2)
m.pipe([(1.3, 0.6, -1.0), (0.2, 3.8, -0.1)], 0.04, DARK, n=3)
m = Model("searchlight_top", 0.45, 0.8)  # at (0, 4.6, 0), shines towards +z
for s in (-1, 1):
    block(m, 0.12, 1.3, 0.35, (s * 0.95, 0.1, 0), OILG, edge=0.03)
m.cyl(0.55, 0.82, 1.0, (0, 0.25, -0.5), (P2, 0, 0), OLIVE2, n=16)
m.cyl(0.82, 0.86, 0.2, (0, 0.25, 0.5), (P2, 0, 0), DARK, n=16)
m.cyl(0.76, 0.76, 0.04, (0, 0.25, 0.68), (P2, 0, 0), 0xFFF6DC, "glow", 16)

m = Model("charge", 0.5, 0.8)  # what blows a burning well out, hangs on the winch
m.cyl(0.95, 0.95, 1.9, (0, 0, 0), (0, 0, 0), RED, n=16)
for y in (0.35, 1.45):
    m.lathe([(0.97, y), (1.0, y + 0.05), (0.97, y + 0.1)], 16, (0, 0, 0), (0, 0, 0), DARK, smooth=False)
m.lathe([(0.98, 0.75), (0.98, 1.15)], 16, (0, 0, 0), (0, 0, 0), RIG, smooth=False)
for a in range(4):
    m.pipe([(math.cos(a * P2) * 0.9, 1.9, math.sin(a * P2) * 0.9), (0, 3.0, 0)], 0.05, STEEL, "metal", 4)
block(m, 0.6, 0.35, 0.5, (0, 2.05, 0), OLIVE2)


def viper(m):  # the ace. Nose towards +z, rotor at (0, 2.45, 0.2)
    B = [(7.0, 0.12, -0.45, -0.2, 0.05), (6.2, 0.42, -0.75, 0.1, 0.15), (4.8, 0.6, -0.9, 0.42, 0.2), (3.0, 0.68, -0.95, 0.8, 0.22), (1.0, 0.78, -0.95, 1.25, 0.25), (-1.6, 0.74, -0.85, 1.25, 0.25), (-3.2, 0.45, -0.4, 1.05, 0.2), (-5.0, 0.3, 0.05, 0.85, 0.14), (-8.2, 0.18, 0.35, 0.8, 0.08)]
    hull(m, B, VIP)
    S = [(-0.36, -0.12), (-0.26, 0.02), (-0.08, 0.24), (0.08, 0.44), (0.2, 0.56), (0.32, 0.64), (0.4, 0.62), (0.48, 0.66)]
    hull(m, [(b[0], b[1] + 0.018, lo, hi, 0.01) for b, (lo, hi) in zip(B[1:], S)], VRED)
    hull(m, [(5.4, 0.16, 0.12, 0.4, 0.08), (4.6, 0.4, 0.2, 0.98, 0.16), (3.5, 0.45, 0.4, 1.22, 0.16), (3.3, 0.42, 0.5, 1.15, 0.14)], 0x2A0C0C, "glass")
    hull(m, [(3.3, 0.36, 0.6, 1.2, 0.14), (2.6, 0.5, 0.7, 1.72, 0.2), (1.5, 0.5, 0.9, 1.82, 0.2), (1.1, 0.44, 1.0, 1.6, 0.16)], 0x2A0C0C, "glass")
    for z, w, b, t in ((4.0, 0.45, 0.3, 1.14), (3.35, 0.47, 0.5, 1.24), (2.1, 0.53, 0.8, 1.82)):
        hull(m, [(z + 0.04, w, b, t, 0.18), (z - 0.04, w, b, t, 0.18)], VIP2)
    hull(m, [(1.2, 0.4, 1.1, 1.75, 0.15), (0.2, 0.6, 1.1, 2.0, 0.22), (-1.8, 0.5, 1.1, 1.75, 0.2), (-3.4, 0.2, 0.9, 1.15, 0.08)], VIP2)
    m.cyl(0.2, 0.15, 0.55, (0, 1.9, 0.2), (0, 0, 0), DARK, "metal", 10)
    m.ball(0.26, (0, -0.7, 5.9), DARK, n=10)
    m.pipe([(0, -1.0, 4.6), (0, -1.05, 7.3)], 0.07, DARK, "metal", 6)
    m.ball(0.3, (0, -0.95, 4.5), VIP2, n=10)
    for s in (-1, 1):
        hull_at = [(1.3, 0.2, -0.2, 0.26, 0.1), (0.9, 0.34, -0.34, 0.38, 0.14), (-1.6, 0.34, -0.32, 0.36, 0.14), (-2.3, 0.24, -0.2, 0.26, 0.1)]
        m.move(s * 0.92, 0.8, 0)
        hull(m, hull_at, VIP2)
        m.cyl(0.18, 0.2, 0.08, (0, 0.02, 1.28), (P2, 0, 0), 0x0E0E10, n=10)
        m.cyl(0.2, 0.24, 0.5, (0, 0.03, -2.25), (-P2 + 0.1, s * -0.3, 0), 0x3A3632, "metal", 10)
        m.move()
        # Wings swept back, with red tips
        m.add([(s * 0.7, 0.0, 1.0), (s * 3.3, -0.42, -0.3), (s * 3.3, -0.42, -1.1), (s * 0.7, 0.0, -0.9), (s * 0.7, 0.18, 0.95), (s * 3.3, -0.32, -0.34), (s * 3.3, -0.32, -1.06), (s * 0.7, 0.18, -0.85)],
              [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], vary(VIP, 0.03), "plain", False, solid=True)
        block(m, 0.1, 0.34, 1.3, (s * 3.33, -0.37, -0.7), VRED, edge=0.03)
        m.cyl(0.25, 0.25, 1.7, (s * 1.75, -0.68, -0.95), (P2, 0, 0), VIP2, n=12)
        m.cyl(0.22, 0.22, 0.03, (s * 1.75, -0.68, 0.75), (P2, 0, 0), RED, n=12)
        for dx in (-0.16, 0.16):
            m.cyl(0.09, 0.09, 1.9, (s * 2.65 + dx, -0.72, -1.3), (P2, 0, 0), WHITE, n=7)
            m.ball(0.09, (s * 2.65 + dx, -0.72, 0.6), VRED, n=7, sz=1.8)
        block(m, 0.1, 0.36, 0.7, (s * 1.75, -0.35, -0.2), DARK)
        block(m, 0.4, 0.2, 0.7, (s * 2.65, -0.5, -0.5), DARK)
        # Skids tucked under
        m.pipe([(s * 0.5, -0.85, 1.6), (s * 0.95, -1.35, 1.5)], 0.06, DARK, n=5)
        m.pipe([(s * 0.5, -0.8, -0.9), (s * 0.95, -1.35, -1.0)], 0.06, DARK, n=5)
        m.pipe([(s * 0.95, -1.22, 2.4), (s * 0.95, -1.38, 2.0), (s * 0.95, -1.38, -1.6)], 0.07, DARK, n=5)
        m.add([(s * 0.1, 0.62, -6.6), (s * 1.6, 0.62, -7.3), (s * 1.6, 0.62, -7.9), (s * 0.1, 0.62, -7.7), (s * 0.1, 0.7, -6.6), (s * 1.6, 0.68, -7.3), (s * 1.6, 0.68, -7.9), (s * 0.1, 0.7, -7.7)],
              [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], vary(VIP, 0.03), "plain", False, solid=True)
        # Red on top as well: that is the side the game shows
        top = lambda x, f: (s * x, 0.195 - (x - 0.7) / 2.6 * 0.5, (0.95 - (x - 0.7) / 2.6 * 1.29) * (1 - f) + (-0.85 - (x - 0.7) / 2.6 * 0.21) * f)
        q = [top(1.35, 0), top(1.95, 0), top(2.35, 1), top(1.75, 1)]
        m.add(q + [(x, y - 0.03, z) for x, y, z in q], [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], vary(VRED, 0.03), "plain", False, solid=True)
    hull(m, [(-0.55, 0.585, 1.1, 1.93, 0.22), (-1.05, 0.56, 1.1, 1.87, 0.22)], VRED)
    for z0, y0, w0, z1, y1, w1 in ((6.9, -0.17, 0.05, 5.45, 0.29, 0.2), (-3.25, 1.06, 0.2, -5.0, 0.865, 0.13), (-5.0, 0.865, 0.13, -7.9, 0.815, 0.09)):
        q = [(-w0, y0, z0), (w0, y0, z0), (w1, y1, z1), (-w1, y1, z1)]
        m.add(q + [(x, y - 0.05, z) for x, y, z in q], [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], vary(VRED, 0.03), "plain", False, solid=True)
    # The tail fan sits in a ring
    m.lathe([(0.82, -0.16), (1.12, -0.16), (1.22, 0), (1.12, 0.16), (0.82, 0.16), (0.78, 0), (0.82, -0.16)], 22, (0, 1.0, -9.0), (0, 0, P2), VIP, smooth=False)
    for k in range(5):
        block(m, 0.06, 1.62, 0.16, (0, 1.0, -9.0), DARK, (k * math.pi / 5, 0, 0), 0.0)
    m.ball(0.2, (0, 1.0, -9.0), VRED, n=10, sx=1.1)
    m.add([(-0.09, 1.7, -8.1), (0.09, 1.7, -8.1), (0.09, 1.9, -9.6), (-0.09, 1.9, -9.6), (-0.05, 3.3, -9.5), (0.05, 3.3, -9.5), (0.05, 3.3, -10.3), (-0.05, 3.3, -10.3)],
          [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], vary(VRED, 0.03), "plain", False, solid=True)


m = Model("viper", 0.6, 1.2)
viper(m)
burnt("viper_wreck", viper, (0.14, 0, -0.38))


# What is left of the big ones
def burst(m, rad, low, high, n, seed, floor=True):
    """A tank with its top blown off and its wall torn."""
    r = random.Random(seed)
    hs = [r.uniform(low, high) for _ in range(n)]
    v = [(math.cos(i / n * TAU) * rad, 0.1, math.sin(i / n * TAU) * rad) for i in range(n)]
    v += [(math.cos(i / n * TAU) * (rad + hs[i] * 0.16), hs[i], math.sin(i / n * TAU) * (rad + hs[i] * 0.16)) for i in range(n)]
    f = [[i, n + i, n + (i + 1) % n, (i + 1) % n] for i in range(n)]
    m.add(v, f + [q[::-1] for q in f], lin(CONC), "plain")
    if floor:
        m.cyl(rad * 1.07, rad * 1.07, 0.3, (0, 0, 0), (0, 0, 0), CONC2, n=n)
    for k in range(10):
        a, d = r.random() * TAU, rad * r.uniform(0.1, 1.25)
        block(m, r.uniform(1, 2.6), 0.12, r.uniform(0.8, 1.8), (math.cos(a) * d, 0.5, math.sin(a) * d), STEEL, (r.uniform(-0.5, 0.5), a, r.uniform(-0.5, 0.5)), 0.02)


def columns_down(m):
    block(m, 17, 0.4, 10, (0, 0.2, 0), CONC2, edge=0.08)
    for x, z, rad, h in ((-5, 0, 1.7, 5.5), (0.3, -1, 1.2, 3.2), (5, 0.6, 1.45, 7.0)):
        m.cyl(rad * 1.25, rad * 1.25, 0.8, (x, 0, z), (0, 0, 0), CONC2, n=14)
        m.lathe([(rad, 0.8), (rad, h * 0.8), (rad * 1.08, h), (rad * 0.8, h - 0.4), (rad * 0.8, 1)], 14, (x, 0, z), (0.05, 0, 0.06), OILW, smooth=False)
    # The tall one lies across the slab
    m.cyl(1.7, 1.6, 13, (-4, 1.7, 3.4), (0.12, 0.25, -P2 + 0.06), OILW, n=14)
    m.lathe([(1.72, 4), (2.7, 4), (2.7, 4.2), (1.72, 4.2)], 14, (-4, 1.7, 3.4), (0.12, 0.25, -P2 + 0.06), OILG, smooth=False)
    m.cyl(1.2, 1.1, 8, (1, 1.3, -2.4), (-0.2, 0.5, -P2 + 0.1), OILW, n=12)
    for k in range(9):
        m.pipe([(-7 + k * 1.7, 0.4, 4.2 - k % 3), (-6 + k * 1.6, 1.4 + k % 4, 2.4 - k % 2)], 0.17, RUST, n=5)


def furnace_down(m):
    block(m, 14, 0.4, 9, (0, 0.2, 0), CONC2, edge=0.08)
    for x in (-5, -2.5, 0, 2.5, 5):
        for z in (-3.2, 3.2):
            block(m, 0.35, 2.4 + (x * z) % 3.1, 0.35, (x, 1.5, z), RUST, ((x + z) * 0.03, 0, x * 0.03), 0.02)
    block(m, 11, 2.2, 6.0, (0.3, 1.5, 0), 0x857D6D, (0.05, 0.03, 0.07), 0.2)
    block(m, 5, 0.3, 6.6, (-3.4, 3.6, 0.4), OILG, (0.12, 0.1, -0.42), 0.03)
    block(m, 5, 0.3, 6.6, (3.2, 3.2, -0.3), OILG, (-0.1, 0.2, 0.33), 0.03)
    m.lathe([(0.95, 0), (0.9, 4.2), (1.0, 5.0), (0.75, 4.4), (0.75, 0.4)], 14, (-2.4, 2.6, 0), (0.1, 0, 0.12), 0x8E8676, smooth=False)
    m.cyl(0.95, 0.85, 7.5, (2.0, 2.6, 0.5), (0.3, 0.6, -P2 + 0.35), 0x8E8676, n=14)


def platform_down(m):
    for x, z in ((-10, -7), (-10, 7), (10, -7), (10, 7)):
        m.cyl(1.05, 1.05, 20.5 if x < 0 else 16.5, (x, -12.4, z), (0, 0, 0), 0x8F8F86, n=12)
    for z in (-7, 7):
        m.pipe([(-10, 0.8, z), (-3, 5.6, z)], 0.34, 0x8F8F86, n=6)
        m.pipe([(10, 0.8, z), (4, 2.6, z)], 0.34, 0x8F8F86, n=6)
    # The deck has given way on one side
    m.move(0, 6.1, 0, 0.05, 0, -0.2)
    block(m, 27, 1.1, 20, (0, 0, 0), OILG, edge=0.1)
    block(m, 9, 3.6, 6.5, (-8, 2.2, -5.8), OILW, (0.05, 0, 0.06), 0.1)
    block(m, 9.4, 0.3, 6.9, (-7.4, 4.3, -5.2), OILG, (0.2, 0.1, -0.15), 0.03)
    for k in range(3):
        m.cyl(1.0, 1.0, 2.4 + k, (-9.4 + k * 2.5, 0.5, 5.6), (0.1 * k, 0, 0.1), OILW, n=10)
    m.cyl(4.6, 4.6, 0.35, (8.6, 1.4, 4.8), (0.16, 0, -0.2), 0x565B58, n=8)
    lattice(m, 0.5, 7, 2.1, 1.4, 3, 0.13, RED, WHITE, 4.5, -5.0)
    m.move(6, 7.5, -2, 0.3, 0.4, -1.25)
    lattice(m, 0, 8, 1.3, 0.7, 3, 0.13, RED, WHITE)
    m.move()


burnt("ref_columns_wreck", columns_down)
burnt("ref_furnace_wreck", furnace_down)
burnt("ref_sphere_wreck", lambda m: burst(m, 3.9, 0.8, 4.4, 20, 5))
burnt("oil_tank_wreck", lambda m: burst(m, 8.0, 1.2, 6.2, 30, 8))
burnt("platform_wreck", platform_down)

# ---------- your own camp ----------
CAMO = [0x5E6340, 0x4A5034, 0x77704A, 0x3C4230]


def netting(m, w, d, tall, seed):  # a camouflage net on poles, w by d, open below
    r = random.Random(seed)
    nx, nz = 12, 9
    def y(i, j):
        u, v = i / nx * 3, j / nz * 2
        peak = abs(math.cos(u * math.pi)) * abs(math.cos(v * math.pi))
        edge = min(i, nx - i, j, nz - j) == 0
        return tall * (0.72 + 0.28 * peak) - (0.7 if edge else 0) + r.uniform(-0.08, 0.08)
    P = [[(-w / 2 + w * i / nx + r.uniform(-0.12, 0.12), y(i, j), -d / 2 + d * j / nz + r.uniform(-0.12, 0.12)) for i in range(nx + 1)] for j in range(nz + 1)]
    for j in range(nz):
        for i in range(nx):
            if r.random() < 0.05:
                continue
            q = [P[j][i], P[j + 1][i], P[j + 1][i + 1], P[j][i + 1]]
            m.add(q + [(x, yy - 0.05, z) for x, yy, z in q], [[0, 1, 2, 3], [7, 6, 5, 4]], vary(CAMO[(i * 7 + j * 5 + r.randrange(3)) % 4], 0.12), "plain", False)
    for k in range(70):  # rags
        i, j = r.randrange(nx), r.randrange(nz)
        x, yy, z = P[j][i]
        block(m, r.uniform(0.3, 0.75), 0.05, r.uniform(0.2, 0.5), (x + r.uniform(0, w / nx), yy + 0.05, z + r.uniform(0, d / nz)), CAMO[k % 4], (r.uniform(-0.3, 0.3), r.uniform(0, 3), r.uniform(-0.3, 0.3)), 0.0)
    for i in range(4):
        for j in range(3):
            x, z = (i / 3 - 0.5) * (w - 0.3), (j / 2 - 0.5) * (d - 0.3)
            m.pipe([(x, 0, z), (x * 0.99, tall * 0.96 - (0.6 if i in (0, 3) or j in (0, 2) else 0), z * 0.99)], 0.05, WOOD, n=5)
            if i in (0, 3) and j != 1:
                m.pipe([(x * 0.99, tall * 0.7, z * 0.99), (x * 1.22, 0.02, z * 1.22)], 0.02, DARK, n=4)


m = Model("camo_net", 0.6, 1.6)  # 10 x 8, 3.6 m high
netting(m, 10, 8, 3.7, 4)

m = Model("big_tent", 0.6, 1.6)  # 11 m along x, 6 m deep, door towards +z
BIG, BIG2 = 0x6E7650, 0x596043
RIBS, PER = 5, 6
arc = [(3.1 - 0.12 * u, 1.55 * u) for u in (0, 0.13, 0.55, 1)] + [(2.98 * math.cos(a) ** 0.86, 1.55 + 1.95 * math.sin(a) ** 0.92) for a in (0.22, 0.45, 0.7, 0.95, 1.2, 1.4)]
arc = arc + [(0, 3.5)] + [(-z, y) for z, y in arc[::-1]]
rows = []
for k in range(RIBS * PER + 1):
    g = math.sin((k % PER) / PER * math.pi)  # slack between the ribs
    rows.append([(-5.5 + 11 * k / (RIBS * PER), max(0, y - 0.15 * g * (y / 3.5) ** 0.6) if y else 0, z * (1 - 0.035 * g * min(1, y))) for z, y in arc])
cloth(m, rows, BIG, range(0, RIBS * PER + 1, PER), seed=3)
for s in (-1, 1):
    e = s * 5.49
    end = [(e, y, z) for z, y in arc]
    m.add(end, [list(range(len(end)))], [mixc(lin(BIG2), lin(0xA98B60), 0.55 * max(0, 1 - y / 0.45)) for _, y, _ in end], "plain", False, solid=True)
    m.pipe([(s * 5.56, y + 0.02, z) for z, y in arc], 0.075, BIG2, n=6)  # the hem
    m.pipe([(s * 5.55, 0.0, 0), (s * 5.55, 3.4, 0)], 0.035, 0x454B33, n=4)
    peg(m, (s * 5.5, 3.4, 0), (s * 7.2, 0.05, 0.9))
    peg(m, (s * 5.5, 3.4, 0), (s * 7.2, 0.05, -0.9))
for k in range(1, RIBS):  # the ribs push up through the cloth
    m.pipe([(-5.5 + 11 * k / RIBS, y + 0.015, z * 1.004) for z, y in arc], 0.055, 0x4E5539, n=6)
for z in (-1.75, 1.75):  # a strap along the roof on each side
    m.pipe([(-5.5 + 11 * k / (RIBS * PER), rows[k][0][1] + 3.12 - 0.13 * math.sin((k % PER) / PER * math.pi), z) for k in range(RIBS * PER + 1)], 0.03, 0x4E5539, n=4)
for s in (-1, 1):
    for k in range(RIBS + 1):
        if s > 0 and k in (2, 3):
            continue
        x = -5.5 + 11 * k / RIBS
        peg(m, (x, 1.62, s * 2.97), (x * 1.04, 0.05, s * 4.45))
    for x in (-4.4, -2.2, 2.2, 4.4) if s > 0 else (-4.4, -2.2, 0, 2.2, 4.4):  # windows, their covers rolled up
        block(m, 1.15, 0.6, 0.06, (x, 1.12, s * 2.98), CHAR, (-0.08 * s, 0, 0), 0.02)
        m.pipe([(x - 0.72, 1.52, s * 3.02), (x + 0.72, 1.52, s * 3.02)], 0.1, BIG, n=7)
# The way in, under an awning
block(m, 1.5, 2.0, 0.12, (0, 1.0, 3.02), CHAR, (-0.03, 0, 0), 0.02)
for s in (-1, 1):
    m.pipe([(s * 0.7, 2.05, 3.1), (s * 0.88, 1.1, 3.16), (s * 0.84, 0.03, 3.18)], 0.11, BIG, n=6, ends=0.17)
    m.pipe([(s * 1.25, 0, 4.75), (s * 1.25, 2.08, 4.75)], 0.045, WOOD, n=6)
    peg(m, (s * 1.25, 2.05, 4.75), (s * 1.9, 0.05, 5.6))
cloth(m, [[(-1.4 + 2.8 * k / 6, 2.42 - 0.34 * u - 0.1 * math.sin(k / 6 * math.pi) * math.sin(u * math.pi * 0.8), 2.85 + 2.0 * u) for u in (0, 0.25, 0.5, 0.75, 1)] for k in range(7)], BIG, (0, 6), 0.05, 0.1, 9)
m.cyl(0.11, 0.11, 1.0, (3.3, 3.0, -1.2), (0, 0, 0), STEEL, "metal", 8)  # stove pipe
m.cyl(0.19, 0.03, 0.16, (3.3, 4.02, -1.2), (0, 0, 0), STEEL, "metal", 8)
block(m, 1.0, 0.03, 0.8, (-3.3, 3.02, 1.55), 0x5E6340, (0.62, 0.1, 0), 0.0)  # a patch
block(m, 1.2, 1.2, 0.08, (-5.56, 1.95, 0), WHITE, (0, P2, 0), 0.02)
for w, h in ((0.86, 0.24), (0.24, 0.86)):
    block(m, w, h, 0.1, (-5.6, 1.95, 0), RED, (0, P2, 0), 0.01)

m = Model("nest", 0.6, 0.9)  # a round sandbag post with a machine gun, the gun towards +z; a man stands at 0, -0.5
for k in range(4):
    for i in range(17 - k % 2):
        a = 0.5 + (i + 0.5 * (k % 2)) * (TAU - 1.0) / 16 + math.pi
        m.ball(0.42, (math.sin(a) * 2.15, 0.17 + k * 0.29, math.cos(a) * 2.15), [0xB49C72, 0xA58D66, 0xBBA57E][(i + k) % 3], n=8, sy=0.42, sz=0.62, rot=(0, a, 0))
for a in (0, 2.1, 4.2):
    m.pipe([(0, 1.3, 1.35), (math.sin(a) * 0.55, 0.05, 1.35 + math.cos(a) * 0.55)], 0.035, DARK, n=5)
block(m, 0.16, 0.2, 0.8, (0, 1.42, 1.3), DARK, edge=0.02)
m.cyl(0.035, 0.045, 1.1, (0, 1.45, 1.7), (P2, 0, 0), DARK, "metal", 7)
block(m, 0.3, 0.24, 0.2, (0.24, 1.36, 1.25), OLIVE, edge=0.02)
block(m, 0.6, 0.35, 0.35, (-1.0, 0.18, 0.6), OLIVE, (0, 0.4, 0))
block(m, 0.6, 0.35, 0.35, (1.1, 0.18, 0.1), OLIVE2, (0, -0.7, 0))

m = Model("hesco", 0.6, 1.0)  # 6 m of wire boxes filled with sand, along x
for k in range(5):
    block(m, 1.17, 1.45, 1.15, (-2.4 + k * 1.2, 0.72, 0), [0xA8895C, 0x9C7E54, 0xB09064][k % 3], (0, 0, 0), 0.09, much=0.08)
    m.ball(0.6, (-2.4 + k * 1.2, 1.4, 0), 0xB59668, n=8, sy=0.3)
    for y in (0.35, 0.8, 1.25):
        for z in (-0.6, 0.6):
            block(m, 1.18, 0.03, 0.02, (-2.4 + k * 1.2, y, z), STEEL, edge=0.0)

m = Model("ammo_rack", 0.55, 0.9)  # rockets and missiles on trestles, 5 m along x
for x in (-1.9, 1.9):
    for z in (-0.6, 0.6):
        m.pipe([(x, 0, z), (x, 1.0, z)], 0.06, OLIVE, n=5)
    block(m, 0.12, 0.12, 1.6, (x, 1.0, 0), OLIVE)
block(m, 4.4, 0.08, 0.14, (0, 0.95, -0.55), OLIVE2)
block(m, 4.4, 0.08, 0.14, (0, 0.95, 0.55), OLIVE2)
for i, x in enumerate((-1.6, -1.1, -0.6)):
    m.cyl(0.16, 0.16, 1.9, (x, 1.18, -0.95), (P2, 0, 0), WHITE, n=9)
    m.lathe([(0.16, 0), (0.09, 0.25), (0.001, 0.34)], 9, (x, 1.18, 0.95), (P2, 0, 0), RED)
for x in (0.2, 0.9, 1.6):
    m.cyl(0.27, 0.27, 1.7, (x, 1.28, -0.85), (P2, 0, 0), OLIVE2, n=12)
    m.cyl(0.24, 0.24, 0.03, (x, 1.28, 0.86), (P2, 0, 0), DARK, n=12)
for x, z, c in ((-3.0, 0.2, OLIVE), (-3.0, 1.3, WOOD), (3.1, -0.4, OLIVE2), (3.2, 0.8, OLIVE)):
    block(m, 1.1, 0.5, 0.7, (x, 0.25, z), c, (0, 0.2 * x, 0), 0.03)
block(m, 1.0, 0.45, 0.65, (-3.0, 0.72, 0.3), WOOD, (0, 0.3, 0), 0.03)

m = Model("fuel_bladder", 0.6, 1.2)  # two fuel cushions in a low bank, 9 x 6, with a pump
for x in (-2.2, 2.2):
    m.move(x, 0, 0)
    hull(m, [(2.1, 1.5, 0.05, 0.3, 0.12), (1.7, 1.9, 0.05, 0.75, 0.3), (0, 1.95, 0.05, 0.95, 0.35), (-1.7, 1.9, 0.05, 0.75, 0.3), (-2.1, 1.5, 0.05, 0.3, 0.12)], 0x4B4A3A if x < 0 else 0x55533F)
    m.move()
for i in range(16):
    for z in (-2.75, 2.75):
        m.ball(0.42, (-4.5 + i * 0.6, 0.16, z), [0xB49C72, 0xA58D66][i % 2], n=7, sy=0.45, sz=0.7)
for i in range(9):
    for x in (-4.7, 4.7):
        m.ball(0.42, (x, 0.16, -2.4 + i * 0.6), [0xB49C72, 0xBBA57E][i % 2], n=7, sy=0.45, sx=0.7)
m.pipe([(0, 0.4, 1.4), (0, 0.3, 3.2), (1.2, 0.1, 3.8), (3.4, 0.08, 4.0)], 0.07, DARK, n=6)
block(m, 1.0, 0.7, 0.6, (3.9, 0.45, 4.0), RED)
m.cyl(0.2, 0.2, 0.5, (3.9, 0.8, 4.0), (0, 0, 0), STEEL, "metal", 9)

m = Model("antenna", 0.5, 1.0)  # a radio post: a tall whip, a dish and a table with sets
m.pipe([(0, 0, 0), (0, 11.5, 0)], 0.07, STEEL, "metal", 6)
for y in (4, 7.5, 11):
    for k in range(4):
        m.pipe([(0, y, 0), (math.cos(k * P2 + 0.78) * 0.9, y - 0.1, math.sin(k * P2 + 0.78) * 0.9)], 0.025, STEEL, "metal", 4)
for k in range(3):
    a = k * TAU / 3 + 0.5
    m.pipe([(0, 9.5, 0), (math.cos(a) * 4, 0.02, math.sin(a) * 4)], 0.018, DARK, n=4)
m.lathe([(0.001, 0), (0.45, 0.08), (0.85, 0.3), (1.05, 0.55)], 16, (2.0, 1.7, 0.4), (0.9, 0.5, 0), 0xC9C4B2, open=True)
m.pipe([(2.0, 0, 0.4), (2.0, 1.7, 0.4)], 0.07, OLIVE, n=6)
block(m, 2.0, 0.08, 0.9, (-1.6, 0.85, 0.3), WOOD)
for x in (-2.4, -0.8):
    for z in (0, 0.6):
        block(m, 0.07, 0.85, 0.07, (x, 0.42, z), WOOD, edge=0.0)
for x, c in ((-2.2, OLIVE), (-1.6, OLIVE2), (-1.05, OLIVE)):
    block(m, 0.45, 0.4, 0.45, (x, 1.09, 0.25), c)
    block(m, 0.3, 0.12, 0.03, (x, 1.14, 0.49), 0x1C2A22, edge=0.0)

m = Model("generator", 0.55, 0.9)  # on a trailer
block(m, 2.6, 1.3, 1.4, (0, 1.15, 0), OLIVE, edge=0.06)
block(m, 1.5, 0.8, 0.05, (0.3, 1.2, 0.71), DARK, edge=0.01)
for k in range(6):
    block(m, 1.5, 0.05, 0.05, (0.3, 0.88 + k * 0.13, 0.74), OLIVE2, edge=0.0)
m.cyl(0.08, 0.08, 0.7, (-0.9, 1.8, 0.3), (0, 0, 0), RUST, "metal", 7)
block(m, 2.9, 0.12, 1.2, (0, 0.46, 0), DARK)
m.pipe([(1.4, 0.45, 0), (2.4, 0.4, 0)], 0.06, DARK, n=5)
for z in (-0.75, 0.75):
    m.cyl(0.4, 0.4, 0.2, (-0.1, 0.4, z - 0.1), (P2, 0, 0), CHAR, n=14)

m = Model("windsock", 0.4, 0.7)  # blows towards +x
m.pipe([(0, 0, 0), (0, 6, 0)], 0.06, WHITE, n=6)
for k in range(5):
    m.lathe([(0.36 - k * 0.05, 0), (0.31 - k * 0.05, 0.5)], 10, (0.15 + k * 0.5, 5.7 - k * k * 0.03, 0), (0, 0, -P2 - 0.05 * k), RED if k % 2 == 0 else WHITE, open=True)

m = Model("jeep", 0.55, 0.8)  # open, nose towards +z
block(m, 1.7, 0.55, 3.7, (0, 0.8, 0), OLIVE, edge=0.08)
block(m, 1.6, 0.35, 1.1, (0, 1.15, 1.2), OLIVE, edge=0.08)
block(m, 1.45, 0.5, 1.7, (0, 1.02, -0.5), CHAR, edge=0.03)
block(m, 1.6, 0.6, 0.06, (0, 1.6, 0.6), GLASS, (0.25, 0, 0), 0.02, "glass")
for x in (-0.4, 0.4):
    block(m, 0.55, 0.2, 0.5, (x, 1.2, -0.1), 0x7A7352)
    block(m, 0.55, 0.6, 0.14, (x, 1.5, -0.4), 0x7A7352, (-0.15, 0, 0))
    m.cyl(0.13, 0.13, 0.05, (x * 1.4, 1.0, 1.85), (P2, 0, 0), WHITE, n=9)
m.pipe([(0, 1.2, -1.2), (0, 2.1, -1.2)], 0.06, DARK, n=6)
block(m, 0.16, 0.2, 0.7, (0, 2.2, -1.0), DARK, edge=0.02)
m.cyl(0.03, 0.04, 1.1, (0, 2.24, -0.7), (P2, 0, 0), DARK, "metal", 6)
m.pipe([(-0.7, 1.2, -1.75), (-0.7, 3.4, -1.9)], 0.015, DARK, n=4)
for x in (-0.85, 0.85):
    for z in (-1.15, 1.2):
        m.cyl(0.42, 0.42, 0.28, (x - 0.14, 0.42, z), (0, 0, -P2), CHAR, n=14)
        m.cyl(0.2, 0.2, 0.3, (x - 0.15, 0.42, z), (0, 0, -P2), OLIVE2, n=10)

m = Model("camp_truck", 0.65, 1.0)
lorry(m, 0x5C6442)

m = Model("aa_base", 0.55, 0.9)  # the launcher at your base: a trailer on legs
m.cyl(0.75, 0.6, 0.7, (0, 0.6, 0), (0, 0, 0), OLIVE2, n=14)
block(m, 2.0, 0.25, 3.2, (0, 0.6, 0), OLIVE)
for sx in (-1, 1):
    for sz in (-1, 1):
        m.pipe([(sx * 0.8, 0.65, sz * 1.2), (sx * 2.0, 0.55, sz * 2.0), (sx * 2.1, 0.05, sz * 2.1)], 0.09, OLIVE2, n=6)
        m.cyl(0.32, 0.32, 0.08, (sx * 2.1, 0, sz * 2.1), (0, 0, 0), DARK, n=10)
m = Model("aa_top", 0.5, 0.9)  # at (0, 1.3, 0), turns; the tubes look up towards +z
block(m, 1.4, 0.25, 1.4, (0, 0.12, 0), OLIVE)
for s in (-1, 1):
    block(m, 0.18, 1.5, 0.8, (s * 0.75, 0.85, -0.1), OLIVE2)
    for y in (0, 0.62):
        c, sn = math.cos(0.6), math.sin(0.6)
        x0, y0, z0 = s * 0.34, 1.35 + y * c, -0.1 - y * sn
        block(m, 0.56, 0.52, 3.3, (x0, y0, z0), OLIVE, (-0.6, 0, 0), 0.04)
        block(m, 0.42, 0.38, 0.04, (x0, y0 + sn * 1.66, z0 + c * 1.66), 0xD8D2C2, (-0.6, 0, 0), 0.01)
block(m, 0.5, 0.5, 0.5, (0, 0.55, -0.9), DARK)

m = Model("guard", 0.4, 0.4)
trooper(m, 0x5F6B47, 0x4A5538)
m = Model("guard_leg", 0.3, 0.3)
m.pipe([(0, 0.02, 0), (0, -0.42, 0.03), (0, -0.8, 0)], 0.09, 0x4A5038, n=6, ends=0.07)
block(m, 0.13, 0.1, 0.28, (0, -0.85, 0.05), DARK, edge=0.02)

m = Model("camp_man", 0.4, 0.4)  # off duty: no arms, those are parts of their own. Rifle on his back
trooper(m, 0x5F6B47, 0x4A5538, False, False)
m.pipe([(-0.22, 0.02, -0.33), (0.2, 0.62, -0.31)], 0.032, DARK, n=5)
m.pipe([(-0.2, 0.05, -0.3), (0.2, 0.5, 0.17)], 0.018, OLIVE2, n=4)
m = Model("camp_arm", 0.3, 0.3)  # hangs from the shoulder, a little bent
m.pipe([(0, 0, 0), (0.02, -0.29, -0.02), (0, -0.55, 0.1)], 0.062, 0x5F6B47, n=6)
m.ball(0.06, (0, -0.58, 0.12), 0x8A6446, n=6)
m = Model("camp_arm_bent", 0.3, 0.3)  # forearm up in front
m.pipe([(0, 0, 0), (0.03, -0.29, 0.0), (-0.04, -0.14, 0.27)], 0.062, 0x5F6B47, n=6)
m.ball(0.06, (-0.05, -0.12, 0.3), 0x8A6446, n=6)

# ---------- the desert's own people and animals ----------
GOATHAIR, GOATHAIR2, CREAM, CAMEL, CAMEL2 = 0x17130F, 0x241D19, 0xCDBB95, 0xB98E5C, 0x8F6A42
m = Model("nomad_tent", 0.6, 1.4)  # black goat hair, 10.4 m along x, open towards +z
POLES = (-4.6, -2.3, 0, 2.3, 4.6)
xs = [-5.2 + 10.4 * k / 24 for k in range(25)]
def ridge(x):  # held up by a pole every 2.3 m, slack in between
    d = min(abs(x - p) for p in POLES) / 1.15
    return 2.25 - 0.32 * d ** 1.5 - 0.05 * abs(x)
for side, out in ((1, 2.5), (-1, 2.3)):
    rows = []
    for x in xs:
        top = ridge(x)
        low = (1.55 if side > 0 else 0.95) - (2.25 - top) * 0.5
        rows.append([(x * (1 + 0.03 * u), top + (low - top) * u - 0.16 * math.sin(math.pi * u), side * out * u) for u in (0, 0.2, 0.4, 0.6, 0.8, 1)])
    cloth(m, rows, GOATHAIR, (1, 7, 12, 17, 23), 0.04, 0.16, 11 + side)
# Woven stripes along the back wall, and the ends let down
cloth(m, [[(x, y, -2.3 - 0.1 * (1 - y)) for y in (0.95, 0.72, 0.5, 0.25, 0.0)] for x in xs], GOATHAIR2, (1, 7, 12, 17, 23), seed=21)
for y, c in ((0.62, 0x9A3B2A), (0.5, CREAM), (0.38, 0x9A3B2A)):
    m.add([(-5.2, y - 0.045, -2.46), (5.2, y - 0.045, -2.46), (5.2, y + 0.045, -2.44), (-5.2, y + 0.045, -2.44)], [[0, 1, 2, 3], [3, 2, 1, 0]], lin(c))
for s in (-1, 1):
    m.add([(s * 5.25, 0, -2.35), (s * 5.25, 0, 0.9), (s * 5.2, 1.45, 0.9), (s * 5.2, 1.9, 0), (s * 5.2, 0.95, -2.3)], [[0, 1, 2, 3, 4], [4, 3, 2, 1, 0]], lin(GOATHAIR2))
for x in POLES:
    m.pipe([(x, 0, 0), (x, ridge(x) + 0.12, 0)], 0.05, WOOD, n=5)
    m.pipe([(x, 0, 2.5), (x, 1.5, 2.45)], 0.045, WOOD, n=5)
    peg(m, (x, 1.5, 2.5), (x * 1.08, 0.05, 5.0))
    peg(m, (x, 0.95, -2.35), (x * 1.08, 0.05, -4.5))
# What lies about inside: rugs, cushions, a chest, pots
for x, c in ((-3.2, 0x8E2F25), (-0.4, 0x6E2A3A), (2.8, 0x94502A)):
    block(m, 2.3, 0.04, 2.7, (x, 0.03, 0.5), c, edge=0.0)
    for z in (-0.6, 1.6):
        block(m, 2.1, 0.045, 0.14, (x, 0.035, z), CREAM, edge=0.0)
for k in range(7):
    block(m, 0.62, 0.24, 0.42, (-4.4 + k * 1.25, 0.16, -1.9), (0x9A3B2A, CREAM, 0x3E5A5A, 0xB07A2E)[k % 4], (0, 0.1 * (k % 3 - 1), 0), 0.06)
block(m, 1.1, 0.6, 0.6, (4.4, 0.3, -1.3), WOOD, edge=0.03)
m.lathe([(0.1, 0), (0.24, 0.16), (0.2, 0.42), (0.09, 0.5), (0.13, 0.6)], 9, (4.3, 0, 0.6), col=0x8A5A3C)

m = Model("campfire", 0.5, 0.8)
for k in range(9):
    a = k / 9 * TAU
    m.rock(0.2, 90 + k, (math.cos(a) * 0.72, 0.07, math.sin(a) * 0.72), 0.7, 0x6E6258, 1, 0.4)
m.cyl(0.6, 0.6, 0.03, (0, 0.01, 0), (0, 0, 0), CHAR, n=10)
for k in range(5):
    a = k * 1.256
    m.pipe([(math.cos(a) * 0.55, 0.06, math.sin(a) * 0.55), (0, 0.3, 0)], 0.055, CHAR if k % 2 else 0x5A4030, n=5)
m.lathe([(0.08, 0), (0.17, 0.05), (0.15, 0.22), (0.07, 0.3), (0.03, 0.34)], 8, (0.95, 0.0, 0.45), col=0x8C8478, mat="metal")  # the coffee pot

m = Model("rug", 0.2, 0.4)
block(m, 2.4, 0.04, 3.6, (0, 0.03, 0), 0x8E2F25, edge=0.0)
for w, d, c in ((2.1, 3.3, CREAM), (1.95, 3.15, 0x5E2430), (0.9, 1.9, 0xB07A2E), (0.75, 1.7, 0x8E2F25)):
    block(m, w, 0.045 + (2.4 - w) * 0.006, d, (0, 0.03, 0), c, edge=0.0)

def robe(m, col, cloth_, band):  # hips at y = 0, like the troopers; the robe hides most of the legs
    m.lathe([(0.3, -0.72), (0.27, -0.4), (0.21, 0.0), (0.22, 0.3), (0.2, 0.5), (0.08, 0.6)], 10, (0, 0, 0), col=col, sz=0.78)
    m.ball(0.115, (0, 0.72, 0.03), 0x8A6446, n=8, sy=1.15)
    m.lathe([(0.25, 0.44), (0.2, 0.6), (0.165, 0.76), (0.13, 0.88), (0.001, 0.93)], 10, (0, 0, -0.045), col=cloth_, sz=0.95)
    m.lathe([(0.168, 0.81), (0.15, 0.85)], 10, (0, 0, -0.04), col=band)
for k, (c, h, b) in enumerate(((0xD9CFB8, 0xE4DCCB, 0x1E1B19), (0x5A4634, 0xA8392B, 0x1E1B19), (0x26303E, 0x1E222B, 0x26303E))):
    m = Model("nomad_%d" % k, 0.4, 0.4)
    robe(m, c, h, b)
    m = Model("nomad_arm_%d" % k, 0.3, 0.3)  # hangs from the shoulder
    m.pipe([(0, 0, 0), (0.02, -0.29, -0.01), (0, -0.53, 0.07)], 0.07, c, n=6, ends=0.085)
    m.ball(0.055, (0, -0.58, 0.09), 0x8A6446, n=6)
m = Model("nomad_leg", 0.3, 0.3)
m.pipe([(0, -0.3, 0), (0, -0.8, 0)], 0.055, 0x8A6446, n=5)
block(m, 0.1, 0.06, 0.25, (0, -0.85, 0.05), 0x5A3F2A, edge=0.02)

def trunk(m, rings, col, belly):
    """Round sections along z: (z, middle height, half width, half height). Paler underneath."""
    v, c, f, n = [], [], [], 12
    for z, y, w, h in rings:
        for i in range(n):
            a = i / n * TAU
            v.append((math.cos(a) * w, y + math.sin(a) * h, z))
            c.append(mixc(lin(col), lin(belly), 0.5 - 0.6 * math.sin(a)))
    for k in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            f.append([k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i])
    f += [list(range(n))[::-1], [(len(rings) - 1) * n + i for i in range(n)]]
    m.add(v, f, c, "plain", True, solid=True)
# One hump, back at 1.85 m. Looks along +z. Legs and neck are parts of their own
BODY = [(-1.02, 1.5, 0.05, 0.08), (-0.95, 1.5, 0.2, 0.25), (-0.72, 1.48, 0.31, 0.36), (-0.4, 1.5, 0.37, 0.42), (-0.05, 1.5, 0.41, 0.46), (0.35, 1.46, 0.4, 0.46), (0.68, 1.42, 0.32, 0.42), (0.9, 1.44, 0.2, 0.3), (0.98, 1.46, 0.08, 0.14)]
def camel(m, drop=0.0):
    m.move(0, -drop, 0)
    trunk(m, BODY, CAMEL, 0xC9A674)
    m.ball(0.42, (0, 1.9, -0.08), CAMEL2, n=12, sy=0.92, sx=0.62, sz=1.12)
    m.pipe([(0, 1.56, -0.98), (0, 1.3, -1.1), (0.02, 1.0, -1.08)], 0.035, CAMEL2, n=5, ends=0.05)
    m.move()
def neck(m, pts, head, tilt):
    m.pipe(pts, 0.19, CAMEL, n=9, ends=0.105)
    m.move(*head, rx=tilt)
    trunk(m, [(-0.16, 0.04, 0.05, 0.06), (-0.1, 0.03, 0.115, 0.125), (0.08, 0.0, 0.11, 0.12), (0.26, -0.05, 0.075, 0.08), (0.4, -0.075, 0.07, 0.07), (0.45, -0.08, 0.03, 0.035)], CAMEL, 0xC9A674)
    for s in (-1, 1):
        m.ball(0.022, (s * 0.1, 0.05, 0.08), DARK, n=5)
        m.pipe([(s * 0.08, 0.12, -0.08), (s * 0.12, 0.2, -0.11)], 0.03, CAMEL2, n=4, ends=0.01)
    m.move()
m = Model("camel", 0.45, 0.9)
camel(m)
m = Model("camel_neck", 0.35, 0.5)  # turns at the shoulder
neck(m, [(0, -0.08, -0.12), (0, -0.14, 0.24), (0, 0.06, 0.55), (0, 0.42, 0.68), (0, 0.74, 0.7)], (0, 0.82, 0.76), 0.15)
m = Model("camel_leg", 0.35, 0.5)  # hangs from the hip, 1.4 m
m.pipe([(0, 0.05, 0), (0, -0.3, 0.03), (0, -0.64, 0.0), (0, -0.72, 0.0)], 0.15, CAMEL, n=7, ends=0.072)
m.ball(0.083, (0, -0.68, 0.01), CAMEL2, n=7)
m.pipe([(0, -0.68, 0), (0, -1.02, -0.02), (0, -1.32, 0)], 0.055, CAMEL, n=6, ends=0.05)
m.ball(0.12, (0, -1.35, 0.04), CAMEL2, n=8, sy=0.45, sz=1.25)
m = Model("camel_rest", 0.5, 0.9, ground=True)  # lying down, legs folded under it
camel(m, 0.98)
m.move(0, 0.48, 0.86)
m.pipe([(0, -0.08, -0.12), (0, -0.14, 0.24), (0, 0.06, 0.55), (0, 0.42, 0.68), (0, 0.74, 0.7)], 0.19, CAMEL, n=9, ends=0.105)
neck(m, [(0, 0.35, 1.5), (0, 0.6, 1.56), (0, 1.22, 1.56)], (0, 1.3, 1.62), 0.1)
for s in (-1, 1):
    m.pipe([(s * 0.24, 0.4, 0.55), (s * 0.3, 0.12, 0.98), (s * 0.28, 0.07, 0.35)], 0.11, CAMEL, n=6, ends=0.06)
    m.pipe([(s * 0.3, 0.42, -0.6), (s * 0.42, 0.14, -0.05), (s * 0.4, 0.07, -0.7)], 0.13, CAMEL, n=6, ends=0.06)
m = Model("camel_pack", 0.5, 0.6)  # the load of a caravan camel, placed like the camel itself
block(m, 0.95, 0.05, 1.3, (0, 1.99, -0.05), 0x8E2F25, edge=0.0)
for s in (-1, 1):
    block(m, 0.05, 0.75, 1.3, (s * 0.47, 1.64, -0.05), 0x8E2F25, (0, 0, s * 0.06), 0.0)
    block(m, 0.05, 0.1, 1.32, (s * 0.5, 1.36, -0.05), CREAM, (0, 0, s * 0.06), 0.0)
    for z in (-0.4, 0.28):
        m.ball(0.3, (s * 0.72, 1.62, z), (CREAM, 0xA98B60)[z > 0], n=9, sy=1.15, sx=0.7)
m.pipe([(-0.5, 2.3, -0.12), (0.5, 2.3, -0.12)], 0.17, 0x7A3428, n=8)

for k, (c, c2) in enumerate(((0x2A2522, 0x3A332E), (0xCFC4AE, 0x8A6A48))):
    m = Model("goat_%d" % k, 0.45, 0.5)
    trunk(m, [(-0.46, 0.62, 0.06, 0.08), (-0.38, 0.6, 0.16, 0.18), (0, 0.58, 0.19, 0.21), (0.3, 0.6, 0.16, 0.19), (0.42, 0.64, 0.08, 0.1)], c, c2)
    down = k == 1  # one grazes
    m.pipe([(0, 0.66, 0.34), (0, 0.5 if down else 0.84, 0.55)], 0.085, c, n=6, ends=0.06)
    trunk(m, [(0.5, 0.42 if down else 0.9, 0.05, 0.06), (0.58, 0.36 if down else 0.9, 0.07, 0.075), (0.76, 0.2 if down else 0.83, 0.035, 0.04)], c, c2)
    for s in (-1, 1):
        y = 0.45 if down else 0.97
        m.pipe([(s * 0.03, y, 0.55), (s * 0.06, y + 0.12, 0.46), (s * 0.09, y + 0.12, 0.36)], 0.02, 0x6B5A48, n=4, ends=0.008)
        for z in (-0.32, 0.28):
            m.pipe([(s * 0.1, 0.5, z), (s * 0.1, 0.0, z)], 0.045, c, n=5, ends=0.028)

MUDB = 0xB08A5E
m = Model("well", 0.6, 1.0, ground=True)
for lay in range(3):
    for k in range(12):
        a = (k + lay * 0.5) / 12 * TAU
        block(m, 0.5, 0.27, 0.34, (math.cos(a) * 0.95, 0.13 + lay * 0.26, math.sin(a) * 0.95), 0xA08A68, (0, -a + P2, 0), 0.05, much=0.18)
m.cyl(0.8, 0.8, 0.05, (0, 0.3, 0), (0, 0, 0), 0x12181A, n=12)
for s in (-1, 1):
    m.pipe([(s * 1.05, 0, 0), (s * 0.85, 2.1, 0)], 0.07, WOOD, n=5)
m.pipe([(-1.0, 2.05, 0), (1.0, 2.05, 0)], 0.06, WOOD, n=5)
m.pipe([(0.1, 2.05, 0), (0.1, 0.9, 0)], 0.018, CREAM, n=4)
m.cyl(0.11, 0.15, 0.28, (0.1, 0.65, 0), (0, 0, 0), 0x5A4030, n=8)
block(m, 2.3, 0.34, 0.6, (0.3, 0.17, 1.9), 0x9A8462, edge=0.05)  # a trough
block(m, 2.0, 0.02, 0.36, (0.3, 0.345, 1.9), 0x24383A, edge=0.0, mat="glass")

m = Model("tomb", 0.6, 1.4, ground=True)  # a holy man's tomb: a white dome on a cube
LIMEW = 0xE2D9C6
block(m, 4.6, 2.7, 4.6, (0, 1.35, 0), LIMEW, edge=0.08, much=0.03)
block(m, 5.2, 0.35, 5.2, (0, 0.17, 0), 0xC4B596, edge=0.06)
m.lathe([(1.95, 2.65), (1.95, 3.0), (1.85, 3.5), (1.55, 4.05), (1.0, 4.5), (0.35, 4.74), (0.001, 4.78)], 18, col=LIMEW)
m.pipe([(0, 4.7, 0), (0, 5.35, 0)], 0.04, 0xB07A2E, "metal", n=5)
for x in (-2.15, 2.15):
    for z in (-2.15, 2.15):
        m.lathe([(0.2, 2.7), (0.2, 2.95), (0.001, 3.25)], 7, (x, 0, z), col=LIMEW)
m.add([(-0.5, 0.35, 2.32), (0.5, 0.35, 2.32), (0.5, 1.5, 2.32), (0, 1.95, 2.32), (-0.5, 1.5, 2.32)], [[0, 1, 2, 3, 4]], lin(0x2E4A48))

m = Model("old_truck", 0.6, 1.2, ground=True)  # down to its axles in sand
m.move(0, -0.55, 0, -0.13, 0, 0.12)
hull(m, [(3.0, 0.9, 0.5, 1.35, 0.2), (1.7, 0.98, 0.5, 1.5, 0.15), (1.6, 0.98, 0.5, 2.3, 0.15), (0.6, 0.98, 0.5, 2.35, 0.15), (0.5, 0.98, 0.5, 1.2, 0.1)], RUST)
block(m, 1.6, 0.55, 0.08, (0, 1.9, 1.68), CHAR)
for s in (-1, 1):
    block(m, 0.06, 0.5, 0.75, (s * 0.99, 1.85, 1.1), CHAR, edge=0.0)
    for z in (2.3, -1.6, -2.7):
        m.cyl(0.5, 0.5, 0.28, (s * 1.0, 0.5, z), (0, 0, s * P2), 0x3A2E26, n=12)
block(m, 2.1, 0.14, 4.2, (0, 1.0, -1.7), 0x6A3E28)
for s in (-1, 1):
    block(m, 0.07, 0.5, 4.2, (s * 1.03, 1.3, -1.7), RUST, edge=0.01)
for k in range(4):
    m.pipe([(-1.03, 1.1, -3.5 + k * 1.2), (-1.0, 2.5, -3.5 + k * 1.2), (0, 2.85, -3.5 + k * 1.2), (1.0, 2.5, -3.5 + k * 1.2), (1.03, 1.1, -3.5 + k * 1.2)], 0.035, RUST, n=4)
m.move()
m.ball(2.6, (0.7, -0.75, -2.0), 0xC79A62, n=16, sy=0.5, sx=0.9, sz=1.25)
m.ball(1.7, (-1.3, -0.55, 2.2), 0xC79A62, n=14, sy=0.5, sz=1.3)

# ---------- shadows, export ----------
total = 0
for k, m in Model.all.items():
    m.darken([m.tree()])
obs = {k: m.make() for k, m in Model.all.items()}
for k, ob in obs.items():
    ob.data.calc_loop_triangles()
    n = len(ob.data.loop_triangles)
    total += n
    print("MODEL %-14s %6d triangles" % (k, n))
print("TOTAL %d" % total)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "models.glb"), export_format="GLB", export_image_format="NONE", export_vertex_color="ACTIVE", export_yup=True, export_animations=False)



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
            if doc["materials"][p["material"]]["name"] == "wood":
                uv = read(a["TEXCOORD_0"])
                new["TEXCOORD_0"] = write(np.round((uv - np.floor(uv.min(0))) / 32 * 65535).astype("<u2"), 5123, "VEC2", True, 34962)
            if doc["materials"][p["material"]]["name"] == "leaf":
                new["TEXCOORD_0"] = write(np.round(np.clip(read(a["TEXCOORD_0"]), 0, 1) * 65535).astype("<u2"), 5123, "VEC2", True, 34962)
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

if PREVIEW:
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 1500, 900
    sc.view_settings.view_transform = "AgX"
    sc.world = bpy.data.worlds.new("w")
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes.get("Background") or sc.world.node_tree.nodes.new("ShaderNodeBackground")
    bg.inputs[0].default_value, bg.inputs[1].default_value = (0.55, 0.66, 0.85, 1), 0.7
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.color = 4.5, (1, 0.85, 0.65)
    sun.rotation_euler = (0.8, 0, -0.8)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    fl = bpy.data.objects.new("floor", bpy.data.meshes.new("floor"))
    fl.data.from_pydata([(-90, -90, 0), (90, -90, 0), (90, 90, 0), (-90, 90, 0)], [], [(0, 1, 2, 3)])
    for ob in (sun, cam, fl):
        sc.collection.objects.link(ob)
    sc.camera = cam

    def shoot(name, show, eye, look, fov=30):
        copies = []
        for ob in obs.values():
            ob.hide_render = True
        for k, x, y, z in show:
            c = obs[k].copy()
            c.hide_render = False
            c.location = (x, -z, y)
            sc.collection.objects.link(c)
            copies.append(c)
        cam.location = (eye[0], -eye[2], eye[1])
        cam.rotation_euler = (Vector((look[0], -look[2], look[1])) - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam.data.angle = math.radians(fov)
        sc.render.filepath = os.path.join(OUT, "view_%s.png" % name)
        bpy.ops.render.render(write_still=True)
        for c in copies:
            bpy.data.objects.remove(c)

    shoot("heli", [("heli", 0, 1.6, 0), ("rotor", 0, 4.1, 0), ("tail_rotor", 0.45, 3.9, -8.5), ("chin_gun", 0, 0.6, 3.9)], (13, 11, 15), (0, 1.6, -1), 42)
    shoot("vehicles", [("tank", -9, 0, 0), ("tank_top", -9, 1.42, 0.1), ("pickup", -3, 0, 0), ("pickup_gun", -3, 1.95, -1.5), ("lorry", 2, 0, 0), ("sam", 9, 0, 0), ("sam_top", 9, 1.25, 0), ("sam_rail", 9, 2.45, 0), ("sam_missile", 9.6, 2.85, 0.8), ("sam_missile", 8.4, 2.85, 0.8), ("tank_wreck", -9, 0, -9), ("pickup_wreck", -3, 0, -9), ("lorry_wreck", 2, 0, -9), ("sam_wreck", 9, 0, -9), ("flak", 15, 0, 0), ("flak_top", 15, 0.3, 0), ("flak_barrels", 15, 1.45, 0), ("flak_wreck", 15, 0, -9)], (12, 19, 24), (3, 0, -4), 48)
    shoot("base", [("radar", -20, 0, 0), ("radar_dish", -20, 6.1, 0), ("command", -4, 0, 0), ("barracks", 14, 0, 0), ("fuel_tank", 26, 0, 0), ("fuel_wreck", 26, 0, 10), ("rubble", 12, 0, 12), ("tower", -12, 0, 13), ("tent", -3, 0, 14), ("crates", 4, 0, 14), ("barrels", 4, 0, 9), ("sandbags", -20, 0, 13), ("wall", -27, 0, 12), ("gate", 2, 0, 24), ("pole", -29, 0, 3)], (6, 38, 56), (0, 2, 5), 46)
    shoot("lamp", [("lamp_post", 0, 0, 0), ("lamp_post", 6, 0, 0), ("lorry", -6, 0, 0), ("trooper", 2, 0.9, 1), ("heli_bare", 12, 2, 0)], (6, 7, 19), (3, 3, 0), 60)
    shoot("pipes", [("pipe_mouth", -20, 1.25, 0), ("pipeline", -16, 1.25, 0), ("pipe_stand", -12, 1.25, 0), ("pipeline", -8, 1.25, 0), ("pipe_y_a", -4, 1.25, 0), ("pipeline", 0, 1.25, 0), ("pipe_stand", 4, 1.25, 0), ("pipe_span", 10, 6.45, -6), ("pipe_tower", 6, 0, -6), ("pipe_tower", 14, 0, -6), ("pipeline", 18, 6.45, -6), ("lorry", 10, 0, -6), ("pipe_y_b", 14, 1.25, 4)], (2, 15, 26), (-1, 2, -2), 56)
    C = [("big_tent", -14, 0, -10), ("tent", -3, 0, -11), ("camo_net", 8, 0, -9), ("ammo_rack", 8, 0, -9), ("antenna", 17, 0, -11), ("generator", -20, 0, -2), ("fuel_bladder", -11, 0, 1), ("nest", 0, 0, 1), ("guard", 0, 0.9, 0.6), ("guard_leg", -0.1, 0.9, 0.6), ("guard_leg", 0.1, 0.9, 0.6), ("aa_base", 7, 0, 2), ("aa_top", 7, 1.3, 2), ("jeep", 13, 0, 1), ("camp_truck", 18, 0, 0), ("windsock", 23, 0, -6), ("hesco", -6, 0, 9), ("hesco", 0, 0, 9), ("hesco", 6, 0, 9), ("camo_net", 24, 0, 4)]
    shoot("camp", C, (2, 22, 34), (1, 0, -3), 54)
    shoot("small", [("trooper", -4, 0.9, 0), ("trooper_leg", -4.1, 0.9, 0), ("trooper_leg", -3.9, 0.9, 0), ("aircrew", -2.5, 0.9, 0), ("aircrew_leg", -2.6, 0.9, 0), ("aircrew_leg", -2.4, 0.9, 0), ("rock_0", 0, 0, 0), ("rock_1", 3, 0, 0), ("rock_2", 6, 0, 0), ("rock_3", 9, 0, 0), ("bush_0", -6, 0, 0), ("bush_1", -8, 0, 0), ("palm_0", -8, 0, -6), ("palm_1", -1, 0, -6), ("palm_2", 5, 0, -6), ("downed", 14, 0, -4), ("hook", -5, 1, 2), ("rocket", -7, 1, 2)], (2, 11, 21), (2, 2, -2), 48)
    shoot("town", [("house_0", -22, 0, 0), ("house_1", -9, 0, 0), ("house_2", 5, 0, 0), ("house_3", 18, 0, 0), ("stall", -20, 0, 10), ("yard_wall", -13, 0, 10), ("water_tower", -6, 0, 12), ("car", 1, 0, 10), ("ruin", 20, 0, 22), ("barrier", 6, 0, 12)], (4, 26, 50), (0, 0, 6), 50)
    shoot("coast", [("warehouse", -24, 0, 0), ("containers", -10, 0, 2), ("crane", 4, 0, 0), ("mast", 16, 0, 0), ("power", 30, 0, 0), ("lighthouse", 44, 0, 0), ("shipwreck", -26, 0, 26), ("boat", -8, 0, 14), ("pier", 0, 1, 18), ("quay", 14, 0.5, 18)], (10, 38, 72), (8, 0, 6), 54)
    shoot("network", [("hind", -9, 2, 0), ("rotor", -9, 4.75, 0.3), ("hind_wreck", -9, 1, -16), ("tanker", 2, 0, 2), ("lorry", 8, 0, 2), ("bridge_down", 14, 6, -20)], (8, 26, 36), (2, 0, -8), 52)
    H = [("heli_bare", -8, 1.6, 0), ("rotor", -8, 4.1, 0)] + [(u, -8, 1.6, 0) for u in ("up_armor_1", "up_armor_2", "up_engine", "up_flares", "up_sensors")]
    H += [(s, -8 + x, 1.35, 0.3) for s, x in (("slot_rockets", -1.55), ("slot_air", -2.55), ("slot_missiles", 1.55), ("slot_fuel", 2.6))]
    shoot("load", H + [("slot_cabin", 0, 1.6, 2), ("slot_rockets", 1.5, 1.6, 2), ("slot_missiles", 3, 1.6, 2), ("slot_air", 4.5, 1.6, 2), ("slot_fuel", 6, 1.6, 2), ("crate_codes", 0, 0, -3), ("crate_cache", 3, 0, -3), ("crate_fuel", 6, 0, -3), ("crate_ammo", 9, 0, -3), ("cage", 4, 0, -11), ("staff", 11, 0, 1), ("cage_wreck", 15, 0, -11)], (3, 13, 17), (1.5, 0.5, -3), 58)
    S = [("warship", 0, 0.1, 0), ("ship_gun", 0, 5.2, 27), ("ship_gun_top", 0, 5.2, 27), ("ship_gun_barrel", 0, 6.9, 27), ("ship_radar", 0, 18.9, 6), ("ship_stack", 0, 7.5, -5.5), ("ship_stack", 0, 7.5, -15), ("ship_hatch_open", 0, 4.7, 19.5)]
    S += [(q, 0, 11.4 + (1.4 if "barrels" in q else 0), 10) for q in ()] + [("ship_aa", 0, 8.9, -24), ("ship_aa_top", 0, 8.9, -24), ("ship_aa_barrels", 0, 10.3, -24), ("ship_sam", 0, 8.4, 1), ("ship_sam_top", 0, 10.4, 1)]
    S += [("ship_aa", -14, 0, 20), ("ship_aa_top", -14, 0, 20), ("ship_aa_barrels", -14, 1.4, 20), ("ship_wreck", -14, 0, 12), ("ship_stack_wreck", -14, 0, 4), ("ship_hatch", -14, 0, -8), ("heli", 20, 14, 20), ("rotor", 20, 16.5, 20)]
    T = [("train_loco", 0, 0, 26), ("train_flat", 0, 0, 9), ("ship_gun", 0, 1.7, 9), ("ship_gun_top", 0, 1.7, 9), ("ship_gun_barrel", 0, 3.4, 9), ("train_tank", 0, 0, -8), ("train_flat", 0, 0, -25), ("ship_aa", 0, 1.7, -25), ("ship_aa_top", 0, 1.7, -25), ("ship_aa_barrels", 0, 3.1, -25), ("train_coach", 12, 0, 20), ("train_wreck", 12, 0, 0), ("boulders", 22, 0, 6), ("rail_cut", 12, 0, -16)]
    shoot("train", T, (44, 32, 34), (4, 1, 0), 52)
    shoot("ship", S, (52, 46, 50), (0, 4, 2), 58)
    G = [("gunboat", -26, 0, 4), ("ship_aa", -26, 1.9, 9.2), ("ship_aa_top", -26, 1.9, 9.2), ("ship_aa_barrels", -26, 3.3, 9.2), ("gunboat_wreck", -26, 0, -20), ("skiff", -14, 0, 6), ("hospital_boat", 0, 0, 2), ("longboat", 13, 0, 6), ("boat", 22, 0, 6), ("reeds", 14, 0, -8), ("reeds", 17, 0, -9)]
    shoot("boats", G, (0, 30, 52), (-4, 0, -3), 58)
    def beast(x, z, load=False):
        return [("camel", x, 0, z), ("camel_neck", x, 1.5, z + 0.86)] + [("camel_leg", x + a, 1.4, z + b) for a in (-0.2, 0.2) for b in (-0.68, 0.62)] + ([("camel_pack", x, 0, z)] if load else [])
    shoot("nomads", [("nomad_tent", 0, 0, -6), ("campfire", 0, 0, 3), ("rug", 3.2, 0, 2.5), ("camel_rest", -5.5, 0, 3), ("goat_0", 6, 0, 4), ("goat_1", 7, 0, 5)] + beast(-9, 2) + beast(-12, 1, True) + [q for k, x in enumerate((1.6, -1.8, 3.4)) for q in (("nomad_%d" % k, x, 0.9, 3.4), ("nomad_arm_%d" % k, x - 0.27, 1.38, 3.4), ("nomad_arm_%d" % k, x + 0.27, 1.38, 3.4), ("nomad_leg", x - 0.1, 0.9, 3.4), ("nomad_leg", x + 0.1, 0.9, 3.4))], (4, 8, 18), (-2.5, 0.8, -1), 52)
    shoot("finds", [("well", -7, 0, 0), ("tomb", 0, 0, 0), ("old_truck", 8, 0, 0)], (4, 9, 17), (0, 1.2, 0), 50)
    shoot("huts", [("hut_0", -20, 0, 0), ("hut_1", -7, 0, 0), ("hut_2", 8, 0, 0), ("hut_3", 21, 0, 0), ("tree_0", -14, 0, -12), ("tree_1", 1, 0, -13), ("tree_0", 15, 0, -12), ("palm_0", 24, 0, -9), ("reeds", -26, 0, 5), ("car", 14, 0, 9)], (4, 20, 38), (0, 2, -2), 52)
    D = [("dam", 0, 0, 0)] + [("dam_gate", x, 11.5, -2.2) for x in (-16, 0, 16)] + [("heli", 26, 27, 34), ("rotor", 26, 29.5, 34)]
    shoot("dam", D, (24, 58, 112), (0, 8, 0), 56)
    shoot("dam_broken", [("dam_broken", 0, 0, 0)], (24, 58, 112), (0, 8, 0), 56)
    shoot("flood_gate", [("flood_gate", 0, 0, 0), ("flood_door", 0, 5.0, 0), ("flood_gate", 0, 0, -34), ("flood_door", 0, -1.5, -34), ("gunboat", 34, 0, 0)], (26, 34, 54), (4, 5, -10), 56)
    # ---------- the oil fields, close up by day and from the game's camera by night ----------
    V = [("viper", -7, 1.45, 0), ("rotor", -7, 3.95, 0.2), ("hind", 9, 2, 0), ("rotor", 9, 4.75, 0.3)]
    shoot("viper", V[:2], (4, 8, 13.5), (-7, 1.4, -1.2), 48)
    shoot("viper_hind", V, (1, 20, 24), (1, 1.5, -1), 46)
    J = [("pumpjack", 0, 0, 0), ("pump_beam", 0, 6.2, 0), ("pump_crank", 0, 1.9, -3.6)]
    W = J + [("wellhead", 14, 0, 2), ("derrick", -17, 0, -4), ("charge", 7, 0, 5), ("searchlight", 24, 0, 0), ("searchlight_top", 24, 4.6, 0), ("trooper", 5, 0.9, 6), ("pipeline", 12, 1.25, -9), ("pipeline", 20, 1.25, -9), ("pipeline", 4, 1.25, -9)]
    shoot("wells", W, (4, 24, 50), (3, 7, -3), 56)
    shoot("light", [("searchlight", 0, 0, 0), ("searchlight_top", 0, 4.6, 0), ("trooper", 3, 0.9, 1), ("charge", -4, 0, 0)], (6, 7, 12), (0, 2.4, 0), 40)
    F = [("ref_columns", -12, 0, -14), ("ref_furnace", 8, 0, -14), ("ref_sphere", 24, 0, -14), ("ref_sphere", 24, 0, -2), ("oil_tank", -28, 0, 8), ("oil_tank", -8, 0, 12), ("flare_stack", -34, 0, -16), ("lorry", 14, 0, 14)] + [("pipe_rack", -14 + k * 12, 0, -3) for k in range(3)]
    shoot("refinery", F, (4, 48, 76), (-5, 7, -3), 52)
    shoot("refinery_wreck", [("ref_columns_wreck", -14, 0, -8), ("ref_furnace_wreck", 6, 0, -8), ("ref_sphere_wreck", 20, 0, -6), ("oil_tank_wreck", -8, 0, 12), ("viper_wreck", 12, 1.2, 10)], (4, 34, 46), (2, 1, 1), 52)
    fl.hide_render = True
    sea = fl.copy()
    sea.data = fl.data.copy()
    sea.hide_render = False
    sc.collection.objects.link(sea)
    wet = bpy.data.materials.new("sea")
    wet.use_nodes = True
    wet.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.01, 0.05, 0.07, 1)
    wet.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.25
    sea.data.materials.append(wet)
    P = [("platform", 0, 0, 0), ("heli", 26, 16, 14), ("rotor", 26, 18.5, 14)]
    shoot("platform", P, (30, 34, 52), (1, 8, 0), 44)
    shoot("platform_wreck", [("platform_wreck", 0, 0, 0)], (30, 34, 52), (1, 5, 0), 40)
    # Night, looking down like the game does
    bg.inputs[0].default_value, bg.inputs[1].default_value = (0.10, 0.20, 0.55, 1), 0.10
    sun.data.energy, sun.data.color = 0.9, (0.33, 0.52, 1)
    lamps = []

    def fire(x, y, z, watts, col=(1, 0.45, 0.10)):
        li = bpy.data.lights.new("fire", "POINT")
        li.energy, li.color, li.shadow_soft_size = watts, col, 1.2
        o = bpy.data.objects.new("fire", li)
        o.location = (x, -z, y)
        sc.collection.objects.link(o)
        lamps.append(o)

    fire(-22, 18, -1, 9000)
    fire(8, 17, 4, 1500, (1, 0.85, 0.6))
    shoot("platform_night", P, (10, 82, 66), (2, 6, 0), 32)
    for o in lamps:
        bpy.data.objects.remove(o)
    lamps.clear()
    sea.hide_render, fl.hide_render = True, False
    sand = bpy.data.materials.new("sand")
    sand.use_nodes = True
    sand.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.42, 0.29, 0.17, 1)
    fl.data.materials.append(sand)
    fire(-34, 27, -16, 26000)
    for x in (-18, 4, 18):
        fire(x, 7, 4, 1300, (1, 0.8, 0.5))
    shoot("refinery_night", F + [("viper", 2, 20, 6), ("rotor", 2, 22.5, 6.2)], (-4, 92, 74), (-6, 3, -3), 42)
print("DONE")
