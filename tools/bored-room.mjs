/**
 * The pull in a real room: two Chromes, once with the guest as the killer and once with the host. Both note every frame where he is.
 *   ~/.local/share/totem-climb/gpu-turn node tools/bored-room.mjs --dist dir --out dir [--leave]
 * --leave: the host goes away in the middle of it.
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name) => args[args.indexOf(`--${name}`) + 1];
const out = resolve(opt('out'));
mkdirSync(out, { recursive: true });
const url = await serve(resolve(opt('dist')));
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
setTimeout(() => { console.log('time is up'); process.exit(1); }, 8 * 60000);

/** Just enough of a relay to introduce the two, as in party.mjs. */
const desks = new Map();
function relay(ws) {
  const desk = desks.get(ws.url()) ?? new Set();
  desks.set(ws.url(), desk);
  const mine = new Map();
  const put = (to, m) => setTimeout(() => { try { to.send(JSON.stringify(m)); } catch { /* Gone. */ } }, 60);
  ws.onMessage((raw) => {
    const [type, a, filter] = JSON.parse(raw);
    if (type === 'REQ' || type === 'CLOSE') { desk.delete(mine.get(a)); mine.delete(a); }
    if (type === 'REQ') { const ask = { ws, id: a, filter }; mine.set(a, ask); desk.add(ask); put(ws, ['EOSE', a]); }
    if (type !== 'EVENT') return;
    put(ws, ['OK', a.id, true, '']);
    const topic = a.tags.find((t) => t[0] === 'x')?.[1];
    for (const q of desk) if (q.filter.kinds.includes(a.kind) && q.filter['#x'].includes(topic)) put(q.ws, ['EVENT', q.id, a]);
  });
}
async function open(name, path = '') {
  const p = await (await browser.newContext({ viewport: { width: 832, height: 468 } })).newPage();
  p.on('pageerror', (e) => console.log(name, 'PAGE ERROR', String(e.stack ?? e).slice(0, 400)));
  await p.addInitScript((n) => {
    localStorage.setItem('name', n); localStorage.setItem('tricks', '9');
    // Which sounds start, by how long they are.
    window.heard = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a) { window.heard.push([performance.now(), this.buffer?.duration ?? 0, this.loop]); return start.apply(this, a); };
  }, name);
  await p.routeWebSocket(/^wss:/, relay);
  await p.goto(`${url}/?test${path}`);
  await p.waitForFunction(() => window.game);
  return p;
}
const host = await open('Host');
await host.click('#host');
const code = (await host.textContent('#code')).trim();
const guest = await open('Guest', `#${code}`);
await host.waitForFunction(() => window.game().lobby.guests.size === 1, null, { timeout: 45000 });

