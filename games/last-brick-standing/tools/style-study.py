"""One collapsing wall, four looks.
blender -b --factory-startup --python style-study.py -- <outdir> <A|B|C|D> [scale%]
A realistic hall, B handmade miniature, C neon, D painted storybook. Layout, camera and seed never change."""
import bpy, bmesh, sys, math, random, os
import numpy as np
from mathutils import Matrix, Vector, Euler, noise

args = sys.argv[sys.argv.index("--") + 1:]
OUT, ST = args[0], args[1]
PCT = int(args[2]) if len(args) > 2 else 100
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
S = bpy.context.scene
random.seed(11)


def hexc(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)


PAL = {
    'A': dict(stone='8d857a', wood='7a4d2b', glass='bfe0e0', steel='9aa0a6', ice='a8d4ee', chain='5a5854', wall='4b453f',
              back='3a3531', bat='b9bec4', batglow='ff8a2a', ball='ffb45a', spark='ff9a3a'),
    'B': dict(stone='cfc6b4', wood='d99a55', glass='8fd3d6', steel='e2574c', ice='7fb7ea', chain='f0c04a', wall='f1e6d2',
              back='7cc0b8', bat='e8493f', batglow='fff2d0', ball='fff0b0', spark='ffd34a'),
    'C': dict(stone='a45cff', wood='ff8a2a', glass='38f0ff', steel='ff3f8e', ice='4a8dff', chain='ffe14a', wall='3a4cff',
              back='0a0a18', bat='4affc0', batglow='4affc0', ball='ffffff', spark='ffe9a0'),
    'D': dict(stone='8f7fc0', wood='e0803a', glass='6fe3d0', steel='4a6fb8', ice='a6e4ff', chain='f2b441', wall='54408c',
              back='ff9a5a', bat='ffd23f', batglow='fff0a0', ball='fff6c8', spark='ffe066'),
}[ST]
P = {k: hexc(v) for k, v in PAL.items()}

# ---------- materials ----------
MATS = {}


