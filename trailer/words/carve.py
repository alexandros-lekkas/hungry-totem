"""Words cut into the totem's stone, with its light deep in the cuts. Two steps, because Blender's Python has no scipy:
python carve.py shape <out> <W>x<H> <seed> "row one" "row *two*"     the stone as heights and glow (*word*: the bought one)
blender -b -P carve.py -- <out> [--samples 96] [--px 1920]           one picture for each light: moon, fire, sold, sold0 (that word while it is still fire)"""
import os, sys
import numpy as np


def cracks(shape, starts, r, long, wide=5.0):
    """Splits that run out from where they start: jagged, forked, thinner and shallower towards their ends. starts: x, y, angle."""
    from PIL import Image, ImageDraw
    from scipy.ndimage import gaussian_filter as G
    im = Image.new('F', (shape[1], shape[0])); d = ImageDraw.Draw(im)
    todo = [(x, y, a, long * r.uniform(.45, 1.2), 1.0) for x, y, a in starts]
    while todo:
        x, y, way, left, k = todo.pop()
        whole, turn = left, way
        while left > 0:
            step = r.uniform(.03, .10) * min(long, shape[1] * .2)
            turn = way + r.normal(0, .55); way += r.normal(0, .10)
            u, v = x + np.cos(turn) * step, y + np.sin(turn) * step
            f = k * (left / whole) ** .7
            d.line((x, y, u, v), fill=float(max(f, .12)), width=max(1, int(wide * f + .5)))
            if r.random() < .13 and k > .4:
                todo.append((u, v, turn + r.choice((-1, 1)) * r.uniform(.5, 1.1), left * r.uniform(.3, .7), k * .6))
            x, y, left = u, v, left - step
    return G(np.asarray(im), .8)


