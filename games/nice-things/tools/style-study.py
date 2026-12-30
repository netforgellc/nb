"""One china shop, five looks. blender -b --factory-startup --python style-study.py -- <outdir> <A|B|C|D|E> [scale%]
A realistic, B toy, C painted porcelain, D inked cartoon, E the chosen one: B with a darker floor and shinier china. Same layout, seed and camera in each."""
import bpy, bmesh, sys, math, random, os
import numpy as np
from mathutils import Matrix, Vector, noise, Euler
args = sys.argv[sys.argv.index("--") + 1:]
OUT, LOOK = args[0], args[1]
MIX = LOOK == 'E'   # the chosen look: toy, with the realistic one's darker floor and shinier china
if MIX: LOOK = 'B'
PCT = int(args[2]) if len(args) > 2 else 100
for ob in list(bpy.data.objects): bpy.data.objects.remove(ob, do_unlink=True)
S = bpy.context.scene
UP = Vector((0, 0, 1))


def hexc(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)


BASE = dict(hide='7d4a2c', hide2='4a2a1a', muzzle='c99a80', horn='efe4c8', hoof='2a2220', gold='e0a92e', eye='ffffff', pupil='17120f',
            wood='7d5030', wood2='64401f', floor='a5774a', wall='d9cfb8', dado='4f6b5c', cloth='f4efe4', cloth2='b8434a',
            white='f7f5ee', blue='2f5fae', pink='e08a9c', mint='7fbfa6', yellow='ecc04c', red='c23b34',
            skin='e8b48f', shirt='5b7a4e', hair='6a4a34', sky='bfe0f5', frame='f2ead8', rug='8c2f35', rug2='d8b070')
OVER = dict(A={},
            B=dict(hide='a8643a', hide2='7c4526', muzzle='f0c2a8', wood='c98d55', wood2='b0743f', floor='e6bf8c', wall='f6dfc2', dado='7cc0ad',
                   blue='4a8be0', pink='ff9db4', mint='86dcbc', yellow='ffd257', red='ee5a4f', rug='e8707a', rug2='ffe0b0', cloth2='ff8f8f'),
            C=dict(hide='b4532c', hide2='8a3a1e', muzzle='f0cfae', horn='e0a92e', hoof='e0a92e', wood='eef1f4', wood2='2a4f9c', floor='f2f4f5', wall='e6ecf2',
                   dado='2a4f9c', blue='24489a', pink='5f86c9', mint='89a8dc', yellow='f2f4f5', red='24489a', cloth='f7f8f8', cloth2='24489a',
                   rug='24489a', rug2='b9cbe8', skin='f3e3d6', shirt='24489a', hair='1b2f5c', frame='24489a'),
            D=dict(hide='9a5230', hide2='6a3420', muzzle='f2b796', wood='b8763f', wood2='8f5528', floor='e2b06e', wall='f3e2b8', dado='4f9a8c',
                   blue='2f74d0', pink='f07f9a', mint='62c7a2', yellow='f8c93a', red='de4438', rug='c23f4c', rug2='f6d28a'))[LOOK]
if MIX: OVER.update(hide='dc9a5c', hide2='8a4c28', muzzle='fbdcc4', floor='7c5034', wood='a8703f', wood2='8a5830')
P = {k: hexc(v) for k, v in {**BASE, **OVER}.items()}
HEAD = dict(A=.95, B=1.3, C=1.15, D=1.2)[LOOK]
SEG = 40
MATTE, CHINA, METAL, FACE = 0, 1, 2, 3


# ---------- primitives ----------
def T(v): return Matrix.Translation(Vector(v))
def R(rx=0, ry=0, rz=0): return Euler([math.radians(a) for a in (rx, ry, rz)]).to_matrix().to_4x4()
def ell(c, r, col, rot=(0, 0, 0), **k): return dict(k='ell', M=T(c) @ R(*rot), d=r, col=col, **k)
def box(c, s, col, rot=(0, 0, 0), **k): return dict(k='box', M=T(c) @ R(*rot), d=s, col=col, **k)
def lathe(prof, M=None, **k): return dict(k='lathe', M=M or Matrix(), d=prof, col=None, **k)
def cap(a, b, r1, r2, col, **k):
    a, b = Vector(a), Vector(b)
    q = UP.rotation_difference((b - a).normalized()).to_matrix().to_4x4()
    return dict(k='cap', M=T(a) @ q, d=(r1, r2, (b - a).length), col=col, **k)
def arc(pts, r, col, **k): return [cap(a, b, r, r, col, **k) for a, b in zip(pts, pts[1:])]
def xf(prims, M): return [dict(p, M=M @ p['M']) for p in prims]


