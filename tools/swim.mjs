/** node tools/swim.mjs 1,2,3 [other/camera.ts]: how often a wave stands before the camera of a swimmer, on these islands. */
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url'; import { build } from 'esbuild';
const file = join(mkdtempSync(join(tmpdir(), 'swim-')), 'swim.mjs');
const cam = (process.argv[3]?.startsWith('--') ? undefined : process.argv[3]) ?? 'src/render/camera.ts';
const { resolve } = await import('node:path');
await build({ plugins: [{ name: 'camera', setup: (b) => b.onResolve({ filter: /render\/camera$/ }, () => ({ path: resolve(cam) })) }], entryPoints: [process.argv.includes('--lamps') ? 'tools/lamps.ts' : 'tools/swim.ts'], bundle: true, format: 'esm', platform: 'node', outfile: file, logLevel: 'error' });
const { check } = await import(pathToFileURL(file).href);
for (const m of (process.argv[2] ?? '1,2,3').split(',').map(Number)) console.log(JSON.stringify(await check(m)));
