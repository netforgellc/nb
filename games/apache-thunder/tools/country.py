"""Joins maps of the four zones into one satellite photo for the campaign map.

    python3 tools/country.py <folder with chart_coast.png, chart_canyon.png, chart_delta.png, chart_oil.png> <output.webp>

The charts are the game's own maps (`drawMap`), 600 pixels square. Needs numpy and Pillow.
"""
import sys

import numpy as np
from PIL import Image, ImageFilter

W, H, T = 1600, 1000, 430
# Upper left corner of each zone. The river of the coast runs on into the canyons
PLACE = {"coast": (150, 70), "canyon": (610, 62), "delta": (840, 545), "oil": (150, 545)}
r = np.random.default_rng(5)


def noise(size, blur=0):
    """Smooth hills, `size` pixels across, from 0 to 1."""
    w, h = int(W / size) + 3, int(H / size) + 3
    im = Image.fromarray((r.random((h, w)) * 255).astype(np.uint8)).resize((int(w * size), int(h * size)), Image.BICUBIC)
    return np.asarray(im, float)[:H, :W] / 255


def hills(size, n=5):
    return sum(noise(size / 2**i) / 2**i for i in range(n)) / sum(1 / 2**i for i in range(n))


step = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((v - a) / (b - a), 0, 1))
mix = lambda a, b, k: a + (b - a) * k[..., None]
rgb = lambda *c: np.array(c, float)
y, x = np.mgrid[0:H, 0:W].astype(float)
wob = hills(120) - 0.5
# Meters of land behind the shore, more or less: sea in the west, and in the south below the delta
west = x - (214 + wob * 90)
south = (H - 54 + wob * 60) - y
south = np.where(x < 560, 900, south) + step(700, 560, x) * 500
shore = np.minimum(west, south)

h = hills(150, 6) + 0.6 * np.abs(hills(210, 5) - 0.5)
rough = step(560, 760, x) * step(620, 500, y)
gy, gx = np.gradient(h * (26 + rough * 34))
light = np.clip(1 + (-gx * 0.75 - gy * 0.65), 0.55, 1.5)
sand = mix(rgb(178, 142, 98)[None, None], rgb(146, 92, 60), step(300, 560, x + wob * 200))
green = step(330, 170, np.hypot((x - 1055) * 0.75, y - 790) + wob * 160)
land = mix(sand, rgb(88, 110, 52), green * 0.95)
land = land * (0.86 + 0.28 * hills(26, 3))[..., None] * light[..., None]
deep = mix(rgb(52, 122, 134)[None, None], rgb(18, 52, 82), step(0, -120, shore))
out = mix(deep, land, step(-3, 3, shore))
out = mix(out, rgb(208, 196, 160), step(9, 1, np.abs(shore)) * 0.5)

charts = {k: np.asarray(Image.open(f"{sys.argv[1]}/chart_{k}.png").convert("RGB").resize((T, T), Image.LANCZOS), float) for k in PLACE}
# The oil fields are drawn as by night. In a photo it is day everywhere
charts["oil"] = np.clip(charts["oil"] * (charts["coast"].mean((0, 1)) / charts["oil"].mean((0, 1))), 0, 255)
v, u = np.mgrid[0:T, 0:T].astype(float)
for k, (px, py) in PLACE.items():
    edge = np.minimum(np.minimum(u, T - 1 - u), np.minimum(v, T - 1 - v))
    e = edge + (hills(60)[:T, :T] - 0.5) * 46
    a = step(4, 44, e) * step(0, 10, edge)
    h1, w1 = min(T, H - py), min(T, W - px)
    out[py:py + h1, px:px + w1] = mix(out[py:py + h1, px:px + w1], charts[k][:h1, :w1] * 0.97, a[:h1, :w1])

# Clouds, thick over the east, where nobody has been yet
c = hills(230, 6)
cloud = step(0.56, 0.72, c + step(1120, 1420, x) * step(620, 380, y) * 0.24 - 0.02) * 0.9
# None over the ground you are here to look at
for px, py in PLACE.values():
    cloud = cloud * (1 - 0.94 * step(90, -40, np.maximum(np.abs(x - px - T / 2), np.abs(y - py - T / 2)) - T / 2 + 20))
shade = np.roll(cloud, (16, 20), (0, 1))
out = out * (1 - 0.32 * shade)[..., None]
out = mix(out, rgb(238, 238, 232), cloud * (0.75 + 0.25 * hills(40, 3)))
# A camera a long way up: a little haze and grain
out = out * 0.94 + rgb(120, 140, 160) * 0.05 + r.normal(0, 2.2, (H, W, 1))
im = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).filter(ImageFilter.UnsharpMask(1.2, 60, 2))
im.save(sys.argv[2], quality=78, method=6)
