/**
 * Which awards come up in matches between computer players, and which are given.
 *   ~/.local/share/totem-climb/cpu-turn node tools/awards.mjs [--n 40] [--players 5] [--from 1] [--show] [--workers 4]
 * The matches are shared out between a few workers of this one job. Each worker is an evening of its own.
 */
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { build } from 'vite';

const args = process.argv.slice(2);
const opt = (n, other) => Number(args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : other);
const dir = join(process.cwd(), `.awards-${process.pid}`);
await build({ configFile: false, logLevel: 'error', build: { ssr: 'tools/awards-lab.ts', outDir: dir, emptyOutDir: true, minify: false }, ssr: { noExternal: true } });
try {
  const file = pathToFileURL(join(dir, 'awards-lab.js')).href;
  const [n, workers] = [opt('n', 40), Math.min(opt('workers', 4), opt('n', 40))];
  const each = Math.ceil(n / workers);
  const parts = await Promise.all(Array.from({ length: workers }, (_, i) => new Promise((done, fail) => {
    const w = new Worker(`import { parentPort } from 'node:worker_threads'; const { evening } = await import(${JSON.stringify(file)}); parentPort.postMessage(await evening(${Math.min(each, n - i * each)}, ${opt('players', 5)}, ${opt('from', 1) + i * each}));`, { eval: true });
    w.on('message', done).on('error', fail);
  })));
  const { report } = await import(file);
  report(parts, opt('players', 5), args.includes('--show'));
} finally { rmSync(dir, { recursive: true, force: true }); }
process.exit(0);
