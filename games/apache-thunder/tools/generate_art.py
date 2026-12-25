"""Deterministic, original PNG production pipeline for ART_REQUEST.md.

Uses only Pillow. Every output path and dimension is verified after generation.
Run: python tools/generate_art.py
"""
from __future__ import annotations

import re
from math import cos, pi, sin
from pathlib import Path
from random import Random
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "assets"
R = Random(482901)

# Palette: sun-bleached desert military. Colours intentionally reused across
# every asset to keep the generated set coherent.
SAND = (202, 166, 105, 255)
SAND_LIGHT = (230, 199, 137, 255)
SAND_DARK = (150, 113, 70, 255)
OLIVE = (82, 91, 61, 255)
OLIVE_LIGHT = (126, 133, 84, 255)
GUN = (45, 53, 55, 255)
GUN_LIGHT = (89, 101, 102, 255)
STEEL = (122, 130, 126, 255)
RUST = (138, 72, 47, 255)
RED = (204, 67, 52, 255)
RED_DARK = (119, 37, 33, 255)
TEAL = (45, 188, 188, 255)
TEAL_DARK = (21, 99, 108, 255)
GOLD = (243, 191, 66, 255)
WHITE = (242, 238, 219, 255)
BLACK = (22, 23, 21, 255)
SMOKE = (83, 81, 74, 210)
WATER = (40, 116, 137, 255)
WATER_DARK = (25, 76, 94, 255)


def rgba(size, color=(0, 0, 0, 0)):
    return Image.new("RGBA", size, color)


def save(img: Image.Image, rel: str):
    path = OUT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, "PNG")


def d(img):
    return ImageDraw.Draw(img)


def rect(draw, box, fill, outline=None, width=1, radius=0):
    if radius:
        draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)
    else:
        draw.rectangle(box, fill=fill, outline=outline, width=width)


def poly(draw, pts, fill, outline=None, width=1):
    draw.polygon(pts, fill=fill)
    if outline:
        draw.line([*pts, pts[0]], fill=outline, width=width, joint="curve")


def ellipse(draw, box, fill, outline=None, width=1):
    draw.ellipse(box, fill=fill, outline=outline, width=width)


def line(draw, pts, fill, width=1):
    draw.line(pts, fill=fill, width=width, joint="curve")


def shadow(size, bbox=None, alpha=80, blur=5, offset=(0, 5)):
    w, h = size
    layer = rgba(size)
    draw = d(layer)
    if bbox is None:
        bbox = (w * .16, h * .18, w * .84, h * .82)
    x0, y0, x1, y1 = bbox
    ellipse(draw, (x0 + offset[0], y0 + offset[1], x1 + offset[0], y1 + offset[1]), (24, 22, 16, alpha))
    return layer.filter(ImageFilter.GaussianBlur(blur))


def paste(dst, src, xy=(0, 0)):
    dst.alpha_composite(src, xy)


