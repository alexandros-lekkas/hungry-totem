"""HUNGRY TOTEM, cut from stone. The O is the totem."""
import numpy as np

from sdf import *
from things import moss_on


def quad(a, b, wa, wb=None):
    """A flat-ended stroke between two points, wa and wb half as wide as its ends."""
    wb = wa if wb is None else wb
    a, b = np.array(a, float), np.array(b, float)
    d = (b - a) / np.linalg.norm(b - a)
    n = np.array([d[1], -d[0]])
    pts = np.array([a + n * wa, b + n * wb, b - n * wb, a - n * wa])
    return poly(pts)


def poly(pts):
    """Distance to a convex outline, corners listed anticlockwise."""
    pts = np.asarray(pts, float)
    e = np.roll(pts, -1, 0) - pts
    n = np.column_stack([e[:, 1], -e[:, 0]])
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    c = (n * pts).sum(1)
    n, c = n.astype(F), c.astype(F)
    return lambda q: (q @ n.T - c).max(1)


L, W = 0.155, 0.135
STROKES = {
    'H': (0.82, [((.155, 0), (.15, 1.02), .16, .15), ((.66, 0), (.665, 1), .15, .16), ((.1, .5), (.7, .53), .14)]),
    'U': (0.8, [((.155, .06), (.145, 1), .155, .15), ((.65, .06), (.655, 1.02), .15, .15), ((.05, .16), (.75, .16), .16)]),
    'N': (0.86, [((.15, 0), (.15, 1), .15, .15), ((.71, 0), (.71, 1.02), .15, .15), ((.1, .9), (.76, .12), .17)]),
    'G': (0.84, [((.155, .06), (.155, .94), .155), ((.06, .85), (.76, .87), .15, .14), ((.06, .15), (.8, .15), .15), ((.67, .05), (.67, .5), .15), ((.47, .43), (.82, .43), .095)]),
    'R': (0.84, [((.155, 0), (.15, 1.0), .16, .15), ((.05, .86), (.68, .86), .145), ((.64, .45), (.64, .95), .15), ((.1, .46), (.7, .46), .125), ((.42, .5), (.67, .02), .14, .15)]),
    'Y': (0.86, [((.13, 1), (.43, .42), .16, .14), ((.74, 1.02), (.43, .42), .16, .14), ((.43, .5), (.43, 0), .15, .165)]),
    'T': (0.8, [((0, .85), (.8, .86), .15, .145), ((.4, .9), (.4, 0), .15, .17)]),
    'E': (0.72, [((.155, 0), (.15, 1), .16, .15), ((.05, .86), (.7, .87), .14, .135), ((.05, .5), (.6, .5), .12), ((.05, .14), (.72, .14), .145, .14)]),
    'M': (1.08, [((.15, 0), (.17, 1), .155, .14), ((.93, 0), (.91, 1.02), .155, .14), ((.17, .98), (.54, .32), .15), ((.91, .98), (.54, .32), .15)]),
}
CHAMFER = {'G': ((0, 1), (0, 0), (.84, 0), (.76, 1)), 'R': ((.8, 1),), 'U': ((0, 0), (.8, 0))}


def solid(flat, deep=0.17):
    """Gives an outline depth and a chiselled front edge."""
    def f(p):
        d = flat(p[:, :2])
        front = np.abs(p[:, 2]) - deep - 0.55 * np.clip(-d, 0, 0.07)
        return -_s(-d, -front, 0.03)
    return f


