"""The pictures. Each scene function fills a Set and returns its cameras."""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import people
import plants as PL
import studio as S
from sdf import at, go, noise, size, smooth, turn

F32 = np.float32


def M(x=0, y=0, z=0, yaw=0.0, k=1.0, pitch=0.0, roll=0.0):
    return at(x, y, z) @ turn(pitch, yaw, roll) @ size(k)


def height(x, z):
    """The clearing's ground."""
    x, z = np.broadcast_arrays(np.asarray(x, F32), np.asarray(z, F32))
    q = np.column_stack([x.ravel(), np.zeros(x.size, F32), z.ravel()]).astype(F32)
    h = 0.16 * noise(q, 0.22, 4) + 0.05 * noise(q, 0.9, 5) + 0.02 * noise(q, 2.7, 6)
    return h.reshape(x.shape)


class Set:
    def __init__(self):
        self.want = []  # (job, matrix, name, options)
        self.eyes = {}
        self.lib = {}

    # What must be sculpted first.
    def thing(self, name, m, module='things', **args):
        self.want.append(({'module': module, 'name': name, 'args': args, 'uses': ['people.py'] if module == 'things' else []}, m, name))

    def person(self, name, pose, x, z, yaw=0.0, k=1.0, y=None, lantern=None, power=45, lift=0.0):
        """lantern: which hand holds one (0 right, 1 left)."""
        y = float(height(x, z)) if y is None else y
        m = M(x, y + lift, z, yaw, k)
        self.thing(name, m, 'people', pose=pose)
        b = (people.Brute if name in ('fisherman', 'clown', 'hermit') else people.Body)(pose)
        if lantern is not None:
            arm = b.arms[lantern]
            H = m @ arm['M'] @ at(0, -0.85 * arm.get('r', 0.128), 0)
            g = H[:3, 2]
            L = M(*H[:3, 3], np.arctan2(-g[2], g[0]), k * 1.12, 0, 0)
            self.thing('lantern', L)
            c = go(L, (0, -0.232, 0))
            S.light('POINT', c, power, (1.0, 0.56, 0.22), 0.045, name='lantern')
            self.eyes.setdefault('lanterns', []).append(c)
        return m, b

    def build(self):
        jobs, seen = [], {}
        for j, *_ in self.want:
            k = repr(j)
            if k not in seen:
                seen[k] = len(jobs)
                jobs.append(j)
        made = S.cooked(jobs)
        self.made = []
        cache = {}
        for j, m, n in self.want:
            i = seen[repr(j)]
            mw = S.TO_Z @ Matrix([list(r) for r in m]) @ S.TO_Z.inverted()
            objs = []
            for p_i, p in enumerate(made[i]):
                if (i, p_i) in cache:
                    o = bpy.data.objects.new(n, cache[i, p_i].data)
                    bpy.context.scene.collection.objects.link(o)
                    o.matrix_world = mw @ S.TO_Z @ Matrix([list(r) for r in p['m']]) @ S.TO_Z.inverted()
                else:
                    o = cache[i, p_i] = S.add_mesh(p, f'{n}-{p_i}', None, mw)
                objs.append(o)
            self.made.append((n, m, made[i], objs))
        self.want = []

    def objs(self, *names):
        return [o for n, _, _, l in self.made if n in names for o in l]

    # Greenery.
    def kind(self, name, make, n):
        if name not in self.lib:
            c = bpy.data.collections.new(name)
            for i in range(n):
                parts = make(i)
                me = _joined(parts, f'{name}-{i:02d}')
                c.objects.link(me)
            self.lib[name] = c
        return self.lib[name]

    def moss(self, which, tufts=30000, tuft=0.13, strands=0, long=(0.5, 1.6), seed=0, below=0.62):
        """Dresses every mossy surface of the named things."""
        for n, m, parts, objs in self.made:
            if n != which:
                continue
            for p in parts:
                if 'moss' not in p['a'] or p['mat'].startswith('stone:4f') or p['mat'].startswith('stone:a3'):
                    continue
                w = np.clip((p['a']['moss'] - 0.42) * 2.2, 0, 1)
                if w.max() <= 0:
                    continue
                pos, nor, _ = PL.points_on(p, m @ p['m'], tufts, w, seed)
                rng = np.random.default_rng(seed + 1)
                up = nor * 0.75 + np.array([0, 1, 0]) * np.where(nor[:, 1:2] > 0.45, 0.6, -0.85) + rng.normal(size=nor.shape) * 0.22
                s = tuft * (0.45 + 0.75 * rng.random(tufts) ** 1.5) * (1 + 0.5 * noise(pos.astype(F32), 1.4, 9))
                self.mossy = getattr(self, 'mossy', {})
                self.mossy.setdefault(which, []).append(S.scatter(self.kind('tuft', PL.tuft, 6), pos - nor * tuft * 0.12, PL.frames(up, rng.random(tufts) * 6.28), np.column_stack([s, s * np.where(nor[:, 1] > 0.45, 0.75, 1.25), s]), rng.integers(0, 6, tufts)))
                if strands:
                    # Hanging moss starts where moss meets a drop.
                    pos, nor, _ = PL.points_on(p, m @ p['m'], strands * 60, w, seed + 5)
                    ok = (nor[:, 1] > 0.12) & (nor[:, 1] < below)
                    pos, nor = pos[ok][:strands], nor[ok][:strands]
                    k = len(pos)
                    out = nor * np.array([1, 0, 1])
                    pos = pos + out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-6) * 0.05
                    l = long[0] + (long[1] - long[0]) * rng.random(k) ** 2
                    down = np.tile([0.0, 1.0, 0.0], (k, 1)) + rng.normal(size=(k, 3)) * 0.03
                    S.scatter(self.kind('strand', lambda i: PL.strand(i, 1.0, 1.5), 6), pos, PL.frames(down, rng.random(k) * 6.28), np.column_stack([l ** 0.5, l, l ** 0.5]), rng.integers(0, 6, k))

    def plant(self, kind, x, z, yaw=0.0, k=1.0, y=None, pitch=0.0, roll=0.0, pick=0):
        make = {'bush': (lambda i: PL.bush(i), 4), 'banana': (lambda i: PL.bush(i + 20, 8, 'leafy:3f6030', 5, 1.25, 0.3, 1.2), 3), 'fern': (PL.fern, 3), 'grass': (PL.grass, 5), 'heliconia': (PL.heliconia, 1),
                'palm': (lambda i: PL.palm(i, 5.2 + i, 0.9 + i * 0.4), 3), 'jungle': (PL.jungle_tree, 3), 'leaf': (PL.monstera, 3)}[kind]
        y = float(height(x, z)) if y is None else y
        self.spots = getattr(self, 'spots', {})
        self.spots.setdefault(kind, (make, []))[1].append(((x, y, z), turn(pitch, yaw, roll)[:3, :3], k, pick))

    def grow(self):
        for kind, (make, l) in getattr(self, 'spots', {}).items():
            S.scatter(self.kind(kind, *make), np.array([a for a, *_ in l]), np.array([b for _, b, *_ in l]), np.array([c for *_, c, _ in l]), [d % make[1] for *_, d in l], kind)
        self.spots = {}

    def vines(self, spots, fat=1.4, seed=0):
        """spots: (x, y, z, length)."""
        rng = np.random.default_rng(seed)
        a = np.array(spots, float)
        n = len(a)
        S.scatter(self.kind('vine', lambda i: PL.strand(i + 30, 2.0, 1.5), 5), a[:, :3], PL.frames(np.tile([0.0, 1.0, 0.0], (n, 1)) + rng.normal(size=(n, 3)) * 0.025, rng.random(n) * 6.28), np.column_stack([np.full(n, fat), a[:, 3] / 2, np.full(n, fat)]), rng.integers(0, 5, n))

    def ground(self, x0, x1, z0, z1, step=0.06, dip=None, mat='ground'):
        nx, nz = int((x1 - x0) / step), int((z1 - z0) / step)
        X, Z = np.meshgrid(np.linspace(x0, x1, nx), np.linspace(z0, z1, nz))
        Y = height(X, Z)
        q = np.column_stack([X.ravel(), np.zeros(X.size, F32), Z.ravel()]).astype(F32)
        from sdf import cells
        c = np.concatenate([np.stack(cells(q[i:i + 100000], 1.25, 7), 1) for i in range(0, len(q), 100000)])
        slab = 0.045 * smooth(0.03, 0.22, c[:, 1] - c[:, 0]) * smooth(0.0, 0.35, noise(q, 0.33, 12) + 0.12)
        Y = Y + slab.reshape(X.shape) + 0.012 * noise(q, 6, 8).reshape(X.shape)
        if dip is not None:
            Y = Y + dip(X, Z)
        g = np.arange(X.size).reshape(X.shape)
        f = np.stack([g[:-1, :-1], g[1:, :-1], g[1:, 1:], g[:-1, 1:]], -1).reshape(-1, 4)
        return S.add_mesh({'v': np.stack([X, Y, Z], -1).reshape(-1, 3), 'f': f, 'mat': mat}, 'ground')

    def water(self, y=-0.3, size_=400, z=0):
        s = size_
        return S.add_mesh({'v': [(-s, y, z - s), (s, y, z - s), (s, y, z + s), (-s, y, z + s)], 'f': [[3, 2, 1, 0]], 'mat': 'water'}, 'water')

    def moon(self, cam_pos, direction, deg=2.3, strength=3.0, dist=300):
        d = np.array(direction, float)
        d /= np.linalg.norm(d)
        p = np.array(cam_pos) + d * dist
        r = math.tan(math.radians(deg)) * dist
        a = np.linspace(0, 2 * np.pi, 97)[:-1]
        x = np.cross((0, 1, 0), d)
        x /= np.linalg.norm(x)
        y = np.cross(d, x)
        rings = [p + (x * np.cos(t) + y * np.sin(t)) * r * q for q in (0.002, 0.5, 1.0) for t in a]
        n = 96
        f = [[j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i] for j in range(2) for i in range(n)]
        me = S.add_mesh({'v': (np.array(rings) - p) / r, 'f': f, 'mat': f'moon::{strength}'}, 'moon', None, None)
        me.matrix_world = Matrix.Translation(S.P(*p)) @ Matrix.Scale(r, 4)
        for k in ('visible_diffuse', 'visible_volume_scatter', 'visible_shadow'):
            setattr(me, k, False)
        return me


