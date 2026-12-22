/**
 * Pictures and strips of the animals, much quicker than shoot.mjs: only the island and its animals, on a clock moved by hand.
 *   node tools/fauna.mjs [scene,scene,...|none] [--out dir] [--map 2] [--phone] [--sheet] [--still]
 * Every scene gives a picture. Those that move give a gif and a strip of twelve moments as well, unless --still.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ANIMALS } from './animals.mjs';
import { helpers } from './helpers.mjs';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const phone = args.includes('--phone');
// --dist <folder>: pictures of a build made before. Otherwise it builds first, and only then waits for the graphics card.
const given = opt('dist');
const dist = given ? resolve(given) : mkdtempSync(join(tmpdir(), 'totem-zoo-'));
if (!given || args.includes('--build')) await (await import('vite')).build({ configFile: false, logLevel: 'error', build: { target: 'es2023', outDir: dist, emptyOutDir: true, chunkSizeWarningLimit: 9999, rollupOptions: { input: 'zoo.html' } } });
if (args.includes('--build')) process.exit(0);
// Takes one of the places on the graphics card, and waits while the card is hot.
if (!process.env.SHOOT_LOCKED) {
  const { status } = spawnSync(join(homedir(), '.local/share/totem-climb/gpu-turn'), [process.execPath, ...process.argv.slice(1), '--dist', dist], { stdio: 'inherit' });
  if (!given) rmSync(dist, { recursive: true, force: true });
  process.exit(status ?? 1);
}
// plan.json beside the build may change the scenes and the folder while this waits in line.
const plan = existsSync(join(dist, 'plan.json')) ? JSON.parse(readFileSync(join(dist, 'plan.json'), 'utf8')) : {};
const list = plan.list ?? (args[0] && !args[0].startsWith('--') ? args[0].split(',').filter((n) => n !== 'none') : Object.keys(ANIMALS));
const out = resolve(plan.out ?? opt('out', 'out'));
mkdirSync(out, { recursive: true });
// Nobody keeps a place on the card for more than about five minutes.
const until = Date.now() + 290000;
const frames = mkdtempSync(join(tmpdir(), 'totem-film-'));
const url = await serve(dist);
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1600, height: 900 } });
const open = async (query) => {
  const page = await context.newPage();
  let ready = false;
  page.on('pageerror', (e) => { console.log('PAGE ERROR', e.stack?.slice(0, 700)); if (!ready) process.exit(1); });
  page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 1200)));
  await page.goto(`${url}/zoo.html?${query}`);
  await page.waitForSelector('body[data-ready]', { timeout: 300000 });
  ready = true;
  return page;
};
// Chrome restarts its graphics process a moment after launch.
const first = await open('only=fish');
await first.waitForTimeout(2200);
await first.close();
if (args.includes('--sheet')) {
  for (const q of ['turn=0.35', 'turn=2.2', 'turn=0.35&rough']) {
    const page = await open(q);
    console.log(await page.title());
    await page.locator('canvas').screenshot({ path: join(out, `sheet-${q.slice(5).replace('&', '-')}.png`) });
    await page.close();
  }
}
if (list.length) {
const page = await open(`island&map=${opt('map', '2')}`);
await page.evaluate(helpers);
console.log('island ready in', await page.evaluate(() => Math.round(window.fauna.took)), 'ms, of which animals', await page.evaluate(() => Math.round(window.game().view.creatures.took)));
const tag = phone ? '-phone' : '';
const big = page.viewportSize();
for (const name of list) {
  if (Date.now() > until) { console.log('no time left for', name); continue; }
  try {
    const [, setup, wait = 1500, , film] = ANIMALS[name];
    const inPage = setup.replaceAll('setTimeout', 'fauna.later').replaceAll('setInterval', 'fauna.often').replaceAll('clearInterval', 'fauna.stop');
    await page.evaluate(() => { fauna.reset(); fauna.run(0.05); });
    await page.evaluate(inPage);
    await page.evaluate((s) => fauna.run(s), wait / 1000);
    const file = join(out, `${name}${tag}`);
    if (film && !args.includes('--still')) {
      if (!phone) await page.setViewportSize({ width: 960, height: 540 });
      // The first picture after a change of size is still empty.
      await page.evaluate(() => fauna.film(0.04));
      await page.waitForTimeout(250);
      await page.evaluate(() => fauna.film(0.04));
      await page.screenshot({ type: 'jpeg' });
      const n = Math.round(film * 12.5);
      const shots = [];
      for (let i = 0; i < n; i++) {
        await page.evaluate(() => fauna.film(0.08));
        shots.push(join(frames, `${name}-${String(i).padStart(3, '0')}.jpg`));
        await page.screenshot({ path: shots[i], type: 'jpeg', quality: 92 });
      }
      await page.setViewportSize(big);
      spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '12.5', '-i', join(frames, `${name}-%03d.jpg`), '-vf', `scale=${phone ? 390 : 720}:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=sierra2_4a`, `${file}.gif`]);
      spawnSync('montage', [...Array.from({ length: 12 }, (_, i) => shots[Math.floor((i * (n - 1)) / 11)]), '-resize', phone ? '50%' : '62%', '-tile', phone ? 'x1' : '4x', '-geometry', '+4+4', '-background', 'black', '-quality', '90', `${file}-strip.jpg`]);
    } else await page.screenshot({ path: `${file}.png` });
    if (process.env.SAY) console.log(await page.evaluate((e) => JSON.stringify(eval(e)), process.env.SAY));
    console.log('saved', file, JSON.stringify(await page.evaluate(() => { const c = window.game().view.creatures; const seen = c.root.children.filter((m) => m.visible); return { draws: seen.length, tris: seen.reduce((n, m) => n + (m.geometry.index.count / 3) * (m.count ?? m.geometry.instanceCount), 0) }; })));
  } catch (e) { console.log('FAILED', name, e.message.slice(0, 600)); }
}
}
await browser.close();
rmSync(frames, { recursive: true, force: true });
process.exit(0);
