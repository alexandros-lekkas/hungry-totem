"""Tourists and killers, after References/characters_final, sculpted already in their pose."""
import numpy as np

from sdf import *

V3 = np.array


# --- Shared -------------------------------------------------------------------------------------

def folds(deep=0.005, freq=(7, 5, 7), seed=0):
    """Soft creases in cloth."""
    return lambda p: deep * (noise(p, freq, seed) + 0.7 * noise(p, np.array(freq) * 1.9, seed + 5)) - deep * 0.8 * ridge(p, np.array(freq) * 0.8, seed + 9)


def pinch(a, b, deep=0.006, waves=5, seed=0):
    """Rings of folds along a bent arm or leg."""
    a, b = V3(a, float), V3(b, float)
    d = (b - a) / np.linalg.norm(b - a)
    l = np.linalg.norm(b - a)

    def f(p):
        t = ((p - a.astype(F)) @ d.astype(F)) / l
        w = np.clip(1.4 - np.abs(t - 0.75) * 2.2, 0, 1)
        return deep * w * np.sin(t * waves * 6.28 + 2.2 * noise(p, 9, seed)) - deep * 0.4 * w
    return f


def ragged(n, deep, seed=0):
    """Uneven torn teeth around an upright axis."""
    rng = np.random.default_rng(seed)
    k = 2 * n
    h = rng.random(k) ** 1.4
    h[::2] = h[::2] * 0.35
    xp = (np.arange(k) + rng.random(k) * 0.6) / k

    def f(x, z):
        a = (np.arctan2(x, z) / (2 * np.pi) + 0.5) % 1
        return deep * np.interp(a, xp, h, period=1).astype(F)
    return f


def torn(a, y0, teeth, cx=0.0, cz=0.0):
    return lambda p: np.maximum(a(p), (y0 + teeth(p[:, 0] - cx, p[:, 2] - cz) - p[:, 1]) * 0.6)


def hand(side, r, kind='relax', fat=1.0):
    """At the wrist, pointing down -y, thumb towards +z. A fist holds a bar along z at (0, -0.85r, 0)."""
    s = side
    if kind in ('fist', 'shut'):
        ks = (0.66, 0.22, -0.22, -0.64)
        fingers = [curve([(s * 0.5 * r, -0.45 * r, k * r), (s * 0.66 * r, -1.05 * r, k * r), (s * 0.1 * r, -1.5 * r, k * r), (-s * 0.52 * r, -1.25 * r, k * r * 0.97), (-s * 0.56 * r, -0.72 * r, k * r * 0.95)],
                         [0.29 * r, 0.315 * r, 0.3 * r, 0.28 * r, 0.25 * r], 4) for k in ks]
        palm = brick((s * 0.12 * r, -0.36 * r, 0), (0.56 * r, 0.66 * r, 0.9 * r), 0.42 * r)
        thumb = curve([(s * 0.05 * r, -0.05 * r, 0.62 * r), (-s * 0.35 * r, -0.5 * r, 1.02 * r), (-s * 0.62 * r, -0.95 * r, 0.8 * r), (-s * 0.6 * r, -1.15 * r, 0.42 * r)], [0.32 * r, 0.33 * r, 0.3 * r, 0.25 * r], 4)
        if kind == 'shut':  # nothing held: the thumb folds across the front
            thumb = curve([(-s * 0.1 * r, -0.05 * r, 0.7 * r), (-s * 0.42 * r, -0.5 * r, 1.0 * r), (-s * 0.3 * r, -0.98 * r, 1.08 * r), (s * 0.16 * r, -1.2 * r, 0.98 * r)], [0.33 * r, 0.34 * r, 0.31 * r, 0.27 * r], 4)
        core = limb((0, -0.85 * r, -0.6 * r), (0, -0.85 * r, 0.6 * r), 0.42 * r)
        return melt(0.05 * r, melt(0.14 * r, palm, core, *fingers[:1]), *fingers[1:], thumb)
    ks = (0.42, 0.0, -0.42)
    fingers = [curve([(s * 0.12 * r, -0.95 * r, k * r), (s * 0.1 * r, -1.6 * r, k * 1.08 * r), (-s * 0.2 * r, -2.1 * r + abs(k - 0.1) * 0.35 * r, k * r)], [0.36 * r, 0.34 * r, 0.28 * r], 4) for k in ks]
    thumb = curve([(0, -0.35 * r, 0.6 * r), (-s * 0.2 * r, -0.95 * r, 1.0 * r), (-s * 0.35 * r, -1.45 * r, 0.98 * r)], [0.36 * r, 0.34 * r, 0.27 * r], 4)
    return melt(0.2 * r, egg((s * 0.05 * r, -0.72 * r, 0), (0.56 * r, 0.95 * r, 0.82 * r)), melt(0.07 * r, *fingers), thumb)


# --- Tourists ---------------------------------------------------------------------------------------

HIP, NECK = 0.56, 0.985
_skull = melt(0.06, egg((0, 0, 0), (0.24, 0.262, 0.232)), egg((0, -0.075, 0.005), (0.222, 0.19, 0.218)))
EYE = (0.083, -0.03, 0.031, 0.048)


def face(color, ears=True, eyes=EYE, nose=True):
    ex, ey, ew, eh = eyes
    parts = [_skull]
    if nose:
        parts.append(egg((0, -0.06, 0.232), (0.026, 0.021, 0.022)))
    if ears:
        ear = cut(egg((0.246, -0.025, -0.01), (0.034, 0.058, 0.044)), egg((0.272, -0.022, 0.012), (0.018, 0.034, 0.024)), 0.02)
        parts.append(mirror(ear))
    oval = lambda p: (np.hypot((np.abs(p[:, 0]) - ex) / ew, (p[:, 1] - ey) / eh) - 1) * ew
    eye = both(both(grow(_skull, 0.0065), oval, 0.012), lambda p: -p[:, 2])
    skin = cut(melt(0.035, *parts), both(both(grow(_skull, 0.01), lambda p: oval(p) - 0.0025), lambda p: 0.1 - p[:, 2]), 0.003)
    return [('head', Part(join(skin, grow(_skull, -0.012)), 'skin:' + color, 0.0042, name='face')), ('head', Part(eye, 'eye', 0.0024, reach=((-0.3, -0.3, 0), (0.3, 0.3, 0.4)), name='eyes'))]


