"""The outfits from the tailor. models.py runs this last and writes outfits.glb.

Each has three parts, named after it: _body, _head and _shin, on the same joints as the bull's own. An empty part is left out.
What is made of `clear` and `bubble` can be seen through.
"""
FONT = next((bpy.data.fonts.load(p) for p in (os.path.join(HERE, "playball.woff2"), os.path.join(HERE, "..", "assets", "fonts", "playball.woff2")) if os.path.exists(p)), None)


def T(x, y, z=0): return Matrix.Translation((x, y, z))
def RZ(a): return Matrix.Rotation(a, 4, "Z")
def RY(a): return Matrix.Rotation(a, 4, "Y")
def RX(a): return Matrix.Rotation(a, 4, "X")


def letters(m, text, M, size, col):
    """Flat writing, printed on."""
    c = bpy.data.curves.new("t", "FONT"); c.body = text; c.font = FONT; c.size = size; c.align_x = "CENTER"; c.resolution_u = 3
    o = bpy.data.objects.new("t", c); bpy.context.collection.objects.link(o); bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o); bpy.data.objects.remove(o, do_unlink=True); bm = bmesh.new(); bm.from_mesh(me); n0 = len(m.v)
    m.bm(bm, col, "matt", (0, 0, 0), (0, 0, 0), False)
    for i in range(n0, len(m.v)): m.v[i] = M @ m.v[i]


# ---------- tailoring ----------
BODY = [((-0.46, 0, 1.0), (0.4, 0, 1.03), 0.43, 0.43), ((-0.3, 0, 0.95), (0.3, 0, 0.95), 0.45, 0.45), ((0.3, 0, 1.12), (0.66, 0, 1.28), 0.38, 0.27), ((-0.1, 0, 1.18), (0.42, 0, 1.3), 0.3, 0.3),
        ((0.36, 0.2, 0.86), (0.36, 0.23, 0.7), 0.22, 0.17), ((0.36, -0.2, 0.86), (0.36, -0.23, 0.7), 0.22, 0.17), ((-0.38, 0.2, 0.9), (-0.38, 0.23, 0.7), 0.26, 0.18), ((-0.38, -0.2, 0.9), (-0.38, -0.23, 0.7), 0.26, 0.18)]
SKIN = {}


def cloth(m, grow, cuts, col, mat="toy", paint=None, trim=None, wide=.02, trimmat=None):
    """His own body, a little larger, cut by planes (point, side that goes away). Its edges get a rolled hem. Returns the points."""
    if grow not in SKIN:
        t = Model("skin", 0, .1); fuse(t, [(p, q, a + grow, b + grow) for p, q, a, b in BODY], "ffffff", smooth=26, faces=3600); SKIN[grow] = (t.v, t.f); del Model.all["skin"]
    v, f = SKIN[grow]
    bm = bmesh.new(); vs = [bm.verts.new(p) for p in v]
    for q in f: bm.faces.new([vs[i] for i in q])
    for co, no in cuts: bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=Vector(no).normalized(), clear_outer=True)
    edges = {e for e in bm.edges if len(e.link_faces) == 1}; loops = []
    while edges:
        e = edges.pop(); a, b = e.verts; loop = [a, b]
        while loop[-1] is not a:
            n = next((x for x in loop[-1].link_edges if x in edges), None)
            if n is None: break
            edges.discard(n); loop.append(n.other_vert(loop[-1]))
        loops.append([w.co.copy() for w in loop])
    pts = [w.co.copy() for w in bm.verts]
    m.bm(bm, col, mat, (0, 0, 0), (0, 0, 0), True, (1, 1, 1), paint)
    for l in loops:
        # A stripe lies flat: it needs no hem.
        if len(l) < 8 or wide < .01: continue
        l = l[:-1] if (l[0] - l[-1]).length < 1e-6 else l; n = len(l)
        for _ in range(3): l = [(l[k - 1] + l[k] * 2 + l[(k + 1) % n]) / 4 for k in range(n)]
        l = l[::3]; m.tube(l + [l[0], l[1]], wide, trim or col, trimmat or mat, 6 if wide < .025 else 8)
    return pts
NECK = Vector((.9, 0, .42)).normalized()
def band(a, b): return [(Vector((.4, 0, 1.12)) + NECK * a, -NECK), (Vector((.4, 0, 1.12)) + NECK * b, NECK)]
def slab(a, b): return [((a, 0, 0), (-1, 0, 0)), ((b, 0, 0), (1, 0, 0))]


def ruffle(m, at, r0, r1, waves, amp, col, tilt=0, n=110, inner=(1, 1), lean=0, mat="matt"):
    """A frill standing out all round the x axis."""
    bm = bmesh.new(); rows = []
    for k in range(6):
        t = k / 5; r = r0 + (r1 - r0) * t; row = []
        for i in range(n):
            a = i / n * TAU; q = r * (1 + .035 * t * math.sin(a * waves * .5 + 1)); e = 1 - t
            row.append(bm.verts.new((amp * t * math.sin(a * waves) + lean * t + tilt * t * math.cos(a), math.sin(a) * q * (1 + (inner[0] - 1) * e), math.cos(a) * q * (1 + (inner[1] - 1) * e))))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for i in range(n): bm.faces.new([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]])
    return m.bm(bm, col, mat, at, (0, 0, 0))


