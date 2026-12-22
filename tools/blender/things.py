"""The totem, lanterns, torches, rocks and wooden things."""
import numpy as np

from people import folds
from sdf import *


def _bevel(p, a, b, n=5.0):
    """A rounded square seen from above: 1 on the edge."""
    return (np.abs(p[:, 0] / a) ** n + np.abs(p[:, 2] / b) ** n) ** (1 / n)


def stone_block(y0, y1, w0, w1, r=0.14, deep=0.92, n=5.0):
    """Rounded square stage from y0 to y1, w0 wide at the bottom and w1 at the top."""
    def f(p):
        t = np.clip((p[:, 1] - y0) / (y1 - y0), 0, 1)
        w = w0 + (w1 - w0) * t
        a = (_bevel(p, w, w * deep, n) - 1) * w * 0.95 + r
        b = np.abs(p[:, 1] - (y0 + y1) / 2) - (y1 - y0) / 2 + r
        return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - r
    return f


def grooves(levels, wide=0.045, deep=0.075, seed=0):
    """Joints between blocks. levels: (y0, y1, angles of upright joints)."""
    def f(p):
        q = p + 0.05 * np.column_stack([noise(p, 1.3, seed), noise(p, 1.3, seed + 1), noise(p, 1.3, seed + 2)])
        d = np.full(len(p), 9.0, F)
        a = np.arctan2(q[:, 0], q[:, 2])
        r = np.hypot(q[:, 0], q[:, 2])
        for y0, y1, angles in levels:
            d = np.minimum(d, np.abs(q[:, 1] - y0))
            m = (q[:, 1] > y0) & (q[:, 1] < y1)
            for k in angles:
                e = np.abs((a - k + np.pi) % (2 * np.pi) - np.pi) * r
                d = np.where(m, np.minimum(d, e), d)
        return deep * np.exp(-(d / wide) ** 2)
    return f


def totem_shape():
    face = stone_block(1.1, 6.35, 2.5, 2.2, 0.22)
    band = stone_block(5.75, 6.75, 2.42, 2.36, 0.2)
    top = melt(0.3, band, both(egg((0, 6.55, 0), (2.2, 1.15, 2.05)), lambda p: 6.3 - p[:, 1]))
    jaw = stone_block(1.0, 3.12, 2.62, 2.58, 0.2)
    front = lambda p: 0.3 - p[:, 2]
    # Heavy brow, low in the middle.
    brow = both(brick((0, 5.58, 2.12), (1.98, 0.29, 0.5), 0.2), front)
    browf = lambda p: brow(np.column_stack([p[:, 0], p[:, 1] - 0.26 * np.minimum(np.abs(p[:, 0]) / 1.7, 1.2) + 0.1, p[:, 2] + 0.10 * np.abs(p[:, 0])]))
    nose = limb((0, 5.4, 2.06), (0, 3.95, 2.68), 0.26, 0.42)
    nose = melt(0.12, both(nose, lambda p: 3.62 - p[:, 1], 0.12), mirror(egg((0.4, 3.9, 2.4), (0.26, 0.25, 0.3))))
    ears = mirror(cut(brick((2.42, 4.35, 0.15), (0.32, 1.0, 0.62), 0.16), brick((2.72, 4.35, 0.15), (0.16, 0.62, 0.32), 0.12), 0.05))
    body = melt(0.1, face, top, jaw, browf, ears)
    body = melt(0.16, body, nose)
    sockets = mirror(lambda p: np.maximum((np.hypot((p[:, 0] - 1.04) / 0.72, (p[:, 1] - 4.55) / 0.74) - 1) * 0.7, 1.12 - p[:, 2]))
    rims = mirror(lambda p: np.hypot((np.hypot((p[:, 0] - 1.04) / 0.8, (p[:, 1] - 4.55) / 0.82) - 1) * 0.8, (p[:, 2] - 1.98 + 0.05 * p[:, 0]) * 0.9) - 0.1)

    def crescent(p, g=0.0):
        """A wide frown."""
        x = p[:, 0]
        arch = 3.16 - 0.72 * (x / 1.35) ** 2
        low = 1.96 - 0.2 * (x / 1.35) ** 2 + 0.3 * np.exp(-(x / 0.75) ** 2)
        return np.maximum(np.maximum(p[:, 1] - arch, low - p[:, 1]) * 0.85, np.abs(x) - 1.55) - g
    mouth = lambda p: np.maximum(crescent(p), 0.9 - p[:, 2])
    lips = lambda p: np.hypot(crescent(p, 0.05), (p[:, 2] - 2.38) * 0.8) - 0.17
    body = melt(0.1, body, rims, lips)
    body = cut(cut(body, sockets, 0.09), mouth, 0.09)
    nostrils = mirror(egg((0.22, 3.62, 2.66), (0.12, 0.14, 0.17)))
    body = cut(body, nostrils, 0.05)
    base = join(stone_block(-0.6, 0.95, 3.3, 3.12, 0.24), stone_block(0.7, 1.32, 2.86, 2.8, 0.16))
    teeth = []
    for x, w, h in ((-0.62, 0.2, 0.17), (-0.17, 0.2, 0.22), (0.62, 0.21, 0.19)):
        teeth.append(put(brick((0, 0, 0), (w, h, 0.17), 0.07), at(x, 3.12 - 0.72 * (x / 1.35) ** 2 - h * 0.5, 1.98) @ turn(0.06, 0, x * 0.12)))
    g1 = grooves([(1.32, 3.1, (-2.6, -1.75, -0.98, 0.98, 1.7, 2.5)), (3.13, 5.6, (-2.2, -1.35, 1.35, 2.2)), (5.68, 6.72, (-2.7, -1.9, -1.15, -0.42, 0.36, 1.1, 1.9, 2.7))], 0.04, 0.08)
    g2 = grooves([(0.98, 1.3, (-2.6, -1.8, -1.0, -0.3, 0.5, 1.2, 2.0, 2.8)), (-0.8, 0.95, (-2.3, -1.5, -0.8, -0.05, 0.7, 1.5, 2.4))], 0.05, 0.1, 4)

    def worn(p):
        a, _ = cells(p, 1.15, 5)
        chip = np.maximum(0, noise(p, 1.7, 31) - 0.42) * 0.42
        return 0.055 * noise(p, 0.75, 8) + 0.022 * noise(p, 2.2, 9) - 0.06 * (0.75 - a) - chip * 0.55
    teeth_s = join(*teeth)
    stone = join(grow(body, lambda p: worn(p) - g1(p), 0.5), grow(base, lambda p: worn(p) - g2(p), 0.5))
    return stone, teeth_s


