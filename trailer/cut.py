"""The cut is marked on a 24 fps timeline. Takes and output run at 60 fps."""
from pathlib import Path
import argparse, json, subprocess
from prepare import versions

def read_order():
    timeline = []
    tick = 0
    for shot, game, start, length, words, kind, see in json.loads(Path('order.json').read_text()):
        if game not in versions or length <= 0 or length % 2 or start % 2:
            raise ValueError(f'Bad version or fractional frame in {shot}')
        if isinstance(words, str):
            words = [[words, .35, min(length / 24 - .05, 3.4)]] if words else []
        for word, a, b in words:
            if not Path('words', word+'.png').is_file() or not 0 <= a < b <= length/24:
                raise ValueError(f'Bad caption in {shot}')
        timeline.append(dict(shot=shot, game=game, first=start, frames=length*5//2,
                             at=tick/24, sec=length/24, take='out/takes/'+shot,
                             word=words, kind=kind, see=see))
        tick += length
    ids = {x['shot'] for x in timeline}
    marks = json.loads(Path('marks.json').read_text())
    if len(ids) != len(timeline) or any(m[0] not in ids for m in marks.values()):
        raise ValueError('Duplicate shot or missing shot for a sound cue')
    Path('out').mkdir(exist_ok=True)
    Path('out/times.json').write_text(json.dumps(timeline,indent=2))
    Path('out/marks.json').write_text(json.dumps(marks))
    print(f'{len(ids)} shots, {tick*5//2} frames, {tick/24:.3f} seconds')
    return timeline

def check(row):
    first = row['first']*5//2
    ext = 'png' if row['shot'] in ('SW','BD','T','END') else 'jpg'
    folder = Path(row['take'])
    for n in range(first, first+row['frames']):
        frame = folder / f'{n:04}.{ext}'
        if not frame.is_file() or not frame.stat().st_size:
            raise FileNotFoundError(frame)
    return ['-framerate','60','-start_number',str(first),'-i',str(folder/f'%04d.{ext}')]

def ffmpeg(*args):
    subprocess.run(['ffmpeg','-v','error','-y',*args],check=True)

def segment(row, dest, width):
    inputs = check(row)
    graph = f'[0:v]scale={width}:{width*9//16}:flags=lanczos,setsar=1,fps=60[a]'
    for i,(name,start,end) in enumerate(row['word'],1):
        inputs += ['-loop','1','-framerate','60','-t',str(row['sec']),'-i',f'words/{name}.png']
        graph += (f';[{i}:v]format=rgba,scale={width}:-1,fade=in:st={start}:d=0.2:alpha=1,'
                  f'fade=out:st={end-.25}:d=0.25:alpha=1[w{i}];'
                  f'[a][w{i}]overlay=(W-w)/2:(H-h)/2:eof_action=pass[a]')
    ffmpeg(*inputs,'-filter_complex',graph+';[a]format=yuv420p[v]','-map','[v]',
           '-frames:v',str(row['frames']),'-c:v','libx264','-qp','8','-preset','veryfast',
           '-threads','3',dest)

if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('action',choices=['check','frames','cut'])
    p.add_argument('shots',nargs='*')
    p.add_argument('--width',type=int,default=1920)
    args = p.parse_args()
    timeline = {x['shot']:x for x in read_order()}
    rows = [timeline[n] for n in args.shots or timeline]
    if args.action != 'check':
        for row in rows: check(row)
    if args.action == 'cut':
        for row in rows: segment(row,'out/'+row['shot']+'.mkv',args.width)
        Path('out/segments.txt').write_text(''.join(f"file '{r['shot']}.mkv'\n" for r in rows))
