"""Fit a generated game sprite onto a padded transparent PNG canvas.

Typical generate_image output is oversized, sometimes WebP, sometimes with a
baked checkerboard or solid background instead of real alpha. This script
isolates the subject, resizes with premultiplied alpha, and writes a
PNG-32 with ~6 px transparent padding.

Examples:
    python tools/fit_sprite.py in.webp public/assets/sprites/helicopter/apache_body.png
    python tools/fit_sprite.py in.webp out.png --size 192
    python tools/fit_sprite.py in.webp out.png --size 256 --pad 8 --bg-threshold 18
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageMath


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("src", type=Path, help="Generated image (webp/png/jpg)")
    p.add_argument("dest", type=Path, help="Output PNG path")
    p.add_argument("--size", type=int, default=192, metavar="N", help="Output canvas (square N×N). Default 192")
    p.add_argument("--width", type=int, default=None, help="Override output width (non-square)")
    p.add_argument("--height", type=int, default=None, help="Override output height (non-square)")
    p.add_argument("--pad", type=int, default=6, help="Transparent padding in output pixels. Default 6")
    p.add_argument("--alpha-cut", type=int, default=8, help="Treat alpha below this as empty. Default 8")
    p.add_argument(
        "--bg-threshold",
        type=int,
        default=18,
        help="Flood-fill tolerance when punching a solid/checker background. Default 18",
    )
    p.add_argument(
        "--checker-min",
        type=int,
        default=225,
        help="Near-white luminance treated as checkerboard. Default 225",
    )
    p.add_argument(
        "--fringe",
        type=int,
        default=3,
        help="Odd MinFilter kernel to eat one fringe pixel after bg punch. 0 disables. Default 3",
    )
    p.add_argument("--keep-bg", action="store_true", help="Do not punch background; trust existing alpha only")
    return p.parse_args(argv)


def canvas_size(args: argparse.Namespace) -> tuple[int, int]:
    w = args.width if args.width is not None else args.size
    h = args.height if args.height is not None else args.size
    if w < 8 or h < 8:
        raise SystemExit("output size must be at least 8×8")
    return w, h


def has_useful_alpha(im: Image.Image, cut: int) -> bool:
    if "A" not in im.getbands():
        return False
    lo, hi = im.getchannel("A").getextrema()
    return lo <= cut and hi > cut


def looks_like_checker_or_paper(im: Image.Image, checker_min: int) -> bool:
    """True if corners are near-white / near-grey paper, not transparent."""
    rgb = im.convert("RGB")
    w, h = rgb.size
    samples = [rgb.getpixel(p) for p in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1), (w // 2, 0), (0, h // 2))]
    near = 0
    for r, g, b in samples:
        if min(r, g, b) >= checker_min and (max(r, g, b) - min(r, g, b)) <= 14:
            near += 1
    return near >= 3


def punch_solid_background(im: Image.Image, threshold: int) -> Image.Image:
    """Flood-fill from edges with a marker, then keep everything else."""
    work = im.convert("RGB")
    marker = (255, 0, 255)
    # Avoid colliding with a real magenta pixel in the subject.
    while any(work.getpixel(p) == marker for p in ((0, 0), (work.width - 1, 0))):
        marker = (marker[0], marker[1], (marker[2] + 17) % 256)
    for seed in (
        (0, 0),
        (work.width - 1, 0),
        (0, work.height - 1),
        (work.width - 1, work.height - 1),
        (work.width // 2, 0),
        (0, work.height // 2),
        (work.width - 1, work.height // 2),
        (work.width // 2, work.height - 1),
    ):
        ImageDraw.floodfill(work, seed, marker, thresh=threshold)
    mask = Image.new("L", work.size, 255)
    mask.putdata([0 if px == marker else 255 for px in work.getdata()])
    return mask


def punch_checkerboard(im: Image.Image, checker_min: int) -> Image.Image:
    pixels = list(im.convert("RGB").getdata())
    mask = Image.new("L", im.size)
    mask.putdata(
        [0 if min(px) >= checker_min and (max(px) - min(px)) <= 14 else 255 for px in pixels]
    )
    return mask


def subject_mask(im: Image.Image, args: argparse.Namespace) -> Image.Image:
    if args.keep_bg:
        # Trust the source alpha, full stop. A fully opaque image yields an
        # all-255 mask so nothing is cropped or punched -- required for opaque
        # seamless terrain tiles, where flood-filling a low-contrast texture
        # would eat the whole image.
        if "A" in im.getbands():
            return im.getchannel("A")
        return Image.new("L", im.size, 255)

    if has_useful_alpha(im, args.alpha_cut) and not looks_like_checker_or_paper(im, args.checker_min):
        return im.getchannel("A")

    if looks_like_checker_or_paper(im, args.checker_min):
        mask = punch_checkerboard(im, args.checker_min)
    else:
        mask = punch_solid_background(im, args.bg_threshold)

    if args.fringe and args.fringe >= 3 and args.fringe % 2 == 1:
        mask = mask.filter(ImageFilter.MinFilter(args.fringe))
    return mask


def crop_to_subject(im: Image.Image, mask: Image.Image, cut: int) -> tuple[Image.Image, Image.Image]:
    bbox = mask.point(lambda p, c=cut: 255 if p >= c else 0).getbbox()
    if bbox is None:
        raise SystemExit("no subject found (mask empty)")
    return im.crop(bbox), mask.crop(bbox)


def premultiply_resize(rgb: Image.Image, alpha: Image.Image, size: tuple[int, int]) -> Image.Image:
    r, g, b = rgb.convert("RGB").split()
    pr = ImageMath.unsafe_eval("(c * a) / 255", c=r, a=alpha).convert("L")
    pg = ImageMath.unsafe_eval("(c * a) / 255", c=g, a=alpha).convert("L")
    pb = ImageMath.unsafe_eval("(c * a) / 255", c=b, a=alpha).convert("L")
    pr2 = pr.resize(size, Image.Resampling.LANCZOS)
    pg2 = pg.resize(size, Image.Resampling.LANCZOS)
    pb2 = pb.resize(size, Image.Resampling.LANCZOS)
    a2 = alpha.resize(size, Image.Resampling.LANCZOS)

    def unp(c: Image.Image, a: Image.Image) -> Image.Image:
        return ImageMath.unsafe_eval('convert((c * 255) / max(a, 1), "L")', c=c, a=a).convert("L")

    return Image.merge("RGBA", (unp(pr2, a2), unp(pg2, a2), unp(pb2, a2), a2))


def fit(src: Path, dest: Path, args: argparse.Namespace) -> Path:
    im = Image.open(src).convert("RGBA")
    mask = subject_mask(im, args)
    subject, subject_mask_im = crop_to_subject(im, mask, args.alpha_cut)

    out_w, out_h = canvas_size(args)
    pad = max(0, args.pad)
    inner_w = max(1, out_w - pad * 2)
    inner_h = max(1, out_h - pad * 2)
    sw, sh = subject.size
    scale = min(inner_w / sw, inner_h / sh)
    nw = max(1, int(round(sw * scale)))
    nh = max(1, int(round(sh * scale)))

    fitted = premultiply_resize(subject, subject_mask_im, (nw, nh))
    canvas = Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
    canvas.paste(fitted, ((out_w - nw) // 2, (out_h - nh) // 2), fitted)

    dest.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(dest, format="PNG", optimize=True)
    return dest


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    dest = fit(args.src, args.dest, args)
    out = Image.open(dest)
    bbox = out.getchannel("A").point(lambda p: 255 if p >= 8 else 0).getbbox()
    print(f"{dest} {out.size[0]}x{out.size[1]} {out.mode} bbox={bbox} bytes={dest.stat().st_size}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
