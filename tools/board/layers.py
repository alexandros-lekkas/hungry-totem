"""Cuts the pictures of tools/blender/layers.py into what is behind and who is in front, for src/loading.ts.
  python tools/board/layers.py <folder> <public/art> <scene...>   prints where the front pieces sit."""
import json
import os
import subprocess
import sys

import numpy as np
from PIL import Image

src, out, *names = sys.argv[1:]
MOST = {'behind': 74_000, 'front': 98_000}


def pack(im, path, most):
    im.save('/tmp/board-layer.png')
    for q in (84, 80, 76, 72, 68, 62, 56, 50, 44, 38, 32):
        subprocess.run(['cwebp', '-quiet', '-m', '6', '-sharp_yuv', '-q', str(q), '-alpha_q', '70', '/tmp/board-layer.png', '-o', path], check=True)
        if os.path.getsize(path) <= most:
            break
    return q, os.path.getsize(path)


boxes = {}
for n in names:
    for v in ('wide', 'tall'):
        f = os.path.join(src, f'{n}-{v}-')
        if not os.path.exists(f + 'plate.png'):
            continue
        mask = Image.open(f + 'mask.png').convert('L')
        whole = Image.open(f + 'whole.png').convert('RGB').resize(mask.size, Image.LANCZOS)
        mask = np.asarray(mask, np.float32) / 255
        mask = np.clip((mask - 0.03) / 0.94, 0, 1)
        ys, xs = np.nonzero(mask > 0.02)
        h, w = mask.shape
        x0, x1, y0, y1 = max(0, xs.min() - 3), min(w, xs.max() + 4), max(0, ys.min() - 3), min(h, ys.max() + 4)
        rgba = np.dstack([np.asarray(whole), (mask * 255).astype(np.uint8)])[y0:y1, x0:x1]
        tag = f'load-{n}' + ('-tall' if v == 'tall' else '')
        a = pack(Image.fromarray(rgba), os.path.join(out, tag + '-front.webp'), MOST['front'])
        b = pack(Image.open(f + 'plate.png').convert('RGB'), os.path.join(out, tag + '-behind.webp'), MOST['behind'])
        boxes.setdefault(n, {})[v] = [round(float(k), 4) for k in (x0 / w, y0 / h, (x1 - x0) / w, (y1 - y0) / h)]
        print(tag, 'front', a, 'behind', b, file=sys.stderr)
print(json.dumps(boxes))
