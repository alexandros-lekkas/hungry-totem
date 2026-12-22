"""Soft shapes as formulas, turned into meshes. Numpy only, so many can be made at once.

A shape is a function from points (N, 3) to how far each is from the surface. x is right,
y is up and z is towards the viewer, as in the game. Characters face +z.
"""
import numpy as np

F = np.float32


def v(*a):
    return np.array(a, F)


# --- Noise ---------------------------------------------------------------------------------

def _hash(i, j, k, seed):
    h = (i * 374761393 + j * 668265263 + k * 2147483647 + seed * 144665).astype(np.uint32)
    h = (h ^ (h >> 13)) * np.uint32(1274126177)
    h ^= h >> 16
    return (h & np.uint32(0xFFFF)).astype(F) / 32767.5 - 1


def noise(p, freq=1.0, seed=0):
    """Smooth noise from -1 to 1. freq may differ per axis."""
    q = p * np.asarray(freq, F)
    i = np.floor(q)
    f = q - i
    f = f * f * f * (f * (f * 6 - 15) + 10)
    i = i.astype(np.int64)
    x, y, z = i[:, 0], i[:, 1], i[:, 2]
    a, b, c = f[:, 0], f[:, 1], f[:, 2]
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (a if dx else 1 - a) * (b if dy else 1 - b) * (c if dz else 1 - c)
                out = out + w * _hash(x + dx, y + dy, z + dz, seed)
    return out


def fbm(p, freq=1.0, octaves=3, seed=0):
    out, amp = 0, 1.0
    f = np.asarray(freq, F)
    for o in range(octaves):
        out = out + amp * noise(p, f * 2 ** o, seed + o * 17)
        amp *= 0.5
    return out


def ridge(p, freq=1.0, seed=0):
    """Thin creases: 1 on the crease, falling to 0."""
    return np.maximum(0, 1 - np.abs(noise(p, freq, seed)) * 3.2)


def cells(p, freq=1.0, seed=0):
    """Nearest and second nearest distance to scattered points."""
    q = p * np.asarray(freq, F)
    i = np.floor(q).astype(np.int64)
    best = np.full(len(p), 9.0, F)
    second = np.full(len(p), 9.0, F)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                c = i + (dx, dy, dz)
                o = np.stack([_hash(c[:, 0], c[:, 1], c[:, 2], seed + s) for s in (1, 2, 3)], 1) * 0.42 + 0.5
                d = np.linalg.norm(c + o - q, axis=1)
                second = np.where(d < best, best, np.minimum(second, d))
                best = np.minimum(best, d)
    return best, second


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# --- Shapes ----------------------------------------------------------------------------------

def egg(c, r):
    c, r = v(*c), v(*r)
    s = float(r.min())

    def f(p):
        q = (p - c) / r
        k = np.sqrt((q * q).sum(1))
        g = np.sqrt(((q / r) ** 2).sum(1))
        return np.maximum(-s, k * (k - 1) / np.maximum(g, 1e-6))
    return f


def orb(c, r):
    c = v(*c)
    return lambda p: np.linalg.norm(p - c, axis=1) - r


def limb(a, b, ra, rb=None):
    """A sausage, thicker at one end if wanted."""
    a, b = v(*a), v(*b)
    rb = ra if rb is None else rb
    d = b - a
    l2 = float(d @ d) or 1e-9

    def f(p):
        t = np.clip((p - a) @ d / l2, 0, 1)
        return np.linalg.norm(p - a - t[:, None] * d, axis=1) - (ra + (rb - ra) * t)
    return f


def path(points, radii, k=0.0):
    """Sausages along a line of points."""
    n = len(points)
    if np.isscalar(radii):
        radii = [radii] * n
    parts = [limb(points[i], points[i + 1], radii[i], radii[i + 1]) for i in range(n - 1)]
    return melt(k, *parts) if k else join(*parts)


def curve(points, radii, steps=6, k=0.0):
    """The same through a smooth curve."""
    pts = np.array(points, float)
    n = len(pts)
    if np.isscalar(radii):
        radii = [radii] * n
    ext = np.vstack([2 * pts[0] - pts[1], pts, 2 * pts[-1] - pts[-2]])
    out, rr = [], []
    for i in range(n - 1):
        a, b, c, d = ext[i:i + 4]
        for s in range(steps):
            t = s / steps
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
            rr.append(radii[i] + (radii[i + 1] - radii[i]) * t)
    out.append(pts[-1])
    rr.append(radii[-1])
    return path(out, rr, k)


