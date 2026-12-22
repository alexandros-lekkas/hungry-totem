"""Pieces shared by the two killers: fists, mallets, drawn-on lines."""
from lib import *
unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)
def aimed(a, b):
    """The game's own way of turning a bone: the shortest turn from a to b."""
    a, b = unit(a), unit(b); v = np.cross(a, b); c = a @ b; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)
def frame3(d, a, p):
    d = unit(d); a = unit(np.asarray(a) - d * (np.asarray(a) @ d)); q = np.cross(d, a); q = q if q @ np.asarray(p, float) > 0 else -q
    return d, a, q
def fist(at, d, a, p, size=1.0, bar=.028, thumb=1, voxel=.0045, wrist=.12, smooth=4, wr=.055, extra=()):
    """A closed hand round a bar through `at` along a. d: from wrist to knuckles, p: the way the palm looks, thumb: which end of the bar."""
    d, a, q = frame3(d, a, p); at = np.asarray(at, float); k = size
    P = lambda x, y, z, *r: [*(at + a * x * k + d * y * k + q * z * k), *[i * k for i in r]]
    t = bar / k
    s = [tube([P(0, -wrist, -.018, wr / k, wr / k * .85), P(0, -.07, -t - .022, .06, .046), P(0, -.02, -t - .028, .078, .04), P(0, .012, -t - .022, .074, .03)], side=q, n=32)]
    for i, (o, r, l) in enumerate(((-.066, .0225, .93), (-.022, .0245, 1.03), (.022, .0245, 1.03), (.066, .0225, .92))):
        o = -o * thumb; f = t + r * .92
        s.append(tube([P(o * .96, -.005, -t - .022, r * 1.02), P(o, .042 * l, -t - .02, r * 1.11), P(o, .075 * l, -t * .6 - .004, r * 1.06), P(o, f * 1.02 * l + .006, .0, r), P(o, .03, f, r * .98), P(o, -.022, f * .92, r * .9)], k=26, n=18))
    s.append(tube([P(thumb * .06, -.055, -t * .6, .034), P(thumb * .082, -.03, t * .5, .029), P(thumb * .07, .0, t + .03, .026), P(thumb * .038, .014, t + .052, .0235)], k=24, n=18))
    return melt(s + list(extra), min(voxel, .0038), 2)
def mark(line, on, width, way=(0, 0, -1), lift=.0012, step=.007, taper=True, seed=0):
    """A thin dark sliver lying on a shape. line: points in space; they are dropped along `way`."""
    line = np.asarray(line, float); n = max(3, int(np.sum(np.linalg.norm(np.diff(line, axis=0), axis=1)) / step) + 1)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]); t = np.linspace(0, d[-1], n); c = np.stack([np.interp(t, d, line[:, i]) for i in range(3)], 1)
    w = np.full(n, width / 2.) if np.ndim(width) == 0 else np.interp(t / d[-1], np.linspace(0, 1, len(width)), width) / 2
    if taper and np.ndim(width) == 0: w = w * (np.minimum(1, (1 - t / d[-1]) * 3 + .15)) * (.75 + .5 * rand(np.arange(n), seed))
    tg = np.gradient(c, axis=0); s = np.cross(tg, np.asarray(way, float)); s /= np.linalg.norm(s, axis=1, keepdims=True)
    m = grid(np.stack([c - s * w[:, None], c + s * w[:, None]], 1), closed=False); m = land(m, on, way, lift, .5)
    nn = m.normals(); return m if np.sum(nn @ np.asarray(way, float)) < 0 else M(m.v, m.f[:, ::-1])
