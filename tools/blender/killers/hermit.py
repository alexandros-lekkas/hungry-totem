import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parts import *
# The picture has the hammer in his left hand; the game's hammer hand is the right. So he is built mirrored and photographed in a mirror, turned a little.
CX, BASE, u, EYE, FAR, YAW = 430, 1058, .00178, 1.15, 8.0, .14
Y = lambda py: (BASE - py) * u
sn, cs = math.sin(YAW), math.cos(YAW)
def at(px, py, z=0.0):
    zz = z
    for _ in range(3): k = (FAR - zz) / FAR; X_ = (px - CX) * u * k; x = (X_ - z * sn) / cs; zz = -x * sn + z * cs
    return np.array([-x, EYE + ((BASE - py) * u - EYE) * k, z])
def back_from(px, py, zz):
    """For the posed limbs: a depth in front of the camera, turned back into his own space."""
    k = (FAR - zz) / FAR; X_ = (px - CX) * u * k; return np.array([-(X_ * cs - zz * sn), EYE + ((BASE - py) * u - EYE) * k, X_ * sn + zz * cs])
F = dict(hip=[.17, .5, 0], knee=[.187, .27, .01], ankle=[.187, .085, 0], shoulder=[.29, 1.13, 0], elbow=[.425, .89, 0], hand=[.485, .585, .05], waist=.65, neck=1.27)
P = Person('hermit', F)
LE, LH, RE, RH = back_from(163, 520, .03), back_from(143, 716, .12), back_from(655, 540, -.06), back_from(672, 722, .06)
H0 = np.array([.69, -.2, .69]); H = unit([-(H0[0] * cs - H0[2] * sn), H0[1], H0[0] * sn + H0[2] * cs])
P.meta = dict(eyes=dict(x=.0516, y=round(float(at(449, 246, .17)[1]), 4), z=.149, w=.0205, h=.0292, glow=True), rough=.8,
    pose=dict(r=dict(elbow=RE.tolist(), hand=RH.tolist()), l=dict(elbow=LE.tolist(), hand=LH.tolist()), weapon=dict(at=RH.tolist(), way=H.tolist(), up=[-.17, .98, 0]), yaw=YAW), art=dict(cx=CX, base=BASE, m=u, eye=EYE, far=FAR, flip=True))
SKIN, HAIR, SHORTS = '#b98d78', '#6d6048', '#857754'
S, E_, Hd = (np.array(F[k]) for k in ('shoulder', 'elbow', 'hand'))

# --- Skin ------------------------------------------------------------------------------------------------------
tor = [(Y(790), 0, .2, .13, -.13), (Y(730), 0, .27, .19, -.17), (Y(660), 0, .29, .222, -.18), (Y(590), 0, .285, .218, -.175), (Y(500), 0, .278, .195, -.17), (Y(420), 0, .27, .17, -.16), (Y(360), 0, .23, .13, -.13), (Y(320), 0, .15, .09, -.09), (Y(300), 0, .1, .07, -.07)]
torso = loft(tor, exp=2.3)
arm = tube([[.2, 1.11, 0, .09, .09], [*S, .108, .105], [*(S * .5 + E_ * .5), .122, .118], [*E_, .117, .115], [*(E_ * .5 + Hd * .5 + [.004, 0, 0]), .112, .108], [*(E_ * .22 + Hd * .78), .094, .09]], n=40, k=60)
def skin(v, n):
    c = lin(SKIN)[None] * (1 + .05 * noise(v, 6, 2))[:, None]; x, y, z = v.T
    red = .5 * np.exp(-((y - .27) / .05) ** 2) * (z > 0) + .55 * ss(.72, .5, y) * (np.abs(x) > .34) + .25 * ss(.5, 0, y) + .45 * np.exp(-((x / .16) ** 2 + ((y - .95) / .1) ** 2)) + .3 * np.exp(-((y - Y(560)) / .05) ** 2) * (np.abs(x) > .36) + .2 * np.maximum(0, noise(v, 9, 7))
    return mix(c, lin('#8f5641')[None], np.clip(red, 0, .8)) * (1 - .1 * ss(.75, .55, y))[:, None]
navel = lambda v: -.012 * np.exp(-((v[:, 0] / .011) ** 2 + ((v[:, 1] - Y(652)) / .007) ** 2)) * (v[:, 2] > 0) + .006 * np.exp(-((v[:, 1] - Y(680)) / .012) ** 2) * (v[:, 2] > 0)
trunk = clip(grow(torso, navel), lambda v: np.maximum(np.abs(v[:, 0]) - .215, -v[:, 2]) if True else 0)
P.add(clip(trunk, lambda v: Y(745) - v[:, 1]), skin, 'body', .08, stuff='skin')
hands = []
for s, el, ha, a, p, th in ((-1, RE, RH, H, (.7, -.2, .3), 1), (1, LE, LH, (-.62, 0, .78), (-.78, 0, -.62), 1)):
    e0, h0 = E_ * [s, 1, 1], Hd * [s, 1, 1]; d = unit(h0 - e0); R = aimed(d, ha - el) if s < 0 else np.eye(3)
    g = fist(h0, d, R.T @ np.asarray(a, float), R.T @ np.asarray(p, float), 1.5, .03 if s < 0 else .013, th, .005, .085, 7, .066)
    hands.append(melt([arm if s > 0 else flip(arm), g], .006, 5))
