/** Makes every sound of the game as a file, for mix.py: trailer/out/sound/effects/<name>.<take>.f32. node trailer/sound/effects.mjs [name,name] */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
const at = (p) => fileURLToPath(new URL(p, import.meta.url)), out = at('../out/sound/effects'); mkdirSync(out, { recursive: true });
const vite = await createServer({ root: at('../..'), configFile: false, appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null } });
const { BANK, render } = await vite.ssrLoadModule('/src/audio/bank.ts'), { seeded } = await vite.ssrLoadModule('/src/audio/dsp.ts');
for (const name of process.argv[2]?.split(',') ?? Object.keys(BANK)) {
  if (!BANK[name]) { console.log('no sound', name); continue; }
  for (let k = 0; k < (BANK[name].takes ?? 1); k++) writeFileSync(`${out}/${name}.${k}.f32`, Float32Array.from(render(name, k, seeded(k * 101 + name.length * 13 + name.charCodeAt(0) * 7 + name.charCodeAt(name.length - 1)))));
}
await vite.close();