def principled(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree, m.node_tree.nodes['Principled BSDF']


def emission(name, col, k):
    key = (name, k)
    if key not in MATS:
        m, nt, b = principled(name)
        b.inputs['Base Color'].default_value = (0, 0, 0, 1)
        b.inputs['Emission Color'].default_value = (*col, 1)
        b.inputs['Emission Strength'].default_value = k
        MATS[key] = m
    return MATS[key]


def surface(kind):
    if kind in MATS:
        return MATS[kind]
    m, nt, b = principled(kind)
    N, L = nt.nodes, nt.links
    col = P[kind]
    rough = dict(stone=.85, wood=.6, glass=.04, steel=.32, ice=.12, chain=.4, wall=.9, back=.95, bat=.25)[kind]
    metal = dict(steel=1, chain=1, bat=1).get(kind, 0)
    if ST == 'B':
        rough, metal = dict(glass=.1, ice=.2, steel=.35, bat=.3, chain=.35).get(kind, .6), 0
    if ST == 'D':
        rough, metal = .75, 0
    if ST == 'C':
        rough, metal = .18, 0
        col = tuple(.012 + c * .035 for c in col)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    info = N.new('ShaderNodeObjectInfo')
    tc = N.new('ShaderNodeTexCoord')
    # every block a slightly different shade
    hsv = N.new('ShaderNodeHueSaturation')
    vary = N.new('ShaderNodeMapRange')
    spread = dict(A=.35, B=.12, C=.0, D=.22)[ST]
    vary.inputs['To Min'].default_value, vary.inputs['To Max'].default_value = 1 - spread, 1 + spread
    L.new(info.outputs['Random'], vary.inputs['Value'])
    L.new(vary.outputs[0], hsv.inputs['Value'])
    hsv.inputs['Color'].default_value = (*col, 1)
    L.new(hsv.outputs[0], b.inputs['Base Color'])
    if ST in 'AD' and kind in ('stone', 'wall', 'back', 'wood', 'steel', 'chain', 'ice'):
        add = N.new('ShaderNodeVectorMath')
        L.new(tc.outputs['Object'], add.inputs[0])
        sep = N.new('ShaderNodeVectorMath')
        sep.operation = 'SCALE'
        sep.inputs[0].default_value = (31, 17, 53)
        L.new(info.outputs['Random'], sep.inputs['Scale'])
        L.new(sep.outputs[0], add.inputs[1])
        mp = N.new('ShaderNodeMapping')
        L.new(add.outputs[0], mp.inputs['Vector'])
        if kind == 'wood':
            mp.inputs['Scale'].default_value = (.7, 5, 9)
        nz = N.new('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = dict(stone=3.5, wall=1.6, back=1.1, wood=2.2, steel=5, chain=9, ice=2)[kind]
        nz.inputs['Detail'].default_value = 9 if ST == 'A' else 2
        nz.inputs['Roughness'].default_value = .68
        L.new(mp.outputs[0], nz.inputs['Vector'])
        ramp = N.new('ShaderNodeValToRGB')
        lo, hi = (.42, 1.25) if ST == 'A' else (.78, 1.18)
        ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = .32, .68
        ramp.color_ramp.elements[0].color = (*[c * lo for c in col], 1)
        ramp.color_ramp.elements[1].color = (*[min(1, c * hi) for c in col], 1)
        L.new(nz.outputs[0], ramp.inputs[0])
        L.new(ramp.outputs[0], hsv.inputs['Color'])
        if ST == 'A':
            bump = N.new('ShaderNodeBump')
            bump.inputs['Strength'].default_value = dict(stone=.8, wall=.9, back=.7, wood=.45, steel=.08, chain=.3, ice=.25)[kind]
            bump.inputs['Distance'].default_value = .08
            L.new(nz.outputs[0], bump.inputs['Height'])
            L.new(bump.outputs[0], b.inputs['Normal'])
            if kind in ('steel', 'chain'):
                rr = N.new('ShaderNodeMapRange')
                rr.inputs['To Min'].default_value, rr.inputs['To Max'].default_value = .18, .62
                L.new(nz.outputs[0], rr.inputs['Value'])
                L.new(rr.outputs[0], b.inputs['Roughness'])
    if kind in ('glass', 'ice') and ST != 'C':
        b.inputs['Transmission Weight'].default_value = dict(A=.92, B=.55, D=.35)[ST] if kind == 'glass' else dict(A=.6, B=.35, D=.2)[ST]
        b.inputs['IOR'].default_value = 1.3
    if kind in ('glass', 'ice') and ST == 'A':
        b.inputs['Transmission Weight'].default_value = .55
        b.inputs['Emission Color'].default_value = (*col, 1)
        b.inputs['Emission Strength'].default_value = .07
    if kind in ('glass', 'ice') and ST == 'D':
        b.inputs['Emission Color'].default_value = (*col, 1)
        b.inputs['Emission Strength'].default_value = .18
    MATS[kind] = m
    return m


# ---------- meshes ----------
BEV = dict(A=.035, B=.09, C=.03, D=.075)[ST]
EDGES = {}


def finish(bm, name, mat, M, smooth):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    S.collection.objects.link(ob)
    me.materials.append(mat)
    ob.matrix_world = M
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    return ob


def place(x, y, z, rx=0, ry=0, rz=0):
    return Matrix.Translation((x, y, z)) @ Euler([math.radians(a) for a in (rx, ry, rz)]).to_matrix().to_4x4()


def glow_edges(kind, M, d):
    """Neon look: the twelve edges of a box as light tubes."""
    h = [v / 2 for v in d]
    for ax in range(3):
        u, v = [a for a in range(3) if a != ax]
        for su in (-1, 1):
            for sv in (-1, 1):
                a = [0, 0, 0]
                a[u], a[v] = su * h[u], sv * h[v]
                a[ax] = -h[ax]
                b = list(a)
                b[ax] = h[ax]
                EDGES.setdefault(kind, []).append((M @ Vector(a), M @ Vector(b)))


def block(kind, x, z, w, h, d=.95, rot=0, y=0, rx=0, rz=0, gap=.03, edges=True):
    M = place(x, y, z, rx, rot, rz)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    s = (w - gap, d, h - gap)
    rough = ST in 'AD' and kind in ('stone', 'wall')
    if rough:
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True)
    for v in bm.verts:
        v.co = Vector((v.co.x * s[0], v.co.y * s[1], v.co.z * s[2]))
        if rough:
            k = .035 if ST == 'A' else .05
            v.co += Vector([(random.random() - .5) * k for _ in range(3)])
    if rough:
        sharp = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > .9]
    else:
        sharp = bm.edges[:]
    bmesh.ops.bevel(bm, geom=sharp, offset=min(BEV, min(s) * .3), segments=1 if ST == 'D' else 3, affect='EDGES', profile=.5)
    if ST == 'C' and edges:
        glow_edges(kind, M, s)
    return finish(bm, kind, surface(kind), M, ST in 'BC')