for m in hands: P.add(clip(m, lambda v: np.maximum(v[:, 1] - 1.12, .3 - np.abs(v[:, 0]) - 9 * (v[:, 1] < 1.0))), skin, 'arms', .08, stuff='skin', cavity=1.5)
def leg():
    l = [tube([[.18, Y(790), 0, .1, .1], [.188, Y(880), 0, .114, .112], [.19, Y(915), .004, .116, .114], [.187, Y(955), 0, .101, .1], [.186, Y(1000), -.005, .094, .095], [.186, .06, -.005, .085, .09]], n=40, k=40)]
    f = [ball([0, .05, .07], (.088, .05, .13), n=36, e=(.9, .9)), ball([0, .06, -.025], (.082, .062, .078), n=32), ball([0, .085, .03], (.075, .07, .09), n=32), ball([0, .042, .15], (.102, .04, .06), n=32)]
    # Big toe on the inside, the rest getting smaller.
    for i, (x, z, r) in enumerate(((-.066, .205, .034), (-.018, .213, .0255), (.022, .204, .024), (.057, .19, .023), (.088, .17, .0215))): f.append(tube([[x * .95, .04, z - .05, r * .95], [x, .036, z - .01, r], [x * 1.02, .029, z + .012, r * .95]], n=20, k=12))
    return melt([l[0], move(turn(melt(f, .0045, 2), 0, .55, 0), [.186, 0, 0])], .005, 3)
lg = clip(leg(), lambda v: np.maximum(.004 - v[:, 1], v[:, 1] - Y(840))); P.add(lg, skin, 'legs', .08, stuff='skin', cavity=1.6); P.add(flip(lg), skin, 'legs', .08, stuff='skin', cavity=1.6)

# --- Shirt: one baggy skin, cut open and torn -------------------------------------------------------------------
sh = loft([(Y(790), 0, .335, .262, -.225), (Y(745), 0, .33, .258, -.222), (Y(690), 0, .32, .252, -.215), (Y(620), 0, .312, .247, -.205), (Y(540), 0, .303, .232, -.198), (Y(460), 0, .295, .213, -.19), (Y(400), 0, .28, .19, -.18), (Y(350), 0, .235, .15, -.155), (Y(315), 0, .15, .11, -.11), (Y(300), 0, .1, .08, -.08)], exp=2.25)
AX = unit(E_ - S); sl = tube([[.15, 1.165, 0, .1, .115], [*(S + [-.01, -.005, 0]), .124, .13], [*(S * .6 + E_ * .4), .143, .145], [*E_, .17, .168], [*(E_ + AX * .1), .175, .172]], n=44, k=50)
cloth = melt([sh, both(sl)], .008, 9)
def folds(v):
    x, y, z = v.T; a = np.abs(x); l = lambda d, w: np.exp(-(d / w) ** 2)
    g = .008 * l(y - 1.03 - .8 * (a - .27), .016) * (z > 0) + .006 * l(y - .93 - .9 * (a - .27), .014) * (z > 0) * (a > .15) + .007 * np.sin(a * 60 + 1.5 * np.sin(y * 9)) * ss(.85, .6, y) * (a < .4)
    return g + .008 * noise(v * [8, 3, 8], 1, 3) + .003 * noise(v, 15, 4)
cloth = relax(grow(cloth, folds), 2)
sarm = lambda v: np.abs(v[:, 0]) - (.262 + .088 * ss(.98, .88, v[:, 1]) - .06 * ss(1.15, 1.3, v[:, 1])) - 9 * ((v[:, 1] < .74) & (np.abs(v[:, 0]) < .35))
side = lambda v: ss(-.04, .05, sarm(v))
ang = lambda v: np.arctan2(v[:, 0], v[:, 2] * 1.3)
def hem(v):
    a = ang(v); deep = .055 * np.exp(-((np.abs(a) - .95) / .1) ** 2) + .035 * np.exp(-((np.abs(a) - 1.6) / .08) ** 2)
    return Y(728) - .02 * (np.cos(a * 2) > 0) * np.abs(np.sin(a * 2.5)) + deep + jag(a, .17, .05, 3) - v[:, 1]
