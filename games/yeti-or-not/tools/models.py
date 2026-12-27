"""Builds every Yeti or Not model in Blender and exports them as one file.

    blender -b --factory-startup --python models.py -- <output folder> [--preview]

Writes models.glb. Run it in a background Blender, never in an open session: it starts by emptying the scene.

Coordinates are the game's: x right, y up, z forwards (downhill). Each part's origin is the joint it turns around;
src/models.ts puts the parts together. Colors are baked into the corners of each shape with soft shadows, so the
game needs no textures for them. The Model class and pack() come from Skyburst's tools/world.py.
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

    def lathe(self, profile, n=16, at=(0, 0, 0), rot=(0, 0, 0), col=0x808080, mat="plain", cols=None, sx=1, sz=1, smooth=True):
        """Spin a list of (radius, height) round the y axis."""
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
        glow = {i for f, m in zip(self.f, self.m) if m == "glow" for i in f}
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
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


def melt(balls, voxel, faces):
    """Fuse balls (center, radius, stretch) into one smooth skin."""
    bm = bmesh.new()
    for (x, y, z), r, (sx, sy, sz) in balls:
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=r, matrix=Matrix.Translation((x, y, z)) @ Matrix.Diagonal((sx, sy, sz, 1)))
    me = bpy.data.meshes.new("m")
    bm.to_mesh(me)
    ob = bpy.data.objects.new("m", me)
    bpy.context.collection.objects.link(ob)
    r = ob.modifiers.new("r", "REMESH")
    r.mode, r.voxel_size = "VOXEL", voxel
    s = ob.modifiers.new("s", "SMOOTH")
    s.iterations, s.factor = 6, 0.55
    d = ob.modifiers.new("d", "DECIMATE")
    out = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    d.ratio = min(1, faces / max(1, len(out.polygons) * 2))
    bpy.context.view_layer.update()
    out = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    got = [tuple(v.co) for v in out.vertices], [list(p.vertices) for p in out.polygons]
    bpy.data.objects.remove(ob)
    return got


def mixc(a, b, k):
    k = max(0, min(1, k))
    return [x + (y - x) * k for x, y in zip(a, b)]



MATS = {}
for name in ("plain", "glow"):
    MATS[name] = bpy.data.materials.new(name)
    MATS[name].use_nodes = True
    nt = MATS[name].node_tree
    at_ = nt.nodes.new("ShaderNodeVertexColor")
    at_.layer_name = "Color"
    nt.links.new(at_.outputs[0], nt.nodes["Principled BSDF"].inputs["Base Color"])
    nt.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.6

SNOW, PINE, PINE2, TRUNK, ROCK = 0xF4F7FF, 0x2A8463, 0x3FA97C, 0x8A5A3C, 0x8C93A8
DARK, METAL, SKIN = 0x22263A, 0x8A97B4, 0xFFC9A0


def ball(at, r, s=(1, 1, 1)):
    return [(at, r, s)]


def tube(a, b, r0, r1, n=None):
    """A soft limb: balls from a to b, close enough together to fuse."""
    a, b = Vector(a), Vector(b)
    n = n or max(3, int((b - a).length / (min(r0, r1) * 0.35)))
    return [(tuple(a.lerp(b, i / n)), r0 + (r1 - r0) * i / n, (1, 1, 1)) for i in range(n + 1)]


def clay(m, balls, col, voxel=0.022, faces=700, paint=None):
    """Fuse balls into one smooth shape and add it. `paint(x, y, z)` may return another color for a point."""
    v, f = melt(balls, voxel, faces)
    base = lin(col)
    m.add(v, f, [(paint and paint(*p)) or base for p in v], "plain", True)


def tufts(m, balls, col, count, size, seed, keep=None, down=0.9):
    """Pointed locks of fur lying down over a shape."""
    v, f = melt(balls, 0.05, 1600)
    t = BVHTree.FromPolygons([Vector(p) for p in v], f)
    r = random.Random(seed)
    for _ in range(count):
        d = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 1))).normalized()
        # From outside, so that every part of the shape can be reached
        hit, n, _i, _d = t.ray_cast(Vector(r.choice(balls)[0]) + d * 4, -d)
        if hit is None or (keep and not keep(*hit)):
            continue
        if n.dot(d) < 0:
            n = -n
        # On top it stands up in spikes, elsewhere it hangs
        hang = max(0, min(1, 1.5 - 2 * n.y))
        out = (n * (1 - 0.58 * hang) + Vector((r.uniform(-0.25, 0.25), -down * hang, r.uniform(-0.2, 0.2) - 0.35 * (1 - hang)))).normalized()
        side = n.cross(out).normalized()
        L, w = size * r.uniform(0.7, 1.35), size * 0.36
        a = hit - n * 0.035
        q = [a - side * w, a + n * w * 0.75, a + side * w, a - n * w * 0.4, a + out * L + n * 0.02]
        c = lin(col)
        g = r.uniform(0.9, 1.08)
        m.add([tuple(p) for p in q], [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]],
              [[x * g for x in c]] * 4 + [[min(1, x * g * 1.3) for x in c]], "plain", True, solid=False)


# ---------- skiers ----------
def skier(who, jacket, stripe, pants, scarf, ski, ski2, hair):
    top = Model(who + "_top", 0.45, 0.25)
    # The jacket: rings of points, doubled where the color changes so that the edges stay sharp
    rows = [(0.19, -0.185, jacket), (0.262, -0.205, jacket), (0.268, -0.2, DARK), (0.27, -0.165, DARK), (0.27, -0.165, jacket), (0.25, 0.02, jacket), (0.246, 0.14, jacket),
            (0.25, 0.14, stripe), (0.25, 0.27, stripe), (0.246, 0.27, jacket), (0.245, 0.36, jacket), (0.215, 0.45, jacket), (0.14, 0.52, jacket), (0.0, 0.53, jacket)]
    top.lathe([(r, y) for r, y, _ in rows], 20, (0, 0, 0.0), (0.06, 0, 0), jacket, cols=[c for *_, c in rows], sz=0.9)
    top.box(0.02, 0.56, 0.02, (0, 0.13, 0.243), (0.05, 0, 0), 0xFFFFFF if stripe != 0xFFFFFF else DARK, "plain", 0.004, 0)
    ring = [(math.cos(i / 20 * TAU) * 0.15, 0.53, 0.045 + math.sin(i / 20 * TAU) * 0.15) for i in range(21)]
    top.pipe(ring, 0.078, scarf, "plain", 9)
    top.ball(0.08, (0.1, 0.49, 0.2), scarf, "plain", 10)

    tail = Model(who + "_tail", 0.2, 0.1)  # the loose end of the scarf
    n = 7
    pts = [(0.02 * math.sin(i), 0.02 * math.sin(i * 0.9), -i * 0.11) for i in range(n)]
    for i in range(n - 1):
        (x0, y0, z0), (x1, y1, z1) = pts[i], pts[i + 1]
        w0, w1 = 0.075 + i * 0.006, 0.081 + i * 0.006
        q = [(x0 - w0, y0 - 0.02, z0), (x0 + w0, y0 - 0.02, z0), (x0 + w0, y0 + 0.02, z0), (x0 - w0, y0 + 0.02, z0),
             (x1 - w1, y1 - 0.02, z1), (x1 + w1, y1 - 0.02, z1), (x1 + w1, y1 + 0.02, z1), (x1 - w1, y1 + 0.02, z1)]
        tail.add(q, [[0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7]] + ([[4, 5, 6, 7]] if i == n - 2 else []), lin(scarf if i != n - 3 else 0xFFFFFF), "plain", False, solid=False)

    head = Model(who + "_head", 0.4, 0.2)
    clay(head, ball((0, 0.33, 0.06), 0.265, (1, 0.98, 0.98)) + ball((0, 0.27, 0.12), 0.2), SKIN, 0.024, 700,
         lambda x, y, z: mixc(lin(0xFF8E7C), lin(SKIN), math.dist((abs(x), y, z), (0.17, 0.21, 0.24)) / 0.05 - 0.6))
    head.ball(0.036, (0, 0.27, 0.335), 0xFFB48A, n=8)
    head.pipe([(math.sin(a) * 0.088, 0.2 - math.cos(a) * 0.045 + 0.02, 0.306 + 0.012 * math.cos(a)) for a in (-1.1, -0.55, 0, 0.55, 1.1)], 0.009, 0x7A2A2A, "plain", 5)
    # Goggles: strap, frame, lens and a highlight
    head.pipe([(math.cos(i / 16 * TAU) * 0.285, 0.385, 0.05 + math.sin(i / 16 * TAU) * 0.285) for i in range(17)], 0.034, DARK, "plain", 6)
    head.ball(0.2, (0, 0.365, 0.215), 0xFFFFFF, n=20, sy=0.62, sx=1.14, sz=0.72)
    head.ball(0.185, (0, 0.365, 0.242), {"boy": 0x1E2A55, "max": 0xD9502E}.get(who, 0x5A1E5E), n=20, sy=0.52, sx=1.1, sz=0.72)
    head.ball(0.032, (-0.1, 0.405, 0.35), 0xBFE4FF, n=8, sy=0.6, sx=1.3, sz=0.4, rot=(0, -0.5, 0.4))
    if who in ("boy", "max"):
        shell = [(max(1e-4, math.cos(a) * 0.32), 0.4 + math.sin(a) * 0.29) for a in [i / 8 * math.pi / 2 for i in range(9)]]
        head.lathe([(0.29, 0.38), (0.325, 0.38)] + shell, 20, (0, 0, 0.035), (-0.1, 0, 0), ski)
        head.pipe([(0, 0.4 + math.sin(a) * 0.3, 0.035 + math.cos(a) * 0.322) for a in [0.55 + i / 12 * 2.2 for i in range(13)]], 0.03, 0xFFFFFF, "plain", 6)
        for s in (-1, 1):
            head.ball(0.085, (s * 0.29, 0.31, 0.04), DARK, n=10, sx=0.6)
    else:
        cap = [(max(1e-4, math.cos(a) * 0.305), 0.5 + math.sin(a) * 0.25) for a in [i / 8 * math.pi / 2 for i in range(9)]]
        head.lathe(cap, 20, (0, 0, 0.03), (-0.12, 0, 0), 0x3D7BE0 if who == "amy" else 0xE83E8C)
        head.pipe([(math.cos(i / 20 * TAU) * 0.3, 0.505 - 0.02 * math.sin(i / 20 * TAU), 0.03 + math.sin(i / 20 * TAU) * 0.3) for i in range(21)], 0.055, 0xFFFFFF, "plain", 7)
        for i in range(16):  # bobble
            d = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1))).normalized() * 0.06
            head.ball(0.062, (d.x, 0.8 + d.y, -0.0 + d.z), 0xFFFFFF, n=6)
        for s in (-1, 1):  # braids over the shoulders
            clay(head, [((s * (0.255 + 0.03 * math.sin(i * 0.5)), 0.33 - i * 0.068, 0.07 + 0.02 * i), 0.075 - 0.003 * i, (1, 0.95, 1)) for i in range(7)], hair, 0.02, 260)
            head.ball(0.05, (s * 0.255, -0.12, 0.2), 0xFFD23F, n=8)
            head.ball(0.058, (s * 0.255, -0.19, 0.21), hair, n=8, sy=1.4)

    for s, side in ((1, "r"), (-1, "l")):
        arm = Model("%s_arm_%s" % (who, side), 0.4, 0.2)
        clay(arm, tube((0, 0, 0), (s * 0.2, -0.2, 0.1), 0.112, 0.098) + tube((s * 0.2, -0.2, 0.1), (s * 0.17, -0.2, 0.42), 0.098, 0.088), jacket, 0.02, 420)
        arm.lathe([(0.1, 0), (0.106, 0.01), (0.106, 0.07), (0.098, 0.08)], 12, (s * 0.171, -0.2, 0.37), (math.pi / 2, 0, 0), stripe)
        clay(arm, ball((s * 0.17, -0.2, 0.52), 0.1, (0.9, 0.95, 1.15)) + ball((s * 0.09, -0.16, 0.5), 0.045), DARK, 0.018, 220)
        if who == "max":  # snowboarders carry no poles
            continue
        arm.pipe([(s * 0.17, -0.08, 0.6), (s * 0.4, -0.86, -0.42)], 0.017, METAL, "plain", 6)
        arm.pipe([(s * 0.17, -0.06, 0.63), (s * 0.19, -0.14, 0.52)], 0.03, DARK, "plain", 6)
        arm.lathe([(0.0, 0), (0.075, 0.004), (0.0, 0.03)], 10, (s * 0.385, -0.81, -0.355), (0.9, 0, s * 0.2), ski)

    # The seat of the trousers. It bends with the jacket and closes it from below, which shows in a deep tuck.
    seat = Model(who + "_seat", 0.35, 0.2)
    clay(seat, [q for s in (-1, 1) for q in ball((s * 0.066, -0.185, -0.02), 0.195, (0.98, 0.88, 1.04))] + ball((0, -0.12, 0), 0.21, (1.12, 0.8, 0.98)), pants, 0.02, 460)

    thigh = Model(who + "_thigh", 0.3, 0.15)
    clay(thigh, tube((0, 0.02, 0), (0, -0.4, 0), 0.142, 0.122), pants, 0.024, 260)
    shin = Model(who + "_shin", 0.35, 0.2)
    clay(shin, tube((0, 0, 0), (0, -0.24, 0), 0.122, 0.128), pants, 0.024, 220)
    clay(shin, tube((0, -0.27, 0), (0, -0.39, 0.0), 0.112, 0.1) + tube((0, -0.4, -0.03), (0, -0.4, 0.16), 0.09, 0.08), stripe if stripe != 0xFFFFFF else 0xE9EDF6, 0.02, 320)
    shin.lathe([(0.13, 0), (0.14, 0.01), (0.14, 0.05), (0.128, 0.06)], 12, (0, -0.29, 0), (0, 0, 0), DARK)
    shin.box(0.17, 0.035, 0.31, (0, -0.475, 0.06), col=DARK, mat="plain", edge=0.01)
    for y in (-0.36, -0.42):
        shin.box(0.1, 0.022, 0.03, (0, y, 0.108 if y > -0.4 else 0.17), col=METAL, mat="plain", edge=0.004)

    s_ = Model(who + "_ski", 0.35, 0.2)
    prof = []
    for i in range(23):
        z = -0.92 + i * 0.1
        t = max(0, z - 0.82)
        w = 0.082 + 0.016 * abs(z / 1.1) ** 2
        if z > 1.05:
            w *= max(0.12, 1 - ((z - 1.05) / 0.24) ** 2)
        prof.append((z, w, 0.9 * t * t, 0.03))
    verts, cols = [], []
    for z, w, y, h in prof:
        verts += [(-w, y, z), (w, y, z), (w, y + h, z), (-w, y + h, z)]
        cols += [lin(DARK), lin(DARK), lin(ski), lin(ski)]
    for z0, z1 in ((0.4, 0.78), (-0.72, -0.44)):
        s_.box(0.165, 0.008, z1 - z0, (0, 0.033, (z0 + z1) / 2), col=ski2, mat="plain", edge=0.001, much=0)
    k = len(prof)
    faces = [[a * 4 + j, a * 4 + (j + 1) % 4, a * 4 + 4 + (j + 1) % 4, a * 4 + 4 + j] for a in range(k - 1) for j in range(4)]
    s_.add(verts, faces + [[0, 3, 2, 1], [k * 4 - 4, k * 4 - 3, k * 4 - 2, k * 4 - 1]], cols, "plain", False, solid=True)
    s_.box(0.12, 0.05, 0.13, (0, 0.05, 0.19), col=DARK, mat="plain", edge=0.012)
    s_.box(0.12, 0.07, 0.12, (0, 0.06, -0.17), col=DARK, mat="plain", edge=0.012)


skier("boy", 0xFF4B3E, 0xFFFFFF, 0x2B3A67, 0x35C4C4, 0xFFD23F, 0xFF4B3E, 0x6B3A1E)
skier("girl", 0x14B8B0, 0xFFE27A, 0x54308C, 0xFFB52E, 0xFF7AB0, 0xFFFFFF, 0x8E3F1C)

# ---------- yeti ----------
FUR, FUR2, HIDE, HIDE2 = 0xBFDCF3, 0x8FB9E0, 0x4C86C6, 0x3A6BAA


def furry(low, high):
    """Bluer towards the bottom."""
    return lambda x, y, z: mixc(lin(FUR2), lin(FUR), (y - low) / (high - low) + 0.25 * noise.noise(Vector((x * 5, y * 5, z * 5))))


m = Model("yeti_body", 0.32, 0.5)
b = ball((0, 1.5, 0.02), 0.82, (1, 1.05, 0.84)) + ball((0, 2.05, 0.1), 0.72, (1.12, 0.9, 0.88)) + ball((0, 1.15, 0.08), 0.68, (1.05, 0.8, 0.95))
clay(m, b, FUR, 0.05, 900, furry(0.7, 1.9))
tufts(m, b, FUR, 520, 0.3, 1)
m = Model("yeti_head", 0.32, 0.3)
b = ball((0, 0.3, 0.08), 0.5, (1.02, 1.02, 0.94)) + ball((0, 0.62, 0.02), 0.3, (1.05, 1, 0.9))
clay(m, b, FUR, 0.045, 700, furry(-0.2, 0.3))
tufts(m, b, FUR, 330, 0.23, 2, lambda x, y, z: not (z > 0.3 and abs(x) < 0.37 and -0.1 < y < 0.62))
clay(m, ball((0, 0.32, 0.36), 0.34, (1.1, 1.0, 0.62)) + ball((-0.15, 0.42, 0.46), 0.15) + ball((0.15, 0.42, 0.46), 0.15) + ball((0, 0.2, 0.46), 0.2, (1.4, 0.72, 0.8)), HIDE, 0.028, 900)
m.ball(0.06, (0, 0.33, 0.62), HIDE2, n=10, sx=1.5, sy=0.8)
for s in (-1, 1):
    m.ball(0.112, (s * 0.15, 0.47, 0.535), 0xFFFFFF, n=14, sz=0.75)
    m.ball(0.05, (s * 0.128, 0.455, 0.612), DARK, n=10, sz=0.6)
    m.ball(0.016, (s * 0.128 - 0.018, 0.475, 0.642), 0xFFFFFF, n=6)
    m.pipe([(s * 0.29, 0.66, 0.5), (s * 0.17, 0.6, 0.62), (s * 0.05, 0.53, 0.64)], 0.05, 0x7FA6D4, "plain", 7, 0.036)
    m.pipe([(s * 0.33, 0.62, 0.1), (s * 0.5, 0.74, 0.12), (s * 0.55, 0.92, 0.16), (s * 0.5, 1.06, 0.2)], 0.095, 0xE9DCC0, "plain", 9, 0.012)
    m.ball(0.12, (s * 0.52, 0.34, 0.05), HIDE, n=10, sx=0.5)
    for x, h in ((0.1, 0.1), (0.2, 0.07)):  # upper teeth
        m.cyl(0.034, 0.004, h, (s * x, 0.15, 0.6 - x * 0.35), (math.pi, 0, 0), 0xFFFFFF, n=6)
m = Model("yeti_jaw", 0.3, 0.2)  # origin at the hinge
clay(m, ball((0, -0.1, 0.27), 0.2, (1.38, 0.52, 0.95)), HIDE, 0.028, 420)
m.ball(0.17, (0, -0.045, 0.285), 0x5A1420, n=14, sx=1.3, sy=0.35, sz=0.95)
m.ball(0.1, (0, -0.012, 0.33), 0xE8606A, n=10, sx=1.1, sy=0.35)
for s in (-1, 1):
    m.cyl(0.042, 0.004, 0.15, (s * 0.16, -0.05, 0.4), (0, 0, 0), 0xFFFFFF, n=7)
b = ball((0, -0.17, 0.2), 0.16, (1.4, 0.7, 0.9))
tufts(m, b, FUR, 70, 0.19, 5, lambda x, y, z: y < -0.17)
for s, side in ((1, "r"), (-1, "l")):
    m = Model("yeti_arm_" + side, 0.3, 0.35)
    b = tube((0, 0, 0), (s * 0.62, 0.12, 0.12), 0.31, 0.27) + tube((s * 0.62, 0.12, 0.12), (s * 0.72, 0.82, 0.42), 0.27, 0.23)
    clay(m, b, FUR, 0.045, 520, furry(-0.3, 0.6))
    tufts(m, b, FUR, 190, 0.25, 6 + s)
    clay(m, ball((s * 0.74, 1.06, 0.5), 0.25, (1.05, 1.05, 0.72)) + [q for i in (-1, 0, 1) for q in tube((s * 0.74 + i * 0.15, 1.2, 0.52), (s * 0.74 + i * 0.2, 1.42, 0.62), 0.085, 0.075)] + tube((s * 0.55, 1.05, 0.55), (s * 0.42, 1.14, 0.68), 0.08, 0.07), HIDE, 0.028, 800)
    m.ball(0.15, (s * 0.74, 1.04, 0.63), 0x86B4E2, n=12, sz=0.4)
    for i in (-1, 0, 1):
        m.cyl(0.05, 0.004, 0.16, (s * 0.74 + i * 0.205, 1.45, 0.64), (0.5, 0, -i * 0.2), 0xF6EBD2, n=7)
    leg = Model("yeti_leg_" + side, 0.3, 0.35)
    b = tube((0, 0, 0), (s * 0.05, -0.72, 0.02), 0.37, 0.27)
    clay(leg, b, FUR, 0.045, 420, furry(-0.9, 0.1))
    tufts(leg, b, FUR, 130, 0.26, 12 + s)
    clay(leg, ball((s * 0.05, -0.9, 0.16), 0.25, (1.1, 0.6, 1.5)) + [q for i in (-1, 0, 1) for q in ball((s * 0.05 + i * 0.17, -0.92, 0.5), 0.105)], HIDE, 0.03, 620)
    for i in (-1, 0, 1):
        leg.ball(0.05, (s * 0.05 + i * 0.17, -0.89, 0.6), 0xF6EBD2, n=7, sz=1.2)


# ---------- the slope ----------
def skirt(m, y, r, h, seed, col, n=13, top=0.1, snow=True):
    """One layer of a tree: a wavy-edged cone with a cap of snow lying on it."""
    R = random.Random(seed)
    wave = [1 + 0.13 * math.sin(i / n * TAU * 5 + seed) * (1 if i % 2 else 0.6) + R.uniform(-0.05, 0.05) for i in range(n)]
    rows = [(0.32, 0.12, 0), (0.93, -0.02, 1), (1.0, 0.03, 1), (0.6, 0.42, 0.5), (top, 1, 0)]
    cc = [mixc(lin(col), lin(0x0F3F38), 0.55), mixc(lin(col), lin(0x0F3F38), 0.2), lin(col), lin(col), mixc(lin(col), [1, 1, 1], 0.08)]
    def ring(rows, cols, k0=1.0, lift=0.0, melt_=None):
        v, c = [], []
        for (a, b_, w), q in zip(rows, cols):
            for i in range(n):
                k = r * a * (1 + (wave[i] - 1) * w) * k0
                dy = (melt_[i] if melt_ and w else 0)
                v.append((math.cos(i / n * TAU) * k, y + h * b_ + lift - (wave[i] - 1) * 0.5 * w * r + dy, math.sin(i / n * TAU) * k))
                c.append(q)
        f = [[a * n + i, (a + 1) * n + i, (a + 1) * n + (i + 1) % n, a * n + (i + 1) % n] for a in range(len(rows) - 1) for i in range(n)]
        m.add(v, f, c, "plain", True, solid=False)
    ring(rows, cc)
    if snow:
        drip = [R.uniform(-0.1, 0.05) * h for _ in range(n)]
        s = lin(SNOW)
        blue = mixc(s, lin(0xB9CDEB), 0.8)
        ring([(0.58, 0.40, 1), (0.66, 0.41, 1), (0.6, 0.51, 1), (0.34, 0.76, 0), (0.02, 1.07, 0)], [blue, s, s, s, s], 1.04, 0.03, drip)


for v, (h, wide, layers) in enumerate([(4.0, 1.28, 4), (4.5, 1.12, 5), (3.4, 1.38, 3)]):
    t = Model("tree_%d" % v, 0.5, 0.7, True)
    t.lathe([(0.24, 0), (0.19, 0.25), (0.17, 0.9)], 9, (0, 0, 0), (0, 0, 0), TRUNK)
    for i in range(layers):
        k = i / layers
        skirt(t, 0.5 + k * (h - 0.85), wide * (1 - k * 0.74), (h - 0.5) / layers * 1.62, v * 10 + i, PINE if i % 2 else PINE2)
    t.lathe([(0.34, 0), (0.3, 0.05), (0.0, 0.11)], 10, (0, 0, 0), (0, 0, 0), SNOW)
t = Model("sapling", 0.4, 0.3, True)
t.cyl(0.06, 0.05, 0.3, (0, 0, 0), col=TRUNK, n=7)
for i in range(2):
    skirt(t, 0.18 + i * 0.36, 0.48 - i * 0.17, 0.62 - i * 0.06, 60 + i, PINE2, 10)
for v in range(2):
    m = Model("rock_%d" % v, 0.4, 0.4, True)
    m.rock(0.86, 3 + v * 4, (0, 0.18, 0), 0.8 - v * 0.1, ROCK, 2, 0.5)
    m.rock(0.46, 9 + v, (0.68 - v * 1.3, 0.06, 0.3), 0.75, 0x7C839A, 2, 0.4)
    # Snow settled on top, following the rock's own shape
    vs, fs, _ = [], [], None
    top_ = BVHTree.FromPolygons(m.v, m.f)
    n = 12
    for j in range(5):
        for i in range(n):
            q, w = j / 4 * (0.62 + 0.1 * math.sin(i * 2.3 + v)), i / n * TAU
            x, z = math.cos(w) * q, math.sin(w) * q
            hit = top_.ray_cast(Vector((x, 3, z)), Vector((0, -1, 0)))[0]
            vs.append((x, (hit.y if hit else 0.2) + (0.1 * (1 - (j / 4) ** 3) - 0.02), z))
    fs = [[j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i] for j in range(4) for i in range(n)]
    m.add(vs, fs, lin(SNOW), "plain", True, solid=False)

m = Model("ramp", 0.4, 0.4, True)  # rises towards +z; the lip is at z = 0.1
W, L = 1.72, 3.5
cols5 = [0xFF4B3E, 0xFFA53F, 0xFFE04D, 0x46C979, 0x3F8CFF]
rise = lambda z: 1.08 * ((z + L) / L) ** 1.55
rows = 9
for s in range(5):
    x0, x1 = -W + s * 2 * W / 5, -W + (s + 1) * 2 * W / 5
    v = [(x, rise(-L + j / (rows - 1) * L) + 0.03, 0.1 - L + j / (rows - 1) * L) for j in range(rows) for x in (x0, x1)]
    m.add(v, [[j * 2, j * 2 + 2, j * 2 + 3, j * 2 + 1] for j in range(rows - 1)], lin(cols5[s]), "plain", True, solid=False)
m.box(2 * W + 0.1, 0.12, 0.1, (0, rise(0) - 0.02, 0.12), col=0xFFFFFF, mat="plain", edge=0.02)
for s in (-1, 1):  # banks of shovelled snow
    v, n = [], 10
    for j in range(rows + 1):
        z = 0.15 - L + j / rows * (L + 0.1)
        h_ = rise(min(0, z - 0.1)) + 0.09
        for i in range(5):
            a = i / 4
            v.append((s * (W - 0.05 + a * (0.55 + 0.1 * math.sin(j * 1.7))), h_ * (1 - a ** 1.8) - 0.03 * a, z + 0.05 * math.sin(i + j)))
    f = [[j * 5 + i, j * 5 + i + 1, j * 5 + 6 + i, j * 5 + 5 + i] for j in range(rows) for i in range(4)] + [[rows * 5 + i for i in range(5)]]
    m.add(v, [q if s > 0 else q[::-1] for q in [q[::-1] for q in f]], lin(SNOW), "plain", True, solid=False)
v = [(-W, rise(0), 0.12), (W, rise(0), 0.12), (W, -0.05, 0.3), (-W, -0.05, 0.3)]
m.add(v, [[0, 3, 2, 1]], [lin(SNOW), lin(SNOW), lin(0xC9DCF7), lin(0xC9DCF7)], "plain", False, solid=False)

m = Model("sign", 0.4, 0.3)  # knocked flat
m.pipe([(0.1, 0.06, 1.0), (-0.05, 0.1, 0.1)], 0.07, TRUNK, "plain", 7)
m.pipe([(-0.25, 0.08, 0.0), (-0.1, 0.12, -0.9)], 0.07, TRUNK, "plain", 7)
m.box(1.7, 0.09, 1.05, (-0.15, 0.2, -0.75), (0.1, 0.35, 0.06), 0xFFD23F, "plain", 0.03, 0.03)
m.at = Matrix.Translation((-0.15, 0.2, -0.75)) @ Euler((0.1, 0.35, 0.06), "YXZ").to_matrix().to_4x4()
m.text("YETI", 0.5, (0, 0.06, -0.1), (-math.pi / 2, 0, 0), DARK)
m.text("this way?", 0.22, (0, 0.06, 0.28), (-math.pi / 2, 0, 0), DARK)

# ---------- lodge ----------
m = Model("lodge", 0.55, 0.9, True)
WOOD, WOOD2 = 0xB0703F, 0x7E4A2A
for i in range(8):
    y = 0.17 + i * 0.32
    for s in (-1, 1):
        m.pipe([(-2.55, y, s * 1.75), (2.55, y, s * 1.75)], 0.175, WOOD if i % 2 else 0xBC7B48, "plain", 8)
        m.pipe([(s * 2.3, y + 0.03, -2.0), (s * 2.3, y + 0.03, 2.0)], 0.175, WOOD if i % 2 else 0xBC7B48, "plain", 8)
for s in (-1, 1):  # gables
    m.add([(-2.35, 2.6, s * 1.72), (2.35, 2.6, s * 1.72), (0, 4.15, s * 1.72)], [[0, 1, 2] if s > 0 else [2, 1, 0]], vary(WOOD, 0.05), "plain")
for s in (-1, 1):
    A = math.atan2(1.75, 2.75)
    m.box(3.35, 0.13, 5.0, (s * 1.42, 3.42, 0.15), (0, 0, -s * A), WOOD2, "plain", 0.03)
    # Thick snow on the roof, hanging over the edge in soft lumps
    n, k = 15, 7
    v = []
    for lay in (0, 1):
        for j in range(n):
            z = -2.42 + j / (n - 1) * 5.14
            for i in range(k):
                t = i / (k - 1)
                over = (0.07 + 0.05 * math.sin(j * 1.3 + s)) * (t > 0.99)
                d = t * 3.3 + over
                fat = (0.34 * (1 - 0.75 * abs(2 * j / (n - 1) - 1) ** 9) * (1 - 0.7 * t ** 9) + 0.03) if lay else 0.0
                x, y = d * math.cos(A), 4.4 - d * math.sin(A) + fat
                v.append((s * x, y, z))
    q = lambda l, j, i: l * n * k + j * k + i
    f = [[q(1, j, i), q(1, j + 1, i), q(1, j + 1, i + 1), q(1, j, i + 1)] for j in range(n - 1) for i in range(k - 1)]
    f += [[q(0, j, k - 1), q(1, j, k - 1), q(1, j + 1, k - 1), q(0, j + 1, k - 1)] for j in range(n - 1)]
    f += [[q(0, 0, i), q(1, 0, i), q(1, 0, i + 1), q(0, 0, i + 1)] for i in range(k - 1)] + [[q(0, n - 1, i + 1), q(1, n - 1, i + 1), q(1, n - 1, i), q(0, n - 1, i)] for i in range(k - 1)]
    m.add(v, f if s > 0 else [x[::-1] for x in f], lin(SNOW), "plain", True, solid=False)
m.box(1.05, 1.95, 0.1, (0.95, 1.0, 1.95), col=0x8E2F2A, mat="plain", edge=0.03)
m.ball(0.06, (0.6, 1.0, 2.04), 0xFFD23F, n=8)
for x, z, ry in ((-1.05, 1.96, 0), (2.5, 0.2, math.pi / 2)):
    q = Euler((0, ry, 0)).to_matrix().to_4x4()
    m.at = Matrix.Translation((x, 1.5, z)) @ q
    m.box(1.25, 1.0, 0.06, (0, 0, 0), col=0xFFC766, mat="glow", edge=0.004, much=0)
    for a in ((0, 0.55, 1.45, 0.12), (0, -0.55, 1.45, 0.12), (0, 0, 1.3, 0.06)):
        m.box(a[2], a[3], 0.12, (a[0], a[1], 0.03), col=0xF3E6CF, mat="plain", edge=0.02)
    for a in (-0.66, 0, 0.66):
        m.box(0.12 if a else 0.06, 1.1, 0.12, (a, 0, 0.03), col=0xF3E6CF, mat="plain", edge=0.02)
    m.ball(0.17, (0, -0.44, 0.1), SNOW, n=12, sx=4.2, sy=0.5, sz=0.8)
m.at = Matrix()
m.box(0.75, 1.9, 0.75, (-1.2, 4.1, -0.7), col=ROCK, mat="plain", edge=0.05)
m.ball(0.5, (-1.2, 5.08, -0.7), SNOW, n=14, sy=0.35)
m.box(3.3, 0.95, 0.12, (0, 2.95, 2.28), (0.1, 0, 0), 0x5A3420, "plain", 0.04)
m.text("YETI OR NOT", 0.44, (0, 2.95, 2.36), (0.1, 0, 0), 0xFFF3D0, "plain", 0.02)
m.ball(0.3, (0, 3.47, 2.27), SNOW, n=14, sx=5.4, sy=0.32, sz=0.5)
for i, c in enumerate((0xFF4B3E, 0x3F8CFF, 0xFFD23F, 0x46C979)):  # skis leaning on the wall
    m.box(0.13, 1.9, 0.04, (1.72 + i * 0.17, 0.95, 2.14 - 0.02 * i), (-0.13, 0, 0.03 * (i - 1.5)), c, "plain", 0.015)
m.ball(1.0, (-2.3, 0, 2.15), SNOW, n=16, sx=1.2, sy=0.42, sz=0.55)
m.ball(1.0, (2.65, 0, -1.2), SNOW, n=16, sx=0.6, sy=0.45, sz=1.3)


# ---------- other people, and a dog ----------
skier("amy", 0xFF9F1C, 0xFFFFFF, 0x2E7D5B, 0xE83E8C, 0x7AD3FF, 0xFFFFFF, 0x3A2416)
skier("max", 0x6C3BD1, 0xB6FF3C, 0x23252F, 0xFF5D3A, 0xB6FF3C, 0x23252F, 0x222222)
b = Model("board", 0.3, 0.2)
n, v = 17, []
for i in range(n):
    z = -0.85 + i / (n - 1) * 1.7
    e = abs(z) / 0.85
    wd, up = 0.17 * (1 - max(0, (e - 0.78) / 0.24) ** 2 * 0.8), 0.16 * max(0, e - 0.72) ** 1.5 * 3
    v += [(-wd, up, z), (wd, up, z), (wd, up + 0.04, z), (-wd, up + 0.04, z)]
f = [[a * 4 + j, a * 4 + (j + 1) % 4, a * 4 + 4 + (j + 1) % 4, a * 4 + 4 + j] for a in range(n - 1) for j in range(4)] + [[0, 3, 2, 1], [n * 4 - 4, n * 4 - 3, n * 4 - 2, n * 4 - 1]]
b.add(v, f, [lin([0x23252F, 0xB6FF3C][(i // 4 // 3) % 2]) for i in range(n * 4)], "plain", False, solid=True)

COAT, CREAM = 0xD98B45, 0xFFF0DA
m = Model("dog_body", 0.4, 0.3)
clay(m, tube((0, 0.5, -0.3), (0, 0.54, 0.26), 0.2, 0.23), COAT, 0.026, 520, lambda x, y, z: lin(CREAM) if y < 0.42 or (z > 0.36 and y < 0.6) else None)
m.pipe([(math.cos(i / 14 * TAU) * 0.2, 0.68 + 0.05 * math.sin(i / 14 * TAU), 0.29 + math.sin(i / 14 * TAU) * 0.17) for i in range(15)], 0.035, 0xE0343C, "plain", 6)
m = Model("dog_head", 0.4, 0.25)  # origin at the neck
clay(m, ball((0, 0.14, 0.08), 0.21, (1.05, 0.95, 0.95)) + tube((0, 0.07, 0.2), (0, 0.06, 0.36), 0.115, 0.085), COAT, 0.022, 560, lambda x, y, z: lin(CREAM) if (z > 0.2 and y < 0.13) or y < 0.0 else None)
m.ball(0.045, (0, 0.105, 0.445), DARK, n=9, sx=1.25)
m.ball(0.06, (0, -0.045, 0.36), 0xFF7A8A, n=9, sy=0.35, sz=1.3)
for s in (-1, 1):
    m.ball(0.034, (s * 0.088, 0.2, 0.262), DARK, n=8)
    clay(m, tube((s * 0.13, 0.28, 0.04), (s * 0.18, 0.42, 0.03), 0.075, 0.03), COAT, 0.02, 120)
m = Model("dog_leg", 0.3, 0.2)
clay(m, tube((0, 0.02, 0), (0, -0.3, 0), 0.078, 0.062) + ball((0, -0.33, 0.03), 0.075, (1, 0.8, 1.2)), COAT, 0.022, 170, lambda x, y, z: lin(CREAM) if y < -0.24 else None)
m = Model("dog_tail", 0.3, 0.2)
clay(m, tube((0, 0, 0), (0, 0.17, -0.12), 0.055, 0.075) + tube((0, 0.17, -0.12), (0, 0.29, -0.02), 0.075, 0.05), COAT, 0.022, 180, lambda x, y, z: lin(CREAM) if y > 0.24 else None)


# ---------- village ----------
def house(name, w, d, wall, trim, door, seed):
    """A small chalet. The front faces downhill (+z)."""
    m = Model(name, 0.55, 0.8, True)
    r = random.Random(seed)
    H = 2.1
    m.box(w, 0.7, d, (0, 0.3, 0), col=ROCK, mat="plain", edge=0.05)
    m.box(w - 0.1, H, d - 0.1, (0, 0.6 + H / 2, 0), col=wall, mat="plain", edge=0.03)
    A, top = 0.72, 0.6 + H
    half = w / 2 + 0.45
    peak = top + (w / 2) * math.tan(A)
    for s in (-1, 1):
        m.add([(-w / 2 + 0.06, top - 0.02, s * (d / 2 - 0.06)), (w / 2 - 0.06, top - 0.02, s * (d / 2 - 0.06)), (0, peak - 0.05, s * (d / 2 - 0.06))], [[0, 1, 2] if s > 0 else [2, 1, 0]], vary(trim, 0.04), "plain")
        L = half / math.cos(A)
        m.box(L, 0.12, d + 0.9, (s * half / 2, peak - half / 2 * math.tan(A) + 0.05, 0), (0, 0, -s * A), 0x6A3E26, "plain", 0.02)
        k, n = 6, 9
        v = []
        for j in range(n):
            z = (j / (n - 1) - 0.5) * (d + 1.0)
            e = abs(2 * j / (n - 1) - 1) ** 6
            for i in range(k):
                t = i / (k - 1)
                q = t * (L + 0.1 + 0.05 * math.sin(j * 1.7 + seed))
                fat = 0.36 * (1 - 0.7 * e) * (1 - 0.65 * t ** 6) + 0.08
                v.append((s * q * math.cos(A), peak + 0.06 - q * math.sin(A) + fat, z))
        base = len(v)
        for j in range(n):  # the edge, folded down to the roof
            x, y, z = v[j * k + k - 1]
            v.append((x - s * 0.02, y - 0.3, z))
        for j in (0, n - 1):
            for i in range(k):
                x, y, z = v[j * k + i]
                v.append((x, y - 0.32, z))
        f = [[j * k + i, (j + 1) * k + i, (j + 1) * k + i + 1, j * k + i + 1] for j in range(n - 1) for i in range(k - 1)]
        f += [[j * k + k - 1, (j + 1) * k + k - 1, base + j + 1, base + j] for j in range(n - 1)]
        f += [[i + 1, base + n + i + 1, base + n + i, i] for i in range(k - 1)] + [[(n - 1) * k + i, base + n + k + i, base + n + k + i + 1, (n - 1) * k + i + 1] for i in range(k - 1)]
        m.add(v, f if s > 0 else [q[::-1] for q in f], lin(SNOW), "plain", True, solid=False)
    front = d / 2
    m.box(0.72, 1.35, 0.1, (-w * 0.22, 1.27, front), col=door, mat="plain", edge=0.02)
    for x, y, a in ((w * 0.2, 1.65, 0.8), (0, top + 0.45, 0.6)):
        m.box(a, a * 0.9, 0.06, (x, y, front + 0.01), col=0xFFC766, mat="glow", edge=0.004, much=0)
        for q in (-1, 1):
            m.box(0.2, a, 0.06, (x + q * (a / 2 + 0.12), y, front + 0.03), col=door, mat="plain", edge=0.01)
        m.box(0.05, a * 0.9, 0.09, (x, y, front + 0.02), col=0xF3E6CF, mat="plain", edge=0.01)
        m.box(a + 0.5, 0.12, 0.2, (x, y - a / 2 - 0.02, front + 0.08), col=SNOW, mat="plain", edge=0.04)
    m.box(0.5, 1.5, 0.5, (w * 0.25, peak - 0.1, -d * 0.2), col=0x9A5B4A, mat="plain", edge=0.03)
    m.ball(0.34, (w * 0.25, peak + 0.68, -d * 0.2), SNOW, n=10, sy=0.45)
    m.ball(1.0, (w * 0.42, 0, front + 0.1), SNOW, n=12, sx=0.9, sy=0.35, sz=0.5)


house("house_0", 3.9, 3.7, 0xF2D9A8, 0x9A5C36, 0x2F6F8F, 1)
house("house_1", 3.6, 4.0, 0xD9634C, 0x8A3B2E, 0x3A6B45, 2)
house("house_2", 4.1, 3.5, 0x7FB3C8, 0x8C5A3A, 0xB8392F, 3)

m = Model("roof", 0.45, 0.5, True)  # a house drifted over at the back: ski up it. The lip is at z = 0.1
W, L, RISE = 2.4, 6.4, 2.3
rise = lambda z: RISE * max(0, min(1, (z + L) / L)) ** 1.25
rows = 11
v = [(x * (1.0 + 0.02 * math.sin(j * 2)), rise(-L + j / (rows - 1) * L) + 0.03 + (0.05 if abs(x) < W else -0.02), 0.1 - L + j / (rows - 1) * L) for j in range(rows) for x in (-W - 0.15, -W * 0.5, 0, W * 0.5, W + 0.15)]
m.add(v, [[j * 5 + i, j * 5 + 5 + i, j * 5 + 6 + i, j * 5 + 1 + i] for j in range(rows - 1) for i in range(4)], lin(SNOW), "plain", True, solid=False)
for s in (-1, 1):
    v = [(s * W, rise(-L * 0.62) - 0.05, -L * 0.62), (s * W, rise(0) - 0.05, 0), (s * W, -0.1, 0), (s * W, -0.1, -L * 0.62)]
    m.add(v, [[0, 1, 2, 3] if s > 0 else [3, 2, 1, 0]], [vary(0xC98B55, 0.03)] * 4, "plain", False, solid=False)
    v = [(s * (W + 0.15), rise(-L) - 0.0, 0.1 - L), (s * (W + 0.15), rise(-L * 0.55), -L * 0.55), (s * (W + 0.9), -0.1, -L * 0.5), (s * (W + 0.4), -0.1, -L)]
    m.add(v, [[0, 1, 2, 3] if s > 0 else [3, 2, 1, 0]], lin(SNOW), "plain", True, solid=False)
    for i in range(6):
        y = 0.15 + i * 0.33
        z0 = -L + L * (max(0, y + 0.12) / RISE) ** 0.8
        m.pipe([(s * W, y, min(-0.4, z0)), (s * W, y, 0.02)], 0.16, 0xB0703F if i % 2 else 0xC08149, "plain", 7)
m.box(2 * W, RISE - 0.1, 0.12, (0, RISE / 2 - 0.05, -0.02), col=0xC08149, mat="plain", edge=0.02)
for x in (-1.3, 1.3):
    m.box(0.85, 0.75, 0.05, (x, 1.15, 0.05), col=0xFFC766, mat="plain", edge=0.004, much=0)
    m.box(0.07, 0.8, 0.07, (x, 1.15, 0.07), col=0xF3E6CF, mat="plain", edge=0.01)
    m.box(1.05, 0.1, 0.12, (x, 0.74, 0.1), col=SNOW, mat="plain", edge=0.03)
m.box(0.8, 1.45, 0.06, (0, 0.72, 0.05), col=0x8E2F2A, mat="plain", edge=0.02)
m.box(2 * W + 0.3, 0.2, 0.24, (0, RISE + 0.0, 0.08), col=SNOW, mat="plain", edge=0.07)
for i, c in enumerate((0xFF4B3E, 0xFFD23F, 0x3F8CFF)):  # arrows pointing the way
    z = -3.6 + i * 1.15
    y = rise(z - 0.1) + 0.12
    for s in (-1, 1):
        m.box(0.95, 0.03, 0.26, (s * 0.38, y, z), (-0.42, s * 0.75, 0), c, "plain", 0.005)

m = Model("fence", 0.4, 0.3, True)
for x in (-1.45, 0, 1.45):
    m.cyl(0.09, 0.08, 0.95, (x, 0, 0), col=0x8A5A3C, n=7)
    m.ball(0.12, (x, 0.98, 0), SNOW, n=8, sy=0.6)
for y in (0.36, 0.7):
    m.box(3.2, 0.13, 0.07, (0, y, 0.08), (0, 0, 0.02), 0xA9713F, "plain", 0.015)
    m.box(3.1, 0.05, 0.1, (0, y + 0.08, 0.08), (0, 0, 0.02), SNOW, "plain", 0.02)
m = Model("lamp", 0.3, 0.3)
m.cyl(0.13, 0.09, 0.4, (0, 0, 0), col=0x2E3448, n=9)
m.cyl(0.055, 0.05, 2.7, (0, 0.2, 0), col=0x2E3448, n=8)
m.lathe([(0.12, 0), (0.2, 0.38)], 6, (0, 2.85, 0), (0, 0, 0), 0xFFD27A, "glow", smooth=False)
m.lathe([(0.27, 0), (0.05, 0.2)], 6, (0, 3.22, 0), (0, 0, 0), 0x2E3448, smooth=False)
m.ball(0.2, (0, 3.38, 0), SNOW, n=9, sy=0.5)
for k, c in enumerate((0xF0403A, 0x2F7DF0)):
    m = Model("flag_%d" % k, 0.2, 0.2)
    m.cyl(0.035, 0.03, 1.75, (0, 0, 0), col=c, n=6)
    v = [(0.03, 1.68, 0), (0.75, 1.6, 0.06), (0.72, 1.12, -0.04), (0.03, 1.05, 0)]
    m.add(v + [(x, y, z - 0.012) for x, y, z in v], [[3, 2, 1, 0], [4, 5, 6, 7]], lin(c), "plain", False)
m = Model("snowman", 0.4, 0.3, True)
for y, r in ((0.42, 0.52), (1.08, 0.38), (1.6, 0.27)):
    m.ball(r, (0, y, 0), SNOW, n=14)
m.lathe([(0.055, 0), (0.004, 0.36)], 7, (0, 1.6, 0.24), (math.pi / 2, 0, 0), 0xFF8A2A)
for s in (-1, 1):
    m.ball(0.035, (s * 0.1, 1.68, 0.235), DARK, n=7)
    m.pipe([(s * 0.3, 1.15, 0), (s * 0.68, 1.4, 0.05), (s * 0.85, 1.36, 0.08)], 0.028, TRUNK, "plain", 5)
for y in (0.95, 1.12, 1.28):
    m.ball(0.035, (0, y, 0.37 - abs(y - 1.1) * 0.3), DARK, n=7)
m.pipe([(math.cos(i / 14 * TAU) * 0.24, 1.37, math.sin(i / 14 * TAU) * 0.24) for i in range(15)], 0.06, 0xE0343C, "plain", 6)
m.cyl(0.3, 0.3, 0.04, (0, 1.82, 0), (0.05, 0, 0.1), DARK, n=14)
m.cyl(0.19, 0.2, 0.3, (0, 1.84, 0), (0.05, 0, 0.1), DARK, n=14)

m = Model("pylon", 0.3, 0.5, True)
m.cyl(0.3, 0.17, 7.2, (0, 0, 0), col=0x5D6B85, n=10)
m.box(0.3, 0.3, 3.0, (0, 7.2, 0), col=0x5D6B85, mat="plain", edge=0.04)
m.box(0.34, 0.12, 3.0, (0, 7.4, 0), col=SNOW, mat="plain", edge=0.04)
for z in (-1.3, 1.3):
    m.ball(0.2, (0, 7.05, z), 0xFFD23F, n=10, sz=0.4)
m = Model("chair", 0.35, 0.3)  # hangs from the cable at the origin
m.pipe([(0, 0, 0), (0, -0.5, 0), (0, -1.0, -0.12), (0, -1.75, -0.12)], 0.04, 0x5D6B85, "plain", 6)
m.box(1.5, 0.09, 0.55, (0, -2.1, 0.14), col=0xE0343C, mat="plain", edge=0.03)
m.box(1.5, 0.6, 0.08, (0, -1.75, -0.14), col=0xE0343C, mat="plain", edge=0.03)
for x, coat, hat in ((-0.36, 0x3F8CFF, 0xFFD23F), (0.36, 0x46C979, 0xE83E8C)):
    clay(m, tube((x, -1.92, 0.08), (x, -1.55, 0.05), 0.2, 0.18), coat, 0.03, 220)
    m.ball(0.2, (x, -1.2, 0.08), SKIN, n=12)
    m.lathe([(0.215, 0), (0.2, 0.09), (0.12, 0.19), (0.001, 0.23)], 12, (x, -1.17, 0.07), (-0.15, 0, 0), hat)
    m.ball(0.07, (x, -0.94, 0.03), 0xFFFFFF, n=7)
    clay(m, tube((x, -1.98, 0.2), (x, -2.0, 0.5), 0.11, 0.1) + tube((x, -2.0, 0.5), (x, -2.4, 0.55), 0.1, 0.09), 0x2B3A67, 0.03, 160)
    m.box(0.12, 0.04, 1.3, (x, -2.52, 0.7), (0.12, 0, 0), hat, "plain", 0.01)

# ---------- ice ----------
def crystal(m, at, r, h, col, tip, seed, lean=(0, 0), n=6, blunt=0.0):
    R = random.Random(seed)
    a0 = R.random() * 6
    ring = lambda y, k, sh: [(at[0] + lean[0] * y + math.cos(a0 + i / n * TAU) * r * k * (0.85 + 0.3 * ((i * 7 + seed) % 3) / 2), at[1] + y + sh * math.sin(i * 2.1), at[2] + lean[1] * y + math.sin(a0 + i / n * TAU) * r * k * (0.85 + 0.3 * ((i * 7 + seed) % 3) / 2)) for i in range(n)]
    v = ring(-0.1, 1, 0) + ring(h * 0.7, 0.86, 0.06 * h) + ring(h, blunt, 0.0) if blunt else ring(-0.1, 1, 0) + ring(h * 0.7, 0.86, 0.06 * h) + [(at[0] + lean[0] * h, at[1] + h, at[2] + lean[1] * h)]
    f = [[i, n + i, n + (i + 1) % n, (i + 1) % n] for i in range(n)]
    f += [[n + i, 2 * n + i, 2 * n + (i + 1) % n, n + (i + 1) % n] for i in range(n)] + [[2 * n + i for i in range(n)][::-1]] if blunt else [[n + i, 2 * n, n + (i + 1) % n] for i in range(n)]
    # Each side its own points, for hard edges
    for q in f:
        k = R.uniform(0.88, 1.1)
        cs = [[min(1, c * k) for c in (lin(col) if p < n else mixc(lin(col), lin(tip), 0.55) if p < 2 * n else lin(tip))] for p in q]
        m.add([v[p] for p in q], [list(range(len(q)))], cs, "plain", False, solid=False)


ICE, ICE2, TIP = 0x5FA8E0, 0x3E7FC4, 0xE4F7FF
for k in range(2):
    m = Model("column_%d" % k, 0.35, 0.5, True)
    crystal(m, (0, 0, 0), 0.78, 3.6 + k * 0.8, ICE, TIP, 3 + k, (0.04, 0.03))
    for i in range(4):
        a = i * 1.7 + k
        crystal(m, (math.cos(a) * 0.62, 0, math.sin(a) * 0.62), 0.34, 1.2 + (i * 5 % 3) * 0.55, ICE2, TIP, 9 + i + k * 5, (math.cos(a) * 0.22, math.sin(a) * 0.22), 5)
for k in range(2):
    m = Model("wall_%d" % k, 0.4, 0.9, True)
    for i in range(8):
        a = i * 2.4 + k
        d = 0.35 + (i % 4) * 0.55
        crystal(m, (math.cos(a) * d, 0, math.sin(a) * d * 1.15), 1.05 - (i % 3) * 0.17, 5.4 - d * 1.2 + (i * 3 % 4) * 0.5, [ICE2, ICE, 0x3470B4][i % 3], [TIP, 0xBFE6FA][i % 2], 30 + i + k * 10, (math.cos(a) * 0.06, math.sin(a) * 0.06))
m = Model("block", 0.35, 0.3, True)
for i, (x, y, z, s, r) in enumerate(((0, 0.36, 0, 0.82, 0.3), (0.62, 0.24, 0.3, 0.55, 1.1), (-0.5, 0.2, 0.36, 0.45, 0.6))):
    m.box(s, s * 0.85, s, (x, y, z), (0.12 * i, r, 0.1), [0x9FD6F5, 0x86C4EC, 0xB9E4FA][i], "plain", 0.05)
    m.box(s * 0.82, 0.06, s * 0.82, (x, y + s * 0.44, z), (0.12 * i, r, 0.1), SNOW, "plain", 0.025)
m = Model("hut", 0.5, 0.5, True)
m.box(1.9, 1.7, 1.8, (0, 0.95, 0), col=0xD8503F, mat="plain", edge=0.04)
for x in (-0.65, 0, 0.65):
    m.box(0.07, 1.6, 0.05, (x, 0.95, 0.91), col=0xB03A2C, mat="plain", edge=0.01)
m.box(0.6, 1.2, 0.08, (0.3, 0.8, 0.93), col=0xF3E6CF, mat="plain", edge=0.02)
m.box(0.42, 0.38, 0.05, (-0.52, 1.2, 0.93), col=0xFFC766, mat="glow", edge=0.004, much=0)
m.box(2.3, 0.12, 2.2, (0, 1.9, 0), (0.12, 0, 0), 0x5A3420, "plain", 0.03)
m.box(2.35, 0.26, 2.25, (0, 2.05, 0), (0.12, 0, 0), SNOW, "plain", 0.12)
m.cyl(0.09, 0.09, 0.9, (-0.6, 1.9, -0.5), col=0x3A3F50, n=8)
for s in (-1, 1):
    m.box(0.12, 0.12, 2.3, (s * 0.8, 0.08, 0), col=TRUNK, mat="plain", edge=0.02)

# ---------- ridge ----------
for k in range(2):
    m = Model("spire_%d" % k, 0.45, 0.6, True)
    for i, (x, z, r, h) in enumerate(((0, 0, 0.85, 3.4 + k * 0.9), (0.6, 0.25, 0.5, 1.9), (-0.55, 0.3, 0.55, 2.3 - k * 0.6))):
        crystal(m, (x, 0, z), r, h, 0x5B6076, 0x8D93AB, 50 + i + k * 4, ((-0.05, 0.03)[i % 2], 0.02), 7, 0.28)
        m.ball(r * 0.42, (x + (-0.05, 0.03)[i % 2] * h, h, z + 0.02 * h), SNOW, n=10, sy=0.5)
        m.ball(r * 0.5, (x + 0.1, h * 0.7, z + r * 0.42), SNOW, n=9, sy=0.35, sx=1.2)
    m.ball(1.25, (0, -0.1, 0.1), SNOW, n=14, sy=0.32)

# ---------- the gate at the end of a zone ----------
m = Model("gate", 0.45, 0.6, True)
for s in (-1, 1):
    m.lathe([(0.34, 0), (0.26, 0.4), (0.24, 5.0), (0.27, 5.1), (0.001, 5.12)], 10, (s * 5.2, 0, 0), (0, 0, 0), 0x9A5F38)
    m.ball(0.36, (s * 5.2, 5.15, 0), SNOW, n=12, sy=0.55)
    m.ball(1.1, (s * 5.2, 0, 0), SNOW, n=14, sy=0.45)
    m.box(0.16, 1.5, 0.16, (s * 4.7, 4.3, 0), (0, 0, s * 0.75), 0x9A5F38, "plain", 0.03)
    m.lathe([(0.12, 0), (0.18, 0.3)], 6, (s * 4.45, 3.2, 0.1), (0, 0, 0), 0xFFD27A, "glow", smooth=False)
    m.lathe([(0.24, 0), (0.05, 0.18)], 6, (s * 4.45, 3.48, 0.1), (0, 0, 0), 0x2E3448, smooth=False)
m.box(11.2, 0.34, 0.34, (0, 4.85, 0), col=0x9A5F38, mat="plain", edge=0.06)
m.ball(1.0, (0, 5.02, 0), SNOW, n=18, sx=5.4, sy=0.17, sz=0.24)
for i in range(22):
    x = -4.4 + i * 0.4
    y = 4.55 - 0.5 * (1 - (x / 4.4) ** 2)
    c = [0xFF4B3E, 0xFFD23F, 0x46C979, 0x3F8CFF, 0xE83E8C][i % 5]
    m.add([(x - 0.17, y, 0.06), (x + 0.17, y, 0.06), (x, y - 0.46, 0.08)], [[2, 1, 0], [0, 1, 2]], lin(c), "plain", False)


# ---------- unlockable characters ----------
# They share the skiers' joints. Skis, and the scarf's loose end, are borrowed from the boy.
TEAL = 0x35C4C4


def eyes(m, x, y, z, r, look=0.0):
    for s in (-1, 1):
        m.ball(r, (s * x, y, z), 0xFFFFFF, n=12, sz=0.6)
        m.ball(r * 0.5, (s * (x - look), y, z + r * 0.45), DARK, n=9, sz=0.6)
        m.ball(r * 0.17, (s * (x - look) - r * 0.18, y + r * 0.2, z + r * 0.72), 0xFFFFFF, n=5)


def neck(m, y, r=0.17, col=TEAL):
    m.pipe([(math.cos(i / 18 * TAU) * r, y, 0.03 + math.sin(i / 18 * TAU) * r) for i in range(19)], 0.075, col, "plain", 8)


def pole(m, s):
    m.pipe([(s * 0.17, -0.08, 0.6), (s * 0.4, -0.86, -0.42)], 0.017, METAL, "plain", 6)
    m.lathe([(0.0, 0), (0.075, 0.004), (0.0, 0.03)], 10, (s * 0.385, -0.81, -0.355), (0.9, 0, s * 0.2), 0xFFD23F)


def limbs(who, arm, thigh, shin):
    for s, side in ((1, "r"), (-1, "l")):
        arm(Model("%s_arm_%s" % (who, side), 0.35, 0.2), s)
    thigh(Model(who + "_thigh", 0.3, 0.15))
    shin(Model(who + "_shin", 0.3, 0.2))


BLACK, BEAK = 0x252B42, 0xFF9A1F
m = Model("penguin_top", 0.35, 0.25)
clay(m, ball((0, 0.1, -0.02), 0.34, (1, 1.28, 0.92)) + ball((0, -0.12, -0.02), 0.31), BLACK, 0.028, 620)
m.ball(0.3, (0, 0.06, 0.1), 0xFFFFFF, n=18, sx=0.88, sy=1.22, sz=0.84)
neck(m, 0.47, 0.19)
m.ball(0.12, (0, -0.32, -0.26), BLACK, n=9, sy=0.5, sz=1.3)
m = Model("penguin_head", 0.35, 0.2)
m.ball(0.29, (0, 0.27, 0.02), BLACK, n=20)
for s in (-1, 1):
    m.ball(0.15, (s * 0.105, 0.29, 0.165), 0xFFFFFF, n=14, sz=0.75, sy=1.1)
    m.ball(0.05, (s * 0.19, 0.18, 0.2), 0xFFB3A0, n=8, sz=0.6)
eyes(m, 0.1, 0.31, 0.285, 0.06, 0.012)
m.lathe([(0.085, 0), (0.05, 0.12), (0.004, 0.2)], 10, (0, 0.225, 0.26), (math.pi / 2 + 0.15, 0, 0), BEAK, sz=0.6)


def arm(m, s):
    clay(m, [((s * 0.17 * t * t + s * 0.09 * math.sin(t * 3), -0.2 * t, 0.52 * t), 0.105 - 0.05 * abs(t - 0.35), (0.5, 1.1, 1.0)) for t in [i / 9 for i in range(10)]], BLACK, 0.02, 260)
    pole(m, s)


def shin(m):
    m.pipe([(0, 0, 0), (0, -0.42, 0)], 0.05, BEAK, "plain", 8)
    for i in (-1, 0, 1):
        m.ball(0.06, (i * 0.065, -0.45, 0.1), BEAK, n=8, sy=0.5, sz=2)


limbs("penguin", arm, lambda m: clay(m, tube((0, 0.05, 0), (0, -0.2, 0), 0.15, 0.1), BLACK, 0.024, 160) or m.pipe([(0, -0.15, 0), (0, -0.4, 0)], 0.05, BEAK, "plain", 8), shin)

COAL = 0x2A2C36
m = Model("snowman_top", 0.35, 0.25)
m.ball(0.37, (0, -0.06, 0), SNOW, n=20)
m.ball(0.29, (0, 0.32, 0), SNOW, n=18)
for y, z in ((0.0, 0.365), (0.24, 0.285), (0.38, 0.28)):
    m.ball(0.035, (0, y, z), COAL, n=7)
neck(m, 0.53)
m = Model("snowman_head", 0.35, 0.2)
m.ball(0.26, (0, 0.26, 0.03), SNOW, n=20)
m.lathe([(0.05, 0), (0.004, 0.32)], 8, (0, 0.25, 0.26), (math.pi / 2, 0, 0), 0xFF8A2A)
for s in (-1, 1):
    m.ball(0.036, (s * 0.095, 0.34, 0.255), COAL, n=8)
for i in range(5):
    a = (i - 2) * 0.42
    m.ball(0.02, (math.sin(a) * 0.14, 0.2 - math.cos(a) * 0.055, 0.265 - abs(i - 2) * 0.008), COAL, n=6)


def arm(m, s):
    m.pipe([(0, 0, 0), (s * 0.12, -0.13, 0.22), (s * 0.17, -0.2, 0.52)], 0.03, TRUNK, "plain", 6, 0.024)
    for a in (-0.07, 0.0, 0.07):
        m.pipe([(s * 0.17, -0.2, 0.5), (s * 0.17 + a, -0.17, 0.62)], 0.014, TRUNK, "plain", 5)
    pole(m, s)


def shin(m):
    m.ball(0.14, (0, -0.1, 0), SNOW, n=12, sy=1.2)
    clay(m, tube((0, -0.27, 0), (0, -0.4, 0), 0.11, 0.1) + tube((0, -0.41, -0.03), (0, -0.41, 0.16), 0.09, 0.08), COAL, 0.022, 260)


limbs("snowman", arm, lambda m: m.ball(0.15, (0, -0.16, 0), SNOW, n=12, sy=1.4), shin)

DOG, BUN = 0xD9633A, 0xEBB565
m = Model("hotdog_top", 0.35, 0.25)
clay(m, tube((0, -0.24, 0.05), (0, 0.55, 0.03), 0.2, 0.2), DOG, 0.026, 480)
for s in (-1, 1):
    clay(m, tube((s * 0.2, -0.22, -0.06), (s * 0.2, 0.4, -0.06), 0.18, 0.17), BUN, 0.028, 420, lambda x, y, z: lin(0xFFE6B8) if z > 0.06 else None)
m.pipe([(0.09 * (1 if i % 2 else -1), -0.24 + i * 0.09, 0.262 - 0.03 * (i % 2)) for i in range(9)], 0.032, 0xFFD21F, "plain", 7)
m = Model("hotdog_head", 0.35, 0.2)
clay(m, tube((0, -0.05, 0.0), (0, 0.32, 0.0), 0.2, 0.19), DOG, 0.024, 460)
eyes(m, 0.085, 0.27, 0.165, 0.075, 0.018)
m.pipe([(math.sin(a) * 0.1, 0.14 - math.cos(a) * 0.05, 0.196 - 0.02 * abs(a)) for a in (-1.1, -0.55, 0, 0.55, 1.1)], 0.016, 0x7A2418, "plain", 6)
for s in (-1, 1):
    m.pipe([(s * 0.03, 0.375, 0.19), (s * 0.13, 0.4, 0.15)], 0.017, 0x7A2418, "plain", 6)
m = Model("hotdog_tail", 0, 0.1)
m.ball(0.03, (0, 0, 0.05), BUN, n=5)


def arm(m, s):
    m.pipe([(0, 0, 0), (s * 0.18, -0.2, 0.18), (s * 0.17, -0.2, 0.46)], 0.042, DOG, "plain", 8)
    clay(m, ball((s * 0.17, -0.2, 0.52), 0.1) + ball((s * 0.08, -0.15, 0.5), 0.045), 0xFFFFFF, 0.02, 200)
    pole(m, s)


def shin(m):
    m.pipe([(0, 0.02, 0), (0, -0.36, 0)], 0.05, DOG, "plain", 8)
    clay(m, tube((0, -0.4, -0.04), (0, -0.41, 0.17), 0.095, 0.1), 0xE0343C, 0.022, 240)
    m.box(0.17, 0.035, 0.32, (0, -0.48, 0.06), col=0xFFFFFF, mat="plain", edge=0.01)


limbs("hotdog", arm, lambda m: m.pipe([(0, 0.05, 0), (0, -0.42, 0)], 0.055, DOG, "plain", 8), shin)

m = Model("imp_top", 0.3, 0.3)  # the yeti on skis
b = ball((0, 0.02, -0.02), 0.33, (1.05, 1.0, 0.9)) + ball((0, 0.28, 0.0), 0.28, (1.1, 0.95, 0.9))
clay(m, b, FUR, 0.035, 520, furry(-0.3, 0.3))
tufts(m, b, FUR, 200, 0.16, 21)
neck(m, 0.52, 0.2)
m = Model("imp_head", 0.3, 0.2)
b = ball((0, 0.27, 0.02), 0.31, (1.05, 1, 0.92))
clay(m, b, FUR, 0.035, 420, furry(-0.1, 0.2))
tufts(m, b, FUR, 170, 0.14, 22, lambda x, y, z: not (z > 0.16 and abs(x) < 0.23 and 0.04 < y < 0.48))
clay(m, ball((0, 0.27, 0.19), 0.215, (1.1, 1.0, 0.6)) + ball((0, 0.18, 0.24), 0.12, (1.4, 0.75, 0.8)), HIDE, 0.022, 480)
eyes(m, 0.095, 0.35, 0.31, 0.07, 0.012)
m.ball(0.036, (0, 0.265, 0.345), HIDE2, n=8, sx=1.5, sy=0.8)
m.pipe([(math.sin(a) * 0.1, 0.2 - math.cos(a) * 0.05, 0.335 - 0.03 * abs(a)) for a in (-1, -0.5, 0, 0.5, 1)], 0.013, 0x2A2140, "plain", 5)
for s in (-1, 1):
    m.cyl(0.024, 0.003, 0.075, (s * 0.06, 0.155, 0.335), (0, 0, 0), 0xFFFFFF, n=6)
    m.pipe([(s * 0.2, 0.5, 0.03), (s * 0.29, 0.58, 0.04), (s * 0.3, 0.71, 0.07)], 0.055, 0xE9DCC0, "plain", 8, 0.008)


def arm(m, s):
    b = tube((0, 0, 0), (s * 0.2, -0.2, 0.12), 0.115, 0.1) + tube((s * 0.2, -0.2, 0.12), (s * 0.17, -0.2, 0.42), 0.1, 0.09)
    clay(m, b, FUR, 0.024, 320, furry(-0.3, 0.0))
    tufts(m, b, FUR, 60, 0.12, 23 + s)
    clay(m, ball((s * 0.17, -0.2, 0.53), 0.105) + ball((s * 0.08, -0.16, 0.5), 0.05), HIDE, 0.02, 220)
    pole(m, s)


def shin(m):
    clay(m, tube((0, 0, 0), (0, -0.34, 0), 0.12, 0.125), FUR, 0.024, 200, furry(-0.5, 0))
    clay(m, ball((0, -0.42, 0.06), 0.12, (1.1, 0.6, 1.5)), HIDE, 0.022, 200)


limbs("imp", arm, lambda m: clay(m, tube((0, 0.02, 0), (0, -0.4, 0), 0.15, 0.125), FUR, 0.026, 200, furry(-0.5, 0.1)), shin)

# ---------- hats: the origin sits on top of the head ----------
m = Model("hat_propeller", 0.3, 0.2)
n = 24
v, c = [], []
for j in range(7):
    a = j / 6 * math.pi / 2
    for i in range(n):
        v.append((math.cos(i / n * TAU) * math.cos(a) * 0.335, -0.17 + math.sin(a) * 0.32, math.sin(i / n * TAU) * math.cos(a) * 0.335))
cc = [0xFF4B3E, 0xFFD23F, 0x3F8CFF, 0x46C979]
for i in range(n):
    for j in range(6):
        q = [j * n + i, (j + 1) * n + i, (j + 1) * n + (i + 1) % n, j * n + (i + 1) % n]
        m.add([v[k] for k in q], [[0, 1, 2, 3]], lin(cc[i // 3 % 4]), "plain", False)
m.pipe([(0, 0.13, 0), (0, 0.3, 0)], 0.022, METAL, "plain", 6)
m.ball(0.04, (0, 0.31, 0), 0xFF4B3E, n=8)
m = Model("hat_blades", 0.1, 0.1)  # turns on the propeller hat, at 0.3
for s in (-1, 1):
    m.box(0.3, 0.02, 0.1, (s * 0.17, 0, 0), (s * 0.35, 0, 0), 0xFFD23F, "plain", 0.004)
m = Model("hat_cone", 0.3, 0.2)
m.box(0.62, 0.05, 0.62, (0, -0.09, 0), col=0xFF7A1F, mat="plain", edge=0.02, much=0)
for y0, y1, col in ((-0.07, 0.1, 0xFF7A1F), (0.1, 0.24, 0xFFFFFF), (0.24, 0.38, 0xFF7A1F), (0.38, 0.48, 0xFFFFFF), (0.48, 0.62, 0xFF7A1F)):
    r = lambda y: 0.25 - (y + 0.07) * 0.31
    m.lathe([(r(y0), y0), (r(y1), y1)], 20, (0, 0, 0), (0, 0, 0), col)
m.lathe([(0.036, 0.62), (0.0, 0.625)], 12, (0, 0, 0), (0, 0, 0), 0xFF7A1F)
m = Model("hat_crown", 0.25, 0.2)
n = 30
for inner in (0, 1):
    R_ = 0.29 - inner * 0.02
    v = [(math.cos(i / n * TAU) * R_, -0.08, math.sin(i / n * TAU) * R_) for i in range(n)] + [(math.cos(i / n * TAU) * R_ * 1.12, 0.1 + 0.17 * abs(1 - (i % 5) / 2.5), math.sin(i / n * TAU) * R_ * 1.12) for i in range(n)]
    f = [[i, n + i, n + (i + 1) % n, (i + 1) % n] for i in range(n)]
    m.add(v, f if not inner else [q[::-1] for q in f], lin(0xFFC21F), "plain", False)
for i in range(6):
    a = i / 6 * TAU
    m.ball(0.036, (math.cos(a) * 0.325, 0.28, math.sin(a) * 0.325), 0xFFE58A, n=8)
    a += TAU / 12
    m.ball(0.04, (math.cos(a) * 0.3, 0.0, math.sin(a) * 0.3), [0xE0343C, 0x3F8CFF, 0x46C979][i % 3], n=8)
m = Model("beanie", 0.3, 0.2)  # what comes back up
m.lathe([(0.3, 0), (0.29, 0.1), (0.2, 0.24), (0.001, 0.3)], 18, (0, 0, 0), (0, 0, 0), 0xE0343C)
m.pipe([(math.cos(i / 20 * TAU) * 0.3, 0.02, math.sin(i / 20 * TAU) * 0.3) for i in range(21)], 0.06, 0xFFFFFF, "plain", 7)
m.ball(0.12, (0, 0.36, 0), 0xFFFFFF, n=10)

m = Model("post", 0.4, 0.4, True)  # a trail sign; the game writes on the board
for s in (-1, 1):
    m.cyl(0.1, 0.09, 2.7, (s * 1.35, 0, -0.35), (0, 0, 0), 0x8A5A3C, n=9)
    m.ball(0.15, (s * 1.35, 2.72, -0.35), SNOW, n=9, sy=0.6)
    m.ball(0.42, (s * 1.35, 0, -0.35), SNOW, n=12, sy=0.45)
m.box(3.5, 1.7, 0.12, (0, 1.75, -0.2), (-0.55, 0, 0), 0xC98B55, "plain", 0.04)
m.ball(1.0, (0, 2.5, -0.66), SNOW, n=16, sx=1.72, sy=0.1, sz=0.14)


# ---------- special jackets: they replace the top and arms of the girl and boy ----------
# The scarf is the boy's color; the game dyes it for the girl.
RAIN, WOOL, CREAM = 0xFFD21F, 0xC4242E, 0xFFF3DC


def scarf_ring(m):
    m.pipe([(math.cos(i / 20 * TAU) * 0.15, 0.53, 0.045 + math.sin(i / 20 * TAU) * 0.15) for i in range(21)], 0.078, TEAL, "plain", 9)
    m.ball(0.08, (0.1, 0.49, 0.2), TEAL, "plain", 10)


def rain_shape(m, y=0.0):
    rows = [(0.2, -0.29, 0xE8B400), (0.33, -0.31, 0xE8B400), (0.33, -0.31, RAIN), (0.31, -0.2, RAIN), (0.27, 0.0, RAIN), (0.255, 0.27, RAIN), (0.245, 0.36, RAIN), (0.215, 0.45, RAIN), (0.14, 0.52, RAIN), (0.0, 0.53, RAIN)]
    m.lathe([(r, h + y) for r, h, _ in rows], 20, (0, 0, 0), (0.05, 0, 0), RAIN, cols=[c for *_, c in rows], sz=0.9)
    m.box(0.07, 0.72, 0.02, (0, 0.06 + y, 0.262), (0.09, 0, 0), 0xE8B400, "plain", 0.004, 0)
    for k in range(4):
        m.ball(0.026, (0, 0.27 - k * 0.15 + y, 0.262 + 0.013 * k), DARK, n=8, sz=0.5)
    for s in (-1, 1):
        m.box(0.13, 0.03, 0.02, (s * 0.16, -0.08 + y, 0.235), (0.1, s * 0.6, 0), 0xE8B400, "plain", 0.004, 0)
    m.ball(0.2, (0, 0.46 + y, -0.17), RAIN, n=14, sy=0.7, sz=0.62)  # the hood, down


def wool_shape(m, y=0.0):
    def ring(z, r, col, amp, n=36):  # a knitted zigzag
        m.pipe([(math.cos(i / n * TAU) * r, z + (amp if i % 2 else -amp) + y, math.sin(i / n * TAU) * r * 0.9) for i in range(n + 1)], 0.011, col, "plain", 4)
    rows = [(0.2, -0.2, 0x2F7D4F), (0.27, -0.215, 0x2F7D4F), (0.274, -0.14, 0x2F7D4F), (0.262, -0.14, WOOL), (0.255, 0.02, WOOL), (0.25, 0.27, WOOL), (0.245, 0.36, WOOL), (0.215, 0.45, WOOL), (0.14, 0.52, WOOL), (0.0, 0.53, WOOL)]
    m.lathe([(r, h + y) for r, h, _ in rows], 20, (0, 0, 0), (0.05, 0, 0), WOOL, cols=[c for *_, c in rows], sz=0.9)
    ring(-0.1, 0.268, CREAM, 0.018)
    ring(0.33, 0.252, CREAM, 0.018)
    # Him, in wool
    m.ball(0.135, (0, 0.1 + y, 0.2), 0x9FD3F0, n=16, sz=0.5, sy=1.05)
    m.ball(0.088, (0, 0.085 + y, 0.245), 0x3B63B5, n=14, sz=0.45, sy=0.95)
    for s in (-1, 1):
        m.pipe([(s * 0.085, 0.19 + y, 0.22), (s * 0.13, 0.235 + y, 0.215), (s * 0.125, 0.285 + y, 0.21)], 0.02, CREAM, "plain", 6, 0.005)
        m.ball(0.031, (s * 0.035, 0.12 + y, 0.283), 0xFFFFFF, n=8, sz=0.5)
        m.ball(0.013, (s * 0.032, 0.118 + y, 0.299), DARK, n=6, sz=0.5)
        m.cyl(0.011, 0.001, 0.03, (s * 0.025, 0.022 + y, 0.287), (0, 0, 0), 0xFFFFFF, n=5)
    m.pipe([(-0.05, 0.045 + y, 0.282), (0, 0.03 + y, 0.29), (0.05, 0.045 + y, 0.282)], 0.008, 0x2A1030, "plain", 5)
    m.ball(0.022, (0, 0.085 + y, 0.292), 0xE0343C, n=8)  # a red nose, for the holidays


for name, shape, col, cuff in (("rain", rain_shape, RAIN, 0xE8B400), ("wool", wool_shape, WOOL, 0x2F7D4F)):
    m = Model(name + "_top", 0.45, 0.25)
    shape(m)
    scarf_ring(m)
    for s, side in ((1, "r"), (-1, "l")):
        m = Model("%s_arm_%s" % (name, side), 0.4, 0.2)
        clay(m, tube((0, 0, 0), (s * 0.2, -0.2, 0.1), 0.116, 0.102) + tube((s * 0.2, -0.2, 0.1), (s * 0.17, -0.2, 0.42), 0.102, 0.094), col, 0.02, 420)
        m.lathe([(0.1, 0), (0.11, 0.01), (0.11, 0.07), (0.098, 0.08)], 12, (s * 0.171, -0.2, 0.37), (math.pi / 2, 0, 0), cuff)
        clay(m, ball((s * 0.17, -0.2, 0.52), 0.1, (0.9, 0.95, 1.15)) + ball((s * 0.09, -0.16, 0.5), 0.045), DARK, 0.018, 220)
        pole(m, s)

# ---------- the same, on hangers: the origin is the peg ----------


def hanger(m):
    m.pipe([(0, -0.02, 0.1), (0.045, 0.02, 0.1), (0.03, 0.07, 0.1), (-0.03, 0.06, 0.1), (0, -0.04, 0.1), (0, -0.12, 0.1)], 0.012, METAL, "plain", 5)
    m.pipe([(-0.2, -0.2, 0.1), (0, -0.12, 0.1), (0.2, -0.2, 0.1)], 0.02, 0x9A6238, "plain", 6)


def sleeves(m, col, cuff):
    for s in (-1, 1):
        clay(m, tube((s * 0.22, -0.25, 0.1), (s * 0.29, -0.68, 0.14), 0.1, 0.085), col, 0.022, 260)
        m.lathe([(0.085, 0), (0.094, 0.01), (0.094, 0.06), (0.085, 0.07)], 12, (s * 0.292, -0.76, 0.145), (0, 0, s * 0.12), cuff)


for name in ("coat", "rain", "wool"):
    m = Model("hang_" + name, 0.45, 0.3)
    hanger(m)
    m.move(z=0.1, s=0.95)
    if name == "coat":  # the boy's jacket; the game dyes it
        c, w = 0xFF4B3E, 0xFFFFFF
        rows = [(0.2, -0.82, DARK), (0.268, -0.83, DARK), (0.27, -0.77, DARK), (0.27, -0.77, c), (0.25, -0.48, c), (0.25, -0.48, w), (0.25, -0.35, w), (0.246, -0.35, c), (0.245, -0.26, c), (0.2, -0.17, c), (0.12, -0.12, c), (0.1, -0.13, DARK), (0.0, -0.15, DARK)]
        m.lathe([(r, y) for r, y, _ in rows], 20, (0, 0, 0), (0, 0, 0), c, cols=[k for *_, k in rows], sz=0.62)
        m.box(0.02, 0.6, 0.02, (0, -0.5, 0.162), (0, 0, 0), 0xE9EDF6, "plain", 0.004, 0)
    else:
        (rain_shape if name == "rain" else wool_shape)(m, -0.63)
    m.move()
    sleeves(m, {"coat": 0xFF4B3E, "rain": RAIN, "wool": WOOL}[name], {"coat": 0xFFFFFF, "rain": 0xE8B400, "wool": 0x2F7D4F}[name])

m = Model("hang_scarf", 0.35, 0.2)  # teal; the game dyes it
for s, long in ((-1, 0.62), (1, 0.78)):
    pts = [(s * 0.02, 0.02, 0.07), (s * 0.055, -0.03, 0.09)] + [(s * (0.075 + 0.012 * math.sin(k * 1.3)), -0.03 - k * long / 6, 0.09 + 0.012 * math.sin(k * 1.7)) for k in range(1, 7)]
    for (x0, y0, z0), (x1, y1, z1) in zip(pts, pts[1:]):
        m.box(0.13, math.dist((x0, y0), (x1, y1)) + 0.012, 0.035, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (0, 0, math.atan2(x0 - x1, y0 - y1) * -1), TEAL, "plain", 0.012, 0.04)
    for k in range(5):
        m.pipe([(pts[-1][0] - 0.05 + k * 0.025, pts[-1][1] - 0.01, pts[-1][2]), (pts[-1][0] - 0.055 + k * 0.027, pts[-1][1] - 0.08, pts[-1][2] + 0.01)], 0.009, 0xFFFFFF, "plain", 4)

# ---------- two more hats ----------
m = Model("hat_viking", 0.35, 0.2)
IRON, BRASS = 0x9AA3B5, 0xD9A441
m.lathe([(max(1e-4, math.cos(a) * 0.335), -0.15 + math.sin(a) * 0.36) for a in [i / 8 * math.pi / 2 for i in range(9)]], 22, (0, 0, 0), (0, 0, 0), IRON)
m.lathe([(0.325, -0.19), (0.355, -0.18), (0.355, -0.09), (0.325, -0.08)], 22, (0, 0, 0), (0, 0, 0), BRASS)
m.pipe([(0, -0.1 + math.sin(a) * 0.32, math.cos(a) * 0.342) for a in [0.05 + i / 10 * (math.pi - 0.1) for i in range(11)]], 0.032, BRASS, "plain", 6)
for i in range(10):
    a = i / 10 * TAU + 0.31
    m.ball(0.02, (math.cos(a) * 0.356, -0.135, math.sin(a) * 0.356), 0xFFE2A0, n=6)
for s in (-1, 1):
    m.cyl(0.085, 0.075, 0.07, (s * 0.3, 0.02, 0), (0, 0, -s * 1.25), BRASS, n=12)
    m.pipe([(s * 0.35, 0.035, 0), (s * 0.46, 0.08, 0), (s * 0.53, 0.19, 0.01), (s * 0.53, 0.32, 0.03), (s * 0.48, 0.42, 0.06)], 0.07, 0xF6EBD2, "plain", 10, 0.008)

m = Model("hat_wizard", 0.35, 0.2)
NIGHT = 0x4A32A8
m.lathe([(0.3, -0.13), (0.5, -0.15), (0.52, -0.135), (0.5, -0.115), (0.3, -0.09)], 26, (0, 0, 0), (0.05, 0, 0.04), NIGHT)
pts, n = [(0, -0.12, 0, 0.31), (0.0, 0.1, 0, 0.245), (0.01, 0.3, -0.01, 0.18), (0.03, 0.48, -0.03, 0.125), (0.09, 0.62, -0.06, 0.08), (0.18, 0.7, -0.09, 0.045), (0.27, 0.7, -0.1, 0.008)], 18
v = [(x + math.cos(i / n * TAU) * r * (1 if k < 4 else 0.75), y + (math.cos(i / n * TAU) * -r * 0.7 if k >= 4 else 0), z + math.sin(i / n * TAU) * r) for k, (x, y, z, r) in enumerate(pts) for i in range(n)]
m.add(v, [[k * n + i, (k + 1) * n + i, (k + 1) * n + (i + 1) % n, k * n + (i + 1) % n] for k in range(len(pts) - 1) for i in range(n)], vary(NIGHT, 0.05), "plain", True)
m.lathe([(0.3, -0.1), (0.318, -0.095), (0.3, -0.02), (0.285, -0.02)], 22, (0, 0, 0), (0, 0, 0), 0xFFC21F)


def star(m, at, r, rot):
    p = [(0, 0, 0.018)] + [(math.sin(i * TAU / 10) * (r if i % 2 == 0 else r * 0.45), math.cos(i * TAU / 10) * (r if i % 2 == 0 else r * 0.45), 0) for i in range(10)]
    m.add(p, [[0, 1 + (i + 1) % 10, 1 + i] for i in range(10)], lin(0xFFE25A), "plain", False, None, at, rot)


for y, a, r in ((0.08, 0.35, 0.075), (0.16, -0.7, 0.055), (0.3, 0.1, 0.06), (0.05, 1.7, 0.07), (0.05, -1.9, 0.07), (0.24, 2.6, 0.06), (0.4, 1.2, 0.04), (0.42, -0.6, 0.04)):
    q = 0.262 - y * 0.32 + 0.012
    star(m, (math.sin(a) * q, y, math.cos(a) * q), r, (-0.33, a, 0))
m.ball(0.035, (0.28, 0.69, -0.1), 0xFFE25A, n=8)

# ---------- prizes from the ski jump: a daredevil's helmet, a medal, and the stand they hang on ----------
# The cape is made in the game, because it has to flutter.
m = Model("hat_daredevil", 0.35, 0.2)
SHELL, NAVY, CRIMSON = 0xFFFFFF, 0x24479E, 0xD8262F
m.lathe([(0.3, -0.24), (0.37, -0.23), (0.385, -0.12), (0.38, 0.02), (0.34, 0.15), (0.26, 0.245), (0.14, 0.3), (0.0, 0.315)], 26, (0, 0, 0), (0, 0, 0), SHELL)
m.lathe([(0.372, -0.245), (0.398, -0.235), (0.402, -0.19), (0.38, -0.18)], 26, (0, 0, 0), (0, 0, 0), NAVY)
DOME = [(0.38, -0.12), (0.38, 0.02), (0.34, 0.15), (0.26, 0.245), (0.14, 0.3), (0.0, 0.315)]
for x, c, w in ((0, NAVY, 0.036), (-0.1, CRIMSON, 0.022), (0.1, CRIMSON, 0.022)):  # stripes from front to back
    side = []
    for (r0, y0), (r1, y1) in zip(DOME, DOME[1:]):  # follows the shell
        for t in (0, 0.25, 0.5, 0.75):
            r_ = r0 + (r1 - r0) * t
            if r_ > abs(x) + 0.02:
                side.append((x, y0 + (y1 - y0) * t + 0.004, math.sqrt(r_ * r_ - x * x) + 0.004))
    m.pipe(side + [(x, y, -z) for x, y, z in side[::-1]], w, c, "plain", 7)
star(m, (0, 0.09, 0.415), 0.13, (-0.32, 0, 0))
for s_ in (-1, 1):
    star(m, (s_ * 0.386, 0.0, 0.0), 0.11, (0, s_ * math.pi / 2, 0))
    m.ball(0.035, (s_ * 0.38, -0.2, 0.06), 0xD9A441, n=8)
m.pipe([(-0.38, -0.12, 0.1), (-0.29, -0.1, 0.3), (0, -0.09, 0.425), (0.29, -0.1, 0.3), (0.38, -0.12, 0.1)], 0.026, NAVY, "plain", 7)  # the peak

m = Model("medal", 0.25, 0.1)  # the origin is the front of the neck
GOLD = 0xFFC21F
for s_ in (-1, 1):
    m.pipe([(s_ * 0.13, 0.03, -0.05), (s_ * 0.105, -0.06, 0.02), (s_ * 0.05, -0.19, 0.045), (0, -0.29, 0.05)], 0.024, CRIMSON, "plain", 6)
    m.pipe([(s_ * 0.108, 0.03, -0.045), (s_ * 0.083, -0.06, 0.028), (s_ * 0.03, -0.19, 0.052), (0, -0.27, 0.055)], 0.011, 0xFFFFFF, "plain", 5)
m.cyl(0.115, 0.115, 0.035, (0, -0.39, 0.035), (math.pi / 2, 0, 0), GOLD, n=26)
m.lathe([(0.1, 0.0), (0.118, 0.008), (0.118, 0.03), (0.1, 0.034)], 26, (0, -0.39, 0.045), (math.pi / 2, 0, 0), 0xE89A10)
star(m, (0, -0.39, 0.078), 0.075, (0, 0, 0))
m.ball(0.022, (0, -0.275, 0.055), GOLD, n=8)

m = Model("stand", 0.4, 0.4)  # a helmet goes on top at y = 1.72, a cape on the left arm, a medal on the right
m.cyl(0.045, 0.036, 1.56, (0, 0.06, 0), (0, 0, 0), 0x8A5230, n=10)
for k in range(3):
    a = k / 3 * TAU + 0.5
    m.pipe([(0, 0.22, 0), (math.cos(a) * 0.2, 0.12, math.sin(a) * 0.2), (math.cos(a) * 0.34, 0.03, math.sin(a) * 0.34)], 0.036, 0x6E3F22, "plain", 7)
m.ball(0.17, (0, 1.68, 0), 0xE0B27A, n=14, sy=0.9)
for s_ in (-1, 1):
    m.pipe([(0, 1.42, 0), (s_ * 0.2, 1.44, 0.02), (s_ * 0.36, 1.47, 0.05), (s_ * 0.4, 1.54, 0.07)], 0.026, 0x8A5230, "plain", 7)
    m.ball(0.04, (s_ * 0.4, 1.55, 0.07), 0xE0B27A, n=8)

# ---------- the crowd at the ski jump ----------
# Hundreds are drawn at once, so few triangles each. Every pure color stands for a piece of clothing that the game
# gives each fan their own color for; grays stay as they are. The feet are at the origin.
F_COAT, F_TRIM, F_SKIN, F_PANTS, F_HAIR, F_HAT, F_DARK = 0xFF0000, 0x00FF00, 0x0000FF, 0xFFFF00, 0x00FFFF, 0xFF00FF, 0x2C2C2C


def fan(name, coat, head=0.235):
    m = Model("fan_" + name, 0.6, 0.35)
    for s in (-1, 1):
        m.lathe([(0.105, 0.1), (0.125, 0.56)], 5, (s * 0.115, 0, 0), (0, 0, 0), F_PANTS)
        m.lathe([(0.115, 0), (0.125, 0.06), (0.08, 0.15)], 6, (s * 0.12, 0, 0.035), (0, 0, 0), F_DARK, sz=1.45)
    m.lathe([(r, y) for r, y, _ in coat], 9, (0, 0, 0), (0, 0, 0), F_COAT, cols=[c for *_, c in coat], sz=0.86)
    m.lathe([(0.13, 1.06), (0.205, 1.08), (0.215, 1.14), (0.17, 1.2)], 8, (0, 0, 0.015), (0, 0, 0), F_TRIM)  # scarf
    m.box(0.1, 0.24, 0.05, (0.09, 0.99, 0.23), (-0.1, 0, 0.12), F_TRIM, "plain", 0.004, 0.05)
    y = 1.17 + head * 0.86
    m.ball(head, (0, y, 0), F_SKIN, n=9, sy=0.96)
    for s in (-1, 1):  # eyes
        m.lathe([(0.038, 0), (0.0, 0.022)], 6, (s * 0.088, y + 0.015, head * 0.9), (math.pi / 2, s * 0.36, 0), F_DARK, sz=1.3)
    m.lathe([(0.042, 0), (0.0, 0.04)], 5, (0, y - 0.035, head * 0.95), (math.pi / 2 + 0.1, 0, 0), F_SKIN)
    m.pipe([(x, y - 0.088 - 0.034 * (1 - (x / 0.075) ** 2), math.sqrt(head ** 2 - x * x - 0.0115) + 0.002) for x in (-0.075, -0.04, 0, 0.04, 0.075)], 0.0135, F_DARK, "plain", 4)  # a smile
    return m, y, head


def puffer(low=0.48):
    seam = 0xC80000
    return [(0.2, low, F_TRIM), (0.262, low + 0.01, F_TRIM), (0.268, low + 0.07, F_TRIM), (0.255, low + 0.075, seam), (0.292, 0.65, F_COAT), (0.262, 0.73, seam), (0.288, 0.81, F_COAT), (0.255, 0.89, seam), (0.262, 0.98, F_COAT), (0.215, 1.09, F_COAT), (0.1, 1.15, F_COAT)]


def knit(m, y, h, pom=True):
    m.lathe([(h * 1.0, y + 0.03), (h * 1.12, y + 0.045), (h * 1.12, y + 0.115)], 9, (0, 0, -0.012), (-0.1, 0, 0), F_TRIM)
    m.lathe([(h * 1.04, y + 0.115), (h * 0.95, y + 0.2), (h * 0.58, y + 0.275), (0, y + 0.295)], 9, (0, 0, -0.012), (-0.1, 0, 0), F_HAT)
    if pom:
        m.ball(0.078, (0, y + 0.325, -0.045), F_TRIM, n=5)


m, y, h = fan("puffer", puffer())
knit(m, y, h)
m.ball(h * 1.02, (0, y - 0.015, -0.085), F_HAIR, n=8, sy=0.95)

m, y, h = fan("long", [(0.2, 0.3, 0xC80000), (0.315, 0.31, 0xC80000), (0.31, 0.38, F_COAT), (0.262, 0.68, F_COAT), (0.27, 0.69, F_TRIM), (0.268, 0.75, F_TRIM), (0.255, 0.76, F_COAT), (0.262, 0.95, F_COAT), (0.215, 1.09, F_COAT), (0.1, 1.15, F_COAT)])
m.ball(h * 1.04, (0, y + 0.055, -0.06), F_HAIR, n=8)
m.lathe([(0.12, -0.4), (0.2, -0.25), (0.235, 0.0), (0.2, 0.1)], 8, (0, y, -0.09), (0.06, 0, 0), F_HAIR, sz=0.75)
m.lathe([(h * 1.06, 0.045), (h * 1.13, 0.06), (h * 1.12, 0.125), (h * 1.02, 0.14)], 9, (0, y, -0.02), (-0.16, 0, 0), F_HAT)  # headband
for s in (-1, 1):
    m.lathe([(0.08, 0), (0.0, 0.055)], 7, (s * h * 1.0, y + 0.0, -0.01), (0, 0, -s * math.pi / 2), F_HAT)

m, y, h = fan("parka", puffer(0.42))
m.ball(h * 1.16, (0, y + 0.02, -0.1), F_COAT, n=9)
m.pipe([(math.sin(a / 9 * TAU) * h * 0.98, y + 0.01 + math.cos(a / 9 * TAU) * h * 1.02, 0.095 - 0.03 * math.cos(a / 9 * TAU)) for a in range(10)], 0.058, 0xE6E6E6, "plain", 5)
m.ball(h * 0.8, (0, y + 0.115, 0.012), F_HAIR, n=7, sy=0.72)  # a fringe

m, y, h = fan("kid", puffer(), 0.285)
knit(m, y, h, False)
for s in (-1, 1):  # a hat with two corners, and a pompom on each
    m.pipe([(s * 0.08, y + 0.2, -0.03), (s * 0.2, y + 0.33, -0.05), (s * 0.3, y + 0.35, -0.05)], 0.12, F_HAT, "plain", 5, 0.04)
    m.ball(0.07, (s * 0.33, y + 0.35, -0.05), F_TRIM, n=5)
m.ball(h * 1.02, (0, y - 0.015, -0.085), F_HAIR, n=8, sy=0.95)

m = Model("fan_arm", 0.35, 0.2)  # hangs from the shoulder
m.lathe([(0.0, 0.085), (0.075, 0.055), (0.1, -0.03), (0.088, -0.2), (0.078, -0.4)], 6, (0, 0, 0), (-0.06, 0, 0), F_COAT)
m.lathe([(0.075, 0), (0.094, 0.012), (0.075, 0.06)], 6, (0, -0.41, 0.032), (0, 0, 0), F_TRIM)
m.ball(0.088, (0, -0.47, 0.036), F_HAT, n=5, sy=1.15)

# In the right hand. Up is down here, because the arm is held high.
m = Model("fan_flag", 0.2, 0.2)
m.pipe([(0, -0.34, 0.09), (0, -1.5, 0.09)], 0.016, 0xD0D0D0, "plain", 5)
for k in range(4):
    for i, c in enumerate((F_HAT, F_TRIM)):
        m.box(0.165, 0.2, 0.014, (0.09 + k * 0.155, -1.38 + i * 0.2 + 0.012 * math.sin(k * 1.8), 0.09 + 0.03 * math.sin(k * 1.8)), (0, 0.32 * math.cos(k * 1.8) * -1, 0), c, "plain", 0.002, 0.04)
m = Model("fan_finger", 0.4, 0.2)
m.box(0.27, 0.27, 0.12, (0, -0.56, 0.036), (0, 0, 0), F_TRIM, "plain", 0.045, 0)
m.box(0.095, 0.36, 0.1, (-0.03, -0.83, 0.036), (0, 0, 0), F_TRIM, "plain", 0.04, 0)
m.box(0.08, 0.17, 0.1, (0.15, -0.62, 0.036), (0, 0, 0.7), F_TRIM, "plain", 0.035, 0)
m = Model("fan_bell", 0.4, 0.2)
m.lathe([(0.03, -0.54), (0.075, -0.56), (0.13, -0.76), (0.115, -0.76), (0.0, -0.62)], 9, (0, 0, 0.036), (0, 0, 0), 0xC4C4C4, sz=0.7)
m.ball(0.035, (0, -0.76, 0.036), F_DARK, n=6)

# ---------- the ski jump's ramp ----------
LOG, LOG2, RAIL = 0x9A5F38, 0x7A4727, 0xD8433A
m = Model("run_arch", 0.5, 0.8)  # over the ramp; the origin is on the track. The game writes on the board, at z = -0.24
for s in (-1, 1):
    m.lathe([(0.23, -7), (0.21, 0), (0.18, 7.3), (0.2, 7.36), (0.001, 7.4)], 9, (s * 3.95, 0, 0), (0, 0, 0), LOG)
    m.ball(0.29, (s * 3.95, 7.4, 0), SNOW, n=10, sy=0.6)
    m.pipe([(s * 3.95, 5.0, 0), (s * 2.7, 6.45, 0)], 0.1, LOG2, "plain", 7)
    m.lathe([(0.21, 5.5), (0.24, 5.52), (0.24, 5.72), (0.21, 5.74)], 9, (s * 3.95, 0, 0), (0, 0, 0), RAIL)
    m.pipe([(s * 3.35, 6.5, -0.1), (s * 3.35, 6.12, -0.1)], 0.018, DARK, "plain", 5)
    m.lathe([(0.2, 0), (0.05, 0.16)], 6, (s * 3.35, 6.05, -0.1), (0, 0, 0), DARK, smooth=False)
    m.lathe([(0.1, 0), (0.15, 0.27)], 6, (s * 3.35, 5.78, -0.1), (0, 0, 0), 0xFFD27A, "glow", smooth=False)
m.lathe([(0.17, -4.4), (0.17, 4.4)], 9, (0, 6.55, 0), (0, 0, math.pi / 2), LOG)
m.box(5.7, 1.25, 0.16, (0, 7.05, -0.14), col=RAIL, mat="plain", edge=0.05)
m.box(5.4, 0.98, 0.06, (0, 7.05, -0.22), col=0xFFF1D6, mat="plain", edge=0.02)
m.ball(1.0, (0, 7.7, -0.12), SNOW, n=16, sx=2.95, sy=0.2, sz=0.26)

m = Model("run_start", 0.5, 0.5)  # the bar you sit on, and a signal on each side. The lamps are added in the game
m.lathe([(0.1, -2.95), (0.1, 2.95)], 10, (0, 0.62, 0), (0, 0, math.pi / 2), 0xF2D9A8)
for s in (-1, 1):
    for k in range(4):
        m.lathe([(0.108, 0), (0.108, 0.26)], 10, (s * (2.86 - k * 0.52), 0.62, 0), (0, 0, s * math.pi / 2), RAIL)
    m.box(0.16, 0.75, 0.2, (s * 1.05, 0.3, 0), col=LOG2, mat="plain", edge=0.02)
    m.box(0.26, 3.1, 0.26, (s * 3.2, 1.2, 0.3), col=LOG, mat="plain", edge=0.04)
    m.box(0.6, 1.45, 0.34, (s * 3.2, 3.05, 0.3), col=DARK, mat="plain", edge=0.06)
    for k in (0.33, -0.33):
        m.lathe([(0.24, 0), (0.24, 0.08), (0.21, 0.08), (0.21, 0)], 12, (s * 3.2, 3.05 + k, 0.12), (-math.pi / 2, 0, 0), DARK)
    m.ball(0.42, (s * 3.2, 3.8, 0.3), SNOW, n=12, sy=0.42, sz=0.65)

m = Model("run_lamp", 0.4, 0.3)  # stands on the rail
m.cyl(0.075, 0.06, 0.1, (0, 0, 0), col=DARK, n=7)
m.lathe([(0.075, 0), (0.105, 0.2)], 6, (0, 0.1, 0), (0, 0, 0), 0xFFFFFF, "glow", smooth=False)
m.lathe([(0.145, 0), (0.03, 0.11)], 6, (0, 0.3, 0), (0, 0, 0), DARK, smooth=False)
m.ball(0.1, (0, 0.38, 0), SNOW, n=7, sy=0.55)

# ---------- two more pairs of skis ----------


def bindings(m, y):
    m.box(0.12, 0.05, 0.13, (0, y, 0.19), col=DARK, mat="plain", edge=0.012)
    m.box(0.12, 0.07, 0.12, (0, y + 0.01, -0.17), col=DARK, mat="plain", edge=0.012)


m = Model("banana_ski", 0.35, 0.2)
n, rows, cc = 5, [], []
line = [-1.0 + i * 0.1 for i in range(24)]
for k, z in enumerate(line):
    e = abs(z - 0.15) / 1.17
    r = 0.115 * max(0.18, (1 - e ** 5)) * (1 if 0 < k < 23 else 0.5)
    y = 0.02 + 0.42 * e ** 2.6
    tip = 1 if k < 2 or k > 21 else 0
    for i in range(n):
        a = i / n * TAU + math.pi / 2
        rows.append((math.cos(a) * r * 1.05, y + math.sin(a) * r * 0.62, z))
        cc.append(lin(0x5A3B1E) if tip else lin(0xFFE24A if i % 2 else 0xFFD21F))
m.add(rows, [[k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i] for k in range(len(line) - 1) for i in range(n)] + [list(range(n))[::-1], [(len(line) - 1) * n + i for i in range(n)]], cc, "plain", False, solid=True)
for x, z, r in ((0.05, -0.55, 0.018), (-0.045, 0.6, 0.022), (0.03, 0.75, 0.014), (-0.04, -0.4, 0.014)):
    m.ball(r, (x, 0.075 + 0.42 * (abs(z - 0.15) / 1.17) ** 2.6, z), 0x8A5A22, n=6, sy=0.35, sz=1.6)
bindings(m, 0.09)

m = Model("bread_ski", 0.4, 0.2)
CRUST = 0xC47A32
clay(m, [((0, 0.02 + 0.10 * (max(0, z - 0.75) / 0.5) ** 2, z), 0.1 * max(0.35, 1 - (abs(z - 0.15) / 1.2) ** 6), (1.0, 0.68, 1.3)) for z in [-0.98 + i * 0.07 for i in range(33)]], CRUST, 0.024, 620, lambda x, y, z: mixc(lin(0xE8B06A), lin(CRUST), (y + 0.05) / 0.08))
for i in range(9):
    z = -0.82 + i * 0.235
    if -0.3 < z < 0.32:
        continue
    m.ball(0.072, (0, 0.077 + 0.10 * (max(0, z - 0.75) / 0.5) ** 2, z), 0xF6DDA8, n=10, sx=0.95, sy=0.22, sz=0.42, rot=(0, 0.75, 0))
bindings(m, 0.1)

# ---------- inside the lodge ----------
LOG, LOG2, PLANK = 0xA9683C, 0x96592F, 0xB57B4A
m = Model("room_wall", 0.5, 0.6)  # 4 m of log wall; the front is at z = 0
for k in range(13):
    m.cyl(0.2, 0.2, 4.0, (-2.0, 0.19 + k * 0.385, -0.17), (0, 0, -math.pi / 2), LOG if k % 2 else LOG2, n=12)
m.box(4.0, 0.2, 0.1, (0, 0.1, 0.05), col=0x7A4727, mat="plain", edge=0.02, much=0.03)
m = Model("room_floor", 0.35, 0.5)  # 4 m wide, 7 m deep
for k in range(8):
    x = -1.75 + k * 0.5
    cut = -0.2 + 6.4 * rnd.random()
    m.box(0.485, 0.06, cut + 0.2, (x, -0.03, cut / 2 - 0.1), col=PLANK, mat="plain", edge=0.01, much=0.22)
    m.box(0.485, 0.06, 6.9 - cut, (x, -0.03, cut + (6.9 - cut) / 2 + 0.01), col=PLANK, mat="plain", edge=0.01, much=0.22)
m = Model("room_beam", 0.4, 0.5)  # along the ceiling, 4 m
m.cyl(0.17, 0.17, 4.0, (-2, 0, 0), (0, 0, -math.pi / 2), 0x7A4727, n=12)

m = Model("rail", 0.4, 0.3)  # six pegs, 0.6 m apart, at the origin's height
m.box(3.8, 0.24, 0.07, (0, 0.02, 0.035), col=0x8A5230, mat="plain", edge=0.02, much=0.04)
for k in range(6):
    m.cyl(0.03, 0.025, 0.17, (-1.5 + k * 0.6, 0.0, 0.05), (math.pi / 2 - 0.25, 0, 0), 0xE0B27A, n=8)
    m.ball(0.04, (-1.5 + k * 0.6, 0.04, 0.215), 0xE0B27A, n=8)
m = Model("shelf", 0.45, 0.4)  # hats stand on y = 0
m.box(3.8, 0.08, 0.62, (0, -0.04, 0.33), col=0x8A5230, mat="plain", edge=0.02, much=0.04)
for x in (-1.6, 0, 1.6):
    m.pipe([(x, -0.45, 0.05), (x, -0.3, 0.1), (x, -0.12, 0.3), (x, -0.08, 0.52)], 0.035, 0x6E3F22, "plain", 7)
for k in range(5):  # a wooden stand for each
    m.cyl(0.15, 0.13, 0.04, (-1.4 + k * 0.7, 0, 0.34), (0, 0, 0), 0xE0B27A, n=16)
    m.ball(0.17, (-1.4 + k * 0.7, 0.12, 0.34), 0xE0B27A, n=14, sy=0.9)
m = Model("rack", 0.45, 0.4)  # five pairs of skis stand here, 0.56 m apart
m.box(3.0, 0.2, 0.08, (0, 2.0, 0.04), col=0x8A5230, mat="plain", edge=0.02, much=0.04)
m.box(3.0, 0.16, 0.34, (0, 0.08, 0.2), col=0x8A5230, mat="plain", edge=0.02, much=0.04)
for k in range(6):
    m.cyl(0.028, 0.024, 0.24, (-1.4 + k * 0.56, 2.0, 0.06), (math.pi / 2 - 0.15, 0, 0), 0xE0B27A, n=8)

m = Model("fireplace", 0.6, 0.8)
STONE = 0x8C8F9C
for y in range(5):
    for s in (-1, 1):
        for x in range(2):
            m.box(0.36, 0.3, 0.62, (s * (0.78 + x * 0.36 - (0.06 if y % 2 else 0)), 0.16 + y * 0.31, 0.3), (0, 0, rnd.uniform(-0.02, 0.02)), STONE, "plain", 0.05, 0.22)
for x in range(7):
    m.box(0.36, 0.3, 0.64, (-1.08 + x * 0.36, 1.72, 0.3), (0, 0, rnd.uniform(-0.02, 0.02)), STONE, "plain", 0.05, 0.22)
for y in range(9):
    for x in range(4):
        m.box(0.42, 0.3, 0.45, (-0.63 + x * 0.42 + (0.05 if y % 2 else -0.05), 2.22 + y * 0.31, 0.2), (0, 0, rnd.uniform(-0.02, 0.02)), STONE, "plain", 0.05, 0.22)
m.box(2.75, 0.13, 0.82, (0, 1.96, 0.36), col=0x6E3F22, mat="plain", edge=0.03, much=0.04)
m.box(1.3, 1.6, 0.05, (0, 0.8, 0.03), col=0x2A2228, mat="plain", edge=0.0, much=0)
m.box(2.7, 0.1, 1.3, (0, 0.04, 0.75), col=0x6F7280, mat="plain", edge=0.03, much=0.05)
for x, z, a in ((-0.2, 0.32, 0.25), (0.2, 0.3, -0.3), (0, 0.45, 1.45)):
    m.cyl(0.085, 0.08, 0.8 if a < 1 else 0.7, (x - 0.38 * math.cos(a), 0.2 if a < 1 else 0.31, z + 0.38 * math.sin(a) * 0.4), (0, a * 0.4, -math.pi / 2), 0x5B3A2C, n=9)
# On the mantelpiece: a photo of him, a snow globe, two candles
m.box(0.42, 0.5, 0.04, (-0.75, 2.3, 0.55), (-0.12, 0.2, 0), 0xD9A441, "plain", 0.012, 0)
m.box(0.34, 0.42, 0.045, (-0.747, 2.3, 0.556), (-0.12, 0.2, 0), 0xDCEBFA, "plain", 0.004, 0)
m.ball(0.12, (-0.74, 2.27, 0.58), 0x9FD3F0, n=12, sz=0.2)
m.ball(0.075, (-0.735, 2.26, 0.602), 0x3B63B5, n=10, sz=0.2)
for s in (-1, 1):
    m.ball(0.018, (-0.735 + s * 0.028, 2.285, 0.62), 0xFFFFFF, n=6, sz=0.4)
m.cyl(0.13, 0.11, 0.08, (0.75, 2.03, 0.4), (0, 0, 0), 0x8A2F2A, n=14)
m.ball(0.15, (0.75, 2.23, 0.4), 0xCFE8FF, n=16)
m.lathe([(0.055, 2.16), (0.03, 2.25), (0.001, 2.33)], 7, (0.75, 0, 0.53), (0, 0, 0), 0x2F9684)
for x in (0.1, 0.32):
    h = 0.2 if x < 0.2 else 0.13
    m.cyl(0.04, 0.04, h, (x, 2.03, 0.42), (0, 0, 0), 0xFFF3DC, n=10)
    m.ball(0.026, (x, 2.03 + h + 0.035, 0.42), 0xFFC04A, "glow", 7, sy=1.7)

m = Model("rug", 0.2, 0.3)
for k, (w, c) in enumerate(((2.5, 0x9E2B33), (2.2, 0xFFF3DC), (2.0, 0x9E2B33), (1.35, 0x2F6F7A), (1.1, 0xFFF3DC), (0.95, 0x2F6F7A))):
    n = 40
    m.add([(math.cos(i / n * TAU) * w / 2 * 1.35, 0.012 + k * 0.004, math.sin(i / n * TAU) * w / 2 * 0.8) for i in range(n)], [list(range(n))[::-1]], lin(c), "plain")
m = Model("window", 0.35, 0.3)
m.box(1.5, 1.25, 0.05, (0, 0, 0.12), col=0x35568F, mat="glow", edge=0.0, much=0)
for x, y, w, h in ((0, 0.66, 1.7, 0.12), (0, -0.66, 1.8, 0.14), (-0.79, 0, 0.12, 1.3), (0.79, 0, 0.12, 1.3), (0, 0, 0.06, 1.25), (0, 0, 1.5, 0.06)):
    m.box(w, h, 0.14, (x, y, 0.16), col=0xFFF3DC, mat="plain", edge=0.012, much=0.02)
m.ball(0.75, (0, -0.62, 0.17), SNOW, n=18, sx=0.95, sy=0.2, sz=0.06)
for x, y, r in ((-0.5, 0.35, 0.02), (0.45, 0.45, 0.016), (0.2, 0.15, 0.02), (-0.25, -0.1, 0.016), (0.55, -0.05, 0.02), (-0.6, 0.02, 0.014)):
    m.ball(r, (x, y, 0.155), 0xFFFFFF, "glow", 6, sz=0.3)
m = Model("mirror", 0.4, 0.3)  # the glass is added in the game: 0.8 x 1.9, its middle at y = 1.15
for x in (-0.47, 0.47):
    m.box(0.13, 2.15, 0.09, (x, 1.15, 0), col=0xD9A441, mat="plain", edge=0.03, much=0.03)
for y in (0.12, 2.18):
    m.box(1.07, 0.14, 0.1, (0, y, 0), col=0xD9A441, mat="plain", edge=0.03, much=0.03)
m.ball(0.16, (0, 2.31, 0), 0xD9A441, n=14, sz=0.4)
m.box(0.8, 1.94, 0.02, (0, 1.15, -0.035), col=0x6E3F22, mat="plain", edge=0.0)
for s in (-1, 1):
    m.pipe([(s * 0.42, 1.4, -0.03), (s * 0.46, 0.0, -0.6)], 0.035, 0x6E3F22, "plain", 7)
m = Model("stool", 0.4, 0.3)  # a slice of tree trunk
m.cyl(0.34, 0.31, 0.5, (0, 0, 0), (0, 0, 0), 0x7A4727, n=16)
m.lathe([(0.3, 0.505), (0.29, 0.52), (0.0, 0.525)], 16, (0, 0, 0), (0, 0, 0), 0xE0B27A)
m.lathe([(0.2, 0.528), (0.17, 0.53)], 16, (0, 0, 0), (0, 0, 0), 0xB57B4A)
m = Model("table", 0.4, 0.4)
m.lathe([(0.5, 0.82), (0.52, 0.85), (0.5, 0.9), (0.0, 0.905)], 22, (0, 0, 0), (0, 0, 0), 0x9A6238)
m.cyl(0.09, 0.07, 0.84, (0, 0, 0), (0, 0, 0), 0x7A4727, n=10)
m.cyl(0.32, 0.2, 0.08, (0, 0, 0), (0, 0, 0), 0x7A4727, n=16)
m.lathe([(0.17, 0.905), (0.21, 0.93), (0.22, 1.1), (0.17, 1.2), (0.17, 1.23), (0.15, 1.23), (0.14, 1.0), (0.0, 1.0)], 18, (0, 0, 0), (0, 0, 0), 0xE8574A)
for k in range(5):
    m.cyl(0.075, 0.075, 0.025, (0.09 * math.cos(k * 1.3), 1.15 + 0.012 * k, 0.09 * math.sin(k * 1.3)), (0.5 * math.sin(k), k, 0.4), 0xC98B4A, n=10)
m = Model("cookie", 0.2, 0.1)
m.cyl(0.1, 0.095, 0.035, (0, 0, 0), (math.pi / 2, 0, 0), 0xC98B4A, n=12)
for x, y in ((0.03, 0.04), (-0.04, 0.02), (0.01, -0.04), (0.055, -0.02), (-0.035, -0.045)):
    m.ball(0.014, (x, y, 0.036), 0x4A2A18, n=6)
m = Model("flame", 0, 0.1)
v, c, n = [], [], 9
for k, (r, y, col) in enumerate(((0.05, 0, 0xFFF0A0), (0.13, 0.1, 0xFFD23F), (0.12, 0.25, 0xFF9A1F), (0.06, 0.45, 0xFF5A1F), (0.002, 0.62, 0xE8341F))):
    v += [(math.cos(i / n * TAU) * r, y, math.sin(i / n * TAU) * r) for i in range(n)]
    c += [lin(col)] * n
m.add(v, [[k * n + i, (k + 1) * n + i, (k + 1) * n + (i + 1) % n, k * n + (i + 1) % n] for k in range(4) for i in range(n)], c, "glow", True)
m = Model("lights", 0, 0.1)  # a string of lights, 4 m, hanging from its ends
pts = [(x, -0.28 * (1 - (x / 2) ** 2), 0) for x in [-2 + i * 0.25 for i in range(17)]]
m.pipe(pts, 0.012, 0x2A3B2E, "plain", 4)
for k, (x, y, z) in enumerate(pts[1::2]):
    m.ball(0.05, (x, y - 0.07, z), [0xFF5A4A, 0xFFD23F, 0x5AE08A, 0x5AB4FF][k % 4], "glow", 8, sy=1.4)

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
    sc.render.resolution_x, sc.render.resolution_y = 1100, 800
    sc.view_settings.view_transform = "Standard"
    sc.world = sc.world or bpy.data.worlds.new("w")
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes.get("Background") or sc.world.node_tree.nodes.new("ShaderNodeBackground")
    bg.inputs[0].default_value, bg.inputs[1].default_value = (0.55, 0.68, 0.95, 1), 0.75
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.color = 3, (1, 0.85, 0.62)
    sun.rotation_euler = (0.85, 0, -0.75)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    fl = bpy.data.objects.new("floor", bpy.data.meshes.new("floor"))
    fl.data.from_pydata([(-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0)], [], [(0, 1, 2, 3)])
    for ob in (sun, cam, fl):
        sc.collection.objects.link(ob)
    sc.camera = cam

    def shoot(name, show, eye, look, fov=30):
        """show: list of (part, x, y, z)."""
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

    def kid(w, x):
        y = 0.95
        return [(w + "_top", x, y, 0), (w + "_head", x, y + 0.5, 0.05), (w + "_tail", x + 0.1, y + 0.52, -0.1), (w + "_arm_r", x + 0.25, y + 0.36, 0.05), (w + "_arm_l", x - 0.25, y + 0.36, 0.05)] + \
            [p for s in (-1, 1) for p in ((w + "_thigh", x + s * 0.13, y - 0.08, 0), (w + "_shin", x + s * 0.13, y - 0.46, 0), (w + "_ski", x + s * 0.17, 0, 0))]

    YETI = [("yeti_body", 0, 0, 0), ("yeti_head", 0, 2.5, 0.28), ("yeti_jaw", 0, 2.6, 0.55), ("yeti_arm_r", 0.72, 2.2, 0.05), ("yeti_arm_l", -0.72, 2.2, 0.05), ("yeti_leg_r", 0.42, 1.05, 0), ("yeti_leg_l", -0.42, 1.05, 0)]
    shoot("kids", kid("girl", -0.85) + kid("boy", 0.85), (1.2, 2.6, 7), (0, 0.95, 0), 26)
    shoot("yeti", YETI, (1.5, 3.6, 10), (0, 1.95, 0), 28)
    shoot("slope", [("tree_0", -4, 0, 0), ("tree_1", -1.2, 0, -1), ("tree_2", 1.8, 0, 0), ("sapling", 3.8, 0, 1), ("rock_0", -2.4, 0, 3), ("rock_1", 0.6, 0, 3.4), ("ramp", 5.8, 0, 0), ("sign", 3.4, 0, 4)], (3, 9, 19), (1, 1.4, 0), 32)
    shoot("village", [("house_0", -8, 0, -3), ("house_1", -2.6, 0, -4), ("house_2", 2.8, 0, -3), ("roof", 8.4, 0, 0), ("fence", -5, 0, 2.5), ("lamp", -1, 0, 2), ("flag_0", 0.8, 0, 3), ("flag_1", 2, 0, 3), ("snowman", 4, 0, 2.5), ("pylon", 13, 0, -4), ("chair", 11, 4, 2)], (4, 13, 27), (2, 1.8, 0), 34)
    dog = lambda x: [("dog_body", x, 0, 0), ("dog_head", x, 0.72, 0.36), ("dog_tail", x, 0.6, -0.42)] + [("dog_leg", x + a * 0.12, 0.4, b_) for a in (-1, 1) for b_ in (-0.25, 0.25)]
    shoot("people", dog(-2.2) + kid("amy", -0.6) + kid("max", 1) + [("board", 2.4, 0, 0)], (0.8, 2.4, 7.5), (0, 0.8, 0), 34)
    shoot("ice", [("column_0", -6, 0, 0), ("column_1", -3, 0, 0), ("wall_0", 1.5, 0, -3), ("wall_1", 6, 0, -3), ("block", -1, 0, 3), ("hut", 3, 0, 2.5), ("spire_0", 7, 0, 3), ("spire_1", 10.5, 0, 2)], (4, 11, 23), (2, 1.6, 0), 36)
    odd = lambda w, x: [p for p in kid(w, x) if p[0] in obs] + [("boy_ski", x + s * 0.17, 0, 0) for s in (-1, 1)]
    shoot("odd", odd("penguin", -2.4) + odd("snowman", -0.8) + odd("hotdog", 0.8) + odd("imp", 2.4), (0.8, 3, 9), (0, 0.95, 0), 34)
    shoot("hats", [("hat_propeller", -2, 0.3, 0), ("hat_blades", -2, 0.6, 0), ("hat_cone", -0.8, 0.3, 0), ("hat_crown", 0.4, 0.3, 0), ("beanie", 1.6, 0, 0), ("post", 5, -0.4, -4)], (0.5, 3, 8), (0.8, 0.5, 0), 34)
    shoot("fans", [p for i, k in enumerate(("puffer", "long", "parka", "kid")) for p in [("fan_" + k, i * 1.2 - 2.4, 0, 0)] + [("fan_arm", i * 1.2 - 2.4 + s * 0.27, 1.02, 0) for s in (-1, 1)]] + [("fan_" + k, 2.2 + i * 0.7, 1.6, 0) for i, k in enumerate(("flag", "finger", "bell"))], (0.6, 1.7, 9), (0.4, 0.95, 0), 40)
    shoot("run", [("run_arch", 0, 0, 0), ("run_start", 0, 0, 3), ("run_lamp", 1.2, 0, 4.5)], (3, 5, -17), (0, 3.4, 0), 40)
    shoot("gear", [("hat_daredevil", -0.9, 0.5, 0), ("medal", 0, 0.75, 0), ("stand", 1.1, 0, 0), ("hat_daredevil", 1.1, 1.72, 0), ("medal", 1.5, 1.5, 0.1)], (0.9, 1.9, 7), (0.2, 1.05, 0), 26)
    shoot("new", [("rain_top", -3, 0.95, 0), ("rain_arm_r", -2.75, 1.31, 0.05), ("rain_arm_l", -3.25, 1.31, 0.05), ("girl_head", -3, 1.45, 0.05), ("wool_top", -1.5, 0.95, 0), ("wool_arm_r", -1.25, 1.31, 0.05), ("wool_arm_l", -1.75, 1.31, 0.05), ("boy_head", -1.5, 1.45, 0.05), ("hat_viking", 0, 1.3, 0), ("hat_wizard", 1.3, 1.3, 0), ("banana_ski", 0, 0, 0), ("banana_ski", 0.36, 0, 0), ("bread_ski", 1.2, 0, 0), ("bread_ski", 1.56, 0, 0), ("hang_coat", 2.4, 2, 0), ("hang_rain", 3.1, 2, 0), ("hang_wool", 3.8, 2, 0), ("hang_scarf", 4.4, 2, 0)], (0.8, 3, 9), (0.7, 1.05, 0), 44)
    walls = [("room_wall", x, 0, 0) for x in (-4, 0, 4)] + [("room_floor", x, 0, 0) for x in (-4, 0, 4)]
    shoot("room", walls + [("rack", -4.2, 0.6, 0), ("rail", 0, 3, 0), ("shelf", 0, 3.75, 0), ("fireplace", 4.3, 0, 0), ("window", -2.3, 1.9, 0), ("mirror", 2.4, 0, 1), ("rug", 0, 0, 2), ("table", 5.6, 0, 2.6), ("stool", 2.8, 0, 2.8), ("flame", 4.3, 0.35, 0.3), ("lights", 0, 4.8, 0.3)] + [("hang_" + k, -1.5 + 0.6 * i, 3, 0.1) for i, k in enumerate(("coat", "rain", "wool", "coat", "scarf"))] + [("hat_" + k, -1.4 + 0.7 * i, 3.95, 0.34) for i, k in enumerate(("propeller", "cone", "crown", "viking", "wizard"))] + kid("girl", 0)[:-1], (0, 4, 15), (0, 2.2, 0), 45)
    shoot("gate", [("gate", 0, 0, 0)] + kid("boy", 0), (3, 7, 17), (0, 2.2, 0), 42)
    shoot("lodge", [("lodge", 0, 0, 0)] + kid("girl", 3.6), (5, 7, 15), (0.4, 1.9, 0), 32)
print("DONE")