def chunk(kind, x, y, z, r, flat=False):
    """A broken piece: a rough lump, or a thin shard of glass."""
    bm = bmesh.new()
    if flat:
        n = random.choice((3, 4))
        pts = [(math.cos(a) * r * random.uniform(.5, 1.5), math.sin(a) * r * random.uniform(.5, 1.3))
               for a in sorted(random.uniform(0, 6.28) for _ in range(n))]
        for t in (-.03, .03):
            for px, pz in pts:
                bm.verts.new((px, t, pz))
    else:
        for _ in range(11):
            v = Vector([random.gauss(0, 1) for _ in range(3)]).normalized() * r * random.uniform(.75, 1.1)
            if kind == 'wood':
                v = Vector((v.x * 2.4, v.y * .45, v.z * .4))
            bm.verts.new(v)
    r1 = bmesh.ops.convex_hull(bm, input=bm.verts[:])
    bmesh.ops.delete(bm, geom=list({g for g in r1['geom_interior'] + r1['geom_unused'] if isinstance(g, bmesh.types.BMVert)}), context='VERTS')
    if ST in 'BD' and not flat:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r * .1, segments=2, affect='EDGES')
    M = place(x, y, z, *[random.uniform(0, 360) for _ in range(3)])
    if ST == 'C':
        for e in bm.edges:
            EDGES.setdefault(kind, []).append((M @ e.verts[0].co, M @ e.verts[1].co))
    return finish(bm, 'chunk', surface(kind), M, False)


def tube(a, b, r, mat, r2=None, seg=10):
    a, b = Vector(a), Vector(b)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=(b - a).length)
    q = Vector((0, 0, 1)).rotation_difference((b - a).normalized()).to_matrix().to_4x4()
    return finish(bm, 'tube', mat, Matrix.Translation((a + b) / 2) @ q, True)


def ball(p, r, mat, seg=40):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=r)
    return finish(bm, 'ball', mat, Matrix.Translation(p), True)


def chain(x0, z0, x1, z1, y=0, r=.13):
    a, b = Vector((x0, y, z0)), Vector((x1, y, z1))
    n = max(2, round((b - a).length / (r * 1.75)))
    q = Vector((0, 0, 1)).rotation_difference((b - a).normalized())
    for i in range(n):
        bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=r * .3, major_segments=20, minor_segments=8)
        o = bpy.context.object
        o.matrix_world = (Matrix.Translation(a.lerp(b, (i + .5) / n)) @ q.to_matrix().to_4x4() @ Euler((0, 0, 1.57 * (i % 2))).to_matrix().to_4x4()
                          @ Matrix.Diagonal((.72, 1, 1.25, 1)) @ Euler((1.5708, 0, 0)).to_matrix().to_4x4())
        o.data.materials.append(surface('chain') if ST != 'C' else emission('chainglow', P['chain'], 2.2))
        for p in o.data.polygons:
            p.use_smooth = True


