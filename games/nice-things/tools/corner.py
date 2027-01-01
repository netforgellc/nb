"""The square round the corner: four more fronts, a bandstand and the town behind them. models.py runs this after the street and writes corner.glb.

Built with the parts from street.py, and laid out the same way: a front stands on the ground at y 0 and faces -y.
The widths are in src/street.ts as well.
"""
W.clear()
TEAL, BUTTER, TANG, CHROME = "1f9a9a", "f2b632", "e8743b", "cfd8de"


def arc(cx, cz, r, a, b, n=14, k=1.0):
    """Points along part of a circle, angles in degrees from the right. `k` squeezes its height."""
    return [(cx + math.cos(math.radians(a + (b - a) * i / n)) * r, cz + math.sin(math.radians(a + (b - a) * i / n)) * r * k) for i in range(n + 1)]


def grocer():
    w = W["grocer"] = 8.4; m = Model("house_grocer", 0, .6)
    body(m, w, 5.0, "fff4d8", hole=(0, 2.0, 2.6))
    # Enamel below, tiles above, and rounded corners of glass brick.
    for q in (-1, 1):
        m.box((2.9, .1, .72), (q * 2.6, -.05, .36), TEAL, "toy", edge=.03, seg=2)
        for z in (.2, .34, .48): m.box((2.94, .03, .04), (q * 2.6, -.115, z), CHROME, "gloss", edge=0)
        m.box((2.9, .05, 1.75), (q * 2.6, -.03, 1.66), "f3dcb4", "pane", edge=0)
        for x in (1.14, 4.06): m.box((.1, .5, 1.9), (q * x, -.24, 1.64), CHROME, "gloss", edge=.02, seg=1)
        for z in (.76, 2.56): m.box((3.02, .52, .09), (q * 2.6, -.25, z), CHROME, "gloss", edge=.02, seg=1)
        # In the windows: a pyramid of cans, and melons on a stand.
        for row in range(4):
            for k in range(6 - row):
                x, z = q * 3.2 + (k - (5 - row) / 2) * .19, .81 + row * .23
                m.lathe([(0, 0), (.085, 0), (.085, .05)], (x, -.3, z), CHROME, "gloss", n=10); m.lathe([(.085, .05), (.085, .18)], (x, -.3, z), "e2483c" if (row + k) % 2 else "58b99a", "toy", n=10); m.lathe([(.085, .18), (.085, .22), (0, .22)], (x, -.3, z), CHROME, "gloss", n=10)
        m.box((1.0, .36, .1), (q * 1.9, -.28, .9), "c98f55", "matt", (14, 0, 0), edge=.02, seg=1)
        for k in range(3): m.ball(.16, (q * 1.9 + (k - 1) * .32, -.3, 1.1), "4f9a44", "gloss", n=12, paint=lambda p: "2c6b34" if math.sin(math.atan2(p.y, p.x) * 7) > .2 else "7cc05a")
        for k in range(4): m.ball(.08, (q * 1.9 + (k - 1.5) * .22, -.42, .98), "ff8a1f", "toy", n=8)
    door(m, 0, TEAL, 2.0, 2.6, name="grocer")
    # A canopy with round ends, banded in chrome, and the name on top of it.
    plan = [(-w / 2 + .1, 0), (-w / 2 + .1, .7)] + [(-w / 2 + .6 - math.cos(t) * .5, .7 + math.sin(t) * .5) for t in [i * math.pi / 12 for i in range(1, 7)]] + [(w / 2 - .6 + math.sin(t) * .5, .7 + math.cos(t) * .5) for t in [i * math.pi / 12 for i in range(0, 6)]] + [(w / 2 - .1, .7), (w / 2 - .1, 0)]
    def slab(z0, z1, col, mat="toy", grow=0.0):
        bm = bmesh.new(); k = lambda p: (p[0] * (1 + grow / 4), -p[1] * (1 + grow) if p[1] else .02)
        a = [bm.verts.new((*k(p), z0)) for p in plan]; b = [bm.verts.new((*k(p), z1)) for p in plan]
        bm.faces.new(a); bm.faces.new(b)
        for i in range(len(a)): j = (i + 1) % len(a); bm.faces.new([a[i], a[j], b[j], b[i]])
        m.bm(bm, col, mat, (0, 0, 0), (0, 0, 0), False)
    slab(2.72, 2.8, CHROME, "gloss", .03); slab(2.8, 2.98, TEAL); slab(2.98, 3.06, CHROME, "gloss", .03)
    for k in range(9): m.ball(.06, (-3.2 + k * .8, -.75, 2.7), "ffe9b0", "glow", n=8)
    # The board for the name, straight, with a curved top.
    prism(m, [(-3.4, 3.06), (3.4, 3.06)] + arc(0, 3.72, 3.4, 0, 180, 24, .22), -.5, -.32, TEAL, "toy"); prism(m, [(-3.5, 3.06), (3.5, 3.06)] + arc(0, 3.76, 3.5, 0, 180, 24, .225), -.45, -.3, CHROME, "gloss")
    for q in (-1, 1):
        for x in (1.1, 2.6): pane(m, q * (x + .35), 4.0, 0, 0) if False else None
    for z, c in ((4.72, TEAL), (4.86, BUTTER)): m.box((w + .06, .12, .08), (0, -.02, z), c, "toy", edge=.01, seg=1)
    # A stepped top, and a fin with a melon on a plate.
    for ww, z0, z1 in ((w + .1, 5.0, 5.14), (5.2, 5.1, 5.55), (3.4, 5.5, 5.95)): m.box((ww, .5 if ww < w else .6, z1 - z0), (0, .1, (z0 + z1) / 2), CREAM if ww < w else CHROME, "toy" if ww < w else "gloss", edge=.05, seg=2)
    for q in (-1, 1):
        for k in range(3): m.box((.16, .2, .95 - k * .2), (q * (2.0 + k * .36), -.1, 5.6 - k * .1), (TEAL, BUTTER, TANG)[k], "toy", edge=.05, seg=2)
    m.lathe([(0, 0), (.5, 0), (.34, .12), (.5, .2), (1.05, .28), (1.08, .34), (0, .3)], (0, -.35, 5.92), CHROME, "gloss", n=30)
    def rind(p): return "2c6b34" if math.sin(math.atan2(p.z, p.y) * 9 + math.sin(p.x * 7) * .7) > .2 else "7cc05a"
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=64, v_segments=28, radius=.85, matrix=Matrix.Rotation(math.pi / 2, 4, "Y")); m.bm(bm, "4f9a44", "gloss", (0, -.35, 6.98), (0, -8, 0), True, (1.22, 1, 1), rind)
    m.tube([(1.02, -.35, 7.12), (1.2, -.35, 7.2), (1.28, -.35, 7.36)], .05, "7a6230", "matt", 7, .035)


