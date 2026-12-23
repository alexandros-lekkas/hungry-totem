"""The hand on the boards: capitals painted with one worn flat brush, by script.
  <python with fonttools, brotli, shapely, numpy> tools/board/letters.py <out.woff2>
Every letter is a few strokes of the brush in the order a person makes them. Big and small letters are two different
goes at the same capital and `calt` brings in a third, so no two neighbours are ever the same drawing."""
import sys
import unicodedata

import numpy as np
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from shapely import affinity
from shapely.geometry import MultiPoint, Polygon
from shapely.ops import unary_union

# Straight strokes are 'l', bent ones 'c'. 100 is the height of a capital. (width, [strokes])
L, C = 'l', 'c'
A = {
    'A': (74, [(L, (33, 102), (9, 1)), (L, (35, 99), (66, -3)), (L, (17, 33), (58, 36))]),
    'B': (62, [(L, (12, 100), (10, 0)), (C, (8, 95), (38, 98), (50, 80), (38, 58), (16, 53)), (C, (18, 54), (46, 52), (57, 28), (42, 5), (8, 3))]),
    'C': (62, [(C, (56, 82), (42, 98), (21, 92), (8, 58), (14, 19), (34, 1), (57, 14))]),
    'D': (68, [(L, (13, 99), (11, 1)), (C, (7, 95), (36, 97), (59, 72), (58, 34), (37, 5), (7, 3))]),
    'E': (56, [(L, (13, 99), (10, 2)), (L, (10, 95), (51, 98)), (L, (12, 53), (43, 55)), (L, (8, 4), (52, 6))]),
    'F': (53, [(L, (13, 99), (11, -3)), (L, (10, 94), (51, 98)), (L, (12, 50), (42, 53))]),
    'G': (68, [(C, (57, 84), (42, 98), (21, 91), (8, 57), (13, 18), (33, 1), (57, 11)), (L, (57, 44), (57, 4)), (L, (37, 43), (62, 45))]),
    'H': (70, [(L, (12, 101), (10, -1)), (L, (60, 99), (59, -3)), (L, (11, 49), (60, 54))]),
    'I': (25, [(L, (13, 100), (11, 0))]),
    'J': (50, [(L, (42, 100), (40, 30)), (C, (41, 38), (37, 8), (20, 0), (5, 14))]),
    'K': (66, [(L, (12, 100), (11, -1)), (L, (56, 98), (15, 46)), (L, (25, 56), (59, -2))]),
    'L': (53, [(L, (13, 100), (11, 3)), (L, (8, 5), (49, 7))]),
    'M': (90, [(L, (15, 99), (9, 0)), (L, (17, 97), (43, 32)), (L, (71, 99), (43, 30)), (L, (72, 98), (79, -2))]),
    'N': (72, [(L, (12, 99), (10, -1)), (L, (13, 97), (59, 4)), (L, (61, 101), (60, 1))]),
    'O': (72, [(C, (38, 97), (17, 90), (7, 50), (18, 9), (39, 2)), (C, (33, 97), (54, 92), (65, 54), (56, 12), (33, 2))]),
    'P': (59, [(L, (13, 99), (11, -3)), (C, (8, 95), (38, 98), (54, 76), (41, 47), (13, 43))]),
    'Q': (73, [(C, (38, 97), (17, 90), (7, 50), (18, 9), (39, 2)), (C, (33, 97), (54, 92), (65, 54), (56, 12), (33, 2)), (L, (42, 27), (66, -9))]),
    'R': (64, [(L, (12, 99), (10, -1)), (C, (7, 95), (38, 98), (52, 77), (40, 52), (13, 47)), (L, (29, 48), (59, -3))]),
    'S': (59, [(C, (52, 85), (37, 98), (16, 91), (12, 69), (30, 54), (48, 38), (49, 13), (29, 0), (6, 13))]),
    'T': (62, [(L, (4, 94), (58, 98)), (L, (32, 95), (30, -2))]),
    'U': (68, [(C, (12, 101), (9, 45), (16, 9), (35, 1), (53, 12), (58, 45)), (L, (58, 100), (58, 32))]),
    'V': (69, [(L, (9, 100), (34, 2)), (L, (62, 101), (35, 0))]),
    'W': (95, [(L, (8, 100), (24, 1)), (L, (46, 84), (25, 2)), (L, (47, 84), (68, 0)), (L, (87, 101), (69, 1))]),
    'X': (66, [(L, (9, 99), (57, -1)), (L, (57, 100), (8, 0))]),
    'Y': (64, [(L, (8, 100), (32, 49)), (L, (57, 101), (24, -3))]),
    'Z': (61, [(L, (8, 95), (54, 97)), (L, (52, 95), (9, 5)), (L, (7, 4), (56, 6))]),
    '0': (64, [(C, (35, 97), (16, 88), (8, 50), (16, 10), (35, 2)), (C, (30, 97), (50, 90), (57, 52), (49, 11), (30, 2))]),
    '1': (38, [(L, (8, 80), (25, 100)), (L, (25, 99), (24, 0))]),
    '2': (60, [(C, (9, 78), (24, 97), (45, 90), (48, 67), (32, 37), (8, 5)), (L, (7, 4), (54, 6))]),
    '3': (57, [(C, (8, 88), (30, 98), (47, 82), (38, 57), (20, 53)), (C, (22, 54), (45, 51), (51, 25), (32, 2), (6, 11))]),
    '4': (63, [(L, (38, 100), (6, 31)), (L, (6, 29), (58, 32)), (L, (44, 62), (43, -2))]),
    '5': (59, [(L, (15, 95), (50, 98)), (L, (15, 96), (12, 57)), (C, (10, 55), (36, 61), (51, 37), (37, 5), (7, 8))]),
    '6': (61, [(C, (47, 97), (20, 78), (9, 38), (22, 4), (43, 7), (50, 33), (35, 52), (14, 38))]),
    '7': (56, [(L, (6, 94), (51, 98)), (L, (50, 96), (20, -2))]),
    '8': (61, [(C, (47, 83), (29, 98), (13, 82), (24, 60), (45, 38), (44, 9), (26, 1), (11, 20), (22, 47), (44, 65), (48, 84))]),
    '9': (60, [(C, (48, 66), (31, 49), (12, 62), (15, 88), (35, 97), (49, 80), (46, 38), (26, -1))]),
    'Γ': (54, [(L, (13, 99), (11, -2)), (L, (9, 95), (51, 98))]),
    'Δ': (74, [(L, (35, 102), (8, 3)), (L, (36, 99), (67, 3)), (L, (5, 5), (69, 6))]),
    'Θ': (72, [(C, (38, 97), (17, 90), (7, 50), (18, 9), (39, 2)), (C, (33, 97), (54, 92), (65, 54), (56, 12), (33, 2)), (L, (25, 48), (48, 51))]),
    'Λ': (72, [(L, (34, 102), (9, -1)), (L, (35, 99), (65, -2))]),
    'Ξ': (60, [(L, (8, 95), (53, 97)), (L, (13, 50), (47, 53)), (L, (7, 4), (55, 6))]),
    'Π': (71, [(L, (13, 97), (11, -1)), (L, (8, 95), (64, 98)), (L, (59, 97), (59, -2))]),
    'Σ': (60, [(L, (8, 95), (53, 97)), (L, (11, 95), (36, 52)), (L, (36, 52), (9, 6)), (L, (6, 4), (55, 6))]),
    'Φ': (78, [(L, (40, 103), (39, -3)), (C, (40, 80), (12, 72), (9, 38), (39, 21)), (C, (39, 80), (67, 74), (70, 38), (39, 21))]),
    'Ψ': (76, [(L, (39, 101), (38, -2)), (C, (10, 97), (11, 55), (38, 33)), (C, (67, 98), (65, 56), (38, 33))]),
    'Ω': (77, [(C, (28, 4), (10, 38), (15, 80), (38, 97), (61, 82), (66, 38), (49, 4)), (L, (6, 4), (30, 5)), (L, (47, 5), (72, 4))]),
    '&': (74, [(C, (66, 3), (40, 38), (17, 74), (28, 97), (44, 82), (30, 56), (9, 30), (20, 3), (44, 8), (64, 40))]),
    '.': (24, [(L, (12, 6), (12, 3))]), ',': (24, [(L, (13, 7), (8, -14))]),
    ':': (26, [(L, (13, 62), (13, 59)), (L, (12, 14), (12, 11))]),
    '!': (27, [(L, (15, 101), (13, 34)), (L, (12, 6), (12, 3))]),
    '?': (55, [(C, (8, 82), (24, 98), (45, 87), (43, 62), (26, 46), (24, 32)), (L, (24, 6), (24, 3))]),
    "'": (22, [(L, (12, 103), (10, 82))]), '"': (38, [(L, (12, 103), (10, 82)), (L, (28, 103), (26, 82))]),
    '-': (42, [(L, (7, 46), (36, 48))]), '+': (56, [(L, (28, 73), (27, 24)), (L, (6, 47), (50, 50))]),
    '/': (46, [(L, (40, 103), (6, -5))]), '_': (56, [(L, (3, -9), (52, -8))]),
    '(': (34, [(C, (28, 104), (11, 74), (10, 30), (27, -5))]), ')': (34, [(C, (7, 104), (23, 74), (24, 30), (6, -5))]),
    '#': (70, [(L, (28, 95), (19, 4)), (L, (52, 96), (43, 5)), (L, (6, 64), (62, 67)), (L, (5, 33), (60, 36))]),
}
# Pictures by the same brush. Finer, or they would fill up. They sit where private letters live, from U+E000 on.
ICONS = {
    'left': (92, [(L, (88, 52), (14, 48)), (L, (45, 84), (10, 48)), (L, (10, 50), (43, 12))]),
    'right': (92, [(L, (5, 49), (80, 53)), (L, (49, 86), (84, 51)), (L, (84, 53), (50, 13))]),
    'sound': (100, [(L, (8, 62), (9, 34)), (L, (8, 60), (28, 62)), (L, (9, 36), (28, 34)), (L, (27, 62), (48, 88)), (L, (28, 35), (48, 9)), (L, (47, 86), (48, 12)), (L, (20, 49), (36, 48)), (C, (64, 66), (71, 49), (64, 31)), (C, (80, 82), (92, 50), (79, 15))]),
    'mic': (76, [(C, (38, 95), (24, 86), (24, 56), (38, 45), (52, 56), (51, 86), (38, 95)), (L, (38, 88), (38, 54)), (C, (8, 58), (15, 30), (38, 25), (62, 31), (68, 59)), (L, (38, 25), (38, 3)), (L, (20, 2), (57, 4))]),
    'invite': (108, [(C, (34, 92), (21, 84), (21, 66), (35, 57), (48, 67), (47, 84), (34, 92)), (L, (34, 82), (35, 68)), (C, (6, 5), (10, 32), (34, 43), (59, 32), (64, 5)), (L, (10, 6), (62, 7)), (L, (35, 32), (35, 12)), (L, (85, 78), (85, 36)), (L, (66, 57), (104, 58))]),
    'done': (90, [(L, (8, 46), (34, 10)), (L, (32, 12), (82, 90))]),
    'close': (78, [(L, (10, 88), (68, 10)), (L, (68, 90), (8, 9))]),
    'back': (92, [(L, (10, 66), (66, 67)), (C, (62, 67), (84, 52), (80, 22), (56, 11), (30, 12)), (L, (34, 92), (9, 66)), (L, (9, 67), (36, 42))]),
}
MARKS = {'\u0301': [(L, (8, 113), (22, 130))], '\u0300': [(L, (-8, 130), (6, 114))], '\u0308': [(L, (-13, 122), (-13, 120)), (L, (13, 123), (13, 121))],
         '\u0302': [(L, (-13, 113), (1, 129)), (L, (1, 129), (15, 114))], '\u030c': [(L, (-13, 129), (1, 114)), (L, (1, 114), (15, 129))],
         '\u0303': [(C, (-17, 116), (-6, 126), (6, 117), (18, 127))], '\u030a': [(C, (0, 131), (-9, 122), (1, 113), (9, 122), (0, 131))], '\u0327': [(C, (0, -4), (8, -13), (-6, -21))]}
