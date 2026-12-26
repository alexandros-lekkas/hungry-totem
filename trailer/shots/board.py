"""board.py <run> <out> <first> <last>: a slow camera over the pictures. Close on the board, back when the sky turns red, then slowly in."""
import sys, os
from PIL import Image
from concurrent.futures import ProcessPoolExecutor
run, out, a, z = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); os.makedirs(out, exist_ok=True)
def soft(k): k = max(0, min(1, k)); return k*k*k*(k*(6*k-15)+10)
# picture, zoom, middle of the view (part of the width and height)
def view(i):
    # Never at rest: it drifts in before the press, falls back with the change, drifts in again.
    zin, zout = 1.34 + 0.0012 * i, 1.0 + 0.0005 * max(0, i - 74)
    k = soft((i - 56) / 34)
    zoom = zin + (zout - zin) * k
    cx, cy = 0.5 + (0.58 - 0.5) * k, 0.39 + (0.5 - 0.39) * k
    h = 0.5 / zoom
    return zoom, min(max(cx, h), 1 - h), min(max(cy, h), 1 - h)
def one(i):
    im = Image.open(f'{run}/pics/{i:04d}.jpg').convert('RGB'); W, H = im.size; zoom, cx, cy = view(i)
    w, h = W / zoom, H / zoom; x, y = cx * W - w / 2, cy * H - h / 2
    im.resize((1920, 1080), Image.LANCZOS, box=(x, y, x + w, y + h)).save(f'{out}/{i - a:04d}.png', compress_level=1)
if __name__ == '__main__':
    os.nice(10)
    with ProcessPoolExecutor(6) as p: list(p.map(one, range(a, z + 1), chunksize=4))
