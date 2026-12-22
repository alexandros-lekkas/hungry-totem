import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parts import *
A = Art(455, 1066, .00177, 1.15, 8.0); u = A.m; Y = lambda py: (1066 - py) * u; X = lambda p: (p - 455) * u
at = lambda x, y, z=0.0: A.at(x, y, z)
F = dict(hip=[.14, .6, 0], knee=[.15, .37, .01], ankle=[.147, .13, -.01], shoulder=[.235, 1.215, 0], elbow=[.35, .985, -.01], hand=[.40, .69, .03], waist=.74, neck=1.37)
P = Person('clown', F)
# The picture's stance, for comparing: elbows, hands and the mallet.
RE, RH, LE, LH = at(270, 505, -.03), at(325, 473, .3), at(652, 524, -.03), at(645, 632, .23)
H = unit(RH - LH)
P.meta = dict(eyes=dict(x=round(31 * u, 4), y=round(Y(219) - .004, 4), z=.131, w=.0165, h=.0125, glow=True), rough=.9, pose=dict(r=dict(elbow=RE.tolist(), hand=RH.tolist()), l=dict(elbow=LE.tolist(), hand=LH.tolist()), weapon=dict(at=RH.tolist(), way=H.tolist())), art=dict(cx=455, base=1066, m=u, eye=1.15, far=8))
RED, YEL, BLUE, DIRT, CLOTH, GLOVE, BOOT = '#92544f', '#9c8250', '#676c6b', '#64574c', '#85786a', '#a89c8b', '#7d6e62'

# --- The suit: one baggy skin, folds, then cut along the stripes -----------------------------------------
tor = [(Y(741), 0, .12, .1, -.1), (Y(716), 0, 151 * u, .17, -.16), (Y(690), 0, 153 * u, .19, -.17), (Y(620), 0, 150 * u, .205, -.175), (Y(550), 0, 145 * u, .2, -.175), (Y(480), 0, 130 * u, .19, -.17), (Y(420), 0, 124 * u, .17, -.155), (Y(370), 0, 112 * u, .13, -.12), (Y(330), 0, 80 * u, .085, -.085), (Y(315), 0, 50 * u, .06, -.06)]
torso = loft(tor, exp=2.35)
legm = lambda: loft([(Y(934), .147, 50 * u, .088, -.092), (Y(922), .147, 53 * u, .095, -.1), (Y(905), .152, 64 * u, .115, -.118), (Y(880), .152, 69 * u, .125, -.125), (Y(830), .151, 69.5 * u, .125, -.125), (Y(780), .15, 69 * u, .13, -.13), (Y(735), .143, 69 * u, .14, -.14), (Y(700), .11, 70 * u, .14, -.14)], exp=2.15)
S, E_, Hd = (np.array(F[k]) for k in ('shoulder', 'elbow', 'hand')); wr = E_ + (Hd - E_) * .47
arm = tube([[.16, 1.175, 0, .088, .098], [*S, .088, .1], [*(S * .5 + E_ * .5 + [.002, 0, 0]), .106, .112], [*E_, .113, .112], [*(E_ * .55 + wr * .45), .106, .104], [*wr, .078, .076]], n=40, k=60)
suit = melt([torso, both(legm()), both(arm)], .0075, 10)
def folds(v):
    x, y, z = v.T; a = np.abs(x); s = np.sign(x); g = 0
    line = lambda d, w: np.exp(-(d / w) ** 2)
    f = ss(-.03, .05, z)
    # From the crotch out and down, across the belly, and the seam
    for k, (h, sl, w, amp) in enumerate(((735, .55, .012, .009), (765, .9, .012, .008), (700, .25, .014, .006), (800, 1.25, .011, .005))): g = g + amp * line(y - Y(h) - sl * a * (1 if k != 3 else -1) * .8, w) * f * ss(.0, .05, a) * ss(.2, .08, a)
    g = g - .007 * line(x, .006) * f * ss(Y(760), Y(720), y)
    # Bunching above the ankles and at the elbows
    low = ss(Y(800), Y(880), y) * (y < Y(700)) * 1.0
    g = g + low * .0055 * np.sin((y - .25) * 95 + 2.2 * np.sin(x * 21) + 1.4 * np.sin(z * 19))
    on = ss(.0, .06, a - .235 - .14 * ss(1.2, .95, y)) * ss(.72, .8, y)
    g = g + on * .0055 * np.sin((y + a * .5) * 75 + 2 * np.sin(z * 17) + s)
    return g + .009 * noise(v * [7, 3.4, 7], 1, 3) + .003 * noise(v, 13, 9)