def _s(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def letter(ch):
    w, st = STROKES[ch]
    qs = [quad(*s) for s in st]

    def flat(q):
        d = qs[0](q)
        for f in qs[1:]:
            d = np.minimum(d, f(q))
        for x, y in CHAMFER.get(ch, ()):
            d = np.maximum(d, (np.abs(q[:, 0] - x) * -1 - np.abs(q[:, 1] - y)) * 0.707 + 0.09)
        return d
    return w, solid(flat)


def face():
    """An O that is the totem's head: its hole is the mouth."""
    out = poly([(.06, .02), (.94, .02), (1.02, .16), (.99, .9), (.88, 1.1), (.12, 1.1), (.01, .9), (-.02, .16)])
    slab = solid(out, 0.2)
    mouth = lambda p: np.maximum(np.maximum(np.abs(p[:, 0] - .5) - 0.285 + 0.12 * np.maximum(p[:, 1] - 0.34, 0), np.maximum(0.17 + 0.06 * np.exp(-((p[:, 0] - .5) / .16) ** 2) - p[:, 1], p[:, 1] - 0.52 + 0.75 * (p[:, 0] - .5) ** 2)) , -9)
    lips = lambda p: np.hypot(mouth(p) - 0.03, p[:, 2] - 0.245) - 0.034
    eyes = lambda p: np.maximum(np.hypot((np.abs(p[:, 0] - .5) - .225) / 1.0, (p[:, 1] - .775) / 1.0) - 0.125, 0.12 - p[:, 2])
    nose = put(limb((0, .84, .2), (0, .62, .29), 0.045, 0.075), at(.5, 0, 0))
    brow = lambda p: brick((0, .0, 0.235), (.42, .042, .06), .03)(np.column_stack([p[:, 0] - .5, p[:, 1] - .945 - 0.16 * (np.abs(p[:, 0] - .5) - .2), p[:, 2]]))
    s = melt(0.03, slab, nose, brow, lips)
    return 1.0, cut(cut(s, eyes, 0.02), mouth, 0.02)


def tops(moss, all_over):
    """Moss only along the top of a letter, so its shape still reads when small."""
    return lambda p: moss(p) * (1 if all_over else np.clip((p[:, 1] - 0.72 - 0.1 * np.sin(p[:, 0] * 9)) * 7, 0, 1))


def logo(face_only=False):
    parts = []
    rng = np.random.default_rng(4)
    rows = (('HUNGRY', 0, 1.24, 1.0), ('TOTEM', 0, 0, 1.13))
    for word, x0, y0, k in rows:
        shapes, x = [], 0.0
        for i, ch in enumerate(word):
            w, f = face() if (word == 'TOTEM' and i == 1) else letter(ch)
            shapes.append((ch, x, w, f, word == 'TOTEM' and i == 1))
            x += w + 0.075
        total = (x - 0.075) * k
        for i, (ch, x, w, f, is_face) in enumerate(shapes):
            if face_only and not is_face:
                continue
            s = 17 * i + len(word)
            tilt = rng.normal() * 0.022
            m = at(x0 - total / 2 + x * k, y0 + rng.normal() * 0.022, rng.normal() * 0.025) @ size(k) @ at(w / 2, .5, 0) @ turn(rng.normal() * 0.03, rng.normal() * 0.05, tilt) @ at(-w / 2, -.5, 0)

            def rough(p, s=s):
                a, _ = cells(p, 4.2, s)
                chip = np.maximum(0, noise(p, 5.5, s + 1) - 0.5) * 0.07
                crack = np.maximum(0, 1 - np.abs(noise(p, (2.6, 2.6, 0.5), s + 2)) * 22) * (noise(p, 2, s + 3) > 0.15) * 0.018
                return 0.012 * noise(p, 3, s + 4) - 0.018 * (0.7 - a) - chip - crack
            g = grow(f, rough)
            r = ((-0.2, -0.2, -0.45), (1.35, 1.35, 0.5))
            parts.append(Part(g, 'stone:9b9284', 0.0085, m, r, 'letter', {'moss': tops(moss_on(g, (0.05, 0.1), s, -0.06, e=0.025), is_face)}))
            if is_face:
                for e in (-1, 1):
                    parts.append(Part(egg((.5 + e * .225, .775, .15), (0.128, 0.128, 0.05)), 'stone:4f5a3a', 0.008, m, r, attrs={'moss': lambda p: p[:, 0] * 0 + 0.4}))
                    parts.append(Part(egg((.5 + e * .225, .772, .198), (0.058, 0.06, 0.022)), 'spirit:9cff5c:9', 0.005, m, r))
                teeth = join(*[brick((.5 + x_, .49 - 0.75 * x_ * x_ - h / 2, .1), (.045, h, .05), .016) for x_, h in ((-.16, .05), (-.04, .075), (.085, .055), (.19, .045))])
                parts.append(Part(teeth, 'stone:d3c4a6', 0.006, m, r, attrs={'moss': lambda p: p[:, 0] * 0}))
    return parts