THIN = set('&#8Θ')
UNIT = 7.0


def smooth(points, n=9):
    p = np.array(points, float)
    e = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(len(p) - 1):
        a, b, c, d = e[i:i + 4]
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out + [p[-1]])


def brush(kind, points, rng, fat):
    """One stroke: a flat brush held at a slant, pressed harder where it lands, lifted at the end."""
    p = np.array(points, float) + rng.normal(0, 1.0, (len(points), 2))
    if kind == L:
        a, b = p
        d = b - a
        way = np.array([-d[1], d[0]]) / (np.linalg.norm(d) + 1e-6)
        bow = rng.normal(0, 0.016) * np.linalg.norm(d)
        t = np.linspace(0, 1, 14)[:, None]
        p = a + d * t + way * bow * np.sin(t * np.pi)
    else:
        p = smooth(p)
    n = len(p)
    slant = np.radians(24 + rng.normal(0, 4))
    wide, thick = 20.6 * fat * (1 + rng.normal(0, 0.03)), 15.0 * fat
    t = np.linspace(0, 1, n)
    press = 1.02 + 0.075 * np.exp(-t * 9) - 0.06 * t ** 3 + 0.022 * np.sin(t * 7 + rng.uniform(0, 6))
    a = np.linspace(0, 2 * np.pi, 20, endpoint=False)
    # A brush is a rounded box, not an oval.
    nib = np.column_stack([np.sign(np.cos(a)) * np.abs(np.cos(a)) ** 0.52 * wide / 2, np.sign(np.sin(a)) * np.abs(np.sin(a)) ** 0.62 * thick / 2])
    r = np.array([[np.cos(slant), np.sin(slant)], [-np.sin(slant), np.cos(slant)]])
    nib = nib @ r
    shapes = [MultiPoint(np.vstack([p[i] + nib * press[i], p[i + 1] + nib * press[i + 1]])).convex_hull for i in range(n - 1)]
    return unary_union(shapes)