def moss_on(shape, reach=(0.18, 0.45, 0.8, 1.25), seed=0, amount=0.0, drip=1.0, e=0.09):
    """How mossy each point is: tops of ledges, and running down from them in tongues."""
    def f(p):
        n = normals_at(shape, p, e)
        patch = noise(p, 0.9, seed + 3)
        m = smooth(0.35, 0.72, n[:, 1] + 0.28 * patch + amount)
        col = noise(np.column_stack([p[:, 0], p[:, 1] * 0.12, p[:, 2]]).astype(F), 2.1, seed + 7) + 0.45 * noise(np.column_stack([p[:, 0], p[:, 1] * 0.12, p[:, 2]]).astype(F), 5.0, seed + 8)
        for h in reach:
            q = p + v(0, h * drip, 0) - n * 0.13
            over = smooth(-0.02, 0.1, shape(q.astype(F)))
            m = np.maximum(m, over * smooth(-0.25 + h * 0.75, 0.02 + h * 0.75, col + amount) * (n[:, 1] > -0.35))
        return m
    return f


def totem():
    stone, teeth = totem_shape()
    big = ((-4, -1, -4), (4, 8.6, 4))
    eye = lambda s: Part(egg((0, 0, 0), (0.76, 0.78, 0.34)), 'iris:9cff5c:6', 0.02, at(s * 1.04, 4.55, 0.98), ((-1, -1, -1), (1, 1, 1)), 'eyeball', {'look': lambda p: np.hypot(p[:, 0] + 0.1, (p[:, 1] + 0.13) * 0.95)})

    def bare(p):
        """No moss across the mouth, the eyes and the tip of the nose."""
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        m = smooth(-0.1, 0.2, np.maximum(np.abs(x) - 1.62, np.abs(y - 2.45 + 0.35 * (x / 1.35) ** 2) - 0.52))
        e = smooth(0.0, 0.22, np.hypot(np.abs(x) - 1.04, y - 4.5) - 0.74)
        n = smooth(0.0, 0.25, np.hypot(x / 0.75, y - 4.0) - 0.5)
        return np.where(z > 0.9, m * e * n, 1)
    mo = moss_on(stone, amount=-0.06)
    return [Part(stone, 'stone:7a6a6c', 0.026, reach=big, name='totem', attrs={'moss': lambda p: mo(p) * bare(p)}), Part(grow(teeth, lambda p: 0.02 * noise(p, 3, 4) - 0.02 * np.maximum(0, noise(p, 5, 6))), 'stone:a3937f', 0.018, reach=big, name='teeth', attrs={'moss': lambda p: 0.35 * smooth(0.1, 0.6, noise(p, 2.4, 3))}),
            eye(-1), eye(1)]


