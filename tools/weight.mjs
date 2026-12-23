/**
 * The totem's offer, what is owed, and the marks. ~/.local/share/totem-climb/gpu-turn node tools/weight.mjs <out> [--phone] [--film] [--dist dir] [names]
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
const face1 = (mark, role = 'survivor', more = '') => [role, `(() => { const p = t.me(); const o = t.open(0, 0, 5); ${pals} t.put(p, o.x, o.z); t.put(f, o.x + 0.3, o.z + 2.7, 3.1); t.aim(0, 0.05); const w = t.sim().weight; t.every(() => { w.glow[f.id] = ${Math.min(mark, 3)}; w.flare[f.id] = ${mark === 4 ? 9 : 0}; }, 20); ${more} })()`, undefined];
const SCENES = {
  offer: ['survivor', `(() => { const p = t.me(); const o = t.open(0, 0, 5); ${pals} t.put(p, o.x, o.z); t.put(f, o.x + 1.2, o.z + 6, 3.1); t.aim(0, 0.05); p.hp = 1; p.deal = 1; t.every(() => { p.deal = 1; p.dealTime = 6; }, 20); })()`],
  boat: ['survivor', `(() => { const p = t.me(); const o = t.open(0, 0, 5); t.put(p, o.x, o.z); t.aim(0, 0.05); t.every(() => { p.deal = 2; p.dealTime = 6; }, 20); })()`],
  tell: ['survivor', `(() => { const p = t.me(); const o = t.open(0, 0, 5); ${pals} t.put(p, o.x, o.z); t.put(f, o.x + 0.4, o.z + 7, 3.1); t.aim(0, 0.05); p.role = 'traitor'; t.every(() => { p.deal = 3; p.mark = 1; }, 20); })()`],
  // Sold a friend, and nobody near: a scream over there.
  cry: ['survivor', `(() => { const p = t.me(); const o = t.open(0, 0, 5); t.put(p, o.x, o.z); t.aim(0, 0.05); p.role = 'traitor'; const w = t.sim().weight; const w2 = t.world(); w.deed(p, 'tell', w2.players[2]); t.every(() => { p.trick = 0; for (const q of w2.players) if (q !== p && Math.hypot(q.x - p.x, q.z - p.z) < 45) t.put(q, p.x + 60 + 3 * q.id, p.z); }, 20); })()`],
  steal: ['survivor', `(() => { const p = t.me(); const o = t.open(0, 0, 5); t.put(p, o.x, o.z); t.aim(0, 0.05); p.role = 'traitor'; const w = t.sim().weight; t.sim().parts[0].holder = -2; w.acts.push({ what: 'told', by: p.id, to: 2, at: 1 }); t.every(() => { p.deal = 4; w.glow[p.id] = 2; }, 20); })()`],
  confess: ['survivor', `(() => { const p = t.me(); const o = t.open(0, 0, 5); ${pals} t.put(p, o.x, o.z); t.put(f, o.x + 0.2, o.z + 1.7, 3.1); t.aim(0, 0.05); p.role = 'traitor'; const w = t.sim().weight; w.acts.push({ what: 'told', by: p.id, to: 2, at: 1 }); t.every(() => { p.deal = 4; w.glow[p.id] = 2; }, 20); })()`],
  paid: ['survivor', `(() => { const p = t.me(); const o = t.open(0, 0, 5); t.put(p, o.x, o.z); t.aim(0, 0.05); p.role = 'traitor'; t.sim().weight.deed(p, 'tell', t.world().players[2]); })()`],
  // You and the marked friend have the same body: only theirs may be green.
  twin: face1(2, 'survivor', 't.put(p, o.x + 2.3, o.z + 2.7, 3.1); t.look(o.x + 1.3, o.z + 2.7, { away: 4, angle: 3.14, up: 1.6, at: 1, fov: 45 });'),
  mark0: face1(0), mark1: face1(1), mark2: face1(2), mark3: face1(3), flare: face1(4),
};
const url = await serve(dist);
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
const size = phone ? { width: 390, height: 844 } : { width: 960, height: 600 };
let twin;
async function playing(role) {
  const context = await browser.newContext(phone ? { viewport: size, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: size });
  // Pictures are timed by the clock below, which the film moves by hand.
  await context.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => raf(() => f(performance.now())); });
  await context.addInitScript(() => localStorage.setItem('learned', '["move","run","map"]'));
  if (twin !== undefined) await context.addInitScript((look) => localStorage.setItem('look', String(look)), twin);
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
      const m = t.sim().weight;
      m.acts.length = 0; m.glow.fill(0); m.flare.fill(0); w.players.forEach((p) => p.role === 'traitor' && (p.role = 'survivor'));
      Object.assign(w, { killerWait: 600, engine: 0, sailing: 0, phase: 'play' });
      w.players.forEach((p, n) => t.put(p, c.x + 60 + n, c.z + 60, 0, { status: 'up', hp: 3, food: 0, carry: -1, grip: -1, heldBy: -1, deal: 0, dealTime: 0, mark: 0, grace: 0, stun: 0, limp: 0, snared: 0, trick: 0, hold: 0, bleed: 0 }));
      w.items.forEach((i, n) => { if (i.holder !== -3) t.drop(i, c.x + 30 + n * 2, c.z + 75); });
      const { controls, session, idleInput } = window.game();
      session.bots.think = (p) => idleInput(p.aim);
      controls.down.clear();
      document.querySelectorAll('.burst, .lie').forEach((e) => e.remove());
    };
  });
  return page;
}
const list = film ? [] : only.length ? only : Object.keys(SCENES);
const pages = {};
for (const name of list) {
  let page;
  try {
    const [role, setup, key, wait = 700] = SCENES[name];
    if (name === 'twin') {
      const first = await playing(role);
      twin = await first.evaluate(() => t.world().players.find((q) => q.id && q.role !== 'killer').look);
      await first.context().close();
      page = await playing(role);
      console.log('looks', await page.evaluate(() => t.world().players.map((q) => q.look)));
    } else page = pages[role] ??= await playing(role);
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
/** Everybody aboard, two seconds before it leaves. `who` still owes the totem. */
const sail = (who) => `(() => { const p = t.me(); const { world } = t.sim(); const b = window.game().boat; const d = t.place('dock'); const [x, z] = [(d.x - b.x), (d.z - b.z)]; const l = Math.hypot(x, z);
      const at = (q, out, side) => t.put(q, b.x + (x / l) * out + (z / l) * side, b.z + (z / l) * out - (x / l) * side, Math.atan2(-x, -z), { y: 1.3 });
      ${pals} const more = world.players.filter((q) => q.role !== 'killer' && q !== p && q !== f); at(p, 2.6, 0.3); at(f, 1.6, -0.3); more.forEach((q, i) => at(q, 3 + i, i ? 0.5 : -0.5)); t.put(k, d.x, d.z);
      t.sim().parts.forEach((i) => (i.holder = -2)); ${who}.role = 'traitor'; t.sim().weight.acts.push({ what: 'told', by: ${who}.id, to: (${who} === p ? f : p).id, at: 1 }); world.engine = 1; world.sailing = 1.6; t.aim(Math.atan2(b.x - p.x, b.z - p.z), 0.1); })()`;
