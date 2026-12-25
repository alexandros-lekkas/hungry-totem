/**
 * Takes the same pictures of the game every time, on a fixed island, from a fresh build.
 *   node tools/shoot.mjs [scene,scene,...] [--out dir] [--map 7] [--phone] [--dist dir]
 * With no scenes it takes all of them. --list prints them. Six runs at a time share the graphics card, and `fps` waits for it alone.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { helpers } from './helpers.mjs';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const LOCK = '/tmp/hungry-totem-gpu';
if (!process.env.SHOOT_LOCKED && !args.includes('--list')) {
  // Timing needs the graphics card to itself.
  const alone = args.some((a) => a.split(',').includes('fps'));
  const run = (...wait) => spawnSync('flock', [...wait, process.execPath, ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, SHOOT_LOCKED: '1' } }).status ?? 1;
  // Whoever needs the card alone holds the gate while waiting, so new pictures queue behind it, but never for long.
  const gate = `${LOCK}-gate.lock`;
  while (alone) {
    const status = run('-x', gate, 'flock', '-x', '-w', '60', '-E', '75', `${LOCK}.lock`);
    if (status !== 75) process.exit(status);
    spawnSync('sleep', ['30']);
  }
  // Everything else waits in the common line, which also keeps the card cool.
  process.exit(spawnSync(join(homedir(), '.local/share/totem-climb/gpu-turn'), [process.execPath, ...process.argv.slice(1)], { stdio: 'inherit' }).status ?? 1);
}
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');


/** name: [role, what to set up, how long to let it settle, whether time then stands still] */
const SCENES = {
  // Through your own eyes, as you play it.
  'fp-camp': ['survivor', () => { const c = t.place('camp'); const p = t.world().players[0]; t.put(p, c.x + 5, c.z + 5); t.aim(-2.36); }],
  'fp-jungle': ['survivor', () => { const d = window.game().decor.filter((d) => d.kind === 'jungle')[4]; const o = t.open(d.x, d.z, 2.5); const p = t.world().players[0]; t.put(p, o.x, o.z); t.aim(Math.atan2(d.x - o.x, d.z - o.z) + 0.3); }],
  'fp-road': ['survivor', () => { const a = t.place('lighthouse') ?? t.place('dock'), c = t.place('camp'); const p = t.world().players[0]; const o = t.open((a.x + c.x) / 2, (a.z + c.z) / 2, 2.5); t.put(p, o.x, o.z); t.aim(Math.atan2(c.x - o.x, c.z - o.z)); }],
  'fp-carry': ['survivor', () => { const p = t.world().players[0]; const i = t.sim().parts[1]; const c = t.place('camp'); t.put(p, c.x + 6, c.z); t.aim(-1.57); i.holder = 0; p.carry = i.id; }],
  'fp-totem': ['survivor', () => { const p = t.world().players[0]; const i = t.sim().totem; const c = t.place('camp'); t.put(p, c.x + 6, c.z); t.aim(-1.57); i.holder = 0; p.carry = i.id; }],
  'fp-punch': ['survivor', () => { const p = t.world().players[0]; const o = t.open(0, 0, 5); t.put(p, o.x, o.z); t.aim(0); t.put(t.world().players[1], o.x, o.z + 1.5, 3.14); setTimeout(() => p.swings++, 900); }, 1010],
  'fp-chased': ['survivor', () => { const [p, ...rest] = t.world().players; const k = t.sim().killer; const o = t.open(0, 0, 5); t.put(p, o.x, o.z); t.aim(0); t.put(k, o.x + 0.3, o.z + 4.5, 3.14, { stun: 9 }); t.world().killerWait = 0; rest.filter((b) => b !== k).forEach((b, i) => t.put(b, o.x + 30 + i, o.z)); }],
  'fp-killer': ['killer', () => { const p = t.world().players[0]; const o = t.open(0, 0, 5); t.world().killerWait = 0; t.put(p, o.x, o.z); t.aim(0); t.world().players.slice(1, 3).forEach((b, i) => t.put(b, o.x - 0.8 + i * 1.6, o.z + 4 + i, 0.4 * i)); }],
  'fp-shore': ['survivor', () => { const d = t.place('dock'); const p = t.world().players[0]; t.put(p, d.x, d.z); t.aim(Math.atan2(d.x, d.z)); }],
  'fp-bloodmoon': ['survivor', () => { t.world().bloodMoon = true; const c = t.place('camp'); const p = t.world().players[0]; t.put(p, c.x + 9, c.z + 9); t.aim(-2.36); }, 4500],
  // What the red moon changes: with many a blow costs more, with the boat whole no part lies about. `-map`: the open map says it again.
  'fp-omen': ['survivor', () => { const p = t.world().players[0]; const o = t.open(0, 0, 5); t.put(p, o.x, o.z); t.aim(0); t.sim().parts[0].holder = -2; t.put(t.sim().killer, o.x + 90, o.z + 90); t.world().bloodMoon = true; }, 2600],
  'fp-omen-killer': ['killer', () => { const p = t.world().players[0]; const o = t.open(0, 0, 5); t.put(p, o.x, o.z); t.aim(0); t.world().killerWait = 0; t.world().players.forEach((q) => q !== p && t.put(q, o.x + 90, o.z + 90)); t.sim().parts[0].holder = t.sim().parts[1].holder = -2; t.world().bloodMoon = true; }, 2600],
  'fp-omen-ghost': ['survivor', () => { const p = t.world().players[0]; const o = t.open(0, 0, 5); t.put(p, o.x, o.z); t.aim(0); t.sim().parts[0].holder = -2; t.put(t.sim().killer, o.x + 90, o.z + 90); p.status = 'ghost'; setTimeout(() => { t.world().bloodMoon = true; t.sim().raiseTheDead(); }, 700); }, 3300],
  'fp-omen-map': ['survivor', () => { const p = t.world().players[0]; const o = t.open(0, 0, 5); t.put(p, o.x, o.z); t.aim(0); t.sim().parts[0].holder = -2; t.world().bloodMoon = true; const { controls } = window.game(); if (controls.touch) { const b = document.getElementById('chart'); for (const e of ['pointerdown', 'pointerup']) b.dispatchEvent(new PointerEvent(e, { bubbles: true })); } else controls.down.add('Tab'); }, 2600],
  'third-run': ['survivor', () => { const p = t.world().players[0]; const o = t.open(0, 0, 5); t.put(p, o.x, o.z); t.aim(0); window.game().controls.first = false; }],
  // What the HUD says in each state. `fp-walk`: nothing has happened for a while.
  'fp-walk': ['survivor', () => { const a = t.place('lighthouse') ?? t.place('dock'), c = t.place('camp'); const p = t.world().players[0]; const o = t.open((a.x + c.x) / 2, (a.z + c.z) / 2, 2.5); t.put(p, o.x, o.z); t.aim(Math.atan2(c.x - o.x, c.z - o.z)); t.sim().story.next.clear(); setInterval(() => t.sim().story.quiet.fill(1e9), 500); }, 14000],
  'fp-start': ['survivor', () => { const p = t.world().players[0]; t.aim(p.aim); }, 900],
  'fp-lock': ['survivor', () => { const p = t.world().players[0]; const i = t.world().items.find((o) => o.kind === 'fuel can'); t.put(p, i.x, i.z - 1.5, 0, { y: i.y }); t.aim(0, -0.3); }],
  'fp-jam': ['survivor', () => { const p = t.world().players[0]; const i = t.world().items.find((o) => o.kind === 'propeller'); t.put(p, i.x, i.z - 1.5, 0, { y: i.y }); t.aim(0, -0.3); window.game().controls.down.add('KeyE'); }, 2600],
  'fp-tip': ['survivor', () => { const p = t.world().players[0]; const i = t.sim().totem; const c = t.place('camp'); t.put(p, c.x + 6, c.z); t.aim(-1.57); i.holder = 0; p.carry = i.id; p.food = 2; t.put(t.sim().killer, c.x + 70, c.z + 40); t.sim().tipClock = 60; setTimeout(() => t.sim().events.push({ type: 'tip', to: 0, text: `The battery? Look by the ${(t.place('lighthouse') ?? t.place('dock')).name}.`, about: 'battery', place: (t.place('lighthouse') ?? t.place('dock')).name }), 3000); }, 4200],
  'fp-hurt': ['survivor', () => { const p = t.world().players[0]; const k = t.sim().killer; const o = t.open(0, 0, 5); t.put(p, o.x, o.z); t.aim(0); t.put(k, o.x - 3, o.z - 1, 1.2, { stun: 9 }); t.world().killerWait = 0; setTimeout(() => p.hp = 1, 1000); }, 1250],
  'fp-friend': ['survivor', () => { const p = t.world().players[0]; const o = t.open(0, 0, 5); t.put(p, o.x, o.z); t.aim(0); const f = t.world().players.find((q) => q.id && q.role !== 'killer'); t.put(f, o.x - 4, o.z + 12, 0, { status: 'down', bleed: 26, hp: 0 }); t.sim().events.push({ type: 'news', text: `${f.name} is down` }); }],
  'fp-help': ['survivor', () => { const p = t.world().players[0]; const o = t.open(0, 0, 5); t.put(p, o.x, o.z); t.aim(0); const f = t.world().players.find((q) => q.id && q.role !== 'killer'); t.put(f, o.x, o.z + 1.4, 0, { status: 'down', bleed: 26, hp: 0 }); window.game().controls.down.add('KeyE'); }, 2300],
  'fp-down': ['survivor', () => { const p = t.world().players[0]; const o = t.open(0, 0, 5); t.put(p, o.x, o.z, 0, { status: 'down', bleed: 24, hp: 0 }); t.aim(0); const [f, g] = t.world().players.filter((q) => q.id && q.role !== 'killer'); t.put(f, o.x - 3, o.z + 9, 3); t.put(g, o.x + 40, o.z, 3); }],
  'fp-ghost': ['survivor', () => { const p = t.world().players[0]; const o = t.open(0, 0, 5); t.put(p, o.x, o.z, 0, { status: 'ghost', hp: 0 }); t.aim(0); const [f, g] = t.world().players.filter((q) => q.id && q.role !== 'killer'); t.put(f, o.x - 3, o.z + 9, 3); t.put(g, o.x + 40, o.z, 3); }],
  'fp-hiding': ['survivor', () => { const p = t.world().players[0]; const k = t.sim().killer; const i = window.game().hides.findIndex((h) => h.kind === 'locker' || h.kind === 'bush'); const h = window.game().hides[i]; t.world().killerWait = 0; t.put(p, h.x, h.z, h.turn, { hiding: i }); t.aim(h.turn); const o = t.open(h.x + Math.sin(h.turn) * 8, h.z + Math.cos(h.turn) * 8, 2); t.put(k, o.x, o.z, 1, { stun: 9 }); }],
  'fp-sail': ['survivor', () => { const p = t.world().players[0]; const c = t.place('camp'); t.put(p, c.x + 9, c.z + 9); const b = window.game().boat; t.aim(Math.atan2(b.x - p.x, b.z - p.z)); t.sim().parts.forEach((i) => (i.holder = -2)); t.world().engine = 1; t.world().sailing = 12; }],
  'fp-wait': ['killer', () => { const p = t.world().players[0]; const c = t.place('camp'); t.put(p, c.x + 5, c.z + 5); t.aim(-2.36); t.world().killerWait = 13; t.sim().events.push({ type: 'ping', x: c.x + 60, z: c.z - 20, why: 'reveal' }); }],
  'fp-traitor': ['traitor', () => { const p = t.world().players[0]; const b = window.game().boat; const d = t.place('dock'); const l = Math.hypot(b.x - d.x, b.z - d.z); t.put(p, b.x - ((b.x - d.x) / l) * 3, b.z - ((b.z - d.z) / l) * 3, 0, { y: 1.3 }); t.aim(Math.atan2(b.x - d.x, b.z - d.z)); t.sim().parts[0].holder = -2; const f = t.world().players.find((q) => q.id && q.role !== 'killer'); f.carry = t.sim().parts[2].id; t.sim().parts[2].holder = f.id; }],
  'fp-map': ['survivor', () => { const c = t.place('camp'); const p = t.world().players[0]; t.put(p, c.x + 20, c.z + 25); t.aim(-2.36); const { controls } = window.game(); if (controls.touch) document.getElementById('chart').dispatchEvent(new PointerEvent('pointerdown')); else controls.down.add('Tab'); }],
  // Told by the island and by the totem. `story-end` is a whole match cut short, with its real epilogue.
  'fp-note': ['survivor', () => { const p = t.world().players[0]; const n = window.game().decor.filter((d) => d.kind === 'note')[0]; t.put(p, n.x + Math.sin(n.turn) * 1.8, n.z + Math.cos(n.turn) * 1.8); t.aim(n.turn + Math.PI); const s = t.sim().story; setInterval(() => { s.next.clear(); s.seen.clear(); s.quiet.fill(0); }, 2000); }, 7000],
  'fp-starving': ['survivor', () => { const p = t.world().players[0]; const i = t.sim().totem; const c = t.place('camp'); t.put(p, c.x + 6, c.z); t.aim(-1.57); i.holder = 0; p.carry = i.id; t.world().belly = 5; }, 6000],
  'fp-end': ['survivor', () => { const w = t.world(); const [p, ...rest] = w.players; const [a, b] = rest.filter((q) => q.role === 'survivor'); p.hp = 1; a.status = 'down'; a.bleed = 0.5; b.status = 'escaped'; setTimeout(() => { rest.forEach((q) => q !== a && q !== b && q.role === 'survivor' && (q.status = 'ghost')); p.status = 'escaped'; }, 2500); }, 6000],
  // From a free camera.
  survivors: ['survivor', () => { const o = t.open(0, 0, 5); const k = t.sim().killer; t.put(k, o.x + 40, o.z + 40, 0); t.world().players.filter((p) => p !== k).forEach((p, i) => t.put(p, o.x - 2.1 + i * 1.4, o.z + (i % 2) * 0.4, (i - 1.5) * -0.2)); t.look(o.x, o.z, { away: 5.2, up: 1.5, at: 0.85, fov: 42 }); }, 700, true],
  killer: ['survivor', () => { const o = t.open(0, 0, 5); const k = t.sim().killer; const [a, b] = t.world().players.filter((p) => p !== k); t.put(k, o.x + 0.8, o.z - 0.6, 0.15, { stun: 9 }); t.put(a, o.x - 1.7, o.z + 0.6, 0.5); t.put(b, o.x - 2.9, o.z, 0.4); t.look(o.x - 0.5, o.z, { away: 7, up: 1.7, at: 1.35, fov: 45 }); }, 700, true],
  // The killer at 10 m, two survivors with lamps beside it. --seed 3 is the fisherman, 2 the clown, 1 the hermit.
  ...Object.fromEntries([['near', 0.2, 4.2], ['10m-front', 0.25, 10], ['10m-side', 1.57, 10], ['10m-back', 3.0, 10]].map(([n, turn, away]) => [`killer-${n}`, ['survivor', `(() => { const o = t.open(0, 0, 5); const k = t.sim().killer; const [a, b] = t.world().players.filter((p) => p !== k); t.put(k, o.x, o.z, ${turn}); t.put(a, o.x - 2.2, o.z + 1.6, 0.9); t.put(b, o.x + 2.6, o.z + 2.2, -0.9); t.look(o.x, o.z, { away: ${away}, up: 1.7, at: 1.3, fov: 40 }); })()`, 900, true]])),
  totem: ['survivor', () => { const o = t.open(0, 0, 5); const i = t.sim().totem; Object.assign(i, { x: o.x, z: o.z, y: window.game().land(o.x, o.z), q: [0, 0.1, 0, 0.995] }); const p = t.world().players[0]; t.put(p, o.x - 1.2, o.z + 0.2, 1.4); t.look(o.x, o.z, { away: 2.6, angle: 0.3, up: 1.1, at: 0.5 }); }, 900, true],
  sea: ['survivor', () => { const d = t.place('dock'); const l = Math.hypot(d.x, d.z); const [nx, nz] = [d.x / l, d.z / l]; const s = { x: d.x + nz * 14, z: d.z - nx * 14 }; t.look(s.x + nx * 16, s.z + nz * 16, { away: 16, angle: Math.atan2(-nx, -nz) + 0.35, up: 2.4, at: 0, fov: 60 }); }],
  moon: ['survivor', () => { const c = t.place('camp'); t.look(c.x - 0.5 * 10, c.z - 0.76 * 10, { away: 26, angle: Math.atan2(0.5, 0.76), up: 2, at: 5, fov: 65 }); }],
  vista: ['survivor', () => t.look(0, 0, { away: 62, angle: 0.8, up: 24, at: 0, fov: 55 })],
};
// Every landmark from two sides, by name, so new islands keep working.
const LANDMARK = ['camp', 'lighthouse', 'dock'];
const landmark = (name, k) => ['survivor', `(() => { const p = t.place(${JSON.stringify(name)}); const o = t.world().players[0]; const a = ${k ? 2.6 : 0.5}; t.put(o, p.x + Math.sin(a) * 7, p.z + Math.cos(a) * 7, a + 3.14); t.look(p.x, p.z, { away: ${name === 'dock' ? 22 : 17}, angle: a, up: 4.5, at: 2.2, fov: 55 }); })()`, 1500];

