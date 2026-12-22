"""Materials, objects, scattering, light and rendering in Blender."""
import contextlib
import fcntl
import json
import math
import os
import pickle
import subprocess
import sys
import tempfile
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import cook  # noqa: E402

# Models are made with y up; Blender has z up.
TO_Z = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


def P(x, y, z):
    """A place given with y up."""
    return Vector((x, -z, y))


def rgb(h, k=1.0):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) * k for x in c) + (1.0,)


# --- Node shorthand -------------------------------------------------------------------------------

class G:
    def __init__(self, tree):
        self.t = tree
        tree.nodes.clear()

    def __call__(self, kind, _out=0, _props=None, **inputs):
        n = self.t.nodes.new(kind)
        for k, val in (_props or {}).items():
            setattr(n, k, val)
        for k, val in inputs.items():
            key = int(k[1:]) if k[0] == '_' and k[1:].isdigit() else k.replace('_', ' ')
            self.set(n, key, val)
        return n.outputs[_out]

    def set(self, n, key, val):
        s = n.inputs[key]
        if isinstance(val, bpy.types.NodeSocket):
            self.t.links.new(val, s)
        elif isinstance(val, bpy.types.Node):
            self.t.links.new(val.outputs[0], s)
        else:
            if s.type == 'RGBA' and len(val) == 3:
                val = (*val, 1)
            s.default_value = val

    def math(self, op, a, b=0.0, c=0.0, clamp=False):
        return self('ShaderNodeMath', _props={'operation': op, 'use_clamp': clamp}, _0=a, _1=b, _2=c)

    def step(self, x, lo, hi, a=0.0, b=1.0):
        return self('ShaderNodeMapRange', _props={'interpolation_type': 'SMOOTHSTEP'}, Value=x, From_Min=lo, From_Max=hi, To_Min=a, To_Max=b)

    def mix(self, f, a, b, mode='MIX'):
        n = self.t.nodes.new('ShaderNodeMix')
        n.data_type = 'RGBA'
        n.blend_type = mode
        self.set(n, 0, f)
        self.set(n, 6, a)
        self.set(n, 7, b)
        return n.outputs[2]

    def noise(self, vec, scale, detail=3, rough=0.5, out=0):
        n = self.t.nodes.new('ShaderNodeTexNoise')
        self.set(n, 'Vector', vec)
        self.set(n, 'Scale', scale)
        self.set(n, 'Detail', detail)
        self.set(n, 'Roughness', rough)
        return n.outputs[out]

    def attr(self, name, out='Fac', kind='GEOMETRY'):
        n = self.t.nodes.new('ShaderNodeAttribute')
        n.attribute_name = name
        n.attribute_type = kind
        return n.outputs[out]

    def scale(self, vec, s):
        return self('ShaderNodeMapping', Vector=vec, Scale=s if hasattr(s, '__len__') else (s, s, s))


_mats = {}


def material(spec):
    if spec in _mats:
        return _mats[spec]
    m = bpy.data.materials.new(spec[:60])
    g = G(m.node_tree)
    kind, _, rest = spec.partition(':')
    hexc, _, opt = rest.partition(':')
    out = m.node_tree.nodes.new('ShaderNodeOutputMaterial')
    shader = MAKERS[kind](g, hexc, opt, out)
    if shader is not None:
        m.node_tree.links.new(shader, out.inputs[0])
    _mats[spec] = m
    return m


def _obj(g):
    return g('ShaderNodeTexCoord', _out=3)


def _edges(g, col, light=0.35, dark=0.6, lo=0.44, hi=0.56):
    """Worn, paler ridges and darker creases, like a hand-painted film model."""
    p = g('ShaderNodeNewGeometry', _out=7)
    c = g.mix(g.step(p, 0.5, hi, 0, light), col, g.mix(1.0, col, (1.9, 1.85, 1.8, 1), 'MULTIPLY'))
    return g.mix(g.step(p, lo, 0.5, dark, 0), c, g.mix(1.0, col, (0.28, 0.25, 0.27, 1), 'MULTIPLY'))


def _tint(g, col, vec, scale=3.0, amount=0.25):
    n = g.noise(vec, scale, 4)
    lo = tuple(1 - amount for _ in range(3)) + (1,)
    hi = tuple(1 + amount for _ in range(3)) + (1,)
    return g.mix(1.0, col, g.mix(g.step(n, 0.35, 0.65), lo, hi), 'MULTIPLY')


def _bump(g, height, strength, dist, normal=None):
    k = dict(Strength=strength, Distance=dist, Height=height)
    if normal is not None:
        k['Normal'] = normal
    return g('ShaderNodeBump', **k)


def _weave(g, vec, freq):
    s = g('ShaderNodeSeparateXYZ', Vector=vec)
    t = s.node
    a = g.math('SINE', g.math('MULTIPLY', g.math('ADD', t.outputs[0], g.math('MULTIPLY', t.outputs[1], 0.5)), freq))
    b = g.math('SINE', g.math('MULTIPLY', t.outputs[2], freq))
    # Mostly soft fibre: a strong weave shows as steps where cloth turns along an axis.
    fibre = g.math('SUBTRACT', g.math('MULTIPLY', g.noise(vec, 230, 2, 0.6), 2), 1)
    return g.math('ADD', g.math('MULTIPLY', g.math('MULTIPLY', a, b), 0.1), g.math('MULTIPLY', fibre, 0.55))


def m_skin(g, h, o, out):
    v = _obj(g)
    c = tuple(min(1, x * k) for x, k in zip(rgb(h), (1.12, 1.2, 1.25, 1)))
    col = g.mix(g.step(g.noise(v, 5, 2), 0.35, 0.7, 0, 0.35), c, g.mix(1.0, c, (1.12, 0.8, 0.76, 1), 'MULTIPLY'))
    b = _bump(g, g.noise(v, 90, 2), 0.04, 0.004)
    return g('ShaderNodeBsdfPrincipled', Base_Color=col, Roughness=0.56, Specular_IOR_Level=0.35, Subsurface_Weight=0.4, Subsurface_Radius=(1.0, 0.35, 0.2), Subsurface_Scale=0.045, Coat_Weight=0.03, Coat_Roughness=0.45, Normal=b)


