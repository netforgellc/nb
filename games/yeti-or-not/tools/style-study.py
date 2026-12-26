"""One ski scene, four looks. blender -b --factory-startup --python styles.py -- <outdir> <A|B|C|D> [scale%]"""
import bpy, bmesh, sys, math, random, os
import numpy as np
from mathutils import Matrix, Vector, noise, Euler

args = sys.argv[sys.argv.index("--") + 1:]
OUT, ST = args[0], args[1]
PCT = int(args[2]) if len(args) > 2 else 100
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
S = bpy.context.scene
random.seed(4)
UP = Vector((0, 0, 1))


def hexc(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)


# ---------- palettes ----------
PAL = {
    'A': dict(snow='f4f7ff', groove='c9dcf7', pine='2f8f6b', pine2='3fa97c', trunk='8a5a3c', rock='8c93a8', fur='b9d6ee',
              face='4c86c6', jacket='ff4b3e', pants='2b3a67', skin='ffc9a0', ski='ffd23f', dark='22263a', helmet='ffd23f',
              wood='b0703f', roof='7a3b2e', metal='5d6b85', glow='ffb84d', dog='b5713a', scarf='35c4c4'),
    'B': dict(snow='f2f5fa', groove='dfe8f4', pine='1d3524', pine2='2a4730', trunk='3d2c20', rock='565452', fur='c9cdca',
              face='5c6672', jacket='c4281c', pants='23262c', skin='c98f6b', ski='d8a021', dark='0e1014', helmet='1b1d22',
              wood='5f3e26', roof='33261f', metal='474c52', glow='ffa040', dog='7a4a26', scarf='1f7f88'),
    'C': dict(snow='ffffff', groove='c6d8f0', pine='0b7a34', pine2='19a04a', trunk='7a4a1e', rock='808080', fur='c4c8d4',
              face='5a78b0', jacket='e02020', pants='2030c0', skin='ffc090', ski='f0c000', dark='101010', helmet='2030c0',
              wood='a05a20', roof='702020', metal='606060', glow='ffd000', dog='a06020', scarf='00a8a8'),
    'D': dict(snow='f6b9a0', groove='e2919a', pine='43307a', pine2='553c8f', trunk='2a1d47', rock='6b4a82', fur='fff1e0',
              face='6a4c93', jacket='ff3d57', pants='2a1d47', skin='ffd1b0', ski='ffe066', dark='1d1436', helmet='ffe066',
              wood='54376f', roof='2f2150', metal='4a3470', glow='ffe066', dog='2a1d47', scarf='ffe066'),
}[ST]
P = {k: hexc(v) for k, v in PAL.items()}
RAIN = [hexc(h) for h in (['ff4b3e', 'ffa53f', 'ffe04d', '46c979', '3f8cff'] if ST != 'D' else
                          ['ff3d57', 'ff6b5e', 'ff9a62', 'ffc56b', 'ffe066'])]
if ST == 'B':
    RAIN = [hexc(h) for h in ['a32a20', 'c9c9c9', 'a32a20', 'c9c9c9', 'a32a20']]


# ---------- primitives: rigid matrix + size ----------
def T(v): return Matrix.Translation(Vector(v))
def R(rx=0, ry=0, rz=0): return Euler([math.radians(a) for a in (rx, ry, rz)]).to_matrix().to_4x4()
def ell(c, r, col, rot=(0, 0, 0), **k): return dict(k='ell', M=T(c) @ R(*rot), d=r, col=col, **k)
def box(c, s, col, rot=(0, 0, 0), **k): return dict(k='box', M=T(c) @ R(*rot), d=s, col=col, **k)
def cone(c, r1, r2, h, col, **k): return dict(k='cone', M=T(c), d=(r1, r2, h), col=col, **k)


def cap(a, b, r1, r2, col, **k):
    a, b = Vector(a), Vector(b)
    q = UP.rotation_difference((b - a).normalized()).to_matrix().to_4x4()
    return dict(k='cap', M=T(a) @ q, d=(r1, r2, (b - a).length), col=col, **k)


def xf(prims, M): return [dict(p, M=M @ p['M']) for p in prims]


# ---------- models (front is -Y, downhill) ----------
CH = ST in 'AC'   # chunky proportions