suit = relax(grow(suit, folds), 2)
half = lambda y: pchip([r[0] for r in tor], [r[2] for r in tor], np.clip(y, Y(745), Y(315)))
deep = lambda y: pchip([r[0] for r in tor], [r[3] for r in tor], np.clip(y, Y(745), Y(315)))
AX = unit(wr - S)
armness = lambda v: (np.abs(v[:, 0]) - (.232 + .02 * ss(1.0, 1.25, v[:, 1]) - .05 * ss(1.2, 1.36, v[:, 1]))) - .05 * ss(1.0, .88, v[:, 1]) - ss(.75, .68, v[:, 1])
def ang(v):
    """Which stripe: whole numbers are the lines between them."""
    x, y, z = v.T; w = half(y); t = np.arctan2(x / w, z / deep(y)); return t / (2 * np.pi / 26) + .5
def anga(v):
    p = v * [np.sign(v[:, 0][0]) if len(v) else 1, 1, 1] - S; s = np.cross(AX, [0, 0, 1.]); return np.arctan2(p @ s, p[:, 2]) / (2 * np.pi / 16) + .5
def tear(cx, cy, L, W, rot, seed):
    c, s = math.cos(rot), math.sin(rot)
    def f(v):
        x, y = v[:, 0] - X(cx), v[:, 1] - Y(cy); a, b = (x * c + y * s) / L, (-x * s + y * c) / W
        d = np.sqrt(a * a + b * b) - 1 + .35 * noise(np.stack([a * 3, b * 0, a * 0], 1), 1.3, seed); return np.where(v[:, 2] > .02, d * W, 1)
    return f
TEARS = [tear(533, 482, .046, .0125, .95, 1), tear(362, 622, .05, .011, -1.15, 2), tear(339, 838, .034, .0125, 1.5, 3), tear(566, 772, .022, .0095, 1.8, 4)]
def armtear(cy, sx, seed): return lambda v: np.where(v[:, 0] * sx > .3, np.sqrt(((v[:, 1] - cy) / .02) ** 2 + ((v[:, 2] - .02) / .011) ** 2 + ((np.abs(v[:, 0]) - .45) / .06) ** 2) - 1 + .3 * noise(v, 60, seed), 1) * .015
TEARS += [armtear(.97, -1, 5), armtear(.98, 1, 6)]
hole = lambda v: np.min([t(v) for t in TEARS], 0)
low = lambda v: Y(925) - v[:, 1]
side = lambda v: ss(-.035, .05, armness(v)) * ss(.69, .75, v[:, 1])
shell = clip(suit, low); shell = clip(shell, lambda v: v[:, 1] - 1.31); shell = clip(shell, lambda v: -hole(v))
trunk, sleeves = clip(shell, lambda v: armness(v) - .001), clip(shell, lambda v: -armness(v) - .001)
def paint(c):
    c0 = lin(c); d = lin(DIRT)
    def f(v, n):
        x, y, z = v.T; c = c0[None] * (1 + .13 * noise(v, 8, 1) + .1 * noise(v * [14, 3, 14], 1, 2))[:, None]
        g = .28 + .3 * noise(v * [5, 3, 5], 1, 6) + .35 * ss(.38, .24, y) + .3 * ss(.8, 1, np.abs(x) / half(y)) * (y < 1.0) + .5 * np.exp(-np.maximum(0, hole(v)) / .012)
        return mix(c, d[None], np.clip(g, 0, .75) * .75)
    return f
