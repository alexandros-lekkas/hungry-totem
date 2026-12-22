"""Leaves, moss, vines and trees as meshes. y is up; a leaf grows from the origin along +z."""
import numpy as np

from sdf import aim, at, go, size, turn

V3 = np.array


def _pack(v, f, mat, **a):
    return {'v': np.asarray(v, np.float32), 'f': np.asarray(f, np.int32), 'mat': mat, 'a': {k: np.asarray(x, np.float32) for k, x in a.items()}}


def merge(items):
    """items: (mesh, matrix). One mesh per material."""
    out = {}
    for d, m in items:
        v = d['v'] @ m[:3, :3].T + m[:3, 3]
        out.setdefault(d['mat'], []).append((v, d['f'], d['a']))
    res = []
    for mat, l in out.items():
        n, F = 0, []
        for v, f, _ in l:
            F.append(f + n)
            n += len(v)
        keys = set().union(*[a.keys() for *_, a in l])
        res.append({'v': np.concatenate([v for v, *_ in l]), 'f': np.concatenate(F), 'mat': mat, 'a': {k: np.concatenate([a.get(k, np.zeros(len(v), np.float32)) for v, _, a in l]) for k in keys}})
    return res


def leaf(length=1.0, width=0.4, slits=0, mat='leafy:3f5f28', droop=0.5, cup=0.35, slant=0.3, deep=0.7, tip=1.6, belly=0.42, seed=0, ribs=9, nu=22, nt=110, ruffle=0.02):
    """A broad leaf; slits make it a monstera's or a wind-torn banana leaf."""
    rng = np.random.default_rng(seed)
    t = np.linspace(0, 1, nt)
    u = np.linspace(-1, 1, nu * 2 + 1)
    w = np.sin(np.pi * t ** (np.log(0.5) / np.log(belly))) ** 0.75 * (1 - t ** 6 * 0.3)
    w = np.maximum(w, 0.0) * width
    half = {}
    for s in (-1, 1):
        k = np.ones(nt)
        for i in range(slits):
            c = 0.17 + 0.68 * (i + 0.5) / slits + rng.normal() * 0.012
            wd = 0.012 + 0.011 * rng.random()
            dd = deep * (0.7 + 0.3 * rng.random())
            k *= 1 - dd * np.exp(-(np.abs(t - c) / wd) ** 3)
        half[s] = w * k
    U, T = np.meshgrid(u, t)
    W = np.where(U < 0, half[-1][:, None], half[1][:, None]) * np.abs(U)
    x = np.sign(U) * W
    along = T * length + W * slant * np.minimum(1, (1 - T) * 5)
    a = droop * along / length
    # Bend downwards along the length; edges folded a little, with a gentle ruffle.
    r = length / max(droop, 1e-3)
    y = r * (np.cos(a) - 1) - cup * W ** 1.5 / width ** 0.5 + ruffle * length * np.sin(T * ribs * 6.28 + U * 2) * np.abs(U) ** 2
    y = y - 0.012 * length * np.exp(-(np.abs(x) / (0.03 * width + 1e-4)) ** 2)
    z = r * np.sin(a)
    g = np.arange(U.size).reshape(U.shape)
    f = np.stack([g[:-1, :-1], g[1:, :-1], g[1:, 1:], g[:-1, 1:]], -1).reshape(-1, 4)
    rib = np.exp(-(np.abs(x) / (0.035 * width)) ** 2) + 0.55 * np.maximum(0, 1 - np.abs(((T * ribs) % 1) - 0.5) * 14) * (np.abs(U) < 0.92)
    rim = np.clip((np.abs(U) - 0.86) * 7, 0, 1) + np.clip((T - 0.9) * 8, 0, 1) * 0.7
    return _pack(np.stack([x, y, z], -1).reshape(-1, 3), f, mat, rib=np.clip(rib, 0, 1).ravel(), rim=np.clip(rim, 0, 1).ravel())