class Body:
    """Works out where everything is for a pose."""

    def __init__(self, pose, arm=0.068, hand_r=0.062, legs=0.098):
        g = pose.get
        self.pose = pose
        hx, hy, hz = g('hip', (0, 0, 0))
        self.P = at(hx, hy, hz) @ at(0, HIP, 0) @ turn(0, g('hips', 0), g('sway', 0)) @ at(0, -HIP, 0)
        self.C = at(hx, hy, hz) @ at(0, HIP, 0) @ turn(g('lean', 0), g('twist', 0), g('roll', 0)) @ at(0, -HIP, 0)
        self.H = self.C @ at(0, NECK, 0.0) @ turn(*g('head', (0, 0, 0))) @ at(0, 0.25, 0.01)
        self.arms = []
        for i, s in ((0, -1), (1, 1)):
            h = pose['hands'][i]
            sh = go(self.C, (s * 0.2, 0.885, 0))
            pole = h.get('pole', (s * 1.0, -0.5, -0.6))
            el, wr = bend(sh, h['at'], 0.205, 0.2, pole)
            along = h.get('along') or tuple(V3(wr) - V3(el))
            self.arms.append(dict(s=s, sh=sh, el=el, wr=wr, M=aim(wr, along, h.get('grip', (0, 0, 1))), kind=h.get('kind', 'relax'), r=h.get('r', hand_r), a=arm))
        self.legs = []
        for i, s in ((0, -1), (1, 1)):
            x, y, z, yaw, *pitch = pose.get('feet', [(-0.105, 0, 0, -0.12), (0.105, 0, 0, 0.12)])[i]
            foot = at(x, y, z) @ turn(*pitch or [0], yaw, 0)
            hp = go(self.P, (s * 0.098, 0.5, 0))
            kn, an = bend(hp, go(foot, (0, 0.09, 0)), 0.225, 0.22, (np.sin(yaw), 0, np.cos(yaw)))
            self.legs.append(dict(s=s, hp=hp, kn=kn, an=an, M=foot, r=legs))

    def arm_shape(self, i, extra=0.0):
        a = self.arms[i]
        return melt(0.05, limb(a['sh'], a['el'], a['a'] * 1.12 + extra, a['a'] + extra), limb(a['el'], a['wr'], a['a'] + extra, a['a'] * 0.86 + extra))

    def skin(self, color, neck=0.082):
        s = 'skin:' + color
        out = [Part(put(melt(0.04, limb((0, 0.9, 0), (0, 1.03, 0), neck), egg((0, 0.875, 0), (0.135, 0.07, 0.09))), self.C), s, 0.006, name='neck')]
        for i in (0, 1):
            a = self.arms[i]
            out.append(Part(melt(0.035, self.arm_shape(i), put(hand(a['s'], a['r'], a['kind']), a['M'])), s, 0.0042, name='arm'))
        for l in self.legs:
            out.append(Part(melt(0.05, limb(l['hp'], l['kn'], l['r'], l['r'] * 0.93), limb(l['kn'], l['an'], l['r'] * 0.93, l['r'] * 0.8)), s, 0.007, name='leg'))
        return out

    def torso(self, fat=0.0):
        return put(melt(0.1, egg((0, 0.84, 0), (0.222 + fat * 0.6, 0.165, 0.15 + fat)), egg((0, 0.65, 0.01 + fat * 0.4), (0.2 + fat, 0.17, 0.16 + fat))), self.C)

    def rest(self, p):
        i = np.linalg.inv(self.C).astype(F)
        return p @ i[:3, :3].T + i[:3, 3]

    def shirt(self, mat, fat=0.0, sleeve=0.6, wide=0.034, hem=0.55, neck=0.1, seed=0, flare=0.0, cell=0.005, deep=0.006):
        """A top with sleeves. sleeve is how far down the upper arm it reaches; above 1 goes past the elbow."""
        i = np.linalg.inv(self.C).astype(F)
        rest = lambda p: p @ i[:3, :3].T + i[:3, 3]
        body = self.torso(fat)
        parts = [body]
        ends = []
        if sleeve > 0:
            for k in (0, 1):
                a = self.arms[k]
                sh, el, wr = V3(a['sh']), V3(a['el']), V3(a['wr'])
                r = a['a'] + wide
                top = go(self.C, (a['s'] * 0.13, 0.885, 0))
                if sleeve <= 1:
                    end, d = sh + (el - sh) * sleeve, el - sh
                    s = melt(0.03, limb(top, a['sh'], r * 0.95, r), limb(a['sh'], tuple(el), r, r * 1.09))
                else:
                    end, d = el + (wr - el) * (sleeve - 1), wr - el
                    s = melt(0.05, limb(top, a['sh'], r * 0.95, r), limb(a['sh'], tuple(el), r, r * 1.05), limb(tuple(el), tuple(wr), r * 1.05, r * 1.12))
                d = d / np.linalg.norm(d)
                stop = (lambda e, d: lambda p: (p - e.astype(F)) @ d.astype(F))(end, d)
                hollow = limb(tuple(end - d * 0.035), tuple(end + d * 0.2), a['a'] * 1.1 + wide * 0.45)
                near = (lambda s_, stop_: both(s_, stop_, 0.012))(s, stop)
                parts.append(grow(near, pinch(sh, el, deep * 0.8, 3, seed + k)))
                ends.append(hollow)
        f = melt(0.03, *parts) if len(parts) > 1 else body
        f = grow(f, folds(deep, seed=seed))
        lo = lambda p: rest(p)[:, 1]
        hem_f = lambda p: hem + 0.006 * np.sin(np.arctan2(rest(p)[:, 0], rest(p)[:, 2]) * 7) - lo(p)
        f = both(f, hem_f, 0.014)
        f = cut(f, put(melt(0.03, egg((0, 1.0, 0.05), (neck, 0.085, 0.13)), limb((0, 0.93, 0), (0, 1.2, 0), 0.085)), self.C), 0.012)
        f = cut(f, put(brick((0, hem - 0.02, 0), (0.17 + fat, 0.03, 0.12 + fat), 0.02), self.C), 0.01)
        for e in ends:
            f = cut(f, e, 0.01)
        return Part(f, mat, cell, name='shirt', attrs={'rx': lambda p: rest(p)[:, 0], 'ry': lambda p: rest(p)[:, 1], 'rz': lambda p: rest(p)[:, 2]})

    def shorts(self, mat, reach=0.55, wide=0.03, seed=3, cuff=False):
        parts = [put(egg((0, 0.55, 0.005), (0.212, 0.095, 0.165)), self.P)]
        cuts, cuffs = [], []
        for k, l in enumerate(self.legs):
            hp, kn = V3(l['hp']), V3(l['kn'])
            d = kn - hp
            if reach > 1:
                an = V3(l['an'])
                parts.append(grow(melt(0.06, limb(l['hp'], l['kn'], l['r'] + wide, l['r'] + wide * 0.8), limb(l['kn'], l['an'], l['r'] + wide * 0.8, l['r'] + wide * 0.4)), pinch(l['kn'], l['an'], 0.006, 3, seed)))
                continue
            end = hp + d * reach
            u = d / np.linalg.norm(d)
            stop = (lambda e, u: lambda p: (p - e.astype(F)) @ u.astype(F))(end, u)
            parts.append(both(limb(l['hp'], l['kn'], l['r'] + wide * 0.8, l['r'] + wide * 1.3), stop, 0.012))
            cuts.append(limb(tuple(end - u * 0.04), tuple(end + u * 0.2), l['r'] + wide * 0.35))
        f = grow(melt(0.045, *parts), folds(0.005, seed=seed))
        f = both(f, put(lambda p: p[:, 1] - 0.618, self.P), 0.012)
        f = cut(f, put(lambda p: np.maximum(np.abs(p[:, 0]) - 0.004 - 0.07 * np.maximum(0.465 - p[:, 1], 0), p[:, 1] - 0.465), self.P), 0.03)
        for c in cuts:
            f = cut(f, c, 0.01)
        return Part(f, mat, 0.0055, name='shorts')

    def belt(self, mat, y=0.605, h=0.02, fat=0.0, thick=0.012):
        base = lambda p: grow(egg((0, 0.6, 0.006), (0.206 + fat, 0.16, 0.166 + fat)), thick)(p)
        f = both(base, lambda p: np.abs(p[:, 1] - y) - h, 0.008)
        buckle = cut(brick((0, y, 0.182 + fat), (0.034, 0.029, 0.008), 0.008), brick((0, y, 0.182 + fat), (0.02, 0.016, 0.03), 0.004), 0.004)
        return [Part(put(f, self.P), mat, 0.005, name='belt'), Part(put(buckle, self.P), 'metal:b08a4a', 0.003, name='buckle')]

    def shoes(self, kind, color, sole='3b2519', laces='d8cfc0'):
        out = []
        for l in self.legs:
            M = l['M']
            s = l['s']
            if kind == 'boot':
                up = melt(0.05, egg((0, 0.07, 0.085), (0.088, 0.078, 0.118)), egg((0, 0.075, -0.02), (0.08, 0.085, 0.09)), limb((0, 0.08, -0.008), (0, 0.17, -0.004), 0.086, 0.096))
                up = cut(up, limb((0, 0.2, -0.004), (0, 0.4, 0.0), 0.084), 0.012)
                up = melt(0.012, up, ring((0, 0.2, -0.004), 0.092, 0.0145))
                so = both(join(egg((0, 0.02, 0.085), (0.099, 0.2, 0.13)), egg((0, 0.02, -0.02), (0.091, 0.2, 0.1))), brick((0, 0.018, 0), (0.3, 0.019, 0.5), 0.008))
                lace = [([(-0.045, 0.155 - i * 0.022, 0.058 + i * 0.02), (0, 0.165 - i * 0.022, 0.078 + i * 0.022), (0.045, 0.155 - i * 0.022, 0.058 + i * 0.02)], 0.0065) for i in range(3)]
                up = grow(up, folds(0.003, (10, 14, 10), 4))
                out += [Part(above(up, 0.02), 'leather:' + color, 0.005, M, name='boot'), Part(so, 'rubber:' + sole, 0.005, M), Tubes(lace, 'cloth:' + laces, M, sides=8, steps=10)]
            elif kind == 'sneaker':
                up = melt(0.05, egg((0, 0.06, 0.09), (0.085, 0.068, 0.115)), egg((0, 0.07, -0.02), (0.077, 0.08, 0.088)), limb((0, 0.07, -0.015), (0, 0.115, -0.018), 0.076, 0.074))
                tongue = egg((0, 0.135, 0.048), (0.042, 0.045, 0.026))
                up = melt(0.012, cut(up, limb((0, 0.15, -0.015), (0, 0.3, -0.02), 0.064), 0.014), tongue)
                so = both(join(egg((0, 0.02, 0.09), (0.095, 0.2, 0.128)), egg((0, 0.02, -0.02), (0.087, 0.2, 0.098))), brick((0, 0.02, 0), (0.3, 0.021, 0.5), 0.01))
                lace = [([(-0.04, 0.115 - i * 0.012, 0.06 + i * 0.026), (0, 0.133 - i * 0.012, 0.075 + i * 0.026), (0.04, 0.115 - i * 0.012, 0.06 + i * 0.026)], 0.0062) for i in range(3)]
                lace += [([(0, 0.137, 0.075), (q * 0.035, 0.16, 0.085), (q * 0.055, 0.135, 0.09), (q * 0.015, 0.132, 0.082)], 0.0055) for q in (-1, 1)]
                out += [Part(above(up, 0.025), 'vinyl:' + color, 0.0045, M, name='sneaker'), Part(so, 'rubber:' + sole, 0.005, M), Tubes(lace, 'cloth:' + laces, M, sides=8, steps=14)]
            elif kind == 'sandal':
                sock = melt(0.04, egg((0, 0.06, 0.085), (0.075, 0.055, 0.105)), egg((0, 0.07, -0.02), (0.07, 0.075, 0.08)), limb((0, 0.08, -0.01), (0, 0.13, -0.01), 0.078, 0.082))
                an, kn = V3(l['an']), V3(l['kn'])  # the sock climbs the shin, wherever it leans
                sock = melt(0.03, sock, put(limb(tuple(an), tuple(an + (kn - an) * 0.38), 0.09, 0.096), np.linalg.inv(M)))
                foot = melt(0.04, egg((0, 0.06, 0.085), (0.075, 0.055, 0.105)), egg((0, 0.07, -0.02), (0.07, 0.075, 0.08)))
                straps = join(*[both(grow(foot, 0.011), lambda p, z=z: np.abs(p[:, 2] - z + p[:, 1] * 0.25) - 0.021, 0.006) for z in (0.045, 0.125)], both(grow(foot, 0.011), lambda p: np.maximum(np.abs(p[:, 1] - 0.1) - 0.017, p[:, 2] - 0.02), 0.006))
                so = both(join(egg((0, 0.02, 0.09), (0.09, 0.2, 0.128)), egg((0, 0.02, -0.02), (0.085, 0.2, 0.098))), brick((0, 0.017, 0), (0.3, 0.018, 0.5), 0.008))
                out += [Part(above(grow(sock, folds(0.004, (9, 26, 9), 8)), 0.02), 'cloth:f0efe8', 0.005, M, name='sock'), Part(above(straps, 0.03), 'leather:' + color, 0.0045, M), Part(so, 'rubber:' + sole, 0.005, M)]
        return out

    def pack(self, color, roll, over=0.0):
        C = self.C
        b = melt(0.03, brick((0, 0.8, -0.235), (0.15, 0.165, 0.085), 0.06), brick((0, 0.715, -0.315), (0.1, 0.075, 0.04), 0.032))
        flap = brick((0, 0.9, -0.25), (0.158, 0.075, 0.1), 0.055)
        cyl = limb((-0.17, 1.02, -0.24), (0.17, 1.02, -0.24), 0.075)
        spiral = lambda p: 0.006 * np.sin((np.hypot(p[:, 1] - 1.02, p[:, 2] + 0.24)) * 330) * (np.abs(p[:, 0]) > 0.15)
        cyl = grow(within(cyl, -0.19, 0.19, k=0.02), spiral)
        ties = join(*[both(grow(limb((-0.17, 1.02, -0.24), (0.17, 1.02, -0.24), 0.075), 0.008), lambda p, x=x: np.abs(p[:, 0] - x) - 0.014, 0.005) for x in (-0.1, 0.1)])
        t0 = melt(0.1, egg((0, 0.84, 0), (0.222, 0.165, 0.15)), egg((0, 0.65, 0.01), (0.2, 0.17, 0.16)))
        strap = mirror(both(grow(t0, 0.022 + over), lambda p: np.maximum(np.abs(p[:, 0] - 0.125 - np.clip(p[:, 1] - 0.8, 0, 1) * 0.1) - 0.02, 0.6 - p[:, 1]), 0.007))
        strap = cut(strap, limb((0, 0.93, 0), (0, 1.2, 0), 0.1), 0.01)
        mug = cut(drum((0.2, 0.68, -0.25), 0.04, 0.036, 0.038, 1, 0.006), drum((0.2, 0.7, -0.25), 0.045, 0.031, 0.033, 1, 0.004), 0.004)
        fl = folds(0.004, (9, 9, 9), 21)
        return [Part(grow(b, fl), 'canvas:' + color, 0.006, C, name='pack'), Part(grow(flap, fl), 'canvas:' + roll, 0.006, C), Part(cyl, 'canvas:' + roll, 0.005, C), Part(ties, 'leather:4a2f1e', 0.005, C),
                Part(strap, 'leather:5b3a24', 0.005, C, name='strap'), Part(mug, 'metal:9aa0a2', 0.004, C)]


