// raw.mjs <file.bin> <out.json> : plain numbers for peek.py
import { readFileSync, writeFileSync } from 'node:fs'; import { inflateRawSync } from 'node:zlib'; import { createServer } from 'vite';
const s = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { unpack } = await s.ssrLoadModule('/src/render/pack.ts'); const m = unpack(new Uint8Array(inflateRawSync(readFileSync(process.argv[2]))));
writeFileSync(process.argv[3], JSON.stringify(Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Object.fromEntries(['position', 'normal', 'color', 'index'].map((f) => [f, Array.from(v[f])]))])))); await s.close();