def cape(m, col, lining, trim, x0=.5, x1=-.78, spread=108, mat="toy", trimr=.045, spots=None, up=0):
    """Over his back, from the shoulders to the tail."""
    nu, nv = 12, 40; grids = []
    def at(t, k, off):
        th = math.radians(-spread + 2 * spread * k); x = x0 + (x1 - x0) * t; hump = math.exp(-((x - .4) / .3) ** 2) * .13
        ry, rz = .49 + .07 * t + off, .49 + hump + .03 * t + off + up
        rip = .028 * t * math.sin(th * 8); ry += rip; rz += rip
        y, z = math.sin(th) * ry, 1.0 + math.cos(th) * rz
        return Vector((x - .06 * t * (1 - math.cos(th)) + .10 * (1 - t) * (math.cos(th) - 1) * -1, y, z))
    for off, c in ((0, col), (-.018, lining)):
        bm = bmesh.new(); g = [[bm.verts.new(at(u / nu, v / nv, off)) for v in range(nv + 1)] for u in range(nu + 1)]
        for u in range(nu):
            for v in range(nv): bm.faces.new([g[u][v], g[u][v + 1], g[u + 1][v + 1], g[u + 1][v]])
        m.bm(bm, c, mat, (0, 0, 0), (0, 0, 0))
    edge = [at(u / nu, 0, 0) for u in range(nu + 1)] + [at(1, v / nv, 0) for v in range(1, nv + 1)] + [at(1 - u / nu, 1, 0) for u in range(1, nu + 1)] + [at(0, 1 - v / nv, 0) for v in range(1, nv + 1)]
    m.tube(edge, trimr, trim, "gold" if trim == "e3b64f" else "matt", 8)
    if spots:
        for k in range(0, len(edge), 5): p = edge[k]; m.ball(.022, p + Vector((0, p.y * .06, .03)), spots, "matt", n=6)
    return at


def bow(m, at, size, col, knot, rot=(0, 0, 0), mat="toy"):
    """A bow that faces +x."""
    M = Matrix.Translation(at) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4(); n0 = len(m.v)
    for s in (-1, 1):
        m.lathe([(.0, 0), (.25, .1), (.42, .5), (.48, .85), (.42, 1.0), (.2, .98), (0, .8)], (0, 0, 0), col, mat, (-s * 90, 0, 0), 14, (.55, 1, 1))
    m.ball(.24, (.04, 0, 0), knot, mat, scale=(.9, .8, 1), n=12)
    for i in range(n0, len(m.v)): m.v[i] = M @ (m.v[i] * size)


def hat(m, M, build):
    """Shapes made around the origin, then set on his head."""
    n0 = len(m.v); build()
    for i in range(n0, len(m.v)): m.v[i] = M @ m.v[i]


def bloom(m, at, r, col, mid="ffd05a", rot=(0, 0, 0), n=6):
    M = Matrix.Translation(at) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4(); n0 = len(m.v)
    for k in range(n): a = k / n * TAU; m.ball(r * .5, (0, math.cos(a) * r * .62, math.sin(a) * r * .62), col, scale=(.45, 1, 1), n=10)
    m.ball(r * .36, (r * .16, 0, 0), mid, scale=(.7, 1, 1), n=10)
    for i in range(n0, len(m.v)): m.v[i] = M @ m.v[i]


W, G_, R_, P_ = "fff8ee", "e3b64f", "c8283c", "ff9dbc"
TOP = T(.03, 0, .47)


def outfit(name):
    """Body, head, and one leg from the knee down. Each hangs on the same joint as that part of him."""
    return Model(name + "_body", .45, .3), Model(name + "_head", .4, .25), Model(name + "_shin", .2, .15)


# A. The tea cosy
b, h, s = outfit("cosy")
STR = ("4f9fa8", "fff0dc", "e8707a", "fff0dc")
def cosy():
    n = 60
    prof = [(.355, -.02), (.372, .02), (.372, .08), (.36, .14), (.335, .2), (.3, .26), (.25, .315), (.19, .355), (.11, .385), (0, .4)]
    h.lathe(prof, n=n, wave=lambda a, z: 1 + .022 * math.cos(a * 20), paint=lambda p: STR[int(max(0, p.z + .02) / .07) % 4], mat="matt")
    h.lathe([(.35, -.05), (.395, -.045), (.41, 0), (.395, .045), (.35, .05)], n=n, wave=lambda a, z: 1 + .02 * math.cos(a * 30), col="e8707a", mat="matt")
    r = random.Random(4)
    for k in range(70):
        z = 1 - 2 * (k + .5) / 70; a = k * 2.4; q = math.sqrt(1 - z * z); h.ball(.045, (math.cos(a) * q * .085, math.sin(a) * q * .085, .47 + z * .085), r.choice(("fff0dc", "fff8ee", "f4dcc0")), "matt", n=6)
hat(h, T(-.02, 0, .27) @ RY(math.radians(-24)), cosy)
cloth(b, .055, band(.0, .2), "e8707a", "matt", trim="e8707a", wide=.05, paint=lambda p: "fff0dc" if int((p.x * 1 + p.z * .4) * 16) % 3 == 0 else "e8707a")
b.tube([(.5, -.40, 1.2), (.52, -.49, 1.02), (.54, -.53, .84), (.52, -.54, .68)], .075, "e8707a", "matt", 10, .085)
for k in range(5): b.tube([(.45 + k * .035, -.545, .68), (.44 + k * .04, -.56, .57)], .014, "fff0dc", "matt", 5)