def _joined(parts, name):
    """One object with several materials, for scattering."""
    v, f, mats, idx, n = [], [], [], [], 0
    keys = set().union(*[p['a'].keys() for p in parts])
    for i, p in enumerate(parts):
        v.append(p['v'])
        f.append(p['f'] + n)
        n += len(p['v'])
        mats.append(p['mat'])
        idx.append(np.full(len(p['f']), i, np.int32))
    d = {'v': np.concatenate(v), 'f': np.concatenate(f), 'mat': mats[0], 'a': {k: np.concatenate([p['a'].get(k, np.zeros(len(p['v']), F32)) for p in parts]) for k in keys}}
    o = S.add_mesh(d, name)
    for c in list(o.users_collection):
        c.objects.unlink(o)
    for m in mats[1:]:
        o.data.materials.append(S.material(m))
    o.data.polygons.foreach_set('material_index', np.concatenate(idx))
    o.data.update()
    return o


# --- Poses ---------------------------------------------------------------------------------------------

UP_LAMP = {'at': (-0.43, 1.08, 0.27), 'kind': 'fist', 'along': (-0.35, 0.1, 0.9), 'grip': (0.9, 0.0, 0.35), 'pole': (-0.8, -0.8, 0), 'r': 0.068}
LOW_LAMP = {'at': (-0.37, 0.62, 0.16), 'kind': 'fist', 'along': (-0.2, -0.75, 0.4), 'grip': (0.35, 0.1, 0.95), 'r': 0.066}
REST_L = {'at': (0.36, 0.57, 0.06), 'r': 0.066}
STEP = [(-0.11, 0, 0.13, -0.15), (0.11, 0, -0.1, 0.25)]


def bulk(i=0):
    return {'hands': [{'at': (-0.55, 0.6, 0.16), 'along': (-0.1, -0.9, 0.25), 'grip': (0.25, 0.1, 1), 'kind': 'shut'}, {'at': (0.56, 0.62, 0.2), 'along': (0.1, -0.85, 0.35), 'grip': (0.35, 0.05, 1)}], 'lean': 0.24, 'head': (-0.06, -0.12, 0.05), 'feet': [(-0.19, 0, 0.1, -0.3), (0.19, 0, -0.06, 0.3)]}


# --- Scenes -----------------------------------------------------------------------------------------------