def tube(pts, radii, mat, sides=8, steps=16, ribs=0, deep=0.0):
    from sdf import Tubes
    d = Tubes([(pts, radii)], mat, sides=sides, steps=steps, ribs=ribs, deep=deep).cook()
    return _pack(d['v'], d['f'], mat, **d['a'])


def monstera(seed=0, mat='leafy:35552a'):
    return merge([(leaf(1.0, 0.46, 6, mat, 0.6 + 0.3 * (seed % 3) / 2, 0.3, 0.35, 0.68, seed=seed, belly=0.36, ribs=7), np.eye(4))])


def bush(seed=0, n=9, mat='leafy:35552a', slits=6, length=0.8, width=0.36, up=0.9):
    """A clump of big leaves on stalks."""
    rng = np.random.default_rng(seed)
    items = []
    for i in range(n):
        yaw = i * 2.4 + rng.normal() * 0.3
        lift = up * (0.35 + 0.65 * rng.random())
        out = 0.35 + 0.35 * rng.random()
        l = length * (0.7 + 0.5 * rng.random())
        base = V3([np.sin(yaw) * out, lift, np.cos(yaw) * out])
        items.append((tube([(0, 0, 0), base * V3([0.35, 0.65, 0.35]), base], [0.02, 0.016, 0.012], 'leafy:4b6a2c'), np.eye(4)))
        items.append((leaf(l, l * width / 0.8, slits, mat, 0.9 + 0.5 * rng.random(), 0.35, 0.3, 0.66, seed=seed * 31 + i, belly=0.38, ribs=7, nt=80, nu=12), at(*base) @ turn(-0.35 + rng.normal() * 0.25, yaw, rng.normal() * 0.25)))
    return merge(items)


def palm_frond(seed=0, length=2.2):
    return leaf(length, 0.42, 9, 'leafy:3c5a2b', 1.35, 0.75, 0.55, 0.62, seed=seed, belly=0.45, ribs=16, nt=170, nu=12, ruffle=0.008)


def palm(seed=0, height=5.0, lean=0.8, n=11):
    rng = np.random.default_rng(seed)
    k = 14
    pts = [(lean * (i / k) ** 1.8, height * i / k, 0) for i in range(k + 1)]
    items = []
    for i in range(k):
        r = 0.27 - 0.12 * i / k
        a, b = V3(pts[i], float), V3(pts[i + 1], float)
        items.append((tube([a - (b - a) * 0.06, a + (b - a) * 0.12, a + (b - a) * 0.5, a + (b - a) * 0.98], [r * 1.0, r * 1.13, r * 1.0, r * 0.93], 'bark:7a4a30', 18, 9), np.eye(4)))
    top = pts[-1]
    for i in range(n):
        yaw = i * 2.4 + rng.normal() * 0.2
        items.append((palm_frond(seed * 7 + i, 2.0 + 0.5 * rng.random()), at(*top) @ turn(-0.75 + 0.95 * (i / n) + rng.normal() * 0.1, yaw, rng.normal() * 0.2)))
    for i in range(4):
        q = i * 1.6
        items.append((tube([(0, 0.13, 0), (0, 0.05, 0), (0, -0.05, 0), (0, -0.13, 0)], [0.02, 0.12, 0.12, 0.02], 'wood:4a3220:y', 12, 14), at(top[0] + np.sin(q) * 0.2, top[1] - 0.16, np.cos(q) * 0.2)))
    return merge(items)


def fern(seed=0, n=9):
    rng = np.random.default_rng(seed)
    items = []
    small = [leaf(0.2, 0.034, 0, 'leafy:4a6b2c', 0.5, 0.2, seed=j, nu=3, nt=10, ribs=1) for j in range(2)]
    for i in range(n):
        yaw = i * 2.4 + rng.normal() * 0.2
        l = 0.75 + 0.35 * rng.random()
        rise = 0.75 + 0.35 * rng.random()
        m = turn(0, yaw, 0)
        c = lambda t: (0, rise * l * (1.15 * t - 0.95 * t * t), l * t ** 0.85)
        items.append((tube([c(t) for t in np.linspace(0, 1, 6)], [0.011, 0.01, 0.008, 0.006, 0.004, 0.002], 'leafy:4a5a24', 6, 14), m))
        for j in range(3, 24):
            t = j / 24
            p, q = V3(c(t)), V3(c(t + 0.02))
            pit = np.arctan2(p[1] - q[1], q[2] - p[2])
            s = np.sin(np.pi * min(1, t * 1.02) ** 0.6) * 1.35 + 0.12
            for sd in (-1, 1):
                items.append((small[j % 2], m @ at(*p) @ turn(pit, 0, 0) @ turn(0.12, sd * 1.2, 0) @ size(s)))
    return merge(items)


