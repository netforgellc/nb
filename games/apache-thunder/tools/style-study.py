"""One battle, four looks. blender -b --factory-startup --python thunder.py -- <outdir> <A|B|C|D> [scale%]
A grounded, B painted model kit, C low poly, D inked 80s cartoon."""
import bpy, bmesh, sys, math, random, os
import numpy as np
from mathutils import Matrix, Vector, noise, Euler
args = sys.argv[sys.argv.index("--") + 1:]
OUT, ST = args[0], args[1]
PCT = int(args[2]) if len(args) > 2 else 100
for ob in list(bpy.data.objects): bpy.data.objects.remove(ob, do_unlink=True)
S = bpy.context.scene
random.seed(4)
UP = Vector((0, 0, 1))
def hexc(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)
PAL = {
 'A': dict(sand='b98f5f', sand2='a67c4e', rock='8e5a3a', rock2='6f4530', rock3='a87550', grass='6b6b38', road='4a4541', line='b9a878',
   water='2c6a6a', olive='6a6f4c', olive2='53573c', tan='8f7a55', dark='16181a', metal='55585a', glass='1c2a30', red='8e2a20',
   conc='85796a', roof='6b5a44', palm='4c5a2a', palm2='5f6b33', trunk='5a4330', white='c9c2b2', tank='a89a84', fire='f04a04', fire2='ffa81c', smoke='1d1917'),
 'B': dict(sand='e8b873', sand2='dda761', rock='c96f45', rock2='a9532f', rock3='e08d5a', grass='8d9a45', road='6a6470', line='ffe9b0',
   water='1fa3a8', olive='748a4a', olive2='586c3a', tan='c79f63', dark='24262e', metal='7c858c', glass='2f6f8a', red='d8402c',
   conc='c4b49a', roof='a8553a', palm='4f9440', palm2='6cb14a', trunk='94643f', white='f4ead6', tank='efe2c8', fire='ff7a1f', fire2='ffe067', smoke='4a4048'),
 'C': dict(sand='f0bd78', sand2='e6ac66', rock='d0683f', rock2='a84a35', rock3='ea8b52', grass='9aa548', road='59536a', line='ffe3a0',
   water='2aa7b8', olive='6f8850', olive2='54693f', tan='cf9f5c', dark='262536', metal='7f8799', glass='4bb8d0', red='e0432f',
   conc='cdb898', roof='b0553c', palm='3f8f52', palm2='58ad57', trunk='8a573c', white='fff0d8', tank='f3e4c6', fire='ff6a24', fire2='ffd84f', smoke='5a4a5e'),
 'D': dict(sand='f2b35e', sand2='e89f4e', rock='c4532f', rock2='8c3130', rock3='e67a3c', grass='7d9a3c', road='54506e', line='ffe07a',
   water='1590b0', olive='62883f', olive2='456b38', tan='c98f48', dark='1b1a2e', metal='6d7a94', glass='38c6e8', red='e52e2e',
   conc='c9a98a', roof='9a3f38', palm='2f8a48', palm2='4bab4c', trunk='7a4632', white='fff3d0', tank='f7e3b8', fire='ff5a1a', fire2='ffe23a', smoke='4a3557'),
}[ST]
P = {k: hexc(v) for k, v in PAL.items()}
SM = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(max(0, min(1, (x - a) / (b - a))))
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