def lantern(m=None, bright=1.0):
    """Hangs down from the origin, where the hand holds it. 0.36 tall."""
    IRON_, D = 'metal:6a4a34', at(0, -0.05, 0)
    y = -0.05
    base = melt(0.008, drum((0, -0.345, 0), 0.014, 0.082, 0.078, 1, 0.008), drum((0, -0.318, 0), 0.016, 0.066, 0.055, 1, 0.006))
    cap = melt(0.008, drum((0, -0.137, 0), 0.013, 0.082, 0.05, 1, 0.006), drum((0, -0.11, 0), 0.02, 0.045, 0.036, 1, 0.006), drum((0, -0.083, 0), 0.008, 0.052, 0.03, 1, 0.005))
    posts = [curve([(np.sin(a) * 0.058, -0.315, np.cos(a) * 0.058), (np.sin(a) * 0.086, -0.23, np.cos(a) * 0.086), (np.sin(a) * 0.066, -0.145, np.cos(a) * 0.066)], 0.0062, 6) for a in np.arange(4) * np.pi / 2 + 0.6]
    rim = ring((0, -0.232, 0), 0.0855, 0.0045)
    handle = lambda p: np.hypot(np.hypot(p[:, 0], (p[:, 1] + 0.05) * 1.0) - 0.052, p[:, 2]) - 0.0075
    handle = both(handle, lambda p: -0.085 - p[:, 1])
    glass = egg((0, -0.232, 0), (0.076, 0.092, 0.076))
    flame = melt(0.02, egg((0, -0.255, 0), (0.024, 0.032, 0.024)), limb((0, -0.24, 0), (0.004, -0.185, 0), 0.02, 0.003))
    r = ((-0.2, -0.45, -0.2), (0.2, 0.1, 0.2))
    return [Part(join(base, cap, rim, handle, *posts), IRON_, 0.0032, reach=r, name='lantern'), Part(both(shell(glass, 0.0015), lambda p: np.abs(p[:, 1] + 0.232) - 0.083), 'amber::1.4', 0.0032, reach=r, name='glass'),
            Part(flame, 'spirit:ffb04a:60', 0.003, reach=r, name='wick')]


def torch(seed=0, height=1.5):
    r = ((-0.6, -0.3, -0.6), (0.6, height + 1.1, 0.6))
    pole = grow(limb((0, -0.2, 0), (0.03, height, 0), 0.062, 0.05), lambda p: 0.007 * noise(p, (16, 4, 16), seed) + 0.003 * np.sin(np.arctan2(p[:, 0], p[:, 2]) * 7))
    wraps = join(*[put(ring((0, 0, 0), 0.062, 0.013), at(0.026, height - 0.16 + i * 0.023, 0) @ turn(0.06 * (-1) ** i, 0, 0.05)) for i in range(4)])
    cup = cut(drum((0.03, height + 0.06, 0), 0.09, 0.07, 0.125, 1, 0.015), drum((0.03, height + 0.1, 0), 0.09, 0.05, 0.108, 1, 0.01))
    bars = join(*[limb((0.03 + np.sin(a) * 0.075, height - 0.02, np.cos(a) * 0.075), (0.03 + np.sin(a) * 0.14, height + 0.2, np.cos(a) * 0.14), 0.011, 0.009) for a in np.arange(6) * 1.047])
    coals = join(*[orb((0.03 + np.sin(i * 2.4) * 0.055, height + 0.1 + 0.015 * (i % 3), np.cos(i * 2.4) * 0.055), 0.04) for i in range(8)])
    return [Part(pole, 'wood:59402c:y', 0.007, reach=r), Part(wraps, 'rope:8f7a55', 0.005, reach=r), Part(join(cup, bars), 'rust:4a4442', 0.006, reach=r), Part(coals, 'spirit:ff5a14:4', 0.007, reach=r)] + flames((0.03, height + 0.1, 0), 0.14, 0.5, seed, r)


