#!/usr/bin/env python3
"""A picture for "What's new" (src/news.ts): python3 tools/newspic.py <name> <shot> | <name> <before> <after>
Writes public/news/<name>.webp, 960x540. With two shots the first is on the left, before, and an arrow leads to the second. Needs Pillow."""
import io, os, sys
from PIL import Image, ImageDraw
W, H, LEAN, K = 960, 540, 36, 3

def fit(path, w):
    im = Image.open(path).convert('RGB'); s = min(im.width / w, im.height / H); x, y = (im.width - w * s) / 2, (im.height - H * s) / 2
    return im.resize((w, H), Image.LANCZOS, box=(x, y, x + w * s, y + H * s))

def pair(before, after):
    out = Image.new('RGB', (W, H)); out.paste(fit(before, W // 2 + 40), (0, 0))
    right = Image.new('RGB', (W, H)); right.paste(fit(after, W // 2 + 40), (W // 2 - 40, 0))
    m, y, r = W * K / 2, H * K / 2, 27 * K
    mask = Image.new('L', (W * K, H * K)); ImageDraw.Draw(mask).polygon([(m + LEAN * K, 0), (W * K, 0), (W * K, H * K), (m - LEAN * K, H * K)], fill=255)
    out.paste(right, (0, 0), mask.resize((W, H), Image.LANCZOS))
    seam = Image.new('RGBA', (W * K, H * K)); d = ImageDraw.Draw(seam)
    d.line([(m + LEAN * K, 0), (m - LEAN * K, H * K)], fill='#f3e3c0', width=5 * K); d.ellipse([m - r, y - r, m + r, y + r], fill='#f3e3c0')
    d.line([(m - 14 * K, y), (m + 4 * K, y)], fill='#2a1a12', width=6 * K); d.polygon([(m + K, y - 11 * K), (m + 16 * K, y), (m + K, y + 11 * K)], fill='#2a1a12')
    seam = seam.resize((W, H), Image.LANCZOS); out.paste(seam, (0, 0), seam); return out

if __name__ == '__main__':
    if len(sys.argv) not in (3, 4): sys.exit(__doc__)
    name, *shots = sys.argv[1:]
    im = pair(*shots) if len(shots) == 2 else fit(shots[0], W)
    for quality in range(74, 20, -6):
        file = io.BytesIO(); im.save(file, 'WEBP', quality=quality, method=6)
        if file.tell() < 55_000: break
    path = os.path.join(os.path.dirname(__file__), '..', 'public', 'news', f'{name}.webp')
    open(path, 'wb').write(file.getvalue()); print(os.path.normpath(path), file.tell(), 'bytes, quality', quality)