def _finish(b, parts):
    """Head pieces go with the head, everything else stays where it was made."""
    out = []
    for p in parts:
        if isinstance(p, tuple):
            p[1].m = b.H @ p[1].m
            p = p[1]
        out.append(p)
    return out


def curls(spots, r, k=0.02, base=None, swirl=True):
    rng = np.random.default_rng(3)
    blobs = [orb(p, r * (0.85 + 0.3 * rng.random())) for p in spots]
    f = melt(k, *([base] if base else []), *blobs)
    return grow(f, lambda p: 0.0035 * np.sin(12 * noise(p, 9, 4) * 2.2)) if swirl else f


def dome(n, ylo, yhi, front=1.0, off=0.0, jitter=0.02, seed=1):
    """Points spread over the skull."""
    rng = np.random.default_rng(seed)
    out = []
    for i in range(n):
        y = yhi - (yhi - ylo) * (i + 0.5) / n
        q = np.sqrt(max(0, 1 - y * y))
        a = i * 2.39996
        out.append(((q * np.sin(a)) * (0.24 + off) + rng.normal() * jitter * 0.4, y * (0.262 + off), q * np.cos(a) * (0.232 + off) - 0.01))
    return out


def brim_cap(z0=0.1, w=0.2, reach=0.23, y=0.075, dip=0.55, thick=0.011):
    """A baseball cap's peak."""
    def f(p):
        x, z = p[:, 0], p[:, 2]
        h = y - dip * x * x * 2.4 - np.maximum(z - 0.2, 0) * 0.22
        e = np.hypot(x / w, np.maximum(z - z0, 0) / reach) - 1
        return np.maximum(np.maximum((np.abs(p[:, 1] - h) - thick) * 0.85, e * min(w, reach) * 0.9), z0 - 0.05 - z)
    return lambda p: f(p) - 0.004


def camper(pose):
    b = Body(pose)
    H = 'head'
    skinc = 'c98c68'
    parts = face(skinc) + b.skin(skinc)
    hat = above(egg((0, 0.075, -0.012), (0.272, 0.222, 0.262)), 0.07, 0.01)
    ring_ = grow(_skull, 0.004)
    hat = cut(hat, below(ring_, 0.12), 0.01)
    seams = lambda p: -0.004 * np.maximum(0, 1 - np.abs(np.sin(np.arctan2(p[:, 0], p[:, 2]) * 3 + np.pi / 2)) * 14) * (p[:, 1] < 0.29)
    front = lambda p: np.maximum(np.abs(np.arctan2(p[:, 0], p[:, 2] + 0.02)) - 0.66, -9) * 0.24
    panel = both(grow(hat, 0.0035), front, 0.006)
    patch = both(grow(hat, 0.009), lambda p: np.maximum(np.hypot(p[:, 0] / 1.35, p[:, 1] - 0.185) - 0.056, -p[:, 2]), 0.006)
    peak = both(grow(hat, 0.0125), lambda p: np.maximum(np.maximum(np.abs(p[:, 0]) * 0.9 + (p[:, 1] - 0.215) * 0.75, 0.16 - p[:, 1]), -p[:, 2]), 0.003)
    hair_spots = [(0.258 * np.sin(a), y, 0.24 * np.cos(a) - 0.012) for y, n, o in ((0.055, 17, 0), (-0.02, 16, 0.2), (-0.095, 13, 0.1), (-0.16, 9, 0.3)) for a in np.linspace(0, 2 * np.pi, n, endpoint=False) + o
                  if not (abs((a + np.pi) % (2 * np.pi) - np.pi) < (0.0 if y > 0.05 else 1.18 if y > -0.05 else 1.75))]
    fringe = [(x, 0.078 - 0.012 * (i % 2), 0.236 - x * x * 1.2) for i, x in enumerate(np.linspace(-0.16, 0.16, 6))]
    parts += [
        (H, Part(grow(hat, seams), 'cloth:b3262b', 0.0045, name='cap')), (H, Part(grow(panel, seams), 'cloth:efe3cc', 0.004)),
        (H, Part(patch, 'cloth:23374d', 0.003)), (H, Part(peak, 'cloth:e9e2cf', 0.0025)),
        (H, Part(brim_cap(), 'cloth:b3262b', 0.0045)), (H, Part(orb((0, 0.3, -0.012), 0.014), 'cloth:b3262b', 0.003)),
        (H, Part(join(curls(hair_spots, 0.05, 0.016), curls(fringe, 0.036, 0.014)), 'hair:3a2016', 0.0045, name='curls')),
    ]
    parts += [b.shirt('cloth:e6d9bf', 0.004, 0.62, 0.036, seed=1), b.shorts('cloth:4d5b2f', 0.62)] + b.belt('leather:6b3f24') + b.shoes('boot', '6b3c22', laces='caa46a')
    parts += b.pack('6f4630', '84553a')
    # A scarf tied at the front, its point hanging.
    knot = melt(0.02, lambda p: ring((0, 0.955, 0.012), 0.108, 0.032)(p), both(egg((0, 0.93, 0.115), (0.1, 0.085, 0.035)), lambda p: (np.abs(p[:, 0]) + (0.875 - p[:, 1]) * 0.95) * 0.7 - 0.02, 0.02), orb((0, 0.93, 0.152), 0.024))
    parts.append(Part(grow(knot, folds(0.005, (14, 9, 14), 7)), 'cloth:b8262b', 0.0042, b.C, name='scarf'))
    placket = both(both(grow(put(b.torso(), np.linalg.inv(b.C)), 0.006), lambda p: np.maximum(np.abs(p[:, 0]) - 0.02, 0.62 - p[:, 1]), 0.004), lambda p: -p[:, 2])
    parts += [Part(placket, 'cloth:ddceb0', 0.004, b.C), Part(join(*[orb((0, y, 0.165), 0.0095) for y in (0.82, 0.75, 0.68)]), 'horn:5d3a22', 0.0025, b.C)]
    return _finish(b, parts)


def tiny(pose):
    b = Body(pose)
    H = 'head'
    skinc = 'd59c7c'
    parts = face(skinc) + b.skin(skinc)

    def floppy(p):
        r = np.hypot(p[:, 0], p[:, 2])
        a = np.arctan2(p[:, 0], p[:, 2])
        h = 0.118 - np.maximum(r - 0.24, 0) ** 1.35 * 0.75 + (r - 0.2) * 0.17 * np.sin(a * 3 + 0.7) + (r - 0.2) * 0.08 * np.sin(a * 5 + 2)
        weave = 0.0022 * np.cos(r * 480)
        return np.maximum(np.abs(p[:, 1] - h) - 0.0115 - weave, np.maximum(r - 0.5, 0.2 - r)) * 0.72 - 0.003
    crown = above(egg((0, 0.1, -0.008), (0.272, 0.222, 0.258)), 0.1)
    crown = grow(crown, lambda p: 0.0022 * np.cos(p[:, 1] * 420))
    crown = cut(crown, below(_skull, 0.2), 0.01)
    parts += [(H, Part(melt(0.03, floppy, crown), 'straw:c69a52', 0.0045, name='hat')), (H, Part(both(grow(egg((0, 0.1, -0.008), (0.272, 0.222, 0.258)), 0.008), lambda p: np.abs(p[:, 1] - 0.145) - 0.022, 0.006), 'cloth:8a5a2e', 0.004)),
              (H, Part(both(grow(_skull, 0.012), lambda p: np.maximum(0.03 - p[:, 1], p[:, 2] - 0.12), 0.01), 'hair:3a2016', 0.005))]
    parts += [b.shirt('print:pineapple', 0.012, 0.8, 0.046, 0.53, seed=5), b.shorts('cloth:6f5c40', 0.85, 0.04)] + b.shoes('sneaker', '75634f', 'cfc4b2') + bumbag(b, '73593b')
    return _finish(b, parts)


def bumbag(b, color, fat=0.016):
    t = grow(egg((0, 0.65, 0.01), (0.2 + fat, 0.17, 0.16 + fat)), 0.02)
    strap = both(t, lambda p: np.abs(p[:, 1] - 0.6) - 0.02, 0.007)
    pouch = melt(0.012, brick((0.035, 0.59, 0.215), (0.108, 0.058, 0.044), 0.038), brick((0.045, 0.578, 0.262), (0.07, 0.036, 0.013), 0.013))
    zipper = brick((0.035, 0.63, 0.247), (0.085, 0.0035, 0.006), 0.002)
    return [Part(strap, 'canvas:' + color, 0.005, b.C), Part(pouch, 'canvas:' + color, 0.0045, b.C), Part(zipper, 'metal:c9ccd0', 0.0025, b.C), Part(limb((-0.05, 0.63, 0.252), (-0.054, 0.605, 0.256), 0.006), 'metal:c9ccd0', 0.0025, b.C)]


def shades(y, z, tilt, frame='2b2725'):
    m = at(0, y, z) @ turn(tilt)
    def oval(a, b, h):
        return mirror(lambda p: np.maximum((((np.abs(p[:, 0] - 0.098) / a) ** 2.6 + (np.abs(p[:, 1] + 0.12 * (p[:, 0] - 0.098)) / b) ** 2.6) ** (1 / 2.6) - 1) * b, np.abs(p[:, 2]) - h))
    lens = lambda g: oval(0.08 + g, 0.066 + g, 0.012)
    rim = grow(cut(oval(0.09, 0.077, 0.01), oval(0.074, 0.061, 0.1), 0.008), 0.005)
    arms = mirror(limb((0.19, 0.035, -0.005), (0.262, 0.0, -0.21), 0.011, 0.009))
    return [('head', Part(join(rim, brick((0, 0.022, 0.002), (0.02, 0.013, 0.012), 0.01), arms), 'plastic:' + frame, 0.0035, m)), ('head', Part(both(lens(-0.004), lambda p: np.abs(p[:, 2]) - 0.004), 'lens', 0.003, m))]