def rock(Y, X, px, seed, calm=None):
    """Broken rock, heights in metres: layers that lean a little, snapped off at different depths, chipped into planes. px: pixels to a metre; calm: 0 to 1, where it lies quiet."""
    from scipy.ndimage import gaussian_filter as G, zoom
    from scipy.spatial import cKDTree
    r = np.random.default_rng(seed); yy, xx = np.mgrid[0:Y, 0:X].astype('f4'); x, y = xx / px, yy / px
    def soft(m, a):
        c = max(2, int(m * px)); g = r.normal(size=(Y // c + 4, X // c + 4)); return zoom(g, c, order=3)[:Y, :X].astype('f4') * a
    def grain(q, a):
        g = G(r.normal(size=(Y, X)).astype('f4'), q); return g / g.std() * a
    s = y + .13 * x + soft(1.6, .10) + soft(.45, .030) + grain(5, .008)
    z = np.zeros((Y, X), 'f4'); at = s.min() - .1
    while at < s.max():
        thick = r.uniform(.22, .85); inside = (s >= at) & (s < at + thick)
        # Every layer is broken into blocks, each a little further out or in, and leaning.
        joints = np.sort(r.uniform(-1, X / px + 1, int(X / px / r.uniform(.6, 1.5)) + 2)); lean = r.uniform(-.5, .5)
        b = np.searchsorted(joints, (x + lean * (s - at) + soft(.3, .03))[inside]); out = r.normal(0, .07, len(joints) + 1) + r.normal(0, .06)
        z[inside] = out[b] + (s[inside] - at - thick / 2) * r.uniform(.0, .28)
        at += thick
    z = G(z, .9)
    for cell, amp in ((.55, .15), (.17, .15)):
        n = int(X * Y / (cell * px) ** 2 * 1.3); p = np.column_stack([r.uniform(0, Y, n), r.uniform(0, X, n)]); t = r.normal(0, amp, (n, 2)); o = r.normal(0, amp * cell * .22, n)
        w = np.column_stack([(yy + grain(4, 2.0)).ravel(), (xx + grain(4, 2.0)).ravel()]); _, i = cKDTree(p).query(w, workers=4)
        d = (w - p[i]) / px; z += G(((d * t[i]).sum(1) + o[i]).reshape(Y, X).astype('f4'), .7) * (1 if cell > .2 else np.clip(.5 + soft(.7, .5), 0, 1))
    if calm is not None:
        z *= 1 - .78 * calm
    return z + soft(2.6, .07) + grain(3.2, .0030) + grain(1.1, .0007)


def cleft(shape, way, wide, seed):
    """The one deep split. way: where it goes, x and y from 0 to 1, and how wide it is there."""
    from PIL import Image, ImageDraw
    from scipy.ndimage import gaussian_filter as G
    r = np.random.default_rng(seed); p = np.array(way, float) * (shape[1], shape[0], wide)
    for k in (.16, .15, .13, .11):  # halved again and again, each middle pushed aside
        a, b = p[:-1], p[1:]; d = b - a; m = (a + b) / 2; q = r.normal(0, k, len(d)); m[:, 0] += -d[:, 1] * q; m[:, 1] += d[:, 0] * q; m[:, 2] *= r.uniform(.6, 1.35, len(d))
        p = np.insert(p, np.arange(1, len(p)), m, 0)
    n = np.gradient(p[:, :2], axis=0); n = np.column_stack([-n[:, 1], n[:, 0]]) / np.maximum(np.hypot(*n.T), 1e-6)[:, None]
    f = Image.new('L', (shape[1], shape[0])); d = ImageDraw.Draw(f)
    l, q = p[:, :2] + n * p[:, 2:] * r.uniform(.35, .65, (len(p), 1)), p[:, :2] - n * p[:, 2:] * r.uniform(.35, .65, (len(p), 1))
    for i in range(len(p) - 1): d.polygon([tuple(v) for v in (l[i], l[i + 1], q[i + 1], q[i])], fill=255)
    return G(np.asarray(f, 'f4') / 255, 1.2)


def shape(out, size, seed, rows, H=None):
    from PIL import Image
    from scipy.ndimage import distance_transform_edt as edt, gaussian_filter as G, zoom, label, maximum
    from runes import runes, W
    w, h = (int(v) for v in size.split('x'))
    os.makedirs(out, exist_ok=True)
    k = 1.12  # the slab goes on beyond the picture
    X, Y = int(w * k), int(h * k)
    r = np.random.default_rng(int(seed))
    def soft(cell, s):
        g = np.random.default_rng(int(seed) * 97 + s).normal(size=(Y // cell + 4, X // cell + 4))
        return zoom(g, cell, order=3)[:Y, :X]
    def grain(s, n):
        g = G(np.random.default_rng(int(seed) * 97 + n).normal(size=(Y, X)).astype('f4'), s); return g / g.std()
    plain = [t.replace('*', '') for t in rows]
    long = max(sum((W(c) + .25) if c != ' ' else .42 for c in t.upper()) for t in plain)
    H = H or int(min(h * .27, w * .80 / long))
    ink, word = np.zeros((Y, X), 'f4'), np.zeros((Y, X), 'f4')
    for i, (t, full) in enumerate(zip(plain, rows)):
        m, n = runes(t, H, fat=.115, gap=.25, seed=int(seed) + i)
        m, n = np.asarray(m, 'f4') / 255, np.asarray(n)
        sold = [j + 1 for j, x in enumerate(full.split(' ')) if x.startswith('*')]
        y = int(Y / 2 + (i - (len(rows) - 1) / 2) * H * 1.42 - m.shape[0] / 2)
        x = int(X / 2 - m.shape[1] / 2)
        a, b = max(0, y), max(0, x)
        cut = m[a - y:Y - y, b - x:X - x]
        sl = np.s_[a:a + cut.shape[0], b:b + cut.shape[1]]
        ink[sl] = np.maximum(ink[sl], cut)
        word[sl] = np.where((cut > .02) & np.isin(n[a - y:Y - y, b - x:X - x], sold), 1, word[sl])
    deep = edt(ink > .5) / (H * .10)
    # Every letter goes equally deep, the full stop too, so that none is darker than its neighbours.
    part, n = label(ink > .5)
    deep = np.clip(deep * np.append(0, np.maximum(1.12, 1.25 / np.maximum(maximum(deep, part, np.arange(1, n + 1)), .2)))[part], 0, 1)
    deep = G(deep, H * .012)
    PX = w / 9.2  # the same stone, the same size of break as in the title
    calm = np.clip(G(ink, H * .30) * 3.2, 0, 1)
    z = rock(Y, X, PX, int(seed) + 40, calm) * PX
    # Old splits: some run out from the words, one goes right across.
    ys, xs = np.where(ink > .5); starts = []
    for _ in range(9):
        j = r.integers(len(ys)); starts.append((xs[j], ys[j], np.arctan2(ys[j] - Y / 2, (xs[j] - X / 2) * .6) + r.normal(0, .4)))
    split = cracks((Y, X), starts, r, w * .20, 4.5)
    way = [(.80, -.01, 1), (.835, .10, .9), (.90, .24, .8), (.925, .44, .7), (.965, .60, .5), (1.01, .70, .4)]
    deepest = cleft((Y, X), way if int(seed) % 2 else [(1 - x, y, w) for x, y, w in way], w * .017, int(seed))
    z -= split * 13 * (1 - ink) + G(split, 5) * 4 + (deepest * 58 + G(deepest, 7) * 16) * (1 - G(ink, 8))
    # The lip of every cut is worn, here and there a piece is out.
    z -= G(ink, H * .02) * 3 + G(ink, H * .05) * np.clip(soft(38, 9) - .7, 0, 2) * 20
    z -= deep * H * .27
    z = G(z, .6)
    glow = np.clip((deep - .42) / .58, 0, 1) ** 1.5 * np.clip(.75 + .28 * soft(int(H * .45), 5) + .12 * soft(14, 6), .62, 1.4)
    glow = np.where(word > 0, np.clip((deep - .42) / .58, 0, 1) ** 1.2 * np.clip(.92 + .12 * soft(int(H * .45), 5), .8, 1.1), glow)  # the bought word burns evenly
    np.savez(os.path.join(out, 'shape.npz'), z=z.astype('f4'), glow=glow.astype('f4'), word=word, size=(w, h), H=H, moss=moss_where(z / PX, deepest, int(seed)) * (G(ink, H * .05) < .004))
    print(size, 'letters', H, 'px')


def moss_where(z, split, seed):
    """Moss lives in the deep split and on ledges that look up, in patches."""
    from scipy.ndimage import gaussian_filter as G, zoom
    Y, X = z.shape; g = zoom(np.random.default_rng(seed + 5).normal(size=(Y // 90 + 4, X // 90 + 4)), 90, order=3)[:Y, :X]
    ledge = np.clip(-(G(z, 2)[np.minimum(np.arange(Y) + 5, Y - 1)] - G(z, 2)[np.maximum(np.arange(Y) - 5, 0)]) * -9 - .35, 0, 1)
    return np.clip(np.clip(G(split, 7) * 2.6 - .25, 0, 1) * np.clip(g + .9, 0, 1) + ledge * np.clip(g * 1.4 - .75, 0, 1), 0, 1).astype('f4')


def dress(S, st, z, moss, u, seed, tufts=9000, tuft=.045):
    """Cushions of moss and some hanging threads. z in metres, u metres to a pixel, on a slab in the title's metres."""
    import plants as PL
    r = np.random.default_rng(seed); Y, X = z.shape; p = moss.ravel().astype('f8') ** 1.5
    n = int(min(tufts, (p > .05).sum() * .6)); i = r.choice(p.size, n, p=p / p.sum()); y, x = np.divmod(i, X); gy, gx = np.gradient(z, u)
    nor = np.column_stack([-gx[y, x], gy[y, x], np.ones(n)]); nor /= np.linalg.norm(nor, axis=1, keepdims=True)
    pos = np.column_stack([(x - X / 2) * u, (Y / 2 - y) * u, z[y, x]]); k = tuft * (.45 + .8 * r.random(n) ** 1.5)
    a = S.scatter(st.kind('tuft', PL.tuft, 6), pos, PL.frames(nor + (0, -.35, 0) + r.normal(0, .25, (n, 3)), r.random(n) * 6.28), np.column_stack([k, k * 1.15, k]), r.integers(0, 6, n))
    n = 70; j = r.integers(0, len(pos), n); l = .10 + .38 * r.random(n) ** 2
    b = S.scatter(st.kind('strand', lambda i: PL.strand(i, 1.0, 1.5), 6), pos[j] + (0, 0, .05), PL.frames(np.tile([0., 1., 0.], (n, 1)) + r.normal(size=(n, 3)) * .05, r.random(n) * 6.28), np.column_stack([l ** .5 * .7, l, l ** .5 * .7]), r.integers(0, 6, n))
    return a, b


def wet(m):
    """Rain has just stopped: the same stone, darker and shining in patches."""
    N, K = m.node_tree.nodes, m.node_tree.links
    if 'rain' in N: return m
    b = next(n for n in N if n.bl_idname == 'ShaderNodeBsdfPrincipled'); c = N.new('ShaderNodeTexCoord'); t = N.new('ShaderNodeTexNoise'); t.name = 'rain'; t.inputs['Scale'].default_value = 1.5; t.inputs['Detail'].default_value = 5
    q = N.new('ShaderNodeMapRange'); q.inputs[1].default_value, q.inputs[2].default_value, q.inputs[3].default_value, q.inputs[4].default_value = .42, .62, .66, .30
    K.new(c.outputs['Object'], t.inputs['Vector']); K.new(t.outputs[0], q.inputs[0]); K.new(q.outputs[0], b.inputs['Roughness']); b.inputs['Coat Weight'].default_value = .12; b.inputs['Coat Roughness'].default_value = .22
    old = b.inputs['Base Color'].links[0].from_socket; x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; x.inputs[7].default_value = (.62, .62, .66, 1)
    K.new(old, x.inputs[6]); K.new(x.outputs[2], b.inputs['Base Color']); return m


def slab_of(S, z, glow, word, u, moss=None):
    """Heights and glow as a mesh of stone. Gives the glow's parts, to set."""
    bpy = S.bpy
    Y, X = z.shape
    yy, xx = np.mgrid[0:Y, 0:X]
    co = np.stack([(xx - X / 2) * u, z * u, (Y / 2 - yy) * u], -1) * (1, -1, 1)
    i = np.arange(Y * X).reshape(Y, X)
    q = np.stack([i[1:, :-1], i[1:, 1:], i[:-1, 1:], i[:-1, :-1]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new('slab')
    me.vertices.add(Y * X); me.vertices.foreach_set('co', co.astype('f4').ravel())
    me.loops.add(q.size); me.loops.foreach_set('vertex_index', q.astype('i4').ravel())
    me.polygons.add(len(q)); me.polygons.foreach_set('loop_start', np.arange(0, q.size, 4, dtype='i4'))
    me.update(calc_edges=True); me.shade_smooth()
    for name, v in (('fire', glow * (1 - word)), ('sold', glow * word)):
        me.attributes.new(name, 'FLOAT', 'POINT').data.foreach_set('value', v.astype('f4').ravel())
    slab = bpy.data.objects.new('slab', me); bpy.context.scene.collection.objects.link(slab)
    me.attributes.new('moss', 'FLOAT', 'POINT').data.foreach_set('value', (moss if moss is not None else np.zeros_like(z)).astype('f4').ravel())
    # The letters' own stone, and the light in its cuts on top.
    m = wet(S.material('stone:9b9284')).copy(); m.name = 'carved'; N, K = m.node_tree.nodes, m.node_tree.links
    new = lambda t, **k: [n := N.new(t), [setattr(n, x, y) for x, y in k.items()]][0]
    b = next(n for n in N if n.bl_idname == 'ShaderNodeBsdfPrincipled'); o = next(n for n in N if n.bl_idname == 'ShaderNodeOutputMaterial')
    at = new('ShaderNodeAttribute', attribute_name='fire'); em = new('ShaderNodeEmission'); add = new('ShaderNodeAddShader')
    heat = new('ShaderNodeValToRGB'); e = heat.color_ramp.elements; e[0].color = (0, 0, 0, 1); e[1].color = (1, .47, .13, 1); e[1].position = 1
    x = e.new(.35); x.color = (.30, .022, .002, 1); x = e.new(.7); x.color = (.85, .17, .018, 1)
    K.new(at.outputs['Fac'], heat.inputs[0]); K.new(heat.outputs[0], em.inputs[0]); K.new(b.outputs[0], add.inputs[0]); K.new(em.outputs[0], add.inputs[1]); K.new(add.outputs[0], o.inputs[0])
    me.materials.append(m)
    return slab, at, em, e


def render(a):
    here = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [here, os.path.join(here, '../../tools/blender')]  # the game's own workshop
    sys.dont_write_bytecode = True
    import studio as S
    bpy = S.bpy
    opt = lambda k, d: float(a[a.index('--' + k) + 1]) if '--' + k in a else d
    out = a[0]
    d = np.load(os.path.join(out, 'shape.npz'))
    z, glow, word, (w, h) = d['z'], d['glow'], d['word'], d['size']
    Y, X = z.shape
    S.reset()
    u = 9.2 / w  # built in the title's metres, so that the stone is the same size, then made 2 m wide
    import scenes
    slab, at, em, e = slab_of(S, z, glow, word, u, d['moss'])
    small = bpy.data.objects.new('small', None); bpy.context.scene.collection.objects.link(small)
    for o in (slab, *dress(S, scenes.Set(), z * u, d['moss'], u, 3)): o.parent = small
    small.scale = (2 / 9.2,) * 3
    s = bpy.context.scene
    from mathutils import Vector
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); s.camera = cam
    cam.data.sensor_fit = 'HORIZONTAL'; cam.data.lens = 50; dist = 2.0 / 36 * 50
    cam.location = (-.22, -dist * .985, -.20); aim = Vector((0, 0, .0)); cam.rotation_euler = (aim - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam.data.dof.use_dof = True; cam.data.dof.focus_distance = (aim - cam.location).length; cam.data.dof.aperture_fstop = .9
    L = bpy.data.lights.new('moon', 'AREA'); L.size = .5; L.energy = 8; L.color = (.50, .68, 1); moon = bpy.data.objects.new('moon', L); s.collection.objects.link(moon)
    moon.location = (.55, -.75, 1.45); moon.rotation_euler = (Vector((.1, 0, 0)) - moon.location).to_track_quat('-Z', 'Y').to_euler()
    px = int(opt('px', 1920)); S.setup(px, int(px * h / w), int(opt('samples', 96)))
    s.world = bpy.data.worlds.new('dark'); s.world.use_nodes = True; s.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0
    s.render.film_transparent = False
    green = [(0, 0, 0, 1), (.004, .10, .018, 1), (.03, .55, .10, 1), (.25, 1, .34, 1)]; fire = [tuple(k.color) for k in e]
    for name, moonlight, which, cols in (('moon', 1, 'fire', None), ('fire', 0, 'fire', fire), ('sold', 0, 'sold', green), ('sold0', 0, 'sold', fire)):
        f = os.path.join(out, name + '.npy')
        if os.path.exists(f) or (which == 'sold' and not word.any()):
            continue
        moon.hide_render = not moonlight; at.attribute_name = which; em.inputs[1].default_value = 0 if cols is None else 5.5
        for k, c in zip(e, cols or fire):
            k.color = c
        s.render.filepath = os.path.join(out, name + '.exr')
        with S.gpu():
            bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(s.render.filepath); p = np.empty(im.size[0] * im.size[1] * 4, 'f4'); im.pixels.foreach_get(p)
        np.save(f, p.reshape(im.size[1], im.size[0], 4)[::-1, :, :3].astype('f2')); print('saved', name, flush=True)


if '--' in sys.argv and 'carve' in os.path.basename(next((x for x in sys.argv if x.endswith('.py')), '')):
    render(sys.argv[sys.argv.index('--') + 1:])
elif __name__ == '__main__' and sys.argv[1] == 'shape':
    a = sys.argv[2:]; H = int(a.pop(a.index('--h') + 1)) if '--h' in a else None  # --h: letter height in pixels, the same for a set of cards
    a = [v for v in a if v != '--h']; shape(a[0], a[1], a[2], a[3:], H)
