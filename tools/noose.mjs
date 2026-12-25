/**
 * Films of the rope loops (sim/noose.ts):
 *   ~/.local/share/totem-climb/gpu-turn node tools/noose.mjs --dist dir --out dir [--map 7] [--loop 0] names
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
/** Runs in the page. `t.by(p, d, side)`: d metres before the loop along its road, looking at it. */
const more = (loop) => {
  const g = window.game(), w = t.world(), n = t.n = w.nooses[loop];
  t.dir = n.turn - Math.PI / 2;
  t.by = (p, d, side = 0, turn = 0) => {
    const x = n.x - Math.sin(t.dir) * d + Math.sin(n.turn) * side, z = n.z - Math.cos(t.dir) * d + Math.cos(n.turn) * side, yaw = Math.atan2(n.x - x, n.z - z) + turn;
    t.put(p, x, z, yaw, { limp: 0, stun: 0, pose: 0, status: 'up' });
    if (p.id === g.session.me) { g.controls.yaw = yaw; g.controls.pitch = 0.12; }
  };
  t.walks = {};
  g.session.bots.think = (p) => ({ ...window.game().idleInput(t.walks[p.id] ?? p.aim), ...(t.walks[p.id] === undefined ? {} : { mx: Math.sin(t.walks[p.id]), mz: Math.cos(t.walks[p.id]) }), sprint: !!t.sprint?.[p.id] });
  t.go = (p, way) => { if (p.id === window.game().session.me) way ? g.controls.down.add('KeyW') : g.controls.down.delete('KeyW'); else if (way) t.walks[p.id] = p.aim; else delete t.walks[p.id]; };
  t.key = (code, ms) => { g.controls.down.add(code); dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true })); setTimeout(() => { g.controls.down.delete(code); dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true })); }, ms); };
  t.me = w.players[g.session.me];
  t.killer = w.players.find((q) => q.role === 'killer');
  t.friend = w.players.find((q) => q !== t.me && q.role !== 'killer');
  w.players.forEach((q, i) => { if (q !== t.me) t.put(q, -80 + i * 3, 20); });
  w.killerWait = 600;
  t.until = (so, then) => { const f = () => (so() ? then() : requestAnimationFrame(f)); f(); };
};
const SCENES = {
  // What gives it away, from the road.
  road: [() => { t.by(t.me, 9, -0.6); }, 1.5],
  // You step in, hang, tap yourself free.
  me: [() => { t.by(t.me, 5); setTimeout(() => t.go(t.me, 1), 600); t.until(() => t.me.snared > 0, () => { t.go(t.me, 0); setTimeout(() => { const id = setInterval(() => (t.me.snared > 0 ? t.key('Space', 70) : clearInterval(id)), 170); }, 2600); }); }, 9],
  // A friend walks before you, and you cut them down.
  friend: [() => { t.by(t.me, 7.5, -0.5); t.by(t.friend, 4); setTimeout(() => { t.go(t.friend, 1); t.go(t.me, 1); }, 600); t.until(() => t.friend.snared > 0, () => t.go(t.friend, 0)); t.until(() => Math.hypot(t.me.x - t.n.x, t.me.z - t.n.z) < 3.6, () => { t.go(t.me, 0); setTimeout(() => t.go(t.me, 1), 2200); t.until(() => Math.hypot(t.me.x - t.n.x, t.me.z - t.n.z) < 1.5, () => { t.go(t.me, 0); setTimeout(() => t.key('KeyE', 90), 700); }); }); }, 8],
  // He runs after you, and you have jumped over it.
  killer: [() => { t.world().killerWait = 0; t.by(t.killer, 5.5); t.by(t.me, -3.6, -0.3); setTimeout(() => t.go(t.killer, 1), 700); t.until(() => t.killer.snared > 0, () => t.go(t.killer, 0)); }, 6],
  // His own screen: somebody hangs there.
  prey: [() => { t.world().killerWait = 0; t.by(t.me, 9, -0.5); t.by(t.friend, 3); setTimeout(() => t.go(t.friend, 1), 600); t.until(() => t.friend.snared > 0, () => { t.go(t.friend, 0); setTimeout(() => t.go(t.me, 1), 1200); }); t.until(() => Math.hypot(t.me.x - t.n.x, t.me.z - t.n.z) < 2.2, () => { t.go(t.me, 0); setTimeout(() => t.key('Mouse0', 90), 500); }); }, 7, 'killer'],
};
const url = await serve(resolve(opt('dist')));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
try {
  for (const name of args.filter((a, i) => !a.startsWith('--') && !['--loop', '--out', '--dist', '--map'].includes(args[i - 1]))) {
    const [setup, seconds, role = 'survivor'] = SCENES[name];
    const context = await browser.newContext({ viewport: { width: 1120, height: 630 } });
    await context.addInitScript(() => localStorage.setItem('learned', '["move","run","map"]'));
    const page = await context.newPage();
    page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 600)));
    page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && console.log('console', m.text().slice(0, 400)));
    await page.goto(`${url}/?test&noose&map=${opt('map', '11')}&seed=3`);
    await page.waitForFunction(() => window.game);
    await page.waitForTimeout(800);
    await page.click('#practice');
    await page.click(`[data-role=${role}]`);
    await page.waitForFunction(() => window.game().session?.world.phase === 'play' && window.game().view.ready, null, { timeout: 90000 });
    await page.evaluate(helpers);
    await page.evaluate(more, Number(opt('loop', '0')));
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
    console.log(name, n, 'frames', await page.evaluate(() => JSON.stringify({ n: t.n, hp: t.world().players.map((p) => p.hp), at: [t.me.x - t.n.x, t.me.z - t.n.z].map((v) => v.toFixed(1)) })));
    await context.close();
  }
} catch (e) {
  console.log('STOPPED', String(e.stack ?? e).slice(0, 600));
  process.exitCode = 1;
} finally {
  await browser.close();
  process.exit();
}
