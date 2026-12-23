/** node tools/float.mjs [--count 20] [--from 0] [--list word]: things in the air, sunk things, plants through floors, ground through floors. */
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url'; import { buildSync } from 'esbuild';
const opt = (n, o) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : o);
const file = join(mkdtempSync(join(tmpdir(), 'float-')), 'f.mjs');
buildSync({ entryPoints: ['tools/float.ts'], bundle: true, format: 'esm', outfile: file, logLevel: 'error' });
const { floats } = await import(pathToFileURL(file).href);
const [from, count, list] = [Number(opt('from', 0)), Number(opt('count', 20)), opt('list')];
const all = new Map();
for (let i = from; i < from + count; i++) for (const f of floats(i, 2 + (i % 7))) {
  const k = `${f.what} | ${f.at.replace(/ [-\d].*/, '')}`, a = all.get(k) ?? { n: 0, islands: new Set(), worst: { how: 0 } };
  a.n++; a.islands.add(i); if (f.how > a.worst.how) a.worst = { ...f, map: i }; all.set(k, a);
  if (list && k.includes(list)) console.log(i, k, f.at, f.x.toFixed(1), f.y.toFixed(1), f.z.toFixed(1), f.how.toFixed(2));
}
for (const [k, a] of [...all].sort((p, q) => q[1].n - p[1].n)) console.log(String(a.n).padStart(5), k.padEnd(50), `${a.islands.size} islands; worst map ${a.worst.map} (${a.worst.x.toFixed(1)}, ${a.worst.y.toFixed(1)}, ${a.worst.z.toFixed(1)}) ${a.worst.how.toFixed(2)} m, ${a.worst.at}`);