def menu(q):
    s = Set()
    cam_pos = (-0.3, 1.3, 12.2)
    # The totem and those it will eat.
    T = M(3.55, -0.1, -2.6, -0.3, 1.0, 0.1)
    s.thing('totem', T)
    s.person('camper', {'hands': [UP_LAMP, {**REST_L, 'at': (0.33, 0.6, 0.13), 'kind': 'shut'}], 'feet': STEP, 'lean': 0.05, 'head': (-0.06, -0.12, 0.06), 'twist': -0.12}, 1.55, 6.35, -0.12, 1.02, lantern=0, power=60)
    s.person('grandma', {'hands': [{**LOW_LAMP, 'at': (-0.36, 0.72, 0.24), 'along': (-0.2, -0.3, 0.8), 'grip': (0.9, 0, 0.3)}, {'at': (0.2, 0.86, 0.26), 'kind': 'shut', 'along': (-0.5, 0.6, 0.4), 'grip': (0, 0.7, 0.6), 'pole': (1, -0.8, 0)}], 'feet': [(-0.1, 0, 0.02, -0.2), (0.1, 0, 0.06, 0.1)], 'head': (-0.13, -0.45, -0.08), 'lean': -0.04}, 0.52, 5.4, 0.05, 0.96, lantern=0, power=40)
    s.person('tiny', {'hands': [{**LOW_LAMP, 'at': (-0.35, 0.68, 0.2)}, {**REST_L, 'at': (0.3, 0.75, 0.2), 'along': (-0.3, 0.2, 0.7)}], 'feet': [(-0.11, 0, -0.04, -0.2), (0.11, 0, 0.08, 0.2)], 'head': (-0.16, -0.18, -0.06), 'lean': -0.03}, 2.75, 5.5, -0.24, 0.98, lantern=0, power=40)
    # The fisherman, already closer than they know.
    fm, fb = s.person('fisherman', {**bulk(), 'hands': [bulk()['hands'][0], {'at': (0.62, 0.94, 0.42), 'along': (0.3, 0.25, 0.8), 'grip': (0.15, 0.97, 0.0), 'pole': (1, -0.8, -0.2)}], 'head': (0.02, 0.22, 0.05), 'hook': 0.85}, -1.8, -1.0, 0.24, 2.35)
    s.thing('torch', M(7.0, float(height(7.0, 0.4)), 0.4, 1.0, 1.35), seed=2)
    for i, (x, z, k, yaw) in enumerate(((5.0, 4.6, 1.3, 0.4), (4.2, 5.4, 0.5, 2.0), (-2.6, 3.2, 1.0, 1.0), (-3.2, 2.7, 0.6, 2.4), (0.4, 1.6, 0.6, 3.0), (6.4, 2.8, 1.7, 5.0), (-5.5, 6.0, 1.2, 0.7), (-6.4, -1.5, 2.2, 1.7), (-4.2, -3.2, 1.3, 4.0))):
        s.thing('rock', M(x, float(height(x, z)) + 0.12 * k, z, yaw, k), seed=i % 4)
    s.thing('bough', M(2.15, 3.02, 8.6, 0.2, 0.55, 0, -0.2), seed=1)
    s.thing('tree', M(-9.5, -0.3, -4.5, 0.5, 1.25), seed=2)
    s.thing('tree', M(9.0, -0.2, -5.5, 1.5, 1.4), seed=3)
    s.thing('boat', M(-4.4, -0.22, -5.2, 1.05, 1.2, 0, 0.05))
    s.build()
    shore = lambda X, Z: -1.5 * smooth(-1.6, -4.4, Z + 0.45 * np.minimum(X, 2.5) + 0.8 * noise(np.column_stack([X.ravel(), X.ravel() * 0, Z.ravel()]).astype(F32), 0.4, 3).reshape(X.shape)) * smooth(1.8, -0.5, X)
    s.ground(-16, 14, -14, 15.5, 0.055 if q > 1 else 0.09, shore)
    s.water(-0.34)
    s.moss('totem', 120000 if q > 1 else 60000, 0.17, 170, (0.4, 1.5), 1)
    s.moss('rock', 5000, 0.075, 0)
    s.moss('tree', 14000, 0.13, 26, (0.4, 1.4), 3)
    s.moss('bough', 9000, 0.085, 0, (0.4, 1.3), 4)
    rng = np.random.default_rng(8)
    # Jungle at the back and along the right.
    for i in range(26):
        x, z = -34 + i * 2.7 + rng.normal() * 0.8, -19 - 9 * rng.random() - 5 * abs(math.sin(i))
        if -7 < x < 1.0:
            z -= 13
        s.plant('jungle', x, z, rng.random() * 6, 0.85 + 0.6 * rng.random(), -0.5, pick=i)
    for x, z, k, yaw, p in ((-11.5, -9, 1.25, 0.2, 0), (-8.8, -12, 1.1, 2.8, 1), (-15, -8, 1.4, 0.8, 2), (8.2, -4.2, 1.35, 2.7, 1), (0.9, -7.5, 1.35, 2.9, 0), (10.5, -1.0, 1.2, 3.6, 2)):
        s.plant('palm', x, z, yaw, k, -0.3, pick=p)
    for x, z, k, p in ((0.3, -2.4, 1.3, 0), (6.9, -1.4, 1.6, 1), (7.4, 1.6, 1.4, 2), (5.9, 4.2, 0.9, 3), (-6.8, 1.0, 1.4, 1), (-8.0, 3.4, 1.5, 0), (-5.9, -1.0, 1.1, 2), (8.4, 0.2, 1.6, 0), (0.95, -0.7, 0.8, 3)):
        s.plant('bush', x, z, rng.random() * 6, k, pick=p)
    for x, z, k, p in ((7.7, -2.8, 1.7, 0), (-9.0, 0.5, 1.8, 1), (0.1, -4.6, 1.5, 2), (9.0, 2.2, 1.4, 1)):
        s.plant('banana', x, z, rng.random() * 6, k, pick=p)
    for x, z, k in ((4.9, 5.2, 0.7), (5.6, 5.5, 0.8), (-3.0, 3.6, 0.8), (-2.2, 2.6, 0.6), (0.0, 0.6, 0.7), (6.2, 0.9, 1.0), (-4.7, 5.0, 0.9), (1.0, 0.7, 0.65)):
        s.plant('fern', x, z, rng.random() * 6, k, pick=int(rng.integers(3)))
    for x, z, k in ((5.65, 3.4, 0.85), (6.1, 3.2, 0.75), (-8.6, -0.4, 1.1)):
        s.plant('heliconia', x, z, rng.random() * 6, k)
    n = 0
    while n < 420:
        x, z = rng.uniform(-10, 9), rng.uniform(-3, 10)
        if noise(np.array([[x, 0, z]], F32), 0.5, 2)[0] < 0.05 + 0.25 * math.exp(-((x - 1.6) / 1.6) ** 2 - ((z - 6) / 2) ** 2):
            continue
        n += 1
        s.plant('grass', x, z, 0, 0.35 + 0.45 * rng.random(), pick=n)
    # Close leaves and a branch, out of focus, to look past.
    first = set(bpy.data.objects)
    Bf = M(2.15, 3.02, 8.6, 0.2, 0.55, 0, -0.2)
    s.vines([(*go(Bf, (x, 0.02, 0.0)), 0.35 + 0.75 * rng.random() ** 1.5) for x in np.linspace(-2.6, 2.6, 20)], 0.6, 2)
    s.grow()
    first |= set(bpy.data.objects) - {o for o in bpy.data.objects if o.name.startswith('scatter')}
    for x, y, z, yaw, k, roll, p in ((-2.5, 0.2, 9.3, 1.0, 0.95, 0.2, 0), (-2.75, 0.45, 9.0, 0.6, 1.0, -0.1, 1), (-2.1, -0.02, 9.7, 1.3, 0.75, 0.3, 2), (1.95, 0.1, 9.7, -1.0, 0.8, -0.2, 1), (2.15, 0.35, 9.4, -0.6, 0.9, 0.1, 0)):
        s.plant('leaf', x, z, yaw, k, y, -0.75, roll, p)
    s.grow()
    near = [o for o in bpy.data.objects if o not in first and o.type == 'MESH'] + s.objs('bough') + s.mossy['bough']
    near = [o for o in near if o.name in bpy.context.scene.collection.objects]
    s.grow()
    # Night, a moon behind mist, and small warm lights.
    aim_ = lambda ax, ay: (math.sin(math.radians(ax)), math.tan(math.radians(ay)), -math.cos(math.radians(ax)))
    md = aim_(-3.0, 20.0)
    S.sky(moon_dir=md, glow=1.5, strength=0.42)
    s.moon(cam_pos, md, 1.6, 1.8)
    S.light('SUN', (-9, 17, -22), 2.4, (0.55, 0.72, 1.0), 0.02, (0, 0, 0), 'moon')
    S.light('AREA', (-6.5, 5.5, 11), 330, (0.42, 0.58, 1.0), 4, (3.4, 4, 0), 'fill')
    S.light('AREA', (9.5, 9.5, -3.5), 900, (0.5, 0.7, 1.0), 2.5, (3.6, 5.0, -2), 'edge')
    S.light('SPOT', (1.0, 1.0, 4.0), 330, (1.0, 0.62, 0.36), 0.35, (3.2, 3.4, -1), 'glow', spot_size=1.2, spot_blend=1.0)
    S.light('SPOT', (-2.4, 7.0, 4.2), 900, (0.72, 0.85, 1.0), 0.4, (3.5, 3.6, -1), 'rake', spot_size=0.75, spot_blend=0.8)
    S.light('SPOT', (-0.3, 2.2, 9.9), 330, (1.0, 0.76, 0.55), 0.35, (1.65, 0.85, 6), 'faces', spot_size=0.85, spot_blend=0.9)
    S.light('SPOT', (-6.0, 6.5, -4.5), 7000, (0.6, 0.78, 1.0), 0.5, (-1.7, 2.6, -1.0), 'killer', spot_size=0.5, spot_blend=0.8)
    for p, w in (((7.04, 2.75, 0.4), 170),):
        S.light('POINT', (p[0], p[1] + float(height(p[0], p[2])), p[2]), w, (1.0, 0.45, 0.14), 0.12, name='torch')
    for e in (-1, 1):
        S.light('POINT', go(T, (e * 1.0, 4.52, 2.0)), 12, (0.5, 1.0, 0.25), 0.25, name='eye')
    S.air(0.0085, (0.62, 0.78, 1.0), (-60, -1, -50), (40, 22, 11.3), 0.085, 0.6, 0.45, 0.8)
    wide = S.camera(cam_pos, (-0.05, 2.74, 0), 28.5, (1.4, 1.2, 6.2), 2.2)
    tall = S.camera((0.7, 1.45, 14.2), (1.55, 1.95, 0), 26.5, (1.4, 1.2, 6.2), 2.4, (0, -0.225), name='tall')
    marks = {'eyes': [go(T, (e * 1.0, 4.52, 1.5)) for e in (-1, 1)], 'lantern': s.eyes['lanterns'][0], 'killer': [go(fm @ fb.H, (e * 0.062, 0, 0.17)) for e in (-1, 1)]}
    return {'wide': wide, 'tall': tall}, marks, {'bloom': 0.42, 'vignette': 0.45, 'gain': 1.12, 'hide': {'tall': near}, 'wide': {'shade': lambda x, y: 0.6 + 0.4 * smooth(0.12, 0.45, x)}, 'tall': {'shade': lambda x, y: 1 - 0.68 * smooth(0.42, 0.75, y), 'vignette': 0.1}}