def flames(o, wide, tall, seed=0, reach=None, n=5, power=11):
    """Three skins of fire, thin red outside, near white inside, and a few sparks."""
    rng = np.random.default_rng(seed + 40)
    lean = [(rng.random(), rng.random(), rng.normal(), rng.normal()) for _ in range(n)]
    out = []
    for k, up, what in ((1.0, 1.0, 'out'), (0.72, 0.74, 'mid'), (0.42, 0.46, 'in')):
        t = []
        for i, (e, f, g, h_) in enumerate(lean):
            a = i * 2.4 + e
            q = wide * 0.62 * (0 if i == 0 else 1) * (0.55 + 0.45 * k)
            h = tall * up * (1.0 if i == 0 else 0.38 + 0.42 * f)
            x, z = o[0] + np.sin(a) * q, o[2] + np.cos(a) * q
            s = 0.13 * tall * up
            r = wide * k * (0.5 if i == 0 else 0.38)
            t.append(curve([(x, o[1] + 0.02 * tall, z), (x + g * s * 0.35, o[1] + h * 0.3, z), (x - g * s * 0.75, o[1] + h * 0.62, z + h_ * s * 0.3), (x * 0.75 + o[0] * 0.25 + g * s * 1.1, o[1] + h, z)], [r * 0.8, r, r * 0.5, 0.004], 7))
        f = melt(wide * 0.07, *t)
        out.append(Part(f, 'flame::' + what, max(0.004, tall * 0.011), reach=reach, attrs={'along': lambda p, h=tall * up: np.clip((p[:, 1] - o[1]) / h, 0, 1)}))
    sparks = join(*[orb((o[0] + rng.normal() * wide * 0.7, o[1] + tall * (0.8 + 0.6 * rng.random()), o[2] + rng.normal() * wide * 0.5), tall * 0.008 * (0.7 + rng.random())) for _ in range(12)])
    out.append(Part(sparks, 'spirit:ff7a1e:14', max(0.0025, tall * 0.004), reach=reach))
    return out


def rock(seed=0):
    """About one unit wide, flat faces with soft edges."""
    rng = np.random.default_rng(seed)
    dirs = rng.normal(size=(13, 3)).astype(F)
    dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
    dist = (0.5 + 0.2 * rng.random(13)).astype(F)

    def f(p):
        q = p * v(1, 1.35, 1)
        d = q @ dirs.T - dist
        m = d.max(1)
        k = 0.045
        return (m + k * np.log(np.exp(np.clip((d - m[:, None]) / k, -30, 0)).sum(1))) * 0.75 - 0.03 * noise(p, 2.6, seed) - 0.01 * noise(p, 7, seed + 1)
    r = ((-1, -1, -1), (1, 1, 1))
    return [Part(f, 'stone:75666a', 0.014, reach=r, name='rock', attrs={'moss': moss_on(f, (0.08, 0.18, 0.3), seed, -0.05, e=0.04)})]


def barrel(seed=0):
    def f(p):
        a = np.arctan2(p[:, 0], p[:, 2])
        r = np.hypot(p[:, 0], p[:, 2])
        y = (p[:, 1] - 0.45) / 0.45
        k = np.abs((a / (2 * np.pi) * 14) % 1 - 0.5)
        big = 0.29 + 0.065 * (1 - y * y) - 0.012 * np.clip((k - 0.43) * 14, 0, 1)
        d = np.maximum(r - big + 0.005 * noise(p, (12, 2, 12), seed), np.abs(p[:, 1] - 0.45) - 0.45)
        lid = np.maximum(r - 0.26, 0.86 - p[:, 1])
        return np.maximum(d, -lid) * 0.85 - 0.006
    hoops = lambda p: np.min([np.maximum(np.abs(np.hypot(p[:, 0], p[:, 2]) - 0.297 - 0.065 * (1 - ((h - 0.45) / 0.45) ** 2)) - 0.009, np.abs(p[:, 1] - h) - 0.026) for h in (0.1, 0.27, 0.63, 0.8)], 0) - 0.003
    r = ((-0.6, -0.1, -0.6), (0.6, 1.1, 0.6))
    return [Part(f, 'wood:6b4a32:y', 0.006, reach=r), Part(hoops, 'rust:5a5654', 0.005, reach=r)]