class Buf:
    def __init__(s): s.v, s.f, s.c, s.m, s.s = [], [], [], [], []
    def add(s, vs, fs, col, mat=0, smooth=True):
        b = len(s.v); s.v += vs
        for i, f in enumerate(fs):
            s.f.append([j + b for j in f]); s.c.append(col[i] if isinstance(col, list) else col); s.m.append(mat); s.s.append(smooth)
    def mesh(s, name):
        me = bpy.data.meshes.new(name); me.from_pydata(s.v, [], s.f)
        for m in MATS: me.materials.append(m)
        me.polygons.foreach_set('material_index', s.m); me.polygons.foreach_set('use_smooth', s.s)
        cols = np.repeat(np.array([(*c, 1) for c in s.c], np.float32), [len(f) for f in s.f], axis=0)
        me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', cols.ravel())
        me.update(); return me


def prim_to(buf, p):
    k, d, M = p['k'], p['d'], p['M']; mat = p.get('mat', MATTE)
    if k == 'lathe':
        vs, fs, cs = [], [], []
        for r, z, _ in d: vs += [tuple(M @ Vector((math.cos(i * 6.28319 / SEG) * r, math.sin(i * 6.28319 / SEG) * r, z))) for i in range(SEG)]
        for j in range(len(d) - 1):
            for i in range(SEG):
                n = (i + 1) % SEG; fs.append((j * SEG + i, j * SEG + n, (j + 1) * SEG + n, (j + 1) * SEG + i)); cs.append(d[j + 1][2])
        buf.add(vs, fs, cs, mat); return
    bm = bmesh.new()
    if k == 'ell':
        bmesh.ops.create_icosphere(bm, subdivisions=p.get('sub', 4), radius=1)
        bmesh.ops.transform(bm, matrix=Matrix.Diagonal((*d, 1)), verts=bm.verts)
    elif k == 'box':
        bmesh.ops.create_cube(bm, size=1); bmesh.ops.transform(bm, matrix=Matrix.Diagonal((*d, 1)), verts=bm.verts)
        w = min(p.get('bev', dict(A=.015, B=.06, C=.03, D=.02)[LOOK]), min(d) * .42)
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=w, segments=3, profile=.5, affect='EDGES')
    else:
        r1, r2, h = d
        bmesh.ops.create_cone(bm, cap_ends=False, segments=16, radius1=r1, radius2=r2, depth=h)
        bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=bm.verts)
        for z, r in ((0, r1), (h, r2)): bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=r, matrix=T((0, 0, z)))
    bm.verts.index_update()
    buf.add([tuple(M @ v.co) for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], p['col'], mat, k != 'box'); bm.free()


# ---------- china ----------
W = P['white']
def plate(c, r=.3):
    return [lathe([(.001, 0, W), (.55 * r, 0, W), (.62 * r, .012, W), (r, .05, W), (r, .062, c), (.84 * r, .05, c), (.6 * r, .026, W), (.34 * r, .022, W), (.3 * r, .022, c), (.001, .022, c)], mat=CHINA)]
def cup(c):
    o = [lathe([(.001, 0, W), (.07, 0, W), (.08, .02, c), (.12, .07, W), (.15, .15, W), (.16, .2, c), (.145, .2, c), (.13, .14, W), (.09, .05, W), (.001, .035, W)], mat=CHINA)]
    return o + arc([(.14, 0, .16), (.21, 0, .16), (.23, 0, .1), (.18, 0, .05), (.11, 0, .06)], .016, c, mat=CHINA)
def saucercup(c): return plate(c, .22) + xf(cup(c), T((0, 0, .03)))
def pot(c):
    o = [lathe([(.001, 0, W), (.14, 0, W), (.15, .03, c), (.25, .12, W), (.28, .2, c), (.27, .27, c), (.2, .36, W), (.12, .4, c), (.12, .42, c), (.06, .46, W), (.001, .47, W)], mat=CHINA), ell((0, 0, .5), (.045, .045, .045), c, mat=CHINA, sub=3)]
    return o + arc([(-.22, 0, .32), (-.36, 0, .36), (-.42, 0, .25), (-.36, 0, .13), (-.24, 0, .13)], .026, c, mat=CHINA) + [cap((.22, 0, .16), (.36, 0, .24), .06, .04, W, mat=CHINA), cap((.36, 0, .24), (.44, 0, .38), .04, .03, c, mat=CHINA)]
