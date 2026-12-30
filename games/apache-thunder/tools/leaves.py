"""Draws public/leaves.webp: four sprigs of leaves for the cards that make up a tree's canopy.

    python leaves.py ../public/leaves.webp        (needs numpy and pillow)

Red is how light a leaf is, green where there is a leaf at all, blue how yellow it is. The models bring the color itself.
"""
import math
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

CELL, UP = 256, 4
S = CELL * UP
sheet = Image.new("RGB", (CELL * 2, CELL * 2))
for cell in range(4):
    r = random.Random(40 + cell)
    light, mask, hue = (Image.new("L", (S, S), c) for c in (150, 0, 110))
    draw = [ImageDraw.Draw(i) for i in (light, mask, hue)]
    # From the back to the front: dark ones round the edge first, light ones in the middle last
    leaves = []
    for k in range(120):
        d = 0.80 * math.sqrt((k + 0.5) / 120) * r.uniform(0.86, 1.06)
        leaves.append((d, k * 2.39996 + r.uniform(-0.3, 0.3)))
    leaves.sort(key=lambda q: -q[0] + r.uniform(-0.35, 0.35))
    for n, (d, a) in enumerate(leaves):
        x, y = S / 2 + math.cos(a) * d * S * 0.46, S / 2 + math.sin(a) * d * S * 0.46
        t = a + r.gauss(0, 0.6)
        L, w = S * r.uniform(0.085, 0.125), S * r.uniform(0.026, 0.036)
        side = [(q, math.sin(math.pi * q ** 0.8) * w) for q in [i / 9 for i in range(10)]]
        def at(q, o):
            return (x + math.cos(t) * (q - 0.35) * L - math.sin(t) * o, y + math.sin(t) * (q - 0.35) * L + math.cos(t) * o)
        shape = [at(q, o) for q, o in side] + [at(q, -o) for q, o in side[::-1]]
        v = int(95 + 120 * n / len(leaves) + r.uniform(-25, 25))
        half = [at(q, o) for q, o in side] + [at(q, 0) for q, _ in side[::-1]]
        for dr, c in zip(draw, (v, 255, int(r.uniform(40, 200)))):
            dr.polygon(shape, fill=c)
        draw[0].polygon(half, fill=min(255, v + 22))  # one half catches more light
        draw[0].line([at(0.05, 0), at(0.95, 0)], fill=max(0, v - 25), width=UP)
    # Spread the shade past the edges, so that no border shows when it is drawn small
    m = np.asarray(mask, float)[..., None] / 255
    c = np.stack([np.asarray(light, float), np.asarray(hue, float)], -1)
    blur = lambda z: np.asarray(Image.fromarray(z.clip(0, 255).astype("uint8")).filter(ImageFilter.GaussianBlur(S / 40)), float)
    near = np.stack([blur(c[..., i] * m[..., 0]) for i in range(2)], -1) / np.maximum(blur(m[..., 0] * 255)[..., None] / 255, 0.02)
    c = c * m + near.clip(0, 255) * (1 - m)
    out = Image.fromarray(np.stack([c[..., 0], m[..., 0] * 255, c[..., 1]], -1).clip(0, 255).astype("uint8")).resize((CELL, CELL), Image.LANCZOS)
    sheet.paste(out, ((cell % 2) * CELL, (cell // 2) * CELL))
sheet.save(sys.argv[1], quality=82, method=6)
