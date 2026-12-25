/**
 * Leaving at bad moments and coming back, in real browsers: a host in Chrome, a friend in Chrome and one in Firefox.
 *   node tools/rejoin.mjs [guest|firefox|host|gone|night|end ...] --dist dir [--pictures dir] [--public] [--blind]
 * It prints one line for each time: who, how, at which moment, how long until they play again, and what was not as before.
 * --blind draws no picture of the island in Chrome either, for a machine whose graphics card is taken.
 * --public goes through the real relays. Otherwise the script introduces the browsers itself, 40 to 240 ms late.
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
const wanted = args.filter((a, i) => !a.startsWith('--') && !['--dist', '--pictures'].includes(args[i - 1]));
const parts = wanted.length ? wanted : ['guest', 'firefox', 'host', 'gone', 'night'];
const { chromium, firefox } = createRequire(process.env.PLAYWRIGHT_AT ?? '/usr/local/lib/node_modules/')('playwright');
const url = await serve(opt('dist'));
let wrong = 0;
const rows = [];
const nap = (ms) => new Promise((done) => setTimeout(done, ms));

/** Just enough of a Nostr relay, as in party.mjs. */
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

const browsers = {};
async function context(kind) {
  browsers[kind] ??= kind === 'firefox' ? await firefox.launch({ headless: !process.env.DISPLAY, firefoxUserPrefs: { 'webgl.force-enabled': true, 'layout.throttled_frame_rate': 60 } })
    : await chromium.launch({ ...(existsSync('/usr/bin/google-chrome') && { channel: 'chrome' }), args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
  const c = await browsers[kind].newContext({ viewport: { width: 800, height: 500 } });
  if (!args.includes('--public')) await c.routeWebSocket(/^wss:/, relay);
  return c;
}
const until = (b, fn, arg, timeout = 30000) => b.p.waitForFunction(fn, arg, { timeout, polling: 50 });
async function page(b, path = '') {
  b.p = await b.c.newPage();
  b.p.on('pageerror', (e) => { wrong++; console.log(b.name, 'PAGE ERROR', String(e.stack ?? e).slice(0, 400)); });
  b.p.on('console', (m) => ['warning', 'error'].includes(m.type()) && /match before/.test(m.text()) && console.log(b.name, m.text().slice(0, 300)));
  await b.p.goto(`${url}/?test${path}`);
}
async function person(name, kind, path = '') {
  const b = { name, kind, c: await context(kind) };
  await b.c.addInitScript((n) => { try { localStorage.setItem('name', n); } catch { /* An error page. */ } }, name);
  if (kind === 'firefox' || args.includes('--blind')) await b.c.addInitScript(blind);
  await page(b, path);
  await until(b, () => document.body.dataset.up, null, 60000);
  return b;
}
const code = async (h) => (await until(h, () => window.game().lobby, null), h.p.evaluate(() => window.game().lobby.code));
async function room() {
  const host = await person('Hanna', 'chrome');
  await host.p.click('#host'); await host.p.click('#make');
  host.code = await code(host);
  const guests = [await person('Carl', 'chrome', `#${host.code}`), await person('Fiona', 'firefox', `#${host.code}`)];
  for (const g of guests) g.code = host.code;
  await until(host, () => window.game().lobby.guests.size === 2, null, 60000);
  return [host, ...guests];
}
/** Firefox draws in software here, far too slowly to play. It does everything else. From party.mjs. */
const blind = () => {
  let game;
  Object.defineProperty(window, 'game', { get: () => game, set(f) {
    game = f;
    Object.defineProperty(f().view, 'ready', { value: true });
    Object.assign(f().view, { render() {}, async begin() {} });
    Object.assign(f().stage, { render: () => false, show() {}, spots: () => [] });
  } });
};
const shown = (b) => b.kind === 'firefox' || args.includes('--blind') ? until(b, () => window.game().session, null, 60000) : until(b, () => window.game().session && window.game().view.ready && document.querySelector('#menu').hidden && document.querySelector('#card').hidden, null, 60000);
async function start(all, night = false) {
  await all[0].p.evaluate((n) => { const l = window.game().lobby; l.taught = !n; l.start(5, n); }, night);
  for (const b of all) await until(b, () => window.game().session, null, 60000);
}
const calm = (host) => host.p.evaluate(() => { const g = window.game().session.game; Object.assign(g.world, { phase: 'play', killerWait: 0 }); g.killer.stun = 1e5; g.killer.safe = 1e5; });

/** Puts somebody's body into trouble, on the host. */
const TROUBLE = {
  walking: () => undefined,
  carrying: (w, p, g) => { const i = w.items.find((o) => o.kind === 'battery'); g.physics.takeItem(i.id); i.holder = p.id; p.carry = i.id; },
  'being hit': (w, p, g) => { p.hp = 2; g.topple(p, 1.5, 4, 5, 0); },
  hiding: (w, p) => { const s = window.game().hides[0]; Object.assign(p, { hiding: 0, x: s.x, z: s.z, y: s.y }); },
  held: (w, p) => { const f = w.players.find((q) => q !== p && q.role !== 'killer'); Object.assign(p, { status: 'down', bleed: 90, hp: 0, heldBy: f.id }); f.grip = 100 + p.id; },
  down: (w, p) => Object.assign(p, { status: 'down', bleed: 90, hp: 0 }),
  'dead, a ghost': (w, p) => { p.status = 'ghost'; },
  'boat leaving': (w, p, g) => { const b = window.game().boat; for (const i of g.parts) i.holder = -2; w.engine = 1; w.sailing = 25; Object.assign(p, { x: b.x, z: b.z, y: 1.2 }); },
};
const trouble = (host, seat, what) => host.p.evaluate(([s, fn]) => { const { game } = window.game().session; const p = game.world.players[s]; if (p.role === 'killer') game.killer.stun = 0; (0, eval)(`(${fn})`)(game.world, p, game); }, [seat, String(TROUBLE[what])]);
const facts = (host, seat) => host.p.evaluate((s) => { const p = window.game().session.game.world.players[s]; return { role: p.role, status: p.status, carry: p.carry, hp: p.hp, food: p.food }; }, seat);

/** The page dies without a word. Firefox cannot be told to, so there it is only closed. */
async function kill(p) {
  const wire = await p.context().newCDPSession(p).catch(() => undefined);
  void wire?.send('Page.crash').catch(() => undefined);
  await nap(500);
  await Promise.race([p.close().catch(() => undefined), nap(3000)]);
}
const HOW = {
  reload: (b) => b.p.reload({ waitUntil: 'commit' }),
  async 'closed tab, same link'(b) { await b.p.close({ runBeforeUnload: false }); await page(b, `#${b.code}`); },
  async crash(b) { await kill(b.p); await page(b, `#${b.code}`); },
  async 'Leave, then Rejoin'(b) {
    await b.p.evaluate(() => document.querySelector('#quit').click());
    await until(b, () => !document.querySelector('#rejoin').hidden, null, 20000);
    if (opt('pictures') && !b.pictured) { b.pictured = true; await nap(1500); await b.p.screenshot({ path: join(opt('pictures'), `rejoin-button-${b.kind}.png`) }); }
    b.from = Date.now();
    await b.p.click('#rejoin');
  },
};
/** One time: into trouble, away, back. Gives the time until the match runs on their screen again, with keys that work. */
async function once(all, b, how, moment, { still } = {}) {
  const [host] = all;
  const seat = await b.p.evaluate(() => window.game().session.me);
  if (TROUBLE[moment]) await trouble(host, seat, moment);
  await nap(b === host ? 2300 : 250);
  const before = await facts(host, seat).catch(() => undefined);
  b.from = Date.now();
  let time; let drawn; let note = '';
  try {
    await HOW[how](b);
    await until(b, () => window.game?.()?.session && !window.game().lobby.awaited, null, 40000);
    time = Date.now() - b.from;
    const me = await b.p.evaluate(() => window.game().session.me);
    if (me !== seat) note += ` another body (${seat} to ${me})`;
    const after = await facts(host, seat);
    for (const k of Object.keys(before ?? {})) if (before[k] !== after[k] && !(moment === 'held' && k === 'status')) note += ` ${k} ${before[k]} to ${after[k]}`;
    if (!still) { await shown(b); drawn = Date.now() - b.from; }
    const t = await b.p.evaluate(() => window.game().session.world.time);
    await nap(1000);
    for (const o of all) {
      const now = await o.p.evaluate(() => [window.game().session?.world.time, window.game().lobby?.awaited, document.querySelector('#menu').hidden]);
      if (!still && !(now[0] > t + 0.4)) note += ` ${o.name} stands still (${now})`;
    }
  } catch (error) { note += ` FAILED ${String(error).split('\n')[0].slice(0, 160)} ${await b.p.evaluate(() => JSON.stringify([document.querySelector('#note').textContent, document.querySelector('#wait').textContent, window.game?.().lobby?.awaited])).catch(() => '')}`; }
  if (note) wrong++;
  rows.push([b === host ? 'host' : `guest (${b.kind})`, how, moment, time, drawn, note]);
  console.log(note ? 'BAD ' : 'ok  ', ...rows.at(-1));
}
const close = async (all) => { for (const b of all) await b.c.close().catch(() => undefined); };
const alive = async (host) => { await host.p.evaluate(() => { const { game } = window.game().session; for (const p of game.world.players) { if (p.role !== 'killer') Object.assign(p, { status: 'up', hp: 3, bleed: 0, hiding: -1, heldBy: -1 }); p.grip = -1; } game.world.sailing = 0; }); await calm(host); };

const DO = {
  async guest(n = 1) {
    const all = await room();
    await start(all); for (const b of all) await shown(b); await calm(all[0]);
    const list = n === 1 ? [['reload', 'carrying'], ['crash', 'being hit'], ['closed tab, same link', 'hiding'], ['reload', 'held'], ['Leave, then Rejoin', 'down'], ['reload', 'boat leaving']]
      : [['reload', 'walking'], ['closed tab, same link', 'carrying'], ['reload', 'down'], ['Leave, then Rejoin', 'hiding'], ['reload', 'dead, a ghost']];
    for (const [how, moment] of list) { await alive(all[0]); await once(all, all[n], how, moment); }
    await all[0].p.evaluate(() => { window.game().session.game.world.phase = 'over'; });
    await nap(1000);
    await once(all, all[n], 'reload', 'results', { still: true });
    await close(all);
  },
  firefox: () => DO.guest(2),
  async host() {
    const all = await room();
    const [host, a, f] = all;
    await start(all);
    await once(all, a, 'reload', 'loading');
    for (const b of all) await shown(b);
    await calm(host);
    if (opt('pictures')) {
      await host.p.goto('about:blank');
      await nap(1800);
      for (const g of [a, f]) await g.p.screenshot({ path: join(opt('pictures'), `waiting-${g.kind}.png`) });
      await page(host, `#${host.code}`).catch(() => undefined);
      await until(host, () => window.game?.()?.session && !window.game().lobby.awaited, null, 40000);
      await shown(host);
    }
    for (const [how, moment] of [['reload', 'walking'], ['reload', 'carrying'], ['crash', 'being hit'], ['closed tab, same link', 'down'], ['Leave, then Rejoin', 'hiding']]) { await alive(host); await once(all, host, how, moment); }
    await close(all);
  },
  /** The host is gone for good: a friend runs the same match. Then the old host comes back as a guest. */
  async gone() {
    const all = await room();
    await start(all);
    for (const b of all) await shown(b);
    await calm(all[0]);
    await nap(5000);
    for (const how of ['crash', 'Leave']) {
      const host = (await Promise.all(all.map((b) => b.p.evaluate(() => window.game().lobby.hosting)))).indexOf(true);
      const [old, rest] = [all[host], all.filter((_, i) => i !== host)];
      const seats = new Map();
      for (const b of all) seats.set(b, await b.p.evaluate(() => window.game().session.me));
      const roles = await old.p.evaluate(() => window.game().session.game.world.players.map((p) => p.role).join());
      const from = Date.now();
      const kind = `host (${old.kind})`;
      let note = '';
      try {
        if (how === 'crash') await kill(old.p); else await old.p.evaluate(() => document.querySelector('#quit').click());
        await Promise.any(rest.map((b) => until(b, () => window.game().lobby.hosting, null, 60000)));
        await Promise.all(rest.map((b) => until(b, () => window.game().session && !window.game().lobby.awaited && (window.game().lobby.hosting ? window.game().lobby.guests.size === 1 : window.game().lobby.hostPeer), null, 60000)));
        const time = Date.now() - from;
        for (const b of rest) if (await b.p.evaluate(() => window.game().session.me) !== seats.get(b)) note += ` ${b.name} has another body`;
        const now = await Promise.all(rest.map((b) => b.p.evaluate(() => window.game().lobby.hosting ? window.game().session.game.world.players.map((p) => p.role).join() : '')));
        if (!now.includes(roles)) note += ` roles ${roles} to ${now}`;
        rows.push([kind, how, 'gone, a friend hosts', time, '', note]);
        console.log(note ? 'BAD ' : 'ok  ', ...rows.at(-1));
        await nap(2000);
        const back = Date.now();
        note = '';
        if (how === 'crash') await page(old, `#${old.code}`); else { await until(old, () => !document.querySelector('#rejoin').hidden, null, 20000); await old.p.click('#rejoin'); }
        await until(old, () => window.game?.()?.session && !window.game().lobby.awaited && !window.game().lobby.hosting, null, 40000);
        if (await old.p.evaluate(() => window.game().session.me) !== seats.get(old)) note += ' another body';
        rows.push([kind, how, 'comes back as a guest', Date.now() - back, '', note]);
        console.log(note ? 'BAD ' : 'ok  ', ...rows.at(-1));
        await nap(5000);
      } catch (error) {
        note = `FAILED ${String(error).split('\n')[0].slice(0, 160)} ${await Promise.all(all.map((b) => b.p.evaluate(() => JSON.stringify([window.game().lobby?.hosting, window.game().lobby?.awaited, window.game().lobby?.guests.size, document.querySelector('#note').textContent])).catch(() => 'dead')))}`;
        rows.push([kind, how, '', '', '', note]);
        console.log('BAD ', ...rows.at(-1));
      }
      if (note) { wrong++; break; }
    }
    await close(all);
  },
  /** The host's page dies right after the end, before it was written down, and comes back: the match goes on and nobody is left with the results. */
  async end() {
    const host = await person('Hanna', 'chrome');
    await host.p.click('#host'); await host.p.click('#make');
    host.code = await code(host);
    const friend = await person('Carl', 'chrome', `#${host.code}`);
    await until(host, () => window.game().lobby.guests.size === 1, null, 60000);
    await start([host, friend]);
    for (const b of [host, friend]) await shown(b);
    await calm(host);
    await nap(3000);
    const look = (b) => b.p.evaluate(() => ({ phase: window.game().session?.world.phase, time: Math.round(window.game().session?.world.time * 10) / 10, results: !document.querySelector('#end').hidden, hud: !document.querySelector('#hud').hidden }));
    // Just after the match was written down, so that the end is not.
    await host.p.evaluate(() => new Promise((done) => {
      const { on } = window.game().lobby;
      const keep = on.keep;
      on.keep = (pack) => {
        keep(pack);
        // The page dies before the next time.
        on.keep = () => undefined;
        window.game().session.game.world.phase = 'over';
        done();
      };
    }));
    await until(friend, () => !document.querySelector('#end').hidden, null, 5000);
    const before = await look(friend);
    if (opt('pictures')) await friend.p.screenshot({ path: join(opt('pictures'), 'end-before.png') });
    await kill(host.p);
    const from = Date.now();
    let note = '';
    await page(host, `#${host.code}`);
    try {
      await until(host, () => window.game?.()?.session && window.game().lobby.guests.size === 1, null, 40000);
      await until(friend, () => window.game().session && !window.game().lobby.awaited, null, 40000);
    } catch (error) { note = ` FAILED ${String(error).slice(0, 120)}`; }
    const time = Date.now() - from;
    await nap(9000);
    const [h, f] = [await look(host), await look(friend)];
    if (opt('pictures')) await friend.p.screenshot({ path: join(opt('pictures'), 'end-after.png') });
    console.log('friend before', JSON.stringify(before), '\nhost after', JSON.stringify(h), '\nfriend after', JSON.stringify(f));
    if (h.phase !== 'play') note += ' the match did not go on: this run proves nothing';
    else if (f.results || !f.hud || f.phase !== 'play') note += ' the friend is left with the results';
    if (note) wrong++;
    rows.push(['host', 'crash', 'right after the end', time, '', note]);
    console.log(note ? 'BAD ' : 'ok  ', ...rows.at(-1));
    await close([host, friend]);
  },
  async night() {
    const all = await room();
    await start(all, true);
    for (const b of all) await shown(b);
    await once(all, all[1], 'reload', 'tutorial');
    await once(all, all[0], 'reload', 'tutorial');
    await close(all);
  },
};
for (const part of parts) if (DO[part]) await DO[part]().catch((e) => { wrong++; console.log(part, 'FAILED', String(e).slice(0, 400)); });
console.log('\n| Who | How | When | Plays again, ms | Sees the island, ms | |\n| --- | --- | --- | --- | --- | --- |');
for (const r of rows) console.log(`| ${r.map((v) => v ?? '').join(' | ')} |`);
for (const b of Object.values(browsers)) await b.close();
process.exit(wrong ? 1 : 0);