# ---------- the level ----------
# Side walls and the beam on top
for s in (-1, 1):
    z = -1.2
    k = 0
    while z < 17.5:
        h = random.choice((1.0, 1.25, 1.5))
        block('wall', s * (5.35 + (k % 2) * .06), z + h / 2, 1.35, h, d=1.9, gap=.05)
        z += h
        k += 1
block('steel', 0, 15.75, 9.4, .42, d=.9)
for x in np.arange(-4.2, 4.3, .7):
    ball((x, -.47, 15.75), .07, surface('steel'), 12)

# Hanging platform on two chains, already tilting
TILT = 3.5


def on(px, pz):
    a = math.radians(-TILT)
    return -1.75 + px * math.cos(a) - pz * math.sin(a), 10.6 + px * math.sin(a) + pz * math.cos(a)


x, z = on(0, 0)
block('wood', x, z, 5.2, .36, d=1.15, rot=TILT)
for px, top in ((-2.25, -4.0), (2.25, .55)):
    x, z = on(px, .18)
    chain(top, 15.5, x, z, y=-.66)
rows = [(5, 'stone', 0), (4, 'stone', .0), (3, 'stone', 0), (2, 'steel', 0)]
for r, (n, kind, _) in enumerate(rows):
    for i in range(n):
        k = kind
        if r == 1 and i in (1, 2):
            k = 'glass'
        if r == 0 and i == 2:
            k = 'steel'
        x, z = on((i - (n - 1) / 2) * 1.0, .18 + .27 + r * .54)
        block(k, x, z, 1.0, .54, rot=TILT)

# Right: a ledge with a timber tower that is going over
block('wall', 4.05, 7.75, 1.75, .5, d=1.3, gap=.02)
block('wall', 4.35, 7.35, 1.1, .4, d=1.1, gap=.02)
tower = [(4.0, 8.28, 0, 'wood'), (4.0, 8.84, 0, 'wood'), (3.93, 9.42, -3, 'glass'), (3.78, 10.0, -7, 'wood'),
         (3.5, 10.62, -13, 'wood'), (3.05, 11.3, -24, 'steel'), (2.25, 11.95, -44, 'wood')]
for x, z, a, k in tower:
    block(k, x, z, 1.25, .56, rot=a)
block('ice', 1.45, 11.55, .9, .54, rot=-70, y=-.5, rx=18)

# Bridge between the walls, with its middle knocked out
for i in range(9):
    x = -4.2 + i * 1.05
    arch = .55 * (1 - ((x) / 4.7) ** 2)
    if i in (5, 6):
        continue
    block('stone', x, 5.4 + arch, 1.05, .62, d=1.1, rot=(x / 4.7) * 13)
    if i < 5:
        block('ice' if i % 2 else 'glass', x, 6.03 + arch, .98, .6, rot=(x / 4.7) * 13)
        if i in (0, 1, 2):
            block('stone' if i != 1 else 'steel', x, 6.62 + arch, .98, .52, rot=(x / 4.7) * 13)
block('steel', -3.2, 4.72, 3.2, .22, d=.5, rot=-24)
block('stone', 1.15, 4.75, 1.05, .62, d=1.1, rot=34, y=-.3, rx=14)
block('stone', 2.3, 3.75, 1.05, .62, d=1.1, rot=-52, y=-.7, rx=-20)

# Pieces coming down
for _ in range(58):
    t = random.random()
    k = random.choice(('stone', 'stone', 'stone', 'glass', 'glass', 'wood', 'ice'))
    x = 1.75 + random.gauss(0, .95)
    z = 2.0 + t * 6.6
    big = random.random() < .2
    chunk(k, max(-1.2, min(4.3, x)), random.uniform(-1.6, .5), z, random.uniform(.2, .32) if big else random.uniform(.05, .15), k == 'glass')

