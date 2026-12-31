"""The name of the game as a shop sign: writes tools/title.svg. Needs fonttools and brotli.

The game shows it as assets/title.webp, 1500 wide with a clear background, taken from the svg in a browser. The svg itself
is far too slow to draw: 19 outlines and a soft shadow, again for every frame while the page starts.
"""
import os
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
font = TTFont(os.path.join(HERE, "../assets/fonts/playball.woff2"))
SIZE, TEXT, DEEP = 200, "Nice Things", 14
k = SIZE / font["head"].unitsPerEm
glyphs, cmap = font.getGlyphSet(), font.getBestCmap()
names = [cmap[ord(c)] for c in TEXT]
wide = sum(glyphs[n].width for n in names) * k
x, d = 500 - wide / 2, ""
for n in names:
    pen = SVGPathPen(glyphs, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
    glyphs[n].draw(TransformPen(pen, (k, 0, 0, -k, x, 190)))
    d += pen.getCommands()
    x += glyphs[n].width * k
use = lambda width, color, dy=0: f'<use href="#n" fill="{color}" stroke="{color}" stroke-width="{width * SIZE:g}"{f' y="{dy}"' if dy else ""}/>'
# From the back to the front: the side of the sign, wine, gold, wine, and the cream letters themselves.
rows = [use(0.2, "#4a1420", dy) for dy in range(DEEP, 0, -1)] + [use(*r) for r in ((0.2, "#6d1c30"), (0.135, "#e3b64f"), (0.1, "#8f2640"), (0.042, "url(#c)"))]
svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 290" width="1000" height="290"><defs><linearGradient id="c" gradientUnits="userSpaceOnUse" x1="0" y1="30" x2="0" y2="230"><stop offset=".1" stop-color="#fff"/><stop offset=".5" stop-color="#fdf5e6"/><stop offset=".9" stop-color="#ecd9b4"/></linearGradient><filter id="s" x="-5%" y="-10%" width="110%" height="130%"><feDropShadow dx="0" dy="10" stdDeviation="7" flood-color="#1a0a10" flood-opacity=".65"/></filter><path id="n" d="{d}"/></defs><g stroke-linejoin="round" filter="url(#s)">{"".join(rows)}</g></svg>
"""
open(os.path.join(HERE, "title.svg"), "w", encoding="utf8").write(svg)
print(len(svg), "bytes,", round(wide), "wide")