grime = lambda v, n: paint('#ffffff')(v, n)
# Rolled out flat for the painter: the trunk round its middle on the front sheet, a sleeve each on the back sheet.
for s in (-1, 1):
    P.add(clip(trunk, lambda v: -s * v[:, 0] - .0012), grime, side, cavity=2.2, uv=lambda v, s=s: canvas(s * np.abs((ang(v) - .5) / 13 * .9), v[:, 1]))
    sl = clip(sleeves, lambda v: -s * v[:, 0])
    for h in (-1, 1): P.add(clip(sl, lambda v: -h * np.sin((anga(v) - .5) / 8 * np.pi) - .012), grime, side, uv=lambda v, s=s, h=h: canvas(s * .47 + h * np.abs(anga(v) - .5) / 8 * .4, .04 + np.clip((v * [s, 1, 1] - S) @ AX + .1, 0, .7), True))
P.add(clip(clip(grow(suit, -.011), low), lambda v: hole(v) - .018), '#4b342c', side, keep=.4)
# Lips of the tears
r = clip(grow(suit, .0012), lambda v: hole(v) - .0055); r = clip(r, lambda v: -hole(v)); P.add(thick(r, .009, .002, inner=False), '#7a5f50', side, keep=.6)
# Frills at the ankles
def frill(y0, y1, r0, r1, n, k, amp, seed):
    rows = []; a = np.linspace(0, 2 * np.pi, k, endpoint=False)
    for t in np.linspace(0, 1, 9):
        rr = r0 + (r1 - r0) * t ** .8 + amp * t * np.sin(a * n + seed + .8 * np.sin(a * 3)); rows.append(np.stack([np.cos(a) * rr, y0 + (y1 - y0) * t + (.012 * rand(np.floor(a * n / 6.283 * 1.0), seed) + .004 * np.sin(a * 7 * n / 5)) * (t > .95), np.sin(a) * rr], 1))
    return grid(rows)
def right_way(m, c): n = m.normals(); return m if np.sum(n * (m.v - c)) > 0 else M(m.v, m.f[:, ::-1])
for s in (-1, 1):
    f = right_way(frill(Y(921), Y(952), 51 * u, 56 * u, 12, 144, .0065, 2 + s), [0, .2, 0]); f = move(f, [s * .147, 0, -.002])
    st = lambda v, n, s=s: np.where((np.floor(np.arctan2(v[:, 0] - s * .147, v[:, 2]) / (2 * np.pi / 12)) % 2)[:, None] > 0, lin('#6f4a40'), lin('#75644a')) * (1 + .15 * noise(v, 20, 3))[:, None]
    P.add(thick(f, .008, .001), st, 'legs', keep=.8)

# --- Ruff: two pleated layers ------------------------------------------------------------------------------
def ruff(R, zf, zb, yf, ys, yb, y0, n, seed, amp=.017, r0=.09):
    k = 300; a = np.linspace(0, 2 * np.pi, k, endpoint=False); s, c = np.sin(a), np.cos(a); rows = []
    ph = a * n + .5 * np.sin(a * 3 + seed) + .3 * np.sin(a * 5 + seed * 2); w = np.sin(ph) * (1 + .25 * np.sin(a * 4 + seed)); w = np.sign(w) * np.abs(w) ** .92
    f = np.maximum(0, c); yr = np.where(c > 0, ys + (yf - ys) * f ** 1.5, ys + (yb - ys) * np.abs(c) ** 1.6); z = np.where(c > 0, zf, abs(zb)); torn = .013 * np.maximum(0, noise(np.stack([a * 6, a * 0, a * 0], 1), 1, seed)) + .006 * rand(np.floor(a * 14), seed)
    y00 = y0 - .062 * f ** 1.5
    for t in np.linspace(0, 1, 28):
        g = amp * t ** 1.1; x = s * (r0 + (R - r0) * t); zz = c * (r0 + (z - r0) * t ** (1 - .3 * f)); y = y00 + (yr - y00) * t ** (1.3 + .5 * f) + torn * t ** 14
        out = g * w; rows.append(np.stack([x + s * out * .45, y + out * (.75 - .3 * f), zz + c * out * (.55 + .5 * f)], 1))
    m = grid(rows); return m if m.normals()[:, 1].sum() > 0 else M(m.v, m.f[:, ::-1])
