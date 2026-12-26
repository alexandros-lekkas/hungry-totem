/**
 * Phone controls on emulated phones: pictures of every state, and measured checks with real touches.
 *   node tools/touch.mjs [scene,scene] [--on iphone,iphone-wide,...] [--out dir] [--dist dir]
 * --list prints scenes and phones. `check` is the measured part. One browser, closed at the end.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { helpers } from './helpers.mjs';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);

/** What is left for the page inside each browser, and the parts of it under a notch or home bar: top, right, bottom, left. */
const PHONES = {
  iphone: [390, 664, [0, 0, 0, 0], 3],
  'iphone-home': [390, 844, [47, 0, 34, 0], 3],
  'iphone-wide': [750, 342, [0, 0, 21, 0], 3],
  'iphone-home-wide': [844, 390, [0, 47, 21, 47], 3],
  android: [412, 915, [32, 0, 0, 0], 2.6],
  'android-small': [360, 612, [0, 0, 0, 0], 2],
  'android-wide': [915, 412, [0, 0, 0, 32], 2.6],
  'android-small-wide': [640, 304, [0, 0, 0, 0], 2],
  tablet: [820, 1106, [0, 0, 20, 0], 2],
  'tablet-wide': [1180, 746, [0, 0, 20, 0], 2],
};
/** name: [role, what to set up, what to do with the fingers] */
const near = `const p = t.world().players[0]; const o = t.open(0, 0, 5); t.put(p, o.x, o.z); t.aim(0); t.sim().killer.stun = 99;`;
const SCENES = {
  walk: ['survivor', `(() => { ${near} })()`, 'walk'],
  run: ['survivor', `(() => { ${near} })()`, 'run'],
  part: ['survivor', `(() => { ${near} const i = t.sim().parts[1]; Object.assign(i, { x: o.x, z: o.z + 1.5, y: window.game().land(o.x, o.z + 1.5) + 0.1 }); t.aim(0, 0.5); })()`],
  carry: ['survivor', `(() => { ${near} const i = t.sim().parts[0]; i.holder = 0; p.carry = i.id; p.food = 2; })()`],
  feed: ['survivor', `(() => { ${near} const i = t.sim().totem; i.holder = 0; p.carry = i.id; p.food = 2; })()`],
  hide: ['survivor', `(() => { const h = window.game().hides.find((h) => h.kind === 'locker' || h.kind === 'bush'); const p = t.world().players[0]; t.put(p, h.x + Math.sin(h.turn) * 1.5, h.z + Math.cos(h.turn) * 1.5); t.aim(h.turn + Math.PI); t.sim().killer.stun = 99; })()`],
  hiding: ['survivor', `(() => { const i = window.game().hides.findIndex((h) => h.kind === 'locker' || h.kind === 'bush'); const h = window.game().hides[i]; t.put(t.world().players[0], h.x, h.z, h.turn, { hiding: i }); t.aim(h.turn); t.sim().killer.stun = 99; })()`],
  help: ['survivor', `(() => { ${near} const f = t.world().players.find((q) => q.id && q.role !== 'killer'); t.put(f, o.x, o.z + 1.4, 0, { status: 'down', bleed: 30, hp: 0 }); })()`, 'press'],
  food: ['survivor', `(() => { ${near} p.food = 2; p.hp = 2; })()`],
  hit: ['survivor', `(() => { ${near} t.world().killerWait = 0; t.put(t.sim().killer, o.x, o.z + 1.5, 3.14, { stun: 99 }); })()`],
  crate: ['survivor', `(() => { const g = window.game(); const p = t.world().players[0]; const o = t.world().props.map((q) => ({ q, d: Math.abs(q.y) })).find(({ q }) => g.land(q.x, q.z) > 0.5 && Math.abs(q.y - g.land(q.x, q.z)) < 0.7).q; t.put(p, o.x, o.z - 1.1); t.aim(0, 0.3); t.sim().killer.stun = 99; })()`],
  down: ['survivor', `(() => { ${near} Object.assign(p, { status: 'down', bleed: 25, hp: 0 }); })()`],
  between: ['survivor', `(() => { const h = window.game().hides.find((h) => h.kind === 'locker' || h.kind === 'bush'); const p = t.world().players[0]; const [x, z] = [Math.sin(h.turn), Math.cos(h.turn)]; Object.assign(p, { carry: -1, grip: -1, food: 0 }); t.put(p, h.x + x * 1.5, h.z + z * 1.5); t.aim(h.turn, 0.4); const o = t.world().props[0]; Object.assign(o, { x: p.x + x * 1.1, z: p.z + z * 1.1, y: p.y + 0.5 }); t.sim().physics.put(t.world().props, t.world().items); t.sim().killer.stun = 99; })()`],
  ghost: ['survivor', `(() => { ${near} Object.assign(p, { status: 'ghost', hp: 0 }); })()`],
  killer: ['killer', `(() => { const p = t.world().players[0]; const o = t.open(0, 0, 5); t.world().killerWait = 0; t.put(p, o.x, o.z); t.aim(0); })()`, 'walk'],
  swing: ['killer', `(() => { const p = t.world().players[0]; const o = t.open(0, 0, 5); t.world().killerWait = 0; t.put(p, o.x, o.z); t.aim(0); t.put(t.world().players[1], o.x + 0.5, o.z + 2, 3, { stun: 9 }); })()`],
  cool: ['killer', `(() => { const p = t.world().players[0]; const o = t.open(0, 0, 5); t.world().killerWait = 0; t.put(p, o.x, o.z); t.aim(0); p.trick = 9; })()`, 'hit'],
  tired: ['survivor', `(() => { ${near} p.stamina = 1; p.tired = true; })()`, 'tired'],
  traitor: ['traitor', `(() => { ${near} p.food = 1; })()`],
};
if (args.includes('--list')) { console.log(['check', ...Object.keys(SCENES)].join(' '), '\n', Object.keys(PHONES).join(' ')); process.exit(0); }

