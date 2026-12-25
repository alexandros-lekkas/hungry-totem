/** Pictures of the observatory in a match: ~/.local/share/totem-climb/gpu-turn node tools/observatory.mjs --out dir --dist dir [--map 7] */
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { helpers } from './helpers.mjs';
import { serve } from './serve.mjs';

const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const args = process.argv.slice(2);
const opt = (name, or) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : or);
const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
/** Where you stand, what you look at (x, z, how far down), whether the crank is held, whether the light burns. */
const SCENES = {
  far: [[6, 44], [0, 0, -0.12], false],
  outside: [[4, 17], [0, 0, -0.2], false],
  door: [[0, 4.8], [0, 0, 0.12], false],
  table: [[0, 2.1], [0, 0, 0.35], false],
  turning: [[0, 2.1], [0, 0, 0.35], true],
  beside: [[-2.2, 0.6], [0, 0, 0.4], true],
  beam: [[6, 44], [0, 0, -0.2], true],
};
const names = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
if (names.length) for (const k of Object.keys(SCENES)) if (!names.includes(k)) delete SCENES[k];
const url = await serve(opt('dist'));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
const context = await browser.newContext({ viewport: { width: 1120, height: 630 } });
await context.addInitScript(() => localStorage.setItem('learned', '["move","run","map"]'));
const page = await context.newPage();
page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 600)));
page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && console.log('console', m.text().slice(0, 600)));
const files = [];
try {
  await page.goto(`${url}/?test&map=${opt('map', '7')}&seed=${opt('seed', '3')}`);
  await page.waitForFunction(() => window.game);
  await page.waitForTimeout(1000);
  await page.click('#practice');
  await page.click('[data-role=survivor]');
  await page.waitForFunction(() => window.game().session?.world.phase === 'play' && window.game().view.ready, null, { timeout: 120000 });
  await page.evaluate(helpers);
  await page.evaluate(() => {
    const g = window.game();
    g.session.bots.think = (p) => g.idleInput(p.aim);
    const w = t.world();
    w.killerWait = 0;
    w.players.forEach((p, i) => i && t.put(p, p.role === 'killer' ? -40 : 60 + i * 3, p.role === 'killer' ? 25 : 60));
  });
  for (const [name, [at, to, on]] of Object.entries(SCENES)) {
    const info = await page.evaluate(([at, to, on]) => {
      const w = t.world(), p = w.players[0], l = window.game().places.find((o) => o.name === 'Observatory');
      const turn = window.game().view.table.root.children[0].rotation.y;
      const [s, c] = [Math.sin(turn), Math.cos(turn)];
      const put = (x, z) => ({ x: l.x + x * c + z * s, z: l.z - x * s + z * c });
      const [a, b] = [put(...at), put(to[0], to[1])];
      t.put(p, a.x, a.z);
      if (Math.hypot(...at) < 5.5) p.y = window.game().view.table.root.position.y + 0.05;
      p.carry = -1; p.hp = 3;
      w.sky = on ? { lit: w.time + 5, dead: 0 } : undefined;
      if (on) w.players.find((q) => q.role === 'killer').guise = -1;
      t.aim(Math.atan2(b.x - a.x, b.z - a.z), to[2]);
      return w.players.find((q) => q.role === 'killer').guise;
    }, [at, to, on]);
    await page.waitForTimeout(1900);
    const file = join(out, `${name}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 92 });
    files.push(file);
    const cost = await page.evaluate(() => { const s = window.game().view.stats; return [s.calls, s.triangles]; });
    console.log(name, info, cost.join(' '));
  }
} catch (e) { console.log('FAILED', e.message.slice(0, 600)); }
await browser.close();
if (files.length) spawnSync('montage', ['-label', '%t', ...files, '-resize', '800x', '-tile', '3x', '-geometry', '+4+4', '-background', '#111', '-fill', '#ddd', join(out, 'sheet.jpg')]);
process.exit(0);
