/**
 * Plays by touch on an emulated phone: a round alone, and as a guest in a friend's room.
 *   node tools/phone.mjs [--out dir] [--dist dir | --url address] [--blind]
 * Saves pictures to --out. --blind does not draw, for machines without a graphics card. Exits with 1 when something is wrong.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { waitForCard } from './card.mjs';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const blindly = args.includes('--blind');
if (!blindly) waitForCard();
const out = opt('out', mkdtempSync(join(tmpdir(), 'totem-phone-')));
mkdirSync(out, { recursive: true });
let dist = opt('dist');
let temp;
if (!dist && !opt('url')) {
  temp = dist = mkdtempSync(join(tmpdir(), 'totem-build-'));
  const r = spawnSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { encoding: 'utf8' });
  if (r.status || !existsSync(join(dist, 'index.html'))) { console.log('BUILD FAILED', r.stdout, r.stderr); process.exit(1); }
}
const url = opt('url') ?? (await serve(dist));
const { chromium } = createRequire(process.env.PLAYWRIGHT_AT ?? '/usr/local/lib/node_modules/')('playwright');
const flags = blindly ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=vulkan'];
const browser = await chromium.launch({ channel: 'chrome', args: [...flags, '--ignore-gpu-blocklist', '--mute-audio'] });

let wrong = 0;
const say = (ok, what, more = '') => { if (!ok) wrong++; console.log(ok ? 'ok  ' : 'BAD ', what, more); };
const near = (a, b, by) => Math.abs(a - b) < by;
const blind = () => {
  let game;
  Object.defineProperty(window, 'game', { get: () => game, set(f) {
    game = f;
    Object.defineProperty(f().view, 'ready', { value: true });
    Object.assign(f().view, { render() {}, async begin() {} });
    Object.assign(f().stage, { render: () => false, show() {}, spots: () => [] });
  } });
};

async function phone(name, width, height, path = '') {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const p = await context.newPage();
  p.on('pageerror', (e) => { wrong++; console.log(name, 'PAGE ERROR', String(e.stack ?? e).slice(0, 500)); });
  if (blindly) await p.addInitScript(blind);
  await p.addInitScript((n) => localStorage.setItem('name', n), name);
  await p.goto(`${url}/?test${path}`);
  await p.waitForFunction(() => window.game, null, { timeout: 60000 });
  const cdp = await context.newCDPSession(p);
  return {
    p, context,
    wait: (ms) => p.waitForTimeout(ms),
    /** What the fingers do. Each is [x, y, number]. */
    touch: (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id]) => ({ x, y, id })) }),
    picture: (as) => blindly || p.screenshot({ path: join(out, `${as}.png`) }),
    me: () => p.evaluate(() => {
      const { session: s, controls } = window.game();
      const q = s.world.players[s.me];
      return { x: q.x, z: q.z, speed: q.speed, yaw: controls.yaw, carry: q.carry, lantern: q.lantern, status: q.status };
    }),
  };
}
const playing = (p) => p.waitForFunction(() => window.game().session?.world.phase === 'play' && window.game().view.ready, null, { timeout: 90000 });

/** The left thumb walks, the right one starts a run and looks, both at once. */
async function thumbs(who, t) {
  const at = [150, 280];
  const a = await t.me();
  await t.touch('touchStart', [...at, 1]); await t.touch('touchMove', [at[0], at[1] - 26, 1]); await t.wait(900);
  const half = await t.me();
  await t.touch('touchMove', [at[0], at[1] - 70, 1]);
  const run = await t.p.evaluate(() => { const r = document.querySelector('#thumbs .sprint').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, 2]; });
  await t.touch('touchStart', [at[0], at[1] - 70, 1], run); await t.wait(80);
  await t.touch('touchEnd', run); await t.wait(900);
  const full = await t.me();
  say(half.speed > 0.3 && full.speed > half.speed + 0.5, `${who}: the stick walks, and after a tap on Run he runs`, `${half.speed.toFixed(1)} then ${full.speed.toFixed(1)} m/s`);
  await t.touch('touchStart', [at[0], at[1] - 70, 1], [560, 150, 2]);
  for (let x = 540; x >= 440; x -= 20) { await t.touch('touchMove', [at[0], at[1] - 70, 1], [x, 150, 2]); await t.wait(30); }
  const turned = await t.me();
  say(turned.yaw - full.yaw > 0.2 && turned.speed > 0.5, `${who}: the other thumb looks around meanwhile`, `turned ${(turned.yaw - full.yaw).toFixed(2)}, still ${turned.speed.toFixed(1)} m/s`);
  await t.picture(`${who}-run`);
  await t.touch('touchEnd'); await t.wait(1000);
  const b = await t.me();
  say(b.speed < 0.3 && Math.hypot(b.x - a.x, b.z - a.z) > 1, `${who}: letting go stops`, `${Math.hypot(b.x - a.x, b.z - a.z).toFixed(1)} m from the start`);
}

