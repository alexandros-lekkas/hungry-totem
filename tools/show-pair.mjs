/**
 * Two browsers in one room see the same show at the same time.
 *   ~/.local/share/totem-climb/gpu-turn node tools/show-pair.mjs --out dir [--dist dir] [--seats 5] [--map 7]
 *     [--friend firefox] the friend uses Firefox
 *     [--leave] (Firefox needs a screen: xvfb-run -a) somebody joins late, a friend reloads and then the host is gone, all while it runs
 * Nothing leaves this machine: the relay that introduces them is answered from here.
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (n, other) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : other);
const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
const url = await serve(opt('dist', 'dist'));
const { chromium, firefox } = createRequire('/usr/local/lib/node_modules/')('playwright');
let wrong = 0;
const say = (ok, what, more = '') => { if (!ok) wrong++; console.log(ok ? 'ok  ' : 'BAD ', what, more); };

const asked = new Set();
function relay(ws) {
  const mine = new Map();
  const put = (to, m) => { try { to.send(JSON.stringify(m)); } catch { /* They left. */ } };
  ws.onMessage((raw) => {
    const [type, a, filter] = JSON.parse(raw);
    if (type === 'REQ' || type === 'CLOSE') { asked.delete(mine.get(a)); mine.delete(a); }
    if (type === 'REQ') { const ask = { ws, id: a, filter, url: ws.url() }; mine.set(a, ask); asked.add(ask); put(ws, ['EOSE', a]); }
    if (type !== 'EVENT') return;
    put(ws, ['OK', a.id, true, '']);
    const topic = a.tags.find((t) => t[0] === 'x')?.[1];
    for (const q of asked) if (q.url === ws.url() && q.filter.kinds.includes(a.kind) && q.filter['#x'].includes(topic)) put(q.ws, ['EVENT', q.id, a]);
  });
  ws.onClose(() => { for (const q of mine.values()) asked.delete(q); });
}