def museum():
    w = W["museum"] = 9.0; m = Model("house_museum", 0, .6); st, pale = "e9dfc8", "fbf4e4"
    body(m, w, 6.4, st, hole=(0, 2.1, 3.3))
    for k in range(3): m.box((4.6 - k * .5, 1.5 - k * .42, .16), (0, -.75 + k * .21, .08 + k * .16), "d6c8ae", "matt", edge=.03, seg=1)
    for z in (.55, 4.05, 6.35): m.box((w + .1, .2, .16), (0, -.03, z), pale, "toy", edge=.02, seg=1)
    # Blocks at the corners.
    for q in (-1, 1):
        for k in range(8): m.box((.6 if k % 2 else .42, .1, .42), (q * (w / 2 - (.3 if k % 2 else .21)), -.03, .9 + k * .74), pale, "matt", edge=.02, seg=1)
    door(m, 0, "7a5230", 2.1, 3.3, name="museum", z=.48); m.box((2.1, .05, .48), (0, -.005, .24), "d6c8ae", "matt", edge=0)
    # An arch over the door, and the board for the name.
    prism(m, arc(0, 3.55, 1.35, 0, 180) + arc(0, 3.55, 1.1, 180, 0), -.16, .02, pale); prism(m, arc(0, 3.55, 1.08, 0, 180), -.05, .02, "7fa3bd", "pane")
    for k in range(1, 6): a = k / 6 * math.pi; m.tube([(0, -.08, 3.55), (math.cos(a) * 1.08, -.08, 3.55 + math.sin(a) * 1.08)], .025, pale, "toy", 5)
    m.box((6.2, .16, .8), (0, -.1, 5.2), "b9a98a", "toy", edge=.03, seg=2); m.box((6.0, .18, .62), (0, -.11, 5.2), pale, "toy", edge=.02, seg=1)
    # Two niches: a vase that is older than it looks, and a bust that looks older than it is. Banners beside them.
    for q in (-1, 1):
        x = q * 2.15; prism(m, [(x - .5, .9), (x + .5, .9)] + arc(x, 2.6, .5, 0, 180), -.03, .02, "9c8f76", "matt"); prism(m, [(x - .6, .8), (x + .6, .8)] + arc(x, 2.6, .6, 0, 180) + arc(x, 2.6, .5, 180, 0) + [(x + .5, .9), (x - .5, .9)][::-1], -.14, .0, pale)
        m.lathe([(0, 0), (.34, 0), (.3, .08), (.24, .12), (.24, .5), (.32, .56), (.32, .62), (0, .62)], (x, -.26, .62), pale, "toy", n=18)
        if q < 0: m.lathe([(0, 0), (.13, 0), (.1, .06), (.24, .34), (.28, .58), (.2, .76), (.1, .86), (.1, .96), (.17, 1.02), (0, 1.02)], (x, -.26, 1.24), "c4623c", "toy", n=22, paint=lambda p: "2a2024" if int(p.z * 9) % 3 == 0 else "d27a4a"); m.tube([(x - .1, -.26, 2.16), (x - .32, -.26, 2.1), (x - .26, -.26, 1.9)], .03, "2a2024", "toy", 6); m.tube([(x + .1, -.26, 2.16), (x + .32, -.26, 2.1), (x + .26, -.26, 1.9)], .03, "2a2024", "toy", 6)
        else: m.lathe([(0, 0), (.16, 0), (.12, .1), (.3, .3), (.3, .42), (.12, .54), (.1, .62), (0, .62)], (x, -.26, 1.24), "fffaf0", "toy", n=18, scale=(1, .7, 1)); m.ball(.21, (x, -.26, 2.02), "fffaf0", scale=(.9, .95, 1.15), n=16); m.ball(.05, (x, -.48, 2.0), "fffaf0", n=8); [m.ball(.08, (x + math.cos(a) * .19, -.24, 2.14 + math.sin(a) * .12), "fffaf0", n=8) for a in (0, .7, 1.4, 2.1, 2.8, 3.4)]
        x = q * 3.45; m.box((.95, .05, 2.7), (x, -.16, 2.5), "b5343f", "matt", edge=.01, seg=1); m.tube([(x - .58, -.16, 3.9), (x + .58, -.16, 3.9)], .035, GILT, "gold", 7); prism(m, [(x - .475, 1.16), (x + .475, 1.16), (x, .82)], -.185, -.135, "b5343f", "matt")
        for z in (3.55, 1.45): m.box((.8, .06, .06), (x, -.17, z), GILT, "gold", edge=0)
        m.lathe([(0, 0), (.27, 0), (.27, .03), (0, .03)], (x, -.18, 2.5), GILT, "gold", (90, 0, 0), 20); m.lathe([(0, 0), (.19, 0), (.19, .03), (0, .03)], (x, -.2, 2.5), "b5343f", "matt", (90, 0, 0), 5)
    cornice(m, w, 6.4, pale); m.box((w - .2, .3, .5), (0, .1, 6.85), st, "matt", edge=.02, seg=1)
    # The dome, in old copper.
    m.lathe([(0, 0), (2.3, 0), (2.3, .9), (2.42, .95), (2.42, 1.1), (2.2, 1.12)], (0, 2.3, 6.7), st, "matt", n=32); m.lathe([(2.24, 1.1), (2.16, 1.75), (1.85, 2.4), (1.3, 2.95), (.6, 3.25), (.42, 3.3)], (0, 2.3, 6.7), "6fae9c", "matt", n=32, wave=lambda a, z: 1 + .018 * math.cos(a * 16))
    m.lathe([(0, 3.2), (.42, 3.2), (.42, 3.7), (.52, 3.74), (.3, 4.0), (.05, 4.15), (.05, 4.5), (0, 4.5)], (0, 2.3, 6.7), pale, "toy", n=18)
    for k in range(9): a = math.pi + (k + .5) / 9 * math.pi; m.box((.42, .1, .6), (math.cos(a) * 2.3, 2.3 + math.sin(a) * 2.3, 7.18), "7fa3bd", "pane", (0, 0, math.degrees(a) + 90), edge=0)
    # Somebody inside is too tall: a long neck of bones looks out over the roof.
    bone = "fff6e0"; pts = [(2.6, .9, 6.6), (2.75, .5, 7.3), (2.85, .15, 8.0), (2.8, -.2, 8.65), (2.55, -.6, 9.1), (2.2, -.95, 9.25)]
    def along(t): t *= len(pts) - 1; i = min(int(t), len(pts) - 2); return Vector(pts[i]).lerp(Vector(pts[i + 1]), t - i)
    for k in range(17): p = along(k / 16); m.ball(.2 - k * .004, p, bone, scale=(1, 1, .72), n=10); m.ball(.085, p + Vector((.17, .1, .08)), bone, n=6)
    m.tube([along(0), along(.3), along(.6), along(1)], .09, bone, n=7)
    fuse(m, [((2.05, -1.1, 9.32), .33, (1, 1, .8)), ((1.8, -1.5, 9.24), .24, (1, 1.25, .62)), ((1.68, -1.78, 9.2), .18, (1, 1, .6))], bone, faces=700, voxel=.035)
    m.box((.4, .8, .1), (1.84, -1.46, 8.98), bone, "toy", (-14, 0, -24), edge=.045, seg=2)
    for k in range(5): m.lathe([(0, 0), (.035, .1), (0, .1)], (1.62 + k * .105, -1.86 + abs(k - 1) * .08, 9.0), bone, n=6)
    for q in (-1, 1): m.ball(.1, (2.05 + q * .27 - .1, -1.24 + q * .13, 9.38), "3a2c28", "matt", n=10)