# B. The ballerina
b, h, s = outfit("ballerina"); b.shade = .16
for k, (r1, c, l) in enumerate(((.84, "ffd3e2", -.07), (.92, "ffe6ef", 0), (.82, "ffc6da", .08))): ruffle(b, (-.02, 0, .97), .44, r1, 22 + k * 3, .045, c, lean=l)
cloth(b, .028, slab(-.1, .52) + [(Vector((.4, 0, 1.12)) + NECK * .22, NECK), ((0, 0, .8), (0, 0, -1))], "ff8fb4", "gloss", trim=W, wide=.018, trimmat="matt")
bow(b, (-.24, 0, 1.47), .2, "ff8fb4", "ffd9e6", (0, -90, 0), "gloss")
def tiara():
    pts = [(math.cos(a) * .2, math.sin(a) * .26, 0) for a in (-1.35 + i / 16 * 2.7 for i in range(17))]; h.tube(pts, .018, G_, "gold", 7)
    for i, z in ((2, .08), (5, .12), (8, .19), (11, .12), (14, .08)): p = pts[i]; h.tube([p, (p[0] + .01, p[1], z)], .014, G_, "gold", 6, .008); h.ball(.032 if i == 8 else .022, (p[0] + .012, p[1], z + .02), "ff6f9c" if i == 8 else "e8f6ff", "gloss", n=8)
hat(h, T(.09, 0, .47) @ RY(math.radians(6)), tiara)
s.lathe([(0, -.435), (.105, -.43), (.117, -.4), (.108, -.33), (.09, -.285), (0, -.285)], col="ff8fb4", mat="gloss", n=16)
for q in (0, math.pi): s.tube([(math.cos(q + t * 4.4) * (.1 - t * .002), math.sin(q + t * 4.4) * .098, -.29 + t * .24) for t in (i / 20 for i in range(21))], .013, "ff8fb4", "gloss", 5)

# C. The gentleman
b, h, s = outfit("gentleman")
def topper():
    h.lathe([(0, 0), (.3, .0), (.335, .02), (.34, .04), (.3, .035), (.2, .03), (.195, .12), (.205, .3), (.225, .4), (.215, .42), (0, .425)], n=30, col="2b2733", mat="gloss", scale=(1.08, 1, 1))
    h.lathe([(.2, .035), (.21, .04), (.211, .1), (.2, .105)], n=30, col="8f2640", mat="toy", scale=(1.08, 1, 1))
hat(h, T(.02, .04, .49) @ RX(math.radians(-9)) @ RY(math.radians(-5)), topper)
E = T(.35, -.158, .205) @ RZ(-.24)
def monocle():
    h.tube([(.098, math.cos(a) * .145, math.sin(a) * .165) for a in (i / 24 * TAU for i in range(26))], .016, G_, "gold", 8)
    h.tube([(.112, math.cos(a) * .105, math.sin(a) * .12) for a in (2.0 + i / 8 * .75 for i in range(9))], .009, "ffffff", "glow", 6)
hat(h, E, monocle)
h.tube([(.43, -.33, .17), (.38, -.41, .02), (.27, -.42, -.15), (.13, -.4, -.28)], .009, G_, "gold", 6)
cloth(b, .03, band(.12, .25), W, "toy", trim=W, wide=.024)
bow(b, (.875, 0, .95), .3, "2b2733", "2b2733", (0, 12, 0), "gloss")
s.lathe([(0, -.3), (.105, -.3), (.112, -.27), (.098, -.17), (.1, -.13), (0, -.13)], col=W, n=16)
for k in range(3): s.ball(.014, (.03, -.1 - .003, -.26 + k * .05), "2b2733", "gloss", n=8)

# D. The Sunday bonnet
b, h, s = outfit("bonnet")
def bonnet():
    n = 64
    h.lathe([(0, .2), (.12, .19), (.2, .14), (.23, .06), (.235, 0), (.36, -.02), (.5, -.03), (.505, -.015), (.36, .0), (.24, .02)], n=n, col="f0cf88", mat="matt", wave=lambda a, z: 1 + (.03 * math.sin(a * 6) if z < 0 else 0), scale=(.86, 1, 1))
    h.lathe([(.235, .0), (.25, .01), (.245, .075), (.23, .08)], n=n, col="7fb8d8", mat="gloss", scale=(.88, 1.02, 1))
    for a, r, c in ((-.2, .1, "ff7f9e"), (.35, .085, "fff8ee"), (-.72, .085, "ffb347"), (.85, .075, "ff7f9e"), (-1.2, .07, "fff8ee")): bloom(h, (math.cos(a) * .25, math.sin(a) * .3, .07), r, c, rot=(0, -25, math.degrees(a)))
    for a in (.08, .6, -.47, -.97): h.leaf(.13, .035, (math.cos(a) * .25, math.sin(a) * .29, .03), (0, 10, math.degrees(a)), "5fa364", .2)
hat(h, T(.02, 0, .52) @ RY(math.radians(4)), bonnet)
h.tube([(.02, -.3, .5), (.08, -.4, .28), (.12, -.385, .05), (.16, -.3, -.17), (.16, -.16, -.29)], .022, "7fb8d8", "gloss", 7); h.tube([(.02, .3, .5), (.08, .4, .28), (.12, .385, .05), (.16, .3, -.17), (.16, .16, -.29)], .022, "7fb8d8", "gloss", 7)
for k, c in ((.13, W), (.19, "f3e4ea")): cloth(b, .02, band(k, k + .05), c, "matt", trim=c, wide=.03)
bow(b, (.88, -.02, .93), .3, "7fb8d8", "7fb8d8", (0, 12, 0), "gloss")