def skier():
    j, pn, dk = P['jacket'], P['pants'], P['dark']
    f = 1.35 if CH else 1.0
    o = []
    for s in (-1, 1):
        dy = -.16 * s
        o += [box((s * .17, -.1 + dy, .035), (.13 * f, 1.95, .05), P['ski']),
              box((s * .17, -1.17 + dy, .1), (.13 * f, .3, .05), P['ski'], rot=(-28, 0, 0)),
              box((s * .17, dy, .17), (.16 * f, .34, .24), dk),
              cap((s * .17, dy, .28), (s * .2, -.24 + dy, .56), .085 * f, .1 * f, pn),
              cap((s * .2, -.24 + dy, .56), (s * .11, .16, .84), .105 * f, .13 * f, pn),
              cap((s * .24, -.08, 1.33), (s * .5, -.2, 1.12), .085 * f, .075 * f, j),
              cap((s * .5, -.2, 1.12), (s * .46, -.56, 1.1), .075 * f, .065 * f, j),
              ell((s * .46, -.62, 1.1), (.085 * f,) * 3, dk),
              cap((s * .46, -.62, 1.16), (s * .72, .5, .42), .014 * f, .012 * f, P['metal'])]
    o += [cap((0, .15, .9), (0, -.1, 1.32), .19 * f, .21 * f, j)]
    hz, hr = (1.82, .29) if CH else (1.66, .155)
    o += [cap((0, -.06, 1.42), (0, -.12, hz - hr * .5), .1 * f, .1 * f, P['scarf']),
          cap((.05, .05, 1.47), (.2, .42, 1.42), .07 * f, .05 * f, P['scarf']),
          cap((.2, .42, 1.42), (.12, .78, 1.2), .05 * f, .06 * f, P['scarf']),
          ell((0, -.17, hz), (hr * .92,) * 3, P['skin']),
          ell((0, -.13, hz + hr * .22), (hr * 1.05, hr * 1.1, hr * .95), P['helmet']),
          ell((0, -.17 - hr * .72, hz + hr * .02), (hr * .74, hr * .42, hr * .33), dk)]
    return o


def yeti():
    fu, fc = P['fur'], P['face']
    F = dict(fur=1)
    o = [ell((0, .05, 1.65), (.86, .7, 1.02), fu, **F), ell((0, -.1, 2.1), (.82, .62, .62), fu, **F),
         ell((0, -.38, 2.82), (.52, .48, .54), fu, **F),
         cap((-.42, .1, 1.0), (-.5, -.55, .55), .34, .28, fu, **F), cap((-.5, -.55, .55), (-.5, -.5, .22), .28, .24, fu, **F),
         cap((.42, .1, 1.0), (.5, .5, .6), .34, .27, fu, **F), cap((.5, .5, .6), (.5, .85, .4), .26, .22, fu, **F),
         ell((-.5, -.68, .16), (.27, .42, .17), fc), ell((.5, .95, .33), (.27, .2, .36), fc)]
    for s in (-1, 1):
        o += [cap((s * .66, -.05, 2.25), (s * 1.28, -.2, 2.5), .32, .27, fu, **F),
              cap((s * 1.28, -.2, 2.5), (s * 1.36, -.55, 3.3), .27, .25, fu, **F),
              ell((s * 1.36, -.66, 3.5), (.27, .2, .28), fc)]
        for a in (-1, 0, 1):
            o.append(cap((s * 1.36 + a * .16, -.72, 3.68), (s * 1.36 + a * .21, -.86, 3.95), .07, .02, P['dark']))
        o += [cap((s * .3, -.35, 3.2), (s * .52, -.38, 3.52), .1, .025, P['dark'])]
    o += [ell((0, -.7, 2.8), (.37, .2, .38), fc), ell((0, -.86, 2.64), (.25, .1, .17), P['dark'])]
    for s in (-1, 1):
        o += [ell((s * .15, -.87, 2.97), (.105, .07, .115), (1, 1, 1)), ell((s * .13, -.94, 2.96), (.045, .03, .05), P['dark']),
              box((s * .1, -.95, 2.75), (.07, .05, .11), (1, 1, 1)), box((s * .1, -.95, 2.53), (.07, .05, .08), (1, 1, 1))]
    return o


def tree(v):
    h = [4.2, 5.2, 3.4][v]
    if ST == 'D':
        return [cone((0, 0, 0), .16, .16, .8, P['trunk'], n=6), cone((0, 0, .6), h * .27, 0, h * .62, P['pine'], n=6),
                cone((0, 0, h * .42), h * .2, 0, h * .58, P['pine2'], n=6)]
    o = [cone((0, 0, 0), .2, .17, .9, P['trunk'])]
    n = 4
    for i in range(n):
        t = i / n
        z, r, hh = .55 + t * (h - .7), h * .29 * (1 - t * .72), h * .42 * (1 - t * .35)
        o.append(cone((0, 0, z), r, r * .12, hh, P['pine'] if i % 2 else P['pine2'], bev=.12))
        o.append(cone((0, 0, z + hh * .44), r * .64, r * .1, hh * .6, P['snow'], bev=.1))
    return o