def garden():
    w = W["garden"] = 7.8; m = Model("house_garden", 0, .6); iron, glass = "f6fbf2", "9fcfc0"
    r = random.Random(9); W2, top = w / 2 - .3, 3.0
    # A palm house: a brick foot, then iron and glass, curved up to the ridge.
    outline = [(-W2, 0), (W2, 0), (W2, top)] + arc(0, top, W2, 0, 180, 26, .93)[1:-1] + [(-W2, top)]
    inner = [(x, z) for x, z in outline]
    prism(m, [(x * .985, max(z * .99, .02)) for x, z in inner if True], .9, 4.9, "5f9a7c", "matt")
    for q in (-1, 1):
        m.box((W2 - .95, .3, .8), (q * (W2 + .95) / 2, 0, .4), "b0654c", "matt", edge=.02, seg=1); m.box((W2 - .9, .4, .1), (q * (W2 + .95) / 2, 0, .84), iron, edge=.02, seg=1)
        for _ in range(16): m.box((.3, .02, .13), (q * r.uniform(1.15, W2 - .2), -.155, round(r.uniform(.1, .7) / .17) * .17), r.choice(("9a5240", "c97a5f")), "matt", edge=0)
    # Leaves pressed against the glass from inside.
    for k in range(64):
        x = r.uniform(-W2 + .4, W2 - .4); z = r.uniform(.95, 5.4)
        if abs(x) < 1.25 and z < 3 or (x / W2) ** 2 + (max(0, z - top) / (W2 * .93)) ** 2 > .74: continue
        m.leaf(r.uniform(.7, 1.3), .15, (x, .42, z), (r.uniform(-15, 15), r.uniform(-85, 20), r.choice((0, 180)) + r.uniform(-20, 20)), r.choice(("3f8f4c", "5fae58", "2f7a4a", "86c46a")), .45, "matt")
    for x, z, c in ((-2.5, 2.1, "ff7fa0"), (-1.9, 4.2, "ffd05a"), (2.2, 1.9, "ffd05a"), (2.8, 3.2, "ff7fa0"), (.5, 4.9, "ffffff"), (-.9, 3.6, "e8505a"), (1.4, 4.0, "ff9d3a")):
        for k in range(6): a = k / 6 * TAU; m.ball(.1, (x + math.cos(a) * .13, .2, z + math.sin(a) * .13), c, "matt", n=7)
        m.ball(.08, (x, .14, z), "c98a2e", "matt", n=7)
    m2 = m  # the ribs: thin white iron in front of it all
    def bar(a, b, t=.05): m2.tube([a, b], t, iron, "toy", 6)
    edge = [(x, z) for x, z in outline if z > 0]
    for p, q in zip(edge, edge[1:]): bar((p[0], -.02, p[1]), (q[0], -.02, q[1]), .1)
    for x in [(-W2) + i * W2 * 2 / 12 for i in range(1, 12)]:
        if abs(x) < 1.2: z0 = 3.15
        else: z0 = .86
        bar((x, 0, z0), (x, 0, top + math.sqrt(max(0, 1 - (x / W2) ** 2)) * W2 * .93), .032)
    for z in (1.9, 3.0, 4.2, 5.4):
        half = W2 if z <= top else W2 * math.sqrt(max(0, 1 - ((z - top) / (W2 * .93)) ** 2))
        for q in (-1, 1): bar((q * (1.1 if z < 3 else 0), 0, z), (q * half, 0, z), .045 if z != 3.0 else .08)
    # Curls along the ridge line, and a lantern on top.
    for k in range(3, 24, 2): x, z = arc(0, top, W2 + .18, 0, 180, 26, .955)[k]; m.ball(.085, (x, -.02, z), iron, n=8)
    m.box((1.5, 2.6, .7), (0, 1.6, 6.85), "9fcfc0", "pane", edge=0)
    for x in (-.75, -.25, .25, .75): bar((x, .28, 6.5), (x, .28, 7.2), .04)
    m.box((1.8, 2.9, .12), (0, 1.6, 7.25), iron, edge=.04, seg=1); m.box((1.3, 2.4, .3), (0, 1.6, 7.42), "6fae9c", "matt", edge=.03, seg=1, taper=.5)
    # The door stands in a porch of its own.
    for q in (-1, 1): m.box((.12, 1.0, 3.0), (q * .97, .45, 1.5), iron, edge=.02, seg=1)
    prism(m, [(-1.25, 2.95), (1.25, 2.95), (0, 3.75)], -.35, .9, iron); prism(m, [(-.85, 3.04), (.85, 3.04), (0, 3.58)], -.37, -.34, "9fcfc0", "pane")
    door(m, 0, "3f8f6a", 1.7, 2.6, y=-.02, name="garden")
    m.box((5.0, .14, .66), (0, -.34, 4.15), "3f8f6a", "toy", edge=.05, seg=2); m.box((5.12, .1, .78), (0, -.3, 4.15), GILT, "gold", edge=.05, seg=2)
    # The biggest sunflower in town grows out of the roof.
    m.tube([(1.7, .6, 5.6), (1.9, .2, 6.8), (1.75, -.2, 7.7), (1.55, -.45, 8.2)], .1, "4f9a4c", "matt", 9); m.leaf(1.1, .32, (1.87, .1, 6.9), (0, -20, 10), "5fae58", .5, "matt"); m.leaf(1.0, .3, (1.84, .1, 7.2), (0, -25, 170), "4f9a4c", .5, "matt")
    f = Matrix.Translation((1.5, -.55, 8.3)) @ Euler((math.radians(72), 0, math.radians(-8))).to_matrix().to_4x4()
    for ring, n, c in ((.62, 18, "ffc22e"), (.5, 14, "ffb010")):
        for k in range(n): a = k / n * TAU; p = f @ Vector((math.cos(a) * ring, math.sin(a) * ring, .02 if ring > .6 else .06)); m.ball(.27, p, c, "matt", scale=(1.25, .42, .2), rot=(72, 0, -8) if False else tuple(math.degrees(x) for x in (f.to_3x3() @ Matrix.Rotation(a, 3, "Z")).to_euler()), n=8)
    m.ball(.44, f @ Vector((0, 0, .08)), "6b4022", "matt", scale=(1, 1, .42), rot=tuple(math.degrees(x) for x in f.to_euler()), n=18, paint=lambda p: "7d4d28" if (int(p.x * 22) + int(p.y * 22)) % 2 else "54301a")


