// node end.mjs <dist> <out> still <seconds,...> | back <pictures> | film <first> <last> ; ENV: BACK=<folder of pictures for the screen>
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); const { serve } = await import('../out/end/tools/serve.mjs');
const [, , dist, out, mode, A, B] = process.argv, BACK = process.env.BACK; mkdirSync(out, { recursive: true }); const url = await serve(dist), t0 = Date.now();
setTimeout(() => { console.log('TOO LONG'); process.exit(2); }, 175000).unref();
const say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0), 's', ...a);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
const c = await b.newContext({ viewport: { width: 1920, height: 1080 } }); await c.routeWebSocket(/^wss:/, () => {});
await c.addInitScript(() => { for (const [k, v] of Object.entries({ name: 'Sun', look: '0', taught: '9', practised: '9' })) localStorage.setItem(k, v); });
const p = await c.newPage(); p.setDefaultTimeout(90000); p.on('pageerror', (e) => console.log('PAGE ERROR', e.message)); p.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text().slice(0, 200)));
await p.goto(`${url}/?test&quality=ultra`); await p.waitForFunction(() => document.body.dataset.up); await p.evaluate(() => document.getElementById('host').click());
await p.waitForFunction(() => window.game().lobby && window.game().stage.showing === 'lobby' && window.game().stage.covers); say('room');
await p.evaluate((h) => { window.handSet = h; }, JSON.parse(process.env.HAND ?? '{}')); await p.evaluate(readFileSync('shots/scene.js', 'utf8'));
await p.waitForTimeout(3500);
const size = mode === 'back' ? [1024, 576] : mode === 'still' || mode === 'hands' ? [2560, 1440] : [1920, 1080];
await p.evaluate((SIZE) => { const s = window.game().stage; window.clock = s.zero + s.clock; s.render = () => true; s.view.fit.size = SIZE; s.view.fit.resize(); window.lit = s.exposure;
  window.draw = (dt) => new Promise((done) => requestAnimationFrame(() => { window.clock += dt; s.pace.step = 0; s.exposure = window.lit * window.set.exposure; s.skip = false; s.slow = 0; s.owed = 0; s.real(dt, window.clock); done((s.view.element ?? document.querySelector('canvas')).toDataURL('image/jpeg', 0.96)); })); }, size);
const save = (f, d) => writeFileSync(f, Buffer.from(d.split(',')[1], 'base64'));
const n3 = (i) => String(i).padStart(3, '0');
const screen = async (i) => { const f = BACK && `${BACK}/${n3(i)}.jpg`; const d = f && existsSync(f) ? 'data:image/jpeg;base64,' + readFileSync(f).toString('base64') : ''; await p.evaluate(([d, i]) => window.page(d, i), [d, i]); };
const at = (t, dt, back) => p.evaluate(([t, dt, back]) => { window.when(t, back); return window.draw(dt); }, [t, dt, back]);
if (mode === 'still') {
  const t0s = Number(A.split(',')[0]); let d; for (let i = 0; i < 26; i++) { d = await at(Math.max(0, t0s - (25 - i) / 30), 1 / 30, true); if (i === 20) await p.evaluate((d) => window.page(d), d); }
  save(`${out}/back.jpg`, d); await p.evaluate((d) => window.page(d), d);
  for (const t of A.split(',').map(Number)) { for (let i = 0; i < 30; i++) d = await at(Math.max(0, t - (29 - i) / 30), 1 / 30, false); save(`${out}/t${t}.jpg`, d); say('still', t, await p.evaluate(() => window.note())); }
}
if (mode === 'hands') { let i = 0; for (const h of JSON.parse(readFileSync(A))) { await p.evaluate((h) => Object.assign(window.set.hand, h), h); let d; for (let k = 0; k < 14; k++) d = await at(1.4 + k / 60, 1 / 60, false); save(`${out}/h${i}.jpg`, d); for (let k = 0; k < 4; k++) d = await at(1.64 + k / 60, 1 / 60, false); save(`${out}/h${i++}b.jpg`, d); say(i); } }
if (mode === 'back') { for (let i = 0; i < 24; i++) await at(0, 1 / 30, true); for (let i = 0; i < Number(A); i++) save(`${out}/${n3(i)}.jpg`, await at(i / 30, 1 / 30, true)); }
if (mode === 'film') { const [from, to] = [Number(A), Number(B)]; await screen(from >> 1); for (let i = 40; i > 0; i--) await at(Math.max(0, from / 60 - i / 60), 1 / 60, false); for (let i = from; i <= to; i++) { if (i % 2 === 0) await screen(i >> 1); save(`${out}/${n3(i)}.jpg`, await at(i / 60, 1 / 60, false)); } }
say('done'); await b.close(); process.exit(0);