def cabin():
    w, o = P['wood'], []
    if ST == 'D':
        o.append(box((0, 0, 1.1), (3.6, 3, 2.2), w))
    else:
        for i in range(7):
            z = .16 + i * .31
            for s in (-1, 1):
                o += [cap((-1.95, s * 1.45, z), (1.95, s * 1.45, z), .165, .165, w),
                      cap((s * 1.75, -1.65, z), (s * 1.75, 1.65, z), .165, .165, w)]
        o.append(box((0, 0, 1.1), (3.4, 2.8, 2.2), w))
    for i in range(6):   # gable
        o.append(box((0, 0, 2.3 + i * .22), (3.5 - i * .62, 2.9, .24), w))
    for s in (-1, 1):
        o += [box((s * 1.13, 0, 2.95), (2.95, 3.9, .14), P['roof'], rot=(0, s * 38, 0)),
              box((s * 1.16, 0, 3.12), (2.95, 3.95, .26), P['snow'], rot=(0, s * 38, 0), bev=.1)]
    o += [box((-.75, -1.62, .85), (.85, .12, 1.6), P['roof']), box((.75, -1.62, 1.25), (.95, .12, .8), P['glow'], glow=1),
          box((.75, -1.69, 1.25), (.07, .06, .85), P['roof']), box((.75, -1.69, 1.25), (1.0, .06, .07), P['roof']),
          box((1.93, 0, 1.25), (.1, .95, .8), P['glow'], glow=1), box((1.0, .7, 3.7), (.55, .55, 1.4), P['rock']),
          box((1.0, .7, 4.45), (.65, .65, .18), P['snow'], bev=.05)]
    return o


def ramp():
    o = []
    for i, c in enumerate(RAIN):
        o.append(box((-.96 + i * .48, 0, .42), (.48, 2.6, .16), c, rot=(-20, 0, 0)))
    o += [box((0, -.55, .15), (2.2, 1.2, .3), P['snow'], bev=.1), box((0, -1.0, .3), (2.1, .3, .6), P['snow'], bev=.1)]
    return o


def dog():
    d = P['dog']
    o = [cap((0, .35, .48), (0, -.25, .5), .17, .19, d), ell((0, -.5, .72), (.17, .2, .17), d),
         ell((0, -.68, .67), (.08, .12, .07), P['dark']), cap((0, .5, .55), (.05, .75, .85), .05, .035, d)]
    for s in (-1, 1):
        o += [cap((s * .1, -.28, .4), (s * .1, -.45, .05), .055, .05, d), cap((s * .1, .33, .4), (s * .1, .5, .05), .055, .05, d),
              ell((s * .15, -.45, .82), (.05, .09, .13), P['roof'])]
    return o


def pylon():
    m = P['metal']
    return [cone((0, 0, 0), .24, .15, 6.2, m), box((0, 0, 6.15), (3.0, .22, .2), m), box((-1.4, 0, 6.3), (.12, .6, .18), m),
            box((1.4, 0, 6.3), (.12, .6, .18), m)]


def chair():
    m, j = P['metal'], P['scarf']
    return [cap((0, 0, 2.0), (0, .1, .75), .035, .035, m), box((0, .3, .55), (1.3, .08, .7), P['jacket']),
            box((0, 0, .2), (1.3, .6, .08), P['jacket']), cap((-.3, .05, .35), (-.3, 0, .8), .19, .17, j),
            ell((-.3, -.02, 1.12), (.19 if CH else .14,) * 3, P['ski']), cap((-.36, -.1, .25), (-.36, -.4, -.25), .08, .07, P['pants'])]


def gate(c):
    return [cap((0, 0, 0), (0, 0, 1.7), .035, .035, c), box((.32, 0, 1.4), (.6, .04, .45), c)]


def rock(v):
    r = random.Random(v)
    return [ell((0, 0, .2), (.75 + r.random() * .4, .6 + r.random() * .3, .55 + r.random() * .3), P['rock'], rocky=v + 1),
            ell((.6, -.2, .1), (.45, .4, .35), P['rock'], rocky=v + 9)] + \
        ([ell((0, .05, .62), (.55, .42, .22), P['snow'])] if ST != 'B' else [])