def grass(seed=0, n=22, mat='leafy:4c5a26'):
    rng = np.random.default_rng(seed)
    items = []
    for i in range(n):
        items.append((leaf(0.35 + 0.35 * rng.random(), 0.018, 0, mat, 0.7 + 0.8 * rng.random(), 0.1, 0, nu=1, nt=9, seed=i, belly=0.3, ruffle=0), at(rng.normal() * 0.05, 0, rng.normal() * 0.05) @ turn(-1.25 + 0.4 * rng.random(), rng.random() * 6.28, 0)))
    return merge(items)


def heliconia(seed=0):
    items = [(tube([(0, 0, 0), (0.02, 0.6, 0), (0.0, 1.15, 0), (0.03, 1.75, 0)], [0.028, 0.024, 0.02, 0.012], 'leafy:4b6a2c', 10, 20), np.eye(4))]
    for i in range(6):
        s = 1 if i % 2 else -1
        y = 0.95 + i * 0.14
        b = leaf(0.42 - i * 0.03, 0.085, 0, 'leafy:c0262a', -0.35, 2.6, 0, nu=8, nt=30, belly=0.3, ruffle=0)
        items.append((b, at(0.01, y, 0) @ turn(-0.5 - i * 0.07, s * np.pi / 2 + 0.25, 0)))
    for i, (yaw, l) in enumerate(((0.6, 0.95), (2.7, 0.85), (4.4, 1.0), (5.4, 0.8))):
        items.append((leaf(l, 0.2, 0, 'leafy:3a5c2a', 1.0, 0.4, 0.2, seed=i, ribs=12), at(0, 0.25 + i * 0.1, 0) @ turn(-0.85, yaw, 0)))
    return merge(items)


def tuft(seed=0, n=15):
    """A little cushion of moss, one unit tall."""
    rng = np.random.default_rng(seed)
    items = []
    for i in range(n):
        yaw = rng.random() * 6.28
        out = 0.25 + 0.75 * rng.random()
        h = 0.5 + 0.5 * rng.random()
        r = 0.085 + 0.05 * rng.random()
        items.append((tube([(0, -0.1, 0), (0, h * 0.5, out * 0.3), (0, h * 0.85, out * 0.62), (0, h * (0.85 if rng.random() < 0.6 else 0.6), out * 0.92)], [r * 0.8, r, r * 0.8, r * 0.12], 'moss', 5, 6), at(rng.normal() * 0.12, 0, rng.normal() * 0.12) @ turn(0, yaw, 0)))
    return merge(items)


def strand(seed=0, length=1.0, fat=1.0):
    """Hanging moss: a cord dressed in small drooping leaves, down from the origin."""
    rng = np.random.default_rng(seed)
    k = max(4, int(length * 5))
    wob = np.cumsum(rng.normal(size=(k + 1, 2)) * 0.022, 0)
    pts = [(wob[i, 0] - wob[0, 0], -length * i / k, wob[i, 1] - wob[0, 1]) for i in range(k + 1)]
    items = [(tube(pts, [0.012 * fat] * k + [0.004], 'moss', 6, k * 4), np.eye(4))]
    n = int(length * 62)
    P_ = V3(pts)
    lf = [leaf(0.1, 0.026, 0, 'moss', 0.8, 0.4, 0, nu=1, nt=6, seed=j, belly=0.4, ruffle=0) for j in range(2)]
    for l in lf:
        l['a'] = {'along': np.repeat(np.linspace(0.2, 1, 6), 3).astype(np.float32)}
    for i in range(n):
        t = (i + rng.random()) / n
        p = [np.interp(t * k, np.arange(k + 1), P_[:, a]) for a in range(3)]
        s = fat * (1.15 - 0.65 * t) * (0.7 + 0.6 * rng.random()) * (0.75 + 0.35 * np.sin(t * 19 + seed))
        items.append((lf[i % 2], at(*p) @ turn(0.75 + 0.45 * rng.random(), rng.random() * 6.28, 0) @ size(s)))
    return merge(items)