def _night(moon, cam_pos, glow=1.3, sky=0.5, sun=2.4, sun_from=None, deg=2.0):
    """The shared night: sky, moon and moonlight from behind."""
    ax, ay = moon
    d = (math.sin(math.radians(ax)), math.tan(math.radians(ay)), -math.cos(math.radians(ax)))
    S.sky(moon_dir=d, glow=glow, strength=sky)
    if deg:
        Set.moon(None, cam_pos, d, deg, 2.2)
    f = sun_from or (d[0] * 20, 15, d[2] * 20)
    S.light('SUN', f, sun, (0.55, 0.72, 1.0), 0.03, (0, 0, 0), 'moon')


def _far(s, rng, z=-22, x0=-30, x1=30, gap=None):
    n = int((x1 - x0) / 2.6)
    for i in range(n):
        x = x0 + i * 2.6 + rng.normal() * 0.7
        if gap and gap[0] < x < gap[1]:
            continue
        s.plant('jungle', x, z - 7 * rng.random(), rng.random() * 6, 0.8 + 0.5 * rng.random(), -0.5, pick=i)


RUN = {'hip': (0, 0.05, 0), 'lean': 0.3, 'twist': 0.22, 'hips': -0.12, 'head': (-0.24, -0.16, 0.05),
       'feet': [(-0.1, 0.17, 0.33, 0.0, -0.45), (0.1, 0.27, -0.42, 0.05, 1.05)]}


def survivor(q):
    """Running down the pier for the boat, something behind them."""
    s = Set()
    cam = (-0.55, 0.78, 3.55)
    s.thing('pier', M(0, 0, -14.4), n=37, wide=1.35)
    s.person('camper', {**RUN, 'hands': [{**UP_LAMP, 'at': (-0.42, 0.98, 0.42)}, {'at': (0.33, 0.78, -0.2), 'kind': 'shut', 'along': (0.1, -0.2, 0.9), 'grip': (-0.7, 0.7, 0), 'pole': (1, 0, -1), 'r': 0.066}]}, 0.24, 0.2, -0.14, 1.0, 0.0, lantern=0, power=42)
    s.person('grandma', {**RUN, 'twist': -0.2, 'head': (-0.42, 0.05, -0.1), 'feet': [(-0.1, 0.25, -0.4, 0.0, 1.0), (0.1, 0.12, 0.34, 0.05, -0.4)],
                         'hands': [{'at': (-0.38, 0.95, 0.28), 'kind': 'relax', 'along': (-0.3, 0.8, 0.3), 'pole': (-1, -0.8, 0)}, {'at': (0.40, 0.98, 0.2), 'kind': 'relax', 'along': (0.3, 0.8, 0.2), 'pole': (1, -0.8, 0)}]}, -1.0, -1.4, 0.08, 0.95, 0.0)
    s.person('beanie', {**RUN, 'head': (-0.34, 0.12, 0.0), 'hands': [{**LOW_LAMP, 'at': (-0.42, 0.72, 0.25)}, {'at': (0.36, 0.8, 0.16), 'kind': 'shut', 'along': (-0.1, 0.5, 0.8)}]}, 1.3, -1.0, -0.2, 1.0, 0.0, lantern=0, power=34)
    fm, fb = s.person('fisherman', {**bulk(), 'hands': [bulk()['hands'][0], {'at': (0.5, 1.1, 0.45), 'along': (0.2, 0.3, 0.8), 'grip': (0.1, 0.97, 0.0), 'pole': (1, -0.8, -0.2)}], 'hook': 0.5, 'head': (0.02, 0.08, 0)}, -0.8, -6.4, 0.0, 2.05, 0.0)
    s.thing('boat', M(-2.35, -0.5, 0.9, 2.95, 1.2, 0, 0.04))
    s.thing('barrel', M(-1.05, 0.02, -7.6, 0.4, 0.95))
    s.thing('crate', M(-1.1, 0.02, -5.6, 0.3, 0.8))
    s.thing('torch', M(-1.45, 0.0, -3.4, 0.3, 1.0), seed=1)
    s.thing('torch', M(1.5, 0.0, -8.8, 1.3, 1.0), seed=2)
    s.build()
    s.water(-0.62)
    rng = np.random.default_rng(3)
    s.ground(-24, 24, -40, -13.5, 0.2, lambda X, Z: -0.25 - 1.4 * smooth(-18, -13.5, Z))
    _far(s, rng, -23, gap=(-9.5, -4.5))
    for x, z, k, yaw, p in ((-3.6, -17, 1.3, 0.3, 0), (5.5, -16.5, 1.4, 2.6, 1), (-11, -18, 1.2, 0.8, 2), (10, -18, 1.3, 2.2, 0)):
        s.plant('palm', x, z, yaw, k, -0.4, pick=p)
    s.grow()
    _night((-15.5, 14.5), cam, 1.6, 0.42, 3.2, (-14, 13, -20), 1.7)
    S.light('SPOT', (-1.6, 1.7, 3.1), 190, (1.0, 0.76, 0.55), 0.3, (0.35, 1.0, -0.6), 'faces', spot_size=1.25, spot_blend=0.9)
    S.light('SPOT', (3.4, 1.9, 2.6), 170, (1.0, 0.72, 0.48), 0.3, (1.3, 1.0, -1.0), 'beard', spot_size=0.55, spot_blend=0.9)
    S.light('SPOT', (-3.5, 5.0, -10.5), 1400, (0.6, 0.78, 1.0), 0.5, (-0.7, 2.4, -6.4), 'killer', spot_size=0.6, spot_blend=0.8)
    for p in ((-1.42, 1.85, -3.4), (1.53, 1.85, -8.8)):
        S.light('POINT', p, 130, (1.0, 0.45, 0.14), 0.1, name='torch')
    S.light('AREA', (-3.5, 3.5, 5), 60, (0.45, 0.6, 1.0), 4, (0.3, 0.9, 0), 'fill')
    S.air(0.012, (0.62, 0.78, 1.0), (-50, -1, -50), (50, 20, 3.2), 0.035, 0.7, 0.45, 0.6)
    face = (0.22, 1.22, 0.5)
    # A phone is too narrow for three: there it is one runner and him.
    alone = s.objs('grandma', 'beanie') + [l for n, _, _, l in s.made if n == 'lantern'][1]
    return {'wide': S.camera(cam, (-0.06, 0.98, 0), 31, face, 2.0), 'tall': S.camera((-0.4, 0.85, 4.5), (0.08, 0.80, 0), 42, face, 2.0, name='tall')}, {'killer': [go(fm @ fb.H, (e * 0.062, 0, 0.17)) for e in (-1, 1)]}, {'bloom': 0.4, 'vignette': 0.5, 'gain': 1.3, 'hide': {'tall': alone}}