def log(hl, r0, r1, seed=0, n=72, k=44, chips=.02, sides=9):
    """A rough-cut log along y: slightly many-sided, split and chipped at the ends."""
    a = np.linspace(0, 2 * np.pi, n, endpoint=False); rows = []
    ys = np.concatenate([[-1, -1, -1, -.985], np.linspace(-.95, .95, k), [.985, 1, 1, 1]]); ins = np.concatenate([[.0, .45, .86, .965], np.ones(k), [.965, .86, .45, .0]])
    flat = 1 - .028 * (1 - np.abs(np.cos(a * sides / 2 + seed))) + .02 * noise(np.stack([np.cos(a), np.sin(a), a * 0], 1), 1.7, seed)
    for y, i in zip(ys, ins):
        e = np.abs(y) ** 6; end = 1 if y > 0 else -1
        r = (r0 + (r1 - r0) * (y + 1) / 2) * flat * (1 + .012 * np.cos(y * 2.2)); r = r + .0035 * noise(np.stack([np.cos(a) * 3.2, a * 0 + y * 1.1, np.sin(a) * 3.2], 1), 1.6, seed + 3)
        for g, deep, wide in ((.6 + seed, .05, .1), (2.9 + seed, .035, .08), (4.6 + seed, .045, .09), (5.6 + seed * 2, .022, .06)):
            q = (a - g + np.pi) % (2 * np.pi) - np.pi; r = r - 1.5 * deep * r0 * np.exp(-(q / wide / .6) ** 2) * (.25 + 1.6 * e)
        cut = chips * np.maximum(0, noise(np.stack([np.cos(a) * 1.8, np.sin(a) * 1.8, a * 0 + end], 1), 1.3, seed + 7)) * e * 2.2
        rows.append(np.stack([np.cos(a) * r * max(i, .02), y * hl - end * cut * hl * 1.3 - end * .012 * i * (i < .97), np.sin(a) * r * max(i, .02)], 1))
    return outward(grid(rows, caps=True))
def wood(base, edge, axis=1, seed=0, hl=1.0):
    b, e = lin(base), lin(edge)
    def f(v, n):
        s = np.array([26, 26, 26.]); s[axis] = 2.2; g = noise(v * s, 1, seed); g2 = noise(v * s * 2.3, 1, seed + 2); w = noise(v, 9, seed + 5)
        c = b[None] * (1 + .26 * g + .13 * g2 + .16 * w)[:, None]
        end = ss(.86, .97, np.abs(v[:, axis]) / hl) * ss(-.1, .35, w); return mix(c, e[None], .55 * end)
    return f
def soft(color, amount=.12, f=7, seed=0, low=None):
    """One colour with slow painted changes. low=(y0, y1, colour) dirties the bottom."""
    c0 = lin(color)
    def fn(v, n):
        c = c0[None] * (1 + amount * noise(v, f, seed) + amount * .5 * noise(v, f * 2.7, seed + 1))[:, None]
        if low: c = mix(c, lin(low[2])[None], .6 * ss(low[1], low[0], v[:, 1] + .05 * noise(v, 11, seed + 2)))
        return c
    return fn

