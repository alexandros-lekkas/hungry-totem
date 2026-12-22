"""Shapes for the people of Hungry Totem, in Blender. Space is the game's: x to the viewer's right, y up, z to the viewer, metres."""
import bpy, json, math, os
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

class M:
    """Points and triangles."""
    def __init__(s, v, f): s.v = np.asarray(v, float).reshape(-1, 3); s.f = np.asarray(f, int).reshape(-1, 3)
    def copy(s): return M(s.v.copy(), s.f.copy())
    def normals(s):
        n = np.zeros_like(s.v)
        a, b, c = (s.v[s.f[:, i]] for i in range(3))
        fn = np.cross(b - a, c - a)
        for i in range(3): np.add.at(n, s.f[:, i], fn)
        l = np.linalg.norm(n, axis=1, keepdims=True)
        return n / np.maximum(l, 1e-12)
    def __add__(s, o): return M(np.vstack([s.v, o.v]), np.vstack([s.f, o.f + len(s.v)]))
    def bvh(s): return BVHTree.FromPolygons(s.v.tolist(), s.f.tolist())

def cat(*ms):
    out = ms[0].copy()
    for m in ms[1:]: out = out + m
    return out
def flip(m): return M(m.v * [-1, 1, 1], m.f[:, ::-1])
def both(m): return m + flip(m)
def move(m, d): return M(m.v + np.asarray(d, float), m.f)
def euler(rx, ry, rz):
    cx, sx, cy, sy, cz, sz = (f(a) for a in (rx, ry, rz) for f in (math.cos, math.sin))
    X = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]); Y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]); Z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Y @ X @ Z
def turn(m, rx=0, ry=0, rz=0, at=(0, 0, 0)):
    at = np.asarray(at, float)
    return M((m.v - at) @ euler(rx, ry, rz).T + at, m.f)
def scale(m, k, at=(0, 0, 0)): return M((m.v - at) * k + at, m.f)

def spline(p, n):
    """n points along a smooth curve through rows p, evenly in length of the first three numbers."""
    p = np.asarray(p, float)
    if len(p) == 2:
        t = np.linspace(0, 1, n)[:, None]
        return p[0] * (1 - t) + p[1] * t
    d = np.concatenate([[0], np.cumsum(np.maximum(np.linalg.norm(np.diff(p[:, :3], axis=0), axis=1), 1e-9))])
    out = np.empty((n, p.shape[1])); at = np.linspace(0, d[-1], n)
    for c in range(p.shape[1]):
        out[:, c] = pchip(d, p[:, c], at)
    return out
def pchip(x, y, q):
    """Smooth, and never overshoots."""
    x, y, q = (np.asarray(a, float) for a in (x, y, q))
    h = np.diff(x); s = np.diff(y) / h
    if len(x) == 2: return np.interp(q, x, y)
    m = np.empty(len(x)); m[0], m[-1] = s[0], s[-1]
    for i in range(1, len(x) - 1):
        a, b = s[i - 1], s[i]
        m[i] = 0 if a * b <= 0 else (3 * (h[i - 1] + h[i])) / ((2 * h[i] + h[i - 1]) / a + (h[i] + 2 * h[i - 1]) / b)
    q = np.clip(q, x[0], x[-1]); i = np.clip(np.searchsorted(x, q) - 1, 0, len(h) - 1); t = (q - x[i]) / h[i]
    return (2*t**3 - 3*t**2 + 1) * y[i] + (t**3 - 2*t**2 + t) * h[i] * m[i] + (-2*t**3 + 3*t**2) * y[i + 1] + (t**3 - t**2) * h[i] * m[i + 1]
