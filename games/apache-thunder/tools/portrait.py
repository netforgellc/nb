"""Renders the co-pilot's portrait for the radio lines.

    blender -b --factory-startup --python portrait.py -- <output folder>

Writes portrait.png with a clear background. Everything is made of simple shapes, like the rest of the game.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1]
if not bpy.app.background:
    raise SystemExit("Run this with blender -b. It empties the scene.")
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
sc = bpy.context.scene


def mat(name, color, rough=0.6, metal=0.0, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF") or m.node_tree.nodes.new("ShaderNodeBsdfPrincipled")
    lin = [((c / 255) / 12.92 if c / 255 <= 0.04045 else ((c / 255 + 0.055) / 1.055) ** 2.4) for c in color]
    b.inputs["Base Color"].default_value = (*lin, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if "Coat Weight" in b.inputs:
        b.inputs["Coat Weight"].default_value = coat
    return m


SKIN, HELMET, DARK = mat("skin", (150, 98, 68), 0.55), mat("helmet", (92, 98, 70), 0.5, 0, 0.3), mat("dark", (24, 24, 26), 0.45)
SUIT, GOLD, HAIR = mat("suit", (98, 92, 64), 0.85), mat("gold", (226, 170, 60), 0.4), mat("hair", (92, 88, 86), 0.8)
VISOR, LIP, WHITE = mat("visor", (150, 78, 22), 0.08, 0.6, 1), mat("lip", (118, 62, 50), 0.6), mat("white", (220, 214, 200), 0.6)


def ball(at, size, m, rot=(0, 0, 0), cut=None):
    """`cut` keeps only the points for which it is true, in the ball's own unit space."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=40, location=at, rotation=rot)
    o = bpy.context.object
    if cut:
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not cut(v.co)], context="VERTS")
        bm.to_mesh(o.data)
        bm.free()
        s = o.modifiers.new("t", "SOLIDIFY")
        s.thickness = 0.05
        s.offset = 0
    o.scale = size
    o.data.materials.append(m)
    bpy.ops.object.shade_smooth()
    return o


def tube(points, r, m):
    c = bpy.data.curves.new("c", "CURVE")
    c.dimensions, c.bevel_depth, c.bevel_resolution = "3D", r, 6
    s = c.splines.new("NURBS")
    s.points.add(len(points) - 1)
    for p, q in zip(s.points, points):
        p.co = (*q, 1)
    s.use_endpoint_u, s.order_u = True, 3
    o = bpy.data.objects.new("tube", c)
    o.data.materials.append(m)
    sc.collection.objects.link(o)


# x right, y away from the camera, z up. The face looks at the camera, a little to its side.
ball((0, 0, 0), (0.78, 0.86, 1.02), SKIN)
ball((0, -0.3, -0.62), (0.5, 0.5, 0.42), SKIN)
ball((0, -0.86, -0.12), (0.1, 0.17, 0.13), SKIN)
ball((0, -0.82, 0.08), (0.09, 0.12, 0.24), SKIN)
for s in (-1, 1):
    ball((s * 0.36, -0.5, -0.2), (0.3, 0.29, 0.3), SKIN)
    ball((s * 0.7, 0.0, -0.5), (0.14, 0.3, 0.36), HAIR)
ball((0.02, -0.745, -0.44), (0.23, 0.08, 0.035), LIP, (0, -0.08, 0))
ball((0.02, -0.735, -0.505), (0.17, 0.08, 0.035), LIP, (0, -0.08, 0))
# Helmet with an opening for the face, visor down, a stripe over the top
ball((0, 0.1, 0.18), (1.08, 1.12, 1.06), HELMET, cut=lambda v: v.z > 0.06 or v.y > -0.1 + max(0, -v.z) * 0.3)
ball((0, 0.1, 0.18), (1.1, 1.14, 1.09), GOLD, cut=lambda v: abs(v.x) < 0.09 and v.z > 0.45)
ball((0, 0.06, 0.16), (1.06, 1.16, 1.02), VISOR, cut=lambda v: v.y < -0.42 and -0.19 < v.z < 0.4)
for s in (-1, 1):
    ball((s * 1.02, 0.05, -0.16), (0.2, 0.36, 0.42), DARK)
    ball((s * 1.16, 0.05, -0.16), (0.08, 0.2, 0.24), HELMET)
# Microphone on its arm
tube([(-1.08, -0.1, -0.32), (-1.0, -0.62, -0.6), (-0.62, -0.96, -0.62), (-0.2, -1.02, -0.52)], 0.035, DARK)
ball((-0.14, -1.02, -0.5), (0.15, 0.09, 0.09), DARK)
tube([(-0.72, -0.3, -0.72), (-0.35, -0.66, -1.06), (0.35, -0.66, -1.06), (0.72, -0.3, -0.72)], 0.045, DARK)
# Shoulders, collar, harness
ball((0, 0.25, -1.75), (1.75, 0.85, 0.8), SUIT)
ball((0, 0.0, -1.12), (0.52, 0.5, 0.5), SUIT)
for s in (-1, 1):
    tube([(s * 0.95, 0.1, -0.98), (s * 0.72, -0.52, -1.3), (s * 0.5, -0.72, -2.1)], 0.1, DARK)
    ball((s * 1.15, -0.32, -1.42), (0.2, 0.06, 0.13), GOLD, (0.4, 0, s * 0.5))


def light(kind, at, power, color, size=2.0):
    d = bpy.data.lights.new("l", "AREA")
    d.energy, d.color, d.size = power, color, size
    o = bpy.data.objects.new(kind, d)
    o.location = at
    o.rotation_euler = (Vector((0, 0, -0.2)) - o.location).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(o)


light("key", (-3.2, -3.4, 2.6), 330, (1, 0.8, 0.56))
light("rim", (3.4, 2.4, 1.8), 420, (0.55, 0.75, 1))
light("fill", (2.6, -4, -0.6), 60, (1, 0.62, 0.4), 4)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.location = (-1.5, -6.6, 0.3)
cam.rotation_euler = (Vector((0, 0, -0.32)) - cam.location).to_track_quat("-Z", "Y").to_euler()
cam.data.angle = math.radians(27)
sc.collection.objects.link(cam)
sc.camera = cam
sc.render.engine = "CYCLES"
sc.cycles.samples = 160
sc.render.resolution_x = sc.render.resolution_y = 320
sc.render.film_transparent = True
sc.view_settings.view_transform = "AgX"
sc.render.filepath = os.path.join(OUT, "portrait.png")
bpy.ops.render.render(write_still=True)
print("DONE")
