/** Saves the game's people and things as glb files for Blender: node art/export.mjs <dir> [name,name] [--fine 0.01]. Needs the dev server. */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const [dir, only] = process.argv.slice(2).filter((a, i, l) => !a.startsWith('--') && !l[i - 1]?.startsWith('--'));
const fine = process.argv.includes('--fine') ? process.argv[process.argv.indexOf('--fine') + 1] : '0.01';
const site = process.env.SITE ?? 'http://127.0.0.1:4382';
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ acceptDownloads: true });
page.on('pageerror', (e) => console.log('page:', e.message));
const open = async () => { await page.goto(`${site}/art/export.html?fine=${fine}`); await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 60000 }); };
await open();
for (const name of only ? only.split(',') : await page.evaluate(() => window.names)) {
  // Someone saving a file reloads the page; just go again.
  for (let go = 0; go < 4; go++) {
    try {
      const file = page.waitForEvent('download', { timeout: 300000 });
      file.catch(() => 0);
      await page.evaluate((n) => window.make(n), name);
      await (await file).saveAs(join(dir, `${name}.glb`));
      console.log('saved', name);
      break;
    } catch (e) { console.log('again', name, e.message.split('\n')[0]); await page.waitForTimeout(4000); await open().catch(() => 0); }
  }
}
await browser.close();