# E. The matador
b, h, s = outfit("matador")
def montera():
    h.lathe([(0, .19), (.16, .185), (.21, .15), (.225, .06), (.22, 0), (0, 0)], n=26, col="221c26", mat="matt", scale=(.95, 1, 1))
    for q in (-1, 1): h.ball(.1, (0, q * .235, .07), "221c26", "matt", scale=(1.1, .8, .85), n=14); h.ball(.03, (.09, q * .235, .07), G_, "gold", n=8)
hat(h, T(.03, 0, .48) @ RY(math.radians(4)), montera)
cape(b, "d3263a", "ffce4a", G_, trimr=.024, x0=.44)
cloth(b, .035, slab(.12, .9) + [(Vector((.4, 0, 1.12)) + NECK * .24, NECK), ((0, 0, .78), (0, 0, -1))], "1f4a8c", "toy", trim=G_, wide=.024, trimmat="gold")
for q in (-1, 1): b.ball(.13, (.42, q * .4, 1.24), G_, "gold", scale=(1, .5, .7), n=14)
for q in (-1, 1): b.tube([(.72 , q * .1, 1.0), (.74, q * .16, .9), (.72, q * .2, .8)], .018, G_, "gold", 6)
s.lathe([(0, -.3), (.093, -.3), (.1, -.27), (.094, -.08), (0, -.08)], col="ff9dbc", n=16)

# F. His Majesty
b, h, s = outfit("king")
def crown():
    n = 40; h.lathe([(.2, 0), (.225, 0), (.23, .1), (.205, .1)], n=n, col=G_, mat="gold")
    for k in range(5):
        a = k / 5 * TAU; c, d = math.cos(a), math.sin(a)
        h.tube([(c * .215, d * .215, .09), (c * .245, d * .245, .23)], .055, G_, "gold", 8, .012); h.ball(.034, (c * .247, d * .247, .25), "fff3dc", "gloss", n=10)
        h.ball(.032, (c * .23, d * .23, .05), ("e8304a", "3f8fe0", "3faf6f")[k % 3], "gloss", scale=(1, 1, 1), n=10)
    h.ball(.19, (0, 0, .1), "8f2640", "matt", scale=(1, 1, .75), n=18)
    h.lathe([(.18, -.04), (.25, -.04), (.265, 0), (.25, .035), (.18, .035)], n=n, col=W, mat="matt")
hat(h, T(.03, 0, .5) @ RX(math.radians(-7)), crown)
cape(b, "8f2640", "f3e3d6", W, trimr=.062, spots="2b2733")
cloth(b, .05, band(.02, .2), W, "matt", trim=W, wide=.05)
r = random.Random(3)
for k in range(9): a = math.radians(-120 + k * 30); q = Vector((.4, 0, 1.12)) + NECK * .11; b.ball(.024, q + Vector((-math.cos(a) * .42 * .42, math.sin(a) * .47, math.cos(a) * .42)), "2b2733", "matt", n=8)
b.ball(.06, (.86, -.0, .93), G_, "gold", scale=(.5, 1, 1), n=14); b.ball(.035, (.885, 0, .93), "e8304a", "gloss", n=10)

# G. The auctioneer
b, h, s = outfit("lord"); h.shade = .14
def wig():
    c = ("f4efe6", "e9e2d6", "fffaf2")
    h.ball(.33, (-.02, 0, .0), c[0], "matt", scale=(1, 1.02, .82), n=24)
    for z, r, n in ((.03, .32, 13), (.13, .28, 11), (.21, .2, 8)):
        for k in range(n): a = k / n * TAU; h.tube([(math.cos(a) * r - .02, math.sin(a) * r * 1.03 - math.cos(a) * .0, z - .02), (math.cos(a) * (r + .03) - .02, math.sin(a) * (r + .03) * 1.03, z + .05), (math.cos(a) * r * .86 - .02, math.sin(a) * r * .88, z + .08)], .055, c[k % 3], "matt", 8)
    for q in (-1, 1):
        for k in range(4): h.lathe([(0, -.055), (.05, -.055), (.075, -.03), (.075, .03), (.05, .055), (0, .055)], (-.05 + k * .012, q * (.36 + k * .008), -.12 - k * .125), c[k % 3], "matt", (0, 90, 0), 14)
hat(h, T(-.03, 0, .36) @ RY(math.radians(-14)), wig)
cloth(b, .035, slab(-.62, .9) + [(Vector((.4, 0, 1.12)) + NECK * .22, NECK), ((0, 0, .74), (0, 0, -1))], "2b2733", "toy", trim="8f2640", wide=.022)
for k, (z, w) in enumerate(((1.0, .15), (.92, .13), (.84, .1))): b.ball(w, (.85 - k * .012, 0, z), W, "matt", scale=(.42, 1.05, .5), n=16)

