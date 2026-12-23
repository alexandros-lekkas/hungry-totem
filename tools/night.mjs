/**
 * Plays the first night in a real browser with the keys (or thumbs) a person has, and takes pictures on the way.
 *   node tools/night.mjs --out dir [--phone] [--dist dir] [--film]     alone, from the first visit to the real match
 *   node tools/night.mjs --out dir --room                               two browsers in one room, then the host skips
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const has = (n) => args.includes(`--${n}`);
const opt = (n, other) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : other);
const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
let dist = opt('dist');
if (!dist) {
  dist = mkdtempSync(join(tmpdir(), 'night-'));
  const r = spawnSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { encoding: 'utf8' });
  if (r.status) { console.log('BUILD FAILED', r.stdout, r.stderr); process.exit(1); }
  process.on('exit', () => rmSync(dist, { recursive: true, force: true }));
}
const url = await serve(dist);
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
const phone = has('phone');
const size = phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 720 } };
let failed = 0;

async function open(name, hash = '') {
  const page = await (await browser.newContext(size)).newPage();
  page.on('pageerror', (e) => { failed++; console.log(name, 'PAGE ERROR', e.stack?.slice(0, 500)); });
  await page.goto(`${url}/?test&night&seed=3${hash}`);
  await page.waitForFunction(() => window.game);
  return page;
}
const press = (page, sel) => (phone ? page.tap(sel) : page.click(sel));
const lesson = (page) => page.evaluate(() => { const l = window.game().session?.world.lesson; return l && { step: l.step, n: l.n }; });
const shot = async (page, name) => { await page.screenshot({ path: join(out, `${name}${phone ? '-phone' : ''}.jpg`), type: 'jpeg', quality: 88 }); };

/** A person in the page: turns the view to where the sign points, walks there, and presses what the sign says. */
const person = () => {
  const g = () => window.game();
  const keys = new Set();
  const want = (k, on) => { const c = g().controls; if (on && !keys.has(k)) { c.press(k); keys.add(k); } if (!on && keys.has(k)) { c.lift(k); keys.delete(k); } };
  let clicked = 0, stuck = 0, last;
  window.autopilot = setInterval(() => {
    const { session: s, controls: c, hides, boat } = g();
    const l = s?.world.lesson;
    if (!l || !document.getElementById('card').hidden) return;
    const w = s.world, p = w.players[s.me], d = (o) => Math.hypot(o.x - p.x, o.z - p.z), now = performance.now();
    const tap = (k, every = 450) => { if (now - clicked > every) { clicked = now; c.press(k); setTimeout(() => c.lift(k), 60); } };
    let to, reach = 1.6, does;
    const part = w.items.find((i) => ['fuel can', 'battery', 'propeller'].includes(i.kind) && i.holder !== -2);
    if (p.hiding >= 0) { ['KeyW', 'ShiftLeft', 'KeyE'].forEach((k) => want(k, false)); if (l.step !== 'hide') tap('KeyE'); return; }
    if (l.step === 'walk' || l.step === 'run') to = l.at;
    else if (l.step === 'lantern') { if (!p.lantern) { to = l.at; does = () => tap('KeyE'); } }
    else if (['part', 'boat', 'engine'].includes(l.step)) {
      if (part && part.holder < 0) { to = part; does = () => tap('KeyE'); } else { to = boat; reach = 4; does = () => (part ? tap('KeyE') : now - clicked > 200 && want('KeyE', true)); }
    } else if (l.step === 'hide') { to = hides.map((h, i) => ({ ...h, i })).filter((h) => !w.players.some((q) => q.hiding === h.i)).sort((a, b) => d(a) - d(b))[0]; reach = 1.7; does = () => tap('KeyE'); }
    else if (l.step === 'friend') { to = w.players[l.who]; does = () => want('KeyE', true); }
    else if (l.step === 'lob') { to = w.players.at(-1); reach = 11; does = () => tap('KeyF', 1200); }
    else if (l.step === 'heal' && l.item !== undefined) { to = w.items[l.item]; does = () => tap('KeyE'); }
    else if (l.step === 'thief' && w.players[l.who].carry >= 0) { to = w.players[l.who]; does = () => tap('Click', 500); }
    else if (l.step === 'gift') { if (d(boat) > 7) to = boat; else if (now - (window.offered ??= now) > 2500) tap('KeyF'); }
    const there = to && d(to) < reach;
    if (!there) want('KeyE', false);
    // Onto the pier from its foot, not through the sea.
    const totem = w.items.find((i) => i.kind === 'totem');
    if (to === boat && Math.hypot(totem.x - boat.x, totem.z - boat.z) < 8) {
      const [ux, uz] = [Math.sin(g().pier.yaw), Math.cos(g().pier.yaw)];
      const out = (p.x - g().pier.x) * ux + (p.z - g().pier.z) * uz, side = (p.x - g().pier.x) * uz - (p.z - g().pier.z) * ux;
      const on = Math.abs(side) < 1.2 && out > -4;
      const far = on ? Math.min(out + 3, 21) : -3;
      if (d(boat) > 4) (to = { x: g().pier.x + ux * far, z: g().pier.z + uz * far }), (reach = 0.4);
    }
    if (to) {
      // The pier is narrow: line up with it before walking out.
      const turn = Math.atan2(to.x - p.x, to.z - p.z) - c.yaw;
      const off = Math.atan2(Math.sin(turn), Math.cos(turn));
      c.yaw += Math.max(-0.09, Math.min(0.09, off));
      const go = !there && Math.abs(off) < 0.6;
      want('KeyW', go);
      want('ShiftLeft', go && l.step !== 'walk');
      stuck = go && last && Math.hypot(last.x - p.x, last.z - p.z) < 0.02 ? stuck + 1 : 0;
      last = { x: p.x, z: p.z };
      if (stuck > 10) { c.press('Space'); setTimeout(() => c.lift('Space'), 60); stuck = 0; }
      want('KeyA', false);
    } else { want('KeyW', false); want('ShiftLeft', false); }
    if (there) does?.();
  }, 33);
};

