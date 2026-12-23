/**
 * Sculpts the totem, the lantern and everything loose from the formulas in tools/things/, and saves them in src/things:
 *   node tools/things.mjs [totem lantern ...] [--rough | --quick] [--to=folder]
 * `--quick` is only for the form: no shade, a few seconds. `--to` saves them somewhere else, to look at before the game gets them.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { deflateRawSync } from 'node:zlib';
import { createServer } from 'vite';

// The built-in one is careful and many times slower. Set before the formulas load, which keep their own reference.
Math.hypot = (a, b = 0, c = 0) => Math.sqrt(a * a + b * b + c * c);

const args = process.argv.slice(2);
const quick = args.includes('--quick');
const rough = args.includes('--rough');
const to = args.find((a) => a.startsWith('--to='))?.slice(5) ?? 'src/things';
const names = args.filter((a) => !a.startsWith('--'));
const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { THINGS } = await server.ssrLoadModule('/tools/things/shapes.ts');
if (args.includes('--one')) {
  const { MeshoptSimplifier: thinner } = await import('meshoptimizer');
  await thinner.ready;
  const { bake } = await server.ssrLoadModule('/tools/things/bake.ts');
  const { packThing } = await server.ssrLoadModule('/src/render/thingfile.ts');
  const t = Date.now();
  const mesh = bake(THINGS[names[0]](), thinner, quick ? 2.01 : rough ? 1.8 : 1);
  const file = deflateRawSync(packThing(mesh), { level: 9 });
  writeFileSync(`${to}/${names[0]}.bin`, file);
  console.log(names[0].padEnd(10), `${(mesh.index.length / 3000).toFixed(1)}k triangles`, `${Math.round(file.length / 1024)} KB`, `${((Date.now() - t) / 1000).toFixed(0)} s`);
} else {
  mkdirSync(to, { recursive: true });
  const todo = names.length ? names : Object.keys(THINGS);
  await Promise.all(Array.from({ length: Math.min(8, availableParallelism()) }, async () => {
    for (let one = todo.shift(); one; one = todo.shift()) {
      await new Promise((done) => spawn(process.execPath, ['tools/things.mjs', '--one', one, `--to=${to}`, ...(quick ? ['--quick'] : rough ? ['--rough'] : [])], { stdio: 'inherit' }).on('exit', (code) => { if (code) process.exitCode = 1; done(); }));
    }
  }));
}
await server.close();
