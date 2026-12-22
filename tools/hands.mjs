/**
 * Sculpts the arms people see of themselves and saves them in src/hands. Run it after changing handshape.ts or sculpt.ts:
 *   node tools/hands.mjs [0 clown ...]
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { createServer } from 'vite';

const args = process.argv.slice(2);
const one = args[0] === '--one' && args[1];
const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { ARMS, armsOf } = await server.ssrLoadModule('/src/render/handshape.ts');
if (one) {
  const { pack } = await server.ssrLoadModule('/src/render/pack.ts');
  const made = armsOf(one);
  const file = deflateRawSync(pack(made), { level: 9 });
  writeFileSync(`src/hands/${one}.bin`, file);
  console.log(one.padEnd(10), Object.entries(made).filter(([, m]) => m).map(([n, m]) => `${n} ${(m.index.length / 3000).toFixed(1)}k`).join(', '), `${Math.round(file.length / 1024)} KB`);
} else {
  mkdirSync('src/hands', { recursive: true });
  await Promise.all((args.length ? args : ARMS).map((who) => new Promise((done) => spawn(process.execPath, ['tools/hands.mjs', '--one', who], { stdio: 'inherit' }).on('exit', done))));
}
await server.close();