def traitor(q):
    """Friends at the fire. The one nearest us hides the boat's propeller behind their back."""
    s = Set()
    cam = (-0.35, 1.05, 3.7)
    # Seen from behind, looking back over a shoulder.
    body = {'twist': 0.62, 'head': (-0.1, 1.5, -0.05), 'lean': 0.03, 'feet': [(-0.12, 0, 0, -0.2), (0.12, 0, 0.02, 0.25)],
            'hands': [{'at': (-0.1, 0.66, -0.29), 'kind': 'fist', 'along': (0.75, -0.35, -0.1), 'grip': (0, 0.75, -0.66), 'pole': (-1.0, 0.1, -0.35), 'r': 0.07}, {'at': (0.4, 0.6, 0.14), 'kind': 'shut', 'along': (0.1, -0.85, 0.4), 'grip': (-0.3, 0.2, 0.9), 'r': 0.068}]}
    dm, db = s.person('dad', body, 0.42, 1.05, np.pi + 0.72, 1.05)
    G = dm @ db.arms[0]['M'] @ at(0, -0.85 * 0.07, 0)
    s.thing('propeller', G @ at(0, 0, 0.03) @ turn(0.2, np.pi, 0.5) @ size(0.95))
    fy = float(height(-1.1, -2.6))
    sit = lambda t: {'hip': (0, -0.2, 0), 'lean': 0.12, 'head': t, 'feet': [(-0.16, 0, 0.32, -0.2), (0.16, 0, 0.3, 0.2)]}
    s.person('camper', {**sit((-0.02, 0.1, 0.05)), 'hands': [{'at': (-0.22, 0.66, 0.42), 'along': (0.1, 0.2, 0.9)}, {'at': (0.22, 0.66, 0.42), 'along': (-0.1, 0.2, 0.9)}]}, -2.45, -3.6, 0.75, 1.0)
    s.person('grandma', {**sit((0.02, 0.0, -0.05)), 'hands': [{'at': (-0.2, 0.68, 0.42), 'along': (0.1, 0.2, 0.9)}, {'at': (0.2, 0.68, 0.42), 'along': (-0.1, 0.2, 0.9)}]}, -0.72, -4.45, -0.05, 1.0)
    s.person('beanie', {**sit((0.05, -0.1, 0.05)), 'hands': [{'at': (-0.24, 0.62, 0.4), 'along': (0.1, 0, 0.9)}, {'at': (0.24, 0.62, 0.4), 'along': (-0.1, 0, 0.9)}]}, 0.32, -3.55, -0.8, 1.0)
    s.thing('campfire', M(-1.35, fy, -2.75, 0, 0.92))
    s.thing('tree', M(4.4, -0.3, -4.5, 0.6, 0.95), seed=2)
    s.thing('tree', M(-6.2, -0.3, -6.5, 0.6, 1.1), seed=3)
    s.thing('log', M(-2.45, float(height(-2.45, -3.75)) + 0.0, -3.75, 0.75 + np.pi / 2, 1))
    s.thing('log', M(-1.05, float(height(-1.05, -4.55)), -4.55, 0.0 + np.pi / 2, 1))
    s.thing('log', M(0.32, float(height(0.32, -3.9)), -3.9, -0.72 + np.pi / 2, 1))
    for x, z, k in ((1.9, -1.0, 0.6), (2.6, -2.2, 1.0), (-4.0, -2.2, 1.2), (-3.2, 0.2, 0.7)):
        s.thing('rock', M(x, float(height(x, z)) + 0.1 * k, z, x * 3, k), seed=int(abs(x)) % 4)
    s.build()
    s.moss('tree', 16000, 0.11, 30, (0.4, 1.4), 3)
    s.moss('rock', 5000, 0.07)
    s.ground(-13, 12, -14, 4.2, 0.06 if q > 1 else 0.1)
    rng = np.random.default_rng(5)
    _far(s, rng, -15)
    for x, z, k, p in ((3.0, -3.2, 1.3, 0), (2.9, -0.6, 0.85, 1), (-5.0, -4.4, 1.5, 2), (-4.6, -0.8, 1.2, 3), (1.6, -6.2, 1.4, 1), (-3.4, -7.0, 1.6, 0), (5.2, -2.0, 1.5, 2)):
        s.plant('bush', x, z, rng.random() * 6, k, pick=p)
    for x, z, k in ((2.2, -0.2, 0.7), (-3.4, -1.3, 0.9), (1.7, -4.6, 0.8), (-2.6, 1.3, 0.6)):
        s.plant('fern', x, z, rng.random() * 6, k)
    for x, z, k, p in ((-2.6, -8.0, 1.2, 0), (3.8, -8.0, 1.3, 1)):
        s.plant('palm', x, z, rng.random() * 6, k, pick=p)
    for i in range(170):
        s.plant('grass', rng.uniform(-6, 5), rng.uniform(-7, 2.5), 0, 0.3 + 0.35 * rng.random(), pick=i)
    s.grow()
    _night((-24, 21), cam, 1.0, 0.4, 1.5, (9, 10, -7), 0)
    S.light('POINT', (-1.35, fy + 0.62, -2.75), 200, (1.0, 0.46, 0.14), 0.18, name='fire')
    S.light('AREA', (-2.4, 2.2, 4.4), 125, (1.0, 0.86, 0.78), 1.6, (0.4, 1.1, 1.0), 'fill')
    S.light('AREA', (3.2, 2.6, 1.2), 50, (0.6, 0.72, 1.0), 1.2, (0.4, 1.1, 1.0), 'edge')
    S.air(0.016, (0.66, 0.76, 1.0), (-40, -1, -40), (40, 18, 3.3), 0.03, 0.7, 0.4, 0.6)
    face = go(dm @ db.H, (0, 0, 0.2))
    return {'wide': S.camera(cam, (-0.12, 0.98, 0), 36, face, 2.2), 'tall': S.camera((0.1, 1.05, 4.6), (0.36, 0.72, 0), 45, face, 2.4, name='tall')}, {}, {'bloom': 0.4, 'vignette': 0.5, 'gain': 1.3}


