"""The street: shopfronts, street furniture, passersby and damage. models.py runs this after its own models and writes street.glb.

Fronts stand on the ground at y 0 and face -y, towards the street. Their widths are in src/street.ts as well.
What is made of `pane` is glass by day and lit in the evening.
"""
CREAM, WINE, SLATE = "fbeeda", "8f2640", "5b6478"
rnd = random.Random(7)


def prism(m, pts, y0, y1, col, mat="toy", smooth=False):
    """A flat outline in x and z, given depth along y."""
    bm = bmesh.new()
    a = [bm.verts.new((x, y0, z)) for x, z in pts]; b = [bm.verts.new((x, y1, z)) for x, z in pts]
    bm.faces.new(a); bm.faces.new(b)
    for i in range(len(a)): j = (i + 1) % len(a); bm.faces.new([a[i], a[j], b[j], b[i]])
    return m.bm(bm, col, mat, (0, 0, 0), (0, 0, 0), smooth)


# ---------- parts of a front. The street is towards -y ----------
def pane(m, x, z, w, h, frame=CREAM, arch=False, y=0):
    col, mat = "7fa3bd", "pane"
    if arch:
        ring = lambda q: [(x - w / 2 - q, z - h / 2 - q), (x + w / 2 + q, z - h / 2 - q)] + [(x + math.cos(i / 14 * math.pi) * (w / 2 + q), z + h / 2 - w / 2 + math.sin(i / 14 * math.pi) * (w / 2 + q)) for i in range(15)]
        prism(m, ring(.1), y - .07, y, frame); prism(m, ring(0), y - .085, y, col, mat)
    else:
        m.box((w + .2, .09, h + .2), (x, y - .03, z), frame, "toy", edge=.02, seg=1); m.box((w, .03, h), (x, y - .075, z), col, mat, edge=0)
    m.box((.05, .05, h), (x, y - .09, z), frame, "toy", edge=.01, seg=1); m.box((w, .05, .05), (x, y - .09, z), frame, "toy", edge=.01, seg=1)
    m.box((w + .34, .2, .09), (x, y - .08, z - h / 2 - .12), frame, "toy", edge=.02, seg=1)


# His outline, as he leaves it in a door: head on, so that each wing keeps one horn, one ear and one leg.
HALF = [(.2, .1), (.6, .1), (.62, .5), (.8, .78), (.86, 1.1), (.76, 1.4), (.6, 1.54), (.94, 1.5), (1.06, 1.64), (.9, 1.8), (.58, 1.82), (.54, 1.98), (.86, 2.04), (1.06, 2.26), (1.0, 2.68), (.84, 2.42), (.64, 2.3), (.4, 2.28), (.2, 2.34)]
HOLE = [(x, z) for x, z in HALF] + [(-x, z) for x, z in HALF[::-1]] + [(-.18, .5), (.18, .5)]
# Softer corners.
HOLE = [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for a, b in zip(HOLE, HOLE[1:] + HOLE[:1]) for t in (.22, .78)]


def offset(pts, by):
    """The outline, grown by the same width all round."""
    n = len(pts); way = 1 if sum(pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1] for i in range(n)) > 0 else -1; out = []
    for i in range(n):
        p, q, r = (Vector(pts[(i + d) % n]) for d in (-1, 0, 1)); a, b = (q - p).normalized(), (r - q).normalized()
        na, nb = Vector((a.y, -a.x)) * way, Vector((b.y, -b.x)) * way; mid = (na + nb).normalized()
        out.append(tuple(q + mid * by / max(.55, mid.dot(na))))
    return out


def solid(name, v, f):
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.materials.append(bpy.data.materials["matt"]); me.materials.append(bpy.data.materials["toy"])
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob


def carve(ob, by, how):
    """One solid without another, or only what is inside both. Returns corners and faces."""
    mod = ob.modifiers.new("carve", "BOOLEAN"); mod.operation, mod.solver, mod.object = how, "EXACT", by
    bpy.context.view_layer.update(); ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = ev.to_mesh()
    got = [tuple(v.co) for v in me.vertices], [list(p.vertices) for p in me.polygons]
    ev.to_mesh_clear(); ob.modifiers.clear(); return got