def rough(poly, rng):
    """Paint does not end in a ruled line."""
    out = []
    waves = [(rng.uniform(0.09, 0.2), rng.uniform(0, 6.3), rng.uniform(0.18, 0.42)) for _ in range(3)]
    for k, ring in enumerate([poly.exterior, *poly.interiors]):
        n = max(10, int(ring.length / 5.2))
        pts = np.array([ring.interpolate(i / n, normalized=True).coords[0] for i in range(n)])
        d = np.roll(pts, -1, 0) - np.roll(pts, 1, 0)
        d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-9
        s = np.arange(n) * 5.2
        w = sum(h * np.sin(s * f + a) for f, a, h in waves) + rng.normal(0, 0.16, n)
        out.append(pts + np.column_stack([-d[:, 1], d[:, 0]]) * w[:, None])
    return out


def draw(strokes, rng, lean=0.0, fat=1.0):
    s = unary_union([brush(k, p, rng, fat) for k, *p in strokes]).buffer(0.7).buffer(-0.7)
    if lean:
        s = affinity.rotate(s, lean, origin=(35, 45))
    return s


def glyph(shape, rng, dx=0.0, dy=0.0):
    pen = TTGlyphPen(None)
    polys = list(shape.geoms) if hasattr(shape, 'geoms') else [shape]
    top = 0
    for poly in polys:
        if poly.area < 3:
            continue
        for k, ring in enumerate(rough(Polygon(poly.exterior, [h for h in poly.interiors if Polygon(h).area > 5]), rng)):
            ring = (ring + (dx, dy)) * UNIT
            top = max(top, ring[:, 1].max())
            area = np.sum(ring[:, 0] * np.roll(ring[:, 1], -1) - np.roll(ring[:, 0], -1) * ring[:, 1])
            if (area > 0) == (k == 0):  # TrueType: outsides clockwise
                ring = ring[::-1]
            q = [tuple(int(round(v)) for v in p) for p in ring]
            # Every point bends the line, so there are no corners the brush did not make.
            pen.qCurveTo(*q, None)
            pen.closePath()
    return pen.glyph()