def ss(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

def grid(rows, closed=True, caps=False):
    """Triangles over rows of points, all of one length."""
    rows = np.asarray(rows, float); n, k = rows.shape[:2]; i, j = np.meshgrid(np.arange(n - 1), np.arange(k if closed else k - 1), indexing='ij'); i, j = i.ravel(), j.ravel(); j2 = (j + 1) % k
    a, b, c, d = i * k + j, i * k + j2, (i + 1) * k + j2, (i + 1) * k + j
    f = np.stack([a, b, c, a, c, d], 1).reshape(-1, 3); v = rows.reshape(-1, 3)
    if caps:
        j = np.arange(k); j2 = (j + 1) % k
        for i, up in ((0, 0), (n - 1, 1)):
            v = np.vstack([v, rows[i].mean(0)]); o = np.full(k, len(v) - 1); a, b = i * k + j, i * k + j2; f = np.vstack([f, np.stack([a, b, o] if up else [b, a, o], 1)])
    return M(v, f)
def outward(m):
    """Turns a closed shape the right way out."""
    a, b, c = (m.v[m.f[:, i]] for i in range(3))
    return m if np.sum(a * np.cross(b, c)) > 0 else M(m.v, m.f[:, ::-1])

def tube(pts, n=24, k=48, side=(0, 0, 1), caps=True):
    """A limb along pts = (x, y, z, r) or (x, y, z, r across, r along `side`), with round ends."""
    p = np.asarray(pts, float)
    if p.shape[1] == 4: p = np.hstack([p, p[:, 3:4]])
    p = spline(p, k)
    c = p[:, :3]; t = np.gradient(c, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True)
    rows = []
    side = np.asarray(side, float)
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    def ring(c, t, ra, rb):
        q = side if abs(side @ t) < .98 else np.array([1., 0, 0]); w = q - t * (q @ t); w /= np.linalg.norm(w); u = np.cross(w, t)
        return c + np.outer(np.cos(a) * ra, u) + np.outer(np.sin(a) * rb, w)
    if caps:
        for e in np.linspace(1.45, 0.15, 7): rows.append(ring(c[0] - t[0] * min(p[0, 3:]) * math.sin(e), t[0], p[0, 3] * math.cos(e), p[0, 4] * math.cos(e)))
    for i in range(k): rows.append(ring(c[i], t[i], p[i, 3], p[i, 4]))
    if caps:
        for e in np.linspace(0.15, 1.45, 7): rows.append(ring(c[-1] + t[-1] * min(p[-1, 3:]) * math.sin(e), t[-1], p[-1, 3] * math.cos(e), p[-1, 4] * math.cos(e)))
    return outward(grid(rows, caps=caps))
def ball(c, r, rot=(0, 0, 0), n=32, e=(1, 1)):
    """An egg; e below 1 makes it boxier."""
    r = np.asarray(r if np.ndim(r) else (r, r, r), float)
    pw = lambda x, k: np.sign(x) * np.abs(x) ** k
    rows = []
    for u in np.linspace(-np.pi / 2 + 0.08, np.pi / 2 - 0.08, n // 2 + 2):
        a = np.linspace(0, 2 * np.pi, n, endpoint=False)
        rows.append(np.stack([pw(np.cos(u), e[0]) * pw(np.cos(a), e[1]) * r[0], np.full(n, pw(np.sin(u), e[0]) * r[1]), pw(np.cos(u), e[0]) * pw(np.sin(a), e[1]) * r[2]], 1))
    m = outward(grid(rows, caps=True))
    return M(m.v @ euler(*rot).T + np.asarray(c, float), m.f)
def box(c, r, round=0.35, rot=(0, 0, 0), n=32): return ball(c, r, rot, n, (round, round))
def loft(rows, n=64, k=80, exp=2.0, caps=True):
    """Level slices: rows of (y, middle x, half width, front z, back z[, exponent]) from the bottom up."""
    r = np.asarray(rows, float); r = r[np.argsort(r[:, 0])]
    if r.shape[1] == 5: r = np.hstack([r, np.full((len(r), 1), exp)])
    ys = np.linspace(r[0, 0], r[-1, 0], k); q = np.stack([pchip(r[:, 0], r[:, i], ys) for i in range(6)], 1)
    a = np.linspace(0, 2 * np.pi, n, endpoint=False); out = []
    for y, x, w, zf, zb, e in q:
        c, s = np.cos(a), np.sin(a); mid = (zf + zb) / 2; d = (zf - zb) / 2
        out.append(np.stack([x + np.sign(c) * np.abs(c) ** (2 / e) * w, np.full(n, y), mid + np.sign(s) * np.abs(s) ** (2 / e) * d], 1))
    return outward(grid(out, caps=caps))

# --- Blender's own tools ---------------------------------------------------------------------------------
def obj(m, name='m'):
    me = bpy.data.meshes.new(name); me.from_pydata(m.v.tolist(), [], m.f.tolist()); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
def back(o, keep=False):
    d = bpy.context.evaluated_depsgraph_get(); e = o.evaluated_get(d); me = e.to_mesh(); me.calc_loop_triangles()
    v = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', v)
    f = np.empty(len(me.loop_triangles) * 3, int); me.loop_triangles.foreach_get('vertices', f)
    e.to_mesh_clear()
    if not keep: bpy.data.objects.remove(o, do_unlink=True)
    return M(v, f)
def melt(ms, voxel=0.006, smooth=6, factor=0.5):
    """One skin round everything, with the joins smoothed over."""
    o = obj(cat(*ms) if isinstance(ms, (list, tuple)) else ms)
    r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = voxel; r.use_smooth_shade = True
    if smooth:
        s = o.modifiers.new('s', 'SMOOTH'); s.iterations = smooth; s.factor = factor
    return back(o)
def decimate(m, ratio):
    o = obj(m); d = o.modifiers.new('d', 'DECIMATE'); d.ratio = ratio
    return back(o)
def simplify_to(m, n): return m if len(m.f) <= n else decimate(m, n / len(m.f))
def subdivide(m, n=1):
    for _ in range(n):
        e = np.sort(np.vstack([m.f[:, [0, 1]], m.f[:, [1, 2]], m.f[:, [2, 0]]]), 1)
        u, inv = np.unique(e, axis=0, return_inverse=True); inv = inv.reshape(3, -1) + len(m.v)
        v = np.vstack([m.v, (m.v[u[:, 0]] + m.v[u[:, 1]]) / 2]); a, b, c = m.f.T; ab, bc, ca = inv
        m = M(v, np.vstack([np.stack(x, 1) for x in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca))]))
    return m

