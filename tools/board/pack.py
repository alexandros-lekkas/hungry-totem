"""Cuts the rendered boards to what is used and packs them for the page.
  python tools/board/pack.py <folder of boards.py> <src/ui> <public/art>
Prints the size of each and where its ends stop, for `border-image` in ui.css."""
import os
import sys

import numpy as np
from PIL import Image

src, ui, art = sys.argv[1:4]
# name: (height in the file, how much lighter, how warm)
# 'pale' is the first board again, bleached: the one main button of a screen.
PIECES = {'pale': (190, 1.0), 'b1': (150, 1.7), 'b2': (150, 1.75), 'b3': (150, 1.7), 'dark': (120, 1.25), 'code': (150, 1.6), 'raft': (560, 0.9), 'key': (108, 1.12), 'keydark': (108, 1.0),
          'tag': (112, 1.12), 'sheet': (420, 1.1), 'round_': (136, 1.3), 'round2': (136, 1.3), 'surf': (300, 1.12), 'post': (1000, 1.25)}
total = 0
for name, (h, light) in PIECES.items():
    im = Image.open(os.path.join(src, {'pale': 'b1', 'keydark': 'key'}.get(name, name) + '.png')).convert('RGBA')
    im = im.crop(im.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox())
    a = np.asarray(im).astype(float) / 255
    a[..., :3] = np.where(light > 1, 1 - (1 - a[..., :3]) ** light, a[..., :3] * light)
    if name in ('b1', 'b2', 'b3', 'code'):
        # The grain is calm where the word stands, so thin letters stay easy to read.
        calm = np.clip((np.arange(a.shape[1]) / a.shape[1] - .16) / .08, 0, 1)[None, :, None]
        even = (a[..., :3] * a[..., 3:]).sum((0, 1)) / a[..., 3].sum()
        a[..., :3] = a[..., :3] * (1 - .45 * calm) + even * .33 * calm
    if name == 'keydark':
        a[..., :3] = a[..., :3] ** 1.25 * 0.42
    if name == 'pale':
        c = a[..., :3]
        grey = c.mean(-1, keepdims=True)
        # The rope on its left keeps its colour.
        wood = np.clip((np.arange(a.shape[1]) / a.shape[1] - .16) / .05, 0, 1)[None, :, None]
        c = 1 - (1 - c) ** (1.2 + 1.9 * wood)
        grey = 1 - (1 - grey) ** (1.2 + 1.9 * wood)
        a[..., :3] = np.clip(c * (1 - .3 * wood) + grey * np.array([1.0, .9, .74]) * .3 * wood, 0, 1)
    im = Image.fromarray((a * 255 + .5).astype('uint8'))
    im = im.resize((round(im.width * h / im.height), h), Image.LANCZOS)
    f = os.path.join(ui, name.rstrip('_') + '.webp')
    im.save(f, quality=78, alpha_quality=88, method=6)
    total += os.path.getsize(f)
    print(f'{name:7} {im.width}x{im.height} {os.path.getsize(f) / 1000:.1f} KB')

# The rope repeats: find the step after which it looks the same, and cut at whole steps.
im = Image.open(os.path.join(src, 'fuse.png')).convert('RGBA')
box = im.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox()
im = im.crop((0, box[1], im.width, box[3]))
a = np.asarray(im).astype(float)
a[..., :3] *= a[..., 3:] / 255
mid = a[:, im.width // 4: im.width * 3 // 4]
best = min(range(60, mid.shape[1] // 2), key=lambda s: np.abs(mid[:, s:] - mid[:, :-s]).mean())
off = np.abs(mid[:, best:] - mid[:, :-best]).mean()
k = 52 / im.height
x = im.width // 4
im = im.crop((x, 0, x + best, im.height)).resize((round(best * k), 52), Image.LANCZOS)
f = os.path.join(art, 'rope.webp')
im.save(f, quality=80, method=6)
im.rotate(90, expand=True).save(os.path.join(ui, 'cord.webp'), quality=80, method=6)
im.save(os.path.join(ui, 'rope.webp'), quality=80, method=6)
print(f'rope {im.width}x{im.height} step {best} off {off:.1f} {os.path.getsize(f) / 1000:.1f} KB')
print(f'all {total / 1000:.0f} KB')
