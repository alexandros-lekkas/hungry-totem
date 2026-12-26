import sys
from pathlib import Path
from PIL import Image, ImageFilter
src, out, wide, top = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
Path(out).mkdir(parents=True, exist_ok=True); logo = Image.open('out/title/public/art/logo.webp').convert('RGBA'); tall = round(wide * logo.height / logo.width)
FROM, LAND = 48, 16
for i, f in enumerate(sorted(Path(src).glob('*.jpg'))):
    im = Image.open(f).convert('RGB')
    if im.size != (1920, 1080): im = im.resize((1920, 1080), Image.LANCZOS)
    t = (i - FROM) / LAND
    if t > 0:
        k = min(1, t); size = 1 + 0.35 * (1 - k) ** 3; seen = min(1, k * 1.8)
        w, h = round(wide * size), round(tall * size); l = logo.resize((w, h), Image.LANCZOS); a = l.getchannel('A').point(lambda x: int(x * seen)); l.putalpha(a)
        x, y = 960 - w // 2, top + tall // 2 - h // 2
        s = Image.new('L', im.size); s.paste(a, (x, y + 10)); s = s.filter(ImageFilter.GaussianBlur(22)).point(lambda v: int(v * 0.75))
        im.paste((0, 0, 0), (0, 0), s); im.paste(l, (x, y), l)
    im.save(f'{out}/{i:04d}.png', compress_level=3)