def rufc(v, n):
    a = np.arctan2(v[:, 0], v[:, 2]); return lin(CLOTH)[None] * (1 + .16 * noise(np.stack([a * 6, np.hypot(v[:, 0], v[:, 2]) * 5, a * 0], 1), 1, 4) + .12 * noise(v, 18, 2))[:, None]
lowr = ruff(152 * u, .24, -.225, Y(421), Y(332), Y(355), Y(300), 10, 1.0, .021); up = ruff(139 * u, .228, -.2, Y(397), Y(300), Y(312), Y(270), 9, 3.1, .02)
P.add(thick(lowr, .011, .0015), rufc, 'chest', keep=1.6, cavity=2.4); P.add(thick(up, .011, .0015), rufc, 'chest', keep=1.6, cavity=2.4)

# --- Pompoms --------------------------------------------------------------------------------------------------
front = suit.bvh()
for y in (453, 540, 628):
    b = ball([0, 0, 0], 23 * u, n=40); b = scale(b, [1, 1, .8]); b = grow(b, lambda v: .008 * noise(v, 36, y) + .004 * noise(v, 80, y)); z = front.ray_cast(Vector((X(455), Y(y), 1)), Vector((0, 0, -1)))[0]; b = move(b, [0, A.at(455, y, .22)[1], z[2] - .006]); P.add(b, soft('#4a565b', .3, 34), 'body', keep=1, cavity=2)

# --- Head and mask --------------------------------------------------------------------------------------------
prof = [(323, 4, .06), (321, 14, .085), (316, 25, .103), (305, 38, .117), (290, 51, .128), (270, 61.5, .137), (245, 66.5, .143), (215, 67, .143), (185, 62.5, .136), (165, 54, .122), (150, 43, .1), (140, 30, .076), (134, 14, .045), (132.5, 3, .03)]
face = loft([(Y(y), 0, w * u, z, -.06) for y, w, z in prof], n=120, k=120, exp=2.25); face = relax(face, 4)
nose = lambda v: .011 * np.exp(-((v[:, 0] / .013) ** 2 + ((v[:, 1] - Y(247)) / .017) ** 2)) + .004 * np.exp(-((v[:, 0] / .009) ** 2 + ((v[:, 1] - Y(228)) / .03) ** 2)) - .005 * np.exp(-(((np.abs(v[:, 0]) - 31 * u) / .026) ** 2 + ((v[:, 1] - Y(219)) / .019) ** 2))
def scowl(v):
    # Heavy brows that dive towards the nose, hollow cheeks, a hard chin
    a = np.abs(v[:, 0]) / u; y = v[:, 1]; e = lambda p, q: np.exp(-(p / q) ** 2)
    return .0085 * e(y - Y(201.5 + 5.5 * (31 - a) / 24), .0085) * ss(4, 12, a) * ss(56, 40, a) + .006 * e(a - 45, 11) * e(y - Y(246), .016) - .0085 * e(a - 41, 12) * e(y - Y(277), .024) + .006 * e(a, 15) * e(y - Y(308), .013) - .0035 * e(a, 20) * e(y - Y(290), .007)