def m_dark(g, h, o, out):
    v = _obj(g)
    col = _edges(g, _tint(g, rgb(h), v, 6, 0.25), 0.35, 0.5)
    b = _bump(g, g.noise(v, 45, 4), 0.12, 0.01)
    return g('ShaderNodeBsdfPrincipled', Base_Color=col, Roughness=0.48, Subsurface_Weight=0.12, Subsurface_Radius=(1, 0.3, 0.2), Subsurface_Scale=0.03, Normal=b)


def _cloth(g, col, weave, strength, rough=0.85, sheen=0.25):
    v = _obj(g)
    col = _edges(g, _tint(g, col, v, 4, 0.12), 0.18, 0.45)
    b = _bump(g, _weave(g, v, weave), strength, 0.0016)
    return g('ShaderNodeBsdfPrincipled', Base_Color=col, Roughness=rough, Sheen_Weight=sheen, Sheen_Roughness=0.4, Normal=b)


def m_cloth(g, h, o, out):
    return _cloth(g, rgb(h), 900, 0.12)


def m_canvas(g, h, o, out):
    return _cloth(g, rgb(h), 620, 0.22, 0.8, 0.12)


def m_knit(g, h, o, out):
    v = _obj(g)
    return _cloth(g, rgb(h), 420, 0.5, 0.95, 0.5)


def m_wool(g, h, o, out):
    v = _obj(g)
    b = _bump(g, g.noise(v, 120, 4, 0.7), 0.8, 0.006)
    return g('ShaderNodeBsdfPrincipled', Base_Color=_edges(g, rgb(h), 0.4, 0.7), Roughness=1.0, Sheen_Weight=0.6, Normal=b)


def m_coat(g, h, o, out):
    v = _obj(g)
    col = _edges(g, _tint(g, rgb(h), v, 4, 0.1), 0.2, 0.5)
    return g('ShaderNodeBsdfPrincipled', Base_Color=col, Roughness=0.42, Coat_Weight=0.15, Coat_Roughness=0.3, Normal=_bump(g, g.noise(v, 60, 3), 0.05, 0.004))


def m_burlap(g, h, o, out):
    """The killers' old cloth: coarse weave, stains, paler ridges."""
    v = _obj(g)
    c = rgb(h)
    col = g.mix(g.step(g.noise(v, 2.0, 3, 0.5), 0.38, 0.72, 0, 0.45), c, g.mix(1.0, c, (0.62, 0.55, 0.5, 1), 'MULTIPLY'))
    col = g.mix(g.step(g.noise(v, 5, 3), 0.55, 0.78, 0, 0.2), col, g.mix(1.0, c, (1.35, 1.28, 1.15, 1), 'MULTIPLY'))
    w = _weave(g, v, 860)
    col = g.mix(g.step(w, -0.4, 0.2, 0.2, 0), col, g.mix(1.0, col, (0.5, 0.45, 0.42, 1), 'MULTIPLY'))
    col = _edges(g, col, 0.4, 0.65)
    b = _bump(g, g.math('ADD', w, g.math('MULTIPLY', g.noise(v, 60, 3), 0.8)), 0.4, 0.002)
    return g('ShaderNodeBsdfPrincipled', Base_Color=col, Roughness=0.92, Sheen_Weight=0.15, Normal=b)


def m_stripes(g, h, o, out):
    v = _obj(g)
    s = g.math('ADD', g.attr('stripe'), g.math('MULTIPLY', g.math('SUBTRACT', g.noise(v, 5, 2), 0.5), 0.25))
    f = g.math('FRACT', g.math('MULTIPLY', s, 0.5))
    red, gold, line = rgb('7d2f2c'), rgb('a8822f'), rgb('4a5157')
    col = g.mix(g.math('GREATER_THAN', f, 0.5), red, gold)
    e = g.math('ABSOLUTE', g.math('SUBTRACT', g.math('FRACT', s), 0.5))
    col = g.mix(g.step(e, 0.415, 0.44), col, line)
    col = g.mix(g.step(g.noise(v, 2.8, 5, 0.6), 0.42, 0.7, 0, 0.6), col, g.mix(1.0, col, (0.42, 0.38, 0.36, 1), 'MULTIPLY'))
    col = g.mix(g.step(g.noise(v, 9, 4), 0.58, 0.75, 0, 0.35), col, rgb('8d7f66'))
    w = _weave(g, v, 860)
    col = _edges(g, col, 0.4, 0.65)
    b = _bump(g, g.math('ADD', w, g.math('MULTIPLY', g.noise(v, 60, 3), 0.8)), 0.35, 0.0028)
    return g('ShaderNodeBsdfPrincipled', Base_Color=col, Roughness=0.9, Sheen_Weight=0.15, Normal=b)


def m_print(g, h, o, out):
    """Drawn cloth: see prints.py."""
    im = bpy.data.images.load(os.path.join(cook.CACHE, f'print-{h}.png'), check_existing=True)
    vec = g('ShaderNodeCombineXYZ', X=g.attr('rx'), Y=g.attr('ry'), Z=g.attr('rz'))
    t = g('ShaderNodeSeparateXYZ', Vector=vec).node
    n = g('ShaderNodeNewGeometry', _out=1)
    # Front and sides are blended by which way the cloth faces.
    k = g('ShaderNodeSeparateXYZ', Vector=n).node
    size = 1 / 0.8
    a = g('ShaderNodeCombineXYZ', X=g.math('MULTIPLY', t.outputs[0], size), Y=g.math('MULTIPLY', t.outputs[1], size))
    b = g('ShaderNodeCombineXYZ', X=g.math('MULTIPLY', t.outputs[2], size), Y=g.math('MULTIPLY', t.outputs[1], size))
    ia = g('ShaderNodeTexImage', _props={'image': im}, Vector=a)
    ib = g('ShaderNodeTexImage', _props={'image': im}, Vector=b)
    f = g.step(g.math('SUBTRACT', g.math('ABSOLUTE', k.outputs[0]), g.math('ABSOLUTE', k.outputs[1])), 0.1, 0.25)
    col = g.mix(f, ia, ib)
    v = _obj(g)
    if h == 'faded':
        col = g.mix(g.step(g.noise(v, 2.6, 5, 0.6), 0.4, 0.68, 0, 0.65), col, g.mix(1.0, col, (0.45, 0.4, 0.36, 1), 'MULTIPLY'))
        w = _weave(g, v, 860)
        return g('ShaderNodeBsdfPrincipled', Base_Color=_edges(g, col, 0.4, 0.65), Roughness=0.92, Sheen_Weight=0.15, Normal=_bump(g, w, 0.35, 0.0028))
    return _cloth(g, col, 900, 0.1)