# ---------- materials ----------
def material(name, rough=.6, glow=False, snowy=False, sss=0, bump=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    b = N['Principled BSDF']
    a = N.new('ShaderNodeAttribute'); a.attribute_name = 'Col'
    src = a.outputs['Color']
    b.inputs['Roughness'].default_value = rough
    if snowy:   # snow settles on whatever faces up
        g, sp, nz, ad, cr = (N.new(t) for t in ('ShaderNodeNewGeometry', 'ShaderNodeSeparateXYZ', 'ShaderNodeTexNoise',
                                                'ShaderNodeMath', 'ShaderNodeValToRGB'))
        nz.inputs['Scale'].default_value = 5; nz.inputs['Detail'].default_value = 6
        L.new(g.outputs['Normal'], sp.inputs[0]); L.new(g.outputs['Position'], nz.inputs['Vector'])
        L.new(sp.outputs[2], ad.inputs[0]); L.new(nz.outputs[0], ad.inputs[1])
        cr.color_ramp.elements[0].position = .98; cr.color_ramp.elements[1].position = 1.0
        L.new(ad.outputs[0], cr.inputs[0])
        mx = N.new('ShaderNodeMixRGB'); mx.inputs[2].default_value = (*P['snow'], 1)
        L.new(cr.outputs[0], mx.inputs[0]); L.new(src, mx.inputs[1]); src = mx.outputs[0]
    L.new(src, b.inputs['Base Color'])
    if glow:
        L.new(src, b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = {'A': 5, 'B': 7, 'C': 2, 'D': 1}[ST]
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = (.25, .4, .6); b.inputs['Subsurface Scale'].default_value = .25
    if bump:
        prev = None
        for sc, stg, dist in bump:
            n, bp = N.new('ShaderNodeTexNoise'), N.new('ShaderNodeBump')
            tc = N.new('ShaderNodeNewGeometry'); L.new(tc.outputs['Position'], n.inputs['Vector'])
            n.inputs['Scale'].default_value = sc; n.inputs['Detail'].default_value = 5
            bp.inputs['Strength'].default_value = stg; bp.inputs['Distance'].default_value = dist
            L.new(n.outputs[0], bp.inputs['Height'])
            if prev: L.new(prev.outputs[0], bp.inputs['Normal'])
            prev = bp
        L.new(prev.outputs[0], b.inputs['Normal'])
    return m


MAIN = material('main', {'A': .5, 'B': .65, 'C': .8, 'D': 1}[ST], bump=[(60, .25, .01)] if ST == 'B' else 0)
SNOWY = material('snowy', .8, snowy=True, bump=[(9, .6, .08), (45, .4, .02)]) if ST == 'B' else MAIN
GLOW = material('glow', glow=True)
SNOW = material('snow', {'A': .55, 'B': .5, 'C': .9, 'D': 1}[ST], sss={'A': .35, 'B': .25, 'C': 0, 'D': 0}[ST],
                bump={'A': [(14, .12, .02)], 'B': [(1.6, .35, .12), (9, .3, .03), (120, .35, .004)]}.get(ST, 0))


# ---------- meshing ----------
class Buf:
    def __init__(s): s.v, s.f, s.c, s.m, s.s = [], [], [], [], []

    def add(s, vs, fs, col, mat=0, smooth=True):
        b = len(s.v); s.v += vs
        for f in fs:
            s.f.append([i + b for i in f]); s.c.append(col); s.m.append(mat); s.s.append(smooth)

    def mesh(s, name, mats):
        me = bpy.data.meshes.new(name)
        me.from_pydata(s.v, [], s.f)
        for m in mats: me.materials.append(m)
        me.polygons.foreach_set('material_index', s.m)
        me.polygons.foreach_set('use_smooth', s.s)
        ln = [len(f) for f in s.f]
        cols = np.repeat(np.array([(*c, 1) for c in s.c], np.float32), ln, axis=0)
        at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        at.data.foreach_set('color', cols.ravel())
        me.update()
        return me


def prim_to(buf, p):
    bm = bmesh.new()
    k, d, M = p['k'], p['d'], p['M']
    flat = ST == 'D'
    if k == 'ell':
        bmesh.ops.create_icosphere(bm, subdivisions=2 if flat else 4, radius=1)
        if p.get('rocky'):
            for v in bm.verts:
                n = noise.noise(v.co * 1.4 + Vector((p['rocky'] * 7.1, 0, 0))) * .55
                n += noise.noise(v.co * 4 + Vector((p['rocky'] * 3.3, 0, 0))) * (.22 if ST == 'B' else .08)
                v.co *= 1 + n
        bmesh.ops.transform(bm, matrix=Matrix.Diagonal((*d, 1)), verts=bm.verts)
    elif k == 'box':
        bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.transform(bm, matrix=Matrix.Diagonal((*d, 1)), verts=bm.verts)
        if not flat:
            w = min(p.get('bev', .05 if ST == 'A' else .015), min(d) * .42)
            bmesh.ops.bevel(bm, geom=bm.edges[:], offset=w, segments=3, profile=.5, affect='EDGES')
    elif k == 'cone':
        r1, r2, h = d
        bmesh.ops.create_cone(bm, cap_ends=True, segments=p.get('n', 40), radius1=r1, radius2=max(r2, .001), depth=h)
        bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=bm.verts)
        if p.get('bev') and not flat:
            es = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-5]
            bmesh.ops.bevel(bm, geom=es, offset=min(p['bev'], r2 * .8 if r2 > .02 else .05), segments=4, profile=.5, affect='EDGES')
    else:
        r1, r2, h = d
        sg = 8 if flat else 20
        bmesh.ops.create_cone(bm, cap_ends=False, segments=sg, radius1=r1, radius2=r2, depth=h)
        bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=bm.verts)
        for z, r in ((0, r1), (h, r2)):
            bmesh.ops.create_uvsphere(bm, u_segments=sg, v_segments=6 if flat else 12, radius=r, matrix=T((0, 0, z)))
    bm.verts.index_update()
    smooth = not flat and not (p.get('rocky') and ST == 'A') and k != 'box'
    buf.add([tuple(M @ v.co) for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], p['col'], int(p.get('glow', 0)), smooth)
    bm.free()