def lab():
    w = W["lab"] = 7.4; m = Model("house_lab", 0, .6); wall, trim, glow = "e4eef2", "4f6f9c", "7be08a"
    body(m, w, 5.6, wall, hole=(-.9, 1.9, 2.6))
    for z in (.5, .66, 3.0, 5.3): m.box((w + .06, .12, .09), (0, -.02, z), trim, "toy", edge=.01, seg=1)
    door(m, -.9, "4f6f9c", 1.9, 2.6, name="lab")
    m.box((2.9, .9, .16), (-.9, -.4, 2.84), trim, "toy", edge=.07, seg=2); m.box((3.0, .96, .05), (-.9, -.42, 2.84), CHROME, "gloss", edge=.02, seg=1)
    # Portholes, one with something green going on behind it.
    for x, z, c in ((-2.85, 1.75, "7fa3bd"), (-2.85, 4.25, "7fa3bd"), (-.9, 4.25, "7fa3bd"), (.75, 1.9, glow)):
        m.lathe([(.5, 0), (.62, 0), (.62, .1), (.5, .12)], (x, 0, z), CHROME, "gloss", (90, 0, 0), 26); m.lathe([(0, 0), (.51, 0), (.51, .04), (0, .04)], (x, 0, z), c, "pane" if c != glow else "glow", (90, 0, 0), 26)
        for k in range(6): a = k / 6 * TAU; m.ball(.035, (x + math.cos(a) * .56, -.12, z + math.sin(a) * .56), trim, n=6)
    # A round tower with an observatory on it.
    x = 2.35; m.lathe([(0, 0), (1.35, 0), (1.35, 6.3), (0, 6.3)], (x, .55, 0), "f6fafb", "matt", n=36)
    for z in (.58, 3.0, 5.3, 6.2): m.lathe([(1.35, -.05), (1.4, -.04), (1.4, .04), (1.35, .05)], (x, .55, z), trim, "toy", n=36)
    for z in (1.9, 4.2):
        for k in range(-2, 3): a = -math.pi / 2 + k * .42; m.box((.5, .06, 1.2), (x + math.cos(a) * 1.35, .55 + math.sin(a) * 1.35, z), "7fa3bd", "pane", (0, 0, math.degrees(a) + 90), edge=0)
    m.lathe([(1.5, 0), (1.5, .16), (1.42, .2)], (x, .55, 6.28), CHROME, "gloss", n=36); m.lathe([(0, 0), (1.5, 0)], (x, .55, 6.28), CHROME, "gloss", n=36)
    m.lathe([(1.42, 0), (1.38, .35), (1.18, .8), (.85, 1.15), (.45, 1.36), (0, 1.43)], (x, .55, 6.46), "8fb4c8", "gloss", n=36)
    for k in range(7): a = math.radians(10 + k * 13); b = math.radians(23 + k * 13); m.tube([(x - .02, .55 - math.cos(a) * 1.44, 6.46 + math.sin(a) * 1.45), (x - .02, .55 - math.cos(b) * 1.44, 6.46 + math.sin(b) * 1.45)], .17, "33445c", "matt", 6)
    m.tube([(x, .1, 7.1), (x, -.95, 7.75)], .24, "f6fafb", "toy", 16, .2); m.tube([(x, -.9, 7.72), (x, -1.45, 8.06)], .2, trim, "toy", 16, .27); m.lathe([(0, 0), (.24, 0), (.24, .02), (0, .02)], (x, -1.46, 8.065), "ffe9b0", "glow", (58, 0, 0), 16)
    # A flask as tall as a door, always on the boil.
    m.box((w - 2.6, 3, .2), (-1.3, 1.5, 5.7), trim, "toy", edge=.04, seg=1); fx = -1.7
    for k in range(3): a = k / 3 * TAU + .5; m.tube([(fx + math.cos(a) * .85, .5 + math.sin(a) * .7, 5.75), (fx + math.cos(a) * .6, .5 + math.sin(a) * .5, 6.3)], .05, "33445c", "toy", 7)
    m.lathe([(.74, 0), (.78, .04), (.74, .08)], (fx, .5, 6.28), "33445c", "toy", n=24)
    m.lathe([(0, 0), (.6, 0), (.95, .14), (.98, .3), (.82, .74), (0, .74)], (fx, .5, 6.34), "58d070", "gloss", n=32)
    m.lathe([(.84, .72), (.3, 1.75), (.28, 2.3), (.4, 2.36), (.4, 2.44), (.26, 2.44)], (fx, .5, 6.34), "cfeef0", "gloss", n=32)
    for k, (dx, z, q) in enumerate(((-.05, 8.95, .2), (.24, 9.25, .15), (-.25, 9.45, .24), (.1, 9.8, .13), (.38, 9.75, .09))): m.ball(q, (fx + dx, .5, z), glow, "glow", n=12)
    m.tube([(.4, 1.2, 5.8), (.4, 1.2, 7.6)], .04, "33445c", "toy", 6); [m.lathe([(q, -.025), (q + .03, 0), (q, .025)], (.4, 1.2, z), TANG, "toy", n=18) for q, z in ((.34, 6.6), (.26, 6.95), (.18, 7.3))]; m.ball(.12, (.4, 1.2, 7.68), TANG, "glow", n=10)
    m.box((4.0, .14, .62), (-1.5, -.1, 3.42), trim, "toy", edge=.05, seg=2); m.box((4.1, .1, .72), (-1.5, -.07, 3.42), CHROME, "gloss", edge=.05, seg=2)


