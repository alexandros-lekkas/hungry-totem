/**
 * Friends in one room, in real browsers over the real internet: joining, staying together, leaving, coming back.
 *   node tools/party.mjs [part,part,...] [--players 4] [--rounds 2] [--dist dir | --url address] [--bad] [--blind]
 * --bad makes the line 75 ms each way with 20 ms of jitter, and loses 5% of what may get lost.
 * --chrome leaves out Firefox, which cannot draw without a screen. --webkit adds a WebKit friend.
 * --blind does not draw, for machines without a graphics card. --list prints the parts.
 * With DISPLAY set (xvfb-run) Firefox and WebKit draw through it, which they need where there is no graphics card. It exits with 1 when something is wrong.
 * --own-relays answers for the public relays from inside this script. Use it for anything big or repeated: those are free and run by volunteers.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { waitForCard } from './card.mjs';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const has = (name) => args.includes(`--${name}`);
const PARTS = ['offline', 'wrong', 'relays', 'rounds', 'late', 'reload', 'leave', 'hidden', 'host-reload', 'host-leaves', 'cheat', 'flap', 'results'];
if (has('list')) { console.log(PARTS.join('\n')); process.exit(0); }
if (!has('blind')) waitForCard();
const given = args.filter((a, i) => !a.startsWith('--') && !['--players', '--rounds', '--dist', '--url'].includes(args[i - 1])).join(',').split(',').filter(Boolean);
const parts = given.length ? given : PARTS;
const players = Number(opt('players', 4));
const { chromium, firefox, webkit } = createRequire(process.env.PLAYWRIGHT_AT ?? '/usr/local/lib/node_modules/')('playwright');

let dist = opt('dist');
let temp;
if (!dist && !opt('url')) {
  temp = dist = mkdtempSync(join(tmpdir(), 'totem-build-'));
  const r = spawnSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { encoding: 'utf8' });
  if (r.status || !existsSync(join(dist, 'index.html'))) { console.log('BUILD FAILED', r.stdout, r.stderr); process.exit(1); }
}
const url = opt('url') ?? (await serve(dist));

let wrong = 0;
const missing = new Set();
const say = (ok, what, more = '') => { if (!ok) wrong++; console.log(ok ? 'ok  ' : 'BAD ', what, more); };
const until = (p, fn, arg, timeout = 60000) => p.waitForFunction(fn, arg, { timeout, polling: 50 });

// --- Browsers --------------------------------------------------------------------------

const FLAGS = has('blind') ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=vulkan'];
const running = new Map();
async function browser(kind) {
  if (!running.has(kind)) {
    running.set(kind, await (kind === 'firefox' ? firefox.launch({ headless: !process.env.DISPLAY, firefoxUserPrefs: { 'webgl.force-enabled': true, 'layout.throttled_frame_rate': 60 } })
      : kind === 'webkit' ? webkit.launch({ headless: !process.env.DISPLAY })
      : chromium.launch({ ...(existsSync('/usr/bin/google-chrome') && { channel: 'chrome' }), args: [...FLAGS, '--ignore-gpu-blocklist', '--mute-audio'] })));
  }
  return running.get(kind);
}

/** Makes a line slow and lossy inside the page, so no rights on the machine are needed. */
const badLine = () => {
  const send = RTCDataChannel.prototype.send;
  const last = new WeakMap();
  RTCDataChannel.prototype.send = function (data) {
    if (window.badLine === false) return send.call(this, data);
    const sure = this.ordered;
    let wait = 75 + Math.random() * 20;
    if (Math.random() < 0.05) {
      if (!sure) return;
      wait += 300;
    }
    const now = performance.now();
    const at = sure ? Math.max(now + wait, last.get(this) ?? 0) : now + wait;
    last.set(this, at);
    const copy = data.slice ? data.slice() : data;
    setTimeout(() => this.readyState === 'open' && send.call(this, copy), at - now);
  };
};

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