# H. The foreman
b, h, s = outfit("foreman")
def hard():
    h.lathe([(0, .24), (.12, .23), (.22, .175), (.275, .08), (.285, 0), (.27, 0), (0, .05)], n=30, col="ffc21f", mat="gloss", scale=(1.08, 1, 1))
    h.lathe([(.27, 0), (.33, -.012), (.335, .006), (.27, .02)], n=30, col="ffc21f", mat="gloss", scale=(1.2, 1, 1))
    h.tube([(math.cos(a) * .3, 0, math.sin(a) * .245 + .005) for a in (.15 + i / 12 * 2.84 for i in range(13))], .032, "ffd75a", "gloss", 8)
    h.lathe([(0, 0), (.055, 0), (.06, .03), (.045, .05), (0, .05)], (.29, 0, .1), "ffffff", "glow", (0, 72, 0), 14)
hat(h, T(.0, 0, .44) @ RY(math.radians(-6)), hard)
VEST = [(Vector((.4, 0, 1.12)) + NECK * .2, NECK), ((0, 0, .78), (0, 0, -1))]
cloth(b, .035, slab(-.55, .9) + VEST, "ff7a1f", "matt", trim="ffd75a", wide=.02)
for x in (-.36, .06): cloth(b, .047, slab(x, x + .11) + VEST[1:], "f6f8f0", "gloss", trim="f6f8f0", wide=.004); cloth(b, .043, slab(x - .03, x + .14) + VEST[1:], "ffe04a", "matt", trim="ffe04a", wide=.004)
b.box((.02, .2, .13), (.83, -.0, .9), "fff8ee", "toy", (0, 14, 0), .015, 2)
s.lathe([(0, -.44), (.115, -.435), (.125, -.41), (.115, -.34), (.1, -.29), (.105, -.16), (0, -.16)], col="8a5a34", mat="toy", n=16); s.lathe([(0, -.45), (.128, -.45), (.128, -.42), (0, -.42)], col="3a2620", n=16)

# I. Handle with care
b, h, s = outfit("wrap"); b.shade = h.shade = 0
CUT = slab(-.86, .9) + [(Vector((.4, 0, 1.12)) + NECK * .2, NECK), ((0, 0, .72), (0, 0, -1))]
cloth(b, .03, CUT, "d6efff", "clear", trim="f4fbff", wide=.02, trimmat="gloss")
tree = BVHTree.FromPolygons(*SKIN[.03])


def bubble(m, at, out, r):
    """A flat little dome with a bright rim, standing on the film."""
    M = Matrix.Translation(at) @ out.to_track_quat("Z", "Y").to_matrix().to_4x4(); n0 = len(m.v)
    m.lathe([(r * 1.08, 0), (r, r * .32), (r * .62, r * .58), (0, r * .66)], (0, 0, 0), "eef9ff", "bubble", n=9)
    for i in range(n0, len(m.v)): m.v[i] = M @ m.v[i]


for i in range(13):
    x = -.78 + i * .118
    for k in range(-13, 14):
        a = (k + (i % 2) * .5) * .24; d = Vector((0, math.sin(a), math.cos(a))); p, up = tree.ray_cast(Vector((min(x, .62), 0, 1.05 + max(0, x - .3) * .4)) + d * 1.5, -d)[:2]
        if p is None or any((p - Vector(co)).dot(Vector(no).normalized()) > -.03 for co, no in CUT): continue
        bubble(b, p, up if up.dot(d) > 0 else -up, .054)
for x in (-.36, .2): cloth(b, .085, slab(x, x + .1) , "e8a860", "gloss", trim="e8a860", wide=.004)
b.box((.5, .02, .34), (-.03, -.575, 1.08), "fffaf0", "matt", (-6, 0, 0), .01, 1); b.box((.5, .024, .06), (-.03, -.56, 1.222), R_, "matt", (-6, 0, 0), .01, 1)
letters(b, "Fragile!", T(-.03, -.575, 1.08) @ RX(math.radians(-6)) @ T(0, -.012, -.035) @ RX(math.pi / 2), .15, R_)
letters(b, "this way up", T(-.03, -.575, 1.08) @ RX(math.radians(-6)) @ T(0, -.012, -.125) @ RX(math.pi / 2), .075, "4a3a40")
def cap():
    h.ball(.33, (0, 0, 0), "d6efff", "clear", scale=(1, 1.03, .8), n=22)
    for k in range(64):
        z = 1 - (k + .5) / 64 * 1.02; a = k * 2.39996; q = math.sqrt(max(0, 1 - z * z)); d = Vector((math.cos(a) * q, math.sin(a) * q, z)); bubble(h, Vector((d.x * .33, d.y * .34, d.z * .265)), Vector((d.x, d.y, d.z * 1.25)).normalized(), .05)
    h.tube([(math.cos(a) * .345, math.sin(a) * .355, 0) for a in (i / 30 * TAU for i in range(32))], .02, "c89a5c", "matt", 7)
hat(h, T(-.02, 0, .33) @ RY(math.radians(-20)), cap); bow(h, (.26, .0, .5), .13, "c89a5c", "c89a5c", (0, -30, 0), "matt")