/** name: [seconds, set up, every picture (n counts them, 15 a second)] */
const FILMS = {
  offer: [13, `(() => { const p = t.me(); const o = t.open(0, 0, 5); ${pals} window.f = f; t.put(p, o.x, o.z); t.put(f, o.x + 4, o.z + 9, 3.1); p.hp = 1; p.lantern = true; t.aim(0.1, 0.05); })()`,
    `(() => { const c = window.game().controls; const p = t.me(); if (n === 6) { p.hp = 1; p.deal = 1; p.dealTime = 10; } if (n > 6 && n < 60) p.dealTime = Math.max(p.dealTime, 0.5); if (n === 75) c.taps.add('KeyF'); if (n === 100) c.down.add('KeyW'); if (n === 100) c.down.add('ShiftLeft'); })()`],
  mark: [9, `(() => { const p = t.me(); const o = t.open(0, 0, 5); ${pals} window.f = f; t.put(p, o.x, o.z); t.put(f, o.x + 0.2, o.z + 2.7, 3.1); t.aim(0, 0.05); })()`,
    `(() => { const w = t.sim().weight; w.glow[f.id] = n < 20 ? 0 : n < 50 ? 1 : n < 88 ? 2 : 3; w.flare[f.id] = n > 92 ? 3 : 0; })()`],
  told: [12, `(() => { const p = t.me(); const o = t.open(0, 0, 5); ${pals} window.f = f; t.put(p, o.x, o.z); t.put(f, o.x + 0.3, o.z + 5, 0.4); t.aim(0, 0.05); p.hp = 2; p.role = 'traitor'; t.sim().weight.glow[p.id] = 1; })()`,
    `(() => { const c = window.game().controls; const p = t.me(); if (n === 30) c.taps.add('KeyF'); if (n > 60 && n < 170) { const w = t.sim().world.killerWait; t.sim().world.killerWait = 0; const k = t.sim().killer; if (n === 80) t.put(k, f.x + 3, f.z + 9, 3.3); } })()`],
  ending: [13, sail('f'), ''],
  mine: [13, sail('p'), ''],
};
if (film) for (const name of only.length ? only : Object.keys(FILMS)) {
  const [long, setup, each] = FILMS[name];
  const page = await playing('survivor');
  await page.setViewportSize({ width: 800, height: 500 });
  await page.evaluate(() => t.clear());
  await page.evaluate(setup);
  await page.waitForTimeout(name === 'ending' ? 0 : 1200);
  // The page's clock moves a fifteenth of a second for every picture, however slow this machine is.
  await page.evaluate((each) => {
    let now = performance.now();
    performance.now = () => now;
    let n = 0;
    const step = new Function('n', each);
    window.go = () => new Promise((done) => {
      now += 1000 / 15;
      step(n++);
      for (const a of document.getAnimations()) { a.pause(); a.currentTime = Number(a.currentTime ?? 0) + 1000 / 15; }
      requestAnimationFrame(() => requestAnimationFrame(() => done()));
    });
  }, each);
  const { writeFileSync } = await import('node:fs');
  const folder = join(out, `frames-${name}`);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder);
  for (let i = 0; i < long * 15; i++) {
    await page.evaluate(() => window.go());
    writeFileSync(join(folder, `${String(i).padStart(4, '0')}.jpg`), await page.screenshot({ type: 'jpeg', quality: 90 }));
  }
  console.log(name, await page.evaluate(() => JSON.stringify([t.me().role, t.sim().world.phase, t.sim().weight.acts, t.sim().world.players.map((p) => p.status)])));
  spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '15', '-i', join(folder, '%04d.jpg'), '-vf', 'fps=10,scale=440:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4', join(out, `${name}.gif`)], { stdio: 'inherit' });
  await page.context().close();
}
await browser.close();
if (temp) rmSync(temp, { recursive: true, force: true });
process.exit(0);