// Build first, then wait for a turn on the graphics card.
const dist = opt('dist') ?? process.env.TOUCH_DIST ?? mkdtempSync(join(tmpdir(), 'totem-touch-'));
if (!process.env.SHOOT_LOCKED) {
  if (!opt('dist')) {
    const r = spawnSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { encoding: 'utf8' });
    if (r.status) { console.log('BUILD FAILED', r.stdout, r.stderr); process.exit(1); }
  }
  const r = spawnSync(join(homedir(), '.local/share/totem-climb/gpu-turn'), [process.execPath, ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, TOUCH_DIST: dist } });
  if (!opt('dist')) rmSync(dist, { recursive: true, force: true });
  process.exit(r.status ?? 1);
}

const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
const url = await serve(dist);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
// Never holds the card for long, whatever happens.
setTimeout(async () => { console.log('BAD  out of time'); await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]); process.exit(1); }, 290000);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let bad = 0;
const say = (ok, text) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', text); };

async function open(phone, role) {
  const [width, height, [top, right, bottom, left], scale] = PHONES[phone];
  const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: args.includes('--sharp') ? scale : Math.min(scale, 1.5) });
  const page = await context.newPage();
  page.on('pageerror', (e) => say(false, `page error ${e.stack?.slice(0, 500)}`));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, topMax: top, right, rightMax: right, bottom, bottomMax: bottom, left, leftMax: left } });
  await page.addInitScript(() => {
    localStorage.setItem('learned', '["move","run","map","throw","food"]');
    window.buzzes = [];
    navigator.vibrate = (t) => (window.buzzes.push(t), true);
  });
  await page.goto(`${url}/?test&map=7&seed=3`);
  await page.waitForFunction(() => window.game, null, { timeout: 60000 });
  await wait(900);
  await page.tap('#practice');
  await page.tap(`[data-role=${role}]`);
  await page.waitForFunction(() => window.game().session?.world.phase === 'reveal' && window.game().view.ready, null, { timeout: 90000 });
  await page.evaluate(() => (window.game().session.world.time = 99));
  await page.waitForFunction(() => window.game().session.world.phase === 'play', null, { timeout: 30000 });
  await page.evaluate(helpers);
  const points = new Map();
  const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...points].map(([id, [x, y]]) => ({ id, x, y })) });
  const finger = {
    async down(id, x, y) { points.set(id, [x, y]); await send('touchStart'); },
    async move(id, x, y) { points.set(id, [x, y]); await send('touchMove'); },
    /** Chrome wants to know which finger comes off, not which ones stay. */
    async up(id) { const [x, y] = points.get(id); points.delete(id); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ id, x, y }] }); },
  };
  return { context, page, finger, width, height, safe: { top, right, bottom, left } };
}
const middle = (page, sel) => page.evaluate((sel) => { const r = document.querySelector(sel)?.getBoundingClientRect(); return r?.width ? [r.x + r.width / 2, r.y + r.height / 2] : undefined; }, sel);

