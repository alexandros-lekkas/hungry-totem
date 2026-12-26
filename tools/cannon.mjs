/**
 * Films of the cannon (sim/cannon.ts):
 *   ~/.local/share/totem-climb/gpu-turn node tools/cannon.mjs --dist dir --out dir [--map 7] names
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
  const c = t.c = g.places.find((p) => p.name === 'Circus');
  t.gun = window.game().cannons()[0];
  t.me = w.players[g.session.me];
  t.friend = w.players.find((q) => q !== t.me && q.role !== 'killer');
  t.killer = w.players.find((q) => q.role === 'killer');
  g.session.bots.think = (p) => ({ ...window.game().idleInput(t.yaws?.[p.id] ?? p.aim), ...(t.taps?.[p.id] ? (t.taps[p.id]--, { tapUse: true, use: true }) : {}) });
  t.taps = {}; t.yaws = {};
  t.key = (code, ms) => { g.controls.down.add(code); dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true })); setTimeout(() => { g.controls.down.delete(code); dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true })); }, ms); };
  t.by = (p, a, d = 2) => { const x = t.gun.x + Math.sin(a) * d, z = t.gun.z + Math.cos(a) * d, yaw = a + Math.PI; t.put(p, x, z, yaw, { limp: 0, stun: 0, pose: 0, status: 'up' }); if (p === t.me) { g.controls.yaw = yaw; g.controls.pitch = 0; } };
  w.players.forEach((q, i) => { if (q !== t.me) t.put(q, -80 + i * 3, 20); });
  w.killerWait = 600;
  t.turn = (to, s) => { const from = g.controls.yaw, t0 = performance.now(); const f = () => { const k = Math.min(1, (performance.now() - t0) / 1000 / s); g.controls.yaw = from + (to - from) * k; if (k < 1) requestAnimationFrame(f); }; f(); };
  t.out = Math.atan2(t.gun.x - c.x, t.gun.z - c.z);
};
const SCENES = {
  // Through your own eyes: in, look round, light it, fly.
  own: [() => { g = window.game(); g.controls.first = true; t.by(t.me, t.out, 2.3); setTimeout(() => t.key('KeyE', 60), 900); setTimeout(() => t.turn(g.controls.yaw + 1.6, 1.8), 1500); setTimeout(() => t.key('KeyE', 60), 3600); }, 12],
  third: [() => { g = window.game(); g.controls.first = false; t.by(t.me, t.out, 2.3); setTimeout(() => t.key('KeyE', 60), 900); setTimeout(() => t.turn(g.controls.yaw + 1.2, 1.4), 1500); setTimeout(() => t.key('KeyE', 60), 3400); }, 12],
  // A friend goes, seen from beside it.
  friend: [() => { t.by(t.friend, t.out, 2); t.yaws[t.friend.id] = t.out + 1.2; t.taps[t.friend.id] = 1; t.by(t.me, t.out - 0.5, 6.5); g = window.game(); g.controls.first = true; g.controls.pitch = -0.12; setTimeout(() => { t.taps[t.friend.id] = 1; }, 1800); setTimeout(() => { const f = () => { const p = t.friend; if (p.pose === 10) { g.controls.yaw = Math.atan2(p.x - t.me.x, p.z - t.me.z); g.controls.pitch = -Math.atan2(p.y - t.me.y - 1.2, Math.hypot(p.x - t.me.x, p.z - t.me.z)) * 0.9; } requestAnimationFrame(f); }; f(); }, 1000); }, 9.5],
  // The whole arc from the side.
  arc: [() => { const a = t.out + 0.3; t.by(t.friend, t.out, 2); t.yaws[t.friend.id] = a; t.taps[t.friend.id] = 1; const [mx, mz] = [t.gun.x + Math.sin(a) * 20, t.gun.z + Math.cos(a) * 20]; t.put(t.me, mx, mz); t.look(mx, mz, { away: 34, angle: a - Math.PI / 2, up: 9, at: 6, fov: 62 }); setTimeout(() => { t.taps[t.friend.id] = 1; }, 900); }, 7.5],
  // Over their shoulder all the way.
  along: [() => { t.by(t.friend, t.out, 2); t.yaws[t.friend.id] = t.out + 0.3; t.taps[t.friend.id] = 1; t.put(t.me, t.c.x, t.c.z); setTimeout(() => { t.taps[t.friend.id] = 1; }, 900); const f = () => { const p = t.friend, h = p.y - Math.max(0, window.game().land(p.x, p.z)); t.look(p.x, p.z, { away: 4.5, angle: t.out + 1.7, up: h + 1.2, at: h + 0.8, fov: 50 }); requestAnimationFrame(f); }; f(); }, 8.5],
  near: [() => { t.by(t.friend, t.out, 2); t.yaws[t.friend.id] = t.out; t.taps[t.friend.id] = 1; t.put(t.me, t.c.x, t.c.z); t.look(t.gun.x, t.gun.z, { away: 4.6, angle: t.out + 0.9, up: 2.2, at: 1.9, fov: 45 }); setTimeout(() => { t.taps[t.friend.id] = 1; }, 1800); }, 6.5],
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
    console.log(name, n, 'frames', await page.evaluate(() => JSON.stringify({ gun: t.gun, me: [t.me.x, t.me.z, t.me.hp, t.me.pose] })));
    await context.close();
  }
} catch (e) {
  console.log('STOPPED', String(e.stack ?? e).slice(0, 600));
  process.exitCode = 1;
} finally {
  await browser.close();
  process.exit();
}