def fur(buf, prims, n):
    rnd = random.Random(1)
    fp = [p for p in prims if p.get('fur')]
    area = [(p['d'][0] * p['d'][2] * 12 if p['k'] == 'ell' else 6.3 * p['d'][0] * (p['d'][2] + p['d'][0])) for p in fp]
    for _ in range(n):
        p = rnd.choices(fp, area)[0]
        u = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1))).normalized()
        if p['k'] == 'ell':
            q = Vector([u[i] * p['d'][i] for i in range(3)]); nn = Vector([u[i] / p['d'][i] for i in range(3)]).normalized()
        else:
            t = rnd.random(); u.z = 0; nn = u.normalized(); q = nn * (p['d'][0] * (1 - t) + p['d'][1] * t) + Vector((0, 0, t * p['d'][2]))
        q = p['M'] @ q; nn = (p['M'].to_3x3() @ nn).normalized()
        d = (nn * .55 + Vector((rnd.uniform(-.25, .25), .25, -.75))).normalized() * rnd.uniform(.12, .26)
        sd = nn.cross(d).normalized() * .012
        g = rnd.uniform(.55, 1.1)
        c = tuple(min(1, x * g) for x in p['col'])
        a = q - nn * .02
        buf.add([tuple(a - sd), tuple(a + sd), tuple(a + d * .6 + nn * .02 + sd * .7), tuple(a + d)], [(0, 1, 2, 3)], c)


def conifer(v):
    rnd, b = random.Random(20 + v), Buf()
    h = [4.6, 5.8, 3.6][v]
    prim_to(b, cone((0, 0, 0), .16, .03, h * .97, P['trunk']))
    nw = int(h * 7)
    for i in range(nw):
        t = i / nw
        z = .45 + t * (h - .5)
        for j in range(12):
            a = rnd.random() * 6.283
            ln = (h * .27 * (1 - t) ** .85 + .1) * rnd.uniform(.7, 1.12)
            out, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
            snow = rnd.random() < .42
            sg, w = 7, ln * .3
            pt = lambda s: out * ln * s + Vector((0, 0, z + .1 * ln * s - .52 * ln * s * s))
            for k in range(sg):
                s0, s1 = k / sg, (k + 1.5) / sg
                ww = w * (1 - s0) ** .6 * (.45 + s0) * rnd.uniform(.8, 1.3)
                for sd in (-1, 1):
                    A, B = pt(s0), pt(min(1.05, s0 + 1.1 / sg))
                    C = pt(min(1.1, s1 + .1)) + side * sd * ww - Vector((0, 0, ww * .3))
                    g = rnd.uniform(.6, 1.35)
                    col = tuple(x * g for x in (P['pine'] if rnd.random() < .6 else P['pine2']))
                    b.add([tuple(A), tuple(B), tuple(C)], [(0, 1, 2)], col)
                    if snow and s0 > .2:
                        e = Vector((0, 0, .025))
                        b.add([tuple(A + e), tuple(B + e), tuple(A.lerp(C, .8) + e), tuple(B.lerp(C, .8) + e)], [(0, 1, 3, 2)], P['snow'])
    return b