def crate(seed=0):
    b = []
    for i in range(4):
        y = -0.33 + i * 0.22
        b.append(brick((0, y, 0), (0.42, 0.1, 0.4), 0.014))
    fr = join(*[brick((s * 0.4, 0, t * 0.4), (0.055, 0.46, 0.045), 0.012) for s in (-1, 1) for t in (-1, 1)], *[brick((0, s * 0.41, t * 0.42), (0.44, 0.055, 0.03), 0.012) for s in (-1, 1) for t in (-1, 1)], *[brick((t * 0.43, s * 0.41, 0), (0.03, 0.055, 0.42), 0.012) for s in (-1, 1) for t in (-1, 1)])
    dia = put(brick((0, 0, 0.42), (0.5, 0.045, 0.02), 0.01), turn(0, 0, 0.75))
    w = lambda p: 0.006 * noise(p, 5, seed)
    up = at(0, 0.46, 0)
    return [Part(grow(join(*b), w), 'wood:70492e:x', 0.0075, up), Part(grow(join(fr, dia), w), 'wood:5b3b26:x', 0.0065, up)]


def pier(n=9, wide=1.1, gap=0.42, seed=0):
    """Planks along +z on posts, the top at y = 0."""
    rng = np.random.default_rng(seed)
    planks = []
    for i in range(n):
        planks.append(Part(put(grow(brick((0, 0, 0), (wide * (1 + rng.normal() * 0.03), 0.04, gap * 0.455), 0.018), lambda p, i=i: 0.008 * noise(p, (2, 9, 9), i) - 0.012 * np.maximum(0, noise(p, (1.5, 14, 14), i + 9) - 0.2)), at(rng.normal() * 0.03, rng.normal() * 0.008, i * gap) @ turn(rng.normal() * 0.02, rng.normal() * 0.025, rng.normal() * 0.012)), 'wood:6a4a34:x', 0.012, reach=((-2, -0.3, -0.6), (2, 0.3, n * gap + 0.4))))
    posts = []
    for i in range(0, n, 4):
        for s in (-1, 1):
            h = 0.55 + rng.random() * 0.25
            posts.append(grow(limb((s * wide * 1.02, -2.6, i * gap), (s * wide * 1.0, h, i * gap), 0.12, 0.105), lambda p: 0.012 * noise(p, (9, 2, 9), seed)))
            posts[-1] = below(posts[-1], h, 0.03)
    beams = join(*[brick((s * wide * 0.8, -0.14, (n - 1) * gap / 2), (0.07, 0.09, n * gap / 2), 0.02) for s in (-1, 1)])
    r = ((-2, -2.7, -0.6), (2, 1.2, n * gap + 0.4))
    ropes = join(*[put(ring((0, 0, 0), 0.125, 0.022), at(s * wide, 0.3 + k * 0.042, i * gap)) for i in range(0, n, 4) for s in (-1, 1) for k in range(3)])
    return planks + [Part(join(*posts), 'wood:59402f:y', 0.014, reach=r), Part(beams, 'wood:4d3728:z', 0.016, reach=r), Part(ropes, 'rope:8f7a55', 0.009, reach=r)]


