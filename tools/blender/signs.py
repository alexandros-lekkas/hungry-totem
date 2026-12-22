"""Boards, paper and rope for the screens. blender -b -P tools/blender/signs.py -- <out dir> [name,name]
Every piece is cut from an uneven outline, bevelled fat and lit like the island: a warm lamp from the right, blue night from the left."""
import bpy, bmesh, math, random, sys, os
from mathutils import Vector, noise

ARGS = sys.argv[sys.argv.index('--') + 1:]
OUT, ONLY = ARGS[0], (ARGS[1].split(',') if len(ARGS) > 1 else None)

def clean():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    p = bpy.context.preferences.addons['cycles'].preferences
    try:
        p.compute_device_type = 'OPTIX'; p.get_devices()
        for d in p.devices: d.use = d.type == 'OPTIX'
        s.cycles.device = 'GPU'
    except Exception as e: print('cpu', e)
    s.cycles.samples = 96; s.cycles.use_denoising = True
    s.render.film_transparent = True
    s.view_settings.view_transform = 'Standard'
    s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.32, 0.4, 0.62, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.55
    def area(at, size, power, color):
        l = bpy.data.lights.new('l', 'AREA'); l.energy = power; l.size = size; l.color = color
        o = bpy.data.objects.new('l', l); o.location = at; o.rotation_euler = (Vector((0, 0, 0)) - Vector(at)).to_track_quat('-Z', 'Y').to_euler(); s.collection.objects.link(o)
    area((3.5, 3.6, 5), 2.5, 330, (1, 0.78, 0.52))
    area((-5, 3, 3), 3, 130, (0.55, 0.7, 1))
    return s

def rgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c) + (1,)

def material(name, wood, dark, paint=None, worn=0.5, seed=0, along='X', rough=0.62):
    m = bpy.data.materials.new(name); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n['Principled BSDF']; b.inputs['Roughness'].default_value = rough
    tc = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping'); l.new(tc.outputs['Object'], mp.inputs[0])
    mp.inputs['Location'].default_value = (seed * 3.1, seed * 1.7, 0)
    mp.inputs['Scale'].default_value = (0.35, 2.6, 1) if along == 'X' else (2.6, 0.35, 1)
    g = n.new('ShaderNodeTexNoise'); g.inputs['Scale'].default_value = 2.2; g.inputs['Detail'].default_value = 1.5; g.inputs['Distortion'].default_value = 0.6
    l.new(mp.outputs[0], g.inputs['Vector'])
    r = n.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = 0.36; r.color_ramp.elements[1].position = 0.64
    r.color_ramp.elements[0].color = rgb(dark); r.color_ramp.elements[1].color = rgb(wood)
    l.new(g.outputs['Fac'], r.inputs[0]); color = r.outputs[0]
    if paint:
        # Paint rubs off along edges, and in long soft strokes with the grain.
        geo = n.new('ShaderNodeVertexColor'); geo.layer_name = 'edge'
        w = n.new('ShaderNodeTexNoise'); w.inputs['Scale'].default_value = 3.4; w.inputs['Detail'].default_value = 2
        l.new(mp.outputs[0], w.inputs['Vector'])
        add = n.new('ShaderNodeMath'); add.operation = 'MULTIPLY_ADD'; add.inputs[1].default_value = 1.1
        l.new(w.outputs['Fac'], add.inputs[0]); l.new(geo.outputs[0], add.inputs[2])
        k = n.new('ShaderNodeValToRGB'); k.color_ramp.elements[0].position = 1.0 - 0.36 * worn; k.color_ramp.elements[1].position = min(1, 1.05 - 0.36 * worn)
        half = n.new('ShaderNodeMath'); half.operation = 'MULTIPLY'; half.inputs[1].default_value = 0.62
        l.new(add.outputs[0], half.inputs[0]); k.color_ramp.elements[0].position = 0.6; k.color_ramp.elements[1].position = 0.64
        l.new(half.outputs[0], k.inputs[0])
        t = n.new('ShaderNodeMixRGB'); t.blend_type = 'MULTIPLY'; t.inputs[0].default_value = 0.25; t.inputs[1].default_value = rgb(paint); l.new(r.outputs[0], t.inputs[2])
        soft = n.new('ShaderNodeMixRGB'); soft.inputs[0].default_value = 0.82; l.new(t.outputs[0], soft.inputs[1]); soft.inputs[2].default_value = rgb(paint)
        x = n.new('ShaderNodeMixRGB'); l.new(k.outputs[0], x.inputs[0]); l.new(soft.outputs[0], x.inputs[1]); l.new(r.outputs[0], x.inputs[2]); color = x.outputs[0]
    l.new(color, b.inputs['Base Color'])
    return m