def voxels(prims, s, jitter=.06):
    ext = []
    for p in prims:
        d = p['d']
        r = max(d) if p['k'] == 'ell' else math.sqrt(sum(x * x for x in d)) / 2 if p['k'] == 'box' else max(d[0], d[1]) + d[2]
        c = p['M'].translation; ext.append(([c[i] - r - s for i in range(3)], [c[i] + r + s for i in range(3)]))
    lo = np.floor(np.min([e[0] for e in ext], 0) / s).astype(int); hi = np.ceil(np.max([e[1] for e in ext], 0) / s).astype(int)
    lo[2] = max(lo[2], 0)
    n = hi - lo + 2
    idx = np.full(n, -1, int)
    g = np.stack(np.meshgrid(*[np.arange(n[i]) + lo[i] + .5 for i in range(3)], indexing='ij'), -1) * s
    inf = .3 * s
    for i, p in enumerate(prims):
        Mi = np.array(p['M'].inverted())
        q = g @ Mi[:3, :3].T + Mi[:3, 3]
        d, k = p['d'], p['k']
        if k == 'ell': m = sum((q[..., a] / (d[a] + inf * .4)) ** 2 for a in range(3)) < 1
        elif k == 'box': m = np.all([abs(q[..., a]) < d[a] / 2 + inf for a in range(3)], 0)
        elif k == 'cone':
            t = q[..., 2] / d[2]; m = (t >= 0) & (t < 1) & (np.hypot(q[..., 0], q[..., 1]) < d[0] + (d[1] - d[0]) * t + inf * .3)
        else:
            t = np.clip(q[..., 2] / d[2], 0, 1); rr = d[0] + (d[1] - d[0]) * t
            m = np.sqrt(q[..., 0] ** 2 + q[..., 1] ** 2 + (q[..., 2] - t * d[2]) ** 2) < rr + inf
        idx[m] = i
    b, rnd = Buf(), random.Random(3)
    full = np.pad(idx >= 0, 1)
    fd = [((1, 0, 0), [(1, 0, 0), (1, 1, 0), (1, 1, 1), (1, 0, 1)]), ((-1, 0, 0), [(0, 0, 0), (0, 0, 1), (0, 1, 1), (0, 1, 0)]),
          ((0, 1, 0), [(0, 1, 0), (0, 1, 1), (1, 1, 1), (1, 1, 0)]), ((0, -1, 0), [(0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1)]),
          ((0, 0, 1), [(0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)])]
    for x, y, z in np.argwhere(idx >= 0):
        p = prims[idx[x, y, z]]; j = 1 + rnd.uniform(-jitter, jitter) * 2
        col = tuple(min(1, c * j) for c in p['col'])
        for (dx, dy, dz), q in fd:
            if not full[x + 1 + dx, y + 1 + dy, z + 1 + dz]:
                b.add([tuple((np.array((x, y, z)) + c + lo) * s) for c in q], [(0, 1, 2, 3)], col, int(p.get('glow', 0)), False)
    return b


def model(name, prims, vox=.1, main=None, furry=0):
    if ST == 'C':
        b = voxels(prims, vox)
    else:
        b = Buf()
        for p in prims: prim_to(b, p)
        if furry and ST == 'B': fur(b, prims, furry)
    return b.mesh(name, [main or MAIN, GLOW])


def put(me, x, y, z=None, s=1, rz=0):
    ob = bpy.data.objects.new(me.name, me); S.collection.objects.link(ob)
    if ST == 'C': rz = round(rz / 90) * 90; s = 1
    ob.location = (x, y, ground(x, y) if z is None else z); ob.scale = (s,) * 3; ob.rotation_euler.z = math.radians(rz)
    return ob


# ---------- ground ----------
SK = Vector((0.2, -1.6))
YE = Vector((-1.7, 6.0))
def path(y): return SK.x + 2.0 * math.sin((y - SK.y) / 2.5)


def ground(x, y):
    if ST == 'D': return 0
    h = noise.noise(Vector((x * .13, y * .13, 0))) * .8 + noise.noise(Vector((x * .4, y * .4, 5))) * .16
    if ST == 'B': h += noise.noise(Vector((x * 1.3, y * 1.3, 9))) * .05
    return round(h / .2) * .2 if ST == 'C' else h


def on_track(x, y):
    if y < SK.y - .3 or y > 26: return 0
    slope = 2.0 / 2.5 * math.cos((y - SK.y) / 2.5)
    d = abs(x - path(y)) / math.sqrt(1 + slope * slope)
    return 1 if .08 < d < .27 else 0


def terrain():
    b = Buf()
    if ST == 'C':
        s = .2
        xs, ys = np.arange(-24, 24, s), np.arange(-18, 34, s)
        H = np.array([[ground(x + s / 2, y + s / 2) for y in ys] for x in xs])
        rnd = random.Random(2)
        for i, x in enumerate(xs):
            for j, y in enumerate(ys):
                t = on_track(x + s / 2, y + s / 2); h = H[i, j]; g = rnd.uniform(.93, 1)
                c = tuple(v * g for v in (P['groove'] if t else P['snow']))
                b.add([(x, y, h), (x + s, y, h), (x + s, y + s, h), (x, y + s, h)], [(0, 1, 2, 3)], c, 0, False)
                if i + 1 < len(xs) and H[i + 1, j] != h:
                    h2 = H[i + 1, j]; b.add([(x + s, y, h2), (x + s, y + s, h2), (x + s, y + s, h), (x + s, y, h)], [(0, 1, 2, 3)], c, 0, False)
                if j + 1 < len(ys) and H[i, j + 1] != h:
                    h2 = H[i, j + 1]; b.add([(x, y + s, h2), (x, y + s, h), (x + s, y + s, h), (x + s, y + s, h2)], [(0, 1, 2, 3)], c, 0, False)
        return b.mesh('ground', [SNOW])
    # fine strip near the action, so the ski grooves are real geometry
    s = .06 if ST != 'D' else .05
    xs, ys = np.arange(-24, 24, .4), np.arange(-18, 34, .4)
    fx, fy = np.arange(-4, 4.4, s), np.arange(-4, 26, s)
    xs = np.unique(np.round(np.concatenate([xs[(xs < -4)], fx, xs[xs > fx[-1]]]), 4))
    ys = np.unique(np.round(np.concatenate([ys[(ys < -4)], fy, ys[ys > fy[-1]]]), 4))
    nx, ny = len(xs), len(ys)
    tr = [[on_track(x, y) for y in ys] for x in xs]
    vs = [(float(x), float(y), ground(x, y) - .07 * tr[i][j] * (ST != 'D')) for i, x in enumerate(xs) for j, y in enumerate(ys)]
    b.v = vs
    c0, c1 = Vector(P['snow']), Vector(P['groove'])
    far = Vector(hexc('a86aa4'))
    for i in range(nx - 1):
        for j in range(ny - 1):
            b.f.append((i * ny + j, (i + 1) * ny + j, (i + 1) * ny + j + 1, i * ny + j + 1))
            c = c1 if tr[i][j] else c0
            if ST == 'D': c = c.lerp(far, max(0, min(1, (ys[j] + 6) / 26)))
            b.c.append(tuple(c)); b.m.append(0); b.s.append(ST != 'D')
    return b.mesh('ground', [SNOW])