F = 1.22 if ST in 'BD' else 1.0     # chunkier parts for the model kit and cartoon
def heli():
    o, a, b, d, m = [], P['olive'], P['olive2'], P['dark'], P['metal']
    o += [box((0, .4, 0), (1.5*F, 5.6, 1.5), a), box((0, 3.6, -.25), (1.15*F, 2.4, 1.0), a, rot=(-5, 0, 0)), ell((0, 4.9, -.35), (.55*F, .7, .5), b),
          box((0, 3.3, .42), (.95*F, 1.7, .75), P['glass'], rot=(-14, 0, 0)), box((0, 1.75, .98), (1.0*F, 1.7, .85), P['glass'], rot=(-9, 0, 0)),
          box((0, 2.6, .55), (1.05*F, .12, 1.0), a), box((0, .85, 1.0), (1.1*F, .3, 1.0), a), box((0, -.6, 1.05), (1.15*F, 2.6, .8), b)]
    for s in (-1, 1):
        o += [box((s*1.0*F, -.3, .62), (.75*F, 2.7, .75), b), cap((s*1.0*F, -1.6, .62), (s*1.05*F, -2.1, .62), .27*F, .3*F, d),
              box((s*1.9, .3, -.15), (2.6, 1.1, .16*F), a), box((s*2.9, .3, -.62), (.62*F, 1.7, .55*F), b), box((s*2.9, 1.2, -.62), (.5*F, .1, .42*F), d),
              cap((s*1.8, -.45, -.62), (s*1.8, 1.2, -.62), .27*F, .27*F, m), ell((s*1.8, 1.25, -.62), (.2*F, .1, .2*F), d),
              cap((s*3.3, -.3, -.1), (s*3.3, 1.35, -.1), .09*F, .09*F, P['white']),
              cap((s*.8, 1.9, -.5), (s*1.15, 1.6, -1.45), .1*F, .1*F, d), cap((s*1.08, 1.6, -1.5), (s*1.28, 1.6, -1.5), .33*F, .33*F, d)]
    o += [cap((0, -2.2, .1), (0, -8.0, .55), .55*F, .26*F, a), box((0, -8.4, 1.35), (.24*F, 1.1, 2.4), a, rot=(-24, 0, 0)), box((0, -8.3, .5), (3.2, .75, .13*F), b),
          box((0, -6.2, .42), (.62*F, .5, .62*F), P['red']),
          cap((0, 3.4, -.8), (0, 3.4, -1.1), .26*F, .26*F, d), cap((0, 3.4, -1.1), (0, 5.0, -1.25), .085*F, .07*F, d),
          cap((0, .1, 1.3), (0, .1, 2.15), .2*F, .2*F, d), ell((0, .1, 2.2), (.42*F, .42*F, .2), m), ell((0, .1, 2.55), (.42*F, .42*F, .2), b)]
    for i in range(4): o.append(xf([box((0, 3.75, 2.2), (.46*F, 6.6, .06), d)], T((0, .1, 0)) @ R(0, 0, 32 + 90*i))[0])
    for i in range(2): o.append(xf([box((.32, 0, 0), (.06, 2.5, .2*F), d)], T((0, -8.6, 1.9)) @ R(35 + 90*i, 0, 0))[0])
    return o
def tank():
    c, d = P['tan'], P['dark']; o = [box((0, 0, 1.0), (2.5, 6.0, .8), c), box((0, 2.9, .95), (2.4, .9, .5), c, rot=(-28, 0, 0))]
    for s in (-1, 1):
        o += [box((s*1.5, 0, .6), (.75*F, 6.4, 1.0), d, bev=.3), box((s*1.5, 0, 1.2), (.85*F, 6.5, .12), c)]
        for i in range(5): o.append(cap((s*1.8, -2.3+i*1.15, .5), (s*1.95, -2.3+i*1.15, .5), .42, .42, P['metal']))
    t = [box((0, -.3, 1.75), (2.3*F, 3.0, .8), c, bev=.2), cap((0, 1.1, 1.8), (0, 5.2, 1.95), .17*F, .13*F, c), cap((0, 5.0, 1.94), (0, 5.4, 1.96), .2*F, .2*F, d),
         cap((.5, -.6, 2.1), (.5, -.6, 2.3), .42, .4, P['red']), box((0, -2.0, 1.75), (1.9, .6, .6), d)]
    return o + xf(t, R(0, 0, -38))
def truck():
    c, d = P['tan'], P['dark']; o = [box((0, 0, .95), (2.1, 6.4, .35), d), box((0, 2.1, 1.75), (2.2, 1.6, 1.5), c), box((0, 2.55, 2.1), (1.95, .8, .6), P['glass']), box((0, 3.2, 1.3), (2.0, .9, .8), c)]
    o += [cap((0, -2.6, 1.9), (0, .6, 1.9), 1.12, 1.12, P['olive'])]
    for s in (-1, 1):
        for y in (-2.2, -1.0, 2.5): o.append(cap((s*.9, y, .55), (s*1.15, y, .55), .52, .52, d))
    return o
def sam():
    c, d = P['olive'], P['dark']; o = [cone((0, 0, 0), 2.6, 2.4, .5, P['conc'], n=8), cap((0, 0, .4), (0, 0, 1.3), .8, .7, c), box((0, 0, 1.6), (2.6, 2.0, .5), c)]
    r = [box((0, .2, .1), (2.6, 3.6, .25), d)]
    for x in (-.95, 0, .95): r += [cap((x, -1.6, .45), (x, 2.0, .45), .24*F, .24*F, P['white']), cone((0, 0, 0), .01, .01, .01, d), cap((x, 2.0, .45), (x, 2.9, .45), .24*F, .04, P['red'])]
    return o + xf(r, T((0, 0, 1.9)) @ R(38, 0, 0))
