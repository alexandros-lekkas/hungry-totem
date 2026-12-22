/** node tools/maplab.mjs --out dir [--views small,phone,big,bigphone] [--islands 7,11,23,42] : the map at real size. */
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { serve } from './serve.mjs';
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const out = opt('out', 'out');
mkdirSync(out, { recursive: true });
const dist = mkdtempSync(join(tmpdir(), 'maplab-'));
await build({ configFile: false, logLevel: 'error', build: { target: 'es2023', outDir: dist, emptyOutDir: true, minify: false, rolldownOptions: { input: 'tools/maplab.html' } } });
const url = await serve(dist);
const browser = await chromium.launch({ channel: 'chrome' });
for (const view of opt('views', 'small,phone,big').split(',')) {
  const page = await browser.newPage({ viewport: { width: 1730, height: 1700 }, deviceScaleFactor: view.includes('phone') ? 2 : 1 });
  page.on('console', (m) => m.text().startsWith('island') && console.log(m.text()));
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 500)));
  await page.goto(`${url}/tools/maplab.html?view=${view}&islands=${opt('islands', '7,11,23,42')}`, { waitUntil: 'commit', timeout: 170000 });
  await page.waitForFunction(() => document.title === 'done', null, { timeout: 170000 });
  await page.locator('#out').screenshot({ path: join(out, `${view}.png`) });
  console.log('saved', join(out, `${view}.png`));
  await page.close();
}
await browser.close();
rmSync(dist, { recursive: true, force: true });
process.exit(0);