def front(v): x, y, z = v.T; return np.where(z > 0, (.128 + .02 * ss(1.0, .7, y) + .005 * np.sin(y * 38) + .004 * np.sin(y * 83) - np.abs(x)), -1)
def cuffs(v):
    s = np.sign(v[:, 0]); q = v * np.stack([s, s * s, s * s], 1) - S; t = q @ AX; r = np.arctan2(q @ np.cross(AX, [0, 0, 1.]), q[:, 2])
    # Longer on the inside of the arm, as in the picture.
    return np.where(sarm(v) > -.005, t - (.27 + .035 * np.sin(r + .3) - jag(r, .42, .075, 8 + (s > 0) * 3)), -1)
shell = clip(clip(clip(clip(cloth, hem), front), cuffs), lambda v: v[:, 1] - 1.3)
shell = relax(shell, 2, pin_rim=True)
def dusty(v, n):
    x, y, z = v.T; c = np.ones((len(v), 3)) * (1 + .1 * noise(v, 8, 1))[:, None]; low_ = np.clip(ss(.78, .56, y) * (sarm(v) < 0) + ss(.02, 0, -cuffs(v) * .3) * (sarm(v) > 0) * .8, 0, 1)
    return mix(c, lin('#8a7468')[None], np.clip(.55 * low_ + .15 * np.maximum(0, noise(v, 7, 9)), 0, .8))
def roll(v, s):
    q = v * [s, 1, 1] - S; return np.arctan2(q @ np.cross(AX, [0, 0, 1.]), q[:, 2]), q @ AX
body_, sleeves = split(shell, sarm); T = .0115
for s in (-1, 1):
    b = clip(body_, lambda v: -s * v[:, 0]); q = clip(sleeves, lambda v: -s * v[:, 0])
    P.add(thick(b, T, .001), dusty, side, uv=lambda v, s=s: canvas(s * np.abs(ang(v)) / np.pi * .9, v[:, 1]), cavity=2)
    P.add(thick(q, T, .001), dusty, side, uv=lambda v, s=s: canvas(s * .45 + np.sin(roll(v, s)[0] / 2) * np.where(np.cos(roll(v, s)[0]) > -2, .4, 0), .1 + np.clip(roll(v, s)[1] + .1, 0, .5), True), cavity=2)
for y in (548, 605, 664):
    o = at(352, y, .235); w = cloth.bvh().ray_cast(Vector((o[0], o[1], 1)), Vector((0, 0, -1))); q = np.array(w[0]); nn = np.array(w[1])
    b = grid([np.stack([np.cos(np.linspace(0, 2 * np.pi, 20, endpoint=False)) * r, np.sin(np.linspace(0, 2 * np.pi, 20, endpoint=False)) * r, np.full(20, z)], 1) for r, z in ((.018, -.004), (.0185, .005), (.0155, .0085), (.012, .006), (.002, .0055))], caps=True)
    P.add(M(outward(b).v @ aimed([0, 0, 1], nn).T + q, outward(b).f), '#5a4435', side, keep=3, stuff='gloss', cavity=0)

# --- Shorts and rope ----------------------------------------------------------------------------------------------
hips = loft([(Y(752), 0, .27, .19, -.185), (Y(728), 0, .285, .215, -.2), (Y(700), 0, .285, .222, -.195), (Y(680), 0, .283, .226, -.193)], exp=2.3)
pl = loft([(Y(905), .198, .152, .152, -.15), (Y(860), .192, .148, .15, -.148), (Y(800), .172, .134, .16, -.155), (Y(745), .15, .135, .17, -.165)], exp=2.2)
def crease(v):
    x, y, z = v.T; a = np.abs(x); l = lambda d, w: np.exp(-(d / w) ** 2); f = z > 0
    return f * (.009 * l(y - Y(790) - .6 * (a - .06), .012) * ss(.02, .06, a) * ss(.22, .14, a) + .008 * l(y - Y(765) - .35 * (a - .06), .012) * ss(.02, .06, a) * ss(.25, .15, a) - .006 * l(x, .005) * (y > Y(800))) + .009 * noise(v * [8, 4, 8], 1, 5) + .005 * np.sin(np.arctan2(z, a - .19) * 6 + y * 8) * ss(.42, .3, y)
