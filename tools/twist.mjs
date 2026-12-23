/**
 * Pictures and films of a twist: node tools/twist.mjs <fall|open|cake|serve|far> --out dir [--dist dir] [--film]
 * Goes through gpu-turn: ~/.local/share/totem-climb/gpu-turn node tools/twist.mjs ...
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { helpers } from './helpers.mjs';
import { serve } from './serve.mjs';

const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const args = process.argv.slice(2);
const opt = (name, or) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : or);
const film = args.includes('--film');
const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
/** name: what to set up, how many seconds, and what to press meanwhile. */
const SCENES = {
  // Standing where it comes down.
  fall: [() => { const w = t.world(), s = t.sim(); w.time = 146; s.step(); const { at } = w.twist; const p = w.players[0]; const o = t.open(at.x, at.z + 13, 2.5); t.put(p, o.x, o.z); t.away(p); w.time = w.twist.lands - 11; const tick = () => { const left = Math.max(0, w.twist.lands - t.world().time); t.aim(Math.atan2(at.x - o.x, at.z - o.z), 0.05 - Math.atan(left * 2.6 / 13) * 0.62); requestAnimationFrame(tick); }; tick(); }, 15],
  far: [() => { const w = t.world(), s = t.sim(); w.time = 146; s.step(); const { at } = w.twist; const p = w.players[0]; const o = t.open(at.x + 30, at.z + 45, 2.5); t.put(p, o.x, o.z); t.away(p); t.aim(Math.atan2(at.x - o.x, at.z - o.z), -0.2); w.time = w.twist.lands - 9; }, 10],
  open: [() => { const w = t.world(); t.down(); const { at } = w.twist; const [p, f] = [w.players[0], w.players.find((q) => q.id && q.role !== 'killer')]; t.put(p, at.x, at.z + 1.75, Math.PI); t.away(p); t.put(f, at.x - 1.75, at.z, Math.PI / 2); t.helper = f.id; t.aim(Math.PI, 0.3); window.game().controls.down.add("KeyE"); }, 9],
  cake: [() => { const w = t.world(); t.down(); w.twist.open = 1; t.away(w.players[0]); const p = w.players[0]; const c = w.items.find((i) => i.kind === 'cake'); c.holder = 0; p.carry = c.id; const { at } = w.twist; t.put(p, at.x + 5, at.z + 5); t.aim(Math.atan2(-5, -5)); }, 3],
  serve: [() => { const w = t.world(); t.down(); w.twist.open = 1; t.away(w.players[0]); const p = w.players[0]; p.hp = 1; const c = w.items.find((i) => i.kind === 'cake'); c.holder = 0; p.carry = c.id; const { totem } = t.sim(); t.put(p, totem.x, totem.z + 1.7, Math.PI, { y: totem.y }); t.aim(Math.PI, 0.35); setTimeout(() => { dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' })); }, 3500); }, 7],
  // Somebody ate all of it, and one sees where they went.
  crumbs: [() => { const w = t.world(); t.down(); w.twist.open = 1; const [p, f] = [w.players[0], w.players.find((q) => q.id && q.role !== 'killer')]; const c = w.items.find((i) => i.kind === 'cake'); c.holder = -3; w.twist.ate = f.id; w.twist.since = w.time; const { at } = w.twist; t.put(p, at.x, at.z + 4, Math.PI); t.away(p); t.put(f, at.x - 1.2, at.z + 1.6, Math.PI); t.walks = f.id; t.aim(Math.PI + 0.5, 0.25); }, 7],
  // The small boat: drifting in, pushed out by two, somebody rowing off, and what the one in it sees.
  drift: [() => { t.ashore(); const w = t.world(); const b = w.twist; w.time = b.comes - 8; const p = w.players[0]; t.beside(p, 7, -7); t.away(p); const o = t.boat(4); t.aim(Math.atan2(o.x - p.x, o.z - p.z), 0.02); }, 10, 'rowboat'],
  push: [() => { t.ashore(); const w = t.world(); const [p, f] = [w.players[0], w.players.find((q) => q.id && q.role !== 'killer')]; t.beside(p, 0.45, -2.2); t.away(p); t.beside(f, -0.45, -2.2); t.pushers = [p.id, f.id]; t.aim(w.twist.yaw, 0.2); window.game().controls.down.add('KeyE'); setTimeout(() => window.game().controls.down.delete('KeyE'), 12500); }, 14, 'rowboat'],
  left: [() => { t.ashore(); const w = t.world(); const b = w.twist; const [p, f] = [w.players[0], w.players.find((q) => q.id && q.role !== 'killer')]; b.push = 1; b.floats = w.time; t.beside(f, 1.4, -0.5); t.beside(p, -2.2, -4); t.away(p); t.beside(f, 1.4, -0.5); t.helper = f.id; const o = t.boat(4); t.aim(Math.atan2(o.x - p.x, o.z - p.z), 0.1); }, 18, 'rowboat'],
  alone: [() => { t.ashore(); const w = t.world(); const b = w.twist; const p = w.players[0]; b.push = 1; b.floats = w.time; t.beside(p, 1.4, -0.5); t.away(p); t.aim(b.yaw + Math.PI, 0.12); window.game().controls.down.add('KeyE'); }, 22, 'rowboat'],
  // The parrots: sitting, telling what they heard, and flying up.
  tell: [() => { t.flock(); const w = t.world(); const p = w.players[0]; const b = w.twist.trees[w.twist.on]; const o = t.open(b.x + 4.5, b.z + 4, 1.5); t.put(p, o.x, o.z); t.away(p); t.aim(Math.atan2(b.x - o.x, b.z - o.z), -0.3); t.sim().events.push({ type: 'sound', name: 'down', x: b.x + 15, z: b.z }); }, 12, 'parrots'],
  burst: [() => { t.flock(); const w = t.world(); const [p, f] = [w.players[0], w.players.find((q) => q.id && q.role !== 'killer')]; const b = w.twist.trees[w.twist.on]; const o = t.open(b.x + 7, b.z + 7, 1.5); t.put(p, o.x, o.z); t.away(p); const g = t.open(b.x + 3, b.z - 13, 1.5); t.put(f, g.x, g.z, 0); t.runs = f.id; t.aim(Math.atan2(b.x - o.x, b.z - o.z), -0.25); }, 10, 'parrots'],
  // The boar: asleep, woken, and what it is like to stand in front of it.
  snore: [() => { t.den(); const p = t.world().players[0]; t.near(p, 3.4, 0.5); t.away(p); }, 9, 'beast'],
  wake: [() => { t.den(); const w = t.world(); const p = w.players[0]; t.near(p, 5.5, 0.2); t.away(p); setTimeout(() => t.sim().events.push({ type: 'sound', name: 'clang', x: p.x, z: p.z }), 1500); t.noisy = [1500, 3300, 5600, 8000]; const from = performance.now(); const tick = () => { const ms = performance.now() - from; if (t.noisy.length && ms > t.noisy[0]) { t.noisy.shift(); t.sim().events.push({ type: 'sound', name: 'clang', x: p.x, z: p.z }); } const b = t.beast(); if (b && p.limp <= 0) t.aim(Math.atan2(b.x - p.x, b.z - p.z), 0.12); if (ms < 14000) requestAnimationFrame(tick); }; tick(); }, 12, 'beast'],
  side: [() => { t.den(); const w = t.world(); const p = w.players[0]; const f = w.players.find((q) => q.id && q.role !== 'killer'); t.near(p, 9, 0.5); t.away(p); t.near(f, 13, 0); t.runner = f.id; const tick = () => { const b = t.beast(); if (b) t.aim(Math.atan2(b.x - p.x, b.z - p.z), 0.08); requestAnimationFrame(tick); }; tick(); t.noise = setInterval(() => t.sim().events.push({ type: 'sound', name: 'clang', x: f.x, z: f.z }), 900); }, 12, 'beast'],
};
let dist = opt('dist');
let temp;
if (!dist) {
  temp = dist = mkdtempSync(join(tmpdir(), 'totem-twist-'));
  const r = spawnSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { encoding: 'utf8' });
  if (r.status) { console.log('BUILD FAILED', r.stdout, r.stderr); process.exit(1); }
}
const url = await serve(dist);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
const want = existsSync('../want.txt') ? readFileSync('../want.txt', 'utf8').trim().split(/\s+/) : [];
for (const name of want.length ? want : args.filter((a, i) => !a.startsWith('--') && !['--out', '--dist', '--map'].includes(args[i - 1]))) {
  const [setup, seconds, twist = 'drop'] = SCENES[name];
  const context = await browser.newContext({ viewport: { width: 1120, height: 630 } });
  await context.addInitScript(() => localStorage.setItem('learned', '["move","run","map"]'));
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 600)));
  page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 400)));
  try {
    await page.goto(`${url}/?test&twist=${twist}&map=${opt('map', '7')}&seed=3`);
    await page.waitForFunction(() => window.game);
    await page.waitForTimeout(1000);
    await page.click('#practice');
    await page.click('[data-role=survivor]');
    await page.waitForFunction(() => window.game().session?.world.phase === 'play' && window.game().view.ready, null, { timeout: 120000 });
    await page.evaluate(helpers);
    await page.evaluate(() => {
      const { session, idleInput } = window.game();
      session.bots.think = (p) => ({ ...idleInput(p.aim), use: t.helper === p.id || !!t.pushers?.includes(p.id), mx: t.walks === p.id ? -0.5 : 0, mz: t.runs === p.id ? 1 : t.walks === p.id ? -0.35 : 0, run: t.runs === p.id });
      t.world().killerWait = 600;
      t.away = (me) => t.world().players.forEach((p, i) => p !== me && t.put(p, p.role === 'killer' ? -80 : 60 + i * 3, p.role === 'killer' ? 20 : 60));
      t.boat = (s = 0) => { const b = t.world().twist; const d = b.push * b.run + s; return { x: b.at.x + Math.sin(b.yaw) * d, z: b.at.z + Math.cos(b.yaw) * d }; };
      t.beside = (p, side, along) => { const b = t.world().twist; const o = t.boat(along); t.put(p, o.x + Math.cos(b.yaw) * side, o.z - Math.sin(b.yaw) * side, b.yaw); };
      t.beast = () => { const w = t.world(); const b = w.twist; if (!b?.at) return undefined; const far = Math.hypot(b.to.x - b.at.x, b.to.z - b.at.z); const k = far > 0.01 ? Math.min(1, ((w.time - b.since) * b.speed) / far) : 1; return { x: b.at.x + (b.to.x - b.at.x) * k, z: b.at.z + (b.to.z - b.at.z) * k }; };
      t.den = () => { t.sim().step(); if (!t.beast()) throw new Error('no beast'); };
      t.flock = () => { t.sim().step(); if (!t.world().twist.trees.length) throw new Error('no trees'); };
      t.near = (p, far, turn) => { const b = t.beast(); const o = t.open(b.x + Math.sin(t.world().twist.yaw + turn) * far, b.z + Math.cos(t.world().twist.yaw + turn) * far, 1.2); t.put(p, o.x, o.z, Math.atan2(b.x - o.x, b.z - o.z)); if (p === t.world().players[0]) t.aim(p.yaw, 0.14); };
      t.ashore = () => { const w = t.world(); w.time = 262; t.sim().step(); w.time = w.twist.comes + 0.5; t.sim().step(); };
      t.down = () => { const w = t.world(); w.time = 146; t.sim().step(); w.time = w.twist.lands - 0.05; t.sim().step(); w.time += 3; };
    });
    await page.evaluate(setup);
    const from = Date.now();
    const every = film ? 100 : (seconds * 1000) / 6;
    const files = [];
    for (let i = 0; i * every < seconds * 1000; i++) {
      await page.waitForTimeout(Math.max(0, from + i * every - Date.now()));
      files.push(join(out, `${name}-${String(i).padStart(3, '0')}.jpg`));
      await page.screenshot({ path: files[i], type: 'jpeg', quality: 90 });
    }
    if (!film) {
      spawnSync('montage', [...files, '-resize', '800x', '-tile', '2x', '-geometry', '+4+4', '-background', 'black', join(out, `${name}.jpg`)]);
      files.forEach((f) => rmSync(f));
    }
    console.log(name, files.length, 'frames in', Date.now() - from, 'ms', JSON.stringify(await page.evaluate(() => ({ twist: t.world().twist, hp: t.world().players[0].hp, belly: Math.round(t.world().belly), night: (() => { const n = window.game().view.night; return n ? { parent: !!n.root.parent, top: !!n.root.parent?.parent, vis: n.root.visible, kids: n.root.children.map((c) => [c.visible, ...c.position.toArray().map(Math.round)]), spark: n.spark } : 'none'; })() }))));
    // What the night's things cost in one picture, with and without them.
    if (args.includes('--cost')) console.log(name, 'cost', JSON.stringify(await page.evaluate(async () => {
      const v = window.game().view; const r = v.renderer; const root = v.night.root;
      const frame = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      const real = root.visible; const own = v.night.update; r.info.autoReset = false;
      const count = async () => { await frame(); r.info.reset(); const n = r.info.render.frame; await frame(); return { calls: r.info.render.calls, tris: r.info.render.triangles }; };
      const on = [await count(), await count(), await count()]; v.night.update = () => { root.visible = false; }; await frame();
      const off = [await count(), await count(), await count()]; v.night.update = own; r.info.autoReset = true; root.visible = real;
      return { on, off };
    })));
  } catch (e) { console.log('FAILED', name, e.message.slice(0, 400)); }
  await context.close();
}
await browser.close();
if (temp) rmSync(temp, { recursive: true, force: true });
process.exit(0);
