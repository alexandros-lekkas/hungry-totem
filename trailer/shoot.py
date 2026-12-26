"""Film the whole timeline or the shot IDs on the command line."""
import json, os, subprocess, sys
from pathlib import Path
from prepare import prepare
from cut import read_order, check

def run(*args, **env):
    subprocess.run(list(map(str,args)), env={**os.environ, **env}, check=True)

def build(name):
    prepare(name)
    game = Path('out') / name
    subprocess.run(['npx','vite','build','--logLevel','error'],cwd=game,check=True)
    return game / 'dist'

def shoot(row):
    name, game = row['shot'], row['game']
    dest = row['take']
    prepare(game)
    print('Filming',name,row['see'],flush=True)
    if name == 'SW':
        # The arms change at frame 345. Warm up from the start of the pier move.
        for version, start, jobs in [
            ('sea',0,'266:0:.5,67:.5:1,76:1:1.5,256:1.5:2,143:2:2.5,207:2.5:3,228:3:3.5,229:3.5:5,229:5:6.6'),
            ('pier',5.75,'229:5:6.6,229:6.6:8.5')]:
            run('node','shots/swoop.mjs','--out',dest,'--size','1920x1080','--from',start,
                '--moments',8,'--pages',2,'--jobs',jobs,DIST=str(build(version)))
    elif name == 'BD':
        plan = dict(toChaos=[4,42],press=48,go=[112,154],start=168,
                    acts=[[52,4,7],[56,1,4],[58,2,8],[64,3,6],[84,0,5]])
        run('node','shots/board.mjs','out/board',build(game),'out/room',
            LEVEL='high',N='226',PLAN=json.dumps(plan))
        run(sys.executable,'shots/board.py','out/room',dest,4,213)
    elif name == 'T':
        run('node','shots/title.mjs',build(game),'out/logo','move','shots/title.json','B',180)
        run(sys.executable,'shots/title.py','out/logo',dest,720,36)
    elif name == 'END':
        dist = build(game)
        run('node','shots/end.mjs',dist,'out/screen','back',121)
        run('node','shots/end.mjs',dist,'out/computer','film',0,239,BACK='out/screen')
        run(sys.executable,'shots/end.py','png','out/computer',dest)
    elif name == 'Q6':
        run('node','shots/tree.mjs',name,'--big',1,DIST=str(build(game)),QUALITY='ultra')
    else:
        first = row['first']*5//2
        start = {'LG':0, 'Q9':168}.get(name,first)
        run('node','shots/play.mjs',name,'--mode','final','--fps',60,'--moments',16,
            '--from',start/60,'--to',(first+row['frames'])/60,'--out','out/takes',
            GAME='out/'+game,FAST='1',SHUTTER='0.4' if name=='LG' else '0.3')
    check(row)

if __name__ == '__main__':
    rows = {r['shot']:r for r in read_order()}
    for name in sys.argv[1:] or rows: shoot(rows[name])
