"""Draws the mist that drifts over the loading pictures: a strip that repeats sideways.  python tools/board/mist.py <out.webp>"""
import sys

import numpy as np
from PIL import Image

W, H = 640, 160
rng = np.random.default_rng(4)
x, y = np.meshgrid(np.arange(W) / W * 2 * np.pi, np.arange(H) / H)
v = np.zeros((H, W))
for k in range(1, 9):
    for _ in range(4):
        v += np.sin(k * x + rng.uniform(0, 7) + rng.uniform(-6, 6) * y * (1 + k / 3)) / k ** 1.1
v = (v - v.min()) / (v.max() - v.min())
soft = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
a = soft((v - .25) / .6) * soft(y / .75) * soft((1.02 - y) / .3) * .8
Image.fromarray(np.dstack([np.full((H, W), c, np.uint8) for c in (150, 172, 196)] + [(a * 255).astype(np.uint8)])).save(sys.argv[1], quality=50, alpha_quality=50, method=6)