def m_leather(g, h, o, out):
    v = _obj(g)
    col = _edges(g, _tint(g, rgb(h), v, 5, 0.3), 0.55, 0.6)
    b = _bump(g, g.noise(v, 70, 4), 0.18, 0.004)
    return g('ShaderNodeBsdfPrincipled', Base_Color=col, Roughness=0.5, Coat_Weight=0.1, Coat_Roughness=0.4, Normal=b)


def _plain(rough, coat=0.0, metal=0.0, sss=0.0):
    def f(g, h, o, out):
        v = _obj(g)
        return g('ShaderNodeBsdfPrincipled', Base_Color=_edges(g, rgb(h), 0.25, 0.45), Roughness=rough, Metallic=metal, Coat_Weight=coat, Coat_Roughness=0.25, Subsurface_Weight=sss, Subsurface_Scale=0.02)
    return f


def m_hair(g, h, o, out):
    v = _obj(g)
    return g('ShaderNodeBsdfPrincipled', Base_Color=_edges(g, _tint(g, rgb(h), v, 8, 0.15), 0.3, 0.6), Roughness=0.5, Subsurface_Weight=0.08, Subsurface_Scale=0.02, Sheen_Weight=0.2)


def m_beard(g, h, o, out):
    """Matted, half turned to moss and mud."""
    v = _obj(g)
    c = rgb(h)
    col = g.mix(g.step(g.noise(v, 5, 4), 0.42, 0.66), c, rgb('4c4d26'))
    col = _edges(g, col, 0.6, 0.8)
    b = _bump(g, g.noise(g.scale(v, (60, 60, 9)), 1.6, 4, 0.6), 0.6, 0.006)
    return g('ShaderNodeBsdfPrincipled', Base_Color=col, Roughness=0.8, Normal=b)


def m_straw(g, h, o, out):
    v = _obj(g)
    s = g('ShaderNodeSeparateXYZ', Vector=v).node
    a = g.math('ARCTAN2', s.outputs[0], s.outputs[1])
    w = g.math('SINE', g.math('MULTIPLY', a, 160))
    col = _edges(g, _tint(g, rgb(h), v, 6, 0.18), 0.35, 0.8, 0.47, 0.53)
    return g('ShaderNodeBsdfPrincipled', Base_Color=col, Roughness=0.7, Normal=_bump(g, w, 0.25, 0.003))


def m_metal(g, h, o, out):
    v = _obj(g)
    return g('ShaderNodeBsdfPrincipled', Base_Color=_edges(g, rgb(h), 0.4, 0.6), Metallic=0.9, Roughness=g.step(g.noise(v, 12, 3), 0.3, 0.7, 0.28, 0.5))


def m_rust(g, h, o, out):
    v = _obj(g)
    f = g.step(g.noise(v, 7, 6, 0.65), 0.46, 0.6)
    col = g.mix(f, rgb(h), g.mix(g.step(g.noise(v, 22, 4), 0.4, 0.6), rgb('6b3018'), rgb('8f4a22')))
    b = _bump(g, g.noise(v, 28, 5, 0.65), 0.35, 0.008)
    return g('ShaderNodeBsdfPrincipled', Base_Color=_edges(g, col, 0.6, 0.6), Metallic=g.math('MULTIPLY', g.math('SUBTRACT', 1.0, f), 0.8), Roughness=g.math('ADD', g.math('MULTIPLY', f, 0.4), 0.4), Normal=b)


def m_wood(g, h, o, out):
    """Grain along one of the object's own axes."""
    v = _obj(g)
    long = {'x': 0, 'z': 1, 'y': 2}.get(o, 1)
    s = [26, 26, 26]
    s[long] = 1.6
    f = g.noise(g.scale(v, tuple(s)), 1.0, 5, 0.6)
    s2 = [7, 7, 7]
    s2[long] = 0.7
    big = g.noise(g.scale(v, tuple(s2)), 1.0, 3)
    c = rgb(h)
    col = g.mix(g.step(f, 0.35, 0.62), g.mix(1.0, c, (0.42, 0.36, 0.33, 1), 'MULTIPLY'), g.mix(1.0, c, (1.35, 1.25, 1.1, 1), 'MULTIPLY'))
    col = g.mix(g.step(big, 0.4, 0.65, 0, 0.45), col, g.mix(1.0, col, (0.55, 0.52, 0.55, 1), 'MULTIPLY'))
    # Sawn ends (attributes end and ring) are paler, with year rings.
    rings = g.math('SINE', g.math('MULTIPLY', g.attr('ring'), 330))
    cutc = g.mix(g.step(rings, -0.6, 0.8), g.mix(1.0, c, (1.0, 0.85, 0.7, 1), 'MULTIPLY'), g.mix(1.0, c, (2.1, 1.85, 1.5, 1), 'MULTIPLY'))
    col = g.mix(g.math('MULTIPLY', g.attr('end'), 0.85), col, cutc)
    return g('ShaderNodeBsdfPrincipled', Base_Color=_edges(g, col, 0.6, 0.75), Roughness=0.78, Normal=_bump(g, f, 0.55, 0.01))


def m_rope(g, h, o, out):
    v = _obj(g)
    b = _bump(g, g.noise(v, 90, 3), 0.4, 0.005)
    return g('ShaderNodeBsdfPrincipled', Base_Color=_edges(g, _tint(g, rgb(h), v, 9, 0.2), 0.5, 0.85), Roughness=0.85, Normal=b)


def m_mask(g, h, o, out):
    v = _obj(g)
    c = g.mix(g.step(g.noise(v, 7, 5, 0.6), 0.42, 0.7, 0, 0.55), rgb('d6d2c8'), rgb('8b857a'))
    c = _edges(g, c, 0.2, 0.7)
    c = g.mix(g.step(g.attr('crack'), 0.25, 0.7), c, rgb('241d1a'))
    c = g.mix(g.step(g.attr('ink'), 0.3, 0.7), c, rgb('100d0e'))
    return g('ShaderNodeBsdfPrincipled', Base_Color=c, Roughness=0.5, Subsurface_Weight=0.1, Subsurface_Scale=0.02, Normal=_bump(g, g.noise(v, 40, 4), 0.1, 0.004))