CORNER = [("grocer", grocer), ("museum", museum), ("garden", garden), ("lab", lab)]
for _, f in CORNER: f()
W["arch"] = 5.4; gateway("house_arch2", "d9b4b0", "6f7690")

# ---------- boards round what isn't open yet. A poster goes on them, drawn by the game ----------
for n, x, wide, tall, cols in (("museum", 0, 5.4, 2.9, ("d8c08a", "cdb27a")), ("garden", 0, 4.6, 2.7, ("8fbf9c", "82b290")), ("lab", -.9, 4.3, 2.7, ("a9bccb", "9cb0c0"))):
    m = Model("hoard_" + n, .25, .3); out, r = (-1.75 if n == "museum" else -1.15), random.Random(len(n))
    k, k1 = 0, round(wide / .36)
    for k in range(k1): h = tall + r.uniform(-.06, .06); m.box((wide / k1 - .012, .06, h), (x - wide / 2 + (k + .5) * wide / k1, out, h / 2 + .03), cols[k % 2], "matt", (0, r.uniform(-.5, .5), 0), edge=.01, seg=1)
    for q in (-1, 1):
        for j in range(3): m.box((.06, abs(out) / 3 - .012, tall), (x + q * wide / 2, out + (j + .5) * abs(out) / 3, tall / 2 + .03), cols[j % 2], "matt", edge=.01, seg=1)
        m.box((.14, .14, tall + .24), (x + q * wide / 2, out, tall / 2 + .12), CREAM, "toy", edge=.03, seg=1); m.lathe([(0, 0), (.1, 0), (.11, .1), (0, .22)], (x + q * wide / 2, out, tall + .24), TANG, "glow", n=10)
    for z in (.5, tall - .25): m.box((wide + .1, .05, .13), (x, out - .05, z), CREAM, "matt", edge=.01, seg=1)
    # Somebody is still at it: a ladder, a bucket of paint, and a hole to look through.
    lx = x + wide / 2 - .55
    for q in (-1, 1): m.tube([(lx + q * .2, out - .75, 0), (lx + q * .17, out - .1, tall + .3)], .03, "b0743f", "matt", 6)
    for j in range(7): t = (j + .7) / 7.4; m.tube([(lx - .2, out - .75 + .65 * t, (tall + .3) * t), (lx + .2, out - .75 + .65 * t, (tall + .3) * t)], .022, "c98f55", "matt", 5)
    m.lathe([(0, 0), (.15, 0), (.17, .28), (.15, .28), (.14, .24), (0, .24)], (lx - .55, out - .4, 0), CHROME, "gloss", n=14); m.lathe([(0, .245), (.145, .245)], (lx - .55, out - .4, 0), TANG, "gloss", n=14)
    m.lathe([(0, 0), (.1, 0), (.1, .012), (0, .012)], (x - wide / 2 + .5, out - .03, 1.5), "2a2024", "matt", (90, 0, 0), 14)