def grandma(pose):
    b = Body(pose)
    H = 'head'
    skinc = 'dba68a'
    parts = face(skinc, eyes=(0.085, -0.025, 0.031, 0.048)) + b.skin(skinc)
    spots = [s for s in dome(120, -0.95, 1.0, off=0.035) if not (s[2] > 0.06 and s[1] < 0.125 and abs(s[0]) < 0.215 and s[1] > -0.3) and not (s[2] > 0.02 and s[1] < -0.12)]
    hair = curls(spots, 0.066, 0.012, grow(egg((0, 0.03, -0.03), (0.255, 0.255, 0.225)), 0.0), swirl=False)
    hair = cut(hair, egg((0, -0.12, 0.2), (0.215, 0.25, 0.16)), 0.01)
    band = both(grow(egg((0, 0.02, -0.005), (0.24, 0.262, 0.232)), 0.075), lambda p: np.maximum(np.abs(p[:, 1] - 0.145 - p[:, 2] * 0.05) - 0.05, -p[:, 2] - 0.05), 0.015)

    def visor(p):
        x, z = p[:, 0], p[:, 2]
        h = 0.115 - np.maximum(z - 0.18, 0) * 0.42 - x * x * 0.65
        return np.maximum(np.abs(p[:, 1] - h) * 0.85 - 0.0095, np.maximum(np.hypot(x / 0.35, (z - 0.05) / 0.4) - 1, -9) * 0.3) - 0.003
    visor = both(visor, lambda p: 0.1 - p[:, 2], 0.02)
    brow = mirror(curve([(0.055, 0.056, 0.229), (0.085, 0.07, 0.226), (0.12, 0.06, 0.213)], [0.009, 0.012, 0.008], 5))
    parts += [(H, Part(hair, 'hair:8d9094', 0.0048, name='curls')), (H, Part(band, 'vinyl:f1f0ec', 0.005)), (H, Part(visor, 'vinyl:f4f3ef', 0.0045)), (H, Part(brow, 'hair:9da0a4', 0.003))]
    parts += shades(0.235, 0.27, -0.28, '3a3431')
    C = b.C
    top = melt(0.08, egg((0, 0.84, 0), (0.215, 0.15, 0.152)), egg((0, 0.66, 0.01), (0.2, 0.15, 0.165)))
    pleat = lambda p: 0.013 * np.sin(np.arctan2(p[:, 0], p[:, 2]) * 13 + 0.8 * np.sin(p[:, 1] * 9)) * np.clip((0.62 - p[:, 1]) * 4, 0, 1)
    skirt = grow(drum((0, 0.45, 0.0), 0.175, 0.325, 0.2, 0.86, 0.03), pleat)
    skirt = cut(skirt, drum((0, 0.355, 0), 0.12, 0.262, 0.2, 0.8, 0.02), 0.012)
    f = melt(0.05, cut(cut(top, egg((0, 0.99, 0.06), (0.11, 0.12, 0.2)), 0.012), mirror(egg((0.262, 0.93, 0), (0.085, 0.14, 0.25))), 0.012), skirt)
    f = grow(f, folds(0.004, seed=2))
    straps = mirror(both(grow(egg((0, 0.84, 0), (0.215, 0.15, 0.152)), 0.004), lambda p: np.maximum(np.abs(p[:, 0] - 0.135) - 0.03, 0.8 - p[:, 1]), 0.006))
    parts += [Part(join(f, straps), 'print:floral', 0.005, C, name='dress', attrs={'rx': lambda p: p[:, 0], 'ry': lambda p: p[:, 1], 'rz': lambda p: p[:, 2]})]
    parts += bumbag(b, '7f7350') + b.shoes('sneaker', 'eeedea', 'dfe0e0', 'f6f6f4')
    return _finish(b, parts)


def dad(pose):
    b = Body(pose)
    H = 'head'
    skinc = 'e07a72'
    parts = face(skinc) + b.skin(skinc)

    def bucket(p):
        r = np.hypot(p[:, 0], p[:, 2] * 1.04)
        h = 0.125 - np.maximum(r - 0.235, 0) * 0.72
        return np.maximum(np.abs(p[:, 1] - h) - 0.0105 - 0.0018 * np.cos(r * 380), np.maximum(r - 0.365, 0.2 - r)) * 0.78 - 0.003
    crown = below(above(drum((0, 0.2, -0.005), 0.1, 0.272, 0.235, 0.96, 0.05), 0.105), 0.3, 0.03)
    crown = cut(grow(crown, folds(0.004, (9, 9, 9), 3)), below(_skull, 0.2), 0.01)
    parts += [(H, Part(melt(0.02, bucket, crown), 'canvas:a08c68', 0.0045, name='hat')), (H, Part(both(grow(crown, 0.006), lambda p: np.abs(p[:, 1] - 0.15) - 0.02, 0.006), 'canvas:7e6a4a', 0.0045)),
              (H, Part(both(grow(_skull, 0.01), lambda p: np.maximum(np.maximum(0.0 - p[:, 1], p[:, 2] - 0.09), -9), 0.01), 'hair:3a2016', 0.005))]
    shirt = b.shirt('print:hawaii', 0.026, 0.85, 0.046, 0.52, seed=9)
    parts += [shirt, b.shorts('cloth:94815f', 0.85, 0.04)] + b.shoes('sandal', '6e5a3c', '4a3a28')
    col = mirror(brick((0.062, 0.945, 0.118), (0.052, 0.034, 0.012), 0.012))
    col = melt(0.02, col, put(ring((0, 0, 0), 0.118, 0.028, 0.95), at(0, 0.985, -0.02) @ turn(0.12)))
    parts.append(Part(put(col, at(0, 0, 0)), 'print:hawaii', 0.004, b.C, attrs={'rx': lambda p: p[:, 0], 'ry': lambda p: p[:, 1], 'rz': lambda p: p[:, 2]}))
    cam = join(brick((0, 0.73, 0.225), (0.074, 0.05, 0.03), 0.014), brick((0, 0.788, 0.222), (0.032, 0.016, 0.022), 0.01))
    tube = put(cut(drum((0, 0, 0), 0.036, 0.042, 0.038, 1, 0.006), drum((0, 0.03, 0), 0.02, 0.03, 0.03, 1, 0.003), 0.004), at(0, 0.725, 0.275) @ turn(np.pi / 2))
    strap = [([(s * 0.07, 0.765, 0.215), (s * 0.115, 0.86, 0.168), (s * 0.1, 0.95, 0.09), (s * 0.07, 0.985, -0.05)], 0.009) for s in (-1, 1)]
    if pose.get('camera', True):
        parts += [Part(cam, 'plastic:1c1d20', 0.0035, b.C), Part(tube, 'plastic:101113', 0.003, b.C), Part(egg((0, 0.725, 0.29), (0.03, 0.03, 0.012)), 'lens', 0.003, b.C), Tubes(strap, 'leather:241d1a', b.C, flat=0.4, sides=10)]
    return _finish(b, parts)


def beanie(pose):
    b = Body(pose)
    H = 'head'
    skinc = 'b57a56'
    parts = face(skinc) + b.skin(skinc)
    rib = lambda p: 0.0065 * np.sin(np.arctan2(p[:, 0], p[:, 2]) * 34)
    knit = grow(above(egg((0, 0.095, -0.012), (0.275, 0.225, 0.262)), 0.08), rib)
    cuff = grow(both(grow(egg((0, 0.02, -0.008), (0.24, 0.262, 0.232)), 0.05), lambda p: np.abs(p[:, 1] - 0.115) - 0.042, 0.03), rib)
    bob = grow(orb((0, 0.335, -0.012), 0.042), lambda p: 0.006 * noise(p, 60))
    beard = both(grow(_skull, 0.02), lambda p: np.maximum(p[:, 1] + 0.1 - np.maximum(np.abs(p[:, 0]) - 0.15, 0) * 1.7, -p[:, 2] - 0.0), 0.03)
    beard = melt(0.03, beard, egg((0, -0.2, 0.125), (0.13, 0.08, 0.095)), mirror(curve([(0.01, -0.092, 0.24), (0.065, -0.098, 0.235), (0.12, -0.13, 0.205)], [0.026, 0.025, 0.012], 4)))
    beard = cut(beard, egg((0, -0.133, 0.262), (0.045, 0.013, 0.05)), 0.012)
    beard = grow(beard, lambda p: 0.012 * noise(p, (15, 6, 15), 5) + 0.004 * noise(p, (38, 9, 38), 3))
    brow = mirror(curve([(0.045, 0.062, 0.232), (0.085, 0.072, 0.228), (0.125, 0.06, 0.212)], [0.012, 0.014, 0.009], 5))
    parts += [(H, Part(join(knit, bob), 'knit:27365f', 0.0042, name='hat')), (H, Part(cuff, 'knit:2c3d6b', 0.0042)), (H, Part(beard, 'hair:6a3f24', 0.0042, name='beard')), (H, Part(brow, 'hair:5a341d', 0.003))]
    C = b.C
    coat = b.shirt('coat:d6931c', 0.022, 1.25, 0.048, 0.5, seed=11, deep=0.009)
    rest = b.rest
    base = coat.shape
    tail = put(cut(drum((0, 0.5, 0), 0.15, 0.275, 0.235, 0.88, 0.03), drum((0, 0.42, 0), 0.15, 0.25, 0.22, 0.86, 0.02), 0.01), C)
    gap = lambda p: (lambda q: np.maximum(np.abs(q[:, 0]) - 0.052 - np.clip(0.95 - q[:, 1], 0, 1) * 0.12, -q[:, 2]))(rest(p))
    coat.shape = cut(melt(0.04, base, grow(tail, folds(0.008, seed=12))), gap, 0.012)
    hood = melt(0.03, ring((0, 0.97, -0.035), 0.145, 0.048, 0.95), egg((0, 0.93, -0.165), (0.135, 0.095, 0.065)))
    hood = cut(hood, lambda p: np.maximum(np.abs(p[:, 0]) - 0.05, 0.02 - p[:, 2]), 0.02)
    parts += [coat, Part(grow(hood, folds(0.006, seed=14)), 'coat:e2a026', 0.005, C), Part(join(*[orb((-0.105, y, 0.187 + (0.85 - y) * 0.08), 0.014) for y in (0.82, 0.73, 0.64)]), 'horn:4a2f1e', 0.003, C)]
    parts += [b.shirt('cloth:cbb894', 0.0, 0, seed=15, neck=0.085), b.shorts('cloth:3f2c20', 1.5, 0.014)] + b.belt('leather:4a2c1a') + b.shoes('boot', '5d3520', laces='a07a4a') + b.pack('70432a', '88543a', 0.042)
    return _finish(b, parts)


# --- Killers ----------------------------------------------------------------------------------------

class Brute:
    """The big ones. Same idea, longer arms."""

    def __init__(self, pose, hip_x=0.13, sh=(0.3, 1.07), la=0.3, lb=0.28):
        g = pose.get
        hx, hy, hz = g('hip', (0, 0, 0))
        self.P = at(hx, hy, hz)
        self.C = at(hx, hy + 0.6, hz) @ turn(g('lean', 0), g('twist', 0), g('roll', 0)) @ at(0, -0.6, 0)
        self.H = self.C @ at(0, 1.17, 0.0) @ turn(*g('head', (0, 0, 0))) @ at(0, 0.16, 0.0)
        self.arms = []
        for i, s in ((0, -1), (1, 1)):
            h = pose['hands'][i]
            a = go(self.C, (s * sh[0], sh[1], 0))
            el, wr = bend(a, h['at'], la, lb, h.get('pole', (s, -0.3, -0.7)))
            along = h.get('along') or tuple(V3(wr) - V3(el))
            self.arms.append(dict(s=s, sh=a, el=el, wr=wr, M=aim(wr, along, h.get('grip', (0, 0, 1))), kind=h.get('kind', 'fist')))
        self.legs = []
        for i, s in ((0, -1), (1, 1)):
            x, y, z, yaw = pose.get('feet', [(-0.165, 0, 0, -0.15), (0.165, 0, 0, 0.15)])[i]
            hp = go(self.P, (s * hip_x, 0.5, 0))
            kn, an = bend(hp, (x, y + 0.1, z), 0.24, 0.22, (np.sin(yaw), 0, np.cos(yaw)))
            self.legs.append(dict(s=s, hp=hp, kn=kn, an=an, M=at(x, y, z) @ turn(0, yaw, 0)))


