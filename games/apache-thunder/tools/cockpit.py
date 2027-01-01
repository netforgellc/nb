"""Cockpit controls, seen straight from above, each with its own shadow on a clear background. 100 screen px = 1 unit, drawn at 2x.
blender -b --factory-startup --python cockpit.py -- <out dir> [name,name]
The pictures in src/panel are these as webp, quality 90; 40 px are cut off each side of the plate.
guard.webp is guard-0 to guard-7 side by side, the outer 70 px of each faded out."""
import bpy, math, os, random, sys
argv = sys.argv[sys.argv.index('--') + 1:]
OUT, ONLY = argv[0], set(argv[1].split(',')) if len(argv) > 1 else None
os.makedirs(OUT, exist_ok=True)
S = bpy.context.scene

def wipe():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes): bpy.data.meshes.remove(m)

def ring(w, h, r, z, n=8):
    r = max(0.001, min(r, w / 2 - .001, h / 2 - .001)); p = []
    for cx, cy, a in ((w/2-r, h/2-r, 0), (-w/2+r, h/2-r, 90), (-w/2+r, -h/2+r, 180), (w/2-r, -h/2+r, 270)):
        for i in range(n + 1):
            t = math.radians(a + 90 * i / n); p.append((cx + r * math.cos(t), cy + r * math.sin(t), z))
    return p

def loft(name, rings, mat, cap=True, smooth=True):
    v, f, n = [], [], len(rings[0])
    for q in rings: v += q
    for k in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n; f.append((k*n+i, k*n+j, (k+1)*n+j, (k+1)*n+i))
    if cap: f.append(tuple((len(rings)-1)*n + i for i in range(n)))
    m = bpy.data.meshes.new(name); m.from_pydata(v, [], f); m.update()
    o = bpy.data.objects.new(name, m); S.collection.objects.link(o); m.materials.append(mat)
    if smooth:
        for i, p in enumerate(m.polygons): p.use_smooth = i < len(f) - (1 if cap else 0)
        m.set_sharp_from_angle(angle=math.radians(38))
    return o

def block(name, w, h, r, z0, z1, ch, mat, slope=0.0, round_=.012):
    """A cap: walls that lean in a little, a chamfer, and a tiny radius on both of its edges"""
    q = [(0, z0), (slope, z1 - ch - round_), (slope + round_*.3, z1 - ch), (slope + ch, z1 - round_*.3), (slope + ch + round_, z1)]
    return loft(name, [ring(w - 2*i, h - 2*i, r - i*.4, z) for i, z in q], mat)

