"""Builds every Skyburst model in Blender and exports them as one file.

    blender -b --factory-startup --python world.py -- <output folder> [--preview]

Writes world.glb, wood.jpg, ground.jpg and world.blend. Run it in a background Blender, never in an open
session: it starts by emptying the scene.

Coordinates here are the game's: x right, y up, z towards the player's back. They are turned into Blender's
only at the end. Each model's origin and size match the numbers in src/land.ts and src/gear.ts.
Colors are baked into the corners of each shape together with soft shadows, so the game needs few textures.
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


# ---------- textures ----------
def spectrum(n, fx, fy, power, seed):
    """Noise that repeats without a seam. Larger fx or fy means finer detail that way."""
    g = np.random.default_rng(seed)
    f = np.fft.fft2(g.standard_normal((n, n)))
    y = np.fft.fftfreq(n)[:, None] * n / fy
    x = np.fft.fftfreq(n)[None, :] * n / fx
    r = np.sqrt(x * x + y * y)
    out = np.real(np.fft.ifft2(f / (1 + r) ** power))
    return (out - out.mean()) / out.std()


def save(name, grey, tint=(1, 1, 1)):
    n = grey.shape[0]
    img = bpy.data.images.new(name, n, n)
    px = np.ones((n, n, 4), np.float32)
    for i in range(3):
        px[..., i] = np.clip(grey * tint[i], 0, 1)
    img.pixels.foreach_set(px.ravel())
    img.filepath_raw = os.path.join(OUT, name + ".jpg")
    img.file_format = "JPEG"
    img.save(quality=82)
    return img


N = 512
warp = spectrum(N, 2, 3, 2.4, 1)
v = np.arange(N)[:, None] / N
rings = np.sin((v * 22 + warp * 0.5) * TAU)
wood = 0.80 + 0.045 * rings + 0.05 * spectrum(N, 1.5, 40, 1.6, 2) + 0.03 * spectrum(N, 5, 160, 1.2, 3)
wood -= 0.17 * (spectrum(N, 3, 90, 1.5, 4) > 2.1)
WOOD = save("wood", wood)
stones = spectrum(N, 26, 26, 3.2, 5)
ground = 0.78 + 0.07 * spectrum(N, 3, 3, 1.5, 6) + 0.075 * np.tanh(stones * 1.6) + 0.045 * spectrum(N, 90, 90, 1.1, 7)
save("ground", ground)

MATS = {}
for name in ("wood", "plain", "leaf", "glow"):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = name != "leaf"
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    a = nt.nodes.new("ShaderNodeVertexColor")
    a.layer_name = "Color"
    out = a.outputs["Color"]
    if name == "wood":
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = WOOD
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
        mix.inputs["Factor"].default_value = 1
        nt.links.new(out, mix.inputs["A"])
        nt.links.new(tex.outputs["Color"], mix.inputs["B"])
        out = mix.outputs["Result"]
    nt.links.new(out, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.8
    if name == "glow":
        nt.links.new(out, bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 1.5
    MATS[name] = m

RED, CREAM, HONEY, OLD, DARK, IRON, BRASS = 0x8A3F2E, 0xCDB98E, 0xA87B4E, 0x83715C, 0x4A3626, 0x3A3B40, 0xC79A3C


# ---------- the shed: origin at the middle of its floor, door towards -z ----------
H = 3.0
DOOR = (-1.8, -0.2, 2.35)
WIN = (0.7, 2.2, 1.1, 2.1)
EAVE, PITCH = 3.5, 1.9 / 3.5


def roof_y(x):
    return 3.22 + (EAVE - abs(x)) * PITCH


out_ = Model("shed_out", 0.8, 0.9)
in_ = Model("shed_in", 0.8, 0.9)


def side(front, z, face):
    """One end wall with a pointed top. `face` is the outward direction along z."""
    holes = [(DOOR[0], DOOR[1], -1, DOOR[2]), WIN] if front else []
    marks = sorted({-3.08, 3.08, *(h[0] for h in holes), *(h[1] for h in holes)})
    for a, b in zip(marks, marks[1:]):
        n = max(1, round((b - a) / 0.25))
        for i in range(n):
            x0, x1 = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
            mid = (x0 + x1) / 2
            spans = [(-0.35, roof_y(mid) - 0.1)]
            for h in holes:
                if h[0] < mid < h[1]:
                    spans = [s for lo, hi in spans for s in ((lo, min(hi, h[2])), (max(lo, h[3]), hi)) if s[1] - s[0] > 0.02]
            for lo, hi in spans:
                out_.box(x1 - x0 - 0.004, hi - lo, 0.035, (mid, (lo + hi) / 2, z + face * (0.055 + rnd.random() * 0.006)), (0, 0, 0), RED, edge=0.012, much=0.22)
    y = 0.0
    while y < 5.0:
        t = 0.245
        wide = min(2.95, EAVE - (y + t - 3.22) / PITCH - 0.12)
        if wide < 0.2:
            break
        cuts = [(-wide, wide)]
        for h in holes:
            if h[2] < y + t / 2 < h[3]:
                cuts = [c for lo, hi in cuts for c in ((lo, min(hi, h[0])), (max(lo, h[1]), hi)) if c[1] - c[0] > 0.03]
        for lo, hi in cuts:
            out_.box(hi - lo, t - 0.004, 0.03, ((lo + hi) / 2, y + t / 2, z - face * 0.045), (0, 0, 0), HONEY, edge=0, much=0.16)
        y += t


side(True, -H, -1)
side(False, H, 1)
for s in (-1, 1):
    for i in range(25):
        z = -3.0 + i * 0.25
        out_.box(0.035, 3.7, 0.246, (s * (H + 0.055 + rnd.random() * 0.006), 1.5, z), (0, 0, 0), RED, edge=0.012, much=0.22)
    for i in range(14):
        out_.box(0.03, 0.241, 5.95, (s * (H - 0.045), 0.1225 + i * 0.245, 0), (0, 0, 0), HONEY, edge=0, much=0.16)
    for z in (-H, H):
        out_.box(0.12, 3.75, 0.12, (s * (H + 0.05), 1.5, z + math.copysign(0.05, z)), (0, 0, 0), CREAM)
        in_.box(0.1, 3.3, 0.1, (s * 2.9, 1.65, math.copysign(2.9, z)), (0, 0, 0), DARK)
# Floor
for i in range(24):
    x = -2.88 + i * 0.25
    out_.box(0.245, 0.05, 5.96, (x, -0.026, 0), (0, 0, 0), 0x7E5D40, edge=0, much=0.2)
# Roof: boards, rafters, shingles
tilt = math.atan(PITCH)
long = EAVE / math.cos(tilt)
for s in (-1, 1):
    for i in range(12):
        k = (i + 0.5) / 12
        x = EAVE * (1 - k)
        out_.box(long / 12 - 0.004, 0.03, 7.1, (s * x, roof_y(x) - 0.02, -0.05), (0, 0, -s * tilt), 0x7C5F42, edge=0, much=0.18)
    for z in (-2.9, -1.95, -1.0, -0.05, 0.9, 1.85, 2.9):
        in_.box(long - 0.35, 0.13, 0.06, (s * EAVE * 0.47, roof_y(EAVE * 0.47) - 0.11, z), (0, 0, -s * tilt), 0x6B4C31)
    rows = 13
    for j in range(rows):
        k = (j + 0.4) / rows
        x = EAVE * (1 - k) + 0.05
        z = -3.62 + rnd.random() * 0.12
        while z < 3.52:
            w = 0.2 + rnd.random() * 0.13
            out_.box(long / rows * 1.35, 0.022, w - 0.012, (s * x, roof_y(x) + 0.03 + rnd.random() * 0.01, z + w / 2), (0, (rnd.random() - 0.5) * 0.05, -s * (tilt - 0.05)), 0x4E5560, "wood", 0, 0.3)
            z += w
    out_.box(0.2, 0.03, 7.2, (s * 0.085, 5.15, -0.05), (0, 0, -s * tilt), 0x3E444E)
    for z in (-3.62, 3.52):
        out_.box(long + 0.06, 0.17, 0.035, (s * EAVE / 2, roof_y(EAVE / 2) - 0.03, z), (0, 0, -s * tilt), CREAM)
for z in (-1.0, 0.2, 1.85):
    in_.box(5.9, 0.15, 0.1, (0, 3.16, z), (0, 0, 0), 0x6B4C31)
# Door frame, door folded back against the wall, and its hinges
for x in DOOR[:2]:
    out_.box(0.1, 2.42, 0.2, (x, 1.2, -H), (0, 0, 0), CREAM)
out_.box(1.84, 0.12, 0.2, (-1.0, 2.41, -H), (0, 0, 0), CREAM)
out_.box(1.6, 0.05, 0.3, (-1.0, 0.0, -H - 0.02), (0, 0, 0), 0x6A4E38)
out_.move(-1.86, 0, -H - 0.14, ry=0.12)
for i in range(6):
    out_.box(0.215, 2.2, 0.035, (-0.13 - i * 0.22, 1.17, 0), (0, 0, 0), 0x3F6C64, edge=0.01, much=0.16)
for y in (0.35, 1.98):
    out_.box(1.3, 0.14, 0.03, (-0.68, y, -0.032), (0, 0, 0), 0x4C7F75)
    out_.box(0.5, 0.045, 0.012, (-0.25, y, -0.052), (0, 0, 0), IRON, "plain")
out_.box(1.95, 0.13, 0.03, (-0.68, 1.165, -0.033), (0, 0, 0.9), 0x4C7F75)
out_.pipe([(-1.2, 1.0, -0.03), (-1.2, 1.02, -0.09), (-1.2, 1.2, -0.09), (-1.2, 1.22, -0.03)], 0.014, IRON)
out_.move()
# Window, shutters and a flower box
for x in (WIN[0], WIN[1]):
    out_.box(0.09, 1.14, 0.2, (x, 1.6, -H), (0, 0, 0), CREAM)
out_.box(1.7, 0.08, 0.3, (1.45, 1.07, -H - 0.04), (0, 0, 0), CREAM)
out_.box(1.62, 0.09, 0.2, (1.45, 2.13, -H), (0, 0, 0), CREAM)
out_.box(0.04, 1.0, 0.05, (1.45, 1.6, -H), (0, 0, 0), CREAM)
out_.box(1.5, 0.04, 0.05, (1.45, 1.6, -H), (0, 0, 0), CREAM)
for x in (0.38, 2.52):
    for i in range(3):
        out_.box(0.15, 1.12, 0.03, (x + (i - 1) * 0.155, 1.6, -H - 0.09), (0, 0, 0), 0x3F6C64)
    for y in (1.25, 1.95):
        out_.box(0.46, 0.07, 0.02, (x, y, -H - 0.112), (0, 0, 0), 0x4C7F75)
out_.box(1.5, 0.2, 0.22, (1.45, 0.9, -H - 0.2), (0, 0, 0), 0x6B4C31)
for i in range(46):
    x, z, h = 0.78 + rnd.random() * 1.34, -H - 0.12 - rnd.random() * 0.16, 0.1 + rnd.random() * 0.16
    a = rnd.random() * TAU
    out_.add([(x, 0.98, z), (x + 0.03, 0.98, z), (x + math.cos(a) * 0.08, 0.98 + h, z + math.sin(a) * 0.08)], [[0, 1, 2]], vary(0x4F7F3A, 0.3), "leaf")
    if i % 2:
        out_.ball(0.032, (x + math.cos(a) * 0.08, 0.98 + h, z + math.sin(a) * 0.08), rnd.choice([0xD8443A, 0xF0B63C, 0xE9E2D0, 0xC95A9A]), n=6)
# The sign over the door
out_.box(1.9, 0.42, 0.05, (-1.0, 2.78, -H - 0.13), (0, 0, 0.02), 0x3A2A1C)
out_.box(1.8, 0.34, 0.02, (-1.0, 2.78, -H - 0.16), (0, 0, 0.02), 0x5B2018)
out_.text("SKYBURST", 0.27, (-1.0, 2.82, -H - 0.172), (0, math.pi, -0.02), 0xC98F38, "glow")
out_.text("mind your eyebrows", 0.095, (-1.0, 2.665, -H - 0.172), (0, math.pi, -0.02), 0x9A8460, "glow")
# Colored bulbs along the front edge of the roof
for s in (-1, 1):
    pts = []
    for i in range(41):
        k = i / 40
        x = s * EAVE * (1 - k)
        pts.append((x, roof_y(x) - 0.1 - 0.09 * abs(math.sin(k * math.pi * 6)), -3.67))
    out_.pipe(pts, 0.007, 0x1C1C20, n=4)
    for i in range(3, 41, 5):
        x, y, z = pts[i]
        out_.ball(0.042, (x, y - 0.05, z), [0xFF5A3C, 0xFFC24A, 0x58D07A, 0x4AA8FF, 0xFF6FB0][(i // 5 + (s > 0)) % 5], "glow", 8, 1.2)
# A duck for a weather vane
out_.pipe([(0, 5.1, -2.6), (0, 5.95, -2.6)], 0.014, IRON)
out_.box(0.7, 0.02, 0.02, (0, 5.6, -2.6), (0, 0.5, 0), IRON, "plain")
out_.move(0, 6.02, -2.6, ry=0.5)
out_.ball(0.13, (0, 0, 0), BRASS, n=12, sy=0.6, sx=1.35, sz=0.5)
out_.ball(0.07, (0.15, 0.13, 0), BRASS, n=10, sz=0.7)
out_.lathe([(0.03, 0), (0.002, 0.09)], 6, (0.2, 0.12, 0), (0, 0, -math.pi / 2), BRASS)
out_.lathe([(0.05, 0), (0.002, 0.14)], 6, (-0.15, 0.02, 0), (0, 0, 1.1), BRASS)
out_.move()
# Stones under the edges, a step, a rain barrel and firewood
for i in range(74):
    k = i / 74 * 4
    q, t = int(k), (k % 1) * 6.3 - 3.15
    x, z = [(t, -3.12), (3.12, t), (-t, 3.12), (-3.12, -t)][q]
    out_.rock(0.19 + rnd.random() * 0.07, i, (x, -0.33, z), 0.75, 0x6E6A64, 1)
out_.rock(0.72, 5, (-1.0, -0.33, -3.6), 0.27, 0x7D7870, 2, 0.16)
out_.lathe([(0.26, -0.35), (0.33, 0.0), (0.345, 0.2), (0.33, 0.4), (0.28, 0.62), (0.25, 0.62), (0.25, 0.54), (0.0, 0.54)], 18, (3.45, 0, -2.5), col=0x6A4C32, mat="wood")
for y in (-0.12, 0.44):
    out_.lathe([(0.33, y), (0.35, y + 0.025), (0.33, y + 0.05)], 18, (3.45, 0, -2.5), col=IRON)
for j in range(4):
    for i in range(9 - j):
        out_.cyl(0.085, 0.08, 0.38, (3.12, -0.24 + j * 0.15, -0.6 + i * 0.17 + j * 0.085), (0, 0, -math.pi / 2), rnd.choice([0x6B5138, 0x7A5D40, 0x59442F]), "plain", 8)

# ---------- inside ----------
# The bench along the back wall
for i in range(5):
    in_.box(5.1, 0.07, 0.225, (0, 0.885, 1.83 + i * 0.23), (0, 0, 0), 0xA8794A, edge=0.01, much=0.14)
in_.box(5.0, 0.15, 0.05, (0, 0.77, 1.78), (0, 0, 0), 0x8A6038)
for x in (-2.35, -0.8, 0.8, 2.35):
    in_.box(0.11, 0.85, 0.11, (x, 0.425, 1.85), (0, 0, 0), 0x7A5432)
    in_.box(0.11, 0.85, 0.11, (x, 0.425, 2.8), (0, 0, 0), 0x7A5432)
for i in range(3):
    in_.box(4.9, 0.035, 0.28, (0, 0.24, 2.0 + i * 0.3), (0, 0, 0), 0x8A6440)
# Under it: crates, tins and rolls of paper
for x, w, c in ((-1.95, 0.55, 0x96703F), (-1.25, 0.6, 0x7E5C38), (1.9, 0.7, 0x96703F)):
    for y in (0.33, 0.48):
        in_.box(w, 0.13, 0.02, (x, y, 2.02), (0, 0, 0), c)
        in_.box(w, 0.13, 0.02, (x, y, 2.5), (0, 0, 0), c)
    for s in (-1, 1):
        in_.box(0.02, 0.28, 0.5, (x + s * w / 2, 0.4, 2.26), (0, 0, 0), c)
for i in range(6):
    in_.cyl(0.045, 0.045, 0.75, (-0.35 + (i % 3) * 0.1, 0.31 + (i // 3) * 0.085, 1.95), (math.pi / 2, 0, 0), [0xB3261E, 0xD98A1F, 0x2F7D4F, 0x2A5BA8, 0x6B3FA0, 0xC9527F][i], n=10)
for i in range(4):
    in_.cyl(0.09, 0.09, 0.2, (0.32 + (i % 2) * 0.2, 0.258 + (i // 3) * 0.2, 2.1 + (i // 2) * 0.05), (0, 0, 0), [0xC8B890, 0x9AA4A8, 0xB3261E, 0xC8B890][i], n=14)
# Two shelves for finished fireworks
for y in (1.95, 2.4):
    in_.box(4.7, 0.05, 0.34, (0, y, 2.76), (0, 0, 0), 0xA8794A)
    for x in (-2.2, -0.75, 0.75, 2.2):
        in_.box(0.04, 0.2, 0.03, (x, y - 0.12, 2.92), (0, 0, 0), 0x6B4C31)
        in_.box(0.03, 0.24, 0.03, (x, y - 0.11, 2.8), (0.85, 0, 0), 0x6B4C31)
# Tools on the back wall, either side of where you work
for s in (-1, 1):
    in_.box(1.15, 0.72, 0.02, (s * 1.72, 1.5, 2.93), (0, 0, 0), 0x6F5A42)


def tool(kind, x, y):
    z = 2.9
    if kind == "hammer":
        in_.box(0.025, 0.3, 0.02, (x, y, z), (0, 0, 0.1), 0xB98A52)
        in_.box(0.14, 0.045, 0.035, (x - 0.015, y + 0.15, z), (0, 0, 0.1), 0x8A8D94, "plain")
    elif kind == "saw":
        in_.add([(x - 0.2, y + 0.02, z), (x + 0.12, y + 0.07, z), (x + 0.12, y - 0.07, z), (x - 0.2, y - 0.01, z)], [[0, 1, 2, 3], [3, 2, 1, 0]], lin(0xA4A9B0))
        in_.box(0.1, 0.12, 0.022, (x + 0.16, y, z), (0, 0, 0.1), 0x9A5F32)
    elif kind == "pliers":
        for q in (-1, 1):
            in_.pipe([(x + q * 0.03, y - 0.12, z), (x + q * 0.025, y - 0.02, z), (x - q * 0.012, y + 0.07, z)], 0.009, 0xB3261E if q else IRON, n=5)
    elif kind == "driver":
        in_.cyl(0.018, 0.014, 0.1, (x, y - 0.02, z), (0, 0, 0), 0xD98A1F, n=8)
        in_.cyl(0.005, 0.005, 0.14, (x, y - 0.16, z), (0, 0, 0), 0xA4A9B0, n=6)
    elif kind == "coil":
        for k in range(3):
            in_.lathe([(0.075 + 0.009 * math.cos(a), 0.009 * math.sin(a) + k * 0.014) for a in (0, 2.1, 4.2, 6.28)], 14, (x, y, z), (math.pi / 2, 0, 0), 0x7FAE4A)
    elif kind == "brush":
        in_.box(0.02, 0.16, 0.012, (x, y + 0.04, z), (0, 0, 0), 0xC79A5E)
        in_.box(0.05, 0.07, 0.016, (x, y - 0.07, z), (0, 0, 0), 0x2A2A2E, "plain")


for k, x, y in (("saw", -1.85, 1.68), ("hammer", -1.36, 1.55), ("driver", -2.16, 1.52), ("driver", -2.05, 1.5), ("pliers", -1.62, 1.42), ("coil", 1.4, 1.65), ("coil", 1.6, 1.62), ("brush", 1.86, 1.6), ("brush", 1.95, 1.62), ("hammer", 2.14, 1.55), ("pliers", 1.75, 1.36)):
    tool(k, x, y)
# On the bench: an engineer's vice, bolted down with its front jaw over the edge, and a pot of pencils.
# Here z points out at whoever is using it.
PAINT, STEEL = 0x2F6098, 0xB9BEC6
FLAT = (math.pi / 2, 0, 0)
in_.move(-2.1, 0.92, 1.91, ry=math.pi + 0.12, s=1.35)
# Swivel base: a round foot with four bolted lugs, and two handles that lock it
foot = []
for i in range(64):
    a = i / 64 * TAU
    r_ = 0.08 + 0.036 * abs(math.sin(2 * a)) ** 9
    foot.append((math.cos(a) * r_, math.sin(a) * r_))
in_.cast(foot, 0.015, (0, 0.0075, 0), (0, 0, math.pi / 2), PAINT, 0.003)
in_.lathe([(0.072, 0.014), (0.07, 0.018), (0.068, 0.034), (0.062, 0.038), (0.0, 0.038)], 28, col=PAINT)
for i in range(4):
    a = math.pi / 4 + i * math.pi / 2
    x, z = math.cos(a) * 0.099, math.sin(a) * 0.099
    in_.cyl(0.013, 0.013, 0.003, (x, 0.0145, z), (0, 0, 0), STEEL, n=12)
    in_.cyl(0.009, 0.0085, 0.008, (x, 0.0175, z), (0, i, 0), STEEL, n=6)
for s in (-1, 1):
    in_.pipe([(s * 0.062, 0.028, -0.01), (s * 0.088, 0.036, -0.018), (s * 0.118, 0.056, -0.028)], 0.0042, STEEL, n=8)
    in_.ball(0.0085, (s * 0.121, 0.058, -0.029), 0x1C1C20, n=10)
# The body, with a round housing for the screw, an anvil on top and the fixed jaw
in_.cast([(-0.07, 0.034), (-0.05, 0.075), (0.012, 0.075), (0.03, 0.034)], 0.075, col=PAINT)
in_.lathe([(0.0, -0.158), (0.026, -0.158), (0.035, -0.152), (0.038, -0.142), (0.038, -0.128), (0.035, -0.124), (0.035, 0.01), (0.0, 0.01)], 24, (0, 0.092, 0), FLAT, PAINT)
in_.cast([(-0.112, 0.092), (-0.112, 0.138), (-0.04, 0.138), (-0.03, 0.148), (-0.024, 0.168), (0.008, 0.168), (0.008, 0.062), (-0.04, 0.062)], 0.062, col=PAINT)
in_.box(0.056, 0.006, 0.062, (0, 0.139, -0.079), (0, 0, 0), STEEL, "plain", 0.002, 0.03)
JAW = [(-0.028, 0.158), (-0.022, 0.194), (-0.016, 0.2), (0.004, 0.2), (0.008, 0.196), (0.008, 0.152), (-0.012, 0.146)]
in_.cast(JAW, 0.15, col=PAINT)
in_.box(0.15, 0.034, 0.007, (0, 0.18, 0.0115), (0, 0, 0), STEEL, "plain", 0.0015, 0.03)
# The front jaw rides on a square slide. The screw shows in the gap.
OPEN = 0.045
in_.box(0.04, 0.034, 0.16, (0, 0.062, 0.05 + OPEN / 2), (0, 0, 0), 0x8E949C, "plain", 0.003, 0.03)
thread = [(0.0, -0.01)] + [(0.0115 if k % 2 else 0.0085, -0.01 + k * 0.0035) for k in range(28)] + [(0.0, 0.09)]
in_.lathe(thread, 14, (0, 0.1, 0), FLAT, 0x9BA0A8, smooth=False)
F0 = 0.015 + OPEN
in_.cast([(F0, 0.036), (F0, 0.168), (F0 + 0.03, 0.168), (F0 + 0.036, 0.142), (F0 + 0.05, 0.128), (F0 + 0.068, 0.12), (F0 + 0.068, 0.046), (F0 + 0.058, 0.036)], 0.062, col=PAINT)
in_.cast([(F0 + 0.008 - z, y) for z, y in JAW], 0.15, col=PAINT)
in_.box(0.15, 0.034, 0.007, (0, 0.18, F0 - 0.0035), (0, 0, 0), STEEL, "plain", 0.0015, 0.03)
# The end of the screw, and the sliding bar you turn it with
in_.lathe([(0.027, 0.0), (0.027, 0.01), (0.022, 0.014), (0.0, 0.014)], 20, (0, 0.092, F0 + 0.066), FLAT, PAINT)
in_.lathe([(0.013, 0.0), (0.013, 0.006), (0.018, 0.009), (0.018, 0.034), (0.014, 0.039), (0.0, 0.039)], 18, (0, 0.092, F0 + 0.078), FLAT, STEEL)
c, a = (0, 0.092, F0 + 0.1), 0.5
bar = [(c[0] + math.cos(a) * d, c[1] + math.sin(a) * d, c[2]) for d in (-0.055, 0.105)]
in_.pipe(bar, 0.0052, STEEL, n=10)
for q in bar:
    in_.ball(0.0095, q, STEEL, n=12)
for s in (-1, 1):
    in_.text("DRAKE No.5", 0.021, (s * 0.0315, 0.116, -0.055), (0, s * math.pi / 2, 0), 0xE8E2D2, deep=0.0012)
# Somebody's half-made rocket is still in it
in_.lathe([(0.0, 0.135), (0.0185, 0.135), (0.0185, 0.29), (0.015, 0.29), (0.014, 0.2), (0.0, 0.2)], 20, (0.02, 0, 0.015 + OPEN / 2 - 0.0005), cols=[0xB98A52, 0xB98A52, 0xC79A5E, 0xC79A5E, 0x4A3018, 0x2A1A0E])
in_.move()
in_.cyl(0.045, 0.045, 0.11, (2.34, 0.92, 2.0), (0, 0, 0), 0xC8B890, n=12)
for i in range(5):
    in_.pipe([(2.34, 0.94, 2.0), (2.34 + (rnd.random() - 0.5) * 0.09, 1.12, 2.0 + (rnd.random() - 0.5) * 0.09)], 0.005, [0xD98A1F, 0xB3261E, 0x2A5BA8, 0xE9E2D0, 0x2F7D4F][i], n=5)
# The lamp
in_.pipe([(0, 3.1, 0.2), (0, 2.82, 0.2)], 0.008, 0x1C1C20, n=5)
# The inside of the shade is unlit: the game's lamp hangs right under it and would burn it white
in_.lathe([(0.205, -0.01), (0.2, 0.0), (0.05, 0.1), (0.03, 0.16)], 22, (0, 2.68, 0.2), col=0x2F6B4A)
in_.add([(math.cos(i / 22 * TAU) * r_, y_, math.sin(i / 22 * TAU) * r_) for r_, y_ in ((0.2, 2.675), (0.045, 2.77)) for i in range(22)], [[i, (i + 1) % 22, 22 + (i + 1) % 22, 22 + i] for i in range(22)], lin(0xB98A50), "glow", at=(0, 0, 0.2))
in_.ball(0.055, (0, 2.69, 0.2), 0xFFD9A0, "glow", 12, 1.15)
# Left wall: the corkboard for request notes, and a clock
in_.move(-2.91, 0, 0, ry=math.pi / 2)
in_.box(1.7, 1.1, 0.03, (-0.3, 1.65, 0.0), (0, 0, 0), 0xB98A52, "plain", much=0)
for s in (-1, 1):
    in_.box(1.8, 0.06, 0.05, (-0.3, 1.65 + s * 0.57, 0.01), (0, 0, 0), 0x6B4C31)
    in_.box(0.06, 1.2, 0.05, (-0.3 + s * 0.87, 1.65, 0.01), (0, 0, 0), 0x6B4C31)
# The notes on it are real ones: see src/paper.ts
in_.lathe([(0.0, 0.03), (0.17, 0.03), (0.175, 0.045), (0.2, 0.045), (0.2, 0.0)], 24, (1.75, 2.2, 0.0), (math.pi / 2, 0, 0), cols=[0xF3EBD6, 0xF3EBD6, 0x8A5A30, 0x8A5A30, 0x8A5A30])
in_.box(0.012, 0.13, 0.006, (1.78, 2.25, 0.05), (0, 0, -0.5), 0x1C1C20, "plain")
in_.box(0.012, 0.09, 0.006, (1.72, 2.22, 0.05), (0, 0, 0.9), 0x1C1C20, "plain")
in_.move()
# Right wall: posters, and the radio on its own little shelf
in_.move(2.91, 0, 0, ry=-math.pi / 2)


def poster(x, y, back, rays, words, title):
    in_.box(0.72, 1.0, 0.006, (x, y, 0.0), (0, 0, 0), back, "plain", 0.001, 0)
    in_.box(0.66, 0.94, 0.006, (x, y, 0.003), (0, 0, 0), rays[0], "plain", 0.001, 0)
    for i in range(18):
        a, w = i / 18 * TAU, 0.05
        r = 0.27 if i % 2 else 0.2
        c = (x, y + 0.13)
        in_.add([(c[0] + math.cos(a) * 0.04, c[1] + math.sin(a) * 0.04, 0.009), (c[0] + math.cos(a - w) * r, c[1] + math.sin(a - w) * r, 0.009), (c[0] + math.cos(a + w) * r, c[1] + math.sin(a + w) * r, 0.009)], [[0, 1, 2]], lin(rays[1 + i % 2]))
        in_.ball(0.014, (c[0] + math.cos(a) * r, c[1] + math.sin(a) * r, 0.009), rays[1 + i % 2], n=6, sz=0.2)
    in_.text(words, 0.12, (x, y - 0.26, 0.009), (0, 0, 0), title, deep=0.001)
    in_.text("SINCE FOREVER", 0.045, (x, y - 0.38, 0.009), (0, 0, 0), title, deep=0.001)


poster(1.55, 1.75, 0xE9DCB8, (0x7D1712, 0xFFC64A, 0xF3EBD6), "BOOM", 0xFFC64A)
poster(-0.05, 1.8, 0xE9DCB8, (0x17305A, 0xFF7A5C, 0x8FE0D0), "OOH! AAH!", 0xF3EBD6)
in_.box(0.7, 0.035, 0.26, (-1.2, 1.12, 0.13), (0, 0, 0), 0xA8794A)
for s in (-1, 1):
    in_.box(0.03, 0.18, 0.03, (-1.2 + s * 0.27, 1.04, 0.1), (0.8, 0, 0), 0x6B4C31)
in_.box(0.44, 0.27, 0.17, (-1.2, 1.275, 0.13), (0, 0, 0), 0x9A4A2E, edge=0.03, much=0)
in_.box(0.24, 0.19, 0.01, (-1.27, 1.275, 0.217), (0, 0, 0), 0xD8C49A, "plain", much=0)
for i in range(6):
    in_.box(0.22, 0.007, 0.006, (-1.27, 1.2 + i * 0.03, 0.224), (0, 0, 0), 0x5B4630, "plain")
in_.lathe([(0.0, 0.02), (0.035, 0.018), (0.04, 0.0)], 14, (-1.06, 1.33, 0.215), (math.pi / 2, 0, 0), BRASS)
in_.lathe([(0.0, 0.02), (0.025, 0.018), (0.028, 0.0)], 12, (-1.06, 1.23, 0.215), (math.pi / 2, 0, 0), BRASS)
in_.pipe([(-1.36, 1.41, 0.1), (-1.5, 1.78, 0.08)], 0.004, 0xB9BCC4, n=5)
in_.move()
# Corners: a drum of rockets, stacked crates, a stool, a broom and a rug
in_.lathe([(0.3, 0), (0.3, 0.27), (0.312, 0.28), (0.3, 0.29), (0.3, 0.57), (0.312, 0.58), (0.3, 0.59), (0.3, 0.86), (0.31, 0.88), (0.28, 0.88), (0.28, 0.6), (0.0, 0.6)], 22, (2.5, 0, -2.45), col=0x3F6C86)
for i in range(7):
    a = i / 7 * TAU
    x, z = 2.5 + math.cos(a) * 0.14, -2.45 + math.sin(a) * 0.14
    in_.pipe([(x, 0.62, z), (x + math.cos(a) * 0.08, 1.2, z + math.sin(a) * 0.08)], 0.008, 0xC79A5E, n=5)
    in_.cyl(0.035, 0.035, 0.22, (x + math.cos(a) * 0.08, 1.16, z + math.sin(a) * 0.08), (0, 0, 0), [0xB3261E, 0x2A5BA8, 0xD98A1F, 0x2F7D4F, 0x6B3FA0, 0xC9527F, 0xD8C49A][i], n=9)
    in_.lathe([(0.045, 0), (0.002, 0.1)], 9, (x + math.cos(a) * 0.08, 1.38, z + math.sin(a) * 0.08), col=0xE9DCB8)
for x, y, z, s, a in ((2.5, 0, -1.55, 0.62, 0.1), (2.53, 0.56, -1.58, 0.5, -0.2)):
    in_.move(x, y, z, ry=a)
    for k in range(3):
        for q in (-1, 1):
            in_.box(s, 0.15, 0.022, (0, 0.09 + k * 0.17, q * s / 2), (0, 0, 0), 0x9C764A)
            in_.box(0.022, 0.15, s, (q * s / 2, 0.09 + k * 0.17, 0), (0, 0, 0), 0x9C764A)
    in_.box(s - 0.03, 0.02, s - 0.03, (0, 0.47, 0), (0, 0, 0), 0xC7B07A, "plain")
in_.move()
in_.cyl(0.19, 0.19, 0.045, (-2.45, 0.6, 1.1), (0, 0, 0), 0xA8794A, "wood", 18)
for i in range(3):
    a = i / 3 * TAU + 0.4
    in_.pipe([(-2.45 + math.cos(a) * 0.1, 0.6, 1.1 + math.sin(a) * 0.1), (-2.45 + math.cos(a) * 0.2, 0, 1.1 + math.sin(a) * 0.2)], 0.018, 0x7A5432)
in_.pipe([(-2.75, 0.25, -2.6), (-2.85, 1.55, -2.85)], 0.014, 0xC79A5E)
in_.lathe([(0.15, 0), (0.12, 0.12), (0.03, 0.3)], 10, (-2.735, 0.0, -2.56), (0.06, 0, 0.05), 0xC7A050, sz=0.45)
for k, c in enumerate((0x7D2A22, 0xD8C49A, 0x2F5A6A, 0xD8C49A, 0x7D2A22)):
    in_.lathe([(0.95 - k * 0.18, 0.004 + k * 0.002), (0.0, 0.004 + k * 0.002)], 28, (-0.2, 0, -0.6), col=c, sx=1.25)


# ---------- dock: origin at the middle of its deck, z as in the world ----------
dock = Model("dock", 0.7, 0.8)
z = 6.0
while z > -16:
    w = 0.25 + rnd.random() * 0.05
    dock.box(2.62 + rnd.random() * 0.1, 0.06, w - 0.012, ((rnd.random() - 0.5) * 0.06, -0.03 + (rnd.random() - 0.5) * 0.008, z - w / 2), (0, (rnd.random() - 0.5) * 0.02, (rnd.random() - 0.5) * 0.008), OLD, edge=0.012, much=0.28)
    z -= w
for x in (-1.05, 0, 1.05):
    dock.box(0.1, 0.16, 22, (x, -0.14, -5), (0, 0, 0), 0x5E4F3F)
for i, z in enumerate((5.0, 0.4, -4.2, -8.8, -13.4, -15.8)):
    dock.box(2.9, 0.16, 0.1, (0, -0.28, z), (0, 0, 0), 0x5E4F3F)
    for s in (-1, 1):
        h = 0.75 if i % 2 or i == 5 else 0.22
        x = s * 1.36
        dock.lathe([(0.12, -3.6), (0.115, -0.98), (0.11, -0.9), (0.105, h), (0.07, h + 0.03), (0.0, h + 0.035)], 11, (x, 0, z), (0, rnd.random(), 0), cols=[0x2C2A22, 0x2C2A22, 0x3F4A33, 0x7D6A54, 0x9A866C, 0x9A866C], mat="wood")
        if h > 0.5:
            for k in range(4):
                dock.lathe([(0.105, 0), (0.128, 0.018), (0.105, 0.036)], 11, (x, 0.42 + k * 0.034, z), col=0xB9A174)
# Sagging rope between the tall posts
for s in (-1, 1):
    for a, b in ((0.4, -8.8), (-8.8, -15.8)):
        dock.pipe([(s * 1.36, 0.5 - 0.3 * math.sin(k / 12 * math.pi), a + (b - a) * k / 12) for k in range(13)], 0.017, 0xB9A174, n=5)
# At the far end: a lantern, a ladder, a life ring, a crate, and somebody's fishing
dock.pipe([(-1.36, 0.7, -15.8), (-1.36, 1.75, -15.8), (-1.3, 1.9, -15.75), (-1.1, 1.92, -15.6)], 0.022, IRON)
dock.lathe([(0.0, 0.2), (0.09, 0.14), (0.03, 0.13)], 8, (-1.1, 1.6, -15.6), col=IRON)
dock.lathe([(0.06, 0.13), (0.065, 0.0), (0.0, -0.01)], 8, (-1.1, 1.6, -15.6), col=0xFFC070, mat="glow")
for s in (-1, 1):
    dock.pipe([(0.55 + s * 0.2, 0.45, -16.02), (0.55 + s * 0.2, 0.5, -16.15), (0.55 + s * 0.2, 0.3, -16.2), (0.55 + s * 0.2, -1.8, -16.2)], 0.02, 0x9A9DA4)
for i in range(5):
    dock.pipe([(0.35, -0.1 - i * 0.28, -16.2), (0.75, -0.1 - i * 0.28, -16.2)], 0.016, 0x9A9DA4)
ring = [(0.25 + 0.065 * math.cos(a / 8 * TAU), 0.065 * math.sin(a / 8 * TAU)) for a in range(9)]
dock.lathe(ring, 20, (1.36, 0.5, -8.98), (math.pi / 2, 0, 0), 0xE8E2D2)
for i in range(4):
    a = i / 4 * TAU + 0.4
    dock.box(0.15, 0.15, 0.09, (1.36 + math.cos(a) * 0.25, 0.5 + math.sin(a) * 0.25, -8.98), (0, 0, a), 0xC8382A, "plain", 0.03, 0)
dock.box(0.45, 0.3, 0.35, (1.0, 0.15, -14.6), (0, 0.3, 0), 0x8A6A44)
dock.lathe([(0.11, 0), (0.14, 0.25), (0.13, 0.25), (0.1, 0.03), (0, 0.03)], 12, (0.98, 0.3, -14.6), col=0x9AA4A8)
dock.pipe([(1.2, 0.02, -14.9), (1.32, 0.75, -15.8), (1.6, 1.9, -17.6)], 0.012, 0x6B4C31, ends=0.004, n=5)

# ---------- boats ----------
def hull(m, long, wide, deep, col, rim):
    secs, ribs = 15, 9
    verts, faces, cols = [], [], []
    for side_ in (1, 0.93):
        for i in range(secs):
            t = i / (secs - 1) * 2 - 1
            bow = max(0, -t)
            w = wide / 2 * (1 - abs(t) ** 2.6 * (0.98 if t < 0 else 0.35)) * side_
            top = deep * (0.62 + 0.3 * bow ** 2 + 0.06 * max(0, t) ** 2)
            keel = -deep * 0.38 * (1 - bow ** 3 * 0.9) + (0.02 if side_ < 1 else 0)
            for k in range(ribs):
                a = k / (ribs - 1) * 2 - 1
                y = keel + (top - keel) * abs(a) ** 2.1
                verts.append((w * math.copysign(abs(a) ** 0.62, a), y, t * long / 2 * side_))
                cols.append([x * (0.75 if side_ < 1 else 1) for x in lin(col if k % 8 else rim)])
    n = secs * ribs
    for s in (0, 1):
        for i in range(secs - 1):
            for k in range(ribs - 1):
                f = [s * n + i * ribs + k, s * n + i * ribs + k + 1, s * n + (i + 1) * ribs + k + 1, s * n + (i + 1) * ribs + k]
                faces.append(f if s else f[::-1])
    for i in range(secs - 1):
        for k in (0, ribs - 1):
            f = [i * ribs + k, (i + 1) * ribs + k, n + (i + 1) * ribs + k, n + i * ribs + k]
            faces.append(f if k == 0 else f[::-1])
    end = (secs - 1) * ribs
    faces.append([end + k for k in range(ribs)][::-1])
    faces.append([n + end + k for k in range(ribs)])
    m.add(verts, faces, cols, "plain", True)


boat = Model("boat", 0.7, 0.6)
hull(boat, 3.4, 1.25, 0.62, 0x3F7F86, 0xE9DCB8)
for z, w in ((-0.75, 0.92), (0.25, 1.1), (1.2, 0.95)):
    boat.box(w, 0.035, 0.26, (0, 0.2, z), (0, 0, 0), HONEY)
for s in (-1, 1):
    boat.pipe([(s * 0.25, 0.28, 1.5), (s * 0.42, 0.33, -0.9)], 0.021, 0xC79A5E)
    boat.box(0.13, 0.02, 0.5, (s * 0.44, 0.33, -1.1), (0, s * 0.07, 0), 0xC79A5E)
boat.pipe([(0, 0.52, -1.66), (-0.5, 0.3, -1.9), (-1.0, 0.75, -1.8)], 0.012, 0xB9A174, n=5)


def person(m, x, y, z, coat, trousers, up, scale=1.0):
    m.move(x, y, z, s=scale)
    m.lathe([(0.0, 0.0), (0.15, 0.02), (0.17, 0.3), (0.19, 0.55), (0.1, 0.68), (0.06, 0.74)], 9, col=coat, cols=[trousers, trousers, trousers, coat, coat, coat])
    m.ball(0.105, (0, 0.85, 0), 0xC99A78, n=9, sy=1.12)
    m.ball(0.112, (0, 0.885, 0.015), rnd.choice([0x2A1C14, 0x6A4A2A, 0xB3261E, 0x2F5A6A]), n=9, sy=0.8)
    for s in (-1, 1):
        a = s * up
        m.pipe([(s * 0.16, 0.6, 0), (s * 0.27, 0.6 + 0.2 * math.cos(a) * (1 if up > 1 else -1), -0.05), (s * 0.25, 0.6 + 0.42 * (1 if up > 1 else -0.8), -0.12)], 0.043, coat, n=6)
    m.move()


crew = Model("crew", 0.6, 0.6)
person(crew, 0, 0.2, 0.25, 0xC8483A, 0x2A3550, 2, 1.0)
person(crew, 0.2, 0.2, 1.15, 0xD9A53C, 0x3A3A42, 0, 0.8)
person(crew, -0.22, 0.2, 1.1, 0x4A86B8, 0x4A3626, 2, 0.75)
sail = Model("sail", 0.6, 1.2)
hull(sail, 6.4, 2.0, 1.1, 0xE4DCC8, 0x7D2A22)
sail.box(1.35, 0.5, 1.8, (0, 0.62, -0.3), (0, 0, 0), 0xE9E2D0, edge=0.08)
sail.pipe([(0, 0.3, -0.9), (0, 7.6, -0.9)], 0.05, 0xC79A5E, ends=0.03)
sail.pipe([(0, 1.35, -0.85), (0, 1.3, 2.4)], 0.04, 0xC79A5E)
for i in range(6):
    a, b = i / 6, (i + 1) / 6
    f = lambda k, z: (0.32 * math.sin(k * 2.6) * z, 1.45 + 5.9 * k, -0.82 + 3.1 * (1 - k) * z)
    sail.add([f(a, 0), f(a, 0.5), f(a, 1), f(b, 1), f(b, 0.5), f(b, 0)], [[0, 1, 4, 5], [1, 2, 3, 4]], lin(0xE8D9B8), "leaf", True)
for k in range(9):
    sail.ball(0.075, (0, 1.6 + k * 0.7, -0.9 - 0.27 * k * 0), [0xFFC24A, 0xFF6A4A, 0x6AD08A][k % 3], "glow", 6)
sail.ball(0.14, (0, 1.1, 2.5), 0xFFC070, "glow", 8)
person(sail, 0.4, 0.75, 1.6, 0x4A86B8, 0x2A3550, 2, 1.1)
person(sail, -0.45, 0.75, 1.9, 0xC95A9A, 0x3A3A42, 0, 1.0)

# ---------- wheelbarrow: matches the places pieces lie in (src/gear.ts) ----------
bar = Model("barrow", 0.65, 0.5)
GREEN = 0x3A7A56
tray = [(0.33, 0.425, 0.43), (0.42, 0.68, 0.52)]
o = [(-0.33, 0.425, -0.43), (0.33, 0.425, -0.43), (0.33, 0.425, 0.42), (-0.33, 0.425, 0.42), (-0.42, 0.7, -0.56), (0.42, 0.7, -0.56), (0.42, 0.66, 0.5), (-0.42, 0.66, 0.5)]
inn = [(x * 0.965, y + (0.018 if y < 0.5 else 0), z * 0.965) for x, y, z in o]
quads = [[0, 1, 2, 3], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]
for q in quads:
    bar.add([o[i] for i in q], [[0, 1, 2, 3]], vary(GREEN, 0.05))
    bar.add([inn[i] for i in q], [[3, 2, 1, 0]], vary(0x5E7F6A, 0.05))
bar.pipe([o[4], o[5], o[6], o[7], o[4]], 0.016, 0x2C5B40, n=6)
for s in (-1, 1):
    bar.pipe([(s * 0.1, 0.23, -0.66), (s * 0.2, 0.33, -0.4), (s * 0.29, 0.39, 0.1), (s * 0.29, 0.42, 0.6), (s * 0.28, 0.485, 0.98)], 0.024, 0x9A7346, "wood", 8)
    bar.pipe([(s * 0.28, 0.487, 0.95), (s * 0.28, 0.505, 1.14)], 0.031, 0x26262A, n=9)
    bar.pipe([(s * 0.29, 0.41, 0.36), (s * 0.33, 0.02, 0.46), (s * 0.33, 0.012, 0.56)], 0.017, IRON)
    bar.pipe([(s * 0.1, 0.205, -0.62), (s * 0.12, 0.42, -0.4)], 0.013, IRON)
    for z in (-0.3, 0.0, 0.3):
        bar.ball(0.012, (s * 0.372, 0.55, z), 0xA4A9B0, n=6)
bar.pipe([(-0.33, 0.1, 0.44), (0.33, 0.1, 0.44)], 0.012, IRON)
# Lantern on a post at the front
bar.pipe([(0.36, 0.5, -0.5), (0.36, 1.18, -0.52), (0.35, 1.23, -0.56), (0.33, 1.2, -0.6)], 0.012, IRON)
bar.lathe([(0.02, 1.16), (0.03, 1.12), (0.075, 1.06), (0.02, 1.055)], 10, (0.33, 0, -0.6), col=0xA83A2A)
bar.lathe([(0.07, 0.84), (0.072, 0.87), (0.05, 0.89), (0.02, 0.89)], 10, (0.33, 0, -0.6), col=0xA83A2A)
bar.lathe([(0.0, 0.84), (0.07, 0.84)], 10, (0.33, 0, -0.6), col=0xA83A2A)
bar.lathe([(0.04, 0.89), (0.06, 0.94), (0.058, 1.0), (0.035, 1.055)], 12, (0.33, 0, -0.6), col=0xFFB45A, mat="glow")
for i in range(4):
    a = i / 4 * TAU + 0.4
    bar.pipe([(0.33 + math.cos(a) * 0.07, 0.86, -0.6 + math.sin(a) * 0.07), (0.33 + math.cos(a) * 0.07, 1.06, -0.6 + math.sin(a) * 0.07)], 0.005, IRON, n=4)
wh = Model("barrow_wheel", 0.5, 0.3)
tyre = [(0.165 + 0.042 * math.cos(a / 9 * TAU), 0.045 * math.sin(a / 9 * TAU)) for a in range(10)]
wh.lathe(tyre, 26, (0, 0, 0), (0, 0, math.pi / 2), 0x242428)
wh.lathe([(0.13, -0.03), (0.135, 0), (0.13, 0.03), (0.12, 0.0), (0.13, -0.03)], 22, (0, 0, 0), (0, 0, math.pi / 2), 0xB3392C)
for i in range(8):
    a = i / 8 * TAU
    wh.pipe([(0, 0, 0), (0, math.cos(a) * 0.13, math.sin(a) * 0.13)], 0.008, 0xB3392C, n=5)
wh.cyl(0.028, 0.028, 0.18, (0.09, 0, 0), (0, 0, math.pi / 2), IRON, n=10)

# ---------- the clean-up lever, on the wall by the door. Origin at its hinge. ----------
lever = Model("lever", 0.7, 0.35)
lever.box(0.3, 0.6, 0.025, (0, 0, -0.045), (0, 0, 0), 0x6B4C31)
lever.box(0.2, 0.46, 0.012, (0, 0, -0.028), (0, 0, 0), 0x3A3E46, "plain", 0.003, 0.03)
for x in (-0.085, 0.085):
    for y in (-0.215, 0.215):
        lever.cyl(0.011, 0.009, 0.007, (x, y, -0.022), FLAT, BRASS, n=6)
lever.box(0.03, 0.36, 0.004, (0, 0, -0.021), (0, 0, 0), 0x121316, "plain", 0.001, 0)
for s in (-1, 1):
    lever.cast([(-0.024, -0.05), (-0.024, 0.05), (0.004, 0.03), (0.016, 0.0), (0.004, -0.03)], 0.012, (s * 0.032, 0, 0), col=0x7D828B, edge=0.002)
lever.cyl(0.011, 0.011, 0.092, (0.046, 0, 0), (0, 0, math.pi / 2), 0xB9BEC6, n=12)
lever.box(0.36, 0.13, 0.02, (0, 0.4, -0.042), (0, 0, 0.02), 0xD8C49A, "wood", 0.006)
lever.text("CLEAN UP", 0.066, (0, 0.402, -0.03), (0, 0, 0.02), 0xA3231B, deep=0.002)
arm = Model("lever_arm", 0.5, 0.2)
arm.cyl(0.02, 0.02, 0.036, (0.018, 0, 0), (0, 0, math.pi / 2), 0x7D828B, n=16)
arm.pipe([(0, 0, 0), (0, 0.27, 0)], 0.0115, 0xB9BEC6, n=12)
arm.lathe([(0.0, 0.2), (0.016, 0.2), (0.021, 0.215), (0.019, 0.25), (0.022, 0.29), (0.018, 0.315), (0.0, 0.322)], 18, col=0xC8281C)

# ---------- tube and its sandbox ----------
tube = Model("tube", 0.7, 0.35)
R = 0xBE3426
tube.lathe([(0.122, -0.02), (0.13, -0.02), (0.13, 0.045), (0.139, 0.055), (0.139, 0.115), (0.13, 0.125), (0.13, 0.8), (0.139, 0.81), (0.139, 0.87), (0.13, 0.88), (0.13, 0.905), (0.137, 0.915), (0.133, 0.927), (0.12, 0.92), (0.117, 0.85), (0.115, 0.05), (0.0, 0.05)], 28,
           cols=[R, R, R, BRASS, BRASS, R, R, BRASS, BRASS, R, R, 0x8C2119, 0x8C2119, 0x4A1510, 0x2A1412, 0x100A0A, 0x100A0A])
for i in range(4):
    a = i / 4 * TAU
    tube.ball(0.011, (math.cos(a) * 0.14, 0.84, math.sin(a) * 0.14), 0xE8C060, n=6)
tray_ = Model("tray", 0.7, 0.35)
for s in (-1, 1):
    for y in (-0.055, 0.06):
        tray_.box(0.92, 0.112, 0.035, (0, y, s * 0.44), (0, 0, 0), 0x94704A)
        tray_.box(0.035, 0.112, 0.86, (s * 0.44, y, 0), (0, 0, 0), 0x94704A)
    for q in (-1, 1):
        tray_.box(0.05, 0.25, 0.05, (s * 0.41, 0.005, q * 0.41), (0, 0, 0), 0x6B4C31)
n = 11
verts = [((i / (n - 1) - 0.5) * 0.85, 0.085 + 0.022 * noise.noise(Vector((i * 0.7, j * 0.7, 2))) + 0.03 * math.exp(-((i - 5) ** 2 + (j - 5) ** 2) / 5), (j / (n - 1) - 0.5) * 0.85) for j in range(n) for i in range(n)]
tray_.add(verts, [[j * n + i, (j + 1) * n + i, (j + 1) * n + i + 1, j * n + i + 1] for j in range(n - 1) for i in range(n - 1)], [vary(0xC2A878, 0.12) for _ in verts], "plain", True)

# ---------- ducks ----------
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
    s.iterations, s.factor = 8, 0.6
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


BODY = melt([((0, 0.09, 0), 0.15, (0.85, 0.68, 1.3)), ((0, 0.1, -0.1), 0.11, (0.95, 0.9, 1)), ((0, 0.15, 0.17), 0.075, (0.8, 0.45, 1.5)), ((0, 0.185, 0.25), 0.03, (0.9, 0.6, 1.6)), ((0, 0.17, -0.145), 0.062, (0.9, 1.3, 0.9)), ((0, 0.225, -0.158), 0.047, (0.95, 1.4, 0.95)), ((0.095, 0.12, 0.05), 0.08, (0.35, 0.6, 1.7)), ((-0.095, 0.12, 0.05), 0.08, (0.35, 0.6, 1.7))], 0.014, 900)
HEAD = melt([((0, 0.01, 0), 0.068, (0.88, 0.95, 1.06)), ((0, -0.015, -0.035), 0.05, (0.85, 0.75, 1)), ((0, -0.05, 0.012), 0.045, (0.95, 1.1, 0.9))], 0.009, 460)
for kind in "ab":
    body = Model("duck_body_" + kind, 0.35, 0.2)
    cols = []
    for x, y, z in BODY[0]:
        speck = 0.8 + 0.45 * noise.noise(Vector((x * 46, y * 46, z * 24)))
        if kind == "a":
            c = mixc(lin(0x6E3F28), lin(0xB9B4AA), (z + 0.1) / 0.05)
            if y > 0.2 and z < -0.08:
                c = lin(0xEDE8DC) if y < 0.232 else lin(0x1C5B40)
            if z > 0.15:
                c = lin(0x1E1C1E) if y > 0.12 else lin(0xE8E4DA)
            if abs(x) > 0.1 and 0.07 < z < 0.13 and y > 0.1:
                c = lin(0x2F55B0)
        else:
            c = [q * speck for q in mixc(lin(0x9A7448), lin(0x6A4B30), (y - 0.05) / 0.14)]
        cols.append(c)
    body.add(BODY[0], BODY[1], cols, "plain", True)
    head = Model("duck_head_" + kind, 0.3, 0.15)
    cols = [lin(0x1F6B4A) if kind == "a" else [q * (0.85 + 0.4 * noise.noise(Vector((x * 50, y * 50, z * 50)))) for q in lin(0xA88358 if y < 0.02 else 0x6A4B30)] for x, y, z in HEAD[0]]
    head.add(HEAD[0], HEAD[1], cols, "plain", True)
    bill = 0xE8B030 if kind == "a" else 0xC8783A
    head.lathe([(0.03, 0), (0.028, 0.035), (0.031, 0.07), (0.02, 0.092), (0.0, 0.097)], 10, (0, -0.012, -0.06), (-math.pi / 2 - 0.12, 0, 0), bill, sz=0.42)
    for s in (-1, 1):
        head.ball(0.0115, (s * 0.052, 0.022, -0.036), 0x0A0A0C, n=8)
        head.ball(0.004, (s * 0.059, 0.027, -0.043), 0xFFFFFF, n=5)

# ---------- plants and stones ----------
for k in range(3):
    pine = Model("pine_%d" % k, 0.55, 1.6)
    r = random.Random(k + 20)
    high = 8.2 + k * 0.9
    pine.lathe([(0.24, -0.4), (0.17, 1.2), (0.09, high * 0.6), (0.02, high * 0.97)], 7, col=0x4A3A2C, mat="wood")
    tiers = 9 + k
    for t in range(tiers):
        u = t / (tiers - 1)
        y = 1.15 + (high - 1.7) * u ** 0.92
        rad = (1.9 - 0.15 * k) * (1 - u) ** 0.8 + 0.2
        n = 9 if u < 0.7 else 7
        spin = r.random() * TAU
        verts, cols, faces = [(0, y + rad * 0.52 + 0.2, 0)], [lin(0x16281C)], []
        for i in range(n * 2):
            a = i / (n * 2) * TAU + spin
            tip = i % 2 == 0
            q = rad * ((0.9 + r.random() * 0.24) if tip else 0.56)
            verts.append((math.cos(a) * q, y - (rad * 0.2 if tip else 0.02) + (r.random() - 0.5) * 0.09, math.sin(a) * q))
            cols.append(vary(0x3F6A42 if tip else 0x24402B, 0.2))
            faces.append([0, 1 + (i + 1) % (n * 2), 1 + i])
        pine.add(verts, faces, cols, "leaf")
for k in range(2):
    bush = Model("bush_%d" % k, 0.5, 0.5, True)
    r = random.Random(k + 40)
    for i in range(95):
        a, b, d = r.random() * TAU, r.random() ** 0.7, 0.5 + 0.14 * r.random()
        p = Vector((math.cos(a) * math.sqrt(1 - b * b) * d, b * d * 0.85 + 0.03, math.sin(a) * math.sqrt(1 - b * b) * d))
        n_ = p.normalized()
        s1 = n_.cross(Vector((r.random() - 0.5, r.random(), r.random() - 0.5))).normalized() * 0.09
        s2 = n_.cross(s1).normalized() * 0.13
        bush.add([p - s2, p + s1 + n_ * 0.03, p + s2 + n_ * 0.05, p - s1 + n_ * 0.03], [[0, 1, 2, 3]], vary(0x4C7340 if k else 0x3D6238, 0.35), "leaf")
        if k and i % 7 == 0:
            bush.ball(0.024, tuple(p + n_ * 0.05), 0xE6DCE8, n=5)
reed = Model("reeds", 0.4, 0.5)
for i in range(16):
    a, d, h = rnd.random() * TAU, rnd.random() * 0.32, 0.8 + rnd.random() * 0.75
    x, z, lx, lz = math.cos(a) * d, math.sin(a) * d, (rnd.random() - 0.5) * 0.4, (rnd.random() - 0.5) * 0.4
    if i % 4 == 0:
        reed.pipe([(x, -0.5, z), (x + lx * 0.2, h * 0.6, z + lz * 0.2), (x + lx * 0.5, h * 1.15, z + lz * 0.5)], 0.008, 0x6F7F42, n=4)
        reed.cyl(0.024, 0.024, 0.17, (x + lx * 0.45, h, z + lz * 0.45), (0, 0, 0), 0x5A3820, n=7)
    else:
        w = 0.016
        reed.add([(x - w, -0.5, z), (x + w, -0.5, z), (x + lx * 0.35 + w, h * 0.6, z + lz * 0.35), (x + lx * 0.35 - w, h * 0.6, z + lz * 0.35), (x + lx, h, z + lz)], [[0, 1, 2, 3], [3, 2, 4]], [lin(0x3A4A26)] * 2 + [vary(0x6C8440, 0.2)] * 2 + [lin(0x9AA85C)], "leaf")
grass = Model("grass", 0, 0.1)
for i in range(5):
    a, d = i * 2.4, 0.03 + 0.045 * (i % 3)
    x, z, h = math.cos(a) * d, math.sin(a) * d, 0.15 + 0.035 * (i % 4)
    q = Vector((-math.sin(a), 0, math.cos(a))) * 0.011
    mid, tip = (x * 1.5, h * 0.62, z * 1.5), (x * 2.9, h, z * 2.9)
    grass.add([(x - q.x, 0, z - q.z), (x + q.x, 0, z + q.z), (mid[0] + q.x * 0.7, mid[1], mid[2] + q.z * 0.7), (mid[0] - q.x * 0.7, mid[1], mid[2] - q.z * 0.7), tip], [[0, 1, 2, 3], [3, 2, 4]], [lin(0x34471F)] * 2 + [lin(0x5D7A38)] * 2 + [lin(0x93A858)], "leaf")
flower = Model("flower", 0, 0.1)
flower.pipe([(0, 0, 0), (0.01, 0.12, 0.01), (0.03, 0.24, 0.0)], 0.004, 0x5D7A38, n=3)
for i in range(6):
    a = i / 6 * TAU
    flower.add([(0.03, 0.245, 0), (0.03 + math.cos(a - 0.4) * 0.03, 0.255, math.sin(a - 0.4) * 0.03), (0.03 + math.cos(a) * 0.045, 0.25, math.sin(a) * 0.045), (0.03 + math.cos(a + 0.4) * 0.03, 0.255, math.sin(a + 0.4) * 0.03)], [[0, 1, 2, 3]], lin(0xEFEAF4), "leaf")
flower.ball(0.012, (0.03, 0.252, 0), 0xF0C040, n=5)
for k in range(3):
    Model("rock_%d" % k, 0.4, 0.3).rock(0.2, k * 7 + 3, (0, 0, 0), 0.62 + 0.1 * k, [0x7B766E, 0x6A6C72, 0x8A8070][k], 2, 0.5, [None, 0x5A6B3A, None][k])
log = Model("log", 0.6, 0.6, True)
log.lathe([(0.0, 0.0), (0.2, 0.0), (0.225, 0.04), (0.2, 0.9), (0.215, 1.7), (0.19, 2.5), (0.0, 2.52)], 12, (-1.25, 0.17, 0), (0, 0, -math.pi / 2), cols=[0xB99468, 0xA8835A, 0x4C3B2B, 0x5A4734, 0x4C3B2B, 0x5A4734, 0xA8835A], mat="wood")
log.pipe([(0.3, 0.3, 0.05), (0.45, 0.6, 0.2), (0.5, 0.75, 0.22)], 0.05, 0x5A4734, ends=0.03)
log.rock(0.12, 4, (-0.7, 0.33, 0.05), 0.35, 0x5A7038, 1)

# ---------- far away: the town (world coordinates) and its big wheel ----------
town = Model("town", 0, 1)
r = random.Random(12)
x = -190
while x < 118:
    w = 7 + r.random() * 9
    mid = x + w / 2
    k = math.exp(-((mid + 45) / 90) ** 2)
    h = 5 + r.random() * 5 + k * 8 * r.random()
    row = r.random() * 14
    z, y = -412 - row + abs(mid) * 0.12, 1 + row * 0.35
    d = 8
    wall = vary(r.choice([0x4A4038, 0x55483C, 0x3E4048, 0x5A4A44]), 0.2)
    town.add([(x, y - 3, z), (x + w, y - 3, z), (x + w, y + h, z), (x, y + h, z)], [[0, 1, 2, 3]], wall)
    town.add([(x - 0.5, y + h, z + 0.4), (x + w + 0.5, y + h, z + 0.4), (x + w * 0.5 + w * 0.3, y + h + 3.6, z - d / 2), (x + w * 0.2, y + h + 3.6, z - d / 2)], [[0, 1, 2, 3]], vary(0x2C2830, 0.2))
    for fy in range(int(h // 3)):
        for fx in range(int(w // 2.6)):
            if r.random() < 0.45:
                q = r.random() * 0.75 + 0.2
                c = [v_ * q for v_ in lin(r.choice([0xFFC068, 0xFFB050, 0xFFD890, 0xFFA850, 0xCFE0FF]))]
                a, b = x + 1.2 + fx * 2.6, y + 0.9 + fy * 3
                town.add([(a, b, z + 0.2), (a + 1.2, b, z + 0.2), (a + 1.2, b + 1.6, z + 0.2), (a, b + 1.6, z + 0.2)], [[0, 1, 2, 3]], c, "glow")
    x += w + r.random() * 3
# Church with a lit clock
town.box(9, 13, 9, (-18, 7, -418), col=0x5A5048, mat="plain", edge=0.2)
town.box(5, 24, 5, (-18, 12, -412), col=0x5A5048, mat="plain", edge=0.2)
town.lathe([(3.9, 24), (0.1, 38)], 4, (-18, 0, -412), (0, math.pi / 4, 0), 0x2C3A3A, smooth=False)
town.lathe([(0.0, 0), (1.5, 0)], 14, (-18, 20, -409.3), (-math.pi / 2, 0, 0), 0xFFE0A0, "glow")
# Quay with street lamps
# (the wheel is a separate model so the game can turn it)
town.box(320, 3, 3, (-36, 0.6, -400), col=0x3A3A40, mat="plain", edge=0.1)
for i in range(38):
    town.ball(0.55, (-186 + i * 8, 6.2, -399.5 + abs(-186 + i * 8 + 36) * 0.0), [0xFFB860, 0xFFC880][i % 2], "glow", 5)
wheel = Model("wheel", 0, 1)
for rr in (17, 15.4):
    wheel.pipe([(math.cos(i / 32 * TAU) * rr, math.sin(i / 32 * TAU) * rr, 0) for i in range(33)], 0.22, 0x8A8D94, n=4)
for i in range(16):
    a = i / 16 * TAU
    c, s = math.cos(a), math.sin(a)
    wheel.pipe([(0, 0, 0), (c * 17, s * 17, 0)], 0.13, 0x8A8D94, n=3)
    wheel.ball(0.75, (c * 17, s * 17, 0.6), [0xFF4A3C, 0xFFC24A, 0x4AD07A, 0x4AA0FF][i % 4], "glow", 6)
    for q in (6, 11):
        wheel.ball(0.4, (c * q, s * q, 0.5), [0xFFF0C8, 0xFF9AC0][i % 2], "glow", 5)
wheel.ball(1.3, (0, 0, 0.6), 0xFFE0A0, "glow", 8)

# ---------- shadows, export ----------
trees = {k: m.tree() for k, m in Model.all.items()}
for k, m in Model.all.items():
    near = [trees["shed_out"], trees["shed_in"]] if k.startswith("shed") else [trees[k]]
    if m.shade:
        m.darken(near)
obs = {k: m.make() for k, m in Model.all.items()}
total = 0
for k, ob in obs.items():
    ob.data.calc_loop_triangles()
    n = len(ob.data.loop_triangles)
    total += n
    print("MODEL %-14s %6d triangles" % (k, n))
print("TOTAL %d" % total)
bpy.ops.export_scene.gltf(
    filepath=os.path.join(OUT, "world.glb"),
    export_format="GLB",
    export_image_format="NONE",
    export_vertex_color="ACTIVE",
    export_yup=True,
    export_animations=False,
)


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


pack(os.path.join(OUT, "world.glb"))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "world.blend"))

if PREVIEW:
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 900, 600
    sc.view_settings.view_transform = "Standard"
    sc.world = sc.world or bpy.data.worlds.new("w")
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.45, 0.55, 0.75, 1)
        bg.inputs[1].default_value = 0.6
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 2.6
    sun.rotation_euler = (0.8, 0.2, 2.6)
    lamp = bpy.data.objects.new("lamp", bpy.data.lights.new("lamp", "POINT"))
    lamp.data.energy = 130
    lamp.location = (0, -0.2, 2.45)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    for ob in (sun, lamp, cam):
        sc.collection.objects.link(ob)
    sc.camera = cam

    def shoot(name, show, eye, look, fov=50):
        for k, ob in obs.items():
            ob.hide_render = k not in show
            ob.location = (0, 0, 0)
        for k, p in (show.items() if isinstance(show, dict) else []):
            obs[k].location = (p[0], -p[2], p[1])
        cam.location = (eye[0], -eye[2], eye[1])
        d = Vector((look[0], -look[2], look[1])) - cam.location
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        cam.data.angle = math.radians(fov)
        sc.render.filepath = os.path.join(OUT, "view_%s.png" % name)
        bpy.ops.render.render(write_still=True)

    O = (0, 0, 0)
    shoot("shed", ["shed_out", "shed_in"], (-5.5, 2.2, -9.5), (0, 2.2, 0))
    shoot("inside", ["shed_out", "shed_in"], (-1.0, 1.65, -2.7), (0.3, 1.35, 3), 75)
    shoot("right", ["shed_out", "shed_in"], (-2.2, 1.65, 0.6), (3, 1.3, -1.2), 75)
    shoot("left", ["shed_out", "shed_in"], (2.0, 1.65, 0.2), (-3, 1.5, -0.1), 75)
    shoot("vice", ["shed_out", "shed_in"], (-1.55, 1.42, 1.1), (-2.08, 1.02, 1.85), 40)
    shoot("vice2", ["shed_out", "shed_in"], (-2.75, 1.3, 1.35), (-2.08, 1.02, 1.85), 40)
    shoot("lever", {"shed_out": O, "shed_in": O, "lever": (0.23, 1.32, -2.88), "lever_arm": (0.23, 1.32, -2.88)}, (0.5, 1.6, -1.6), (0.23, 1.4, -2.9), 50)
    shoot("dock", {"dock": O, "boat": (2.6, -0.85, -8)}, (3.5, 1.9, 3.5), (0, -0.2, -8), 60)
    shoot("barrow", {"barrow": O, "barrow_wheel": (0, 0.205, -0.62), "tube": (1.1, 0.12, 0), "tray": (1.1, 0, 0)}, (-0.9, 1.5, 2.2), (0.45, 0.45, 0))
    shoot("ducks", {"duck_body_a": O, "duck_head_a": (0, 0.27, -0.16), "duck_body_b": (0.55, 0, 0.1), "duck_head_b": (0.55, 0.27, -0.06)}, (-0.75, 0.5, -0.9), (0.2, 0.15, 0))
    shoot("plants", {"pine_0": (-3, 0, 3), "pine_1": (1, 0, 5), "pine_2": (5, 0, 4), "bush_0": (-2, 0, -3), "bush_1": (-0.6, 0, -3), "reeds": (0.7, 0, -3), "rock_0": (1.5, 0, -3.4), "rock_1": (2.0, 0, -3.4), "log": (3, 0, -2.4), "flower": (0.1, 0, -5), "grass": (0.3, 0, -5)}, (0.6, 1.8, -8.5), (0.8, 2.6, 0), 65)
    shoot("boats", {"sail": O, "boat": (-5, 0, -1), "crew": (-5, 0, -1)}, (-6, 3, -9), (-1.5, 2.6, 0), 55)
    shoot("town", {"town": O, "wheel": (-75, 20, -396)}, (0, 1.7, -200), (-40, 14, -410), 60)
print("DONE")