def split_log(hl, r0, r1, seed=0, n=220, k=90):
    """A felled log along y, sawn long ago: a few flat sides, long splits from the ends, big splinters broken off the rims."""
    a = np.linspace(0, 2 * np.pi, n, endpoint=False); wrap = lambda q: (q + np.pi) % (2 * np.pi) - np.pi
    SPLIT = [(.35, .013, .034, 1, .75), (1.55, .02, .05, -1, .95), (2.5, .012, .03, 1, .6), (3.35, .018, .045, 1, 1.0), (4.3, .012, .03, -1, .7), (5.3, .02, .05, 1, .85), (5.75, .012, .032, -1, .5), (.95, .01, .025, -1, .45)]
    CHIP = [(1, .75, .3, .05), (1, 2.3, .16, .028), (1, 3.8, .34, .034), (1, 5.4, .14, .024), (-1, 1.2, .3, .036), (-1, 2.9, .15, .026), (-1, 4.7, .38, .05), (-1, 6.0, .14, .022)]
    side = 1 - .035 * np.abs(np.sin(a * 3.5 + seed)) ** 2 + .025 * noise(np.stack([np.cos(a), np.sin(a), a * 0], 1), 1.8, seed)
    ends = {}
    for e in (1, -1):
        d = .004 * rand(np.floor(a * 9), seed + e) + .005 * np.maximum(0, noise(np.stack([np.cos(a) * 6, np.sin(a) * 6, a * 0 + e], 1), 1, seed))
        for s, at, wide, deep in CHIP:
            if s == e: q = np.abs(wrap(a - at)) / wide; d = d + deep * np.clip((1 - q) * 3.2, 0, 1) * (.75 + .25 * np.sin(a * 23 + at))
        ends[e] = d
    t = np.linspace(-1, 1, k); t = np.sign(t) * np.abs(t) ** .85
    rows, bare, crack = [], [], []
    for y in t:
        e = 1 if y > 0 else -1; m = np.abs(y); r = (r0 + (r1 - r0) * (y + 1) / 2) * side * (1 + .014 * np.cos(y * 2.4))
        r = r + .003 * noise(np.stack([np.cos(a) * 4, a * 0 + y * 1.3, np.sin(a) * 4], 1), 1.6, seed + 3)
        c = 0 * a
        for at, deep, wide, s, long in SPLIT:
            f = ss(1 - 2 * long, 1, y * s); q = wrap(a - at - .05 * np.sin(y * 5 + at * 3)); g = np.exp(-np.abs(q / (wide * (.35 + .65 * f))) ** 1.3) * f ** .6; r = r - deep * g; c = np.maximum(c, g * (deep / .02))
        chip = ends[e]; near = ss(.0, 1, np.clip((m * hl - (hl - chip * 2.4 - .012)) / (chip * 1.6 + .012), 0, 1)) * np.clip(chip / .035, 0, 1); r = r * (1 - .17 * near)
        yy = y * hl - e * chip * ss(.55, 1, m); rows.append(np.stack([np.cos(a) * r, yy, np.sin(a) * r], 1)); bare.append(near); crack.append(c)
    caps = []
    for e, ring, b in ((-1, rows[0], bare[0]), (1, rows[-1], bare[-1])):
        out = []
        for w in (.965, .72, .4, .03):
            rr = np.hypot(ring[:, 0], ring[:, 2]); k_ = {.965: .75, .72: .12}.get(w, 0); flat_ = np.stack([ring[:, 0] / rr * r0 * w, 0 * rr + e * (hl - .012), ring[:, 2] / rr * r0 * w], 1); q = ring * [w, 1, w] * k_ + flat_ * (1 - k_); q[:, 1] += .0025 * noise(ring * w, 30, 2); out.append((q, b * .35 * w, crack[0 if e < 0 else -1] * (w > .3) * .8))
        caps.append(out)
    lo, hi = caps; R = [q for q, _, _ in lo[::-1]] + rows + [q for q, _, _ in hi]; B = [b for _, b, _ in lo[::-1]] + bare + [b for _, b, _ in hi]; C = [c for _, _, c in lo[::-1]] + crack + [c for _, _, c in hi]
    m = outward(grid(R, caps=True)); return m, np.concatenate([*B, [0, 0]]), np.concatenate([*C, [0, 0]])
def logwood(v, n, hl, bare, crack, base='#6d5140'):
    """Brown bark-less wood, darker in the splits, pale where splinters came off, a little rust."""
    g = noise(v * [30, 2.4, 30], 1, 1); g2 = noise(v * [70, 5, 70], 1, 2); w = noise(v, 8, 5); face = ss(.6, .9, np.abs(n[:, 1])) * (np.abs(v[:, 1]) > hl * .6)
    c = lin(base)[None] * (1 + .34 * g + .16 * g2 + .18 * w)[:, None]; c = mix(c, lin('#5a463a')[None] * (1 + .25 * np.sin(np.hypot(v[:, 0], v[:, 2]) * 190))[:, None], .8 * face)
    c = mix(c, lin('#a2978d')[None] * (1 + .2 * g2)[:, None], np.clip(bare * 1.1 * ss(-.35, .25, w + .5 * g), 0, .85)); c = mix(c, lin('#8b4d2f')[None], .45 * ss(.4, .7, noise(v, 22, 11)) * ss(.5, .9, np.abs(v[:, 1]) / hl))
    return mix(c, lin('#1c1410')[None], np.clip(crack * 1.05, 0, .92))