const has = (n) => args.includes(`--${n}`);
const chrome = await chromium.launch({ channel: 'chrome', args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
const other = opt('friend') === 'firefox' ? await firefox.launch({ headless: !process.env.DISPLAY, firefoxUserPrefs: { 'webgl.force-enabled': true, 'layout.throttled_frame_rate': 60 } }) : chrome;
try {
  const open = async (name, size, path = '', browser = chrome) => {
    const c = await browser.newContext({ viewport: size });
    const p = await c.newPage();
    p.setDefaultTimeout(60000);
    p.on('pageerror', (e) => say(false, `${name} page error`, (e.stack ?? e.message).slice(0, 400)));
    await p.addInitScript((n) => { try { localStorage.setItem('name', n); } catch { /* An error page. */ } }, name);
    await p.routeWebSocket(/^wss:/, relay);
    await p.goto(`${url}/?test&map=${opt('map', '7')}&seed=3${path}`);
    await p.waitForFunction(() => window.game);
    return p;
  };
  const host = await open('Hanna', { width: 960, height: 540 });
  await host.click('#host'); await host.click('#make');
  const code = (await host.textContent('#code')).trim();
  const guest = await open('Gil', { width: 390, height: 700 }, `#${code}`, other);
  const third = has('leave') ? await open('Lena', { width: 800, height: 450 }, `#${code}`) : undefined;
  await host.waitForFunction((n) => window.game().lobby.guests.size === n, third ? 2 : 1);
  await host.evaluate((n) => { const { lobby } = window.game(); const start = lobby.start.bind(lobby); lobby.start = (_, t) => start(n, t); document.querySelector('#start').click(); }, Number(opt('seats', 5)));
  const all = [host, guest, third].filter(Boolean);
  for (const p of all) await p.waitForFunction(() => window.game().session && document.querySelector('#card').hidden);
  // Each writes down when what begins, on the clock of this machine.
  for (const p of all) await p.evaluate(() => {
    window.log = [];
    let was;
    const look = () => { const e = window.game().ending; const at = e?.on ? e.at : e ? 'end' : undefined; if (at !== was) { was = at; window.log.push([at, Date.now(), document.querySelector('#show h3')?.textContent]); } requestAnimationFrame(look); };
    look();
  });
  const secret = [];
  const t0 = Date.now();
  await host.evaluate(async () => {
    const { session: s } = window.game();
    for (let n = 0; s.game.world.phase !== 'over' && n < 72000; n++) {
      s.tick(s.bots.think(s.game.world.players[s.me]));
      if (n % 60 === 0) await new Promise((d) => setTimeout(d, 4));
    }
  });
  secret.push(await guest.evaluate(() => { const w = window.game().session.world; return w.phase !== 'over' && !!w.show; }));
  console.log('match played in', ((Date.now() - t0) / 1000).toFixed(0), 's');
  for (const p of [host, guest]) await p.waitForFunction(() => window.game().ending?.at >= 1, null, { timeout: 40000 });
  if (third) {
    const state = (p) => p.evaluate(() => { const g = window.game(); return { on: !!g.ending?.on, at: g.ending?.at, seen: g.ending?.seen.map((s) => s.beat), menu: !document.querySelector('#menu').hidden, note: document.querySelector('#wait').textContent, again: !!document.querySelector('#again').offsetWidth, hosting: g.lobby?.hosting }; });
    // Long enough for all of this.
    await host.evaluate(() => { const { world } = window.game().session.game; const { awards } = world.show; world.show = { ...world.show, awards: [...awards, ...awards, ...awards] }; });
    const late = await open('Zoe', { width: 640, height: 400 }, `#${code}`);
    await late.waitForTimeout(1200);
    const [h, g, z] = await Promise.all([host, guest, late].map(state));
    say(h.on && g.on, 'somebody joins: the show goes on for the others', JSON.stringify([h.at, g.at]));
    say(z.menu && !z.on, 'whoever joins sees the lobby', z.note);
    await guest.reload();
    await guest.waitForFunction(() => window.game?.().ending?.on, null, { timeout: 12000 }).then(() => say(true, 'a friend reloads and is back in the show'), () => say(false, 'a friend reloads and is not back in the show'));
    await guest.waitForTimeout(600);
    console.log('back:', JSON.stringify(await state(guest)));
    await guest.screenshot({ path: join(out, 'back.jpg'), type: 'jpeg' });
    // The keys to the room are dealt anew every other second, and somebody new has to be among them.
    await guest.waitForTimeout(4500);
    const before = await state(third);
    const t = Date.now();
    await host.context().close();
    await third.waitForTimeout(2600);
    const during = await state(third);
    say(before.on && during.on && during.at >= before.at, 'the host is gone: the show goes on', JSON.stringify([before.at, during.at]));
    if (during.on) {
      await third.click('#show .next').catch(() => undefined);
      await third.waitForFunction((k) => window.game().ending.at > k || !window.game().ending.on, during.at, { timeout: 1500 }).then(() => say(true, 'and can be moved on alone'), () => say(false, 'and cannot be moved on alone'));
    }
    for (const p of [third, guest]) await p.waitForFunction(() => !window.game().ending?.on, null, { timeout: 25000 }).then(() => say(true, 'it ends', `${Date.now() - t} ms after the host went`), () => say(false, 'it never ends'));
    await Promise.any([third, guest].map((p) => p.waitForFunction(() => document.querySelector('#again').offsetWidth, null, { timeout: 30000 }))).catch(() => undefined);
    const [a, b] = await Promise.all([third, guest].map(state));
    say(a.again || b.again, 'one of those left can start the next match', JSON.stringify([a, b]));
    await third.screenshot({ path: join(out, 'left.jpg'), type: 'jpeg' });
    await chrome.close();
    process.exit(wrong ? 1 : 0);
  }
  await guest.waitForTimeout(1500);
  await guest.keyboard.press('Digit1');
  await guest.waitForTimeout(700);
  say(await host.evaluate(() => document.querySelectorAll('#show .cheer').length > 0), 'the wave of a guest shows at the host');
  await Promise.all([host.screenshot({ path: join(out, 'host.jpg'), type: 'jpeg' }), guest.screenshot({ path: join(out, 'guest.jpg'), type: 'jpeg' })]);
  // The host has seen enough of the next one.
  const n = await host.evaluate(() => window.game().ending.at);
  await host.click('#show .next');
  for (const p of [host, guest]) await p.waitForFunction((k) => window.game().ending.at > k || !window.game().ending.on, n, { timeout: 4000 }).then(() => say(true, 'moved on'), () => say(false, 'did not move on'));
  for (const p of [host, guest]) await p.waitForFunction(() => window.game().ending && !window.game().ending.on, null, { timeout: 40000 });
  await host.waitForTimeout(1200);
  const [a, b] = await Promise.all([host, guest].map((p) => p.evaluate(() => ({ log: window.log, seen: window.game().ending.seen, show: window.game().session.world.show }))));
  console.log(JSON.stringify(a.show));
  say(JSON.stringify(a.show) === JSON.stringify(b.show), 'both have the same show');
  say(!secret[0], 'the guest had nothing of it before the end');
  for (const [at, t, words] of a.log.filter(([at]) => at !== undefined && at !== -1)) {
    const o = b.log.find(([k]) => k === at);
    say(o && (at === 'end' || o[2] === words) && Math.abs(o[1] - t) < 400, `${at} ${words}`, o ? `guest ${o[1] - t} ms later` : 'guest never');
  }
  console.log('films host', JSON.stringify(a.seen), '\nfilms guest', JSON.stringify(b.seen));
  say(await host.evaluate(() => !!document.querySelector('#again').offsetWidth), 'the host can play again');
} catch (e) { say(false, e.message.slice(0, 500)); } finally { await chrome.close(); if (other !== chrome) await other.close(); }
process.exit(wrong ? 1 : 0);