/** Everything on screen that should not be cut off, covered or too small. */
const boxes = (page) => page.evaluate(() => {
  const list = [];
  for (const e of document.querySelectorAll('#thumbs button, #thumbs .stick > i, #goal, #crew, #map, #state:not(:empty), #hearts:not(.well), #bag, #tip')) {
    if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const r = e.getBoundingClientRect();
    if (r.width) list.push({ name: e.id || e.className || 'knob', x: r.x, y: r.y, r: r.right, b: r.bottom, round: e.tagName === 'BUTTON' });
  }
  return list;
});
async function measure(at, where) {
  const { page, width, height, safe } = at;
  const list = await boxes(page);
  for (const a of list) {
    if (a.x < safe.left - 1 || a.y < safe.top - 1 || a.r > width - safe.right + 1 || a.b > height - safe.bottom + 1) say(false, `${where}: ${a.name} is outside the safe area ${JSON.stringify([a.x, a.y, a.r, a.b].map(Math.round))}`);
    if (a.round && a.r - a.x < 43.5) say(false, `${where}: ${a.name} is only ${Math.round(a.r - a.x)} px`);
    for (const b of list) {
      if (a.name >= b.name) continue;
      const over = a.round && b.round
        ? Math.hypot((a.x + a.r - b.x - b.r) / 2, (a.y + a.b - b.y - b.b) / 2) < (a.r - a.x + b.r - b.x) / 2 + 3
        : a.x < b.r - 1 && b.x < a.r - 1 && a.y < b.b - 1 && b.y < a.b - 1;
      if (over) say(false, `${where}: ${a.name} and ${b.name} overlap`);
    }
  }
}

async function check(phone) {
  const at = await open(phone, 'survivor');
  const { page, finger, width, height } = at;
  const me = () => page.evaluate(() => { const g = window.game(); const p = g.session.world.players[0]; return { x: p.x, z: p.z, speed: p.speed, yaw: g.controls.yaw, y: p.y, vy: p.vy, stamina: p.stamina, hiding: p.hiding, carry: p.carry, food: p.food, lantern: p.lantern, key: document.querySelector('#thumbs .act')?.dataset.key, active: g.controls.active }; });
  const stage = (code) => page.evaluate(code);
  const size = Math.min(width, height) >= 700 ? 1.3 : 1;
  const sx = Math.max(width * 0.22, 100 * size), sy = Math.min(height * 0.7, height - 100 * size);
  await stage(SCENES.walk[1]);
  await finger.down(1, sx, sy);
  await finger.move(1, sx, sy - 34);
  await wait(700);
  const slow = await me();
  await finger.move(1, sx, sy - 90 * size);
  await wait(700);
  const fast = await me();
  say(slow.speed > 1 && slow.speed < 4.2 && fast.speed > 5.5, `${phone}: half stick ${slow.speed.toFixed(1)} m/s, past the ring ${fast.speed.toFixed(1)} m/s`);
  await finger.down(2, width * 0.75, height * 0.35);
  for (let i = 1; i <= 10; i++) { await finger.move(2, width * 0.75 - i * 8, height * 0.35); await wait(16); }
  const turned = await me();
  say(turned.yaw - fast.yaw > 0.3 && turned.speed > 3, `${phone}: looking while running turned ${(turned.yaw - fast.yaw).toFixed(2)} rad, still ${turned.speed.toFixed(1)} m/s`);
  const jump = await middle(page, '#thumbs .jump');
  await finger.up(2);
  await finger.down(3, ...jump);
  await wait(120);
  const up = await me();
  await finger.up(3);
  await finger.up(1);
  await wait(900);
  const still = await me();
  say(up.vy > 2 && still.speed < 0.3, `${phone}: jump with the other thumb running ${up.vy.toFixed(1)} m/s up, stops at ${still.speed.toFixed(1)}`);
  // A crowd of fingers must not zoom, scroll or select.
  await finger.down(1, width * 0.4, height * 0.5); await finger.down(2, width * 0.6, height * 0.5);
  await finger.move(1, width * 0.2, height * 0.4); await finger.move(2, width * 0.8, height * 0.6);
  await finger.up(1); await finger.up(2);
  for (let i = 0; i < 2; i++) { await finger.down(1, width * 0.7, height * 0.4); await finger.up(1); await wait(60); }
  const zoom = await page.evaluate(() => [visualViewport.scale, scrollX, scrollY, visualViewport.offsetTop, String(getSelection())]);
  say(zoom[0] === 1 && !zoom[1] && !zoom[2] && !zoom[3] && !zoom[4], `${phone}: pinch and double tap leave zoom, scroll, selection at ${JSON.stringify(zoom)}`);
  // Everything the big button turns into.
  const tap = async (sel) => { const m = await middle(page, sel); if (!m) return say(false, `${phone}: no ${sel}`); await finger.down(4, ...m); await wait(70); await finger.up(4); await wait(450); };
  await stage(SCENES.part[1]); await wait(500);
  const see = await me(); await tap('#thumbs .act'); const took = await me();
  say(see.key === 'KeyE' && took.carry >= 0, `${phone}: pick up`);
  say(took.key === 'KeyG', `${phone}: then it puts down`);
  await tap('#thumbs .toss');
  say((await me()).carry < 0, `${phone}: throw`);
  await stage(SCENES.feed[1]); await wait(400);
  const full = await me(); await tap('#thumbs .act');
  say((await me()).food === full.food - 1, `${phone}: feed`);
  await stage(`t.world().players[0].carry = -1; t.sim().totem.holder = -1; t.sim().totem.lost = 99; ${SCENES.hide[1]}`); await wait(500);
  await tap('#thumbs .act'); const hid = await me();
  say(hid.hiding >= 0, `${phone}: hide`);
  await tap('#thumbs .act');
  say((await me()).hiding < 0, `${phone}: come out`);
  await stage(SCENES.between[1]); await wait(500);
  await tap('#thumbs .act');
  const grip = await page.evaluate(() => { const p = window.game().session.world.players[0]; return [p.grip, p.hiding]; });
  say(grip[0] >= 0 && grip[1] < 0, `${phone}: grabs a crate beside a hiding place (${grip})`);
  await tap('#thumbs .act');
  const lit = (await me()).lantern; await tap('#thumbs .lamp');
  say((await me()).lantern !== lit, `${phone}: lantern`);
  await stage(SCENES.help[1]); await wait(400);
  const act = await middle(page, '#thumbs .act');
  await finger.down(4, ...act); await wait(4300); await finger.up(4);
  say(await page.evaluate(() => t.world().players.filter((q) => q.id && q.role !== 'killer').every((q) => q.status !== 'down')), `${phone}: hold to help`);
  await tap('#thumbs .stop');
  const paused = await page.evaluate(() => !document.getElementById('pause').hidden);
  await page.tap('#resume'); await wait(200);
  say(paused && (await me()).active, `${phone}: pause and resume`);
  // A browser bar that comes or goes changes the height, and the run goes on.
  await finger.down(1, sx, sy); await finger.move(1, sx, sy - 90 * size);
  await page.setViewportSize({ width, height: height - 50 }); await wait(700);
  say((await me()).speed > 3, `${phone}: still runs when the browser bar moves (${(await me()).speed})`);
  await finger.up(1); await page.setViewportSize({ width, height }); await wait(400);
  // Turning the phone round lets go of everything.
  await finger.down(1, sx, sy); await finger.move(1, sx, sy - 90 * size);
  await page.setViewportSize({ width: height, height: width }); await wait(600);
  say((await me()).speed < 0.5, `${phone}: turning the phone lets go of the stick`);
  say((await page.evaluate(() => window.buzzes.length)) > 5, `${phone}: vibrates`);
  await at.context.close();
}