def outline(w, h, seed, point=0, rag=0.05, cuts=2):
    """A hand-sawn rectangle: no two corners alike, a point at one end if wanted, a few notches."""
    R = random.Random(seed); j = lambda k=1: R.uniform(-rag, rag) * k
    a, b = w / 2, h / 2
    pts = [(-a + j(), -b + j())]
    for i in range(1, 4): pts.append((-a + w * i / 4 + j(), -b + j(0.5)))
    if point: pts += [(a - point + j(), -b + j()), (a + j(0.5), j()), (a - point + j(), b + j())]
    else: pts += [(a + j(), -b + j()), (a + j(1.4), b * 0.1 + j()), (a + j(), b + j())]
    for i in range(3, 0, -1): pts.append((-a + w * i / 4 + j(), b + j(0.5)))
    pts.append((-a + j(), b + j())); pts.append((-a + j(1.6), b * -0.1 + j()))
    # Notches at the ends, where a board splits.
    out = []
    for i, p in enumerate(pts):
        out.append(p)
        q = pts[(i + 1) % len(pts)]
        if cuts and abs(p[0] - q[0]) < 0.22 * w and abs(p[0]) > a * 0.8 and not point or (cuts and p[0] < -a * 0.8 and q[0] < -a * 0.8):
            m = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + j()); s = 1 if m[0] < 0 else -1; g = h * 0.045
            d = -1 if q[1] < p[1] else 1
            out += [(m[0], m[1] - g * d), (m[0] + s * R.uniform(0.1, 0.22) * h, m[1]), (m[0], m[1] + g * d)]
    return out

def slab(pts, thick, mat, bevel=0.07, wave=0.018, seed=0, along='X', z=0, name='slab'):
    from mathutils.geometry import tessellate_polygon
    n = 7
    # Resample so the bevel can bend with the outline.
    ring = []
    for i, p in enumerate(pts):
        q = pts[(i + 1) % len(pts)]; d = math.dist(p, q); k = max(1, int(d / 0.05))
        ring += [(p[0] + (q[0] - p[0]) * t / k, p[1] + (q[1] - p[1]) * t / k) for t in range(k)]
    # Round every corner a little.
    for _ in range(3): ring = [((ring[i - 1][0] + 2 * r[0] + ring[(i + 1) % len(ring)][0]) / 4, (ring[i - 1][1] + 2 * r[1] + ring[(i + 1) % len(ring)][1]) / 4) for i, r in enumerate(ring)]
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    sp = cu.splines.new('POLY'); sp.points.add(len(ring) - 1); sp.use_cyclic_u = True
    for i, r in enumerate(ring): sp.points[i].co = (r[0], r[1], 0, 1)
    cu.extrude = thick / 2 - bevel * 0.9; cu.bevel_depth = bevel; cu.bevel_resolution = 6; cu.offset = -bevel
    o = bpy.data.objects.new(name, cu); bpy.context.scene.collection.objects.link(o); o.location.z = z
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.convert(target='MESH')
    re = o.modifiers.new('r', 'REMESH'); re.mode = 'VOXEL'; re.voxel_size = 0.013; re.use_smooth_shade = True
    sm = o.modifiers.new('s', 'SMOOTH'); sm.factor = 0.5; sm.iterations = 6
    bpy.ops.object.modifier_apply(modifier='r'); bpy.ops.object.modifier_apply(modifier='s')
    me = o.data; col = me.color_attributes.new('edge', 'FLOAT_COLOR', 'POINT')
    s2 = seed * 7.3
    for i, v in enumerate(me.vertices):
        x, y, zz = v.co
        near = min(math.hypot(x - r[0], y - r[1]) for r in ring[::2])
        e = max(0, 1 - near / (bevel * 1.5)); col.data[i].color = (e * 0.75, e * 0.75, e * 0.75, 1)
        u, t = (x, y) if along == 'X' else (y, x)
        # The grain stands up in a few long soft ridges.
        k = noise.noise(Vector((u * 0.55 + s2, t * 5.5, s2))) + 0.5 * noise.noise(Vector((u * 0.9, t * 11 + s2, 3)))
        if zz > 0: v.co.z += wave * k * min(1, near / bevel)
        v.co.z += 0.04 * noise.noise(Vector((x * 0.8 + s2, y * 0.8, 0)))
    me.materials.clear(); me.materials.append(mat)
    for f in me.polygons: f.use_smooth = True
    return o

def nail(x, y, z, r=0.055):
    m = bpy.data.materials.get('nail') or material('nail', '#6d6a6c', '#4a4648', rough=0.4)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(x, y, z), segments=32, ring_count=16); o = bpy.context.object
    o.scale.z = 0.55; bpy.ops.object.shade_smooth(); o.data.materials.append(m)

