/**
 * Every sign on its own object, and the chained can as a film. ~/.local/share/totem-climb/gpu-turn node tools/interact.mjs <out> [--phone] [--film] [--dist dir] [names]
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { helpers } from './helpers.mjs';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const phone = args.includes('--phone');
const film = args.includes('--film');
const opt = (n) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined);
const [out, ...only] = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--dist');
mkdirSync(resolve(out), { recursive: true });
let dist = opt('dist');
const temp = dist ? undefined : (dist = mkdtempSync(join(tmpdir(), 'totem-signs-')));
if (temp) {
  const r = spawnSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { encoding: 'utf8' });
  if (r.status) { console.log('BUILD FAILED', r.stdout, r.stderr); process.exit(1); }
}
const near = (kind, more = '') => `(() => { const p = t.me(); const o = t.open(0, 0, 4); const i = t.world().items.find((i) => i.kind === '${kind}'); t.drop(i, o.x, o.z); t.put(p, o.x, o.z - 1.6); t.aim(0, 0.5); ${more} })()`;
const boat = (more, role = 'survivor', far = 4.2) => [role, `(() => { const p = t.me(); const b = window.game().boat; const d = t.place('dock'); const l = Math.hypot(b.x - d.x, b.z - d.z); t.put(p, b.x - ((b.x - d.x) / l) * ${far}, b.z - ((b.z - d.z) / l) * ${far}, 0, { y: 1.3 }); t.aim(Math.atan2(b.x - d.x, b.z - d.z), 0.15); ${more} })()`];
const pals = "const [f, g] = t.world().players.filter((q) => q.id && q.role !== 'killer'); const k = t.sim().killer;";
/** name: [role, set up, then pressed, wait] */
const SCENES = {
  coconut: ['survivor', near('coconut')],
  bandage: ['survivor', near('bandage', 'p.hp = 2;')],
  battery: ['survivor', near('battery')],
  chain: ['survivor', near('fuel can', 'i.stuck = 8;')],
  propeller: ['survivor', near('propeller', 'i.stuck = 4;')],
  propeller2: ['survivor', near('propeller', `i.stuck = 3; ${pals} t.put(f, o.x + 0.3, o.z + 1.3, 3.1); window.game().session.bots.think = (q) => ({ ...window.game().idleInput(q.aim), use: q === f });`), 'KeyE'],
  totem: ['survivor', near('totem')],
  feed: ['survivor', near('totem', 'p.food = 2;')],
  hide: ['survivor', `(() => { const p = t.me(); const h = window.game().hides.find((h) => h.kind === 'bush'); t.put(p, h.x, h.z - 1.8); t.aim(0, 0.2); })()`],
  locker: ['survivor', `(() => { const p = t.me(); const h = window.game().hides.find((h) => h.kind === 'locker') ?? window.game().hides.find((h) => h.kind === 'tent'); t.put(p, h.x + Math.sin(h.turn) * 1.9, h.z + Math.cos(h.turn) * 1.9); t.aim(h.turn + Math.PI, 0.1); })()`],
  inside: ['survivor', `(() => { const p = t.me(); const n = window.game().hides.findIndex((h) => h.kind === 'bush'); const h = window.game().hides[n]; t.put(p, h.x, h.z); p.hiding = n; })()`],
  crate: ['survivor', `(() => { const p = t.me(); const o = t.world().props.find((o) => o.kind === 'crate' && Math.abs(o.y - window.game().land(o.x, o.z)) < 1); t.put(p, o.x, o.z - 1.25); t.aim(0, 0.35); })()`],
help: ['survivor', `(() => { const p = t.me(); const o = t.open(0, 0, 4); ${pals} t.put(p, o.x, o.z); t.put(f, o.x, o.z + 1.4, 0, { status: 'down', bleed: 26, hp: 0 }); t.aim(0, 0.5); })()`, 'KeyE'],
  snared: ['survivor', `(() => { const p = t.me(); const o = t.open(0, 0, 4); t.put(p, o.x, o.z); t.aim(0, 0.2); t.every(() => (p.snared = 2), 5); })()`],
  friendsnared: ['survivor', `(() => { const p = t.me(); const o = t.open(0, 0, 4); ${pals} t.put(p, o.x, o.z); t.put(f, o.x, o.z + 1.6, 3.1); t.aim(0, 0.2); t.every(() => (f.snared = 2), 5); })()`],
  fit: boat('const i = t.sim().parts.find((i) => i.kind === "battery"); i.holder = 0; p.carry = i.id;'),
  engine: boat('t.sim().parts.forEach((i) => (i.holder = -2)); t.world().engine = 0.4;'),
  castoff: boat(`t.sim().parts.forEach((i) => (i.holder = -2)); t.world().engine = 1; t.world().sailing = 40;`),
  refusecan: ['survivor', near('fuel can'), 'tap:KeyE', 250],
  refuseboat: [...boat(''), 'tap:KeyE', 250],
  steal: boat('t.sim().parts[1].holder = -2;', 'traitor'),
  lie: ['traitor', `(() => { const p = t.me(); const o = t.open(0, 0, 5); ${pals} t.put(p, o.x, o.z); t.put(f, o.x + 0.4, o.z + 5, 3.1); t.aim(0, 0.05); })()`],
  lied: ['traitor', `(() => { const p = t.me(); const o = t.open(0, 0, 5); ${pals} t.put(p, o.x, o.z); t.put(f, o.x + 0.4, o.z + 5, 3.1); t.aim(0, 0.05); })()`, 'tap:KeyF', 1300],
  wait: ['killer', `(() => { t.world().killerWait = 11; })()`, 'KeyW', 250],
  prey: ['killer', `(() => { const p = t.me(); const o = t.open(0, 0, 5); ${pals} t.world().killerWait = 0; t.put(p, o.x, o.z); t.put(f, o.x, o.z + 2.3, 3.1); t.aim(0, 0.15); })()`],
  trick: ['killer', `(() => { const p = t.me(); const o = t.open(0, 0, 5); ${pals} t.world().killerWait = 0; t.put(p, o.x, o.z); t.put(f, o.x, o.z + 7, 3.1); t.aim(0, 0.1); })()`],
  search: ['killer', `(() => { const p = t.me(); t.world().killerWait = 0; const h = window.game().hides.find((h) => h.kind === 'bush'); t.put(p, h.x, h.z - 1.9); t.aim(0, 0.35); })()`],
  chased: ['survivor', `(() => { const p = t.me(); const o = t.open(0, 0, 5); const k = t.sim().killer; t.world().killerWait = 0; t.put(p, o.x, o.z); t.aim(0, 0.05); t.put(k, o.x + 2, o.z - 4, 0.3); t.every(() => (k.stun = 1), 50); })()`],
  boo: ['survivor', `(() => { const p = t.me(); const o = t.open(0, 0, 5); ${pals} t.world().killerWait = 0; t.put(p, o.x, o.z, 0, { status: 'ghost', hp: 1 }); t.put(k, o.x, o.z + 4, 3.1); t.every(() => (k.stun = 1), 50); t.put(f, o.x + 3, o.z + 6, 0); t.aim(0, 0); })()`],
};
const url = await serve(dist);
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
const size = phone ? { width: 390, height: 844 } : { width: 960, height: 600 };
async function playing(role) {
  const context = await browser.newContext(phone ? { viewport: size, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: size });
  await context.addInitScript(() => localStorage.setItem('learned', '["move","run","map"]'));
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 500)));
  page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 600)));
  await page.goto(`${url}/?test&map=7&seed=3`);
  await page.waitForFunction(() => window.game);
  await page.waitForTimeout(800);
  const tap = (s) => (phone ? page.tap(s) : page.click(s));
  await tap('#practice');
  await tap(`[data-role=${role}]`);
  await page.waitForFunction(() => window.game().session?.world.phase === 'reveal' && window.game().view.ready, null, { timeout: 90000 });
  await page.waitForTimeout(500);
  await page.evaluate(() => { const w = window.game().session.game.world; if (w.phase === 'reveal') w.time = 5.9; });
  await page.waitForFunction(() => window.game().session.world.phase === 'play', null, { timeout: 30000 });
  await page.evaluate(helpers);
  await page.evaluate(() => {
    const { session, idleInput } = window.game();
    session.bots.think = (p) => idleInput(p.aim);
    t.me = () => t.world().players[0];
    t.drop = (i, x, z) => t.sim().putDown(i, { x, z, y: Math.max(0, window.game().land(x, z)) });
    // Nobody else in the picture unless asked for.
    const c = t.place('camp');
    t.world().players.slice(1).forEach((p, n) => t.put(p, c.x + 60 + n, c.z + 60));
    t.world().killerWait = 600;
    const timers = [];
    t.every = (f, ms) => timers.push(setInterval(f, ms));
    // Back to an empty stage, so one page can show everything.
    t.clear = () => {
      timers.splice(0).forEach(clearInterval);
      const w = t.world();
      Object.assign(w, { killerWait: 600, engine: 0, sailing: 0, phase: 'play' });
      w.players.forEach((p, n) => t.put(p, c.x + 60 + n, c.z + 60, 0, { status: 'up', hp: 3, food: 0, carry: -1, grip: -1, heldBy: -1, stun: 0, limp: 0, snared: 0, trick: 0, hold: 0, bleed: 0 }));
      w.items.forEach((i, n) => { if (i.holder !== -3) t.drop(i, c.x + 30 + n * 2, c.z + 75); });
      const { controls, session, idleInput } = window.game();
      session.bots.think = (p) => idleInput(p.aim);
      controls.down.clear();
      document.querySelectorAll('.burst, .lie').forEach((e) => e.remove());
    };
  });
  return page;
}
const list = film && !only.length ? [] : only.length ? only : Object.keys(SCENES);
const pages = {};
for (const name of list) {
  let page;
  try {
    const [role, setup, key, wait = 700] = SCENES[name];
    page = pages[role] ??= await playing(role);
    await page.evaluate(() => t.clear());
    // What the last scene did to the boat is still being announced.
    await page.waitForTimeout(/fit|engine|castoff|boat|steal/.test(name) ? 5000 : 250);
    await page.evaluate(setup);
    await page.waitForTimeout(1000);
    if (key?.startsWith('tap:')) await page.evaluate((k) => { const c = window.game().controls; c.press(k); setTimeout(() => c.lift(k), 60); }, key.slice(4));
    else if (key) await page.evaluate((k) => window.game().controls.press(k), key);
    await page.waitForTimeout(key ? wait : 100);
    const file = join(out, `${name}${phone ? '-phone' : ''}.png`);
    await page.screenshot({ path: file });
    console.log('saved', file);
    if (!args.includes('--press')) continue;
    // What each key does here, in three frames, for people who test blind: they choose the key first, then look.
    for (const [k, code] of Object.entries({ E: 'KeyE', F: 'KeyF', click: 'Click', ...(name === 'snared' && { Space: 'Space' }), ...(name === 'crate' && { right: 'Grab' }) })) {
      await page.evaluate(() => t.clear());
      if (/engine|castoff/.test(name)) await page.waitForTimeout(5000);
      await page.evaluate(setup);
      await page.waitForTimeout(700);
      const long = /help|engine|castoff|propeller/.test(name) ? 2 : 1;
      await page.evaluate(([c, long]) => {
        const { controls } = window.game();
        if (c === 'Click' || c === 'Space') for (let n = 0; n < 6; n++) setTimeout(() => { controls.press(c); setTimeout(() => controls.lift(c), 60); }, n * 380);
        else { if (c !== 'Grab') controls.taps.add(c); controls.down.add(c); setTimeout(() => controls.down.delete(c), 2100 * long); }
      }, [code, long]);
      const files = [];
      const from = Date.now();
      for (const at of [220, 1000, 2500]) {
        await page.waitForTimeout(Math.max(0, from + at * long - Date.now()));
        files.push(join(out, `.${name}${phone ? "-phone" : ""}-${k}-${at}.jpg`));
        await page.screenshot({ path: files.at(-1), type: 'jpeg', quality: 88 });
      }
      spawnSync('montage', [...files, '-resize', phone ? '50%' : '70%', '-tile', '3x1', '-geometry', '+4+4', '-background', 'black', join(out, `${name}${phone ? '-phone' : ''}-press-${k}.jpg`)]);
      files.forEach((x) => rmSync(x));
    }
  } catch (e) { console.log('FAILED', name, e.message.slice(0, 300)); }
}
for (const page of Object.values(pages)) await page.context().close();
if (film) {
  const page = await playing('survivor');
  await page.setViewportSize({ width: 640, height: 480 });
  await page.evaluate(near('fuel can', 'i.stuck = 7; t.put(p, o.x, o.z - 5); t.aim(0, 0.12); window.can = i;'));
  await page.waitForTimeout(1500);
  // The page's clock moves a fifteenth of a second for every picture, however slow this machine is.
  await page.evaluate(() => {
    let now = performance.now();
    performance.now = () => now;
    const c = window.game().controls;
    let n = 0, blow = 99, near = false;
    window.go = () => new Promise((done) => {
      now += 1000 / 15;
      n++;
      const [p, i] = [t.me(), window.can];
      const d = Math.hypot(p.x - i.x, p.z - i.z);
      c.yaw = Math.atan2(i.x - p.x, i.z - p.z);
      if (i.holder === -1) c.pitch += (Math.min(0.62, 1.05 / Math.max(d, 0.5)) - c.pitch) * 0.2;
      near ||= d < 1.5;
      if (near) c.down.delete('KeyW');
      else if (n > 6) c.down.add('KeyW');
      if (near && i.stuck > 0 && ++blow > 6) { blow = 0; c.taps.add('Click'); }
      if (i.stuck <= 0 && window.free === undefined) window.free = n;
      if (n === window.free + 14) c.taps.add('KeyE');
      for (const a of document.getAnimations()) { a.pause(); a.currentTime = Number(a.currentTime ?? 0) + 1000 / 15; }
      requestAnimationFrame(() => requestAnimationFrame(() => done(window.free !== undefined && n > window.free + 34)));
    });
  });
  const { writeFileSync } = await import('node:fs');
  const folder = join(out, 'frames');
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder);
  const rate = 15;
  for (let i = 0; i < 170; i++) {
    const over = await page.evaluate(() => window.go());
    writeFileSync(join(folder, `${String(i).padStart(4, '0')}.jpg`), await page.screenshot({ type: 'jpeg', quality: 90 }));
    if (over) break;
  }
  console.log('state', await page.evaluate(() => [window.can.stuck, window.can.holder, window.free]));
  spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(rate), '-i', join(folder, '%04d.jpg'), '-vf', 'fps=12,scale=440:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4', join(out, 'chain.gif')], { stdio: 'inherit' });
}
await browser.close();
if (temp) rmSync(temp, { recursive: true, force: true });
process.exit(0);