def m_eye(g, h, o, out):
    return g('ShaderNodeBsdfPrincipled', Base_Color=(0.9, 0.92, 0.95, 1), Roughness=0.25, Coat_Weight=0.5, Emission_Color=(0.92, 0.95, 1, 1), Emission_Strength=EYE['tourist'])


EYE = {'tourist': 0.22, 'killer': 4.5}


def m_glow(g, h, o, out):
    # Seen, but lighting nothing: the face around them stays black.
    return g('ShaderNodeEmission', Color=(1.0, 0.94, 0.82, 1), Strength=g.math('MULTIPLY', g('ShaderNodeLightPath'), EYE['killer']))


def m_void(g, h, o, out):
    return g('ShaderNodeBsdfPrincipled', Base_Color=rgb(h) if h else (0.004, 0.004, 0.005, 1), Roughness=0.9)


def m_lens(g, h, o, out):
    return g('ShaderNodeBsdfPrincipled', Base_Color=(0.02, 0.02, 0.024, 1), Roughness=0.08, Coat_Weight=1.0)


def m_leafy(g, h, o, out):
    """Leaves: light comes through them. Paler along the ribs (attribute rib), browner at the rim."""
    v = _obj(g)
    r = g('ShaderNodeObjectInfo', _out='Random')
    c = rgb(h)
    col = g.mix(g.step(r, 0, 1, 0, 0.6), c, g.mix(1.0, c, (1.25, 1.02, 0.55, 1), 'MULTIPLY'))
    col = g.mix(g.step(g.noise(v, 3, 3), 0.35, 0.7, 0, 0.5), col, g.mix(1.0, c, (0.55, 0.72, 0.62, 1), 'MULTIPLY'))
    col = g.mix(g.math('MULTIPLY', g.attr('rib'), 0.6), col, g.mix(1.0, c, (2.4, 2.0, 1.2, 1), 'MULTIPLY'))
    col = g.mix(g.math('MULTIPLY', g.attr('rim'), 0.45), col, rgb('7a5a24'))
    b = g('ShaderNodeBsdfPrincipled', Base_Color=col, Roughness=0.62, Specular_IOR_Level=0.22)
    t = g('ShaderNodeBsdfTranslucent', Color=g.mix(1.0, col, (1.5, 1.6, 0.7, 1), 'MULTIPLY'))
    return g('ShaderNodeMixShader', _0=0.28, _1=b, _2=t)


def m_moss(g, h, o, out):
    r = g('ShaderNodeObjectInfo', _out='Random')
    p = g('ShaderNodeObjectInfo', _out='Location')
    big = g.noise(p, 0.55, 3)
    col = g.mix(g.step(big, 0.35, 0.65), rgb('55611a'), rgb('9a9a30'))
    col = g.mix(g.math('MULTIPLY', r, 0.5), col, rgb('6f7a26'))
    col = g.mix(g.math('MULTIPLY', g.attr('along'), 0.55), col, g.mix(1.0, col, (1.9, 1.75, 1.0, 1), 'MULTIPLY'))
    b = g('ShaderNodeBsdfPrincipled', Base_Color=col, Roughness=0.8, Sheen_Weight=0.3)
    t = g('ShaderNodeBsdfTranslucent', Color=g.mix(1.0, col, (1.4, 1.4, 0.7, 1), 'MULTIPLY'))
    return g('ShaderNodeMixShader', _0=0.3, _1=b, _2=t)


def m_mossbed(g, h, o, out):
    v = _obj(g)
    col = g.mix(g.step(g.noise(v, 1.2, 4), 0.35, 0.65), rgb('343f14'), rgb('5f6524'))
    return g('ShaderNodeBsdfPrincipled', Base_Color=_edges(g, col, 0.4, 0.7), Roughness=0.95, Sheen_Weight=0.4, Normal=_bump(g, g.noise(v, 14, 5, 0.65), 0.9, 0.06))


def m_stone(g, h, o, out):
    """Mauve-brown stone, painted rather than photographed. Attribute moss tints it green."""
    v = _obj(g)
    c = rgb(h)
    col = g.mix(g.step(g.noise(v, 0.6, 4), 0.38, 0.62), g.mix(1.0, c, (0.6, 0.6, 0.72, 1), 'MULTIPLY'), g.mix(1.0, c, (1.25, 1.18, 1.08, 1), 'MULTIPLY'))
    # Paler scuffs and darker stains, soft like brush marks.
    col = g.mix(g.step(g.noise(v, 2.1, 6, 0.62), 0.54, 0.66, 0, 0.5), col, g.mix(1.0, c, (0.42, 0.4, 0.46, 1), 'MULTIPLY'))
    col = g.mix(g.step(g.noise(g.scale(v, (3.1, 3.1, 1.0)), 1.0, 5, 0.6), 0.58, 0.7, 0, 0.45), col, g.mix(1.0, c, (1.55, 1.45, 1.35, 1), 'MULTIPLY'))
    vo = g.t.nodes.new('ShaderNodeTexVoronoi')
    vo.feature = 'DISTANCE_TO_EDGE'
    warp = g('ShaderNodeVectorMath', _props={'operation': 'ADD'}, _0=v, _1=g('ShaderNodeVectorMath', _props={'operation': 'SCALE'}, _0=g.noise(v, 1.6, 4, out=1), Scale=0.9))
    g.set(vo, 'Vector', warp)
    g.set(vo, 'Scale', 0.75)
    crack = g.math('MULTIPLY', g.step(vo.outputs[0], 0.0, 0.022, 1, 0), g.step(g.noise(v, 0.9, 2), 0.5, 0.6))
    col = g.mix(g.math('MULTIPLY', crack, 0.75), col, g.mix(1.0, c, (0.2, 0.18, 0.22, 1), 'MULTIPLY'))
    col = _edges(g, col, 0.6, 0.8, 0.46, 0.54)
    wet = g.math('MULTIPLY', g.attr('moss'), g.step(g.noise(v, 2.2, 4), 0.35, 0.6, 0.35, 1.0))
    col = g.mix(wet, col, rgb('565f20'))
    b = _bump(g, g.math('SUBTRACT', g.noise(v, 4.5, 7, 0.58), g.math('MULTIPLY', crack, 0.5)), 0.42, 0.06)
    return g('ShaderNodeBsdfPrincipled', Base_Color=col, Roughness=0.82, Normal=b)