try {
  const t = await phone('Thumb', 844, 390);
  await t.wait(1500); await t.picture('menu');
  await t.p.tap('#practice'); await t.p.tap('[data-role=survivor]');
  await playing(t.p);
  await t.p.evaluate(() => { const g = window.game().session.game; Object.assign(g.world, { killerWait: 0 }); g.killer.stun = 1e5; });
  await t.wait(500);
  await thumbs('alone', t);

  const light = (await t.me()).lantern;
  await t.p.tap('#thumbs .lamp', { force: true }); await t.wait(400);
  say((await t.me()).lantern !== light, 'the lantern button works');
  // Bots may already have taken some parts.
  const part = await t.p.evaluate(() => {
    const { session: s } = window.game();
    const i = s.game.parts.find((o) => o.holder === -1 && !o.lock && !o.stuck);
    const w = s.game.world, q = w.players[s.me];
    // A coconut beside it would be offered first, and beyond a wall it is out of reach.
    for (const o of w.items) if (o.id !== i.id && o.holder === -1 && Math.hypot(o.x - i.x, o.z - i.z) < 5) o.holder = -3;
    for (const [dx, dz] of [[0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]]) {
      Object.assign(q, { x: i.x + dx, y: i.y + 0.2, z: i.z + dz });
      if (s.game.canTake(q, i)) break;
    }
    return i.id;
  });
  await t.wait(700); await t.picture('prompt');
  await t.p.tap('#thumbs .act', { force: true }); await t.wait(700);
  say((await t.me()).carry === part, 'the big button picks up what is there', `carrying ${(await t.me()).carry}, wanted ${part}`);
  await t.picture('carry');
  // Beside something else to do, the button offers that first. So walk off until it says "put down".
  await t.touch('touchStart', [150, 280, 1]); await t.touch('touchMove', [150, 240, 1]);
  const free = await t.p.waitForFunction(() => document.querySelector('#thumbs .act').dataset.key === 'KeyG', null, { timeout: 8000 }).then(() => true, () => false);
  await t.touch('touchEnd'); await t.wait(500);
  const offered = await t.p.evaluate(() => { const b = document.querySelector('#thumbs .act'); return `${b.dataset.key} ${b.ariaLabel}`; });
  await t.p.tap('#thumbs .act', { force: true }); await t.wait(700);
  say(free && (await t.me()).carry < 0, 'and puts it down again', `the button said ${offered}`);
  // The musket: the small button fires it, the big one puts it down, loaded or not.
  await t.p.evaluate(() => {
    const { session: s } = window.game(), w = s.game.world, i = w.items.find((o) => o.kind === 'musket'), q = w.players[s.me];
    Object.assign(i, { holder: q.id, loaded: true });
    Object.assign(q, { carry: i.id, stun: 0, limp: 0, pose: 0 });
  });
  await t.wait(600); await t.picture('musket');
  const gun = () => t.p.evaluate(() => { const w = window.game().session.world, [toss, act] = ['.toss', '.act'].map((c) => document.querySelector(`#thumbs ${c}`)); return { loaded: w.items.find((o) => o.kind === 'musket').loaded, toss: toss.hidden ? '' : toss.ariaLabel, act: act.ariaLabel }; });
  const full = await gun();
  await t.p.tap('#thumbs .toss', { force: true }); await t.wait(1500); await t.picture('musket-empty');
  const spent = await gun();
  say(full.loaded && full.toss === 'Fire' && !spent.loaded && !spent.toss, 'the small button fires the musket', JSON.stringify([full, spent]));
  // The kick may have pushed you next to something else to do.
  await t.touch('touchStart', [150, 280, 1]); await t.touch('touchMove', [150, 240, 1]);
  await t.p.waitForFunction(() => document.querySelector('#thumbs .act').dataset.key === 'KeyG', null, { timeout: 8000 }).catch(() => {});
  await t.touch('touchEnd'); await t.wait(500);
  await t.p.tap('#thumbs .act', { force: true }); await t.wait(600);
  say((await t.me()).carry < 0, 'and the big one puts it down');
  await t.p.tap('#thumbs .stop', { force: true }); await t.wait(400); await t.picture('pause');
  const paused = await t.p.evaluate(() => !document.querySelector('#pause').hidden);
  await t.p.tap('#resume'); await t.wait(300);
  say(paused && (await t.p.evaluate(() => window.game().controls.active && document.querySelector('#pause').hidden)), 'pause and back');
  await t.context.close();

  const tall = await phone('Tall', 390, 844);
  await tall.wait(1000); await tall.picture('tall-menu');
  await tall.p.tap('#practice'); await tall.p.tap('[data-role=survivor]');
  await playing(tall.p); await tall.wait(500); await tall.picture('tall-play');
  const room = await tall.p.evaluate(() => [...document.querySelectorAll('#thumbs button')].filter((b) => !b.hidden).every((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; }));
  say(room, 'held upright, every button is on the screen');
  await tall.context.close();

  // A phone joins a friend on a computer, over the public relays.
  const context = await browser.newContext({ viewport: { width: 640, height: 400 } });
  const host = await context.newPage();
  if (blindly) await host.addInitScript(blind);
  await host.addInitScript(() => localStorage.setItem('name', 'Host'));
  await host.goto(`${url}/?test`); await host.click('#host'); await host.click('#make');
  const code = (await host.textContent('#code')).trim();
  const friend = await phone('Pocket', 844, 390, `#${code}`);
  await host.waitForFunction(() => window.game().lobby.guests.size === 1, null, { timeout: 45000 });
  say(true, 'a phone joins by link');
  await host.evaluate(() => document.querySelector('#start').click());
  await playing(friend.p).catch(() => undefined);
  // The killer is one of the two people, and one who is put to sleep cannot walk. So a computer player gets the part.
  await host.evaluate(() => {
    const g = window.game().session.game;
    Object.assign(g.world, { phase: 'play', killerWait: 0 });
    const bot = g.world.players.find((q) => q.bot);
    g.killer.role = 'survivor'; bot.role = 'killer'; bot.stun = 1e5;
  });
  await friend.wait(1500);
  // Whoever was the killer stands before the campfire, facing it, and nobody runs through that. So turn round first.
  await friend.p.evaluate(() => {
    const { session: s, controls } = window.game(), q = s.world.players[s.me];
    if (s.world.props.some((o) => o.kind === 'log' && Math.hypot(o.x - q.x, o.z - q.z) < 9)) controls.yaw += Math.PI;
  });
  await thumbs('guest', friend);
  const here = await friend.me();
  const there = await host.evaluate(() => { const q = window.game().session.game.world.players[1]; return { x: q.x, z: q.z }; });
  say(near(here.x, there.x, 0.1) && near(here.z, there.z, 0.1), 'the phone and the host agree where it stands', `${Math.hypot(here.x - there.x, here.z - there.z).toFixed(3)} m apart`);
} catch (e) { say(false, 'stopped', String(e.stack ?? e).slice(0, 700)); }
await browser.close();
if (temp) rmSync(temp, { recursive: true, force: true });
if (!blindly) console.log('pictures in', out);
console.log(wrong ? `${wrong} wrong` : 'all good');
process.exit(wrong ? 1 : 0);