face = grow(face, lambda v: (nose(v) + scowl(v)) * (v[:, 2] > 0))
eye = lambda v: (np.sqrt(((np.abs(v[:, 0]) - 31 * u) / (15.5 * u)) ** 2 + ((v[:, 1] - Y(219)) / (11.5 * u)) ** 2) - 1) * 12 * u
sheet = clip(clip(face, lambda v: .018 - v[:, 2]), lambda v: -np.where(v[:, 2] > 0, eye(v), 1))
maskc = '#ffffff'
maskuv = lambda v: canvas(-.45 + v[:, 0] * 3.4, .78 + (v[:, 1] - Y(326)) * 3.0, True)
P.add(thick(sheet, .009, .0005), maskc, 'head', .2, keep=2.6, dark=.6, uv=maskuv, stuff='plain')
P.add(clip(ball([0, Y(219), .098], (.095, .05, .024), n=40), lambda v: -v[:, 2] + .09), '#050506', 'head', shade=False, keep=.5, stuff='glow')
skull = loft([(Y(330), 0, 38 * u, .1, -.07), (Y(312), 0, 45 * u, .108, -.095), (Y(290), 0, 57 * u, .116, -.125), (Y(265), 0, 66 * u, .122, -.14), (Y(230), 0, 71 * u, .126, -.147), (Y(195), 0, 70.5 * u, .121, -.145), (Y(165), 0, 61 * u, .104, -.125), (Y(148), 0, 48 * u, .083, -.1), (Y(135), 0, 28 * u, .055, -.065), (Y(130), 0, 6 * u, .02, -.03)], n=72, k=70, exp=2.1)
neck = tube([[0, 1.2, -.01, .085], [0, 1.4, -.005, .085]], k=12)
ear = grow(ball([*A.at(527, 233, -.01)[:2], -.008], (.018, .034, .022), rot=(0, .3, .08), n=30), lambda v: -.011 * np.exp(-np.sum(((v - [*A.at(533, 232, .01)[:2], .012]) / [.02, .02, .014]) ** 2, 1)))
flesh = melt([skull, neck, both(ear)], .0055, 5); flesh = clip(flesh, lambda v: np.where((v[:, 2] > .05) & (np.abs(v[:, 0]) < .1) & (v[:, 1] > Y(300)), 1, -1) * .01)
P.add(flesh, soft('#a98f82', .08), 'head', .08, keep=.9, stuff='skin')
st = clip(clip(clip(grow(skull, .0045), lambda v: v[:, 2] - .012), lambda v: Y(206.5) + .1 * v[:, 2] - v[:, 1]), lambda v: v[:, 1] - Y(192) - .1 * v[:, 2]); P.add(thick(st, .008, .001), soft('#4b443e', .15, 25), 'head', keep=.7, stuff='leather')
P.add(both(box([*A.at(525, 199, 0)[:2], .0], (.0075, .017, .02), .4)), '#5d5650', 'head', keep=.5)

# --- Hat ------------------------------------------------------------------------------------------------------
def spin(rows, n=56): a = np.linspace(0, 2 * np.pi, n, endpoint=False); return outward(grid([np.stack([np.cos(a) * r, np.full(n, y), np.sin(a) * r], 1) for r, y in rows], caps=True))
crown = spin([(.03, .0), (.0425, .002), (.0425, .02), (.044, .045), (.048, .07), (.0525, .09), (.0525, .0945), (.049, .097), (.035, .094), (.01, .092)]); crown = grow(subdivide(crown, 1), lambda v: .0025 * noise(v, 32, 2))
brim = spin([(.02, -.004), (.05, -.006), (.07, -.004), (.077, .001), (.077, .006), (.07, .005), (.05, .002), (.03, .004)]); brim = M(brim.v + np.stack([0 * brim.v[:, 0], 3.2 * brim.v[:, 0] ** 2 * (np.abs(brim.v[:, 0]) > .0) - 1.5 * brim.v[:, 2] ** 2, 0 * brim.v[:, 0]], 1), brim.f)
bandh = spin([(.043, .005), (.0452, .006), (.0458, .024), (.0442, .0255)])
put = lambda m: move(turn(m, .1, 0, -.41), [*A.at(490, 139, .02)[:2], .02])
P.add(put(crown), soft('#74685d', .2, 26), 'head', keep=.8); P.add(put(brim), soft('#665a50', .18, 26), 'head', keep=.8); P.add(put(bandh), '#6e3532', 'head')

