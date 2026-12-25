// Plays the live game in Chrome and saves screenshots. Needs a machine with a graphics card.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const URL_ = process.env.GAME_URL ?? 'https://hungry-totem.aflekkas.com';
mkdirSync('out', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const open = async (path = '') => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 760 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 700)));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 300)));
  await page.goto(`${URL_}/?test${path}`);
  return page;
};
const shot = (page, name) => page.screenshot({ path: `out/${name}.jpg`, type: 'jpeg', quality: 82 });
const fps = (page) => page.evaluate(() => new Promise((done) => {
  let n = 0;
  const t = performance.now();
  const f = () => (n++, performance.now() - t > 3000 ? done(Math.round(n / 3)) : requestAnimationFrame(f));
  f();
}));
const until = (page, fn, arg, timeout = 60000) => page.waitForFunction(fn, arg, { timeout });

const a = await open();
await a.waitForTimeout(2500);
await shot(a, '1-menu');
await a.fill('#name', 'Alex');
await a.click('#practice');
await a.click('[data-role=survivor]');
await a.waitForTimeout(1500);
await shot(a, '2-role');
await until(a, () => window.game().session.world.phase === 'play');
await a.waitForTimeout(800);
await shot(a, '3-start');
console.log('fps', await fps(a), JSON.stringify(await a.evaluate(() => window.game().view.stats)));
await a.evaluate(() => {
  const g = window.game().session.game;
  const [p] = g.world.players;
  p.x = g.totem.x + 1.6; p.z = g.totem.z; p.food = 2;
  window.game().controls.yaw = -Math.PI / 2;
});
await a.waitForTimeout(400);
await shot(a, '4-totem');
await a.keyboard.press('e');
await a.waitForTimeout(3000);
await shot(a, '5-tip');
await a.evaluate(() => {
  const g = window.game().session.game;
  const [p] = g.world.players;
  const k = g.killer;
  p.x = 3; p.z = 6; k.x = 3; k.z = 10; k.yaw = Math.PI; k.stun = 3; g.world.killerWait = 0;
  window.game().controls.yaw = 0;
});
await a.waitForTimeout(500);
await shot(a, '6-killer');
await a.evaluate(() => {
  const g = window.game().session.game;
  const [p] = g.world.players;
  for (const i of g.parts) i.holder = -2;
  g.world.bloodMoon = true;
  g.killer.x = -50; g.killer.z = 0; g.killer.stun = 60;
  p.hp = 3; p.status = 'up';
  p.x = 0.4; p.z = window.game().session.world.players[0].z; p.z = 74;
  window.game().controls.yaw = 0;
});
await a.waitForTimeout(3500);
await shot(a, '7-dock');
await a.keyboard.down('e');
await until(a, () => window.game().session.world.sailing > 0, null, 30000).catch(() => console.log('engine did not start'));
await a.keyboard.up('e');
await until(a, () => window.game().session.world.phase === 'over', null, 30000).catch(() => console.log('boat did not leave'));
await a.waitForTimeout(700);
await shot(a, '8-end');
await a.context().close();

// Two separate browsers, one room, no server in between.
const host = await open();
await host.fill('#name', 'Host');
await host.click('#host'); await host.click('#make');
const code = await host.textContent('#code');
const guest = await open(`#${code}`);
await guest.fill('#name', 'Guest');
// With a link in the address the one big button joins.
await guest.click('#host');
const t0 = Date.now();
await until(host, () => document.querySelectorAll('#members li').length === 2, null, 45000);
console.log('joined after', Date.now() - t0, 'ms');
await shot(host, '9-lobby');
await host.click('#start');
await until(guest, () => window.game().session.world.phase === 'play' && window.game().session.world.time > 6.5);
const where = (page, id) => page.evaluate((i) => {
  const p = window.game().session.world.players[i];
  return { x: +p.x.toFixed(2), z: +p.z.toFixed(2), role: p.role, status: p.status };
}, id);
await host.waitForTimeout(18000);
console.log('before', JSON.stringify([await where(host, 1), await where(guest, 1)]));
await guest.keyboard.down('w');
await guest.waitForTimeout(1500);
await guest.keyboard.up('w');
await guest.waitForTimeout(700);
console.log('after ', JSON.stringify([await where(host, 1), await where(guest, 1)]));
console.log('guest fps', await fps(guest));
await shot(guest, '10-guest');
await host.context().close();
await until(guest, () => !document.querySelector('#menu').hidden, null, 40000).catch(() => console.log('guest never noticed the host leaving'));
console.log('note:', await guest.textContent('#note'));
await browser.close();