# J. The chandelier
b, h, s = outfit("chandelier")
def lights():
    h.lathe([(0, .33), (.03, .32), (.05, .27), (.025, .22), (.03, .12), (.07, .07), (.05, 0), (0, 0)], n=16, col=G_, mat="gold")
    for k in range(6):
        a = k / 6 * TAU + .26; c, d = math.cos(a), math.sin(a)
        h.tube([(c * .04, d * .04, .08), (c * .16, d * .16, .02), (c * .28, d * .28, .05), (c * .32, d * .32, .14)], .016, G_, "gold", 7)
        h.lathe([(0, 0), (.05, .01), (.055, .03), (0, .03)], (c * .32, d * .32, .13), G_, "gold", n=12); h.lathe([(0, 0), (.024, 0), (.024, .11), (0, .11)], (c * .32, d * .32, .16), W, n=10)
        h.ball(.026, (c * .32, d * .32, .305), "ffc54a", "glow", scale=(.8, .8, 1.5), n=10)
        for j, (r, z) in enumerate(((.32, .07), (.22, -.035))): h.ball(.03, (c * r, d * r, z), "e6f6ff", "gloss", scale=(.75, .75, 1.35), n=8)
        e = a + TAU / 6
        for t in (.2, .4, .6, .8): x, y = c * (1 - t) + math.cos(e) * t, d * (1 - t) + math.sin(e) * t; h.ball(.017, (x * .32, y * .32, .13 - math.sin(t * math.pi) * .07), "e6f6ff", "gloss", n=6)
hat(h, T(.02, 0, .5), lights)
cloth(b, .025, band(.12, .2), G_, "gold", trim=G_, wide=.016)
for k in range(-6, 7): a = math.radians(k * 17 + 180); q = Vector((.4, 0, 1.12)) + NECK * .2; b.ball(.036, q + Vector((-math.cos(a) * .43 * .42, math.sin(a) * .46, math.cos(a) * .43 - .05)), "e6f6ff", "gloss", scale=(.8, .8, 1.5), n=8)
for x0, x1 in ((.1, .13), (-.42, -.39)):
    cloth(b, .022, slab(x0, x1), G_, "gold", trim=G_, wide=.012)
    for k in range(-4, 5): a = math.radians(k * 21); b.ball(.032, ((x0 + x1) / 2, math.sin(a) * .5, 1.0 + math.cos(a) * (.52 if x0 > 0 else .47) - .03), "e6f6ff", "gloss", scale=(.8, .8, 1.5), n=8)

# K. The bumblebee
b, h, s = outfit("bee")
BEE = [(Vector((.4, 0, 1.12)) + NECK * .16, NECK), ((0, 0, .74), (0, 0, -1))]
cloth(b, .033, slab(-.95, .9) + BEE, "ffc928", "matt", trim="33262c", wide=.018)
for x in (-.82, -.5, -.18, .14): cloth(b, .043, slab(x, x + .15) + BEE[1:], "33262c", "matt", trim="33262c", wide=.004)
for q in (-1, 1):
    for x, r, z, a in ((.12, .3, 1.72, 28), (-.2, .23, 1.6, 40)): b.ball(r, (x, q * .3, z), "f4fbff", "clear", scale=(.62, .1, 1.05), rot=(-q * a, -24, 0), n=20); b.tube([(x + .02, q * .16, 1.42), (x, q * .24, z - r * .55)], .014, "ffffff", "toy", 6)
def feel():
    h.tube([(.09 * math.cos(a) * 3, math.sin(a) * .31, math.cos(a) * .0 + .0) for a in (-1.5 + i / 14 * 3.0 for i in range(15))], .024, "33262c", "matt", 7)
    for q in (-1, 1): h.tube([(.2, q * .1, .0), (.2, q * .13, .16), (.24, q * .17, .3), (.32, q * .2, .37)], .017, "33262c", "matt", 7); h.ball(.062, (.34, q * .205, .385), "ffc928", "matt", n=14)
hat(h, T(.0, 0, .46), feel)
s.lathe([(0, -.3), (.093, -.3), (.1, -.27), (.094, -.06), (0, -.06)], paint=lambda p: "33262c" if int(-p.z / .06) % 2 else "ffc928", mat="matt", n=16)

# L. Bath day
b, h, s = outfit("bath")
n0 = len(b.v)
b.lathe([(.43 + .17 * (1 - math.cos(a)), .17 * math.sin(a)) for a in (i / 14 * TAU for i in range(15))], n=40, col="ffd23a", mat="gloss")
for i in range(n0, len(b.v)): p = b.v[i]; b.v[i] = T(-.04, 0, .97) @ RY(math.radians(90)) @ p
b.ball(.2, (.12, -.0, 1.92), "ffd23a", "gloss", n=22); b.ball(.17, (.02, 0, 1.68), "ffd23a", "gloss", scale=(1, .9, 1), n=20); b.ball(.1, (.31, 0, 1.88), "ff8a2a", "gloss", scale=(1, 1, .45), n=14)
for q in (-1, 1): b.ball(.034, (.27, q * .1, 1.99), "20140f", "gloss", n=10); b.ball(.011, (.297, q * .098, 2.003), "ffffff", "glow", n=6)
def shower():
    r = random.Random(5); n = 72
    h.lathe([(.35, 0), (.375, .03), (.4, .1), (.385, .19), (.32, .28), (.2, .34), (.08, .36), (0, .362)], n=n, col="9fd8ee", mat="gloss", wave=lambda a, z: 1 + (.02 * math.sin(a * 18) if z < .2 else .01 * math.sin(a * 9)))
    h.lathe([(.34, -.02), (.42, -.045), (.43, -.03), (.355, .02)], n=n, col="d9f1fa", mat="gloss", wave=lambda a, z: 1 + (.03 * math.sin(a * 24) if z < 0 else 0))
    for k in range(26):
        z = .18 + .8 * k / 26; a = k * 2.4; q = math.sqrt(1 - z * z * .95); h.ball(.034, (math.cos(a) * q * .398, math.sin(a) * q * .398, .06 + z * .29), "ffffff", "gloss", scale=(1, 1, .6), n=8)
