/**
 * SOFT=1 draws without the graphics card, slowly.
 * Quick pictures of buildings from the running dev server, or from a built page in $SITE: no match, no people.
 *   node tools/places.mjs <out dir> [--map 7] name[:angle[:away[:up[:at[:fov[:dx[:dz]]]]]]] ...   (no names: every place, from two sides)
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const args = process.argv.slice(2);
const map = args.includes('--map') ? args.splice(args.indexOf('--map'), 2)[1] : '7';
const [out, ...list] = args;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: process.env.SOFT ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: process.env.SOFT ? { width: 640, height: 360 } : { width: 1280, height: 720 } });
// Other people are saving files, and this page should not reload when they do.
await page.routeWebSocket(/.*/, () => {});
page.on('pageerror', (e) => { console.log('PAGE ERROR', e.message, e.stack?.slice(0, 900)); process.exit(1); });
page.on('response', (r) => r.status() > 399 && console.log(r.status(), r.url()));
page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 900)));
const url = process.env.SITE ? `${await serve(process.env.SITE)}/tools/places.html` : "http://127.0.0.1:4382/tools/places.html";
await page.goto(`${url}?map=${map}`);
await page.waitForFunction(() => window.places, null, { timeout: 100000 });
const jobs = list.length ? list : (await page.evaluate(() => window.places.names)).flatMap((n) => [`${n}:0.5`, `${n}:2.6`]);
for (const job of jobs) {
  const [name, ...rest] = job.split(':');
  const again = () => page.evaluate(([n, o]) => window.places.shot(n, o), [name.toLowerCase(), Object.fromEntries(rest.map((v, i) => [['angle', 'away', 'up', 'at', 'fov', 'dx', 'dz'][i], +v]))]);
  let r = await again();
  for (let i = 0; i < 60 && r && !r.calls; i++) {
    // The first picture waits for the shaders.
    await page.waitForTimeout(500);
    r = await again();
  }
  if (!r) { console.log('not here:', name); continue; }
  await page.screenshot({ path: `${out}/${map}-${job.replaceAll(' ', '_').replaceAll(':', '_')}.jpg`, type: 'jpeg', quality: 90 });
  console.log(job, r.calls, r.triangles, 'buildings:', r.mine);
}
await browser.close();
