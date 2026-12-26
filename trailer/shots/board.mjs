import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const [tree, dist, out] = process.argv.slice(2);
const { serve } = await import(pathToFileURL(`${tree}/tools/serve.mjs`));
const { chromium } = createRequire(import.meta.url)('playwright');
mkdirSync(out, { recursive: true });
const url = await serve(dist);
let bad = 0;
const from = Date.now(), lap = (what) => console.log(`     ${((Date.now() - from) / 1000).toFixed(0)} s`, what);
const say = (ok, what, more = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', what, more); };
const desks = new Map();
function relay(ws) {
  const desk = desks.get(ws.url()) ?? { asked: new Set() }; desks.set(ws.url(), desk);
  const mine = new Map();
  const put = (to, m) => setTimeout(() => { try { to.send(JSON.stringify(m)); } catch {} }, 60);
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
const chrome = await chromium.launch({ channel: 'chrome', args: ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--mute-audio'] });
async function open(b, who, size, { path = '', name, look = 2, touch = false } = {}) {
  const c = await b.newContext({ viewport: size, hasTouch: touch, deviceScaleFactor: who === 'host' ? Number(process.env.SCALE ?? 2) : 1, ...(touch && { isMobile: true, deviceScaleFactor: 2 }) });
  const p = await c.newPage();
  p.on('requestfailed', (r) => console.log(`FAILED ${who}`, r.url().slice(-70), r.failure()?.errorText)); p.on('response', (r) => { if (r.status() >= 400) console.log(`${r.status()} ${who}`, r.url().slice(-70)); }); p.on('console', (m) => { if (who === 'guest' && ['error', 'warning'].includes(m.type())) console.log('console', m.text().slice(0, 200)); });
  p.on('pageerror', (e) => say(false, `${who}: page error`, String(e).slice(0, 300)));
  await p.routeWebSocket(/^wss:/, relay);
  if (who === 'host') await p.addInitScript(() => {
    // A clock of the film's own: once held, the page lives one picture at a time.
    const now = performance.now.bind(performance), raf = window.requestAnimationFrame.bind(window), later = window.setTimeout.bind(window), clear = window.clearTimeout.bind(window);
    let held = false, t = 0, id = 1e7; const draws = new Map(), waits = new Map(), moving = new Map();
    performance.now = () => (held ? t : now());
    window.requestAnimationFrame = (f) => { const n = ++id; draws.set(n, f); if (!held) raf((at) => { if (held) return; if (draws.delete(n)) f(at); }); return n; };
    window.cancelAnimationFrame = (n) => draws.delete(n);
    window.setTimeout = (f, ms = 0, ...a) => { if (!held || typeof f !== 'function') return later(f, ms, ...a); const n = ++id; waits.set(n, { at: t + ms, f: () => f(...a) }); return n; };
    window.clearTimeout = (n) => { if (!waits.delete(n)) clear(n); };
    window.hold = () => { t = now(); held = true; };
    const still = () => { for (const a of document.getAnimations()) { if (!moving.has(a)) { moving.set(a, t - (a.currentTime ?? 0)); a.pause(); } } };
    window.pic = (ms) => {
      still(); t += ms;
      for (const [n, w] of [...waits].sort((a, b) => a[1].at - b[1].at)) if (w.at <= t && waits.delete(n)) w.f();
      const all = [...draws.values()]; draws.clear(); for (const f of all) f(t);
      still();
      for (const [a, from] of moving) { const end = a.effect?.getComputedTiming().endTime ?? 0; if (a.playState === 'idle' || a.playState === 'finished') { moving.delete(a); continue; } const at = t - from; if (at >= end) { a.finish(); moving.delete(a); } else a.currentTime = at; }
      return new Promise((done) => raf(() => raf(done)));
    };
  });
  await p.addInitScript(([name, look, who_]) => { if (localStorage.getItem('look') !== null) return; localStorage.setItem('name', name); localStorage.setItem('look', String(look)); for (const [k, v] of [['taught', '1'], ['practised', '3'], ['learned', '9'], ['wholeShut', '2'], ['quality2', JSON.stringify({ choice: who_ })]]) localStorage.setItem(k, v); }, [name, look, who === 'host' ? (process.env.LEVEL ?? 'ultra') : 'low']);
  await p.goto(`${url}/${path}`);
  await p.waitForFunction(() => window.game && ['menu', 'lobby'].includes(document.body.dataset.stage), null, { timeout: 100000 });
  return p;
}

const T = JSON.parse(process.env.PLAN ?? '{}'), N = Number(process.env.N ?? 270), EVERY = Number(process.env.EVERY ?? 1);
const host = await open(chrome, 'host', { width: 1280, height: 720 }, { name: 'Fern', look: 0 });
await host.click('#host'); await host.waitForFunction(() => window.game().lobby); const code = await host.evaluate(() => window.game().lobby.code);
// All load at once, but come in one by one: the place at the fire goes by who came first.
const friends = await Promise.all([['Bay', 5], ['Pea', 2], ['Moss', 3], ['Mango', 1]].map(([name, look], i) => open(chrome, `friend${i}`, { width: 320, height: 240 }, { name, look }))); lap('all loaded');
for (const [i, f] of friends.entries()) { await f.evaluate((c) => { location.hash = c; }, code); await host.waitForFunction((n) => window.game().lobby.who.length === n, i + 2, { timeout: 100000 }); }
await host.waitForFunction(() => window.game().lobby.who.length === 5, null, { timeout: 100000 }); await host.waitForTimeout(3500); lap('five in the room');
await host.evaluate(() => { document.activeElement?.blur(); const c = document.createElement('div'); c.id = 'hand'; c.style.cssText = 'position:fixed;z-index:9999;left:0;top:0;pointer-events:none;filter:drop-shadow(0 2px 3px #000a)'; c.innerHTML = '<svg width="38" height="38" viewBox="0 0 24 24"><path d="M3 2l7 19 3-7.5 7.5-3z" fill="#fff6e0" stroke="#1a120c" stroke-width="1.6" stroke-linejoin="round"/></svg>'; document.body.append(c); });
await host.click('#tonight'); await host.waitForTimeout(900); await host.evaluate(() => document.activeElement?.blur());
await host.mouse.move(640, 640); await host.waitForTimeout(300); await host.screenshot({ path: `${out}/board.jpg`, type: 'jpeg', quality: 93 });
const mid = (s) => host.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width * 0.56, r.y + r.height * 0.6]; }, s);
const chaos = await mid('#house-Chaos'), start = [250, 345], rest = [560, 560];
const order = await host.evaluate(() => window.game().lobby.who.map((m) => m.name)); console.log('order', order.join());
const soft = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * k * (k * (6 * k - 15) + 10));
const way = (a, b, k, bend) => { const s = soft(k); return [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s - Math.sin(Math.PI * s) * bend]; };
const at = { toChaos: [14, 50], press: 58, go: [128, 176], start: 188, ...T };
const acts = T.acts ?? [[90, 1, 5], [97, 3, 5], [104, 2, 5], [108, 4, 5], [150, 0, 7]];
let goal = start; const presses = []; mkdirSync(`${out}/pics`, { recursive: true });
await host.evaluate(() => { window.lost = []; for (const e of ['webglcontextlost', 'webglcontextrestored']) document.addEventListener(e, (x) => window.lost.push(e + ' ' + (x.target.id || x.target.className || 'canvas') + ' ' + (x.statusMessage ?? '')), true); });
let lit = 0;
const sign = await host.evaluate(() => { const at = document.createTreeWalker(document.getElementById('code'), NodeFilter.SHOW_TEXT), found = []; while (at.nextNode()) if (at.currentNode.data.trim()) found.push(at.currentNode); const word = 'TOTEM'; if (found.length === 1) found[0].data = word; else found.forEach((n, i) => (n.data = word[i] ?? '')); return document.getElementById('code').textContent; }); console.log('sign', sign);
for (const f of friends) await f.evaluate(() => { window.requestAnimationFrame = () => 0; });
await host.evaluate(() => window.hold());
for (let i = 0; i < N; i++) {
  if (i === at.press + 24) goal = await mid('#start').catch(() => start);
  const p = i < at.go[0] ? way(rest, chaos, (i - at.toChaos[0]) / (at.toChaos[1] - at.toChaos[0]), 26) : way(chaos, goal, (i - at.go[0]) / (at.go[1] - at.go[0]), 40);
  await host.mouse.move(p[0], p[1]);
  if (i === at.press) await host.mouse.down(); if (i === at.press + 6) { await host.mouse.up(); presses.push(i); }
  if (i === at.start) { await host.mouse.down(); presses.push(i); }
  for (const [when, who, what] of acts) if (when === i) await host.evaluate(([who, what]) => window.game().stage.emote(who, what), [who, what]);
  const push = Math.max(0, 1 - Math.min(Math.abs(i - at.press), Math.abs(i - at.start), 9) / 9) * 0.14;
  await host.evaluate(([x, y, s]) => { document.getElementById('hand').style.transform = `translate(${x - 4}px, ${y - 3}px) scale(${s})`; return window.pic(1000 / 60); }, [p[0], p[1], 1 - push]);
  if (i % EVERY === 0) {
    const { length } = await host.screenshot({ path: `${out}/pics/${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 95 });
    if (i >= at.press + 23) { lit ||= length; if (length < lit * 0.75) { console.log('BLACK at', i, length, lit, JSON.stringify(await host.evaluate(() => window.lost))); lap('gave up'); await chrome.close(); process.exit(3); } }
  }
  if (i % 60 === 0) lap(`picture ${i}`);
}
console.log('sign at the end', await host.evaluate(() => document.getElementById('code').textContent)); console.log('lost', JSON.stringify(await host.evaluate(() => window.lost))); console.log('board', JSON.stringify({ chaos, goal, presses })); lap('end'); console.log(bad ? `${bad} WRONG` : 'ALL GOOD'); await chrome.close(); process.exit(0);
