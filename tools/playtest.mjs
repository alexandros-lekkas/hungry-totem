/**
 * Plays whole matches in Chrome with real key presses, mouse moves and touches, from the menu to "Play again".
 *   node tools/playtest.mjs [survivor|killer|traitor|brave] [--rounds 1] [--map N] [--seed N] [--phone|--wide-phone] [--out dir] [--dist dir] [--every 5] [--limit 600]
 * `brave` is a survivor who runs at the killer, to see being hit, downed, helped and dead.
 * The driver only acts on what a person could know: the map, things nearby in plain sight, and sounds.
 * It saves a picture every few seconds, a log, and report.json with what looked wrong. It holds one graphics card slot per match.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

// One playtest at a time, always through the queue for the graphics card. The build is made first, so it does not hold a place.
if (!process.env.PLAYTEST_TURN && !process.argv.includes('--build-only')) {
  const env = { ...process.env, PLAYTEST_TURN: '1' };
  const given = process.argv.slice(2);
  const inTurn = !!process.env.SHOOT_LOCKED;
  let made;
  if (!given.includes('--dist')) {
    made = mkdtempSync(join(tmpdir(), 'totem-playdist-'));
    const b = spawnSync(process.execPath, [process.argv[1], '--build-only', join(made, 'dist')], { stdio: 'inherit' });
    if (b.status) { rmSync(made, { recursive: true, force: true }); process.exit(b.status); }
    given.push('--dist', join(made, 'dist'));
  }
  const turn = inTurn ? [] : [join(homedir(), '.local/share/totem-climb/gpu-turn')];
  // Waiting for the other playtest must not hold a place, so inside a turn it gives up at once.
  const r = spawnSync('flock', [...(inTurn ? ['-n'] : []), '-E', '76', '/tmp/hungry-totem-playtest.lock', ...turn, process.execPath, process.argv[1], ...given], { stdio: 'inherit', env });
  if (r.status === 76) console.log('another playtest is running');
  if (made) rmSync(made, { recursive: true, force: true });
  process.exit(r.status ?? 1);
}
const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const plan = ['survivor', 'killer', 'traitor', 'brave'].find((r) => args.includes(r)) ?? 'survivor';
const role = plan === 'brave' ? 'survivor' : plan;
const portrait = args.includes('--phone');
const phone = portrait || args.includes('--wide-phone');
const rounds = Number(opt('rounds', 1));
const every = Number(opt('every', 5)) * 1000;
const limit = Number(opt('limit', 600));
// The first so many seconds of a match are played by a bot at full speed, so its end fits in a short visit.
const skip = Number(opt('skip', 0));
const out = resolve(opt('out', join(homedir(), '.local/share/totem-climb/playtest', `${plan}${phone ? '-phone' : ''}-${new Date().toTimeString().slice(0, 5).replace(':', '')}`)));
mkdirSync(out, { recursive: true });
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// --- Build ------------------------------------------------------------------------------------
const temp = mkdtempSync(join(tmpdir(), 'totem-play-'));
const dist = opt('dist') ?? opt('build-only') ?? join(temp, 'dist');
if (!opt('dist')) {
  // Someone is usually halfway through an edit. Ten minutes of that is worth telling them about.
  for (let tries = 1; ; tries++) {
    // A file saved halfway builds and then breaks in the browser, so the types have to fit first.
    const types = tries > 20 ? '' : spawnSync('npx', ['tsc', '--noEmit'], { encoding: 'utf8' }).stdout.split('\n').filter((l) => l.startsWith('src/') && !/TS6133/.test(l)).slice(0, 4).join('\n');
    if (types) { console.log(new Date().toTimeString().slice(0, 8), 'TYPES', types.slice(0, 600)); await wait(20000); continue; }
    const r = spawnSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error', '--bypass-lock'], { encoding: 'utf8' });
    if (!r.status && existsSync(join(dist, 'index.html'))) break;
    console.log(new Date().toTimeString().slice(0, 8), 'BUILD FAILED', `${r.stdout}${r.stderr}`.slice(0, 700));
    if (tries > 24) { rmSync(temp, { recursive: true, force: true }); process.exit(1); }
    await wait(30000);
  }
}
// The driver has its own copy of the island, to find its way like someone who can see the ground.
// It is bundled together with the game: after a long wait in line the tree may make another island.
const navFile = join(dist, 'playtest-nav.mjs');
if (!opt('dist') || !existsSync(navFile)) {
const src = resolve('src/sim');
writeFileSync(join(temp, 'nav.ts'), `export * from ${JSON.stringify(`${src}/island.ts`)};\nexport * from ${JSON.stringify(`${src}/path.ts`)};\n`);
const built = spawnSync('npx', ['esbuild', join(temp, 'nav.ts'), '--bundle', '--format=esm', `--outfile=${opt('dist') ? join(temp, 'nav.mjs') : navFile}`, '--log-level=error'], { encoding: 'utf8' });
if (built.status) { console.log('NAV BUILD FAILED', built.stderr); process.exit(1); }
if (opt('dist')) console.log('this build has no island of its own for the driver: feet and ground may not fit if src/sim changed since');
}
if (args.includes('--build-only')) { rmSync(temp, { recursive: true, force: true }); process.exit(0); }
const nav = await import(existsSync(navFile) ? navFile : join(temp, 'nav.mjs'));
const { dist: far } = nav;

const url = await serve(dist);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--mute-audio', '--enable-precise-memory-info'] });

// --- Records ------------------------------------------------------------------------------------
const lines = [];
const began = Date.now();
const problems = [];
const reports = [];
const say = (text) => { const line = `${((Date.now() - began) / 1000).toFixed(1)}s ${text}`; lines.push(line); console.log(line); };
let page;
let pictures = 0;
async function picture(name) {
  const file = join(out, `${String(++pictures).padStart(3, '0')}-${name}.jpg`);
  await answer(() => page.evaluate(() => (window.__skip = performance.now() + 400)).catch(() => 0));
  await page.screenshot({ path: file, type: 'jpeg', quality: 82, timeout: 15000 }).catch((e) => say(`no picture: ${e.message.slice(0, 80)}`));
  return file;
}
const seen = new Map();
/** Writes a problem down once per kind, with a picture, and counts the rest. */
async function problem(kind, text) {
  const had = seen.get(kind);
  if (had) { had.count++; return; }
  const entry = { kind, text, count: 1 };
  seen.set(kind, entry);
  entry.picture = await picture(`PROBLEM-${kind.replace(/\W+/g, '_').slice(0, 30)}`);
  problems.push(entry);
  say(`PROBLEM ${kind}: ${text} ${entry.picture}`);
}

