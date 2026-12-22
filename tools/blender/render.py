"""Makes the pictures.  blender -b -P tools/blender/render.py -- <scene,scene> <folder> [--view wide|tall|both] [--draft] [--scale 0.5] [--samples 256]
--cook: only sculpt and cache the shapes, so the turn on the graphics card is short.
--regrade: only light and colour again, from the last render in that folder; no graphics card needed.
Final pictures are 2400x1350 and 1080x2340."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio as S
import scenes

a = sys.argv[sys.argv.index('--') + 1:]
opt = lambda k, d: a[a.index('--' + k) + 1] if '--' + k in a else d
names, out = a[0].split(','), a[1]
draft = '--draft' in a
scale = float(opt('scale', 0.33 if draft else 1))
samples = int(opt('samples', 32 if draft else 200))
view = opt('view', 'both')
os.makedirs(out, exist_ok=True)
for name in names:
    S.reset()
    cams, marks, grade = scenes.SCENES[name](1 if draft else 2)
    if '--cook' in a:
        continue
    where = {}
    for v, (w, h) in {'wide': (2400, 1350), 'tall': (1080, 2340), 'logo': (2400, 1240), 'icon': (1024, 1024)}.items():
        if v not in cams or (view not in (v, 'both') and v not in ('logo', 'icon')):
            continue
        S.setup(int(w * scale), int(h * scale), samples)
        S.bpy.context.view_layer.update()
        where[v] = {k: ([S.spot_on(cams[v], p) for p in q] if isinstance(q, list) else S.spot_on(cams[v], q)) for k, q in marks.items()}
        for o in sum(grade.get('hide', {}).values(), []):
            o.hide_render = o in grade['hide'].get(v, [])
        S.render(cams[v], os.path.join(out, name + ('-tall' if v == 'tall' else '') + '.png'), {**grade, **grade.get(v, {}), 'again': '--regrade' in a}, v == 'logo')
    if marks:
        json.dump(where, open(os.path.join(out, name + '.json'), 'w'))