# --- Cloth and carving --------------------------------------------------------------------------------------
def edges(m):
    e = np.vstack([m.f[:, [0, 1]], m.f[:, [1, 2]], m.f[:, [2, 0]]]); return e
def rim(m):
    """Directed edges with a triangle on one side only."""
    e = edges(m); k = len(m.v); a = e[:, 0] * k + e[:, 1]; b = e[:, 1] * k + e[:, 0]
    return e[~np.isin(a, b)]
def relax(m, it=5, w=0.5, mask=None, pin_rim=False):
    e = np.unique(np.sort(edges(m), 1), axis=0); n = len(m.v); v = m.v.copy(); deg = np.bincount(e.ravel(), minlength=n)[:, None].clip(1)
    k = np.full((n, 1), w) if mask is None else np.asarray(mask, float).reshape(-1, 1) * w
    if pin_rim: k = k.copy(); k[np.unique(rim(m))] = 0
    for _ in range(it):
        s = np.zeros_like(v); np.add.at(s, e[:, 0], v[e[:, 1]]); np.add.at(s, e[:, 1], v[e[:, 0]])
        v += (s / deg - v) * k
    return M(v, m.f)
def spread(m, x, it=2):
    """Blurs a number per point over its neighbours."""
    e = np.unique(np.sort(edges(m), 1), axis=0); x = np.asarray(x, float).copy(); n = len(m.v); deg = np.bincount(e.ravel(), minlength=n).clip(1)
    if x.ndim > 1: deg = deg[:, None]
    for _ in range(it):
        s = np.zeros_like(x); np.add.at(s, e[:, 0], x[e[:, 1]]); np.add.at(s, e[:, 1], x[e[:, 0]]); x = (x + s / deg) / 2
    return x
def tidy(m):
    """Drops points nobody uses."""
    u, inv = np.unique(m.f, return_inverse=True); return M(m.v[u], inv.reshape(-1, 3))
def clip(m, fn):
    """Keeps where fn(points) < 0, cut exactly along the line."""
    if not len(m.f): return m
    d = np.asarray(fn(m.v), float); d = np.where(np.abs(d) < 1e-9, 1e-9, d); inside = d < 0; cnt = inside[m.f].sum(1)
    if not cnt.any(): return M(np.zeros((0, 3)), np.zeros((0, 3), int))
    one, two = m.f[cnt == 1], m.f[cnt == 2]
    def turned(t, want):
        """Rolls each triangle until its first corner is the odd one out."""
        k = np.argmax(inside[t] == want, 1); return np.stack([t[np.arange(len(t)), (k + i) % 3] for i in range(3)], 1)
    one, two = turned(one, True), turned(two, False)
    e = np.vstack([one[:, [0, 1]], one[:, [0, 2]], two[:, [0, 1]], two[:, [0, 2]]]); e = np.sort(e, 1)
    if len(e):
        q, inv = np.unique(e, axis=0, return_inverse=True); inv = inv.ravel() + len(m.v); t = (d[q[:, 0]] / (d[q[:, 0]] - d[q[:, 1]]))[:, None]
        v = np.vstack([m.v, m.v[q[:, 0]] * (1 - t) + m.v[q[:, 1]] * t]); n1, n2 = len(one), len(two)
        ab, ac, xb, xc = inv[:n1], inv[n1:2 * n1], inv[2 * n1:2 * n1 + n2], inv[2 * n1 + n2:]
        f = np.vstack([m.f[cnt == 3], np.stack([one[:, 0], ab, ac], 1), np.stack([xb, two[:, 1], two[:, 2]], 1), np.stack([xb, two[:, 2], xc], 1)])
    else: v, f = m.v, m.f[cnt == 3]
    return tidy(M(v, f))