// --- Hands ---------------------------------------------------------------------------------------
const angle = (from, to) => { const d = (to - from) % (Math.PI * 2); return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d; };

class Keys {
  down = new Set();
  at = { x: 480, y: 270 };
  async hold(code, on) {
    if (on === this.down.has(code)) return;
    on ? this.down.add(code) : this.down.delete(code);
    await (on ? page.keyboard.down(code) : page.keyboard.up(code));
  }
  async walk(on, run) { await this.hold('KeyW', on); await this.hold('ShiftLeft', on && run); }
  async look(dyaw, dpitch) {
    const dx = Math.max(-280, Math.min(280, -dyaw / 0.0022));
    const dy = Math.max(-120, Math.min(120, dpitch / 0.002));
    if (Math.abs(dx) < 2 && Math.abs(dy) < 4) return;
    // Out of table: lift the mouse. `spy` hides these large jumps from the game, as a lifted mouse sends nothing.
    if (this.at.x + dx < 20 || this.at.x + dx > 940) await page.mouse.move((this.at.x = dx < 0 ? 900 : 60), this.at.y);
    if (this.at.y + dy < 20 || this.at.y + dy > 520) { this.at.x = this.at.x > 480 ? 60 : 900; await page.mouse.move(this.at.x, (this.at.y = 270)); }
    this.at.x += dx; this.at.y += dy;
    await page.mouse.move(this.at.x, this.at.y);
  }
  async tap(code) {
    if (code === 'Click') { await page.mouse.down(); await wait(40); await page.mouse.up(); } else { await page.keyboard.down(code); await wait(50); await page.keyboard.up(code); }
  }
  async rest() { for (const k of [...this.down]) await this.hold(k, false); }
}

class Fingers {
  points = new Map();
  constructor(cdp, w, h) { Object.assign(this, { cdp, w, h, base: { x: w * 0.22, y: h * 0.72 }, eye: { x: w * 0.7, y: h * 0.4 } }); }
  send(type) { return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...this.points].map(([id, p]) => ({ id, x: p.x, y: p.y })) }); }
  async put(id, x, y) { const had = this.points.has(id); this.points.set(id, { x, y }); await this.send(had ? 'touchMove' : 'touchStart'); }
  async lift(id) { if (this.points.delete(id)) await this.send('touchEnd'); }
  async walk(on, run) {
    if (!on) return this.lift(1);
    if (!this.points.has(1)) await this.put(1, this.base.x, this.base.y);
    const y = this.base.y - (run ? 62 : 38);
    if (this.points.get(1).y !== y) await this.put(1, this.base.x, y);
  }
  async look(dyaw, dpitch) {
    const dx = Math.max(-70, Math.min(70, -dyaw / 0.006));
    const dy = Math.max(-40, Math.min(40, dpitch / 0.005));
    if (Math.abs(dx) < 2 && Math.abs(dy) < 3) return;
    const p = this.points.get(2);
    if (!p || p.x + dx < this.w * 0.52 || p.x + dx > this.w - 8 || p.y + dy < 60 || p.y + dy > this.h * 0.7) {
      await this.lift(2);
      await this.put(2, dx < 0 ? this.w * 0.92 : this.w * 0.56, this.eye.y);
    }
    const q = this.points.get(2);
    await this.put(2, q.x + dx, q.y + dy);
  }
  async hold(code, on) {
    if (on === this.points.has(3)) return;
    if (!on) return this.lift(3);
    // E and F live on the prompt, as they do for a person.
    const box = await page.evaluate((code) => {
      const el = [...document.querySelectorAll(`[data-key="${code}"]`)].find((e) => e.offsetParent) ?? (document.querySelector('#prompt b')?.textContent === code.replace('Key', '') ? document.querySelector('#prompt') : null);
      const r = el?.getBoundingClientRect();
      return r && r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
    }, code);
    if (box) await this.put(3, box.x, box.y);
    else if (code !== 'KeyF') this.missing = code;
  }
  async tap(code) { await this.hold(code, true); await wait(60); await this.hold(code, false); }
  async rest() { for (const id of [...this.points.keys()]) await this.lift(id); }
}