# ---------- the bandstand. What is over his head is a model of its own, so that the game can take it away when he is behind it ----------
m = Model("bandstand", .45, .5); R8 = 1.95
ring = lambda q, a=0: [(math.cos((i + .5) / 8 * TAU + a) * q, math.sin((i + .5) / 8 * TAU + a) * q) for i in range(8)]
m.lathe([(0, 0), (2.2, 0), (2.2, .42), (2.28, .46), (2.28, .54), (0, .54)], col="f4ebdc", mat="toy", n=8, rot=(0, 0, 22.5)); m.lathe([(0, .545), (2.16, .545)], col="c98f55", mat="toy", n=8, rot=(0, 0, 22.5))
for i, (x, y) in enumerate(ring(2.06)): m.box((.1, 1.45, .36), (math.cos(i / 8 * TAU) * 2.05, math.sin(i / 8 * TAU) * 2.05, .24), TEAL, "toy", (0, 0, i * 45), edge=.02, seg=1)
for k in range(2): m.box((1.3, .34, .18 * (k + 1)), (0, -2.55 + k * .3, .09 * (k + 1)), "e6dac8", "matt", edge=.02, seg=1)
# What breaks is made one by one, and stands on the platform: a post, a stretch of railing, and what the band left behind.
m = Model("bandpost", .2, .3); m.lathe([(0, 0), (.1, 0), (.1, .12), (.055, .18), (.045, 1.9), (.09, 1.98), (0, 2.0)], col=CREAM, n=10)
m = Model("bandrail", .2, .3); hw = R8 * math.sin(TAU / 16)
for z in (.18, .62): m.tube([(-hw, 0, z), (hw, 0, z)], .03, CREAM, n=6)
for k in range(1, 6): x = hw * (k / 3 - 1); m.tube([(x, 0, .18), (x, 0, .62)], .018, GILT, "gold", 5)
# The band is at lunch.
m = Model("tuba", .3, .3)
m.lathe([(0, 0), (.15, 0), (.16, .04), (.05, .1), (0, .1)], col=GILT, mat="gold", n=14)
m.tube([(math.cos(a) * .27, 0, .4 + math.sin(a) * .3) for a in [k / 12 * 5.2 - 1.2 for k in range(13)]], .06, GILT, "gold", 9, .1); m.lathe([(.09, 0), (.12, .2), (.2, .36), (.42, .5), (.44, .52), (.4, .5), (.1, .2)], (-.07, 0, .54), GILT, "gold", (-12, -14, 0), 22)
for k in range(3): m.tube([(.02 + k * .09, -.07, .32), (.02 + k * .09, -.07, .52)], .03, CREAM, "toy", 7); m.ball(.035, (.02 + k * .09, -.07, .54), CREAM, n=7)
m = Model("music", .2, .3)
m.lathe([(0, 0), (.17, 0), (.17, .025), (.03, .05), (0, .05)], col="3a3a44", n=12); m.tube([(0, 0, .03), (0, 0, .82)], .022, "3a3a44", "toy", 6)
m.box((.46, .04, .34), (0, 0, .92), "3a3a44", "toy", (-24, 0, 0), edge=.01, seg=1); m.box((.36, .02, .27), (0, -.035, .932), "fffaf0", "matt", (-24, 0, 0), edge=0)
m = Model("bandroof", .2, .4)
eave, top = ring(2.3), 3.5
m.lathe([(2.3, 2.52), (2.36, 2.56), (2.3, 2.62), (2.05, 2.66)], col=CREAM, n=8, rot=(0, 0, 22.5))
for i in range(16):
    # A tent of stripes, two for each side.
    bm = bmesh.new(); e = lambda t: Vector((math.cos(t) * 2.32, math.sin(t) * 2.32, 0)); a0, a1 = [(i + j) / 16 * TAU + TAU / 16 for j in (0, 1)]
    rows = [(1, 2.6), (.72, 2.82), (.42, 3.16), (.16, 3.6), (.03, 3.84)]; vs = [[bm.verts.new((*(e(t) * k).xy, z)) for t in (a0, a1)] for k, z in rows] + [[bm.verts.new((*(e(t) * k).xy, z - .03)) for t in (a0, a1)] for k, z in rows]
    for j in range(4): bm.faces.new([vs[j][0], vs[j][1], vs[j + 1][1], vs[j + 1][0]]); bm.faces.new([vs[j + 5][0], vs[j + 5][1], vs[j + 6][1], vs[j + 6][0]]); [bm.faces.new([vs[j][s], vs[j + 1][s], vs[j + 6][s], vs[j + 5][s]]) for s in (0, 1)]
    bm.faces.new([vs[0][0], vs[0][1], vs[5][1], vs[5][0]]); bm.faces.new([vs[4][0], vs[4][1], vs[9][1], vs[9][0]]); m.bm(bm, TEAL if i % 2 else CREAM, "toy", (0, 0, 0), (0, 0, 0), False)
    t = (a0 + a1) / 2; m.lathe([(0, 0), (.45, 0), (.45, .03), (0, .03)], (math.cos(t) * 2.3, math.sin(t) * 2.3, 2.57), TANG if i % 2 else CREAM, "toy", (90, 0, math.degrees(t) + 90), 14, scale=(1, .62, 1))
