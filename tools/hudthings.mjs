/** Makes public/art/thing-*.webp from the game's own models: node tools/hudthings.mjs [dir] */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { serve } from './serve.mjs';
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const out = process.argv[2] ?? 'public/art';
const dist = mkdtempSync(join(tmpdir(), 'hudthings-'));
await build({ configFile: false, logLevel: 'error', build: { target: 'es2023', outDir: dist, emptyOutDir: true, minify: false, rolldownOptions: { input: 'tools/hudthings.html' } } });
const url = await serve(dist);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log(e.stack));
page.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 400)));
await page.goto(`${url}/tools/hudthings.html`);
await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 90000 });
await page.waitForTimeout(2500);
for (const name of await page.evaluate(() => window.names)) {
  const file = Buffer.from((await page.evaluate((n) => window.make(n), name)).split(',')[1], 'base64');
  writeFileSync(join(out, `thing-${name}.webp`), file);
  console.log(name, file.length);
}
await browser.close();
rmSync(dist, { recursive: true, force: true });
process.exit(0);
