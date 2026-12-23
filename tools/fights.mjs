/** node tools/fights.mjs 1,2,3 [--all]: where two surfaces of the buildings lie in one plane and flicker. */
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url'; import { build } from 'esbuild';
const blank = () => new Proxy(() => {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'data' ? new Uint8Array(4) : k === 'width' ? 1 : blank()), apply: () => blank(), set: () => true });
globalThis.document = { createElement: () => ({ width: 1, height: 1, style: {}, getContext: blank, addEventListener() {} }), createElementNS: () => ({ style: {}, addEventListener() {} }), addEventListener() {}, body: { dataset: {} } };
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} }); globalThis.localStorage ??= { getItem: () => null, setItem() {} }; globalThis.window ??= globalThis; globalThis.addEventListener ??= () => {}; globalThis.location ??= { search: '', href: 'http://x/' }; globalThis.Image ??= class { decode() { return Promise.reject(new Error('no pictures here')); } };
const file = join(mkdtempSync(join(tmpdir(), 'fights-')), 'f.mjs');
await build({ entryPoints: ['tools/fights.ts'], bundle: true, format: 'esm', platform: 'node', outfile: file, logLevel: 'error', loader: { '.css': 'empty' }, define: { 'import.meta.env.BASE_URL': '"/"' } });
const { fights } = await import(pathToFileURL(file).href);
Error.stackTraceLimit = 4;
const { readFileSync } = await import('node:fs');
const lines = readFileSync(file, 'utf8').split('\n');
/** The line of the bundle that made it. */
const source = (by) => { const at = by.match(/:(\d+):\d+\)?$/); return (at ? lines[at[1] - 1].trim() : by).slice(0, 150); };
const all = new Map();
for (const m of process.argv[2].split(',').map(Number)) for (const f of fights(m, 5)) {
  const k = `${f.at.replace(/ -?\d.*/, '')} | ${f.by.map(source).sort().join('\n             ')}`, a = all.get(k) ?? { area: 0, n: 0, islands: new Set(), f }; a.area += f.area; a.n++; a.islands.add(m); if (f.area > a.f.area) a.f = { ...f, map: m }; a.f.map ??= m; all.set(k, a);
}
const list = [...all].sort((p, q) => q[1].area / q[1].islands.size - p[1].area / p[1].islands.size);
console.log(list.length, 'spots');
for (const [k, a] of list.slice(0, process.argv.includes('--all') ? 1e9 : 60)) console.log((a.area / a.islands.size).toFixed(3).padStart(8), 'm2', `${a.f.at}, ${a.n} times,`, `${a.islands.size} islands, map ${a.f.map} (${a.f.x.toFixed(1)}, ${a.f.y.toFixed(1)}, ${a.f.z.toFixed(1)}) ${a.f.colours} gap ${(a.f.gap * 1000).toFixed(2)} mm ${Math.abs(a.f.up) > 0.9 ? 'level' : 'upright'}\n             ${k.split(' | ')[1]}`);