def rope(points, r=0.05):
    """Two strands wound round each other along a line of points."""
    m = bpy.data.materials.get('rope') or material('rope', '#b08a55', '#8a6638', rough=0.8)
    P = [Vector(p) for p in points]; L = [0]
    for a, b in zip(P, P[1:]): L.append(L[-1] + (b - a).length)
    def at(d):
        for i in range(len(P) - 1):
            if d <= L[i + 1]: return P[i].lerp(P[i + 1], (d - L[i]) / max(1e-6, L[i + 1] - L[i])), (P[i + 1] - P[i]).normalized()
        return P[-1], (P[-1] - P[-2]).normalized()
    for s in (0, 1, 2):
        cu = bpy.data.curves.new('rope', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r * 0.62; cu.bevel_resolution = 6
        k = int(L[-1] / 0.015); sp = cu.splines.new('POLY'); sp.points.add(k)
        for i in range(k + 1):
            d = L[-1] * i / k; p, t = at(d); a = d / (r * 5.2) * 2 * math.pi + s * 2.0944
            n1 = t.cross(Vector((0, 0, 1))); n1 = n1.normalized() if n1.length > 1e-3 else Vector((1, 0, 0)); n2 = t.cross(n1)
            q = p + (n1 * math.cos(a) + n2 * math.sin(a)) * r * 0.55; sp.points[i].co = (*q, 1)
        o = bpy.data.objects.new('rope', cu); bpy.context.scene.collection.objects.link(o); cu.materials.append(m)

def shoot(name, w, h, px):
    s = bpy.context.scene
    c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.ortho_scale = max(w, h)
    o = bpy.data.objects.new('c', c); o.location = (0, 0, 10); s.collection.objects.link(o); s.camera = o
    s.render.resolution_x = px; s.render.resolution_y = round(px * h / w)
    s.render.filepath = os.path.join(OUT, name + '.png'); bpy.ops.render.render(write_still=True)

WOOD, DARK, GOLD = '#93603c', '#6d4229', '#efa437'

def play():
    m = material('m', '#8a5836', '#6a4128', paint=GOLD, seed=1)
    slab(outline(4.0, 1.22, 4, rag=0.075), 0.34, m, bevel=0.12, seed=1, wave=0.024)
    nail(-1.72, 0.3, 0.2, 0.075); nail(1.7, -0.22, 0.2, 0.075)
    shoot('play', 4.4, 1.56, 1100)
def plank(i, seed, w=3.0, point=0):
    def go():
        m = material('m', WOOD, DARK, seed=seed)
        slab(outline(w, 0.78, seed, point=point, rag=0.055), 0.26, m, bevel=0.09, seed=seed)
        nail(-w / 2 + 0.24, 0.12, 0.16, 0.055)
        if not point: nail(w / 2 - 0.24, -0.1, 0.16, 0.055)
        shoot(i, w + 0.3, 1.08, round((w + 0.3) * 250))
    return go
def round_():
    pts = [(math.cos(a) * (0.62 + 0.03 * math.sin(a * 3 + 1) + 0.02 * math.sin(a * 5)), math.sin(a) * (0.6 + 0.03 * math.sin(a * 2))) for a in [i * math.pi / 24 for i in range(48)]]
    bark = material('bark', '#5d3c2a', '#452a1e', seed=4); slab(pts, 0.26, bark, bevel=0.09, seed=5, wave=0)
    m = material('m', '#a87449', '#8a5a37', seed=6); slab([(x * 0.84, y * 0.84) for x, y in pts], 0.2, m, bevel=0.05, seed=6, z=0.07, wave=0.008)
    shoot('round', 1.5, 1.5, 300)
def paper():
    m = material('m', '#ead7ad', '#dcc393', seed=3, rough=0.9)
    slab(outline(4.0, 2.7, 9, rag=0.05, cuts=0), 0.07, m, bevel=0.028, seed=3, wave=0.004)
    shoot('paper', 4.3, 3.0, 1000)
def slot():
    m = material('m', '#ead7ad', '#dcc393', seed=8, rough=0.9)
    slab(outline(1.0, 1.22, 12, rag=0.05, cuts=0), 0.08, m, bevel=0.03, seed=3, wave=0.004); nail(0.0, 0.48, 0.08, 0.05)
    shoot('slot', 1.2, 1.42, 260)
def post():
    m = material('m', '#80543a', '#5c3a28', seed=9, along='Y')
    slab([(-0.2, -4), (0.22, -4), (0.19, -2), (0.23, 0), (0.17, 2), (0.21, 3.6), (0.05, 4.0), (-0.16, 3.85), (-0.21, 2), (-0.17, 0), (-0.23, -2)], 0.42, m, bevel=0.17, seed=9, along='Y')
    shoot('post', 0.8, 8.4, 200)
def hang():
    rope([(0, -3, 0), (0, 3, 0)], 0.055); shoot('rope', 0.3, 6, 60)

PIECES = {'play': play, 'plank-1': plank('plank-1', 21), 'plank-2': plank('plank-2', 35), 'plank-3': plank('plank-3', 52, 3.9), 'arrow': plank('arrow', 44, 3.0, 0.42), 'round': round_, 'paper': paper, 'slot': slot, 'post': post, 'rope': hang}
for name, make in PIECES.items():
    if ONLY and name not in ONLY: continue
    clean(); make(); print('made', name)