async function follow(page, name, until = 150) {
  const from = Date.now();
  let n = -1, frame = 0, extra = 0;
  const times = [];
  if (has('film')) mkdirSync(join(out, 'frames'), { recursive: true });
  while (Date.now() - from < until * 1000) {
    const l = await lesson(page);
    if (!l && times.length) break;
    if (l && l.n !== n) { times.push(`${l.step} ${((Date.now() - from) / 1000).toFixed(0)}s`); n = l.n; extra = Date.now(); }
    if (extra && Date.now() - extra > 900) { extra = 0; await shot(page, `${name}-${String(n).padStart(2, '0')}-${l.step}`); }
    if (has('film')) await page.screenshot({ path: join(out, 'frames', `${String(frame++).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 80 });
    else await page.waitForTimeout(120);
  }
  console.log(name, times.join(', '), `end ${((Date.now() - from) / 1000).toFixed(0)}s`);
  return times;
}
const check = (ok, what) => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', what); };

if (has('room')) {
  const host = await open('host');
  await host.click('#host');
  await host.waitForTimeout(500);
  const guest = await open('guest', `#${await host.evaluate(() => window.game().lobby.code)}`);
  await guest.evaluate(() => document.getElementById('host').click());
  await host.waitForFunction(() => window.game().lobby.who.length > 1, null, { timeout: 60000 });
  await host.click('#start');
  for (const p of [host, guest]) await p.waitForFunction(() => window.game().session?.world.lesson, null, { timeout: 60000 });
  await Promise.all([host, guest].map((p) => p.evaluate(person)));
  const [a, b] = await Promise.all([follow(host, 'host'), follow(guest, 'guest')]);
  check(a.length === 13 && b.length === 13, 'both saw every step');
  for (const p of [host, guest]) await p.waitForFunction(() => { const s = window.game().session; return s && !s.world.lesson && s.world.players.length === 5; }, null, { timeout: 60000 });
  check(true, 'straight into the match');
} else {
  const page = await open('player');
  await page.waitForTimeout(1500);
  await shot(page, 'menu');
  await press(page, '#learn');
  await page.waitForFunction(() => window.game().session?.world.lesson, null, { timeout: 60000 });
  await page.evaluate(person);
  const times = await follow(page, 'solo');
  check(times.length === 14, 'every step');
  await page.waitForFunction(() => { const s = window.game().session; return s && !s.world.lesson && s.world.players.length === 5; }, null, { timeout: 60000 });
  check(true, 'straight into the match');
  await page.waitForTimeout(4000);
  await shot(page, 'after');
}
await browser.close();
process.exit(failed ? 1 : 0);