for (let round = 1; round <= (args.includes('--leave') ? 1 : 3); round++) {
  await host.evaluate(() => document.querySelector('#start').click());
  for (const p of [host, guest]) await p.waitForFunction(() => window.game().session?.world.players.length && window.game().view.ready && window.game().view.people.length, null, { timeout: 90000 });
  await host.waitForTimeout(1500);
  const seats = [await host.evaluate(() => window.game().session.me), await guest.evaluate(() => window.game().session.me)];
  const killer = await host.evaluate(() => { const g = window.game().session.game; Object.assign(g.world, { phase: 'play', killerWait: 0 }); return g.killer.id; });
  const who = ['host', 'guest'][seats.indexOf(killer)] ?? 'computer';
  console.log(`--- round ${round}: the killer is the ${who}`);
  // Everybody still. The killer by the boat, the other six metres off; for the last round the other stands where he comes up.
  const near = await host.evaluate(([killer, seats, round]) => {
    const { session: s, idleInput, decor, land, pier, isle } = window.game();
    const g = s.game, w = g.world, k = w.players[killer], o = w.players[seats.find((i) => i !== killer)];
    s.bots.think = (p) => idleInput(p.aim);
    const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const clean = (p, r) => land(p.x, p.z) > 0.6 && !decor.some((d) => far(d, p) < r);
    const spots = [];
    for (let a = -34; a < 0; a++) for (let b = -14; b <= 14; b++) spots.push({ x: pier.x + Math.sin(pier.yaw) * a + Math.cos(pier.yaw) * b, z: pier.z + Math.cos(pier.yaw) * a - Math.sin(pier.yaw) * b });
    const at = spots.find((p) => clean(p, 2.6) && spots.some((q) => clean(q, 1.6) && far(p, q) > 5 && far(p, q) < 7));
    const by = spots.find((q) => clean(q, 1.6) && far(at, q) > 5 && far(at, q) < 7);
    const road = isle.ROADS.flat().filter((p) => far(p, at) > 80 && clean(p, 2.4));
    const to = road.find((p) => road.some((q) => far(p, q) > 7 && far(p, q) < 10));
    const eye = road.find((q) => far(to, q) > 7 && far(to, q) < 10);
    const put = (p, v, look) => Object.assign(p, { x: v.x, z: v.z, y: land(v.x, v.z) + 0.05, vx: 0, vy: 0, vz: 0, yaw: Math.atan2(look.x - v.x, look.z - v.z), stun: 0, limp: 0, status: 'up', hiding: -1 });
    w.players.forEach((p) => { if (p !== k && p !== o) put(p, road[road.length - 1 - p.id], at); });
    put(k, at, pier);
    if (o) put(o, round > 1 ? eye : by, round > 1 ? to : at);
    window.plan = { at, to, eye, by, k: killer };
    return window.plan;
  }, [killer, seats, round]);
  for (const [p, i] of [[host, seats[0]], [guest, seats[1]]]) await p.evaluate(([i, near, round]) => {
    const { controls } = window.game();
    const from = i === near.k ? near.at : round > 1 ? near.eye : near.by, to = i === near.k ? { x: near.at.x * 2, z: near.at.z * 2 } : round > 1 ? near.to : near.at;
    controls.yaw = Math.atan2(to.x - from.x, to.z - from.z); controls.pitch = 0.05;
    window.near = near; window.log = []; window.heard = [];
    const f = () => {
      if (!window.log) return;
      const { session: s, view } = window.game();
      const k = s?.world.players[near.k];
      if (k && view.people[near.k]) { const r = view.people[near.k].root, c = view.camera.position; window.log.push([performance.now(), k.under, k.x, k.y, k.z, r.position.y, r.visible, c.x, c.y, c.z, k.bored, k.limp]); }
      requestAnimationFrame(f);
    };
    f();
  }, [i, near, round]);
  await host.waitForTimeout(1000);
  // The rules pull him by themselves, a second and a half from now; only where to is ours.
  await host.evaluate(() => { const g = window.game().session.game; g.vigil.full = 0.93; g.lonely = 0; const pull = g.ground.pull.bind(g.ground); g.ground.pull = (p, to) => { window.pulled = performance.now(); pull(p, { ...to, x: window.plan.to.x, z: window.plan.to.z, y: window.game().land(window.plan.to.x, window.plan.to.z) }); g.ground.pull = pull; }; });
  // The guest, if he is the killer, leans on W all the while; so does the host.
  const his = who === 'guest' ? guest : who === 'host' ? host : undefined;
  await host.waitForFunction(() => window.pulled, null, { timeout: 45000, polling: 30 });
  await his?.keyboard.down('w');
  const shots = async (name) => { for (const [n, p] of [['host', host], ['guest', guest]]) await p.screenshot({ path: join(out, `r${round}-${who}-${n}-${name}.jpg`), type: 'jpeg', quality: 85 }).catch(() => undefined); };
  if (args.includes('--leave')) {
    await host.waitForTimeout(700);
    await host.evaluate(() => document.querySelector('#quit').click());
    await guest.waitForFunction(() => window.game().lobby?.hosting && !window.game().lobby.awaited && window.game().session?.game, null, { timeout: 40000 }).then(() => console.log('the guest goes on hosting'), () => console.log('BAD nobody goes on hosting'));
    await guest.waitForTimeout(6000);
  } else {
    for (const name of ['a', 'b', 'c', 'd', 'e']) { await shots(name); await host.waitForTimeout(250); }
    await his?.keyboard.up('w');
    await host.waitForTimeout(5000);
  }
  for (const [n, p] of [['host', host], ['guest', guest]]) {
    if (n === 'host' && args.includes('--leave')) continue;
    const r = await p.evaluate(() => {
      const { near, log, heard } = window; window.log = undefined; window.pulled = 0;
      const far = (l, q) => Math.hypot(l[2] - q.x, l[4] - q.z);
      const i0 = log.findIndex((l) => l[1] > 0), t0 = log[i0]?.[0];
      let back = 0, leaps = [], between = 0, gap = 0;
      for (let i = i0 + 1; i < log.length; i++) {
        const [a, b] = [log[i - 1], log[i]];
        gap = Math.max(gap, b[0] - a[0]);
        if (b[1] > 0 && b[1] < a[1] - 0.001) back++;
        const d = Math.hypot(b[2] - a[2], b[4] - a[4]);
        if (d > 2) leaps.push(`${d.toFixed(0)} m at under ${b[1].toFixed(2)}, body ${b[6] ? 'shown' : 'hidden'} ${(b[5] - b[3]).toFixed(1)} m`);
        if (b[1] > 0 && b[1] < 3 && Math.min(far(b, near.at), far(b, near.to)) > 1.5) between++;
      }
      const during = log.filter((l) => l[1] > 0);
      const up = during.find((l) => l[1] >= 3);
      return { frames: during.length, longest: Math.round(gap), under: `${during[0]?.[1].toFixed(2)}..${during.at(-1)?.[1].toFixed(2)}`, back, leaps, between, upAt: up && far(up, near.to).toFixed(2), bored: Math.max(...log.map((l) => l[10])).toFixed(2), limp: Math.max(...log.map((l) => l[11])),
        camera: up && `${Math.hypot(up[7] - up[2], up[9] - up[4]).toFixed(1)} m from him, ${(up[8] - up[3]).toFixed(1)} m up`,
        sounds: heard.filter((h) => !h[2] && [2, 2.1, 3, 1.7].some((d) => Math.abs(h[1] - d) < 0.006) && h[0] > t0 - 6000).map((h) => `${((h[0] - t0) / 1000).toFixed(1)}:${h[1].toFixed(1)}`).join(' ') };
    });
    console.log(n, JSON.stringify(r));
  }
  if (args.includes('--leave')) break;
  await host.evaluate(() => { window.game().session.game.world.phase = 'over'; });
  for (const p of [host, guest]) await p.waitForFunction(() => !document.querySelector('#end').hidden, null, { timeout: 25000 });
  await host.evaluate(() => document.querySelector('#again').click());
  await guest.waitForFunction(() => !document.querySelector('#lobby').hidden && !document.querySelector('#menu').hidden, null, { timeout: 20000 });
}
await browser.close();
process.exit(0);