/** A page that says nothing for 45 seconds is frozen. Say where it is stuck, let everything go and end. */
let frozen = 0;
async function answer(ask) {
  let bell;
  const late = new Promise((done) => (bell = setTimeout(() => done('late'), 45000)));
  const got = await Promise.race([ask(), late]);
  clearTimeout(bell);
  if (got !== 'late') return got;
  await stop('the page stopped answering for 45 s');
}
async function stop(why) {
  if (frozen++) return;
  let where = '';
  const cdp = visit.cdp;
  if (cdp) {
    cdp.on('Debugger.paused', (e) => (where = e.callFrames.slice(0, 6).map((f) => `${f.functionName}:${f.location.lineNumber}:${f.location.columnNumber}`).join(' < ')));
    void cdp.send('Debugger.enable').catch(() => 0);
    void cdp.send('Debugger.pause').catch(() => 0);
    await wait(3000);
  }
  say(`FROZEN ${why}. ${where}`);
  writeFileSync(join(out, 'log.txt'), lines.join('\n'));
  writeFileSync(join(out, 'report.json'), JSON.stringify({ frozen: why, where, dist, reports, problems }, null, 1));
  browser.close().catch(() => 0);
  await wait(3000);
  process.exit(2);
}
const visit = {};
const opened = Date.now();
/** Nobody holds the graphics card for more than about five minutes. */
const most = Number(opt('minutes', 5)) * 60000;
setTimeout(() => void stop('this run took too long'), most + 60000).unref();

// --- Eyes -------------------------------------------------------------------------------------------
/** Runs in the page: listens to what the player is told and times every frame. */
const spy = () => {
  const s = (window.__spy = { events: [], frames: [], lost: 0 });
  let last = performance.now();
  const beat = () => {
    const now = performance.now();
    if (now > (window.__skip ?? 0)) s.frames.push(now - last);
    last = now;
    requestAnimationFrame(beat);
  };
  requestAnimationFrame(beat);
  addEventListener('mousemove', (e) => Math.abs(e.movementX) > 320 && e.stopImmediatePropagation(), true);
  addEventListener('webglcontextlost', () => s.lost++, true);
};
const look = () => answer(() => page.evaluate(() => {
  const g = window.game();
  const s = window.__spy;
  const session = g.session;
  if (!session) return { none: true, menu: !document.getElementById('menu').hidden };
  if (!session.__heard) {
    session.__heard = true;
    const take = session.takeEvents.bind(session);
    session.takeEvents = () => { const e = take(); s.events.push(...e); return e; };
  }
  const w = session.world;
  const cam = g.view.camera?.position;
  const events = s.events.splice(0);
  const text = (id) => { const e = document.getElementById(id); return e && !e.hidden ? e.textContent.trim() : ''; };
  const over = !document.getElementById('end').hidden;
  const r1 = (v) => Math.round(v * 100) / 100;
  return {
    phase: w.phase, map: w.map, size: w.size, time: w.time, over, killerWait: w.killerWait, sailing: w.sailing, engine: w.engine, blood: w.bloodMoon, belly: session.game?.world.belly ?? w.belly, look: w.killerLook,
    ready: g.view.ready, yaw: g.controls.yaw, pitch: g.controls.pitch, active: g.controls.active, me: session.me,
    cam: cam && { x: r1(cam.x), y: r1(cam.y), z: r1(cam.z) },
    players: w.players.map((p) => ({ id: p.id, name: p.name, role: p.role, status: p.status, x: p.x, y: p.y, z: p.z, speed: p.speed, aim: p.aim, hp: p.hp, food: p.food, carry: p.carry, hiding: p.hiding, stamina: p.stamina, tired: p.tired, limp: p.limp, stun: p.stun, pose: p.pose, grounded: p.grounded, heldBy: p.heldBy, bleed: p.bleed, hold: p.hold, safe: p.safe, vy: p.vy, snared: p.snared ?? 0, trick: p.trick ?? 0, windup: p.windup, caught: p.caught })),
    items: w.items.map((i) => ({ id: i.id, kind: i.kind, x: i.x, y: i.y, z: i.z, holder: i.holder, lost: i.lost, hot: i.hot, stuck: i.stuck ?? 0 })),
    prompt: [text('prompt'), ...[...document.querySelectorAll('#prompt use, #prompt [data-icon]')].map((e) => e.getAttribute('href') ?? e.dataset.icon)].join(' ').trim(), tip: text('tip'), news: text('news'), events,
  };
}));
/** Text that is cut off, off the screen, or on top of other text. */
const layout = () => page.evaluate(() => {
  const bad = [];
  const boxes = [];
  for (const e of document.querySelectorAll('body *')) {
    if (!e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true })) continue;
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own && e.tagName !== 'BUTTON') continue;
    const range = document.createRange();
    range.selectNodeContents(e);
    const r = range.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const name = `${e.id ? `#${e.id}` : e.parentElement?.id ? `#${e.parentElement.id}>` : ''}${e.id ? '' : e.tagName.toLowerCase()} "${e.textContent.trim().slice(0, 40)}"`;
    if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) bad.push(`off the screen: ${name}`);
    if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX !== 'visible' && e.clientWidth) bad.push(`cut off: ${name}`);
    const size = parseFloat(getComputedStyle(e).fontSize);
    if (size < 11) bad.push(`tiny (${size}px): ${name}`);
    boxes.push({ e, r, name });
  }
  for (const a of boxes) for (const b of boxes) {
    if (a === b || a.e.contains(b.e) || b.e.contains(a.e) || a.name >= b.name) continue;
    // Something else covering the text is a menu on top of it, not a clash.
    const x = (Math.max(a.r.left, b.r.left) + Math.min(a.r.right, b.r.right)) / 2;
    const y = (Math.max(a.r.top, b.r.top) + Math.min(a.r.bottom, b.r.bottom)) / 2;
    const wide = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
    const tall = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (wide > 4 && tall > 4 && !document.elementFromPoint(x, y)?.closest('.screen:not([hidden]), #card')) bad.push(`overlap: ${a.name} and ${b.name}`);
  }
  return [...new Set(bad)];
});