if (args.includes('--list')) {
  console.log([...Object.keys(SCENES), 'menu', 'solo', 'loading', 'hud', 'pause', 'end', 'lobby', 'place:<name>:0|1 (any landmark; places = all)', 'fps'].join('\n'));
  process.exit(0);
}

const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
let dist = opt('dist');
let temp;
if (!dist) {
  temp = dist = mkdtempSync(join(tmpdir(), 'totem-build-'));
  const r = spawnSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { encoding: 'utf8' });
  if (r.status || !existsSync(join(dist, 'index.html'))) { console.log('BUILD FAILED', r.stdout, r.stderr); process.exit(1); }
}
const url = await serve(dist);
const phone = args.includes('--phone');
const map = opt('map', '7');
// --size 789x839: another window, named in the file.
const [width, height] = (opt('size') ?? '').split('x').map(Number);
const size = height ? { width, height } : undefined;
const given = args.filter((a, i) => !a.startsWith('--') && !['--out', '--map', '--dist', '--seed', '--size'].includes(args[i - 1])).join(',').split(',').filter(Boolean);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });

let current = '';
async function open() {
  const context = await browser.newContext(phone ? { viewport: size ?? { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: size ?? { width: 1600, height: 900 } });
  // In the middle of a match you know how to walk; only `fp-start` and `hud` show the first hints.
  if (current.startsWith('fp-') && current !== 'fp-start') await context.addInitScript(() => localStorage.setItem('learned', '["move","run","map"]'));
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 700)));
  page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 900)));
  await page.goto(`${url}/?test&map=${map}&seed=${opt('seed', '3')}`);
  await page.waitForFunction(() => window.game);
  return page;
}
const tag = size ? `-${opt('size')}` : phone ? '-phone' : '';
const save = async (page, name) => { await page.screenshot({ path: join(out, `${name.replaceAll(':', '-')}${tag}.png`) }); console.log('saved', join(out, `${name.replaceAll(':', '-')}${tag}.png`)); };
const tap = (page, sel) => (phone ? page.tap(sel) : page.click(sel));
async function start(role) {
  const page = await open();
  await page.waitForTimeout(1200);
  await tap(page, '#practice');
  await tap(page, `[data-role=${role}]`);
  return page;
}
async function playing(role) {
  const page = await start(role);
  await page.waitForFunction(() => window.game().session?.world.phase === 'reveal' && window.game().view.ready, null, { timeout: 90000 });
  await page.waitForTimeout(700);
  await page.evaluate(() => { const w = window.game().session.game.world; w.phase === 'reveal' && (w.time = 0); });
  await page.waitForFunction(() => window.game().session.world.phase === 'play', null, { timeout: 30000 });
  await page.evaluate(helpers);
  // Bots would wander through the picture.
  await page.evaluate(() => { const { session, idleInput } = window.game(); session.bots.think = (p) => idleInput(p.aim); });
  return page;
}
const pages = {};
let list = given.length ? given : [...Object.keys(SCENES), 'menu', 'solo', 'loading', 'hud', 'pause', 'end', 'lobby', 'places'];
if (list.includes('places')) list = list.flatMap((n) => (n === 'places' ? ['places'] : [n]));
for (const name of list) {
  current = name;
  try {
    if (name === 'menu' || name === 'solo' || name === 'lobby') {
      const page = await open();
      await page.waitForTimeout(2500);
      if (name === 'solo') await tap(page, '#practice');
      if (name === 'lobby') { await tap(page, '#host'); await tap(page, '#make'); }
      await page.waitForTimeout(900);
      await save(page, name);
      await page.context().close();
    } else if (name === 'loading') {
      for (const role of ['survivor', 'killer', 'traitor']) {
        const page = await start(role);
        await page.waitForTimeout(1200);
        await save(page, `loading-${role}`);
        await page.context().close();
      }
    } else if (name === 'hud' || name === 'pause' || name === 'end') {
      const page = await playing('survivor');
      await page.waitForTimeout(1200);
      if (name === 'hud') { await page.evaluate(() => { const w = t.world(); w.players[0].hp = 2; const i = t.sim().parts[0]; Object.assign(i, { x: w.players[0].x + Math.sin(window.game().controls.yaw) * 1.3, z: w.players[0].z + Math.cos(window.game().controls.yaw) * 1.3 }); }); await page.waitForTimeout(600); }
      if (name === 'pause') await page.evaluate(() => (document.getElementById('pause').hidden = false));
      if (name === 'end') { await page.evaluate(() => { t.world().players.forEach((p) => p.role !== 'killer' && (p.status = 'escaped')); t.world().phase = 'over'; }); await page.waitForTimeout(1200); }
      await save(page, name);
      await page.context().close();
    } else if (name === 'fps') {
      for (const role of ['survivor']) {
        const page = await playing(role);
        await page.waitForTimeout(1500);
        const r = await page.evaluate(() => new Promise((done) => {
          const at = []; let last = performance.now(); const from = last;
          const f = () => { const n = performance.now(); at.push(n - last); last = n; window.game().controls.yaw += 0.01; n - from > 6000 ? done({ frames: at.length / 6, worst: Math.max(...at), p99: at.sort((a, b) => a - b)[Math.floor(at.length * 0.99)], ...window.game().view.stats }) : requestAnimationFrame(f); };
          requestAnimationFrame(f);
        }));
        console.log('fps', JSON.stringify(r));
        await page.context().close();
      }
    } else {
      let jobs;
      const page = (pages.survivor && SCENES[name]?.[0] !== 'killer' && !name.startsWith('fp-') && name !== 'third-run' && pages.survivor) || (await playing(SCENES[name]?.[0] ?? 'survivor'));
      if (name === 'places') jobs = (await page.evaluate(() => window.game().places.map((p) => p.name.toLowerCase()))).map((n) => [`place:${n}:0`, landmark(n, 0)]);
      else if (name.startsWith('place:')) { const [, n, k] = name.split(':'); jobs = [[name, landmark(n, Number(k))]]; }
      else if (SCENES[name]) jobs = [[name, SCENES[name]]];
      else { console.log('no such scene', name); continue; }
      for (const [n, [, setup, wait = 1500, still, strip]] of jobs) {
        await page.evaluate((own) => { window.game().controls.first = own; }, n.startsWith('fp-'));
        await page.evaluate(() => { window.game().studio.still = false; window.game().view.still = undefined; window.game().session.game.world.killerWait = 600; });
        await page.evaluate(typeof setup === 'string' ? setup : `(${setup})()`);
        await page.waitForTimeout(wait);
        if (still) await page.evaluate(() => t.freeze());
        await page.evaluate((free) => (document.getElementById('hud').style.opacity = free ? 0 : 1), !n.startsWith('fp-'));
        await page.waitForTimeout(strip ? 0 : 80);
        if (Array.isArray(strip)) {
          // Frames a moment apart, in two rows.
          const from = Date.now();
          const files = [];
          for (let i = 0; i < strip[0]; i++) {
            await page.waitForTimeout(Math.max(0, from + i * strip[1] - Date.now()));
            files.push(join(out, `.${n}-${i}.jpg`));
            await page.screenshot({ path: files[i], type: 'jpeg', quality: 92 });
          }
          spawnSync('montage', [...files, '-resize', '50%', '-tile', 'x2', '-geometry', '+4+4', '-background', 'black', join(out, `${n}${tag}.png`)]);
          files.forEach((f) => rmSync(f));
          console.log('saved', join(out, `${n}${tag}.png`), `(${strip[0]} frames in ${Date.now() - from} ms)`);
          continue;
        }
        await save(page, n.replaceAll(' ', '_'));
      }
      if (name.startsWith('fp-') || name === 'third-run' || SCENES[name]?.[0] === 'killer') await page.context().close();
      else pages.survivor = page;
    }
  } catch (e) {
    console.log('FAILED', name, e.message.slice(0, 500));
    // A page left open keeps drawing and slows every other run.
    await Promise.all(browser.contexts().map((c) => c.close().catch(() => {})));
    delete pages.survivor;
  }
}
await browser.close();
if (temp) rmSync(temp, { recursive: true, force: true });
process.exit(0);
