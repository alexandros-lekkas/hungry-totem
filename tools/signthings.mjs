/** Makes public/art/acts-4.webp, the pictures on the signs, or with --house those of the host's board: node tools/signthings.mjs [--house] [file].
 * One sign of the board in a file of its own: node tools/signthings.mjs --house --only=balloon public/art/house-balloon.webp */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { serve } from './serve.mjs';
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const house = process.argv.includes('--house');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const out = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? `public/art/${house ? 'house-2' : 'acts-4'}.webp`;
const dist = mkdtempSync(join(tmpdir(), 'signthings-'));
await build({ configFile: false, logLevel: 'error', build: { target: 'es2023', outDir: dist, emptyOutDir: true, minify: false, rolldownOptions: { input: 'tools/signthings.html' } } });
const url = await serve(dist);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: process.env.SOFT ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--use-angle=vulkan', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log(e.stack));
page.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 400)));
await page.goto(`${url}/tools/signthings.html`);
await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 50000 });
await page.waitForTimeout(1500);
const png = join(dist, 'acts.png');
writeFileSync(png, Buffer.from((await page.evaluate(([house, only]) => window.sheet(house, only), [house, only])).split(',')[1], 'base64'));
await browser.close();
spawnSync('magick', [png, '-define', 'webp:alpha-quality=90', '-quality', '86', out], { stdio: 'inherit' });
rmSync(dist, { recursive: true, force: true });
process.exit(0);