def radar():
    m, c = P['metal'], P['conc']; o = [box((0, 0, 1.2), (4.2, 4.2, 2.4), c), box((0, 0, 2.5), (4.6, 4.6, .3), P['roof']), box((0, -2.15, .9), (1.1, .15, 1.7), P['dark']), cone((0, 0, 2.6), .7, .4, 2.6, m)]
    dish = []
    for i in range(9):
        for j in range(-3, 4):
            a, e = math.radians(-64 + i*16), j*.42
            dish.append(box((math.sin(a)*3.1, 2.2 - math.cos(a)*2.2, e), (.95, .16, .42), P['white'], rot=(0, 0, math.degrees(a)*.8)))
    dish += [cap((0, 0, 0), (0, 2.0, 0), .1, .1, P['dark']), ell((0, 2.1, 0), (.3, .3, .3), P['red'])]
    return o + xf(dish, T((0, 0, 6.2)) @ R(12, 0, 150))
def barracks():
    w, r = P['conc'], P['roof']; o = [box((0, 0, 1.3), (9, 4.6, 2.6), w)]
    for s in (-1, 1): o.append(box((0, s*1.35, 3.25), (9.6, 3.1, .22), r, rot=(-s*27, 0, 0)))
    for i in range(3): o.append(box((0, 0, 2.7+i*.4), (8.8, 3.6-i*1.2, .42), w))
    for x in (-3.2, -1.4, 1.4, 3.2): o.append(box((x, -2.32, 1.55), (.95, .1, .8), P['dark']))
    return o + [box((0, -2.32, 1.0), (1.2, .12, 2.0), P['red'])]
def silo(burn=False):
    c = P['tank'] if not burn else P['smoke']; o = [cone((0, 0, 0), 2.5, 2.5, 3.2, c, n=36, bev=.15), cone((0, 0, 3.2), 2.5, .4, .55, c, n=36), cone((0, 0, 1.3), 2.56, 2.56, .5, P['red'], n=36), cone((0, 0, 0), 3.0, 3.0, .25, P['conc'], n=36)]
    return o + [cap((2.5, 0, .4), (2.5, 0, 3.6), .08, .08, P['dark'])]
def tower():
    w = P['trunk']; o = []
    for sx in (-1, 1):
        for sy in (-1, 1): o.append(cap((sx*1.3, sy*1.3, 0), (sx*.9, sy*.9, 5), .12*F, .12*F, w))
    for s in (-1, 1): o += [cap((-1.2, s*1.2, .6), (1.0, s*1.0, 4), .07, .07, w), cap((s*1.2, -1.2, .6), (s*1.0, 1.0, 4), .07, .07, w), box((0, s*1.2, 5.6), (2.6, .12, .9), P['tan']), box((s*1.2, 0, 5.6), (.12, 2.6, .9), P['tan'])]
    return o + [box((0, 0, 5.05), (2.8, 2.8, .18), w), box((0, 0, 7.2), (3.2, 3.2, .16), P['roof'], rot=(6, 0, 0)), cap((1.1, 1.1, 5), (1.1, 1.1, 7.2), .07, .07, w), cap((-1.1, -1.1, 5), (-1.1, -1.1, 7.1), .07, .07, w), cap((0, 0, 5.2), (0, 0, 6.2), .28, .25, P['olive']), ell((0, 0, 6.5), (.24, .24, .26), P['trunk'])]
def bags(n, r=3.4, arc=200):
    o = []
    for k in range(3):
        for i in range(n):
            a = math.radians(-arc/2 + arc*(i + .5*(k % 2))/n); o.append(xf([ell((0, r, .22+k*.36), (.52, .3, .24), P['sand2'])], R(0, 0, math.degrees(a)))[0])
    return o
def soldier():
    c, d = P['tan'], P['dark']; g = 1.3 if ST in 'BD' else 1.1
    o = [cap((s*.14, 0, .1), (s*.12, 0, .8), .1, .13, d) for s in (-1, 1)] + [cap((0, 0, .85), (0, 0, 1.35), .22, .24, c), ell((0, 0, 1.75), (.19, .19, .21), P['trunk']), ell((0, 0, 1.85), (.24, .25, .18), P['red']), cap((.1, .25, 1.35), (.15, 1.0, 1.6), .05, .04, d)]
    return [dict(p, M=Matrix.Scale(g, 4) @ p['M']) for p in o]
def palm(v):
    r = random.Random(v); h = 6 + r.random()*2.5; o = []; p = Vector((0, 0, 0)); lean = r.uniform(.05, .16)
    for i in range(7):
        q = Vector((lean*h*((i+1)/7)**2*1.6, 0, h*(i+1)/7)); o.append(cap(p, q, .24-.015*i, .22-.015*i, P['trunk'])); p = q
    n = 9 if ST != 'C' else 7
    for i in range(n):
        a = 2*math.pi*i/n + r.random()*.3; d = Vector((math.cos(a), math.sin(a), 0)); prev = p; col = P['palm'] if i % 2 else P['palm2']
        for k in range(5):
            t = (k+1)/5; q = p + d*3.1*t + UP*(.9*t - 2.2*t*t); mid, dr = (prev+q)/2, (q-prev)
            M = T(mid) @ dr.to_track_quat('X', 'Z').to_matrix().to_4x4(); o.append(dict(k='box', M=M, d=(dr.length*1.1, (1.0, 1.15, .95, .7, .35)[k], .07), col=col)); prev = q
    return o