# ---------- layout ----------
S.collection.objects.link(bpy.data.objects.new('ground', terrain()))
AZ, EL, DIST = 26, 36, 38
camdir = Vector((math.sin(math.radians(AZ)), -math.cos(math.radians(AZ))))

yaw = T((0, 0, .1)) @ R(0, 0, 33)
sk = skier()
isk = lambda q: q['k'] == 'box' and q['col'] == P['ski']
sk = xf([q for q in sk if isk(q)], yaw) + xf([q for q in sk if not isk(q)], yaw @ R(0, 14, 0))
o = put(model('skier', sk, .075), SK.x, SK.y, s=1.12)
o = put(model('yeti', xf(yeti(), R(0, 0, 8) @ R(9, 0, 0)), .12, furry=60000), YE.x, YE.y)
put(model('cabin', xf(cabin(), R(0, 0, 0)), .16, SNOWY), -7.4, 6.2, s=1.05, rz=14)
put(model('ramp', ramp(), .12), 4.3, 1.0, rz=-6)
put(model('dog', dog(), .075), -3.9, -2.4, s=1.1, rz=55)
put(model('gate1', gate(P['jacket']), .08), -2.6, -5.2)
put(model('gate2', gate(RAIN[4] if ST != 'B' else hexc('2456a8')), .08), 2.6, -5.8)
for i, (x, y, s) in enumerate([(-5.6, -.4, 1), (6.6, -2.8, 1.1), (3.3, 7.4, .9), (-3.9, 11, 1.2), (9.5, 4, 1.2), (-9, -4, 1)]):
    put(model('rock%d' % i, rock(i), .13, SNOWY), x, y, s=s, rz=i * 57)
LX = 9.0
py = model('pylon', pylon(), .14)
for y in (-9, 5.5, 20): put(py, LX, y, z=0)
ch = model('chair', chair(), .085)
for y in (-7.5, 2.6, 9.6): put(ch, LX - 1.4, y, z=4.35)
for y in (-1.6, 7.4): put(ch, LX + 1.4, y, z=4.35, rz=180)
cab = Buf()
for s in (-1, 1): prim_to(cab, cap((LX + s * 1.4, -30, 6.4), (LX + s * 1.4, 40, 6.4), .03, .03, P['dark']))
put(cab.mesh('cable', [MAIN]), 0, 0, z=0)

trees = [(conifer(v).mesh('tree%d' % v, [MAIN]) if ST == 'B' else model('tree%d' % v, tree(v), .2)) for v in range(3)]
keep = [((-7.4, 6.2), 3.6), ((4.3, 1.0), 2.6), ((-3.9, -2.4), 1.6), ((LX, 5.5), 1.4)]
pts, tries = [], 0
while len(pts) < 78 and tries < 9000:
    tries += 1
    p = Vector((random.uniform(-17, 17), random.uniform(-11, 24)))
    if any((p - Vector(c)).length < r for c, r in keep) or any((p - q).length < 1.9 for q in pts): continue
    if -8 < p.y < 24 and abs(p.x - (path(p.y) if p.y > SK.y else SK.x)) < 2.9: continue
    if abs(p.x - LX) < 2.3: continue
    bad = False
    for c, half, L in ((SK, 1.8, 7), (YE, 2.4, 7), (Vector((-7.4, 6.2)), 2.6, 6), (Vector((4.3, 1)), 1.6, 5), (Vector((-3.9, -2.4)), 1.2, 6)):
        r = p - c; t = r.dot(camdir)
        if 0 < t < L and (r - camdir * t).length < half: bad = True
    if bad: continue
    pts.append(p)
