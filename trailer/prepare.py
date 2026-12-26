"""Rebuild a filming tree from public game history and the changes for a shot."""
from pathlib import Path
import json, os, subprocess as sp, sys, tempfile
here = Path(__file__).resolve().parent
os.chdir(here)
versions = json.loads(Path('variants/versions.json').read_text())
def prepare(name):
    rev = versions[name]
    out = Path('out') / name
    if out.exists(): return
    Path('out').mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir='out') as temp:
        game = Path(temp) / 'game'
        game.mkdir()
        archive = sp.check_output(['git', '-C', '..', 'archive', rev, 'src', 'favicon.svg', 'public', 'tools', 'index.html', 'package.json', 'vite.config.ts', 'tsconfig.json'])
        sp.run(['tar', 'xf', '-', '-C', game], input=archive, check=True)
        for part in {'battery':['carry'], 'prop':['carry','battery'], 'chase':['run']}.get(name, []) + [name]:
            patch = Path('variants') / (part + '.patch')
            if patch.exists():
                sp.run(['patch','-s','-p1','-d',game],input=patch.read_bytes(),check=True)
        (game/'node_modules').symlink_to('../../../node_modules',target_is_directory=True)
        game.rename(out)
if __name__ == '__main__':
    for name in sys.argv[1:] or versions: prepare(name)