def rock(v):
    r = random.Random(v); return [ell((0, 0, .2), (1.2+r.random(), .9+r.random()*.6, .8+r.random()*.7), P['rock3' if v % 2 else 'rock'], rocky=v+1)]
def bridge():
    c, o = P['conc'], []
    o += [box((0, 0, -.25), (19, 5.6, .5), c), box((0, 0, .02), (19, 4.6, .06), P['road'])]
    for i in range(6): o.append(box((-7.5+i*3, 0, .07), (1.4, .16, .03), P['line']))
    for s in (-1, 1):
        o.append(box((0, s*2.7, .75), (19, .18, .16), P['metal']))
        for i in range(11):
            x = -9+i*1.8; o.append(box((x, s*2.7, .4), (.16, .18, .8), P['metal']))
    for x in (-4.6, 4.6): o += [box((x, 0, -2.6), (1.0, 4.6, 4.6), c)]
    return o
# ---------- ground ----------
def riv(y): return -13 + 5.5*math.sin((y+4)/11) - .12*y
def roady(x): return 1.5 + 1.8*math.sin(x/15)
def height(x, y):
    n = noise.noise(Vector((x*.05, y*.05, 3)))*1.0 + noise.noise(Vector((x*.17, y*.17, 8)))*.35
    if ST == 'A': n += noise.noise(Vector((x*.8, y*.8, 1)))*.07
    big = noise.noise(Vector((x*.055, y*.055, 11)))*7 + noise.noise(Vector((x*.16, y*.16, 4)))*2.6
    d = min(math.hypot((x+29), (y-15)*.9) - 14, math.hypot((x-31)*.8, (y-33)) - 12, math.hypot((x+4)*.42, (y-38)) - 8, math.hypot(x+36, (y+19)) - 9, math.hypot(x-38, (y+13)) - 9) + big*.55
    m = 0
    for off, up in ((0, 3.6), (2.6, 3.2), (5.6, 3.6)): m += up*SM(.55, -.55, d+off)
    flat = SM(5, 3.0, abs(y-roady(x))); h = (n+m)*(1-flat) + .1*flat
    yard = SM(1.25, .95, max(abs(x-13)/14, abs(y-13)/9.5)); h = h*(1-yard) + .1*yard
    dr = abs(x-riv(y)); return h*SM(4.5, 8.5, dr) - 4.2*SM(7.6, 4.2, dr)
def gcol(x, y, z, nz):
    if nz < .74 and z > -.4 or z > .9 and nz < .86:
        s = (z*1.15 + noise.noise(Vector((x*.1, y*.1, 0)))*.9) % 3
        return P['rock'] if s < 1.2 else P['rock2'] if s < 1.9 else P['rock3']
    ry = abs(y-roady(x)); dr = abs(x-riv(y))
    if dr > 7 and ry < 2.35: return P['line'] if ry < .1 and (x % 3) < 1.5 else P['road']
    if z < 1.6 and dr < 12.5 + noise.noise(Vector((x*.3, y*.3, 2)))*4 and ry > 3: return P['grass']
    if abs(x-13) < 12.5 and abs(y-13) < 8.5 and noise.noise(Vector((x*.2, y*.2, 6))) > -.28: return P['conc'] if ST != 'A' else P['sand2']
    return P['sand'] if noise.noise(Vector((x*.12, y*.12, 9))) > -.05 else P['sand2']