# --- Gloves ---------------------------------------------------------------------------------------------------
for s, el, ha, look, th in ((-1, RE, RH, (0, .45, -1), 1), (1, LE, LH, (0, -.1, -1), 1)):
    e0, h0 = E_ * [s, 1, 1], Hd * [s, 1, 1]; d = unit(h0 - e0); R = aimed(d, ha - el); hole_ = R.T @ H; palm = R.T @ unit(look)
    g = fist(h0, d, hole_, palm, 1.22, .027, th, .0045, .1, 4, .062)
    w0 = h0 - d * .185
    cuff = melt([tube([[*(w0), .088], [*(h0 - d * .12), .076], [*(h0 - d * .08), .062]], k=14, n=36)], .006, 3)
    P.add(melt([g, cuff], .0048, 4), soft(GLOVE, .13, 22, low=None), 'arms', keep=1.1, cavity=1.6)
    a = np.linspace(0, 2 * np.pi, 41); q = np.cross(d, [0, 0, 1.]); q = unit(q); q2 = np.cross(d, q); roll = tube(np.stack([*(w0[:, None] + np.outer(q, np.cos(a)) * .086 + np.outer(q2, np.sin(a)) * .086 + np.outer(d, .006 * np.sin(2 * a + s))), np.full(41, .0175)], 1), n=14, k=60, side=d, caps=False)
    P.add(roll, soft('#94897a', .12, 25), 'arms', keep=.8)

# --- Boots ----------------------------------------------------------------------------------------------------
def boot():
    b = melt([ball((0, .076, .282), (.11, .066, .128), e=(.92, .95)), tube([[0, .075, -.015, .066, .068], [0, .075, .06, .068, .06], [0, .08, .16, .085, .062]], side=(0, 1, 0), k=20), loft([(.02, 0, .066, .062, -.075), (.08, 0, .069, .068, -.078), (.14, 0, .07, .07, -.074), (.2, 0, .075, .074, -.076), (.235, 0, .076, .075, -.077)])], .006, 9)
    b = clip(b, lambda v: .022 - v[:, 1]); b = subdivide(b, 0)
    g = lambda d, w: np.exp(-(d / w) ** 2)
    def fold(v):
        x, y, z = v.T; top = ss(.05, .09, y); k = 0
        for z0, sl, w, amp in ((.112, -.45, .008, .0075), (.142, -.3, .007, .0065), (.085, -.7, .009, .006), (.168, -.1, .006, .004)): k = k - amp * g(z - z0 - sl * (y - .12) - .01 * np.sin(x * 40 + z0 * 90), w) * top + amp * .7 * g(z - z0 - .013 - sl * (y - .12) - .01 * np.sin(x * 40 + z0 * 90), w * 1.2) * top
        for y0, amp in ((.175, .005), (.205, .004)): k = k - amp * g(y - y0 - .008 * np.sin(np.arctan2(x, z) * 3 + y0 * 50), .006) * ss(.1, .06, z)
        k = k - .0035 * g(np.hypot(x * .8, (z - .33)) - .085, .005) * ss(.07, .1, y)    # toe cap seam
        return k + .0055 * noise(v, 15, 4)
    return grow(b, fold)
RIP = lambda v: np.sqrt(((v[:, 0] + .035 + .3 * (v[:, 2] - .27)) / .009) ** 2 + ((v[:, 2] - .27) / .03) ** 2) - 1 + .5 * noise(v, 70, 8)
def leather(v, n, rip=False):
    c = lin(BOOT)[None] * (1 + .3 * noise(v, 11, 3) + .16 * noise(v, 27, 4))[:, None]
    worn = np.clip(ss(.12, .5, noise(v, 16, 9)) * ss(.05, .1, v[:, 1]) + .8 * ss(.36, .41, v[:, 2]) * ss(-.2, .3, noise(v, 24, 5)), 0, 1)
    c = mix(c, lin('#a08f7d')[None], .42 * worn); c = mix(c, lin('#43372d')[None], .55 * ss(.07, .025, v[:, 1] + .03 * noise(v, 14, 2)))
    if rip: c = mix(c, lin('#1d1512')[None], ss(.15, -.2, RIP(v)) * (v[:, 1] > .08))
    return c
def soles(b):
    t = b.bvh(); an = np.linspace(0, 2 * np.pi, 80, endpoint=False); mid = Vector((0, .05, .1)); r = []
    for a in an:
        d = Vector((math.cos(a), 0, math.sin(a))); q = t.ray_cast(mid + d * .6, -d)[0]; r.append((q - mid).length)
    r = np.array(r); z = .1 + np.sin(an) * r; heel = np.where(z < .0, 0, .008 * ss(.0, .025, z) * ss(.12, .06, z)); rows = []
    for h, g in ((0, .3), (0, .97), (.005, 1.03), (.028, 1.045), (.034, 1.03), (.034, .9)): rows.append(np.stack([np.cos(an) * r * g, h + heel * (h < .02) + .003 * np.sin(z * 40), .1 + np.sin(an) * r * g], 1))
    return outward(grid(rows, caps=True))
