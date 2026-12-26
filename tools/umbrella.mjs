/**
 * Films of the umbrella (sim/umbrella.ts), on an island with a beach club where one lies:
 *   ~/.local/share/totem-climb/gpu-turn node tools/umbrella.mjs --dist dir --out dir [--map 7] names
 */
import { mkdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { helpers } from './helpers.mjs';
import { serve } from './serve.mjs';

const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const args = process.argv.slice(2);
const opt = (name, or) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : or);
const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
/** Runs in the page. */
const more = () => {
  const g = window.game(), w = t.world();
  t.me = w.players[g.session.me];
  t.friend = w.players.find((q) => q !== t.me && q.role !== 'killer');
  t.killer = w.players.find((q) => q.role === 'killer');
  t.taps = {}; t.yaws = {}; t.keys = {};
  g.session.bots.think = (p) => ({ ...window.game().idleInput(t.yaws[p.id] ?? p.aim), ...(t.keys[p.id] ?? {}), ...(t.taps[p.id] ? (delete t.taps[p.id], { gadget: true }) : {}) });
  w.players.forEach((q, i) => { if (q !== t.me) t.put(q, -80 + i * 3, 20); });
  w.killerWait = 600;
  t.key = (code, ms) => { g.controls.down.add(code); dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true })); setTimeout(() => { g.controls.down.delete(code); dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true })); }, ms); };
  t.give = (p) => { const i = w.items.find((i) => i.kind === 'umbrella'); t.sim().physics.takeItem(i.id); i.holder = -3; i.stuck = 0; i.loaded = false; p.gadget = i.id; };
  { const o = t.open(0, 0, 7); t.spot = [o.x, o.z]; }
  t.high = (p, up) => { t.put(p, ...t.spot, 0, { limp: 0, stun: 0, pose: 0, status: 'up' }); p.y += up; p.vy = 0; p.grounded = false; };
};
const SCENES = {
  // From high up: it opens by itself, and one steers.
  own: [() => { g = window.game(); g.controls.first = true; t.give(t.me); t.high(t.me, 16); g.controls.pitch = -0.1; t.key('KeyW', 6000); }, 7],
  third: [() => { g = window.game(); g.controls.first = false; t.give(t.me); t.high(t.me, 16); t.key('KeyW', 6000); }, 7],
  side: [() => { t.give(t.friend); t.high(t.friend, 9); t.keys[t.friend.id] = { mx: 0.7 }; t.put(t.me, 0, 0); const f = () => { const p = t.friend, h = p.y - Math.max(0, window.game().land(p.x, p.z)); t.look(p.x, p.z, { away: 5, angle: 0.5, up: h + 0.8, at: h + 1.3, fov: 45 }); requestAnimationFrame(f); }; f(); }, 6.5],
  // He strikes, and it bounces off.
  blow: [() => { const [x, z] = t.spot; t.world().killerWait = 0; t.give(t.friend); t.put(t.friend, x, z, 0, { status: 'up' }); t.yaws[t.friend.id] = 0; t.taps[t.friend.id] = 1; t.put(t.killer, x, z + 1.9, Math.PI, {}); t.yaws[t.killer.id] = Math.PI; t.put(t.me, x + 30, z); t.look(x, z + 1, { away: 5, angle: 1.5, up: 1.7, at: 1.1, fov: 42 }); setTimeout(() => { t.keys[t.killer.id] = { act: true }; setTimeout(() => delete t.keys[t.killer.id], 120); }, 1400); }, 4],
  shield: [() => { const [x, z] = t.spot; t.world().killerWait = 0; g = window.game(); g.controls.first = true; t.give(t.me); t.put(t.me, x, z, 0, { status: 'up' }); g.controls.yaw = 0; g.controls.pitch = 0; t.put(t.killer, x, z + 2, Math.PI, {}); t.yaws[t.killer.id] = Math.PI; setTimeout(() => t.key('KeyR', 80), 600); setTimeout(() => { t.keys[t.killer.id] = { act: true }; setTimeout(() => delete t.keys[t.killer.id], 120); }, 2200); }, 4.5],
};
const url = await serve(resolve(opt('dist')));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
try {
  for (const name of args.filter((a, i) => !a.startsWith('--') && !['--out', '--dist', '--map'].includes(args[i - 1]))) {
    const [setup, seconds, role = 'survivor'] = SCENES[name];
    const context = await browser.newContext({ viewport: { width: 1120, height: 630 } });
    await context.addInitScript(() => localStorage.setItem('learned', '["move","run","map"]'));
    const page = await context.newPage();
    page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 600)));
    page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && console.log('console', m.text().slice(0, 400)));
    await page.goto(`${url}/?test&map=${opt('map', '11')}&seed=3`);
    await page.waitForFunction(() => window.game);
    await page.waitForTimeout(800);
    await page.click('#practice');
    await page.click(`[data-role=${role}]`);
    await page.waitForFunction(() => window.game().session?.world.phase === 'play' && window.game().view.ready, null, { timeout: 90000 });
    await page.evaluate(helpers);
    await page.evaluate(more);
    await page.waitForTimeout(300);
    await page.evaluate(`(${setup})()`);
    const cast = await context.newCDPSession(page);
    let n = 0;
    cast.on('Page.screencastFrame', ({ data, sessionId, metadata }) => {
      void writeFile(join(out, `${name}-${String(n++).padStart(4, '0')}-${Math.round(metadata.timestamp * 1000)}.jpg`), Buffer.from(data, 'base64'));
      void cast.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined);
    });
    await cast.send('Page.startScreencast', { format: 'jpeg', quality: 88 });
    await page.waitForTimeout(seconds * 1000);
    await cast.send('Page.stopScreencast');
    console.log(name, n, 'frames', await page.evaluate(() => JSON.stringify([t.me, t.friend].map((p) => [p.x, p.y, p.z, p.hp, p.pose, p.gadget, p.using, p.limp]))));
    await context.close();
  }
} catch (e) {
  console.log('STOPPED', String(e.stack ?? e).slice(0, 600));
  process.exitCode = 1;
} finally {
  await browser.close();
  process.exit();
}