def brick(c, h, r=0.01):
    c, h = v(*c), v(*h)

    def f(p):
        q = np.abs(p - c) - h + r
        return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - r
    return f


def drum(c, h, bottom, top=None, flat=1.0, r=0.01):
    """Upright, oval if wanted, wider at one end if wanted."""
    top = bottom if top is None else top
    m = min(1.0, flat)

    def f(p):
        t = np.clip((p[:, 1] - c[1] + h) / (2 * h), 0, 1)
        a = np.hypot(p[:, 0] - c[0], (p[:, 2] - c[2]) / flat) * m - (bottom + (top - bottom) * t) * m + r
        b = np.abs(p[:, 1] - c[1]) - h + r
        return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - r
    return f


def ring(c, big, small, flat=1.0):
    """Lying flat."""
    return lambda p: np.hypot(np.hypot(p[:, 0] - c[0], (p[:, 2] - c[2]) / flat) - big, p[:, 1] - c[1]) - small


def join(*s):
    def f(p):
        d = s[0](p)
        for g in s[1:]:
            d = np.minimum(d, g(p))
        return d
    return f


def _smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def melt(k, *s):
    def f(p):
        d = s[0](p)
        for g in s[1:]:
            d = _smin(d, g(p), k)
        return d
    return f


def both(a, b, k=0.008):
    return lambda p: -_smin(-a(p), -b(p), k)


def cut(a, b, k=0.008):
    return lambda p: -_smin(-a(p), b(p), k)


def above(a, y, k=0.008):
    return lambda p: -_smin(-a(p), p[:, 1] - y, k)


def below(a, y, k=0.008):
    return lambda p: -_smin(-a(p), y - p[:, 1], k)


def mirror(a):
    return lambda p: a(np.column_stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]]))


def grow(a, by, band=0.16):
    """Thickens a shape, or roughens it: by is then worked out only within band of the surface."""
    if not callable(by):
        return lambda p: a(p) - by

    def f(p):
        d = a(p)
        i = np.nonzero(np.abs(d) < band)[0]
        if len(i):
            d = d.copy()
            d[i] -= by(p[i])
        return d
    return f


def shell(a, t):
    """A sheet of cloth lying on a shape."""
    return lambda p: np.abs(a(p)) - t


def within(a, x0=-9, x1=9, y0=-9, y1=9, z0=-9, z1=9, k=0.006):
    lo, hi = v(x0, y0, z0), v(x1, y1, z1)
    return lambda p: -_smin(-a(p), -np.maximum(lo - p, p - hi).max(1), k)


def put(a, m):
    """Moves a shape by a 4x4 matrix (turns and one overall size)."""
    m = np.asarray(m, float)
    size = np.cbrt(np.linalg.det(m[:3, :3]))
    i = np.linalg.inv(m).astype(F)
    return lambda p: F(size) * a(p @ i[:3, :3].T + i[:3, 3])


# --- Placing -----------------------------------------------------------------------------------

def at(x=0, y=0, z=0):
    m = np.eye(4)
    m[:3, 3] = (x, y, z)
    return m


def turn(rx=0, ry=0, rz=0):
    """Tilt forward, then roll, then face a direction."""
    def r(a, i, j):
        m = np.eye(4)
        m[i, i] = m[j, j] = np.cos(a)
        m[i, j], m[j, i] = -np.sin(a), np.sin(a)
        return m
    return r(ry, 2, 0) @ r(rx, 1, 2) @ r(rz, 0, 1)


def size(s):
    m = np.eye(4) * s
    m[3, 3] = 1
    return m


def aim(pos, along, up=(0, 0, 1)):
    """A frame whose -y points along a direction (so a hand or a hanging thing fits)."""
    y = -np.array(along, float)
    y /= np.linalg.norm(y)
    x = np.cross(y, up)
    if np.linalg.norm(x) < 1e-5:
        x = np.cross(y, (1, 0, 0.01))
    x /= np.linalg.norm(x)
    m = np.eye(4)
    m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = x, y, np.cross(x, y), pos
    return m


def go(m, p):
    return tuple((np.asarray(m) @ np.array([*p, 1.0]))[:3])


def bend(a, b, la, lb, pole):
    """Where the elbow goes, given both ends of an arm."""
    a, b, pole = (np.array(q, float) for q in (a, b, pole))
    d = b - a
    n = min(np.linalg.norm(d), (la + lb) * 0.999)
    u = d / np.linalg.norm(d)
    x = (la * la - lb * lb + n * n) / (2 * n)
    h = np.sqrt(max(la * la - x * x, 0))
    w = pole - u * (pole @ u)
    w /= np.linalg.norm(w)
    return tuple(a + u * x + w * h), tuple(a + u * n)


