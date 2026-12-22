/** Draws the set poses of tools/rig.ts in Chrome. Called by `node tools/rig.mjs pictures`; start it through gpu-turn. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { serve } from './serve.mjs';

export default async function pictures(bodies, root, opt, args) {
  const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
  const out = resolve(opt('out', 'out'));
  mkdirSync(out, { recursive: true });
  const dist = mkdtempSync(join(tmpdir(), 'totem-rigpics-'));
  await build({ root, configFile: false, logLevel: 'error', build: { target: 'es2023', outDir: dist, emptyOutDir: true, rollupOptions: { input: join(root, 'tools/rig.html') } } });
  const url = await serve(dist);
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 420 } });
    page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 700)));
    page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 300)));
    await page.goto(`${url}/tools/rig.html`);
    await page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 90000 });
    for (const key of bodies.length ? bodies : ['0', '1', '2', '3', '4', '5', '6', '7', 'fisherman', 'clown', 'hermit']) {
      const jpg = await page.evaluate(([k, b, o]) => window.draw(k, b, o), [key, args.includes('--bones'), opt('poses', '').split(',').filter(Boolean)]);
      writeFileSync(join(out, `${key}${args.includes('--bones') ? '-bones' : ''}.jpg`), Buffer.from(jpg.split(',')[1], 'base64'));
    }
    console.log('saved', out);
  } finally {
    await browser.close();
    rmSync(dist, { recursive: true, force: true });
  }
}
