"""Draws the patterned cloth. Needs Pillow (system Python)."""
import math
import os
import random
import sys

from PIL import Image, ImageDraw, ImageFilter

N = 1600  # 0.8 m of cloth, repeating


def tile(bg):
    return Image.new('RGB', (N, N), bg)


def stamp(img, x, y, draw, r, turn):
    """Draws something at four times the size, turned, wrapping round the edges."""
    s = int(r * 2.6)
    im = Image.new('RGBA', (s * 2, s * 2), (0, 0, 0, 0))
    draw(ImageDraw.Draw(im), s, r * 2)
    im = im.rotate(turn, resample=Image.BICUBIC).resize((s, s), Image.LANCZOS)
    for dx in (-N, 0, N):
        for dy in (-N, 0, N):
            img.paste(im, (int(x - s / 2 + dx), int(y - s / 2 + dy)), im)


def petal(d, c, a, r0, r1, w, col):
    pts = []
    for i in range(25):
        t = i / 24
        k = math.sin(math.pi * t ** 0.75) * w
        q = r0 + (r1 - r0) * t
        pts.append((c + math.cos(a) * q - math.sin(a) * k, c + math.sin(a) * q + math.cos(a) * k))
    for i in range(24, -1, -1):
        t = i / 24
        k = -math.sin(math.pi * t ** 0.75) * w
        q = r0 + (r1 - r0) * t
        pts.append((c + math.cos(a) * q - math.sin(a) * k, c + math.sin(a) * q + math.cos(a) * k))
    d.polygon(pts, fill=col)


def mixc(a, b, t):
    return tuple(int(x + (y - x) * t) for x, y in zip(a, b))


def flower(col, heart, n=5):
    def f(d, c, r):
        for i in range(n):
            a = i * 2 * math.pi / n
            petal(d, c, a, 0, r * 0.62, r * 0.25, mixc(col, (0, 0, 0), 0.12))
            petal(d, c, a, 0, r * 0.57, r * 0.21, col)
            petal(d, c, a, r * 0.05, r * 0.42, r * 0.06, mixc(col, (255, 255, 255), 0.35))
        d.ellipse([c - r * .13, c - r * .13, c + r * .13, c + r * .13], fill=heart)
        for i in range(7):
            q = i * 0.9
            d.ellipse([c + math.cos(q) * r * .17 - 4, c + math.sin(q) * r * .17 - 4, c + math.cos(q) * r * .17 + 4, c + math.sin(q) * r * .17 + 4], fill=mixc(heart, (90, 40, 10), .5))
    return f


def sprig(col):
    def f(d, c, r):
        for a in (-0.5, 0.45, 2.6, 3.7):
            petal(d, c, a, r * 0.04, r * 0.6, r * 0.13, col)
            petal(d, c, a, r * 0.08, r * 0.55, r * 0.02, mixc(col, (255, 255, 255), 0.3))
    return f


def frond(col, n=9):
    def f(d, c, r):
        for i in range(n):
            a = -math.pi / 2 + (i - (n - 1) / 2) * 0.33
            petal(d, c, a, 0, r * (0.66 - abs(i - n // 2) * 0.03), r * 0.06, col)
    return f


def palm(d, c, r):
    d.line([(c, c + r * .62), (c - r * .06, c + r * .2), (c, c - r * .08)], fill=(92, 58, 34), width=int(r * .08))
    for i in range(9):
        petal(d, c, math.pi + 0.15 + i * 0.36, 0, r * 0.5, r * 0.06, (24, 98, 62) if i % 2 else (36, 124, 74))


def pineapple(d, c, r):
    for i in range(9):
        petal(d, c - 0, -math.pi / 2 + (i - 4) * 0.24, r * 0.12, r * (0.66 - abs(i - 4) * 0.05), r * 0.055, (56, 108, 44) if i % 2 else (86, 142, 58))
    box = [c - r * .27, c - r * .16, c + r * .27, c + r * .62]
    d.ellipse(box, fill=(196, 124, 30))
    d.ellipse([box[0] + r * .03, box[1] + r * .03, box[2] - r * .07, box[3] - r * .06], fill=(226, 158, 44))
    for i in range(-5, 6):
        for s in (-1, 1):
            x0, y0 = c - r * .3, c + r * .23 + i * r * .11 - s * r * .3
            x1, y1 = c + r * .3, c + r * .23 + i * r * .11 + s * r * .3
            seg = []
            for k in range(41):
                x, y = x0 + (x1 - x0) * k / 40, y0 + (y1 - y0) * k / 40
                if ((x - c) / (r * .265)) ** 2 + ((y - c - r * .23) / (r * .385)) ** 2 < 1:
                    seg.append((x, y))
            if len(seg) > 1:
                d.line(seg, fill=(148, 88, 24), width=max(2, int(r * .022)))


def grid(img, step, r, make, seed, jitter=0.35):
    rng = random.Random(seed)
    n = round(N / step)
    step = N / n
    for j in range(n):
        for i in range(n):
            x = (i + (j % 2) * 0.5 + rng.uniform(-jitter, jitter)) * step
            y = (j + rng.uniform(-jitter, jitter)) * step
            stamp(img, x % N, y % N, make(rng), r * rng.uniform(0.8, 1.2), rng.uniform(-40, 40))


def main(out):
    im = tile((222, 210, 184))
    grid(im, 262, 172, lambda q: pineapple, 1, 0.12)
    im.save(f'{out}/print-pineapple.png')
    im = tile((236, 226, 208))
    grid(im, 118, 86, lambda q: sprig(q.choice([(46, 122, 76), (72, 140, 72), (32, 98, 78)])), 2)
    pal = [(206, 48, 92), (222, 108, 50), (56, 100, 178), (134, 88, 164), (228, 176, 44), (204, 58, 54), (232, 134, 120)]
    grid(im, 150, 118, lambda q: flower(q.choice(pal), (240, 206, 110) if q.random() < .6 else (110, 40, 40)), 3, 0.2)
    grid(im, 230, 62, lambda q: flower(q.choice(pal), (240, 206, 110)), 6, 0.4)
    im.save(f'{out}/print-floral.png')
    im = tile((28, 142, 172))
    d = ImageDraw.Draw(im)
    for i in range(10):
        y = i * 160
        pts = [(x, y + 20 * math.sin(x / N * 2 * math.pi * 3 + i)) for x in range(0, N + 1, 10)]
        d.line(pts, fill=(84, 186, 196) if i % 2 else (222, 196, 110), width=30)
    grid(im, 270, 220, lambda q: palm, 4, 0.2)
    grid(im, 230, 130, lambda q: frond((22, 92, 62) if q.random() < .5 else (46, 126, 72)), 5)
    grid(im, 290, 118, lambda q: flower(q.choice([(222, 62, 44), (238, 128, 46), (214, 44, 72)]), (244, 208, 90)), 7, 0.3)
    im.save(f'{out}/print-hawaii.png')
    im = tile((150, 144, 122))
    grid(im, 330, 230, lambda q: frond((60, 98, 76) if q.random() < .5 else (74, 92, 116)), 8, 0.3)
    grid(im, 400, 250, lambda q: flower((150, 66, 58), (168, 136, 80)), 9, 0.25)
    grid(im, 400, 150, lambda q: sprig((78, 104, 74)), 10, 0.4)
    im = Image.blend(im, im.filter(ImageFilter.GaussianBlur(4)), 0.5)
    im.save(f'{out}/print-faded.png')


if __name__ == '__main__':
    os.makedirs(sys.argv[1], exist_ok=True)
    main(sys.argv[1])