# --- Meshing -------------------------------------------------------------------------------------

BLOCK = 6


def _eval(shape, p):
    p = p.astype(F)
    n = 1 << 16
    if len(p) <= n:
        return np.asarray(shape(p), F)
    return np.concatenate([np.asarray(shape(p[i:i + n]), F) for i in range(0, len(p), n)])


def bounds(shape, reach, coarse=56):
    """Finds roughly where a shape is."""
    lo, hi = v(*reach[0]), v(*reach[1])
    for _ in range(2):
        step = (hi - lo) / coarse
        g = [lo[i] + step[i] * (np.arange(coarse) + 0.5) for i in range(3)]
        p = np.stack(np.meshgrid(*g, indexing='ij'), -1).reshape(-1, 3)
        q = p[_eval(shape, p) < np.linalg.norm(step) * 0.75]
        if not len(q):
            return None
        lo, hi = q.min(0) - step * 1.2, q.max(0) + step * 1.2
    return lo, hi


def mesh(shape, cell, reach=((-2.5, -0.6, -2.5), (2.5, 3.2, 2.5)), slack=1.9):
    """Surface nets: points (N, 3) and quads (M, 4)."""
    b = bounds(shape, reach)
    if b is None:
        raise ValueError('nothing there')
    lo, hi = b
    n = np.ceil((hi - lo) / cell / BLOCK).astype(int) * BLOCK + 1
    blocks = (n - 1) // BLOCK
    axes = [lo[i] + (np.arange(blocks[i]) + 0.5) * BLOCK * cell for i in range(3)]
    mid = np.stack(np.meshgrid(*axes, indexing='ij'), -1).reshape(-1, 3)
    d = _eval(shape, mid).reshape(blocks)
    hot = np.abs(d) < BLOCK * cell * 0.87 * slack
    field = np.ones(n, F)
    fill = np.repeat(np.repeat(np.repeat(np.sign(d), BLOCK, 0), BLOCK, 1), BLOCK, 2)
    field[:-1, :-1, :-1] = np.where(fill < 0, -1, 1)
    want = np.zeros(n, bool)
    hot3 = np.repeat(np.repeat(np.repeat(hot, BLOCK, 0), BLOCK, 1), BLOCK, 2)
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                want[dx:n[0] - 1 + dx, dy:n[1] - 1 + dy, dz:n[2] - 1 + dz] |= hot3
    idx = np.argwhere(want)
    field[want] = _eval(shape, lo + idx.astype(F) * cell)
    inside = field < 0
    count = np.zeros(n - 1, np.uint8)
    corners = [(a, b_, c) for a in (0, 1) for b_ in (0, 1) for c in (0, 1)]
    for a, b_, c in corners:
        count += inside[a:n[0] - 1 + a, b_:n[1] - 1 + b_, c:n[2] - 1 + c]
    live = np.argwhere((count > 0) & (count < 8) & hot3)
    vals = np.stack([field[live[:, 0] + a, live[:, 1] + b_, live[:, 2] + c] for a, b_, c in corners], 1)
    C = np.array(corners, F)
    pos = np.zeros((len(live), 3), F)
    hits = np.zeros(len(live), F)
    for i in range(8):
        for j in range(i + 1, 8):
            if np.abs(C[i] - C[j]).sum() != 1:
                continue
            a, b_ = vals[:, i], vals[:, j]
            m = (a < 0) != (b_ < 0)
            t = np.where(m, a / np.where(m, a - b_, 1), 0)
            pos += np.where(m[:, None], C[i] + (C[j] - C[i]) * t[:, None], 0)
            hits += m
    verts = lo + (live + pos / np.maximum(hits, 1)[:, None]).astype(F) * cell
    which = np.full(n - 1, -1, np.int64)
    which[tuple(live.T)] = np.arange(len(live))
    quads = []
    for ax in range(3):
        u, w = (ax + 1) % 3, (ax + 2) % 3
        s0 = [slice(None)] * 3
        s1 = [slice(None)] * 3
        s0[ax], s1[ax] = slice(0, -1), slice(1, None)
        e = np.argwhere(inside[tuple(s0)] != inside[tuple(s1)])
        e = e[(e[:, u] > 0) & (e[:, w] > 0) & (e[:, u] < n[u] - 1) & (e[:, w] < n[w] - 1)]
        if not len(e):
            continue
        ins = inside[tuple(e.T)]
        du, dw = np.eye(3, dtype=int)[u], np.eye(3, dtype=int)[w]
        q = np.stack([which[tuple(k.T)] for k in (e, e - du, e - du - dw, e - dw)], 1)
        ok = (q >= 0).all(1)
        q, ins = q[ok], ins[ok]
        q[~ins] = q[~ins][:, ::-1]
        quads.append(q)
    quads = np.concatenate(quads)
    # Pull points onto the surface.
    n0 = normals_at(shape, verts, cell * 0.5)
    verts = verts - np.clip(_eval(shape, verts), -cell * 0.45, cell * 0.45)[:, None] * n0
    return verts.astype(F), quads.astype(np.int32)