def split(m, fn): return clip(m, fn), clip(m, lambda p: -np.asarray(fn(p), float))
def grow(m, d):
    """Out along the normals by a number, or by fn(points)."""
    k = d(m.v) if callable(d) else d
    return M(m.v + m.normals() * np.reshape(k, (-1, 1)) if np.ndim(k) else m.v + m.normals() * k, m.f)
def thick(m, t=0.012, bulge=0.0, inner=True, lip=0.5):
    """A sheet with real thickness and a rounded edge. bulge makes the hem fatter."""
    n = m.normals(); r = rim(m); k = len(m.v); on = np.unique(r)
    # Which way is off the edge, for the rounding.
    away = np.zeros_like(m.v); d = m.v[r[:, 1]] - m.v[r[:, 0]]; a = np.cross(d, n[r[:, 0]]); np.add.at(away, r[:, 0], a); np.add.at(away, r[:, 1], a)
    away /= np.maximum(np.linalg.norm(away, axis=1, keepdims=True), 1e-12)
    top = m.v.copy()
    if bulge: top[on] += n[on] * bulge
    low = m.v - n * t; ids = {int(i): j for j, i in enumerate(on)}
    mids = [top[on] * (1 - q) + low[on] * q + away[on] * t * lip * h for q, h in ((0.2, 0.75), (0.5, 1.0), (0.8, 0.75))]
    v = np.vstack([top, low, *mids]); f = m.f.tolist() + ((m.f[:, ::-1] + k).tolist() if inner else [])
    def at(i, l): return i if l == 0 else (i + k if l == 4 else 2 * k + (l - 1) * len(on) + ids[i])
    for a, b in r.tolist():
        for l in range(4):
            p, q, s, u = at(a, l), at(b, l), at(b, l + 1), at(a, l + 1); f += [(q, p, u), (q, u, s)]
    return tidy(M(v, f))
def hug(m, on, gap=0.006, limit=0.2):
    """Pushes points out so they sit at least `gap` outside another shape."""
    t = on.bvh(); v = m.v.copy()
    for i, p in enumerate(m.v):
        q, n, _, d = t.find_nearest(Vector(p), limit)
        if q is None: continue
        s = (Vector(p) - q).dot(n)
        if s < gap: v[i] += np.array(n) * (gap - s)
    return M(v, m.f)
def land(m, on, way=(0, 0, -1), gap=0.004, start=1.0):
    """Drops points along `way` onto a shape."""
    t = on.bvh(); w = Vector(way).normalized(); v = m.v.copy()
    for i, p in enumerate(m.v):
        q, n, _, _ = t.ray_cast(Vector(p) - w * start, w)
        if q is not None: v[i] = np.array(q) + np.array(n) * gap
    return M(v, m.f)
def inside(m, on):
    """How far each point is under another shape's surface; above is negative."""
    t = on.bvh(); out = np.empty(len(m.v))
    for i, p in enumerate(m.v):
        q, n, _, d = t.find_nearest(Vector(p)); out[i] = -(Vector(p) - q).dot(n) if abs((Vector(p) - q).dot(n)) > 0.3 * d else (-d)
    return out
def ribbon(path, width, up, n=40, k=5):
    """A strap: path of points, width across, `up` its outward direction per point."""
    p = spline(path, n); t = np.gradient(p[:, :3], axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True)
    u = spline(np.asarray(up, float), n) if np.ndim(up) == 2 else np.tile(np.asarray(up, float), (n, 1))
    s = np.cross(t, u); s /= np.linalg.norm(s, axis=1, keepdims=True)
    w = np.broadcast_to(np.asarray(width(np.linspace(0, 1, n)) if callable(width) else width, float), (n,))
    return grid([p[i, :3] + np.outer(np.linspace(0.5, -0.5, k) * w[i], s[i]) for i in range(n)], closed=False)