def main(out):
    order, cmap, glyphs, wide = ['.notdef', 'space'], {32: 'space', 160: 'space'}, {}, {}
    empty = TTGlyphPen(None).glyph()
    glyphs['.notdef'] = glyphs['space'] = empty
    wide['.notdef'] = wide['space'] = (int(33 * UNIT), 0)
    third = []

    def put(name, ch, seed, strokes=None, code=None):
        rng = np.random.default_rng(seed)
        w, base = A[ch]
        fat = 0.7 if ch in ICONS else 0.86 if ch in THIN else 1.0
        shape = draw(base, rng, rng.normal(0, 1.1), fat)
        if strokes:
            top = affinity.translate(draw(strokes, rng, 0, 0.72), w / 2 + 1, 0)
            shape = unary_union([shape, top])
        x0, _, x1, _ = shape.bounds
        side = 3.6
        glyphs[name] = glyph(shape, rng, side - x0, rng.normal(0, 1.1))
        wide[name] = (int(round((x1 - x0 + 2 * side) * UNIT)), int(side * UNIT))
        order.append(name)
        for c in code or []:
            cmap[c] = name

    for i, ch in enumerate(A):
        u = f'u{ord(ch):04x}'
        if ch.isalpha():
            put(u, ch, 100 + i, code=[ord(ch)])
            low = [ord(ch.lower())] + ([0x3c2] if ch == 'Σ' else [])
            put(u + '.b', ch, 1300 + i, code=low)
            put(u + '.c', ch, 2700 + i)
            third.append((u + '.b', u + '.c'))
        else:
            put(u, ch, 100 + i, code=[ord(ch)])
            put(u + '.c', ch, 2700 + i)
            third.append((u, u + '.c'))
    for a, b in {0x2019: "'", 0x2018: "'", 0x201c: '"', 0x201d: '"', 0x2013: '-', 0x2014: '-', 0xb7: '.'}.items():
        cmap[a] = f'u{ord(b):04x}'
    for greek, latin in zip('ΑΒΕΖΗΙΚΜΝΟΡΤΥΧ', 'ABEZHIKMNOPTYX'):
        cmap[ord(greek)] = f'u{ord(latin):04x}'
        cmap[ord(greek.lower())] = f'u{ord(latin):04x}.b'
    for code in [*range(0xc0, 0x180), *range(0x386, 0x3cf)]:
        ch = chr(code).upper()
        if len(ch) > 1 or code in cmap:
            continue
        parts = unicodedata.normalize('NFD', ch)
        plain = ord(unicodedata.normalize('NFD', chr(code))[0])
        # Greek capitals carry no stress mark, only the two dots.
        if 0x370 <= code < 0x400 and parts[1:] == '\u0301' and plain in cmap:
            cmap[code] = cmap[plain]
            continue
        base = parts[0]
        base = dict(zip('ΑΒΕΖΗΙΚΜΝΟΡΤΥΧ', 'ABEZHIKMNOPTYX')).get(base, base)
        if len(parts) == 2 and base in A and parts[1] in MARKS and unicodedata.category(chr(code)) in ('Lu', 'Ll'):
            put(f'u{code:04x}', base, code, MARKS[parts[1]], [code])

    for i, (name, (w, strokes)) in enumerate(ICONS.items()):
        A[name] = (w, strokes)
        THIN.add(name)
        put(name, name, 4000 + i, code=[0xe000 + i])
        del A[name]
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics({g: (wide[g][0], getattr(glyphs[g], 'xMin', 0)) for g in order})
    # Capitals sit in the middle of the line, with air for accents.
    fb.setupHorizontalHeader(ascent=850, descent=-150)
    fb.setupNameTable({'familyName': 'Stranded', 'styleName': 'Regular', 'copyright': 'Made for Hungry Totem'})
    fb.setupOS2(sTypoAscender=850, sTypoDescender=-150, usWinAscent=960, usWinDescent=200, sCapHeight=700, sxHeight=700)
    fb.setupPost(keepGlyphNames=False)
    b, c = ' '.join(x for x, _ in third), ' '.join(y for _, y in third)
    pairs = [('L', 'T', -60), ('L', 'Y', -60), ('L', 'V', -50), ('A', 'Y', -55), ('A', 'V', -50), ('A', 'T', -50), ('T', 'A', -50), ('Y', 'A', -55), ('V', 'A', -50), ('P', 'A', -45), ('F', 'A', -45),
             ('T', 'O', -20), ('Y', 'O', -28), ('L', 'O', -18), ('A', 'W', -35), ('W', 'A', -35), ('R', 'T', -14), ('R', 'Y', -14), ('L', 'A', 6), ('K', 'O', -18)]
    kern = '\n'.join(f'pos [{" ".join(f"u{ord(p):04x}{s}" for s in ("", ".b", ".c"))}] [{" ".join(f"u{ord(q):04x}{s}" for s in ("", ".b", ".c"))}] {k};' for p, q, k in pairs)
    addOpenTypeFeaturesFromString(fb.font, f"""
languagesystem DFLT dflt; languagesystem latn dflt; languagesystem grek dflt;
@one = [{b}]; @two = [{c}];
feature calt {{ sub @one @one' by @two; }} calt;
feature kern {{ {kern} }} kern;
""")
    fb.font.flavor = 'woff2'
    fb.save(out)
    print(len(order), 'glyphs')


main(sys.argv[1])