def rope_on(base, off, plane, r=0.024, turns=60.0, center=(0, 0.9, 0)):
    """Three strands twisted together, lying on a shape where it crosses a plane."""
    n, d = V3(plane[:3], float), plane[3]
    k = np.linalg.norm(n)
    n, d = (n / k).astype(F), d / k
    c = v(*center)
    u = np.cross(n, (0, 0, 1.0))
    u = (u / np.linalg.norm(u)).astype(F)
    w = np.cross(n, u).astype(F)

    def f(p):
        a = base(p) - off
        h = p @ n - d
        q = p - c
        t = np.arctan2(q @ w, q @ u) * turns / 3
        out = np.full(len(p), 9.0, F)
        for i in range(3):
            g = t + i * 2.0944
            out = np.minimum(out, np.hypot(a - np.cos(g) * r * 0.5, h - np.sin(g) * r * 0.5) - r * 0.56)
        return out * 0.7
    return f


def strap_on(base, thick, plane, wide):
    n = V3(plane[:3], float)
    k = np.linalg.norm(n)
    n, d = (n / k).astype(F), plane[3] / k
    return both(grow(base, thick), lambda p: np.abs(p @ n - d) - wide, 0.007)


def fisherman(pose):
    b = Brute(pose)
    C, H = b.C, b.H
    CLOTH, COAT, DARK = 'burlap:8a7a63', 'burlap:73665a', 'burlap:4b4139'
    chest = melt(0.14, egg((0, 1.0, -0.02), (0.33, 0.235, 0.235)), egg((0, 0.75, 0.01), (0.285, 0.24, 0.225)))
    chest = grow(chest, folds(0.012, (4.5, 3.2, 4.5), 1))
    parts = [Part(cut(chest, egg((0, 1.17, 0.2), (0.07, 0.14, 0.1)), 0.02), CLOTH, 0.007, C, name='chest')]
    # The open coat: a thick sheet with torn edges.
    side = lambda p: np.abs(p[:, 0] - 0.045 - 0.018 * np.sin(p[:, 1] * 23) - 0.02 * noise(p, 14, 6)) - 0.095 - np.maximum(0, 0.85 - p[:, 1]) * 0.35
    coat = shell(grow(chest, 0.022), 0.011)
    coat = cut(coat, lambda p: np.maximum(side(p), -p[:, 2]), 0.008)
    parts.append(Part(torn(grow(coat, folds(0.007, (8, 5, 8), 3)), 0.6, ragged(17, 0.12, 4)), COAT, 0.0052, C, name='coat'))
    # Skirt: hanging cloth in folds.
    pleat = lambda p: (0.02 * np.sin(np.arctan2(p[:, 0], p[:, 2]) * 11 + 1.6 * noise(p, 4, 8)) + 0.012 * noise(p, (12, 3, 12), 9)) * np.clip((0.78 - p[:, 1]) * 3.2, 0, 1)
    sk = grow(drum((0, 0.46, 0), 0.3, 0.36, 0.262, 0.84, 0.03), pleat)
    sk = shell(sk, 0.0125)
    sk = torn(both(sk, lambda p: p[:, 1] - 0.72), 0.19, lambda x, z: ragged(19, 0.2, 12)(x, z) + 0.05 * np.maximum(0, 0.5 + x * 3))
    red = lambda p: np.abs(p[:, 0] + 0.15 + (0.7 - p[:, 1]) * 0.1) - 0.052
    front = lambda p: np.maximum(red(p), -p[:, 2])
    parts.append(Part(cut(sk, lambda p: front(p) - 0.012, 0.006), CLOTH, 0.006, b.P, name='skirt'))
    parts.append(Part(torn(both(shell(grow(grow(drum((0, 0.46, 0), 0.3, 0.36, 0.262, 0.84, 0.03), pleat), 0.012), 0.009), lambda p: np.maximum(front(p), p[:, 1] - 0.71), 0.006), 0.17, ragged(60, 0.1, 5)), 'burlap:5b2329', 0.0055, b.P, name='red'))
    under = grow(join(*[limb(l['hp'], l['kn'], 0.15, 0.14) for l in b.legs], *[limb(l['kn'], l['an'], 0.14, 0.13) for l in b.legs]), folds(0.006, (5, 7, 5), 20))
    parts.append(Part(under, DARK, 0.008, name='trousers'))
    for a in b.arms:
        s, sh, el, wr = a['s'], a['sh'], V3(a['el']), V3(a['wr'])
        top = go(C, (s * 0.2, 1.05, -0.01))
        stop_at = el + (wr - el) * 0.42
        d = (wr - el) / np.linalg.norm(wr - el)
        sl = grow(melt(0.08, limb(top, a['el'], 0.135, 0.13), limb(a['el'], tuple(stop_at), 0.13, 0.138)), lambda p, a=a: folds(0.013, (6, 6, 6), 30)(p) + pinch(a['sh'], a['el'], 0.011, 3, 2)(p))
        parts.append(Part(sl, CLOTH, 0.0065, name='sleeve'))
        # Rolled cuff: two fat turns of cloth.
        M = aim(tuple(stop_at), tuple(d))
        cuff = melt(0.018, ring((0, 0.03, 0), 0.118, 0.04), ring((0, -0.03, 0), 0.122, 0.042))
        cuff = join(cuff, within(drum((0, 0, 0), 0.05, 0.125, 0.125, 1, 0.03), k=0.01))
        parts.append(Part(cut(grow(cuff, folds(0.011, (9, 14, 9), 33)), limb((0, -0.2, 0), (0, -0.03, 0), 0.098), 0.012), 'burlap:8f806b', 0.0055, M, name='cuff'))
        r = 0.128
        fist = hand(s, r, a['kind'])
        parts.append(Part(melt(0.06, limb(tuple(stop_at), a['wr'], 0.1, 0.088), put(fist, a['M'])), 'dark:5a3d33', 0.0052, name='fist'))
        # Torn cape over the shoulder.
        cape = melt(0.12, limb(go(C, (s * 0.1, 1.12, -0.01)), a['sh'], 0.13, 0.165), limb(a['sh'], tuple(V3(sh) + (el - V3(sh)) * 0.55), 0.168, 0.18))
        cape = shell(grow(cape, folds(0.013, (6, 5, 6), 40)), 0.011)
        u = (el - V3(sh)) / np.linalg.norm(el - V3(sh))
        A = aim(sh, tuple(u))
        cape = torn(put(cape, np.linalg.inv(A)), -0.2, lambda x, z: ragged(13, 0.17, 50 + s)(x, z))
        parts.append(Part(cape, COAT, 0.0055, A, name='cape'))
    # Hood: hangs over the brow, open and dark, spreading onto the shoulders.
    out = melt(0.1, egg((0, 0.0, -0.015), (0.212, 0.222, 0.225)), egg((0, 0.15, -0.045), (0.12, 0.125, 0.165)), egg((0, 0.1, 0.1), (0.14, 0.12, 0.11)), egg((0, -0.17, -0.03), (0.27, 0.1, 0.2)))
    hole = lambda p: egg((0, -0.03, 0.235), (1, 1, 1))(p) * 0 + (lambda q: (np.sqrt((q[:, 0] / (0.152 - np.maximum(0, p[:, 1]) * 0.36)) ** 2 + ((p[:, 1] + 0.03) / 0.19) ** 2) - 1) * 0.13)(p)
    opening = lambda p: np.maximum(hole(p), 0.02 - p[:, 2])
    lip = both(lambda p: np.hypot(hole(p) - 0.012, np.minimum(out(p), 0)) - 0.022, lambda p: 0.03 - p[:, 2], 0.01)
    hood = cut(out, opening, 0.014)
    hood = grow(hood, lambda p: 0.015 * noise(p, (6, 5, 6), 60) - 0.017 * ridge(p, (4.5, 3, 4), 61) + 0.007 * np.sin(p[:, 1] * 30 + np.abs(p[:, 0]) * 16) * np.clip(-p[:, 1] * 4 + 0.4, 0, 1))
    parts.append(Part(hood, COAT, 0.0055, H, name='hood'))
    cowl = grow(melt(0.08, egg((0, 1.1, -0.02), (0.3, 0.1, 0.22)), egg((0, 1.13, 0.02), (0.2, 0.09, 0.2))), folds(0.014, (6, 8, 6), 63))
    cowl = cut(cowl, egg((0, 1.15, 0.2), (0.1, 0.16, 0.14)), 0.02)
    parts.append(Part(torn(shell(cowl, 0.012), 0.93, lambda x, z: ragged(23, 0.12, 70)(x, z) + 0.1 * (z > 0.05) * np.clip(1 - np.abs(x) * 6, 0, 1)), COAT, 0.0055, C, name='cowl'))
    parts.append(Part(egg((0, -0.03, 0.03), (0.15, 0.175, 0.145)), 'void', 0.006, H))
    parts.append(Part(join(*[put(egg((0, 0, 0), (0.023, 0.0365, 0.012)), at(s * 0.06, 0.0, 0.163) @ turn(0, s * 0.3)) for s in (-1, 1)]), 'glow', 0.0025, H, name='eyes'))
    # Straps, belt and rope on top of the coat.
    over = grow(chest, 0.03)
    lea = 'leather:4a2d1e'
    for s in (-1, 1):
        parts.append(Part(both(strap_on(over, 0.014, (1, 0.12 * s, 0, s * 0.2 + 0.1 * s), 0.03), lambda p: np.maximum(0.66 - p[:, 1], p[:, 1] - 1.12), 0.01), lea, 0.005, C, name='strap'))
        parts.append(Part(both(strap_on(over, 0.02, (0, 1, 0, 0.98), 0.012), lambda p, s=s: np.abs(p[:, 0] - s * 0.195) - 0.042, 0.006), 'leather:5c3a27', 0.004, C))
    parts.append(Part(strap_on(over, 0.012, (0, 1, 0.05, 0.72), 0.036), lea, 0.0055, C, name='belt'))
    parts.append(Part(torn(grow(curve([(-0.2, 0.72, 0.265), (-0.215, 0.62, 0.3), (-0.235, 0.5, 0.305)], [0.03, 0.03, 0.026], 5), 0.0), 0.47, ragged(9, 0.04, 2), -0.23, 0.3), lea, 0.005, C))
    # The rope climbs from the hip across the chest and over the cape on that shoulder.
    hump = melt(0.1, over, egg((0, 1.1, -0.02), (0.325, 0.125, 0.245)), limb((0.1, 1.12, -0.01), (0.3, 1.07, 0), 0.14, 0.168))
    for dy in (0.0, 0.062):
        parts.append(Part(rope_on(hump, 0.024, (-0.62, 0.78, 0.0, 0.705 - dy), 0.027, 66, (0, 0.9, 0)), 'rope:8f7a55', 0.0042, C, name='rope'))
    for l in b.legs:
        up = melt(0.06, egg((0, 0.085, 0.1), (0.135, 0.115, 0.155)), egg((0, 0.09, -0.03), (0.12, 0.115, 0.12)), limb((0, 0.12, -0.015), (0, 0.24, -0.01), 0.125, 0.14))
        up = melt(0.015, up, ring((0, 0.25, -0.01), 0.125, 0.028))
        cap = both(grow(egg((0, 0.085, 0.1), (0.135, 0.115, 0.155)), 0.007), lambda p: 0.1 - p[:, 2] - p[:, 1] * 0.25, 0.01)
        so = both(join(egg((0, 0.03, 0.1), (0.148, 0.2, 0.168)), egg((0, 0.03, -0.03), (0.132, 0.2, 0.13))), brick((0, 0.022, 0), (0.4, 0.023, 0.6), 0.01))
        parts += [Part(above(grow(up, folds(0.0035, (6, 8, 6), 80)), 0.03), 'leather:4f3c30', 0.006, l['M'], name='boot'), Part(above(cap, 0.03), 'leather:6b5341', 0.0055, l['M']), Part(so, 'rubber:33261f', 0.006, l['M'])]
    # The hook.
    a = b.arms[1]
    G = a['M'] @ at(0, -0.85 * 0.128, 0) @ turn(0, 0, pose.get('hook', 0))

    def blade(p):
        cz, cy = p[:, 2] - 0.40, p[:, 1] + 0.19
        ang = np.arctan2(cy, -cz)
        t = np.where(ang < -1.75, ang + 2 * np.pi, ang) - 1.0
        rr = np.hypot(cy, cz) - 0.24
        e = np.clip((t + 0.6) / 4.2, 0, 1)
        w = 0.056 * np.sin(np.minimum(1, e * 1.6 + 0.35) * np.pi / 2) * (1 - e ** 3)
        d = np.maximum(np.abs(rr) - w + np.maximum(0, np.abs(p[:, 0]) - 0.005) * 1.1, np.abs(p[:, 0]) - 0.024 * (1 - e * 0.6))
        return np.maximum(d, np.maximum(-(t + 0.6), t - 3.6) * 0.2) + 0.0035 * noise(p, 26, 5) - 0.001
    parts += [Part(grow(limb((0, 0, -0.17), (0, 0, 0.17), 0.04), lambda p: 0.004 * noise(p, (30, 30, 6), 2)), 'wood:5a4030', 0.005, G), Part(put(drum((0, 0, 0), 0.02, 0.07, 0.066, 1, 0.012), at(0, 0, 0.18) @ turn(np.pi / 2)), 'rust:5d4b42', 0.004, G),
              Part(blade, 'rust:6b625c', 0.004, G, reach=((-0.2, -0.7, -0.1), (0.2, 0.3, 1.0)), name='hook')]
    return [p for p in parts]


