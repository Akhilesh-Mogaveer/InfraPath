"""Make the demo photos of finished repairs used by the seeded proofs of work and the guided demo.

They start from the pothole photo a resident sends (frontend/public/images/road-damage.jpg) and lay a fresh
hot-mix patch with saw-cut edges and a sealed joint over the damage. Each variant is framed differently
(crop, mirror, light), so no two are the same picture to the server's duplicate check. They are demo
material and are labelled so wherever they appear.

Run from the repository root:  backend/.venv/Scripts/python data/scripts/make_demo_photos.py
"""
from __future__ import annotations

import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "frontend" / "public" / "images" / "road-damage.jpg"
OUT = ROOT / "data" / "demo"


def patched(seed: int) -> Image.Image:
    rnd = random.Random(seed)
    im = Image.open(SRC).convert("RGB")
    w, h = im.size
    # the saw-cut outline: a slightly skewed quadrilateral around the pothole and its crazed edge
    j = lambda v: v + rnd.randint(-14, 14)  # noqa: E731
    poly = [(j(330), j(262)), (j(872), j(250)), (j(886), j(700)), (j(318), j(712))]

    # fresh hot-mix: fine binder grain at two scales, then aggregate stones pressed in by the roller
    fine = Image.effect_noise((w, h), 40).point(lambda v: 22 + v // 4)
    coarse = Image.effect_noise((w // 6, h // 6), 30).resize((w, h), Image.BICUBIC).point(lambda v: v // 6)
    base = Image.blend(fine, coarse.point(lambda v: 30 + v), 0.35)
    d0 = ImageDraw.Draw(base)
    for _ in range(int(w * h / 22)):
        x, y = rnd.randrange(w), rnd.randrange(h)
        r = 1 if rnd.random() < 0.85 else 2
        d0.ellipse([x - r, y - r, x + r, y + r], fill=rnd.choice([36, 42, 48, 54, 62, 72, 20]))
    base = base.filter(ImageFilter.GaussianBlur(0.9))
    shade = Image.linear_gradient("L").rotate(rnd.choice([20, 70, 110]), expand=False).resize((w, h))
    base = Image.composite(base, base.point(lambda v: min(255, int(v * 1.22))), shade)
    patch = Image.merge("RGB", [base, base, base.point(lambda v: min(255, v + 3))])

    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).polygon(poly, fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(1.2))
    im.paste(patch, (0, 0), mask)

    # sealed joint along the cut, and a few roller marks
    d = ImageDraw.Draw(im)
    d.line(poly + [poly[0]], fill=(30, 30, 32), width=5, joint="curve")
    for _ in range(3):
        y = rnd.randint(300, 660)
        d.line([(poly[0][0] + 20, y), (poly[1][0] - 20, y + rnd.randint(-6, 6))], fill=(62, 62, 64), width=1)
    return im


def frame(im: Image.Image, seed: int) -> Image.Image:
    rnd = random.Random(seed * 7 + 1)
    w, h = im.size
    if seed % 2:
        im = ImageOps.mirror(im)
    s = rnd.uniform(0.72, 0.9)
    cw, ch = int(w * s), int(h * s)
    x, y = rnd.randint(0, w - cw), rnd.randint(0, h - ch)
    im = im.crop((x, y, x + cw, y + ch)).resize((1024, int(1024 * ch / cw)), Image.LANCZOS)
    im = ImageEnhance.Brightness(im).enhance(rnd.uniform(0.9, 1.12))
    return ImageEnhance.Contrast(im).enhance(rnd.uniform(0.95, 1.1))


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for i in range(1, 9):
        frame(patched(i // 2 + 1), i).save(OUT / f"after-patch-{i}.jpg", "JPEG", quality=84, optimize=True)
    print(f"wrote 8 photos to {OUT}")


if __name__ == "__main__":
    main()