def fisherman(q):
    """From the ground, close. A dropped lantern lights the hook."""
    s = Set()
    cam = (-0.75, 0.62, 4.6)
    pose = {'lean': 0.3, 'twist': -0.12, 'head': (0.1, -0.02, 0.06), 'feet': [(-0.2, 0, -0.08, -0.3), (0.2, 0, 0.2, 0.2)],
            'hands': [{'at': (-0.62, 0.66, 0.3), 'along': (-0.05, -0.9, 0.3), 'grip': (0.3, 0.1, 1), 'kind': 'shut'}, {'at': (0.56, 0.93, 0.5), 'along': (0.3, 0.3, 0.8), 'grip': (0.12, 0.97, 0.0), 'pole': (1, -0.8, -0.2)}], 'hook': 0.5}
    fm, fb = s.person('fisherman', pose, 0.35, 0.2, -0.16, 1.62)
    L = M(-0.62, float(height(-0.62, 2.35)) + 0.1, 2.35, 0.5, 1.15, 0, 1.45)
    s.thing('lantern', L)
    s.thing('boat', M(3.4, 0.3, -3.0, 0.7, 1.35, 0, 0.5))
    s.thing('barrel', M(-2.5, float(height(-2.5, -1.6)), -1.6, 0.4, 1.15))
    s.thing('barrel', M(-3.2, float(height(-3.2, -2.3)), -2.3, 0.9, 1.15))
    s.thing('crate', M(-3.9, float(height(-3.9, -1.2)), -1.2, 0.5, 1.0))
    s.thing('torch', M(-4.6, float(height(-4.6, -5.0)), -5.0, 0.3, 1.3), seed=1)
    for x, z, k in ((1.9, 1.5, 0.45), (-2.0, 1.2, 0.4), (4.6, -1.2, 1.3), (-5.4, -3.4, 1.5)):
        s.thing('rock', M(x, float(height(x, z)) + 0.1 * k, z, x * 3, k), seed=int(abs(x)) % 4)
    s.build()
    s.moss('rock', 5000, 0.07)
    s.ground(-13, 12, -9, 5.2, 0.05 if q > 1 else 0.09, lambda X, Z: -1.0 * smooth(-4.5, -8.5, Z))
    s.water(-0.45)
    rng = np.random.default_rng(11)
    _far(s, rng, -30, -46, 46)
    for x, z, k, p in ((6.5, -5.5, 1.3, 0), (-8.0, -7.0, 1.3, 1)):
        s.plant('palm', x, z, rng.random() * 6, k, -0.4, pick=p)
    for i in range(130):
        x = rng.uniform(-6, 6)
        s.plant('grass', x, rng.uniform(-4, 3.2), 0, 0.3 + 0.4 * rng.random(), pick=i)
    s.grow()
    c = go(L, (0, -0.232, 0))
    S.light('POINT', c, 420, (1.0, 0.5, 0.17), 0.05, name='lantern')
    S.light('SPOT', (-0.7, 0.6, 4.3), 260, (1.0, 0.56, 0.24), 0.3, (1.2, 2.2, 0.4), 'hook', spot_size=0.75, spot_blend=0.9)
    _night((-14, 23), cam, 1.4, 0.15, 2.5, (-9, 10, -12), 2.4)
    S.light('POINT', (-4.56, 2.7, -5.0), 260, (1.0, 0.45, 0.14), 0.1, name='torch')
    S.light('AREA', (-4, 3.4, 5), 70, (0.42, 0.58, 1.0), 3, (0.3, 1.6, 0), 'fill')
    S.light('AREA', (3.6, 4.0, -1.8), 260, (0.5, 0.68, 1.0), 1.5, (0.4, 1.8, 0.2), 'edge')
    S.air(0.014, (0.62, 0.78, 1.0), (-50, -1, -60), (50, 20, 4.2), 0.04, 0.6, 0.45, 0.7)
    face = go(fm @ fb.H, (0, 0, 0.1))
    return {'wide': S.camera(cam, (0.1, 1.82, 0), 35.5, face, 2.0), 'tall': S.camera((-0.25, 0.7, 5.2), (0.52, 1.2, 0), 35.5, face, 2.2, name='tall')}, {'killer': [go(fm @ fb.H, (e * 0.062, 0, 0.17)) for e in (-1, 1)]}, {'bloom': 0.4, 'vignette': 0.5}


