/** Pictures of the things on their own: node tools/things/look.mjs <folder> [shot,shot] [--film]. Films are GIFs of three seconds. Builds the page by itself, so nobody's edits reload it half way. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { serve } from '../serve.mjs';

// Everyone who draws takes turns on the graphics card.
const turn = join(homedir(), '.local/share/totem-climb/gpu-turn');
if (!process.env.SHOOT_LOCKED && existsSync(turn)) process.exit(spawnSync(turn, [process.execPath, ...process.argv.slice(1)], { stdio: 'inherit' }).status ?? 1);
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const film = process.argv.includes('--film');
const [out = 'out', only] = process.argv.slice(2).filter((a) => a !== '--film');
mkdirSync(out, { recursive: true });
const face = (more) => ({ row: [{ name: 'totem', turn: -0.35 }], from: [0, 1.0, 3.3], to: [0, 0.62, 0], fov: 27, ...more });
const SHOTS = {
  front: face({}), side: face({ row: [{ name: 'totem', turn: 1.25 }] }), back: face({ row: [{ name: 'totem', turn: Math.PI }], from: [0, 1.7, 2.9] }), quarter: face({ row: [{ name: 'totem', turn: 2.5 }] }),
  talk: face({ talk: 9, time: 5.31 }), hungry: face({ belly: 25, time: 6.2 }), starving: face({ belly: 5, time: 7.1 }),
  giant: { row: [{ name: 'giant', turn: 0.35 }], from: [0, 3, 21], to: [0, 3.9, 0], fov: 28, lamp: [5, 4, 8, 90] }, giantback: { row: [{ name: 'giant', turn: 2.6 }], from: [0, 3, 21], to: [0, 3.9, 0], fov: 28, lamp: [5, 4, 8, 90] },
  lantern: { row: [{ name: 'lantern', y: 0.72, x: -0.3, turn: 0.5 }, { name: 'lantern', y: 0.72, x: 0.3, turn: 1.5 }], from: [0, 0.75, 1.9], to: [0, 0.46, 0], fov: 27, lamp: [1.5, 2, 2, 3] },
  parts: { row: [{ name: 'fuel can', x: -1.0, turn: 0.3 }, { name: 'battery', x: 0, turn: 0.25 }, { name: 'propeller', x: 1.0, turn: 0.35 }], from: [0, 1.1, 3.6], to: [0, 0.36, 0], fov: 28 },
  partsback: { row: [{ name: 'fuel can', x: -1.0, turn: 3.4 }, { name: 'battery', x: 0, turn: 3.4 }, { name: 'propeller', x: 1.0, turn: 3.5 }], from: [0, 2.1, 3.0], to: [0, 0.3, 0], fov: 28 },
  stuck: { row: [{ name: 'fuel can', x: -0.8, turn: 0.3, stuck: 5 }, { name: 'propeller', x: 0.95, turn: 0.2, stuck: 5 }], from: [0, 1.4, 3.6], to: [0, 0.3, 0], fov: 28 },
  food: { row: [{ name: 'coconut', x: -0.85, turn: 0.2 }, { name: 'fish', x: -0.05, turn: 0.35 }, { name: 'bandage', x: 0.85, turn: 0.3 }], from: [0, 0.9, 2.8], to: [0, 0.2, 0], fov: 28 },
  musket: { row: [{ name: 'musket', x: 0.05, y: 0.75, turn: -1.4 }, { name: 'powder', x: -0.55, y: 0.05, turn: 0.2 }, { name: 'musket', x: 0.35, y: 0.25, turn: 1.75 }], from: [0, 0.95, 2.6], to: [0, 0.5, 0], fov: 32 },
  props: { row: [{ name: 'crate', x: -2.1, y: 0.45, turn: 0.5 }, { name: 'keg', x: -0.95, y: 0.5 }, { name: 'barrel', x: 0.2 }, { name: 'ball', x: 1.35, y: 0.5 }, { name: 'log', x: 2.6, y: 0.27, tip: 1.57, turn: 0.6 }], from: [0, 1.9, 6.2], to: [0.2, 0.4, 0], fov: 33 },
  powder: { row: [{ name: 'powderkeg', x: -0.6, y: 0.45 }, { name: 'powderkeg', x: 0.45, y: 0.45, turn: 0.9 }, { name: 'keg', x: 1.5, y: 0.5 }], from: [0, 1.7, 4.2], to: [0.4, 0.45, 0], fov: 33 },
  fire: { row: [{ name: 'bonfire' }, { name: 'note', x: 1.9, turn: -0.3 }, { name: 'snare', x: -1.9 }], from: [0, 2, 4.8], to: [0, 0.25, 0], fov: 36, lamp: [0, 0.9, 0.1, 8] },
};
const dist = mkdtempSync(join(tmpdir(), 'totem-things-'));
await build({ configFile: false, logLevel: 'error', build: { target: 'es2023', outDir: dist, emptyOutDir: true, rollupOptions: { input: 'things.html' } } });
const url = await serve(dist);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message.slice(0, 500)));
page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 1500)));
await page.goto(`${url}/things.html`);
// Chrome restarts its graphics process soon after launch, so begin again after that.
await page.waitForTimeout(3500);
await page.reload();
await page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 90000 });
for (const [name, shot] of Object.entries(SHOTS)) {
  if (only && !only.split(',').includes(name)) continue;
  await page.evaluate((s) => window.shoot(s), shot);
  if (!film) { await page.screenshot({ path: join(out, `${name}.png`) }); continue; }
  for (let i = 0; i < 45; i++) {
    await page.evaluate(() => window.later(4 / 60));
    await page.screenshot({ path: join(dist, `f${String(i).padStart(3, '0')}.jpg`), type: 'jpeg', quality: 92, clip: { x: 350, y: 0, width: 900, height: 900 } });
  }
  spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '15', '-i', join(dist, 'f%03d.jpg'), '-vf', 'scale=480:-1,split[a][b];[a]palettegen=max_colors=160[p];[b][p]paletteuse=dither=bayer:bayer_scale=4', join(out, `${name}.gif`)], { stdio: 'inherit' });
}
console.log(JSON.stringify(await page.evaluate(() => window.tris())));
await browser.close();
rmSync(dist, { recursive: true, force: true });
process.exit(0);