def boat(seed=0):
    """A small wooden rowing boat, bow along +z, floating at y = 0."""
    def hull(p, g=0.0):
        t = np.clip(p[:, 2] / 1.6, -1, 1)
        w = 0.62 * np.sqrt(np.clip(1 - np.abs(t) ** 2.6, 0.0004, 1)) * np.where(t < -0.9, 1, 1)
        k = np.clip((p[:, 1] + 0.25) / 0.65, 0, 1)
        half = w * (0.55 + 0.45 * k ** 0.6)
        side = np.abs(p[:, 0]) - half
        lip = 0.38 + 0.2 * t * t
        lap = 0.012 * (((p[:, 1] - 0.2 * t * t) * 8) % 1)
        return np.maximum(np.maximum(side + g - lap, -0.25 + g * 1.0 + 0.12 * t * t - p[:, 1]), p[:, 1] - lip) * 0.7
    r = ((-1, -0.5, -2), (1, 1, 2))
    f = lambda p: np.maximum(hull(p), -np.maximum(hull(p, 0.05), -9))
    f2 = lambda p: np.maximum(hull(p), -(hull(p, 0.055) - 0.0) + np.where(p[:, 1] > 0.3, -9, 0)) if False else np.maximum(hull(p), -(np.maximum(np.abs(p[:, 0]) - (0.62 * np.sqrt(np.clip(1 - np.abs(np.clip(p[:, 2] / 1.52, -1, 1)) ** 2.6, 0.0004, 1)) * (0.55 + 0.45 * np.clip((p[:, 1] + 0.25) / 0.65, 0, 1) ** 0.6) - 0.05), -0.18 - p[:, 1]) * 0.7))
    seats = join(*[brick((0, 0.2, z), (0.52, 0.025, 0.13), 0.012) for z in (-0.6, 0.35)])
    return [Part(f2, 'wood:6a4a36:z', 0.011, reach=r), Part(both(seats, lambda p: hull(p, 0.04)), 'wood:7a5639:x', 0.01, reach=r)]


def propeller():
    """The stolen boat part."""
    def blade(k):
        m = turn(0, 0, k * 2.0944) @ at(0, 0.115, 0) @ turn(0, 0.62, 0)
        return put(egg((0.012, 0.02, 0), (0.075, 0.115, 0.014)), m)
    r = ((-0.35, -0.35, -0.25), (0.35, 0.35, 0.25))
    hub = put(melt(0.02, drum((0, 0, 0), 0.055, 0.042, 0.036, 1, 0.01), egg((0, 0.055, 0), (0.034, 0.036, 0.034))), turn(np.pi / 2))
    return [Part(melt(0.03, hub, *[blade(i) for i in range(3)]), 'metal:c08a3e', 0.0036, reach=r, name='propeller')]


def arch(seed=0):
    """A ruined gateway."""
    blocks = []
    rng = np.random.default_rng(seed)
    for s in (-1, 1):
        for i in range(5):
            blocks.append(put(brick((0, 0, 0), (0.42 + rng.normal() * 0.02, 0.31, 0.42), 0.07), at(s * 1.35, 0.3 + i * 0.62, 0) @ turn(0, rng.normal() * 0.06, rng.normal() * 0.01)))
        blocks.append(brick((s * 1.35, 0.1, 0), (0.55, 0.25, 0.55), 0.08))
    for i in range(4):
        blocks.append(put(brick((0, 0, 0), (0.55, 0.3, 0.44), 0.08), at(-1.5 + i * 1.0, 3.42 + rng.normal() * 0.03, 0) @ turn(0, 0, rng.normal() * 0.03)))
    r = ((-2.6, -0.4, -1), (2.6, 4.2, 1))
    f = grow(join(*blocks), lambda p: 0.04 * noise(p, 1.4, 3) + 0.02 * noise(p, 4, 4))
    return [Part(f, 'stone:77686a', 0.022, reach=r, name='arch', attrs={'moss': moss_on(f, (0.15, 0.35, 0.6), 5, 0.05)})]


def tree(seed=0, height=8.0, wide=0.55):
    """A big trunk with roots and a bent bough to hang vines from."""
    rng = np.random.default_rng(seed)
    parts = [curve([(0, -0.4, 0), (0.1, height * 0.3, 0.05), (-0.15, height * 0.65, 0), (0.1, height, 0.1)], [wide * 1.25, wide, wide * 0.85, wide * 0.6], 6)]
    for i in range(7):
        a = i * 0.9 + rng.random() * 0.4
        parts.append(curve([(0, 1.3, 0), (np.sin(a) * wide * 1.3, 0.55, np.cos(a) * wide * 1.3), (np.sin(a + 0.2) * wide * 2.6, 0.05, np.cos(a + 0.2) * wide * 2.6), (np.sin(a + 0.3) * wide * 3.8, -0.25, np.cos(a + 0.3) * wide * 3.8)], [wide * 0.6, wide * 0.42, wide * 0.26, wide * 0.12], 5))
    f = melt(0.3, *parts)
    f = grow(f, lambda p: 0.05 * np.abs(noise(p, (3.2, 0.7, 3.2), seed)) + 0.05 * noise(p, 1.2, seed + 1))
    r = ((-3, -0.5, -3), (3, height + 0.6, 3))
    return [Part(f, 'bark:5a4032', 0.03, reach=r, name='tree', attrs={'moss': moss_on(f, (0.2, 0.5), seed, 0.12)})]


