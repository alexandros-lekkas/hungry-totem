"""Hollow outlines of the parts and the heart, for what is still missing: the thing in grey, dark, with a cream line round it. python3 tools/hudholes.py"""
from PIL import Image, ImageEnhance, ImageFilter, ImageOps
for name in ('fuel', 'battery', 'propeller', 'heart'):
    thing = Image.open(f'public/art/thing-{name}.webp').convert('RGBA')
    thing = thing.crop(thing.split()[3].getbbox())
    k = 128 / max(thing.size)
    small = thing.resize((round(thing.width * k), round(thing.height * k)), Image.LANCZOS)
    full = Image.new('RGBA', (160, 160)); full.paste(small, ((160 - small.width) // 2, (160 - small.height) // 2))
    a = full.split()[3].point(lambda v: 255 if v > 110 else 0)
    grow = lambda im, n: im.filter(ImageFilter.MaxFilter(n * 2 + 1)).filter(ImageFilter.GaussianBlur(2.2)).point(lambda v: max(0, min(255, round((v - 100) * 4.6))))
    edge, line, inside = grow(a, 12), grow(a, 8), grow(a, 2)
    out = Image.new('RGBA', a.size, (36, 22, 26, 0)); out.putalpha(edge.point(lambda v: v * 9 // 10))
    out.paste((255, 233, 196, 255), (0, 0), line)
    out = Image.composite(Image.new('RGBA', a.size, (30, 22, 32, 200)), out, inside)
    if name != 'heart':
        grey = ImageOps.autocontrast(ImageOps.grayscale(full.convert('RGB')), mask=a)
        ghost = Image.merge('RGBA', [grey.point(lambda v, t=t: round(30 + v * t)) for t in (0.42, 0.38, 0.42)] + [a.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))])
        out.alpha_composite(ghost)
    out.save(f'public/art/thing-{name}-none.webp', quality=88, method=6)