def clown(q):
    """In front of the big top, under bulbs."""
    s = Set()
    cam = (-0.8, 0.66, 4.5)
    pose = {'lean': 0.12, 'twist': 0.05, 'head': (0.08, -0.12, 0.16), 'feet': [(-0.2, 0, 0.05, -0.35), (0.2, 0, 0.0, 0.35)],
            'hands': [{'at': (-0.33, 0.80, 0.34), 'along': (0.75, 0.35, 0.35), 'grip': (-0.8, 0.45, 0.1), 'pole': (-1, -0.6, -0.1)}, {'at': (0.36, 0.66, 0.32), 'along': (-0.3, -0.7, 0.35), 'grip': (-0.8, 0.45, 0.1), 'pole': (1, -0.2, -0.4)}]}
    b = people.Brute(pose, 0.125, (0.25, 1.04), 0.25, 0.25)
    H = M(0.35, float(height(0.35, 0.1)), 0.1, -0.12, 1.66)
    s.thing('clown', H, 'people', pose=pose)
    s.thing('barrel', M(2.9, float(height(2.9, -1.4)), -1.4, 0.4, 1.1))
    s.thing('crate', M(-3.6, float(height(-3.6, -2.2)), -2.2, 0.5, 1.1))
    s.thing('ball', M(-2.55, float(height(-2.55, -1.5)) + 0.4, -1.5, 0.7, 0.42, 0.5, 0.3))
    s.build()
    s.ground(-13, 12, -12, 5.2, 0.05 if q > 1 else 0.09)
    rng = np.random.default_rng(21)
    _far(s, rng, -20)
    # The tent: a striped cone on a striped wall.
    for (tx, tz, r, wall, top) in ((2.6, -8.2, 5.0, 2.5, 6.6), (-8.4, -12.5, 3.6, 2.0, 5.0)):
        a = np.linspace(0, 2 * np.pi, 289)
        prof = [(1.0, 0), (1.0, wall), (1.09, wall - 0.04), (1.05, wall + 0.12), (0.72, wall + (top - wall) * 0.2), (0.4, wall + (top - wall) * 0.5), (0.12, wall + (top - wall) * 0.87), (0.02, top)]
        t = np.linspace(0, len(prof) - 1, 60)
        R = np.interp(t, range(len(prof)), [p[0] for p in prof]) * r
        Yv = np.interp(t, range(len(prof)), [p[1] for p in prof])
        A, T_ = np.meshgrid(a, np.arange(60))
        sag = 1 - 0.03 * np.abs(np.sin(A * 12)) * (Yv[T_] > wall)
        rr = R[T_] * sag + 0.05 * np.sin(A * 48) * (Yv[T_] < wall)
        g = np.arange(A.size).reshape(A.shape)
        f = np.stack([g[:-1, :-1], g[:-1, 1:], g[1:, 1:], g[1:, :-1]], -1).reshape(-1, 4)
        S.add_mesh({'v': np.stack([tx + np.sin(A) * rr, Yv[T_] + float(height(tx, tz)) - 0.1, tz + np.cos(A) * rr], -1).reshape(-1, 3), 'f': f, 'mat': 'tent', 'a': {'stripe': (A / (2 * np.pi) * 48).ravel()}}, 'tent')
    from sdf import Tubes
    bulbs, wires = [], []
    for p0, p1 in (((-6.5, 3.5, -3.2), (0.2, 4.3, -3.6)), ((0.2, 4.3, -3.6), (5.4, 3.3, -2.0)), ((-8, 4.4, -7), (-1.2, 4.9, -6.5))):
        pts = [(p0[0] + (p1[0] - p0[0]) * k, p0[1] + (p1[1] - p0[1]) * k - 0.75 * math.sin(math.pi * k), p0[2] + (p1[2] - p0[2]) * k) for k in np.linspace(0, 1, 13)]
        wires.append((pts, 0.012))
        bulbs += [(x, y - 0.09, z) for x, y, z in pts[1:-1]]
    S.add_mesh(Tubes(wires, 'plastic:15120f', sides=6, steps=60).cook(), 'wires')
    th = np.linspace(0, np.pi, 9)
    B, C = np.meshgrid(np.linspace(0, 2 * np.pi, 17), th)
    ball = np.stack([np.sin(C) * np.cos(B), np.cos(C) * 1.25, np.sin(C) * np.sin(B)], -1).reshape(-1, 3) * 0.06
    g = np.arange(B.size).reshape(B.shape)
    f = np.stack([g[:-1, :-1], g[:-1, 1:], g[1:, 1:], g[1:, :-1]], -1).reshape(-1, 4)
    for i, p in enumerate(bulbs):
        on = i % 5 != 3
        S.add_mesh({'v': ball + p, 'f': f, 'mat': 'spirit:ffb258:26' if on else 'plastic:4a3a2a'}, 'bulb')
        if on and i % 2 == 0:
            S.light('POINT', p, 20, (1.0, 0.55, 0.22), 0.07, name='bulb')
    for i in range(120):
        s.plant('grass', rng.uniform(-6, 6), rng.uniform(-4, 3.2), 0, 0.28 + 0.35 * rng.random(), pick=i)
    for x, z, k, p in ((5.4, -2.2, 1.4, 0), (-6.5, -4.0, 1.6, 1), (-5.0, -1.0, 1.0, 2)):
        s.plant('bush', x, z, rng.random() * 6, k, pick=p)
    s.grow()
    _night((-15, 23), cam, 1.4, 0.2, 2.2, (-10, 11, -9), 2.2)
    S.light('AREA', (-2.2, 0.35, 3.2), 60, (1.0, 0.6, 0.3), 0.7, (0.3, 1.6, 0.2), 'low')
    S.light('AREA', (-4.5, 3.6, 4), 55, (0.45, 0.6, 1.0), 3, (0.3, 1.6, 0), 'fill')
    S.light('AREA', (3.8, 4.4, -2.4), 200, (1.0, 0.5, 0.3), 1.3, (0.4, 1.9, 0.2), 'edge')
    S.light('AREA', (-2.4, 3.4, -1.2), 75, (0.5, 0.68, 1.0), 0.9, (0.3, 1.7, 0.1), 'rim')
    S.light('AREA', (2.8, 3.2, -0.8), 60, (1.0, 0.62, 0.36), 1.0, (0.4, 1.6, 0.1), 'rim')
    S.air(0.015, (0.66, 0.78, 1.0), (-50, -1, -50), (50, 20, 4.1), 0.04, 0.6, 0.45, 0.7)
    HH = H @ b.C @ at(0, 1.16, 0.0) @ turn(*pose['head']) @ at(0, 0.17, 0.0)
    face = go(HH, (0, 0, 0.15))
    return {'wide': S.camera(cam, (-0.5, 1.78, 0), 36, face, 2.0), 'tall': S.camera((-0.2, 0.72, 5.2), (0.32, 1.34, 0), 43, face, 2.2, name='tall')}, {'killer': [go(HH, (e * 0.058, 0.021, 0.16)) for e in (-1, 1)]}, {'bloom': 0.4, 'vignette': 0.5, 'gain': 1.2}


