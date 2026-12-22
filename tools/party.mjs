// Four people in one room, Chrome and Firefox: joining, sync, a rematch and someone leaving. Also offline play.
import { chromium, firefox } from 'playwright';
const URL_ = process.env.GAME_URL ?? 'https://hungry-totem.aflekkas.com';
const args = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--ignore-gpu-blocklist'];
const opts = { viewport: { width: 480, height: 300 } };
const browsers = [];
const open = async (type, name, path = '') => {
  const b = await type.launch({ headless: true, ...(type === chromium && { channel: 'chrome' }), args: type === chromium ? args : [] });
  browsers.push(b);
  const p = await (await b.newContext(opts)).newPage();
  p.on('pageerror', (e) => console.log(name, 'PAGE ERROR', String(e.stack ?? e).slice(0, 400)));
  p.on('console', (m) => m.type() === 'error' && console.log(name, 'error', m.text().slice(0, 200)));
  await p.goto(`${URL_}/?test${path}`);
  await p.fill('#name', name);
  return p;
};
const until = (p, fn, arg, timeout = 60000) => p.waitForFunction(fn, arg, { timeout, polling: 100 });
const offline = async () => {
  const b = await chromium.launch({ channel: 'chrome', args }); const c = await b.newContext(opts); const p = await c.newPage();
  await p.goto(URL_ + '/?test'); await p.waitForTimeout(4000); await c.setOffline(true);
  try { await p.reload({ timeout: 15000 }); await until(p, () => window.game?.().session, null, 15000);
    await p.click('#practice'); await p.click('[data-role=survivor]'); await until(p, () => window.game().session.world.phase === 'play');
    console.log('OFFLINE after one visit: works'); }
  catch (e) { console.log('OFFLINE after one visit: FAILS', e.message.slice(0, 150)); }
  await b.close();
};
await offline();
const host = await open(chromium, 'Host');
await host.click('#host');
const code = await host.textContent('#code');
const guests = [];
for (const [t, n] of [[chromium, 'Chrome'], [firefox, 'Firefox'], [chromium, 'Chrome2']]) {
  try {
    const p = await open(t, n, `#${code}`); const t0 = Date.now();
    await p.click('#join button');
    await until(host, (n) => [...document.querySelectorAll('#members li')].some((l) => l.textContent === n), n, 45000);
    console.log(n, 'joined', Date.now() - t0, 'ms'); guests.push([n, p]);
  } catch (e) { console.log(n, 'FAILED', e.message.slice(0, 200)); }
}
let lastIsland = '';
for (let round = 1; round <= 2; round++) {
  await host.click('#start');
  for (const [n, p] of guests) await until(p, () => window.game().session.world.phase === 'play' && window.game().session.me > 0).catch((e) => console.log(n, 'no start', e.message.slice(0, 100)));
  const island = (p) => p.evaluate(() => { const g = window.game(); return JSON.stringify([g.places, g.obstacles].flat().map((o) => [o.name ?? o.kind, +o.x.toFixed(3), +o.z.toFixed(3)])); });
  const mine = await island(host);
  for (const [n, p] of guests) console.log('round', round, n, 'same island as host:', (await island(p)) === mine);
  console.log('new island since last round:', mine !== lastIsland);
  lastIsland = mine;
  const freeze = () => host.evaluate(() => { const g = window.game().session.game; g.killer.x = -50; g.killer.z = 0; g.killer.stun = 90; });
  await freeze();
  for (const [, p] of guests) await p.keyboard.down('w');
  await host.waitForTimeout(3000);
  for (const [, p] of guests) await p.keyboard.up('w');
  await host.waitForTimeout(1500);
  const seen = (p) => p.evaluate(() => window.game().session.world.players.map((q) => [q.name, +q.x.toFixed(1), +q.z.toFixed(1), q.role]));
  const h = await seen(host);
  for (const [n, p] of guests) {
    const s = await seen(p), me = s.findIndex((q) => q[0] === n);
    const off = Math.hypot(s[me][1] - h[me][1], s[me][2] - h[me][2]);
    console.log('round', round, n, 'own offset', off.toFixed(2), 'sees traitor:', s.some((q, i) => i !== me && q[3] === 'traitor'));
  }
  await host.waitForTimeout(3000);
  const h2 = await seen(host);
  for (const [n, p] of guests) { const s = await seen(p), i = s.findIndex((q) => q[0] === n); console.log('  3 s later', n, Math.hypot(s[i][1] - h2[i][1], s[i][2] - h2[i][2]).toFixed(2), await p.evaluate(() => 'pending ' + window.game().session.pending.length), 'queue', await host.evaluate((i) => [...window.game().session.remotes.values()].find((r) => r.seat === i)?.queue.length, i)); }
  if (round === 2) { const [n, p] = guests.pop(); await p.context().close(); await host.waitForTimeout(12000);
    console.log(n, 'left; host sees', JSON.stringify(await host.evaluate((n) => window.game().session.world.players.filter((q) => q.name === n).map((q) => [q.status, q.bot]), n))); }
  await host.evaluate(() => { window.game().session.game.world.time = 1e6; const g = window.game().session.game; for (const q of g.world.players) if (q.role === 'survivor') { q.status = 'ghost'; q.hp = 0; } });
  for (const [n, p] of [['Host', host], ...guests]) await until(p, () => !document.querySelector('#end').hidden, null, 20000).then(() => console.log(n, 'end screen'), () => console.log(n, 'NO END SCREEN'));
  await host.click('#again');
  for (const [n, p] of guests) await until(p, () => !document.querySelector('#lobby').hidden && !document.querySelector('#menu').hidden, null, 15000).then(() => console.log(n, 'back in lobby'), () => console.log(n, 'NOT BACK IN LOBBY'));
}
for (const b of browsers) await b.close();