sk = relax(grow(melt([hips, both(pl)], .007, 7), crease), 2)
def tatter(v): a = np.arctan2(v[:, 2], np.abs(v[:, 0]) - .19) + (v[:, 0] > 0) * 1.3; return Y(893) + jag(a, .3, .062, 4) - v[:, 1]
hol = lambda v: np.min([np.where(v[:, 2] > .03, np.sqrt(((v[:, 0] - o[0]) * c + (v[:, 1] - o[1]) * s_) ** 2 / a ** 2 + (-(v[:, 0] - o[0]) * s_ + (v[:, 1] - o[1]) * c) ** 2 / b ** 2) - 1, 1) * b for o, a, b, c, s_ in ((at(298, 833, .15), .02, .012, .5, .85), (at(569, 820, .12), .032, .019, .6, -.8))], 0)
sk = clip(clip(clip(sk, tatter), lambda v: v[:, 1] - Y(684) + .012 * np.exp(-(v[:, 0] / .03) ** 2) * (v[:, 2] > 0)), lambda v: -hol(v)); sk = relax(sk, 2, pin_rim=True)
P.add(thick(sk, .012, .001), soft(SHORTS, .16, 9, 4, (Y(880), Y(780), '#6b5c42')), 'legs', cavity=2)
rp = lambda pts, r, n=8, k=40, tw=70: grow(tube(pts, n=n, k=k), 0)
def ropec(v, n): return lin('#a48a62')[None] * (.86 + .3 * (np.sin((v[:, 0] * 1.0 + v[:, 1] * .9 + v[:, 2] * .5) * 420) > 0) + .1 * noise(v, 60, 1))[:, None]
a = np.linspace(-np.pi, np.pi, 61); sb = sk.bvh(); ring = []
for q in a:
    d = Vector((math.sin(q), 0, math.cos(q))); y0 = Y(700) - .012 * max(0, math.cos(q)) ** 3; h = sb.ray_cast(Vector((0, y0, 0)) + d, -d)[0]; ring.append([*(np.array(h) + np.array(d) * .004), .0115])
P.add(tube(ring, n=8, k=120, side=(0, 1, 0), caps=False), ropec, 'body', keep=.8)
kz = ring[30][2] + .014; k0 = np.array([0, Y(711), kz])
P.add(cat(ball(k0, (.026, .021, .016), n=18), *[tube([[*(k0 + [s * .006, 0, 0]), .009], [*(k0 + [s * .018, -.04, .008]), .0095], [*(k0 + [s * .026, -.088, .004]), .0105]], n=8, k=12) for s in (-1, 1)]), ropec, 'body', keep=1.2)
for s in (-1, 1): P.add(box([s * .165, Y(698), ring[30 + s * 6][2] + .004], (.013, .022, .012), .4, rot=(0, s * .3, 0), n=16), '#75684a', 'body')

# --- Head: dark face, thick locks ------------------------------------------------------------------------------------
fc = lambda x, y, z: at(x, y, z)
P.add(ball([0, 1.44, .02], (.135, .125, .14), n=40), '#0a0706', 'head', .1, shade=False, stuff='glow'); P.add(ball([0, at(450, 314, .24)[1], .21], (.062, .032, .045), n=24), '#070404', 'head', .1, shade=False, stuff='glow')
rows = [(300, 112, .175), (335, 124, .23), (380, 131, .262), (430, 125, .287), (480, 100, .292), (515, 68, .285), (540, 32, .272), (552, 6, .262)]
bw = lambda y: pchip([Y(r[0]) for r in rows[::-1]], [r[1] * u * .97 for r in rows[::-1]], np.clip(y, Y(552), Y(300))); bz = lambda y: pchip([Y(r[0]) for r in rows[::-1]], [r[2] for r in rows[::-1]], np.clip(y, Y(552), Y(300)))
def skinof(q, y, out=0): w = bw(y) + out; return np.array([w * math.sin(q), y, .06 + (bz(y) + out - .06) * math.cos(q) ** .8 if math.cos(q) > 0 else .06])
base = loft([(Y(r[0]), 0, r[1] * u * .86, r[2] - .014, .03 + .1 * ss(400, 552, r[0])) for r in rows], exp=2.1)
def lock(pts, n=12, k=26): return tube(pts, n=n, k=k)
R = lambda i, s=0: float(rand(i * 1.37 + 3, s * 7.7 + 1)); L = [base]
for i in range(69):
    q = (i % 23 - 11) / 11 * 1.45 + (R(i) - .5) * .16; layer = i // 23; y0 = Y(322 + 42 * layer * (1 - abs(q) * .3) - 18 * abs(q)); y1 = Y(max(395, 556 - 92 * abs(q) ** 1.5 - R(i, 2) * 46 - 0 * layer)); pts = []
    for t in np.linspace(0, 1, 9):
        y = y0 + (y1 - y0) * t; qq = q * (1 - .2 * t) + .12 * math.sin(t * 4.4 + i * 1.9) * (.4 + t); p = skinof(qq, y, .004 + .006 * layer + .012 * t ** 5 * (1 + R(i, 4))); r = (.0155 + .008 * R(i, 3)) * (1 - t ** 2.6 * .88); pts.append([*p, r, r * .9])
    L.append(lock(pts))
px = lambda *l: [[*at(a, b, c), r] for a, b, c, r in l]
# Loose ends on the sides
L += [lock(px((352, 300, .12, .024), (318, 318, .12, .018), (300, 322, .115, .012), (284, 316, .115, .004))), lock(px((340, 350, .15, .024), (318, 375, .15, .018), (306, 392, .14, .01), (294, 396, .14, .003))), lock(px((560, 330, .1, .024), (575, 350, .1, .016), (588, 362, .1, .006))), lock(px((565, 300, .06, .022), (585, 318, .05, .013), (596, 322, .05, .004))),
      lock(px((345, 420, .2, .02), (322, 430, .19, .014), (312, 446, .19, .005))), lock(px((565, 430, .17, .02), (578, 450, .16, .012), (580, 470, .16, .004)))]
