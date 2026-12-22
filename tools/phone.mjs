// Plays by touch on an emulated phone and saves screenshots.
import { chromium } from 'playwright';
const U = process.env.GAME_URL ?? 'https://hungry-totem.aflekkas.com';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const mk = async (w, h) => { const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }); const p = await c.newPage(); p.on('pageerror', (e) => console.log('PAGE ERROR', e.stack)); return [p, await c.newCDPSession(p)]; };
const [p, cdp] = await mk(844, 390);
await p.goto(U + '/?test'); await p.waitForTimeout(2000); await p.screenshot({ path: 'out/p1-menu.png' });
await p.tap('#practice'); await p.tap('[data-role=survivor]');
await p.waitForFunction(() => window.game().session.world.phase === 'play', null, { timeout: 60000 });
await p.evaluate(() => { const g = window.game().session.game; g.killer.x = -50; g.killer.z = 0; g.killer.stun = 90; });
const st = () => p.evaluate(() => { const g = window.game(); const q = g.session.world.players[0]; return { x: +q.x.toFixed(1), z: +q.z.toFixed(1), speed: +q.speed.toFixed(1), yaw: +g.controls.yaw.toFixed(2), stamina: Math.round(q.stamina), y: +q.y.toFixed(1), carry: q.carry, food: q.food, lantern: q.lantern }; });
const T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
console.log('start', await st());
await T('touchStart', [[150, 250, 1]]); await T('touchMove', [[150, 222, 1]]); await p.waitForTimeout(900); console.log('half stick', await st());
await T('touchMove', [[150, 160, 1]]); await p.waitForTimeout(900); console.log('full stick', await st());
await T('touchStart', [[150, 160, 1], [600, 200, 2]]); await T('touchMove', [[150, 160, 1], [500, 200, 2]]); await p.waitForTimeout(500); console.log('move+look', await st());
await p.screenshot({ path: 'out/p2-run.png' });
await T('touchEnd', [[150, 160, 1]]); await T('touchEnd', []); await p.waitForTimeout(700); console.log('released', await st());
console.log('part', await p.evaluate(() => {
  const g = window.game().session.game;
  const q = g.world.players[0];
  // Bots may already have taken some.
  const i = g.parts.find((x) => x.holder === -1);
  Object.assign(q, { x: i.x, z: i.z });
  return [i.kind, 'battery holder ' + g.parts.find((x) => x.kind === 'battery').holder];
}));
await p.waitForTimeout(500); console.log('prompt', await p.textContent('#prompt')); await p.screenshot({ path: 'out/p3-prompt.png' });
await p.tap('#prompt'); await p.waitForTimeout(500); console.log('after prompt tap', await st());
await p.tap('[data-key=KeyL]'); await p.waitForTimeout(300); console.log('light', await st());
await p.screenshot({ path: 'out/p4-carry.png' });
await p.tap('[data-key=KeyG]'); await p.waitForTimeout(400); console.log('drop', await st());
await p.tap('#pausebutton'); await p.waitForTimeout(300); await p.screenshot({ path: 'out/p5-pause.png' }); await p.tap('#resume');
await p.waitForTimeout(200); console.log('resumed', await p.evaluate(() => [window.game().controls.active, document.querySelector('#pause').hidden]));
const [q] = await mk(390, 844); await q.goto(U + '/?test'); await q.waitForTimeout(1500); await q.screenshot({ path: 'out/p6-portrait.png' });
await q.tap('#practice'); await q.tap('[data-role=survivor]'); await q.waitForFunction(() => window.game().session.world.phase === 'play', null, { timeout: 60000 }); await q.waitForTimeout(500); await q.screenshot({ path: 'out/p7-portrait-play.png' });
await b.close();