m.lathe([(0, 3.78), (.12, 3.8), (.16, 3.9), (.08, 3.98), (.05, 4.1), (.11, 4.2), (.05, 4.34), (0, 4.5)], col=GILT, mat="gold", n=14)
# Lights along the eaves, and on strings out to where the lamps stand.
for i in range(32): t = i / 32 * TAU; m.ball(.055, (math.cos(t) * 2.34, math.sin(t) * 2.34, 2.34), ("ffe08a", "ffb46a", "fff1c4")[i % 3], "glow", n=8)

# ---------- the town behind it ----------
def backdrop(name, seed, ends, far_=True):
    global back, tr
    back, tr = Model(name, 0, 1), random.Random(seed); a, k = -1.62, 2
    while a < 1.62:
        w = tr.uniform(4.3, 6.2); half = math.atan(w / 2 / 25); a += half
        terrace(a, 24.8 + tr.uniform(-.5, 1.2), w, tr.uniform(8.6, 11.4), WALLS[(k * 3) % 7], ROOFS[(k * 2 + 1) % 4], .24, kind=(1, 0, 2, 0, 1, 2, 0)[k % 7]); a += half + .004; k += 1
    for q, start in zip((-1, 1), ends):
        a = start
        for k, (w, h) in enumerate(((5.6, 7.4), (5.4, 6.6), (5.8, 7.8))):
            half = math.atan(w / 2 / 17.6); a += half; terrace(q * a, 17.6, w, h, WALLS[(k * 2 + 3 + (q > 0)) % 7], ROOFS[(k + (q > 0)) % 4], .04, low=1.0, kind=(0, 2, 0)[k]); a += half
    for k in range(15): a = -1.5 + k * .215 + tr.uniform(-.05, .05); r = tr.uniform(31.5, 33.5); back.ball(1.3, (math.sin(a) * r, math.cos(a) * r, tr.uniform(8.5, 11)), far(tr.choice(("5f9a58", "4f8a5a", "7aa860"))), "matt", scale=(1, 1, 3.2), n=10)
    for k in range(9): a = -1.6 + k * .4; back.ball(11, (math.sin(a) * 46, math.cos(a) * 46, 0), mix(("8fb87a", "7fae86", "a3c07e")[k % 3], HAZE, .5), "matt", scale=(1, 1, tr.uniform(.9, 1.35)), n=20)