def m_spirit(g, h, o, out):
    return g('ShaderNodeEmission', Color=rgb(h or '8dff5a'), Strength=float(o or 6))


def m_flame(g, h, o, out):
    """One of the three skins of a flame; its rim and its tip fade out."""
    a = g.attr('along')
    low, high, power, thin = {'out': ((1.0, 0.33, 0.004, 1), (1.0, 0.15, 0.0, 1), 1.5, 0.7), 'mid': ((1.0, 0.52, 0.02, 1), (1.0, 0.36, 0.005, 1), 2.6, 0.4), 'in': ((1.0, 0.8, 0.25, 1), (1.0, 0.62, 0.08, 1), 6.0, 0.15)}[o or 'mid']
    e = g('ShaderNodeEmission', Color=g.mix(g.step(a, 0.0, 0.8), low, high), Strength=g.step(a, 0.1, 1.0, power, power * 0.45))
    f = g('ShaderNodeLayerWeight', _out=1, Blend=0.5)
    clear = g.math('MAXIMUM', g.step(f, 0.12, 0.85), g.step(a, 0.55, 1.0, 0, 0.75))
    clear = g.math('MAXIMUM', clear, thin * 0.7)
    return g('ShaderNodeMixShader', _0=clear, _1=e, _2=g('ShaderNodeBsdfTransparent'))


def m_amber(g, h, o, out):
    """Old lantern glass, lit from inside."""
    lit = g('ShaderNodeEmission', Color=(1.0, 0.42, 0.1, 1), Strength=float(o or 1.6))
    gl = g('ShaderNodeBsdfGlossy', Color=(1, 0.9, 0.8, 1), Roughness=0.12)
    tr = g('ShaderNodeBsdfTransparent', Color=(1, 0.82, 0.55, 1))
    f = g('ShaderNodeLayerWeight', _out=1, Blend=0.3)
    a = g('ShaderNodeMixShader', _0=g.math('MULTIPLY', f, 0.35), _1=tr, _2=gl)
    return g('ShaderNodeMixShader', _0=0.22, _1=a, _2=lit)


def m_water(g, h, o, out):
    v = g('ShaderNodeNewGeometry', _out=0)
    n = g.math('ADD', g.noise(g.scale(v, (0.5, 1.1, 1)), 1.2, 4), g.math('MULTIPLY', g.noise(v, 5, 3), 0.18))
    return g('ShaderNodeBsdfPrincipled', Base_Color=rgb('06141c'), Roughness=0.09, IOR=1.33, Normal=_bump(g, n, 0.55, 0.25))


def m_ground(g, h, o, out):
    v = _obj(g)
    c = g.mix(g.step(g.noise(v, 0.5, 4), 0.38, 0.62), rgb('3d2b20'), rgb('5a4130'))
    m = g.step(g.noise(v, 0.35, 5, 0.6), 0.5, 0.62)
    c = g.mix(m, c, rgb('3b4219'))
    wet = g.step(g.noise(v, 0.28, 3), 0.55, 0.62)
    b = _bump(g, g.noise(v, 3.5, 7, 0.6), 0.5, 0.09)
    return g('ShaderNodeBsdfPrincipled', Base_Color=_edges(g, c, 0.4, 0.6), Roughness=g.step(wet, 0, 1, 0.88, 0.68), Specular_IOR_Level=0.3, Normal=b)


def m_moon(g, h, o, out):
    v = _obj(g)
    c = g.mix(g.step(g.noise(v, 1.5, 5, 0.6), 0.42, 0.62), (0.62, 0.72, 0.86, 1), (1.0, 1.0, 0.98, 1))
    return g('ShaderNodeEmission', Color=c, Strength=float(o or 3))


def m_flat(g, h, o, out):
    return g('ShaderNodeBsdfPrincipled', Base_Color=rgb(h), Roughness=0.9)


MAKERS = {k[2:]: f for k, f in list(globals().items()) if k.startswith('m_')}
MAKERS.update(vinyl=_plain(0.35, 0.3), plastic=_plain(0.3, 0.5), rubber=_plain(0.65), horn=_plain(0.35, 0.3), felt=m_burlap, twig=m_leather, bone=_plain(0.5, 0.1, 0, 0.2))


# --- Objects -----------------------------------------------------------------------------------------

def add_mesh(data, name='', coll=None, m=None, hide=False):
    """data: v, f, mat, optional m (4x4, y up) and a (point attributes)."""
    me = bpy.data.meshes.new(name or data['mat'])
    V = np.asarray(data['v'], np.float32)
    Z = np.column_stack([V[:, 0], -V[:, 2], V[:, 1]])
    Q = np.asarray(data['f'], np.int32)
    me.vertices.add(len(Z))
    me.vertices.foreach_set('co', Z.ravel())
    k = Q.shape[1]
    me.loops.add(Q.size)
    me.loops.foreach_set('vertex_index', Q.ravel())
    me.polygons.add(len(Q))
    me.polygons.foreach_set('loop_start', np.arange(len(Q), dtype=np.int32) * k)
    me.update(calc_edges=True)
    if data.get('smooth', True):
        me.shade_smooth()
    for n, a in data.get('a', {}).items():
        at = me.attributes.new(n, 'FLOAT', 'POINT')
        at.data.foreach_set('value', np.asarray(a, np.float32))
    me.materials.append(material(data['mat']))
    o = bpy.data.objects.new(name or data['mat'], me)
    (coll or bpy.context.scene.collection).objects.link(o)
    M = Matrix([list(r) for r in np.asarray(data.get('m', np.eye(4)))])
    o.matrix_world = (m or Matrix()) @ TO_Z @ M @ TO_Z.inverted()
    return o