def paint(name, col, rough=.55, wear=0.0, bare=(.20, .20, .19), grain=.10, seed=0, metal=0.0, glow=None, spec=.5):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; N, L = t.nodes, t.links
    b = next(n for n in N if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    b.inputs['Specular IOR Level'].default_value = spec
    co = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping'); mp.inputs['Location'].default_value = (seed*3.7, seed*1.9, seed)
    L.new(co.outputs['Object'], mp.inputs['Vector'])
    def noise(scale, detail=3.0):
        n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; L.new(mp.outputs[0], n.inputs['Vector']); return n
    if grain:
        g = noise(85, 2); bu = N.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = grain; bu.inputs['Distance'].default_value = .01
        L.new(g.outputs[0], bu.inputs['Height']); L.new(bu.outputs[0], b.inputs['Normal'])
        # Fingers polish it unevenly
        s = noise(3.2, 4); mr = N.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = rough - .09; mr.inputs['To Max'].default_value = rough + .09
        L.new(s.outputs[0], mr.inputs['Value']); L.new(mr.outputs[0], b.inputs['Roughness'])
    if wear:
        be = N.new('ShaderNodeBevel'); be.inputs['Radius'].default_value = .02; be.samples = 6
        ge = N.new('ShaderNodeNewGeometry'); d = N.new('ShaderNodeVectorMath'); d.operation = 'DOT_PRODUCT'
        L.new(be.outputs[0], d.inputs[0]); L.new(ge.outputs['Normal'], d.inputs[1])
        e = N.new('ShaderNodeMapRange'); e.inputs['From Min'].default_value = .985; e.inputs['From Max'].default_value = .90; L.new(d.outputs['Value'], e.inputs['Value'])
        k = noise(4.5, 8); r = N.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value = .60 - wear*.16; r.inputs['From Max'].default_value = .68 - wear*.08; L.new(k.outputs[0], r.inputs['Value'])
        x = N.new('ShaderNodeMath'); x.operation = 'MULTIPLY'; L.new(e.outputs[0], x.inputs[0]); L.new(r.outputs[0], x.inputs[1])
        mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'
        col_in = [i for i in mx.inputs if i.type == 'RGBA']; col_in[0].default_value = (*col, 1); col_in[1].default_value = (*bare, 1)
        L.new(x.outputs[0], mx.inputs[0]); L.new(next(o for o in mx.outputs if o.type == 'RGBA'), b.inputs['Base Color'])
    if glow:
        b.inputs['Emission Color'].default_value = (*glow[0], 1); b.inputs['Emission Strength'].default_value = glow[1]
        # Lamps behind a diffuser: a touch darker towards the rim
        w, h = glow[2]; sp = N.new('ShaderNodeSeparateXYZ'); L.new(co.outputs['Object'], sp.inputs[0]); parts = []
        for ax, half in (('X', w/2), ('Y', h/2)):
            a = N.new('ShaderNodeMath'); a.operation = 'ABSOLUTE'; L.new(sp.outputs[ax], a.inputs[0])
            c = N.new('ShaderNodeMapRange'); c.interpolation_type = 'SMOOTHSTEP'; c.inputs['From Min'].default_value = half - .42; c.inputs['From Max'].default_value = half; c.inputs['To Min'].default_value = 1; c.inputs['To Max'].default_value = .50
            L.new(a.outputs[0], c.inputs['Value']); parts.append(c)
        p = N.new('ShaderNodeMath'); p.operation = 'MULTIPLY'; L.new(parts[0].outputs[0], p.inputs[0]); L.new(parts[1].outputs[0], p.inputs[1])
        q = N.new('ShaderNodeMath'); q.operation = 'MULTIPLY'; q.inputs[1].default_value = glow[1]; L.new(p.outputs[0], q.inputs[0]); L.new(q.outputs[0], b.inputs['Emission Strength'])
    return m

def stage(w, h):
    wipe()
    S.render.engine = 'CYCLES'; S.cycles.samples = int(os.environ.get('SAMPLES', 160)); S.cycles.use_denoising = True; S.cycles.device = 'CPU'
    S.render.film_transparent = True; S.render.resolution_x, S.render.resolution_y = round(w*200), round(h*200); S.render.resolution_percentage = 100
    S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'; S.view_settings.view_transform = 'Standard'
    c = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); S.collection.objects.link(c); c.location = (0, 0, 10); c.data.type = 'ORTHO'; c.data.ortho_scale = max(w, h); S.camera = c
    W = S.world or bpy.data.worlds.new('w'); S.world = W; W.use_nodes = True
    next(n for n in W.node_tree.nodes if n.type == 'BACKGROUND').inputs[0].default_value = (.045, .05, .055, 1)
    for loc, size, e in (((-1.6, 4.2, 4.6), (3.4, 1.7), 330), ((3.8, -1.5, 5.5), (2, 2), 45)):
        l = bpy.data.lights.new('l', 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = size; l.energy = e; o = bpy.data.objects.new('l', l); S.collection.objects.link(o); o.location = loc
        o.rotation_euler = (-o.location).to_track_quat('-Z', 'Y').to_euler()

def shot(name):
    S.render.filepath = os.path.join(OUT, name + '.png'); bpy.ops.render.render(write_still=True); print('DONE', name, flush=True)

def panel(w, h, r, deep=.3):
    """The panel only catches shadows; its hole is really there"""
    o = loft('panel', [ring(8, 8, .1, 0), ring(w, h, r, 0)], paint('p', (.05, .05, .05)), cap=False, smooth=False); o.is_shadow_catcher = True
    loft('well', [ring(w, h, r, 0), ring(w - .012, h - .012, r, -.02), ring(w - .012, h - .012, r, -deep)], paint('well', (.006, .006, .006), .8, grain=0))

def want(n): return not ONLY or n in ONLY or any(n.startswith(k + '*') for k in ONLY)
DARK = (.012, .012, .013)
W, H = 1.6, .9
# Keys: flush push switches in a thin black sleeve
for s in (1, 2, 3):
    for st, z in (('up', .035), ('down', -.03)):
        n = f'key-{st}-{s}'
        if want(n):
            stage(W + .3, H + .3); panel(W, H, .04)
            loft('sleeve', [ring(W, H, .04, -.1), ring(W, H, .04, .035), ring(W - .02, H - .02, .035, .048), ring(W - .06, H - .06, .03, .048), ring(W - .08, H - .08, .025, .035), ring(W - .08, H - .08, .025, -.3)], paint('sl', DARK, .42, wear=.42, bare=(.075, .075, .072), seed=s), cap=False)
            block('cap', W - .105, H - .105, .022, -.2, z, .010, paint('cap', (.026, .027, .028), .40, wear=.35, seed=s + 5, grain=.05), round_=.006); shot(n)
# The big ones
MW, MH = 1.9, 1.3
for st, dz in (('up', 0), ('down', -.07)):
    if want('main-' + st):
        stage(MW + .4, MH + .4); panel(MW, MH, .06, .4)
        loft('sleeve', [ring(MW, MH, .06, -.1), ring(MW, MH, .06, .05), ring(MW - .03, MH - .03, .05, .07), ring(MW - .10, MH - .10, .04, .07), ring(MW - .13, MH - .13, .035, .05), ring(MW - .13, MH - .13, .035, -.4)], paint('sl', DARK, .42, wear=.45, bare=(.085, .085, .08), seed=9), cap=False)
        block('cap', MW - .165, MH - .165, .03, -.3, .085 + dz, .016, paint('cap', (.020, .020, .021), .36, wear=.5, seed=4, grain=.05), round_=.007); shot('main-' + st)
# Knob: knurled, with a plain top. The white line is drawn by the page, because only that turns
if want('knob'):
    stage(2, 2); o = loft('panel', [ring(8, 8, .1, 0), ring(.1, .1, .05, 0)], paint('p', (.05,)*3), cap=False, smooth=False); o.is_shadow_catcher = True
    def cog(r, z, d, n=192, t=32): return [((r - d*(.5 + .5*math.cos(t*math.tau*i/n))**2) * math.cos(math.tau*i/n), (r - d*(.5 + .5*math.cos(t*math.tau*i/n))**2) * math.sin(math.tau*i/n), z) for i in range(n)]
    k = paint('k', (.045, .046, .046), .46, wear=.8, seed=2)
    loft('skirt', [cog(.40, 0, 0), cog(.40, .04, 0), cog(.385, .055, 0), cog(.30, .06, 0)], k)
    loft('knob', [cog(.345, .05, .022), cog(.325, .40, .022), cog(.30, .43, .006), cog(.285, .437, 0), cog(.27, .437, 0), cog(.262, .428, 0)], k); shot('knob')
# Toggle switch: hex nut, collar and a metal bat
for st, a in (('on', 1), ('off', -1)):
    if want('switch-' + st):
        stage(1.4, 1.6); o = loft('panel', [ring(8, 8, .1, 0), ring(.05, .05, .02, 0)], paint('p', (.05,)*3), cap=False, smooth=False); o.is_shadow_catcher = True
        steel = paint('steel', (.42, .42, .41), .34, metal=1, grain=.05); nut = paint('nut', (.20, .20, .20), .42, metal=1, grain=.08, seed=3)
        def circ(r, z, n=48, k=0): return [(r * (1 if not k else math.cos(math.pi/6) / math.cos((math.tau*i/n) % (math.pi/3) - math.pi/6)) * math.cos(math.tau*i/n), r * (1 if not k else math.cos(math.pi/6) / math.cos((math.tau*i/n) % (math.pi/3) - math.pi/6)) * math.sin(math.tau*i/n), z) for i in range(n)]
        loft('washer', [circ(.21, 0), circ(.21, .015), circ(.2, .02)], steel); loft('nut', [circ(.18, .02, k=1), circ(.18, .075, k=1), circ(.17, .085, k=1)], nut)
        loft('collar', [circ(.115, .08), circ(.115, .17), circ(.105, .18), circ(.075, .18), circ(.065, .14)], steel)
        bat = loft('bat', [circ(r, z, 32) for r, z in ((.034, -.02), (.036, .06), (.044, .22), (.056, .38), (.060, .43), (.056, .465), (.040, .49), (.015, .50))], steel); bat.location = (0, 0, .12); bat.rotation_euler = (-a * math.radians(34), 0, 0); shot('switch-' + st)
# Screw: black, with a cross that many screwdrivers have rubbed bright
if want('screw'):
    stage(.32, .32); o = loft('panel', [ring(8, 8, .1, 0), ring(.05, .05, .02, 0)], paint('p', (.05,)*3), cap=False, smooth=False); o.is_shadow_catcher = True
    def c2(r, z, n=48): return [(r*math.cos(math.tau*i/n), r*math.sin(math.tau*i/n), z) for i in range(n)]
    h = loft('head', [c2(.10, 0), c2(.10, .018), c2(.088, .035), c2(.05, .046), c2(.01, .049)], paint('h', (.05, .05, .05), .42, wear=1, bare=(.5, .5, .48), seed=6, metal=.6))
    for r in (0, 90):
        x = loft('x', [ring(.115, .024, .004, .02), ring(.115, .024, .004, .0502)], paint('x', (.004,)*3, .9, grain=0)); x.rotation_euler = (0, 0, math.radians(r + 24))
    shot('screw')
# A piece of panel: thick plate, worn along its edge
if want('plate'):
    stage(4.4, 3.4); o = loft('panel', [ring(12, 12, .1, -.12), ring(.1, .1, .05, -.12)], paint('p', (.05,)*3), cap=False, smooth=False); o.is_shadow_catcher = True
    block('plate', 4, 3, .07, -.12, .10, .03, paint('plate', (.026, .028, .027), .60, wear=.75, seed=7, grain=.12), round_=.012); shot('plate')

# Guards that flip up. The hinge is at the top; open covers lean back past upright, so their inside shows
def catcher():
    o = loft('panel', [ring(12, 12, .1, 0), ring(.05, .05, .02, 0)], paint('p', (.05,)*3), cap=False, smooth=False); o.is_shadow_catcher = True
def rbox(name, w, h, r, z0, z1, mat, x=0, y=0, ch=.01):
    o = block(name, w, h, r, z0, z1, ch, mat, round_=.005); o.location = (x, y, 0); return o
def rod(name, r, l, mat, y, z):
    o = loft(name, [[(k, q * math.cos(math.tau*i/32), q * math.sin(math.tau*i/32)) for i in range(32)] for k, q in ((-l/2, .001), (-l/2, r), (l/2, r), (l/2, .001))], mat); o.location = (0, y, z); return o
def hinge(objs, y, z, a):
    from mathutils import Matrix, Vector
    M = Matrix.Translation((0, y, z)) @ Matrix.Rotation(math.radians(a), 4, 'X') @ Matrix.Translation((0, -y, -z))
    for o in objs: o.matrix_world = M @ Matrix.Translation(o.location) @ o.rotation_euler.to_matrix().to_4x4()
RED = (.36, .012, .010)
def bat(a, y=0):
    steel = paint('steel', (.42, .42, .41), .34, metal=1, grain=.05); nut = paint('nut', (.20, .20, .20), .42, metal=1, grain=.08, seed=3)
    def hexa(i, n): return math.cos(math.pi/6) / math.cos((math.tau*i/n) % (math.pi/3) - math.pi/6)
    def circ(r, z, n=48, k=0): return [(r * (hexa(i, n) if k else 1) * math.cos(math.tau*i/n), r * (hexa(i, n) if k else 1) * math.sin(math.tau*i/n), z) for i in range(n)]
    L = [loft('nut', [circ(.18, .05, k=1), circ(.18, .105, k=1), circ(.17, .115, k=1)], nut), loft('collar', [circ(.115, .08), circ(.115, .18), circ(.105, .19), circ(.075, .19), circ(.065, .15)], steel)]
    for o in L: o.location = (0, y, 0)
    b = loft('bat', [circ(r, z, 32) for r, z in ((.034, -.02), (.036, .06), (.044, .2), (.056, .33), (.060, .37), (.056, .40), (.040, .42), (.015, .43))], steel); b.location = (0, y, .13); b.rotation_euler = (-a * math.radians(30), 0, 0)
def smooth(p, k):
    """Rounds the corners of a side view: each point (y, z, radius)"""
    out = []
    for i, (y, z, r) in enumerate(p):
        if not r: out.append((y, z)); continue
        a, b = p[i-1], p[(i+1) % len(p)]
        def to(q):
            d = math.hypot(q[0]-y, q[1]-z); return (y + (q[0]-y)*min(r/d, .48), z + (q[1]-z)*min(r/d, .48))
        s, e = to(a), to(b)
        for j in range(k + 1):
            t = j / k; out.append(((1-t)**2*s[0] + 2*t*(1-t)*y + t*t*e[0], (1-t)**2*s[1] + 2*t*(1-t)*z + t*t*e[1]))
    return out
def prism(name, side, w, mat):
    n = len(side); v = [(x, y, z) for x in (-w/2, w/2) for y, z in side]
    f = [tuple(range(n)), tuple(range(2*n - 1, n - 1, -1))] + [(i, i + n, (i+1) % n + n, (i+1) % n) for i in range(n)]
    m = bpy.data.meshes.new(name); m.from_pydata(v, [], f); m.materials.append(mat)
    import bmesh
    b = bmesh.new(); b.from_mesh(m); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(m); b.free()
    o = bpy.data.objects.new(name, m); S.collection.objects.link(o); return o
def cut(o, tool):
    m = o.modifiers.new('c', 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.solver = 'EXACT'; m.object = tool
    bake(o); bpy.data.objects.remove(tool, do_unlink=True)
def bake(o):
    d = bpy.context.evaluated_depsgraph_get(); m = bpy.data.meshes.new_from_object(o.evaluated_get(d)); o.modifiers.clear(); o.data = m
# Molded like the real ones: a channel with a flat top, straight sides and tight corners. It slopes down to the hinge, with a notch
# between its two arms, and is open under the nose, where a finger lifts it
WIDE = .58
def cover(red):
    side = smooth([(.25, .07, .06), (.25, .27, .07), (-.16, .68, .10), (-.98, .68, .05), (-1.03, .64, .04), (-1.03, .50, .05), (-.90, .47, .06), (-.86, .34, .10), (-.93, .08, .05), (-.62, .08, .06), (-.30, .16, .15), (.02, .07, .10)], 6)
    o = prism('cover', side, WIDE, red)
    # Hollow: only the two sides and the top are left
    cut(o, prism('hollow', [(.60, -.2), (.60, -.13), (-.19, .625), (-1.3, .625), (-1.3, -.2)], WIDE - .11, red))
    notch = loft('notch', [[(.115 * math.cos(math.tau*i/40), .25 + .15 * math.sin(math.tau*i/40), z) for i in range(40)] for z in (-.5, 1.5)], red); notch.data.polygons[-1].flip()
    import bmesh
    b = bmesh.new(); b.from_mesh(notch.data); bmesh.ops.holes_fill(b, edges=b.edges); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(notch.data); b.free(); cut(o, notch)
    # The dimple the mold leaves
    dot = loft('dot', [[(.016 * math.cos(math.tau*i/24), -.90 + .016 * math.sin(math.tau*i/24), z) for i in range(24)] for z in (.655, .8)], red)
    b = bmesh.new(); b.from_mesh(dot.data); bmesh.ops.holes_fill(b, edges=b.edges); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(dot.data); b.free(); cut(o, dot)
    # A little narrower towards the hinge
    for v in o.data.vertices: v.co.x *= 1 - .10 * max(0, min(1, (v.co.y + 1.03) / 1.25))
    m = o.modifiers.new('b', 'BEVEL'); m.width = .022; m.segments = 4; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(40); m.use_clamp_overlap = True
    bake(o)
    for p in o.data.polygons: p.use_smooth = True
    o.data.set_sharp_from_angle(angle=math.radians(30)); return o
for n, open_, a in (('guard-0', 0, -1), ('guard-1', 22, -1), ('guard-2', 50, -1), ('guard-3', 80, -1), ('guard-4', 106, -1), ('guard-5', 122, -1), ('guard-6', 122, 0), ('guard-7', 122, 1)):
    if want(n):
        stage(3, 3.6); catcher(); black = paint('br', (.022, .023, .024), .5, wear=.5, bare=(.12, .12, .115), seed=11, spec=.3)
        # The switch sits at -.38, the hinge at +.18
        rbox('base', .66, 1.32, .04, 0, .045, black, y=-.40); HY, HZ = .16, .17
        for x in (-.31, .31): rbox('ear', .04, .24, .02, .03, .29, black, x=x, y=HY)
        rod('pin', .042, .70, paint('pin', (.3, .3, .29), .42, metal=1, grain=0), HY, HZ)
        bat(a, -.38)
        # Matt, like the keys: a dull sheen, no highlights
        c = cover(paint('red', (.30, .016, .012), .72, wear=.45, bare=(.36, .07, .055), seed=5, grain=.12, spec=.18))
        if open_: hinge([c], HY, HZ, -open_)
        shot(n)