def terrain():
    s = {'A': .2, 'B': .22, 'C': 1.5, 'D': .15}[ST]; xs, ys = np.arange(-46, 50, s), np.arange(-26, 56, s); nx, ny = len(xs), len(ys)
    H = np.array([[height(x, y) for y in ys] for x in xs]); b = Buf(); rnd = random.Random(1)
    jx = lambda i, j: 0 if ST != 'C' else rnd.uniform(-.35, .35)
    b.v = [(xs[i]+jx(i, j), ys[j]+jx(i, j), H[i, j]) for i in range(nx) for j in range(ny)]
    V = [Vector(v) for v in b.v]
    if ST != 'C':
        gx, gy = np.gradient(H, s); NZ = 1/np.sqrt(1+gx**2+gy**2)
        VC = []
        for i in range(nx):
            for j in range(ny):
                v = V[i*ny+j]; g = 1 + noise.noise(v*.9)*{'A': .22, 'B': .06, 'D': 0}[ST] + (noise.noise(v*3.1)*.12 if ST == 'A' else 0)
                VC.append(tuple(k*g for k in gcol(v.x, v.y, v.z, NZ[i, j])))
    for i in range(nx-1):
        for j in range(ny-1):
            q = [i*ny+j, (i+1)*ny+j, (i+1)*ny+j+1, i*ny+j+1]
            if ST != 'C':
                b.f.append(q); b.c.append([VC[k] for k in q]); b.m.append(0); b.s.append(ST in 'AB'); continue
            for t in [q[:3], [q[0], q[2], q[3]]]:
                n = (V[t[1]]-V[t[0]]).cross(V[t[2]]-V[t[0]]).normalized(); c = sum((V[k] for k in t), Vector())/len(t)
                col = gcol(c.x, c.y, c.z, abs(n.z)); g = 1 + noise.noise(c*.9)*{'A': .22, 'B': .06, 'C': .07, 'D': 0}[ST]
                b.f.append(t); b.c.append(tuple(k*g for k in col)); b.m.append(0); b.s.append(ST in 'AB')
    if ST == 'C':   # crisp road and yard on the coarse ground
        for x in np.arange(-52, 52, 1.0):
            if abs(x+.5-riv(roady(x))) < 8: continue
            r0, r1 = roady(x), roady(x+1); b.add([(x, r0-2.3, .3), (x+1, r1-2.3, .3), (x+1, r1+2.3, .3), (x, r0+2.3, .3)], [(0, 1, 2, 3)], P['road'], 0, False)
            if int(x) % 3 == 0: b.add([(x, r0-.12, .34), (x+1, r1-.12, .34), (x+1, r1+.12, .34), (x, r0+.12, .34)], [(0, 1, 2, 3)], P['line'], 0, False)
    return b.mesh('ground', [GROUND])
# ---------- materials ----------
def material(name, rough=.6, glow=0, bump=0, metal=0, alpha=1, cel=False):
    m = bpy.data.materials.new(name); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; b = N['Principled BSDF']
    a = N.new('ShaderNodeAttribute'); a.attribute_name = 'Col'; src = a.outputs['Color']; out = N['Material Output']
    if ST == 'D' and not glow and alpha == 1:
        df = N.new('ShaderNodeBsdfDiffuse'); sr = N.new('ShaderNodeShaderToRGB'); cr = N.new('ShaderNodeValToRGB'); mx = N.new('ShaderNodeMixRGB'); em = N.new('ShaderNodeEmission')
        cr.color_ramp.interpolation = 'CONSTANT'; e = cr.color_ramp.elements; e[0].color = (.58, .47, .72, 1); e[1].position = .15; e[1].color = (.98, .96, .92, 1); k = e.new(.8); k.color = (1.22, 1.16, 1.02, 1)
        L.new(df.outputs[0], sr.inputs[0]); L.new(sr.outputs[0], cr.inputs[0]); mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1
        L.new(src, mx.inputs[1]); L.new(cr.outputs[0], mx.inputs[2]); L.new(mx.outputs[0], em.inputs[0]); L.new(em.outputs[0], out.inputs[0]); return m
    if glow or (ST == 'D'):
        em = N.new('ShaderNodeEmission'); L.new(src, em.inputs[0]); em.inputs[1].default_value = glow or 1; o = em
        if alpha < 1: tr = N.new('ShaderNodeBsdfTransparent'); mi = N.new('ShaderNodeMixShader'); mi.inputs[0].default_value = alpha; L.new(tr.outputs[0], mi.inputs[1]); L.new(em.outputs[0], mi.inputs[2]); o = mi
        L.new(o.outputs[0], out.inputs[0]); return m
    L.new(src, b.inputs['Base Color']); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Alpha'].default_value = alpha
    prev = None
    for sc, stg, dist in bump or []:
        n, bp, tc = N.new('ShaderNodeTexNoise'), N.new('ShaderNodeBump'), N.new('ShaderNodeNewGeometry'); L.new(tc.outputs['Position'], n.inputs['Vector'])
        n.inputs['Scale'].default_value = sc; n.inputs['Detail'].default_value = 6; bp.inputs['Strength'].default_value = stg; bp.inputs['Distance'].default_value = dist; L.new(n.outputs[0], bp.inputs['Height'])
        if prev: L.new(prev.outputs[0], bp.inputs['Normal'])
        prev = bp
    if prev: L.new(prev.outputs[0], b.inputs['Normal'])
    return m
