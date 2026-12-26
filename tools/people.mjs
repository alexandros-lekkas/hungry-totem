/**
 * Sculpts everybody and saves them in src/people, a small file each. Run it after changing outfits.ts, arms.ts, mould.ts or sculpt.ts:
 *   npm run people [-- 0 clown ...]     DRAFT=1 is quicker and rougher
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { createServer } from 'vite';

const args = process.argv.slice(2);
const one = args[0] === '--one' && args[1];
const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
if (one) {
  const { MeshoptSimplifier: thinner } = await import('meshoptimizer');
  await thinner.ready;
  const { mouldBody, bolt, lighter } = await server.ssrLoadModule('/src/render/mould.ts');
  const { pack } = await server.ssrLoadModule('/src/render/pack.ts');
  const { reweigh, finished } = await server.ssrLoadModule('/src/render/weights.ts');
  const { outfitFor } = await server.ssrLoadModule('/src/render/mould.ts');
  const { airy } = await server.ssrLoadModule('/src/render/armpit.ts');
  /** Keeps every corner within `error` metres, and numbers points in the order they are used. */
  const thin = (index, position, extra, width, weights, error) =>
    thinner.simplifyWithAttributes(index, position, 3, extra, width, weights, null, 0, error, ['ErrorAbsolute'])[0];
  // The game's own things that somebody wears.
  const { unpackThing } = await server.ssrLoadModule('/src/render/thingfile.ts');
  const things = Object.fromEntries((outfitFor(one).bolted ?? []).map(({ thing }) => [thing, unpackThing(new Uint8Array(inflateRawSync(readFileSync(`src/things/${thing}.bin`))))]));
  const { stiff, ...made } = mouldBody(one, process.env.DRAFT ? 0.014 : 0.009, thin, things);
  // Which bones move which skin.
  reweigh(made.body, outfitFor(one), Number.isNaN(Number(one)), one);
  airy(made.body, finished(outfitFor(one)));
  if (stiff) made.body = bolt(made.body, stiff);
  const { most } = outfitFor(one);
  if (most) made.body = lighter(made.body, most, thin);
  const file = deflateRawSync(pack(made), { level: 9 });
  writeFileSync(`src/people/${one}.bin`, file);
  console.log(one.padEnd(10), Object.entries(made).filter(([, m]) => m).map(([n, m]) => `${n} ${(m.index.length / 3000).toFixed(1)}k`).join(', '), `${Math.round(file.length / 1024)} KB`);
} else {
  const { KILLERS, LOOKS } = await server.ssrLoadModule('/src/render/outfits.ts');
  mkdirSync('src/people', { recursive: true });
  // A killer without parts comes from Blender (tools/blender/killers), not from here.
  const todo = args.length ? args : [...Object.keys(KILLERS).filter((k) => KILLERS[k]().parts.length), ...Array.from({ length: LOOKS }, (_, i) => String(i))];
  await Promise.all(Array.from({ length: Math.min(8, availableParallelism()) }, async () => {
    for (let who = todo.shift(); who; who = todo.shift()) {
      await new Promise((done) => spawn(process.execPath, ['tools/people.mjs', '--one', who], { stdio: 'inherit' }).on('exit', (code) => { if (code) process.exitCode = 1; done(); }));
    }
  }));
}
await server.close();