def rand(*a):
    x = np.sin(sum(np.asarray(v, float) * k for v, k in zip(a, (127.1, 311.7, 74.7)))) * 43758.5453
    return x - np.floor(x)
def noise(p, f=1.0, seed=0):
    """Smooth noise from -1 to 1 at points."""
    q = np.asarray(p, float) * f + seed * 17.3; i = np.floor(q); t = q - i; t = t * t * (3 - 2 * t); s = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                s = s + rand(i[:, 0] + a, i[:, 1] + b, i[:, 2] + c) * np.abs(1 - a - t[:, 0]) * np.abs(1 - b - t[:, 1]) * np.abs(1 - c - t[:, 2])
    return s * 2 - 1
def jag(x, step=0.03, deep=0.04, seed=0):
    """A torn edge: how far up it is torn at x."""
    x = np.asarray(x, float) / step + 1000; i = np.floor(x); t = x - i
    a, b = rand(i, seed), rand(i + 1, seed); steep = 0.5 + 0.45 * (rand(i, seed + 5) * 2 - 1)
    return deep * (a + (b - a) * np.clip((t - steep * 0.8) / 0.2, 0, 1)) ** 1.5

# --- Skinning, as in the game's mould.ts -------------------------------------------------------------------
HIPS, CHEST, HEAD, ARM, FORE, THIGH, SHIN, FOOT, BONES = 0, 1, 2, 3, 5, 7, 9, 11, 13
ALLOWED = {'trunk': [0, 1, 7, 8, 9, 10], 'sleeve': [3, 4, 5, 6], 'head': [2], 'chest': [1], 'body': [0, 1], 'arms': [1, 3, 4, 5, 6], 'legs': [0, 7, 8, 9, 10, 11, 12], 'feet': [9, 10, 11, 12], 'hands': [5, 6], None: [i for i in range(13) if i != 2]}
def bones(f):
    fl = lambda v: [-v[0], v[1], v[2]]
    l = [([0, f['waist'] - .1, 0], [0, f['waist'] - .02, 0], .17), ([0, f['waist'] + .14, 0], [0, f['neck'] - .14, 0], .2), ([0, f['neck'] + .05, 0], [0, f['neck'] + .3, 0], .2)]
    toe = [f['ankle'][0], .05, .14]
    for a, b, r in ((f['shoulder'], f['elbow'], .09), (f['elbow'], f['hand'], .09), (f['hip'], f['knee'], .1), (f['knee'], f['ankle'], .1), (f['ankle'], toe, .09)): l += [(a, b, r), (fl(a), fl(b), r)]
    return l
def weigh(p, on, f, soft=0.032):
    b = bones(f); ids = ALLOWED[on]; D = np.full((len(p), 13), 9e9)
    for i in ids:
        a, c, r = np.array(b[i][0], float), np.array(b[i][1], float), b[i][2]; d = c - a
        t = np.clip((p - a) @ d / (d @ d), 0, 1); D[:, i] = np.linalg.norm(p - a - np.outer(t, d), axis=1) - r
        if i >= ARM: D[:, i] += np.maximum(0, .02 - p[:, 0] * (1 if i % 2 else -1)) * 4
        if ARM <= i < THIGH: D[:, i] += np.maximum(0, .17 - np.abs(p[:, 0])) * 1.6
    o = np.argsort(D, 1)[:, :4]; d = np.take_along_axis(D, o, 1); w = np.exp((d[:, :1] - d) / soft); w /= w.sum(1, keepdims=True)
    o = np.where(w < 1e-4, 0, o); return o, w

def weigh_suit(p, f, arm_side):
    """One piece of clothing from neck to ankles: arm_side(points) is 0 on the trunk and 1 on the sleeve, so both sides of a seam agree."""
    k = arm_side(p); out = np.zeros((len(p), 13))
    for on, share in (('trunk', 1 - k), ('sleeve', k)):
        i, w = weigh(p, on, f); np.add.at(out, (np.arange(len(p))[:, None], i), w * share[:, None])
    o = np.argsort(-out, 1)[:, :4]; w = np.take_along_axis(out, o, 1); w /= w.sum(1, keepdims=True); return np.where(w < 1e-4, 0, o), w

# --- Putting a person together -----------------------------------------------------------------------------
def lin(c):
    c = np.array([int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]); return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def mix(a, b, t): t = np.reshape(t, (-1, 1)); return a * (1 - t) + b * t
