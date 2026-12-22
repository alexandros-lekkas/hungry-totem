"""Makes meshes on all cores and keeps them in a cache. Run by render.py with the system Python."""
import hashlib
import importlib
import json
import multiprocessing as mp
import os
import pickle
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
CACHE = os.environ.get('TOTEM_ART_CACHE', os.path.expanduser('~/.cache/hungry-totem-art'))
PARTS = []


def key(job):
    """A model is made again when its file, the shapes it is built on or its settings change."""
    h = hashlib.sha1()
    for f in sorted({'sdf.py', job['module'] + '.py', *job.get('uses', [])}):
        h.update(open(os.path.join(HERE, f), 'rb').read())
    h.update(json.dumps(job, sort_keys=True).encode())
    return h.hexdigest()[:16]


def path(job):
    return os.path.join(CACHE, f"{job['module']}-{job['name']}-{key(job)}.pkl")


def one(i):
    t = time.time()
    try:
        return i, PARTS[i].cook(), time.time() - t
    except Exception as e:  # one bad piece should not stop the rest
        print('  !!', PARTS[i].name or PARTS[i].mat, repr(e), flush=True)
        return i, None, 0


def main():
    global PARTS
    jobs = [j for j in json.load(open(sys.argv[1])) if not os.path.exists(path(j))]
    if not jobs:
        return
    os.makedirs(CACHE, exist_ok=True)
    spans = []
    for j in jobs:
        made = getattr(importlib.import_module(j['module']), j['name'])(**j.get('args', {}))
        spans.append((len(PARTS), len(PARTS) + len(made)))
        PARTS += made
    t = time.time()
    done = [None] * len(PARTS)
    with mp.get_context('fork').Pool(min(22, len(os.sched_getaffinity(0)), len(PARTS))) as pool:
        for i, r, s in pool.imap_unordered(one, range(len(PARTS)), chunksize=1):
            done[i] = r
            if s > 20:
                print(f'  slow: {PARTS[i].name or PARTS[i].mat} {s:.0f}s {len(r["v"])}', flush=True)
    for j, (a, b) in zip(jobs, spans):
        with open(path(j) + '.tmp', 'wb') as f:
            pickle.dump([d for d in done[a:b] if d], f, 4)
        os.replace(path(j) + '.tmp', path(j))
    print(f'cooked {len(PARTS)} parts in {time.time() - t:.0f}s, {sum(len(d["v"]) for d in done if d) // 1000}k points', flush=True)


if __name__ == '__main__':
    main()