async function memory(cdp) {
  await cdp.send('HeapProfiler.collectGarbage');
  return page.evaluate(() => {
    const g = window.game();
    const info = g.view.renderer?.info;
    return { heapMB: Math.round(performance.memory.usedJSHeapSize / 1e5) / 10, geometries: info?.memory.geometries, textures: info?.memory.textures, programs: info?.programs?.length, calls: info?.render.calls, triangles: info?.render.triangles, nodes: document.querySelectorAll('*').length };
  });
}

// --- One match ----------------------------------------------------------------------------------------
async function match(round, cdp, hands) {
  const report = { round, plan, phone };
  let s = await look();
  const t0 = Date.now();
  while (s.none || s.phase === 'reveal' || !s.ready) {
    if (Date.now() - t0 > 90000) { await problem('never starts', `still ${JSON.stringify({ phase: s.phase, ready: s.ready })} after 90 s`); return report; }
    if (!report.card && !s.none) { await wait(700); report.card = true; await picture(`r${round}-card`); for (const b of await layout()) await problem(`text ${b}`, `on the role card: ${b}`); }
    await wait(150);
    s = await look();
  }
  report.loadSeconds = (Date.now() - t0) / 1000;
  Object.assign(report, { map: s.map, killer: s.look });
  nav.buildIsland(s.map, s.size);
  say(`round ${round}: ${plan} on map ${s.map}, ${s.look}, playing after ${report.loadSeconds.toFixed(1)} s`);
  if (skip) {
    while (await page.evaluate((until) => {
      const { session } = window.game();
      for (let i = 0; i < 200; i++) {
        const w = session.game.world;
        if (w.phase !== 'play' || w.time >= until) return false;
        session.tick(session.bots.think(w.players[session.me]));
      }
      return true;
    }, skip));
    await wait(600);
    say(`skipped ahead to ${skip} s`);
  }
  await page.evaluate(() => (window.__spy.frames.length = 0));

  const known = new Map(); // parts seen or told about
  const visited = new Set();
  let path = []; let pathTo; let pathTime = 0;
  let lastTrick = 0; let lastPicture = 0; let lastLayout = 0; let lastTap = 0; let lastClick = 0; let lastHop = 0;
  let lastEvent = 0; let quietFrom = 0; const dull = [];
  let trying = 0; let from; let stuckCount = 0; const stuck = []; let dodge = 0; let dodgeSide = 1;
  let before; let hidSince = 0; let heard; let seenKiller; let seenPrey; let lastThrow = 0; let goal; let goalUntil = 0; let stolen = 0;
  const counts = {}; const count = (k) => (counts[k] = (counts[k] ?? 0) + 1);
  const note = (text) => { say(`  [${Math.floor(s.time)}] ${text}`); const gap = s.time - lastEvent; if (gap > 30) dull.push({ at: Math.round(lastEvent), seconds: Math.round(gap) }); lastEvent = s.time; };
  const start = Date.now();
  const deaths = {};

  for (;;) {
    s = await look();
    if (s.none) { await problem('match vanished', 'the session went away in the middle of a match'); break; }
    if (s.over) break;
    if (Date.now() - opened > most - 15000) { say(`  [${Math.floor(s.time)}] five minutes are over, closing`); report.cut = true; break; }
    if (s.time > limit) { await problem('too long', `${plan}: the match was still going after ${limit} s`); report.timedOut = true; break; }
    const me = s.players[s.me];
    const now = Date.now();
    const killer = s.players.find((p) => p.role === 'killer');

    // What changed, for the story of the match.
    for (const e of s.events) {
      if (e.type === 'news') { note(`news: ${e.text}`); count('news'); }
      if (e.type === 'tip') { note(`totem: ${e.text}`); count('tip'); const place = nav.PLACES.find((p) => e.text.includes(p.name)); const kind = ['fuel can', 'battery', 'propeller'].find((k) => e.text.includes(k)); if (place && kind) known.set(kind, { x: place.x, z: place.z, told: true, until: now + 60000 }); }
      if (e.type === 'ping') { heard = { x: e.x, z: e.z, until: now + 15000 }; count(`ping ${e.why}`); }
    }
    if (before) {
      const b = before.players[s.me];
      if (me.hp !== b.hp) { note(`hearts ${b.hp} -> ${me.hp}`); count('hurt'); await picture(`r${round}-hurt`); }
      if (me.status !== b.status) { note(`I am ${me.status}`); deaths[me.status] = Math.round(s.time); await picture(`r${round}-${me.status}`); }
      if (me.carry !== b.carry) { note(me.carry >= 0 ? `carrying ${s.items[me.carry].kind}` : 'hands empty'); await picture(`r${round}-carry`); }
      if (me.hiding !== b.hiding) { note(me.hiding >= 0 ? 'hiding' : 'came out'); await wait(500); await picture(`r${round}-hide`); }
      if (me.snared > 0 && b.snared <= 0) { note('caught in a snare'); await picture(`r${round}-snared`); }
      if (me.caught && !b.caught) note('I was caught');
      for (const e of s.events) if (e.type === 'hook') { note(`hook, hit ${e.hit}`); await picture(`r${round}-hook`); }
      if (s.blood && !before.blood) { note('blood moon'); await wait(600); await picture(`r${round}-bloodmoon`); }
      if (me.food !== b.food) note(`food ${me.food}`);
      if (me.pose !== b.pose && me.pose === 5) note('swimming');
      if (Math.hypot(me.x - b.x, me.z - b.z) > 4 + (s.time - before.time) * 12 && me.status === b.status && me.hiding === b.hiding && me.heldBy < 0) await problem('jumped far', `I moved ${Math.hypot(me.x - b.x, me.z - b.z).toFixed(1)} m between two looks at ${me.x.toFixed(1)},${me.z.toFixed(1)}`);
    }

    // Things that should never happen.
    const land = nav.landHeight(me.x, me.z);
    if (me.y < Math.min(land, 0) - 1.9 || (me.y < land - 0.4 && me.status === 'up')) await problem('under the ground', `my feet are at ${me.y.toFixed(2)}, the ground is at ${land.toFixed(2)}, map ${s.map} at ${me.x.toFixed(1)},${me.z.toFixed(1)}`);
    if (s.cam && me.status !== 'ghost' && me.hiding < 0 && me.limp <= 0) {
      if (nav.walled(s.cam.x, s.cam.y, s.cam.z, 0)) { count('camera in wall'); await problem('camera in wall', `map ${s.map}, camera ${JSON.stringify(s.cam)}, me ${me.x.toFixed(1)},${me.z.toFixed(1)}`); }
      if (s.cam.y < nav.landHeight(s.cam.x, s.cam.z)) await problem('camera underground', `map ${s.map}, camera ${JSON.stringify(s.cam)}`);
    }
    for (const p of s.players) if (p.status === 'up' && p.id !== s.me && p.hiding < 0 && p.limp <= 0 && p.heldBy < 0 && p.y < nav.landHeight(p.x, p.z) - 0.5) await problem('someone under the ground', `${p.name} ${p.role} y ${p.y.toFixed(2)} ground ${nav.landHeight(p.x, p.z).toFixed(2)} map ${s.map} at ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
    for (const i of s.items) if (i.holder === -1 && i.lost <= 0 && i.hot <= 0) {
      const g = nav.landHeight(i.x, i.z);
      const top = nav.floorAt(i.x, i.z, i.y + 0.3, 0.3).y;
      if (i.y < g - 0.4) await problem('thing sunk', `${i.kind} y ${i.y.toFixed(2)} ground ${g.toFixed(2)} map ${s.map} at ${i.x.toFixed(1)},${i.z.toFixed(1)}`);
      if (i.y > top + 1.2 && s.time > 12) { i.floats = true; const b = before?.items[i.id]; if (b && Math.abs(b.y - i.y) < 0.001) await problem('thing floats', `${i.kind} y ${i.y.toFixed(2)} floor ${top.toFixed(2)} map ${s.map} at ${i.x.toFixed(1)},${i.z.toFixed(1)}`); }
    }

    if (now - lastPicture > every) { lastPicture = now; await picture(`r${round}-t${Math.floor(s.time)}`); }
    if (now - lastLayout > 4000) { lastLayout = now; for (const b of await layout()) await problem(`text ${b.replace(/\d+/g, 'N')}`, b); }

    // --- Decide, as a person would ---
    const sees = (o, range = 32) => { const d = far(me, o); return d < 5 || (d < range && Math.cos(angle(s.yaw, Math.atan2(o.x - me.x, o.z - me.z))) > 0.45 && nav.clearLine(me, o)); };
    for (const i of s.items) if (['fuel can', 'battery', 'propeller'].includes(i.kind)) {
      if (i.holder === -1 && i.lost <= 0 && (sees(i, 26) || (s.blood))) known.set(i.kind, { x: i.x, y: i.y, z: i.z, id: i.id, kind: i.kind, stuck: i.stuck });
      else if (i.holder !== -1 || (known.get(i.kind) && far(me, known.get(i.kind)) < 6)) known.delete(i.kind);
    }
    if (killer !== me && s.killerWait <= 0 && sees(killer)) { if (!seenKiller) { note(`I see the killer, ${far(me, killer).toFixed(0)} m away`); count('met killer'); await picture(`r${round}-killer`); } seenKiller = { x: killer.x, z: killer.z, until: now + 5000 }; }
    if (seenKiller && now > seenKiller.until) seenKiller = undefined;
    const danger = seenKiller ? far(me, seenKiller) : 99;
    const reach = (o) => far(me, o) + Math.max(0, Math.abs((o.y ?? me.y) - me.y) - 1.4);
    const canTake = s.items.filter((i) => i.holder === -1 && i.hot <= 0 && i.lost <= 0 && reach(i) < 1.9).sort((a, b) => far(me, a) - far(me, b));
    const spotNear = nav.HIDING_SPOTS.some((h) => reach(h) < 1.8);
    let want; let run = false; let face; let tap; let hold = false; let stopAt = 0.7; let doing = '';
    const patrol = () => {
      if (!goal || far(me, goal) < 4 || now > goalUntil) {
        if (goal?.name) visited.add(goal.name);
        const left = nav.PLACES.filter((p) => !visited.has(p.name));
        if (!left.length) visited.clear();
        goal = (left.length ? left : nav.PLACES).slice().sort((a, b) => far(me, a) - far(me, b))[0];
        goalUntil = now + 70000;
      }
      return goal;
    };
    const boat = nav.BOAT; const helm = nav.HELM;
    const atBoat = far(me, boat) < 4.3;
    const parts = s.items.filter((i) => ['fuel can', 'battery', 'propeller'].includes(i.kind));
    const fitted = parts.filter((i) => i.holder === -2).length;
    const totem = s.items.find((i) => i.kind === 'totem');

    if (me.status === 'down') doing = 'down';
    else if (me.status === 'ghost') {
      // Follow whoever is still alive.
      const alive = s.players.filter((p) => p.status === 'up').sort((a, b) => far(me, a) - far(me, b))[0];
      if (alive && far(me, alive) > 6) { want = alive; stopAt = 5; } else if (alive) face = alive;
      if (now - lastTrick > 9000) { lastTrick = now; tap = 'KeyF'; count('boo'); }
      doing = 'ghost';
    } else if (me.status !== 'up') doing = me.status;
    else if (me.snared > 0 || me.heldBy >= 0) { tap = 'Space'; doing = me.snared > 0 ? 'snared' : 'held'; }
    else if (role === 'killer') {
      // Eyes stay on somebody for a second after they slip behind a tree or out of the corner of the eye.
      const chased = seenPrey && now < seenPrey.until - 5000 ? seenPrey.id : -1;
      const prey = s.players.filter((p) => p.role !== 'killer' && p.status === 'up' && p.hiding < 0 && (sees(p) || p.id === chased)).sort((a, b) => far(me, a) - (a.id === chased ? 4 : 0) - far(me, b) + (b.id === chased ? 4 : 0))[0];
      if (s.killerWait > 0) doing = 'waking';
      else if (prey) {
        if (!seenPrey) { note(`I see ${prey.name}, ${far(me, prey).toFixed(0)} m away`); count('met prey'); }
        seenPrey = { x: prey.x, z: prey.z, id: prey.id, until: sees(prey) ? now + 6000 : seenPrey.until };
        const d = far(me, prey);
        want = prey; run = d > 3; stopAt = 1.2; face = d < 5 ? prey : undefined;
        if (d < 2.6 && now - lastClick > 1150) { lastClick = now; tap = 'Click'; count('swings'); }
        if (s.look === 'fisherman' && d > 4.5 && d < 12 && me.trick <= 0 && me.windup <= 0 && Math.abs(angle(s.yaw, Math.atan2(prey.x - me.x, prey.z - me.z))) < 0.12 && now - lastTrick > 3000) { lastTrick = now; tap = 'KeyF'; face = prey; count('hook'); }
        doing = 'chase';
      } else if (seenPrey && now < seenPrey.until) {
        want = seenPrey; run = true; doing = 'lost them';
        if (spotNear) { tap = 'KeyE'; count('searches'); }
      } else if (heard && now < heard.until && far(me, heard) > 5) { seenPrey = undefined; want = heard; run = true; doing = 'to the noise'; }
      else { seenPrey = undefined; want = patrol(); run = me.stamina > 60 && far(me, want) > 25; doing = `to ${want.name}`; if (spotNear && Math.random() < 0.05) tap = 'KeyE'; else if (s.look !== 'fisherman' && me.trick <= 0 && now - lastTrick > 20000 && s.time > 40) { lastTrick = now; tap = 'KeyF'; count('laid a trap'); } }
    } else {
      const friend = s.players.find((p) => p.status === 'down' && p.id !== s.me && p.heldBy < 0 && far(me, p) < 45 && (!seenKiller || far(seenKiller, p) > 10));
      const near = s.items.filter((i) => i.holder === -1 && i.lost <= 0 && i.hot <= 0 && far(me, i) < 14 && sees(i, 14) && ((['coconut', 'fish'].includes(i.kind) && me.food < 2) || (i.kind === 'bandage' && me.hp < 3))).sort((a, b) => far(me, a) - far(me, b))[0];
      const reckless = plan === 'brave' && s.time > 45;
      const scared = role !== 'traitor' && !reckless;
      if (me.hiding >= 0) {
        doing = 'hiding';
        if (now - hidSince > 9000 && (danger > 16 || now - hidSince > 25000)) tap = 'KeyE';
      } else if (scared && danger < 16) {
        if (me.food > 0 && danger < 7 && now - lastThrow > 2500) { lastThrow = now; face = seenKiller; tap = 'KeyF'; doing = 'throw food'; count('threw food'); }
        else if (spotNear && me.carry < 0 && danger > 6 && !nav.clearLine(me, seenKiller)) { tap = 'KeyE'; hidSince = now; doing = 'hide'; }
        else {
          const away = Math.atan2(me.x - seenKiller.x, me.z - seenKiller.z);
          want = [0, 0.5, -0.5, 1, -1, 1.5, -1.5].map((a) => ({ x: me.x + Math.sin(away + a) * 14, z: me.z + Math.cos(away + a) * 14, a: Math.abs(a) })).filter((o) => !nav.isBlocked(o.x, o.z) && nav.landHeight(o.x, o.z) > 0).sort((a, b) => a.a - b.a)[0] ?? { x: 0, z: 0 };
          run = true; doing = 'flee'; count('fleeing');
        }
      } else if (friend && s.sailing <= 0) { want = friend; run = true; stopAt = 1.3; hold = reach(friend) < 1.9; doing = `help ${friend.name}`; if (hold) count('helping'); }
      else if (reckless && s.killerWait <= 0) { want = killer; run = far(me, killer) > 12; doing = 'look for trouble'; if (danger < 2.2 && now - lastClick > 500) { lastClick = now; tap = 'Click'; } }
      else if (s.sailing > 0) { want = helm; run = true; doing = 'board'; }
      else if (role === 'traitor' && me.trick <= 0 && now - lastTrick > 5000 && s.killerWait <= 0 && s.players.some((p) => p !== me && p !== killer && p.status === 'up' && parts.some((i) => i.id === p.carry) && far(me, p) < 25)) { lastTrick = now; tap = 'KeyF'; doing = 'whisper'; count('whispered'); }
      else if (role === 'traitor' && fitted >= 1 && now - stolen > 50000 && atBoat && me.carry < 0) { tap = 'KeyF'; stolen = now; doing = 'steal'; count('stole'); }
      else if (fitted === parts.length) { want = helm; run = true; hold = atBoat && role !== 'traitor'; doing = 'start the boat'; }
      else if (me.carry >= 0 && s.items[me.carry].kind === 'key' && known.get('fuel can')?.id !== undefined) { want = known.get('fuel can'); run = me.stamina > 50; stopAt = 1; face = far(me, want) < 2 ? want : undefined; doing = 'key to the can'; if (reach(want) < 1.9) tap = 'KeyE'; }
      else if (me.carry >= 0 && parts.some((i) => i.id === me.carry)) { want = helm; run = me.stamina > 40; doing = 'to the boat'; if (atBoat) tap = 'KeyE'; }
      else if (me.food > 0 && (me.carry === totem.id || (totem.holder === -1 && totem.lost <= 0 && reach(totem) < 1.9)) && now - lastTap > 1500) { tap = 'KeyF'; doing = 'feed'; count('fed'); }
      else {
        const part = [...known.values()].filter((k) => !k.until || k.until > now).sort((a, b) => far(me, a) - far(me, b))[0];
        if (part) {
          const key = s.items.find((i) => i.kind === 'key' && i.holder === -1 && i.lost <= 0 && sees(i, 25));
          if (part.stuck > 0 && part.kind === 'fuel can' && key && me.carry < 0) { want = key; doing = 'to the key'; if (reach(key) < 1.8) tap = 'KeyE'; }
          else if (part.stuck > 0 && far(me, part) < 1.7 && me.carry < 0) {
            face = part; hands.low = true; doing = `work on the ${part.kind}`;
            if (part.kind === 'propeller') hold = true; else if (now - lastClick > 420) { lastClick = now; tap = 'Click'; }
          } else if (me.carry >= 0 && far(me, part) < 5 && !part.told) { tap = 'KeyG'; doing = 'put the totem down'; } else {
            want = part; run = me.stamina > 60 && far(me, part) > 20; doing = part.told ? 'where the totem said' : 'to a part';
            if (!part.told && canTake.some((i) => i.id === part.id)) tap = 'KeyE';
            if (part.told && far(me, part) < 4) for (const [k, v] of known) if (v === part) known.delete(k);
          }
        } else if (near) { want = near; doing = `to a ${near.kind}`; if (canTake.length) tap = 'KeyE'; }
        else if (me.carry < 0 && totem.holder === -1 && totem.lost <= 0 && far(me, totem) < 70 && s.time < 200) { want = totem; run = me.stamina > 60; doing = 'to the totem'; if (reach(totem) < 1.8) tap = 'KeyE'; }
        else { want = patrol(); run = me.stamina > 70 && far(me, want) > 25; doing = `to ${want.name}`; }
      }
    }
    if (doing !== before?.doing) say(`  [${Math.floor(s.time)}] ${doing}`);

    // --- Walk ---
    let steer; let walking = false;
    const flying = me.status === 'ghost';
    if (want && far(me, want) > stopAt && me.limp <= 0) {
      let next = want;
      if (!flying && (far(me, want) > 14 || !nav.clearWalk(me, want))) {
        if (!path.length || !pathTo || far(pathTo, want) > 3 || now - pathTime > 5000) { path = nav.findPath(me, want); pathTo = { x: want.x, z: want.z }; pathTime = now; if (!path.length) await problem('no way there', `no path from ${me.x.toFixed(1)},${me.z.toFixed(1)} to ${want.name ?? doing} ${want.x.toFixed(1)},${want.z.toFixed(1)} on map ${s.map}`); }
        while (path.length > 1 && (far(me, path[0]) < 1.1 || (far(me, path[1]) < 10 && nav.clearWalk(me, path[1])))) path.shift();
        next = path[0] ?? want;
      } else path = [];
      steer = Math.atan2(next.x - me.x, next.z - me.z);
      if (now < dodge) steer += 1.2 * dodgeSide;
      walking = Math.abs(angle(s.yaw, steer)) < 1.1;
    }
    if (face) steer = Math.atan2(face.x - me.x, face.z - me.z);
    const turn = steer === undefined ? 0 : angle(s.yaw, steer);
    // A thing on the floor makes you look down a little.
    const pitch = tap === 'KeyE' || (want && far(me, want) < 3 && want.kind) ? 0.45 : 0.05;
    await hands.look(turn * 0.45, (pitch - s.pitch) * 0.25);
    await hands.walk(walking, run && !me.tired);
    if (hold) await hands.hold('KeyE', true);
    else if (hands.down?.has('KeyE') || (hands.points?.has(3) && !tap)) await hands.hold('KeyE', false);
    if (tap && (tap === 'Click' || now - lastTap > 450)) { lastTap = now; await hands.tap(tap); if (hands.missing) { await problem(`no button ${hands.missing}`, `wanted ${hands.missing} while "${doing}", prompt "${s.prompt}"`); hands.missing = undefined; } }

    // --- Stuck? ---
    const mayMove = walking && me.stun <= 0 && me.limp <= 0 && me.hiding < 0 && me.heldBy < 0 && !(role === 'killer' && s.killerWait > 0);
    if (!mayMove) { trying = 0; from = undefined; } else {
      from ??= { x: me.x, z: me.z, at: now };
      if (far(me, from) > 1) { from = { x: me.x, z: me.z, at: now }; stuckCount = 0; } else if (now - from.at > 900 && now - lastHop > 1100) {
        lastHop = now; stuckCount++;
        await hands.tap('Space');
        dodge = now + 500; dodgeSide = Math.random() < 0.5 ? 1 : -1; path = [];
        if (stuckCount === 3) {
          const where = { map: s.map, x: +me.x.toFixed(1), y: +me.y.toFixed(1), z: +me.z.toFixed(1), doing, near: nav.nearestPlace(me).name, picture: await picture(`r${round}-stuck`) };
          stuck.push(where); say(`  STUCK ${JSON.stringify(where)}`);
        }
      }
    }
    before = { ...s, doing };
    await wait(45);
  }

  await hands.rest();
  await wait(1300);
  report.seconds = Math.round(before?.time ?? 0);
  report.end = await page.evaluate(() => document.getElementById('end').hidden ? null : { title: document.querySelector('#end h2')?.textContent, rows: [...document.querySelectorAll('#results li')].map((l) => l.textContent), again: !document.getElementById('again').hidden });
  await picture(`r${round}-end`);
  for (const b of await layout()) await problem(`text ${b}`, `on the results screen: ${b}`);
  const frames = (await page.evaluate(() => window.__spy.frames)).sort((a, b) => a - b);
  const at = (q) => Math.round((frames[Math.floor(frames.length * q)] ?? 0) * 10) / 10;
  Object.assign(report, { frames: { count: frames.length, middle: at(0.5), p95: at(0.95), p99: at(0.99), worst: at(0.9999), over50ms: frames.filter((f) => f > 50).length }, counts, stuck, dull, became: deaths, lostContext: await page.evaluate(() => window.__spy.lost), memory: await memory(cdp) });
  say(`round ${round} done: ${JSON.stringify(report)}`);
  return report;
}

// --- The visit ------------------------------------------------------------------------------------------

try {
  const [w, h] = opt('size', '').split('x').map(Number); // --size 412x915, with --phone or --wide-phone
  const size = h ? { width: w, height: h } : portrait ?{ width: 390, height: 844 } : phone ? { width: 844, height: 390 } : { width: 960, height: 540 };
  const context = await browser.newContext(phone ? { viewport: size, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { viewport: size });
  page = await context.newPage();
  let errors = 0;
  page.on('pageerror', (e) => {
    if (++errors > 60) return void stop(`errors on every frame: ${e.message}`);
    if (seen.has(`error ${e.message.slice(0, 80)}`)) return void seen.get(`error ${e.message.slice(0, 80)}`).count++;
    say(`PAGE ERROR ${e.stack?.slice(0, 600)}`);
    void problem(`error ${e.message.slice(0, 80)}`, e.stack?.slice(0, 300));
  });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) { const text = m.text().slice(0, 400); if (!/GL Driver Message/.test(text)) say(`console ${m.type()}: ${text}`); if (!/Autofocus|GL Driver Message/.test(text)) void problem(`console ${text.slice(0, 60)}`, text); } });
  page.on('requestfailed', (r) => say(`request failed ${r.url()}`));
  page.on('response', (r) => r.status() >= 400 && !r.url().endsWith('/log') && problem(`missing ${new URL(r.url()).pathname}`, `${r.status()} ${r.url()}`));
  const cdp = (visit.cdp = await context.newCDPSession(page));
  const hands = phone ? new Fingers(cdp, size.width, size.height) : new Keys();
  await page.addInitScript(spy);
  const fixed = opt('map') ? `&map=${opt('map')}${opt('seed') ? `&seed=${opt('seed')}` : ''}` : '';
  await page.goto(`${url}/?test${fixed}`);
  await answer(() => page.waitForFunction(() => window.game, null, { timeout: 120000 }));
  await wait(2500);
  await picture('menu');
  for (const b of await layout()) await problem(`text ${b}`, `in the menu: ${b}`);
  const press = async (sel) => {
    const at = Date.now();
    await (phone ? page.tap(sel, { timeout: 60000 }) : page.click(sel, { timeout: 60000 }));
    say(`pressed ${sel}, answered after ${Date.now() - at} ms`);
  };
  await press('#practice');
  await wait(500);
  await picture('solo');
  await press(`[data-role=${role}]`);
  for (let round = 1; round <= rounds; round++) {
    const report = await match(round, cdp, hands);
    reports.push(report);
    if (!report.end) break;
      if (round < rounds || rounds === 1) {
      
      await press('#again');
      if (rounds === 1) {
        // Only see that another round really begins.
        const ok = await page.waitForFunction(() => window.game().session?.world.phase === 'play' && document.getElementById('end').hidden && window.game().view.ready, null, { timeout: 60000 }).then(() => true, () => false);
        report.playAgain = ok;
        await wait(1200);
        await picture('again');
        if (!ok) await problem('play again', 'Play again did not start a match within 60 s');
        if (!phone) { await page.keyboard.down('Tab'); await wait(500); await picture('atlas'); await page.keyboard.up('Tab'); }
      }
    }
  }
} catch (e) { say(`DRIVER FAILED ${e.stack}`); if (page) await picture('driver-failed'); }
writeFileSync(join(out, 'report.json'), JSON.stringify({ when: new Date().toString(), plan, phone, reports, problems }, null, 1));
writeFileSync(join(out, 'log.txt'), lines.join('\n'));
await Promise.race([browser.close(), wait(5000)]);
rmSync(temp, { recursive: true, force: true });
console.log('PROBLEMS', problems.map((p) => `\n- ${p.kind} x${p.count}: ${p.text.slice(0, 200)} ${p.picture}`).join('') || 'none', '\nin', out);
process.exit(0);