def normals_at(shape, p, e):
    k = np.array([[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], F)
    g = sum(_eval(shape, p + d * F(e))[:, None] * d for d in k)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


class Part:
    """One piece of a model: a shape in its own frame, where that frame is, and what it is made of."""

    def __init__(self, shape, mat, cell=0.006, m=None, reach=None, name='', attrs=None):
        self.shape, self.mat, self.cell, self.name = shape, mat, cell, name
        self.m = np.eye(4) if m is None else np.asarray(m, float)
        self.reach = reach
        self.attrs = attrs or {}

    def cook(self):
        kw = {'reach': self.reach} if self.reach else {}
        p, q = mesh(self.shape, self.cell, **kw)
        return {'v': p, 'f': q, 'm': self.m, 'mat': self.mat, 'a': {k: np.asarray(g(p), F) for k, g in self.attrs.items()}}


class Tubes:
    """Many tapering, ribbed strands: hair, vines, twigs, rope ends."""

    def __init__(self, strands, mat, m=None, ribs=0, deep=0.0, twist=0.0, sides=14, steps=26, flat=1.0, name=''):
        self.s, self.mat, self.name = strands, mat, name
        self.m = np.eye(4) if m is None else np.asarray(m, float)
        self.ribs, self.deep, self.twist, self.sides, self.steps, self.flat = ribs, deep, twist, sides, steps, flat

    def cook(self):
        V, Q, T, n0 = [], [], [], 0
        a = np.linspace(0, 2 * np.pi, self.sides, endpoint=False)
        for si, (pts, radii) in enumerate(self.s):
            pts = np.array(pts, float)
            radii = np.full(len(pts), radii, float) if np.isscalar(radii) else np.array(radii, float)
            ext = np.vstack([2 * pts[0] - pts[1], pts, 2 * pts[-1] - pts[-2]])
            t = np.linspace(0, len(pts) - 1, self.steps)
            i = np.minimum(t.astype(int), len(pts) - 2)
            f = (t - i)[:, None]
            A, B, C, D = ext[i], ext[i + 1], ext[i + 2], ext[i + 3]
            c = 0.5 * (2 * B + (C - A) * f + (2 * A - 5 * B + 4 * C - D) * f ** 2 + (3 * B - A - 3 * C + D) * f ** 3)
            r = np.interp(t, np.arange(len(pts)), radii)
            d = np.gradient(c, axis=0)
            d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
            u = np.cross(d[0], (0.31, 0.2, 0.93))
            U = []
            for k in range(len(c)):
                u = u - d[k] * (u @ d[k])
                u /= np.linalg.norm(u)
                U.append(u)
            U = np.array(U)
            W = np.cross(d, U)
            s = np.linspace(0, 1, self.steps)[:, None]
            ang = a[None] + s * self.twist
            rr = r[:, None] * (1 + self.deep * np.cos(a[None] * self.ribs + si)) if self.ribs else np.repeat(r[:, None], self.sides, 1)
            p = c[:, None] + U[:, None] * (np.cos(ang) * rr)[..., None] + W[:, None] * (np.sin(ang) * rr * self.flat)[..., None]
            V.append(p.reshape(-1, 3))
            g = np.arange(self.steps * self.sides).reshape(self.steps, self.sides) + n0
            n = np.roll(g, -1, 1)
            Q.append(np.stack([g[:-1], n[:-1], n[1:], g[1:]], -1).reshape(-1, 4))
            T.append(np.repeat(s, self.sides, 1).reshape(-1))
            n0 += self.steps * self.sides
        return {'v': np.concatenate(V).astype(F), 'f': np.concatenate(Q).astype(np.int32), 'm': self.m, 'mat': self.mat,
                'a': {'along': np.concatenate(T).astype(F)}}