def glow(size, center, radius, color, strength=150):
    im = rgba(size)
    draw = d(im)
    x, y = center
    ellipse(draw, (x - radius, y - radius, x + radius, y + radius), (*color[:3], strength))
    return im.filter(ImageFilter.GaussianBlur(max(2, radius // 2)))


def bolt(draw, x, y, r, fill=GOLD):
    poly(draw, [(x, y-r), (x+r*.35, y-r*.12), (x+r*.06, y-r*.12), (x+r*.42, y+r),
                (x-r*.35, y+r*.18), (x-r*.07, y+r*.18)], fill, BLACK, 1)


def star(draw, x, y, r, fill=GOLD):
    pts = []
    for i in range(10):
        a = -pi/2 + i*pi/5
        rr = r if i % 2 == 0 else r*.42
        pts.append((x+cos(a)*rr, y+sin(a)*rr))
    poly(draw, pts, fill, BLACK, 1)


def metal_panel(draw, box, fill=GUN_LIGHT, edge=GUN, rivets=True, radius=5):
    rect(draw, box, fill, edge, 2, radius)
    x0, y0, x1, y1 = map(int, box)
    line(draw, [(x0+3, y0+3), (x1-3, y0+3)], (180, 176, 152, 130), 1)
    if rivets:
        for x, y in ((x0+5,y0+5),(x1-5,y0+5),(x0+5,y1-5),(x1-5,y1-5)):
            ellipse(draw, (x-1,y-1,x+1,y+1), STEEL, BLACK, 1)


def striped(draw, box, a=RED, b=WHITE, vertical=False, n=5):
    x0, y0, x1, y1 = map(int, box)
    for i in range(n):
        if vertical:
            xa = x0 + (x1-x0)*i/n; xb = x0 + (x1-x0)*(i+1)/n
            rect(draw, (xa,y0,xb,y1), a if i % 2 == 0 else b)
        else:
            ya = y0 + (y1-y0)*i/n; yb = y0 + (y1-y0)*(i+1)/n
            rect(draw, (x0,ya,x1,yb), a if i % 2 == 0 else b)


def rot_pts(pts, angle, cx, cy):
    c, s = cos(angle), sin(angle)
    return [(cx+(x-cx)*c-(y-cy)*s, cy+(x-cx)*s+(y-cy)*c) for x,y in pts]


def helicopter(size, enemy=False, damage=False):
    im = rgba((size, size)); draw = d(im); c = size/2
    body = RED_DARK if enemy else GUN
    body_hi = RUST if enemy else GUN_LIGHT
    # Tail boom, wings, fuselage pointing north.
    poly(draw, [(c-9,c+8),(c+9,c+8),(c+7,size-17),(c-7,size-17)], body, BLACK, 2)
    rect(draw, (c-16,size-24,c+16,size-17), body_hi, BLACK, 2, 2)
    line(draw, [(c,size-26),(c,size-10)], STEEL, 2)
    # Stub wings with weapon pylons.
    poly(draw, [(c-14,c-3),(c-60,c+13),(c-57,c+27),(c-9,c+18)], body_hi, BLACK, 2)
    poly(draw, [(c+14,c-3),(c+60,c+13),(c+57,c+27),(c+9,c+18)], body_hi, BLACK, 2)
    for x in (c-48, c+38):
        rect(draw, (x,c+11,x+12,c+28), OLIVE, BLACK, 2, 2)
        for yy in (c+14,c+20): ellipse(draw,(x+3,yy,x+6,yy+3),GOLD)
    # Tapered fuselage and nose.
    poly(draw, [(c-20,c+29),(c-23,c+2),(c-14,c-35),(c,c-55),(c+14,c-35),(c+23,c+2),(c+20,c+29)], body, BLACK, 2)
    poly(draw, [(c-12,c-26),(c,c-43),(c+12,c-26),(c+9,c+1),(c-9,c+1)], (51,91,105,255), STEEL, 1)
    line(draw, [(c,c-40),(c,c)], (142,188,197,180), 1)
    ellipse(draw, (c-16,c-5,c+16,c+25), body_hi, BLACK, 2)
    # Chin gun, rotor hub, tail rotor.
    line(draw, [(c,c-4),(c,c-27)], BLACK, 4)
    ellipse(draw, (c-6,c-6,c+6,c+6), STEEL, BLACK, 1)
    line(draw, [(c-12,size-20),(c+12,size-20)], STEEL, 2)
    line(draw, [(c,size-32),(c,size-8)], STEEL, 2)
    # plates / markings
    line(draw, [(c-14,c+8),(c+14,c+8)], body_hi, 2)
    if enemy:
        rect(draw, (c-4,c+12,c+4,c+20), RED, None, 0, 1)
    else:
        rect(draw, (c-4,c+12,c+4,c+20), TEAL, None, 0, 1)
    if damage:
        line(draw, [(c-15,c-12),(c-3,c-5),(c-15,c+3)], BLACK, 3)
        line(draw, [(c+12,c-5),(c+3,c+6)], BLACK, 3)
        paste(im, glow(im.size, (int(c+16), int(c-4)), 13, (255,88,20,255), 115))
        ellipse(d(im), (c+10,c-9,c+22,c+5), (238,94,31,220), GOLD, 1)
    return im

def helicopter_damage_overlay(size):
    """Only the battle damage layer; intended to alpha-composite over the body."""
    im = rgba((size, size))
    draw = d(im)
    c = size / 2
    # Damage is kept inside the airframe's established silhouette.
    line(draw, [(c - 15, c - 12), (c - 3, c - 5), (c - 15, c + 3)], (20, 18, 15, 230), 3)
    line(draw, [(c + 12, c - 5), (c + 3, c + 6)], (20, 18, 15, 230), 3)
    line(draw, [(c + 31, c + 12), (c + 44, c + 16)], (20, 18, 15, 210), 3)
    paste(im, glow(im.size, (int(c + 16), int(c - 4)), 13, (255, 88, 20, 255), 115))
    ellipse(draw, (c + 10, c - 9, c + 22, c + 5), (238, 94, 31, 220), GOLD, 1)
    smoke = rgba((size, size))
    smoke_draw = d(smoke)
    for x, y, radius, alpha in ((c + 18, c - 21, 8, 110), (c + 24, c - 34, 11, 80), (c + 17, c - 47, 14, 45)):
        ellipse(smoke_draw, (x - radius, y - radius, x + radius, y + radius), (54, 52, 48, alpha))
    paste(im, smoke.filter(ImageFilter.GaussianBlur(4)))
    return im


def rotor(size):
    im = rgba((size,size)); draw=d(im); c=size/2
    for ang in (0, pi/2, pi, 3*pi/2):
        pts=rot_pts([(c-5,c-9),(c-5,9),(c+5,9),(c+5,c-9)],ang,c,c)
        poly(draw,pts,(135,145,145,78))
    ellipse(draw,(c-size*.39,c-size*.39,c+size*.39,c+size*.39),(150,163,161,28),None)
    ellipse(draw,(c-8,c-8,c+8,c+8),(79,86,84,220),BLACK,1)
    return im.filter(ImageFilter.GaussianBlur(0.6))


def heli_shadow(size):
    im=rgba((size,size)); draw=d(im); c=size/2
    ellipse(draw,(c-size*.42,c-size*.42,c+size*.42,c+size*.42),(20,18,15,75))
    poly(draw,[(c-13,c-5),(c+13,c-5),(c+8,size-22),(c-8,size-22)],(20,18,15,95))
    ellipse(draw,(c-21,c-33,c+21,c+31),(20,18,15,100))
    return im.filter(ImageFilter.GaussianBlur(max(2,size//22)))


def vehicle(size, kind):
    im = shadow((size,size)); draw=d(im); c=size/2; y=size*.52
    if kind == "infantry":
        ellipse(draw,(c-9,y-15,c+9,y+3),(197,160,112,255),BLACK,1)
        ellipse(draw,(c-12,y-7,c+12,y+16),OLIVE,BLACK,1)
        line(draw,[(c+4,y-6),(c+15,y-24)],GUN,3)
        rect(draw,(c-2,y-22,c+5,y-15),GUN_LIGHT,BLACK,1,2)
    elif kind == "civilian":
        ellipse(draw,(c-8,y-17,c+8,y-2),(201,164,118,255),BLACK,1)
        poly(draw,[(c-12,y-3),(c+12,y-3),(c+9,y+17),(c-9,y+17)],WHITE,BLACK,1)
    elif kind == "jeep":
        rect(draw,(c-25,y-32,c+25,y+27),SAND_DARK,BLACK,2,5)
        rect(draw,(c-18,y-24,c+18,y-1),OLIVE_LIGHT,BLACK,1,3)
        rect(draw,(c-17,y+2,c+17,y+20),GUN,BLACK,2,2)
        for x in (c-29,c+20):
            rect(draw,(x,y-20,x+9,y-2),BLACK,None,0,3); rect(draw,(x,y+7,x+9,y+25),BLACK,None,0,3)
        line(draw,[(c,y+7),(c,y-21)],BLACK,3); rect(draw,(c-7,y-31,c+7,y-21),RED,BLACK,1,1)
    elif kind == "apc":
        rect(draw,(c-32,y-38,c+32,y+35),OLIVE,BLACK,2,9)
        poly(draw,[(c-22,y-31),(c+22,y-31),(c+29,y-13),(c+29,y+22),(c-29,y+22),(c-29,y-13)],OLIVE_LIGHT,BLACK,2)
        for x in (c-35,c-26,c+26,c+35):
            rect(draw,(x,y-24,x+7,y+26),BLACK,None,0,3)
        ellipse(draw,(c-12,y-20,c+12,y+4),GUN_LIGHT,BLACK,2); line(draw,[(c,y-17),(c,y-36)],BLACK,3)
        rect(draw,(c-4,y+13,c+4,y+25),RED)
    elif kind == "tank_hull":
        for x in (c-39,c+25): rect(draw,(x,y-38,x+15,y+36),BLACK,None,0,7)
        rect(draw,(c-29,y-36,c+29,y+36),OLIVE,BLACK,2,8)
        poly(draw,[(c-23,y-31),(c+23,y-31),(c+30,y-2),(c+22,y+29),(c-22,y+29),(c-30,y-2)],OLIVE_LIGHT,BLACK,2)
        rect(draw,(c-5,y-4,c+5,y+17),RED)
    elif kind == "tank_turret":
        ellipse(draw,(c-27,c-15,c+27,c+37),OLIVE_LIGHT,BLACK,2)
        rect(draw,(c-7,4,c+7,c+12),GUN,BLACK,2,2)
        line(draw,[(c,4),(c,c-13)],GUN,8)
        rect(draw,(c-4,c+11,c+4,c+17),RED)
    elif kind == "sam_mobile":
        rect(draw,(c-30,y-38,c+30,y+34),OLIVE,BLACK,2,7)
        for x in (c-34,c+25): rect(draw,(x,y-27,x+9,y+29),BLACK,None,0,3)
        rect(draw,(c-23,y-20,c+23,y+12),GUN_LIGHT,BLACK,2,3)
        for x in (c-17,c,c+17):
            poly(draw,[(x-4,y-25),(x+4,y-25),(x+4,y+9),(x-4,y+9)],WHITE,BLACK,1)
            rect(draw,(x-4,y-15,x+4,y-8),RED)
        ellipse(draw,(c-9,y+15,c+9,y+33),GUN_LIGHT,BLACK,1)
    elif kind == "boat":
        poly(draw,[(c,y-42),(c+27,y-17),(c+20,y+34),(c-20,y+34),(c-27,y-17)],GUN_LIGHT,BLACK,2)
        poly(draw,[(c-12,y-6),(c+12,y-6),(c+12,y+13),(c-12,y+13)],SAND_LIGHT,BLACK,1)
        line(draw,[(c,y-18),(c,y-36)],BLACK,3); rect(draw,(c-5,y-37,c+5,y-27),RED)
        for a in (-1,1): line(draw,[(c+a*25,y+20),(c+a*35,y+38)],(215,239,240,190),3)
    return im


def structure(size, kind):
    w, h = size
    im = shadow(size, blur=max(3, min(w, h) // 42))
    draw = d(im)
    c = w / 2
    if kind == "base":
        ellipse(draw,(w*.13,h*.13,w*.87,h*.87),(124,121,111,255),SAND_DARK,3)
        ellipse(draw,(w*.21,h*.21,w*.79,h*.79),(166,164,151,255),WHITE,2)
        # H needs no label beyond landing marking.
        line(draw,[(w*.42,h*.38),(w*.42,h*.62)],WHITE,7); line(draw,[(w*.58,h*.38),(w*.58,h*.62)],WHITE,7); line(draw,[(w*.42,h*.5),(w*.58,h*.5)],WHITE,7)
        for x,y in ((w*.13,h*.2),(w*.75,h*.22),(w*.17,h*.73),(w*.72,h*.72)):
            rect(draw,(x,y,x+w*.12,y+h*.1),SAND_DARK,BLACK,2,4)
        rect(draw,(w*.65,h*.52,w*.85,h*.74),GUN,BLACK,3,7); rect(draw,(w*.71,h*.57,w*.79,h*.66),TEAL_DARK,TEAL,2,2)
        line(draw,[(w*.83,h*.51),(w*.83,h*.31)],GUN,3); ellipse(draw,(w*.8,h*.27,w*.86,h*.33),TEAL,BLACK,1)
    elif kind == "enemy_hq":
        rect(draw,(w*.17,h*.22,w*.83,h*.78),GUN,BLACK,4,14)
        rect(draw,(w*.24,h*.29,w*.76,h*.6),GUN_LIGHT,STEEL,2,6)
        for x in (w*.11,w*.8):
            rect(draw,(x,h*.32,x+w*.1,h*.48),SAND_DARK,BLACK,2,3)
        rect(draw,(w*.46,h*.59,w*.54,h*.78),RED_DARK,BLACK,2,2)
        line(draw,[(w*.72,h*.25),(w*.72,h*.08)],GUN,3); poly(draw,[(w*.72,h*.08),(w*.82,h*.12),(w*.72,h*.17)],RED,BLACK,1)
    elif kind in ("aa", "friendly"):
        ellipse(draw,(w*.18,h*.22,w*.82,h*.86),SAND_DARK,BLACK,2)
        ellipse(draw,(w*.29,h*.33,w*.71,h*.75),GUN_LIGHT,BLACK,2)
        line(draw,[(c-8,h*.35),(c-8,h*.1)],BLACK,6); line(draw,[(c+8,h*.35),(c+8,h*.1)],BLACK,6)
        rect(draw,(c-13,h*.38,c+13,h*.55),TEAL if kind=="friendly" else RED,BLACK,1,2)
    elif kind == "sam_site":
        rect(draw,(w*.12,h*.25,w*.88,h*.84),(139,137,124,255),SAND_DARK,3,5)
        for x in (w*.32,w*.5,w*.68):
            poly(draw,[(x-6,h*.65),(x+6,h*.65),(x+11,h*.19),(x-11,h*.19)],WHITE,BLACK,1)
            rect(draw,(x-8,h*.38,x+8,h*.47),RED)
        ellipse(draw, (w * .7, h * .08, w * .93, h * .31), GUN_LIGHT, BLACK, 2)
        line(draw,[(w*.2,h*.2),(w*.3,h*.08)],STEEL,2)
    elif kind == "bunker":
        poly(draw,[(w*.15,h*.72),(w*.23,h*.27),(w*.77,h*.27),(w*.85,h*.72)],GUN_LIGHT,BLACK,3)
        poly(draw,[(w*.28,h*.33),(w*.72,h*.33),(w*.8,h*.55),(w*.2,h*.55)],GUN,STEEL,2)
        rect(draw,(w*.4,h*.52,w*.6,h*.61),BLACK,BLACK,1,3)
        for x in (w*.16,w*.67):
            for y in (h*.7,h*.8): ellipse(draw,(x,y,x+11,y+8),SAND_LIGHT,BLACK,1)
    elif kind == "radar":
        rect(draw,(w*.25,h*.46,w*.75,h*.8),GUN,BLACK,3,8)
        ellipse(draw,(w*.18,h*.13,w*.82,h*.54),GUN_LIGHT,BLACK,3)
        ellipse(draw,(w*.28,h*.21,w*.72,h*.45),GUN,STEEL,2)
        line(draw,[(c,h*.34),(c,h*.08)],STEEL,3); ellipse(draw,(c-4,h*.04,c+4,h*.12),RED)
    elif kind == "fuel":
        for x in (w*.17,w*.48):
            ellipse(draw,(x,h*.22,x+w*.26,h*.48),SAND_LIGHT,BLACK,2)
            rect(draw,(x,h*.35,x+w*.26,h*.7),RUST,BLACK,2,6)
            ellipse(draw,(x,h*.57,x+w*.26,h*.77),RUST,BLACK,2)
            striped(draw,(x+w*.03,h*.45,x+w*.23,h*.51),RED,WHITE,False,4)
        line(draw,[(w*.3,h*.76),(w*.76,h*.76)],GUN,3)
    elif kind == "barracks":
        rect(draw,(w*.13,h*.2,w*.87,h*.78),OLIVE,BLACK,3,12)
        for x in (w*.25,w*.43,w*.61): line(draw,[(x,h*.23),(x,h*.75)],OLIVE_LIGHT,2)
        rect(draw,(w*.42,h*.61,w*.58,h*.78),RED_DARK,BLACK,2,2)
        for x,y in ((w*.1,h*.8),(w*.7,h*.82)):
            poly(draw,[(x,y+h*.12),(x+w*.1,y),(x+w*.2,y+h*.12)],SAND_LIGHT,BLACK,1)
    elif kind == "warehouse":
        rect(draw,(w*.1,h*.15,w*.9,h*.83),GUN_LIGHT,BLACK,4,8)
        for x in (w*.25,w*.5,w*.75): rect(draw,(x,h*.25,x+w*.12,h*.41),GUN,STEEL,2,2)
        for x in (w*.22,w*.62): rect(draw,(x,h*.62,x+w*.17,h*.84),BLACK,STEEL,2,2)
        for x in (w*.04,w*.75):
            rect(draw,(x,h*.78,x+w*.14,h*.9),OLIVE_LIGHT,BLACK,1,2)
    elif kind == "watchtower":
        for x in (w*.22,w*.66): line(draw,[(x,h*.85),(x+w*.13,h*.28)],GUN,4)
        rect(draw,(w*.17,h*.14,w*.83,h*.39),OLIVE,BLACK,2,3)
        rect(draw,(w*.28,h*.2,w*.72,h*.31),GUN_LIGHT,BLACK,2,3)
        line(draw,[(c,h*.14),(c,h*.01)],GUN,2); ellipse(draw,(c-5,0,c+5,10),RED)
    elif kind in ("bridge", "bridge_destroyed"):
        rect(draw,(0,h*.26,w,h*.76),GUN_LIGHT,BLACK,3,2)
        rect(draw,(0,h*.42,w,h*.6),(162,161,150,255),STEEL,1)
        line(draw,[(0,h*.51),(w,h*.51)],GOLD,2)
        for x in (w*.17,w*.78): rect(draw,(x,h*.7,x+w*.08,h*.96),GUN,BLACK,2)
        if kind == "bridge_destroyed":
            poly(draw,[(w*.42,h*.27),(w*.58,h*.27),(w*.54,h*.76),(w*.46,h*.76)],BLACK)
            for x in (w*.43,w*.56): line(draw,[(x,h*.45),(x+(-8 if x<w/2 else 8),h*.9)],RUST,3)
    elif kind == "pow_camp":
        rect(draw,(w*.1,h*.1,w*.9,h*.9),(0,0,0,0),GUN,3)
        for x in (w*.14,w*.51):
            rect(draw,(x,h*.28,x+w*.25,h*.65),SAND_DARK,BLACK,2,3)
            poly(draw,[(x,h*.29),(x+w*.125,h*.13),(x+w*.25,h*.29)],SAND_LIGHT,BLACK,1)
        ellipse(draw,(w*.58,h*.67,w*.83,h*.89),(0,0,0,0),GOLD,2)
        line(draw,[(w*.14,h*.1),(w*.14,h*.82)],STEEL,1)
    elif kind == "village":
        rect(draw,(w*.17,h*.25,w*.82,h*.78),SAND_DARK,BLACK,2,8)
        rect(draw,(w*.3,h*.35,w*.68,h*.6),SAND_LIGHT,BLACK,1,4)
        rect(draw,(w*.5,h*.6,w*.68,h*.8),SAND_DARK,BLACK,1,2)
        ellipse(draw,(w*.72,h*.65,w*.84,h*.78),RUST,BLACK,1)
    elif kind == "rubble":
        for _ in range(20):
            x=R.randint(int(w*.12),int(w*.84)); y=R.randint(int(h*.18),int(h*.78)); s=R.randint(7,20)
            poly(draw,[(x-s,y),(x,y-s//2),(x+s,y+s//2),(x-s//2,y+s)], R.choice([GUN,GUN_LIGHT,RUST,STEEL]), BLACK, 1)
        paste(im,glow((w,h),(int(c),int(h*.46)),int(w*.17),SMOKE,50))
    return im


def tile(kind):
    w=h=128; im=rgba((w,h),SAND); draw=d(im); rr=Random({"sand":2,"hardpan":3,"rock":4,"riverbed":5,"scrub":6,"water":7}[kind])
    if kind == "hardpan":
        im.paste((180,153,104,255),(0,0,w,h)); draw=d(im)
        for i in range(22):
            x=rr.randrange(w); y=rr.randrange(h); pts=[(x,y)]
            for _ in range(rr.randrange(2,5)):
                x=(x+rr.randrange(-18,19))%w; y=(y+rr.randrange(-18,19))%h; pts.append((x,y))
            line(draw,pts,(112,89,62,160),1)
    elif kind == "rock":
        im.paste((117,108,89,255),(0,0,w,h)); draw=d(im)
        for _ in range(44):
            x=rr.randrange(w); y=rr.randrange(h); r=rr.randrange(2,7)
            ellipse(draw,(x-r,y-r,x+r,y+r),rr.choice([(92,83,69,255),(150,140,113,255),(78,74,64,255)]))
    elif kind == "riverbed":
        im.paste((184,151,98,255),(0,0,w,h)); draw=d(im)
        for yy in range(-15,h+15,18): line(draw,[(-4,yy),(44,yy+4),(88,yy-3),(132,yy+3)],(151,119,77,130),2)
        for _ in range(25):
            x=rr.randrange(w);y=rr.randrange(h);ellipse(draw,(x,y,x+3,y+2),(128,105,74,180))
    elif kind == "scrub":
        im.paste((158,148,91,255),(0,0,w,h)); draw=d(im)
        for _ in range(70):
            x=rr.randrange(w);y=rr.randrange(h); r=rr.randrange(1,4); ellipse(draw,(x-r,y-r,x+r,y+r),rr.choice([OLIVE,OLIVE_LIGHT,(116,126,69,255)]))
    elif kind == "water":
        im.paste(WATER,(0,0,w,h)); draw=d(im)
        for y in range(10,h,20):
            for x in range(0,w,32): line(draw,[(x,y),(x+10,y-2),(x+20,y),(x+28,y-1)],(112,185,195,150),1)
    else: # sand
        for _ in range(250):
            x=rr.randrange(w);y=rr.randrange(h); c=rr.choice([(218,184,121,80),(172,132,80,70),(235,205,147,80)])
            ellipse(draw,(x,y,x+1,y+1),c)
        for y in range(9,h,21): line(draw,[(-2,y),(44,y-2),(88,y+2),(130,y)],(177,138,83,60),1)
    return im


def water_edge():
    im=rgba((128,128)); draw=d(im)
    for y in range(75):
        a=int(255*(1-y/80)); rect(draw,(0,y,128,y+1),(40,116,137,a))
    for x in range(0,128,22): line(draw,[(x,66),(x+8,63),(x+18,66)],(238,238,213,190),2)
    return im


def road(kind):
    im=tile("sand"); draw=d(im); a=(82,85,80,255); b=(123,120,107,255)
    def road_rect(box):
        rect(draw,box,a); line(draw,[(box[0]+2,box[1]+2),(box[2]-2,box[1]+2)],b,1); line(draw,[(box[0]+2,box[3]-2),(box[2]-2,box[3]-2)],b,1)
    if kind == "straight": road_rect((42,0,86,128)); line(draw,[(64,0),(64,128)],GOLD,2)
    if kind == "corner":
        road_rect((42,0,86,64)); road_rect((64,42,128,86)); ellipse(draw,(42,42,86,86),a)
        line(draw,[(64,0),(64,62),(128,64)],GOLD,2)
    if kind == "tee":
        road_rect((42,0,86,128)); road_rect((0,42,128,86)); line(draw,[(64,0),(64,64)],GOLD,2); line(draw,[(0,64),(128,64)],GOLD,2)
    if kind == "cross":
        road_rect((42,0,86,128)); road_rect((0,42,128,86)); line(draw,[(64,0),(64,128)],GOLD,2); line(draw,[(0,64),(128,64)],GOLD,2)
    return im


def prop(size, kind):
    im=shadow(size,blur=max(2,size[0]//20)); draw=d(im);w,h=size;c=w/2
    if kind=="palm":
        for i in range(11):
            a=i*2*pi/11; pts=[(c,c),(c+cos(a-.2)*w*.43,c+sin(a-.2)*h*.43),(c+cos(a+.2)*w*.43,c+sin(a+.2)*h*.43)]
            poly(draw,pts,OLIVE_LIGHT,OLIVE,1)
        ellipse(draw,(c-7,c-7,c+7,c+7),SAND_DARK,BLACK,1)
    elif kind=="cactus":
        rect(draw,(c-7,h*.23,c+7,h*.78),OLIVE_LIGHT,OLIVE,2,4); rect(draw,(c-20,h*.45,c-7,h*.57),OLIVE_LIGHT,OLIVE,2,3); rect(draw,(c+7,h*.37,c+19,h*.49),OLIVE_LIGHT,OLIVE,2,3)
    elif kind in ("rock_small","boulder"):
        for i in range(1 if kind=="rock_small" else 3):
            x=c+(i-1)*w*.18;y=h*.52+(i%2)*h*.1;r=w*(.19 if kind=="rock_small" else .22)
            poly(draw,[(x-r,y+r*.5),(x-r*.7,y-r*.5),(x+r*.25,y-r),(x+r,y),(x+r*.4,y+r)],R.choice([SAND_DARK,GUN_LIGHT,STEEL]),BLACK,1)
    elif kind=="bush":
        for i in range(13):
            a=i*2*pi/13; line(draw,[(c,h*.62),(c+cos(a)*w*.34,h*.62+sin(a)*h*.24)],RUST,2)
    elif kind=="crate":
        rect(draw,(w*.18,h*.22,w*.82,h*.8),OLIVE,BLACK,2,3); line(draw,[(w*.2,h*.25),(w*.8,h*.77)],SAND_LIGHT,2);line(draw,[(w*.8,h*.25),(w*.2,h*.77)],SAND_LIGHT,2)
    elif kind=="barrel":
        ellipse(draw,(w*.26,h*.19,w*.74,h*.41),RUST,BLACK,1);rect(draw,(w*.26,h*.3,w*.74,h*.72),RUST,BLACK,2,4);ellipse(draw,(w*.26,h*.61,w*.74,h*.83),RUST,BLACK,1);line(draw,[(w*.28,h*.42),(w*.72,h*.42)],GUN,2)
    elif kind=="sandbags":
        for row in range(2):
            for i in range(4):
                x=i*w*.23+(row%2)*w*.09; y=h*.2+row*h*.3; ellipse(draw,(x,y,x+w*.27,y+h*.32),SAND_LIGHT,SAND_DARK,1)
    elif kind=="tent":
        poly(draw,[(w*.12,h*.72),(c,h*.16),(w*.88,h*.72)],SAND_LIGHT,BLACK,2);line(draw,[(c,h*.16),(c,h*.72)],SAND_DARK,2);poly(draw,[(c-11,h*.72),(c,h*.52),(c+11,h*.72)],GUN,BLACK,1)
    elif kind=="wreck":
        rect(draw,(w*.2,h*.28,w*.8,h*.76),BLACK,RUST,2,5);ellipse(draw,(w*.3,h*.36,w*.7,h*.68),GUN,BLACK,2);line(draw,[(w*.2,h*.26),(w*.78,h*.76)],RUST,3);line(draw,[(w*.8,h*.26),(w*.21,h*.76)],STEEL,2)
    return im


def crater():
    im=rgba((96,96));draw=d(im);c=48
    for r,a in ((40,18),(33,30),(25,45),(17,62)):
        ellipse(draw,(c-r,c-r,c+r,c+r),(34,29,23,a))
    return im.filter(ImageFilter.GaussianBlur(1))


def explosion(cell, frame, large=False):
    im=rgba((cell,cell));c=cell/2;t=frame/15;radius=cell*(.1+.4*sin(min(1,t)*pi/2)*(1-t*.28))
    if t>.03: paste(im,glow((cell,cell),(int(c),int(c)),int(radius*1.2),(242,79,20,255),int(100*(1-t))))
    draw=d(im)
    if t<.72:
        ellipse(draw,(c-radius,c-radius,c+radius,c+radius),(238,76,23,int(240*(1-t*.45))),GOLD,2)
        ellipse(draw,(c-radius*.58,c-radius*.58,c+radius*.58,c+radius*.58),(255,185,43,int(250*(1-t))))
        ellipse(draw,(c-radius*.24,c-radius*.24,c+radius*.24,c+radius*.24),(255,244,192,int(255*(1-t))))
    for i in range(10 if large else 5):
        a=i*2*pi/(10 if large else 5)+frame*.31; rr=radius*(.7+t*.8)
        x=c+cos(a)*rr;y=c+sin(a)*rr; ellipse(draw,(x-2,y-2,x+2,y+2),GOLD)
    if t>.35:
        rr=radius*(.8+t*.8);ellipse(draw,(c-rr,c-rr,c+rr,c+rr),(83,81,74,int(100*t)))
    return im


def simple_effect(size, kind, idx=0, frames=1):
    w,h=size;im=rgba(size);draw=d(im);c=(w/2,h/2);t=idx/max(1,frames-1)
    if kind=="muzzle":
        poly(draw,[(c[0],5),(c[0]+17,40),(c[0]+5,34),(c[0]+5,58),(c[0]-5,58),(c[0]-5,34),(c[0]-17,40)],GOLD)
        ellipse(draw,(c[0]-7,26,c[0]+7,40),WHITE)
    elif kind=="tracer":
        rect(draw,(w*.37,h*.15,w*.63,h*.82),GOLD);ellipse(draw,(w*.32,h*.04,w*.68,h*.3),WHITE)
    elif kind in ("rocket","missile","aa_missile"):
        body=WHITE if kind=="aa_missile" else (GUN_LIGHT if kind=="missile" else OLIVE)
        poly(draw,[(w*.5,4),(w*.7,h*.3),(w*.66,h*.77),(w*.34,h*.77),(w*.3,h*.3)],body,BLACK,1)
        if kind=="aa_missile": striped(draw,(w*.34,h*.32,w*.66,h*.45),RED,WHITE,False,2)
        poly(draw,[(w*.34,h*.66),(4,h*.9),(w*.34,h*.72)],body,BLACK,1);poly(draw,[(w*.66,h*.66),(w-4,h*.9),(w*.66,h*.72)],body,BLACK,1)
        paste(im,glow(size,(int(w/2),int(h*.85)),int(w*.24),(60,165,255,255) if kind=="missile" else (255,105,20,255),190));ellipse(d(im),(w*.36,h*.72,w*.64,h*.98),GOLD)
    elif kind in ("smoke","dust","splash","spark"):
        col={"smoke":SMOKE,"dust":(208,174,115,170),"splash":(224,245,245,210),"spark":GOLD}[kind]
        r=min(w,h)*(.12+.28*(1-t))
        if kind=="spark":
            for i in range(10):
                a=i*2*pi/10;line(draw,[c,(c[0]+cos(a)*r,c[1]+sin(a)*r)],col,2)
        else:
            for i in range(7):
                a=i*2*pi/7; x=c[0]+cos(a)*r*.35;y=c[1]+sin(a)*r*.35
                ellipse(draw,(x-r*.5,y-r*.35,x+r*.5,y+r*.35),(*col[:3],int(col[3]*(1-t*.65))))
            if kind=="splash": ellipse(draw,(c[0]-r,c[1]-r*.25,c[0]+r,c[1]+r*.25),(0,0,0,0),col,2)
    return im


def pickup(kind):
    im=shadow((64,64),blur=3);draw=d(im);c=32;col=GOLD if kind=="cash" else TEAL
    paste(im,glow((64,64),(c,c),20,col,90));draw=d(im)
    if kind == "fuel":
        rect(draw, (19, 16, 43, 48), OLIVE, BLACK, 2, 3)
        rect(draw, (31, 11, 40, 20), OLIVE_LIGHT, BLACK, 1, 2)
        line(draw, [(24, 29), (38, 29)], SAND_LIGHT, 2)
    elif kind == "ammo":
        rect(draw, (13, 23, 51, 45), OLIVE, BLACK, 2, 3)
        for x in (20, 28, 36, 44):
            ellipse(draw, (x, 14, x + 5, 29), GOLD, BLACK, 1)
    elif kind == "armor":
        rect(draw, (16, 18, 48, 48), GUN_LIGHT, BLACK, 2, 4)
        line(draw, [(21, 24), (43, 42)], TEAL, 4)
        line(draw, [(43, 24), (21, 42)], TEAL, 4)
    elif kind == "cash":
        rect(draw, (12, 23, 52, 45), SAND_LIGHT, BLACK, 2, 3)
        for x in (21, 31, 41):
            ellipse(draw, (x, 12, x + 10, 24), GOLD, BLACK, 1)
    return im


def pow_sprite():
    im=shadow((48,48),blur=2);draw=d(im);paste(im,glow((48,48),(24,25),19,GOLD,80));draw=d(im);ellipse(draw,(19,11,29,21),(190,157,118,255),BLACK,1);poly(draw,[(16,22),(32,22),(29,39),(19,39)],(128,110,91,255),BLACK,1);line(draw,[(17,25),(9,15)],WHITE,2);line(draw,[(31,25),(39,15)],WHITE,2);return im


def icon(kind):
    im=rgba((64,64));draw=d(im);c=32
    if kind=="armor": poly(draw,[(c,8),(51,16),(48,43),(c,55),(16,43),(13,16)],TEAL,TEAL_DARK,3)
    if kind=="fuel": rect(draw,(18,15,43,50),GOLD,GUN,3,4);rect(draw,(39,21,49,39),GOLD,GUN,3,3);line(draw,[(24,23),(37,23)],GUN,3)
    if kind=="chaingun":
        for x in (20,29,38): ellipse(draw,(x,10,x+7,52),GOLD,GUN,1)
    if kind=="rockets": poly(draw,[(14,46),(48,16),(52,23),(22,51)],OLIVE_LIGHT,GUN,2);poly(draw,[(37,20),(51,13),(48,28)],GOLD,GUN,1)
    if kind=="missiles": poly(draw,[(16,45),(45,10),(52,17),(23,52)],GUN_LIGHT,TEAL_DARK,2);line(draw,[(32,29),(17,25)],TEAL,2)
    if kind=="cash":
        for x,y in ((18,27),(29,18),(39,28)): ellipse(draw,(x,y,x+17,y+17),GOLD,GUN,2)
    if kind=="reputation": star(draw,c,c,23,GOLD);ellipse(draw,(28,28,36,36),TEAL)
    return im


def ui_asset(kind):
    if kind=="crosshair":
        im=rgba((64,64));draw=d(im);ellipse(draw,(10,10,54,54),(0,0,0,0),TEAL,2);line(draw,[(32,3),(32,18)],TEAL,3);line(draw,[(32,46),(32,61)],TEAL,3);line(draw,[(3,32),(18,32)],TEAL,3);line(draw,[(46,32),(61,32)],TEAL,3);ellipse(draw,(30,30,34,34),TEAL);return im
    if kind=="warning":
        im=rgba((96,96));draw=d(im);paste(im,glow((96,96),(48,48),32,RED,140));draw=d(im);poly(draw,[(48,8),(84,62),(62,62),(62,88),(34,88),(34,62),(12,62)],RED,WHITE,2);return im
    if kind=="minimap":
        im=rgba((256,256));draw=d(im);ellipse(draw,(4,4,252,252),(0,0,0,0),GUN,16);ellipse(draw,(20,20,236,236),(0,0,0,0),TEAL,3)
        for i in range(24):
            a=i*2*pi/24;x=128+cos(a)*111;y=128+sin(a)*111;line(draw,[(x,y),(128+cos(a)*101,128+sin(a)*101)],TEAL,2)
        return im
    if kind=="blips":
        im=rgba((128,32));draw=d(im);poly(draw,[(16,4),(26,26),(16,22),(6,26)],TEAL);ellipse(draw,(43,11,53,21),RED);poly(draw,[(80,5),(91,16),(80,27),(69,16)],GOLD);rect(draw,(104,12,120,25),TEAL_DARK,TEAL,1);line(draw,[(112,12),(112,5)],TEAL,2);return im
    if kind=="panel":
        im=rgba((512,512));draw=d(im);rect(draw,(1,1,510,510),(48,57,58,238),TEAL_DARK,6,16);rect(draw,(14,14,498,498),(68,70,62,215),GUN,3,10)
        for x,y in ((25,25),(487,25),(25,487),(487,487)): ellipse(draw,(x-5,y-5,x+5,y+5),STEEL,BLACK,1)
        return im
    if kind=="button":
        im=rgba((384,192));
        for i,(fill,border) in enumerate((((94,89,72,255),TEAL_DARK),((83,122,117,255),TEAL),((49,59,58,255),GUN))):
            draw=d(im);y=i*64;rect(draw,(3,y+3,381,y+60),fill,border,3,9);line(draw,[(15,y+14),(369,y+14)],SAND_LIGHT,1)
        return im
    if kind=="slot":
        im=rgba((128,128));draw=d(im);rect(draw,(3,3,125,125),GUN,TEAL,4,10);rect(draw,(17,17,111,111),(0,0,0,0),TEAL_DARK,2,5);[ellipse(draw,(x-3,y-3,x+3,y+3),STEEL,BLACK,1) for x,y in ((13,13),(115,13),(13,115),(115,115))];return im
    if kind=="logo":
        im=rgba((1024,512));draw=d(im);font=ImageFont.truetype("C:/Windows/Fonts/impact.ttf",104)
        text="APACHE\nTHUNDER"; box=draw.multiline_textbbox((0,0),text,font=font,spacing=-8,align="center");tw=box[2];draw.multiline_text(((1024-tw)/2+5,136),text,font=font,fill=BLACK,spacing=-8,align="center",stroke_width=5,stroke_fill=GUN);draw.multiline_text(((1024-tw)/2,130),text,font=font,fill=SAND_LIGHT,spacing=-8,align="center",stroke_width=2,stroke_fill=GUN);line(draw,[(282,374),(742,374)],TEAL,8);return im
    if kind == "title":
        im = rgba((1920, 1080))
        draw = d(im)
        # Golden-hour sky: deliberately leave the upper middle quiet for the logo.
        for y in range(1080):
            if y < 520:
                t = y / 520
                color = (
                    int(69 + 181 * t),
                    int(125 + 80 * t),
                    int(149 - 47 * t),
                    255,
                )
            else:
                t = (y - 520) / 560
                color = (
                    int(221 - 43 * t),
                    int(178 - 43 * t),
                    int(112 - 44 * t),
                    255,
                )
            line(draw, [(0, y), (1920, y)], color)
        # Hazy mountain range and layered dunes establish depth.
        poly(
            draw,
            [(0, 520), (180, 414), (390, 467), (610, 366), (840, 459),
             (1060, 390), (1270, 470), (1510, 356), (1720, 442), (1920, 392),
             (1920, 640), (0, 640)],
            (126, 112, 99, 255),
        )
        for ridge_y, color, amp in (
            (625, (183, 138, 82, 255), 55),
            (760, (209, 165, 100, 255), 72),
            (910, (185, 134, 76, 255), 95),
        ):
            points = [(0, 1080), (0, ridge_y)]
            for x in range(0, 1980, 120):
                points.append((x, ridge_y + int(sin(x / 150) * amp) + int(cos(x / 310) * amp * .45)))
            points.extend([(1920, 1080)])
            poly(draw, points, color)
        # Fine dune ridges read at desktop scale without turning into a tile pattern.
        for y in range(690, 1080, 34):
            line(draw, [(0, y), (420, y - 13), (960, y + 8), (1480, y - 9), (1920, y + 4)], (235, 195, 125, 120), 2)
        # Distant enemy base and smoke/fire on the horizon.
        for x, height in ((1350, 85), (1460, 120), (1590, 72), (1710, 98)):
            rect(draw, (x, 590 - height, x + 82, 590), GUN, BLACK, 3, 6)
            rect(draw, (x + 19, 560 - height, x + 63, 590 - height), GUN_LIGHT, BLACK, 2, 3)
            line(draw, [(x + 61, 565 - height), (x + 61, 515 - height)], STEEL, 3)
            ellipse(draw, (x + 57, 507 - height, x + 65, 515 - height), RED)
        for x, y, radius in ((1410, 506, 75), (1515, 462, 130), (1660, 500, 82)):
            paste(im, glow((1920, 1080), (x, y), radius, (255, 102, 26, 255), 175))
            ellipse(d(im), (x - radius * .24, y - radius * .13, x + radius * .24, y + radius * .18), (247, 124, 33, 215))
        # Foreground gunship retains the game-facing 3/4 top-down graphic language.
        heli = helicopter(470)
        rotor_layer = rotor(510)
        paste(im, rotor_layer, (180, 305))
        paste(im, heli, (200, 320))
        return im
    if kind=="loadbar":
        im=rgba((512,128));draw=d(im);rect(draw,(3,7,509,57),GUN,STEEL,3,8);rect(draw,(3,70,509,120),TEAL_DARK,TEAL,3,8);rect(draw,(11,78,501,112),TEAL,None,0,5);return im
    raise ValueError(kind)


def make_sheet(cell, cols, rows, builder):
    im=rgba((cell[0]*cols,cell[1]*rows))
    for n in range(cols*rows): paste(im,builder(n),((n%cols)*cell[0],(n//cols)*cell[1]))
    return im


def generate():
    # Helicopters
    save(helicopter(192),"sprites/helicopter/apache_body.png")
    save(rotor(256),"sprites/helicopter/apache_rotor.png")
    save(heli_shadow(192),"sprites/helicopter/heli_shadow.png")
    save(helicopter_damage_overlay(192),"sprites/helicopter/apache_damage_overlay.png")
    # Units
    for name,size,kind in [("infantry",48,"infantry"),("jeep",96,"jeep"),("apc",112,"apc"),("tank_hull",128,"tank_hull"),("tank_turret",96,"tank_turret"),("sam_mobile",128,"sam_mobile"),("patrol_boat",128,"boat"),("civilian",48,"civilian")]:
        save(vehicle(size,kind),f"sprites/units/{name}.png")
    save(helicopter(160,enemy=True),"sprites/units/enemy_heli_body.png")
    save(heli_shadow(160),"sprites/units/enemy_heli_shadow.png")
    # Structures
    for name,size,kind in [("base_hq",384,"base"),("enemy_hq",384,"enemy_hq"),("aa_turret",96,"aa"),("sam_site",128,"sam_site"),("bunker",128,"bunker"),("radar_tower",128,"radar"),("fuel_depot",160,"fuel"),("barracks",160,"barracks"),("warehouse",192,"warehouse"),("watchtower",96,"watchtower"),("bridge",(256,128),"bridge"),("bridge_destroyed",(256,128),"bridge_destroyed"),("pow_camp",160,"pow_camp"),("village_house",128,"village"),("friendly_turret",96,"friendly"),("rubble",192,"rubble")]:
        s=(size,size) if isinstance(size,int) else size; save(structure(s,kind),f"structures/{name}.png")
    # Tiles
    for kind in ("sand","hardpan","rock","riverbed","scrub","water"): save(tile(kind),f"tiles/{kind}.png")
    save(water_edge(),"tiles/water_edge.png")
    for kind in ("straight","corner","tee","cross"): save(road(kind),f"tiles/road_{kind}.png")
    # Props / decals
    for name,size,kind in [("palm_tree",(96,96),"palm"),("cactus",(64,64),"cactus"),("rock_small",(48,48),"rock_small"),("boulder",(96,96),"boulder"),("bush_dead",(48,48),"bush"),("crate",(48,48),"crate"),("barrel",(48,48),"barrel"),("sandbags",(96,48),"sandbags"),("tent",(96,96),"tent"),("wreck",(96,96),"wreck")]: save(prop(size,kind),f"sprites/props/{name}.png")
    save(crater(),"effects/decal_crater.png")
    # Effects
    save(make_sheet((128,128),4,4,lambda i: explosion(128,i)),"effects/explosion_small.png")
    save(make_sheet((256,256),4,4,lambda i: explosion(256,i,True)),"effects/explosion_large.png")
    save(simple_effect((64,64),"muzzle"),"effects/muzzle_flash.png")
    save(simple_effect((16,48),"tracer"),"effects/tracer.png")
    save(simple_effect((32,64),"rocket"),"effects/rocket.png")
    save(simple_effect((32,80),"missile"),"effects/missile.png")
    save(simple_effect((32,80),"aa_missile"),"effects/aa_missile.png")
    for name,kind,size in [("smoke_puff","smoke",(128,128)),("dust","dust",(128,128)),("splash","splash",(128,128)),("hit_spark","spark",(64,64))]:
        frames=4;save(make_sheet(size,4,1,lambda i,k=kind,s=size: simple_effect(s,k,i,frames)),f"effects/{name}.png")
    # Pickups
    for kind in ("fuel","ammo","armor","cash"): save(pickup(kind),f"pickups/{kind}.png")
    save(pow_sprite(),"pickups/pow.png")
    # UI
    for kind in ("armor","fuel","chaingun","rockets","missiles","cash","reputation"): save(icon(kind),f"ui/icon_{kind}.png")
    save(ui_asset("crosshair"),"ui/crosshair.png");save(ui_asset("warning"),"ui/warning_arrow.png");save(ui_asset("minimap"),"ui/minimap_frame.png");save(ui_asset("blips"),"ui/blips.png");save(ui_asset("panel"),"ui/panel.png");save(ui_asset("button"),"ui/button.png");save(ui_asset("slot"),"ui/slot.png");save(ui_asset("logo"),"ui/logo.png");save(ui_asset("title"),"ui/title_bg.png");save(ui_asset("loadbar"),"ui/loadbar.png")


def verify():
    expected = {
        "sprites/helicopter/apache_body.png":(192,192),"sprites/helicopter/apache_rotor.png":(256,256),"sprites/helicopter/heli_shadow.png":(192,192),"sprites/helicopter/apache_damage_overlay.png":(192,192),
        "sprites/units/infantry.png":(48,48),"sprites/units/jeep.png":(96,96),"sprites/units/apc.png":(112,112),"sprites/units/tank_hull.png":(128,128),"sprites/units/tank_turret.png":(96,96),"sprites/units/sam_mobile.png":(128,128),"sprites/units/patrol_boat.png":(128,128),"sprites/units/enemy_heli_body.png":(160,160),"sprites/units/enemy_heli_shadow.png":(160,160),"sprites/units/civilian.png":(48,48),
        "structures/base_hq.png":(384,384),"structures/enemy_hq.png":(384,384),"structures/aa_turret.png":(96,96),"structures/sam_site.png":(128,128),"structures/bunker.png":(128,128),"structures/radar_tower.png":(128,128),"structures/fuel_depot.png":(160,160),"structures/barracks.png":(160,160),"structures/warehouse.png":(192,192),"structures/watchtower.png":(96,96),"structures/bridge.png":(256,128),"structures/bridge_destroyed.png":(256,128),"structures/pow_camp.png":(160,160),"structures/village_house.png":(128,128),"structures/friendly_turret.png":(96,96),"structures/rubble.png":(192,192),
        "tiles/sand.png":(128,128),"tiles/hardpan.png":(128,128),"tiles/rock.png":(128,128),"tiles/riverbed.png":(128,128),"tiles/scrub.png":(128,128),"tiles/water.png":(128,128),"tiles/water_edge.png":(128,128),"tiles/road_straight.png":(128,128),"tiles/road_corner.png":(128,128),"tiles/road_tee.png":(128,128),"tiles/road_cross.png":(128,128),
        "sprites/props/palm_tree.png":(96,96),"sprites/props/cactus.png":(64,64),"sprites/props/rock_small.png":(48,48),"sprites/props/boulder.png":(96,96),"sprites/props/bush_dead.png":(48,48),"sprites/props/crate.png":(48,48),"sprites/props/barrel.png":(48,48),"sprites/props/sandbags.png":(96,48),"sprites/props/tent.png":(96,96),"sprites/props/wreck.png":(96,96),"effects/decal_crater.png":(96,96),
        "effects/explosion_small.png":(512,512),"effects/explosion_large.png":(1024,1024),"effects/muzzle_flash.png":(64,64),"effects/tracer.png":(16,48),"effects/rocket.png":(32,64),"effects/missile.png":(32,80),"effects/aa_missile.png":(32,80),"effects/smoke_puff.png":(512,128),"effects/dust.png":(512,128),"effects/splash.png":(512,128),"effects/hit_spark.png":(256,64),
        "pickups/fuel.png":(64,64),"pickups/ammo.png":(64,64),"pickups/armor.png":(64,64),"pickups/cash.png":(64,64),"pickups/pow.png":(48,48),
        "ui/icon_armor.png":(64,64),"ui/icon_fuel.png":(64,64),"ui/icon_chaingun.png":(64,64),"ui/icon_rockets.png":(64,64),"ui/icon_missiles.png":(64,64),"ui/icon_cash.png":(64,64),"ui/icon_reputation.png":(64,64),"ui/crosshair.png":(64,64),"ui/warning_arrow.png":(96,96),"ui/minimap_frame.png":(256,256),"ui/blips.png":(128,32),"ui/panel.png":(512,512),"ui/button.png":(384,192),"ui/slot.png":(128,128),"ui/logo.png":(1024,512),"ui/title_bg.png":(1920,1080),"ui/loadbar.png":(512,128),
    }
    manifest = (ROOT / "ART_REQUEST.md").read_text(encoding="utf-8")
    manifest_paths = {
        match.removeprefix("public/assets/")
        for match in re.findall(r"`(public/assets/[^`]+\.png)`", manifest)
        if "<" not in match
    }
    missing_manifest = manifest_paths - expected.keys()
    undocumented = expected.keys() - manifest_paths
    if missing_manifest or undocumented:
        mismatch = [
            *(f"manifest asset not generated: {path}" for path in sorted(missing_manifest)),
            *(f"generated asset absent from manifest: {path}" for path in sorted(undocumented)),
        ]
        raise RuntimeError("\n".join(mismatch))
    missing=[]
    for rel,size in expected.items():
        path=OUT/rel
        if not path.exists(): missing.append(f"missing {rel}");continue
        with Image.open(path) as im:
            if im.size != size: missing.append(f"size {rel}: {im.size} != {size}")
            if im.mode != "RGBA": missing.append(f"mode {rel}: {im.mode}")
    if missing: raise RuntimeError("\n".join(missing))
    print(f"Generated and verified {len(expected)} PNG assets under {OUT}")

if __name__ == "__main__":
    generate()
    verify()