hat(h, T(-.03, 0, .3) @ RY(math.radians(-22)), shower)
r = random.Random(8)
for x, y, z, q in ((.3, -.33, 1.42, .1), (.22, -.38, 1.33, .08), (.37, -.4, 1.32, .07), (-.5, -.3, 1.32, .1), (-.58, -.36, 1.22, .08), (-.42, -.4, 1.22, .06), (-.55, .1, 1.42, .1), (.3, .2, 1.55, .09)): b.ball(q, (x, y, z), "ffffff", "gloss", n=14)
s.lathe([(0, -.435), (.115, -.43), (.122, -.405), (.11, -.35), (.1, -.33), (0, -.33)], col="9fd8ee", mat="gloss", n=16)

# ---------- the astronaut ----------
b, h, s = outfit("astronaut")
SUIT = [(Vector((.4, 0, 1.12)) + NECK * .2, NECK), ((0, 0, .72), (0, 0, -1))]
cloth(b, .06, slab(-.95, .9) + SUIT, "f4f6fa", "toy", trim="c9d0da", wide=.03)
for x in (-.52, .06): cloth(b, .072, slab(x, x + .07) + SUIT[1:], "ff7a2f", "matt", trim="ff7a2f", wide=.004)
cloth(b, .07, band(.12, .24), "b9c2ce", "gloss", trim="8e99a8", wide=.035)
b.box((.46, .62, .34), (-.2, 0, 1.62), "e6eaf0", "toy", edge=.07); b.box((.3, .4, .06), (-.2, 0, 1.8), "9aa6b4", "toy", edge=.02)
for q in (-1, 1): b.lathe([(0, -.2), (.09, -.2), (.1, -.16), (.1, .16), (.07, .21), (0, .22)], (-.22, q * .4, 1.6), "ff7a2f", "gloss", n=14); b.tube([(.02, q * .2, 1.66), (.2, q * .3, 1.62), (.4, q * .3, 1.5)], .025, "8e99a8", "toy", 7)
b.box((.05, .3, .19), (.9, 0, .92), "dfe4ea", "toy", (0, 12, 0), .02, 2)
for k, c in enumerate(("e8304a", "ffd23a", "3faf6f")): b.ball(.026, (.928, -.08 + k * .08, .95), c, "glow", n=8)
h.ball(.64, (.17, 0, .1), "e8f6ff", "clear", scale=(1, .92, .96), n=30)
h.tube([(.3 + math.cos(a) * .6, math.sin(a) * .02, .12 + math.sin(a) * .55) for a in (1.95 + i / 10 * .5 for i in range(11))], .012, "ffffff", "glow", 6)
h.lathe([(.4, -.03), (.47, -.03), (.48, 0), (.47, .035), (.4, .035)], (-.04, 0, -.3), "b9c2ce", "gloss", (0, -22, 0), 30)
h.tube([(-.1, .3, .62), (-.12, .33, .92)], .012, "8e99a8", "gold", 6); h.ball(.045, (-.12, .33, .95), "e8304a", "glow", n=10)
s.lathe([(0, -.44), (.125, -.435), (.135, -.4), (.125, -.32), (.115, -.26), (.12, -.1), (0, -.1)], col="f4f6fa", n=16); s.lathe([(0, -.45), (.137, -.45), (.137, -.415), (0, -.415)], col="8e99a8", n=16); s.lathe([(.118, -.27), (.132, -.255), (.13, -.215), (.116, -.2)], col="ff7a2f", mat="matt", n=16)