MAIN = material('main', {'A': .55, 'B': .42, 'C': 1, 'D': 1}[ST], bump=[(3, .25, .05), (30, .2, .01)] if ST == 'A' else 0)
GROUND = material('ground', {'A': .95, 'B': .75, 'C': 1, 'D': 1}[ST], bump={'A': [(1.2, .5, .25), (8, .5, .07), (60, .5, .015)], 'B': [(2.5, .2, .08)]}.get(ST, 0))
WATER = material('water', {'A': .06, 'B': .08, 'C': .35, 'D': 1}[ST], bump={'A': [(1.6, .25, .1), (7, .2, .02)], 'B': [(.9, .25, .12)]}.get(ST, 0))
GLOW = material('glow', glow={'A': 2.6, 'B': 1.5, 'C': 1.25, 'D': 1.05}[ST])
DISC = material('disc', alpha=.13 if ST != 'D' else .2)
SMOKE = material('smoke', 1, bump=[(.9, .8, .5), (4, .6, .12)] if ST == 'A' else 0)
INK = bpy.data.materials.new('ink'); INK.use_nodes = True
if ST == 'D':
    n = INK.node_tree; n.nodes.clear(); e = n.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (.012, .008, .03, 1); o = n.nodes.new('ShaderNodeOutputMaterial'); n.links.new(e.outputs[0], o.inputs[0]); INK.use_backface_culling = True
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
        cols = np.array([(*k, 1) for c, n in zip(s.c, ln) for k in (c if isinstance(c, list) else [c]*n)], np.float32)
        at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        at.data.foreach_set('color', cols.ravel())
        me.update()
        return me


def prim_to(buf, p):
    bm = bmesh.new()
    k, d, M = p['k'], p['d'], p['M']
    flat = ST == 'C'
    if k == 'ell':
        bmesh.ops.create_icosphere(bm, subdivisions=2 if flat else 4, radius=1)
        if p.get('rocky'):
            for v in bm.verts:
                n = noise.noise(v.co * 1.4 + Vector((p['rocky'] * 7.1, 0, 0))) * .55
                n += noise.noise(v.co * 4 + Vector((p['rocky'] * 3.3, 0, 0))) * (.22 if ST == 'A' else .08)
                v.co *= 1 + n
        bmesh.ops.transform(bm, matrix=Matrix.Diagonal((*d, 1)), verts=bm.verts)
    elif k == 'box':
        bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.transform(bm, matrix=Matrix.Diagonal((*d, 1)), verts=bm.verts)
        if not flat:
            w = min(p.get('bev', .09 if ST == 'B' else .03), min(d) * .42)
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
    smooth = not flat and not (p.get('rocky') and ST == 'B') and k != 'box'
    buf.add([tuple(M @ v.co) for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], p['col'], int(p.get('glow', 0)), smooth)
    bm.free()



def model(name, prims, mats=None):
    b = Buf()
    for p in prims: prim_to(b, p)
    return b.mesh(name, mats or [MAIN, GLOW])
def put(me, x, y, z=None, s=1, rz=0, rot=None, ink=.09):
    ob = bpy.data.objects.new(me.name, me); S.collection.objects.link(ob); ob.location = (x, y, height(x, y) if z is None else z); ob.scale = (s,)*3
    ob.rotation_euler = [math.radians(a) for a in (rot or (0, 0, rz))]
    if ST == 'D' and ink:
        if INK.name not in [m.name for m in me.materials]: me.materials.append(INK)
        k = ob.modifiers.new('ink', 'SOLIDIFY'); k.thickness = ink; k.offset = 1; k.use_flip_normals = True; k.use_rim = False; k.material_offset = 9
    return ob