def place(x=0, y=0, z=0, yaw=0.0, size=1.0, pitch=0.0, roll=0.0):
    """Where a model stands: y up, turned about its feet."""
    from sdf import at, turn, size as sz
    return TO_Z @ Matrix([list(r) for r in at(x, y, z) @ turn(pitch, yaw, roll) @ sz(size)]) @ TO_Z.inverted()


def cooked(jobs):
    """Makes models that are not in the cache yet, on all cores."""
    paths = [cook.path(j) for j in jobs]
    with tempfile.NamedTemporaryFile('w', suffix='.json', delete=False) as f:
        json.dump(jobs, f)
    subprocess.run(['/usr/bin/python3', os.path.join(HERE, 'cook.py'), f.name], check=True, env={**os.environ, 'OMP_NUM_THREADS': '1', 'OPENBLAS_NUM_THREADS': '1'})
    os.unlink(f.name)
    return [pickle.load(open(p, 'rb')) for p in paths]


def model(parts, m, name, coll=None):
    return [add_mesh(p, f'{name}-{i}', coll, m) for i, p in enumerate(parts)]


_hidden = None


def library(datas, name):
    """Meshes kept out of sight for scattering."""
    c = bpy.data.collections.new(name)
    objs = []
    for i, d in enumerate(datas):
        o = add_mesh(d, f'{name}-{i:02d}', c)
        objs.append(o)
    return c


def scatter(coll, pos, rot, scale, pick=None, name='scatter'):
    """Copies of a library on points. pos is (N, 3) with y up; rot is (N, 3, 3) with y up."""
    n = len(pos)
    if not n:
        return None
    me = bpy.data.meshes.new(name)
    me.vertices.add(n)
    pos = np.asarray(pos, np.float32)
    me.vertices.foreach_set('co', np.column_stack([pos[:, 0], -pos[:, 2], pos[:, 1]]).ravel())
    K = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)
    R = K @ np.asarray(rot, float) @ K.T
    # Euler angles, x then y then z.
    e = np.column_stack([np.arctan2(R[:, 2, 1], R[:, 2, 2]), -np.arcsin(np.clip(R[:, 2, 0], -1, 1)), np.arctan2(R[:, 1, 0], R[:, 0, 0])]).astype(np.float32)
    a = me.attributes.new('turn', 'FLOAT_VECTOR', 'POINT')
    a.data.foreach_set('vector', e.ravel())
    scale = np.asarray(scale, np.float32)
    if scale.ndim == 1:
        scale = np.repeat(scale[:, None], 3, 1)
    else:
        scale = np.column_stack([scale[:, 0], scale[:, 2], scale[:, 1]])
    a = me.attributes.new('size', 'FLOAT_VECTOR', 'POINT')
    a.data.foreach_set('vector', scale.astype(np.float32).ravel())
    a = me.attributes.new('pick', 'INT', 'POINT')
    a.data.foreach_set('value', np.asarray(pick if pick is not None else np.random.default_rng(1).integers(0, 999, n), np.int32))
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    t = bpy.data.node_groups.new(name, 'GeometryNodeTree')
    t.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    t.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    N = t.nodes.new
    gi, go = N('NodeGroupInput'), N('NodeGroupOutput')
    ci = N('GeometryNodeCollectionInfo')
    ci.inputs['Collection'].default_value = coll
    ci.inputs['Separate Children'].default_value = True
    ci.inputs['Reset Children'].default_value = True
    ip = N('GeometryNodeInstanceOnPoints')
    ip.inputs['Pick Instance'].default_value = True

    def named(kind, nm):
        x = N('GeometryNodeInputNamedAttribute')
        x.data_type = kind
        x.inputs['Name'].default_value = nm
        return x.outputs[0]
    L = t.links.new
    L(gi.outputs[0], ip.inputs['Points'])
    L(ci.outputs[0], ip.inputs['Instance'])
    L(named('INT', 'pick'), ip.inputs['Instance Index'])
    er = N('FunctionNodeEulerToRotation')
    L(named('FLOAT_VECTOR', 'turn'), er.inputs[0])
    L(er.outputs[0], ip.inputs['Rotation'])
    L(named('FLOAT_VECTOR', 'size'), ip.inputs['Scale'])
    L(ip.outputs[0], go.inputs[0])
    o.modifiers.new('scatter', 'NODES').node_group = t
    return o


# --- Light, camera, air ---------------------------------------------------------------------------------

def light(kind, pos, power, color, size=0.1, target=None, name='light', **kw):
    d = bpy.data.lights.new(name, kind)
    d.energy = power
    d.color = rgb(color)[:3] if isinstance(color, str) else color
    if kind == 'SUN':
        d.angle = size
    elif kind == 'AREA':
        d.shape = 'DISK'
        d.size = size
    else:
        d.shadow_soft_size = size
    for k, v in kw.items():
        setattr(d, k, v)
    o = bpy.data.objects.new(name, d)
    bpy.context.scene.collection.objects.link(o)
    o.location = P(*pos)
    if target:
        o.rotation_euler = (P(*target) - P(*pos)).to_track_quat('-Z', 'Y').to_euler()
    return o


def only(lamp, objs):
    """Keeps a lamp to some things."""
    c = bpy.data.collections.new(lamp.name + '-only')
    for o in objs:
        c.objects.link(o)
    lamp.light_linking.receiver_collection = c
    return lamp


def camera(pos, target, lens=35, focus=None, fstop=2.0, shift=(0, 0), name='camera', roll=0):
    d = bpy.data.cameras.new(name)
    d.lens = lens
    d.sensor_width = 36
    d.sensor_fit = 'AUTO'
    d.shift_x, d.shift_y = shift
    d.clip_end = 2000
    o = bpy.data.objects.new(name, d)
    bpy.context.scene.collection.objects.link(o)
    o.location = P(*pos)
    q = (P(*target) - P(*pos)).to_track_quat('-Z', 'Y')
    o.rotation_euler = q.to_euler()
    if focus:
        d.dof.use_dof = True
        d.dof.focus_distance = (P(*focus) - P(*pos)).length
        d.dof.aperture_fstop = fstop
    return o