def hermit(q):
    """Coming out of the leaves."""
    s = Set()
    cam = (-0.8, 0.62, 4.5)
    pose = {'lean': 0.22, 'twist': -0.1, 'head': (0.06, -0.06, -0.06), 'feet': [(-0.2, 0, 0.12, -0.2), (0.2, 0, -0.08, 0.3)],
            'hands': [{'at': (-0.6, 0.62, 0.22), 'along': (-0.05, -0.9, 0.25), 'grip': (0.3, 0.1, 1), 'kind': 'shut'}, {'at': (0.47, 0.84, 0.46), 'along': (0.1, 0.15, 0.9), 'grip': (0.1, 0.99, 0.0), 'pole': (1, -0.7, -0.2)}], 'spin': 0.9, 'shaft': 0.78}
    hm, hb = s.person('hermit', pose, 0.35, 0.1, -0.1, 1.62)
    s.leaves = [(hm @ hb.H @ at(x, y, z) @ turn(1.25, yaw, 0) @ turn(0, spin, 0) @ size(k)) for x, y, z, yaw, spin, k in (
        (-0.1, -0.17, 0.225, -0.2, 0.5, 0.17), (0.02, -0.15, 0.24, 0.1, -0.35, 0.13), (-0.17, -0.03, 0.17, -0.7, 0.9, 0.11), (0.17, -0.08, 0.18, 0.7, -0.8, 0.12), (0.13, -0.22, 0.21, 0.4, -0.4, 0.12), (0.06, -0.3, 0.225, 0.1, 0.4, 0.1),
        (-0.06, -0.32, 0.22, -0.2, -0.4, 0.09), (-0.2, 0.16, 0.08, -1.0, 1.4, 0.14), (0.16, 0.2, 0.06, 0.8, -1.6, 0.13), (0.23, 0.02, 0.06, 1.1, -0.6, 0.13), (-0.24, -0.12, 0.08, -1.0, 0.4, 0.13))]
    L = M(-0.75, float(height(-0.75, 2.3)) + 0.1, 2.3, 0.5, 1.15, 0, 1.45)
    s.thing('lantern', L)
    s.thing('tree', M(4.2, -0.3, -3.6, 0.5, 1.0), seed=2)
    s.thing('tree', M(-5.6, -0.3, -4.6, 1.5, 1.1), seed=3)
    B = M(-0.6, 4.0, -1.0, 0.1, 1.15, 0, 0.12)
    s.thing('bough', B, seed=1)
    s.thing('arch', M(-3.0, -0.2, -6.0, 0.35, 1.1))
    for x, z, k in ((1.9, 1.3, 0.5), (-2.1, 0.9, 0.5), (3.4, -0.6, 1.0), (-4.2, -2.0, 1.3)):
        s.thing('rock', M(x, float(height(x, z)) + 0.1 * k, z, x * 3, k), seed=int(abs(x)) % 4)
    s.build()
    rng = np.random.default_rng(31)
    s.moss('tree', 16000, 0.11, 40, (0.5, 1.7), 3)
    s.moss('rock', 6000, 0.07)
    s.moss('arch', 26000, 0.11, 50, (0.4, 1.3), 2)
    s.moss('bough', 9000, 0.085, 0)
    s.vines([(*go(B, (x, 0.05, rng.normal() * 0.1)), 0.5 + 1.2 * rng.random() ** 1.5) for x in np.linspace(-3.0, 3.0, 26)], 1.1)
    s.ground(-13, 12, -12, 5.2, 0.05 if q > 1 else 0.09)
    _far(s, rng, -13)
    for x, z, k, p in ((2.5, -1.7, 1.5, 0), (-1.7, -2.2, 1.3, 1), (3.0, 0.7, 1.0, 2), (-3.3, -0.4, 1.4, 3), (0.9, -3.6, 1.7, 1), (-5.0, 0.6, 1.4, 0), (4.8, -1.4, 1.7, 2)):
        s.plant('bush', x, z, rng.random() * 6, k, pick=p)
    for x, z, k, p in ((1.8, -3.0, 1.6, 0), (-2.6, -4.0, 1.7, 1), (-4.6, -2.8, 1.5, 2)):
        s.plant('banana', x, z, rng.random() * 6, k, pick=p)
    for x, z, k in ((2.1, 0.5, 0.9), (-2.4, 0.3, 0.9), (-1.6, 1.6, 0.6), (1.4, 1.9, 0.55), (-3.9, 1.2, 1.0)):
        s.plant('fern', x, z, rng.random() * 6, k, pick=int(rng.integers(3)))
    for i in range(150):
        s.plant('grass', rng.uniform(-6, 5), rng.uniform(-4, 3.0), 0, 0.3 + 0.4 * rng.random(), pick=i)
    s.grow()
    S.scatter(s.kind('sprig', lambda i: PL.merge([(PL.leaf(1.0, 0.42, 5, 'leafy:4f8a2c', 0.5, 0.3, 0.3, 0.7, seed=i, belly=0.38, ribs=6), np.eye(4))]), 3), np.array([m[:3, 3] for m in s.leaves]), np.array([m[:3, :3] / np.linalg.norm(m[:3, 0]) for m in s.leaves]), np.array([np.linalg.norm(m[:3, 0]) for m in s.leaves]), np.arange(11) % 3)
    th = np.linspace(0, np.pi, 5)
    Bv, C = np.meshgrid(np.linspace(0, 2 * np.pi, 9), th)
    ball = np.stack([np.sin(C) * np.cos(Bv), np.cos(C), np.sin(C) * np.sin(Bv)], -1).reshape(-1, 3) * 0.014
    g = np.arange(Bv.size).reshape(Bv.shape)
    f = np.stack([g[:-1, :-1], g[:-1, 1:], g[1:, 1:], g[1:, :-1]], -1).reshape(-1, 4)
    for i in range(34):
        S.add_mesh({'v': ball + (rng.uniform(-4.5, 4), rng.uniform(0.3, 3.4), rng.uniform(-5, 1.2)), 'f': f, 'mat': 'spirit:d8ff6a:60'}, 'firefly')
    c = go(L, (0, -0.232, 0))
    S.light('POINT', c, 330, (1.0, 0.52, 0.19), 0.05, name='lantern')
    _night((-15, 23), cam, 1.5, 0.24, 3.0, (-7, 11, -10), 2.0)
    S.light('AREA', (-4.2, 3.4, 4.6), 75, (0.45, 0.62, 1.0), 3, (0.3, 1.6, 0), 'fill')
    S.light('SPOT', (-1.0, 2.3, 4.4), 300, (1.0, 0.74, 0.5), 0.4, (0.35, 1.85, 0), 'faces', spot_size=0.6, spot_blend=0.9)
    S.light('AREA', (3.4, 4.4, -2.0), 180, (0.5, 0.75, 0.95), 1.3, (0.4, 1.9, 0.2), 'edge')
    S.air(0.016, (0.62, 0.8, 0.98), (-40, -1, -40), (40, 18, 4.1), 0.04, 0.6, 0.45, 0.7)
    face = go(hm @ hb.H, (0, 0, 0.1))
    return {'wide': S.camera(cam, (-0.12, 1.68, 0), 35, face, 2.0), 'tall': S.camera((-0.2, 0.7, 5.2), (0.42, 1.2, 0), 38, face, 2.2, name='tall')}, {'killer': [go(hm @ hb.H, (e * 0.058, 0.035, 0.14)) for e in (-1, 1)]}, {'bloom': 0.4, 'vignette': 0.5}



def logo(q):
    """The title, on nothing."""
    s = Set()
    s.thing('logo', M(0, 0, 0), 'logo')
    s.want[-1][0]['uses'] = ['things.py', 'people.py']
    s.build()
    s.moss('logo', 3000 if q > 1 else 1700, 0.036, 3, (0.1, 0.26), 1, 0.85)
    S.sky('56708f', '2b3340', clouds=0, strength=0.75)
    S.light('AREA', (-3.5, 9, 5), 1900, (1.0, 0.84, 0.64), 2.0, (0, 1, 0), 'key')
    S.light('AREA', (5, 5, -3), 800, (0.45, 0.65, 1.0), 2, (0, 1, 0), 'rim')
    S.light('AREA', (0, -3, 5), 60, (0.5, 0.6, 1.0), 3, (0, 1, 0), 'under')
    cam = S.camera((0, 1.0, 13), (0, 1.17, 0), 36 * 13 / 5.9)
    return {'logo': cam}, {}, {'sat': 1.1}


def icon(q):
    """The app icon: the totem's face out of the dark."""
    s = Set()
    s.thing('logo', M(0, 0, 0), 'logo', face_only=True)
    s.want[-1][0]['uses'] = ['things.py', 'people.py']
    s.build()
    s.moss('logo', 6000, 0.042, 12, (0.12, 0.42), 1, 0.85)
    bpy.context.view_layer.update()
    m = max((o for o in bpy.data.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))
    box = np.array([tuple(m.matrix_world @ Vector(c)) for c in m.bound_box])
    c = (box.min(0) + box.max(0)) / 2  # Blender's axes: z is up
    x, y = c[0], c[2]
    S.sky('2b4a5e', '101a22', clouds=0, strength=0.6)
    S.light('AREA', (x - 3, y + 4, 5), 460, (1.0, 0.82, 0.6), 1.6, (x, y, 0), 'key')
    S.light('AREA', (x + 4, y + 3, -2.5), 520, (0.4, 0.7, 1.0), 1.5, (x, y, 0), 'rim')
    S.light('AREA', (x - 4, y + 1, -2.5), 260, (0.4, 0.7, 1.0), 1.5, (x, y, 0), 'rim')
    S.add_mesh({'v': [(x - 9, y - 9, -2.5), (x + 9, y - 9, -2.5), (x + 9, y + 9, -2.5), (x - 9, y + 9, -2.5)], 'f': [[0, 1, 2, 3]], 'mat': 'flat:1c4350'})
    S.add_mesh({'v': [(x - .5, y - .5, -0.16), (x + .5, y - .5, -0.16), (x + .5, y + .3, -0.16), (x - .5, y + .3, -0.16)], 'f': [[0, 1, 2, 3]], 'mat': 'void'})
    S.light('POINT', (x, y - 0.1, -1.5), 30, (0.55, 0.9, 1.0), 0.3, name='halo')
    return {'icon': S.camera((x, y + 0.1, 9), (x, y, 0), 36 * 9 / 1.62)}, {}, {'sat': 1.1, 'bloom': 0.5, 'vignette': 0.5, 'deep': 0.12, 'gain': 1.25}


SCENES = {'icon': icon, 'logo': logo, 'menu': menu, 'survivor': survivor, 'traitor': traitor, 'fisherman': fisherman, 'clown': clown, 'hermit': hermit}