# ---------- layout ----------
S.collection.objects.link(bpy.data.objects.new('ground', terrain()))
w = Buf(); w.add([(-52, -26, -1.7), (20, -26, -1.7), (20, 60, -1.7), (-52, 60, -1.7)], [(0, 1, 2, 3)], P['water']); put(w.mesh('water', [WATER]), 0, 0, z=0, ink=0)
bx = riv(roady(riv(2))); put(model('bridge', bridge()), bx, roady(bx), z=.18, rz=6)
HX, HY, HZ = -3.0, -11.5, 9.0
put(model('heli', heli()), HX, HY, z=HZ, rot=(-9, 7, -33), s=1.12, ink=.1)
d = Buf(); bm = 48; d.add([(0, 0, 0)] + [(7*math.cos(6.2832*i/bm), 7*math.sin(6.2832*i/bm), 0) for i in range(bm)], [(0, i+1, (i+1) % bm+1) for i in range(bm)], P['dark'] if ST != 'D' else P['white'])
if ST != 'D': put(d.mesh('disc', [DISC]), HX+.35, HY-.2, z=HZ+2.55, rot=(-9, 7, -33), s=1.12, ink=0)
put(model('tank', tank()), 4.6, roady(4.6), z=.2, rz=-86); put(model('truck', truck()), 21, roady(21), z=.2, rz=-80); put(model('truck2', truck()), -26, roady(-26), z=.2, rz=-96)
put(model('radar', radar()), 3.5, 19.5, s=1.1, rz=20); put(model('sam', sam()), 23.5, 9.8, s=1.15, rz=50); put(model('bags', bags(13, 3.9, 230)), 23.5, 9.8, rz=20)
put(model('barr', barracks()), 13.5, 20, rz=-6); put(model('tower', tower()), 0.6, 9.5, rz=12); put(model('tower2', tower()), 26, 19, rz=-20)
FX, FY = 14.5, 10.5
put(model('silo', silo()), 20 - 1.2, 14.6); put(model('silob', silo(True)), FX, FY, s=1.0); put(model('silo2', silo()), 9.6, 12.4)
sd = model('soldier', soldier())
for x, y, r in ((4.8, 6.3, 160), (6.6, 6.9, 200), (19.6, 7.2, 150), (0.4, 6.6, 190), (10.6, 7.2, 170)): put(sd, x, y, rz=r, ink=.05)
for i, (x, y) in enumerate([(-5.8, 7.2), (-19.8, -14.5), (-19.5, -3), (-20.8, 5.8), (-5.2, 9), (-3.4, 13), (-15.6, -12), (6.5, -16.5), (-17.5, 10), (10, -4.5), (27, -4), (12, -13.5), (-22.5, -9)]): put(model('palm%d' % i, palm(i)), x, y, rz=i*77, s=.95, ink=.06)
for i in range(26):
    x, y = random.uniform(-30, 32), random.uniform(-17, 30)
    if abs(x-riv(y)) < 7 or abs(y-roady(x)) < 4 or (abs(x-13) < 14 and abs(y-13) < 10): continue
    put(model('rock%d' % i, rock(i)), x, y, s=random.uniform(.4, 1.0), rz=i*40)
# ---------- explosion, rocket trails, tracers ----------
rnd = random.Random(5); ex, sk = Buf(), Buf()
def puff(b, c, r, col, seed, sm=True):
    m = bmesh.new(); bmesh.ops.create_icosphere(m, subdivisions={'A': 5, 'B': 4, 'C': 1, 'D': 3}[ST], radius=1)
    for v in m.verts:
        n = noise.noise(v.co*1.6+Vector((seed*3.7, 0, 0)))*.4
        if ST == 'A': n += noise.noise(v.co*4+Vector((seed, 5, 0)))*.22 + noise.noise(v.co*9+Vector((seed, 1, 7)))*.1
        v.co *= r*(1+n*(1 if ST != 'D' else .5))
    m.verts.index_update(); b.add([tuple(v.co+Vector(c)) for v in m.verts], [[v.index for v in f.verts] for f in m.faces], col, 0, ST != 'C' and sm); m.free()
mixc = lambda a, b, t: tuple(a[i]*(1-t)+b[i]*t for i in range(3))
for i in range(46):
    a, r = rnd.uniform(0, 6.28), rnd.uniform(0, 3.0); z = rnd.uniform(1.2, 7); hot = SM(3.2, .4, r+abs(z-3)*.35)
    puff(ex, (FX+math.cos(a)*r, FY+math.sin(a)*r-.6, z), rnd.uniform(.6, 1.5), mixc(mixc(P['fire'], P['red'], .3*rnd.random()), P['fire2'], .1), i)
for i in range(15):
    a, r = rnd.uniform(0, 6.28), rnd.uniform(0, 1.7); puff(ex, (FX+math.cos(a)*r, FY-2.0+math.sin(a)*r*.7, rnd.uniform(4.2, 7.2)), rnd.uniform(.55, 1.15), mixc(P['fire2'], P['fire'], .25*rnd.random()), 200+i)
for i in range(26):
    t = i/26; a = rnd.uniform(0, 6.28); rr = 1.4+t*2.0
    puff(sk, (FX+math.cos(a)*rr+t*7.5, FY+.9+math.sin(a)*rr, 5.6+t*10.5), rnd.uniform(1.5, 2.5)*(1+t*.35), mixc(mixc(P['smoke'], P['fire'], .28*(1-t)**3), P['smoke'], t), 30+i)
for i in range(34):
    a, t = rnd.uniform(0, 6.28), rnd.uniform(.35, 1); e = Vector((math.cos(a), math.sin(a), 0))*8*t+Vector((0, 0, 2+7*t*(1.2-t)*rnd.uniform(.6, 2))); puff(ex, tuple(Vector((FX, FY, 0))+e), rnd.uniform(.08, .24), P['fire2'], 60+i)
