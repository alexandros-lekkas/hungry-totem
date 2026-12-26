// node title.mjs <dist> <out> still <variants.json> | move <variants.json> <name> <pictures>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); const { serve } = await import('../out/title/tools/serve.mjs');
const [, , dist, out, mode, vf, name, count] = process.argv; mkdirSync(out, { recursive: true }); const url = await serve(dist), t0 = Date.now();
setTimeout(() => { console.log('TOO LONG'); process.exit(2); }, 115000).unref();
console.log('begins', new Date().toTimeString().slice(0, 8));
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
const c = await b.newContext({ viewport: { width: 1920, height: 1080 } }); await c.routeWebSocket(/^wss:/, () => {});
await c.addInitScript(() => { for (const [k, v] of Object.entries({ name: 'Sun', look: '3', taught: '9', practised: '9' })) localStorage.setItem(k, v); });
const p = await c.newPage(); p.setDefaultTimeout(50000); p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
await p.goto(`${url}/?test&quality=ultra`); await p.waitForFunction(() => document.body.dataset.up); await p.evaluate(() => document.getElementById('host').click());
await p.waitForFunction(() => window.game().lobby && window.game().stage.showing === 'lobby' && window.game().stage.covers);
await p.evaluate(() => {
  const g = window.game(), s = g.stage, list = [3, 5, 1, 2].map((look, i) => ({ name: 'abcd'[i], look, peer: i ? `p${i}` : '', seat: -1 }));
  Object.defineProperty(g.lobby, 'who', { get: () => list, set() {} }); g.lobby.on.members = () => {}; s.setFriends(list); s.setRules({}, 0, 4);
});
const all = JSON.parse(readFileSync(vf));
await p.evaluate((v) => {
  const s = window.game().stage, V3 = s.camera.position.constructor, at = (a) => s.camp.out(...a);
  window.v = v;
  // The game's own killer of that name.
  const kind = v.killer; if (s.hunter?.key !== kind) { const H = s.hunter.constructor; s.leave(s.hunter); s.hunter = s.enter(new H(s.camp, kind, v.kill, 0, false, 0.7)); }
  s.real = s.render.bind(s); const stand = s.stand.bind(s);
  s.stand = () => { stand(); const { stone } = window.v; s.totem.root.position.set(...stone.at); s.totem.root.rotation.set(stone.tilt, stone.turn, 0, 'YXZ'); s.totem.root.scale.setScalar(stone.size); const [r, u] = window.v.moon.map((a) => a * Math.PI / 180); s.camp.out(Math.sin(r) * Math.cos(u), Math.sin(u), -Math.cos(r) * Math.cos(u), s.high).sub(s.camp.root.position).setY(Math.sin(u)); };
  s.turnAir = () => Object.assign(s.air2, window.v.air);
  s.startle = () => {}; s.rackless = true;
  s.haunt = (a, now, dt, time) => { if (!a.ready) return; a.goal = window.v.kill; a.face = 0; if (Math.hypot(a.at[0] - a.goal[0], a.at[1] - a.goal[1]) > 0.01) a.jump(window.v.kill, 0); a.shown = true; a.mood.look = (window.up ?? 1) ? s.camera.position : at([0, 0.3, 1.2]); a.update(dt, time, []); };
  s.frame = (now, sea, tall, people) => { const { from, to, fov } = window.cam ?? window.v.cam; s.move(at(from).clone(), at(to).clone(), { fov, aside: 0, up: 0 }, 1); s.shadeUnder(people); };
  const who = s.who.bind(s);
  s.who = (now) => { const l = who(now); l.forEach((a, i) => { const [x, z, emote, habit, look] = window.v.folk[i]; a.goal = [x, z]; a.speed = 6; a.face = Math.atan2(-x, (window.v.face ?? 2.2) - z); a.habit = habit || undefined; a.fixed = look ? new V3().copy(at(look)) : at([0, 0.6, 0]).clone(); a.until = 1e9; if (i === 1 && window.cheer !== undefined) { a.habit = undefined; a.mood.act = window.cheer ? 'win' : undefined; } if (a.there && emote) { a.p.emote ||= emote; a.enough = 1e9; } }); return l; };
  for (const m of s.free) s.scene.remove(m), m.removeFromParent();
  s.free = [];
}, all[0]);
const settle = (n) => p.evaluate((n) => new Promise((done) => { let i = 0; const go = () => (++i > n ? done() : requestAnimationFrame(go)); requestAnimationFrame(go); }), n);
await p.waitForTimeout(5500);
// From here only this script draws, one picture after the other.
await p.evaluate((SIZE) => { const s = window.game().stage; window.clock = s.zero + s.clock; s.render = () => true;
  s.view.fit.size = SIZE; s.view.fit.resize(); const lit = s.exposure; window.draw = (dt) => new Promise((done) => requestAnimationFrame(() => { window.clock += dt; s.pace.step = 0; s.exposure = lit * (window.v.light ?? 1); s.skip = false; s.slow = 0; s.real(dt, window.clock); done(s.view.element?.toDataURL('image/jpeg', 0.97) ?? document.querySelector('canvas').toDataURL('image/jpeg', 0.97)); })); }, mode === 'still' ? [2880, 1620] : [1920, 1080].map(x => x * Number(process.env.SIZE ?? 1)));
const save = (f, d) => writeFileSync(f, Buffer.from(d.split(',')[1], 'base64'));
if (mode === 'still') for (const v of all) {
  await p.evaluate((v) => { window.v = v; }, v); let d; for (let i = 0; i < 45; i++) d = await p.evaluate(() => window.draw(1 / 20)); save(`${out}/${v.name}.jpg`, d); console.log(v.name, ((Date.now() - t0) / 1000).toFixed(0), 's', await p.evaluate(() => { const s = window.game().stage; return [document.querySelector('canvas').width, s.hunter.ready, s.friends.map((a) => a.there).join()].join(' '); }));
}
else {
  const v = all.find((v) => v.name === name), n = Number(count), smooth = (x) => x * x * (3 - 2 * x);
  await p.evaluate((v) => { window.v = v; window.up = 0; window.cheer = 0; window.cam = v.start; }, v); await p.evaluate(() => { const s = window.game().stage; s.idle = 1e9; s.plans = []; s.friends.forEach((a) => (a.p.emote = 0)); });
  // The strong man waves until 1.6 s, as in the first take.
  for (let i = 0; i < 50; i++) await p.evaluate((i) => { const s = window.game().stage; if (i === 34) s.friends[2].act(1, window.clock - s.zero); return window.draw(1 / 20); }, i);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), k = 1 - (1 - t) ** 2, mix = (a, b) => a.map((x, j) => x + (b[j] - x) * k);
    const cam = { from: mix(v.start.from, v.cam.from), to: mix(v.start.to, v.cam.to), fov: v.start.fov + (v.cam.fov - v.start.fov) * k };
    save(`${out}/${String(i).padStart(3, '0')}.jpg`, await p.evaluate(([cam, up, cheer]) => { window.cam = cam; window.up = up; window.cheer = cheer; return window.draw(1 / 60); }, [cam, i > 96 ? 1 : 0, i > 108 ? 1 : 0]));
  }
  console.log('move', n, ((Date.now() - t0) / 1000).toFixed(0), 's');
}
await b.close(); process.exit(0);