half = sum(math.atan(w / 2 / 17.5) for w in W.values())
backdrop("town2", 33, (half, half))
# The same clock tower, now from the other side.
x, y = math.sin(-.52) * 34, math.cos(-.52) * 34
back.box((3.2, 3.2, 17), (x, y, 8.5), far("e6d2b4"), "matt", (0, 0, 30), edge=0); back.box((3.8, 3.8, .45), (x, y, 17), far("fbf0df"), "matt", (0, 0, 30), edge=0); back.lathe([(0, 0), (2.2, 0), (2.1, .9), (1.5, 1.9), (.6, 2.5), (.5, 3.3), (.7, 3.4), (.1, 4.6), (0, 5.4)], (x, y, 17.2), far("4f9a8c"), "matt", n=8)
fx, fy = x + math.sin(.52) * 1.66, y - math.cos(.52) * 1.66
back.lathe([(0, 0), (1.15, 0), (1.15, .1), (0, .1)], (fx, fy, 15.1), far("c89a3a"), "matt", (90, 0, 30), 24); back.lathe([(0, 0), (.98, 0), (.98, .16), (0, .16)], (fx, fy, 15.1), far("fffaf0"), "matt", (90, 0, 30), 24)

fx, fy = x + math.sin(.52) * 1.9, y - math.cos(.52) * 1.9
back.box((.12, .06, .8), (fx, fy, 15.45), "4a4458", "matt", (0, 0, 30), edge=0); back.box((.55, .06, .12), (fx + math.cos(.52) * .25, fy + math.sin(.52) * .25, 15.1), "4a4458", "matt", (0, 0, 30), edge=0)

for n, w in W.items(): paving("pave_" + n, w)

# The manager of Fine Foods, out on the pavement for some air.
person("keep_grocery", "e8743b", "f0c4a0", "b9b4ae", ("paper", "fffaf0"), "2f5f66", apron="fffaf0", tash="b9b4ae")

# What his stars have done to it: see street.py.
CLIP["grocer"] = 1.1
harm("grocer", [(-2.6, 1.66, 2.9, 1.7, .5), (2.6, 1.66, 2.9, 1.7, .5)], 0, 3.5, 1.25)