def air(density, color, lo, hi, ground=0.0, fall=1.0, aniso=0.35, patchy=0.0):
    """Mist in a box; thicker near the ground if wanted."""
    V = np.array([[x, y, z] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])], float)
    Q = np.array([[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]])
    m = bpy.data.materials.new('air')
    g = G(m.node_tree)
    out = m.node_tree.nodes.new('ShaderNodeOutputMaterial')
    den = density
    if ground or patchy:
        pos = g('ShaderNodeNewGeometry', _out=0)
        z = g('ShaderNodeSeparateXYZ', Vector=pos).node.outputs[2]
        den = g.math('ADD', density, g.math('MULTIPLY', ground, g.math('EXPONENT', g.math('MULTIPLY', g.math('MAXIMUM', z, 0.0), -1.0 / fall))))
        if patchy:
            n = g.noise(g.scale(pos, (0.16, 0.16, 0.42)), 1.0, 2)
            den = g.math('MULTIPLY', den, g.step(n, 0.5 - 0.28, 0.5 + 0.25, 1 - patchy, 1 + patchy))
    s = g('ShaderNodeVolumeScatter', Color=rgb(color) if isinstance(color, str) else color, Density=den, Anisotropy=aniso)
    m.node_tree.links.new(s, out.inputs[1])
    _mats['air!'] = m
    o = add_mesh({'v': V, 'f': Q, 'mat': 'air!', 'smooth': False}, 'air')
    return o


def sky(top='0b1a33', low='22415f', moon_dir=None, glow=1.0, clouds=0.6, strength=1.0, tint='6d8fb5'):
    w = bpy.data.worlds.new('night')
    bpy.context.scene.world = w
    g = G(w.node_tree)
    out = w.node_tree.nodes.new('ShaderNodeOutputWorld')
    d = g('ShaderNodeTexCoord', _out=0)
    z = g('ShaderNodeSeparateXYZ', Vector=d).node.outputs[2]
    col = g.mix(g.step(z, -0.02, 0.55), rgb(low), rgb(top))
    n = g.noise(g.scale(d, (2.2, 2.2, 5.5)), 1.5, 6, 0.55)
    cl = g.step(n, 0.42, 0.72)
    if moon_dir:
        m = Vector(P(*moon_dir)).normalized()
        dot = g('ShaderNodeVectorMath', _out=1, _props={'operation': 'DOT_PRODUCT'}, _0=d, _1=m)
        a = g.math('SUBTRACT', 1.0, dot)
        halo = g.math('ADD', g.math('MULTIPLY', g.math('EXPONENT', g.math('MULTIPLY', a, -260.0)), 0.55 * glow), g.math('MULTIPLY', g.math('EXPONENT', g.math('MULTIPLY', a, -16.0)), 0.22 * glow))
        lit = g.math('MULTIPLY', halo, g.math('ADD', 0.35, g.math('MULTIPLY', cl, 1.6)))
        col = g.mix(1.0, col, g.mix(lit, (0, 0, 0, 1), rgb(tint)), 'ADD')
    col = g.mix(g.math('MULTIPLY', cl, clouds), col, g.mix(1.0, col, (1.7, 1.65, 1.6, 1), 'MULTIPLY'))
    w.node_tree.links.new(g('ShaderNodeBackground', Color=col, Strength=strength), out.inputs[0])
    return w


# --- Rendering ---------------------------------------------------------------------------------------------

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()


def setup(w, h, samples, look='AgX - High Contrast', exposure=0.0):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    c = s.cycles
    p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = 'OPTIX'
    p.get_devices()
    for d in p.devices:
        d.use = d.type == 'OPTIX'
    c.device = 'GPU'
    c.samples = samples
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.012
    c.use_denoising = True
    c.denoiser = 'OPENIMAGEDENOISE'
    c.denoising_use_gpu = True
    c.max_bounces = 7
    c.diffuse_bounces = 3
    c.glossy_bounces = 3
    c.transmission_bounces = 4
    c.transparent_max_bounces = 12
    c.volume_bounces = 1
    c.sample_clamp_indirect = 4
    c.sample_clamp_direct = 0
    c.blur_glossy = 1.0
    c.caustics_reflective = c.caustics_refractive = False
    s.render.resolution_x, s.render.resolution_y = w, h
    s.render.resolution_percentage = 100
    s.render.use_persistent_data = False
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = look
    s.view_settings.exposure = exposure
    s.render.image_settings.file_format = 'OPEN_EXR'
    s.render.image_settings.color_depth = '16'
    return s


