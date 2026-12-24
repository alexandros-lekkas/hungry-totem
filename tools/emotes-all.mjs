/**
 * Every emote on every body from a friend's 6 m and from your own camera. node tools/emotes-all.mjs --out DIR [--tree OTHER ...]
 * [--only wave,sit] [--views friend,own,side] [--who 0,3] [--lantern] [--fine from,to]
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
const temp = mkdtempSync(join(tmpdir(), 'totem-emotes-'));
const dist = opt('dist') ? resolve(opt('dist')) : join(temp, 'dist');
if (!opt('dist') || args.includes('--build')) {
  const code = `import('vite').then(({build})=>build({configFile:false,logLevel:'error',build:{target:'es2023',outDir:${JSON.stringify(dist)},emptyOutDir:true,rollupOptions:{input:'tools/emotes-all.html'}}})).catch(e=>{console.error(e.message);process.exit(1)})`;
  const b = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
  if (b.status) { console.log('BUILD FAILED', b.stderr.slice(0, 900)); process.exit(1); }
  if (args.includes('--build')) process.exit(0);
}
/** Name, number, how long it is shown. */
const TAKES = [['wave', 1, 2.4], ['point', 2, 2.8], ['come', 3, 2.5], ['hush', 4, 2.7], ['thumb', 5, 2.2], ['shiver', 6, 3.4], ['sit', 7, 7], ['dance', 8, 6.2], ['own', 9, 4.2]];
const only = opt('only', '').split(',').filter(Boolean);
const views = opt('views', 'friend,own').split(',');
const lengths = JSON.parse(opt('secs', '{}'));
const url = await serve(dist);
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 400, height: 400 } });
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 500)));
  await page.goto(`${url}/tools/emotes-all.html?light=${opt('light', 'dark')}`);
  await page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
  await page.evaluate(() => window.warm());
  for (const [name, emote, long] of TAKES) {
    if (only.length && !only.includes(name)) continue;
    const secs = lengths[name] ?? long;
    const [from, to] = opt('fine', `-0.05,${secs + 0.5}`).split(',').map(Number);
    const n = Number(opt('n', 14));
    const times = Array.from({ length: n }, (_, i) => from + ((to - from) * i) / (n - 1));
    const kinds = [['killers', ['fisherman', 'clown', 'hermit']], ['people', emote === 9 ? [] : opt('who', '0,1,2,3,4,5,6,7').split(',')]];
    for (const view of views) for (const [kind, who] of kinds) {
      if (!who.length || (opt('kind') && opt('kind') !== kind)) continue;
      const data = await page.evaluate((s) => window.sheet(s), { who, emote, times, secs, view, lantern: args.includes('--lantern'), wide: kind === 'killers' ? 190 : 134, tall: 190, aim: 0, tilt: 0, turn: view === 'friend' ? 0.25 : 0 });
      writeFileSync(join(out, `${name}-${view}-${kind}.jpg`), Buffer.from(data.split(',')[1], 'base64'));
    }
    console.log(name, 'done');
  }
} finally {
  await browser.close();
  rmSync(temp, { recursive: true, force: true });
}
process.exit(0);