def mallet(bands, length=0.9, back=0.26, seed=0):
    """Built around the grip, pointing along +z."""
    wide, half, cz = 0.165, 0.245, length - 0.22

    def head(p):
        a = np.arctan2(p[:, 2] - cz, p[:, 1])
        r = np.hypot(p[:, 2] - cz, p[:, 1])
        x = p[:, 0]
        grain = 0.0006 * np.sin(a * 38 + 2 * noise(p, (3, 9, 9), seed)) + 0.005 * noise(p, (3, 16, 16), seed + 1)
        split = 0
        for i, k in enumerate((0.4, 1.35, 2.3, 3.3, 4.4, 5.3)):
            off = np.abs((a - k - 0.05 * np.sin(x * 14 + i) + np.pi * 5) % (2 * np.pi) - np.pi) * r
            split = np.maximum(split, (0.021 - off * 3.4) * (0.55 + 0.45 * np.sin(x * 7 + i * 2)))
        rag = 0.02 * noise(np.column_stack([np.sign(x) * 3, p[:, 1] * 14, p[:, 2] * 14]).astype(F), 1.0, seed + 3) + 0.004 * noise(p, 11, seed + 7)
        d = np.maximum(r - wide - 0.01 * np.cos(x * 5) + grain, np.abs(x) - half + rag)
        ringd = np.maximum(0, np.abs(x) - half + 0.05) * 0.03 * np.sin(r * 160)
        return (d + ringd) * 0.8 + np.maximum(split, 0) * np.clip((r - 0.06) * 14, 0, 1)
    shaft = grow(limb((0, 0, -back), (0, 0, length + 0.05), 0.036, 0.04), lambda p: 0.005 * noise(p, (30, 30, 5), 2) + 0.002 * np.sin(np.arctan2(p[:, 0], p[:, 1]) * 9 + 3 * noise(p, 6)))
    out = [Part(within(shaft, z0=-back - 0.02, z1=length + 0.03, k=0.01), 'wood:5e4431:z', 0.0045, name='shaft'), Part(head, 'wood:7d5c40:x', 0.0048, reach=((-0.4, -0.3, 0.3), (0.4, 0.3, 1.1)), name='mallet', attrs={'end': lambda p: np.clip((np.abs(p[:, 0]) - half + 0.045) * 30, 0, 1) * np.clip((wide - 0.012 - np.hypot(p[:, 2] - cz, p[:, 1])) * 60, 0, 1), 'ring': lambda p: np.hypot(p[:, 2] - cz, p[:, 1]) + 0.006 * noise(p, 9, seed)})]
    if bands:
        for x in (-0.17, 0.17):
            out.append(Part(lambda p, x=x: np.maximum(np.abs(np.hypot(p[:, 2] - cz, p[:, 1]) - wide - 0.007) - 0.01, np.abs(p[:, 0] - x) - 0.03) - 0.003 + 0.002 * noise(p, 30), 'rust:72716f', 0.0045, reach=((-0.4, -0.3, 0.3), (0.4, 0.3, 1.1))))
            out.append(Part(join(*[put(orb((0, 0, 0), 0.013), at(x, np.cos(k) * (wide + 0.018), cz + np.sin(k) * (wide + 0.018))) for k in np.arange(6) * 1.047]), 'rust:72716f', 0.003))
    else:
        out.append(Part(put(grow(drum((0, 0, 0), 0.03, 0.06, 0.056, 1, 0.01), lambda p: 0.004 * noise(p, 30)), at(0, 0, length + 0.05) @ turn(np.pi / 2)), 'wood:5b412e:z', 0.004))
    return out


def on(parts, m):
    for p in parts:
        p.m = m @ p.m
    return parts