def bough(seed=0):
    """A thick mossy branch from left to right, 6 long, sagging a little."""
    rng = np.random.default_rng(seed)
    f = curve([(-3.2, 0.5, 0), (-1.8, 0.05, 0.1), (-0.3, 0.1, 0), (1.2, -0.1, 0.1), (2.4, 0.3, 0), (3.2, 0.2, 0.1)], [0.3, 0.26, 0.22, 0.18, 0.13, 0.05], 6)
    g = curve([(0.2, 0.05, 0), (0.8, 0.5, 0.2), (1.5, 0.75, 0.2)], [0.13, 0.1, 0.03], 5)
    f = grow(melt(0.15, f, g), lambda p: 0.03 * noise(p, (1, 4, 4), seed) + 0.02 * noise(p, 3, seed + 1))
    r = ((-3.8, -0.8, -0.8), (3.8, 1.4, 0.8))
    return [Part(f, 'bark:5f4030', 0.016, reach=r, name='bough', attrs={'moss': moss_on(f, (0.1, 0.2), seed, 0.1, e=0.04)})]


def ground(seed=0, half=14.0, path=True):
    """A clearing: soft bumps, stones pressed into mud."""
    def h(p):
        q = np.column_stack([p[:, 0], p[:, 1] * 0, p[:, 2]]).astype(F)
        a, b = cells(q, 1.5, seed + 2)
        slabs = 0.05 * smooth(0.02, 0.2, b - a) * smooth(0.05, 0.4, noise(q, 0.35, seed + 9) + 0.25)
        return 0.14 * noise(q, 0.22, seed) + 0.05 * noise(q, 0.9, seed + 1) + slabs
    return h


def log(seed=0):
    """Something to sit on, along z."""
    f = grow(limb((0, 0.17, -0.55), (0, 0.17, 0.55), 0.17, 0.16), lambda p: 0.02 * np.abs(noise(p, (6, 6, 1.5), seed)) + 0.012 * noise(p, 3, seed))
    f = within(f, z0=-0.62, z1=0.62, k=0.02)
    r = ((-0.5, -0.2, -0.9), (0.5, 0.6, 0.9))
    return [Part(f, 'bark:5a4032', 0.009, reach=r, attrs={'moss': lambda p: p[:, 0] * 0})]


def campfire(seed=0):
    r = ((-1, -0.2, -1), (1, 1.6, 1))
    stones = []
    for i in range(10):
        a = i * 0.628
        stones.append(put(brick((0, 0, 0), (0.105, 0.085, 0.085), 0.06), at(np.sin(a) * 0.47, 0.05, np.cos(a) * 0.47) @ turn(0.2 * np.sin(i * 7), a, 0.2 * np.cos(i * 5))))
    sticks = [limb((np.sin(a) * 0.36, 0.03, np.cos(a) * 0.36), (-np.sin(a) * 0.05, 0.42, -np.cos(a) * 0.05), 0.055, 0.045) for a in np.arange(6) * 1.047 + 0.3]
    coals = join(*[orb((np.sin(i * 2.4) * 0.03 * i ** 0.75, 0.05, np.cos(i * 2.4) * 0.03 * i ** 0.75), 0.055) for i in range(16)])
    return [Part(grow(join(*stones), lambda p: 0.012 * noise(p, 6, 2)), 'stone:6b5f62', 0.009, reach=r, attrs={'moss': lambda p: p[:, 0] * 0}), Part(grow(join(*sticks), lambda p: 0.008 * noise(p, 14, 3)), 'wood:3c281c:y', 0.007, reach=r),
            Part(coals, 'spirit:ff4a10:5', 0.009, reach=r)] + flames((0, 0.08, 0), 0.27, 0.9, 5, r, 9, 8)


def ball():
    """A circus ball, one unit in radius."""
    return [Part(lambda p: np.linalg.norm(p, axis=1) - 0.99 + 0.012 * np.exp(-(np.sin(np.arctan2(p[:, 0], p[:, 2]) * 4) / 0.05) ** 2), 'tent', 0.024, reach=((-1.2,) * 3, (1.2,) * 3), attrs={'stripe': lambda p: np.arctan2(p[:, 0], p[:, 2]) / (2 * np.pi) * 8 + 8})]