def prism_of(pts, y0, y1):
    n = len(pts); bm = bmesh.new(); vs = [[bm.verts.new((x, y, z)) for x, z in pts] for y in (y0, y1)]
    bm.faces.new(vs[0]); bm.faces.new(vs[1])
    for i in range(n): k = (i + 1) % n; bm.faces.new([vs[0][i], vs[0][k], vs[1][k], vs[1][i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.verts.index_update()
    got = [tuple(v.co) for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces]; bm.free(); return got


class Holed(Model):
    """A model with a hole of this outline through every shape in it."""
    def __init__(self, name, shade, reach, pts):
        super().__init__(name, shade, reach); self.knife = solid("knife", *prism_of(pts, -.5, .5))

    def bm(self, bm, col, mat, at, rot, smooth=True, scale=(1, 1, 1), paint=None):
        t = Model("carved", 0, .2); t.bm(bm, col, mat, at, rot, smooth, scale, paint); del Model.all["carved"]
        ob = solid("part", t.v, t.f); v, f = carve(ob, self.knife, "DIFFERENCE"); bpy.data.objects.remove(ob, do_unlink=True)
        n = len(self.v); self.v += [Vector(p) for p in v]; self.c += [lin(col)] * len(v)
        for q in f: self.f.append([n + i for i in q]); self.m.append(MATS.index(mat)); self.s.append(smooth)
        return self


def wing(m, name, w, h, col, glass, whole=True):
    """What a leaf is made of. Its handle is gone once he has been through."""
    if name == "store":
        for k in range(5): m.box((.31, .09, 2.8), (.175 + k * .325, 0, 1.42), mix(col, "ffffff", .1) if k % 2 else col, "matt", edge=.012, seg=1)
        for y in (-1, 1):
            for z in (.5, 2.3): m.box((1.58, .05, .16), (.82, y * .06, z), mix(col, "000000", .3), "matt", edge=.01, seg=1)
            m.box((1.8, .04, .15), (.82, y * .05, 1.4), mix(col, "000000", .3), "matt", (0, y * 48, 0), edge=.01, seg=1)
            if whole: m.box((.08, .09, .5), (1.48, y * .08, 1.45), GILT, "gold", edge=.02, seg=1)
        return
    m.box((w, .1, h), (w / 2, 0, h / 2 + .02), col, "toy", edge=.025, seg=2)
    for q in (-1, 1):
        if glass: m.box((w - .23, .03, h * .46), (w / 2, q * .05, h * .67), *(("86aac2", "pane") if whole else ("4d6478", "gloss")), edge=0)  # Dark glass, so that the light comes through the hole.
        m.box((w - .23, .03, h * .24), (w / 2, q * .055, h * .22), mix(col, "000000", .18), "toy", edge=.02, seg=1)
        if whole: m.ball(.045, (w - .075, q * .09, h * .45), GILT, "gold", n=10)


def leaf(name, wide, h, col, glass=True):
    """One wing of a door, hinged at the origin and reaching along +x. The same on both sides, so the game turns it round for the other wing.
    leaf3 is what three stars leave of it: a hole in his shape goes through both wings, half of him in each."""
    w = wide / 2 - .015; wing(Model("leaf_" + name, 0, .2), name, w, h, col, glass)
    if name == "tailor": return
    x0, x1, z0, z1 = (f(p[i] for p in HOLE) for i in (0, 1) for f in (min, max)); k = min((wide - .25) / (x1 - x0), (h - .35) / (z1 - z0)); kz = min(k * 1.15, (h - .35) / (z1 - z0))
    him = [((x - (x0 + x1) / 2) * k, .17 + (z - z0) * kz) for x, z in HOLE]
    for part, q in (("l", 1), ("r", -1)):
        # Seen from the hinge. The right wing is turned round, so there he is mirrored.
        pts = [(wide / 2 + q * x, z) for x, z in him]; deep = .095 if name == "store" else .078
        m = Holed("leaf3_%s_%s" % (name, part), 0, .2, offset(pts, .015)); wing(m, name, w, h, col, glass, False)
        bpy.data.objects.remove(m.knife, do_unlink=True)
        # A rim of pale broken wood, cut off where the wing ends.
        ring, n = [], len(pts)
        for o in (pts, offset(pts, .055)):
            for y in (-deep, deep): ring += [(x, y, z) for x, z in o]
        sides = []
        for i in range(n):
            j = (i + 1) % n
            for a, b in ((0, 1), (1, 3), (3, 2), (2, 0)): sides.append([a * n + i, a * n + j, b * n + j, b * n + i])
        bm = bmesh.new(); vs = [bm.verts.new(p) for p in ring]
        for f in sides: bm.faces.new([vs[i] for i in f])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.verts.index_update(); sides = [[v.index for v in f.verts] for f in bm.faces]; bm.free()
        ob, room = solid("rim", ring, sides), solid("wing", *prism_of([(.01, .03), (w, .03), (w, h), (.01, h)], -.3, .3)); v, f = carve(ob, room, "INTERSECT")
        for o in (ob, room): bpy.data.objects.remove(o, do_unlink=True)
        at = len(m.v); m.v += [Vector(p) for p in v]; m.c += [lin("ffe9c4")] * len(v)
        for g in f: m.f.append([at + i for i in g]); m.m.append(MATS.index("matt")); m.s.append(False)


def inside(m, x, wide, h, z=0, deep=2.3, more=.42):
    """What is seen through an open door: a small room with a lit wall and china on shelves."""
    w = wide + 2 * more; dark, floor = "8a6248", "6b4630"
    def quad(pts, cols, mat="matt"):
        bm = bmesh.new(); vs = [bm.verts.new(p) for p in pts]; bm.faces.new(vs); n = len(m.c); m.bm(bm, "ffffff", mat, (0, 0, 0), (0, 0, 0), False)
        for k, c in enumerate(cols): m.c[n + k] = lin(c)
        # Only ever seen from the street, so it has to face that way.
        f = m.f[-1]; a, b, c = (m.v[f[k]] for k in range(3)); mid = sum((Vector(p) for p in pts), Vector()) / 4
        if (b - a).cross(c - a).dot(Vector((x, -3, z + h / 2)) - mid) < 0: m.f[-1] = f[::-1]
    l, r, y0, y1, top = x - w / 2, x + w / 2, .02, deep, z + h + .12
    quad([(l, y0, z), (r, y0, z), (r, y1, z), (l, y1, z)], [floor, floor, "a87a52", "a87a52"])
    for e in (l, r): quad([(e, y0, z), (e, y1, z), (e, y1, top), (e, y0, top)], ["b98a5c", "e6c48e", "e6c48e", "b98a5c"], "pane")
    quad([(l, y0, top), (r, y0, top), (r, y1, top), (l, y1, top)], [dark, dark, "b58a66", "b58a66"])
    quad([(l, y1, z), (r, y1, z), (r, y1, top), (l, y1, top)], ["f0d2a0"] * 4, "pane")
    r_ = random.Random(int(abs(x) * 10 + wide * 100))
    for k in range(3):
        m.box((w, .3, .05), (x, deep - .17, z + .55 + k * h * .27), "7a4a2a", "matt", edge=.01, seg=1)
        for j in range(5): m.lathe([(0, 0), (.09, .02), (.13, .13), (.07, .24), (.09, .29), (0, .29)], (l + .25 + j * (w - .5) / 4, deep - .19, z + .58 + k * h * .27), r_.choice(("ffffff", "e8707a", "4a8be0", "ffd05a", "58b99a")), "gloss", n=9)
    # On the side walls too: from the street he is mostly seen at an angle.
    for e, q in ((l, 1), (r, -1)):
        for k in range(3 if more > .3 else 0):
            up = z + .55 + k * h * .27; m.box((.24, deep - .75, .05), (e + q * .12, deep / 2 + .1, up), "7a4a2a", "matt", edge=0)
            for j in range(3): m.lathe([(0, 0), (.09, .02), (.13, .13), (.07, .24), (.09, .29), (0, .29)], (e + q * .13, .65 + j * .5, up + .03), r_.choice(("ffffff", "e8707a", "4a8be0", "ffd05a", "58b99a")), "gloss", n=7)


def door(m, x, col, w=1.5, h=2.5, y=0, glass=True, name=None, z=0):
    """A frame round the way in. The bull has to fit through."""
    for q in (-1, 1): m.box((.16, .14, h + .16), (x + q * (w / 2 + .07), y - .05, h / 2 + .08), CREAM, "toy", edge=.03, seg=2)
    m.box((w + .3, .14, .15), (x, y - .05, h + .09), CREAM, "toy", edge=.03, seg=2)
    leaf(name, w, h - z, col, glass); inside(m, x, w, h - z, z, more=roomy(x, w, W[name]))


def bay(m, x, w, col, h=1.55, z=.75, deep=.62):
    """A shop window to look into. Returns where its shelves are."""
    m.box((w + .16, deep + .1, z), (x, -deep / 2, z / 2), col, "toy", edge=.03, seg=2)
    for k in range(3): m.box((w / 3 - .12, .03, z * .55), (x + (k - 1) * w / 3, -deep - .055, z / 2), mix(col, "000000", .2), "toy", edge=.02, seg=1)
    m.box((w, .04, h), (x, -.03, z + h / 2), "f3dcb4", "pane", edge=0)
    for q in (-1, 1): m.box((.09, .09, h), (x + q * w / 2, -deep, z + h / 2), col, "toy", edge=.02, seg=1)
    m.box((.05, .05, h), (x, -deep, z + h / 2), col, "toy", edge=.01, seg=1); m.box((w, .05, .05), (x, -deep, z + h * .72), col, "toy", edge=.01, seg=1)
    m.box((w, .3, .045), (x, -.2, z + h * .5), "a8703f", "toy", edge=.01, seg=1)
    m.box((w + .2, deep + .16, .14), (x, -deep / 2, z + h + .06), col, "toy", edge=.03, seg=2)


def fascia(m, w, z, col, y=-.1, h=.62):
    m.box((w, .26, h), (0, y, z), col, "toy", edge=.03, seg=2)
    for q in (-1, 1): m.box((w + .12, .36, .1), (0, y - .03, z + q * h / 2), CREAM, "toy", edge=.03, seg=2)
    m.box((w - .4, .02, .025), (0, y - .135, z + h / 2 - .1), GILT, "gold", edge=0); m.box((w - .4, .02, .025), (0, y - .135, z - h / 2 + .1), GILT, "gold", edge=0)


def awning(m, x, w, z, a, b, deep=1.15):
    n = max(4, round(w / .34))
    for k in range(n):
        c = a if k % 2 else b; cx = x - w / 2 + (k + .5) * w / n
        m.box((w / n, deep, .045), (cx, -.3 - deep / 2 * .93, z - .2), c, "matt", (22, 0, 0), edge=.008, seg=1)
        m.lathe([(0, 0), (w / n / 2, 0), (w / n / 2, .04), (0, .04)], (cx, -.3 - deep * .935, z - .47), c, "matt", (90, 0, 0), 12)


def roomy(x, wide, w=99):
    """How much wider a house is behind its door frame than the door, on each side."""
    return min(.42, w / 2 - .1 - abs(x) - wide / 2)


def body(m, w, h, col, deep=5, hole=None):
    """`hole`: middle, width and height of the way in. Behind a thin front there is room for shelves beside the door."""
    if not hole: return m.box((w, deep, h), (0, deep / 2, h / 2), col, "matt", edge=.04, seg=1)
    x, wide, high = hole
    for y0, y1, more in ((0, .12, 0), (.12, deep, roomy(x, wide, w) + .01)):
        a, b = x - wide / 2 - more, x + wide / 2 + more
        for l, r, z0, z1 in ((-w / 2, a, 0, h), (b, w / 2, 0, h), (a, b, high, h)): m.box((r - l, y1 - y0, z1 - z0), ((l + r) / 2, (y0 + y1) / 2, (z0 + z1) / 2), col, "matt", edge=0)


def cornice(m, w, z, col=CREAM):
    m.box((w + .2, .3, .16), (0, -.06, z), col, "toy", edge=.03, seg=2); m.box((w + .36, .44, .1), (0, -.1, z + .13), col, "toy", edge=.03, seg=2)
    for k in range(int(w / .4)): m.box((.13, .16, .13), (-w / 2 + .25 + k * .4, -.12, z - .14), col, "toy", edge=.02, seg=1)


def mansard(m, w, z, h, col, dormers, deep=5):
    m.box((w + .1, deep, h), (0, deep / 2, z + h / 2), col, "matt", edge=.05, seg=1, taper=.84)
    for x in dormers:
        m.box((1.0, 1.4, 1.15), (x, .62, z + .66), CREAM, "toy", edge=.03, seg=1); pane(m, x, z + .68, .62, .72, y=-.08)
        prism(m, [(x - .66, z + 1.2), (x + .66, z + 1.2), (x, z + 1.62)], -.2, 1.4, col, "matt")


def chimney(m, x, z, col="b0604a"):
    m.box((.7, .6, 1.3), (x, 2, z), col, "matt", edge=.03, seg=1); m.box((.84, .74, .14), (x, 2, z + .66), CREAM, "matt", edge=.03, seg=1)
    for q in (-1, 1): m.lathe([(0, 0), (.13, 0), (.1, .36), (.13, .4), (0, .4)], (x + q * .17, 2, z + .72), "c9714f", "matt", n=12)


# ---------- the six buildings: name, width, build(model), signs(matrix) ----------
W = {}
def tailor():
    w = W["tailor"] = 5.2; m = Model("house_tailor", 0, .6); c = "6a4a86"
    body(m, w, 6.4, "e9d3ea", hole=(1.65, 1.4, 2.35)); fascia(m, w - .1, 2.95, c); bay(m, -.85, 2.9, c); door(m, 1.65, c, 1.4, 2.35, name="tailor"); awning(m, -.85, 3.1, 2.75, "fbeeda", "b48ccf")
    for x in (-1.5, 0, 1.5): pane(m, x, 4.75, .85, 1.5)
    cornice(m, w, 6.3); mansard(m, w, 6.45, 1.9, "6f6485", (-1.2, 1.2)); chimney(m, 2, 8.3)
    # Scissors, two metres long.
    for q in (-1, 1):
        m.tube([(q * .06, -.62, 4.0), (-q * .16, -.62, 3.62)], .05, "dfe5ea", "gloss", 6)
        m.lathe([(.12, -.03), (.175, 0), (.12, .03)], (-q * .24, -.62, 3.46), GILT, "gold", (90, 0, 0), 16)
        m.box((.07, .03, 1.0), (q * .17, -.62, 4.35), "dfe5ea", "gloss", (0, q * 14, 0), edge=.012, seg=1, taper=.2)
    # A dummy in a tutu, and a small top hat.
    x = -1.35
    m.lathe([(0, 0), (.16, 0), (.03, .06), (.03, .42), (.1, .46), (.17, .6), (.13, .78), (.19, .98), (.1, 1.08), (.05, 1.16), (0, 1.17)], (x, -.3, .76), "f0c08a", "toy", n=18)
    m.lathe([(.12, .62), (.42, .54), (.44, .57), (.14, .72)], (x, -.3, .76), "ff9db0", "matt", n=26, wave=lambda a, z: 1 + .09 * math.cos(a * 13))
    m.lathe([(0, 0), (.24, 0), (.24, .03), (.15, .04), (.16, .3), (0, .3)], (-.3, -.36, .78), "2a2430", "toy", n=20); m.lathe([(.158, .05), (.163, .11)], (-.3, -.36, .78), "c23b4a", "toy", n=20)
    for k, col in enumerate(("e8505a", "ffd05a", "58b99a", "4a8be0")): m.lathe([(0, 0), (.08, 0), (.08, .3), (0, .3)], (-.62 + k * .2, -.2, 1.56), col, "matt", n=12)
def front():
    w = W["front"] = 7.4; m = Model("house_front", 0, .6); c = WINE
    body(m, w, 6.8, "f3dfc2", hole=(0, 1.6, 2.55)); fascia(m, w - .1, 3.05, c, h=.72)
    bay(m, -2.3, 2.5, c); bay(m, 2.3, 2.5, c); door(m, 0, c, 1.6, 2.55, name="front")
    for x in (-2.7, -.9, .9, 2.7): pane(m, x, 5.0, .95, 1.65)
    cornice(m, w, 6.7); mansard(m, w, 6.85, 2.0, SLATE, (-2.2, 0, 2.2)); chimney(m, -3, 8.9); chimney(m, 3, 8.9)
def tea():
    w = W["tea"] = 6.2; m = Model("house_tea", 0, .6); c = "3f8f80"
    body(m, w, 5.6, "ffd9d4", hole=(1.7, 1.5, 2.4)); fascia(m, w - .1, 2.95, c); bay(m, -1.35, 3.0, c); door(m, 1.7, c, 1.5, 2.4, name="tea"); awning(m, -1.35, 3.2, 2.75, "ffffff", "ff8fa3")
    for x in (-1.9, 0, 1.9): pane(m, x, 4.3, .95, 1.5, arch=True)
    cornice(m, w, 5.55)
    prism(m, [(-3.2, 5.75), (3.2, 5.75), (2.2, 7.1), (.9, 7.35), (0, 8.2), (-.9, 7.35), (-2.2, 7.1)], -.02, 4.5, "ffd9d4", "matt"); prism(m, [(-3.3, 5.7), (-2.3, 7.15), (-.95, 7.42), (0, 8.32), (.95, 7.42), (2.3, 7.15), (3.3, 5.7), (3.1, 5.7), (2.15, 7.0), (.85, 7.25), (0, 8.05), (-.85, 7.25), (-2.15, 7.0), (-3.1, 5.7)], -.14, .1, CREAM)
    # The cup over the gable.
    m.lathe([(0, 0), (.36, .02), (.4, .06), (.26, .12), (.3, .2), (.62, .5), (.72, .95), (.66, .95), (.55, .5), (.3, .3), (0, .28)], (0, -.75, 6.05), "ffffff", "gloss", n=30); m.lathe([(.7, .82), (.735, .9), (.72, .955)], (0, -.75, 6.05), GILT, "gold", n=30)
    m.lathe([(0, .8), (.66, .8)], (0, -.75, 6.05), "8a4a22", "gloss", n=30)
    m.tube([(.62, -.75, 6.8), (.95, -.75, 6.85), (1.0, -.75, 6.55), (.55, -.75, 6.4)], .06, "ffffff", "gloss", 8)
    m.lathe([(0, 0), (.95, .05), (1.0, .1), (.4, .06), (0, .05)], (0, -.75, 5.98), "ffffff", "gloss", n=30)
def store():
    w = W["store"] = 7.2; m = Model("house_store", 0, .6); c = "2f5d6b"
    for q in (-1, 1):
        for at, y0, y1 in ((1.66, 0, .12), (1.65 + .43, .12, 5)): m.box((w / 2 - at, y1 - y0, 2.85), (q * (w / 2 + at) / 2, (y0 + y1) / 2, 1.425), "b8614a", "matt", edge=0)
    prism(m, [(-w / 2, 2.85), (w / 2, 2.85), (w / 2, 5.4), (0, 8.1), (-w / 2, 5.4)], 0, 5, "b8614a", "matt")
    r = random.Random(3)
    for _ in range(150):
        x, z = round(r.uniform(-3.4, 3.4) / .36) * .36, round(r.uniform(.2, 7.4) / .19) * .19
        if z < 5.4 + 2.7 * (1 - abs(x) / 3.6) - .35 and not (abs(x) < 1.8 and z < 3): m.box((.33, .03, .16), (x, -.005, z), r.choice(("a4513d", "c97560", "cf8069", "9a4a38")), "matt", edge=.01, seg=1)
    for q in (-1, 1): m.box((4.62, .4, .22), (q * 1.85, .05, 6.82), CREAM, "toy", (0, q * 36.87, 0), edge=.03, seg=1)
    for q in (-1, 1): m.box((.11, .16, 3.05), (q * 1.7, -.03, 1.52), CREAM, "toy", edge=.03, seg=1)
    m.box((3.5, .16, .2), (0, -.03, 2.95), CREAM, "toy", edge=.03, seg=1); inside(m, 0, 3.3, 2.85)
    leaf("store", 3.3, 2.82, c)
    for q in (-1, 1):
        pane(m, q * 2.6, 4.25, .9, 1.3)
    m.box((5.2, .2, .74), (0, -.12, 3.55), c, "toy", edge=.03, seg=2); m.box((5.3, .14, .84), (0, -.08, 3.55), GILT, "gold", edge=.03, seg=2)
    # The hoist.
    m.box((1.5, .1, 1.6), (0, -.02, 5.25), "5a3420", "matt", edge=.02, seg=1); m.box((.22, 1.9, .22), (0, -.6, 6.7), "7a4a2a", "matt", edge=.02, seg=1)
    m.lathe([(0, -.05), (.17, -.05), (.17, .05), (0, .05)], (0, -1.4, 6.5), "3a3a44", "toy", (0, 90, 0), 16); m.tube([(0, -1.4, 6.45), (0, -1.4, 5.55)], .02, "d9b98a", "matt", 5)
def hall():
    w = W["hall"] = 8.2; m = Model("house_hall", 0, .7); st = "efe6d8"
    body(m, w, 5.9, st, hole=(0, 1.9, 3.1))
    for k in range(3): m.box((w - 1 - k * .5, 1.6 - k * .45, .16), (0, -.8 + k * .225, .08 + k * .16), "ded2c0", "matt", edge=.03, seg=1)
    for x in (-3.1, -1.75, 1.75, 3.1):
        m.lathe([(0, 0), (.4, 0), (.4, .14), (.32, .2), (.29, .3), (.25, 4.0), (.33, 4.1), (.4, 4.28), (0, 4.28)], (x, -.62, .48), "fffaf0", "toy", n=20, wave=lambda a, z: 1 + .035 * math.cos(a * 14))
        m.box((.9, .9, .16), (x, -.62, 4.8), "fffaf0", "toy", edge=.03, seg=1)
    m.box((w - .5, 1.25, .8), (0, -.45, 5.25), st, "toy", edge=.04, seg=1); m.box((w - .2, 1.5, .16), (0, -.5, 5.72), "fffaf0", "toy", edge=.03, seg=1)
    prism(m, [(-4.0, 5.8), (4.0, 5.8), (0, 7.75)], -1.1, 4.6, st, "matt"); prism(m, [(-4.15, 5.78), (0, 7.98), (4.15, 5.78), (3.6, 5.78), (0, 7.6), (-3.6, 5.78)], -1.22, -1.0, "fffaf0")
    door(m, 0, "7a2438", 1.9, 3.1, y=-.02, name="hall", z=.48); m.box((1.9, .05, .48), (0, -.005, .24), "ded2c0", "matt", edge=0)  # Ends where the floor inside begins: at the same height they would flicker.
    for x in (-2.45, 2.45): pane(m, x, 2.6, .8, 2.2)
    # A gavel in the gable.
    m.lathe([(0, -.5), (.2, -.5), (.23, -.42), (.2, -.36), (.2, .36), (.23, .42), (.2, .5), (0, .5)], (-.12, -1.25, 6.75), GILT, "gold", (0, 65, 0), 18); m.tube([(-.05, -1.25, 6.65), (.65, -1.25, 6.15)], .06, GILT, "gold", 8)
def gate():
    w = W["gate"] = 5.8; m = Model("house_gate", .5, .5)
    r = random.Random(5)
    for q in (-1, 1):
        m.box((.75, .4, 3.2), (q * 2.55, 0, 1.6), "c07a5c", "matt", edge=.02, seg=1); m.box((.85, .55, .12), (q * 2.55, 0, 3.25), "ded2c0", "matt", edge=.02, seg=1)
        for _ in range(14): m.box((.3, .02, .13), (q * 2.55 + r.uniform(-.2, .2), -.205, round(r.uniform(.2, 3) / .17) * .17), r.choice(("a9654a", "cf8f72")), "matt", edge=.008, seg=1)
def gateway(name, col, roof):
    """A house with an archway through it, to the square round the corner and back. As wide and as high as the plain one that stood there."""
    w, h, a, s = 5.4, 7.2, 1.55, 2.05; m = Model(name, 0, .6)
    way = lambda q: [(-a - q, 0), (-a - q, s)] + [(-math.cos(i / 16 * math.pi) * (a + q), s + math.sin(i / 16 * math.pi) * (a + q)) for i in range(1, 16)] + [(a + q, s), (a + q, 0)]
    prism(m, [(-w / 2, 0)] + way(0) + [(w / 2, 0), (w / 2, h), (-w / 2, h)], 0, 5, col, "matt")
    # Cut stones round the arch, a keystone, and the board for the name.
    for i in range(13):
        t = (i + .5) / 13 * math.pi; m.box((.4, .16, .46), (-math.cos(t) * (a + .22), -.05, s + math.sin(t) * (a + .22)), CREAM if i % 2 else "e4d2b6", "toy", (0, math.degrees(t) - 90 + 90, 0), edge=.025, seg=1)
    for q in (-1, 1):
        for k in range(5): m.box((.5 if k % 2 else .38, .14, .4), (q * (a + (.25 if k % 2 else .19)), -.05, .21 + k * .41), CREAM if k % 2 else "e4d2b6", "toy", edge=.025, seg=1)
        m.lathe([(0, 0), (.13, .04), (.15, .4), (0, .46)], (q * 2.3, -.34, 2.35), "ffe9b0", "glow", n=8); m.tube([(q * 2.3, 0, 3.0), (q * 2.3, -.34, 3.0), (q * 2.3, -.34, 2.8)], .03, "2f4a4a", n=6); m.lathe([(0, .44), (.2, .44), (.05, .6), (0, .62)], (q * 2.3, -.34, 2.35), "2f4a4a", n=8)
    m.box((4.4, .16, .72), (0, -.1, 4.42), "2f6b60", "toy", edge=.04, seg=2); m.box((4.5, .12, .82), (0, -.07, 4.42), GILT, "gold", edge=.04, seg=2)
    for x in (-1.5, 0, 1.5): pane(m, x, 5.85, .8, 1.25)
    cornice(m, w, h - .1); mansard(m, w, h + .05, 1.7, roof, (0,)); chimney(m, -2, h + 1.8)
ORDER = [("tailor", tailor), ("front", front), ("tea", tea), ("store", store), ("hall", hall), ("gate", gate)]
for _, f in ORDER: f()
gateway("house_arch", "e9dcc2", "5f7a80")

# ---------- street furniture ----------
m = Model("lamp", .4, .3)
m.lathe([(0, 0), (.2, 0), (.2, .1), (.12, .2), (.1, .5), (.13, .56), (.06, .66), (.05, 2.9), (.09, 2.95), (.05, 3.05), (0, 3.05)], col="2f4a4a", n=14); m.tube([(-.35, 0, 2.8), (.35, 0, 2.8)], .025, "2f4a4a", n=6)
m.lathe([(0, 3.05), (.11, 3.07), (.19, 3.5), (0, 3.5)], col="ffe9b0", mat="glow", n=8); m.lathe([(0, 3.5), (.24, 3.5), (.1, 3.68), (.03, 3.72), (.04, 3.8), (0, 3.83)], col="2f4a4a", n=8)
m = Model("tree", .45, .4)
m.box((.8, .8, .62), (0, 0, .31), "3f7f86", "toy", edge=.04, seg=2); m.box((.9, .9, .08), (0, 0, .6), CREAM, "toy", edge=.03, seg=1); m.lathe([(0, .6), (.07, .6), (.05, 1.6), (0, 1.6)], col="8a5a34", mat="matt", n=9)
m.ball(.62, (0, 0, 2.05), "5fa554", "matt", n=20, paint=lambda p: mix("3d7a44", "86c46a", p.z + .5))
for k in range(26):
    a, b = rnd.random() * TAU, rnd.uniform(-.6, 1.3); m.ball(.075, (math.cos(a) * math.cos(b) * .6, math.sin(a) * math.cos(b) * .6, 2.05 + math.sin(b) * .6), rnd.choice(("ff9db0", "ffffff", "ffd05a")), "matt", n=7)
m = Model("pot", .4, .25)
m.lathe([(0, 0), (.15, 0), (.22, .3), (.26, .3), (.26, .38), (.21, .38), (.2, .33), (0, .33)], col="d07a4f", mat="matt", n=16)
for k in range(18): m.leaf(.28, .055, (0, 0, .33), (0, rnd.uniform(-75, -25), k * 61), rnd.choice(("4f8f4a", "6aa552")), .5, "matt")
for k in range(9): m.ball(.075, (math.cos(k * 2.4) * .16, math.sin(k * 2.4) * .16, .56 + (k % 3) * .06), ("e8505a", "ffd05a", "ff9db0")[k % 3], "matt", n=8)
m = Model("milk", .4, .25)
for q in (-1, 1): m.box((.62, .04, .26), (0, q * .22, .16), "a8703f", "matt", edge=.01, seg=1); m.box((.04, .44, .26), (q * .3, 0, .16), "a8703f", "matt", edge=.01, seg=1)
for i in range(3):
    for j in range(2): m.lathe([(0, .02), (.075, .02), (.078, .3), (.035, .4), (.035, .46), (0, .46)], (-.19 + i * .19, -.1 + j * .2, 0), "ffffff", "gloss", n=10); m.lathe([(.04, .45), (.04, .49), (0, .5)], (-.19 + i * .19, -.1 + j * .2, 0), "4a8be0", "toy", n=10)
m = Model("letterbox", .4, .3)
m.lathe([(0, 0), (.3, 0), (.3, .16), (.26, .2), (.26, 1.3), (.32, 1.34), (.32, 1.42), (.2, 1.56), (0, 1.6)], col="d8323c", mat="toy", n=24); m.box((.28, .04, .05), (0, -.26, 1.12), "2a2024", "matt", edge=0); m.box((.22, .03, .26), (0, -.258, .82), CREAM, "toy", edge=.01, seg=1)
m = Model("bench", .45, .3)
for q in (-1, 1): m.tube([(q * .75, -.25, 0), (q * .75, -.2, .45), (q * .75, .2, .45), (q * .75, .32, .95)], .035, "2f4a4a", n=7); m.tube([(q * .75, .2, .45), (q * .75, .25, 0)], .035, "2f4a4a", n=7)
for k in range(4): m.box((1.8, .11, .045), (0, -.2 + k * .13, .48), "b0743f", "toy", edge=.015, seg=1)
for k in range(3): m.box((1.8, .04, .1), (0, .24 + k * .035, .62 + k * .14), "b0743f", "toy", (-14, 0, 0), edge=.015, seg=1)
m = Model("fountain", .5, .5)
m.lathe([(0, 0), (2.1, 0), (2.1, .42), (2.2, .46), (2.2, .56), (1.95, .56), (1.9, .3), (0, .3)], col="e6dac8", mat="matt", n=40); m.lathe([(0, .43), (1.92, .43)], col="7cc4dc", mat="gloss", n=40)
m.lathe([(0, .3), (.5, .3), (.35, .6), (.24, 1.0), (.3, 1.25), (1.0, 1.45), (1.05, 1.55), (.95, 1.55), (.3, 1.42), (0, 1.42)], col="f4ebdc", mat="toy", n=30); m.lathe([(0, 1.5), (.96, 1.5)], col="7cc4dc", mat="gloss", n=30)
for k in range(10): a = k / 10 * TAU; m.tube([(math.cos(a) * q, math.sin(a) * q, z) for q, z in ((1.02, 1.55), (1.2, 1.5), (1.32, 1.2), (1.38, .45))], .028, "bfe6f2", "gloss", 6)


def person(name, coat, skin, hair, hat, legs="4a4458", skirt=None, apron=None, tash=None):
    """Somebody in parts, each hanging from its joint. The game merges them into one skin, so all of it is `toy`.

    Hips at 0.78, neck at 1.46, crown at 1.93. Upper and lower arm are 0.26 long, thigh and shin 0.36."""
    m = Model(name + "_body", .35, .3)
    z = -.78
    if skirt: m.lathe([(0, .5), (.35, .42), (.37, .46), (.19, .95), (0, .95)], (0, 0, z), skirt, "toy", n=20, wave=lambda a, h: 1 + .05 * math.cos(a * 9))
    else: m.ball(.2, (0, 0, .02), legs, "toy", scale=(.85, 1.1, .8), n=14)
    m.lathe([(0, .8), (.25, .8), (.27, .95), (.23, 1.15), (.25, 1.35), (.12, 1.48), (0, 1.5)], (0, 0, z), coat, "toy", n=18, scale=(.85, 1, 1))
    if apron:
        for a in range(-3, 4): m.box((.02, .1, .72), (.238 - abs(a) * .012, a * .075, .1), apron, "toy", (0, 0, a * 15), edge=.008, seg=1)
        m.box((.03, .3, .06), (.215, 0, .44), apron, "toy", edge=.01, seg=1)
    else:
        for k in range(3): m.ball(.024, (.215, 0, .2 + k * .13), GILT, "toy", n=6)
    m = Model(name + "_head", .3, .2)
    z = -1.46
    m.ball(.27, (.02, 0, 1.72 + z), skin, "toy", n=20); m.ball(.275, (-.05, 0, 1.77 + z), hair, "toy", scale=(1, 1.03, .95), n=16); m.ball(.05, (.29, 0, 1.68 + z), mix(skin, "ff7a6a", .35), "toy", n=8)
    for q in (-1, 1): m.ball(.055, (.243, q * .1, 1.77 + z), "ffffff", "toy", n=10); m.ball(.029, (.288, q * .1, 1.77 + z), "17120f", "toy", n=8); m.ball(.05, (.2, q * .17, 1.65 + z), "ff9d92", "toy", scale=(.4, 1, .7), n=8)
    m.ball(.045, (.262, 0, 1.575 + z), "7a2030", "toy", scale=(.4, 1, 1), n=8)
    if tash: [m.ball(.05, (.275, q * .06, 1.63 + z), tash, "toy", scale=(.5, 1.5, .6), rot=(q * -14, 0, 0), n=8) for q in (-1, 1)]
    m = Model(name + "_hat", .3, .2)
    z = -1.93
    kind, col = hat
    if kind == "top": m.lathe([(0, 1.93), (.36, 1.93), (.36, 1.965), (.235, 1.975), (.25, 2.32), (0, 2.32)], (0, 0, z), col, n=20); m.lathe([(.24, 1.98), (.245, 2.06)], (0, 0, z), "c23b4a", n=20)
    elif kind == "straw": m.lathe([(0, 1.92), (.5, 1.9), (.51, 1.93), (.26, 1.98), (.2, 2.12), (0, 2.14)], (0, 0, z), col, n=22); [m.ball(.07, (.2, -.12 + k * .11, .07), c, "toy", n=8) for k, c in enumerate(("ff9db0", "ffffff", "e8505a"))]
    elif kind == "cap": m.lathe([(0, 1.88), (.3, 1.88), (.31, 1.95), (.2, 2.04), (0, 2.06)], (0, 0, z), col, n=18); m.box((.24, .36, .035), (.3, 0, -.02), mix(col, "000000", .25), "toy", (0, 10, 0), edge=.015, seg=1)
    elif kind == "puff": m.lathe([(0, 1.88), (.27, 1.88), (.27, 1.98), (.34, 2.06), (.3, 2.2), (0, 2.24)], (0, 0, z), col, n=18, wave=lambda a, h: 1 + (.06 * math.cos(a * 8) if h > 2 else 0))
    elif kind == "paper": m.lathe([(0, 1.9), (.25, 1.9), (.235, 2.12), (0, 2.1)], (0, 0, z), col, n=20, scale=(1, .72, 1)); m.lathe([(.256, 1.92), (.252, 1.98)], (0, 0, z), "e8743b", n=20, scale=(1, .72, 1))
    elif kind == "wig":
        m.ball(.3, (-.06, 0, -.1), col, "toy", scale=(1, 1.02, .75), n=14)
        for q in (-1, 1): [m.ball(.075, (-.03, q * .28, -.16 - k * .12), col, "toy", scale=(1.2, .8, .8), n=8) for k in range(3)]
    m = Model(name + "_arm", .2, .15); m.tube([(0, 0, .02), (0, 0, -.27)], .075, coat, "toy", 8, .062)
    m = Model(name + "_fore", .2, .15); m.tube([(0, 0, .02), (0, 0, -.22)], .064, coat, "toy", 8, .058); m.ball(.072, (0, 0, -.26), skin, "toy", n=9)
    m = Model(name + "_thigh", .2, .15); m.tube([(0, 0, .03), (0, 0, -.37)], .1, legs, "toy", 8, .08)
    m = Model(name + "_shin", .2, .15); m.tube([(0, 0, .02), (0, 0, -.33)], .08, legs, "toy", 8, .065); m.ball(.1, (.05, 0, -.36), "2a2024", "toy", scale=(1.5, 1, .6), n=10)


person("gent", "4f6b8f", "f0c4a0", "6a4a34", ("top", "2f2836"), tash="6a4a34")
person("lady", "d8587a", "c98a62", "3a2620", ("straw", "ffe2a0"), "f3e3d6", skirt="e88aa0")
person("lad", "5fa08a", "f6d2b4", "c9793a", ("cap", "e2b448"), "6a5a48")
person("nana", "7a6ab0", "f3cfb4", "e6e2ea", ("straw", "c9b4e8"), "f3e3d6", skirt="5f5296")
person("keep_tailor", "f4ead8", "e0a880", "2a2430", ("cap", "6a4a86"), "4a3a66", apron="6a4a86", tash="2a2430")
person("keep_front", "8f2640", "f0c4a0", "8a8078", ("top", "4a1a26"), "3a3440", tash="8a8078")
person("keep_tea", "ff9fb0", "8a5a3e", "2a1c18", ("puff", "ffffff"), "f3e3d6", skirt="3f8f80", apron="ffffff")
person("keep_store", "d98a3a", "f0c4a0", "a04a24", ("cap", "2f5d6b"), "2f5d6b", apron="2f5d6b", tash="a04a24")
person("keep_hall", "2f3350", "f6d2b4", "d8d2c8", ("wig", "f4f0e6"), "2a2c44")

# A star, for circling round a dizzy head. Faces +x.
m = Model("star", 0, .1)
bm = bmesh.new()
ring = [bm.verts.new((0, math.sin(k * math.pi / 5) * (.1 if k % 2 == 0 else .045), math.cos(k * math.pi / 5) * (.1 if k % 2 == 0 else .045))) for k in range(10)]
for x in (-.03, .03):
    tip = bm.verts.new((x, 0, 0))
    for k in range(10): bm.faces.new([ring[k], ring[(k + 1) % 10], tip])
m.bm(bm, "ffcf4a", "glow", (0, 0, 0), (0, 0, 0), False)

# ---------- the town behind. Its origin is the middle of the crescent ----------
back = Model("town", 0, 1)
HAZE = "d3dbe8"
tr = random.Random(21)


def terrace(a, r, w, h, col, roof, haze, low=5.0, kind=0):
    """A house in the second row, facing the middle. Windows only from `low` up: nobody sees the rest."""
    c = lambda x, k=haze: mix(x, HAZE, k)
    ca, sa, deg = math.cos(a), math.sin(a), -math.degrees(a)
    at = lambda x, y, z: (sa * (r + y) + ca * x, ca * (r + y) - sa * x, z)
    b = lambda size, x, y, z, colr, mat="matt", **k: back.box(size, at(x, y, z), colr, mat, (0, 0, deg), edge=k.pop("edge", .0), seg=1, **k)
    trim = c("fbf0df")
    b((w, 5, h), 0, 2.5, h / 2, c(col))
    b((w + .25, .4, .22), 0, -.05, h - .1, trim); b((w + .1, .25, .14), 0, -.04, h - 3.15, trim)
    cols = 3 if w > 4.8 else 2
    z = h - 1.7
    while z > low:
        for k in range(cols):
            x = (k - (cols - 1) / 2) * w / cols
            b((1.02, .1, 1.62), x, -.03, z, trim); b((.76, .1, 1.36), x, -.07, z, "7fa3bd", "pane"); b((.05, .1, 1.36), x, -.1, z, trim); b((.76, .1, .05), x, -.1, z + .1, trim); b((1.2, .28, .1), x, -.1, z - .84, trim)
            if tr.random() < .3:
                b((1.0, .28, .2), x, -.2, z - .68, c("9a6238"))
                for q in range(5): back.ball(.13, at(x - .4 + q * .2, -.22, z - .52), c(tr.choice(("e8505a", "ffd05a", "ff9db0", "5fa554"))), "matt", n=6)
        z -= 3.05
    rf = c(roof)
    if kind == 0:   # mansard with dormers
        b((w + .05, 4.9, 2.1), 0, 2.45, h + 1.05, rf, taper=.8); b((w * .82, 3.9, .14), 0, 2.45, h + 2.14, trim)
        for k in range(cols - 1):
            x = (k - (cols - 2) / 2) * w / cols * 1.1
            b((1.0, 1.3, 1.2), x, .75, h + .75, trim); b((.62, .1, .78), x, .06, h + .75, "7fa3bd", "pane"); b((1.2, 1.45, .3), x, .72, h + 1.46, rf, taper=.5)
    elif kind == 1:   # a stepped gable
        for k in range(4): b((w * (1 - k * .24), .5, .75), 0, .2, h + .37 + k * .72, c(col)); b((w * (1 - k * .24) + .12, .6, .1), 0, .2, h + .76 + k * .72, trim)
        b((.7, .1, .9), 0, -.08, h + .9, "7fa3bd", "pane"); b((w * .9, 4.2, 2.6), 0, 2.6, h + 1.3, rf, taper=.25)
    else:   # a hipped roof
        b((w + .5, 5.4, 1.9), 0, 2.5, h + .95, rf, taper=.42)
    for q in ((-1, 1) if w > 4.8 else (tr.choice((-1, 1)),)):
        x = q * w * .36
        b((.75, .6, 1.5), x, 2.9, h + 2.3, c("b0705a")); b((.9, .75, .14), x, 2.9, h + 3.05, trim)
        for p in (-1, 1): back.lathe([(0, 0), (.13, 0), (.1, .4), (0, .4)], at(x + p * .18, 2.9, h + 3.1), c("c9714f"), "matt", n=8)


WALLS = ("e8c9a8", "d9b4b0", "c7cfc0", "e9dcc2", "c4b8d4", "d8a890", "b9cad4")
ROOFS = ("6f7690", "8a6a72", "5f7a80", "9a5f50")
a, k = -1.62, 0
while a < 1.62:
    w = tr.uniform(4.3, 6.2); half = math.atan(w / 2 / 25)
    a += half
    terrace(a, 24.6 + tr.uniform(-.5, 1.2), w, tr.uniform(8.6, 11.6), WALLS[k % 7], ROOFS[(k * 3) % 4], .24, kind=(0, 2, 1, 0, 1, 2, 0)[k % 7])
    a += half + .004; k += 1
# The row goes on past the tailor and the gate.
for q in (-1, 1):
    a = sum(math.atan(w / 2 / 17.5) for w in W.values())
    for k, (w, h) in enumerate(((5.4, 7.2), (6.0, 6.4), (5.2, 7.6))):
        half = math.atan(w / 2 / 17.6); a += half
        if q > 0 and not k: a += half; continue  # the archway stands here
        terrace(q * a, 17.6, w, h, WALLS[(k * 2 + (q > 0)) % 7], ROOFS[(k + (q > 0)) % 4], .04, low=1.0, kind=(0, 2, 0)[k]); a += half
# A clock tower and a church, further off.
far = lambda x: mix(x, HAZE, .42)
x, y = math.sin(.3) * 34, math.cos(.3) * 34
back.box((3.2, 3.2, 17), (x, y, 8.5), far("e6d2b4"), "matt", (0, 0, -17), edge=0); back.box((3.7, 3.7, .4), (x, y, 13.2), far("fbf0df"), "matt", (0, 0, -17), edge=0); back.box((3.8, 3.8, .45), (x, y, 17), far("fbf0df"), "matt", (0, 0, -17), edge=0)
fx, fy = x - math.sin(.3) * 1.66, y - math.cos(.3) * 1.66
back.lathe([(0, 0), (1.15, 0), (1.15, .1), (0, .1)], (fx, fy, 15.1), far("c89a3a"), "matt", (90, 0, -17), 24); back.lathe([(0, 0), (.98, 0), (.98, .16), (0, .16)], (fx, fy, 15.1), far("fffaf0"), "matt", (90, 0, -17), 24)
fx, fy = x - math.sin(.3) * 1.9, y - math.cos(.3) * 1.9
back.box((.12, .06, .8), (fx, fy, 15.45), "4a4458", "matt", (0, 0, -17), edge=0); back.box((.55, .06, .12), (fx + .25, fy, 15.1), "4a4458", "matt", (0, 0, -17), edge=0)
back.lathe([(0, 0), (2.2, 0), (2.1, .9), (1.5, 1.9), (.6, 2.5), (.5, 3.3), (.7, 3.4), (.1, 4.6), (0, 5.4)], (x, y, 17.2), far("4f9a8c"), "matt", n=8)
x, y = math.sin(-.62) * 35, math.cos(-.62) * 35
back.box((3, 3, 14), (x, y, 7), far("d8c4c0"), "matt", (0, 0, 35), edge=0); back.lathe([(0, 0), (2.25, 0), (1.5, 1.2), (0, 9.5)], (x, y, 14), far("6f7690"), "matt", (0, 0, 80), 8); back.ball(.25, (x, y, 23.6), far("c89a3a"), "matt", n=8)
for q in (-1, 1): back.box((.7, .2, 2.0), (x - math.sin(-.62) * 1.5 + q * .7, y - math.cos(-.62) * 1.5, 11.6), far("5b6478"), "matt", (0, 0, 35), edge=0)
# Poplars in the gaps, and hills behind it all.
for k in range(15):
    a = -1.5 + k * .215 + tr.uniform(-.05, .05); r = tr.uniform(31.5, 33.5)
    back.ball(1.3, (math.sin(a) * r, math.cos(a) * r, tr.uniform(8.5, 11)), far(tr.choice(("5f9a58", "4f8a5a", "7aa860"))), "matt", scale=(1, 1, 3.2), n=10)
for k in range(9):
    a = -1.6 + k * .4; back.ball(11, (math.sin(a) * 46, math.cos(a) * 46, 0), mix(("8fb87a", "7fae86", "a3c07e")[k % 3], HAZE, .5), "matt", scale=(1, 1, tr.uniform(.9, 1.35)), n=20)


# The teapot on the fountain: the giant one from the shop, in blue.
old, m = KIT["bigpot"], Model("fountain_pot", 0, 0.2)
blue = {i for f, k in zip(old.f, old.m) if MATS[k] == "paint" for i in f}
m.v, m.f, m.s = list(old.v), list(old.f), list(old.s)
m.c = [lin("2f6fd6") if i in blue else c for i, c in enumerate(old.c)]
m.m = [MATS.index("gold" if MATS[k] == "gold" else "gloss") for k in old.m]

# ---------- pavement ----------
R = 17.5
def paving(name, w):
    m = Model(name, 0, 0.2)
    deep, rows = 2.3, 4
    for i in range(rows):
        w0, cnt = w * (1 - deep / R * i / rows), round(w / 1.05)
        for j in range(cnt):
            m.box((w0 / cnt - 0.03, deep / rows - 0.03, 0.1), (-w0 / 2 + (j + 0.5) * w0 / cnt, -deep * (i + 0.5) / rows, -0.03), mix("d8c8b6", rnd.choice(("c4b2a2", "e4d6c6")), rnd.random()), "matt", edge=0.015, seg=1)
    m.box((w * (1 - deep / R), 0.16, 0.12), (0, -deep - 0.06, -0.03), "b5a698", "matt", edge=0.02, seg=1)
for n, w in W.items(): paving("pave_" + n, w)
paving("pave_arch", 5.4)

# ---------- damage: 1 boards, 2 scaffolding. For the third star see leaf ----------
# How far the scaffolding stays away from the middle of the door.
CLIP = {"front": 1.03, "tea": 1.27, "store": 1.52, "hall": 1.3}
def harm(n, panes, door_x, top, far=0.85):
    m = Model("harm1_" + n, 0, 0.2)
    for x, z, w, h, out in panes:
        for k in range(4):
            m.box((w * rnd.uniform(0.95, 1.12), 0.06, 0.25), (x + rnd.uniform(-0.05, 0.05), -out - 0.03 - k * 0.012, z + (k - 1.5) * h / 4), rnd.choice(("c99860", "b5834d", "d6aa74")), "matt", (0, rnd.uniform(-13, 13), 0), edge=0.012, seg=1)
    m = Model("harm2_" + n, 0, 0.2)
    w = W[n] / 2 - 0.25
    side = max(w / 3, CLIP[n] + 0.12)
    for x in (-w, -side if door_x == 0 else -w / 4, side if door_x == 0 else door_x - 1.38, w):
        for y in (-far, -far - 0.5):
            m.tube([(x, y, 0), (x, y, top + 2.1)], 0.045, "c9a13a", "toy", 6)
    for z in (top, top + 1.9):
        for y in (-far, -far - 0.5):
            m.tube([(-w - 0.15, y, z), (w + 0.15, y, z)], 0.04, "c9a13a", "toy", 6)
    for k in range(2):
        m.box((2 * w, 0.26, 0.05), (0, -far - 0.11 - k * 0.28, top + 0.08), ("c99860", "b5834d")[k], "matt", edge=0.01, seg=1)
for n, panes, door_x, size, top in (("front", [(-2.3, 1.5, 2.6, 1.6, 0.7), (2.3, 1.5, 2.6, 1.6, 0.7)], 0, 1.0, 4.4), ("tea", [(-1.35, 1.5, 3.1, 1.6, 0.7)], 1.7, 0.92, 3.6),
                                    ("store", [(-2.6, 4.25, 1.2, 1.4, 0.12), (2.6, 4.25, 1.2, 1.4, 0.12)], 0, 1.1, 4.7), ("hall", [(-2.45, 2.6, 1.1, 2.2, 0.12), (2.45, 2.6, 1.1, 2.2, 0.12)], 0, 1.15, 3.9)):
    harm(n, panes, door_x, top)