for p in pts:
    put(random.choice(trees), p.x, p.y, s=random.uniform(.75, 1.15), rz=random.uniform(0, 360))

# ---------- snow spray off the ski edges ----------
sp, rnd = Buf(), random.Random(8)
bm = bmesh.new()
if ST == 'C': bmesh.ops.create_cube(bm, size=1.6)
else: bmesh.ops.create_icosphere(bm, subdivisions=1 if ST in 'BD' else 2, radius=1)
bv = [v.co.copy() for v in bm.verts]; bm.verts.index_update(); bf = [[v.index for v in f.verts] for f in bm.faces]
for _ in range({'A': 150, 'B': 9000, 'C': 170, 'D': 46}[ST]):
    t = rnd.random() ** (.8 if ST == 'B' else .7)
    a = rnd.gauss(0, .3 if ST != 'B' else .24)
    d = Vector((-1.0, .95, 0)).normalized(); sd = Vector((d.y, -d.x, 0))
    c = Vector((SK.x - .15, SK.y + .35, 0)) + d * t * 2.3 + sd * a * (.4 + t * 1.5)
    c.z = ground(c.x, c.y) + .05 + 4 * .85 * t * (1 - t * .85) * rnd.uniform(.05, 1)
    r = {'A': rnd.uniform(.03, .13) * (1.15 - t * .7), 'B': rnd.uniform(.004, .017), 'C': .045, 'D': rnd.uniform(.03, .12) * (1.2 - t)}[ST]
    if ST == 'C': c = Vector([round(q / .09) * .09 for q in c])
    sp.add([tuple(c + v * r) for v in bv], bf, (1, 1, 1) if ST != 'D' else hexc('fff1e0'), 0, ST != 'C')
put(sp.mesh('spray', [SNOW if ST != 'D' else MAIN]), 0, 0, z=0)

# ---------- light, camera, render ----------
sun_az, sun_el, e, col, ang, wc, ws = {
    'A': (-62, 27, 4.6, 'ffd9a8', 2.5, '9cc3ff', .75), 'B': (-70, 31, 4.6, 'fff0dc', .53, '86b0e8', .75),
    'C': (-50, 48, 3.0, 'fffaf0', .3, 'c8dcff', .75), 'D': (-75, 21, 4.6, 'ffb07a', .1, 'b58ad8', 1.15)}[ST]
su = bpy.data.lights.new('sun', 'SUN'); su.energy = e; su.color = hexc(col); su.angle = math.radians(ang)
so = bpy.data.objects.new('sun', su); S.collection.objects.link(so)
a, el = math.radians(sun_az), math.radians(sun_el)
to = Vector((math.sin(a) * math.cos(el), math.cos(a) * math.cos(el) * .55, math.sin(el)))
so.rotation_euler = to.to_track_quat('Z', 'Y').to_euler()
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True
bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
bg.inputs[0].default_value = (*hexc(wc), 1); bg.inputs[1].default_value = ws
cam = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cam); S.collection.objects.link(co); S.camera = co
cam.lens = 72
tgt = Vector((-.1, 1.7, 1.0)); ce = math.radians(EL)
co.location = tgt + Vector((camdir.x * math.cos(ce), camdir.y * math.cos(ce), math.sin(ce))) * DIST
co.rotation_euler = (co.location - tgt).to_track_quat('Z', 'Y').to_euler()
if ST == 'A':
    cam.dof.use_dof = True; cam.dof.focus_distance = (co.location - Vector((SK.x, SK.y, 1))).length; cam.dof.aperture_fstop = .16
S.render.engine = 'CYCLES'
pr = bpy.context.preferences.addons['cycles'].preferences
for t in ('OPTIX', 'CUDA'):
    try:
        pr.compute_device_type = t; pr.get_devices()
        for d in pr.devices: d.use = d.type == t
        if any(d.use for d in pr.devices): S.cycles.device = 'GPU'; print('GPU', t); break
    except Exception as ex: print(ex)
S.cycles.samples = 128; S.cycles.use_denoising = True
try: S.cycles.denoiser = 'OPENIMAGEDENOISE'
except Exception as ex: print(ex)
S.render.resolution_x, S.render.resolution_y, S.render.resolution_percentage = 1600, 1000, PCT
S.view_settings.view_transform = 'AgX' if ST == 'B' else 'Standard'
S.view_settings.exposure = {'A': -.55, 'B': -.2, 'C': -.45, 'D': .12}[ST]
S.render.image_settings.file_format = 'PNG'
S.render.filepath = os.path.join(OUT, 'style_%s.png' % ST)
bpy.ops.render.render(write_still=True)
print('DONE', ST)