# Cheeks into beard
for s in (0, 1):
    X_ = lambda p: p if not s else 898 - p
    L += [lock(px((X_(384), 262, .11, .02), (X_(366), 290, .15, .026), (X_(352), 330, .17, .026), (X_(342), 380, .18, .02), (X_(338), 430, .19, .008))), lock(px((X_(392), 285, .15, .022), (X_(378), 315, .2, .026), (X_(366), 360, .225, .022), (X_(362), 410, .235, .008)))]
def groove(dirf, deep, num, seed):
    return lambda v: deep * (np.abs(np.sin(dirf(v) * num + 1.6 * noise(v * [9, 4, 9], 1, seed))) ** .7 - .75) + .0022 * noise(v, 30, seed)
beard = melt(L, .0048, 2); beard = clip(beard, lambda v: .034 - np.sqrt((v[:, 0] / 1.75) ** 2 + ((v[:, 1] - at(450, 315, .24)[1]) * 1.05) ** 2) if True else 0) if False else beard
mouth = at(450, 314, .26); beard = grow(beard, lambda v: -.055 * np.exp(-((v[:, 0] / .055) ** 4 + ((v[:, 1] - mouth[1]) / .026) ** 4)) * (v[:, 2] > .1))
beard = grow(beard, groove(lambda v: np.arctan2(v[:, 0], v[:, 2] - .02) / (.35 + .65 * ss(Y(560), Y(420), v[:, 1])), .0042, 30, 2))
def hairc(v, n):
    a = np.arctan2(v[:, 0], v[:, 2]); g = noise(np.stack([a * 13, v[:, 1] * 6, v[:, 2] * 0], 1), 1, 3); c = lin(HAIR)[None] * (1 + .3 * g + .16 * noise(v, 26, 5))[:, None]
    return mix(c, lin('#555a34')[None], .45 * np.maximum(0, noise(v, 8, 8)) + .3 * ss(1.05, .95, v[:, 1]))
P.add(beard, hairc, 'head', .6, stuff='hair', keep=.8, cavity=2.2)
dark = lambda v: np.sqrt((v[:, 0] / .052) ** 2 + ((v[:, 1] - mouth[1]) / .023) ** 2)
st = []
for s in (0, 1):
    X_ = lambda p: p if not s else 899 - p
    for i, (dy, r, l) in enumerate(((0, .024, 1), (8, .022, .8), (-3, .019, 1.12))):
        e = 6 * s; st.append(lock(px((X_(449), 292 + dy * .5, .262 + i * .004, r * .7), (X_(425), 283 + dy, .268 + i * .005, r * 1.05), (X_(402), 296 + dy, .262 + i * .006, r * 1.1), (X_(390 - i * 3), 322 + dy + e, .252 + i * .006, r * .9), (X_(384 - i * 5), 345 + dy * l + e, .256, r * .55), (X_(372 - i * 3 + (i == 1) * 14), 362 - i * 4 + e * 1.5, .262, .004)), n=14, k=34))
tache = melt(st, .005, 2); tache = grow(tache, groove(lambda v: v[:, 1] + .45 * np.abs(v[:, 0]) + 0 * v[:, 2], .0042, 150, 5)); P.add(tache, hairc, 'head', .6, stuff='hair', keep=.9, cavity=2.2)
# Hair
Q = [ball([0, 1.45, -.055], (.158, .15, .145), n=40), ball([0, 1.3, -.1], (.18, .19, .1), n=32)] + [ball([s * .115, 1.33, .0], (.075, .2, .095), n=28) for s in (-1, 1)]
for s in (-1, 1):
    for i, (z, y1, w) in enumerate(((.07, 1.17, .15), (.03, 1.1, .175), (-.015, 1.14, .19), (-.06, 1.07, .19))):
        Q.append(tube([[s * .09, 1.565, z * .5, .028], [s * .145, 1.47, z * .9, .034], [s * (w - .01), 1.33, z, .034], [s * (w + .012 * math.sin(i * 3)), 1.2, z + .012, .024], [s * (w + .01), y1, z + .02 * math.sin(i * 2 + s), .005]], n=12, k=26))