put(ex.mesh('fire', [GLOW]), 0, 0, z=0, ink=.12); put(sk.mesh('smokeb', [SMOKE]), 0, 0, z=0, ink=.12)
tr, gl = Buf(), Buf(); lt = mixc(P['white'], P['sand'], .25)
for side, t1 in ((-1, .92), (1, .58)):
    A = Vector((HX, HY, HZ-.6)) + R(0, 0, -33).to_3x3() @ Vector((side*3.2, 1.5, 0)); B = Vector((FX, FY, 3)); q = A.lerp(B, t1)
    n = 30
    for i in range(n):
        t = i/n*t1; c = A.lerp(B, t); puff(tr, tuple(c+Vector((rnd.gauss(0, .1), rnd.gauss(0, .1), rnd.gauss(0, .1)))), .16+.34*(1-t/t1)*rnd.uniform(.7, 1.1), lt, 100+i)
    D = (B-A).normalized(); prim_to(gl, cap(q-D*.3, q-D*1.2, .26, .05, P['fire2'])); prim_to(tr, cap(q, q+D*1.3, .13, .1, P['dark']))
SA = Vector((23.5, 9.8, 5))
for i in range(7):
    f = Vector((HX, HY, HZ-1.2)) + R(0, 0, 14).to_3x3() @ Vector((0, 1, -.62)) * (3+i*1.75); u = R(0, 0, 14).to_3x3() @ Vector((0, 1, -.62)); prim_to(gl, cap(f, f+u*.85, .07, .05, P['fire2']))
put(tr.mesh('trail', [SMOKE]), 0, 0, z=0, ink=.05); put(gl.mesh('tracer', [GLOW]), 0, 0, z=0, ink=0)
L_ = bpy.data.lights.new('boom', 'POINT'); L_.energy = {'A': 9000, 'B': 6000, 'C': 5000, 'D': 0}[ST]; L_.color = (1, .45, .12); L_.shadow_soft_size = 2; lo = bpy.data.objects.new('boom', L_); lo.location = (FX, FY-4.5, 5.5); S.collection.objects.link(lo)
# ---------- light, camera ----------
az, el, e, col, ang, wc, ws = {'A': (-58, 30, 4.6, 'ffd2a0', .6, '8fb0d8', .55), 'B': (-52, 40, 4.0, 'ffe2b8', 2.5, 'a8c8ff', .75), 'C': (-55, 38, 3.8, 'ffdfb0', .3, 'a9b8ff', .8), 'D': (-52, 42, 3.6, 'ffffff', .1, 'ffffff', .12)}[ST]
su = bpy.data.lights.new('sun', 'SUN'); su.energy = e; su.color = hexc(col); su.angle = math.radians(ang); so = bpy.data.objects.new('sun', su); S.collection.objects.link(so); a, q = math.radians(az), math.radians(el)
so.rotation_euler = Vector((math.sin(a)*math.cos(q), -math.cos(a)*math.cos(q)*.35, math.sin(q))).to_track_quat('Z', 'Y').to_euler()
wo = bpy.data.worlds.new('w'); S.world = wo; wo.use_nodes = True; bg = wo.node_tree.nodes.get('Background') or wo.node_tree.nodes.new('ShaderNodeBackground'); bg.inputs[0].default_value = (*hexc(wc), 1); bg.inputs[1].default_value = ws
cam = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cam); S.collection.objects.link(co); S.camera = co; cam.lens = 50; cam.clip_end = 500
tg, ce, DI = Vector((3.2, 4.2, 1.5)), math.radians(50), 84; co.location = tg+Vector((0, -math.cos(ce), math.sin(ce)))*DI; co.rotation_euler = (co.location-tg).to_track_quat('Z', 'Y').to_euler()
if ST == 'B': cam.dof.use_dof = True; cam.dof.focus_distance = DI-3; cam.dof.aperture_fstop = .22
if ST == 'D':
    S.render.engine = 'BLENDER_EEVEE'; S.eevee.taa_render_samples = 64
else:
    S.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences
    for t in ('OPTIX', 'CUDA'):
        try:
            pr.compute_device_type = t; pr.get_devices()
            for k in pr.devices: k.use = k.type == t
            if any(k.use for k in pr.devices): S.cycles.device = 'GPU'; print('GPU', t); break
        except Exception as x: print(x)
    S.cycles.samples = 110; S.cycles.use_denoising = True; S.cycles.denoiser = 'OPENIMAGEDENOISE'
S.render.resolution_x, S.render.resolution_y, S.render.resolution_percentage = 1600, 1000, PCT
S.view_settings.view_transform = 'AgX' if ST == 'A' else 'Standard'; S.view_settings.exposure = {'A': .15, 'B': -.45, 'C': -.45, 'D': 0}[ST]
S.render.image_settings.file_format = 'PNG'; S.render.filepath = os.path.join(OUT, 'thunder_%s.png' % ST); bpy.ops.render.render(write_still=True); print('DONE', ST)
