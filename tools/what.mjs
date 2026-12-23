/** node tools/what.mjs MAP X Y Z [R]: what the builders drew at a spot. */
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url'; import { build } from 'esbuild';
const blank = () => new Proxy(() => {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'data' ? new Uint8Array(4) : k === 'width' ? 1 : blank()), apply: () => blank(), set: () => true });
globalThis.document = { createElement: () => ({ width: 1, height: 1, style: {}, getContext: blank, addEventListener() {} }), createElementNS: () => ({ style: {}, addEventListener() {} }), addEventListener() {}, body: { dataset: {} } };
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} }); globalThis.localStorage ??= { getItem: () => null, setItem() {} }; globalThis.window ??= globalThis; globalThis.addEventListener ??= () => {}; globalThis.location ??= { search: '', href: 'http://x/' }; globalThis.Image ??= class { decode() { return Promise.reject(new Error('no pictures here')); } };
const file = join(mkdtempSync(join(tmpdir(), 'what-')), 'f.mjs');
await build({ entryPoints: ['tools/what.ts'], bundle: true, format: 'esm', platform: 'node', outfile: file, logLevel: 'error', loader: { '.css': 'empty' }, define: { 'import.meta.env.BASE_URL': '"/"' } });
const { what } = await import(pathToFileURL(file).href);
Error.stackTraceLimit = 4;
const { readFileSync } = await import('node:fs');
const lines = readFileSync(file, 'utf8').split('\n');
/** The line of the bundle that made it. */
const source = (by) => { const at = by.match(/:(\d+):\d+\)?$/); return (at ? lines[at[1] - 1].trim() : by).slice(0, 150); };
const [m, x, y, z, r = 0.1] = process.argv.slice(2).map(Number);
for (const o of what(m, 5, x, y, z, r)) console.log(o.lo.map((v) => v.toFixed(2)).join(' '), '|', o.hi.map((v, k) => (v - o.lo[k]).toFixed(2)).join(' '), '|', o.c.map((v) => v.toFixed(2)).join(' '), '|', source(o.by));