const given = args.filter((a, i) => !a.startsWith('--') && !['--out', '--dist', '--on'].includes(args[i - 1])).join(',').split(',').filter(Boolean);
for (const phone of opt('on', 'iphone,iphone-home-wide').split(',')) {
  if (!given.length || given.some((n) => n === 'check' || n === 'between')) await check(phone).catch((e) => say(false, `${phone}: check stopped: ${e.message.slice(0, 300)}`));
  let at;
  let role;
  for (const name of given.length ? given.filter((n) => n !== 'check') : Object.keys(SCENES)) {
    const [as, set, hands] = SCENES[name];
    try {
      if (role !== as || ['down', 'ghost'].includes(name)) { await at?.context.close(); at = await open(phone, as); role = as; }
      const { page, finger, width, height } = at;
      await page.evaluate(() => { const g = window.game().session.game; g.world.players.forEach((p) => p.role !== 'killer' && p.status !== 'up' && Object.assign(p, { status: 'up', hp: 3 })); Object.assign(g.world.players[0], { carry: -1, grip: -1, hiding: -1, food: 0, hp: 3, limp: 0, stun: 0, trick: 0 }); g.world.items.forEach((i) => i.holder === 0 && (i.holder = -1)); });
      await page.evaluate(set);
      await wait(500);
      if (hands === 'walk' || hands === 'run' || hands === 'tired') {
        const size = Math.min(width, height) >= 700 ? 1.3 : 1;
        const x = Math.max(width * 0.2, 100 * size), y = Math.min(height * 0.68, height - 100 * size);
        await finger.down(1, x, y);
        await finger.move(1, x + 12, y - (hands === 'walk' ? 26 : 90) * size);
        await wait(hands === 'tired' ? 150 : 700);
      }
      if (hands === 'press') { await finger.down(1, ...(await middle(page, '#thumbs .act'))); await wait(1900); }
      if (hands === 'hit') { await finger.down(1, ...(await middle(page, '#thumbs .act'))); await wait(150); }
      await wait(200);
      await measure(at, `${phone} ${name}`);
      const file = join(out, `${phone}-${name}.png`);
      await page.screenshot({ path: file });
      console.log('saved', file);
      if (hands) await finger.up(1);
    } catch (e) { say(false, `${phone} ${name}: ${e.message.slice(0, 300)}`); await at?.context.close().catch(() => {}); role = undefined; }
  }
  await at?.context.close().catch(() => {});
}
await browser.close();
console.log(bad ? `${bad} BAD` : 'all good');
process.exit(0);
