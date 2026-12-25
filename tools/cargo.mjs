/** pictures of the cargo ship in a match: ~/.local/share/totem-climb/gpu-turn node tools/cargo.mjs --out dir --dist dir [--map 7] */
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
/** Where you stand and what you look at, from the rope in the way her bow points (x, z, how far down), how high you stand, and how long ago the rope was pulled. */
const SCENES = {
  far: [[-34, 26], [0, 0, -0.12], undefined, undefined],
  side: [[-22, 4], [0, 4, -0.15], undefined, undefined],
  crack: [[7, 3.2], [-3, 2.4, 0], undefined, undefined],
  hold: [[-2, 9.4], [-1, 15, 0.1], 0, undefined],
  bridge: [[-2.4, -2.2], [0, 0.4, 0.05], 1, undefined],
  rope: [[-1, -0.3], [0, 0.1, -0.05], 1, undefined],
  rising: [[-1, -0.3], [0.3, 0.5, 0], 1, 8],
  blows: [[-16, 14], [0, 0, -0.25], undefined, 12.2],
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
  for (const [name, [at, to, up, on]] of Object.entries(SCENES)) {
    const info = await page.evaluate(([at, to, up, on]) => {
      const w = t.world(), p = w.players[0], h = window.game().view.horn.root, l = h.position;
      const turn = h.rotation.y;
      const [s, c] = [Math.sin(turn), Math.cos(turn)];
      const put = (x, z) => ({ x: l.x + x * c + z * s, z: l.z - x * s + z * c });
      const [a, b] = [put(...at), put(to[0], to[1])];
      t.put(p, a.x, a.z);
      if (up !== undefined) p.y = up ? l.y + 0.05 : l.y - 3.2;
      p.carry = -1; p.hp = 3;
      w.horn = on === undefined ? undefined : { at: w.time + 11 - on, dead: w.time + 60 };
      t.aim(Math.atan2(b.x - a.x, b.z - a.z), to[2]);
      return [l.x, l.y, l.z].map(Math.round).join();
    }, [at, to, up, on]);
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