# ---------- the pirate ----------
b, h, s = outfit("pirate")
SHIRT = [(Vector((.4, 0, 1.12)) + NECK * .2, NECK), ((0, 0, .74), (0, 0, -1))]
cloth(b, .033, slab(-.3, .9) + SHIRT, "fff4e2", "matt", trim="fff4e2", wide=.018)
for x in (-.12, .1, .32): cloth(b, .041, slab(x, x + .1) + SHIRT, "d3303e", "matt", trim="d3303e", wide=.004)
cloth(b, .05, slab(-.4, -.28), "4a2c1c", "toy", trim="4a2c1c", wide=.012); b.box((.17, .035, .15), (-.34, -.535, 1.02), G_, "gold", (0, 0, 0), .02, 2); b.box((.09, .04, .07), (-.34, -.54, 1.02), "4a2c1c", "toy", edge=.01, seg=1)
def tricorn():
    n = 60; k3 = lambda a: math.cos(a * 3)
    h.lathe([(0, .2), (.12, .19), (.19, .13), (.215, .03), (.215, 0)], n=30, col="2b2430", mat="matt")
    bm = bmesh.new(); inn = [bm.verts.new((math.cos(i / n * TAU) * .2, math.sin(i / n * TAU) * .2, .01)) for i in range(n)]; mid = [bm.verts.new((math.cos(a) * (.33 + .05 * k3(a)), math.sin(a) * (.35 + .05 * k3(a)), .05 - .03 * k3(a))) for a in (i / n * TAU for i in range(n))]; out = [bm.verts.new((math.cos(a) * (.33 + .16 * k3(a)), math.sin(a) * (.35 + .16 * k3(a)), .17 - .13 * k3(a))) for a in (i / n * TAU for i in range(n))]
    rim = [v.co.copy() for v in out]
    for p, q in ((inn, mid), (mid, out)):
        for i in range(n): bm.faces.new([p[i], p[(i + 1) % n], q[(i + 1) % n], q[i]])
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=.015); h.bm(bm, "2b2430", "matt", (0, 0, 0), (0, 0, 0)); h.tube(rim + rim[:2], .017, G_, "gold", 7)
hat(h, T(.02, 0, .5) @ RZ(math.pi) @ RY(math.radians(-4)), tricorn)
h.ball(.075, (.34, 0, .67), W, "matt", scale=(.5, 1, .95), n=14); h.box((.05, .08, .05), (.345, 0, .605), W, "matt", edge=.012, seg=1)
for q in (-1, 1): h.ball(.02, (.375, q * .03, .675), "2b2430", "matt", n=8); h.tube([(.33, q * .12, .6), (.33, -q * .12, .73)], .014, W, "matt", 6)
hat(h, E, lambda: h.ball(.16, (.05, 0, .0), "221c26", "matt", scale=(.62, .98, 1.12), n=18))
h.tube([(.42, -.2, .33), (.3, -.02, .42), (.05, .3, .32), (-.2, .28, .12)], .016, "221c26", "matt", 6); h.tube([(.4, -.3, .2), (.2, -.39, .13), (-.05, -.35, .05), (-.24, -.12, 0)], .016, "221c26", "matt", 6)
# the parrot
n0 = len(b.v)
b.ball(.13, (0, 0, .16), "3fae5a", "toy", scale=(1, .9, 1.35), rot=(0, 18, 0), n=16); b.ball(.1, (.06, 0, .35), "3fae5a", "toy", n=14); b.ball(.07, (.125, 0, .34), "ffd23a", "toy", scale=(.7, .9, 1), n=12); b.lathe([(0, .09), (.03, .06), (.045, 0), (0, -.01)], (.17, 0, .335), "3a2e36", "gloss", (0, 125, 0), 10)
for q in (-1, 1): b.ball(.02, (.12, q * .065, .385), "ffffff", "gloss", n=8); b.ball(.011, (.133, q * .073, .387), "20140f", "gloss", n=6); b.ball(.1, (-.03, q * .105, .16), "2f7fd0", "toy", scale=(1.1, .3, 1.3), rot=(0, 30, 0), n=12)
for q, c in ((-1, "e8304a"), (0, "2f7fd0"), (1, "ffd23a")): b.leaf(.3, .035, (-.08, q * .03, .06), (0, 40, 180 + q * 9), c, .1)
for i in range(n0, len(b.v)): b.v[i] = T(-.42, -.1, 1.42) @ RZ(math.radians(-25)) @ b.v[i]

# ---------- the superhero ----------
b, h, s = outfit("hero")
TOPS = [(Vector((.4, 0, 1.12)) + NECK * .2, NECK), ((0, 0, .72), (0, 0, -1))]
cloth(b, .03, slab(-.95, .9) + TOPS, "2459c4", "gloss", trim="2459c4", wide=.014)
cloth(b, .042, slab(-.95, -.3) + TOPS[1:], "d8283c", "gloss", trim="d8283c", wide=.012); cloth(b, .055, slab(-.32, -.23), "ffcf33", "toy", trim="ffcf33", wide=.014)
cape(b, "e03145", "a81d30", "e03145", x0=.46, x1=-.86, spread=74, trimr=.02, up=.05)
n0 = len(b.v); star = [(math.sin(k / 10 * TAU) * (.125 if k % 2 == 0 else .055), math.cos(k / 10 * TAU) * (.125 if k % 2 == 0 else .055)) for k in range(10)]
bm = bmesh.new(); front = [bm.verts.new((.02, y, z)) for y, z in star]; tip = bm.verts.new((.045, 0, 0))
for k in range(10): bm.faces.new([front[k], front[(k + 1) % 10], tip])
b.lathe([(0, 0), (.17, 0), (.175, .012), (.16, .022), (0, .022)], (0, 0, 0), "ffcf33", "toy", (0, 90, 0), 26); b.bm(bm, "d8283c", "toy", (0, 0, 0), (0, 0, 0), False)
for i in range(n0, len(b.v)): b.v[i] = T(.885, 0, .96) @ RY(math.radians(14)) @ b.v[i]
for q in (-1, 1):
    hat(h, T(.35, -q * .158, .205) @ RZ(-q * .24), lambda: h.tube([(.03 + .03 * abs(math.cos(a)), math.cos(a) * .158, math.sin(a) * .178) for a in (i / 24 * TAU for i in range(26))], .034, "d8283c", "gloss", 8))
    h.tube([(.36, q * .3, .2), (.24, q * .39, .21), (.05, q * .37, .2)], .036, "d8283c", "gloss", 7, .01)
s.lathe([(0, -.435), (.112, -.43), (.12, -.4), (.108, -.33), (.1, -.27), (.112, -.12), (.118, -.1), (0, -.1)], col="d8283c", mat="gloss", n=16); s.lathe([(.112, -.13), (.125, -.12), (.125, -.095), (.112, -.085)], col="ffcf33", n=16)

# A part with nothing in it is not a model.
for k in [k for k, m in Model.all.items() if not m.v]: del Model.all[k]
