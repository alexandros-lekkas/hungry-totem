"""The title breaks out of the stone the words were cut in. Two steps:
python rise.py shape <out>     the slab with a hole for every letter of letters.png
blender -b -P rise.py -- <out> [--at 0.2,0.5,1] [--px 960] [--samples 48]     how far they are out: moon, fire (light from behind), eyes"""
import os, sys
import numpy as np
WIDE, CX, CZ = 9.2, 0.0, 1.17   # what the slab covers, and its middle, in the title's metres
W, H = 1720, 968


def shape(out):
    from PIL import Image
    from scipy.ndimage import distance_transform_edt as edt, gaussian_filter as G, zoom, binary_fill_holes
    al = np.asarray(Image.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'letters.png')).convert('L')).astype('f4') / 255; h, w = al.shape; px = 5.9 / w
    yy, xx = np.mgrid[0:H, 0:W]; u = WIDE / W
    ix, iy = ((xx - W / 2) * u / px + w / 2).astype(int), ((yy - H / 2) * u / px + h / 2).astype(int)
    ok = (ix >= 0) & (ix < w) & (iy >= 0) & (iy < h)
    ink = np.zeros((H, W), 'f4'); ink[ok] = al[iy[ok], ix[ok]]; ink = binary_fill_holes(ink > .4)
    from carve import cracks, cleft, rock, moss_where
    def soft(cell, s):
        g = np.random.default_rng(900 + s).normal(size=(H // cell + 4, W // cell + 4)); return zoom(g, cell, order=3)[:H, :W]
    away = edt(~ink) * u                                  # metres from the nearest letter
    gap = .035 + .018 * soft(30, 1) + .012 * soft(9, 2)   # broken, not cut
    hole = away < gap
    z = rock(H, W, 1 / u, 77)
    # The stone is pushed up round the letters and has split.
    z += .09 * np.exp(-(away / .22) ** 2) * (1 + .5 * soft(60, 7))
    r = np.random.default_rng(12); gy, gx = np.gradient(G(away, 6)); ring = np.where((away > gap) & (away < .10)); starts = []
    while len(starts) < 26:
        j = r.integers(len(ring[0])); y, x = ring[0][j], ring[1][j]
        if all(np.hypot(x - a, y - b) > 62 for a, b, _ in starts) and (abs(x - W / 2) > 440 or abs(y - H / 2) > 200): starts.append((x - gx[y, x] * 900, y - gy[y, x] * 900, np.arctan2(gy[y, x], gx[y, x])))
    crack = cracks((H, W), starts, r, W * .17, 8)
    z -= .20 * crack + .05 * G(crack, 5)
    deepest = cleft((H, W), [(.70, -.01, 1), (.735, .09, .9), (.815, .19, 1), (.835, .36, .8), (.87, .52, .75), (.85, .70, .5), (.90, .86, .3), (.91, 1.0, .1)], 30, 31)
    z -= .46 * deepest + .10 * G(deepest, 7)
    glow = np.clip(crack - .25, 0, 1) * 1.3 * np.exp(-(away / .5) ** 2)
    z = G(z, .7); z[hole] = -.62
    np.savez(os.path.join(out, 'rise.npz'), z=z.astype('f4'), glow=glow.astype('f4'), hole=hole, moss=(moss_where(z, deepest, 21) * ~hole).astype('f4'))
    print('letters cover', ink.mean().round(3), 'hole', hole.mean().round(3))


def render(a):
    here = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [here, os.path.join(here, '../../tools/blender')]  # the game's own workshop
    sys.dont_write_bytecode = True
    import studio as S, scenes, carve
    bpy = S.bpy
    opt = lambda k, d: a[a.index('--' + k) + 1] if '--' + k in a else d
    out = a[0]; d = np.load(os.path.join(out, 'rise.npz')); tag = 'shut-' if '--shut' in a else ''; u = WIDE / W
    S.reset(); st = scenes.Set(); st.thing('title', scenes.M(0, 0, 0), 'maw', **({'shut': True} if '--shut' in a else {})); st.want[-1][0]['uses'] = ['logo.py', 'things.py', 'people.py']; st.build()
    st.moss('title', 3000, .036, 3, (.1, .26), 1, .85)
    s = bpy.context.scene; carve.wet(S.material('stone:9b9284'))
    from mathutils import Vector
    # Buried and out: letters and moss go forward together, scattered moss by its parent.
    push = bpy.data.objects.new('push', None); s.collection.objects.link(push)
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and o.parent is None and not o.hide_render: o.parent = push
    slab, at, em, e = carve.slab_of(S, d['z'] / u, d['glow'], np.zeros_like(d['z']), u, d['moss'])
    lay = bpy.data.objects.new('lay', None); s.collection.objects.link(lay)
    for o in (slab, *carve.dress(S, st, d['z'], d['moss'], u, 3)): o.parent = lay
    lay.location = (CX, 0, CZ); at.attribute_name = 'fire'
    # What burns behind it.
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, .57, CZ), rotation=(np.pi / 2, 0, 0)); back = bpy.context.object; back.scale = (6.4, 3.2, 1)
    m = bpy.data.materials.new('furnace'); m.use_nodes = True; N, K = m.node_tree.nodes, m.node_tree.links; N.clear()
    f, o = N.new('ShaderNodeEmission'), N.new('ShaderNodeOutputMaterial'); f.inputs[0].default_value = (1, .20, .022, 1); K.new(f.outputs[0], o.inputs[0])
    nz, rp, ge = N.new('ShaderNodeTexNoise'), N.new('ShaderNodeValToRGB'), N.new('ShaderNodeNewGeometry'); nz.inputs['Scale'].default_value = 2.3; nz.inputs['Detail'].default_value = 5
    q = rp.color_ramp.elements; q[0].position, q[0].color, q[1].position, q[1].color = .36, (.10, .006, .0005, 1), .68, (1, .30, .045, 1); K.new(ge.outputs['Position'], nz.inputs['Vector']); K.new(nz.outputs[0], rp.inputs[0]); K.new(rp.outputs[0], f.inputs[0]); back.data.materials.append(m)
    # Brightest behind the mouth, dying away outwards, in the splits as well.
    e_ = [o for o in bpy.data.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0].name.startswith('spirit')]
    bpy.context.view_layer.update(); mid = sum(((o.matrix_world @ v.co) for o in e_ for v in list(o.data.vertices)[::9]), Vector()) / sum(len(list(o.data.vertices)[::9]) for o in e_)
    maw = Vector((mid.x, 0, mid.z - .50)); print('mouth at', maw, flush=True)
    def dying(m, shader, near, power, base):
        N, K = m.node_tree.nodes, m.node_tree.links; g, d_, q = N.new('ShaderNodeNewGeometry'), N.new('ShaderNodeVectorMath'), N.new('ShaderNodeMath'); flat = N.new('ShaderNodeVectorMath'); flat.operation = 'MULTIPLY'; flat.inputs[1].default_value = (1, 0, 1.25)
        d_.operation = 'DISTANCE'; d_.inputs[1].default_value = (maw.x, 0, maw.z * 1.25); K.new(g.outputs['Position'], flat.inputs[0]); K.new(flat.outputs[0], d_.inputs[0])
        q.operation = 'DIVIDE'; q.inputs[1].default_value = near; K.new(d_.outputs['Value'], q.inputs[0]); w = N.new('ShaderNodeMath'); w.operation = 'POWER'; w.inputs[1].default_value = 2; K.new(q.outputs[0], w.inputs[0])
        x = N.new('ShaderNodeMath'); x.operation = 'ADD'; x.inputs[1].default_value = 1; K.new(w.outputs[0], x.inputs[0]); y = N.new('ShaderNodeMath'); y.operation = 'POWER'; y.inputs[1].default_value = -power; K.new(x.outputs[0], y.inputs[0])
        z = N.new('ShaderNodeMath'); z.operation = 'MULTIPLY'; z.inputs[1].default_value = 0; K.new(y.outputs[0], z.inputs[0]); K.new(z.outputs[0], shader.inputs[1]); return z.inputs[1]
    furnace = dying(m, f, .85, 1.45, 0); seams = dying(slab.data.materials[0], em, 1.1, 1.3, 0)
    def light(p, aim, e, c, size):
        L = bpy.data.lights.new('l', 'AREA'); L.size = size; L.energy = e; L.color = c; o = bpy.data.objects.new('l', L); s.collection.objects.link(o)
        o.location = p; o.rotation_euler = (Vector(aim) - Vector(p)).to_track_quat('-Z', 'Y').to_euler(); return o
    moon = [light((2.6, -3.4, 7.4), (.2, 0, 1.0), 470, (.50, .68, 1), 1.6), light((-5, -8, 2), (0, 0, 1.1), 130, (1, .72, .45), 3)]
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); s.collection.objects.link(cam); s.camera = cam
    cam.data.sensor_fit = 'HORIZONTAL'; cam.data.lens = 50; cam.location = (-.5, -10.4, .55); aim = Vector((0, 0, CZ)); cam.rotation_euler = (aim - cam.location).to_track_quat('-Z', 'Y').to_euler()
    px = int(opt('px', 960)); S.setup(px, px * 9 // 16, int(opt('samples', 48)))
    s.world = bpy.data.worlds.new('dark'); s.world.use_nodes = True; s.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0
    eyes = [n.inputs['Strength'] for m in bpy.data.materials if m.node_tree and m.name.startswith('spirit') for n in m.node_tree.nodes if n.bl_idname == 'ShaderNodeEmission']; full = [x.default_value for x in eyes]
    for k in (float(x) for x in opt('at', '0.25,1').split(',')):
        push.location = (0, .34 - .52 * k, 0)
        for name in ('moon', 'fire', 'eyes'):
            p = os.path.join(out, f'{tag}{name}-{k:.3f}.npy')
            if os.path.exists(p): continue
            for l in moon: l.hide_render = name != 'moon'
            furnace.default_value = 30 if name == 'fire' else 0; seams.default_value = 14 if name == 'fire' else 0
            for x, v in zip(eyes, full): x.default_value = v if name == 'eyes' else 0
            s.render.filepath = os.path.join(out, name + '.exr')
            with S.gpu(): bpy.ops.render.render(write_still=True)
            im = bpy.data.images.load(s.render.filepath, check_existing=False); q = np.empty(im.size[0] * im.size[1] * 4, 'f4'); im.pixels.foreach_get(q)
            np.save(p, q.reshape(im.size[1], im.size[0], 4)[::-1, :, :3].astype('f2')); print('saved', name, k, flush=True)


if '--' in sys.argv: render(sys.argv[sys.argv.index('--') + 1:])
elif __name__ == '__main__' and sys.argv[1] == 'shape': os.makedirs(sys.argv[2], exist_ok=True); shape(sys.argv[2])
