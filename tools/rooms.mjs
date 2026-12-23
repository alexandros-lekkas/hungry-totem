/**
 * Pictures of rooms through a player's eyes.  Run through gpu-turn.
 *   node tools/rooms.mjs <out dir> [--map 7] [--root other/checkout] [--quality low|high] "Old Hotel:x,z,yaw[,pitch[,up]][:third][:dark][:as][:k=x,z,yaw]" ...
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args.splice(args.indexOf(`--${name}`), 2)[1] : other);
const [map, root, level] = [opt('map', '7'), resolve(opt('root', resolve(dirname(fileURLToPath(import.meta.url)), '..'))), opt('quality', '')];
const [out, ...jobs] = args;
mkdirSync(out, { recursive: true });
const server = await createServer({ root, logLevel: 'error', cacheDir: `/tmp/rooms-vite-${process.pid}`, server: { port: 0, hmr: false, watch: null } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message, e.stack?.slice(0, 600)));
  await page.goto(`http://localhost:${server.httpServer.address().port}/tools/rooms.html?test&map=${map}${level ? `&quality=${level}` : ''}`);
  await page.waitForFunction(() => window.rooms, null, { timeout: 200000 });
  for (const job of jobs) {
    const [kind, at, ...more] = job.split(':');
    const [x, z, yaw, pitch, up] = at.split(',').map(Number);
    const k = more.find((m) => m.startsWith('k='));
    const look = { kind, x, z, yaw, pitch, up, third: more.includes('third'), dark: more.includes('dark'), as: more.includes('as'), killer: k && k.slice(2).split(',').map(Number) };
    let r = await page.evaluate((l) => window.rooms.shot(l), look);
    for (let i = 0; i < 40 && r && !r.calls; i++) { await page.waitForTimeout(400); r = await page.evaluate((l) => window.rooms.shot(l), look); }
    // Distances to blocks come in once they are thinned out in the background.
    await page.waitForTimeout(150);
    await page.evaluate((l) => window.rooms.shot({ ...l, n: 4 }), look);
    if (!r) { console.log('not here:', kind, '| here:', (await page.evaluate(() => window.rooms.names)).join(', ')); continue; }
    await page.screenshot({ path: `${out}/${map}-${job.replace(/[ :=]/g, '_')}.jpg`, type: 'jpeg', quality: 88 });
    console.log(job, r.calls, r.triangles);
  }
} finally {
  await browser.close();
  await server.close();
}