b = boot(); so = soles(b); t = grow(b, .004).bvh(); lace = []
for z, y in ((.095, 0), (.078, 0), (.062, 0)):
    pts = [];
    for q in np.linspace(-.034, .034, 7):
        h = t.ray_cast(Vector((q, .4, z + .012 * q / .034)), Vector((0, -1, 0)))[0]; pts.append([*h, .0062])
    lace.append(tube(pts, n=8, k=14))
kn = np.array([0, .185, .083])
for s in (-1, 1): lace.append(tube([[*kn, .006], [*(kn + [s * .03, .022, .012]), .0062], [*(kn + [s * .052, .006, .014]), .0062], [*(kn + [s * .036, -.016, .012]), .006], [*kn, .006]], n=8, k=22)); lace.append(tube([[*kn, .006], [*(kn + [s * .02, -.026, .012]), .006], [*(kn + [s * .03, -.052, .024]), .0055]], n=8, k=14))
lace.append(ball(kn, .011, n=14))
for s in (-1, 1):
    pl = lambda m: move(turn(m if s > 0 else flip(m), 0, s * .68, 0), [s * .137, 0, -.02])
    inv = lambda v, s=s: (lambda q: q * [s, 1, 1])((v - [s * .137, 0, -.02]) @ euler(0, s * .68, 0))
    P.add(pl(b), lambda v, n, s=s, inv=inv: leather(inv(v), n, s > 0), 'feet', keep=1, cavity=2.2, stuff='leather'); P.add(pl(so), soft('#4d3c31', .25, 22), 'feet', stuff='leather'); P.add(pl(cat(*lace)), '#6d5f50', 'feet', keep=.6, blocks=False)

# --- Mallet: grip at the middle, head at +z, log across along y --------------------------------------------------
L = .25; Z = float(os.environ.get('HEAD', .56)); lg, bare, crack = split_log(L, .14, .134, 4); P.add(move(lg, [0, 0, Z]), lambda v, n: logwood(v - [0, 0, Z], n, L, bare, crack), to='weapon', cavity=1.4, stuff='plain', keep=1.2)
def rod(z0, z1, r0, r1, seed):
    h = tube([[0, 0, z0, r0], [.0025, 0, z0 * .5 + z1 * .5, (r0 + r1) / 2 - .001], [0, 0, z1, r1]], n=26, k=70, side=(0, 1, 0), caps=False); a = np.arctan2(h.v[:, 1], h.v[:, 0])
    h = grow(h, lambda v: .002 * noise(v * [50, 50, 5], 1, 3) - .0022 * np.exp(-((np.sin(a * 2 + seed + v[:, 2] * 2.2)) / .12) ** 2)); n = 26
    ends = []
    for i, d in ((0, -1), (69, 1)):
        ring = h.v[i * n:(i + 1) * n]; c = ring.mean(0); rows = [ring, c + (ring - c) * .9 + [0, 0, d * .004], c + (ring - c) * .55 + [0, 0, d * .005], c + (ring - c) * .05 + [0, 0, d * .004]]; m = grid(rows if d > 0 else rows[::-1]); ends.append(m)
    return cat(h, *ends), ends
hd, _ = rod(-.6, Z + .17, .0285, .031, 1)
def stick(v, n):
    c = wood('#6f5646', '#8d7666', 2, 3, 9)(v, n); end = np.abs(n[:, 2]) > .75; c[end] = lin('#97806a') * (.8 + .3 * np.sin(np.hypot(v[end, 0], v[end, 1]) * 420))[:, None]; return c
P.add(hd, stick, to='weapon', stuff='plain', keep=.8)
P.save(os.path.join(os.environ.get('OUT', '.'), 'clown.json'))