# ---------- ball, trail, sparks, bat ----------
HIT = Vector((-1.0, 0, 5.35))
BAT = Vector((-2.35, 0, .95))
BALL = Vector((-.98, -.15, 4.45))
ball(BALL, .24, emission('ball', P['ball'], dict(A=14, B=5, C=9, D=6)[ST]))
tr = bpy.data.materials.new('trail')
tr.use_nodes = True
nt = tr.node_tree
nt.nodes.clear()
o_, mx, tp, em, gc, rp = [nt.nodes.new(t) for t in ('ShaderNodeOutputMaterial', 'ShaderNodeMixShader', 'ShaderNodeBsdfTransparent',
                                                   'ShaderNodeEmission', 'ShaderNodeTexCoord', 'ShaderNodeMapRange')]
em.inputs[0].default_value = (*P['ball' if ST != 'C' else 'batglow'], 1)
em.inputs[1].default_value = dict(A=4, B=2, C=5, D=2.5)[ST]
sx = nt.nodes.new('ShaderNodeSeparateXYZ')
nt.links.new(gc.outputs['Generated'], sx.inputs[0])
nt.links.new(sx.outputs[2], rp.inputs['Value'])
rp.inputs['To Max'].default_value = .75
nt.links.new(rp.outputs[0], mx.inputs[0])
nt.links.new(tp.outputs[0], mx.inputs[1])
nt.links.new(em.outputs[0], mx.inputs[2])
nt.links.new(mx.outputs[0], o_.inputs[0])
tube(BAT + (BALL - BAT) * .12, BALL, .02, tr, r2=.2, seg=20)
sp = emission('spark', P['spark'], dict(A=16, B=5, C=9, D=6)[ST])
for _ in range(46):
    a = random.uniform(math.pi * 1.0, math.pi * 2.0)
    d = Vector((math.cos(a), random.uniform(-.7, .1), math.sin(a) * .9))
    p = HIT + Vector((0, -.3, -.28)) + d * random.uniform(.15, 1.7)
    tube(p, p + d * random.uniform(.06, .24), .014, sp, r2=.003, seg=6)

bx, bz = -2.2, .62
tube((bx - .85, 0, bz), (bx + .85, 0, bz), .24, surface('bat') if ST != 'C' else surface('bat'), seg=28)
for s in (-1, 1):
    ball((bx + s * .85, 0, bz), .3, surface('bat'), 28)
    tube((bx + s * .5, 0, bz), (bx + s * .62, 0, bz), .262, emission('batglow', P['batglow'], dict(A=9, B=1.2, C=9, D=3)[ST]), seg=28)

if ST == 'C':
    for s in (-1, 1):
        ring = [Vector((bx + s * .85 + math.cos(k * .3307) * .3, -.05, bz + math.sin(k * .3307) * .3)) for k in range(20)]
        EDGES.setdefault('bat', []).extend(zip(ring, ring[1:]))
        EDGES['bat'].append((Vector((bx - .6, -.1, bz + s * .24)), Vector((bx + .6, -.1, bz + s * .24))))

# Neon tubes, gathered into one mesh per color
for kind, segs in EDGES.items():
    bm = bmesh.new()
    for a, b in segs:
        if (b - a).length < .02:
            continue
        q = Vector((0, 0, 1)).rotation_difference((b - a).normalized()).to_matrix().to_4x4()
        bmesh.ops.create_cone(bm, cap_ends=False, segments=5, radius1=.017, radius2=.017, depth=(b - a).length,
                              matrix=Matrix.Translation((a + b) / 2) @ q)
    finish(bm, 'edges', emission('edge' + kind, P[kind], .9 if kind == 'wall' else 3.6), Matrix(), True)

# ---------- the hall behind ----------
if ST == 'A':
    # Close every gap, so no sky shows between the stones
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=20)
    finish(bm, 'mortar', emission('mortar', hexc('0b0908'), .3), place(0, 7.4, 7, 90), False)
    for r in range(13):
        for c in range(8):
            w = 1.9
            x = -7 + c * w + (r % 2) * w / 2
            z = -1.5 + r * 1.55
            arch = abs(x) < 2.6 and z < 13.2
            block('back', x, z, w, 1.55, d=1.2, y=6.6 if arch else 4.6, gap=.06)