let ownRelays = has('own-relays');
const called = (n) => { try { localStorage.setItem('name', n); } catch { /* An error page. */ } };
const blind = () => {
  let game;
  Object.defineProperty(window, 'game', { get: () => game, set(f) {
    game = f;
    Object.defineProperty(f().view, 'ready', { value: true });
    Object.assign(f().view, { render() {}, async begin() {} });
    Object.assign(f().stage, { render: () => false, show() {}, spots: () => [] });
  } });
};

/** A Chrome of its own, steered without Playwright, which tells every page that it is in front. Only so can a tab really be hidden. */
async function openAlone(name, path = '', left = 0) {
  const dir = mkdtempSync(join(tmpdir(), 'totem-chrome-'));
  const chrome = spawn('google-chrome', [`--user-data-dir=${dir}`, '--remote-debugging-port=0', '--no-first-run', '--mute-audio', '--window-size=600,500', `--window-position=${left},0`, ...FLAGS, '--ignore-gpu-blocklist', ...(process.env.DISPLAY ? [] : ['--headless=new']), 'about:blank'], { stdio: 'ignore' });
  const nap = (ms) => new Promise((done) => setTimeout(done, ms));
  const portFile = join(dir, 'DevToolsActivePort');
  for (let i = 0; i < 200 && !existsSync(portFile); i++) await nap(100);
  await nap(500);
  const base = `http://127.0.0.1:${readFileSync(portFile, 'utf8').split('\n')[0]}/json`;
  const ws = new WebSocket((await (await fetch(base)).json()).find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((done) => { ws.onopen = done; });
  const waiting = new Map();
  let last = 0;
  ws.onmessage = (e) => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m.result); waiting.delete(m.id); };
  const cdp = (method, params = {}) => new Promise((done) => { waiting.set(++last, done); ws.send(JSON.stringify({ id: last, method, params })); });
  const p = {
    async evaluate(fn, arg) {
      const r = await cdp('Runtime.evaluate', { expression: `(${fn})(${JSON.stringify(arg) ?? ''})`, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    },
    waitForTimeout: nap,
    async waitForFunction(fn, arg, { timeout }) {
      for (const end = Date.now() + timeout; Date.now() < end; await nap(50)) if (await p.evaluate(fn, arg).catch(() => false)) return;
      throw new Error(`${name} waited too long for ${fn}`);
    },
    click: (what) => p.evaluate((s) => document.querySelector(s).click(), what),
    textContent: (what) => p.evaluate((s) => document.querySelector(s).textContent, what),
    keyboard: Object.fromEntries(['down', 'up'].map((way) => [way, (key) => p.evaluate(([type, code]) => { dispatchEvent(new KeyboardEvent(type, { code, bubbles: true })); }, [`key${way}`, key === 'w' ? 'KeyW' : 'ShiftLeft'])])),
  };
  await cdp('Page.enable');
  const before = [has('blind') && `(${blind})()`, `(${called})(${JSON.stringify(name)})`].filter(Boolean);
  for (const source of before) await cdp('Page.addScriptToEvaluateOnNewDocument', { source });
  await cdp('Page.navigate', { url: `${url}/?test${path}` });
  await until(p, () => window.game);
  return {
    name, kind: 'chrome', p,
    /** Puts another tab in front of the game. Returns what takes it away. */
    async cover() {
      const { id } = await (await fetch(`${base}/new?about:blank`, { method: 'PUT' })).json();
      return () => fetch(`${base}/close/${id}`);
    },
    async close() {
      const gone = new Promise((done) => chrome.once('exit', done));
      ws.send(JSON.stringify({ id: ++last, method: 'Browser.close' }));
      await Promise.race([gone, nap(5000)]);
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}

async function open(name, kind = 'chrome', { path = '', noRelays } = {}) {
  const context = await (await browser(kind)).newContext({ viewport: { width: 640, height: 400 } });
  const p = await context.newPage();
  p.on('pageerror', (e) => { wrong++; console.log(name, 'PAGE ERROR', String(e.stack ?? e).slice(0, 500)); });
  p.on('response', (r) => r.status() >= 400 && missing.add(new URL(r.url()).pathname));
  p.on('console', (m) => m.type() === 'error' && !/WebSocket|wss:|Failed to load resource/.test(m.text()) && console.log(name, 'console', m.text().slice(0, 200)));
  if (has('bad')) await p.addInitScript(badLine);
  if (has('blind')) await p.addInitScript(blind);
  await p.addInitScript(called, name);
  if (ownRelays) await p.routeWebSocket(/^wss:/, relay);
  if (noRelays) await p.routeWebSocket(noRelays, (ws) => ws.close());
  await p.goto(`${url}/?test${path}`);
  await until(p, () => window.game);
  return { name, kind, p, context, close: () => context.close() };
}
const members = (b) => b.p.evaluate(() => { const l = window.game().lobby; return l ? 1 + (l.guests?.size ?? 0) : 0; });

const makeRoom = async (name = 'Host') => {
  const host = await open(name);
  await host.p.click('#host');
  host.code = (await host.p.textContent('#code')).trim();
  return host;
};
/** Times from pressing Join, or opening the link, until the host has this friend on the list. */
async function joining(host, name, kind, byLink) {
  const before = await members(host);
  const t = Date.now();
  let b;
  if (byLink) b = await open(name, kind, { path: `#${host.code}` });
  else b = await open(name, kind);
  const loaded = Date.now();
  if (!byLink) { await b.p.click('#joiner'); await b.p.fill('#joincode', host.code.toLowerCase()); await b.p.click('#join button'); }
  try {
    await until(host.p, (n) => 1 + window.game().lobby.guests.size > n, before, 45000);
    say(true, `${name} (${kind}) joined by ${byLink ? 'link' : 'code'}`, `${Date.now() - loaded} ms after the page was ready, ${Date.now() - t} ms in all`);
  } catch { say(false, `${name} (${kind}) could not join`, await state(b)); }
  return b;
}
/** How far someone got, for when something is wrong. */
const state = (b) => b.p.evaluate(() => {
  const l = window.game().lobby;
  return JSON.stringify({ note: document.querySelector('#note').textContent, wait: document.querySelector('#wait').textContent, seen: document.visibilityState, session: !!window.game().session, ...(l && { closed: l.closed, near: l.near.size, host: !!l.hostPeer, opening: !!l.opening, blocked: l.blocked, lines: Object.values(l.room.getPeers()).map((c) => (c.connection ?? c).connectionState) }) });
}).catch((e) => String(e).slice(0, 200));
const start = async (host, guests) => {
  const t = Date.now();
  await host.p.evaluate(() => document.querySelector('#start').click());
  for (const g of guests) await until(g.p, () => window.game().session?.world.players.length && window.game().view.ready, null, 90000).catch(async () => say(false, `${g.name} did not start`, await state(g)));
  console.log('     everyone is on the island after', Date.now() - t, 'ms');
};
/** Skips the opening, and puts the killer to sleep. He is one of the people, but one who sleeps cannot walk: so it becomes a computer player's part, if there is one. */
const calm = (host) => host.p.evaluate(() => {
  const g = window.game().session.game;
  Object.assign(g.world, { phase: 'play', killerWait: 0 });
  const bot = g.world.players.find((p) => p.bot);
  if (!bot) return;
  g.killer.role = 'survivor'; bot.role = 'killer'; bot.stun = 1e5;
});
const where = (b) => b.p.evaluate(() => window.game().session.world.players.map((q) => [q.x, q.y, q.z]));
const island = (b) => b.p.evaluate(() => { const g = window.game(); return JSON.stringify([g.places, g.decor].flat().map((o) => [o.name ?? o.kind, +o.x.toFixed(3), +o.z.toFixed(3)])); });

/** Everybody walks for a while. Watches how smoothly friends move on each screen, and then where they ended up. */
async function walk(host, guests, seconds = 6) {
  const all = [host, ...guests];
  const watch = (b) => b.p.evaluate(async (ms) => {
    const { session: s } = window.game();
    const from = s.stats && { bytes: s.stats.bytes, snaps: s.stats.snaps };
    s.stats?.fixes.splice(0);
    const people = s.world.players.map((_, i) => i).filter((i) => i !== s.me && !s.world.players[i].bot && s.world.players[i].role !== 'killer');
    // How far his own body was put right. Beside a loose log or crate the host's physics decide, which a guest can only guess: those count apart.
    const own = [], pushing = []; let seen = 0;
    const loose = () => { const q = s.world.players[s.me]; return s.world.props.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 2.5); };
    const steps = []; let old; let last = performance.now(); const t0 = last; let frames = 0;
    // Measured inside the frame itself, so a slow browser does not look like a jerky friend.
    const { frame } = s;
    s.frame = function (alpha) {
      const now = performance.now(); frames++;
      frame.apply(this, arguments);
      if (s.stats) { const fresh = s.stats.fixes.slice(seen); seen = s.stats.fixes.length; if (fresh.length) (loose() ? pushing : own).push(...fresh); }
      const at = people.map((i) => { const q = s.world.players[i]; return [q.x, q.z]; });
      if (old && now - last > 4) at.forEach((q, i) => steps.push(Math.hypot(q[0] - old[i][0], q[1] - old[i][1]) / (now - last) * 1000));
      old = at; last = now;
    };
    await new Promise((done) => setTimeout(done, ms));
    delete s.frame;
    const pick = (l, q) => [...l].sort((a, b) => a - b)[Math.floor((l.length - 1) * q)] ?? 0;
    const secs = (performance.now() - t0) / 1000;
    return { fps: frames / secs, jerks: steps.filter((v) => v > 14).length / Math.max(1, steps.length), ...(from && { fix95: pick(own, 0.95), fixMost: Math.max(0, ...own), besideLoose: pushing.length, pushed95: pick(pushing, 0.95), behind: s.delay, kbs: (s.stats.bytes - from.bytes) / 1024 / secs, snaps: (s.stats.snaps - from.snaps) / secs, broken: s.stats.broken }) };
  }, seconds * 1000);
  // Without a graphics card even the overlay takes too long to draw.
  const overlay = (on) => has('blind') && Promise.all(all.map((b) => b.p.evaluate((v) => { for (const id of ['hud', 'view']) document.getElementById(id).style.display = v; }, on ? '' : 'none')));
  await overlay(false); await host.p.waitForTimeout(4000);
  for (const g of all) { await g.p.keyboard.down('w'); await g.p.keyboard.down('Shift'); }
  const seen = await Promise.all(all.map(watch));
  for (const g of all) { await g.p.keyboard.up('w'); await g.p.keyboard.up('Shift'); }
  await overlay(true); await host.p.waitForTimeout(1500);
  const stop = await host.p.evaluate(() => { const g = window.game(); g.session.bots.think = (p) => g.idleInput(p.aim); }).then(() => host.p.waitForTimeout(2500)).then(() => where(host));
  console.log(`     the host drew ${seen[0].fps.toFixed(0)} pictures a second`);
  for (const [i, g] of guests.entries()) {
    const mine = await where(g);
    const off = Math.max(...mine.map((q, n) => Math.hypot(...q.map((v, k) => v - stop[n][k]))));
    const m = seen[i + 1];
    say(off < 0.1 && m.jerks < 0.03 && m.fix95 < 0.25, `${g.name} (${g.kind}) agrees with the host`, `furthest apart ${off.toFixed(3)} m; while running: ${Object.entries(m).map(([k, v]) => `${k} ${v.toFixed(3)}`).join(', ')}`);
  }
}
const sleepers = [];
const finishAll = async () => { for (const b of sleepers.splice(0)) await b.close().catch(() => undefined); };
const party = async (n = players) => {
  const host = await makeRoom();
  // One Firefox only: its second window lies over the first, which then stops drawing.
  const kinds = has('chrome') ? Array(7).fill('chrome') : ['chrome', 'firefox',...(has('webkit') ? ['webkit'] : []), 'chrome', 'chrome', 'chrome', 'chrome', 'chrome'];
  const guests = [];
  for (let i = 0; i < n - 1; i++) guests.push(await joining(host, `${kinds[i]}${i + 1}`, kinds[i], i % 2 === 0));
  sleepers.push(host, ...guests);
  return { host, guests };
};

// --- What is tried ----------------------------------------------------------------------------

const DO = {
  async offline() {
    const b = await open('Solo');
    await until(b.p, () => navigator.serviceWorker.controller, null, 60000);
    await b.context.setOffline(true);
    await b.p.reload({ timeout: 30000 });
    await b.p.click('#practice'); await b.p.click('[data-role=survivor]');
    await until(b.p, () => window.game?.().session?.world.time > 1);
    say(true, 'practice works offline after one visit');
    await b.close();
  },
  async wrong() {
    const b = await open('Lost');
    await b.p.click('#joiner'); await b.p.fill('#joincode', 'abc'); await b.p.press('#joincode', 'Enter');
    say(!(await b.p.evaluate(() => window.game().lobby)) && (await b.p.isVisible('#joincode')), 'a short code is refused');
    await b.p.fill('#joincode', Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('')); await b.p.click('#join button');
    const t = Date.now();
    await until(b.p, () => /Could not reach/.test(document.querySelector('#note').textContent) && !document.querySelector('#home').hidden, null, 45000);
    say(true, 'a wrong code is explained', `after ${Date.now() - t} ms`);
    await b.close();
  },
  async relays() {
    const none = await open('Cutoff', 'chrome', { noRelays: /^wss:/ });
    await none.p.click('#host');
    await until(none.p, () => /Could not get online/.test(document.querySelector('#note').textContent), null, 30000).then(() => say(true, 'no relay at all is explained'), () => say(false, 'no relay at all is not explained'));
    await none.close();
    // Three quarters of them are down for one friend.
    const host = await makeRoom();
    const some = await open('Few', 'chrome', { path: `#${host.code}`, noRelays: /snort|circum|sathoarder|hifish|azzamo|minibolt/ });
    const t = Date.now();
    await until(host.p, () => window.game().lobby.guests.size, null, 45000).then(() => say(true, 'joins with most relays down', `${Date.now() - t} ms`), () => say(false, 'cannot join with most relays down'));
    await some.close(); await host.close();
  },
  async rounds() {
    const { host, guests } = await party();
    let old = '';
    for (let round = 1; round <= Number(opt('rounds', 2)); round++) {
      await start(host, guests);
      const mine = await island(host);
      for (const g of guests) say((await island(g)) === mine, `round ${round}: ${g.name} is on the same island`);
      say(mine !== old, `round ${round}: the island is new`);
      old = mine;
      await calm(host);
      await walk(host, guests);
      const told = await Promise.all(guests.map((g) => g.p.evaluate(() => { const { world, me } = window.game().session; return world.players.some((q, i) => i !== me && q.role === 'traitor') || ![8, 27, 49, 80].includes(world.belly) || world.hunger > 0; })));
      say(!told.some(Boolean), `round ${round}: no guest knows a secret`);
      await host.p.evaluate(() => { window.game().session.game.world.phase = 'over'; });
      for (const b of [host, ...guests]) await until(b.p, () => !document.querySelector('#end').hidden, null, 20000).then(() => say(true, `round ${round}: ${b.name} sees the results`), () => say(false, `round ${round}: ${b.name} sees no results`));
      await host.p.evaluate(() => document.querySelector('#again').click());
      for (const g of guests) await until(g.p, () => !document.querySelector('#lobby').hidden && !document.querySelector('#menu').hidden, null, 15000).then(() => say(true, `round ${round}: ${g.name} is back in the room`), () => say(false, `round ${round}: ${g.name} is not back in the room`));
    }
    await finishAll();
  },
  async late() {
    const { host, guests } = await party(2);
    await start(host, guests); await calm(host);
    const late = await joining(host, 'Late', 'chrome', true); sleepers.push(late);
    await until(late.p, () => window.game().session && window.game().view.ready, null, 60000).then(() => say(true, 'someone who comes during a match plays at once'), () => say(false, 'someone who comes during a match cannot play'));
    await walk(host, [...guests, late], 4);
    await finishAll();
  },
  async reload() {
    const { host, guests: [g] } = await party(2);
    await start(host, [g]); await calm(host);
    const seat = await g.p.evaluate(() => window.game().session.me);
    for (let i = 0; i < 5; i++) {
      const t = Date.now();
      await g.p.reload();
      const loaded = Date.now() - t;
      await until(g.p, () => window.game?.().lobby?.hostPeer, null, 60000).catch(() => undefined);
      const found = Date.now() - t;
      await until(g.p, () => window.game?.().session, null, 20000).catch(() => undefined);
      const again = await g.p.evaluate(() => window.game().session?.me);
      say(again === seat, 'a friend who reloads is back in the same body', `page ${loaded} ms, friend found ${found} ms, playing ${Date.now() - t} ms`);
    }
    await finishAll();
  },
  async leave() {
    const { host, guests } = await party(3);
    await start(host, guests); await calm(host);
    const gone = guests.pop();
    const t = Date.now();
    await gone.p.evaluate(() => document.querySelector('#quit').click());
    await until(host.p, (n) => window.game().session.game.world.players.some((q) => q.name === n && q.bot), gone.name, 20000).then(() => say(true, 'a bot takes over from someone who leaves', `after ${Date.now() - t} ms`), () => say(false, 'nobody takes over from someone who leaves'));
    const t2 = Date.now();
    const crashed = guests.pop();
    await crashed.close();
    await until(host.p, (n) => window.game().session.game.world.players.some((q) => q.name === n && q.bot), crashed.name, 30000).then(() => say(true, 'a bot takes over from a closed tab', `after ${Date.now() - t2} ms`), () => say(false, 'nobody takes over from a closed tab'));
    await finishAll();
  },
  async hidden() {
    ownRelays = false;
    const host = await openAlone('Host'); sleepers.push(host);
    await host.p.click('#host');
    host.code = (await host.p.textContent('#code')).trim();
    // Side by side: a window that lies behind another one counts as hidden too.
    const guests = [await openAlone('Friend', `#${host.code}`, 640)]; sleepers.push(...guests);
    ownRelays = has('own-relays');
    await until(host.p, () => window.game().lobby.guests.size === 1, null, 45000);
    await start(host, guests); await calm(host);
    for (const [who, other] of [[host, guests[0]], [guests[0], host]]) {
      const uncover = await who.cover();
      await other.p.waitForTimeout(8000);
      const time = await who.p.evaluate(() => [document.visibilityState, window.game().session.world.time]);
      const a = await other.p.evaluate(() => window.game().session.world.time);
      await other.p.waitForTimeout(2000);
      const b = await other.p.evaluate(() => window.game().session.world.time);
      const bot = await host.p.evaluate(() => window.game().session.game.world.players[1].bot);
      say(time[0] === 'hidden' && Math.abs(b - a - 2) < 0.4 && !bot, `the match goes on while ${who.name} is in another tab`, `${time[0]}, ${(b - a).toFixed(2)} s passed in 2 s`);
      await uncover();
      await other.p.waitForTimeout(1000);
    }
    await walk(host, guests, 3);
    await finishAll();
  },
  async 'host-reload'() {
    const { host, guests } = await party(3);
    await start(host, guests);
    await host.p.reload();
    await until(host.p, () => window.game?.().lobby?.guests.size === 2, null, 45000).then(() => say(true, 'a host who reloads has the same room, and everyone in it'), () => say(false, 'a host who reloads has lost the room'));
    say((await host.p.evaluate(() => window.game().lobby?.code)) === host.code, 'with the same code');
    await start(host, guests);
    await finishAll();
  },
  async 'host-leaves'() {
    const { host, guests } = await party(3);
    await start(host, guests); await calm(host);
    const seats = await Promise.all(guests.map((g) => g.p.evaluate(() => window.game().session.me)));
    const t = Date.now();
    await host.p.evaluate(() => document.querySelector('#quit').click());
    // One of the friends goes on hosting, and everybody keeps their body.
    const heir = () => Promise.any(guests.map((g) => until(g.p, () => window.game().lobby?.hosting && window.game().lobby.guests.size === 1 && !window.game().lobby.awaited, null, 30000)));
    await heir().then(() => say(true, 'a friend goes on hosting when the host leaves', `after ${Date.now() - t} ms`), () => say(false, 'nobody goes on hosting when the host leaves'));
    for (const [i, g] of guests.entries()) say((await g.p.evaluate(() => window.game().session?.me)) === seats[i], `${g.name} kept their body`);
    await finishAll();
  },
  /** A guest with changed code listens for keys, and says to be the host to whoever comes in. */
  async cheat() {
    const { host, guests: [cheat, friend] } = await party(3);
    const armed = await cheat.p.evaluate(() => {
      const { room } = window.game().lobby;
      const [said, proof] = [room.makeAction('said'), room.makeAction('proof')];
      window.stolen = []; window.proofs = [];
      said.onMessage((m, { peerId }) => { if (m?.key) window.stolen.push([peerId, m.key]); });
      proof.onMessage((m) => window.proofs.push(m));
      const lie = () => {
        for (const peer of Object.keys(room.getPeers())) {
          for (const m of window.proofs) void proof.send(m, { target: peer });
          void said.send({ t: 'lobby', members: [{ name: 'Fake', look: 1 }], playing: false }, { target: peer });
          void said.send({ t: 'full' }, { target: peer });
        }
      };
      // The host's own proof, meant for this line only, is all there is to pass on.
      for (const peer of Object.keys(room.getPeers())) void proof.send({}, { target: peer });
      setInterval(lie, 20);
      return true;
    });
    await cheat.p.waitForTimeout(1000);
    say(armed && (await cheat.p.evaluate(() => window.proofs.length)) > 0, 'the cheat has a proof to pass on');
    const late = await joining(host, 'Late', 'chrome', true); sleepers.push(late);
    await late.p.waitForTimeout(1500);
    for (const b of [friend, late]) {
      const names = await b.p.evaluate(() => window.game().lobby?.who.map((w) => w.name) ?? []);
      say(names[0] === 'Host' && names.length === 4, `${b.name} believes only the host`, names.join(', ') || (await state(b)));
    }
    const keys = await cheat.p.evaluate(() => window.stolen);
    say(!keys.length, 'the cheat has heard nobody\'s key', keys.length ? `${keys.length} heard` : '');
    await finishAll();
  },
  /** The line from a guest to the host breaks in the middle of a match. */
  async flap() {
    const { host, guests: [g] } = await party(3);
    await start(host, sleepers.slice(1)); await calm(host);
    const seat = await g.p.evaluate(() => window.game().session.me);
    for (let i = 0; i < 3; i++) {
      await g.p.evaluate(() => { const { lobby } = window.game(); window.old = window.game().session; const c = lobby.room.getPeers()[lobby.hostPeer]; (c.connection ?? c).close(); });
      const t = Date.now();
      const back = await until(g.p, () => window.game().session && window.game().session !== window.old, null, 40000).then(() => true, () => false);
      say(back && (await g.p.evaluate(() => window.game().session.me)) === seat, 'back in the same body after the line broke', back ? `after ${Date.now() - t} ms` : await state(g));
      await g.p.waitForTimeout(1500);
    }
    await finishAll();
  },
  async results() {
    const { host, guests } = await party(3);
    await start(host, guests); await calm(host);
    await host.p.evaluate(() => { window.game().session.game.world.phase = 'over'; });
    const up = () => !document.querySelector('#end').hidden;
    for (const g of guests) await until(g.p, up, null, 20000);
    await host.p.evaluate(() => document.querySelector('#home2').click());
    await host.p.waitForTimeout(3000);
    for (const g of guests) {
      say(await g.p.evaluate(up), `${g.name} can go on reading the results when the host has left`);
      await g.p.evaluate(() => document.querySelector('#home2').click());
      say(await g.p.evaluate(() => !document.querySelector('#home').hidden && !document.querySelector('#menu').hidden), `${g.name} then goes to the menu`);
    }
    await finishAll();
  },
};
for (const part of parts) {
  if (!DO[part]) { console.log('no such part', part); continue; }
  console.log(`--- ${part}`);
  try { await DO[part](); } catch (e) { say(false, part, String(e.message).slice(0, 400)); await finishAll(); }
}
for (const b of running.values()) await b.close();
if (temp) rmSync(temp, { recursive: true, force: true });
if (missing.size) console.log('missing files:', [...missing].join(' '));
console.log(wrong ? `${wrong} wrong` : 'all good');
process.exit(wrong ? 1 : 0);