f = lambda *l: Q.append(lock(px(*l), n=14, k=34))
f((449, 186, .14, .02), (428, 171, .165, .031), (402, 184, .168, .031), (388, 208, .16, .022), (386, 233, .155, .005)); f((449, 176, .11, .026), (415, 164, .125, .037), (380, 190, .125, .036), (362, 226, .115, .03), (340, 256, .11, .02), (322, 262, .105, .005))
f((449, 168, .05, .03), (405, 160, .06, .04), (362, 195, .06, .04), (345, 240, .05, .038), (318, 272, .02, .03), (290, 282, .0, .018), (270, 276, 0, .005)); f((380, 200, -.02, .04), (345, 250, -.04, .042), (318, 300, -.05, .036), (290, 330, -.06, .02))
f((395, 200, .14, .02), (374, 228, .145, .026), (368, 262, .14, .022), (372, 292, .15, .008)); f((452, 186, .14, .02), (478, 172, .165, .031), (502, 190, .162, .03), (516, 222, .15, .022), (524, 252, .145, .005))
f((452, 176, .11, .026), (488, 162, .125, .037), (520, 192, .115, .036), (534, 232, .1, .03), (546, 275, .09, .022), (560, 300, .08, .006)); f((452, 168, .05, .03), (500, 164, .05, .038), (533, 205, .03, .038), (546, 250, .01, .036), (562, 292, -.02, .026), (574, 312, -.03, .007))
f((502, 196, .14, .02), (524, 232, .135, .026), (530, 270, .13, .024), (528, 300, .14, .008)); f((449, 172, .03, .02), (438, 156, .04, .018), (422, 148, .045, .012), (406, 149, .045, .003))
for i in range(15):
    q = np.pi + (i - 7) / 7 * 1.55; y1 = Y(352 + 48 * R(i, 5)); pts = []
    for t in np.linspace(0, 1, 9): w = .035 + .115 * ss(-.1, .3, t) + .06 * ss(.2, .9, t); pts.append([w * math.sin(q + .1 * math.sin(t * 4 + i)), 1.6 + (y1 - 1.6) * t ** 1.35, .0 + .92 * w * math.cos(q) - .05 * t, .036 * (1 - t ** 3 * .85)])
    Q.append(lock(pts, n=12, k=24))
hair = melt(Q, .0056, 3); hair = M(hair.v * np.stack([1 - .1 * ss(1.4, 1.52, hair.v[:, 1]), np.ones(len(hair.v)), np.ones(len(hair.v))], 1), hair.f); hair = clip(hair, lambda v: .06 + 0 * v[:, 0] - np.maximum(v[:, 2] - .0, 0) * .0 - np.sqrt(((v[:, 0]) / 1.1) ** 2 + ((v[:, 1] - 1.435) / 1.0) ** 2) if False else -np.ones(len(v)))
hair = grow(hair, groove(lambda v: np.where(v[:, 2] > .03, np.abs(v[:, 0]) * 2.2 + v[:, 1] * 1.6, np.arctan2(v[:, 0], v[:, 2] + .05)), .0055, 20, 6)); P.add(hair, hairc, 'head', .6, stuff='hair', keep=.8, cavity=2)

# --- Leaves, vines and twigs caught in it -----------------------------------------------------------------------------
hull = cat(beard, hair, tache); hb = hull.bvh()
def z_on(x, y, lift=.006, floor=-.1): h = hb.ray_cast(Vector((x, y, 1)), Vector((0, 0, -1))); return max(floor, h[0][2] + lift) if h[0] is not None else floor
def leaf(a, b, wide, cuts=0, color='#5f7d3a', z=None, bend=.012):
    A_, B_ = at(*a, .27), at(*b, .27); L_ = np.linalg.norm((B_ - A_)[:2]); d = (B_ - A_)[:2] / L_; w = wide * u / 2; s, t = np.meshgrid(np.linspace(-1, 1, 25), np.linspace(0, 1, 37), indexing='xy'); g = grid(np.stack([s, t, 0 * s], 2), closed=False)
    prof = lambda t: np.maximum(0, np.sin(np.pi * np.clip(t, 0, 1) ** .72)) ** .75
    def f(v):
        s, t = v[:, 0], v[:, 1]; e = np.abs(s) - prof(t)
        if cuts:
            ph = (t - .16 - .28 * np.abs(s)) * cuts; hit = np.abs(ph - np.round(ph)) / cuts; e = np.maximum(e, np.where((np.abs(s) > .34) & (t > .16) & (t < .93), .035 * np.minimum(1, (np.abs(s) - .3) * 2.2) - hit, -1) * 2)
        return e
    m = clip(g, f); s, t = m.v[:, 0], m.v[:, 1]; xy = A_[:2] + np.outer(t * L_, d) + np.outer(s * w, [-d[1], d[0]]); zz = np.array([z if z is not None else 0.0] * len(xy))
    if z is None:
        c = np.array([z_on(*(A_[:2] + d * L_ * q)) for q in (0, .35, .7, 1)]); c[1:3] = np.maximum(c[1:3], (c[0] + c[3]) / 2); zz = np.interp(t, (0, .35, .7, 1), c)
        zz = np.maximum(zz, [z_on(x, y, .004) * (abs(z_on(x, y, .004) - q) < .02) + q * (abs(z_on(x, y, .004) - q) >= .02) for (x, y), q in zip(xy, zz)])
    m = M(np.column_stack([xy, zz + bend * (np.abs(s) * .6 - .0) - bend * 1.2 * np.maximum(0, t - .6)]), m.f); m = m if m.normals()[:, 2].sum() > 0 else M(m.v, m.f[:, ::-1])
    k = np.abs(s); col = lin(color)[None] * (1 + .35 * np.exp(-(k / .06) ** 2) + .1 * noise(m.v, 40, 2) - .18 * ss(.3, 1, k))[:, None]; col = col
    th = thick(m, .0035); full = np.vstack([col] * 6)[:0]; mid = (A_, d, L_, w)
    def paint(v, n): r = v[:, :2] - A_[:2]; k = np.abs(r @ [-d[1], d[0]]) / w; return lin(color)[None] * (1 + .4 * np.exp(-(k / .07) ** 2) + .1 * noise(v, 40, 2) - .2 * ss(.3, 1, k))[:, None]
    P.add(th, paint, 'head', .3, keep=1.2, cavity=0, blocks=True)