def clown(pose):
    b = Brute(pose, 0.125, (0.25, 1.04), 0.25, 0.25)
    C = b.C
    H = C @ at(0, 1.16, 0.0) @ turn(*pose.get('head', (0, 0, 0))) @ at(0, 0.17, 0.0)
    body = melt(0.1, egg((0, 0.96, -0.01), (0.285, 0.21, 0.205)), egg((0, 0.72, 0.02), (0.27, 0.25, 0.22)))
    holes = [orb((0.16, 0.85, 0.235), 0.001)]
    legs = [melt(0.05, limb(l['hp'], l['kn'], 0.15, 0.142), limb(l['kn'], tuple(V3(l['an']) + (0, 0.13, 0)), 0.142, 0.14)) for l in b.legs]
    suit = melt(0.05, put(body, C), *legs)
    crease = lambda p: folds(0.011, (6, 4, 6), 2)(p) + 0.012 * np.sin(p[:, 1] * 52 + 3 * noise(p, 5, 4)) * np.clip((0.4 - p[:, 1]) * 4, 0, 1)
    slits = [((0.15, 0.86), 0.7, 0.07, 0.021), ((-0.19, 0.62), -0.5, 0.075, 0.02), ((-0.2, 0.33), -0.15, 0.06, 0.02), ((0.215, 0.44), -0.3, 0.045, 0.014)]

    def rips(p):
        d = np.full(len(p), 9.0, F)
        for (x, y), t, l, w in slits:
            q = (p[:, 0] - x) * np.cos(t) + (p[:, 1] - y) * np.sin(t)
            u = -(p[:, 0] - x) * np.sin(t) + (p[:, 1] - y) * np.cos(t)
            d = np.minimum(d, np.abs(u) + np.abs(q) * w / l - w + 0.004 * noise(p, 40, 6))
        return np.where(p[:, 2] > 0, d * 0.7, 9)
    band = lambda p: (np.arctan2(p[:, 0], p[:, 2] + 0.02) * 0.27 / 0.068)
    legband = lambda p: np.where(p[:, 1] > 0.5, band(p), np.where(p[:, 0] > 0, np.arctan2(p[:, 0] - 0.15, p[:, 2] + 0.02) * 0.15 / 0.068 + 2.0, np.arctan2(p[:, 0] + 0.15, p[:, 2] + 0.02) * 0.15 / 0.068 - 2.0))
    # Stripes run straight down in front.
    stripe = lambda p: p[:, 0] / 0.068
    suit = grow(suit, crease)
    parts = [Part(cut(suit, both(rips, lambda p, s=suit: -s(p) - 0.024), 0.004), 'stripes', 0.0058, name='suit', attrs={'stripe': stripe}), Part(grow(suit, -0.02), 'burlap:2a1a16', 0.009)]
    for a, l in zip(b.arms, (-1, 1)):
        top = go(C, (a['s'] * 0.17, 1.02, 0))
        el, wr = V3(a['el']), V3(a['wr'])
        end = el + (wr - el) * 0.6
        sl = melt(0.07, limb(top, a['el'], 0.13, 0.132), limb(a['el'], tuple(end), 0.132, 0.122))
        sl = grow(sl, lambda p, a=a: folds(0.011, (6, 6, 6), 8)(p) + pinch(a['sh'], a['el'], 0.011, 3, 4)(p))
        ax = aim(a['sh'], tuple(el - V3(a['sh'])))
        inv = np.linalg.inv(ax).astype(F)
        parts.append(Part(sl, 'stripes', 0.006, name='sleeve', attrs={'stripe': lambda p, inv=inv: (lambda q: np.arctan2(q[:, 0], q[:, 2]) * 0.13 / 0.068 + 0.5)(p @ inv[:3, :3].T + inv[:3, 3])}))
        r = 0.118
        d = (wr - el) / np.linalg.norm(wr - el)
        M = aim(tuple(wr - d * 0.03), tuple(d))
        cuff = cut(join(ring((0, 0.0, 0), 0.108, 0.03), ring((0, -0.045, 0), 0.1, 0.03)), limb((0, 0.05, 0), (0, 0.3, 0), 0.1), 0.01)
        parts.append(Part(melt(0.03, limb(tuple(wr - d * 0.09), a['wr'], 0.108, 0.09), put(grow(cuff, folds(0.006, (10, 10, 10), 6)), M), put(grow(hand(a['s'], r, 'fist'), folds(0.005, (12, 12, 12), 9)), a['M'])), 'canvas:8d7f69', 0.005, name='glove'))

    def ruff(y0, big, n, seed):
        def f(p):
            r = np.hypot(p[:, 0], p[:, 2] / 0.92)
            a = np.arctan2(p[:, 0], p[:, 2])
            w = np.clip((r - 0.11) * 5, 0, 1.3)
            wave = np.sin(a * n + seed + 0.8 * noise(p, 3, seed)) * 0.026 * w
            h = y0 - np.maximum(0, r - 0.12) * 0.62 + wave
            return np.maximum(np.abs(p[:, 1] - h) - 0.0095, np.maximum(r - big - 0.012 * np.sin(a * n + seed) - 0.016 * noise(np.column_stack([a * 6, a * 0, a * 0]).astype(F), 1.0, seed) - ragged(30, 0.02, seed)(p[:, 0], p[:, 2]), 0.09 - r)) * 0.62 - 0.003
        return f
    parts += [Part(ruff(1.115, 0.385, 17, 0), 'burlap:7d705b', 0.005, C, name='ruff'), Part(ruff(1.165, 0.31, 15, 2), 'burlap:8a7c66', 0.005, C), Part(ruff(1.2, 0.2, 13, 5), 'burlap:7d705b', 0.005, C)]
    parts.append(Part(grow(join(orb((0, 0.93, 0.215), 0.05), orb((0, 0.75, 0.262), 0.05), orb((0, 0.57, 0.255), 0.05)), lambda p: 0.012 * noise(p, 26, 3) + 0.006 * noise(p, 60, 4)), 'wool:3d4c58', 0.0045, C))
    fc = melt(0.05, egg((0, 0.03, -0.005), (0.148, 0.172, 0.155)), egg((0, -0.06, 0.015), (0.12, 0.115, 0.13)))
    parts.append(Part(melt(0.02, fc, mirror(egg((0.152, -0.0, -0.01), (0.026, 0.042, 0.026))), limb((0, -0.3, -0.02), (0, -0.1, -0.01), 0.09)), 'skin:b98672', 0.005, H, name='head'))
    socket = mirror(egg((0.058, 0.022, 0.175), (0.036, 0.027, 0.05)))
    maskb = both(grow(fc, 0.014), lambda p: 0.035 - p[:, 2] + np.abs(p[:, 1]) * 0.1, 0.008)
    maskb = cut(melt(0.025, maskb, egg((0, -0.015, 0.163), (0.021, 0.034, 0.02))), socket, 0.008)

    def crack(p):
        q = p + 0.02 * np.column_stack([noise(p, 14, 1), noise(p, 14, 2), noise(p, 14, 3)])
        a, c = cells(q, 9.0, 11)
        w = np.clip(1 - (c - a) * 24, 0, 1)
        calm = np.hypot(p[:, 0] / 0.095, (p[:, 1] + 0.075) / 0.045)  # nothing that could be read as a mouth
        return w * (noise(p, 7, 21) > -0.12) * (calm > 1)
    ink = lambda p: np.clip(np.maximum(1 - (np.abs(np.abs(p[:, 0]) - 0.058) * 9 + np.abs(p[:, 1] - 0.022) * 1.0 - 0.075) * 90 / 9, (1.35 - np.hypot((np.abs(p[:, 0]) - 0.058) / 0.037, (p[:, 1] - 0.022) / 0.028)) * 4), 0, 1) * (p[:, 2] > 0.05)
    parts.append(Part(grow(maskb, lambda p: -0.0028 * crack(p) + 0.001 * noise(p, 18)), 'mask', 0.0026, H, name='mask', attrs={'crack': crack, 'ink': ink}))
    parts.append(Part(mirror(egg((0.058, 0.022, 0.135), (0.04, 0.032, 0.022))), 'void', 0.004, H))
    parts.append(Part(mirror(egg((0.058, 0.021, 0.152), (0.0185, 0.0165, 0.012))), 'glow', 0.002, H, name='eyes'))
    parts.append(Part(both(grow(fc, 0.006), lambda p: np.maximum(np.abs(p[:, 1] - 0.055) - 0.011, p[:, 2] - 0.045), 0.004), 'leather:4a3a30', 0.004, H))
    T = H @ at(0.07, 0.2, -0.01) @ turn(0.05, 0, -0.32) @ size(0.92)
    dent = lambda p: 0.005 * noise(p, 12, 3)
    parts += [Part(grow(join(drum((0, 0.075, 0), 0.075, 0.062, 0.078, 1, 0.012), lambda p: np.maximum(np.abs(p[:, 1] - 0.004 - 0.35 * np.maximum(np.hypot(p[:, 0], p[:, 2]) - 0.07, 0) ** 1.2 * np.abs(p[:, 0]) * 14) - 0.005, np.hypot(p[:, 0], p[:, 2]) - 0.122) * 0.7 - 0.003), dent), 'felt:4b3d33', 0.0035, T, name='hat'), Part(drum((0, 0.028, 0), 0.019, 0.0665, 0.0705, 1, 0.004), 'cloth:6e2023', 0.003, T)]
    for l in b.legs:
        M = l['M']
        fr = lambda p: np.maximum(np.abs(p[:, 1] - 0.215 + (np.hypot(p[:, 0], p[:, 2]) - 0.09) * 0.5 - np.sin(np.arctan2(p[:, 0], p[:, 2]) * 12) * 0.014) - 0.007, np.hypot(p[:, 0], p[:, 2]) - 0.172) * 0.65 - 0.003
        parts.append(Part(fr, 'burlap:7d705b', 0.005, M))
        up = melt(0.05, egg((0.012 * l['s'], 0.095, 0.225), (0.135, 0.108, 0.155)), limb((0, 0.09, -0.015), (0, 0.2, -0.015), 0.1, 0.095), egg((0, 0.07, 0.08), (0.098, 0.082, 0.17)))
        so = both(join(egg((0.012 * l['s'], 0.03, 0.225), (0.147, 0.2, 0.168)), egg((0, 0.03, 0.02), (0.112, 0.2, 0.145))), brick((0, 0.02, 0.1), (0.4, 0.021, 0.6), 0.01))
        lace = [([(-0.045, 0.2 - i * 0.026, 0.076 + i * 0.026), (0, 0.213 - i * 0.026, 0.096 + i * 0.026), (0.045, 0.2 - i * 0.026, 0.076 + i * 0.026)], 0.0072) for i in range(4)] + [([(0, 0.215, 0.09), (q * 0.05, 0.245, 0.11), (q * 0.075, 0.2, 0.125), (q * 0.02, 0.205, 0.105)], 0.0065) for q in (-1, 1)]
        parts += [Part(above(grow(up, folds(0.007, (9, 9, 9), 31)), 0.025), 'leather:5a4a3c', 0.0055, M, name='shoe'), Part(so, 'rubber:372b22', 0.006, M), Tubes(lace, 'cloth:8f8063', M, sides=8, steps=14)]
    # Both hands on the mallet: it runs through the two grips.
    r = 0.118
    g0, g1 = V3(go(b.arms[1]['M'], (0, -0.85 * r, 0))), V3(go(b.arms[0]['M'], (0, -0.85 * r, 0)))
    z = (g1 - g0) / np.linalg.norm(g1 - g0)
    G = np.eye(4)
    x = np.cross((0, 0, 1.0), z)
    x /= np.linalg.norm(x)
    ang = pose.get('spin', 0.25)
    y = np.cross(z, x)
    x, y = x * np.cos(ang) + y * np.sin(ang), y * np.cos(ang) - x * np.sin(ang)
    G[:3, 0], G[:3, 1], G[:3, 2], G[:3, 3] = x, y, z, g0
    # The head lies across the shaft, seen from the side.
    parts += on(mallet(False, pose.get('shaft', 1.08), 0.25), G)
    return parts


