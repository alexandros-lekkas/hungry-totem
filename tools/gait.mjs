/**
 * Foot slide, popping and bounce of the moves, worked out without a browser or the graphics card.
 *   node tools/gait.mjs move,move,... [--root dir]
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'vite';

const args = process.argv.slice(2);
const root = resolve(args.includes('--root') ? args[args.indexOf('--root') + 1] : join(import.meta.dirname, '..'));
const out = mkdtempSync(join(tmpdir(), 'totem-gait-'));
// Paint and simpler shapes do not change how anybody moves.
const blank = () => new Proxy(() => {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'data' ? new Uint8ClampedArray(4) : blank()), set: () => true, apply: () => blank() });
globalThis.window ??= globalThis;
globalThis.location ??= { search: '', href: 'http://none/', origin: 'http://none' };
globalThis.localStorage ??= { getItem: () => null, setItem() {} };
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
globalThis.document = { createElement: () => ({ width: 1, height: 1, style: {}, getContext: blank, addEventListener() {} }), createElementNS: () => ({ style: {}, addEventListener() {} }), addEventListener() {}, body: { dataset: {} } };
// The one that paints clothes gets its answer, or nobody is ever dressed.
// Clothes get an empty picture. The others are told that there is no worker, and the page unpacks people itself.
globalThis.Worker = class { postMessage(key) { queueMicrotask(() => typeof key === 'string' ? this.onmessage?.({ data: { key, picture: { width: 1, height: 1, data: new Uint8Array(4) } } }) : this.onerror?.()); } };
globalThis.fetch = async (url) => new Response(await readFile(join(root, 'src/people', String(url).split('/').pop().replace(/-[\w-]{8}\.bin/, '.bin').split('?')[0])));
// The same luck each time, so two versions can be compared.
let luck = 7;
Math.random = () => (luck = (luck * 48271) % 2147483647) / 2147483647;
try {
  await build({ root, configFile: false, logLevel: 'error', build: { ssr: join(root, 'tools/reel.ts'), outDir: out, emptyOutDir: true, target: 'es2023', rollupOptions: { output: { entryFileNames: 'reel.mjs' } } }, ssr: { noExternal: true } });
  const { gait } = await import(join(out, 'reel.mjs'));
  // `jump` is the fastest joint, which a fist may well be. `snap` is the most a joint changes its speed in one frame: that looks broken.
  console.log(`${'cm'.padEnd(18)}steps  slide  worst   jump   snap  where          hips  head`);
  for (const o of await gait(args[0].split(','))) console.log(o.name.padEnd(18) + [o.steps, o.slide, o.worst, o.jump, o.jerk].map((v) => String(v).padStart(5)).join('  ') + `  ${o.jerkAt.padEnd(12)}` + [o.hips, o.head].map((v) => String(v).padStart(6)).join(''));
} finally {
  rmSync(out, { recursive: true, force: true });
}
process.exit(0);
