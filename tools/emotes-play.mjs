/**
 * Emotes in the real game: Chrome makes a room and Firefox joins it. They wave in the room, in a match and on the
 * results, and each time the other one has to see it. Then a phone. Pictures go to --out.
 * Firefox draws only with a screen: run it under xvfb-run.
 *   xvfb-run -a node tools/emotes-play.mjs --out dir [--dist build] [--skip party,phone]
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { helpers } from './helpers.mjs';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
if (!process.env.SHOOT_LOCKED) process.exit(spawnSync(join(process.env.HOME, '.local/share/totem-climb/gpu-turn'), [process.execPath, ...process.argv.slice(1)], { stdio: 'inherit' }).status ?? 1);
const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
const skip = opt('skip', '').split(',');
let dist = opt('dist');
let temp;
if (!dist) {
  temp = dist = mkdtempSync(join(tmpdir(), 'totem-emotes-'));
  for (let n = 0; ; n++) {
    const b = spawnSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { encoding: 'utf8' });
    if (!b.status) break;
    if (n > 12) { console.log('BUILD FAILED', b.stderr.slice(0, 900)); process.exit(1); }
    spawnSync('sleep', ['6']);
  }
}
const url = await serve(dist);
const { chromium, firefox } = createRequire('/usr/local/lib/node_modules/')('playwright');
let wrong = 0;
const say = (ok, what, more = '') => { if (!ok) wrong++; console.log(ok ? 'ok  ' : 'BAD ', what, more); };
const until = (p, fn, arg, timeout = 60000) => p.waitForFunction(fn, arg, { timeout, polling: 40 });
/** The other one has to see it soon. */
const sees = async (p, fn, arg, what) => { const t = Date.now(); await until(p, fn, arg, 6000).then(() => say(true, what, `after ${Date.now() - t} ms`), () => say(false, what)); };
const chrome = await chromium.launch({ channel: 'chrome', args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
// --guest chrome: two Chromes. Firefox draws by software where it finds no card, which on a busy machine is too slow to join.
const kind = opt('guest', 'firefox');
const fox = skip.includes('party') ? undefined : kind === 'chrome' ? await chromium.launch({ channel: 'chrome', args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--mute-audio'] }) : await firefox.launch({ headless: !process.env.DISPLAY, firefoxUserPrefs: { 'webgl.force-enabled': true, 'layout.throttled_frame_rate': 60 } });
/** Just enough of a Nostr relay to introduce people: it passes on what is published to whoever asked for it. */
const desks = new Map();
function relay(ws) {
  const desk = desks.get(ws.url()) ?? { lag: 40 + Math.random() * 200, asked: new Set() };
  desks.set(ws.url(), desk);
  const mine = new Map();
  const put = (to, message) => setTimeout(() => { try { to.send(JSON.stringify(message)); } catch { /* They left. */ } }, desk.lag);
  ws.onMessage((raw) => {
    const [type, a, filter] = JSON.parse(raw);
    if (type === 'REQ' || type === 'CLOSE') { desk.asked.delete(mine.get(a)); mine.delete(a); }
    if (type === 'REQ') { const ask = { ws, id: a, filter }; mine.set(a, ask); desk.asked.add(ask); put(ws, ['EOSE', a]); }
    if (type !== 'EVENT') return;
    put(ws, ['OK', a.id, true, '']);
    const topic = a.tags.find((t) => t[0] === 'x')?.[1];
    for (const q of desk.asked) if (q.filter.kinds.includes(a.kind) && q.filter['#x'].includes(topic)) put(q.ws, ['EVENT', q.id, a]);
  });
  ws.onClose(() => { for (const q of mine.values()) desk.asked.delete(q); });
}
async function open(browser, name, look, path = '', more = {}) {
  const context = await browser.newContext({ viewport: { width: 900, height: 620 }, ...more });
  const p = await context.newPage();
  await p.routeWebSocket(/^wss:/, relay);
  p.on('pageerror', (e) => { wrong++; console.log(name, 'PAGE ERROR', String(e.stack ?? e).slice(0, 600)); });
  await p.addInitScript(([n, l]) => { localStorage.setItem('name', n); localStorage.setItem('look', l); }, [name, String(look)]);
  await p.goto(`${url}/?test${path}`);
  await until(p, () => window.game);
  await p.evaluate(helpers);
  return p;
}
const shot = (p, name) => p.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 88, timeout: 90000 });
const wheelUp = (p) => p.evaluate(() => !document.querySelector('#emotes').hidden);

try {
  if (fox) {
    const host = await open(chrome, 'Rosa', 6);
    await host.click('#host');
    const code = (await host.textContent('#code')).trim();
    const guest = await open(fox, 'Milo', 0, `#${code}`, kind === 'chrome' ? {} : { viewport: { width: 560, height: 400 } });
    const asked = Date.now();
    for (let n = 1; ; n++) {
      if (await until(host, () => window.game().lobby.guests.size === 1, null, 45000).then(() => true, () => false)) break;
      console.log(`     try ${n}:`, await guest.evaluate(() => [document.querySelector('#note')?.textContent, !!window.game().lobby]));
      if (n === 4) throw new Error('could not join');
      await guest.goto(`${url}/?test&again=${n}#${code}`);
      await until(guest, () => window.game);
      await guest.evaluate(helpers);
    }
    console.log('     joined after', Date.now() - asked, 'ms');
    say(true, `${kind} is in the room of chrome`);
    for (const p of [host, guest]) await until(p, () => window.game().stage.covers && window.game().stage.friends.length === 2 && window.game().stage.friends.every((a) => a.ready && a.there), null, 90000).catch(async (e) => { console.log(p === host ? 'host' : 'guest', await p.evaluate(() => { const s = window.game().stage; return JSON.stringify({ now: s.now, covers: s.covers, loaded: !!s.loaded, compiled: s.compiled, late: s.late, friends: s.friends.map((a) => [a.key, a.ready, a.there, a.x, a.z, a.goal]) }); })); await shot(p, 'stuck'); throw e; });
    await host.waitForTimeout(1500);
    // The guest clicks on themself.
    const spot = await guest.evaluate(() => window.game().stage.spots()[window.game().lobby.me]);
    await guest.mouse.click(spot.x, (spot.y + spot.feet) / 2);
    say(await wheelUp(guest), 'a click on your own character opens the wheel');
    await guest.waitForTimeout(500);
    await shot(guest, 'room-wheel');
    await guest.click('#emotes button:nth-of-type(1)');
    await sees(host, () => window.game().stage.friends[1].p.emote === 1, null, 'room: the host sees the guest wave');
    await host.waitForTimeout(900);
    await shot(host, 'room-wave');
    await host.waitForTimeout(1500);
    await host.keyboard.press('8');
    await sees(guest, () => window.game().stage.friends[0].p.emote === 8, null, 'room: the guest sees the host dance');
    await guest.waitForTimeout(1300);
    await shot(guest, 'room-dance');

    await host.evaluate(() => document.querySelector('#start').click());
    for (const p of [host, guest]) await until(p, () => window.game().session?.world.players.length && window.game().view.ready && !window.game().stage.covers, null, 120000);
    const seats = [await host.evaluate(() => window.game().session.me), await guest.evaluate(() => window.game().session.me)];
    await host.evaluate(([a, b]) => {
      const { t } = window; const w = t.world(); const g = t.sim();
      Object.assign(w, { phase: 'play', killerWait: 0 });
      const killer = w.players.find((p) => p.id !== a && p.id !== b); w.players.forEach((p) => (p.role = p === killer ? 'killer' : 'survivor')); killer.stun = 1e5;
      const o = t.open(12, 12, 4); t.put(w.players[a], o.x, o.z, 0); t.put(w.players[b], o.x, o.z + 2.6, Math.PI);
      w.players.filter((p) => p.id !== a && p.id !== b).forEach((p, i) => { p.bot = false; t.put(p, o.x + 45 + i * 2, o.z); });
      t.aim(0, 0.1); void g;
    }, seats);
    await guest.evaluate(() => window.t.aim(Math.PI, 0.1));
    await host.waitForTimeout(1500);
    const state = (n) => `match: %s`.replace('%s', n);
    await guest.keyboard.press('1');
    await sees(host, (b) => window.game().session.world.players[b].emote === 1, seats[1], state('the host sees the guest wave'));
    await guest.waitForTimeout(700);
    await Promise.all([shot(host, 'match-wave-seen'), shot(guest, 'match-wave-own')]);
    await guest.waitForTimeout(1800);
    for (const [key, name] of [['2', 'point'], ['3', 'come'], ['4', 'hush'], ['5', 'thumb']]) {
      await guest.keyboard.press(key);
      await guest.waitForTimeout(800);
      await Promise.all([shot(host, `match-${name}-seen`), shot(guest, `match-${name}-own`)]);
      await guest.waitForTimeout(2400);
    }
    // Close together, both wave: palm on palm.
    await host.evaluate(([a, b]) => { const w = window.t.world(); const p = w.players[a]; window.t.put(w.players[b], p.x, p.z + 1.15, Math.PI); }, seats);
    await host.waitForTimeout(1500);
    await Promise.all([host.keyboard.press('1'), guest.keyboard.press('1')]);
    const met = (p) => until(p, () => window.game().view.people.some((q) => q.motion?.acting.five > 0.9), null, 5000).then(() => true, () => false);
    const both = await Promise.all([met(host), met(guest)]);
    say(both[0] && both[1], 'two waves close together become a high five in both browsers', both.join(' '));
    await Promise.all([shot(host, 'match-five'), shot(guest, 'match-five-guest')]);
    await host.waitForTimeout(3500);
    // The wheel, held open and steered with the mouse.
    const [mx, my] = await guest.evaluate(() => [innerWidth / 2, innerHeight / 2]);
    await guest.mouse.move(mx, my);
    await guest.keyboard.down('b');
    await until(guest, () => !document.querySelector('#emotes').hidden, null, 4000).then(() => say(true, 'holding B opens the wheel'), () => say(false, 'holding B opens no wheel'));
    const yaw = await guest.evaluate(() => window.game().controls.yaw);
    await guest.mouse.move(mx - 60, my, { steps: 4 });
    await guest.waitForTimeout(300);
    await shot(guest, 'match-wheel');
    say(Math.abs(await guest.evaluate(() => window.game().controls.yaw) - yaw) < 0.01, 'the view stands still while choosing');
    await guest.keyboard.up('b');
    await sees(host, (b) => window.game().session.world.players[b].emote === 7, seats[1], state('sitting, chosen on the wheel, is seen'));
    await guest.waitForTimeout(1400);
    await Promise.all([shot(host, 'match-sit-seen'), shot(guest, 'match-sit-own')]);
    await guest.keyboard.down('w');
    await sees(host, (b) => window.game().session.world.players[b].emote === 0, seats[1], state('walking off ends it for the host'));
    await guest.keyboard.up('w');
    await guest.waitForTimeout(1200);
    await host.keyboard.press('8');
    await sees(guest, (a) => window.game().session.world.players[a].emote === 8, seats[0], state('the guest sees the host dance'));
    await guest.evaluate(([a, b]) => { const w = window.game().session.world; const [p, q] = [w.players[a], w.players[b]]; window.t.aim(Math.atan2(p.x - q.x, p.z - q.z), 0.05); }, seats);
    await guest.waitForTimeout(900);
    await shot(guest, 'match-dance-seen');
    await host.evaluate((a) => { window.t.sim().hurt?.(window.t.world().players[a]) ?? (window.t.world().players[a].hp -= 1); }, seats[0]);
    await sees(guest, (a) => window.game().session.world.players[a].emote === 0, seats[0], state('a hit ends the dance for everybody'));

    await host.evaluate(() => { window.game().session.game.world.phase = 'over'; });
    for (const p of [host, guest]) await until(p, () => !document.querySelector('#end').hidden && window.game().stage.covers, null, 40000);
    await host.waitForTimeout(1500);
    const there = await host.evaluate(([a, b]) => window.game().view.finale.people.map((p) => p.id).filter((i) => i === a || i === b), seats);
    console.log('     on the results stand', there);
    await guest.keyboard.press('5');
    await host.waitForTimeout(800);
    await shot(host, 'end');
    if (there.includes(seats[1])) say(await host.evaluate((b) => window.game().view.finale.people.find((p) => p.id === b).emote === 5, seats[1]), 'results: the host sees a thumb up');
    await fox.close();
  }

  if (!skip.includes('phone')) {
    const p = await open(chrome, 'Ana', 3, '&map=7&seed=1', { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await p.tap('#practice'); await p.tap('[data-role=survivor]');
    await until(p, () => window.game().session?.world.players.length && window.game().view.ready && !window.game().stage.covers, null, 120000);
    await p.evaluate(() => { const { t } = window; const w = t.world(); Object.assign(w, { phase: 'play', killerWait: 0 }); t.sim().killer.stun = 1e5; const o = t.open(12, 12, 4); t.put(w.players[t.g.session.me], o.x, o.z, 0); });
    await p.waitForTimeout(1500);
    await shot(p, 'phone');
    await p.tap('#thumbs .say');
    say(await wheelUp(p), 'phone: the button opens the wheel');
    await p.waitForTimeout(400);
    await shot(p, 'phone-wheel');
    await p.tap('#emotes button:nth-of-type(8)');
    await until(p, () => window.game().session.world.players[window.game().session.me].emote === 8, null, 4000).then(() => say(true, 'phone: a tap on the dance dances'), () => say(false, 'phone: no dance'));
    await p.waitForTimeout(1200);
    await shot(p, 'phone-dance');
  }
} catch (e) { wrong++; console.log('BAD ', String(e.stack ?? e).slice(0, 900)); }
await chrome.close();
if (temp) rmSync(temp, { recursive: true, force: true });
console.log(wrong ? `${wrong} wrong` : 'all good');
process.exit(wrong ? 1 : 0);