def hermit(pose):
    b = Brute(pose)
    C, H = b.C, b.H
    skinc = 'skin:c0836a'
    rng = np.random.default_rng(5)
    belly = melt(0.1, egg((0, 0.99, -0.02), (0.32, 0.23, 0.215)), egg((0, 0.72, 0.02), (0.28, 0.24, 0.24)))
    belly = cut(belly, orb((0, 0.755, 0.268), 0.012), 0.02)
    parts = [Part(belly, skinc, 0.006, C, name='belly')]
    r = 0.13
    for a in b.arms:
        el, wr = V3(a['el']), V3(a['wr'])
        parts.append(Part(melt(0.07, limb(a['sh'], a['el'], 0.135, 0.128), limb(a['el'], a['wr'], 0.128, 0.092), put(hand(a['s'], r, a['kind']), a['M'])), skinc, 0.0052, name='arm'))
        top = go(C, (a['s'] * 0.12, 1.09, -0.01))
        u = (el - V3(a['sh'])) / np.linalg.norm(el - V3(a['sh']))
        A = aim(a['sh'], tuple(u))
        sl = melt(0.1, limb(top, a['sh'], 0.13, 0.165), limb(a['sh'], tuple(V3(a['sh']) + u * 0.25), 0.165, 0.182))
        sl = shell(grow(sl, folds(0.012, (6, 5, 6), 40)), 0.01)
        inv = np.linalg.inv(C).astype(F)
        q = lambda p, k: ((p @ A[:3, :3].T.astype(F) + A[:3, 3].astype(F)) @ inv[:3, :3].T + inv[:3, 3])[:, k]
        parts.append(Part(torn(put(sl, np.linalg.inv(A)), -0.2, ragged(12, 0.1, 60 + a['s'])), 'print:faded', 0.0055, A, name='sleeve', attrs={'rx': lambda p, q=q: q(p, 0), 'ry': lambda p, q=q: q(p, 1), 'rz': lambda p, q=q: q(p, 2)}))
    openf = lambda p: np.maximum(np.abs(p[:, 0]) - 0.125 - 0.012 * np.sin(p[:, 1] * 25) - np.maximum(0, 0.8 - p[:, 1]) * 0.12, -p[:, 2])
    vest = shell(grow(grow(belly, 0.026), folds(0.012, (5, 4, 5), 22)), 0.01)
    tail = shell(grow(drum((0, 0.62, 0), 0.16, 0.345, 0.3, 0.84, 0.03), folds(0.014, (6, 3, 6), 23)), 0.01)
    vest = cut(melt(0.03, both(vest, lambda p: 0.7 - p[:, 1]), both(tail, lambda p: p[:, 1] - 0.72)), openf, 0.008)
    vest = cut(vest, limb((0, 1.1, 0), (0, 1.5, 0), 0.15), 0.01)
    parts.append(Part(torn(vest, 0.47, ragged(17, 0.1, 9)), 'print:faded', 0.0055, C, name='vest', attrs={'rx': lambda p: p[:, 0], 'ry': lambda p: p[:, 1], 'rz': lambda p: p[:, 2]}))
    parts.append(Part(join(*[put(cut(drum((0, 0, 0), 0.007, 0.019, 0.019, 1, 0.005), join(limb((0.005, 0, 0), (0.005, 0.03, 0), 0.003), limb((-0.005, 0, 0), (-0.005, 0.03, 0), 0.003))), at(-0.162 - (0.95 - y) * 0.02, y, 0.232 + (0.95 - y) * 0.16) @ turn(np.pi / 2 - 0.1)) for y in (0.93, 0.8, 0.67)]), 'horn:5b4030', 0.0025, C))
    for l in b.legs:
        s = l['s']
        ft = melt(0.03, egg((0, 0.058, 0.04), (0.108, 0.07, 0.135)), egg((0, 0.07, -0.05), (0.09, 0.075, 0.08)))
        toes = [egg((-s * (0.075 - i * 0.041), 0.036, 0.178 - abs(i - 0.7) ** 1.5 * 0.012), (0.031 if i == 0 else 0.022, 0.032, 0.042)) for i in range(5)]
        parts.append(Part(above(melt(0.012, ft, *toes), 0.004), skinc, 0.005, l['M'], name='foot'))
        parts.append(Part(melt(0.08, limb(l['hp'], l['kn'], 0.13, 0.12), limb(l['kn'], l['an'], 0.12, 0.096)), skinc, 0.007))
    sh = [put(egg((0, 0.56, 0.01), (0.29, 0.13, 0.24)), b.P)] + [limb(l['hp'], tuple(V3(l['kn']) + (0, -0.1, 0)), 0.155, 0.168) for l in b.legs]
    sh = grow(melt(0.06, *sh), folds(0.012, (6, 4, 6), 27))
    teeth = ragged(13, 0.09, 7)
    pants = cut(sh, join(*[limb(tuple(V3(l['kn']) * 0.45 + V3(l['an']) * 0.55), l['an'], 0.146) for l in b.legs]), 0.01)
    f = lambda p: np.maximum(both(pants, lambda q: q[:, 1] - 0.635, 0.012)(p), (0.24 + teeth(np.abs(p[:, 0]) - 0.15, p[:, 2]) - p[:, 1]) * 0.6)
    parts.append(Part(f, 'burlap:706643', 0.006, name='shorts'))
    waist = egg((0, 0.62, 0.012), (0.29, 0.2, 0.235))
    parts.append(Part(rope_on(waist, 0.012, (0, 1, 0, 0.62), 0.016, 90, (0, 0.62, 0)), 'rope:a08a5e', 0.0035, b.P))
    parts.append(Tubes([([(0, 0.62, 0.262), (s * 0.02, 0.56, 0.285), (s * 0.035, 0.49, 0.288)], 0.013) for s in (-1, 1)] + [([(-0.03, 0.62, 0.262), (0, 0.6, 0.29), (0.03, 0.625, 0.262)], 0.015)], 'rope:a08a5e', b.P, ribs=3, deep=0.3, twist=9))
    # Head: dark hollow face in a mass of hair.
    parts.append(Part(egg((0, 0.02, 0.0), (0.165, 0.16, 0.15)), 'void:1c100b', 0.006, H))
    parts.append(Part(join(*[put(egg((0, 0, 0), (0.0235, 0.037, 0.012)), at(s * 0.058, 0.035, 0.139) @ turn(0, s * 0.3)) for s in (-1, 1)]), 'glow', 0.0025, H, name='eyes'))
    HAIR = 'beard:54452f'
    skull = melt(0.03, egg((0, 0.06, -0.05), (0.185, 0.165, 0.175)), egg((0, -0.1, -0.12), (0.2, 0.2, 0.1)))
    parts.append(Part(cut(skull, egg((0, 0.02, 0.2), (0.135, 0.135, 0.16)), 0.01), HAIR, 0.006, H))
    locks = []
    J = lambda s: rng.normal(0, s)
    # Falling from a middle parting, sweeping past the face and down over the shoulders.
    for i in range(80):
        s = 1 if i % 2 else -1
        t = (i // 2) / 39.0
        z0 = 0.13 - t * 0.26
        front = t < 0.3
        out_ = 0.205 + J(0.012)
        zz = (0.145 if front else 0.12 - t * 0.27)
        locks.append(([(s * 0.004, 0.225 - max(0, t - 0.4) * 0.12, z0 * 0.85), (s * (0.085 + J(0.008)), 0.222 - t * 0.03, z0 + 0.03), (s * (0.165 + (0.0 if front else 0.035)), 0.13 + J(0.02), zz + 0.02), (s * out_, 0.0 + J(0.02), zz - 0.01), (s * (out_ + 0.03 + J(0.02)), -0.13 + J(0.03), zz * 0.9 - 0.02), (s * (out_ + 0.05 + J(0.035)), -0.25 + J(0.05), zz * 0.9 + J(0.03))],
                      [0.02, 0.034, 0.04 + J(0.004), 0.036, 0.026, 0.004]))
    for i in range(26):
        a = np.pi + J(0.9)
        locks.append(([(J(0.03), 0.2, -0.08), (np.sin(a) * 0.17, 0.13, np.cos(a) * 0.2 - 0.03), (np.sin(a) * 0.21, -0.05, np.cos(a) * 0.23 - 0.03), (np.sin(a) * 0.25 + J(0.03), -0.25 + J(0.05), np.cos(a) * 0.24 - 0.03)], [0.03, 0.045, 0.042, 0.005]))
    for i in range(9):
        a = i * 0.7 + J(0.2)
        locks.append(([(J(0.04), 0.2, J(0.05)), (np.sin(a) * 0.07, 0.235, np.cos(a) * 0.06), (np.sin(a) * 0.13, 0.25 + J(0.02), np.cos(a) * 0.1), (np.sin(a + 0.4) * 0.17, 0.235 + J(0.03), np.cos(a + 0.4) * 0.12)], [0.016, 0.017, 0.012, 0.003]))
    # Beard: long pointed locks in three layers, gathered to a point.
    for layer, (n, z0, y0, drop) in enumerate(((19, 0.075, -0.05, 0.40), (17, 0.115, -0.075, 0.44), (13, 0.15, -0.1, 0.40))):
        for i in range(n):
            u = (i / (n - 1) - 0.5) * 2 + J(0.05)
            w = 1 - abs(u) * 0.42
            x0 = u * (0.175 - layer * 0.02)
            zc = z0 - u * u * 0.09
            locks.append(([(x0, y0 - abs(u) * -0.03, zc), (x0 * 1.24 + J(0.008), y0 - 0.09 * w, zc + 0.045), (x0 * 1.2 + J(0.012), y0 - drop * 0.5 * w, zc + 0.055), (x0 * 0.85 + J(0.02), y0 - drop * 0.8 * w, zc + 0.045), (x0 * 0.55 + J(0.03), y0 - drop * (1.0 + J(0.07)) * w, zc + 0.03)], [0.022, 0.036, 0.038, 0.026, 0.003]))
    for i in range(5):
        for s in (-1, 1):
            locks.append(([(s * 0.004, -0.035 - i * 0.011, 0.168 + i * 0.008), (s * 0.05, -0.028 - i * 0.017, 0.186 + i * 0.008), (s * (0.11 + i * 0.004), -0.065 - i * 0.022 + J(0.006), 0.175 + i * 0.008), (s * (0.165 + J(0.012)), -0.14 - i * 0.03, 0.15 + i * 0.01), (s * (0.19 + J(0.02)), -0.17 - i * 0.035 + J(0.02), 0.15)], [0.012, 0.024, 0.024, 0.016, 0.003]))
    parts.append(Tubes(locks, HAIR, H, ribs=6, deep=0.16, twist=1.6, sides=26, steps=30, name='hair'))
    twigs = []
    for x, y, z, dx, dy in ((-0.13, 0.17, 0.07, -0.13, 0.07), (0.14, 0.16, 0.06, 0.15, 0.05), (-0.2, 0.03, 0.05, -0.2, 0.03), (0.13, -0.17, 0.2, 0.16, -0.05), (-0.13, -0.2, 0.2, -0.14, -0.08), (0.05, -0.3, 0.21, 0.1, 0.07), (-0.17, -0.1, 0.16, -0.09, 0.06)):
        m = (x + dx * 0.55, y + dy * 0.45, z + 0.02)
        e = (x + dx, y + dy, z + 0.025)
        twigs += [([(x, y, z), m, e], [0.0105, 0.009, 0.004]), ([m, (m[0] + dx * 0.25, m[1] + 0.045, z + 0.03), (m[0] + dx * 0.32, m[1] + 0.085, z + 0.025)], [0.007, 0.005, 0.003]), ([m, (m[0] + dx * 0.3, m[1] - 0.03, z + 0.035)], [0.006, 0.003])]
    parts.append(Tubes(twigs, 'twig:6d4a38', H, ribs=4, deep=0.15, sides=10, steps=16))
    vines = [[(0.19, 0.12, 0.08), (0.22, 0.02, 0.12), (0.2, -0.08, 0.17), (0.215, -0.19, 0.17), (0.19, -0.3, 0.18)], [(-0.18, 0.09, 0.1), (-0.2, 0.0, 0.14), (-0.18, -0.08, 0.18), (-0.21, -0.17, 0.17)], [(-0.02, -0.15, 0.225), (-0.05, -0.23, 0.235), (-0.02, -0.31, 0.225), (-0.05, -0.38, 0.205)], [(0.07, -0.13, 0.215), (0.1, -0.22, 0.225), (0.07, -0.3, 0.22), (0.1, -0.36, 0.2)], [(0.27, 0.0, 0.0), (0.36, -0.08, 0.06), (0.36, -0.2, 0.1), (0.31, -0.28, 0.12)]]
    parts.append(Tubes([(q, [0.0085] * (len(q) - 1) + [0.003]) for q in vines], 'leafy:5f8a30', H, sides=8, steps=26))
    # Necklace: cord with bones and a shell.
    cord = [(-0.2, 1.06, 0.17), (-0.16, 0.95, 0.225), (-0.085, 0.865, 0.262), (0, 0.84, 0.272), (0.085, 0.865, 0.262), (0.16, 0.95, 0.225), (0.2, 1.06, 0.17)]
    parts.append(Tubes([(cord, 0.0095)], 'rope:9a8458', C, ribs=3, deep=0.3, twist=60, steps=160, sides=12))
    bone = lambda s: join(limb((s * 0.082, 0.862, 0.272), (s * 0.095, 0.765, 0.28), 0.0105, 0.0095), *[orb((s * x, y, 0.276), 0.0155) for x, y in ((0.07, 0.868), (0.09, 0.873), (0.085, 0.757), (0.106, 0.761))])
    fan = lambda p: (egg((0, 0.795, 0.28), (0.036, 0.034, 0.014))(p) + 0.0028 * np.cos(np.arctan2(p[:, 0], p[:, 1] - 0.752) * 22)) * 0.8
    parts += [Part(melt(0.01, bone(1)), 'bone:d8ccaf', 0.003, C), Part(bone(-1), 'bone:d8ccaf', 0.003, C), Part(fan, 'bone:dcb9a2', 0.0026, C)]
    a = b.arms[1]
    G = a['M'] @ at(0, -0.85 * r, 0) @ turn(0, 0, pose.get('spin', 0))
    parts += on(mallet(True, pose.get('shaft', 0.72), 0.16, 9), G)
    return parts