def _blur(a, sigma):
    """Wide soft blur by shrinking first."""
    k = max(1, int(sigma / 3))
    h, w = a.shape[:2]
    H, W = h // k * k, w // k * k
    s = a[:H, :W].reshape(H // k, k, W // k, k, -1).mean((1, 3))
    r = sigma / k
    n = int(r * 3) + 1
    g = np.exp(-0.5 * (np.arange(-n, n + 1) / r) ** 2)
    g /= g.sum()
    for ax in (0, 1):
        q = np.pad(s, [(n, n) if i == ax else (0, 0) for i in range(3)], mode='edge')
        s = sum(g[i] * np.take(q, np.arange(s.shape[ax]) + i, axis=ax) for i in range(2 * n + 1))
    # Back up, smoothly.
    y = np.clip((np.arange(h) + 0.5) / k - 0.5, 0, s.shape[0] - 1.001)
    x = np.clip((np.arange(w) + 0.5) / k - 0.5, 0, s.shape[1] - 1.001)
    y0, x0 = y.astype(int), x.astype(int)
    fy, fx = (y - y0)[:, None, None], (x - x0)[None, :, None]
    t = s[y0][:, x0] * (1 - fx) + s[y0][:, x0 + 1] * fx
    b = s[y0 + 1][:, x0] * (1 - fx) + s[y0 + 1][:, x0 + 1] * fx
    return t * (1 - fy) + b * fy


@contextlib.contextmanager
def gpu():
    """Shares the graphics card with whoever else is taking pictures: one of four places, none while speed is measured.
    Started through ~/.local/share/totem-climb/gpu-turn (as it should be, it also waits for a cool card), the place is already held."""
    if os.environ.get('SHOOT_LOCKED'):
        yield
        return
    files = [open('/tmp/hungry-totem-gpu-gate.lock', 'a'), open('/tmp/hungry-totem-gpu.lock', 'a')]
    fcntl.flock(files[0], fcntl.LOCK_SH)
    fcntl.flock(files[1], fcntl.LOCK_SH)
    files.pop(0).close()
    got = None
    while not got:
        for i in range(4):
            f = open(f'/tmp/hungry-totem-gpu-{i}.lock', 'a')
            try:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                got = f
                break
            except BlockingIOError:
                f.close()
        else:
            time.sleep(1)
    try:
        yield
    finally:
        got.close()
        files[0].close()


def render(cam, path, grade=None, alpha=False):
    """Renders (or, with 'again' in the grade, takes the last render), then adds glow round bright things, a soft vignette and the film look."""
    s = bpy.context.scene
    s.camera = cam
    s.render.film_transparent = alpha
    raw = path + '.exr'
    s.render.filepath = raw
    for go in range(6 if not grade.get('again') else 0):
        try:
            with gpu():
                bpy.ops.render.render(write_still=True)
            break
        except RuntimeError as e:  # the card is shared and may be full for a moment
            print('again:', e, flush=True)
            s.cycles.denoising_use_gpu = False
            time.sleep(15)
    return develop(raw, path, grade or {}, alpha)


def develop(raw, path, grade, alpha=False):
    s = bpy.context.scene
    im = bpy.data.images.load(raw, check_existing=False)
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(h, w, 4)
    c = np.maximum(np.nan_to_num(a[..., :3]), 0)
    if not alpha:
        u = h / 1000.0
        over = np.maximum(c - grade.get('over', 0.7), 0)
        over = over / (1 + over.max(2, keepdims=True) * 0.12)
        b = grade.get('bloom', 0.3)
        c = c + b * (0.5 * _blur(over, 5 * u) + 0.3 * _blur(over, 18 * u) + 0.2 * _blur(over, 60 * u))
        y, x = np.mgrid[0:h, 0:w]
        r2 = ((x / w - 0.5) ** 2 + (y / h - 0.5) ** 2) * 2
        c = c * (1 - grade.get('vignette', 0.3) * r2 ** 1.3)[..., None]
        shade = grade.get('shade')
        if shade:
            c = c * shade(x / w, 1 - y / h)[..., None]
    c = c * grade.get('gain', 1.0)
    lum = c @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    if not alpha:  # deeper darks, and night blue leaning to violet as on the style sheet
        c = c * np.clip((lum + 1e-5) / 0.16, 0.02, 1)[..., None] ** grade.get('deep', 0.28)
        cold = np.clip((c[..., 2] - c[..., 0]) / (c.max(2) + 1e-5), 0, 1)[..., None]
        c = c * (1 + cold * (np.array([1.12, 0.93, 0.95], np.float32) - 1))
        lum = c @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    c = np.maximum(lum[..., None] + (c - lum[..., None]) * grade.get('sat', 1.08), 0)
    a[..., :3] = c
    out = bpy.data.images.new('out', w, h, alpha=True, float_buffer=True)
    out.colorspace_settings.name = im.colorspace_settings.name
    if alpha:
        out.alpha_mode = im.alpha_mode
    else:
        a[..., 3] = 1
    out.pixels.foreach_set(a.ravel())
    out.update()
    st = s.render.image_settings
    st.file_format = 'PNG'
    st.color_mode = 'RGBA' if alpha else 'RGB'
    st.color_depth = '8'
    out.save_render(path, scene=s)
    st.file_format = 'OPEN_EXR'
    st.color_depth = '16'
    bpy.data.images.remove(im)
    bpy.data.images.remove(out)
    print('saved', path, flush=True)
    return path


def spot_on(cam, p):
    """Where a point (y up) falls in the picture, from the top left."""
    from bpy_extras.object_utils import world_to_camera_view
    q = world_to_camera_view(bpy.context.scene, cam, P(*p))
    return [round(q.x, 4), round(1 - q.y, 4)]


def m_bark(g, h, o, out):
    v = _obj(g)
    c = rgb(h)
    f = g.noise(g.scale(v, (5, 5, 0.9)), 1.0, 5, 0.6)
    col = g.mix(g.step(f, 0.35, 0.62), g.mix(1.0, c, (0.5, 0.42, 0.4, 1), 'MULTIPLY'), g.mix(1.0, c, (1.3, 1.15, 1.0, 1), 'MULTIPLY'))
    col = _edges(g, col, 0.4, 0.7)
    wet = g.math('MULTIPLY', g.attr('moss'), g.step(g.noise(v, 2.2, 4), 0.35, 0.6, 0.35, 1.0))
    col = g.mix(wet, col, rgb('49521d'))
    return g('ShaderNodeBsdfPrincipled', Base_Color=col, Roughness=0.8, Normal=_bump(g, f, 0.5, 0.05))


MAKERS['bark'] = m_bark


def m_tent(g, h, o, out):
    v = _obj(g)
    f = g.math('FRACT', g.math('MULTIPLY', g.attr('stripe'), 0.5))
    col = g.mix(g.step(g.math('ABSOLUTE', g.math('SUBTRACT', f, 0.5)), 0.24, 0.26), rgb('c9b48a'), rgb('7c2826'))
    col = g.mix(g.step(g.noise(v, 0.9, 5, 0.6), 0.42, 0.7, 0, 0.6), col, g.mix(1.0, col, (0.42, 0.38, 0.36, 1), 'MULTIPLY'))
    b = g('ShaderNodeBsdfPrincipled', Base_Color=col, Roughness=0.85)
    return g('ShaderNodeMixShader', _0=0.2, _1=b, _2=g('ShaderNodeBsdfTranslucent', Color=col))


MAKERS['tent'] = m_tent


def m_iris(g, h, o, out):
    """An old light deep in the stone: bright in the middle, gone at the rim."""
    r = g.attr('look')
    a = g.math('ADD', g.step(r, 0.10, 0.23, float(o or 6), 0), g.math('MULTIPLY', g.math('EXPONENT', g.math('MULTIPLY', g.math('MULTIPLY', r, r), -9.0)), 0.8))
    col = g.mix(g.step(r, 0.0, 0.3), (0.62, 1.0, 0.35, 1), rgb('4fae2c'))
    b = g('ShaderNodeBsdfPrincipled', Base_Color=rgb('39421f'), Roughness=0.7, Emission_Color=col, Emission_Strength=a, Normal=_bump(g, g.noise(_obj(g), 5, 5), 0.4, 0.05))
    return b


MAKERS['iris'] = m_iris