def jungle_tree(seed=0, height=9.0):
    """Far shape: a trunk and layered clumps of broad leaves."""
    rng = np.random.default_rng(seed)
    items = [(tube([(0, -0.3, 0), (0.1, height * 0.3, 0), (-0.1, height * 0.65, 0.1), (0.1, height * 0.95, 0)], [0.55, 0.32, 0.26, 0.12], 'bark:4a3628', 14, 24, 5, 0.12), np.eye(4))]
    lv = [leaf(1.3, 0.42, 0, 'leafy:2f4a2a', 0.9, 0.5, 0.1, nu=3, nt=16, seed=j, ribs=5) for j in range(3)]
    # Separate pads of leaves on their own branches, sky showing between them.
    for c in range(11):
        a = c * 2.4 + rng.random() * 0.6
        far = 0.5 if c == 0 else 1.3 + 1.7 * rng.random()
        o = V3([np.sin(a) * far, height * (1.02 if c == 0 else 0.66 + 0.3 * rng.random()), np.cos(a) * far])
        big = 0.75 + 0.55 * rng.random()
        items.append((tube([(0, height * 0.55, 0), tuple(o * V3([0.5, 0.9, 0.5])), tuple(o - V3([0, 0.25, 0]))], [0.13, 0.08, 0.03], 'bark:4a3628', 6, 8, 3, 0.05), np.eye(4)))
        for i in range(52):
            d = rng.normal(size=3) * V3([1, 0.6, 1])
            d /= np.linalg.norm(d)
            d[1] = abs(d[1]) * 0.75
            items.append((lv[i % 3], at(*(o + d * V3([1.05, 0.62, 1.05]) * big)) @ turn(0.05 + 0.75 * rng.random(), np.arctan2(d[0], d[2]) + rng.normal() * 0.4, rng.normal() * 0.3) @ size((0.4 + 0.32 * rng.random()) * (0.7 + 0.3 * big))))
    return merge(items)


def points_on(d, m, n, weight=None, seed=0):
    """Random places on a mesh: position, normal and weight there. m is 4x4 with y up."""
    rng = np.random.default_rng(seed)
    v = d['v'] @ m[:3, :3].T + m[:3, 3]
    f = d['f']
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    nn = np.cross(b - a, c - a)
    ar = np.linalg.norm(nn, axis=1)
    nn = nn / np.maximum(ar, 1e-12)[:, None]
    w = ar.astype(float)
    if weight is not None:
        w = w * np.clip(weight[f].mean(1), 0, None)
    i = rng.choice(len(f), n, p=w / w.sum())
    e, g = rng.random(n)[:, None], rng.random(n)[:, None]
    p = v[f[i, 0]] * (1 - e) * (1 - g) + v[f[i, 1]] * e * (1 - g) + v[f[i, 2]] * e * g + v[f[i, 3]] * (1 - e) * g
    return p, nn[i], i


def frames(up, spin):
    """Turns that point y along up."""
    up = up / np.maximum(np.linalg.norm(up, axis=1, keepdims=True), 1e-9)
    ref = np.where(np.abs(up[:, 1:2]) > 0.9, V3([[1.0, 0, 0]]), V3([[0, 1.0, 0]]))
    x = np.cross(ref, up)
    x /= np.linalg.norm(x, axis=1, keepdims=True)
    z = np.cross(x, up)
    c, s = np.cos(spin)[:, None], np.sin(spin)[:, None]
    X = x * c + z * s
    Z = np.cross(X, up)
    return np.stack([X, up, Z], -1)