elif ST == 'B':
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=20)
    finish(bm, 'back', surface('back'), place(0, 4, 7, 90), False)
    for i, (x, z, r) in enumerate(((-2.8, 12.6, 1.3), (2.6, 13.6, .9), (.9, 8.9, 1.0), (-3.4, 3.2, 1.0))):
        for k in (-1, 0, 1):   # paper clouds
            tube((x + k * r * .8, 3.6 - .1 * abs(k), z), (x + k * r * .8, 3.75, z), r * (.8 if k == 0 else .55),
                 emission('cloud', hexc('f4faf6'), .85), seg=48)
elif ST == 'C':
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=20)
    finish(bm, 'back', surface('back'), place(0, 5, 7, 90), False)
    g = emission('grid', hexc('2a2fa8'), .5)
    for i in range(-7, 8):
        tube((i * 1.2, 4.9, -3), (i * 1.2, 4.9, 19), .012, g, seg=5)
        tube((-9, 4.9, 7 + i * 1.5), (9, 4.9, 7 + i * 1.5), .012, g, seg=5)
else:
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=60, size=22)
    ob = finish(bm, 'sky', bpy.data.materials.new('sky'), place(0, 16, 8, 90), False)
    m = ob.data.materials[0]
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    o_, em, rp, tc, sx = [nt.nodes.new(t) for t in ('ShaderNodeOutputMaterial', 'ShaderNodeEmission', 'ShaderNodeValToRGB', 'ShaderNodeTexCoord', 'ShaderNodeSeparateXYZ')]
    nt.links.new(tc.outputs['Generated'], sx.inputs[0])
    nt.links.new(sx.outputs[1], rp.inputs[0])
    nt.links.new(rp.outputs[0], em.inputs[0])
    nt.links.new(em.outputs[0], o_.inputs[0])
    e = rp.color_ramp.elements
    e[0].position, e[0].color = .28, (*hexc('ffb765'), 1)
    e[1].position, e[1].color = .72, (*hexc('4a3a94'), 1)
    n = e.new(.48)
    n.color = (*hexc('f0708a'), 1)
    em.inputs[1].default_value = .8
    far = [emission('far%d' % i, hexc(c), .55) for i, c in enumerate(('c9648f', '8a4c94'))]
    for i, (x, h, w) in enumerate(((-5, 9.5, 2.2), (-1.2, 6.5, 1.8), (3.3, 11.4, 2.0), (6.4, 7.5, 2.4), (.9, 4.2, 3.2))):
        for dx, hh, ww in ((0, h, w), (-w * .55, h * .72, w * .6)):
            tube((x + dx, 13 - i % 2, -4), (x + dx, 13 - i % 2, hh), ww * .5, far[i % 2], seg=24)
            tube((x + dx, 13 - i % 2, hh), (x + dx, 13 - i % 2, hh + ww * 1.1), ww * .66, far[i % 2], r2=.02, seg=24)

# ---------- light ----------


def light(kind, p, e, col, size=1, target=None):
    d = bpy.data.lights.new(kind, kind)
    d.energy, d.color = e, hexc(col)
    if kind == 'AREA':
        d.size = size
    elif kind == 'SUN':
        d.angle = size
    else:
        d.shadow_soft_size = size
    o = bpy.data.objects.new(kind, d)
    S.collection.objects.link(o)
    o.location = p
    if target:
        o.rotation_euler = (Vector(target) - Vector(p)).to_track_quat('-Z', 'Y').to_euler()


W = bpy.data.worlds.new('w')
S.world = W
W.use_nodes = True
bg = W.node_tree.nodes['Background']
bp = tuple(BALL + Vector((0, -.6, -.1)))
if ST == 'A':
    bg.inputs[0].default_value = (*hexc('6f86a8'), 1)
    bg.inputs[1].default_value = .32
    light('POINT', bp, 420, 'ffae5c', .25)
    light('AREA', (-6, -14, 17), 5200, 'ffdcb4', 4, (0, 0, 7.5))
    light('AREA', (7, -10, 10), 1500, '8fb8ff', 4, (0, 0, 7))
    light('AREA', (0, 3.2, 1), 500, 'ff9a4a', 4, (0, 7, 9))
    light('AREA', (bx, -3.5, 2.6), 160, 'ffe2c0', 1.5, (bx, 0, bz))
