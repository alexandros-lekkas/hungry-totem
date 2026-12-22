/** Sculpts the open, pointing and thumb-up hands of emotes into src/hands/signs.bin. Run it after changing signshape.ts. */
import { writeFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { signShapes } = await server.ssrLoadModule('/src/render/signshape.ts');
const { pack, unpack } = await server.ssrLoadModule('/src/render/pack.ts');
const made = signShapes();
const file = deflateRawSync(pack(made), { level: 9 });
const back = unpack(pack(made));
for (const [n, m] of Object.entries(made)) if (m.index.some((v, i) => v !== back[n].index[i])) throw new Error(`${n} does not survive the file`);
writeFileSync('src/hands/signs.bin', file);
console.log(Object.entries(made).map(([n, m]) => `${n} ${m.index.length / 3}`).join(', '), `${Math.round(file.length / 1024)} KB`);
await server.close();
