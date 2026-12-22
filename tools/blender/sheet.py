"""Every character on grey, to compare with References/characters_final.
blender -b -P tools/blender/sheet.py -- out.png [names]"""
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio as S

STAND = {'hands': [{'at': (-0.36, 0.56, 0.05)}, {'at': (0.36, 0.56, 0.05)}]}
BRUTE = {'hands': [{'at': (-0.53, 0.62, 0.06)}, {'at': (0.53, 0.62, 0.06)}]}
MALLET = {'hands': [{'at': (-0.23, 0.86, 0.33), 'along': (0.75, 0.35, 0.35), 'grip': (-0.8, 0.5, 0.1), 'pole': (-1, -0.6, -0.1)}, {'at': (0.40, 0.70, 0.27), 'along': (-0.3, -0.7, 0.35), 'grip': (-0.8, 0.5, 0.1), 'pole': (1, -0.2, -0.4)}]}
CAST = {'camper': STAND, 'tiny': STAND, 'grandma': STAND, 'dad': STAND, 'beanie': STAND, 'fisherman': BRUTE, 'clown': MALLET, 'hermit': BRUTE}

if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]
    names = a[1:] or list(CAST)
    S.reset()
    made = S.cooked([{'module': 'people', 'name': n, 'args': {'pose': CAST[n]}} for n in names])
    x = 0
    big = {'fisherman', 'clown', 'hermit'}
    for n, parts in zip(names, made):
        k = 1.15 if n in big else 1.0
        w = 0.82 if n in big else 0.5
        x += w
        S.model(parts, S.place(x * 1.0, 0, 0, 0, k), n)
        x += w
    S.add_mesh({'v': [(-20, 0, -20), (20, 0, -20), (20, 0, 20), (-20, 0, 20)], 'f': [[3, 2, 1, 0]], 'mat': 'flat:c8c8c8'})
    S.sky('c9ced6', 'c9ced6', clouds=0, strength=0.55)
    S.light('AREA', (x / 2 - 3, 5, 5), 420, 'ffffff', 3, (x / 2, 0.8, 0))
    S.light('AREA', (x / 2 + 4, 3, 4), 120, 'dfe8ff', 3, (x / 2, 0.8, 0))
    h = 2.05
    dist = 9
    asp = min(2.4, (x + 0.2) / h)
    S.setup(int(1000 * asp), 1000, 64, 'None')
    cam = S.camera((x / 2, 1.0, dist), (x / 2, 0.88, 0), 36 * dist / (h * asp) if asp >= 1 else 36 * dist / h)
    S.render(cam, a[0], {'bloom': 0.05, 'vignette': 0, 'sat': 1.0})