G1, G2, G3 = '#4d6636', '#597239', '#475a31'
leaf((416, 358), (381, 456), 74, 5, G1); leaf((434, 361), (442, 412), 30, 0, G2); leaf((366, 322), (318, 370), 36, 4, G2); leaf((528, 318), (574, 363), 32, 4, G2); leaf((531, 402), (538, 453), 38, 5, G3); leaf((491, 456), (478, 495), 24, 3, G2); leaf((497, 438), (511, 460), 16, 0, G2)
leaf((496, 470), (506, 492), 13, 0, G2); leaf((499, 455), (511, 473), 13, 0, G2); leaf((410, 458), (400, 478), 14, 0, G2); leaf((416, 470), (408, 486), 12, 0, G2); leaf((372, 302), (352, 314), 20, 3, G2); leaf((472, 366), (464, 379), 11, 0, G2)
for a, b, w, z in (((352, 218), (303, 252), 16, .13), ((364, 212), (349, 250), 18, .15), ((490, 160), (539, 185), 18, .12), ((528, 216), (553, 262), 16, .13)): leaf(a, b, w, 6, G2, z=z)
def vine(pts, r=.0062, color='#73934a', on='head', lift=.008, k=26):
    q = [at(x, y, .26) for x, y in pts]; q = spline(np.array(q), k); z = np.array([z_on(p[0], p[1], lift, -.3) for p in q]); ok = z > -.29
    z = np.interp(np.arange(k), np.arange(k)[ok], z[ok]) if ok.any() else np.full(k, .15); z = np.convolve(np.pad(z, 3, 'edge'), np.ones(7) / 7, 'valid') + .003
    P.add(tube(np.column_stack([q[:, :2], z, np.linspace(r, r * .5, k)]), n=8, k=k), soft(color, .15, 40), on, .2, keep=1.1)
vine([(427, 346), (420, 368), (398, 384)]); vine([(487, 347), (502, 375), (503, 420), (493, 470)]); vine([(410, 436), (418, 465), (439, 479)]); vine([(419, 474), (420, 495), (412, 512)], .005); vine([(358, 271), (350, 298), (335, 312)]); vine([(566, 452), (574, 490), (556, 516), (543, 498)], .007)
T_ = '#8a6552'
for t, r in (([(400, 352), (394, 376), (374, 391), (340, 407)], .0085), ([(376, 390), (370, 408), (357, 416)], .006), ([(331, 404), (325, 430), (305, 449)], .0075), ([(322, 440), (335, 474)], .006), ([(346, 480), (341, 500), (349, 519)], .0085), ([(507, 370), (536, 386), (549, 401), (592, 412)], .009), ([(536, 386), (548, 368), (561, 361)], .006), ([(585, 411), (594, 427)], .005), ([(482, 417), (501, 433)], .008), ([(565, 447), (580, 465)], .006)): vine(t, r, T_, lift=.01, k=16)
for t in ([(368, 190, .1, .0085), (350, 196, .1, .0075), (330, 200, .1, .004)], [(352, 195, .1, .006), (345, 183, .1, .003)], [(522, 200, .1, .009), (547, 216, .1, .008), (559, 229, .1, .006), (569, 231, .1, .003)], [(546, 215, .1, .0065), (556, 202, .1, .0055), (568, 201, .1, .003)], [(290, 288, 0, .012), (255, 293, 0, .0105), (225, 298, 0, .008), (199, 301, 0, .004)], [(258, 292, 0, .008), (245, 280, 0, .0075), (236, 266, 0, .004)]):
    P.add(tube(px(*t), n=8, k=14), soft(T_, .2, 40), 'head', .3, keep=1.2, stuff='plain')
# A long vine over his shoulder
cb = cloth.bvh(); q = spline(np.array([at(x, y, .1) for x, y in ((583, 308), (604, 342), (619, 392), (606, 430), (588, 456))]), 24); v_ = []
for p_ in q: h = cb.ray_cast(Vector((p_[0], p_[1], 1)), Vector((0, 0, -1)))[0]; v_.append([p_[0], p_[1], (h[2] if h else .05) + .008, .0075])
P.add(tube(v_, n=8, k=26), '#73934a', side, .2)

