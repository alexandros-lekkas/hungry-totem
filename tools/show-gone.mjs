/**
 * The host is gone while everybody looks at the end of a match: does it go on, and can those who are left start the next one?
 *   ~/.local/share/totem-climb/gpu-turn node tools/show-gone.mjs --dist dir [--reload] [--one] [--out dir]
 * --one: only one friend. Nobody can take over then, but they must not be stuck.
 * --reload: a friend reloads one and a half seconds before. It also says for how long the picture stood still. Works on builds without the show.
 */
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (n, other) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : other);
const out = opt('out', 'out');
mkdirSync(out, { recursive: true });
const url = await serve(opt('dist', 'dist'));
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
let wrong = 0;
const say = (ok, what, more = '') => { if (!ok) wrong++; console.log(ok ? 'ok  ' : 'BAD ', what, more); };
// The relay of show-pair.mjs, answered from here.
const pair = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'show-pair.mjs'), 'utf8');
const relay = new Function(`${pair.slice(pair.indexOf('const asked = new Set'), pair.indexOf('const has = '))}; return relay;`)();
const chrome = await chromium.launch({ channel: 'chrome', args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
try {
  const open = async (name, path = '') => {
    const c = await chrome.newContext({ viewport: { width: 800, height: 450 } });
    const p = await c.newPage();
    p.setDefaultTimeout(40000);
    p.on('pageerror', (e) => say(false, `${name} page error`, (e.stack ?? e.message).slice(0, 400)));
    await p.addInitScript((n) => { try { localStorage.setItem('name', n); } catch { /* An error page. */ } }, name);
    await p.routeWebSocket(/^wss:/, relay);
    await p.goto(`${url}/?test&map=7&seed=3${path}`);
    await p.waitForFunction(() => window.game);
    return p;
  };
  const host = await open('Hanna');
  await host.click('#host'); await host.click('#make');
  const code = (await host.textContent('#code')).trim();
  const one = args.includes('--one');
  const [lena, gil] = await Promise.all([open('Lena', `#${code}`), ...(one ? [] : [open('Gil', `#${code}`)])]);
  const friends = [lena, gil].filter(Boolean);
  await host.waitForFunction((n) => window.game().lobby.guests.size === n, friends.length);
  await host.click('#start');
  for (const p of [host, ...friends]) await p.waitForFunction(() => window.game().session && document.querySelector('#card').hidden);
  for (const p of [host, ...friends]) await p.evaluate(() => {
    window.gaps = [];
    let [last, over] = [performance.now(), 0];
    const look = () => {
      const now = performance.now();
      const { world } = window.game().session ?? {};
      if (world?.phase === 'over') { over ||= now; window.gaps.push([(now - over) / 1000, now - last, !!world.show]); }
      last = now;
      requestAnimationFrame(look);
    };
    look();
  });
  await host.evaluate(async () => {
    const { session: s } = window.game();
    for (let n = 0; s.game.world.phase !== 'over' && n < 72000; n++) {
      s.tick(s.bots.think(s.game.world.players[s.me]));
      if (n % 60 === 0) await new Promise((d) => setTimeout(d, 4));
    }
  });
  await lena.waitForFunction(() => window.game().session.world.phase === 'over');
  await lena.waitForFunction(() => !window.game().view.finale.held || window.game().ending?.at >= 1, null, { timeout: 30000 });
  await lena.waitForTimeout(1500);
  for (const [n, p] of [['host', host], ...friends.map((p) => ['friend', p])]) {
    const g = await p.evaluate(() => window.gaps);
    const told = g.find((o) => o[2])?.[0];
    // The first picture after the end builds the ending itself.
    const worst = (l) => l.sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t, ms]) => `${Math.round(ms)} ms at ${t.toFixed(1)} s`).join(', ');
    console.log(`${n}: show written ${told?.toFixed(1) ?? '-'} s after the end; longest stops until 0.5 s: ${worst(g.filter((o) => o[0] < 0.5))}; until it is written: ${worst(g.filter((o) => o[0] >= 0.5 && o[0] < (told ?? 5)))}; after: ${worst(g.filter((o) => o[0] >= (told ?? 5)))}`);
  }
  const state = (p) => p.evaluate(() => { const g = window.game(); return { on: !!g.ending?.on, at: g.ending?.at, again: !!document.querySelector('#again').offsetWidth, hosting: g.lobby?.hosting, note: document.querySelector('#wait').textContent }; });
  if (args.includes('--reload')) {
    await gil.reload();
    await gil.waitForFunction(() => window.game?.().session?.world.phase === 'over' && document.querySelector('#card').hidden, null, { timeout: 15000 }).then(() => say(true, 'the friend is back'), () => say(false, 'the friend is not back'));
    await gil.waitForTimeout(1500);
  }
  const was = await state(lena);
  console.log('the host dies at', JSON.stringify(was));
  void (await host.context().newCDPSession(host)).send('Page.crash').catch(() => undefined);
  const t = Date.now();
  await lena.waitForTimeout(2200);
  const now = await state(lena);
  let watching;
  if (was.on) {
    say(now.on && now.at >= was.at, 'the show goes on', JSON.stringify([was.at, now.at]));
    if (now.on) {
      if (gil) {
        // One goes through it, the other just watches.
        watching = gil.waitForFunction(() => !window.game().ending.on, null, { timeout: 25000 }).then(() => say(true, 'it ends by itself for whoever only watches', `${((Date.now() - t) / 1000).toFixed(1)} s after the host went`), () => say(false, 'it never ends for whoever only watches'));
      }
      if ((await state(lena)).on) await lena.click('#show .next');
      await lena.waitForFunction((k) => !window.game().ending.on || window.game().ending.at > k, now.at, { timeout: 1500 }).then(() => say(true, 'and can be moved on alone'), () => say(false, 'and cannot be moved on alone'));
      for (let i = 0; i < 6 && (await state(lena)).on; i++) { await lena.keyboard.press('Space'); await lena.waitForTimeout(400); }
      say(!(await state(lena)).on, 'to its end');
      await watching;
    }
  }
  if (one) {
    // Longer than the room used to stay open.
    await lena.waitForTimeout(32000);
    await lena.screenshot({ path: join(out, 'one.jpg'), type: 'jpeg' });
    say(await lena.evaluate(() => !!window.game().lobby && !window.game().ending?.on), 'one friend alone: not in the show any more, and the room is still there', JSON.stringify(await state(lena)));
    await lena.click('#leave2, #leave, #end .row button:has-text("Leave")', { timeout: 5000 }).catch((e) => say(false, 'no Leave to press', e.message.slice(0, 200)));
    await lena.waitForFunction(() => !document.querySelector('#menu').hidden && !document.querySelector('#home').hidden, null, { timeout: 5000 }).then(() => say(true, 'Leave leads to the menu'), () => say(false, 'Leave does not lead to the menu'));
  } else {
  const next = await Promise.any(friends.map((p) => p.waitForFunction(() => window.game().lobby?.hosting, null, { timeout: 45000 }).then(() => p))).catch(() => undefined);
  say(!!next, 'one of them has the room', next ? `${((Date.now() - t) / 1000).toFixed(1)} s after the host went` : JSON.stringify(await Promise.all(friends.map(state))));
  if (next) {
    await next.waitForFunction(() => document.querySelector('#again').offsetWidth && !window.game().ending?.on, null, { timeout: 15000 });
    await next.click('#again');
    await next.waitForFunction(() => window.game().lobby.guests.size === 1, null, { timeout: 8000 }).catch(() => say(false, 'the other one is not in the room'));
    await next.click('#start');
    for (const p of friends) await p.waitForFunction(() => { const s = window.game().session; return s && s.world.phase !== 'over' && !document.querySelector('#hud').hidden; }, null, { timeout: 15000 }).then(() => say(true, 'plays the next match'), () => say(false, 'does not play the next match'));
  }
  }
  await lena.screenshot({ path: join(out, 'left.jpg'), type: 'jpeg' });
} catch (e) { say(false, e.message.slice(0, 500)); } finally { await chrome.close(); }
process.exit(wrong ? 1 : 0);