elif ST == 'B':
    bg.inputs[0].default_value = (*hexc('eaf2ff'), 1)
    bg.inputs[1].default_value = .55
    light('AREA', (-7, -12, 18), 2300, 'fff0d8', 5, (0, 0, 7))
    light('AREA', (9, -10, 6), 420, 'cfe4ff', 7, (0, 0, 7))
    light('POINT', bp, 60, 'ffe9a0', .3)
elif ST == 'C':
    bg.inputs[0].default_value = (*hexc('2a2050'), 1)
    bg.inputs[1].default_value = .12
    light('POINT', bp, 260, 'ffffff', .25)
    light('AREA', (0, -8, 18), 260, '8a6aff', 6, (0, 0, 8))
else:
    bg.inputs[0].default_value = (*hexc('9a7ae0'), 1)
    bg.inputs[1].default_value = .5
    light('SUN', (-8, -10, 16), 3.0, 'ffd9a0', .02, (0, 0, 7))
    light('AREA', (7, 6, 12), 1400, 'ff8a5a', 4, (0, 0, 8))
    light('POINT', bp, 160, 'fff0b0', .3)

# ---------- camera and render ----------
cd = bpy.data.cameras.new('cam')
cam = bpy.data.objects.new('cam', cd)
S.collection.objects.link(cam)
cam.location = (0, -30, 8.6)
cam.rotation_euler = (Vector((0, 0, 7.75)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
cd.sensor_fit = 'VERTICAL'
cd.angle = 2 * math.atan(8.55 / 30)
S.camera = cam
S.render.engine = 'CYCLES'
pr = bpy.context.preferences.addons['cycles'].preferences
for t in ('OPTIX', 'CUDA'):
    try:
        pr.compute_device_type = t
        pr.get_devices()
        if any(d.type == t for d in pr.devices):
            break
    except Exception as e:
        print('skip', t, e)
for d in pr.devices:
    d.use = d.type != 'CPU'
S.cycles.device = 'GPU'
S.cycles.samples = 140
S.cycles.use_denoising = True
S.render.resolution_x, S.render.resolution_y, S.render.resolution_percentage = 920, 1400, PCT
S.view_settings.view_transform = 'AgX' if ST in 'AC' else 'Standard'
if ST == 'A':
    S.view_settings.look = 'AgX - Medium High Contrast'
S.view_settings.exposure = dict(A=.35, B=-.1, C=.3, D=-.1)[ST]
S.render.image_settings.file_format = 'PNG'
f = os.path.join(OUT, 'style_%s.png' % ST)
S.render.filepath = f
bpy.ops.render.render(write_still=True)

# Bloom: blur what is bright and add it back
im = bpy.data.images.load(f)
w, h = im.size
a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)
hot = np.clip(a[..., :3] - dict(A=.72, B=.93, C=.45, D=.9)[ST], 0, 1)
total = np.zeros_like(hot)
for rad, k in ((4, .5), (14, .4), (40, .35)):
    r = max(1, int(rad * PCT / 100))
    g = np.exp(-np.linspace(-2, 2, 2 * r + 1) ** 2)
    g /= g.sum()
    b = np.apply_along_axis(lambda v: np.convolve(v, g, 'same'), 0, hot)
    total += k * np.apply_along_axis(lambda v: np.convolve(v, g, 'same'), 1, b)
a[..., :3] = 1 - (1 - np.clip(a[..., :3], 0, 1)) * (1 - np.clip(total * dict(A=1.5, B=.5, C=2.2, D=.8)[ST], 0, 1))
im.pixels = a.ravel().tolist()
im.filepath_raw = f
im.save()
print('DONE', ST)