# --- Necklace ------------------------------------------------------------------------------------------------------------
tb = torso.bvh()
def chest(x, y, lift=.01): p = at(x, y, .22); h = tb.ray_cast(Vector((p[0], p[1], 1)), Vector((0, 0, -1)))[0]; return np.array([p[0], p[1], h[2] + lift])
P.add(tube([[*chest(x, y, .012), .0085] for x, y in ((352, 455), (366, 500), (384, 538), (408, 568), (436, 584), (465, 589), (496, 579), (520, 552), (533, 515), (544, 470))], n=8, k=60), ropec, 'chest', keep=1.2)
BONE = '#d8c9a8'
for a, b in (((427, 560), (417, 634)), ((496, 558), (512, 630))):
    p, q = chest(*a, .022), chest(*b, .02); d = unit(q - p); s = np.cross(d, [0, 0, 1.]); P.add(melt([tube([[*p, .0095], [*((p + q) / 2), .0078], [*q, .0095]], n=14, k=16), *[ball(o + s * e * .009 + d * f_ * .003, .0125, n=14) for o, f_ in ((p, -1), (q, 1)) for e in (-1, 1)]], .0035, 2), soft(BONE, .1, 40), 'chest', keep=1.2, stuff='plain')
    P.add(ball(p + d * .022, (.0135, .0085, .0125), n=12), ropec, 'chest')
c0 = chest(465, 595, .012); rr = []
for t in np.linspace(0, 1, 9):
    a = np.linspace(-1.02, 1.02, 41); r = .046 * t * (1 + .05 * np.cos(a * 22) * t); rr.append(np.stack([c0[0] + np.sin(a) * r * .86, c0[1] - np.cos(a) * r - 0 * a, c0[2] + .004 + .016 * np.sin(np.pi * min(t, .97) ** .8) + .003 * np.cos(a * 22) * t], 1))
sc = grid(rr, closed=False); sc = sc if sc.normals()[:, 2].sum() > 0 else M(sc.v, sc.f[:, ::-1])
P.add(thick(sc, .004), lambda v, n: mix(np.tile(lin('#e2d0b8'), (len(v), 1)), lin('#b5715a')[None], np.exp(-(np.hypot(v[:, 0] - c0[0], v[:, 1] - c0[1]) - .012) ** 2 / .00012) * .8), 'chest', .1)
P.add(turn(ball(chest(396, 581, .014), (.0135, .036, .012), n=20), 0, 0, -.18, chest(396, 581)), soft('#93a5ac', .2, 60), 'chest', .1); P.add(turn(ball(chest(525, 573, .014), (.019, .027, .013), n=20), 0, 0, .4, chest(525, 573)), soft('#c48a72', .15, 60), 'chest', .1)

# --- Hammer --------------------------------------------------------------------------------------------------------------
HL, RL, HZ = .262, .142, float(os.environ.get('HEAD', .5)); lg, bare, crack = split_log(HL, RL, RL * .985, 4); P.add(move(lg, [0, 0, HZ]), lambda v, n: logwood(v - [0, 0, HZ], n, HL, bare * .6, crack, '#77604c'), to='weapon', cavity=1.4, stuff='plain', keep=1.2)
for y in (-.155, .16):
    an = np.linspace(0, 2 * np.pi, 48, endpoint=False); r = [np.stack([np.cos(an) * (RL * f_ + .003 * np.cos(an * 4 + y)), np.full(48, y + h + .003 * np.sin(an * 3)), HZ + np.sin(an) * (RL * f_ + .003 * np.cos(an * 4 + y))], 1) for h, f_ in ((-.027, .97), (-.027, 1.045), (-.022, 1.062), (.022, 1.062), (.027, 1.045), (.027, .97))]
    P.add(outward(grid(r)), lambda v, n: mix(lin('#918c87')[None] * (1 + .15 * noise(v, 30, 2))[:, None], lin('#8a5236')[None], np.clip(noise(v, 14, 5) * 1.6 - .1, 0, .85)), to='weapon', stuff='metal')
hd = tube([[0, 0, -.4, .031], [.002, 0, -.1, .029], [0, 0, .1, .029], [0, 0, HZ - .06, .03]], n=18, k=30, side=(0, 1, 0)); P.add(hd, wood('#7d6250', '#8f7863', 2, 6, 9), to='weapon', stuff='plain')
P.add(tube([[0, 0, HZ, .046], [0, 0, HZ + RL + .028, .046], [0, 0, HZ + RL + .034, .04]], n=18, k=10, side=(0, 1, 0)), wood('#7d6450', '#8f755c', 2, 8, 9), to='weapon', stuff='plain')
P.save(os.path.join(os.environ.get('OUT', '.'), 'hermit.json'))
