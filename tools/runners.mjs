/**
 * Draws who runs in a duel, for the card before a round: public/art/run-0.webp to run-7.webp.
 * node tools/runners.mjs <folder> [--try]   --try: one body at several moments of a step.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'vite';
import { serve } from './serve.mjs';

const out = process.argv[2] ?? 'out';
mkdirSync(out, { recursive: true });
if (!process.argv.includes('--built')) await build({ configFile: false, logLevel: 'error', build: { target: 'es2023', outDir: `${out}/dist`, emptyOutDir: true, rollupOptions: { input: 'tools/runners.html' } } });
if (process.argv.includes('--build')) process.exit(0);
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=vulkan', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 500)));
await page.goto(`${await serve(`${out}/dist`)}/tools/runners.html`);
await page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
const shots = process.argv.includes("--loop") ? Array.from({ length: 8 * 36 }, (_, i) => [Math.floor(i / 36), 1.6 + (i % 36) / 30, i % 36]) : process.argv.includes("--try") ? [1.5, 1.6, 1.7, 1.8, 1.9, 2, 2.1, 2.2].map((at, i) => [i, at]) : [0, 1, 2, 3, 4, 5, 6, 7].map((who) => [who, Number(process.argv[3]) || 1.9]);
for (const [who, at, frame] of shots) {
  const png = await page.evaluate(([w, a]) => window.shoot(w, 0.12, a, 5.6), [who, at]);
  if (frame !== undefined) { writeFileSync(`${out}/go-${who}-${String(frame).padStart(2, "0")}.png`, Buffer.from(png.split(",")[1], "base64")); continue; }
  writeFileSync(`${out}/run-${who}.png`, Buffer.from(png.split(',')[1], 'base64'));
  spawnSync('cwebp', ['-quiet', '-m', '6', '-sharp_yuv', '-q', '78', '-alpha_q', '80', `${out}/run-${who}.png`, '-o', `${out}/run-${who}.webp`]);
}
await browser.close();
process.exit(0);
