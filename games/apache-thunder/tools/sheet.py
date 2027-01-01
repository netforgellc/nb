"""Draws the maps saved by `npm run maps -- <count> <first seed> <folder>` on one sheet.

    uv run --with pillow --with numpy python tools/sheet.py <folder> <out.png> [columns] [pixels each]
"""
import glob
import json
import sys

import numpy as np
from PIL import Image, ImageDraw

folder, out = sys.argv[1:3]
cols, size = int(sys.argv[3]) if len(sys.argv) > 3 else 3, int(sys.argv[4]) if len(sys.argv) > 4 else 640
KIND = {"home": "#7ff0e6", "town": "#ffffff", "base": "#ff4a2a", "depot": "#ff9a3a", "power": "#ffe04a", "sam": "#ff2a7a", "radar": "#c08aff", "mast": "#8ab4ff", "prison": "#ff7a5a", "port": "#ff4a2a", "checkpoint": "#e0a060", "crash": "#7ff0e6", "landmark": "#d0d0d0"}
done = []
for f in sorted(glob.glob(folder + "/*.json"), key=lambda p: int(p.split("/")[-1][:-5])):
    j = json.load(open(f))
    n, half = j["side"], j["half"]
    h = np.frombuffer(open(f[:-4] + "h", "rb").read(), "<f4").reshape(n, n)
    p = np.frombuffer(open(f[:-4] + "p", "rb").read(), "u1").reshape(n, n, 4) / 255
    m = np.frombuffer(open(f[:-4] + "m", "rb").read(), "u1").reshape(n, n, 4) / 255
    gz, gx = np.gradient(h, j["half"] * 2 / (n - 1))
    light = np.clip(0.86 + gx * 0.75 + gz * 0.35, 0.3, 1.5)[..., None] * (0.55 + 0.45 * m[..., 2:3])
    steep = np.clip((np.hypot(gx, gz) - 0.45) * 2.5, 0, 1)[..., None]
    mixin = lambda a, c, k: a * (1 - k) + np.array(c) * k
    c = np.ones((n, n, 3)) * [196, 158, 108]
    c = mixin(c, [178, 128, 84], np.clip((h - 13) / 8, 0, 1)[..., None])
    c = mixin(c, [150, 92, 62], np.clip((h - 27) / 8, 0, 1)[..., None])
    c = mixin(c, [206, 150, 104], np.clip((h - 45) / 6, 0, 1)[..., None])
    c = mixin(c, [206, 184, 140], m[..., 1:2] * 0.8)
    c = mixin(c, [112, 112, 58], p[..., 2:3] * 0.7)
    c = mixin(c, [150, 122, 88], p[..., 3:4] * 0.8)
    c = mixin(c, [96, 116, 50], (m[..., 0:1] > 0.16) * 0.8)
    c = mixin(c, [222, 176, 110], ((m[..., 0:1] > 0) & (m[..., 0:1] < 0.16)) * 0.6)
    c = mixin(c, [150, 92, 58], steep)
    c = mixin(c, [110, 84, 58], p[..., 1:2] * 0.8)
    c = mixin(c, [48, 44, 42], p[..., 0:1])
    c *= light
    deep = np.clip(-h / 7, 0, 1)[..., None]
    c = np.where(h[..., None] < 0, np.array([86, 152, 146]) * (1 - deep) + np.array([24, 66, 92]) * deep, c)
    im = Image.fromarray(np.clip(c, 0, 255).astype("u1")).resize((size, size), Image.LANCZOS)
    d = ImageDraw.Draw(im)
    at = lambda x, z: ((x + half) / half / 2 * size, (z + half) / half / 2 * size)
    for b in j["blocks"]:
        x, y = at(b["x"], b["z"])
        r = max(1, size / 2400 * 3)
        d.rectangle((x - r, y - r, x + r, y + r), fill="#5a3a26" if b["top"] < 60 else "white")
    for b in j["bridges"]:
        x, y = at(b["x"], b["z"])
        d.ellipse((x - 3, y - 3, x + 3, y + 3), outline="white")
    for s in j["sites"]:
        x, y = at(s["x"], s["z"])
        d.ellipse((x - 4, y - 4, x + 4, y + 4), outline=KIND[s["kind"]], width=2)
        d.text((x + 6, y - 6), s["name"], fill=KIND[s["kind"]], stroke_width=1, stroke_fill="black")
    d.text((6, 4), "seed %s, try %d" % (f.split("/")[-1][:-5], j["tries"] + 1), fill="white", stroke_width=1, stroke_fill="black")
    done.append(im)
sheet = Image.new("RGB", (cols * size, -(-len(done) // cols) * size))
for i, im in enumerate(done):
    sheet.paste(im, (i % cols * size, i // cols * size))
sheet.save(out)