def vase(c, h=.7):
    return [lathe([(.001, 0, W), (.1, 0, W), (.11, .04 * h, c), (.17, .25 * h, W), (.22, .45 * h, W), (.225, .55 * h, c), (.2, .68 * h, c), (.1, .84 * h, W), (.08, .9 * h, W), (.13, h, c), (.11, h, c), (.06, .88 * h, W), (.001, .8 * h, W)], mat=CHINA)]
def bowl(c): return [lathe([(.001, 0, W), (.1, 0, W), (.18, .06, W), (.25, .16, W), (.26, .19, c), (.245, .19, c), (.17, .08, c), (.001, .04, c)], mat=CHINA)]
def cake(c): return [lathe([(.001, 0, W), (.16, 0, W), (.05, .05, c), (.05, .2, W), (.42, .25, W), (.43, .28, c), (.4, .28, c), (.001, .27, W)], mat=CHINA)]


def shard(r):
    """a bent, uneven piece of plate"""
    c = P[r.choice(['white'] * 5 + ['blue', 'blue', 'pink', 'mint', 'yellow'])]; s = r.uniform(.06, .17); n = r.choice((3, 4, 4, 5))
    an = sorted(r.uniform(0, 6.28) for _ in range(n)); an = [a * .4 + i * 6.28 / n * .6 for i, a in enumerate(an)]
    pt = [(math.cos(a) * s * r.uniform(.6, 1.2), math.sin(a) * s * r.uniform(.6, 1.2)) for a in an]
    t = .02; vs = [(x, y, (x * x + y * y) * 1.8) for x, y in pt] + [(x, y, (x * x + y * y) * 1.8 + t) for x, y in pt]
    fs = [tuple(reversed(range(n))), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    return vs, fs, c


# ---------- bull, front is -Y, dainty and pleased ----------
def bull():
    """(hide pieces to fuse, everything else)"""
    h, h2, mz = P['hide'], P['hide2'], P['muzzle']
    o = [ell((0, -.42, 1.12), (.55, .62, .56), h), ell((0, .15, 1.05), (.47, .72, .48), h), ell((0, .62, 1.06), (.45, .44, .47), h), ell((0, -.5, 1.42), (.36, .4, .32), h)]
    legs = [((-.3, -.62, .9), (-.32, -1.02, .74), (-.32, -.92, .4)), ((.3, -.6, .9), (.32, -.95, .55), (.32, -1.28, .3)),
            ((-.28, .72, .95), (-.3, .95, .55), (-.3, 1.3, .3)), ((.28, .72, .95), (.3, .8, .5), (.3, 1.05, .14))]
    for a, b, c in legs:
        d = (Vector(c) - Vector(b)).normalized()
        o += [cap(a, b, .2, .115, h), cap(b, c, .11, .08, h), cap(Vector(c), Vector(c) + d * .13, .1, .115, P['hoof'], mat=METAL if LOOK == 'C' else MATTE)]
    o += arc([(0, 1.0, 1.3), (0, 1.25, 1.5), (.05, 1.5, 1.5), (.1, 1.72, 1.72)], .045, h) + [ell((.12, 1.8, 1.84), (.1, .13, .16), h2)]
    H = []
    H += [ell((0, 0, 0), (.36, .36, .36), h), ell((0, -.32, -.14), (.26, .26, .22), mz), ell((0, -.02, .32), (.2, .2, .14), h2)]
    for s in (-1, 1):
        H += [ell((s * .46, .06, .06), (.2, .07, .11), h, rot=(0, s * 18, 0)), ell((s * .47, .0, .055), (.13, .05, .06), mz, rot=(0, s * 18, 0)),
              ell((s * .1, -.555, -.1), (.04, .03, .05), h2, sub=3), ell((s * .16, -.29, .13), (.1, .07, .12), P['eye'], mat=FACE), ell((s * .165, -.352, .12), (.05, .03, .07), P['pupil'], mat=FACE, sub=3)]
        H += [cap((s * .24, 0, .22), (s * .46, -.04, .32), .085, .07, P['horn'], mat=CHINA), cap((s * .46, -.04, .32), (s * .56, -.12, .5), .07, .045, P['horn'], mat=CHINA), cap((s * .56, -.12, .5), (s * .52, -.2, .66), .045, .012, P['horn'], mat=CHINA)]
        H += [ell((s * .17, -.28, .29), (.115, .08, .03), h2, rot=(0, s * 24, 0)), ell((s * .27, -.27, -.05), (.06, .03, .04), P['pink'] if LOOK != 'C' else mz)]
    H += arc([(math.cos(t) * .08, -.59, -.2 + math.sin(t) * .08) for t in np.linspace(0, 6.283, 13)], .018, P['gold'], mat=METAL)
    o += [cap((0, -.6, 1.3), (0, -1.1, 1.5), .4, .3, h)] + xf(H, T((0, -1.28, 1.6)) @ R(8, 0, -34) @ Matrix.Scale(HEAD, 4))
    return [p for p in o if p['col'] == h], [p for p in o if p['col'] != h]


def owner():
    s, h = P['skin'], P['hair']
    o = [ell((0, 0, 0), (.5, .4, .7), P['shirt']), ell((0, -.05, .95), (.36, .34, .42), s), ell((0, -.36, .9), (.08, .08, .08), s, sub=3), ell((0, -.35, .66), (.12, .06, .15), P['pupil'], mat=FACE)]
    for q in (-1, 1):
        o += [ell((q * .13, -.33, 1.05), (.095, .06, .12), P['eye'], mat=FACE), ell((q * .12, -.385, 1.04), (.03, .02, .035), P['pupil'], mat=FACE, sub=3), cap((q * .03, -.38, .81), (q * .2, -.33, .76), .045, .02, h),
              ell((q * .33, .02, 1.08), (.1, .18, .16), h), cap((q * .5, -.1, .2), (q * .62, -.35, .5), .12, .1, P['shirt']), cap((q * .62, -.35, .5), (q * .37, -.32, .86), .1, .08, s), ell((q * .35, -.3, .92), (.07, .1, .14), s),
              cap((q * .06, -.36, 1.25), (q * .2, -.33, 1.2), .025, .025, h)]
    return o


# ---------- materials ----------
def principled(name, rough, metal=0, coat=0, sss=0, crackle=0, bump=0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links; b = N['Principled BSDF']
    a = N.new('ShaderNodeAttribute'); a.attribute_name = 'Col'; col = a.outputs['Color']
    if crackle or bump:
        co = N.new('ShaderNodeNewGeometry').outputs['Position']
    if crackle:
        v = N.new('ShaderNodeTexVoronoi'); v.feature = 'DISTANCE_TO_EDGE'; v.inputs['Scale'].default_value = 5; L.new(co, v.inputs['Vector'])
        r = N.new('ShaderNodeMapRange'); r.inputs['From Max'].default_value = .018; r.inputs['To Min'].default_value = 1 - crackle; L.new(v.outputs['Distance'], r.inputs['Value'])
        mx = N.new('ShaderNodeVectorMath'); mx.operation = 'SCALE'; L.new(col, mx.inputs[0]); L.new(r.outputs[0], mx.inputs['Scale']); col = mx.outputs[0]
    if bump:
        n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 7; n.inputs['Detail'].default_value = 8; mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.6, 7, 7); L.new(co, mp.inputs[0]); L.new(mp.outputs[0], n.inputs['Vector'])
        r = N.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value = .3; r.inputs['From Max'].default_value = .7; r.inputs['To Min'].default_value = 1 - bump; r.inputs['To Max'].default_value = 1 + bump * .5; L.new(n.outputs[0], r.inputs['Value'])
        mx = N.new('ShaderNodeVectorMath'); mx.operation = 'SCALE'; L.new(col, mx.inputs[0]); L.new(r.outputs[0], mx.inputs['Scale']); col = mx.outputs[0]
        bp = N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .25; bp.inputs['Distance'].default_value = .02; L.new(n.outputs[0], bp.inputs['Height']); L.new(bp.outputs[0], b.inputs['Normal'])
    L.new(col, b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Coat Weight'].default_value = coat; b.inputs['Subsurface Weight'].default_value = sss
    if sss: b.inputs['Subsurface Scale'].default_value = .06
    return m


def toon(name, hi=0):
    m = bpy.data.materials.new(name); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; N.remove(N['Principled BSDF'])
    a = N.new('ShaderNodeAttribute'); a.attribute_name = 'Col'; d = N.new('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value = (1, 1, 1, 1); sr = N.new('ShaderNodeShaderToRGB'); L.new(d.outputs[0], sr.inputs[0])
    r = N.new('ShaderNodeValToRGB'); r.color_ramp.interpolation = 'CONSTANT'; r.color_ramp.elements[0].color = (.52, .5, .62, 1); r.color_ramp.elements[1].position = .3; r.color_ramp.elements[1].color = (1, 1, 1, 1); L.new(sr.outputs[0], r.inputs[0])
    x = N.new('ShaderNodeVectorMath'); x.operation = 'MULTIPLY'; L.new(a.outputs['Color'], x.inputs[0]); L.new(r.outputs[0], x.inputs[1]); out = x.outputs[0]
    if hi:
        g = N.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value = .25; s2 = N.new('ShaderNodeShaderToRGB'); L.new(g.outputs[0], s2.inputs[0]); r2 = N.new('ShaderNodeValToRGB'); r2.color_ramp.interpolation = 'CONSTANT'
        r2.color_ramp.elements[0].color = (0, 0, 0, 1); r2.color_ramp.elements[1].position = .9; r2.color_ramp.elements[1].color = (hi, hi, hi, 1); L.new(s2.outputs[0], r2.inputs[0]); ad = N.new('ShaderNodeVectorMath'); L.new(out, ad.inputs[0]); L.new(r2.outputs[0], ad.inputs[1]); out = ad.outputs[0]
    e = N.new('ShaderNodeEmission'); L.new(out, e.inputs[0]); L.new(e.outputs[0], N['Material Output'].inputs[0]); return m


if LOOK == 'A': MATS = [principled('matte', .5, bump=.1), principled('china', .1, coat=.6), principled('metal', .25, metal=1), principled('face', .15)]
elif LOOK == 'B': MATS = [principled('matte', .5, sss=.12), principled('china', .08 if MIX else .25, coat=.8 if MIX else .4, sss=.04 if MIX else .1), principled('metal', .35, metal=.6), principled('face', .2)]
elif LOOK == 'C': MATS = [principled('matte', .12, coat=.7, crackle=.35), principled('china', .08, coat=.7), principled('metal', .2, metal=1), principled('face', .1)]
else: MATS = [toon('matte'), toon('china', .5), toon('metal', .6), toon('face')]
if LOOK == 'D':
    ink = bpy.data.materials.new('ink'); ink.use_nodes = True; nt = ink.node_tree; nt.nodes.remove(nt.nodes['Principled BSDF']); em = nt.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value = (*hexc('2a1a22'), 1); nt.links.new(em.outputs[0], nt.nodes['Material Output'].inputs[0])
    ink.use_backface_culling = True; MATS.append(ink)


def model(name, prims):
    b = Buf()
    for p in prims: prim_to(b, p)
    return b.mesh(name)
def put(me, M=None, line=.014):
    ob = bpy.data.objects.new(me.name, me); S.collection.objects.link(ob); ob.matrix_world = M or Matrix()
    if LOOK == 'D' and line:
        m = ob.modifiers.new('ink', 'SOLIDIFY'); m.thickness = line; m.offset = 1; m.use_flip_normals = True; m.material_offset = 4; m.use_rim = False
    return ob


COLS = ['blue', 'blue', 'pink', 'mint', 'yellow', 'red']
KIT = {(k, c): model(k + c, f(P[c])) for k, f in dict(plate=plate, cup=cup, sc=saucercup, pot=pot, vase=vase, bowl=bowl, cake=cake).items() for c in set(COLS)}
BIG = {c: model('big' + c, plate(P[c], .75)) for c in set(COLS)}
rnd = random.Random(7)
pick = lambda k: KIT[k, rnd.choice(COLS)]

# ---------- room ----------
XL, XR, YB, YF = -7.6, 7.8, 4.6, -5.2
fl = Buf(); r = random.Random(2)
if LOOK == 'C':
    s = .8
    for i in range(20):
        for j in range(13):
            c = P['floor'] if (i + j) % 2 else P['rug2']; prim_to(fl, box((XL + s * (i + .5), YF + s * (j + .5), -.05), (s * .985, s * .985, .1), c, bev=.012))
else:
    y = YF
    while y < YB:
        x = XL - r.random() * 2
        while x < XR:
            l = r.uniform(1.8, 3.4); a, b = max(x, XL), min(x + l, XR); f = r.uniform(.86, 1.1)
            if b > a + .02: prim_to(fl, box(((a + b) / 2, y + .19, -.05), (b - a - .012, .37, .1), tuple(min(1, q * f) for q in P['floor']), bev=.008))
            x += l
        y += .38
put(fl.mesh('floor'), line=0)
put(model('under', [box(((XL + XR) / 2, (YB + YF) / 2, -.2), (XR - XL + .3, YB - YF + .3, .2), P['wood2'])]))
put(model('rug', [lathe([(.001, .03, P['rug']), (1.35, .03, P['rug']), (1.5, .03, P['rug2']), (2.0, .03, P['rug']), (2.15, .03, P['rug2']), (2.17, .0, P['rug2'])], T((0, 1.1, 0)))]), line=0)
WX, WZ, WW, WH = 3.7, 2.35, 2.0, 1.9
walls = [box(((XL + WX - WW / 2) / 2, YB + .1, 2.1), (WX - WW / 2 - XL, .2, 4.2), P['wall']), box(((XR + WX + WW / 2) / 2, YB + .1, 2.1), (XR - WX - WW / 2, .2, 4.2), P['wall']),
         box((WX, YB + .1, (WZ - WH / 2) / 2), (WW, .2, WZ - WH / 2), P['wall']), box((WX, YB + .1, (4.2 + WZ + WH / 2) / 2), (WW, .2, 4.2 - WZ - WH / 2), P['wall']),
         box((XL - .1, (YB + YF) / 2, 2.1), (.2, YB - YF + .5, 4.2), P['wall']),
         box(((XL + XR) / 2, YB - .02, .55), (XR - XL, .06, 1.1), P['dado']), box((XL + .02, (YB + YF) / 2, .55), (.06, YB - YF, 1.1), P['dado']), box(((XL + XR) / 2, YB - .05, 1.12), (XR - XL, .12, .09), P['frame']), box((XL + .05, (YB + YF) / 2, 1.12), (.12, YB - YF, .09), P['frame'])]
walls += [box((WX + q * WW / 2, YB - .03, WZ), (.14, .2, WH + .14), P['frame']) for q in (-1, 1)] + [box((WX, YB - .03, WZ + q * WH / 2), (WW + .14, .2, .14), P['frame']) for q in (-1, 1)]
put(model('walls', walls))
put(model('sky', [box((WX, YB + 1.6, WZ), (6, .1, 5), P['sky'])]), line=0)
put(model('owner', owner()), T((WX, YB + .42, WZ - .8)) @ R(0, 0, -8) @ Matrix.Scale(1.08, 4))
put(model('mat', [box((WX, YB - .35, .9), (.01, .01, .01), P['frame'])]), line=0)

# ---------- shelves ----------
SW, SD, SH = 2.4, .55, 2.72
LV = [.12, .75, 1.38, 2.01]
def shelf():
    w, w2 = P['wood'], P['wood2']
    return [box((q * SW / 2, 0, SH / 2), (.09, SD, SH), w) for q in (-1, 1)] + [box((0, 0, z), (SW, SD, .07), w) for z in LV + [SH]] + [box((0, SD / 2, SH / 2), (SW, .04, SH), w2)]
SHELF = model('shelf', shelf())
def stock(r):
    """what stands on one shelf unit: (mesh, matrix)"""
    o = []
    for z in LV:
        z += .035; x = -SW / 2 + .22
        while x < SW / 2 - .2:
            k = r.choice(('plate', 'plate', 'stack', 'pot', 'sc', 'cup', 'bowl', 'vase'))
            c = r.choice(COLS)
            if k == 'plate': o.append((KIT['plate', c], T((x + .08, .1, z + .29)) @ R(78))); x += .56
            elif k == 'stack':
                for i in range(r.randint(3, 6)): o.append((KIT['plate', c], T((x + .1, 0, z + i * .04)) @ Matrix.Scale(.85, 4)))
                x += .58
            elif k == 'vase': o.append((KIT[k, c], T((x, 0, z)) @ Matrix.Scale(.75, 4))); x += .42
            elif k == 'pot': o.append((KIT[k, c], T((x + .1, -.02, z)) @ R(0, 0, r.uniform(-20, 20)) @ Matrix.Scale(.9, 4))); x += .72
            elif k == 'bowl':
                for i in range(3): o.append((KIT[k, c], T((x + .05, 0, z + i * .06))))
                x += .56
            else: o.append((KIT[k, c], T((x, -.04, z)) @ R(0, 0, r.uniform(-60, 60)))); x += .42
    return o
def unit(M, seed, spill=0):
    put(SHELF, M); r = random.Random(seed)
    for me, L in stock(r):
        if spill and r.random() < spill:
            p = (M @ L).translation; q = p + Vector((r.uniform(-1.0, .5), r.uniform(-.5, .5), r.uniform(.0, .7))); q.z = max(q.z, .35)
            put(me, T(q) @ R(r.uniform(0, 360), r.uniform(0, 360), r.uniform(0, 360)) @ Matrix.Scale(L.to_scale().x, 4))
        else: put(me, M @ L)
for i, x in enumerate((-6.1, -3.5)): unit(T((x, YB - .38, 0)), 11 + i)
unit(T((6.4, YB - .38, 0)), 14)
unit(T((XL + .4, 1.6, 0)) @ R(0, 0, 90), 15)
# three free-standing units going over like dominoes, away from the bull (+x)
def tip(x, y, a): return T((x + SD / 2, y, 0)) @ R(0, a, 0) @ T((-SD / 2, 0, 0)) @ R(0, 0, -90)
unit(tip(2.5, -1.7, 47), 21, .45); unit(tip(4.35, -1.7, 30), 22, .22); unit(tip(6.0, -1.7, 9), 23, .06)

# ---------- the tower ----------
z = 0; r = random.Random(4); X, Y = 0, 1.5
put(model('plinth', [lathe([(.001, 0, P['wood2']), (1.0, 0, P['wood2']), (1.0, .2, P['wood']), (.9, .24, P['wood']), (.9, .36, P['gold']), (.001, .36, P['wood'])])]), T((X, Y, 0))); z = .36
for lv, (n, rad) in enumerate(((8, .72), (7, .6), (6, .5), (5, .4), (4, .3), (3, .2))):
    for i in range(n):
        a = i * 6.2832 / n + lv * .4; c = COLS[(i + lv) % len(COLS)]
        k = ('pot', 'cup', 'pot', 'cup', 'bowl', 'cup')[lv]; q = (.95, 1.5, .8, 1.4, .8, 1.2)[lv]
        put(KIT[k, c], T((X + math.cos(a) * rad, Y + math.sin(a) * rad, z)) @ R(0, 0, math.degrees(a)) @ Matrix.Scale(q, 4))
    z += (.46, .3, .4, .28, .15, .24)[lv]
    put(BIG[COLS[lv]], T((X + r.uniform(-.03, .03), Y, z)) @ R(r.uniform(-2, 2), r.uniform(-2, 2), 0) @ Matrix.Scale((1.12, .98, .86, .72, .58, .42)[lv], 4)); z += .05
put(KIT['pot', 'blue'], T((X, Y, z)) @ R(0, 4, 25) @ Matrix.Scale(1.5, 4))

# ---------- tea table ----------
tx, ty = -5.0, -1.9
cl = [(.001, .98, P['cloth']), (.75, .98, P['cloth']), (.8, .98, P['cloth2']), (.95, .97, P['cloth']), (1.0, .93, P['cloth']), (1.05, .6, P['cloth']), (1.1, .42, P['cloth']), (1.12, .34, P['cloth2']), (1.08, .34, P['cloth2'])]
put(model('table', [lathe(cl), lathe([(.3, 0, P['wood']), (.3, .05, P['wood']), (.09, .12, P['wood']), (.09, .95, P['wood'])])]), T((tx, ty, 0)))
put(KIT['pot', 'pink'], T((tx, ty + .1, .98)) @ R(0, 0, 200) @ Matrix.Scale(1.15, 4)); put(KIT['cake', 'mint'], T((tx + .1, ty + .62, .98)) @ Matrix.Scale(.6, 4))
for a in (200, 260, 320, 20): put(KIT['sc', 'pink'], T((tx + math.cos(math.radians(a)) * .66, ty + math.sin(math.radians(a)) * .62, .985)) @ R(0, 0, a))
def chair():
    w = P['wood']
    return [box((0, 0, .55), (.55, .55, .08), P['cloth2'])] + [cap((a * .22, b * .22, 0), (a * .22, b * .22, .52), .035, .04, w) for a in (-1, 1) for b in (-1, 1)] + [cap((a * .22, .24, .55), (a * .22, .32, 1.25), .035, .035, w) for a in (-1, 1)] + [box((0, .31, z), (.46, .05, .1), w) for z in (.85, 1.18)]
CH = model('chair', chair())
put(CH, T((tx - .9, ty + 1.35, 0)) @ R(0, 0, 30)); put(CH, T((tx + .2, ty - 1.85, .3)) @ R(80, 20, 130))

# ---------- the bull and the mess ----------
bx, by = -.55, -2.25
BM = T((bx, by, .05)) @ R(0, 0, 62) @ Matrix.Scale(1.12, 4); hide, rest = bull()
raw = put(model('hide', hide), BM, 0); m = raw.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = .03
m = raw.modifiers.new('s', 'SMOOTH'); m.factor = .5; m.iterations = 14
bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(raw.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(raw)
for a in [a for a in me.color_attributes]: me.color_attributes.remove(a)
me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', np.tile(np.array((*P['hide'], 1), np.float32), len(me.loops)))
me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.polygons.foreach_set('material_index', [0] * len(me.polygons)); me.materials.clear()
for q in MATS: me.materials.append(q)
put(me, BM, .02); put(model('bullbits', rest), BM, .02)
r = random.Random(31); b = Buf()
def drop(p, M):
    vs, fs, c = shard(r); b.add([tuple(T(p) @ M @ Vector(v)) for v in vs], fs, c, CHINA, False)
turn = lambda k: R(r.uniform(-k, k), r.uniform(-k, k), r.uniform(0, 360))
for _ in range(520):   # floor
    x = r.choice((r.gauss(1.7, .9), r.gauss(-1.9, 1.1), r.uniform(-4, 6))); y = r.gauss(-2.3, .95)
    if y > YF + .15 and x < XR - .2 and x > XL + .2: drop((x, y, .03 + r.random() ** 3 * .1), turn(22))
for _ in range(150):   # in the air round the horns and the first shelf
    a, d = r.uniform(-1.2, 1.9), abs(r.gauss(0, .9)) + .3
    drop((1.75 + math.cos(a) * d, -1.75 + r.uniform(-.9, .9), 1.35 + math.sin(a) * d * .9), turn(180))
put(b.mesh('shards'), line=.008)
for k, x, y, z in (('pot', 2.1, -2.9, 2.9), ('cup', .75, -1.2, 2.5), ('sc', 2.6, -3.7, 1.1), ('plate', 1.7, -1.0, 2.75), ('cup', -2.7, -3.2, .16), ('bowl', -2.3, -1.2, .1), ('pot', -3.1, -3.9, .24), ('plate', 0.9, -3.9, .05), ('vase', 2.7, -4.0, .2)):
    put(pick(k), T((x, y, z)) @ R(r.uniform(60, 120) if z < .3 and k != 'plate' else r.uniform(-90, 90), 0, r.uniform(0, 360)))

# ---------- light, camera, render ----------
def light(kind, loc, tgt, e, col, size=1):
    l = bpy.data.lights.new('l', kind); l.energy = e; l.color = hexc(col)
    if kind == 'SUN': l.angle = math.radians(size)
    else: l.size = size
    o = bpy.data.objects.new('l', l); S.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(loc) - Vector(tgt)).to_track_quat('Z', 'Y').to_euler()
if LOOK == 'A': light('AREA', (-6, -7, 9), (0, 0, 0), 1750, 'ffe6c4', 3); light('AREA', (8, -5, 8), (0, 0, 0), 700, 'c4dcff', 4); wc, ws = 'c8cfd8', .35
elif LOOK == 'B': light('SUN', (-6, -7, 10), (0, 0, 0), 2.8, 'ffe8c8', 9); wc, ws = 'dfe8ff', .6
elif LOOK == 'C': light('AREA', (-6, -7, 9), (0, 0, 0), 900, 'fff4e4', 4); light('AREA', (8, -5, 8), (0, 0, 0), 350, 'd4e2ff', 4); wc, ws = 'dfe8f4', .4
else: light('SUN', (-5, -8, 11), (0, 0, 0), 3.2, 'ffffff', 0); wc, ws = 'ffffff', 0
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True
bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground'); bg.inputs[0].default_value = (*hexc(wc), 1); bg.inputs[1].default_value = ws
if LOOK == 'D':   # plain backdrop that lights nothing
    N, L = w.node_tree.nodes, w.node_tree.links; lp = N.new('ShaderNodeLightPath'); bg.inputs[0].default_value = (*hexc('cfc4d6'), 1); L.new(lp.outputs['Is Camera Ray'], bg.inputs[1])
cam = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cam); S.collection.objects.link(co); S.camera = co; cam.lens = 60
tgt = Vector((.05, .1, .95)); el = math.radians(40); co.location = tgt + Vector((0, -math.cos(el), math.sin(el))) * 25; co.rotation_euler = (co.location - tgt).to_track_quat('Z', 'Y').to_euler()
S.render.resolution_x, S.render.resolution_y, S.render.resolution_percentage = 1600, 1000, PCT
S.view_settings.view_transform = 'Standard'
if LOOK == 'D': S.render.engine = 'BLENDER_EEVEE'; S.eevee.taa_render_samples = 256
else:
    S.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences
    for t in ('OPTIX', 'CUDA'):
        try:
            pr.compute_device_type = t; pr.get_devices()
            for d in pr.devices: d.use = d.type == t
            if any(d.use for d in pr.devices): S.cycles.device = 'GPU'; print('GPU', t); break
        except Exception as ex: print(ex)
    S.cycles.samples = 128; S.cycles.use_denoising = True
S.render.image_settings.file_format = 'PNG'; S.render.filepath = os.path.join(OUT, 'look_%s.png' % ('E' if MIX else LOOK))
bpy.ops.render.render(write_still=True)
print('DONE', 'E' if MIX else LOOK)
