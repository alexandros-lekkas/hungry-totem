/**
 * The faces that pop up (src/react.ts), from the real game. node tools/reactions.mjs [--out dir] [--dist dir] [--what hurt,joy] [--looks 0,1] [--phone] [--quality low]
 * Gives sheet.jpg: a row for each moment, from left to right through its second. --one: every person at the height of one moment.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
if (!process.env.SHOOT_LOCKED) process.exit(spawnSync(join(process.env.HOME, '.local/share/totem-climb/gpu-turn'), [process.execPath, ...process.argv.slice(1)], { stdio: 'inherit' }).status ?? 1);
const out = resolve(opt('out', 'out'));
const bits = join(out, 'bits');
mkdirSync(bits, { recursive: true });
const phone = args.includes('--phone');
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
try {
  const context = await browser.newContext(phone ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 600)));
  page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 600)));
  await page.goto(`${await serve(resolve(opt('dist', 'dist')))}/?test&map=7&seed=3${opt('quality') ? `&quality=${opt('quality')}` : ''}`);
  await page.waitForFunction(() => window.game);
  await page.waitForTimeout(1500);
  const press = (s) => (phone ? page.tap(s) : page.click(s));
  await press('#practice');
  await press('[data-role=survivor]');
  await page.waitForFunction(() => window.game().session?.world.phase === 'play' && document.getElementById('card').hidden, null, { timeout: 120000 });
  await page.evaluate(async () => {
    const g = window.game();
    g.studio.still = true;
    await g.portrait.begin(['0', '1', '2', '3', '4', '5', '6', '7']);
    const real = g.portrait.update.bind(g.portrait);
    g.portrait.updateReal = real;
    g.portrait.update = () => undefined;
    let [age, shown, clock] = [0, undefined, 50];
    window.act = async (what, look, to) => {
      if (shown?.what !== what || shown.look !== look || to < age) { real(undefined, '', true, 0.016, clock); shown = { what, look, who: 0, at: clock }; age = 0; }
      const draw = g.portrait.draw;
      // Acted at the speed of a match, drawn only at the end.
      g.portrait.draw = () => undefined;
      while (age < to) { age += 1 / 60; clock += 1 / 60; real(shown, look, true, 1 / 60, clock); }
      g.portrait.draw = draw;
      g.portrait.last = -1;
      real(shown, look, true, 0, clock);
      while (g.portrait.waits) await new Promise((d) => setTimeout(d, 4));
      await new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d)));
    };
  });
  await page.addStyleTag({ content: '#react, #react * { animation: none !important; } #hud > :not(#react) { visibility: hidden !important; } body > :not(#view):not(#hud) { visibility: hidden !important; }' });
  const ages = { hurt: [0.03, 0.14, 0.3, 0.6, 1.1], terror: [0.05, 0.18, 0.4, 0.8, 1.2], tempted: [0.15, 0.7, 1.2, 1.7, 2.3] };
  const looks = opt('looks', '0,1,2,3,4,5,6,7').split(',');
  const whats = opt('what', 'hurt,terror,felled,saved,lost,joy,betrayed,tempted,left,phew').split(',');
  const shoot = async (name) => {
    const b = await page.locator('#react').boundingBox();
    const m = b.width * 0.24;
    await page.screenshot({ path: join(bits, name), clip: { x: Math.max(0, b.x - m), y: b.y - b.height * 0.42, width: b.width + m * 2, height: b.height * 1.56 } });
  };
  const files = [];
  const rows = args.includes('--one') ? whats.flatMap((w) => looks.map((l) => [w, l, [Number(opt('at', 0.4))]])) : whats.map((w, i) => [w, looks[i % looks.length], ages[w] ?? [0.06, 0.25, 0.55, 0.9, 1.35]]);
  for (const [what, look, when] of rows) for (const a of when) {
    await page.evaluate(([w, l, t]) => window.act(w, l, t), [what, look, a]);
    const f = `${what}-${look}-${a}.png`;
    await shoot(f);
    files.push(join(bits, f));
  }
  // What it costs, played as in a match: the whole drawing, its render and its reading back, and the match's own frame beside it.
  console.log(JSON.stringify(await page.evaluate(async () => {
    const g = window.game();
    const { renderer } = g.view;
    const [all, render, read, plain, beside] = [[], [], [], [], []];
    const [r, p] = [renderer.render, renderer.readRenderTargetPixelsAsync];
    let mine = false;
    const timed = (f, list) => function (...a) { if (!mine) return f.apply(renderer, a); const t = performance.now(); const x = f.apply(renderer, a); list.push(performance.now() - t); return x; };
    renderer.render = timed(r, render);
    const { face } = g.portrait.busts.get('0');
    const [look, shape] = [face.show, []];
    face.show = function (l) { const t = performance.now(); look.call(this, l); shape.push(performance.now() - t); };
    renderer.readRenderTargetPixelsAsync = timed(p, read);
    const shown = { what: 'terror', look: '0', who: 0, at: 0 };
    let clock = 0;
    for (let n = 0; n < 240; n++) {
      await new Promise((d) => requestAnimationFrame(d));
      const on = n % 80 >= 40;
      clock += 1 / 30;
      const t = performance.now();
      if (on) { mine = true; shown.at = clock - ((n % 40) / 30); g.portrait.last = -1; g.portrait.updateReal(shown, '0', true, 1 / 30, clock); mine = false; all.push(performance.now() - t); }
      const b = performance.now();
      renderer.info.render && r.call(renderer, g.view.scene, g.view.camera);
      (on ? beside : plain).push(performance.now() - b);
    }
    renderer.render = r;
    delete face.show;
    renderer.readRenderTargetPixelsAsync = p;
    const mid = (l) => Number(l.sort((a, b) => a - b)[l.length >> 1]?.toFixed(2));
    return { 'ms, middle': '', drawing: mid(all), 'shaping the face': mid(shape), render: mid(render), read: mid(read), 'a match frame without': mid(plain), 'and with': mid(beside) };
  })));
  const across = args.includes('--one') ? looks.length : 5;
  spawnSync('montage', [...files, '-tile', `${across}x`, '-geometry', `${opt('size', 230)}x+3+3`, '-background', '#0c1016', join(out, opt('name', 'sheet.jpg'))]);
  rmSync(bits, { recursive: true, force: true });
  console.log(join(out, opt('name', 'sheet.jpg')));
} finally { await browser.close(); }
process.exit(0);
