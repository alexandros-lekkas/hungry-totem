/**
 * Pictures of the HUD in every state, in seconds and without the graphics card, over a still picture.
 *   node tools/hudlab.mjs [scene,scene,...] --out dir [--phone] [--land] [--back dir]
 * Uses the scenes of shoot.mjs and its own small build, so other people's saves do not reload the page.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { helpers } from './helpers.mjs';
import { serve } from './serve.mjs';
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const source = readFileSync(new URL('./shoot.mjs', import.meta.url), 'utf8');
const SCENES = new Function(`return {${source.split('\n').filter((l) => /^  'fp-.*\],$/.test(l)).join('\n')}};`)();
const out = opt('out', 'out');
const back = opt('back', '');
mkdirSync(out, { recursive: true });
const phone = args.includes('--phone'), land = args.includes('--land');
const list = args[0] && !args[0].startsWith('--') ? args[0].split(',') : Object.keys(SCENES).filter((n) => n.startsWith('fp-'));
const dist = mkdtempSync(join(tmpdir(), 'hudlab-'));
await build({ configFile: false, logLevel: 'error', build: { target: 'es2023', outDir: dist, emptyOutDir: true, minify: false, rolldownOptions: { input: 'tools/hudlab.html' } } });
const url = await serve(dist);
const browser = await chromium.launch({ channel: 'chrome' });
await Promise.all(Array.from({ length: Number(opt("at", 3)) }, async () => {
  for (let name = list.shift(); name; name = list.shift()) {
    const [role, setup, wait = 1500] = SCENES[name];
    const size = land ? { width: 844, height: 390 } : phone ? { width: 390, height: 844 } : { width: 1600, height: 900 };
    const context = await browser.newContext(phone || land ? { viewport: size, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: size });
    const page = await context.newPage();
    page.once('pageerror', (e) => console.log(name, 'PAGE ERROR', e.stack?.slice(0, 500)));
    if (name !== "fp-start") await context.addInitScript(() => localStorage.setItem("learned", '["move","run","map"]'));
    await page.goto(`${url}/tools/hudlab.html?role=${role}&players=${opt('players', '5')}`);
    try {
      await page.waitForFunction(() => window.game, null, { timeout: 170000 });
      const tag = phone ? '-phone' : '';
      const still = [`${name}${tag}.png`, `${name}.png`, 'fp-camp.png'].map((f) => join(back, f)).find((f) => back && existsSync(f));
      if (still) await page.evaluate((u) => { document.getElementById('back').style.backgroundImage = `url(${u})`; }, `data:image/png;base64,${readFileSync(still).toString('base64')}`);
      await page.waitForTimeout(400);
      await page.evaluate(helpers);
      await page.evaluate(() => { window.game().session.game.world.killerWait = 600; window.game().session.game.world.phase = 'play'; });
      await page.evaluate(`(${setup})()`);
      await page.waitForTimeout(wait + 700);
      await page.screenshot({ path: join(out, `${name}${phone ? '-phone' : land ? '-land' : ''}.png`) });
      console.log('saved', name);
    } catch (e) { console.log('FAILED', name, e.message.slice(0, 300)); }
    await context.close();
  }
}));
await browser.close();
rmSync(dist, { recursive: true, force: true });
process.exit(0);