def cavity(m, n, k=1.0, size=.004):
    """Darker down in creases, a touch lighter on ridges."""
    if len(m.v) < 4: return np.ones(len(m.v))
    e = np.unique(np.sort(edges(m), 1), axis=0); d = m.v[e[:, 1]] - m.v[e[:, 0]]; l = np.maximum(np.linalg.norm(d, axis=1), 1e-6); q = np.zeros(len(m.v)); w = np.zeros(len(m.v))
    for a, s in ((e[:, 0], 1), (e[:, 1], -1)): np.add.at(q, a, s * (d * n[a]).sum(1) / l ** 2); np.add.at(w, a, 1)
    q = q / np.maximum(w, 1) * size; q[np.unique(rim(m))] = 0; q = spread(m, q, 3)
    return 1 - k * np.clip(q * 5, -.12, .6)
class Person:
    def __init__(s, name, frame): s.name, s.frame, s.parts = name, frame, []
    def add(s, m, color, on=None, worn=0.06, keep=1.0, blocks=True, dark=0.36, soft=0.032, to='body', shade=True, light=None, uv=None, cavity=1.0, stuff='cloth'):
        """color is '#hex' or fn(points, normals) giving linear colour."""
        s.parts.append(dict(m=m, color=color, on=on, worn=worn, keep=keep, blocks=blocks, dark=dark, soft=soft, to=to, shade=shade, light=light, uv=uv, cavity=cavity, stuff=stuff)); return m
    def save(s, path):
        """Occlusion is worked out in finish.mjs, on the few points that are left after thinning."""
        out = {}
        for to in {p['to'] for p in s.parts}:
            L = []
            for p in s.parts:
                if p['to'] != to or not len(p['m'].f): continue
                m = p['m'] if len(p['m'].f) < 60000 else decimate(p['m'], 60000 / len(p['m'].f)); n = m.normals()
                c = np.tile(lin(p['color']), (len(m.v), 1)) if isinstance(p['color'], str) else p['color'](m.v, n)
                if p['cavity']: c = c * cavity(m, n, p['cavity'])[:, None]
                si, sw = (weigh_suit(m.v, s.frame, p['on']) if callable(p['on']) else weigh(m.v, p['on'], s.frame, p['soft'])) if to == 'body' else (np.zeros((len(m.v), 4), int), np.tile([1., 0, 0, 0], (len(m.v), 1)))
                L.append(dict(position=m.v.ravel().round(5).tolist(), normal=n.ravel().round(4).tolist(), color=np.hstack([np.clip(c, 0, 1), np.full((len(c), 1), p['worn'])]).ravel().round(4).tolist(), skinIndex=si.ravel().tolist(), skinWeight=sw.ravel().round(4).tolist(), index=m.f.ravel().tolist(), keep=p['keep'], blocks=p['blocks'], dark=p['dark'], shade=p['shade'], stuff=p['stuff'], **({} if p['uv'] is None else dict(uv=np.stack(p['uv'](m.v), 1).ravel().round(5).tolist()))))
            out[to] = L
        assert all(np.isfinite(p['m'].v).all() for p in s.parts), 'bad numbers in ' + str([i for i, p in enumerate(s.parts) if not np.isfinite(p['m'].v).all()])
        json.dump(dict(name=s.name, frame=s.frame, meta=getattr(s, 'meta', {}), parts=out), open(path, 'w'))
        print(s.name, {k: sum(len(p['index']) // 3 for p in v) for k, v in out.items()})

def canvas(x, y, back=False):
    """Metres on the painted front or back (1.8 by 1.8 each, x from the middle) to texture numbers."""
    return (np.clip(np.asarray(x) / 1.8 + .5, .004, .996) + float(back)) / 2, np.clip(np.asarray(y) / 1.8, 0.001, .999)

class Art:
    """Turns a spot in the reference picture into a point: at(px, py, depth)."""
    def __init__(s, cx, base, m, eye, far): s.cx, s.base, s.m, s.eye, s.far = cx, base, m, eye, far
    def at(s, px, py, z=0.0):
        k = (s.far - z) / s.far; return np.array([(px - s.cx) * s.m * k, s.eye + ((s.base - py) * s.m - s.eye) * k, z])
    def pix(s, v):
        k = s.far / (s.far - v[:, 2]); return s.cx + v[:, 0] * k / s.m, s.base - (s.eye + (v[:, 1] - s.eye) * k) / s.m
